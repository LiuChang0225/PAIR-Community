/** Authenticated HTTP consumer for recording audio and user-owned meeting records.
 * @module
 */
import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import type MeetingNotes from './index.ts'
import type { Config, MeetingId, MeetingRecord } from './types.ts'
import { MeetingError, meetingId, meetingRequest } from './validation.ts'
import { waveHeader } from './store.ts'
import { MeetingHandoffError, meetingActionId, parseMeetingActionAcknowledgment, parseMeetingActionRequest } from './handoff.ts'

const action = z.object({ id: meetingId }).strict()
const pause = action.extend({ paused: z.boolean() })
const finish = action.extend({ interrupted: z.boolean().optional() })
const mark = action.extend({ label: z.string().trim().min(1).max(200) })
const edit = action.extend({
  revision: z.number().int().nonnegative(),
  patch: z.object({
    title: z.string().trim().min(1).max(200).optional(),
    notes: z.string().optional(),
    sentences: z.array(z.object({
      id: z.number().int().nonnegative(), startMs: z.number().nonnegative(),
      endMs: z.number().nonnegative(), text: z.string(), final: z.literal(true),
    }).strict()).optional(),
  }).strict(),
}).refine((args) => {
  const sentences = args.patch.sentences
  return sentences === undefined || (new Set(sentences.map(sentence => sentence.id)).size === sentences.length
    && sentences.every(sentence => sentence.endMs >= sentence.startMs))
})

async function body(req: IncomingMessage, maximum: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const raw of req) {
    if (typeof raw !== 'string' && !(raw instanceof Uint8Array)) throw new MeetingError('invalid')
    const bytes = Buffer.from(raw)
    size += bytes.byteLength
    if (size > maximum) throw new MeetingError('limit')
    chunks.push(bytes)
  }
  return Buffer.concat(chunks, size)
}

function json(res: ServerResponse, value: unknown, maximum: number, status = 200): void {
  const data = JSON.stringify(value)
  if (Buffer.byteLength(data) > maximum) throw new MeetingError('limit')
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(data) })
  res.end(data)
}

function range(value: string | undefined, total: number): { start: number; end: number; partial: boolean } {
  if (!value) return { start: 0, end: total - 1, partial: false }
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || (!match[1] && !match[2])) throw new MeetingError('invalid')
  const suffix = !match[1]
  const start = suffix ? Math.max(0, total - Number(match[2])) : Number(match[1])
  const end = suffix || !match[2] ? total - 1 : Math.min(Number(match[2]), total - 1)
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= total) throw new MeetingError('invalid')
  return { start, end, partial: true }
}

async function* audio(service: MeetingNotes, record: MeetingRecord, start: number, end: number): AsyncIterable<Uint8Array> {
  const header = waveHeader(record.samples * 2)
  if (start < 44) yield header.subarray(start, Math.min(44, end + 1))
  let offset = 44
  for (const chunk of record.chunks) {
    if (offset > end) break
    if (offset + chunk.bytes > start) {
      const stream = createReadStream(service.store.audioPath(record.id, chunk.sequence), {
        start: Math.max(0, start - offset), end: Math.min(chunk.bytes - 1, end - offset),
      })
      try {
        for await (const bytes of stream) {
          if (!(bytes instanceof Uint8Array)) throw new MeetingError('storage')
          yield bytes
        }
      } finally { stream.destroy() }
    }
    offset += chunk.bytes
  }
}

async function serveAudio(req: IncomingMessage, res: ServerResponse, service: MeetingNotes, id: MeetingId): Promise<void> {
  const record = service.store.get(id)
  const total = 44 + record.samples * 2
  let selected: ReturnType<typeof range>
  try { selected = range(req.headers.range, total) }
  catch (error) {
    if (!(error instanceof MeetingError)) throw error
    res.writeHead(416, { 'content-range': `bytes */${total}` }); res.end(); return
  }
  res.writeHead(selected.partial ? 206 : 200, { 'content-type': 'audio/wav', 'cache-control': 'no-store',
    'accept-ranges': 'bytes', 'content-length': selected.end - selected.start + 1,
    ...(selected.partial ? { 'content-range': `bytes ${selected.start}-${selected.end}/${total}` } : {}) })
  if (req.method === 'HEAD') { res.end(); return }
  await pipeline(Readable.from(audio(service, record, selected.start, selected.end)), res)
}

/** Mount a reversible recording API using the application's Connection policy.
 * @param ctx - Host route and authentication owner.
 * @param service - shared meeting workflow.
 * @param config - explicit request and response limits.
 */
export function installMeetingHttp(ctx: Context, service: MeetingNotes, config: Config): void {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix', path: '/api/pair-meetings', auth: 'required',
    handler: async (req, res, peer) => {
      if (peer === undefined) { res.writeHead(403); res.end(); return }
      const path = (req.url ?? '').split('?', 1)[0]?.slice('/api/pair-meetings'.length) ?? ''
      try {
        if (req.method === 'GET' || req.method === 'HEAD') {
          if (path === '/worklet.js') {
            const source = await readFile(new URL('../assets/capture-worklet.js', import.meta.url))
            res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' })
            res.end(req.method === 'HEAD' ? undefined : source)
            return
          }
          if (path === '/catalog' && req.method === 'GET') {
            const query = z.string().max(200).parse(new URL(req.url ?? '/', 'http://localhost').searchParams.get('q') ?? '')
            json(res, await service.catalog(query), config.maxResultBytes); return
          }
          if (path.startsWith('/audio/')) { await serveAudio(req, res, service, meetingId.parse(path.slice(7))); return }
          if (path.startsWith('/record/') && req.method === 'GET') { json(res, service.get(meetingId.parse(path.slice(8))), config.maxResultBytes); return }
          if (path.startsWith('/handoff/') && req.method === 'GET') { json(res, service.exportHandoff(meetingId.parse(path.slice(9))), config.maxResultBytes); return }
          if (path.startsWith('/action-receipt/') && req.method === 'GET') {
            const parts = path.slice('/action-receipt/'.length).split('/')
            if (parts.length !== 3) throw new MeetingError('invalid')
            json(res, { receipt: service.getActionReceipt(meetingId.parse(parts[0]), meetingActionId.parse(parts[1]),
              z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(parts[2])) }, config.maxResultBytes)
            return
          }
          res.writeHead(404); res.end(); return
        }
        if (req.method !== 'POST') { res.writeHead(405, { allow: 'GET, HEAD, POST' }); res.end(); return }
        if (req.headers['x-pair-meeting'] !== '1') throw new MeetingError('invalid')
        let result: unknown
        if (path.startsWith('/chunk/')) {
          if (req.headers['content-type'] !== 'application/octet-stream') throw new MeetingError('invalid')
          const parts = path.slice(7).split('/')
          if (parts.length !== 2) throw new MeetingError('invalid')
          const id = meetingId.parse(parts[0])
          const sequence = z.coerce.number().int().nonnegative().parse(parts[1])
          const bytes = await body(req, config.maxChunkBytes)
          const admitted = await service.append(id, sequence, bytes)
          result = { nextSequence: admitted.nextSequence, samples: admitted.samples, phase: admitted.phase,
            transcription: admitted.transcription, failure: admitted.failure }
        } else {
          if (!req.headers['content-type']?.startsWith('application/json')) throw new MeetingError('invalid')
          const input: unknown = JSON.parse((await body(req, Math.max(config.maxChunkBytes, config.maxTranscriptChars * 4))).toString('utf8'))
          switch (path) {
            case '/acknowledge-action': {
              const args = z.object({ id: meetingId, request: z.unknown() }).strict().parse(input)
              result = { receipt: await service.acknowledgeAction(args.id, parseMeetingActionAcknowledgment(args.request)) }; break
            }
            case '/action': {
              const args = z.object({ id: meetingId, request: z.unknown() }).strict().parse(input)
              await service.retainAction(args.id, parseMeetingActionRequest(args.request))
              result = service.get(args.id); break
            }
            case '/create': result = await service.create(meetingRequest.parse(input)); break
            case '/pause': { const args = pause.parse(input); result = await service.pause(args.id, args.paused); break }
            case '/finish': { const args = finish.parse(input); result = await service.finish(args.id, args.interrupted); break }
            case '/edit': { const args = edit.parse(input); result = await service.edit(args.id, args.revision, args.patch); break }
            case '/mark': { const args = mark.parse(input); result = await service.mark(args.id, args.label); break }
            case '/summary': result = await service.summarize(action.parse(input).id); break
            case '/resume': result = await service.resume(action.parse(input).id); break
            case '/transcribe': result = await service.retryTranscription(action.parse(input).id); break
            case '/cancel-transcription': await service.cancelTranscription(action.parse(input).id); result = { cancelled: true }; break
            case '/remove': await service.remove(action.parse(input).id); result = { removed: true }; break
            default: res.writeHead(404); res.end(); return
          }
        }
        json(res, result, config.maxResultBytes)
      } catch (error) {
        if (res.headersSent || res.destroyed) { if (!res.destroyed) res.destroy(); return }
        if (error instanceof MeetingHandoffError) {
          const failure = error.failure
          if (failure.code === 'storage') ctx.logger.warn('Meeting action could not be saved', error)
          json(res, { handoffFailure: failure }, config.maxResultBytes,
            failure.code === 'conflict' ? 409 : failure.code === 'storage' ? 500 : failure.code === 'limit' ? 413 : 400)
          return
        }
        const code = error instanceof MeetingError ? error.code : error instanceof z.ZodError || error instanceof SyntaxError ? 'invalid' : 'storage'
        if (code === 'storage') ctx.logger.warn('Meeting request failed', error)
        json(res, { code }, config.maxResultBytes, code === 'missing' ? 404 : code === 'conflict' ? 409 : code === 'limit' ? 413 : code === 'storage' ? 500 : 400)
      }
    },
  }))
}

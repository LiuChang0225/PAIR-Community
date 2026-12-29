/** The original PAIR artwork, served from an explicit package-owned file roster. */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'

const FILES = {
  'boot.css': 'text/css',
  'seal-micro-light.svg': 'image/svg+xml',
  'seal-micro-dark.svg': 'image/svg+xml',
  'signature-light.svg': 'image/svg+xml',
  'signature-dark.svg': 'image/svg+xml',
  'tab-light.png': 'image/png',
  'tab-dark.png': 'image/png',
  'app-48.png': 'image/png',
  'app-192.png': 'image/png',
  'app-512.png': 'image/png',
  'connectors/github.svg': 'image/svg+xml',
  'connectors/teams.svg': 'image/svg+xml',
  'connectors/outlook.svg': 'image/svg+xml',
  'connectors/creo.svg': 'image/svg+xml',
  'connectors/kicad.png': 'image/png',
  'connectors/ptc.svg': 'image/svg+xml',
  'connectors/tessy.svg': 'image/svg+xml',
  'connectors/vector.svg': 'image/svg+xml',
  'connectors/sharepoint.svg': 'image/svg+xml',
  'connectors/confluence.svg': 'image/svg+xml',
  'connectors/simulia-mark.png': 'image/png',
  'connectors/ansa.svg': 'image/svg+xml',
  'connectors/ansys.png': 'image/png',
  'connectors/pyansys.png': 'image/png',
  'connectors/lammps.png': 'image/png',
  'connectors/ovito.png': 'image/png',
  'connectors/freecad.svg': 'image/svg+xml',
  'connectors/elmer.png': 'image/png',
  'connectors/paraview.png': 'image/png',
  'connectors/peridigm.png': 'image/png',
  'connectors/matlab.png': 'image/png',
  'connectors/adams.png': 'image/png',
  'connectors/hyperworks-icon.png': 'image/png',
  'connectors/comsol.ico': 'image/vnd.microsoft.icon',
  'connectors/enterprise-architect.ico': 'image/vnd.microsoft.icon',
  'models/claude.svg': 'image/svg+xml',
  'models/deepseek.svg': 'image/svg+xml',
  'models/gemini.svg': 'image/svg+xml',
  'models/glm.svg': 'image/svg+xml',
  'models/grok.svg': 'image/svg+xml',
  'models/kimi.svg': 'image/svg+xml',
  'models/llama.svg': 'image/svg+xml',
  'models/minimax.svg': 'image/svg+xml',
  'models/mimo.svg': 'image/svg+xml',
  'models/mistral.svg': 'image/svg+xml',
  'models/openai.svg': 'image/svg+xml',
  'models/qwen.svg': 'image/svg+xml',
  'pair-first-logo.png': 'image/png',
  'pair-first-logo-dark.png': 'image/png',
  'pair-first-icon.png': 'image/png',
  'pair-first-icon-dark.png': 'image/png',
  'favicon-32.png': 'image/png',
  'favicon-48.png': 'image/png',
  'favicon-192.png': 'image/png',
  'favicon-512.png': 'image/png',
  'logo-v.png': 'image/png',
  'manifest.webmanifest': 'application/manifest+json',
}

const moduleUrl = import.meta.url

/**
 * Register the immutable original brand files without exposing a directory.
 * @param ctx - Web server contribution scope.
 * @returns the disposer for the brand asset route.
 */
export function registerBrandAssets(ctx: Context): () => void {
  const assets = new Map<string, { bytes: Buffer; type: string; etag: string }>(Object.entries(FILES).map(([name, type]) => {
    const bytes = readFileSync(new URL(`../assets/${name}`, moduleUrl))
    return [`/pair/${name}`, { bytes, type, etag: `"${createHash('sha256').update(bytes).digest('hex')}"` }] as const
  }))
  return ctx.webServer.register({
    // Only the immutable file roster above is served before login.
    kind: 'prefix', path: '/pair', auth: 'anonymous',
    handler(req, res) {
      // node:http supplies the request target before invoking a route.
      const asset = assets.get((req.url as string).split('?', 1)[0] as string)
      if (asset === undefined) { res.writeHead(404); res.end(); return }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return }
      const headers = {
        'content-type': asset.type,
        'cache-control': 'public, max-age=0, must-revalidate',
        'x-content-type-options': 'nosniff',
        etag: asset.etag,
      }
      if (req.headers['if-none-match'] === asset.etag) { res.writeHead(304, headers); res.end(); return }
      res.writeHead(200, { ...headers, 'content-length': asset.bytes.byteLength })
      res.end(req.method === 'HEAD' ? undefined : asset.bytes)
    },
  })
}

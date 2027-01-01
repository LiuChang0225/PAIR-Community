import assert from 'node:assert/strict'
import { test } from 'node:test'
import { join, dirname } from 'node:path'
import { mkdtemp, mkdir, writeFile, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { readPdfBytePreviewSources, applyPdfBytePreviewSources } from '../compose.mjs'
test('PDF byte preview source closure applies exactly once and refuses partial drift', async () => {
  const r = await readPdfBytePreviewSources()
  const stage = await mkdtemp(join(await realpath(tmpdir()), 'pair-pdf-byte-preview-'))
  try {
    for (const { target } of r.rows) {
      const path = join(stage, target)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, await readFile(join(r.root, 'vendor/dsh', target)), { flag: 'wx' })
    }
    assert.deepEqual(await applyPdfBytePreviewSources(stage), { changed: true, files: 3 })
    assert.deepEqual(await applyPdfBytePreviewSources(stage), { changed: false, files: 3 })
    await writeFile(join(stage, r.rows[0].target), 'tampered')
    await assert.rejects(() => applyPdfBytePreviewSources(stage), /locked input/)
    assert.deepEqual(await readFile(join(stage, r.rows[1].target)), r.rows[1].body)
  } finally { await rm(stage, { recursive: true, force: true }) }
})

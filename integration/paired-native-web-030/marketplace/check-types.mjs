// Runtime materialization has package aliases; resolve type-only Cordis augmentations
// from the same pinned 0.3 client declarations rather than a different copy per slot.
import {existsSync, readdirSync, realpathSync, readFileSync, writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const src = process.env.PAIR_DSH_SRC
const paths = {
  react: [src + '/node_modules/@types/react/index.d.ts'],
  'react/*': [src + '/node_modules/@types/react/*'],
}
for (const path of ['target/node_modules/@deepseek-ai', src + '/packages/client', src + '/packages/api', src + '/packages/base']) {
  if (!existsSync(path)) continue
  for (const dir of readdirSync(path)) {
    const root = realpathSync(resolve(path, dir))
    const manifest = resolve(root, 'package.json')
    if (!existsSync(manifest)) continue
    const pkg = JSON.parse(readFileSync(manifest, 'utf8'))
    for (const [key, meta] of Object.entries(pkg.exports ?? {})) {
      if (typeof meta?.types !== 'string' || !existsSync(resolve(root, meta.types))) continue
      paths[pkg.name + key.slice(1)] = [resolve(root, meta.types)]
    }
  }
}
writeFileSync('tsconfig.native.json', JSON.stringify({
  extends: src + '/tsconfig.base.client.json',
  compilerOptions: {composite: false, incremental: false, rootDir: '.', noEmit: true, paths},
  files: ['target/src/client/index.ts', src + '/packages/client/ui-primitives/src/client/css-modules.d.ts'],
}), {flag: 'wx'})

import { join, normalize } from 'node:path'
import type { UserConfig } from 'tsdown'
import { clientBundle } from '../tsdown.client.ts'

const packageDir = import.meta.dirname
const compiledOperations = join(packageDir, 'lib/types/client/operations.js')
const accountWire = join(packageDir, 'src/client/provider-account-wire.mjs')

// This pinned JavaScript helper is not emitted by the Client TypeScript build.
// Keep it tracked as an ordinary bundler input, with its relative imports and
// source map intact. Do not copy source or stale artifacts into lib/types.
const accountWireSource: NonNullable<UserConfig['plugins']> = [{
  name: 'pair-provider-account-wire-source',
  resolveId(source, importer) {
    return source === './provider-account-wire.mjs'
      && importer !== undefined
      && normalize(importer) === compiledOperations
      ? accountWire : null
  },
}]

const bundle = clientBundle(packageDir, ['lib/types/index.js'])
export default (options: Parameters<typeof bundle>[0]): UserConfig[] =>
  bundle(options).map(config => config.name?.endsWith('/client') === true
    ? { ...config, plugins: [config.plugins, accountWireSource] }
    : config)

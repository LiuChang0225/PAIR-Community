// Packaging guard, not a host override: both shipped package pins must match
// the approved final launcher or this build must not be shipped.
import assert from 'node:assert/strict'
import {realpath} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {matchesPackagedLauncher} from '../host/windows-standard-owner.mjs'
import {APPROVED_STANDARD_LAUNCHER_SHA256 as kb} from '../host/windows-standard-launcher-pin.mjs'
import {APPROVED_STANDARD_LAUNCHER_SHA256 as doc} from '../../document-processing/host/windows-standard-launcher-pin.mjs'
assert.equal(kb,doc)
const source=process.argv[2]??fileURLToPath(new URL('../../../scripts/pair-runtime-prototype.mjs',import.meta.url))
assert.equal(await matchesPackagedLauncher(await realpath(source)),true,'RC3: approved host launcher bytes must match both standard plugin pins before producing archives')
console.log('Verified both immutable plugin launcher pins: '+kb)

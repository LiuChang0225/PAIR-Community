import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { taskBrief } from '../src/client/presentation.ts'
import { insertTaskDraft } from '../src/client/draft-handoff.ts'
import { catalogSummary } from '../src/client/catalog-copy.ts'
import { en, zh } from '../src/client/locales.ts'

const translate = dictionary => (key, data) => dictionary[key].replaceAll('{name}', data?.name ?? '')
const skill = { type: 'skill', readiness: 'ready', installation: { skillName: 'weekly-report' } }
const materials = '整理本周会议纪要。\n\n    A17   送样记录\n    A18   验证报告'

test('a user-invocable skill follows the native slash pick and preserves the task verbatim', () => {
  const expected = '/weekly-report ' + materials
  assert.equal(taskBrief(skill, materials, translate(zh)), expected)
  const userOnly = { ...skill.installation, invocation: { userInvocable: true, modelInvocable: false } }
  assert.equal(taskBrief({ ...skill, installation: userOnly }, materials, translate(en)), expected)
  assert.equal(taskBrief(skill, ' \n ', translate(zh)), null)
  assert.equal(taskBrief({ ...skill, readiness: 'disabled' }, materials, translate(zh)), null)
  assert.equal(taskBrief({ ...skill, installation: {} }, materials, translate(zh)), null)
})

test('model-only skills and MCP keep the proper invocation identity in both locales', () => {
  for (const t of [translate(zh), translate(en)]) {
    const invocation = { userInvocable: false, modelInvocable: true }
    const modelOnly = { ...skill, installation: { ...skill.installation, invocation } }
    const draft = taskBrief(modelOnly, materials, t)
    assert.match(draft, /skill.*weekly-report/)
    assert.ok(!draft.startsWith('/') && draft.endsWith(materials))
    invocation.modelInvocable = false
    assert.equal(taskBrief(modelOnly, materials, t), null)
    const service = { type: 'mcp', name: '本地文件', serverName: 'local', readiness: 'ready' }
    const connector = taskBrief(service, materials, t)
    assert.match(connector, /本地文件 \(mcp__local__\*\)/)
    assert.ok(connector.endsWith(materials))
    assert.equal(taskBrief({ ...service, readiness: 'setup-required' }, materials, t), null)
  }
})

test('draft handoff requests a single guarded insertion and never submits or replaces existing materials', () => {
  const calls = []
  let accepted = true
  const scope = { bail(subject, event, request) {
    assert.equal(subject, scope)
    calls.push([event, request])
    return accepted
  } }
  const state = { phase: 'plain', draft: 'existing text', draftRev: 7 }
  const services = {
    sessions: { list: { getSnapshot: () => ({ byId: { s: { id: 's', retainedBy: { mainView: 1 } } } }) }, scope: () => scope },
    conversation: { input: { for: () => ({ state: { getSnapshot: () => state } }) } },
    layout: { selectPanel: panel => calls.push(['panel', panel]) },
  }
  const text = taskBrief(skill, materials, translate(zh))
  assert.equal(insertTaskDraft(services, text), 'added')
  assert.deepEqual(calls, [
    ['slash/input-insert-text', { text: text + '\n\n', span: { start: 0, end: 0, draftRev: 7 } }],
    ['panel', null],
  ])
  calls.length = 0
  accepted = false
  assert.equal(insertTaskDraft(services, text), 'unavailable')
  assert.equal(calls.length, 1)
  state.phase = 'claimed'
  assert.equal(insertTaskDraft(services, text), 'busy')
  assert.equal(calls.length, 1)
})

test('a catalog summary never replaces local content or an updated publication', async () => {
  const { items } = JSON.parse(await readFile(new URL('../content/catalog.json', import.meta.url), 'utf8'))
  const item = items.find(entry => entry.id === 'weekly-report')
  for (const t of [translate(zh), translate(en)]) {
    assert.match(catalogSummary(item, t), /Word/)
    for (const changes of [{ local: true }, { version: '1.2.3' }, { install: { path: 'another-publication' } }]) {
      assert.equal(catalogSummary({ ...item, ...changes, description: 'custom' }, t), 'custom')
    }
  }
})

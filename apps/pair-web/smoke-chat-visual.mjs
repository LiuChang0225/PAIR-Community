/** Mac source-Web acceptance. Run only on a disposable, already-prepared build. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { createConnection } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const [workArg, sourceArg] = process.argv.slice(2)
assert(workArg, 'Usage: node smoke-chat-visual.mjs <prepared disposable work directory> [exact source checkout]')
assert.equal(process.platform, 'darwin', 'This smoke uses macOS loopback-only isolation; Windows requires its own acceptance.')
const work = resolve(workArg)
assert.equal(await realpath(work), work, 'Expected a physical disposable build directory.')
const profile = join(work, 'profile'), workspace = join(work, 'workspace'), home = join(work, 'chat-smoke-home')
for (const path of [profile, workspace, home]) assert(!existsSync(path), 'Refusing an existing profile, workspace or smoke directory.')
const source = resolve(sourceArg ?? resolve(dirname(fileURLToPath(import.meta.url)), '../..'))
const upstream = join(work, 'upstream'), launcher = join(source, 'scripts/pair-web.mjs')
const marker = JSON.parse(await readFile(join(work, 'pair-source-build.json'), 'utf8'))
assert(marker.status === 'ready' && marker.product === 'PAIR-Web-0.4.0-rc.2/native-source', 'Run normal source preparation first.')
const { chromium } = createRequire(import.meta.url)(join(upstream, 'node_modules/.pnpm/playwright@1.61.1/node_modules/playwright'))

const secret = 'PAIR_VISUAL_FIXTURE_NOT_A_REAL_KEY', fixtureId = 'pair-chat-visual-fixture'
const prompt = 'PAIR-VISUAL-SMOKE：核对用户消息气泡（合成测试）'
const reply = 'PAIR-VISUAL-SMOKE-OK'
let fixtureTurns = 0, badRequests = 0, child, browser, ended, origin, result, tail = ''
const json = (res, code, data) => {
  res.writeHead(code, { 'content-type': 'application/json' })
  res.end(JSON.stringify(data))
}
const model = createServer(async (req, res) => {
  try {
    assert.equal(req.headers.authorization, 'Bearer ' + secret)
    assert.equal(req.method, 'POST')
    assert.equal(req.url, '/v1/chat/completions')
    const data = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      assert(size < 256 * 1024)
      data.push(chunk)
    }
    const payload = JSON.parse(Buffer.concat(data))
    assert.equal(payload.model, fixtureId)
    assert(Array.isArray(payload.messages))
    assert(payload.messages.some(m => m.role === 'user' && JSON.stringify(m.content).includes('PAIR-VISUAL-SMOKE')))
    assert(JSON.stringify(payload.messages).includes(prompt))
    if (payload.stream !== true) return json(res, 200, { choices: [{ message: { role: 'assistant', content: 'PAIR visual fixture' }, finish_reason: 'stop' }] })
    fixtureTurns++
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
    for (const [delta, finish] of [[{ role: 'assistant' }, null], [{ content: reply }, null], [{}, 'stop']]) {
      res.write('data: ' + JSON.stringify({ id: 'pair-visual-smoke', object: 'chat.completion.chunk', created: 1, model: fixtureId,
        choices: [{ index: 0, delta, finish_reason: finish }] }) + '\n\n')
    }
    res.end('data: [DONE]\n\n')
  } catch {
    badRequests++
    if (!res.headersSent) json(res, 400, { error: { message: 'Unexpected synthetic fixture request' } })
    else res.end()
  }
})
const scrub = value => value.replaceAll(secret, '[fixture]').replace(/([?&]token=)[^\s&"']+/gi, '$1[redacted]')
const closed = port => new Promise(done => {
  const probe = createConnection({ host: '127.0.0.1', port })
  probe.setTimeout(1500)
  probe.once('error', error => { probe.destroy(); done(error.code === 'ECONNREFUSED') })
  for (const event of ['connect', 'timeout']) probe.once(event, () => { probe.destroy(); done(false) })
})
try {
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  const modelPort = model.address().port
  const web = join(profile, 'profiles/web'), storage = join(profile, 'storages')
  for (const directory of [web, storage, workspace, home, join(home, 'tmp')]) await mkdir(directory, { recursive: true, mode: 0o700 })
  const put = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  const entry = (id, name) => ({ id, name, contextWindow: 12000, maxTokens: 256, input: ['text'] })
  const go = [entry('deepseek-v4.1-flash', 'DeepSeek visual fixture')]
  const local = [entry(fixtureId, 'Custom visual fixture'), entry('xiaomi/mimo-v2-flash', 'Xiaomi MiMo visual fixture')]
  await put(join(web, 'cordis.patch.yml'), [
    { id: 'llm-pi-ai', name: '@pair/llm-provider/native-dsh', config: { providers: {
      'opencode-go': { apiKeyEnv: 'OPENCODE_API_KEY', models: go },
      'qwen-bailian': { apiKeyEnv: 'PAIR_VISUAL_FIXTURE_KEY', api: 'openai-completions',
        baseURL: 'http://127.0.0.1:' + modelPort + '/v1', models: local },
    } } },
    { id: 'agent-default-model', name: '@deepseek-ai/dsh-agent-default-model', config: { provider: 'opencode-go', model: go[0].id } },
  ])
  const id = randomUUID(), now = new Date().toISOString()
  await put(join(storage, 'workspace.json'), { unit: { name: 'workspace', version: 2 },
    global: { initialized: true, workspaceIds: [id], archivedSessionIds: [], pinnedSessionIds: [], defaultWorkspaceId: id },
    tables: { workspaces: { [id]: { path: workspace, title: 'PAIR Chat Visual Smoke', sessionIds: [], createdAt: now, updatedAt: now } } },
  })
  // The actual host gets an empty temporary home and can reach only the loopback fixture.
  const env = { HOME: home, USERPROFILE: home, TMPDIR: join(home, 'tmp'), XDG_CONFIG_HOME: join(home, 'config'),
    XDG_CACHE_HOME: join(home, 'cache'), XDG_DATA_HOME: join(home, 'data'), PATH: dirname(process.execPath) + ':/usr/bin:/bin:/usr/sbin:/sbin',
    LANG: 'en_US.UTF-8', NO_COLOR: '1', OPENCODE_API_KEY: secret, PAIR_VISUAL_FIXTURE_KEY: secret }
  const policy = '(version 1) (allow default) (deny network*) (allow network-inbound (local ip "localhost:*"))'
    + ' (allow network-outbound (remote ip "localhost:' + modelPort + '"))'
  child = spawn('/usr/bin/sandbox-exec', ['-p', policy, process.execPath, launcher, 'start', '--work', work], {
    cwd: source, env, stdio: ['ignore', 'pipe', 'pipe'],
  })
  ended = once(child, 'exit')
  ended.catch(() => {})
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { tail = (tail + chunk).slice(-10000) })
  let url
  for (let i = 0; i < 600 && !url; i++) {
    assert(child.exitCode === null && child.signalCode === null, 'Native PAIR exited before opening its browser entry.')
    url = tail.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0]
    if (!url) await sleep(100)
  }
  assert(url, 'Timed out starting native PAIR source Web.')
  origin = new URL(url).origin
  browser = await chromium.launch({ headless: true, args: ['--disable-background-networking', '--disable-sync'],
    ...(process.env.PAIR_TEST_CHROMIUM ? { executablePath: process.env.PAIR_TEST_CHROMIUM } : {}) })
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'zh-CN', colorScheme: 'light', serviceWorkers: 'block' })
  await context.route('**/*', route => {
    const target = new URL(route.request().url())
    return target.origin === origin || ['blob:', 'data:'].includes(target.protocol) ? route.continue() : route.abort()
  })
  const page = await context.newPage(), errors = []
  page.on('pageerror', error => { errors.push(error.name) })
  page.setDefaultTimeout(20000)
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.getByRole('treeitem', { name: /PAIR Chat Visual Smoke/ }).first().waitFor()
  const chooser = () => page.getByRole('button', { name: /选择模型|Select model/i }).first()
  const modelMenu = () => page.getByRole('menuitem', { name: /^(模型|Model)/i }).first()
  const row = id => page.locator('[role=menuitemradio] [data-model-id="' + id + '"]').last()
  const brand = async (scope, family) => {
    await scope.waitFor()
    const icons = scope.locator('img[data-pair-model-glyph]:visible')
    assert.equal(await icons.count(), family ? 1 : 0, 'Expected the single brand mark, or neutral fallback only.')
    const neutral = scope.locator('svg[class*="pairModelGlyph"]:visible, svg[class*="triggerIcon"]:visible')
    if (family === null) { await neutral.first().waitFor(); assert.equal(await neutral.count(), 1) }
    else {
      assert.equal(await neutral.count(), 0, 'A branded row must not also show a generic glyph.')
      assert.equal(await icons.getAttribute('data-pair-model-glyph'), family)
      await icons.evaluate(async node => { await node.decode(); if (!node.naturalWidth) throw Error('Missing local image') })
    }
  }
  await chooser().waitFor()
  assert.match(await chooser().getAttribute('aria-label'), /DeepSeek visual fixture/)
  await brand(chooser(), 'deepseek')
  await chooser().focus(); await page.keyboard.press('Enter')
  await brand(modelMenu(), 'deepseek')
  await modelMenu().focus(); await page.keyboard.press('Enter')
  await brand(row(go[0].id), 'deepseek')
  await brand(row(local[1].id), 'mimo')
  await brand(row(fixtureId), null)
  await row(fixtureId).locator('xpath=ancestor::button[1]').focus(); await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /选择模型.*Custom visual fixture|Select model.*Custom visual fixture/i }).first().waitFor()
  await brand(chooser(), null)
  const box = page.locator('[contenteditable=true][role=textbox]').first()
  const send = page.getByRole('button', { name: /^发送消息$|^Send message$/i }).first()
  const background = node => node.evaluate(n => {
    for (let e = n; e && e !== document.body; e = e.parentElement) {
      const color = getComputedStyle(e).backgroundColor
      if (!['rgba(0, 0, 0, 0)', 'transparent'].includes(color)) return color
    }
    return 'transparent'
  })
  await box.fill(prompt); await sleep(500)
  assert.equal(await background(send), 'rgb(34, 35, 38)')
  await send.click()
  const flow = page.locator('[data-chat-flow]')
  const question = flow.getByText(prompt, { exact: true }).last()
  const answer = flow.getByText(reply, { exact: true }).last()
  await answer.waitFor()
  assert.equal(await background(question), 'rgb(245, 245, 246)')
  assert.equal(await background(answer), 'rgb(255, 255, 255)')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.locator('body[data-ds-dark-theme]').waitFor()
  await box.fill('Unsent fixture'); await sleep(500)
  assert.equal(await background(send), 'rgb(240, 241, 242)')
  await box.fill('')
  assert.equal(await background(question), 'rgb(41, 42, 46)')
  assert.equal(await background(answer), 'rgb(26, 27, 30)')
  await chooser().click(); await modelMenu().click()
  await brand(row(local[1].id), 'mimo'); await brand(row(fixtureId), null)
  const filter = await row(local[1].id).locator('img').evaluate(node => getComputedStyle(node).filter)
  assert.equal(filter, 'brightness(0) invert(1)')
  assert.deepEqual(errors, [])
  assert(fixtureTurns > 0 && badRequests === 0, 'Expected only the known loopback fixture turn(s).')
  result = { chatVisual: 'pass', testedCommit: marker.commit, nativeBrowser: true, lightAndDark: true,
    pickerKeyboard: true, sentUserBubble: true, assistantAndSendPalette: true, knownAndNeutralMarks: true, realModelCalls: 0 }
} catch (error) {
  console.error(scrub(String(error.message)).slice(0, 3500), scrub(tail).slice(-850))
  process.exitCode = 1
} finally {
  if (browser) await browser.close()
  if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
  if (ended && !await Promise.race([ended.then(([code, signal]) => code === 0 && !signal, () => false), sleep(15000, false, { ref: false })])) {
    result = undefined; process.exitCode = 1; console.error('Native PAIR did not acknowledge a clean stop.')
  }
  if (model.listening) {
    const end = once(model, 'close'); model.close(); model.closeAllConnections(); await end
  }
  if (result) {
    assert(await closed(Number(new URL(origin).port)), 'The isolated browser port did not release.')
    console.log(JSON.stringify({ ...result, normalStop: true, portReleased: true }))
  }
}

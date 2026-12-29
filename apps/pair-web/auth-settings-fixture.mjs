/** Synthetic auth UI smoke for a real isolated PAIR browser/host.
 * Browser RPC responses/stream items are scripted only for Copilot status/login/test.
 * Azure CLI uses an inert executable; the real host persists the synthetic configuration.
 * No real provider login, token acquisition, model call, or external browser request.
 */
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
export async function createCliFixture(out) {
  const dir=join(out,'fixture-bin'),log=join(out,'cli-calls.log')
  await mkdir(dir,{mode:0o700})
  await writeFile(join(dir,'az'),`#!/bin/sh
printf '%s\\n' "$*" >> "$PAIR_FIXTURE_AZ_LOG"
case "$*" in
  "account show --output json --only-show-errors")
    printf '%s\\n' '{"tenantId":"11111111-1111-1111-1111-111111111111","id":"22222222-2222-2222-2222-222222222222","user":{"type":"user","name":"fixture@example.test"},"environmentName":"AzureCloud"}';;
  "version --output json --only-show-errors") printf '%s\\n' '{"azure-cli":"2.80.0"}';;
  *) exit 99;;
esac
`,{mode:0o700,flag:'wx'})
  await writeFile(log,'',{flag:'wx',mode:0o600})
  return {dir,log}
}
const response=(rpcId,value)=>({type:'server-response',rpcId,result:{ok:true,value}})
export async function installAuthFixture(ctx,origin) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/u)
  let authorized=false,check,activeLogin
  const loginIds=new Set()
  const evidence={statusProbes:0,loginStreams:0,checks:[],interceptedMuxReady:false}
  await ctx.route(url=>url.origin===origin&&url.pathname==='/api/pairProviderAccounts/status',async route=>{
    const req=route.request().postDataJSON()
    if(req?.payload?.args?.provider!=='github-copilot')return route.continue()
    evidence.statusProbes++
    await route.fulfill({json:response(req.rpcId,{authorized})})
  })
  await ctx.route(url=>url.origin===origin&&url.pathname==='/api/pairProviderAccounts/checkConnection',async route=>{
    const req=route.request().postDataJSON()
    assert.equal(req.payload.args.provider,'github-copilot','Unexpected model probe; never forward to the Host')
    assert.equal(typeof req.payload.args.model,'string')
    assert(check,'Unscripted connection test')
    const {reason,credential='configured',transport='reachable',model='failed',httpStatus}=check
    evidence.checks.push({reason,httpStatus:httpStatus??null})
    await route.fulfill({json:response(req.rpcId,{credential,transport,model,reason,
      ...(httpStatus===undefined?{}:{httpStatus}),checkedAt:'2026-12-24T00:00:00.000Z',elapsedMs:42})})
  })
  const wsOrigin=origin.replace('http:','ws:')
  // Interpose only on the exact local Gateway mux. Ordinary app streams are
  // passed through; the login stream is entirely synthesized and never forwarded.
  await ctx.routeWebSocket(url=>url.origin===wsOrigin&&url.pathname==='/api/remote.mux',ws=>{
    const upstream=ws.connectToServer()
    ws.onMessage(message=>{
      let frame
      if(typeof message==='string')try{frame=JSON.parse(message)}catch{}
      if(frame?.type==='open'&&frame.endpoint==='pairProviderAccounts/login') {
        loginIds.add(frame.streamId)
        if(frame.payload?.args?.provider!=='github-copilot'){
          ws.send(JSON.stringify({type:'error',streamId:frame.streamId,error:{code:'gateway/internal',message:'Unscripted login refused by fixture',details:{}}}))
          return
        }
        evidence.loginStreams++;activeLogin={ws,id:frame.streamId}
        ws.send(JSON.stringify({type:'item',streamId:frame.streamId,value:{kind:'device',provider:'github-copilot',label:'GitHub Copilot',url:'https://github.com/login/device',code:'TEST-CODE'}}))
        return
      }
      if(frame?.streamId&&loginIds.has(frame.streamId)){
        if(frame.type==='cancel'&&activeLogin?.id===frame.streamId)activeLogin=undefined
        return
      }
      if(frame?.type==='open')evidence.interceptedMuxReady=true
      upstream.send(message)
    })
    upstream.onMessage(message=>ws.send(message))
  })
  return {
    setCheck(next){check=next},
    finishLogin(){
      assert(activeLogin,'No intercepted login stream')
      const {ws,id}=activeLogin;activeLogin=undefined;authorized=true
      ws.send(JSON.stringify({type:'item',streamId:id,value:{kind:'outcome',status:'authorized'}}))
      ws.send(JSON.stringify({type:'end',streamId:id}))
    },
    evidence,
  }
}
export async function verifyAuthSettings({dialog,page,out,edit,fixture,cli}) {
  const save=()=>dialog.getByRole('button',{name:'保存',exact:true}).last()
  const test=()=>dialog.getByRole('button',{name:'测试连接',exact:true})
  const cancelEdit=()=>dialog.getByRole('button',{name:'取消',exact:true}).last()
  await dialog.getByRole('button',{name:'检查账号记录',exact:true}).waitFor()
  await dialog.getByRole('button',{name:'登录账号',exact:true}).waitFor()
  assert(fixture.evidence.interceptedMuxReady,'No verified interception of the native login stream; refuse to click login')
  assert(fixture.evidence.statusProbes>0,'No verified interception of native status; refuse test')
  // A changed enterprise destination must not start account status, login,
  // or model tests against the old saved host. Discard the draft and retry.
  const beforeDraft={logins:fixture.evidence.loginStreams,checks:fixture.evidence.checks.length}
  await dialog.getByLabel('GitHub 企业主机（例如 github.com）',{exact:true}).fill('fixture-company.ghe.com')
  await dialog.getByText(/Copilot 账号或连接配置有未保存的更改/).waitFor()
  assert(await dialog.getByRole('button',{name:'登录账号',exact:true}).isDisabled())
  assert(await dialog.getByRole('button',{name:'检查账号记录',exact:true}).isDisabled())
  assert(await test().isDisabled())
  assert.deepEqual({logins:fixture.evidence.loginStreams,checks:fixture.evidence.checks.length},beforeDraft)
  await page.screenshot({path:join(out,'copilot-save-first-fixture.png'),animations:'disabled'})
  await cancelEdit().click();await edit('GitHub Copilot').click()
  await dialog.getByText('本地账号记录仅表示已保存授权；通过测试选定模型确认调用权限。',{exact:true}).waitFor()
  await dialog.getByRole('button',{name:'登录账号',exact:true}).waitFor()
  const model=dialog.getByLabel('待检测模型',{exact:true})
  await model.waitFor()
  if(await model.evaluate(el=>el.tagName==='INPUT'))await model.fill('synthetic-copilot-model')
  assert(await test().isEnabled())
  assert.equal(fixture.evidence.checks.length,0)
  // Check a saved/configured account only by explicit probe. Fake failure
  // before sign-in identifies missing account, not a guessed billing issue.
  fixture.setCheck({reason:'credential-missing',credential:'missing',transport:'unknown',model:'not-tested'})
  await test().click();await dialog.getByText('缺少凭据或登录账号',{exact:true}).waitFor()
  await dialog.getByRole('button',{name:'登录账号',exact:true}).click()
  await dialog.getByRole('link',{name:'打开官方登录页',exact:true}).waitFor()
  assert.equal(await dialog.getByRole('link',{name:'打开官方登录页',exact:true}).getAttribute('href'),'https://github.com/login/device')
  assert(await test().isDisabled(),'Login and model check must not run together')
  fixture.finishLogin()
  await dialog.getByRole('button',{name:'重新登录',exact:true}).waitFor()
  await dialog.getByText('本地账号记录已保存',{exact:true}).waitFor()
  assert.equal(await dialog.getByText('缺少凭据或登录账号',{exact:true}).count(),0,'Login must clear previous probe result')
  await page.screenshot({path:join(out,'copilot-account-fixture.png'),animations:'disabled'})
  const cases=[
    [{reason:'quota-exhausted',httpStatus:429},'额度不足',/此提示不代表确认欠费/,'copilot-quota-fixture.png'],
    [{reason:'billing-required',httpStatus:402},'提供商返回 HTTP 402（支付或用量限制）',/此提示不代表确认欠费/],
    [{reason:'unauthorized',httpStatus:401},'认证失败（401）',/请重新登录/],
    [{reason:'forbidden',httpStatus:403},'访问被拒绝（403），检查权限',/组织策略/],
    [{reason:'rate-limited',httpStatus:429},'请求频率受限',/一般限流不代表额度耗尽/],
    [{reason:'model-unavailable',httpStatus:404},'模型或部署不可用，核对 ID 与 API 地址',undefined],
    [{reason:'unknown-error',credential:'unknown',transport:'unknown',model:'not-tested'},'检测未完成，核对配置或网络',/无法确认账号额度或欠费情况/],
    [{reason:'passed',model:'passed'},'模型真实响应成功',undefined,'copilot-success-fixture.png'],
  ]
  for(const [reply,title,hint,screenshot] of cases){
    fixture.setCheck(reply);await test().click()
    await dialog.getByText(title,{exact:true}).waitFor()
    if(hint)await dialog.getByText(hint).waitFor()
    if(reply.httpStatus)await dialog.getByText(new RegExp('HTTP '+reply.httpStatus+' ·')).last().waitFor()
    if(screenshot)await page.screenshot({path:join(out,screenshot),animations:'disabled'})
  }
  await dialog.getByRole('button',{name:'重新登录',exact:true}).click()
  await dialog.getByRole('link',{name:'打开官方登录页',exact:true}).waitFor()
  assert.equal(await dialog.getByText('模型真实响应成功',{exact:true}).count(),0,'Re-login must invalidate success for previous grant')
  fixture.finishLogin();await dialog.getByRole('button',{name:'重新登录',exact:true}).waitFor()
  assert.equal(fixture.evidence.loginStreams,2)
  assert.equal(fixture.evidence.checks.length,9)
  await dialog.getByRole('button',{name:'添加模型',exact:true}).first().click()
  await dialog.getByRole('textbox',{name:/模型 ID|Model ID/i}).last().fill('synthetic-copilot-draft-model')
  await dialog.getByText('模型 ID 有未保存的更改，请先保存，再测试所选模型。',{exact:true}).waitFor()
  assert(await test().isDisabled(),'Changed model ID must not test stale saved model')
  assert(await dialog.getByRole('button',{name:'重新登录',exact:true}).isEnabled(),'Model list draft alone does not change saved auth destination')
  assert.equal(fixture.evidence.checks.length,9)
  await cancelEdit().click()
  // Use real Host settings writes and exact fake CLI. No real account/credential.
  await edit('Azure OpenAI').click()
  const mode=dialog.getByRole('combobox').filter({has:page.locator('option[value="azure-cli"]')})
  await mode.selectOption('azure-cli')
  const detect=dialog.getByRole('button',{name:'检测本机 Azure CLI 账号',exact:true})
  await detect.click();await dialog.getByText('当前账号：fixture@example.test',{exact:true}).waitFor()
  await dialog.getByRole('button',{name:'确认使用此账号',exact:true}).click()
  await dialog.getByText('✓ 已确认账号 · 待保存',{exact:true}).waitFor()
  assert(await dialog.getByRole('button',{name:'✓ 已确认使用此账号',exact:true}).isDisabled())
  assert(await test().isDisabled())
  await page.screenshot({path:join(out,'azure-confirm-pending-fixture.png'),animations:'disabled'})
  // Incomplete route must be visibly refused by the actual settings host.
  await save().click()
  const refusal=dialog.locator('[data-footer-note="true"] [class*="editorNotes"] p[class*="error"]')
  await refusal.waitFor()
  assert((await refusal.textContent())?.trim(),'Host refused without a visible reason')
  await dialog.getByText('✓ 已确认账号 · 待保存',{exact:true}).waitFor()
  assert(await test().isDisabled())
  await page.screenshot({path:join(out,'azure-save-refusal-fixture.png'),animations:'disabled'})
  await dialog.getByRole('button',{name:'添加模型',exact:true}).first().click()
  await dialog.getByRole('textbox',{name:/模型 ID|Model ID/i}).last().fill('synthetic-azure-deployment')
  await dialog.getByRole('button',{name:/高级设置|Advanced settings/i}).first().click()
  await dialog.getByRole('textbox',{name:/^API 地址$|^Base URL$/i}).first().fill('https://fixture.openai.azure.com/openai/v1')
  await save().click()
  await edit('Azure OpenAI').waitFor()
  await edit('Azure OpenAI').click();await mode.waitFor()
  await dialog.getByText('已保存账号',{exact:true}).waitFor()
  assert.equal(await mode.inputValue(),'azure-cli')
  assert.equal(await dialog.getByLabel('应用（客户端）ID').count(),0)
  assert(await test().isEnabled(),'Saved Azure route must now be testable')
  await page.screenshot({path:join(out,'azure-confirm-saved-fixture.png'),animations:'disabled'})
  await cancelEdit().click()
  const cliCommands=(await readFile(cli.log,'utf8')).trim().split('\n')
  assert(cliCommands.length>=1)
  assert(cliCommands.every(command=>command==='account show --output json --only-show-errors'||command==='version --output json --only-show-errors'),'Unexpected CLI command or token request')
  return {...fixture.evidence,copilotRouteDraftBlocked:true,copilotModelDraftBlocked:true,azure:{pending:true,saveRefusal:true,savedReopened:true,withoutClientId:true,cliCommands:cliCommands.length},allSynthetic:true,realProviderLogins:0,modelCalls:0}
}

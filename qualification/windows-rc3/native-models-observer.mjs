// Native Settings acceptance only; preserve the original user path, selectors,
// assertions and wait budgets. Diagnostics contain only fixed stage names,
// primitive visibility observations and allowlisted error classes.
export const modelsFailureCode=error=>error?.name==='TimeoutError'?'timeout':error?.name==='AssertionError'?'assertion':'unclassified'
export const elapsedMs=since=>Math.max(0,Math.round(performance.now()-since))
async function observeVisibility(locators){
 const visible=Object.fromEntries(Object.keys(locators).map(key=>[key,null]))
 let timer
 try{
  await Promise.race([
   Promise.all(Object.entries(locators).map(async([key,locator])=>{try{const value=await locator.isVisible();if(typeof value==='boolean')visible[key]=value}catch{}})),
   new Promise(resolve=>{timer=setTimeout(resolve,1200)})
  ])
  return {...visible}
 }finally{clearTimeout(timer)}
}
export async function observeNativeModels(p,url,check,{onStep,onFailure}={}){
 const begin=performance.now();let step='navigation',entered=begin
 const enter=async name=>{step=name;entered=performance.now();await onStep?.(name)}
 const b=name=>p.getByRole('button',{name}).first()
 const preview=p.getByRole('dialog').filter({hasText:/Preview notice|Preview release|预览版说明/}).last()
 const welcome=p.getByRole('dialog').filter({hasText:/Get started|Welcome|开始使用|Configure DeepSeek|配置官方/}).last()
 const trigger=b(/^Settings$|^设置$|^Account menu$|^账号菜单$|^账户菜单$/)
 const menu=p.getByRole('menuitem',{name:/Settings|设置/}).first(),nav=b(/^Models$|^模型$/)
 const dlg=p.getByRole('dialog').last(),edit=name=>dlg.getByRole('button',{name:new RegExp('^(Edit |编辑 )'+name)}).first()
 const azureRow=edit('Azure OpenAI'),copilotRow=edit('GitHub Copilot')
 const shared=dlg.locator('[data-pair-primary-route="azure"] [data-pair-azure-shared-flow]')
 try{
  await enter('navigation');await p.goto(url)
  await enter('preview');if(await preview.isVisible()){await preview.getByRole('button',{name:/^(Continue|继续)$/}).click();await preview.waitFor({state:'hidden'})}
  await enter('welcome');if(await welcome.isVisible()){const dismiss=welcome.getByRole('button',{name:/^(Close|Configure later|关闭|稍后配置)$/}).first();if(await dismiss.isVisible())await dismiss.click()}
  await enter('settings-trigger');await trigger.click()
  await enter('settings-menu');await Promise.race([menu.waitFor({timeout:3000}),nav.waitFor({timeout:3000})]).catch(()=>{})
  if(await menu.isVisible())await menu.click()
  await enter('models-nav');await nav.click()
  await enter('azure-row');await azureRow.waitFor()
  await enter('copilot-row');await copilotRow.waitFor()
  await enter('azure-editor');await azureRow.click()
  await enter('azure-shared-flow');await shared.waitFor()
  await enter('browser-check');check()
 }catch(error){
  if(onFailure){
   const failure={step,code:modelsFailureCode(error),elapsedMs:elapsedMs(begin),stepElapsedMs:elapsedMs(entered)}
   const visible=await observeVisibility({preview,welcome,composer:p.locator('[data-composer-session]').first(),settingsTrigger:trigger,
    settingsModal:p.locator('[data-shortcut-modal="settings"]').first(),settingsMenu:menu,modelsNav:nav,azureRow,copilotRow,
    azureRoute:dlg.locator('[data-pair-primary-route="azure"]').first(),azureShared:shared.first()}).catch(()=>null)
   onFailure({...failure,visible})
  }
  throw error
 }
}

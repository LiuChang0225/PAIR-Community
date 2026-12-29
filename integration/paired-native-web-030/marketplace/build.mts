import { resolve } from 'node:path'
const overlay=process.env.PAIR_SKILLS_OVERLAY!
const upstream=process.env.PAIR_DSH_SRC!
const { clientBundle }=await import(upstream+'/packages/client/tsdown.client.ts')
export default ()=>{
  const [,browser]=clientBundle(overlay, ['src/index.ts'])({env:{}})
  return [{...browser,cwd:overlay,tsconfig:resolve(upstream,'tsconfig.base.client.json')}]
}

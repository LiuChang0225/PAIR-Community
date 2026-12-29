// The reused owner can take up to 35 s for Standard to exit, then up to
// 35 s for its parallel Reader / graph cleanup. Only after that drain does
// the stock Cordis runProfile controller get its unchanged 5 s grace.
const ownerDrainBudgetMs=75_000;

/** Bound the caller wait, without replacing or killing a live run on timeout. */
export function orderedStandard091Shutdown(
  drainOwner:()=>Promise<void>,
  closeReadyProfile:()=>Promise<void>|undefined,
  deadlineMs=ownerDrainBudgetMs,
):()=>Promise<void>{
  let drain:Promise<void>|undefined;
  let native:Promise<void>|undefined;
  return async()=>{
    // One exact owner's promise. A timeout does not permit restarting it
    // or releasing its lease. A subsequent close may join its late success.
    drain??=Promise.resolve().then(drainOwner);
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      await Promise.race([drain,new Promise<never>((_resolve,reject)=>{
        timer=setTimeout(()=>reject(Error('KNOWLEDGE_STANDARD_091_DRAIN_TIMEOUT')),deadlineMs);
      })]);
    }finally{
      if(timer!==undefined)clearTimeout(timer);
    }
    // An abort during native startup can reach here without a ready
    // profile. The caller rejoins after the existing runProfile settles.
    native??=closeReadyProfile();
    await native;
  };
}

/** How long a token minted ahead of the tap is used. Java gives it 60 s to open a session; this keeps 15 s spare. */
export const TOKEN_CACHE_MS=45000;
/** Matches VoiceToken.GAP_MS: Java refuses a second mint within 3 s. */
export const TOKEN_GAP_MS=3000;

/**
 * One Live token minted ahead of the voice tap. `prefetch(build)` mints with `build(at)` in the background; `take(build,
 * setup)` returns {token,url,setup}: the cached token and the setup it locks when it is under 45 s old and `build(at)`
 * still gives the same setup (so a changed plan, voice, persona or Telegram link drops it), else a fresh mint of `setup`
 * once the gap since the last mint has passed. A token is used once.
 */
export function createTokenCache({mint,clock=()=>Date.now(),ttlMs=TOKEN_CACHE_MS,gapMs=TOKEN_GAP_MS,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 let held=null,last=-Infinity;
 const fresh=entry=>clock()-entry.at<ttlMs;
 function prefetch(build){
  if(held&&fresh(held))return;
  if(clock()-last<gapMs)return;
  const at=clock(),setup=build(at),entry={at,setup,text:JSON.stringify(setup),promise:null};
  last=at;held=entry;
  entry.promise=Promise.resolve().then(()=>mint(setup));
  const settled=()=>{last=Math.max(last,clock());};
  entry.promise.then(settled,()=>{settled();if(held===entry)held=null;});
 }
 async function take(build,setup){
  const entry=held;held=null;
  if(entry&&fresh(entry)&&JSON.stringify(build(entry.at))===entry.text){
   try{const access=await entry.promise;if(fresh(entry))return {...access,setup:entry.setup};}catch{}
  }else if(entry){try{await entry.promise;}catch{}}
  const wait=gapMs-(clock()-last);
  if(wait>0)await sleep(wait);
  last=clock();
  return {...await mint(setup),setup};
 }
 return {prefetch,take,drop(){held=null;}};
}

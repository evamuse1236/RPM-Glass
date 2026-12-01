import test from 'node:test';
import assert from 'node:assert/strict';
import {createTokenCache,TOKEN_CACHE_MS} from './voice-token-cache.mjs';

function rig({fail=false}={}){
 let now=1000;const minted=[],slept=[];
 const cache=createTokenCache({
  mint:async setup=>{minted.push(setup);if(fail)throw new Error('Voice needs the internet. Check the connection.');return {token:`t${minted.length}`,url:'wss://live'};},
  clock:()=>now,gapMs:3000,sleep:async ms=>{slept.push(ms);now+=ms;},
 });
 return {cache,minted,slept,advance:ms=>{now+=ms;},plan:{v:1},voice:{v:'Puck'}};
}
const build=r=>at=>({prompt:`at ${at}`,plan:r.plan.v,voice:r.voice.v});

test('a token minted in the background is used on tap with the setup it locks', async () => {
 const r=rig();
 r.cache.prefetch(build(r));
 r.advance(2000);
 const access=await r.cache.take(build(r),{fresh:true});
 assert.equal(r.minted.length,1,'no second mint');
 assert.deepEqual(access,{token:'t1',url:'wss://live',setup:{prompt:'at 1000',plan:1,voice:'Puck'}},'the socket sends the setup the token locks');
 const again=await r.cache.take(build(r),{fresh:2});
 assert.equal(again.token,'t2','a token is used once');
 assert.deepEqual(again.setup,{fresh:2});
});

test('a mint still in flight is awaited, not repeated', async () => {
 const r=rig();
 r.cache.prefetch(build(r));
 r.cache.prefetch(build(r));
 const access=await r.cache.take(build(r),{});
 assert.equal(r.minted.length,1);
 assert.equal(access.token,'t1');
});

test('the cached token is dropped when the plan, voice or persona changes, or after 45 s', async () => {
 assert.equal(TOKEN_CACHE_MS,45000);
 for(const change of [r=>{r.plan.v=2;},r=>{r.voice.v='Kore';},r=>{r.advance(45000);}]){
  const r=rig();
  r.cache.prefetch(build(r));
  await Promise.resolve();
  r.advance(3000);change(r);
  const access=await r.cache.take(build(r),{now:true});
  assert.equal(r.minted.length,2,'a fresh mint');
  assert.deepEqual(access.setup,{now:true});
 }
});

test('a tap waits out the token gap since the last mint', async () => {
 const r=rig();
 r.cache.prefetch(build(r));
 r.advance(1000);r.plan.v=2;
 await r.cache.take(build(r),{});
 assert.deepEqual(r.slept,[3000],'waits 3 s from when the background mint settled (Java claims it in between)');
 r.cache.prefetch(build(r));
 assert.equal(r.minted.length,2,'no background mint inside the gap');
});

test('a background mint that failed falls back to a mint on tap', async () => {
 const r=rig({fail:true});
 r.cache.prefetch(build(r));
 r.advance(5000);
 await assert.rejects(r.cache.take(build(r),{}),/internet/);
 assert.equal(r.minted.length,2,'the tap tried again with its own setup');
});

test('the page gap and lifetime fit the Java token rules', async () => {
 const {readFileSync}=await import('node:fs');
 const java=readFileSync(new URL('../app/src/main/java/com/rpm/prototype/VoiceToken.java',import.meta.url),'utf8');
 const {TOKEN_GAP_MS}=await import('./voice-token-cache.mjs');
 assert.equal(Number(/GAP_MS=(\d+)/.exec(java)[1]),TOKEN_GAP_MS,'same gap as VoiceToken.GAP_MS');
 assert.ok(TOKEN_CACHE_MS<Number(/newSessionExpireTime",iso\(now\+(\d+)_?(\d*)L\)/.exec(java).slice(1).join('')),'used before the token can no longer open a session');
});

test('a dropped background mint that is still running is waited for before the gap is counted', async () => {
 let now=1000,finish;const minted=[],slept=[];
 const cache=createTokenCache({clock:()=>now,gapMs:3000,sleep:async ms=>{slept.push(ms);now+=ms;},
  mint:setup=>{minted.push(setup);if(minted.length===1)return new Promise(r=>{finish=()=>r({token:'t1',url:'u'});});return Promise.resolve({token:`t${minted.length}`,url:'u'});}});
 let plan=1;
 cache.prefetch(at=>({at,plan}));
 plan=2;
 const tap=cache.take(at=>({at,plan}),{plan:2});
 await new Promise(r=>setTimeout(r,0));now+=1500;finish();
 const access=await tap;
 assert.equal(access.token,'t2');
 assert.deepEqual(slept,[3000],'the gap counts from when Java took the first mint');
});

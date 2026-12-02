import test from 'node:test';
import assert from 'node:assert/strict';
import {installFakeDom,FakeElement} from './fake-dom.mjs';
import {MODE,N,CY,SAVED,FAILED,savedPath,failedPath,shape,inkLineNode,inkPlayer,inkDirector,wobblyRect} from './capture-ink.mjs';

const flat=(x0,x1)=>{const p=new Float32Array(2*N);for(let i=0;i<N;i++){p[2*i]=x0+(x1-x0)*i/(N-1);p[2*i+1]=CY;}return p;};
const points=d=>[...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);

test('each call phase has one string mode, and anything else is the still string', () => {
 assert.deepEqual({...MODE},{connecting:'listening',listening:'listening',working:'working',speaking:'speaking'});
});

test('a save folds the same string into a tick: one unbroken path of the same points, then back to a line (never a tick drawn over a line)', () => {
 const snap=flat(4,156),c={snap,x0:4,x1:156};
 const start=points(savedPath(0,c).d),held=points(savedPath(SAVED.fold+SAVED.hold/2,c).d),end=points(savedPath(SAVED.total,c).d);
 for(const p of [start,held,end])assert.equal(p.length,N,'one path, the same point count');
 assert.equal((savedPath(SAVED.fold,c).d.match(/M/g)||[]).length,1,'never a second stroke');
 const xs=held.map(p=>p[0]),ys=held.map(p=>p[1]);
 assert.ok(Math.max(...xs)-Math.min(...xs)<40,'the held tick is short');
 assert.ok(Math.max(...ys)-Math.min(...ys)>10,'and tall: it is a tick, not a line');
 const lowest=ys.indexOf(Math.max(...ys));
 assert.ok(lowest>5&&lowest<N/2,'its lowest point is the turn between the short arm and the long arm');
 assert.ok(savedPath(SAVED.fold+SAVED.hold/2,c).ok>.9,'it is the saved colour while held');
 assert.ok(Math.max(...end.map(p=>Math.abs(p[1]-CY)))<.5,'it unfolds back into a flat line');
});

test('a failed save snaps the string elastically: it pulls thin, breaks in two, and the halves spring back with a wobble', () => {
 const snap=flat(4,156),c={snap,x0:4,x1:156};
 const taut=failedPath(FAILED.stretch*.9,c);
 assert.equal(taut.broken,false);
 assert.equal((taut.d.match(/M/g)||[]).length,1,'one ribbon before the break');
 const lengths=[.2,.3,.4,.5].map(t=>{const r=failedPath(FAILED.stretch+t,c);assert.equal(r.broken,true);assert.equal((r.d.match(/M/g)||[]).length,2,'two halves');return r.pts[2*(N/2-1)];});
 const moves=lengths.slice(1).map((v,i)=>Math.sign(v-lengths[i]));
 assert.ok(moves.includes(1)&&moves.includes(-1),'the free end overshoots and comes back: elastic, not rigid');
 const end=failedPath(FAILED.total,c);
 assert.ok(end.err>.99,'it ends in the failed colour');
 assert.ok(end.pts[2*(N/2-1)]<80,'the left half has pulled back from the centre');
});

test('the string shapes stay inside the stage and centred on its line', () => {
 for(const mode of ['listening','working','speaking','idle'])for(let i=0;i<=20;i++){
  const [x,y]=shape(mode,i/20,{x0:4,x1:156,T:1.3,L:1,S:1});
  assert.ok(x>=-20&&x<=180,`${mode} x`);assert.ok(Math.abs(y-CY)<=20,`${mode} y`);
 }
 assert.deepEqual(shape('idle',.5,{x0:4,x1:156}),[80,CY]);
});

test('the frame loop runs only while the string moves; Reduce Motion draws each mode still', () => {
 installFakeDom();
 const frames=[];let now=0;
 const svg=inkLineNode();
 const player=inkPlayer(svg,{reduced:()=>false,frame:fn=>frames.push(fn),clock:()=>now,width:()=>160});
 assert.equal(frames.length,0,'at rest nothing runs');
 player.set('listening');
 assert.equal(frames.length,1);
 player.set('idle');
 for(let i=0;i<60&&frames.length;i++){now+=1/60;frames.shift()();}
 assert.equal(frames.length,0,'the loop stops once the string is still');
 const still=inkPlayer(inkLineNode(),{reduced:()=>true,frame:fn=>frames.push(fn),clock:()=>0,width:()=>160});
 still.set('speaking');still.saved();still.failed();
 assert.equal(frames.length,0,'Reduce Motion never animates');
});

test('after a failed snap the halves spring back together and the string leaves the failed colour, live or at rest', () => {
 installFakeDom();
 for(const mode of ['listening','idle']){
  const frames=[];let now=0;
  const svg=inkLineNode();
  const player=inkPlayer(svg,{reduced:()=>false,frame:fn=>frames.push(fn),clock:()=>now,width:()=>160});
  player.set(mode);player.failed();
  for(let i=0;i<120&&frames.length;i++){now+=1/60;frames.shift()();if(mode==='listening'&&now>2)break;}
  assert.equal(svg.dataset.ink,'',`${mode}: the failed colour clears`);
  assert.equal((svg.firstChild.getAttribute('d').match(/M/g)||[]).length,1,`${mode}: one unbroken string again`);
 }
});

test('the director folds on a save, snaps on a failed one, and never repeats a moment', () => {
 installFakeDom();
 const calls=[];
 const follow=inkDirector({set:m=>calls.push(m),saved:()=>calls.push('saved'),failed:()=>calls.push('failed')});
 follow({phase:'working',moment:{n:1,kind:'writing'}});
 follow({phase:'working',moment:{n:1,kind:'writing'}});
 follow({phase:'listening',moment:{n:2,kind:'oops'}});
 follow({});
 assert.deepEqual(calls,['saved','working','working','failed','listening','idle']);
});

test('a slip outline is a closed hand-drawn rounded rectangle, the same for the same seed', () => {
 const a=wobblyRect(352,64,20,7),b=wobblyRect(352,64,20,7),c=wobblyRect(352,64,20,8);
 assert.equal(a,b);assert.notEqual(a,c);
 assert.match(a,/^M[\d. -]+(Q[\d. -]+)+Z$/);
 for(const [x,y] of [...a.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m=>[+m[1],+m[2]])){assert.ok(x>-1&&x<353);assert.ok(y>-1&&y<65);}
 assert.ok(new FakeElement('svg'));
});

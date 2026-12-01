import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeLive} from './voice-native-live.mjs';

function rig(answer=async()=>({})){
 const calls=[],sent=[],closed=[],win={};
 const bridge={liveSend:(id,text)=>{sent.push([id,text]);return true;},liveClose:id=>closed.push(id)};
 const open=nativeLive({action:async(name,payload)=>{calls.push([name,payload]);return answer(name,payload);},bridge,win});
 return {open,calls,sent,closed,win};
}
const tick=()=>new Promise(r=>setTimeout(r,0));

test('the page asks Java to open the session with its setup and never sees a key or URL', async () => {
 const r=rig(),setup={model:'x'};
 const socket=r.open(setup);
 await tick();
 assert.equal(r.calls.length,1);
 const [name,payload]=r.calls[0];
 assert.equal(name,'liveOpen');
 assert.deepEqual(payload.setup,setup);
 assert.match(payload.id,/^[a-f0-9-]{36}$/);
 assert.equal(socket.readyState,0);
 let opened=0;const got=[];socket.onopen=()=>opened++;socket.onmessage=e=>got.push(e.data);
 socket.send('{"realtimeInput":{}}');
 assert.equal(r.sent.length,0,'nothing is sent before Java says open');
 r.win.rpmLive(payload.id,'open',null);
 assert.equal(socket.readyState,1);assert.equal(opened,1);
 r.win.rpmLive(payload.id,'message','{"setupComplete":{}}');
 assert.deepEqual(got,['{"setupComplete":{}}']);
 socket.send('{"realtimeInput":{}}');
 assert.deepEqual(r.sent,[[payload.id,'{"realtimeInput":{}}']]);
 r.win.rpmLive('someone-else','message','{}');
 assert.equal(got.length,1,'another session id is ignored');
 socket.close();
 assert.deepEqual(r.closed,[payload.id]);
 assert.equal(socket.readyState,3);
 r.win.rpmLive(payload.id,'message','{"late":1}');
 assert.equal(got.length,1,'nothing arrives after close');
});

test('a refused open, a missing key and a dropped socket close with a plain reason', async () => {
 const refused=rig(async()=>{throw new Error('Voice is starting. Try again in a few seconds.');});
 const a=refused.open({});const reasons=[];a.onclose=e=>reasons.push(e.reason);
 await tick();
 const missing=rig(async()=>({missingKey:true}));
 const b=missing.open({});b.onclose=e=>reasons.push(e.reason);
 await tick();
 const dropped=rig();
 const c=dropped.open({});c.onclose=e=>reasons.push(e.reason);
 await tick();
 dropped.win.rpmLive(dropped.calls[0][1].id,'close','Voice needs the internet. Check the connection.');
 assert.deepEqual(reasons,['Voice is starting. Try again in a few seconds.','Connect a Gemini key in Settings to talk to RPM.','Voice needs the internet. Check the connection.']);
 assert.equal(c.readyState,3);
});

test('an open can wait before it asks Java, and a close during the wait asks nothing', async () => {
 const r=rig();
 const s=r.open({},{after:30});
 await tick();
 assert.equal(r.calls.length,0,'nothing yet');
 await new Promise(res=>setTimeout(res,50));
 assert.equal(r.calls.length,1);
 const t=r.open({},{after:30});
 t.close();
 await new Promise(res=>setTimeout(res,50));
 assert.equal(r.calls.length,1,'a closed socket never opens');
 void s;
});

import {userMessage} from './user-message.mjs';

export const NO_KEY='Connect a Gemini key in Settings to talk to RPM.';

/**
 * The phone's Gemini Live socket, held by Java (`NativeLive`). `nativeLive({action,bridge,win})` returns `open(setup)`,
 * which gives a WebSocket-like object for `startVoice({live})`: Java checks the setup, opens the socket with the key and
 * sends the setup itself, so this page never sees the key or the URL. Events arrive through `win.rpmLive(id,kind,text)`.
 */
export function nativeLive({action,bridge=globalThis.RpmNative,win=globalThis.window}){
 const sessions=new Map();
 win.rpmLive=(id,kind,text)=>{
  const socket=sessions.get(id);
  if(!socket)return;
  if(kind==='open'){socket.readyState=1;socket.onopen?.();}
  else if(kind==='message')socket.onmessage?.({data:text});
  else if(kind==='close')socket.end(text);
 };
 /** `after` ms: wait before asking Java (Java opens at most one session every 3 s). */
 return function open(setup,{after=0}={}){
  const id=crypto.randomUUID();
  const socket={
   readyState:0,onopen:null,onmessage:null,onclose:null,
   send(text){if(socket.readyState===1)bridge?.liveSend(id,text);},
   close(){if(socket.readyState===3)return;socket.readyState=3;sessions.delete(id);bridge?.liveClose(id);},
   end(reason){if(socket.readyState===3)return;socket.readyState=3;sessions.delete(id);bridge?.liveClose(id);socket.onclose?.({reason:reason||'The voice connection closed.'});},
  };
  sessions.set(id,socket);
  const wait=after>0?new Promise(r=>setTimeout(r,after)):Promise.resolve();
  wait.then(()=>socket.readyState===3?null:action('liveOpen',{id,setup})).then(reply=>{if(reply?.missingKey)socket.end(NO_KEY);},error=>socket.end(userMessage(error)));
  return socket;
 };
}

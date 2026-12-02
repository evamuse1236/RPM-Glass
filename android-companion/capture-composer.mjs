// The Capture composer (Scribble): one row inside a paper bar. Left to right: More, the stage, then the keyboard
// switch and Hang up in voice mode, or the field, the mic (back to voice) and Send in typing mode. The stage holds
// the call's word and the ink string (capture-ink.mjs) that listens, thinks, talks, folds into a tick on a save and
// snaps on a failed one.
import {inkLineNode,inkPlayer,inkDirector,FAILED,SAVED} from './capture-ink.mjs';

const MAX_LINES=6;
const ONE='one',MANY='many';

export function installComposer({onSubmit,onInput,onVoice,onStage=onVoice,onType=()=>{}}){
 const $=id=>document.getElementById(id);
 const form=$('composer'),message=$('message'),panel=$('panel');
 message.setAttribute('enterkeyhint','send');

 // Past one line the field rounds its corners less, as in Gemini, and Send stays on
 // the last line. It returns to one line only when the text is shorter than when
 // it grew, so the shape never flickers between the two.
 let grewAt=0;
 const fit=()=>{
  // Six lines at the current text size, then the field scrolls.
  const style=getComputedStyle(message);
  const line=parseFloat(style.lineHeight)||24,padding=(parseFloat(style.paddingTop)||0)+(parseFloat(style.paddingBottom)||0);
  const max=line*MAX_LINES+padding;
  const measure=()=>{
   message.style.height='auto';
   // Empty is always one line; a long placeholder is cut, not wrapped.
   return message.value?Math.min(message.scrollHeight,max):line+padding;
  };
  const wraps=height=>height>line+padding+2;
  let height=measure();
  if(form.dataset.lines!==MANY&&wraps(height)){form.dataset.lines=MANY;grewAt=message.value.length;height=measure();}
  else if(form.dataset.lines===MANY&&message.value.length<grewAt){
   form.dataset.lines=ONE;height=measure();
   if(wraps(height)){form.dataset.lines=MANY;height=measure();}
  }
  message.style.height=height+'px';
  message.style.overflowY=message.scrollHeight>max?'auto':'hidden';
  panel.dataset.hasText=String(!!message.value.trim());
 };
 message.addEventListener('input',()=>{fit();onInput(message.value);});
 form.addEventListener('submit',e=>{
  e.preventDefault();
  const text=message.value;
  if(text.trim())onSubmit(text);
  message.focus({preventScroll:true});
 });
 // Enter sends; Shift+Enter keeps a line break. Android IMEs report Enter as
 // an insertLineBreak input rather than a keydown, so handle both.
 let shiftEnter=false;
 message.addEventListener('keydown',e=>{
  shiftEnter=e.key==='Enter'&&e.shiftKey;
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}
 });
 message.addEventListener('keyup',()=>{shiftEnter=false;});
 message.addEventListener('beforeinput',e=>{
  if(e.inputType==='insertLineBreak'&&!e.isComposing&&!shiftEnter){e.preventDefault();form.requestSubmit();}
 });
 const dictate=$('dictate'),stage=$('stage'),keys=$('keys'),word=$('stage-word');
 const line=inkLineNode(document);
 stage.append(line);
 const player=inkPlayer(line),follow=inkDirector(player);
 let failUntil=0,modeTimer=0,seenMoment=0,markedMoment=0,markUntil=0,markWord='',markTimer=0,lastState={};
 const setMode=next=>{clearTimeout(modeTimer);panel.dataset.mode=next;};
 /** Typing mode, but only once a failed save's snap has played. */
 const toType=()=>{const wait=failUntil-Date.now();if(wait>0){clearTimeout(modeTimer);modeTimer=setTimeout(()=>setMode('type'),wait);}else setMode('type');};
 dictate.addEventListener('pointerdown',e=>{if(document.activeElement===message)e.preventDefault();});
 dictate.addEventListener('click',onVoice);
 stage.addEventListener('click',onStage);
 keys.addEventListener('click',()=>{setMode('type');onType();message.focus({preventScroll:true});});
 message.addEventListener('focus',()=>{if(panel.dataset.voice!=='on')setMode('type');});
 fit();
 // Android text zoom and width changes alter line wrapping without input events.
 window.addEventListener('rpm-settings-refresh',fit);
 window.addEventListener('rpm-phone-status',fit);
 document.fonts?.ready.then(fit);
 let width=0;
 new ResizeObserver(([entry])=>{
  const next=Math.round(entry.contentRect.width);
  if(next!==width){width=next;fit();}
 }).observe(form);
 return {
  fit,
  /** Put text in the field without sending it, keeping the caret at the end. */
  set(text,{focus=true}={}){
   if(text)toType();
   message.value=text;
   message.dispatchEvent(new Event('input',{bubbles:true}));
   if(focus){
    message.focus({preventScroll:true});
    message.setSelectionRange(text.length,text.length);
   }
  },
  append(text){
   this.set([message.value.trimEnd(),text].filter(Boolean).join(' '));
  },
  voice(state){
   const was=player.mode;
   if(state?.moment?.kind==='oops'&&state.moment.n!==seenMoment)failUntil=Date.now()+FAILED.total*1000;
   seenMoment=state?.moment?.n;
   showVoice(panel,dictate,state);follow(state);
   const live=LIVE.has(state?.phase);
   if(live&&was==='idle')setMode('voice');
   if(state?.moment&&state.moment.n!==markedMoment){markedMoment=state.moment.n;markUntil=Date.now()+(state.moment.kind==='oops'?FAILED.total+1:SAVED.fold+SAVED.hold)*1000;markWord=state.moment.kind==='oops'?'Not saved':'Saved';clearTimeout(markTimer);markTimer=setTimeout(()=>this.voice(lastState),markUntil-Date.now()+20);}
   lastState=state;
   const text=Date.now()<markUntil?markWord:WORDS[live?state.phase:'idle'];
   if(word.textContent!==text)word.textContent=text;
   stage.setAttribute('aria-label',live?(state.phase==='speaking'?'Stop RPM talking':text):'Tap to talk');
  },
  /** 'voice' shows the stage and the keyboard switch; 'type' shows the field, the mic and Send. */
  mode(next){if(next==='type')toType();else setMode(next);},
  get modeNow(){return panel.dataset.mode;},
  level(value){player.level(value);},
 };
}

const LIVE=new Set(['connecting','listening','working','speaking']);
/** The stage's word for each call phase; at rest it invites a tap. */
export const WORDS=Object.freeze({connecting:'Getting ready',listening:'Listening',working:'Saving',speaking:'RPM is talking',idle:'Tap to talk'});

/**
 * While a session is open Send stays hidden and the voice button is "Hang up": a tap while RPM speaks only cuts the
 * speech. The stage's ink string (capture-ink.mjs) shows the call's phase.
 */
export function showVoice(panel,dictate,{phase=null,listening=false,busy=false}={}){
 const live=LIVE.has(phase);
 panel.dataset.voice=live||listening?'on':'off';
 dictate.setAttribute('aria-label',live?'Hang up':'Voice input');
 dictate.disabled=busy||listening;
}

/** A tap on the voice button: it starts voice, or cuts RPM's speech, or hangs up. */
export const orbTap=(voiceMode,start)=>()=>voiceMode.active()?voiceMode.stop():start();
/** A tap on the stage: it starts voice at rest and cuts RPM's speech; while you talk or RPM saves it does nothing. */
export const stageTap=(voiceMode,start)=>()=>{if(!voiceMode.active())return start();if(voiceMode.live?.phase==='speaking')voiceMode.stop();};

/** Android's speech recognizer runs in its own system dialog and returns only final text. */
export function listeningCard(el){
 const card=el('section','card enter listening');
 card.setAttribute('role','status');
 const mic=el('span','ms fill','mic');
 mic.setAttribute('aria-hidden','true');
 card.append(mic,el('p','card-title','Listening'),el('p','quiet','Speak in the voice input window. Your words appear in the bar so you can check them before sending.'));
 return card;
}

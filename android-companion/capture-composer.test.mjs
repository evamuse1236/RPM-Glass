import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installFakeDom,FakeElement} from './fake-dom.mjs';
import {installComposer,showVoice,orbTap,stageTap} from './capture-composer.mjs';
import {installSheet} from './capture-sheet.mjs';
import {createVoiceMode} from './capture-voice.mjs';

const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const html=read('index.html'),css=read('capture.css');
const panelHtml=html.slice(html.indexOf('<section id="panel"'),html.indexOf('</section>',html.indexOf('<section id="panel"')));
const styled=node=>{const props={};return Object.assign(node,{style:{props,setProperty(k,v){props[k]=v;}}});};
const tick=()=>new Promise(r=>setTimeout(r,0));

/** A fake DOM whose new elements carry a style. Reduce Motion is on, so the drop draws each mode still. */
function styledDom(){
 const doc=installFakeDom();
 const create=doc.createElement;
 doc.createElement=tag=>styled(create(tag));
 doc.documentElement.dataset.reduceMotion='true';
 return doc;
}

/** The composer's own elements, wired the way index.html wires them. */
function composerDom(){
 const doc=styledDom();
 const ids={};
 const make=(tag,id)=>{const node=styled(new FakeElement(tag));node.id=id;ids[id]=node;return node;};
 const panel=make('section','panel'),form=make('form','composer'),message=make('textarea','message'),dictate=make('button','dictate'),send=make('button','send');
 const stage=make('button','stage'),word=make('span','stage-word'),keys=make('button','keys'),more=make('button','more');
 stage.append(word);panel.dataset.mode='type';
 const go=new FakeElement('div');go.className='go';go.append(keys,dictate,send);
 form.append(more,stage,message,go);panel.append(form);
 Object.assign(message,{scrollHeight:24});
 doc.getElementById=id=>ids[id]??null;
 globalThis.getComputedStyle=()=>({lineHeight:'24px',paddingTop:'12px',paddingBottom:'12px'});
 globalThis.window={addEventListener(){}};
 globalThis.ResizeObserver=class{observe(){}};
 return ids;
}

test('the composer is one row: More, the stage or the field, then the voice slots; no tab on top of the bar', () => {
 assert.doesNotMatch(panelHtml,/bar-row|more_vert|arrow_upward/);
 assert.match(panelHtml,/<form id="composer"[^>]*>\s*<button id="more"[\s\S]*<button id="stage"[\s\S]*<textarea id="message"[^>]*>[\s\S]*<div class="go">\s*<button id="keys"[^>]*>[\s\S]*keyboard[\s\S]*<button id="dictate"[^>]*>[\s\S]*mic[\s\S]*call_end[\s\S]*<button id="send"[^>]*>[\s\S]*>send</);
 assert.doesNotMatch(css,/\.handle\{[^}]*translate:-50% -100%/,'More is not a tab over the bar');
 const {panel,message,stage}=composerDom();
 const inputs=[];
 installComposer({onSubmit(){},onInput:v=>inputs.push(v),onVoice(){}});
 const line=stage.querySelector('.ink-line');
 assert.ok(line,'the ink string sits in the stage');
 assert.equal(line.dataset.mode,'idle','at rest the string is still');
 assert.equal(panel.dataset.hasText,'false');
 message.value='Call mom';
 message.dispatch('input');
 assert.equal(panel.dataset.hasText,'true');
 assert.deepEqual(inputs,['Call mom']);
 message.value='  ';
 message.dispatch('input');
 assert.equal(panel.dataset.hasText,'false','spaces alone keep Send away');
 for(const hide of ['.bar[data-mode=voice] #message,.bar[data-mode=voice] .send{display:none}','.bar[data-mode=voice][data-voice=off] .voice-go{display:none}','.bar[data-mode=type] .stage,.bar[data-mode=type] .keys{display:none}','.bar[data-mode=type][data-has-text=false] .send{display:none}'])
  assert.ok(css.includes(hide),`${hide}`);
});

test('the keyboard switch goes to typing and ends the call; a call going live goes back to voice; words put in go to typing', () => {
 const {panel,keys,message}=composerDom();
 let typed=0;
 const composer=installComposer({onSubmit(){},onInput(){},onVoice(){},onType:()=>{typed++;}});
 composer.mode('voice');
 assert.equal(panel.dataset.mode,'voice');
 keys.click();
 assert.equal(panel.dataset.mode,'type');
 assert.equal(typed,1,'the app hangs up');
 composer.voice({phase:'connecting'});
 assert.equal(panel.dataset.mode,'voice','a call opening shows the stage');
 composer.voice({});
 assert.equal(panel.dataset.mode,'voice','a call ending stays in voice mode: "Tap to talk"');
 composer.set('Call the bank',{focus:false});
 assert.equal(panel.dataset.mode,'type','kept words go to the field');
 assert.equal(message.value,'Call the bank');
});

test('the handle is a labelled 48dp button: a tap opens the planner, a hold or right click opens More', async () => {
 const more=html.match(/<button id="more"[^>]*>.*?<\/button>/)?.[0]??'';
 for(const attr of ['aria-label="Open planner"','aria-description="Hold for more"','aria-haspopup="dialog"','aria-expanded="false"','aria-controls="sheet"'])assert.ok(more.includes(attr),attr);
 assert.match(more,/<svg class="chev"[^>]*>.*class="up".*class="dn"/,'a hand-drawn chevron that redraws pointing down');
 assert.match(css,/\n\.go>button,\.handle\{[^}]*inline-size:48px;block-size:48px/,'a 48dp target inside the bar');
 const doc=installFakeDom();
 const ids={sheet:new FakeElement('section'),scrim:new FakeElement('div'),more:new FakeElement('button')};
 ids.sheet.hidden=true;ids.scrim.hidden=true;
 const docListeners={};
 doc.getElementById=id=>ids[id];doc.addEventListener=(type,fn)=>{(docListeners[type]??=[]).push(fn);};
 let planner=0;
 installSheet({platform:{openPlans:()=>{planner++;}},setView(){}});
 ids.more.click();
 assert.equal(planner,1,'a tap opens the planner');
 assert.equal(ids.sheet.hidden,true,'a tap does not open More');
 ids.more.dispatch('pointerdown',{button:0,clientX:10,clientY:10});
 await new Promise(r=>setTimeout(r,450));
 assert.equal(ids.sheet.hidden,false,'a hold opens More');
 assert.equal(ids.more.getAttribute('aria-expanded'),'true');
 ids.more.click();
 assert.equal(planner,1,'the click that ends the hold does not open the planner');
 assert.equal(ids.sheet.hidden,false);
 ids.more.click();
 assert.equal(ids.sheet.hidden,true,'a tap while More is open closes it');
 ids.more.dispatch('pointerdown',{button:0,clientX:10,clientY:10});
 for(const fn of docListeners.pointerup??[])fn({});
 await new Promise(r=>setTimeout(r,450));
 assert.equal(ids.sheet.hidden,true,'a short press is a tap, not a hold');
 ids.more.dispatch('contextmenu',{preventDefault(){}});
 assert.equal(ids.sheet.hidden,false,'a right click opens More');
});

test('while a session is open the ink string follows the call: Hang up, the stage word, a fold to a tick on a save, an elastic snap on a failed one', async () => {
 const {panel,dictate,stage,['stage-word']:word}=composerDom();
 const composer=installComposer({onSubmit(){},onInput(){},onVoice(){}});
 const line=stage.querySelector('.ink-line');
 composer.voice({phase:'connecting'});
 assert.equal(line.dataset.mode,'listening','the string listens as the call opens');
 assert.equal(word.textContent,'Getting ready');
 composer.voice({phase:'listening'});
 assert.equal(panel.dataset.voice,'on');
 assert.equal(word.textContent,'Listening');
 assert.equal(dictate.getAttribute('aria-label'),'Hang up');
 assert.equal(dictate.disabled,false,'you can tap it to hang up');
 composer.voice({phase:'working'});
 assert.equal(line.dataset.mode,'working');
 assert.equal(word.textContent,'Saving');
 composer.voice({phase:'working',moment:{n:1,kind:'writing'}});
 assert.equal(line.dataset.saved,'1','a save folds the string into a tick');
 assert.equal(word.textContent,'Saved','the word agrees with the tick');
 composer.voice({phase:'working',moment:{n:1,kind:'writing'}});
 assert.equal(line.dataset.saved,'1','the same save never ticks twice');
 composer.voice({phase:'listening',moment:{n:2,kind:'oops'}});
 assert.equal(line.dataset.saved,'1','a failed save plays no tick');
 assert.equal(line.dataset.failed,'1','a failed save snaps the string');
 assert.equal(word.textContent,'Not saved','the word agrees with the snap');
 composer.voice({phase:'speaking'});
 assert.equal(line.dataset.mode,'speaking');
 assert.equal(stage.getAttribute('aria-label'),'Stop RPM talking');
 composer.voice({});
 assert.equal(panel.dataset.voice,'off');
 assert.equal(line.dataset.mode,'idle','the string is still again when the call ends');
 await new Promise(r=>setTimeout(r,(0.9+1)*1000+60));
 assert.equal(word.textContent,'Tap to talk','the mark word gives way to the phase word once the snap has played');
 assert.equal(dictate.getAttribute('aria-label'),'Voice input');

 let stopped=0,started=0,release;
 const gate=new Promise(r=>{release=r;});
 const start=({onChange})=>{
  queueMicrotask(()=>onChange({phase:'listening',heard:'Call mom',changes:[],wordsReady:false}));
  return {stop(){stopped++;},cancel(){},done:gate.then(()=>({heard:'',said:'',changes:[],errors:[],failed:'stop'}))};
 };
 const platform={voiceData:()=>({}),voiceRows:()=>[],action:async()=>null,saveWith:async()=>true};
 const voice=createVoiceMode({platform,conversationId:()=>'c',onChange(){},afterSave(){},start,doc:null,win:{}});
 const tap=orbTap(voice,()=>{started++;voice.begin();});
 tap();
 await new Promise(r=>setTimeout(r,0));
 assert.equal(voice.active(),true);
 assert.equal(started,1);
 tap();
 assert.equal(stopped,1,'a tap on the live orb stops the ramble');
 assert.equal(started,1,'and never starts a second one');
 release();
});

test('the live card carries no drop and no Stop: the composer button does both', async () => {
 styledDom();
 let release;
 const gate=new Promise(r=>{release=r;});
 const start=({onChange})=>{
  queueMicrotask(()=>onChange({phase:'listening',heard:'Call mom',changes:[],wordsReady:false}));
  return {stop(){},cancel(){},done:gate.then(()=>({heard:'',said:'',changes:[],errors:[],failed:'stop'}))};
 };
 const platform={voiceData:()=>({}),voiceRows:()=>[],action:async()=>null,saveWith:async()=>true};
 const voice=createVoiceMode({platform,conversationId:()=>'c',onChange(){},afterSave(){},start,doc:null,win:{}});
 voice.begin();
 await new Promise(r=>setTimeout(r,0));
 const [node]=voice.cards();
 assert.equal(node.querySelector('.drop'),null);
 assert.equal(node.querySelectorAll('button').length,0);
 release();
});

test('showVoice keeps the button tappable through a whole session, so a tap while RPM speaks cuts the speech; never while a reply is busy', () => {
 const panel=new FakeElement('section'),dictate=new FakeElement('button');
 for(const phase of ['connecting','listening','working','speaking']){
  showVoice(panel,dictate,{phase});
  assert.equal(dictate.disabled,false,phase);
  assert.equal(dictate.getAttribute('aria-label'),'Hang up');
 }
 showVoice(panel,dictate,{busy:true});
 assert.equal(dictate.disabled,true);
 showVoice(panel,dictate,{});
 assert.equal(dictate.disabled,false);
});

test('a tap on the stage starts voice at rest and cuts RPM while it talks; while you talk or RPM saves it does nothing', () => {
 let started=0,stopped=0,phase=null;
 const voice={active:()=>phase!=null,live:{get phase(){return phase;}},stop(){stopped++;}};
 Object.defineProperty(voice,'live',{get:()=>({phase})});
 const tap=stageTap(voice,()=>{started++;});
 tap();assert.equal(started,1);
 for(phase of ['connecting','listening','working']){tap();}
 assert.equal(stopped,0);assert.equal(started,1);
 phase='speaking';tap();
 assert.equal(stopped,1);
});

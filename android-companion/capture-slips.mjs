/**
 * Scribble slips: every Capture card, the bar and the More sheet are paper drawn in ink. Each slip gets one SVG layer
 * behind its content (hard shadow, paper, ink edge), so text and icons never move. The edge "boils" (swaps between
 * three pre-drawn frames every 150ms) while the bar is live and for 900ms after a card enters. Hand marks (dividers,
 * strikes, the receipt's tick) are drawn once and stay still.
 */
import {wobblyRect,WAVY,DIVIDER,TICK} from './capture-ink.mjs';
import {reducedMotion} from './capture-presentation.mjs';

const SVGNS='http://www.w3.org/2000/svg';
export const BOIL_MS=150;
export const CARD_BOIL_MS=900;
/** Slips: what gets an ink outline. Dashed slips (nothing was written) get a still 1px dashed edge and no shadow. */
export const SLIPS='.card,#panel,#sheet';
/** Rows that get a hand divider above them, picked from WAVY by row index. */
export const RULED='.agenda-row+.agenda-row,.history-row~.history-row,.chip-item+.chip-item,.voice-fold.open+.voice-table,.sheet-row+.sheet-row';
/** Words a strike draws through: a moved-to-Trash voice row (line-clamped text uses a CSS line-through). */
export const STRUCK='.voice-row.gone .voice-title';
/** Ticks drawn in place of a filled check icon. */
export const TICKED='.receipt>.kicker,.saved>.kicker,.kept-words';

const svg=(doc,cls,box)=>{const n=doc.createElementNS(SVGNS,'svg');n.classList.add(cls);n.setAttribute('aria-hidden','true');if(box)n.setAttribute('viewBox',box);return n;};
const path=(doc,cls,d)=>{const n=doc.createElementNS(SVGNS,'path');if(cls)n.classList.add(cls);if(d)n.setAttribute('d',d);return n;};

function seedOf(node){let h=7;for(const c of String(node.dataset?.replyKey??node.id??node.className))h=(h*31+c.charCodeAt(0))|0;return Math.abs(h)%997+1;}

/** Adds the ink layer to `node` once. Returns its record. */
export function inkSlip(node,doc=node.ownerDocument??globalThis.document){
 if(node.__slip)return node.__slip;
 const layer=svg(doc,'slip-ink');
 const shadow=path(doc,'slip-shadow'),paper=path(doc,'slip-paper'),edge=path(doc,'slip-edge');
 if(!node.classList.contains('forming'))edge.setAttribute('pathLength','1');
 layer.append(shadow,paper,edge);
 node.insertBefore(layer,node.firstChild);
 node.classList.add('inked');
 const slip={node,layer,paths:[shadow,paper,edge],frames:null,key:'',frame:0,seed:seedOf(node),boilUntil:0};
 node.__slip=slip;
 return slip;
}

/** Redraws a slip's three frames when its size changed. */
export function drawSlip(slip,frame=slip.frame){
 const {node}=slip,w=node.offsetWidth,h=node.offsetHeight;
 if(!w||!h)return false;
 const r=node.id==='panel'||node.id==='sheet'?20:Math.min(20,h/2),key=`${w}x${h}`;
 if(key!==slip.key){
  slip.key=key;
  slip.frames=[0,1,2].map(i=>wobblyRect(w-2,h-2,r,slip.seed*3+i).replace(/-?\d+\.\d/g,v=>(Number(v)+1).toFixed(1)));
  slip.layer.setAttribute('viewBox',`0 0 ${w} ${h}`);
 }
 slip.frame=frame;
 for(const p of slip.paths)p.setAttribute('d',slip.frames[frame]);
 return true;
}

function rule(doc,node,i){
 if(node.querySelector(':scope>.ink-rule'))return;
 const s=svg(doc,'ink-rule','0 0 340 8');s.setAttribute('preserveAspectRatio','none');
 s.append(path(doc,'',DIVIDER[i%3]));
 node.insertBefore(s,node.firstChild);
}
function strike(doc,node,i){
 if(node.querySelector(':scope>.ink-strike'))return;
 const s=svg(doc,'ink-strike','0 0 100 8');s.setAttribute('preserveAspectRatio','none');
 const p=path(doc,'',WAVY[(i+1)%3]);p.setAttribute('pathLength','1');
 s.append(p);node.append(s);
}
function tick(doc,node){
 if(node.querySelector(':scope>.ink-tick'))return;
 const s=svg(doc,'ink-tick','0 0 24 24'),p=path(doc,'',TICK);p.setAttribute('pathLength','1');
 s.append(p);node.insertBefore(s,node.firstChild);
}

/** Draws the hand marks inside `root` that are not drawn yet. */
export function markUp(root,doc=root.ownerDocument??globalThis.document){
 let i=0;
 for(const n of root.querySelectorAll(RULED))rule(doc,n,i++);
 for(const n of root.querySelectorAll(STRUCK))strike(doc,n,i++);
 for(const n of root.querySelectorAll(TICKED))tick(doc,n);
}

/**
 * Keeps every slip on the page inked. Cards are found as they are added; the bar boils while a call is live
 * (`data-voice=on`). Under Reduce Motion nothing boils and marks show already drawn (CSS).
 */
export function installSlips({doc=globalThis.document,reduced=reducedMotion,every=globalThis.setInterval?.bind(globalThis),stop=globalThis.clearInterval?.bind(globalThis),now=()=>Date.now()}={}){
 const slips=new Set();
 let timer=null;
 const resize=globalThis.ResizeObserver?new ResizeObserver(entries=>{for(const e of entries)if(e.target.__slip)drawSlip(e.target.__slip);}):null;
 const boiling=s=>!reduced()&&(s.node.id==='panel'?s.node.dataset.voice==='on':s.boilUntil>now());
 function tickBoil(){
  let any=false;
  for(const s of slips){
   if(!s.node.isConnected){slips.delete(s);resize?.unobserve(s.node);continue;}
   if(boiling(s)){any=true;drawSlip(s,(s.frame+1)%3);}
   else if(s.frame){drawSlip(s,0);}
  }
  if(!any&&timer!=null){stop(timer);timer=null;}
 }
 function wake(){if(timer==null&&every&&[...slips].some(boiling))timer=every(tickBoil,BOIL_MS);}
 function adopt(node){
  if(node.__slip&&slips.has(node.__slip))return;
  const s=inkSlip(node,doc);
  slips.add(s);
  if(node.classList.contains('card'))s.boilUntil=now()+CARD_BOIL_MS;
  drawSlip(s);resize?.observe(node);
 }
 function scan(){
  for(const n of doc.querySelectorAll(SLIPS))adopt(n);
  for(const host of doc.querySelectorAll('#content,#forming,#sheet'))markUp(host,doc);
  wake();
 }
 scan();
 const watch=globalThis.MutationObserver?new MutationObserver(scan):null;
 for(const id of ['content','forming']){const host=doc.getElementById(id);if(host)watch?.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});}
 const panel=doc.getElementById('panel');
 if(panel)watch?.observe(panel,{attributes:true,attributeFilter:['data-voice']});
 return {scan,slips,get boiling(){return timer!=null;}};
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {installFakeDom,FakeElement} from './fake-dom.mjs';
import {inkSlip,drawSlip,markUp,installSlips,CARD_BOIL_MS} from './capture-slips.mjs';

const sized=(node,w,h)=>Object.assign(node,{offsetWidth:w,offsetHeight:h,isConnected:true});

test('a slip gets one ink layer behind its content (shadow, paper, edge), once', () => {
 installFakeDom();
 const card=sized(new FakeElement('section'),352,120);
 card.className='card enter receipt';
 const text=new FakeElement('p');card.append(text);
 const slip=inkSlip(card);
 assert.equal(inkSlip(card),slip,'inking twice adds nothing');
 assert.equal(card.children[0],slip.layer,'the ink sits first, behind the words');
 assert.ok(card.classList.contains('inked'));
 assert.equal(slip.paths.length,3);
 assert.ok(drawSlip(slip));
 assert.match(slip.paths[2].getAttribute('d'),/^M.*Z$/);
 const d=slip.paths[2].getAttribute('d');
 drawSlip(slip,1);
 assert.notEqual(slip.paths[2].getAttribute('d'),d,'each boil frame is its own drawing');
});

test('hand marks are drawn once: dividers between rows, a strike through a trashed voice row, a tick on a receipt', () => {
 installFakeDom();
 const root=new FakeElement('div');
 const rows=[0,1].map(()=>{const r=new FakeElement('div');r.className='history-row';root.append(r);return r;});
 const row=new FakeElement('div');row.className='voice-row gone';const title=new FakeElement('span');title.className='voice-title';row.append(title);root.append(row);
 const receipt=new FakeElement('section');receipt.className='card receipt';const kicker=new FakeElement('p');kicker.className='kicker';receipt.append(kicker);root.append(receipt);
 markUp(root);markUp(root);
 assert.equal(rows[0].querySelectorAll('.ink-rule').length,0,'no rule above the first row');
 assert.equal(rows[1].querySelectorAll('.ink-rule').length,1);
 assert.equal(title.querySelectorAll('.ink-strike').length,1);
 assert.equal(kicker.querySelectorAll('.ink-tick').length,1);
});

test('a card boils for 900ms after it enters; the bar boils only while a call is live; Reduce Motion never boils', () => {
 const doc=installFakeDom();
 let now=1000,timer=null;
 const card=sized(new FakeElement('section'),352,80);card.className='card enter';
 const panel=sized(new FakeElement('section'),352,64);panel.id='panel';panel.dataset.voice='off';
 doc.querySelectorAll=sel=>sel.includes('.card')?[card,panel]:[];
 doc.getElementById=()=>null;
 const slips=installSlips({doc,reduced:()=>false,every:fn=>{timer=fn;return 1;},stop:()=>{timer=null;},now:()=>now});
 assert.ok(slips.boiling,'a new card boils');
 now+=CARD_BOIL_MS+1;timer();
 assert.equal(slips.boiling,false,'it settles on frame 1 and the loop stops');
 panel.dataset.voice='on';slips.scan();
 assert.ok(slips.boiling,'the live bar boils');
 const still=installSlips({doc,reduced:()=>true,every:()=>{throw new Error('no loop under Reduce Motion');},stop(){},now:()=>now});
 assert.equal(still.boiling,false);
});

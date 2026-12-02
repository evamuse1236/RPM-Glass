/**
 * Scribble ink: one ink string in the composer is your voice, RPM's thinking and the saved tick. It is one SVG path
 * with the same point count in every frame, so every change is a morph of the same string: a save folds it into a
 * tick, a failed save snaps it elastically in two. Also the hand-drawn outlines and marks the Capture cards use.
 */
import {reducedMotion} from './capture-presentation.mjs';

export const N=96;
export const CY=20;
const TAU=Math.PI*2;
const clamp=x=>x<0?0:x>1?1:x;
const ss=(a,b,x)=>{const k=clamp((x-a)/(b-a));return k*k*(3-2*k);};
const io=x=>{x=clamp(x);return x<.5?4*x*x*x:1-(-2*x+2)**3/2;};
const f1=v=>v.toFixed(1),f2=v=>v.toFixed(2);

/** A call phase as the string's mode. Anything else is the still string ("Tap to talk"). */
export const MODE=Object.freeze({connecting:'listening',listening:'listening',working:'working',speaking:'speaking'});

const A=11,R=2.3,SW=268.4*Math.PI/180,B=24,H0=Math.PI/4,LC=A+R*SW+B,BEND=SW-TAU;
function walk(p,len,k,swing){
 const ds=len/(N-1),g=k*k*(3-2*k),turn=TAU+BEND*k,rr=R*g,lo=rr*turn,Lk=A+lo+B;
 let x=0,y=0,mx=0,my=0;
 for(let i=0;i<N;i++){
  if(i){const s=(i-.5)/(N-1)*Lk,h=H0*k+(s<A?0:s<A+lo?(s-A)/rr:turn)+(s>A+lo?swing:0);x+=Math.cos(h)*ds;y+=Math.sin(h)*ds;}
  p[2*i]=x;p[2*i+1]=y;mx+=x;my+=y;
 }
 mx/=N;my/=N;for(let i=0;i<N;i++){p[2*i]-=mx;p[2*i+1]-=my;}
}
const TICK_OFFSET=(()=>{const q=new Float32Array(2*N);walk(q,LC,1,0);let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;
 for(let i=0;i<N;i++){a=Math.min(a,q[2*i]);b=Math.max(b,q[2*i]);c=Math.min(c,q[2*i+1]);d=Math.max(d,q[2*i+1]);}return[-(a+b)/2,-(c+d)/2];})();

/** Seconds: the string folds into the tick, holds it, then unfolds back. */
export const SAVED=Object.freeze({fold:.55,hold:.9,unfurl:.32,total:1.77});
/** Seconds: a short stretch, then the two halves spring back from the break. */
export const FAILED=Object.freeze({stretch:.15,total:.9});

const tmp=new Float32Array(2*N);
/** The saved fold at `t` seconds from `snap` (the string as it was) into a tick centred on the line. */
export function savedPath(t,{snap,x0,x1}){
 const Lf=x1-x0,cx=(x0+x1)/2,tu=t-SAVED.fold-SAVED.hold;let k,len,sw=0,ok;
 if(tu<0){k=io((t-.06)/.44);len=Lf+(LC-Lf)*io(t/.32);const ts=t-.38;sw=ts>0?.16*Math.exp(-ts/.1)*Math.sin(TAU*ts/.24):0;ok=ss(.1,.5,t);}
 else{const e=io(tu/SAVED.unfurl);k=1-e;len=LC+(Lf-LC)*e;ok=1-e;}
 walk(tmp,len,k,sw);
 const w=ss(0,.15,t),ox=cx+k*TICK_OFFSET[0],oy=CY+k*TICK_OFFSET[1],pts=new Float32Array(2*N);let d='';
 for(let i=0;i<N;i++){
  const x=tmp[2*i]+ox,y=tmp[2*i+1]+oy;
  pts[2*i]=snap[2*i]+(x-snap[2*i])*w;pts[2*i+1]=snap[2*i+1]+(y-snap[2*i+1])*w;
  d+=(i?'L':'M')+f1(pts[2*i])+' '+f1(pts[2*i+1]);
 }
 return {d,ok,pts};
}

/** A filled ribbon along points i0..i1, its width from `wd`, with round ends. */
function ribbon(p,wd,i0,i1){
 const st=i1>i0?1:-1,n=Math.abs(i1-i0)+1,idx=i=>i0+st*Math.max(0,Math.min(n-1,i)),top=[],bot=[],tg=[];
 for(let m=0;m<n;m++){
  const a=idx(m-1),b=idx(m+1),i=idx(m);let tx=p[2*b]-p[2*a],ty=p[2*b+1]-p[2*a+1];const L=Math.hypot(tx,ty)||1;tx/=L;ty/=L;
  const h=wd[i]/2,x=p[2*i],y=p[2*i+1];top.push([x-ty*h,y+tx*h]);bot.push([x+ty*h,y-tx*h]);tg.push([tx,ty,h]);
 }
 const P=q=>f2(q[0])+' '+f2(q[1]),[ex,ey,eh]=tg[n-1],[sx,sy,sh]=tg[0],k1=1.33*eh,k0=1.33*sh;
 let d='M'+P(top[0]);for(let m=1;m<n;m++)d+='L'+P(top[m]);
 d+='C'+P([top[n-1][0]+ex*k1,top[n-1][1]+ey*k1])+' '+P([bot[n-1][0]+ex*k1,bot[n-1][1]+ey*k1])+' '+P(bot[n-1]);
 for(let m=n-2;m>=0;m--)d+='L'+P(bot[m]);
 return d+'C'+P([bot[0][0]-sx*k0,bot[0][1]-sy*k0])+' '+P([top[0][0]-sx*k0,top[0][1]-sy*k0])+' '+P(top[0])+'Z';
}

/**
 * The failed snap at `t` seconds: the string pulls taut and thins at the centre, breaks, and each half springs back
 * toward its outer end with a decaying wobble, drooping a little. Drawn as a filled ribbon so it can thin.
 */
export function failedPath(t,{snap,x0,x1}){
 const H=N/2,p=new Float32Array(2*N),wd=new Float32Array(N);
 if(t<FAILED.stretch){
  const g=ss(0,.15,t),b=ss(0,.08,t),vib=1.4*g*(1-ss(.12,.15,t));
  for(let i=0;i<N;i++){const u=i/(N-1),fx=x0+(x1-x0)*u,fy=CY+vib*Math.sin(Math.PI*u)*Math.sin(TAU*38*t);
   p[2*i]=snap[2*i]+(fx-snap[2*i])*b;p[2*i+1]=snap[2*i+1]+(fy-snap[2*i+1])*b;wd[i]=3-1.5*g*Math.exp(-(((u-.5)/.1)**2));}
  return {d:ribbon(p,wd,0,N-1),err:0,broken:false,pts:p};
 }
 const tau=t-FAILED.stretch,Lh=(x1-x0)/2-1,Lf=.62*Lh,l=Lf+(Lh-Lf)*Math.exp(-tau/.14)*Math.cos(TAU*4.5*tau),
  dq=1-Math.exp(-tau/.12)*Math.cos(TAU*3*tau),amp=4*ss(0,.04,tau)*Math.exp(-tau/.2),thin=1.5*Math.exp(-tau/.2),ds=l/(H-1);
 for(const side of [-1,1]){let x=side<0?x0:x1,y=CY;
  for(let j=0;j<H;j++){const i=side<0?j:N-1-j,s=j/(H-1);
   if(j){const th=.5*dq*Math.pow((j-.5)/(H-1),1.4);x-=side*Math.cos(th)*ds;y+=Math.sin(th)*ds;}
   p[2*i]=x;p[2*i+1]=y+amp*Math.sin(TAU*(1.4*s+5*tau))*s;wd[i]=3-thin*s**3;}}
 return {d:ribbon(p,wd,0,H-1)+ribbon(p,wd,N-1,H),err:ss(0,.06,tau),broken:true,pts:p};
}

/** Where point `u` (0..1) of the string sits in `mode` at time `T`, with voice level `L` and speech level `S`. */
export function shape(mode,u,{x0,x1,T=0,L=0,S=0}){
 const x=x0+(x1-x0)*u,env=Math.pow(Math.sin(Math.PI*u),.8);
 if(mode==='listening'){const vary=.65+.35*Math.sin(4.3*T+9*u);return[x,CY-env*(L*16*vary*Math.sin(TAU*5*u)+(1-L)*2*Math.sin(TAU*3*u-5*T))];}
 if(mode==='speaking')return[x,CY-env*(3+13*S)*Math.sin(TAU*3*u+TAU*T/.6)];
 if(mode==='working'){const cx=(x0+x1)/2,r=2.6,dd=8,xa=cx-Math.PI*r,xb=cx+Math.PI*r,a=.35,b=.65;
  if(u<a)return[x0+(xa-x0)*(u/a),CY];if(u>b)return[xb+(x1-xb)*((u-b)/(1-b)),CY];
  const th=TAU*(u-a)/(b-a);return[xa+r*th+dd*Math.sin(th),CY-dd*(1-Math.cos(th))];}
 return[x,CY];
}

const MORPH={working:.3,saved:.1};
const SVGNS='http://www.w3.org/2000/svg';
const svgEl=(doc,tag,cls)=>{const n=doc.createElementNS?doc.createElementNS(SVGNS,tag):doc.createElement(tag);if(cls)n.classList.add(cls);return n;};

/** The stage's string: an SVG holding one path. */
export function inkLineNode(doc=globalThis.document){
 const svg=svgEl(doc,'svg','ink-line');
 svg.setAttribute('aria-hidden','true');svg.setAttribute('viewBox','0 0 160 40');svg.setAttribute('preserveAspectRatio','none');
 const path=svgEl(doc,'path','ink-string');
 svg.append(path);
 svg.dataset.mode='idle';
 return svg;
}

/**
 * Plays the string on `svg`. `set(mode)` morphs it to a mode, `saved()` folds it into a tick and back, `failed()`
 * snaps it. The frame loop runs only while something moves; at rest and under Reduce Motion nothing animates.
 */
export function inkPlayer(svg,{reduced=reducedMotion,frame=globalThis.requestAnimationFrame?.bind(globalThis),
 clock=()=>performance.now()/1000,width=()=>svg.getBoundingClientRect?.().width||160}={}){
 const path=svg.querySelector?.('path')??svg.firstChild;
 const pts=new Float32Array(2*N),from=new Float32Array(2*N);
 const o={mode:'idle',L:0,target:0,S:0,mt:1,md:0,fx:null,broken:false,w:160,init:false};
 let running=false,last=clock();
 const bounds=()=>({x0:4,x1:Math.max(8,o.w-4)});
 function measure(){const w=Math.round(width());if(w>0&&w!==o.w){o.w=w;svg.setAttribute('viewBox',`0 0 ${w} 40`);}}
 function draw(t){
  const {x0,x1}=bounds();
  if(o.fx){
   const ft=o.fx.at??t-o.fx.t0,end=o.fx.kind==='saved'?SAVED.total:FAILED.total,r=(o.fx.kind==='saved'?savedPath:failedPath)(Math.min(ft,end),{snap:o.fx.snap,x0,x1});
   path.setAttribute('d',r.d);pts.set(r.pts);
   svg.dataset.ink=o.fx.kind==='saved'?(r.ok>.5?'ok':'you'):(r.err>.5?'err':'you');
   svg.dataset.fill=o.fx.kind==='failed'?'true':'false';
   if(ft>=end){
    const kind=o.fx.kind;o.fx=null;from.set(pts);o.mt=1;
    if(kind==='failed'){o.broken=true;o.mt=o.still?1:0;o.md=.35;svg.dataset.fill='false';svg.dataset.ink='err';let d='';for(let i=0;i<N;i++)d+=(i===0||i===N/2?'M':'L')+f1(pts[2*i])+' '+f1(pts[2*i+1]);path.setAttribute('d',d);}
    else svg.dataset.ink='';
    return true;
   }
   return true;
  }
  const still=o.mode==='idle'&&!o.broken;
  const T=o.still?0:t,e=1-(1-o.mt)**3;let d='';
  for(let i=0;i<N;i++){
   const [x,y]=shape(o.mode,i/(N-1),{x0,x1,T,L:o.L,S:o.S});
   if(!o.init){pts[2*i]=x;pts[2*i+1]=y;}else{pts[2*i]=from[2*i]+(x-from[2*i])*e;pts[2*i+1]=from[2*i+1]+(y-from[2*i+1])*e;}
   d+=(i&&!(o.broken&&i===N/2)?'L':'M')+f1(pts[2*i])+' '+f1(pts[2*i+1]);
  }
  o.init=true;path.setAttribute('d',d);
  if(o.mt>=1&&o.broken){o.broken=false;svg.dataset.ink='';}
  return !(still&&o.mt>=1);
 }
 function step(){
  const t=clock(),dt=Math.min(.05,Math.max(0,t-last));last=t;
  measure();
  o.L+=(o.target-o.L)*Math.min(1,dt*30);
  if(o.mode==='speaking')o.S+=(o.target-o.S)*Math.min(1,dt*30);
  o.mt=Math.min(1,o.mt+(o.md?dt/o.md:1));
  if(draw(t)&&!o.still)frame(step);else running=false;
 }
 function wake(){
  o.still=reduced()||!frame;
  if(o.still){measure();if(o.fx)o.fx.at=o.fx.kind==='saved'?SAVED.fold:FAILED.total;o.mt=1;o.L=o.target>.5?.9:o.target>.2?.5:.15;o.S=o.L;draw(clock());if(o.fx&&o.fx.kind==='failed')draw(clock());return;}
  if(!running){running=true;last=clock();frame(step);}
 }
 measure();draw(clock());
 return {
  set(mode){
   if(mode===o.mode)return;
   o.mode=mode;svg.dataset.mode=mode;
   if(mode!=='listening'&&mode!=='speaking')o.target=0;
   from.set(pts);o.mt=0;o.md=MORPH[mode]??.22;
   wake();
  },
  /** The string folds into a tick, holds it, and unfolds back into the line. */
  saved(){
   o.fx={kind:'saved',t0:clock(),snap:Float32Array.from(pts)};o.broken=false;
   svg.dataset.saved=String(Number(svg.dataset.saved||0)+1);
   wake();
  },
  /** The string snaps elastically in two and stays broken until the next mode. */
  failed(){
   o.fx={kind:'failed',t0:clock(),snap:Float32Array.from(pts)};
   svg.dataset.failed=String(Number(svg.dataset.failed||0)+1);
   wake();
  },
  level(value){o.target=Math.max(0,Math.min(1,value));if(o.mode==='listening'||o.mode==='speaking')wake();},
  get mode(){return o.mode;},
  get moving(){return running;},
 };
}

/** Follows the call: the phase picks the mode; a new save moment folds the tick, a failed one snaps the string. */
export function inkDirector(player){
 let moment=0;
 return function follow({phase=null,moment:saved=null}={}){
  if(saved&&saved.n!==moment){moment=saved.n;if(saved.kind==='oops')player.failed();else player.saved();}
  player.set(MODE[phase]??'idle');
 };
}

/** A seeded random source, so a slip's outline frames are the same on every redraw. */
export function rng(seed){let s=(Math.imul(seed|0,2654435761)>>>0)||1;return()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;};}

/** A hand-drawn rounded rectangle `w`×`h` with corner `r`, each point nudged by at most 0.9px, drawn clockwise from the top left. */
export function wobblyRect(w,h,r,seed){
 const rand=rng(seed),J=()=>(rand()*2-1)*.9,pts=[];r=Math.min(r,h/2,w/2);
 const edge=(ax,ay,bx,by)=>{const n=Math.max(1,Math.round(Math.hypot(bx-ax,by-ay)/24));for(let i=0;i<n;i++){const t=i/n;pts.push([ax+(bx-ax)*t,ay+(by-ay)*t]);}};
 const arc=(cx,cy,a0)=>{for(let i=0;i<4;i++){const a=(a0+i*22.5)*Math.PI/180;pts.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}};
 edge(r,0,w-r,0);arc(w-r,r,-90);edge(w,r,w,h-r);arc(w-r,h-r,0);edge(w-r,h,r,h);arc(r,h-r,90);edge(0,h-r,0,r);arc(r,r,180);
 return smoothClosed(pts.map(([x,y])=>[x+J(),y+J()]));
}
function smoothClosed(p){
 const n=p.length;let d=`M${f1((p[n-1][0]+p[0][0])/2)} ${f1((p[n-1][1]+p[0][1])/2)}`;
 for(let i=0;i<n;i++){const a=p[i],b=p[(i+1)%n];d+=`Q${f1(a[0])} ${f1(a[1])} ${f1((a[0]+b[0])/2)} ${f1((a[1]+b[1])/2)}`;}
 return d+'Z';
}

/** Three fixed wavy strokes for dividers, strikes and underlines, drawn in a 100×8 box. Picked by row index. */
export const WAVY=Object.freeze([
 'M0 4.5C20 3 40 5.5 60 4S90 3 100 4.5',
 'M0 3.5C25 5 45 3 65 4.5S90 5 100 3.5',
 'M0 4C15 5 35 3 55 4S85 5 100 3.8',
]);
/** Three fixed wavy dividers in a 340×8 box, so they stay wavy when stretched across a card. */
export const DIVIDER=Object.freeze([
 'M0 4C40 2 80 6 120 4S200 2 240 5S300 3 340 4',
 'M0 5C50 3 90 6 140 4S220 3 260 5S320 4 340 3',
 'M0 3C30 5 90 3 130 5S210 6 250 3S310 5 340 4',
]);
/** The tick a receipt draws, in a 24×24 box. */
export const TICK='M5 12.5l4.5 4.5L19 7.5';

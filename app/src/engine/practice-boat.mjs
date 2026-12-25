// @ts-nocheck
// The river that the practice agent makes for "Feel it in three ways": one world, with three ways to steer in it. It runs as a small working
// version on a card, so it stands on its own.
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const HOW = ['Hold left or right', 'Hold a side, then let go', 'Hold when the wind blows your way'], IDS = ['rudder', 'pull', 'wind'];
const LEN=4700,H0=(i,k)=>{const x=Math.sin(i*127.1+k*311.7)*43758.5453;return x-Math.floor(x)};
const mid=y=>105*Math.sin(y/430)+45*Math.sin(y/190+1),half=y=>178+26*Math.sin(y/310);
const lights=[...Array(17)].map((_,i)=>{const y=330+i*250;return{y,x:mid(y)+(H0(i,1)-.5)*210}});
const rocks=[...Array(16)].map((_,i)=>{const y=455+i*250;return{y,x:mid(y)+(i%2?1:-1)*(35+H0(i,2)*80),r:17+H0(i,3)*11}});
const windAt=y=>Math.sin(y/125);
const glow=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'rgba(255,205,125,.85)');r.addColorStop(.25,'rgba(255,175,85,.34)');r.addColorStop(1,'rgba(255,150,60,0)');g.fillStyle=r;g.fillRect(0,0,128,128);return c})();
class Run{
 constructor(way,o={}){this.way=way;this.o=o;this.reset()}
 reset(){this.d=this.o.from||0;this.x=mid(this.d);this.v=0;this.cam=this.x;this.pull=this.push=0;this.trail=[];this.got=new Set();this.hit=0;this.lost=0;this.on=!!this.o.auto;this.done=false;this.spark=[];this.t=0}
 steer(){ /* plays by itself, for the small pictures */
  const next=lights.find(l=>l.y>this.d+30&&!this.got.has(l)),rock=rocks.find(r=>r.y>this.d-10&&r.y<this.d+170);
  let to=next&&next.y-this.d<230?next.x:mid(this.d+130);if(rock&&Math.abs(rock.x-to)<rock.r+32)to=rock.x+(to<rock.x?-1:1)*(rock.r+42);
  const e=to-this.x-this.v*.35;
  if(this.way==='pull')return this.pull&&Math.abs(this.pull)>=Math.min(1,Math.abs(e)/110)?0:Math.abs(e)>22&&Math.abs(this.v)<34?Math.sign(e):0;
  if(this.way==='wind')return Math.sign(windAt(this.d))===Math.sign(e)&&Math.abs(e)>8?1:0;
  return Math.max(-1,Math.min(1,e/55))}
 step(s,dir){
  this.t+=s;if(!this.on)return;if(this.o.auto)dir=this.steer();
  if(this.way==='rudder')this.v+=(dir*205-this.v)*2.3*s;
  else if(this.way==='pull'){if(dir){this.pull=Math.max(-1,Math.min(1,this.pull+Math.sign(dir)*1.9*s));this.v*=1-1.5*s}else{if(this.pull){this.push+=this.pull*310;this.pull=0}this.v*=1-.85*s}const p=this.push*Math.min(1,7*s);this.v+=p;this.push-=p}
  else{const w=windAt(this.d);this.v+=((dir?w*235:0)-this.v)*(dir?2.6:.9)*s}
  this.hit=Math.max(0,this.hit-s*1.6);const sp=(this.o.speed||125)*(1-.6*this.hit);
  this.d+=sp*s;this.x+=this.v*s;
  const m=mid(this.d),h=half(this.d)-16;if(Math.abs(this.x-m)>h){const k=Math.sign(this.x-m);this.x=m+k*h;if(this.v*k>60)this.bump();this.v=-k*Math.abs(this.v)*.35}
  for(const r of rocks){const dx=this.x-r.x,dy=this.d-r.y,l=Math.hypot(dx,dy);if(l<r.r+13){this.bump();this.x=r.x+(dx||1)/(l||1)*(r.r+14);this.v=Math.sign(dx||1)*110}}
  for(const l of lights)if(!this.got.has(l)&&Math.hypot(l.x-this.x,l.y-this.d)<32){this.got.add(l);this.spark.push({x:l.x,y:l.y,t:0})}
  for(const q of this.spark)q.t+=s;this.spark=this.spark.filter(q=>q.t<.8);
  this.trail.push([this.x,this.d]);if(this.trail.length>95)this.trail.shift();
  this.cam+=(this.x*.8+mid(this.d+120)*.2-this.cam)*Math.min(1,3*s);
  if(this.d>=LEN){if(this.o.auto){this.reset()}else{this.on=false;this.done=true}}}
 bump(){if(this.hit<.2){this.hit=1;this.lost++}}
 count(){return Math.max(0,this.got.size-this.lost)}
 draw(c){
  const dpr=Math.min(devicePixelRatio||1,1.5),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}
  const g=c.getContext('2d'),s=Math.max(.42,Math.min(h/560,w/430)),W=w/s,H=h/s,by=H*(this.o.at||.62),d=this.d;
  g.setTransform(dpr*s,0,0,dpr*s,0,0);
  const shake=calm?0:this.hit*this.hit*5*Math.sin(this.t*60),X=x=>x-this.cam+W/2+shake,Y=y=>by-(y-d);
  let q=g.createLinearGradient(0,0,0,H);q.addColorStop(0,'#123c49');q.addColorStop(1,'#0c2731');g.fillStyle=q;g.fillRect(0,0,W,H);
  const lo=d-(H-by)-60,hi=d+by+60;
  g.lineCap='round';g.lineWidth=2;g.strokeStyle='rgba(150,215,220,.13)';g.beginPath();
  for(let i=Math.floor(lo/21);i<hi/21;i++){const y=i*21+H0(i,5)*14,x=mid(y)+(H0(i,6)-.5)*2*half(y),l=10+H0(i,7)*30;g.moveTo(X(x+8*Math.sin(this.t+i)),Y(y));g.lineTo(X(x+l+8*Math.sin(this.t+i)),Y(y))}g.stroke();
  if(this.way==='wind'){const wi=windAt(d);g.strokeStyle=`rgba(225,245,240,${.12+.4*Math.abs(wi)})`;g.lineWidth=2;g.beginPath();for(let i=0;i<11;i++){const y=H*(i+.5)/11,x=((i*137+this.windX)%(W+160)+W+160)%(W+160)-80,l=70*wi;g.moveTo(x,y);g.quadraticCurveTo(x+l*.5,y-9,x+l,y)}g.stroke()}
  for(const k of[-1,1]){
   const edge=(o,col)=>{g.fillStyle=col;g.beginPath();g.moveTo(k<0?-20:W+20,-80);for(let y=hi;y>=lo;y-=24)g.lineTo(X(mid(y)+k*(half(y)+o+5*Math.sin(y/37))),Y(y));g.lineTo(k<0?-20:W+20,H+80);g.fill()};
   edge(-13,'rgba(130,200,195,.12)');edge(-3,'#3c5546');edge(5,'#1b2f29');
  }
  for(let i=Math.floor(hi/40);i>=lo/40;i--)for(const k of[-1,1])for(let j=0;j<8;j++){
   const n=i*2+(k>0?1:0),y=i*40+H0(n,j+10)*30,o=34+j*56+H0(n,j+20)*34,x=X(mid(y)+k*(half(y)+o)),r=17+H0(n,j+30)*17;if(x<-40||x>W+40)continue;
   const yy=Y(y),dx=x-X(this.x),near=Math.max(0,1-Math.hypot(dx,yy-by)/300);
   g.fillStyle='#0c1a17';g.beginPath();g.arc(x+5,yy+7,r,0,7);g.fill();
   g.fillStyle=j%3?'#1f3d34':'#25463a';g.beginPath();g.arc(x,yy,r,0,7);g.fill();
   g.fillStyle=`rgba(${Math.round(70+150*near)},${Math.round(110+60*near)},85,.55)`;g.beginPath();g.arc(x-Math.sign(dx)*r*.28,yy-r*.22,r*.55,0,7);g.fill()}
  for(const r of rocks)if(r.y>lo&&r.y<hi){const x=X(r.x),y=Y(r.y);g.fillStyle='rgba(170,220,220,.16)';g.beginPath();g.ellipse(x,y+3,r.r+8,r.r+4,0,0,7);g.fill();g.fillStyle='#2c3740';g.beginPath();g.ellipse(x,y,r.r+1,r.r,.3,0,7);g.fill();g.fillStyle='#5d6d74';g.beginPath();g.ellipse(x-r.r*.2,y-r.r*.28,r.r*.62,r.r*.5,.3,0,7);g.fill()}
  const T=this.trail;if(T.length>3)for(const k of[-1,1]){g.lineWidth=2.4;for(let i=T.length-2;i>0;i-=3){const a=T.length-i,j=Math.max(0,i-3),z=.42*(1-a/96);g.strokeStyle=`rgba(200,235,235,${z})`;g.beginPath();g.moveTo(X(T[i][0]+k*(4+a*.2)),Y(T[i][1])+13);g.lineTo(X(T[j][0]+k*(4+(a+3)*.2)),Y(T[j][1])+13);g.stroke()}}
  for(const l of lights)if(l.y>lo&&l.y<hi&&!this.got.has(l)){const x=X(l.x),y=Y(l.y)+2*Math.sin(this.t*2+l.y);g.globalCompositeOperation='lighter';g.drawImage(glow,x-46,y-46,92,92);g.globalCompositeOperation='source-over';g.fillStyle='#b5672c';g.fillRect(x-6,y-6,12,12);g.fillStyle='#ffe3a6';g.fillRect(x-3.5,y-4,7,8)}
  const bx=X(this.x),lean=Math.max(-.75,Math.min(.75,this.v/260));
  q=g.createRadialGradient(bx,by-10,70,bx,by-10,Math.max(W,H)*.75);q.addColorStop(0,'rgba(6,10,14,0)');q.addColorStop(.5,'rgba(6,10,14,.42)');q.addColorStop(1,'rgba(6,10,14,.82)');g.fillStyle=q;g.fillRect(0,0,W,H);
  g.globalCompositeOperation='lighter';g.globalAlpha=.8;g.drawImage(glow,bx-170,by-180,340,340);g.globalAlpha=1;g.globalCompositeOperation='source-over';
  if(this.way==='pull'&&this.pull){const a=Math.abs(this.pull),k=Math.sign(this.pull);g.strokeStyle='#ffe3a6';g.lineWidth=3+2*a;g.beginPath();g.moveTo(bx,by);g.lineTo(bx-k*a*64,by+10*a);g.stroke();g.fillStyle='#ffe3a6';g.beginPath();g.arc(bx-k*a*64,by+10*a,5,0,7);g.fill()}
  g.save();g.translate(bx,by);g.rotate(lean+(this.way==='pull'?this.pull*.12:0));
  g.fillStyle='rgba(3,12,16,.5)';g.beginPath();g.ellipse(4,7,15,29,0,0,7);g.fill();
  const hull=k=>{g.beginPath();g.moveTo(0,-31*k);g.bezierCurveTo(15*k,-15*k,15*k,9*k,9*k,25*k);g.quadraticCurveTo(0,30*k,-9*k,25*k);g.bezierCurveTo(-15*k,9*k,-15*k,-15*k,0,-31*k);g.fill()};
  g.fillStyle='#d08f50';hull(1);g.fillStyle='#6d4225';hull(.78);g.fillStyle='#b0743c';g.fillRect(-9.5,3,19,4);g.fillRect(-8.5,14,17,4);
  if(this.way==='wind'){g.fillStyle='#f1ead9';g.beginPath();g.moveTo(0,-20);g.quadraticCurveTo((this.gust||0)*34+3,-4,0,12);g.fill();g.strokeStyle='#4e2f1a';g.lineWidth=2.5;g.beginPath();g.moveTo(0,-21);g.lineTo(0,13);g.stroke()}
  if(this.way==='rudder'){g.save();g.translate(0,25);g.rotate(-lean*1.3);g.fillStyle='#8a5a30';g.fillRect(-2,0,4,14);g.restore()}
  g.fillStyle='#3a2212';g.fillRect(-5,-19,10,10);g.fillStyle='#fff1c4';g.fillRect(-3,-17,6,6);g.restore();
  g.globalCompositeOperation='lighter';g.drawImage(glow,bx-44,by-60,88,88);
  for(const p of this.spark){const z=60+170*p.t;g.globalAlpha=1-p.t/.8;g.drawImage(glow,X(p.x)-z/2,Y(p.y)-z/2,z,z)}g.globalAlpha=1;g.globalCompositeOperation='source-over';
  if(this.o.words&&!this.on){g.fillStyle='rgba(8,11,14,.45)';g.fillRect(0,0,W,H);g.fillStyle='#fff';g.textAlign='center';g.font=`600 ${Math.min(25,W/19)}px Inter,sans-serif`;g.fillText(this.done?`Home with ${this.count()} light${this.count()===1?'':'s'}. Steer to go again`:this.o.words(),W/2,H*.4)}
 }
 tick(s,dir){this.windX=(this.windX||0)+windAt(this.d)*190*s;const w=this.way==='wind'&&(this.o.auto?this.steer():dir)?windAt(this.d):0;this.gust=(this.gust||0)+(w-(this.gust||0))*Math.min(1,6*s);this.step(s,dir)}
}

export default (el, { way = 0, small = false } = {}) => {
  const c = document.createElement('canvas');
  c.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;background:#0c2731';
  el.replaceChildren(c);
  const run = new Run(IDS[way], small ? { auto: true, from: 600 + way * 900, at: 0.55, speed: 90 } : { words: () => HOW[way], at: 0.56 });
  let left = 0, right = 0, point = 0, then = performance.now();
  const dir = () => right - left || point, go = () => { if (small || run.on) return; if (run.done) run.reset(); run.on = true; };
  const at = (e) => { const r = c.getBoundingClientRect(), s = Math.max(0.42, Math.min(r.height / 560, r.width / 430)), k = (e.clientX - r.left - (run.x - run.cam) * s - r.width / 2) / 55; point = Math.abs(k) < 0.15 ? 0.01 : Math.max(-1, Math.min(1, k)); };
  c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); at(e); go(); };
  c.onpointermove = (e) => { if (point) at(e); };
  c.onpointerup = c.onpointercancel = () => { point = 0; };
  addEventListener('keydown', (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); if (e.key === 'ArrowLeft') left = 1; else right = 1; if (!e.repeat) go(); });
  addEventListener('keyup', (e) => { if (e.key === 'ArrowLeft') left = 0; if (e.key === 'ArrowRight') right = 0; });
  addEventListener('blur', () => { left = right = point = 0; });
  const frame = (t) => { const s = Math.min(0.05, (t - then) / 1000); then = t; run.tick(small && calm ? 0 : s, dir()); run.draw(c); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  return (next) => { way = next; run.way = IDS[next] ?? run.way; run.pull = 0; };
};

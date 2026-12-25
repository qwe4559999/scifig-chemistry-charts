'use strict';
(()=>{
const $=id=>document.getElementById(id),ui=document.querySelector('.layout'),cv=$('scene'),map=$('map');
const {plus,minus,scale,mul,mean,norm,move,eq,lookup}=SOD;
const {xyz,atom,sequence}=Results;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
const unit=a=>scale(a,1/(norm(a)||1)),wrap=x=>x-Math.floor(x),zero=[0,0,0];
const full=f=>f.map(x=>x.toFixed(5)).join('   '),fmtv=v=>'['+v.join(', ')+']',translate=v=>v.some(Boolean)?fmtv(v):'';
const set=(el,text)=>el.textContent=text,div=(tag,cls='',s='')=>{let e=document.createElement(tag);e.className=cls;e.textContent=s;return e};
const colors={Si:['#94b2db','#506994','#283d62'],O:['#ffaea4','#d86555','#8d3628'],Pt:['#ffe596','#eeac2e','#aa6208']};
let spans=[],spanIndex=0;
let D,src,filename,cage,face,ring,mode='whole',scaleView=1,mapspots=[],hold,model,initial,
basis=[[0,1,0],[1,0,0],[0,0,1]],shown=[],renderSoon=0;
function project(p){return basis.map(u=>dot(u,p))}
function turn(dx,dy){
 const [x,y,z]=basis;
 const a=plus(scale(x,Math.cos(dx)),scale(z,Math.sin(dx))),b=minus(scale(z,Math.cos(dx)),scale(x,Math.sin(dx)));
 basis=[unit(a),unit(plus(scale(y,Math.cos(dy)),scale(b,Math.sin(dy)))),unit(minus(scale(b,Math.cos(dy)),scale(y,Math.sin(dy))))];
}
function basisForFace(tilt=true){
 const X=ring.vs.map(k=>xyz(D,move(k,face.t))),o=mean(X),c=mul(cage.pos,D.cell);
 let z=unit(X.reduce((n,q,i)=>plus(n,cross(minus(q,o),minus(X[(i+1)%X.length],o))),zero));
 if(dot(z,minus(o,c))<0)z=scale(z,-1);
 let guide=Math.abs(z[1])>.94?[1,0,0]:[0,1,0],x=unit(minus(guide,scale(z,dot(z,guide))));
 let y=unit(cross(x,z));
 basis=[x,y,z];
 if(tilt&&mode==='whole')turn(-.43,-.29);
 if(mode==='pair'&&tilt)turn(1.04,.085);
 scaleView=1
}
function frame(el){
 const w=el.clientWidth,h=el.clientHeight,p=Math.min(2.5,window.devicePixelRatio||1);
 if(el.width!==Math.round(w*p)||el.height!==Math.round(h*p)){el.width=Math.round(w*p);el.height=Math.round(h*p)}
 const g=el.getContext('2d');g.setTransform(p,0,0,p,0,0);g.clearRect(0,0,w,h);g.lineCap='round';g.lineJoin='round';return {g,w,h};
}
function edge(g,p,q,color,l,dash=false){
 g.strokeStyle=color;g.lineWidth=l;
 if(dash)g.setLineDash([l*1.45,l*1.45]);
 g.beginPath();g.moveTo(p[0],p[1]);g.lineTo(q[0],q[1]);g.stroke();
 if(dash)g.setLineDash([])
}
function disk(g,x,y,r,fill){g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()}
function polygon(g,vs,c){
 g.beginPath();vs.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=c;g.fill()
}
function mapPlot(){
 if(!D)return;
 const {g,w,h}=frame(map),pad=17;
 const sc=Math.min((w-2*pad)/D.cell[1],(h-2*pad)/D.cell[0]),W=sc*D.cell[1],H=sc*D.cell[0],u=(w-W)/2,v=(h-H)/2;
 const pos=(f,i=0,j=0)=>[u+W*(wrap(f[1]-.12)+i),v+H*(wrap(f[0]+.244)+j)];
 g.save();g.beginPath();g.rect(u,v,W,H);g.clip();
 const listed=new Set();
 for(const r of D.rings){
  for(let k=0;k<r.vs.length;k++){
   const a=r.vs[k],b=r.vs[(k+1)%r.vs.length],z=SOD.key([a,b]);
   if(listed.has(z))continue;listed.add(z);
   const A=D.atoms[a[0]].f,d=minus(plus(D.atoms[b[0]].f,b.slice(1)),plus(A,a.slice(1)));
   for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const q=pos(A,i,j);edge(g,q,[q[0]+d[1]*W,q[1]+d[0]*H],'#d1dbe4',1.4)
   }
  }
 }
 for(const i of D.S){const p=pos(D.atoms[i].f);disk(g,...p,2.1,'#a2b2c4')}
 if(cage)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   const p=pos(cage.pos,i,j),vs=cage.vs.map(k=>{const e=minus(xyz(D,k),mul(cage.pos,D.cell));return [p[0]+e[1]*sc,p[1]+e[0]*sc]});
   for(const f of cage.faces){const a=D.byID[f.r].vs.map(k=>{const e=minus(xyz(D,move(k,f.t)),mul(cage.pos,D.cell));return [p[0]+e[1]*sc,p[1]+e[0]*sc]});polygon(g,a,f.r===ring.id?'#0a897541':'#078d760a')}
   for(const [a,b] of cage.edges)edge(g,vs[a],vs[b],'#097c6a8a',1.25)
 }
 g.restore();g.strokeStyle='#9caec0';g.setLineDash([4,4]);g.lineWidth=1;g.strokeRect(u,v,W,H);g.setLineDash([]);
 mapspots=D.cages.map(c=>pos(c.pos));
 if(mapspots.length<45){
  const ids=D.cages.map((c,i)=>i).sort((a,b)=>Number(D.cages[a]===cage)-Number(D.cages[b]===cage));
  for(const i of ids){
   let [x,y]=mapspots[i];const active=cage===D.cages[i],r=D.cages.length<12?12.8:9.5;
   disk(g,x,y,r+1.5,'#fff');disk(g,x,y,r,active?'#006c61':'#405872');
   g.fillStyle='white';g.font='600 '+(r>11?13:11)+'px Segoe UI, sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(String(i+1),x,y+.1)
  }
 }
 if(D.Pt.length<15)for(const id of D.Pt){const p=pos(D.atoms[id].f);disk(g,...p,5.8,'white');disk(g,...p,4.4,'#e1a124')}
}
function geometry(){
 const balls=new Map(),links=new Map(),faces=[];
 const picked=sequence(ring,face.t),on=new Set(picked.map(lookup)),special=new Set();
 for(let i=0;i<picked.length;i++)special.add([lookup(picked[i]),lookup(picked[(i+1)%picked.length])].sort().join('|'));
 function ball(k){
  let id=lookup(k);
  if(!balls.has(id))balls.set(id,{id,k,name:D.atoms[k[0]].name,kind:D.atoms[k[0]].e,chosen:on.has(id),p:xyz(D,k)});
  return id
 }
 function line(a,b,pt=false){
  const ends=[ball(a),ball(b)].sort(),id=ends.join('|');
  links.set(id,{a:ends[0],b:ends[1],hot:special.has(id),pt})
 }
 function makeFace(r,t,adjacent=false){
  const v=sequence(r,t),hot=v.every(k=>on.has(lookup(k)));
  if((mode==='ring'||mode==='measure')&&!hot)return;
  if(adjacent&&hot)return;
  for(let i=0;i<v.length;i++)line(v[i],v[(i+1)%v.length]);
  faces.push({corners:v.map(ball),hot,adjacent});
  for(const p of r.pts)for(const z of p.near)line(move(p.k,t),move(z.k,t),true);
 }
 for(const f of cage.faces)makeFace(D.byID[f.r],f.t);
 if(mode==='pair'&&face.next){
  const nb=D.cages[face.next.c-1];
  for(const f of nb.faces)makeFace(D.byID[f.r],plus(f.t,face.next.t),true)
 }
 let center=(mode==='ring'||mode==='measure')?mul(plus(ring.pos,face.t),D.cell):mul(cage.pos,D.cell);
 if(mode==='pair')center=mean([center,mul(plus(D.cages[face.next.c-1].pos,face.next.t),D.cell)]);
 for(const a of balls.values())a.p=minus(a.p,center);
 model={balls,links,faces};
 $('ptkey').hidden=![...balls.values()].some(p=>p.kind==='Pt')
}
function draw(){
 if(!model)return;
 const {w,h,g}=frame(cv);
 const active=[...model.balls.values()],small=w<390,measuring=mode==='measure',final=mode==='ring'||measuring,sel=spans[spanIndex];
 const room=measuring?Math.max(13,Math.min(24,w*.05)):$('numbers').checked?Math.max(35,Math.min(61,w*.12)):25;
 for(const e of active)e.q=project(e.p);
 const extent=j=>Math.max(...active.map(e=>Math.abs(e.q[j])+(measuring?1.47:(e.kind==='Pt'?.59:.40))));
 const s=scaleView*Math.min((w-2*room)/(2*extent(0)),(h-2*room)/(2*extent(1)),Math.min(w,h)/(final?6.4:10.1));
 if(s<.1)return;
 const zlim=Math.max(1,...active.map(e=>Math.abs(e.q[2]))),ops=[];
 const nodes=model.balls;
 for(const a of active){
  a.screen=[w/2+s*a.q[0],h/2+s*a.q[1],a.q[2]];
  a.r=s*({Si:.30,O:.188,Pt:.48}[a.kind])*(a.chosen?1.08:1);
 }
 if(measuring&&sel){
  const A=nodes.get(lookup(sel.a)),B=nodes.get(lookup(sel.b));
  if($('envelope').checked){
   for(const e of active.filter(e=>e.kind==='O')){
    const [x,y]=e.screen,hot=e===A||e===B;
    disk(g,x,y,s*1.35,hot?'#cc5b4725':'#cc5b470f');g.strokeStyle=hot?'#bc483dbc':'#bc483d5e';g.lineWidth=hot?1.5:1;g.stroke();
   }
  }
  const ap=A.screen,bp=B.screen;
  for(const [x,y] of [ap,bp])disk(g,x,y,Math.max(6,A.r*1.54),'#af4836');
  edge(g,ap,bp,'#ffffffed',5);edge(g,ap,bp,'#9e332a',2.7,true);
 }
 for(const f of model.faces){
  const ps=f.corners.map(id=>nodes.get(id).screen),z=mean(ps)[2];
  ops.push({z:z-.08,fn:()=>polygon(g,ps,f.hot?'#05a6902a':f.adjacent?'#684a921c':z<0?'#5873a108':'#5579b416')})
 }
 for(const l of model.links.values()){
  const a=nodes.get(l.a),b=nodes.get(l.b),A=a.screen,B=b.screen,dx=B[0]-A[0],dy=B[1]-A[1],ln=Math.hypot(dx,dy);
  if(ln<(a.r+b.r)*.8)continue;
  const P=[A[0]+dx*a.r*.84/ln,A[1]+dy*a.r*.84/ln],Q=[B[0]-dx*b.r*.84/ln,B[1]-dy*b.r*.84/ln],z=(A[2]+B[2])/2;
  ops.push({z:z-.05,fn:()=>{
   g.globalAlpha=l.hot||l.pt?1:.65+.3*z/zlim;
   const lw=s*(l.pt?.080:l.hot?.154:.116);
   edge(g,P,Q,l.pt?'#c88a13':l.hot?'#007f6e':'#6888a5',Math.max(.95,lw),l.pt);
   if(!l.pt)edge(g,[P[0]-.14*lw,P[1]-.2*lw],[Q[0]-.14*lw,Q[1]-.2*lw],'#ffffff38',.29*lw);
   g.globalAlpha=1
  }})
 }
 for(const p of active){
  const [x,y,z]=p.screen,r=p.r;
  ops.push({z,fn:()=>{
   const col=colors[p.kind],gradient=g.createRadialGradient(x-r*.34,y-r*.42,r*.03,x-r*.12,y-r*.19,r*1.23);
   gradient.addColorStop(0,'#fff');gradient.addColorStop(.24,col[0]);gradient.addColorStop(.54,col[1]);gradient.addColorStop(1,col[2]);
   disk(g,x,y,r,gradient);
   if(!p.chosen&&p.kind!=='Pt')disk(g,x,y,r,'rgba(255,255,255,'+(.23-.19*z/zlim)+')');
   if(p.kind==='Pt'&&r>=10){
    g.fillStyle='#4a2d09';g.textAlign='center';g.textBaseline='middle';g.font='bold '+Math.min(20,r*.91)+'px Arial';g.fillText('Pt',x,y+1)
   }
  }})
 }
 ops.sort((a,b)=>a.z-b.z);for(const op of ops)op.fn();
 if($('numbers').checked||measuring){
  const tagged=active.filter(a=>a.chosen&&(!measuring||$('numbers').checked||eq(a.k,sel.a)||eq(a.k,sel.b))),cen=mean(tagged.map(p=>p.screen)),occupied=[];
  g.font='600 '+(small?11:12)+'px Segoe UI';g.textAlign='center';g.textBaseline='middle';
  for(const a of tagged){
   const [x,y]=a.screen,ang=Math.atan2(y-cen[1],x-cen[0]),tw=g.measureText(a.name).width/2+4;
   let box;
   for(const d of [19,32,47,59]){
    for(const da of [0,.54,-.54,1.,-1.,1.62,-1.62,2.36,-2.36,3.14]){
     const X=x+(a.r+d+tw*.45)*Math.cos(ang+da),Y=y+(a.r+d)*Math.sin(ang+da);
     if(X-tw<1||X+tw>w-(Y>h-104?51:1)||Y<11||Y>h-11||occupied.some(b=>Math.abs(b.X-X)<b.tw+tw+3&&Math.abs(b.Y-Y)<21))continue;
     if(active.some(p=>(p.chosen||p.kind==='Pt')&&Math.abs(p.screen[0]-X)<p.r+tw&&Math.abs(p.screen[1]-Y)<p.r+9))continue;
     box={X,Y,tw};break
    }
    if(box)break
   }
   if(box){const {X,Y}=box;occupied.push(box);
    const n=Math.hypot(X-x,Y-y);
    edge(g,[x+(X-x)*a.r/n,y+(Y-y)*a.r/n],[X,Y],'#36587295',.9);
    g.fillStyle='#ffffffee';g.beginPath();g.roundRect(X-tw,Y-9.3,tw*2,18.6,3);g.fill();
    g.fillStyle=a.kind==='O'?'#a8382f':'#253d65';g.fillText(a.name,X,Y)}
  }
 }
 shown=active
}
function schedule(){if(!renderSoon)renderSoon=requestAnimationFrame(()=>{renderSoon=0;draw()})}

function measureLabels(){
 const current=spans[spanIndex];
 set($('focus'),atom(D,current.a)+' ↔ '+atom(D,current.b)+'　'+current.dist.toFixed(3)+' Å');
 set($('message'),'三维核间距。'+($('envelope').checked?'两氧球表面间距 '+current.gap.toFixed(3)+' Å。':'')+(ring.pts.length?'本环含 Pt，距离未扣除 Pt 遮挡。':'不代表可通过孔径。'));
 for(const [i,el] of [...$('spans').children].entries())el.setAttribute('aria-pressed',String(i===spanIndex));
}
function populateDistances(){
 spans=Results.spans(D,ring,face.t);spanIndex=0;$('measurebox').hidden=mode!=='measure';
 $('spans').replaceChildren(...spans.map((row,i)=>{
  const b=div('button','',D.atoms[row.a[0]].name+' – '+D.atoms[row.b[0]].name);
  b.append(div('span','',row.dist.toFixed(3)+' Å'));b.onclick=()=>{spanIndex=i;measureLabels();draw()};return b
 }));
 if(mode==='measure')measureLabels()
}
function labels(){
 const other=face.next;
 set($('focus'),mode==='pair'?'笼 '+cage.id+' 和笼 '+other.c+translate(other.t)+' 的共享面':mode==='ring'?'环面 '+ring.id:'笼 '+cage.id+'　/　'+ring.id+(ring.pts.length?'　·　Pt 位点':''));
 set($('message'),mode==='pair'?'绿色轮廓是两个笼共同的'+ring.n+'元环':'拖动旋转，滚轮缩放。绿色轮廓标出所选'+(ring.n===6?'六':'四')+'元环。');
 for(const m of ['whole','ring','measure','pair'])$(m).setAttribute('aria-pressed',String(mode===m));
 $('pair').disabled=!other;
 $('pair').title=other?'同时显示共享该环面的两个笼':'没有匹配到共享此面的第二个完整笼';
}
function refresh(reset=true){
 if(mode==='pair'&&!face.next)mode='whole';
 ring=D.byID[face.r];
 for(const b of $('clist').children)b.setAttribute('aria-pressed',String(b.dataset.n==cage.id));
 const target=$('facet');target.replaceChildren();
 for(const n of [6,4]){
  const fs=cage.faces.filter(f=>D.byID[f.r].n===n);
  target.append(div('div','sub',(n===6?'六元环':'四元环')+'　'+fs.length+' 面'));
  const group=div('div','tiles');
  for(const f of fs){
   const r=D.byID[f.r],b=div('button',r.pts.length?'pt':'',r.id);
   b.append(div('span','',r.pts.length?'Pt 位点':f.next?'邻笼 '+f.next.c:'单笼面'));
   b.setAttribute('aria-pressed',String(f===face));
   b.title=f.next?'同时属于笼 '+f.next.c+translate(f.next.t):'只匹配到当前完整笼';
   b.onclick=()=>{face=f;refresh();$('facet').querySelector('[aria-pressed=true]').focus({preventScroll:true})};group.append(b)
  }target.append(group)
 }
 set($('ringhead'),ring.id+'　'+ring.n+' 元环');
 set($('state'),face.next?'共享环面':'单笼面');
 set($('rxyz'),full(ring.pos));
 const order=$('order');order.replaceChildren();
 sequence(ring,face.t).forEach((v,j)=>{
  const row=div('span');row.append(div('span',j%2?'oxy':'sil',atom(D,v)));
  if(j<ring.n*2-1)row.append(div('span','sep','–'));order.append(row)
 });
 const near=$('near');near.replaceChildren();
 for(const pt of ring.pts){
  near.append(div('b','',atom(D,move(pt.k,face.t))+' 近邻 / Å'));
  for(const q of pt.near)near.append(div('span','',atom(D,move(q.k,face.t))+' '+q.d.toFixed(3)));
 }
 $('near').hidden=!ring.pts.length;
 set($('relation'),face.next?'与笼 '+face.next.c+' 共享。相邻笼的晶胞平移为 '+fmtv(face.next.t)+'。':'只匹配到当前完整笼，未判断此面是否向外开放。');
 if(reset)basisForFace();
 geometry();labels();populateDistances();mapPlot();draw()
}
function pick(i,pt=false){
 cage=D.cages[i];face=pt?cage.faces.find(f=>D.byID[f.r].pts.length):cage.faces[0];
 mode='whole';refresh();
 const container=$('clist'),r=container.children[i];
 if(r.offsetTop-r.parentElement.offsetTop>container.scrollTop+container.clientHeight-r.clientHeight||r.offsetTop-r.parentElement.offsetTop<container.scrollTop)container.scrollTop=r.offsetTop-container.children[0].offsetTop
}
function load(text,name,period){
 try{
  const result=SOD.analyze(text,period);
  if(!result.cages.length)throw Error('找到 '+result.rings.length+' 个四元环或六元环，但没有匹配到完整 SOD 笼。请检查晶胞是否展开、周期方向及结构类型。');
  D=result;src=text;filename=name;
 }catch(e){
  $('period').value=D?D.mode:'ab';$('err').hidden=false;
  set($('err'),e.message+(D?'  已保留当前显示的 '+filename+'。':''));return
 }
 $('period').value=period;$('err').hidden=true;set($('fname'),name);$('fname').title=name;
 const stats=$('stats');stats.replaceChildren();
 for(const [n,title] of [[D.cages.length,'个完整笼'],[D.rings.filter(r=>r.n===6).length,'个六元环'],[D.rings.filter(r=>r.n===4).length,'个四元环'],[D.shared,'个共享环面']]){
  const k=div('span');k.append(div('b','',n),title);stats.append(k)
 }
 stats.append(div('span','foot','周期去重　·　'+D.links+' 条 Si–O 连接　·　'+D.bridges+' 个桥氧'));
 const list=$('clist');list.replaceChildren();
 const ipt=D.cages.findIndex(c=>c.faces.some(f=>D.byID[f.r].pts.length));
 $('ptfind').disabled=ipt<0;$('ptfind').onclick=()=>pick(ipt,true);
 for(const c of D.cages){
  const b=div('button','crow'),t=div('b','','笼 '+c.id);b.dataset.n=c.id;
  if(c.faces.some(f=>D.byID[f.r].pts.length))t.append(div('span','ptmark','Pt'));
  b.append(t,div('span','coords',c.pos.map(x=>x.toFixed(4)).join(' ')));
  b.onclick=()=>pick(c.id-1);list.append(b)
 }
 pick(Math.max(0,ipt));list.scrollTop=0;
}
function download(data,name,mime){
 const url=URL.createObjectURL(new Blob([data],{type:mime})),a=div('a');
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),6000)
}
const basename=()=>filename.replace(/.(cif|vasp|poscar)$/i,'');
$('savecif').onclick=()=>download(Results.localCif(D,cage),basename()+'-cage-'+cage.id+'.cif','text/plain;charset=utf-8');
for(const b of document.querySelectorAll('[data-out]'))b.onclick=()=>download(Results.tables(D)[b.dataset.out],basename()+'-'+b.dataset.out+'.csv','text/csv;charset=utf-8');
for(const n of ['whole','ring','measure','pair'])$(n).onclick=()=>{if(n==='pair'&&!face.next)return;mode=n;refresh()};
$('reset').onclick=()=>{basisForFace(false);schedule()};
$('numbers').onchange=schedule;
$('envelope').onchange=()=>{measureLabels();schedule()};
new ResizeObserver(schedule).observe(cv.parentElement);
$('period').onchange=()=>load(src,filename,$('period').value);
$('open').onclick=()=>$('source').click();
$('source').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{if(file.size>3000000)throw Error('请选择 3 MB 以内的 CIF 或 POSCAR 文件。');load(await file.text(),file.name,$('period').value)}
 catch(err){$('err').hidden=false;set($('err'),err.message)}finally{e.target.value=''}
};
const sample=()=>load($('original').textContent,$('original').dataset.name||'test-sod.vasp',$('original').dataset.period||'abc');$('sample').onclick=sample;
map.onclick=e=>{
 let box=map.getBoundingClientRect();const scores=mapspots.map(([x,y])=>Math.hypot(x-e.clientX+box.x,y-e.clientY+box.y));
 if(scores.length)pick(scores.indexOf(Math.min(...scores)))
};
cv.onpointerdown=e=>{hold=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId)};
cv.onpointermove=e=>{
 if(hold){
  turn(.010*(e.clientX-hold[0]),.010*(e.clientY-hold[1]));hold=[e.clientX,e.clientY];schedule();
 }else{
  const pos=cv.getBoundingClientRect();
  const hit=shown.filter(a=>Math.hypot(e.clientX-pos.x-a.screen[0],e.clientY-pos.y-a.screen[1])<a.r+2).sort((a,b)=>b.q[2]-a.q[2])[0];
  cv.title=hit?atom(D,hit.k):''
 }
};
cv.onpointerup=cv.onpointercancel=cv.onlostpointercapture=()=>{hold=null};
const zoom=f=>{scaleView=Math.max(.50,Math.min(3,scaleView*f));schedule()};
$('in').onclick=()=>zoom(1.2);$('out').onclick=()=>zoom(1/1.2);
cv.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?.91:1.1)},{passive:false});
cv.onkeydown=e=>{
 if(e.key.startsWith('Arrow')){turn(e.key==='ArrowLeft'?-.135:e.key==='ArrowRight'?.135:0,e.key==='ArrowUp'?-.135:e.key==='ArrowDown'?.135:0);e.preventDefault();schedule()}
 if(e.key==='='||e.key==='+')zoom(1.2);
 if(e.key==='-')zoom(.833);
 if(e.key==='Escape'){basisForFace();schedule()}
};
new ResizeObserver(()=>{mapPlot();schedule()}).observe(ui);sample()
})();

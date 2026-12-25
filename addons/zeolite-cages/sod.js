/* SOD motif finder. Node and browser, no library dependency.
   Explicit P1 coordinates, orthogonal cells. A site image is [inputIndex, a, b, c].
   The graph edges are actual Si--O--Si bridges, not projected distances. */
(function(root,factory){
 const lib=factory();
 if(typeof module!=='undefined'&&module.exports)module.exports=lib;
 else root.SOD=lib;
})(globalThis,function(){
'use strict';
const axes=[0,1,2],nil=[0,0,0],plus=(a,b)=>a.map((x,i)=>x+b[i]),minus=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,b)=>a.map((x,i)=>x*b[i]),scale=(a,k)=>a.map(x=>x*k),norm=a=>Math.hypot(...a),mean=vs=>scale(vs.reduce(plus,nil),1/vs.length);
const cmp=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0};
const eq=(a,b)=>cmp(a,b)===0, move=(a,t)=>[a[0],...plus(a.slice(1),t)], im=a=>a.slice(1),lookup=a=>a.join(','),key=vs=>{const a=vs.slice().sort(cmp),x=im(a[0]);return a.map(k=>lookup(move(k,scale(x,-1)))).join(';')};
const validate=(p,msg)=>{if(!p)throw new Error(msg)};
function value(t){
 const str=String(t).replace(/\(\d+\)(?=$|[eE])/,'').trim(),v=Number(str);
 validate(str.length&&Number.isFinite(v),'存在无法解析的数值或缺省坐标。');return v
}
function labels(types){const cnt={};return types.map(x=>x+(cnt[x]=(cnt[x]||0)+1))}
function element(txt){const e=/^([A-Z][a-z]?)/.exec(txt);validate(e,'不能解析元素名。');return e[1]}
function parseVasp(s){
 const rows=s.trim().split(/\r?\n/).map(line=>line.trim().split(/\s+/));
 validate(rows.length>8&&rows[1].length===1,'请使用带元素名和单一比例因子的 VASP 5 格式。');
 const factor=value(rows[1][0]);validate(factor>0,'只支持正的统一比例因子。');
 const A=rows.slice(2,5).map(v=>v.slice(0,3).map(value)),cell=axes.map(i=>factor*A[i][i]);
 validate(A.every((v,i)=>v.length===3&&v.every((x,j)=>i===j||Math.abs(x)<1e-7)),'目前只支持与坐标轴平行的正交晶胞。');
 const count=rows[6].slice(0,rows[5].length).map(value);
 validate(count.length===rows[5].length&&count.every(x=>Number.isInteger(x)&&x>=0)&&count.reduce((a,x)=>a+x,0)<=1800,'VASP 元素或原子数不正确，或文件超过 1800 个位点。');
 const types=rows[5].flatMap((e,i)=>Array(count[i]).fill(element(e))),names=labels(types);
 const k=/^s/i.test(rows[7][0])?8:7,mode=rows[k][0];validate(/^[dck]/i.test(mode),'无法判断 VASP 坐标类型。');
 const atoms=types.map((e,i)=>{
  const v=rows[k+1+i];validate(v&&v.length>=3,'VASP 坐标行数不够。');
  let f=v.slice(0,3).map(value);if(!/^d/i.test(mode))f=f.map((q,j)=>q*factor/cell[j]);
  return {name:names[i],e,f};
 });return {cell,atoms}
}
function parseCif(s){
 const tok=[];
 for(const line of s.split(/\r?\n/)){
  if(line.startsWith(';'))throw Error('暂不支持含多行文本字段的 CIF，请另存为坐标型 P1 CIF。');
  const re=/'([^']*)'|"([^"]*)"|([^\s]+)/g;let m;
  while(m=re.exec(line)){if(m[3]&&m[3][0]==='#')break;tok.push(m[1]??m[2]??m[3])}
 }
 const tags={},loops=[];let n=0,i=0;
 while(i<tok.length){
  const k=tok[i++].toLowerCase();
  if(k.startsWith('data_')){n++;continue}
  if(k==='loop_'){
   const keys=[],data=[];
   while(i<tok.length&&tok[i][0]==='_')keys.push(tok[i++].toLowerCase());
   validate(keys.length,'CIF 数据块没有列名。');
   while(i<tok.length&&!/^(?:_|loop_$|data_|stop_$|save_)/i.test(tok[i])){
    const row=tok.slice(i,i+keys.length);validate(row.length===keys.length,'CIF 数据列数不齐。');i+=keys.length;
    data.push(Object.fromEntries(keys.map((a,j)=>[a,row[j]])));
   }
   loops.push({keys,data})
  }else if(k.startsWith('_'))tags[k]=tok[i++];
 }
 validate(n===1,'请一次读取一个 CIF 结构。');
 const group=tags['_space_group_it_number']??tags['_symmetry_int_tables_number'];
 const name=tags['_space_group_name_h-m_alt']??tags['_symmetry_space_group_name_h-m'];
 const ops=loops.flatMap(l=>l.data.map(r=>r['_space_group_symop_operation_xyz']??r['_symmetry_equiv_pos_as_xyz']).filter(Boolean));
 validate((group||name||ops.length)&&(!group||Number(group)===1)&&(!name||name.toUpperCase().replace(/\s/g,'')==='P1')&&ops.every(x=>x.toLowerCase().replace(/\s/g,'')==='x,y,z'),'需要显式列出全部位点的 P1 结构。请先展开空间群对称操作，或改用 POSCAR。');
 const cell=['a','b','c'].map(x=>value(tags['_cell_length_'+x]));
 validate(['alpha','beta','gamma'].every(x=>Math.abs(value(tags['_cell_angle_'+x])-90)<.0001),'仅支持正交晶胞。');
 const tables=loops.filter(t=>t.keys.includes('_atom_site_fract_x'));
 validate(tables.length===1,'需要一个含分数坐标的原子表。');
 const atoms=tables[0].data.map(row=>{
  const occ=row['_atom_site_occupancy'];validate(occ===undefined||Math.abs(value(occ)-1)<1e-6,'请先处理部分占位或无序位点。');
  const name=row['_atom_site_label'],e=element(row['_atom_site_type_symbol']||name);
  return {name,e,f:['x','y','z'].map(a=>value(row['_atom_site_fract_'+a]))}
 });
 const fallback=labels(atoms.map(x=>x.e));atoms.forEach((a,j)=>a.name=a.name||fallback[j]);
 return {cell,atoms}
}
function parse(s){
 s=s.replace(/^\uFEFF/,'');
 validate(s.length<3000000,'限 3 MB 以内的坐标文件。');
 const model=/^\s*data_/im.test(s)?parseCif(s):parseVasp(s);
 const {atoms,cell}=model;
 validate(cell.every(n=>n>4&&n<500),'每个晶胞边长需大于 4 Å 且小于 500 Å。');
 validate(atoms.length>0&&atoms.length<=1800,'请输入 1 至 1800 个显式位点。');
 validate(new Set(atoms.map(a=>a.name)).size===atoms.length&&atoms.every(a=>/^[a-zA-Z0-9_()+.-]{1,40}$/.test(a.name)),'位点标签需唯一，请使用常规元素编号。');
 const el=new Set(atoms.map(a=>a.e));
 validate(el.has('Si')&&el.has('O')&&[...el].every(e=>['Si','O','Pt','C','H','Cl','N'].includes(e)),'原型面向纯硅骨架。只接受 Si、O 和可选的 Pt、C、H、N、Cl。');
 return model
}
function reference(){
 const P=[];for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)for(let c=-2;c<=2;c++)if([a,b,c].map(Math.abs).sort().join('')==='012')P.push([a,b,c]);
 const adj=P.map(p=>P.flatMap((q,i)=>Math.abs(norm(minus(p,q))-Math.SQRT2)<1e-7?[i]:[]));
 const all=new Map();
 function walk(seq){
  for(const j of adj[seq[seq.length-1]]){
   if(j===seq[0]&&[4,6].includes(seq.length)&&seq.every(v=>adj[v].filter(z=>seq.includes(z)).length===2))all.set([...seq].sort((i,k)=>i-k).join(','),seq);
   if(seq.length<6&&j>seq[0]&&!seq.includes(j))walk([...seq,j])
  }
 }
 P.forEach((p,i)=>walk([i]));
 const faces=[...all.values()];validate(faces.length===14&&faces.filter(a=>a.length===4).length===6,'参考拓扑异常。');
 const seq=faces.find(a=>a.length===4).slice();
 while(seq.length<24){
  let v=-1,count=0;
  for(let i=0;i<24;i++)if(!seq.includes(i)){
   const k=adj[i].filter(x=>seq.includes(x)).length;if(k>count){count=k;v=i}
  }
  seq.push(v)
 }
 return {adj,faces,seq}
}
const std=reference();
function analyze(input,axesMode='ab',siCut=1.90){
 validate(Number.isFinite(siCut)&&siCut>=1.5&&siCut<=2,'Si–O 截断超出范围');
 validate(axesMode==='ab'||axesMode==='abc','请选择面内或三维周期。');
 const {cell,atoms}=parse(input);
 const per=[true,true,axesMode==='abc'];
 const nearest=(a,b)=>a.map((x,i)=>per[i]?Math.round(x-b[i]):0);
 const wrapDelta=p=>p.map((x,i)=>per[i]?-Math.floor(x+1e-9):0);
 for(const a of atoms)a.f=plus(a.f,wrapDelta(a.f));
 const at=(e)=>atoms.flatMap((a,i)=>a.e===e?[i]:[]);
 const S=at('Si'),O=at('O'),Pt=at('Pt');
 validate(S.length<=500,'当前原型每次最多读取 500 个 Si，请选择较小的晶胞。');
 const frac=k=>plus(atoms[k[0]].f,im(k)),xyz=k=>mul(frac(k),cell),center=vs=>mean(vs.map(frac));
 const graph=atoms.map(()=>[]),nbCount=atoms.map(()=>0);
 let terminal=0,ignored=0,links=0,bridges=0;
 for(const o of O){
  const neigh=[];
  for(const i of S){
   const t=nearest(atoms[o].f,atoms[i].f);
   const d=norm(mul(minus(plus(atoms[i].f,t),atoms[o].f),cell));
   if(d<siCut){validate(d>1.10,'Si 与 O 距离异常，请检查重复或重叠位点。');neigh.push([i,...t]);nbCount[i]++;links++}
  }
  if(!neigh.length){ignored++;continue}
  if(neigh.length===1){terminal++;continue}
  validate(neigh.length===2,'检测到多于两个 Si 共用一个氧，超出当前模型范围。');
  bridges++;
  for(const [i,j] of [[0,1],[1,0]]){
   const a=neigh[i],b=neigh[j],t=scale(im(a),-1);
   const next=move(b,t);
   validate(!graph[a[0]].some(e=>eq(e.slot,next)),'同一对 Si 有多条氧桥，无法按简单骨架处理。');
   graph[a[0]].push({slot:next,oxygen:[o,...t]})
  }
 }
 validate(S.every(i=>nbCount[i]<=4),'出现配位数大于 4 的硅，当前截断值不适用。');
 const next=v=>graph[v[0]].map(edge=>move(edge.slot,im(v)));
 const bridge=(a,b)=>{const p=graph[a[0]].find(e=>eq(move(e.slot,im(a)),b));return p?move(p.oxygen,im(a)):null};
 const touches=(a,b)=>!!bridge(a,b);
 const ringMap=new Map(),cageMap=new Map();
 const normalized=vs=>{const z=wrapDelta(center(vs));return vs.map(v=>move(v,z))};
 function search(path){
  for(const q of next(path[path.length-1])){
   if(eq(q,path[0])){
    if([4,6].includes(path.length)&&path.every(v=>next(v).filter(x=>path.some(y=>eq(x,y))).length===2)){
     const k=key(path);if(ringMap.has(k))continue;
     const vs=normalized(path),ox=vs.map((v,i)=>bridge(v,vs[(i+1)%vs.length]));
     ringMap.set(k,{vs,ox,n:vs.length,pos:center(vs),owners:[],pts:[]});
    }
   }else if(path.length<6&&q[0]>=path[0][0]&&!path.some(v=>eq(v,q)))search([...path,q])
  }
 }
 for(const i of S)search([[i,0,0,0]]);
 const rings=[...ringMap.values()].sort((a,b)=>a.n-b.n||cmp(a.pos,b.pos));
 const used={4:0,6:0};
 for(const r of rings)r.id=(r.n===4?'4R-':'6R-')+String(++used[r.n]).padStart(2,'0');
 const plan=std.seq.map((v,i)=>({v,prior:std.seq.slice(0,i),a:std.seq.slice(0,i).find(k=>std.adj[v].includes(k))}));
 let work=0;
 function grow(map,k){
  if(++work>3000000)throw Error('超出当前搜索规模，请减少重复晶胞。');
  if(k===24){
   const K=key(map);if(cageMap.has(K))return;
   const vs=normalized(map),faces=std.faces.map(f=>f.map(j=>vs[j]));
   validate(faces.every(f=>ringMap.has(key(f))),'笼面未能匹配到独立环。');
   const edges=[];
   std.adj.forEach((arr,i)=>arr.forEach(j=>{if(i<j)edges.push([i,j,bridge(vs[i],vs[j])])}));
   validate(new Set(edges.map(e=>lookup(e[2]))).size===36,'氧桥定位异常。');
   cageMap.set(K,{vs,faces,edges,pos:center(vs)});return
  }
  const {v,a,prior}=plan[k];
  for(const q of next(map[a])){
   if(prior.some(j=>eq(q,map[j])||touches(q,map[j])!==std.adj[v].includes(j)))continue;
   map[v]=q;grow(map,k+1)
  }
 }
 // The automorphisms of the truncated octahedron act transitively on oriented square flags.
 for(const sq of rings.filter(r=>r.n===4)){
  const chosen=Array(24);sq.vs.forEach((v,j)=>chosen[std.seq[j]]=v);grow(chosen,4)
 }
 const cages=[...cageMap.values()].sort((a,b)=>cmp([a.pos[1],a.pos[0],a.pos[2]],[b.pos[1],b.pos[0],b.pos[2]]));
 for(const [i,c] of cages.entries()){
  c.id=i+1;
  c.faces=c.faces.map(vs=>{
   const r=ringMap.get(key(vs)),offset=minus(center(vs),r.pos).map(Math.round);
   r.owners.push({c:c.id,t:scale(offset,-1)});
   return {r:r.id,t:offset}
  });
 }
 // Pt is not a framework vertex. Only mark a ring when it contains all four nearest oxygens within the cutoff.
 for(const i of Pt){
  const close=[];
  for(const j of O){
   const t=nearest(atoms[i].f,atoms[j].f);
   const d=norm(mul(minus(plus(atoms[j].f,t),atoms[i].f),cell));
   if(d<2.30)close.push({k:[j,...t],d})
  }
  if(close.length!==4)continue;
  for(const r of rings)if(r.n===6){
   for(const o of r.ox.filter(k=>k[0]===close[0].k[0])){
    const delta=minus(im(o),im(close[0].k));
    if(close.every(x=>r.ox.some(p=>eq(p,move(x.k,delta)))))r.pts.push({k:[i,...delta],near:close.map(x=>({k:move(x.k,delta),d:x.d})).sort((a,b)=>a.d-b.d)})
   }
  }
 }
 const members=rings.filter(r=>r.owners.length),shared=members.filter(r=>r.owners.length===2);
 validate(members.every(r=>r.owners.length<=2),'同一环面属于超过两个候选笼，请人工复核。');
 const byID=Object.fromEntries(rings.map(r=>[r.id,r]));
 for(const c of cages){
  c.faces.sort((a,b)=>Number(!!byID[b.r].pts.length)-Number(!!byID[a.r].pts.length)||byID[b.r].n-byID[a.r].n||a.r.localeCompare(b.r));
  c.faces.forEach(f=>{
   const r=byID[f.r],other=r.owners.find(q=>q.c!==c.id||!eq(q.t,scale(f.t,-1)));
   if(other)f.next={c:other.c,t:plus(other.t,f.t)}
  })
 }
 return {cell,atoms,S,O,Pt,per,mode:axesMode,siCut,links,terminal,ignored,bridges,cages,rings,shared:shared.length,byID};
}
return {analyze,parse,plus,minus,scale,mul,norm,mean,move,im,lookup,key,eq};
});


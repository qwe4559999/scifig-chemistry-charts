(function(root,factory){
 if(typeof module!=='undefined'&&module.exports)module.exports=factory(require('./sod.js'));else root.Results=factory(root.SOD);
})(globalThis,function(M){
'use strict';
const {scale,plus,mul,minus,move,mean,norm,eq,lookup}=M;
function triple(v,prec=6){return v.map(x=>x.toFixed(prec))}
function atom(d,k){const [i,a,b,c]=k;return d.atoms[i].name+((a||b||c)?'['+[a,b,c].join(',')+']':'')}
const sequence=(r,t=[0,0,0])=>r.vs.flatMap((a,j)=>[move(a,t),move(r.ox[j],t)]);
const path=(d,r,t=[0,0,0])=>sequence(r,t).map(k=>atom(d,k)).join(' — ');
const csv=rows=>'\uFEFF'+rows.map(line=>line.map(t=>'"'+String(t).replace(/"/g,'""')+'"').join(',')).join('\r\n')+'\r\n';
function spans(d,ring,shift=[0,0,0]){
 const half=ring.n/2;
 return ring.ox.slice(0,half).map((q,j)=>{
  const a=move(q,shift),b=move(ring.ox[j+half],shift);
  const dist=norm(minus(xyz(d,a),xyz(d,b)));
  return {a,b,dist,gap:dist-2*1.35}
 }).sort((s,t)=>s.dist-t.dist)
}
function tables(d){
 const gaps=[['环号','环元数','氧位点 A','氧位点 B','三维核间距 / Å','两氧球表面间距 / Å (r=1.35 Å)','Pt 四近邻所在环','说明']];
 const cages=[['笼号','中心 fa','中心 fb','中心 fc','中心 a / Å','中心 b / Å','中心 c / Å','Si 顶点数','桥氧数','四元环','六元环','共享四元环','共享六元环','含 Pt 近邻的环面','Si 顶点与晶胞平移','桥氧与晶胞平移']];
 const rings=[['环号','环元数','环心 fa','环心 fb','环心 fc','环心 a / Å','环心 b / Å','环心 c / Å','归属完整笼数量','笼号[相对环的晶胞平移]','Pt 位点','Pt–O 近邻距离 / Å','闭环原子顺序[晶胞平移]']];
 const shares=[['共享环面','环元数','起点笼','相邻笼','相邻笼 a 平移','相邻笼 b 平移','相邻笼 c 平移','起点笼环心 fa','起点笼环心 fb','起点笼环心 fc','笼中心间距 / Å']];
 for(const c of d.cages){
  const ids=(n,shared)=>c.faces.filter(f=>d.byID[f.r].n===n&&(!shared||f.next)).map(f=>f.r).join(' ');
  cages.push([c.id,...triple(c.pos),...triple(mul(c.pos,d.cell)),24,36,ids(4),ids(6),ids(4,true),ids(6,true),c.faces.filter(f=>d.byID[f.r].pts.length).map(f=>f.r).join(' '),c.vs.map(k=>atom(d,k)).join(' '),c.edges.map(e=>atom(d,e[2])).join(' ')])
 }
 for(const r of d.rings){
  for(const q of spans(d,r))gaps.push([r.id,r.n,atom(d,q.a),atom(d,q.b),q.dist.toFixed(6),q.gap.toFixed(6),r.pts.length?'是':'否','按环序配对，仅扣除两个 O 半径，未计 Pt 及其他原子，非可通过孔径']);
  rings.push([r.id,r.n,...triple(r.pos),...triple(mul(r.pos,d.cell)),r.owners.length,r.owners.map(o=>o.c+'['+o.t.join(',')+']').join(' / '),r.pts.map(p=>atom(d,p.k)).join(' '),r.pts.map(p=>p.near.map(q=>atom(d,q.k)+' '+q.d.toFixed(5)).join(' / ')).join(' '),path(d,r)]);
  if(r.owners.length===2){
   let [a,b]=r.owners,t=minus(b.t,a.t);
   const delta=minus(plus(d.cages[b.c-1].pos,t),d.cages[a.c-1].pos);
   shares.push([r.id,r.n,a.c,b.c,...t,...triple(minus(r.pos,a.t)),norm(mul(delta,d.cell)).toFixed(5)])
  }
 }
 return {'笼中心':csv(cages),'环面':csv(rings),'共享关系':csv(shares),'环口量距':csv(gaps)}
}
function xyz(d,k){return mul(plus(d.atoms[k[0]].f,k.slice(1)),d.cell)}
function getCage(d,c,offset=[0,0,0]){
 const vertices=c.vs.map(k=>move(k,offset)),ox=c.edges.map(e=>move(e[2],offset));
 const met=new Map();
 for(const f of c.faces)for(const p of d.byID[f.r].pts){
  let k=move(p.k,plus(f.t,offset));met.set(lookup(k),k)
 }
 return [...vertices,...ox,...met.values()]
}
function localCif(d,c){
 const pts=getCage(d,c),center=mul(c.pos,d.cell),v=pts.map(k=>minus(xyz(d,k),center));
 const length=Math.max(22,Math.ceil(2*Math.max(...v.flat().map(Math.abs))+12));
 const lines=['data_SOD_cage_'+c.id,'# Nonperiodic local display in a padded cubic cell. No capping or relaxation.','# Original fractional Si centroid = '+triple(c.pos,9).join(' '),'# Source orthogonal cell (angstrom) = '+triple(d.cell,9).join(' '),
 ...['a','b','c'].map(x=>'_cell_length_'+x+' '+length),...['alpha','beta','gamma'].map(x=>'_cell_angle_'+x+' 90'),"_space_group_name_H-M_alt 'P 1'",'_space_group_IT_number 1','loop_','_space_group_symop_operation_xyz',"'x,y,z'",'loop_','_atom_site_label','_atom_site_type_symbol','_atom_site_fract_x','_atom_site_fract_y','_atom_site_fract_z','_atom_site_occupancy'];
 const seen=new Set();
 pts.forEach((k,i)=>{
  const src=d.atoms[k[0]];let label=src.name;let n=1;
  while(seen.has(label))label=src.name+'_v'+(++n);
  seen.add(label);
  lines.push([label,src.e,...triple(v[i].map(x=>.5+x/length),10),'1.0','#',atom(d,k)].join(' '))
 });return lines.join('\n')+'\n'
}
return {spans,getCage,localCif,xyz,tables,sequence,atom,path,triple}
});

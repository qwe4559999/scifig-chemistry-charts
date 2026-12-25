import {$,names,lineKinds,valueAt,setAt,getObject} from './fields.js'
const svg=(k,attrs)=>{const x=document.createElementNS('http://www.w3.org/2000/svg',k);for(const [a,b] of Object.entries(attrs))x.setAttribute(a,b);return x}
const clamp=(x,l,h)=>Math.max(l,Math.min(x,h)),rd=x=>+x.toPrecision(9)
const point=(e,box)=>[(e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height]
const toAxis=(v,lim,scale)=>scale==='log'?Math.exp(Math.log(lim[0])+v*Math.log(lim[1]/lim[0])):lim[0]+v*(lim[1]-lim[0])
export function areaFor(b,n){
 const all=Object.values(b.scene.areas).filter(a=>a.pi===n.pi)
 return all.find(a=>a.inset===!!n.inside&&(n.si==null||n.si===a.sub)&&(n.tile==null||a.seg===n.tile))||all[0]
}
export function coords(a,pt,axes=false){
 const [l,t,r,b]=a.box,x=(pt[0]-l)/(r-l),y=(b-pt[1])/(b-t)
 return axes?[x,y]:[toAxis(x,a.x,a.xscale),toAxis(y,a.y,a.yscale)]
}
export function move(s,n,b,dx,dy,area,zone,at=[.5,.5]){
 const a=area||areaFor(b,n),v=getObject(s,n),k=n.kind,p=s.panels[n.pi],q=b.handles.panels[n.pi].rect_norm
 const dim=(k==='x'||k==='y'||k==='aux')
 if(!a||v.locked||p.locked)return
 let da=dx/(a.box[2]-a.box[0]),db=-dy/(a.box[3]-a.box[1])
 const src=coords(a,at),end=coords(a,[at[0]+dx,at[1]+dy]),X=end[0]-src[0],Y=end[1]-src[1]
 const shift=(pair,x=X,y=Y)=>[rd(pair[0]+x),rd(pair[1]+y)]
 let put=x=>setAt(s,n.path,x)
 if(dim){
   v.label_dx_pt=rd((v.label_dx_pt||0)+dx*b.figure_size_in[0]*72)
   v.label_dy_pt=rd((v.label_dy_pt||0)-dy*b.figure_size_in[1]*72)
 }else if(k==='panel'||k==='inset'){
  const [l,t,r,bt]=q,rect=v.rect||[l,1-bt,r-l,bt-t]
  let [x,y,w,h]=rect
  if(k==='inset'){dx/=r-l;dy/=bt-t}
  if(zone==='resize'){
    const top=y+h;w=clamp(w+dx,.055,1-x);h=clamp(h+dy,.055,top);y=top-h
  }else{x=clamp(x+dx,0,1-w);y=clamp(y-dy,0,1-h)}
  v.rect=[x,y,w,h].map(rd)
 }else if(lineKinds.includes(k)){
  v.offset=rd((v.offset||0)+Y)
  if(v.link)for(const m of valueAt(s,n.path.slice(0,-1)))if(m.type==='text'&&m.link===v.link&&!m.locked)m.xy[1]=rd(m.xy[1]+Y)
 }else if(k==='text'){
  v.xy=v.coords==='axes'?shift(v.xy,da,db):shift(v.xy)
  if(p.segments&&v.coords!=='axes'){
    const endPt=[at[0]+dx,at[1]+dy]
    const other=Object.values(b.scene.areas).find(g=>g.pi===n.pi&&endPt[0]>=g.box[0]&&endPt[0]<=g.box[2])
    if(other&&other.seg!==a.seg){v.seg=other.seg;v.xy[0]=rd(coords(other,endPt)[0])}
  }
 }else if(k==='arrow'){
  if(zone!=='tail')v.xy=shift(v.xy)
  if(zone!=='head')v.xytext=shift(v.xytext)
 }else if(k==='vline'){v.x=rd(v.x+X)}
 else if(k==='hline'){v.y=rd(v.y+Y)}
 else if(k==='axvspan'){v.x0=rd(v.x0+X);v.x1=rd(v.x1+X)}
 else if(k==='comb'){v.x_positions=(v.x_positions||v.x).map(z=>rd(z+X));v.y_base=rd(v.y_base+Y);v.y_top=rd(v.y_top+Y);if(v.x_span)v.x_span=v.x_span.map(z=>rd(z+X))}
 else if(k==='legend'){
   const bb=b.scene.items[n.id]?.[0]?.box
   if(!bb)return
   v.loc='upper left';v.borderaxespad=0;v.bbox=coords(a,[bb[0]+dx,bb[1]+dy],true).map(rd)
 }else if(k==='sample_label'){
  const h=b.handles.items.find(m=>m.id===n.id)?.props
  v.xy=shift(v.xy||h?.xy||[.96,.88],da,db);v.ha=v.ha||h?.ha||'right';v.va=v.va||h?.va||'top'
 }else if(['letter','title','tile_letter','badge','scale_bar'].includes(k)){
  let start={letter:[-.20,1.03],title:[.5,1.025],tile_letter:[.05,.94],badge:[.94,.94],scale_bar:[.08,.08]}[k]
  if(k==='letter'||k==='title'){da=dx/(q[2]-q[0]);db=-dy/(q[3]-q[1])}
  v.x=rd((v.x??start[0])+da);v.y=rd((v.y??start[1])+db)
 }else return
 put(v)
}
export function overlay(api){
 const {b,nodes,selected,edit,choose,mode,clean,region,showRegion,selectTab}=api,host=$('targets'),W=host.clientWidth,H=host.clientHeight
 host.replaceChildren();if(!b||!W||!H)return
 host.setAttribute('viewBox','0 0 '+W+' '+H)
 host.style.pointerEvents=clean?'none':'auto'
 if(clean)return
 const rect=([l,t,r,bt],pad=0)=>({x:l*W-pad,y:t*H-pad,width:Math.max((r-l)*W+2*pad,1),height:Math.max((bt-t)*H+2*pad,1)})
 const defs=svg('defs',{});host.append(defs)
 for(const [id,a] of Object.entries(b.scene.areas)){
    const clip=svg('clipPath',{id:'clip'+id.replaceAll(':','_')})
    clip.append(svg('rect',rect(a.box)));defs.append(clip)
 }
 function bind(shape,n,area,zone,cls=''){
   const k=n.kind,active=selected.some(q=>q.id===n.id)
   const canDrag=!n.obj.locked&&(!['tile','fill','bar','bar_stacked','lines','sub'].includes(k))&&(!['x','y','aux'].includes(k)||zone==='label')&&(k!=='panel'||mode==='layout')
   const lockX=k==='hline'||lineKinds.includes(k),lockY=k==='vline'||k==='axvspan'
   shape.setAttribute('class','hit '+cls+(active?' selected':'')+(canDrag?' drag'+(lockX?' vertical':lockY?' horizontal':''):''))
   shape.dataset.key=n.id;shape.dataset.zone=zone||'object'
   let title=svg('title',{});title.textContent=(names[k]||k)+' · '+n.label+(canDrag?'　拖动调整':'　点击设置');shape.append(title)
   if(mode!=='region')shape.onpointerdown=e=>{
    if(e.button!==0)return
    e.stopPropagation();e.preventDefault()
    const multiple=e.shiftKey||e.ctrlKey||e.metaKey
    const box=host.getBoundingClientRect(),at=point(e,box)
    const ghost=shape.cloneNode(true)
    choose(n.id,multiple,true)
    if(!canDrag||multiple)return
    let dx=0,dy=0,moved=false
    const drag=ev=>{
     dx=lockX?0:(ev.clientX-e.clientX)/box.width;dy=lockY?0:(ev.clientY-e.clientY)/box.height
     if(Math.abs(dx)*W+Math.abs(dy)*H<2&&!moved)return
     if(!moved){ghost.setAttribute('class','hit ghost');host.append(ghost);moved=true}
     ghost.setAttribute('transform','translate('+dx*W+','+dy*H+')')
     $('status').textContent=(names[k]||'对象')+'　Δx '+(dx*100).toFixed(1)+'%　Δy '+(-dy*100).toFixed(1)+'%'
    }
    const done=ev=>{
     window.removeEventListener('pointermove',drag);window.removeEventListener('pointerup',done);window.removeEventListener('pointercancel',done);ghost.remove()
     if(moved&&ev.type!=='pointercancel')edit(s=>move(s,n,b,dx,dy,area,zone,at),'已移动'+names[k])
    }
    window.addEventListener('pointermove',drag);window.addEventListener('pointerup',done);window.addEventListener('pointercancel',done)
   }
   host.append(shape)
 }
 for(const h of b.handles.panels){
   const n=nodes.find(o=>o.id==='p'+h.panel_index)
   if(!n||n.obj.visible===false)continue
   bind(svg('rect',rect(h.rect_norm)),n,null,'panel',mode==='layout'?'solid layout':'solid panelhit')
   if(mode==='layout'){
    const [l,t,r,bt]=h.rect_norm
    bind(svg('rect',{x:r*W-7,y:bt*H-7,width:14,height:14}),n,null,'resize','solid resize')
   }
 }
 if(mode==='select'){
   const order=k=>({tile:0,axvspan:1,fill:2,bar:2,bar_stacked:2,comb:3,line:4,lines:4,marker:4,scatter:4,line_marker:4,arrow:5,vline:5,hline:5,x:6,y:6,aux:6,inset:7,legend:11}[k]??9)
   for(const n of [...nodes].sort((a,b)=>order(a.kind)-order(b.kind))){
    if(n.obj.visible===false)continue
    for(const o of b.scene.items[n.id]||[]){
     const ar=b.scene.areas[o.area]||areaFor(b,n)
     if(o.box){
      const shape=svg('rect',rect(o.box,o.zone==='spine'?3:o.zone==='tile'?0:2.6))
      bind(shape,n,ar,o.zone,'solid'+(o.zone==='tile'?' tile':''))
     }else if(o.path?.length){
       const pts=[]
       for(let i=0;i<o.path.length;i+=2)pts.push((o.path[i]*W).toFixed(2)+','+(o.path[i+1]*H).toFixed(2))
       const shape=pts.length>1?svg(o.closed?'polygon':'polyline',{points:pts.join(' ')}):svg('circle',{cx:o.path[0]*W,cy:o.path[1]*H,r:4})
       if(o.area)shape.setAttribute('clip-path','url(#clip'+o.area.replaceAll(':','_')+')')
       bind(shape,n,ar,o.zone,o.closed?'solid':'')
       if(o.zone==='arrow'&&selected.some(z=>z.id===n.id))for(const i of [0,2])bind(svg('circle',{cx:o.path[i]*W,cy:o.path[i+1]*H,r:6}),n,ar,i===0?'head':'tail','solid resize')
     }
    }
   }
 }
 if(region)host.append(svg('rect',{...rect(region),class:'regionbox'}))
 if(api.qaOpen)for(const v of b.qa.violation_boxes||[])host.append(svg('rect',{...rect(v.bbox_norm),class:'problem'}))
 host.onpointerdown=e=>{
  if(e.target===host&&mode!=='region'){choose('figure');return}
  if(mode!=='region')return
  const box=host.getBoundingClientRect(),[x,y]=point(e,box),o=svg('rect',{class:'regionbox'});let r
  host.append(o)
  function draw(ev){let [a,b]=point(ev,box).map(q=>clamp(q,0,1));r=[Math.min(a,x),Math.min(b,y),Math.max(a,x),Math.max(b,y)]
    for(const [k,v] of Object.entries(rect(r)))o.setAttribute(k,v)}
  window.addEventListener('pointermove',draw)
  window.addEventListener('pointerup',()=>{window.removeEventListener('pointermove',draw);showRegion(r)}, {once:true})
 }
}


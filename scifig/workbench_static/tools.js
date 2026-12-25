import {$,el,btn,select,field,group,note,valueAt,setAt,getObject,getColor,names,lineKinds,fonts,weight,dash,mini,table} from './fields.js'
import {areaFor,coords} from './pick.js'
const wide={wide:true}
export function insert(api,kind){
 const {edit,b,n}=api
 const pi=n?.pi??0,p=b.spec.panels[pi],pres='p'+pi
 if(!p||p.montage||p.locked)return api.notify('请先选择可编辑的曲线图。',true)
 let key=pres+':'+kind
 const si=n.si??(p.subpanels?0:null),base=si==null?p:p.subpanels[si]
 let a=areaFor(b,{pi,si})
 if(!a)return
 const [left,top,right,bottom]=a.box
 const xy=(x,y)=>coords(a,[left+x*(right-left),bottom-y*(bottom-top)]).map(d=>+d.toPrecision(6))
 const center=xy(.52,.65)
 if(['letter','title','legend','inset'].includes(kind)){
   if(p[kind])return api.choose(key)
   const obj={letter:{text:p.id||'A',x:.02,y:.88},title:{text:'Title',x:.5,y:1.014,size:11},legend:{loc:'upper right'},inset:{rect:[.55,.5,.41,.45],plots:structuredClone(base.plots.filter(x=>lineKinds.includes(x.type))),xlim:[xy(.25,.3)[0],xy(.55,.3)[0]],ylim:a.y,tick_size:7}}[kind]
   if(kind==='inset'&&p.segments)return api.notify('断轴面板不支持插图。',true)
   if(kind==='legend'&&!base.plots?.some(t=>t.label||t.labels)&&!p.subpanels&&!base.plots?.some(t=>lineKinds.includes(t.type)))return api.notify('请先添加带名称的数据曲线。',true)
   edit(s=>{
     const panel=s.panels[pi]
     panel[kind]=obj
     if(kind==='legend')for(const entry of [panel,...(panel.subpanels||[])])for(const t of entry.plots||[])if(lineKinds.includes(t.type)&&!t.label&&!t.locked)t.label=String(t.y)
     if(kind==='title'&&a.box[1]<.092){const [l,t,r,bt]=b.handles.panels[pi].rect_norm;panel.rect=[l,1-bt,r-l,Math.max(.05,bt-.11)]}
   },'添加'+names[kind],key);return
 }
 if(kind==='line'){
  const options=b.datasets.filter(x=>x.cols.length>1)
  if(!options.length)return api.notify('当前图件没有可用数据列。',true)
  const form=api.dialog('添加数据曲线'),ds=field(form,'数据表','select',options[0].key,null,{...wide,list:options.map(d=>[d.key,d.filename])})
  const x=field(form,'横轴数据列','select','',null,wide),y=field(form,'纵轴数据列','select','',null,wide)
  function optionsFor(){const fields=options.find(d=>d.key===ds.value).cols
    for(const s of [x,y])s.replaceChildren(...fields.map(c=>new Option(c,c)))
    y.selectedIndex=1}
  ds.onchange=optionsFor;optionsFor()
  form.append(btn('添加到绘图区',()=>{add({type:'line',data:ds.value,x:x.value,y:y.value,label:y.value,color:'#13796f'});$('modal').close()},'wide accent'));return
 }
 const obj={text:{type:'text',text:'Label',xy:center,size:b.appearance.size.legend,va:'center',color:'#102f46'},
  vline:{type:'vline',x:center[0],ls:'--',lw:1,color:'#526875',ymin:.06,ymax:.92},
  hline:{type:'hline',y:center[1],ls:'--',lw:1,color:'#526875'},
  arrow:{type:'arrow',xy:xy(.5,.6),xytext:xy(.65,.8),style:'-|>',color:'#15334a',lw:1.4},
  axvspan:{type:'axvspan',x0:xy(.37,.2)[0],x1:xy(.52,.2)[0],color:'#55aeaa',alpha:.2}}[kind]
 if(obj){if(p.segments&&kind!=='hline')obj.seg=a.seg;add(obj)}
 function add(v){
  const prefix=si==null?pres:pres+':sub'+si
  edit(s=>{const q=si==null?s.panels[pi]:s.panels[pi].subpanels[si];(q.plots??=[]).push(v)},'添加'+names[v.type],prefix+':plot:'+(base.plots||[]).length)
 }
}
export function action(api,op,arg){
 const {b,n,edit,choose,notify,dialog,selected,nodes}=api
 if(!n)return
 const p=b.spec.panels[n.pi],prefix='p'+n.pi
 if(op==='single')return choose(n.id)
 if(op==='paper')return applyTheme(api,'origin-times-bold','publication-pastel')
 if(op==='same'||op==='alltext'){
   const subset=nodes.filter(x=>x.pi===n.pi&&!x.inside&&!x.obj.locked&&(op==='alltext'?x.kind==='text':lineKinds.includes(x.kind)))
   if(!subset.length)return notify('此区没有对应图层。',true)
   return api.selectMany(subset.map(x=>x.id))
 }
 if(op==='lock'){return edit(s=>{const t=getObject(s,n);t.locked=!t.locked;setAt(s,n.path,t)},n.obj.locked?'已解锁':'已锁定')}
 if(n.obj.locked||p?.locked)return notify('当前对象已锁定。',true)
 if(op==='hide'||op==='show'){
  return edit(s=>{for(const item of selected){
    if(item.obj.locked||!item.path.length)continue
    const v=getObject(s,item);v.visible=op==='show';setAt(s,item.path,v)
    if(v.link&&lineKinds.includes(item.kind))for(const m of valueAt(s,item.path.slice(0,-1)))if(m.link===v.link&&m.type==='text'&&!m.locked)m.visible=v.visible
  }},op==='hide'?'已隐藏':'已显示')
 }
 if(op==='addSample')return edit(s=>setAt(s,n.path.concat('sample_label'),{text:'Sample',xy:[.94,.75]}),'添加样品名',n.id+':sample_label')
 if(op==='newtile')return edit(s=>setAt(s,n.path.concat(arg),arg==='scale_bar'?{text:'',frac:.2,x:.1,y:.08,color:'#ffffff'}:{text:arg==='letter'?'A':'Si',x:.06,y:.94,ha:'left',va:'top'}),'新建标签',n.id+':'+arg)
 if(op==='space'){
   const all=nodes.filter(x=>x.pi===n.pi&&lineKinds.includes(x.kind)&&!x.inside&&x.si===n.si&&!x.obj.locked&&x.obj.visible!==false)
   const group=selected.length>1?all.filter(x=>selected.includes(x)):all
   if(group.length<2)return notify('请在同一绘图区选取至少两条曲线。',true)
   const d=dialog('等距堆叠 · '+group.length+' 条曲线')
   const first=group[0].obj.offset||0,step=(group[1].obj.offset||0)-first||1
   const base=field(d,'第一条的偏移量','number',first),gap=field(d,'相邻曲线间距','number',+step.toPrecision(6))
   const adapt=field(d,'同步调整纵轴范围','checkbox',true,()=>{},wide)
   d.append(note('只移动显示位置，保留原始强度和各曲线倍率。有关联的样品行标会一起移动。'))
   d.append(btn('应用间距',()=>{
    if(!base.value||!gap.value)return
    edit(s=>{
     let mn=0,mx=0
     group.forEach((obj,i)=>{
       const pl=valueAt(s,obj.path),off=+base.value+i*Number(gap.value),delta=off-(pl.offset||0)
       mn=Math.min(mn,delta);mx=Math.max(mx,delta)
       pl.offset=+off.toPrecision(9)
       if(pl.link)for(const v of valueAt(s,obj.path.slice(0,-1)))if(v.link===pl.link&&v.type==='text'&&!v.locked)v.xy[1]+=delta
     })
     const owner=n.si!=null?s.panels[n.pi].subpanels[n.si]:s.panels[n.pi]
     if(adapt.checked&&owner.y?.lim){
       const [l,h]=owner.y.lim
       owner.y.lim=l<h?[l+mn,h+mx]:[l+mx,h+mn]
     }
    },'已等距排列');$('modal').close()
   },'wide accent'));return
 }
 if(op==='delete'){
   if(n.plot==null&&!['legend','title','letter','inset','sample_label','scale_bar','tile_letter','badge'].includes(n.kind))return
   return edit(s=>{
     if(n.plot==null)setAt(s,n.path,undefined)
     else {const group=valueAt(s,n.path.slice(0,-1));const gone=group.splice(n.plot,1)[0]
       if(gone.link&&lineKinds.includes(n.kind)){const j=group.findIndex(x=>x.type==='text'&&x.link===gone.link&&!x.locked);if(j>=0)group.splice(j,1)}
     }
   },'已移除图层，可撤销',prefix)
 }
 if(n.plot==null)return
 const group=valueAt(b.spec,n.path.slice(0,-1)),newidx=n.plot+(op==='up'?-1:1)
 if(op==='duplicate'){
  const v=structuredClone(n.obj);delete v.link
  if(v.label)v.label+=' copy'
  if(Array.isArray(v.xy)){const a=areaFor(b,n);v.xy[1]+=(v.coords==='axes'?1:a.y[1]-a.y[0])*.035}
  return edit(s=>valueAt(s,n.path.slice(0,-1)).splice(newidx,0,v),'已复制图层',n.id.replace(/\d+$/,newidx))
 }
 if(newidx<0||newidx>=group.length||group[newidx].locked)return
 edit(s=>{const a=valueAt(s,n.path.slice(0,-1));[a[newidx],a[n.plot]]=[a[n.plot],a[newidx]]},'已调整顺序',n.id.replace(/\d+$/,newidx))
}
function applyTheme(api,theme,palette){
 const {edit,cat}=api
 edit(s=>{
  const pal=cat.palettes.find(p=>p.id===palette)
  if(theme){
    s.theme=theme;s.style??={}
    for(const k of ['theme','size','font','tick','spines','line','legend'])delete s.style[k]
    if((s.figure?.width_in||7.09)<7.5&&s.style.scale>1.5)s.style.scale=1
  }
  if(pal)s.palette=palette
  for(const p of s.panels){
   if(p.locked)continue
   if(theme){
    for(const k of ['frame_lw','frame_color','box','spine_visibility'])delete p[k]
    for(const ax of [p.x,p.y])if(ax&&!ax.locked)for(const k of ['labelsize','label_family','label_weight','label_color','tick_size','tick_width','tick_length','direction','tick_color','tick_family','tick_weight','tick_labelcolor'])delete ax[k]
    if(p.legend&&!p.legend.locked)for(const k of ['fontsize','family','weight','color'])delete p.legend[k]
   }
   for(const q of [p,...(p.subpanels||[]),...(p.inset?[p.inset]:[])]){
    let i=0,j=0
    const seq=s.powder&&palette==='publication-pastel'?(s.powder.kind==='stack'?cat.powder_style.stack_colors:cat.powder_style.overlay_colors):pal?.sequence
    for(const m of q.plots||[]){
     if(m.locked)continue
     if(lineKinds.includes(m.type)){
       if(theme)delete m.lw
       if(seq?.length){const newColor=seq[(i++)%seq.length];for(const k of ['mfc','mec'])if(m[k]===m.color)m[k]=newColor;m.color=newColor}
     }else if(pal&&m.type==='fill'&&pal.fills?.length)m.color=pal.fills[(j++)%pal.fills.length]
     else if(pal&&m.type==='bar_stacked')m.colors=m.y.map((x,i)=>pal.sequence[i%pal.sequence.length])
    }
   }
  }
 },theme?'已统一主题，可撤销':'已更新配色')
}
export function themes(api){
 const out=$('theme'),{b,edit,cat}=api,t=b.appearance
 const old=out.scrollTop;out.replaceChildren(el('h3','','图件样式'))
 out.append(note('主题统一字体、框线和刻度。修改后可撤销。'))
 const grid=el('div','fields spaced');out.append(grid)
 field(grid,'绘图主题','select',b.spec.theme||'origin-times-bold',v=>applyTheme(api,v,cat.defaults[v].palette),{wide:true,list:cat.themes.map(s=>[s.id,s.id==='origin-times-bold'?'论文默认 · Times 粗体':s.label])})
 field(grid,'曲线配色','select',b.spec.palette||t.palette,v=>applyTheme(api,null,v),{wide:true,list:cat.palettes.map(p=>[p.id,p.id==='publication-pastel'?'科研柔色 (Publication Pastel)':p.name])})
 const colors=el('div','palette wide');grid.append(colors)
 for(const c of b.palette_values.sequence){const dot=el('i','swatch');dot.style.background=c;dot.title=c;colors.append(dot)}
 grid.append(btn('应用论文样式',()=>applyTheme(api,'origin-times-bold','publication-pastel'),'wide applyset'))
 const set=(k,v)=>edit(s=>setAt(s,['style',...k.split('.')],v),'更新全局样式')
 const type=group(out,'全局文字')
 field(type,'字体','select',t.font.family,v=>set('font.family',v),{wide:true,list:fonts})
 field(type,'字重','select',t.font.weight,v=>set('font.weight',v),{list:weight,wide:true})
 for(const [k,l] of [['label','轴标题'],['tick','刻度'],['legend','图例'],['panel','子图编号'],['annot','普通标注']])field(type,l+' (pt)','number',t.size[k],v=>set('size.'+k,v),{min:1,max:100,step:.1})
 const lines=group(out,'默认线宽')
 for(const [k,l,v] of [['spines.lw','边框',t.spines.lw],['line.data','曲线',t.line.data],['tick.length','刻度长度',t.tick.length],['tick.width','刻度线宽',t.tick.width]])field(lines,l+' (pt)','number',+v.toFixed(3),v=>set(k,v),{min:0,max:35,step:.05})
 lines.append(note('对象单独设置的字号或线宽优先于默认值。'))
 out.append(btn('调整画幅与导出分辨率',()=>api.choose('figure'),'applyset spaced'))
 out.scrollTop=old
}

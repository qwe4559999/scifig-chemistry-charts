import {$,el,btn,select,field,group,note,valueAt,setAt,getObject,getColor,names,lineKinds,fonts,weight,dash,mini} from './fields.js'
const ha=[['left','左对齐'],['center','居中'],['right','右对齐']],va=[['top','顶部'],['center','居中'],['bottom','底部'],['baseline','基线']]
const pos=[['upper left','左上'],['upper center','上方居中'],['upper right','右上'],['center left','左侧居中'],['center','居中'],['center right','右侧居中'],['lower left','左下'],['lower center','下方居中'],['lower right','右下'],['best','自动']]
const wide={wide:true},range=(step,min,max)=>({step,min,max}),unit=range(.01,0,1),pt=range(.5,1,120),pen=range(.1,0,20)
const keyPath=s=>s.split('.').map(k=>/^\d+$/.test(k)?+k:k)
function form(api,parent,node,selection){
 let root=Array.isArray(selection)?selection:[node],g
 const {b,edit}=api,t=b.appearance
 const o=node.obj
 const put=(path,v,lab,hook)=>edit(s=>{
  for(const n of root){
   const before=getObject(s,n)
   if(before.locked)continue
   const old=structuredClone(before)
   setAt(s,[...n.path,...keyPath(path)],v)
   const q=getObject(s,n)
   if(hook)hook(q,v,n,old,s)
   if(before.link&&['offset','label','visible'].includes(path)&&lineKinds.includes(n.kind)){
    const mates=valueAt(s,n.path.slice(0,-1)).filter(a=>a.type==='text'&&a.link===q.link&&!a.locked)
    for(const m of mates){
      if(path==='offset')m.xy[1]+=v-(old.offset||0)
      if(path==='label')m.text=v
      if(path==='visible')m.visible=v
    }
   }
  }
 },lab)
 const start=(title,open=true)=>{g=group(parent,title,open);return g}
 function control(k,l,type,def,opts={},hook){
  let v=valueAt(o,keyPath(k))??def
  if(type==='color')v=getColor(v,getColor(def,'#000000'))
  if(type==='number'&&typeof v==='string')v=t.size[v]||def
  if(type==='number'&&typeof v==='number')v=Number(v.toPrecision(9))
  return field(g,l,type,v,val=>put(k,val,l,hook),opts)
 }
 const num=(k,l,d,opts={},hook)=>control(k,l,'number',d,opts,hook)
 const col=(k,l,d='#000000',opts=wide)=>control(k,l,'color',d,opts)
 const str=(k,l,d='',opts=wide,hook)=>control(k,l,'text',d,opts,hook)
 const chk=(k,l,d=false,hook)=>control(k,l,'checkbox',d,{},hook)
 const sel=(k,l,d,list,w=false,hook)=>control(k,l,'select',d,{list,wide:w},hook)
 const list=(k,l,d=[],hook)=>control(k,l,'list',d,wide,hook)
 const words=(k,l,d=[])=>control(k,l,'words',d,{wide:true,placeholder:'用 | 分隔'})
 function font(sizeKey='size',def=t.size.legend,prefix=''){
  sel(prefix+'family','字体',t.font.family,fonts,true);num(sizeKey,'字号 (pt)',def,pt);sel(prefix+'weight','字重',t.font.weight,weight)
  col(prefix+'color','文字颜色');num(prefix+'rotation','旋转 (°)',0,range(5,-360,360));chk(prefix+'italic','斜体')
 }
 function point(key,lab,def=[0,0],st='any'){
  const v=o[key]||def
  for(const i of [0,1])field(g,lab+' '+(i?'Y':'X'),'number',v[i],x=>put(key,[i?v[0]:x,i?x:v[1]],lab),{step:st})
 }
 function sty(){
   col('color','颜色',node.color||'#6699ba')
   num('lw','线宽 (pt)',t.line.data,pen)
   sel('ls','线型','-',dash,false,q=>delete q.dashes)
   num('alpha','不透明度',1,range(.05,0,1));num('zorder','绘制顺序',2,range(1,-10,100))
 }
 function limits(cfg,axis,def){
   const v=cfg.lim||def||[0,1]
   field(g,'起点','number',v[0],x=>{if(x===v[1])throw Error('起止值不能相同');put('lim',[x,v[1]],'轴范围',q=>q.strict_range=true)})
   field(g,'终点','number',v[1],x=>{if(x===v[0])throw Error('起止值不能相同');put('lim',[v[0],x],'轴范围',q=>q.strict_range=true)})
   g.append(btn('反向显示',()=>put('lim',[...v].reverse(),'反向坐标',q=>q.strict_range=true),'wide'))
 }
 return {t,o,put,start,num,col,str,chk,sel,list,words,font,point,sty,limits,append:(...a)=>g.append(...a)}
}

export function inspector(api){
 const {b,n,selected,edit,action}=api
 const parent=$('editor'),header=$('titlebar'),prev=header.dataset.sel,scroll=parent.scrollTop
 const savedOpen=Object.fromEntries(Array.from(parent.querySelectorAll('details')).map(d=>[d.firstChild.textContent,d.open]))
 const same=prev===selected.map(k=>k.id).join(',')
 header.dataset.sel=selected.map(k=>k.id).join(',');header.replaceChildren();parent.replaceChildren()
 if(!n)return
 const k=n.kind,multi=selected.length>1
 const {t,o,put,start,num,col,str,chk,sel,list,words,font,point,sty,limits,append}=form(api,parent,n,selected)
 const p=b.spec.panels[n.pi], panel=b.handles.panels[n.pi],seg=panel?.segments?.find(s=>s.subpanel_index===(n.si??null))||panel?.segments?.[0]
 const tag=names[k]||k
 header.append(el('h3','',multi?'批量编辑 '+selected.length+' 个对象':tag+(n.label&&n.label!==tag&&!['panel','figure'].includes(k)?' · '+n.label:'')))
 const tools=[]
 if(!multi&&n.plot!=null)tools.push(btn('复制',()=>action('duplicate')),btn('上移',()=>action('up')),btn('下移',()=>action('down')))
 if(!multi&&k!=='figure')tools.push(btn(o.locked?'解锁':'锁定',()=>action('lock')))
 if(!multi&&((n.plot!=null)||['title','legend','inset','letter','badge','scale_bar','tile_letter','sample_label'].includes(k)))tools.push(btn('移除',()=>action('delete'),'bad'))
 if(tools.length)mini(header,...tools)
 if(o.locked&&!multi){let g=start('已锁定');g.append(note('先解锁当前图层，再修改属性。'));return}
 if(multi){
  start('共同属性')
  if(selected.every(x=>[...lineKinds,'vline','hline','arrow','comb'].includes(x.kind)))sty()
  else if(selected.every(x=>['text','letter','sample_label','title','badge','tile_letter'].includes(x.kind)))font()
  else if(selected.every(x=>x.kind==='fill')){col('color','填充色');num('alpha','不透明度',.8,unit);chk('gradient','渐变填充')}
  else if(selected.every(x=>['x','y','aux'].includes(x.kind))){num('labelsize','标题字号',t.size.label,pt);num('tick_size','刻度字号',t.size.tick,pt);sel('direction','刻度方向','in',[['in','朝内'],['out','朝外']],true)}
  else append(note('同类曲线、文字、填充或坐标轴可以批量设置样式。'))
  if(selected.every(x=>lineKinds.includes(x.kind)))append(btn('所选曲线等距堆叠',()=>action('space'),'wide'))
  if(selected.every(x=>x.plot!=null))append(btn('隐藏所选图层',()=>action('hide'),'wide'))
  append(btn('退出多选',()=>action('single'),'wide'))
 }else if(k==='figure'){
   start('画布尺寸')
   num('figure.width_in','宽度 (in)',b.figure_size_in[0],range(.1,1,25));num('figure.height_in','高度 (in)',b.figure_size_in[1],range(.1,1,25))
   num('figure.dpi','PNG 分辨率',b.spec.figure?.dpi||600,range(50,72,1200))
   num('style.scale','整体字号倍率',b.spec.style?.scale||1,range(.05,.2,4))
   append(btn('统一为组内论文样式',()=>action('paper'),'wide applyset'))
   start('绘图区域')
   for(const [i,panel] of b.spec.panels.entries())append(btn('编辑绘图区 '+panel.id,()=>api.choose('p'+i),'wide'))
   append(note('选择“布局”可移动绘图区或拖动右下角调整大小。'))
 }else if(k==='panel'){
   start('绘图区位置与大小')
   const [l,top,r,bot]=panel.rect_norm,rect=o.rect||[l,1-bot,r-l,bot-top]
   ;['左侧','底部','宽度','高度'].forEach((label,i)=>{
     field(parent.lastChild.lastChild,label+' (%)','number',+(rect[i]*100).toFixed(3),v=>{let a=[...rect];a[i]=v/100;put('rect',a,'修改绘图区')},range(.5,i>=2?1:0,100))
   })
   if(o.montage){
    start('图像拼版');num('montage.grid.0','行数',1,range(1,1,20));num('montage.grid.1','列数',1,range(1,1,20));num('montage.gap.0','列间距',.004,range(.001,0,.2));num('montage.gap.1','行间距',.004,range(.001,0,.2));num('montage.frame_lw','边框宽度',0,pen);col('montage.frame_color','边框色','#222222',{})
   }else{
    append(btn('编辑横轴',()=>api.choose(n.id+':x')),btn('编辑纵轴',()=>api.choose(n.id+':y')))
    start('边框与网格')
    chk('box','四边框',t.spines.all);num('frame_lw','边框宽度 (pt)',t.spines.lw,pen)
    col('frame_color','边框色');col('facecolor','绘图区底色','#ffffff')
    chk('grid','显示网格')
    sel('grid_style.axis','网格方向','both',[['both','双向'],['x','竖线'],['y','横线']])
    if(o.grid){col('grid_style.color','网格色','#000000');num('grid_style.lw','网格线宽',.4,pen);num('grid_style.alpha','网格不透明度',.25,unit);sel('grid_style.ls','网格线型','-',dash,true)}
    if(o.segments){
      start('断轴与分段');num('break_gap','段间距',.016,range(.002,0,.2))
      o.segments.forEach((v,i)=>list('segments.'+i,'第 '+(i+1)+' 段起止值、权重',v))
    }
    if(o.subpanels){
      start('分峰子谱');num('hspace','谱间距',0,range(.001,0,.12));num('divider_lw','分隔线宽',1,pen)
      col('divider_color','分隔线色');chk('inner_xticks','内部刻度');sel('stack_order','顺序','top_to_bottom',[['top_to_bottom','由上至下'],['bottom_to_top','由下至上']])
    }
    start('批量修改')
    append(btn('等距堆叠曲线',()=>action('space'),'wide'),btn('选中本区全部曲线',()=>action('same'),'wide'),btn('设定同类标注字号',()=>action('alltext'),'wide'))
   }
 }else if(['x','y','aux'].includes(k)){
   const dim=n.dim||k
   start('坐标与刻度')
   str('label','轴标题')
   if(!(p.segments&&dim==='x'||p.subpanels&&dim==='y'))limits(o,dim,seg?.[dim+'lim'])
   else append(note(dim==='x'?'断轴的范围和比例在绘图区的“断轴与分段”中修改。':'各条子谱的纵轴范围在相应的子谱中修改。'))
   chk('hide','隐藏整轴');chk('tick_labels','刻度数字',true)
   const tickMode=o.tick_step?'interval':o.ticks==null?'auto':o.ticks.length?'custom':'off'
   const g=parent.lastChild.lastChild
   field(g,'主刻度','select',tickMode,v=>edit(s=>{
    const a=getObject(s,n),lim=a.lim||seg[dim+'lim']
    delete a.ticks;delete a.tick_step;delete a.ticklabels
    if(v==='off')a.ticks=[]
    if(v==='interval')a.tick_step=+(Math.abs(lim[1]-lim[0])/5).toPrecision(6)
    if(v==='custom')a.ticks=Array.from({length:6},(_,i)=>+(lim[0]+i*(lim[1]-lim[0])/5).toPrecision(6))
    setAt(s,n.path,a)
   },'刻度模式'),{wide:true,list:[['auto','自动'],['custom','手工指定'],['interval','等间距'],['off','不显示']]})
   if(tickMode==='custom'){list('ticks','刻度位置',[],q=>{delete q.ticklabels});words('ticklabels','刻度文字（用 | 分隔）')}
   if(tickMode==='interval')num('tick_step','主刻度间隔',1,{...wide,min:1e-10})
   num('minor','次刻度间隔（0 关闭）',0,range(.1,0,1e10),(q,v)=>{if(v===0)q.minor=false})
   sel('direction','方向',t.tick.direction,[['in','向内'],['out','向外'],['inout','双向']])
   start('轴标题样式')
   font('labelsize',t.size.label,'label_')
   num('labelpad','标题间距 (pt)',4,range(.5,-60,120))
   num('label_dx_pt','水平微调 (pt)',0,range(.5,-600,600));num('label_dy_pt','垂直微调 (pt)',0,range(.5,-600,600))
   start('刻度样式',false)
   sel('tick_family','字体',t.font.family,fonts,true);num('tick_size','字号',t.size.tick,pt);sel('tick_weight','字重',t.font.weight,weight)
   num('tick_length','长度',t.tick.length,pen);num('tick_width','粗细',t.tick.width,pen);num('tick_pad','间距',t.tick.pad,range(.5,-20,50));num('tick_angle','文字旋转',0,range(5,-360,360))
   col('tick_color','刻度颜色');col('tick_labelcolor','数字颜色')
   if(k!=='aux')chk(dim==='x'?'top_ticks':'right_ticks',dim==='x'?'顶部刻度':'右侧刻度')
   str('tickformat','格式，如 %.1f','','' ,(q,v)=>{if(!v)delete q.tickformat})
   sel('scale','坐标比例','linear',[['linear','线性'],['log','对数']],true)
 }else if(k==='sub'){
   start('子谱尺寸')
   num('height','高度权重',1,range(.1,.01,100));point('y.lim','纵轴起止',seg?.ylim||[0,1])
   list('y.ticks','刻度值',[])
   append(btn('编辑样品标签',()=>o.sample_label?api.choose(n.id+':sample_label'):action('addSample'),'wide'))
 }else if(k==='legend'){
   start('位置与内容')
   sel('loc','位置',o.loc||'upper right',pos,true,q=>delete q.bbox)
   point('bbox','锚点',o.bbox||[.97,.97],.01);num('ncol','列数',1,range(1,1,15));num('fontsize','字号 (pt)',t.size.legend,pt)
   str('title','图例标题');words('entries','图例条目（用 | 分隔）',o.proxies?.map(p=>p.label)||p.plots?.filter(p=>p.label&&p.visible!==false).map(p=>p.label)||[])
   words('notes','附注（用 | 分隔）',o.notes||(o.note?[o.note]:[]))
   start('字体与间距')
   sel('family','字体',t.font.family,fonts,true);sel('weight','字重',t.font.weight,weight);num('titlesize','标题字号',t.size.legend,pt)
   col('color','文字颜色')
   for(const [prop,name,d] of [['handlelength','线段长度',1.8],['handletextpad','图文间距',.4],['labelspacing','行距',.25],['columnspacing','列距',1],['borderaxespad','边距',.3],['note_fontsize','附注字号',t.size.legend]])num(prop,name,d,range(.1,0,60))
   start('外框',false);chk('frameon','显示外框');num('frame_lw','线宽',.5,pen);col('facecolor','填充颜色','#ffffff');col('edgecolor','边框颜色');num('alpha','不透明度',.85,unit)
   if(o.proxies)for(const [i,pr] of o.proxies.entries()){start('图例符号 '+(i+1),false);str('proxies.'+i+'.label','标签',pr.label);col('proxies.'+i+'.color','符号色',getColor(pr.color));num('proxies.'+i+'.lw','符号线宽',1,pen)}
 }else if(k==='inset'){
   start('插图与范围')
   ;['左','下','宽','高'].forEach((name,i)=>num('rect.'+i,name,[.55,.55,.35,.38][i],unit))
   list('xlim','横轴起止');list('ylim','纵轴起止');str('xlabel','横轴标题');str('ylabel','纵轴标题')
   num('tick_size','刻度字号',8,pt);num('frame_lw','边框倍率',.8,pen)
 }else if(k==='tile'){
   start('显微图')
   append(note(o.source))
   list('crop','裁剪边界（左、上、右、下）',Array.isArray(o.crop)?o.crop:[])
   append(note('裁剪会改变显示范围。比例尺需按原始标定复核。'))
   for(const key of ['letter','badge','scale_bar'])append(btn((o[key]?'编辑':'添加')+names[key],()=>o[key]?api.choose(n.id+':'+key):action('newtile',key),'wide'))
 }else if(k==='scale_bar'){
   start('图像比例尺');str('text','标尺文字');num('frac','相对长度',.22,unit);num('lw','线宽',2,pen);num('x','水平位置',.08,unit);num('y','垂直位置',.08,unit);num('text_dy','文字偏移',.03,range(.005,-1,1));num('size','字号',9,pt);col('color','颜色','#ffffff')
   append(note('长度和数值应符合原始像素标定。'))
 }else if(['text','title','letter','sample_label','badge','tile_letter'].includes(k)){
   start('文字与位置')
   controlText()
   function controlText(){
    str('text','文字内容','',wide,(q,v,n,old,s)=>{if(q.link)for(const a of valueAt(s,n.path.slice(0,-1)))if(a.link===q.link&&a.type!=='text'&&!a.locked)a.label=v})
    if(['text','sample_label'].includes(k))point('xy',o.coords==='axes'||k==='sample_label'?'相对':'坐标',o.xy||[.96,.88],.01)
    else{num('x','相对 X',k==='title'?.5:0,range(.01,-3,3));num('y','相对 Y',k==='title'?1.025:.94,range(.01,-3,3))}
   }
   font('size',['letter','tile_letter','title'].includes(k)?t.size.panel:t.size.annot)
   sel('ha','水平对齐',k==='letter'?'left':'center',ha);sel('va','垂直对齐','bottom',va)
   if(k==='text'){
    start('引线与背景',false)
    chk('clip','限制在绘图区',true);num('zorder','绘制顺序',5)
    append(btn(o.leader?'去掉引线':'添加引线',()=>put('leader',o.leader?undefined:[o.xy[0],o.xy[1]-.12*(seg.ylim[1]-seg.ylim[0])],'修改引线'),'wide'))
    if(o.leader){point('leader','端点');col('leader_color','引线颜色');num('leader_lw','引线宽度',.7,pen);sel('leader_ls','引线类型','--',dash)}
    append(btn(o.bbox?'移除背景':'添加背景',()=>put('bbox',o.bbox?undefined:{facecolor:'#ffffff',edgecolor:'none',pad:1},'文字底色'),'wide'))
    if(o.bbox){col('bbox.facecolor','背景色','#ffffff');col('bbox.edgecolor','边缘颜色','#ffffff');num('bbox.alpha','背景透明度',1,unit)}
   }
 }else if(['vline','hline'].includes(k)){
  const vert=k==='vline',d=vert?'y':'x';start('参考线位置')
  num(vert?'x':'y',vert?'峰位 X':'高度 Y',0,wide)
  num(d+'min','起点比例',0,unit);num(d+'max','终点比例',1,unit);start('线条样式');sty()
 }else if(k==='arrow'){
  start('箭头方向');point('xytext','起点');point('xy','终点')
  sel('style','箭头形状','->',['->','-|>','<-','<->','<|-|>','-','simple','fancy'],true)
  start('线条样式');sty()
 }else if(k==='axvspan'){
  start('阴影区间');num('x0','左边界',0);num('x1','右边界',1);num('ymin','下端比例',0,unit);num('ymax','上端比例',1,unit);col('color','填充色','#6699ba');num('alpha','不透明度',.15,unit);num('zorder','绘制顺序',0)
 }else if(k==='comb'){
  start('梳状标记');list('x_positions','梳齿位置');num('y_base','底部',0);num('y_top','顶部',1);list('x_span','横线范围');str('label','标记文字');num('label_size','字号',t.size.annot,pt);num('label_dy','文字偏移',0);start('线条样式');sty()
 }else if(['bar','bar_stacked'].includes(k)){
  start('柱形与数值')
  num('width','柱宽',.62,range(.01,.02,5));num('lw','描边线宽',.5,pen);col('edgecolor','描边颜色')
  if(k==='bar_stacked'){
   chk('gradient','渐变填充');chk('values','显示数值');num('value_size','数字字号',t.size.annot,pt);num('value_min','显示阈值',0)
   col('value_color','数字颜色')
   sel('value_format','数值格式','{:.0f}',['{:.0f}','{:.1f}','{:.2f}','{:.0f}%','{:.1f}%'],true)
   num('tick_rotation','标签角度',0,range(5,-90,90));num('tick_size','标签字号',t.size.tick,pt)
  }else col('color','填充色','#6699ba')
  words('ticklabels','横轴分类（用 | 分隔）')
  start('分组颜色与图例')
  if(o.labels)words('labels','图例名称（用 | 分隔）')
  for(const [i,c] of (o.colors||[]).entries())col('colors.'+i,(o.labels?.[i]||'分组 '+(i+1)),getColor(c,b.palette_values.fills[i%b.palette_values.fills.length]))
 }else{
  start(k==='fill'?'填充与轮廓':'曲线样式')
  str('label','名称与图例')
  if(k==='fill'){
    col('color','填充颜色',o.color||'#6699ba');num('alpha','不透明度',.9,unit);num('zorder','绘制顺序',2);chk('gradient','渐变填充');chk('edge','显示轮廓')
    if(o.edge){col('edgecolor','轮廓颜色');num('lw','轮廓宽度',.8,pen);sel('ls','轮廓线型','-',dash)}
    append(note('分峰基线与源数据保持关联。'))
  }else{
    sty()
    if(k!=='lines')sel('type','绘制方式',k,[['line','折线'],['line_marker','折线和标记'],['scatter','仅标记'],['marker','带连线的标记']],true)
    if(!['line','lines'].includes(k)){
     start('点标记');sel('marker','形状','o',[['o','圆形'],['s','方形'],['^','正三角'],['v','倒三角'],['D','菱形'],['*','星形'],['+','十字'],['x','叉号'],['P','实心十字']]);num('ms','大小',5,pt);num('mew','描边线宽',1,pen);num('markevery','每 N 点显示',1,range(1,1,100000));col('mfc','填充色',nodeColor());col('mec','描边色',nodeColor())
    }
    function nodeColor(){return getColor(n.color,'#6699ba')}
  }
  start('显示变换')
  num('offset','垂直偏移',0,range(.01,-1e13,1e13));num('scale','纵向倍率',1,{min:-1e13,max:1e13})
  if(k==='lines'){list('offsets','各线偏移');words('labels','各线图例（用 | 分隔）');(o.colors||[]).forEach((c,i)=>col('colors.'+i,'曲线 '+(i+1),getColor(c)))}
  if(k!=='fill')append(btn('本区曲线等距堆叠',()=>action('space'),'wide'),btn('选中本区全部曲线',()=>action('same'),'wide'))
  if(o.link)append(note('曲线和右侧行标联动。垂直拖动只改变显示位置。'))
  if(o.data){
   start('数据列',false)
   const ds=b.datasets.find(d=>d.key===o.data)
   if(ds){
    append(note(ds.filename+' · 原始值只读'))
    for(const axis of ['x','y'])if(!Array.isArray(o[axis]))field(parent.lastChild.lastChild,axis.toUpperCase()+' 列','select',String(o[axis]),v=>put(axis,typeof o[axis]==='number'?Number(v):v,'更改显示列'),{wide:true,list:ds.cols.map((c,i)=>[String(typeof o[axis]==='number'?i:c),c])})
   }
  }
 }
 if(same)for(const d of parent.querySelectorAll('details')){const title=d.firstChild.textContent;if(title in savedOpen)d.open=savedOpen[title]}
 parent.scrollTop=same?scroll:0
}


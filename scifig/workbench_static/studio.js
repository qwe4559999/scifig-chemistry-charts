import {$,el,btn,field,group,note,table,mini,select,names,buildTree,valueAt,setAt,lineKinds,getObject} from './fields.js'
import {inspector} from './properties.js'
import {overlay,move} from './pick.js'
import {insert,action,themes} from './tools.js'
import {computation} from './calc.js'
const params=new URLSearchParams(location.search)
let cat,b,nodes=[],sel=[],undo=[],redo=[],mode='select',clean=false,region=null,zoom=1,timer,leftTab='layers',rightTab='properties'
let pending=Promise.resolve(),revision=0,loaded='',dirty=false,baseJSON='',edits=new Map(),dataKey=''
const byId=id=>nodes.find(x=>x.id===id)
const state=()=>({cat,b,nodes,selected:sel.map(byId).filter(Boolean),n:byId(sel[0])||nodes[0],edit,action:(op,arg)=>action(state(),op,arg),choose,selectMany,mode,clean,region,selectTab:showTab,qaOpen:rightTab==='qa',showRegion:r=>{region=r;setMode('select');context()},dialog,load,refresh,notify,request,showTab})
function dialog(title){$('dialogTitle').textContent=title;const out=el('div','fields');$('dialogBody').replaceChildren(out);$('modal').showModal();return out}
function notify(msg,err=false){const t=$('toast');clearTimeout(timer);t.classList.toggle('issue',err);t.textContent=msg;t.hidden=false;timer=setTimeout(()=>t.hidden=true,err?5700:2900)}
function busy(msg){$('status').textContent=msg;$('status').className='busy'}
function error(e){$('status').textContent='操作未生效';$('status').className='bad';notify(e.message||String(e),true);console.warn(e)}
function enqueue(fn){pending=pending.then(fn).catch(error);return pending}
async function request(url,body){
 const r=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const d=await r.json()
 if(!r.ok||d.ok===false)throw Error(d.error||d.summary||'操作未完成')
 return d
}
function showTab(tab){
 const left=['calc','data','layers'].includes(tab)
 if(left){leftTab=tab;$('main').classList.remove('fold-left');if(innerWidth<=950)$('main').classList.add('fold-right')}
 else{rightTab=tab;$('main').classList.remove('fold-right');if(innerWidth<=950)$('main').classList.add('fold-left')}
 for(const t of document.querySelectorAll((left?'#lefttabs':'#righttabs')+' button')){
   $(t.dataset.tab).hidden=t.dataset.tab!==tab;t.classList.toggle('current',t.dataset.tab===tab)
 }
 if(tab==='json'&&b)$('code').value=JSON.stringify(b.spec,null,2)
 if(b)overlay(state())
}
async function refresh(){
 cat=await request('/api/catalog')
 $('chemLink').hidden=!cat.modules.chem;$('cageLink').hidden=!cat.modules.cages
 const select=$('specSelect');select.replaceChildren()
 for(const [k,label] of Object.entries({examples:'内置示例',custom:'外部数据目录',itq:'模拟示例',runs:'计算历史',saved:'已保存图件',main:'正文图',si:'补充材料',blind:'从数据绘图'})){
  if(!cat.specs[k]?.length)continue
  const g=document.createElement('optgroup');g.label=label;select.append(g)
  for(const item of cat.specs[k])g.append(new Option(item.name,item.id))
 }
 if(loaded)select.value=loaded
}
function fit(){
 if(!b)return
 const [w,h]=b.figure_size_in,stage=$('stage')
 const p=parseFloat(getComputedStyle(stage).paddingLeft)*2
 const cw=Math.max(100,Math.min(stage.clientWidth-p-1,(stage.clientHeight-p-1)*w/h))*zoom
 $('sheet').style.width=cw+'px';$('sheet').style.height=(cw*h/w)+'px'
 $('fit').textContent=zoom===1?'适应':Math.round(zoom*100)+'%'
 overlay(state())
}
function context(){
 if(!b)return
 const m=b.spec.powder,q=$('context');q.replaceChildren()
 if(region){q.append(btn('清除框选',()=>{region=null;context();overlay(state())},'link'),document.createTextNode('下条指令将使用框选范围。'));return}
 if(m?.kind==='stack')q.textContent='同向堆垛概率 p　·　'+(m.column==='broadened'?'展宽谱':'原始强度')+'　·　'+(m.scan?.join(' / ')||'')+'°　·　U = '+m.U
 else if(m?.kind==='comparison')q.textContent='谱形对照　·　按 '+m.window.join('° 至 ')+'° 内各自的峰高归一　·　未拟合'
 else q.textContent='直接点选曲线、坐标轴或文字。按 Ctrl 多选，方向键微调。'
}
function tree(){
 const host=$('tree'),top=host.scrollTop,key=$('filter').value.trim().toLowerCase()
 host.replaceChildren()
 for(const node of nodes){
  const {id,kind,label,obj}=node,active=sel.includes(id)
  if(key&&![label,names[kind],id,obj.y].some(t=>String(t||'').toLowerCase().includes(key)))continue
  const r=el('div','layer '+kind+(active?' active':'')+(obj.visible===false?' off':''));r.dataset.id=id;r.setAttribute('role','treeitem');r.setAttribute('aria-selected',active)
  if(node.depth===2)r.style.paddingLeft='22px'
  const main=btn('',e=>choose(id,e.shiftKey||e.ctrlKey||e.metaKey),'label',(names[kind]||kind)+' · '+label)
  const icon=el('i','',({x:'X',y:'Y',letter:'A',title:'T',legend:'☷',panel:'▢',vline:'┆',hline:'┄',text:'T',arrow:'↗',axvspan:'▥',tile:'▧',figure:'▤',sub:'≡',comb:'⋔',inset:'⊞',sample_label:'T'}[kind]||'◆'))
  if(lineKinds.includes(kind)||kind==='fill'){icon.className=kind==='fill'?'dot':'tagline';icon.style.background=node.color||'#7695b7';icon.textContent=''}
  main.append(icon,el('span','',label));r.append(main)
  const objectAction=(op)=>{if(!sel.includes(id))sel=[id];action({...state(),n:node,selected:[node]},op)}
  if(!['x','y','aux','figure','sub'].includes(kind)){
    const eye=btn(obj.visible===false?'○':'◉',()=>objectAction(obj.visible===false?'show':'hide'),'layeract'+(obj.visible===false?' unseen':''),obj.visible===false?'显示':'隐藏');r.append(eye)
    const lock=btn(obj.locked?'▣':'▢',()=>objectAction('lock'),'layeract'+(obj.locked?' lock':''),obj.locked?'解锁':'锁定');r.append(lock)
  }
  host.append(r)
 }
 host.scrollTop=top
}
function data(){
 const out=$('data');out.replaceChildren(el('h3','','原始数据'))
 if(!b.datasets.length){out.append(note('当前图件直接读取显微图像。请在图层列表选择图块。'));return}
 const item=b.datasets.find(x=>x.key===dataKey)||b.datasets[0]
 const dd=select(b.datasets.map(x=>[x.key,x.filename]),item.key,v=>{dataKey=v;data()});dd.style.width='100%'
 out.append(dd,el('div','note spaced',item.rows+' 行　预览前 '+item.preview_rows.length+' 行'),table(item.cols,item.preview_rows.map(r=>item.cols.map(k=>typeof r[k]==='number'?+r[k].toPrecision(7):r[k]))),el('p','path',item.source),note('SHA256　'+item.sha256_16))
 if(item.ops?.length)out.append(el('h3','sep','已记录的变换'),el('p','path',item.ops.map(o=>o.op).join('、')))
}
function quality(){
 const q=b.qa,pf=b.preflight,host=$('qa')
 const ok=q.strict_pass??q.pass
 $('quality').textContent=ok?'✓ 检查通过':'检查 '+(q.out_of_bounds_count+q.text_overlap_count+q.legend_data_overlap_count+q.nan_issues.length)+' 项'
 $('quality').className=ok?'good':'bad'
 host.replaceChildren(el('h3','','图件检查'))
 for(const [name,val,flag] of [['文字重叠',q.text_overlap_count,q.text_overlap_count],['文字越界',q.out_of_bounds_count,q.out_of_bounds_count],['图例遮挡',q.legend_data_overlap_count,q.legend_data_overlap_count],['数据列异常',q.nan_issues.length,q.nan_issues.length],['最小字号',pf.min_font_pt+' pt',!pf.min_font_ok],['导出分辨率',(b.spec.figure?.dpi||600)+' dpi',!pf.dpi_ok],['分峰守恒',q.deconv_checks.length?q.deconv_checks.length+' 组':'不适用',!pf.deconv_ok]]){
   const r=el('div','check');r.append(el('span','',name),el('b',flag?'bad':'good',val));host.append(r)
 }
 for(const v of q.violation_boxes||[])host.append(el('p','note spaced bad',v.message))
 if(!ok)host.append(btn('尝试自动避让',()=>transform('auto-fix',{}),'applyset spaced'))
 host.append(note('检查依据当前画幅的文字边界和曲线位置。导出前仍需确认科学标注和坐标范围。'))
}
function choose(id,multiple=false,drag=false){
 if(!byId(id))return
 if(multiple&&id!=='figure'){const a=sel.filter(k=>k!=='figure'&&k!==id);sel=sel.includes(id)&&a.length?a:[id,...a]}else sel=[id]
 selection(drag)
}
function selectMany(keys){sel=keys;selection()}
function selection(drag=false){
 for(const el of $('tree').querySelectorAll('[data-id]')){
  const active=sel.includes(el.dataset.id);el.classList.toggle('active',active);el.setAttribute('aria-selected',active)
  if(active&&el.dataset.id===sel[0]&&leftTab==='layers')el.scrollIntoView({block:'nearest'})
 }
 if(innerWidth>950||!drag)showTab('properties')
 inspector(state());overlay(state())
}
function apply(bundle,label='图件已就绪',selectionId){
 b=bundle;loaded=b.spec_id;nodes=buildTree(b)
 if(selectionId)sel=[selectionId];sel=sel.filter(byId);if(!sel.length)sel=['p0']
 if(!Array.from($('specSelect').options).some(k=>k.value===loaded))$('specSelect').add(new Option(loaded.split('/').at(-1),loaded))
 $('specSelect').value=loaded;$('preview').src=b.image_data_url
 $('status').className='';$('status').textContent=label
 $('size').textContent=b.figure_size_in.map(x=>+x.toFixed(2)).join(' × ')+' in　'+(b.spec.figure?.dpi||600)+' dpi'
 $('sourceStatus').textContent='原始数据只读　'+(b.datasets.length?b.datasets.length+' 份数据源':'显微图像')
 $('rightFoot').textContent=(b.appearance.font.family||'')+'　'+b.appearance.size.label+' pt　'+b.appearance.line.data+' pt 线宽'
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length
 $('code').value=JSON.stringify(b.spec,null,2)
 $('exports').querySelector('[data-format="png"]').textContent='PNG · '+(b.spec.figure?.dpi||600)+' dpi'
 tree();data();inspector(state());themes(state());quality();context();fit()
 dirty=JSON.stringify(b.spec)!==baseJSON
}
function remember(){
 if(loaded&&b)edits.set(loaded,{spec:b.spec,sel,undo,redo,baseJSON,dirty})
}
function load(id){return enqueue(async()=>{
 busy('正在打开图件…');remember()
 const saved=edits.get(id)
 const bundle=saved?await request('/api/render',{spec_id:id,spec:saved.spec}):await request('/api/spec?id='+encodeURIComponent(id))
 undo=saved?.undo||[];redo=saved?.redo||[];region=null;dataKey='';sel=saved?.sel||['p0'];zoom=1;clean=false;mode='select'
 $('filter').value='';baseJSON=saved?.baseJSON||JSON.stringify(bundle.spec);apply(bundle,saved?.dirty?'已恢复本次未保存的修改':'图件已就绪')
 setMode('select');$('clean').classList.remove('on')
 history.replaceState(null,'','/?spec='+encodeURIComponent(id))
})}
function snapshot(){return {spec:b.spec,sel:[...sel]}}
function storeHistory(){undo.push(snapshot());if(undo.length>60)undo.shift();redo=[]}
function edit(change,label,id){
 const origin=loaded,oldSel=[...sel];return enqueue(async()=>{
   if(!b||origin!==loaded)return
   const next=structuredClone(b.spec);change(next)
   if(!Array.isArray(next.panels)||next.panels.length===0)throw Error('至少需要一个绘图区。')
   if(JSON.stringify(next)===JSON.stringify(b.spec))return
   busy('正在重绘…')
   const v=await request('/api/render',{spec_id:loaded,spec:next})
   storeHistory();apply(v,label||'已更新',sel.join()===oldSel.join()?id:null)
 })
}
function revert(back){return enqueue(async()=>{
 const from=back?undo:redo,to=back?redo:undo
 if(!from.length)return
 const last=from.at(-1);busy('正在恢复…')
 const res=await request('/api/render',{spec_id:loaded,spec:last.spec})
 from.pop();to.push(snapshot());sel=last.sel;apply(res,back?'已撤销':'已重做')
})}
function transform(name,fields){return enqueue(async()=>{
 busy('正在处理…')
 const result=await request('/api/'+name,{spec_id:loaded,spec:b.spec,...fields})
 if(!b||name==='blind'){remember();undo=[];redo=[];sel=['p0'];baseJSON='';region=null}
 else storeHistory()
 apply(result,result.summary||'图件已更新')
 if(result.summary)notify(result.summary)
})}
async function saving(){
 await pending
 const form=dialog('另存可编辑图件')
 const name=field(form,'图件名称','text',loaded.split('/').at(-1)+'_编辑',null,{wide:true})
 form.append(note('保存绘图参数和数据引用，原始数据文件保持不变。同名文件自动编号。'))
 form.append(btn('保存副本',async()=>{
   try{
    const r=await request('/api/save',{spec_id:loaded,spec:b.spec,name:name.value.trim(),overwrite:false})
    $('modal').close();await refresh();await load(r.spec_id);notify('已保存到图件库的“已保存图件”')
   }catch(e){notify(e.message,true)}
 },'accent wide'));name.select()
}
async function exporting(format){
 $('exports').hidden=true;await pending
 if(!b)return
 busy('正在导出 '+format.toUpperCase()+'…')
 try{
  const r=await fetch('/api/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({spec:b.spec,format,spec_id:loaded,dpi:b.spec.figure?.dpi||600})})
  if(!r.ok)throw Error((await r.json()).error)
  const url=URL.createObjectURL(await r.blob()),a=el('a')
  a.href=url;a.download=loaded.split('/').at(-1)+'.'+({spec:'spec.json',provenance:'source.json'}[format]||format)
  a.click();setTimeout(()=>URL.revokeObjectURL(url),15000)
  $('status').className='';$('status').textContent='已导出 '+a.download
 }catch(e){error(e)}
}
function setMode(next){
 mode=next;clean=false;$('clean').classList.remove('on')
 for(const id of ['select','layout','region'])$(id).classList.toggle('on',id===mode)
 if(b)overlay(state())
}
function blind(){
 const d=dialog('从原始数据绘图'),wide={wide:true}
 const path=field(d,'本机文件的完整路径','text','',null,{...wide,placeholder:'CSV、Excel 或仪器文件'})
 const chart=field(d,'图型','select','02_stacked-spectra',null,{...wide,list:cat.charts.filter(c=>c.blind_supported).map(c=>[c.id,c.name])})
 const theme=field(d,'主题','select','origin-times-bold',null,{...wide,list:cat.themes.map(t=>[t.id,t.label])})
 const title=field(d,'图注或轴信息','text','XRD',null,wide)
 field(d,'或选用已有示例','select','',key=>{const ex=cat.sample_datasets[Number(key)];if(ex){path.value=ex.path;chart.value=ex.chart_id;title.value=ex.title}},{...wide,list:[['','选择示例'],...cat.sample_datasets.map((q,i)=>[i,q.label])]})
 d.append(btn('生成可编辑图件',()=>{if(!path.value.trim())return notify('请填写本机文件路径',true);$('modal').close();transform('blind',{data_path:path.value.trim(),chart_id:chart.value,theme:theme.value,title:title.value})},'wide accent'))
}
function setup(){
 if(innerWidth<=950)$('main').classList.add('fold-left','fold-right')
 if(innerWidth>950&&innerWidth<=1100)$('main').classList.add('fold-left')
 for(const x of ['left','right'])$(x+'Toggle').onclick=()=>{if(innerWidth<=950)$('main').classList.add('fold-'+(x==='left'?'right':'left'));$('main').classList.toggle('fold-'+x)}
 for(const button of document.querySelectorAll('[data-tab]'))button.onclick=()=>showTab(button.dataset.tab)
 $('filter').oninput=tree;$('specSelect').onchange=e=>load(e.target.value)
 $('allLayers').onclick=()=>edit(s=>{for(const n of nodes)if(!n.obj.locked&&n.obj.visible===false)setAt(s,[...n.path,'visible'],true)},'已显示图层')
 $('undo').onclick=()=>revert(true);$('redo').onclick=()=>revert(false)
 $('quality').onclick=()=>showTab('qa')
 for(const id of ['select','layout','region'])$(id).onclick=()=>setMode(id)
 $('insert').onchange=e=>{const v=e.target.value;e.target.value='';if(v&&b){setMode('select');showTab('properties');insert(state(),v)}}
 $('zoomIn').onclick=()=>{zoom=Math.min(4,zoom+.25);fit()};$('zoomOut').onclick=()=>{zoom=Math.max(.5,zoom-.25);fit()};$('fit').onclick=()=>{zoom=1;fit()}
 $('clean').onclick=()=>{clean=!clean;$('clean').classList.toggle('on',clean);overlay(state())}
 $('applyJSON').onclick=()=>{try{const data=JSON.parse($('code').value);edit(s=>{for(const k of Object.keys(s))delete s[k];Object.assign(s,data)},'已应用 JSON')}catch(e){notify(e.message,true)}}
 $('copyJSON').onclick=()=>navigator.clipboard.writeText($('code').value).then(()=>notify('已复制绘图配方')).catch(error)
 $('export').onclick=e=>{e.stopPropagation();$('exports').hidden=!$('exports').hidden}
 document.addEventListener('click',e=>{if(!e.target.closest('#exports'))$('exports').hidden=true})
 for(const el of document.querySelectorAll('[data-format]'))el.onclick=()=>exporting(el.dataset.format)
 $('openBlind').onclick=blind;$('save').onclick=saving
 $('assistant').onsubmit=e=>{e.preventDefault();const instruction=$('command').value.trim();if(instruction)transform('ai-command',{instruction,selected:sel[0],region_norm:region})}
 document.addEventListener('keydown',e=>{
  if($('modal').open||!b)return
  const key=e.key,ctrl=e.ctrlKey||e.metaKey
  if(ctrl&&key.toLowerCase()==='s'){e.preventDefault();saving();return}
  if(e.target.matches('input,select,textarea,[contenteditable]'))return
  if(ctrl&&key.toLowerCase()==='z'){e.preventDefault();revert(!e.shiftKey)}
  else if(ctrl&&key.toLowerCase()==='y'){e.preventDefault();revert(false)}
  else if(ctrl&&key.toLowerCase()==='d'){e.preventDefault();action(state(),'duplicate')}
  else if(key==='Delete')action(state(),'delete')
  else if(key==='Escape'){setMode('select');region=null;choose('figure');context()}
  else if(key.startsWith('Arrow')&&sel.length===1){e.preventDefault();let dx=(key==='ArrowRight')-(key==='ArrowLeft'),dy=(key==='ArrowDown')-(key==='ArrowUp')
   const f=e.shiftKey?10:1,ctx=state(),box=$('sheet').getBoundingClientRect()
   edit(s=>move(s,ctx.n,b,f*dx/box.width,f*dy/box.height), '已微调')}
 })
 new ResizeObserver(()=>{if(b)fit()}).observe($('stage'))
}
async function init(){
 setup();await refresh()
 const id=params.get('spec')||cat.default_spec_id
 await load(id)
 if(!b&&id!==cat.default_spec_id)await load(cat.default_spec_id)
 await computation(state())
 if(params.get('tool')==='diffax'&&cat.modules.diffax)showTab('calc')
}
init().catch(error)

export const $=id=>document.getElementById(id)
export function el(tag,cls='',text=''){
 const n=document.createElement(tag);if(cls)n.className=cls;if(text!=='')n.textContent=text;return n
}
export function btn(label,callback,cls='',title=''){
 let b=el('button',cls,label);b.type='button';b.title=title||label;b.onclick=callback;return b
}
export function select(opts,v,change){
 const s=el('select')
 for(const item of opts){
  const [key,lab]=Array.isArray(item)?item:[item,item]
  const o=new Option(lab,key);s.add(o)
 }
 if(v!=null)s.value=String(v)
 s.onchange=()=>change?.(s.value,s)
 return s
}
export const lineKinds=['line','line_marker','scatter','marker']
export const names={figure:'整张图',panel:'绘图区',x:'横轴',y:'纵轴',aux:'副坐标轴',sub:'子谱',legend:'图例',sample_label:'样品名',letter:'子图编号',title:'图标题',text:'文字',line:'曲线',lines:'成组曲线',line_marker:'点线图',scatter:'散点',marker:'标记',fill:'分峰填充',bar:'柱形',bar_stacked:'堆叠柱',vline:'竖向线',hline:'水平线',arrow:'箭头',axvspan:'阴影区间',comb:'梳状标记',inset:'局部放大图',tile:'显微图',badge:'元素标签',scale_bar:'比例尺',tile_letter:'图像编号'}
export const valueAt=(s,path)=>path.reduce((a,k)=>a?.[k],s)
export function setAt(s,path,val) {
 let t=s
 for(let j=0;j<path.length-1;j++){
  const k=path[j];if(typeof t[k]==='string')t[k]=path[j-1]==='images'?{source:t[k]}:{text:t[k]}
  if(t[k]==null||typeof t[k]!=='object')t[k]=typeof path[j+1]==='number'?[]:{}
  t=t[k]
 }
 if(val===undefined)delete t[path.at(-1)];else t[path.at(-1)]=val
}
export function buildTree(b){
 const nodes=[]
 const push=(id,kind,label,path,pi,extra={})=>{
   const val=valueAt(b.spec,path)
   const obj=typeof val==='string'?kind==='tile'?{source:val}:{text:val}:val??{}
   const color=b.scene?.colors?.[id]||obj.color
   nodes.push({id,kind,label,path,pi,obj,color,...extra})
 }
 push('figure','figure','整张图',[],0)
 for(const [pi,p] of b.spec.panels.entries()){
  const ref='p'+pi,path=['panels',pi],subItem=(s,k,name,key=k)=>push(ref+':'+s,k,name,[...path,key],pi)
  push(ref,'panel','绘图区 '+(p.id||pi+1),path,pi,{depth:0})
  if(p.montage){
   p.montage.images.forEach((im,i)=>{
    const addr=[...path,'montage','images',i],pre=ref+':tile:'+i
    const label=(typeof im==='string'?im:im.source).split(/[\\/]/).pop()
    push(pre,'tile',String(i+1).padStart(2,'0')+'  '+label,addr,pi,{tile:i})
    for(const prop of ['letter','badge','scale_bar']){
     if(im[prop])push(pre+':'+prop,prop==='letter'?'tile_letter':prop,names[prop]+' '+(im[prop].text||''),[...addr,prop],pi,{tile:i,depth:2})
    }
   });continue
  }
  if(p.title)subItem('title','title','图标题')
  if(p.letter)subItem('letter','letter','子图编号 '+(p.letter.text||p.letter))
  for(const k of ['x','y'])subItem(k,k,names[k]+'  '+(p[k]?.label||''))
  for(const k of Object.keys(p.axes||{}))push(ref+':aux:'+k,'aux','副轴 '+k,[...path,'axes',k],pi,{dim:k[0]})
  if(p.legend)subItem('legend','legend','图例')
  function plots(q,ptr,pre,ext){
   (q.plots||[]).forEach((pl,i)=>{
     let k=pl.type||'line',name=pl.label||pl.text||pl.labels?.join(' / ')||''
     if(!name&&lineKinds.includes(k))name=pl.data?String(pl.y):'线段'
     if(k==='vline')name='x = '+pl.x;if(k==='hline')name='y = '+pl.y
     if(k==='fill'&&!name)name=String(pl.y)
     if(k==='axvspan')name=pl.x0+' – '+pl.x1
     push(pre+':plot:'+i,k,name||names[k]||k,[...ptr,'plots',i],pi,{...ext,plot:i})
   })
  }
  plots(p,path,ref,{})
  ;(p.subpanels||[]).forEach((s,j)=>{
   const addr=[...path,'subpanels',j],pre=ref+':sub'+j
   push(pre,'sub','子谱 '+(s.id||j+1),addr,pi,{si:j})
   if(s.sample_label)push(pre+':sample_label','sample_label',s.sample_label.text||s.sample_label,[...addr,'sample_label'],pi,{si:j,depth:2})
   if(s.legend)push(pre+':legend','legend','子谱图例',[...addr,'legend'],pi,{si:j,depth:2})
   plots(s,addr,pre,{si:j,depth:2})
  })
  if(p.inset){subItem('inset','inset','局部放大图');plots(p.inset,[...path,'inset'],ref+':inset',{inside:true,depth:2})}
 }
 return nodes
}
export const fonts=['Times New Roman','Arial','Calibri','Cambria','Microsoft YaHei','SimSun','SimHei','DejaVu Sans','DejaVu Serif']
export const dash=[['-','实线'],['--','虚线'],['-.','点划线'],[':','点线'],['none','无连线']]
export const weight=[['normal','常规'],['bold','加粗']]
export function row(...items){const wrap=el('div','row');wrap.append(...items);return wrap}
export function note(str){return el('p','note wide',str)}
export function table(head,rows){
 let wrap=el('div','tbl'),t=el('table')
 for(const [i,items] of [head,...rows].entries()){
  const tr=el('tr')
  for(const v of items)tr.append(el(i?'td':'th','',v??''))
  t.append(tr)
 };wrap.append(t);return wrap
}
export function group(parent,title,open=true){
 const d=el('details');d.open=open;const fields=el('div','fields')
 d.append(el('summary','',title),fields);parent.append(d);return fields
}
export function field(parent,label,type,value,onchange,opt={}){
 const {wide=false,step='any',min,max,hint='',placeholder='',list=[]}=opt
 const holder=el('label',(wide?'wide ':'')+(type==='checkbox'?'switch':''))
 let control
 const commit=val=>{
  try{
    if(type==='number'){
      if(val===''||!Number.isFinite(+val)||+val<min||+val>max)throw Error('超出可用范围')
      val=Number(val)
    }
    if(type==='list'){
      let arr=val.trim()?val.trim().split(/[，,;；\s]+/g).map(Number):[]
      if(arr.some(v=>!Number.isFinite(v))||arr.length>500)throw Error('请用逗号分隔数值')
      val=arr
    }
    if(type==='words')val=val.trim()?val.split(/\s*[|｜]\s*/):[]
    if(type==='color'&&!/^#[a-f\d]{6}$/i.test(val))throw Error('请输入六位颜色值，如 #226699')
    onchange?.(val)
    control.setCustomValidity?.('')
  }catch(e){control.setCustomValidity?.(e.message);control.reportValidity?.()}
 }
 if(type==='select')control=select(list,value,commit)
 else if(type==='color'){
  const box=el('div','shade'),picker=el('input'),txt=el('input')
  picker.type='color';txt.type='text';txt.value=value||'#000000'
  picker.value=/^#[a-f0-9]{6}$/i.test(value)?value:'#000000'
  picker.setAttribute('aria-label',label+'选色器');txt.setAttribute('aria-label',label)
  picker.oninput=()=>{txt.value=picker.value.toUpperCase()}
  picker.onchange=()=>commit(txt.value);txt.onchange=()=>{picker.value=txt.value;commit(txt.value)}
  box.append(picker,txt);holder.append(el('span','',label),box);parent.append(holder);control=txt;return txt
 }else{
  control=el(type==='textarea'?'textarea':'input')
  if(type!=='textarea')control.type=['list','words'].includes(type)?'text':type
  if(type==='number'){control.step=step;if(min!=null)control.min=min;if(max!=null)control.max=max}
  if(type==='checkbox')control.checked=!!value
  else control.value=Array.isArray(value)?value.join(type==='words'?' | ':', '):(value??'')
  control.placeholder=placeholder;control.onchange=()=>commit(type==='checkbox'?control.checked:control.value)
  control.oninput=()=>control.setCustomValidity('')
  if(!['textarea','checkbox'].includes(type))control.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();control.blur()}})
 }
 control.setAttribute('aria-label',label)
 if(hint)holder.title=hint
 if(type==='checkbox')holder.append(control,document.createTextNode(label))
 else holder.append(el('span','',label),control)
 parent.append(holder);return control
}
export function getObject(spec,n){
 const p=valueAt(spec,n.path)
 if(typeof p==='string')return n.kind==='tile'?{source:p}:{text:p}
 return p||{}
}
export const editable=(n)=>n&&n.kind!=='figure'&&!n.obj.locked
export function getColor(raw,backup='#163149'){
 const names={black:'#000000',white:'#ffffff',red:'#ff0000',blue:'#0000ff',gray:'#808080',green:'#008000',none:'#ffffff'}
 return names[raw]||(/^#[a-f0-9]{6}$/i.test(raw)?raw:backup)
}
export function mini(parent,...items){const r=el('div','mini wide');r.append(...items);parent.append(r);return r}


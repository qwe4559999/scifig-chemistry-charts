import React,{useCallback,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Editor} from 'ketcher-react'
import {StandaloneStructServiceProvider} from 'ketcher-standalone'
import 'ketcher-react/dist/index.css'
import './style.css'
import {inspectCDXML} from './cdxml.js'

const provider=new StandaloneStructServiceProvider()
const sub='O=[N+]([O-])c1ccc(Cl)cc1', pro='Nc1ccc(Cl)cc1'
const examples=[['p-CNB 选择性还原示例',sub+'>>'+pro],['对氯硝基苯',sub],['对氯苯胺',pro],['乙酸','CC(=O)O'],['甲苯','Cc1ccccc1'],['N-甲基甲酰胺','CNC=O']]
function download(content,ext) {
 const url=URL.createObjectURL(content instanceof Blob?content:new Blob([content],{type:'application/octet-stream'}))
 const a=document.createElement('a');a.href=url;a.download='SciFig-'+new Date().toISOString().replace(/[:.TZ-]/g,'').slice(0,14)+'.'+ext;a.click()
 setTimeout(()=>URL.revokeObjectURL(url),10000)
}
const EditorView=React.memo(({init,fail})=><Editor staticResourcesUrl="/chem" structServiceProvider={provider} onInit={init} errorHandler={fail}/>)
function App(){
 const K=useRef(null),file=useRef(),timer=useRef(),version=useRef(0),busy=useRef(false)
 const [audit,showAudit]=useState(null)
 const [status,notice]=useState('正在启动离线编辑器…'),[input,setInput]=useState(''),[name,setName]=useState(examples[0][0]),[info,setInfo]=useState({}),[ready,setReady]=useState(false)
 const fail=useCallback(e=>notice(String(e?.message||e).slice(0,180)),[])
 const refresh=useCallback(async()=>{
  const k=K.current,n=++version.current
  try{
   const ket=JSON.parse(await k.getKet()),smi=await k.getSmiles()
   const chunks=Object.values(ket).filter(x=>x?.type==='molecule')
   const atoms=chunks.reduce((t,c)=>t+(c.atoms?.length||0),0)
   const bonds=chunks.reduce((t,c)=>t+(c.bonds?.length||0),0)
   if(n===version.current)setInfo({smi,atoms,bonds,frags:chunks.length})
  }catch{if(n===version.current)setInfo({smi:'暂时无法生成 SMILES'})}
 },[])
 const load=useCallback(async(data,label)=>{
  if(!K.current||busy.current||!data.trim())return
  busy.current=true
  try{
   const report=data.includes('<CDXML')?inspectCDXML(data):null
   await K.current.setMolecule(data)
   showAudit(report)
   setName(label)
   await refresh();notice('已载入 '+label)
  }catch(e){fail(e)}finally{busy.current=false}
 },[])
 const init=useCallback(async k=>{
  K.current=k;window.ketcher=k
  k.changeEvent.add(()=>{clearTimeout(timer.current);timer.current=setTimeout(refresh,380)})
  await load(examples[0][1],examples[0][0]);setReady(true)
 },[])
 async function save(ext) {
  const k=K.current
  try {
   let d
   if(ext==='json')d=JSON.stringify(audit,null,2)
   else if(ext==='svg')d=await k.generateImage(await k.getKet(),{outputFormat:'svg'})
   else if(ext==='cdxml') d=await k.getCDXml()
   else if(ext==='cdx') d=Uint8Array.from(atob(await k.getCDX()),c=>c.charCodeAt(0))
   else if(ext==='ket') d=await k.getKet()
   else if(k.containsReaction()){ext='rxn';d=await k.getRxn()}
   else {ext='mol';d=await k.getMolfile()}
   download(d,ext);notice('已导出 '+ext.toUpperCase()+' 文件')
  }catch(e){fail(e)}
 }
 async function open(e) {
  const f=e.target.files[0];if(!f)return
  try{
   if(f.size>10000000)throw Error('请选择 10 MB 以内的结构式文件')
   let txt
   if(f.name.toLowerCase().endsWith('.cdx')){
    const u=new Uint8Array(await f.arrayBuffer());let s=''
    for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192))
    txt=btoa(s)
   }else txt=await f.text()
   await load(txt,f.name)
  }catch(e){fail(e)}finally{e.target.value=''}
 }
 return <div className="studio">
  <header className="mast"><strong>SciFigStudio</strong><nav><b>结构式编辑</b><a href="/" target="_blank" rel="noopener">图表工作台</a><a href="/cages" target="_blank" rel="noopener">分子筛孔笼</a></nav>
  <small>本地运行</small><button disabled={!ready} onClick={()=>file.current.click()}>打开文件</button><input ref={file} type="file" hidden accept=".mol,.rxn,.sdf,.ket,.cdxml,.cdx,.smi,.smiles" onChange={open}/>
  <button className="primary" disabled={!ready} onClick={()=>save('cdxml')}>导出 CDXML</button></header>
  <main className="workarea"><section className="canvas"><EditorView init={init} fail={fail}/></section>
  <aside className="tools"><h2>结构检查</h2><p className="filename">{name}</p>
   <div className="stats">{[['片段',info.frags],['原子',info.atoms],['化学键',info.bonds]].map(([a,b])=><div key={a}><b>{b??'–'}</b><span>{a}</span></div>)}</div>
   <h3>SMILES <button onClick={()=>navigator.clipboard.writeText(info.smi).then(()=>notice('已复制')).catch(fail)}>复制</button></h3>
   <div className="smiles">{info.smi||'空白画布'}</div>
   {audit&&<div className="audit"><h3>原文件对象核对<button onClick={()=>save('json')}>存为 JSON</button></h3>
    <p>{audit.creator}</p>
    {audit.fragments.slice(0,5).map((f,i)=><p key={i}>片段 {f.id}　{f.atoms.length} 个节点，{f.edges.length} 条键</p>)}
    {audit.fragments.length>5&&<p>其余片段见 JSON</p>}
    {audit.steps.slice(0,2).map((s,i)=><React.Fragment key={i}><p>反应物 {s.reactants.map(a=>a.at(-1)).join('、')}　产物 {s.products.map(a=>a.at(-1)).join('、')}</p>
    {s.arrows.map((p,j)=><p key={j}>箭头引用 {p.join('，实际对象 ')}</p>)}</React.Fragment>)}
    <strong>{audit.warnings.length?audit.warnings.length+' 项引用需核对':'未发现断开的对象引用'}</strong>
    </div>}
   <h3>载入示例</h3>
   <select value={examples.some(([n])=>n===name)?name:''} disabled={!ready} onChange={e=>{const x=examples.find(([n])=>n===e.target.value);if(x)load(x[1],x[0])}}><option value="" disabled>选择示例</option>{examples.map(([n])=><option key={n}>{n}</option>)}</select>
   <div className="paste"><input placeholder="输入 SMILES 或反应式" value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')load(input,'输入结构')}}/><button disabled={!ready||!input.trim()} onClick={()=>load(input,'输入结构')}>载入</button></div>
   <h3>保存与交换</h3>
   <div className="exports">{[['ket','KET 工程'],['mol','MOL / RXN'],['cdx','CDX'],['svg','SVG 图稿']].map(([e,l])=><button key={e} disabled={!ready} onClick={()=>save(e)}>{l}</button>)}</div>
   <p className="hint">载入新结构会替换当前画布。继续编辑请先保存 KET，交换前请核对电荷与立体化学。</p>
  </aside></main><footer className="base"><span>{status}</span><span>Ketcher 3.21　/　Indigo WASM</span></footer></div>
}
createRoot(document.getElementById('root')).render(<App/>)

// This is an object/reference audit for conventional small-molecule CDXML.
// It is not a renderer. Retain the source IDs separately from the live editor's internal IDs.
export function inspectCDXML(xml) {
 const doc=new DOMParser().parseFromString(xml,'application/xml')
 if(doc.querySelector('parsererror') || doc.documentElement.tagName!=='CDXML')throw new Error('CDXML 解析失败，请检查文件内容。')
 const all=(tag,el=doc)=>Array.from(el.getElementsByTagName(tag))
 const ids=new Map(), warnings=[]
 for(const el of doc.querySelectorAll('page [id]')) {
  const id=el.getAttribute('id')
  if(ids.has(id))warnings.push('对象编号重复 '+id)
  else ids.set(id,el)
 }
 const chase=(id,kind)=>{
  const path=[],seen=new Set()
  for(;;){
   path.push(id)
   const el=ids.get(id)
   if(!el){warnings.push('引用缺失 '+id);break}
   if(seen.has(id)){warnings.push('引用成环 '+id);break}
   seen.add(id)
   if(el.hasAttribute('SupersededBy')){id=el.getAttribute('SupersededBy');continue}
   if(kind==='arrow'&&!['arrow','graphic'].includes(el.tagName))warnings.push('箭头类型待确认 '+id)
   if(kind==='fragment'&&!['fragment','group'].includes(el.tagName))warnings.push('片段类型待确认 '+id)
   break
  }
  return path
 }
 const fragments=all('fragment').map(f=>{
  const nodes=all('n',f).filter(x=>x.closest('fragment')===f),bonds=all('b',f).filter(x=>x.closest('fragment')===f)
  const atomIds=new Set(nodes.map(n=>n.getAttribute('id')))
  const edges=bonds.map(b=>{
   const [B,E]=['B','E'].map(k=>b.getAttribute(k))
   if(!atomIds.has(B)||!atomIds.has(E))warnings.push('键端点需要核对 '+b.getAttribute('id'))
   return {B,E,order:b.getAttribute('Order')||'1'}
  })
  const atoms=nodes.map(n=>({id:n.getAttribute('id'),element:n.getAttribute('Element')||(!n.hasAttribute('NodeType')?'6':n.getAttribute('NodeType')),charge:Number(n.getAttribute('Charge')||0),position:n.getAttribute('p')}))
  return {id:f.getAttribute('id'),atoms,edges}
 })
 const steps=all('step').map(s=>{
  const refs=(attr,kind)=>(s.getAttribute(attr)||'').split(/\s+/).filter(Boolean).map(id=>chase(id,kind))
  return {reactants:refs('ReactionStepReactants','fragment'),products:refs('ReactionStepProducts','fragment'),arrows:refs('ReactionStepArrows','arrow')}
 })
 return {creator:doc.documentElement.getAttribute('CreationProgram')||'未注明生成程序',fragments,steps,warnings}
}

import {$,el,btn,field,group,note,table,mini} from './fields.js'
export async function computation(api){
 const {request,load,refresh,notify,showTab}=api,card=$('calc')
 if(!api.cat.modules?.diffax)return
 const info=await request('/api/diffax/options')
 if(!info.available)return
 $('calcTab').hidden=false;$('openDiff').hidden=false
 $('openDiff').onclick=()=>showTab('calc')
 const d=info.defaults
 card.append(el('h3','','ITQ-7 / ITQ-17'),note('DIFFaX 1.812 · 本机 Fortran 计算'))
 const form=el('form'),draw=el('div','fields spaced'),wide={wide:true};card.append(form);form.append(draw)
 const vals=field(draw,'同向堆垛概率 p','text',d.p.map(x=>x.toFixed(2)).join(', '),null,wide)
 vals.id='probabilities'
 draw.append(note('0.01 至 0.99，可输入多个值，用逗号分隔。p 是转移概率，不代表相含量。'))
 const s=group(form,'扫描范围')
 const numeric=(p,n,v,step=.01)=>field(p,n,'number',v,null,{step})
 const lo=numeric(s,'起点 (°)',4),hi=numeric(s,'终点 (°)',40),step=numeric(s,'步长 (°)',.02,.005),wave=numeric(s,'波长 (Å)',1.5418,.0001)
 const col=field(s,'显示强度','select','broadened',null,{...wide,list:[['broadened','仪器展宽后'],['intensity','原始模拟强度']]})
 const ins=group(form,'伪 Voigt 展宽',false)
 const params=Object.fromEntries(['U','V','W','eta'].map(k=>[k,numeric(ins,k==='eta'?'混合系数 η':k,d[k],.0001)]))
 const ov=group(form,'实测谱对照')
 const sample=field(ov,'样品','select',d.sample||'',null,{...wide,list:[['','仅模拟'],...(info.samples||[])]})
 const cp=field(ov,'用于对照的 p','select',d.compare_p??.35,null,{...wide,list:d.p.map(v=>[v,v.toFixed(2)])})
 const wl=numeric(ov,'窗口起点 (°)',6),wh=numeric(ov,'窗口终点 (°)',10.5)
 const hint=note('对照图按窗口内各自最大值归一，只比较峰位与谱形。');ov.append(hint)
 const parse=()=>vals.value.trim().split(/[\s，,;；]+/).filter(Boolean).map(Number)
 function update(){
  const before=Number(cp.value),ps=parse().filter(x=>Number.isFinite(x))
  cp.replaceChildren(...ps.map(v=>new Option(v.toFixed(2),v)))
  if(ps.includes(before))cp.value=String(before)
  for(const e of [cp,wl,wh])e.disabled=!sample.value
  hint.hidden=!sample.value
 }
 vals.oninput=update;sample.onchange=update;update()
 const go=el('button','accent','计算并绘图');go.type='submit';go.id='compute'
 const output=el('div');output.id='joboutput';form.append(go);card.append(output)
 const reset=btn('恢复示例参数',()=>{vals.value='0.01, 0.20, 0.35, 0.60, 0.99';lo.value='4';hi.value='40';step.value='.02';wave.value='1.5418';col.value='broadened';for(const [k,v] of Object.entries(params))v.value=d[k];sample.value=d.sample||'';update();cp.value='0.35';wl.value=6;wh.value=10.5},'link')
 form.append(reset)
 if(!info.compiler||info.source_ready===false){go.disabled=true;output.append(note(info.hint||'未检测到 gfortran 或上游 DIFFaX 1.812 源码，当前仅支持查看既有图件。'));return}
 let active=false
 const logo='scifig-active-job'
 async function run(job){
   active=true;go.disabled=true;reset.disabled=true;go.textContent='计算中…';sessionStorage.setItem(logo,job.id)
   const status=el('p','running'),pr=el('progress'),stop=btn('取消计算',async()=>{stop.disabled=true;try{await request('/api/diffax/jobs/'+job.id+'/cancel',{})}catch(e){notify(e.message,true)}},'link')
   output.replaceChildren(status,pr,stop)
   try{
    while(!['done','error','cancelled'].includes(job.state)){
     status.textContent=job.message+'　'+job.finished+'/'+job.total;pr.max=job.total;pr.value=job.finished
     await new Promise(r=>setTimeout(r,330))
     job=await request('/api/diffax/jobs/'+job.id)
    }
    sessionStorage.removeItem(logo)
    if(job.state!=='done')throw Error(job.message)
    await refresh()
    const report=el('div','spaced'),head=el('b','good','已完成 '+job.total+' 组 · '+job.elapsed+' 秒')
    const peaks=table(['p','点数','最强峰 2θ'],job.cases.map(c=>[c.p.toFixed(2),c.points,c.peak_2theta.toFixed(3)+'°']))
    const raw=job.params.column==='intensity'
    report.append(head,peaks,note('表中峰位取展宽谱。末点 '+job.last_angle+'°。'))
    const refs=job.cases.filter(x=>x.reference)
    if(refs.length)report.append(el('p',refs.every(r=>r.exact)?'good':'bad',refs.filter(r=>r.exact).length+' / '+refs.length+' 份历史谱逐点一致'))
    mini(report,btn('模拟谱',()=>load(job.spec_id)),...(job.comparison?[btn('实测对照',()=>load(job.comparison))]:[]))
    const link=el('a','','下载输入、谱线和日志 (.zip)');link.href='/api/diffax/jobs/'+job.id+'/download';link.download='DIFFaX-'+job.id+'.zip'
    report.append(el('br'),link,el('p','path',job.folder));output.replaceChildren(report)
    if(raw)report.prepend(note('当前显示原始模拟强度。'))
    await load(job.spec_id)
    notify('已载入计算结果。可在图件库中重新打开。')
    report.scrollIntoView({block:'nearest'})
   }finally{active=false;go.disabled=false;reset.disabled=false;go.textContent='计算并绘图'}
 }
 function fail(e){output.replaceChildren(el('p','bad',e.message));notify(e.message,true)}
 form.noValidate=true
 form.onsubmit=async e=>{
   e.preventDefault();if(active)return
   const data={p:parse(),U:+params.U.value,V:+params.V.value,W:+params.W.value,eta:+params.eta.value,
     scan:[+lo.value,+hi.value,+step.value],wavelength:+wave.value,sample:sample.value,
     window:[+wl.value,+wh.value],compare_p:+cp.value,column:col.value}
   try{
     if(data.p.some(v=>!Number.isFinite(v)))throw Error('请用逗号分隔 p 值。')
     if([lo,hi,step,wave,...Object.values(params),...(sample.value?[wl,wh]:[])].some(i=>i.value===''))throw Error('计算参数不能为空。')
     await run(await request('/api/diffax/jobs',data))
   }catch(e){fail(e)}
 }
 const id=sessionStorage.getItem(logo)
 if(id){showTab('calc');request('/api/diffax/jobs/'+id).then(run).catch(e=>{sessionStorage.removeItem(logo);fail(e)})}
}

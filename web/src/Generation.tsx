import {useEffect,useState} from "react";
import {ArrowRight, Clapperboard, Download, Plus, RefreshCw} from "lucide-react";
import {label, request, type Workspace, type Result, type Snapshot} from "./model";
import "./generation.css";

type Provider = "wan"|"local";
type Job = {id:string;state:string;task:string|null;estimate_fen:number;message:string;created:string;
spec:{source:string;prompt:string;duration:number;model:string;ratio:string;resolution:string;provider:Provider;feedback:string[];parent?:string}};
type Listing = {jobs:Job[];model:string;prices:Record<string,number>;configured:boolean;limit:number;reserved:number};
const states:Record<string,string>={draft:"待确认",submitting:"提交中",pending:"排队中",running:"生成中",unknown:"待核对",failed:"失败",canceled:"已取消",ready:"可审片",fetch_error:"取回失败",unsupported:"待转码"};
const yuan=(n:number)=>"¥"+(n/100).toFixed(2);
const nameOf=(j:Job)=>(j.spec.provider==="local"?"测试片":"万相")+" · "+j.id.slice(0,6);
const demoPrompt="雨夜，冷蓝色的站台。固定中近景，左侧的 A 示意并说出暗号，右侧的 B 伸手接过唯一一枚银色芯片。两人手掌短暂接触，A 张开空手，B 握着芯片离开画面。";

export function Generation({w,result,onOpen}:{w:Workspace;result:Result;onOpen:(name:string,snapshot:Snapshot,url:string)=>void}){
 const p=w.snapshot.project;
 const [data,setData]=useState<Listing>();
 const [selected,select]=useState("");
 const [provider,choose]=useState<Provider>("local");
 const [duration,seconds]=useState(Math.max(2,Math.min(15,Math.round(p.duration/p.fps))));
 const [ratio,aspect]=useState("16:9");
 const [resolution,size]=useState("720P");
 const [prompt,edit]=useState(w.demo?demoPrompt:"");
 const [busy,wait]=useState(false);
 const [error,fail]=useState("");
 const [consent,confirm]=useState(false);
 const [parent,link]=useState<string|undefined>();
 const source=(w.name+" · "+result.cut).slice(0,200);
 const feedback=Array.from(new Set([...result.errors,...result.pending,...result.defects.map(f=>f.issue+"（"+f.status+"）")]));
 useEffect(()=>{
  request<Listing>("jobs").then(d=>{
   setData(d);
   const prior=d.jobs.find(j=>j.id===p.generation_id);
   if(prior){link(prior.id);edit(prior.spec.prompt);aspect(prior.spec.ratio)}
  }).catch(e=>fail(e.message));
 },[p.generation_id]);
 if(!data) return <p role="status">{error||"正在读取本地任务…"}</p>;
 const job=data.jobs.find(j=>j.id===selected);
 const paid=(job?.spec.provider??provider)==="wan";
 const total=job?.estimate_fen??(paid?data.prices[resolution]*duration:0);
 const blocked=paid&&(!data.configured||total+data.reserved>data.limit);
 const path="jobs/"+selected;
 const url="/api/"+path+"/video";
 function view(id:string){select(id);confirm(false);fail("")}
 async function run(action:()=>Promise<void>){
  wait(true);fail("");
  try{await action()}catch(e){fail(e instanceof Error?e.message:String(e))}finally{wait(false);confirm(false)}
 }
 function save(endpoint:string,body:object){
  run(async()=>{
   const updated=await request<Job>(endpoint,body);
   setData(await request<Listing>("jobs"));
   view(updated.id);
  })
 }
 function revise(j:Job){
  link(j.id);edit(j.spec.prompt);seconds(j.spec.duration);aspect(j.spec.ratio);
  size(j.spec.resolution==="1080P"?"1080P":"720P");choose(j.spec.provider);view("");
 }
 const rate=paid&&<small>北京区 · 已预留 {yuan(data.reserved)} / 本地额度 {yuan(data.limit)}，实际费用以百炼账单为准。</small>;
 return <div className="gen-grid">
 <div className="gen-list">
 <button disabled={busy} className={"outline "+(!job?"active":"")} onClick={()=>view("")}><Plus/>新建提案</button>
 <div className="gen-line"><small>本地任务 · {data.jobs.length}</small><button title="刷新本地记录" disabled={busy} onClick={()=>run(async()=>setData(await request<Listing>("jobs")))}><RefreshCw/></button></div>
 {!data.jobs.length&&<small>保存报价后，可在这里跟进任务或重新打开素材。</small>}
 {data.jobs.map(j=><button disabled={busy} key={j.id} className={j.id===selected?"active":""} onClick={()=>view(j.id)}>
 <div className="gen-line"><b>{nameOf(j)}</b><small className={j.state==="ready"?"available":""}>{states[j.state]}</small></div>
 <small>{j.spec.duration} 秒 · {j.spec.ratio} · {yuan(j.estimate_fen)}</small></button>)}
 </div>
 <div className="gen-detail">
 {!job?<><h3><Clapperboard/>镜头提案 <small>{source}</small></h3>
 <label>生成方式<select value={provider} onChange={e=>choose(e.target.value as Provider)}><option value="local">离线测试片 · 免费</option><option value="wan">万相 2.7 · 北京 · 文生视频</option></select></label>
 <small>{paid?data.model+" · "+yuan(data.prices[resolution])+" / 秒":"仅生成移动色条和切点，静音。提示词只用于记录，不会生成剧情。"}</small>
 <label htmlFor="gen-text">镜头提示词 <small>{prompt.length} / 5000</small></label>
 <textarea id="gen-text" rows={4} value={prompt} maxLength={5000} placeholder="主体、动作顺序、镜头和收尾画面…" onChange={e=>edit(e.target.value)}/>
 <div className="gen-line">
 <label>时长<select value={duration} onChange={e=>seconds(Number(e.target.value))}>{Array.from({length:14},(_,i)=><option key={i} value={i+2}>{i+2} 秒</option>)}</select></label>
 <label>画幅<select value={ratio} onChange={e=>aspect(e.target.value)}>{["16:9","9:16","1:1"].map(v=><option key={v}>{v}</option>)}</select></label>
 {paid&&<label>规格<select value={resolution} onChange={e=>size(e.target.value)}><option>720P</option><option>1080P</option></select></label>}</div>
 <details><summary>沿用 {Object.keys(p.required).length} 个必留事件 · 本版 {feedback.length} 条复核意见</summary>
 <p>{Object.keys(p.required).map(label).join(" → ")||"当前工程未定义必留事件"}</p>
 {feedback.map(f=><p key={f}>{f}</p>)}
 <small>保留要求和先后约束，重新标注证据。复核意见仅在本地记录，请自行改写提示词。</small></details>
 {parent&&<small>参考任务 {parent.slice(0,6)} · 只沿用文本，不传视频</small>}
 {rate}
 <div className="gen-line gen-foot"><span>预估 <b>{yuan(total)}</b></span>
 <button className="primary" disabled={busy||!prompt.trim()} onClick={()=>save("jobs",{provider,prompt,duration,ratio,resolution,source,parent,feedback,required:p.required,before:p.before})}>保存报价 <ArrowRight/></button></div>
 <small>此步仅写入本地，不会提交生成。</small>
 </>:<>
 <div className="gen-line"><h3>{nameOf(job)}</h3><b>{states[job.state]}</b></div>
 <p className="muted">{job.spec.source} · {job.created} UTC</p>
 <small>{job.spec.model} · {job.spec.duration} 秒 · {job.spec.ratio} · {job.spec.resolution}</small>
 <div className="gen-copy">{job.spec.prompt}</div>
 {job.spec.parent&&<small>参考任务 {job.spec.parent.slice(0,6)}</small>}
 {!!job.spec.feedback.length&&<details><summary>提案时的复核意见 · {job.spec.feedback.length}</summary>{job.spec.feedback.map(f=><p key={f}>{f}</p>)}</details>}
 <p>{paid?"仅向百炼发送上方提示词与生成参数。视频、工程和复核记录留在本机。":"本地静音色条用于验证流程，不含提示词中的剧情。"}</p>
 {rate}
 {job.task&&<p>回执 · {job.task}</p>}
 {job.message&&<p className="gen-alert">{job.message}</p>}
 {job.state==="submitting"&&<p>请刷新本地记录。若提交中断且没有回执，须人工核对，避免重复扣费。</p>}
 {job.state==="draft"&&paid&&(blocked?<p className="gen-alert">{!data.configured?"尚未配置百炼密钥和北京业务空间。配置后请重新报价。":"剩余额度不足，无法提交。"} 见 README 的云端配置。</p>:<label className="gen-check"><input type="checkbox" checked={consent} onChange={e=>confirm(e.target.checked)}/>我确认向百炼提交本单，接受预计 {yuan(total)} 的费用</label>)}
 <div className="gen-line gen-foot">
 <button className="outline" disabled={busy} onClick={()=>revise(job)}>基于此稿修改</button>
 {job.state==="draft"&&<button className="primary" disabled={busy||blocked||(paid&&!consent)} onClick={()=>save(path+"/approve",{approved:true,confirm_paid:paid&&consent,estimate_fen:total,provider:job.spec.provider})}>{paid?"付费提交":"生成测试片"} · {yuan(total)}</button>}
 {job.task&&["pending","running","unknown","fetch_error"].includes(job.state)&&<button className="primary" disabled={busy} onClick={()=>save(path+"/refresh",{})}><RefreshCw/>查单并取回</button>}
 {["ready","unsupported"].includes(job.state)&&<a href={url} download={job.id+".mp4"}><Download size={15}/> MP4</a>}
 {job.state==="ready"&&<button className="primary" disabled={busy} onClick={()=>run(async()=>onOpen(nameOf(job),await request<Snapshot>(path+"/inspect",{}),url))}>打开审片 <ArrowRight/></button>}
 </div>
 </>}
 {busy&&<p role="status">处理中，请稍候…</p>}
 {error&&<p role="alert" className="gen-alert">{error}</p>}
 </div></div>
}

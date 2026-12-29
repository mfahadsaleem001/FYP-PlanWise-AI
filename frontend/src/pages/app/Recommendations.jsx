import {Staffing} from "./EstimateView";
import {useState,useEffect,useRef} from "react";
import {Users,Clock,Wallet} from "lucide-react";
import {Page,Stats,Empty,Modal} from "./WorkspaceUI";
import {useSave} from "../../services/workspace";
import {api,useWorkspace,money,query} from "../../services/workspace";

function Chat({request,close}){
 const {user}=useWorkspace();
 const [messages,setMessages]=useState([]),[text,setText]=useState(""),[sending,setSending]=useState(false);
 const [error,setError]=useState(""),[loaded,setLoaded]=useState(false);
 const box=useRef(null);
 const path="/project-requests/"+request.id+"/messages";
 useEffect(()=>{
   const ctrl=new AbortController();
   let timer;
   async function read(){
     try{
       const list=await api(path,"GET",undefined,ctrl.signal);
       setMessages(prev=>list.length>=prev.length?list:prev);
       setLoaded(true);
     }catch(e){if(!ctrl.signal.aborted)setError(e.message);}
     if(!ctrl.signal.aborted)timer=setTimeout(read,5000);
   }
   read();
   return ()=>{ctrl.abort();clearTimeout(timer);};
 },[path]);
 useEffect(()=>{if(box.current)box.current.scrollTop=box.current.scrollHeight;},[messages.length]);
 async function send(e){
   e.preventDefault();
   if(!text.trim()||sending)return;
   setSending(true);setError("");
   try{
     const message=await api(path,"POST",{message:text.trim()});
     setMessages(prev=>prev.some(m=>m.id===message.id)?prev:[...prev,message]);
     setText("");
   }catch(ex){setError(ex.message);}finally{setSending(false);}
 }
 return <Modal title={request.name} close={close}>
 <div ref={box} className="lw-chat" role="log">
 {!messages.length&&<p>{loaded?"No messages yet.":"Loading conversation…"}</p>}
 {messages.map(m=><div key={m.id} className={m.sender_id===user.id?"mine":""}><small>{m.sender_id===user.id?"You":m.sender_name} · {new Date(m.created_at+"Z").toLocaleString()}</small><p>{m.message}</p></div>)}</div>
 <form onSubmit={send}><textarea aria-label="Message" placeholder="Write a message…" value={text} onChange={e=>setText(e.target.value)} maxLength={5000} disabled={sending} required/>
 {error&&<p role="alert">{error}</p>}<footer><button type="button" onClick={close}>Close</button><button className="primary" disabled={!loaded||sending||!text.trim()}>Send</button></footer></form>
 </Modal>
}

function Planning({project:p}){
 const r=p.result;
 const technologies={
  AI:["Python for data processing","A versioned model registry","PostgreSQL for reconciliation history"],
  Web:["React for the interface","FastAPI for service endpoints","PostgreSQL for transactions"],
  Mobile:["Flutter for mobile screens","REST for synchronization","SQLite for offline data"],
  "E-commerce":["A hosted payment gateway","Transactional SQL storage","An idempotent order API"]
 };
 const phases=["Confirm scope and acceptance criteria","Implement the core workflow","Verify integrations and run acceptance tests","Release and monitor"];
 return <div className="ev-stack">
  <section className="lw-panel"><Staffing result={r}/><h3>Skill coverage</h3>
   
   <div className="lw-list">{r.required_roles.map(role=><div key={role}><strong>{role}</strong><span>{r.missing_roles.includes(role)?"Coverage needed":"Covered"}</span></div>)}</div>
   <h3>Resource assignments</h3>
   {p.team.length?p.team.map((m,i)=><p key={i}>{m.name} · {m.role} · {m.weekly_hours} h/week available</p>):<p>Unassigned. Ask the admin to confirm staffing before committing to the schedule.</p>}
  </section>
  <div className="lw-grid"><section className="lw-panel"><h2>Technology recommendations</h2>
   <p>Suggested starting points for {p.type}</p>
   <ul>{technologies[r.cost_category]?.map(t=><li key={t}>{t}</li>)}</ul>
   <h3>Suggested system architecture</h3><div className="ev-flow">{r.architecture.map(t=><span key={t}>{t}</span>)}</div>
  </section>
  <section className="lw-panel"><h2>Delivery phases</h2>
   <ol>{phases.map(t=><li key={t}>{t}</li>)}</ol>
   <h3>Planning review</h3>{r.review_risks.map(t=><p key={t}>{t}</p>)}
  </section></div>
 </div>
}

export default function Recommendations(){
 const {projects,requests}=useWorkspace();
 const choices=projects.filter(p=>p.result);
 const [id,setId]=useState(Number(query("project"))||choices[0]?.id);
 const [editing,setEditing]=useState(()=>query("assign")==="1"&&!choices.find(x=>x.id===id)?.request_id);
 const [chat,setChat]=useState(Number(query("request"))||(query("assign")==="1"?choices.find(x=>x.id===id)?.request_id:null));
 const {busy,notice,save}=useSave();
 const p=choices.find(item=>item.id===id),r=p?.result;
 const active=requests.find(x=>x.id===chat),req=requests.find(x=>x.id===p?.request_id);
 return <Page title="Recommendations" label="Project planning" description="Review delivery needs and work with your administrator.">
 {choices.length>0&&<div className="lw-tools"><select aria-label="Project" value={id||""} onChange={e=>setId(Number(e.target.value))}>{choices.map(item=><option value={item.id} key={item.id}>{item.name} · #{item.id}</option>)}</select></div>}
 {notice}
 {!p?<Empty/>:<>
 <Stats items={[["Recommended team",r.recommended_team,Users],["Estimated / available days",(r.estimated_days??"Blocked")+" / "+(r.available_days??"—"),Clock], [r.tentative?"Tentative quote":"Estimated cost",money(r.cost.total_cost_pkr),Wallet]]}/>
 <div className="lw-grid"><section className="lw-panel"><h2>Mitigation plan</h2><p>{r.risk.assignment_policy}</p>
 {r.risk.mitigations.map((item,i)=><label className="lw-check" key={item}><input type="checkbox" checked={p.completed.includes(i)} disabled={busy} onChange={e=>save("/projects/"+id+"/plan","PATCH",{index:i,applied:e.target.checked},"Plan updated")}/>{item}</label>)}
 <p>{p.completed.length} of {r.risk.mitigations.length} applied</p></section>
 <section className="lw-panel"><h2>Development request</h2>
 <p>Planned team · {p.inputs.team} · Assigned · {p.team.length}</p>
 <p>{r.available_days==null?"Timeline based on estimated workload and team capacity.":r.reserve_pct+"% reserve over "+r.available_days+" available working days."}</p>
 {req?<><p>Status · {req.status}</p><p>{p.inputs.priority} priority · {p.inputs.note}</p>
 {req.status==="pending"&&<button disabled={busy} onClick={()=>setEditing(true)}>Edit / Withdraw</button>} <button onClick={()=>setChat(req.id)}>Chat with admin</button></>:<><p>Send this project to the admin for review and team assignment.</p><button className="primary" disabled={busy} onClick={()=>setEditing(true)}>Request development</button></>}
 </section></div></>}
 {p&&<Planning project={p}/>}
 {requests.length>0&&<section className="lw-panel"><h2>My requests</h2>{requests.map(item=><footer key={item.id}><span>{item.name} · {item.status}</span>{item.status!=="withdrawn"&&<button onClick={()=>setChat(item.id)}>Messages</button>}</footer>)}</section>}
 {editing&&p&&<Modal title={req?"Edit request":"Request development"} close={()=>setEditing(false)}>
 <form onSubmit={e=>{
   e.preventDefault();
   save("/projects/"+id+"/request",req?"PATCH":"POST",Object.fromEntries(new FormData(e.currentTarget)),req?"Request updated":"Request sent",()=>setEditing(false));
 }}>
 <strong>{p.name}</strong><label>Priority<select name="priority" defaultValue={p.inputs.priority||"Standard"}><option>Standard</option><option>High</option><option>Flexible</option></select></label>
 <label>Note for admin<textarea rows={4} name="note" maxLength={1000} defaultValue={p.inputs.note||(query("assign")==="1"?"Please assign a team and confirm weekly capacity.":"")}/></label>{notice}
 <footer><button type="button" onClick={()=>setEditing(false)}>Close</button>
 {req&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm("Withdraw this pending request?"))save("/projects/"+id+"/request","PATCH",{withdraw:true},"Request withdrawn",()=>setEditing(false));}}>Withdraw</button>}
 <button disabled={busy} className="primary">{req?"Save changes":"Submit request"}</button></footer></form></Modal>}
 {active&&<Chat key={chat} request={active} close={()=>setChat(null)}/>}
 </Page>
}
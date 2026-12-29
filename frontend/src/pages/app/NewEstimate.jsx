import {useState} from "react";
import {Page} from "./WorkspaceUI";
import {useSave,useWorkspace} from "../../services/workspace";

export default function NewEstimate(){
 const {busy,notice,save}=useSave();
 const [submission]=useState(()=>crypto.randomUUID());
 const {user,settings,projects}=useWorkspace();
 const draftKey="pw-draft-"+user.id;
 const [draft]=useState(()=>{
   try{return settings.auto_save?JSON.parse(localStorage.getItem(draftKey)||"{}"):{};}catch{return {};}
 });
 const [category,setCategory]=useState(draft.category||"");
 const [items,setItems]=useState(draft.work_items||"");
 const tasks=items.split(/\r?\n/).map(t=>t.trim()).filter(Boolean);
 const [words,setWords]=useState(draft.description||"");
 function saveDraft(e){
   if(!settings.auto_save)return;
   const values=Object.fromEntries(new FormData(e.currentTarget));
   try{localStorage.setItem(draftKey,JSON.stringify({...values,category:e.currentTarget.querySelector("select").value}));}catch{ /* Storage may be disabled. */ }
 }

 function submit(e){
   e.preventDefault();
   const fields=Object.fromEntries(new FormData(e.currentTarget));
   const payload={...fields,work_items:tasks,tasks:tasks.length|| (fields.tasks?Number(fields.tasks):null),utilization_pct:Number(fields.utilization_pct),reserve_pct:Number(fields.reserve_pct),submission,features:Number(fields.features),team:Number(fields.team),deadline:Number(fields.deadline)};
   save("/estimates","POST",payload,"Estimate saved",p=>{localStorage.removeItem(draftKey);location.assign("/app/projects/"+p.id);});
 }
 return <Page title="Create a new estimate" label="Project estimation" description="Estimate effort, cost and delivery risk from your requirements." action={<a className="new-estimate-back-link" href="/app/dashboard">Back to dashboard</a>}>
 <div className="lw-grid">
  <form className="lw-panel" onSubmit={submit} onChange={saveDraft}>
   <h2>Project requirements</h2>
   <fieldset disabled={busy}>
   <label>Project name<input defaultValue={draft.name} name="name" required minLength={2} maxLength={150}/></label>
   <label>Project type<select required value={category} onChange={e=>setCategory(e.target.value)} name={category==="Other"?undefined:"project_type"}>
   <option value="">Choose a type</option>{["Web Application","Mobile Application","E-Commerce","AI / Machine Learning","Desktop Software","SaaS","Other"].map(t=><option key={t}>{t}</option>)}</select></label>
   {category==="Other"&&<label>Custom type<input required minLength={2} maxLength={50} name="project_type" defaultValue={draft.project_type}/></label>}
   <label>Project description<textarea value={words} onChange={e=>setWords(e.target.value)} required minLength={10} maxLength={10000} rows={6} name="description" placeholder="Describe users, features, integrations and constraints."/></label>
   <div className="lw-fields">{[["features","Features",1000],["team","Team size",100],["deadline","Working days available",3650]].map(([key,label,max])=><label key={key}>{label}<input type="number" min={1} max={max} name={key} defaultValue={draft[key]} required/></label>)}</div>
   <label>Work breakdown (optional)
    <textarea name="work_items" value={items} onChange={e=>setItems(e.target.value)} rows={4} placeholder="Enter one task per line, including integration and QA."/>
   </label>
   <p>{tasks.length?tasks.length+" tasks listed. Each is estimated separately.":"Without a breakdown, the estimate uses one representative task."} Up to 50 tasks, 500 characters each.</p>
   <h3>Planning assumptions</h3>
   <div className="lw-fields">
    <label>Estimated tasks{tasks.length?<input value={tasks.length} readOnly/>:<input type="number" name="tasks" defaultValue={draft.tasks} min="1" max="10000" placeholder="Use feature count"/>}</label>
    <label>Productive time (%)<input type="number" name="utilization_pct" min="1" max="100" step="0.1" defaultValue={draft.utilization_pct??100} required/></label>
    <label>Schedule reserve (%)<input type="number" name="reserve_pct" min="0" max="100" step="0.1" defaultValue={draft.reserve_pct??0} required/></label>
   </div>
   <p>Include reviews, integration and testing in the task count. Allow for meetings and dependencies in productive time. The defaults give a best-case schedule.</p>
   </fieldset>
   {notice}<footer><a href="/app/projects">Cancel</a><button className="primary" disabled={busy}>{busy?"Calculating…":"Generate estimate"}</button></footer>
  </form>
  <aside className="lw-panel"><h2>Requirements checklist</h2>
   <p>{words.trim()?words.trim().split(/\s+/).length:0} words · {settings.auto_save?"Draft auto-save enabled":"Draft auto-save off"}</p>
   <ul><li>Authentication and permissions</li><li>Data sources, flows and outputs</li><li>Integrations and external services</li><li>Acceptance criteria and failure cases</li></ul>
   <h2>How estimates work</h2>
   <p>Project effort and pricing use the sum of listed tasks. Without a list, supply a count or assume one task per feature. Reserve affects dates only. Validate the estimate against a task breakdown before committing.</p>
   <p>Costs use PKR rates. Web pricing applies to categories outside mobile, AI and e-commerce.</p>
   {projects.length>0&&<details><summary>Reuse previous requirements</summary>{projects.slice(0,5).map(p=><button type="button" key={p.id} onClick={()=>setWords(p.description)}>{p.name}</button>)}</details>}
   <p>Saving creates a project visible to administrators. You can request development separately after reviewing the estimate.</p>
  </aside>
 </div></Page>
}
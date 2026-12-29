import {useState} from "react";
import {Page} from "./WorkspaceUI";
import {useSave,useWorkspace} from "../../services/workspace";

export default function NewEstimate(){
 const {busy,notice,save}=useSave();
 const [submission]=useState(()=>crypto.randomUUID());
 const {user,settings}=useWorkspace();
 const draftKey="pw-draft-"+user.id;
 const [draft]=useState(()=>{
   try{return settings.auto_save?JSON.parse(localStorage.getItem(draftKey)||"{}"):{};}catch{return {};}
 });
 const [category,setCategory]=useState(draft.category||"");
 const [words,setWords]=useState(draft.description||"");
 function saveDraft(e){
   if(!settings.auto_save)return;
   const values=Object.fromEntries(new FormData(e.currentTarget));
   try{localStorage.setItem(draftKey,JSON.stringify({...values,category:e.currentTarget.querySelector("select").value}));}catch{ /* Storage may be disabled. */ }
 }

 function submit(e){
   e.preventDefault();
   const fields=Object.fromEntries(new FormData(e.currentTarget));
   const payload={...fields,submission};
   save("/estimates","POST",payload,"Estimate saved",p=>{localStorage.removeItem(draftKey);location.assign("/app/projects/"+p.id);});
 }
 return <Page title="Create a new estimate" label="Project estimation" description="Describe what you want to build. We’ll estimate effort, cost, delivery time, team roles and risks." action={<a className="new-estimate-back-link" href="/app/dashboard">Back to dashboard</a>}>
 <div className="pw-estimate-entry">
  <form className="lw-panel" onSubmit={submit} onChange={saveDraft}>
   <h2>Project requirements</h2>
   <fieldset disabled={busy}>
   <div className="pw-estimate-pair">
   <label>Project name<input defaultValue={draft.name} name="name" required minLength={2} maxLength={150}/></label>
   <label>Project type<select required value={category} onChange={e=>setCategory(e.target.value)} name="project_type">
   <option value="">Choose a type</option>{["Web Application","Mobile Application","E-Commerce","AI / Machine Learning","Desktop Software","SaaS","Other"].map(t=><option key={t}>{t}</option>)}</select></label>
   </div>
   <label>Project description<textarea value={words} onChange={e=>setWords(e.target.value)} required minLength={10} maxLength={10000} rows={6} name="description" placeholder="Describe users, features, integrations and constraints."/></label>
   <small className="pw-description-count">{words.length.toLocaleString()} / 10,000</small>
   </fieldset>
   {notice}<footer><a href="/app/projects">Cancel</a><button className="primary" disabled={busy}>{busy?"Calculating…":"Generate estimate"}</button></footer>
  </form>
 </div></Page>
}
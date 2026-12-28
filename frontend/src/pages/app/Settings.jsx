import {useState} from "react";
import {Page,Modal} from "./WorkspaceUI";
import {useSave} from "../../services/workspace";
import {useWorkspace} from "../../services/workspace";

export default function Settings(){
 const {settings,projects,user}=useWorkspace();
 const [manage,setManage]=useState(false);
 const count=projects.filter(p=>p.result).length;
 const [draft,setDraft]=useState(null);
 const {save,busy,notice}=useSave();
 const values=draft||settings;
 const change=(key,value)=>setDraft({...values,[key]:value});
 return <Page title="Settings" label="Account preferences" description="Preferences are saved to your account across devices." action={<div className="settings-header-actions">
 <button className="settings-reset-btn" disabled={busy} onClick={()=>setDraft(null)}>Discard edits</button>
 <button className="settings-save-btn" disabled={busy||!draft} onClick={()=>save("/settings","PUT",values,"Preferences saved",()=>setDraft(null))}>Save changes</button></div>}>
 {notice}<fieldset disabled={busy}><div className="lw-grid">
 <section className="lw-panel"><h2>Interface preferences</h2>
 <label>Interface theme<select aria-label="Interface Theme" value={values.theme} onChange={e=>change("theme",e.target.value)}><option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option></select></label>
 <label className="lw-check"><input type="checkbox" checked={values.compact} onChange={e=>change("compact",e.target.checked)}/>Compact spacing</label>
 <label className="lw-check"><input type="checkbox" checked={values.auto_save} onChange={e=>change("auto_save",e.target.checked)}/>Auto-save estimate drafts on this device</label>
 <h2>Reports</h2><label>Default download format<select value={values.format} onChange={e=>change("format",e.target.value)}><option>PDF</option><option>TXT</option></select></label></section>
 <section className="lw-panel"><h2>Notification preferences</h2>
 {[["email_alerts","Email me about admin replies and request decisions"],["project_alerts","Project and team updates"],["risk_alerts","High-risk and staffing gap alerts"]].map(([key,label])=><label className="lw-check" key={key}><input type="checkbox" checked={values[key]} onChange={e=>change(key,e.target.checked)}/>{label}</label>)}
 <p>Admin replies and request decisions always appear in Notifications.</p>
 <footer><a href="/app/profile">Account security</a><button onClick={()=>setDraft({theme:"light",compact:false,auto_save:false,email_alerts:false,project_alerts:true,risk_alerts:true,format:"PDF"})}>Restore defaults</button></footer></section></div></fieldset>
 <section className="lw-panel"><h2>Account protection &amp; data</h2>
 <div className="lw-list">
 <div><span>Password and personal information</span><a href="/app/profile">Manage account</a></div>
 <div><span>Saved projects, estimates and reports</span><button onClick={()=>setManage(true)}>Manage project data</button></div>
 </div></section>
 {manage&&<Modal title="Manage project data" close={()=>setManage(false)}>
 <p>Signed in as {user.email}</p>
 <div className="lw-list">{[["Projects",projects.length,"projects"],["Estimates",count,"dashboard"],["Risk reviews",count,"risks"],["Recommendations",count,"recommendations"],["Reports",count,"reports"]].map(([label,n,url])=><div key={url}><a href={"/app/"+url}>{label}</a><strong>{n}</strong></div>)}</div>
 <p>Clear saved preferences and the local draft without deleting projects, reports or messages.</p>{notice}
 <footer><button onClick={()=>setManage(false)}>Close</button><button disabled={busy} onClick={()=>save("/settings","PUT",{},"Preferences cleared",()=>{localStorage.removeItem("pw-draft-"+user.id);setDraft(null);setManage(false);})}>Clear saved preferences</button></footer>
 </Modal>}</Page>
}
import {useState} from "react";
import {FolderKanban,FileText,Mail} from "lucide-react";
import {useWorkspace,date,signOut} from "../../services/workspace";
import {Page,Stats,Modal} from "./WorkspaceUI";
import {useSave} from "../../services/workspace";

function Editor({password,close}){
 const {user}=useWorkspace();
 const {save,notice,busy}=useSave();
 const [error,setError]=useState("");
 const [avatar,setAvatar]=useState(user.avatar||"");
 async function photo(event){
   const file=event.target.files[0];
   if(!file)return;
   if(file.size>4000000||!["image/jpeg","image/png","image/webp"].includes(file.type)){
     setError("Choose a JPEG, PNG or WebP up to 4 MB.");return;
   }
   try{
     const bitmap=await createImageBitmap(file);
     const canvas=document.createElement("canvas");
     canvas.width=canvas.height=160;
     const crop=Math.min(bitmap.width,bitmap.height);
     canvas.getContext("2d").drawImage(bitmap,(bitmap.width-crop)/2,(bitmap.height-crop)/2,crop,crop,0,0,160,160);
     bitmap.close();
     setAvatar(canvas.toDataURL("image/jpeg",.82));setError("");
   }catch{setError("Could not read this image.");}
 }
 function submit(e){
   e.preventDefault();
   const values=Object.fromEntries(new FormData(e.currentTarget));
   if(password&&values.confirm!==values.password){setError("Passwords do not match.");return;}
   delete values.confirm;
   if(!password)values.avatar=avatar;
   setError("");
   save(password?"/password":"/profile","PUT",values,"Saved",password?signOut:close);
 }
 return <Modal title={password?"Change password":"Edit profile"} close={close}>
 <form onSubmit={submit}>
 {password?<><label>Current password<input type="password" name="current" autoComplete="current-password" required maxLength={128}/></label>
 <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128}/></label>
 <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" required minLength={10} maxLength={128}/></label>
 <small>Use at least 10 characters. Sign in again after saving.</small></>:<>
 {avatar&&<img className="lw-photo" src={avatar} alt="Profile preview"/>}
 <label>Profile photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={photo}/></label>
 {avatar&&<button type="button" onClick={()=>setAvatar("")}>Remove photo</button>}
 <label>Email<input readOnly value={user.email}/></label>
 {[["name","Full name",100],["title","Job title",80],["company","Organization",100],["phone","Phone",40]].map(([key,label,max])=><label key={key}>{label}<input name={key} required={key==="name"} minLength={key==="name"?2:0} maxLength={max} defaultValue={user[key]||""}/></label>)}</>}
 {error||notice}<footer><button type="button" onClick={close}>Close</button><button className="primary" disabled={busy}>Save changes</button></footer></form></Modal>
}
export default function Profile(){
 const {user,projects,requests,settings}=useWorkspace();
 const [modal,setModal]=useState("");
 return <Page label="Account" title="Profile" description="Your personal details and account security." action={<button className="profile-edit-btn" onClick={()=>setModal("edit")}>Edit profile</button>}>
 <section className="lw-panel">{user.avatar&&<img className="lw-photo" src={user.avatar} alt="Profile"/>}<h2>{user.name}</h2><p>{user.email}</p><small>Joined {date(user.joined)}</small></section>
 <Stats items={[["Projects",projects.length,FolderKanban],["Estimates",projects.filter(p=>p.result).length,FileText],["Requests",requests.length,Mail]]}/>
 <div className="lw-grid"><section className="lw-panel"><h2>Personal information</h2><div className="lw-list">
 {[["Email",user.email],["Phone",user.phone],["Organization",user.company],["Job title",user.title]].map(([k,v])=><div key={k}><span>{k}</span><strong>{v||"Not set"}</strong></div>)}</div></section>
 <aside className="lw-panel"><h2>Account security</h2><p>Use your sign-in email and password to access your projects.</p><button onClick={()=>setModal("password")}>Change password</button><footer><a href="/app/settings">Preferences</a><button onClick={signOut}>Sign out</button></footer></aside></div>
 <section className="lw-panel"><h2>Workspace preferences</h2>
 <div className="lw-list"><div><span>Budget currency</span><strong>PKR</strong></div>
 <div><span>Estimate draft auto-save</span><strong>{settings.auto_save?"On":"Off"}</strong></div>
 <div><span>High-risk and gap alerts</span><strong>{settings.risk_alerts?"On":"Off"}</strong></div></div>
 <a href="/app/settings">Manage preferences →</a></section>
 {modal&&<Editor password={modal==="password"} close={()=>setModal("")}/>}</Page>
}
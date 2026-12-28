import {useState} from "react";
import {Bell,Mail,CheckCheck} from "lucide-react";
import {useWorkspace,useSave,date} from "../../services/workspace";
import {Page,Stats,Empty,Modal} from "./WorkspaceUI";
export default function Notifications(){
 const {notifications:list}=useWorkspace();
 const [filter,setFilter]=useState("All"),[active,setActive]=useState(null);
 const {save,busy,notice}=useSave();
 const unread=list.filter(n=>!n.read);
 const rows=list.filter(n=>filter==="All"||n.read===(filter==="Read"));
 const mark=items=>save("/notifications","PATCH",{ids:items.map(n=>n.id)},"Marked as read");
 return <Page label="Account activity" title="Notifications" description="Project updates, risk reviews, assignments and admin messages." action={<button className="mark-all-btn" disabled={busy||!unread.length} onClick={()=>mark(unread)}>Mark all read</button>}>
 <Stats items={[["Total",list.length,Bell],["Unread",unread.length,Mail],["Read",list.length-unread.length,CheckCheck]]}/>
 {notice}<section className="lw-panel"><div className="lw-tools">{["All","Unread","Read"].map(f=><button key={f} aria-pressed={f===filter} onClick={()=>setFilter(f)}>{f}</button>)}</div>
 {!rows.length&&<Empty>No notifications here.</Empty>}
 {rows.map(n=><footer key={n.id}><div><strong>{!n.read?"● ":""}{n.title}</strong><small>{n.description} · {date(n.date)}</small></div><button disabled={busy} onClick={()=>{setActive(n);if(!n.read)mark([n]);}}>View</button></footer>)}</section>
 {active&&<Modal title={active.title} close={()=>setActive(null)}><p>{active.description}</p><footer><button onClick={()=>setActive(null)}>Close</button><a className="primary" href={active.url}>Open</a></footer></Modal>}
 </Page>
}
import {useState} from "react";
import {FolderKanban,Users,Clock} from "lucide-react";
import {Page,Stats,Empty,Modal} from "./WorkspaceUI";
import {useWorkspace,money,date} from "../../services/workspace";

export default function Projects(){
 const {projects}=useWorkspace();
 const [term,setTerm]=useState(""),[type,setType]=useState(""),[id,setId]=useState(null);
 const current=projects.find(p=>p.id===id);
 const rows=projects.filter(p=>(!type||p.type===type)&&[p.name,p.description,p.type,p.status].join(" ").toLowerCase().includes(term.trim().toLowerCase()));
 return <Page title="Your projects" label="Project management" description="Search projects and review saved estimates." action={<a className="projects-new-btn" href="/app/estimate/new">+ New estimate</a>}>
 <Stats items={[["Total projects",projects.length,FolderKanban],["With assigned teams",projects.filter(p=>p.team.length).length,Users],["Estimates",projects.filter(p=>p.result).length,Clock]]}/>
 <section className="lw-panel"><h2>All projects</h2>
 <div className="lw-tools"><input type="search" aria-label="Search projects" placeholder="Search projects…" value={term} onChange={e=>setTerm(e.target.value)}/>
 <select value={type} aria-label="Project type" onChange={e=>setType(e.target.value)}><option value="">All types</option>{[...new Set(projects.map(p=>p.type))].map(t=><option key={t}>{t}</option>)}</select></div>
 {!rows.length?<Empty>{projects.length?"No matching projects.":null}</Empty>:<div className="lw-scroll"><table><thead><tr>{["Project","Type","Estimate","Estimated / available","Status","Actions"].map(t=><th key={t}>{t}</th>)}</tr></thead>
 <tbody>{rows.map(p=><tr key={p.id}><td><a href={"/app/projects/"+p.id}>{p.name}</a><small>{date(p.created)}</small></td><td>{p.type}</td><td>{money(p.result?.cost.total_cost_pkr)}</td><td>{p.result?(p.result.estimated_days===null?"No capacity":p.result.estimated_days+" / "+(p.result.available_days??"—")+" d"):"—"}</td><td>{p.status}</td><td><button onClick={()=>setId(p.id)}>View</button></td></tr>)}</tbody></table></div>}
 </section>
 {current&&<Modal title={current.name} close={()=>setId(null)}><p>{current.description}</p><p>{current.type} · {current.status}</p><footer><button onClick={()=>setId(null)}>Close</button><a className="primary" href={"/app/projects/"+current.id}>Full details</a></footer></Modal>}
 </Page>
}
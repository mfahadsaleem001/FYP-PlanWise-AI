import {ScheduleInfo,Review} from "./EstimateView";
import {useState} from "react";
import {AlertTriangle,ShieldCheck,Activity} from "lucide-react";
import {Page,Stats,Empty,Modal} from "./WorkspaceUI";
import {useWorkspace,query} from "../../services/workspace";
export default function Risks(){
 const {projects}=useWorkspace();
 const all=projects.filter(p=>p.result);
 const [term,setTerm]=useState(""),[level,setLevel]=useState(""),[id,setId]=useState(Number(query("project")));
 const selected=all.find(p=>p.id===id);
 const rows=all.filter(p=>(!level||p.result.risk.risk_level===level)&&p.name.toLowerCase().includes(term.toLowerCase()));
 function download(){
   const csv=["Project ID,Score,Level",...rows.map(p=>[p.id,p.result.risk.risk_score,p.result.risk.risk_level].join(","))].join("\n");
   const link=document.createElement("a");link.download="risks.csv";link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
 }
 return <Page title="Project risks" label="Risk analysis" description="Review risk factors and mitigation steps for each estimate." action={<button className="risk-export-button" disabled={!rows.length} onClick={download}>Export CSV</button>}>
 <Stats items={[["Assessed",all.length,Activity],["High or critical",all.filter(p=>/high|critical/i.test(p.result.risk.risk_level)).length,AlertTriangle],["Reviewed actions",all.reduce((n,p)=>n+p.completed.length,0),ShieldCheck]]}/>

 <div className="lw-tools"><input type="search" placeholder="Search projects…" aria-label="Search risks" value={term} onChange={e=>setTerm(e.target.value)}/><select aria-label="Risk level" value={level} onChange={e=>setLevel(e.target.value)}><option value="">All risk levels</option>{[...new Set(all.map(p=>p.result.risk.risk_level))].map(l=><option key={l}>{l}</option>)}</select></div>
 {!rows.length&&<Empty>{all.length?"No matching risks.":null}</Empty>}
 {rows.map(p=><article className="lw-panel uw-tile" key={p.id}><footer><h2>{p.name}</h2><strong>{p.result.risk.risk_level} · {p.result.risk.risk_score}/100</strong></footer><p>{p.result.risk.reasons[0]}</p>
 <footer><a href={"/app/recommendations?project="+p.id}>Mitigation plan</a><button onClick={()=>setId(p.id)}>Details</button></footer></article>)}
 {selected&&<Modal title={selected.name} close={()=>setId(null)}><p>Weighted risk · {selected.result.risk.risk_score}/100</p><ScheduleInfo result={selected.result}/>
 <Review project={selected}/>
 <footer><button onClick={()=>setId(null)}>Close</button><a href={"/app/projects/"+id}>Open project</a></footer></Modal>}
 </Page>
}
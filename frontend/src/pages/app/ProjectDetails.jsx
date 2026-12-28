import {Page,Empty,Costs} from "./WorkspaceUI";
import {Quote,ScheduleInfo,Team,Review} from "./EstimateView";
import {useWorkspace,date} from "../../services/workspace";

export default function ProjectDetails(){
 const {projects,requests}=useWorkspace();
 const p=projects.find(item=>item.id===Number(location.pathname.split("/")[3]));
 if(!p)return <Empty>Project unavailable. <a href="/app/projects">Back to projects</a></Empty>;
 const r=p.result,req=requests.find(item=>item.id===p.request_id);
 return <Page title={p.name} label="Project details" description={p.type+" · "+p.status+" · "+date(p.created)} action={<a className="projects-new-btn" href="/app/projects">Back to projects</a>}>
 <div className="lw-grid">
  <div className="ev-stack">
   <section className="lw-panel"><h2>Project estimate</h2>
    {r?<><Quote project={p}/><ScheduleInfo result={r}/></>:<p>No saved estimate for this project.</p>}
    <h3>Requirements</h3><p>{p.description}</p>
    {r&&<strong>{p.inputs.features} features · {p.inputs.team} planned team members · {r.scope} scope</strong>}
   </section>
   {r&&<section className="lw-panel"><Review project={p}/>
     <footer><a href={"/app/risks?project="+p.id}>Review risks</a>
     <a className="primary" href={"/app/recommendations?project="+p.id}>Recommendations</a></footer></section>}
  </div>
  <aside className="ev-stack">
   <Team project={p}/>
   {r&&<section className="lw-panel"><h2>Cost breakdown</h2><Costs result={r}/>
    <p>Pricing category · {r.cost_category}</p><a href={"/app/reports?project="+p.id}>Preview report →</a></section>}
   {req&&<section className="lw-panel"><h2>Development · {req.status}</h2><a href={"/app/recommendations?request="+req.id}>Admin conversation →</a></section>}
  </aside>
 </div></Page>
}
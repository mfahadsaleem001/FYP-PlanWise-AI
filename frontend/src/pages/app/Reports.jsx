import BrandMark from "../../components/common/BrandMark";
import {ScheduleInfo,Review,Quote,Staffing} from "./EstimateView";
import {Costs} from "./WorkspaceUI";
import {useState} from "react";
import {FileText,Clock,Wallet} from "lucide-react";
import {useWorkspace,query,date,money} from "../../services/workspace";
import {Page,Stats,Modal,Empty} from "./WorkspaceUI";
function report(p){
 const r=p.result;
 return [p.name,"Project #"+p.id+" · "+date(p.created),p.type,p.description,
 "Scope: "+r.scope,...(r.effort?.task_estimates?.map((row,i)=>(i+1)+". "+row.task+" - "+row.hours+" h")??["Raw model hours per task: "+r.raw_hours]),
 "Project effort: "+r.estimated_hours+" h ("+r.person_days+" person-days)",
 "Planning basis: "+r.task_count+" tasks, "+r.utilization_pct+"% productive time, "+r.reserve_pct+"% schedule reserve. Eight hours per person-day.",
 "Estimated working days: "+(r.estimated_days??"No capacity"),"Available working days: "+(r.available_days??"Not set"),
 "Daily capacity: "+r.capacity_hours_per_day+" h","Schedule: "+r.schedule_flags.join(", "),
 "Quote: "+(r.tentative?"Tentative":"Staffed")+" · "+r.cost_category+" pricing, "+r.pricing_hours+" project hours",
 r.cost.model_weight?"Model and rate blend":"Rate-based only. No applicable model coverage.",
 "Task model accuracy is limited. Validate assumptions before committing.",
 ...(r.original_quote_pkr!=null?["Previous quote: "+money(r.original_quote_pkr)+". Recalculated for planning only."]:[]),
 "Recommended team: "+r.recommended_team+" people. Capacity minimum: "+r.minimum_team,
 ...r.team_plan.map(t=>t.count+" x "+t.role),
 "Planned team size: "+p.inputs.team,"Assigned: "+(p.team.map(m=>m.name).join(", ")||"None"),
 "Quoted budget: "+money(r.cost.total_cost_pkr),...Object.entries(r.cost.breakdown).map(([k,v])=>k+" · "+money(v)),
 ...(r.delivery?["Delivered: "+r.delivery.hours+" h, "+r.delivery.working_days+" working days, "+money(r.delivery.cost_pkr)]:[]),
 "Risk planning index: "+r.risk.risk_level+" ("+r.risk.risk_score+"/100)",...r.risk.reasons,
 "Recommended actions",...r.risk.mitigations.map((t,i)=>(p.completed.includes(i)?"[x] ":"[ ] ")+t)].join("\n\n");
}
export default function Reports(){
 const {projects,settings}=useWorkspace();
 const rows=projects.filter(p=>p.result);
 const [id,setId]=useState(Number(query("project"))),[term,setTerm]=useState(""),[type,setType]=useState(""),[error,setError]=useState("");
 const active=rows.find(p=>p.id===id);
 const filtered=rows.filter(p=>p.name.toLowerCase().includes(term.toLowerCase())&&(!type||p.type===type));
 async function download(p,format){
  setError("");
  try{
   const name="PlanWise-"+p.id;
   if(format==="TXT"){
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([report(p)],{type:"text/plain;charset=utf-8"}));a.download=name+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return;
   }
   const {jsPDF}=await import("jspdf");
   const doc=new jsPDF();
   let titleX=16;
   try {
    const logo=new Image();
    logo.src="/planwise.svg";
    await logo.decode();
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=192;
    canvas.getContext("2d").drawImage(logo,0,0,192,192);
    doc.addImage(canvas.toDataURL("image/png"),"PNG",16,10,10,10);
    titleX=30;
   } catch {
    // Preserve the text header if the logo cannot load.
   }
   doc.setTextColor(113,29,60);doc.text("PlanWise AI   /   Estimate report",titleX,18);doc.setFontSize(11);doc.setTextColor(40,34,40);
   let y=32;
   for(const line of doc.splitTextToSize(report(p),175)){
     if(y>278){doc.addPage();y=18;}
     doc.text(line,16,y);y+=5;
   }
   doc.save(name+".pdf");
  }catch{setError("Download failed. Retry or use TXT.");}
 }
 return <Page title="Reports" label="Project reports" description="Preview estimates and download your project reports.">
 <Stats items={[["Reports",rows.length,FileText],["Total effort",Number(rows.reduce((n,p)=>n+p.result.hours,0).toFixed(2))+" h",Clock],["Estimated cost",money(rows.reduce((n,p)=>n+p.result.cost.total_cost_pkr,0)),Wallet]]}/>
 <section className="lw-panel"><div className="lw-tools"><input type="search" aria-label="Search reports" placeholder="Search reports…" value={term} onChange={e=>setTerm(e.target.value)}/><select aria-label="Report category" value={type} onChange={e=>setType(e.target.value)}><option value="">All project types</option>{[...new Set(rows.map(p=>p.type))].map(t=><option key={t}>{t}</option>)}</select></div>
 {!filtered.length&&<Empty>{rows.length?"No matching reports.":null}</Empty>}{!active&&error}
 {filtered.map(p=><footer key={p.id}><div><strong>{p.name}</strong><small>{date(p.created)} · {p.type}</small></div><div className="lw-tools"><button onClick={()=>setId(p.id)}>Preview</button><button className="primary" onClick={()=>download(p,settings.format)}>Download {settings.format}</button></div></footer>)}</section>
 {active&&<Modal title="Estimate report" variant="ev-report" close={()=>setId(null)}>
   <div className="ev-scroll">
    <div className="ev-cover"><small><BrandMark/>PLANWISE AI · #{active.id} · {date(active.created)}</small>
    <h2>{active.name}</h2><span>{active.type} · {active.result.scope} scope</span></div>
    <Quote project={active}/><Staffing result={active.result}/>
    {active.result.delivery&&<p>Delivered · {active.result.delivery.hours} h · {active.result.delivery.working_days} working days · {money(active.result.delivery.cost_pkr)}</p>}<ScheduleInfo result={active.result}/>
    <h3>Requirements</h3><p>{active.description}</p>
    <h3>Cost breakdown</h3><Costs result={active.result}/>
    <p>Assigned team · {active.team.map(m=>m.name+" ("+m.role+")").join(", ")||"Unassigned"}</p>
    <Review project={active}/>{error&&<p role="alert">{error}</p>}
   </div>
   <footer><button onClick={()=>setId(null)}>Close</button><div className="lw-tools"><button onClick={()=>download(active,"TXT")}>TXT</button><button className="primary" onClick={()=>download(active,"PDF")}>Download PDF</button></div></footer></Modal>}
 </Page>
}
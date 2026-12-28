import {money} from "../../services/workspace";
import {Clock,Users,CalendarDays,AlertTriangle} from "lucide-react";

export function Quote({project}){
 const r=project.result;
 return <div className="ev-quote">
   <div><strong>{r.tentative?"Tentative quote":"Staffed estimate"}</strong>
    <small>{r.assigned_team===0?"No team assigned. Dates use planned team size.":r.available_team+" available of "+r.assigned_team+" assigned."}</small></div>
   <b>{money(r.cost.total_cost_pkr)}</b>
   <small>Pricing uses {r.raw_hours} raw model hours and {r.cost_category} rates. Project hours below are for scheduling.</small>
 </div>
}

export function ScheduleInfo({result:r}){
 const items=[
   [Clock,"Project effort",r.estimated_hours+" h"],
   [Users,"Person-days",r.person_days],
   [CalendarDays,"Estimated working days",r.estimated_days??"No capacity"],
   [CalendarDays,"Available working days",r.available_days],
 ];
 return <section className="ev-schedule">
  <div className="ev-metrics">{items.map(([Icon,k,v])=><div key={k}><Icon size={16}/><small>{k}</small><strong>{v}</strong></div>)}</div>
  <p>Raw model output · {r.raw_hours} h per task × one task per feature. One person-day is 8 hours.</p>
  <p>{r.assigned_team?"Assigned":"Planned"} capacity · {r.capacity_hours_per_day} h per working day
   {r.assigned_team>0&&" (weekly availability ÷ 5)"}</p>
  <strong className={r.schedule_pressure?"ev-pressure":""}>{r.estimated_days===null?"Schedule blocked":r.estimated_days>r.available_days?
   "Over deadline by "+(r.estimated_days-r.available_days)+" working days":r.schedule_pressure?"Tight schedule · 90% or more capacity used":"Within available time"}</strong>
 </section>
}

export function Review({project}){
 const r=project.result;
 return <section className="ev-review">
  <h3><AlertTriangle size={17}/> Risk review · {r.risk.risk_level} ({r.risk.risk_score}/100)</h3>
  {r.review_risks.map(reason=><p key={reason}>{reason}</p>)}
  <h3>Recommendations</h3>
  <ol>{r.recommendations.map((t,i)=><li key={t}>{t} {project.completed.includes(i)&&"✓"}</li>)}</ol>
 </section>
}

export function Team({project}){
 const r=project.result;
 return <section className="lw-panel"><h2>Assigned team</h2>
 {project.team.length?project.team.map((m,i)=><p key={i}>{m.name} · {m.role} · {m.weekly_hours} h/week available</p>):<p>Unassigned · Administrator approval is required.</p>}
 {r&&<><p>Required coverage · {r.required_roles.join(", ")}</p>
 {r.missing_roles.length>0&&<p>Missing · {r.missing_roles.join(", ")}</p>}
 <a className="primary" href={"/app/recommendations?project="+project.id+"&assign=1"}>{project.team.length?"Review staffing":"Assign Team"}</a>
 <small>Send a staffing request to the admin. Only the admin can assign employees.</small></>}
 </section>
}

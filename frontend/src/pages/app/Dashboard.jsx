import {useWorkspace} from "../../services/workspace";
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  FolderKanban,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import "./Dashboard.css";

const links = [
  ["New estimate", "/app/estimate/new", Plus],
  ["Project risks", "/app/risks", AlertTriangle],
  ["Recommendations", "/app/recommendations", Sparkles],
];

function Count({ value }) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame;
    function tick(now) {
      const t = reduced ? 1 : Math.min(1, (now - start) / 800);
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <span aria-label={String(value)}><span aria-hidden="true">
    {(value * progress).toFixed(Number.isInteger(value) ? 0 : 1)}
  </span></span>;
}

function Trends({rows}) {
  const [risk, setRisk] = useState(false);
  const [active, setActive] = useState(null);

  const index = Math.min(active ?? rows.length - 1, rows.length - 1);
  const maximum = Math.max(...rows.map(row=>row.hours),1);
  const metric = row => risk ? row.riskScore : row.hours * 100 / maximum;
  const format = row => risk ? row.riskScore + "/100" : row.hours + " h";
  const avg = Math.round(rows.reduce((n, row) => n + row.riskScore, 0) / rows.length);
  const points = rows.map((row, i) => [rows.length === 1 ? 250 : i * 500 / (rows.length - 1), 150 - metric(row) * 1.5]);
  const path = points.map(([x,y], i) => i
    ? `C ${x-55} ${points[i-1][1]} ${x-45} ${y} ${x} ${y}`
    : `M ${x} ${y}`).join(" ");
  return <section className="ud-panel ud-trends">
    <header><div><h2>Project trends</h2><small>Last {rows.length} projects</small></div>
      <div className="ud-toggle" role="group" aria-label="Chart metric">
        {["Effort","Risk"].map((name,i) => <button key={name} aria-pressed={risk === Boolean(i)}
          onClick={() => setRisk(Boolean(i))}>{name}</button>)}
      </div>
    </header>
    <div className="ud-plot">
      {[100,75,50,25,0].map(t => <div key={t} className="ud-grid" style={{top:(100-t)+"%"}}>
        <span>{risk?t:Number((maximum*t/100).toFixed(1))+"h"}</span></div>)}
      <svg key={String(risk)} viewBox="0 0 500 150" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="udShade" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".26"/>
          <stop offset="1" stopColor="currentColor" stopOpacity=".01"/>
        </linearGradient></defs>
        <path fill="url(#udShade)" d={path+" L500 150 H0 Z"}/>
        <path d={path} pathLength="1" stroke="currentColor" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke"/>
      </svg>
      {rows.map((r,i) => <button key={r.id} className="ud-point"
        style={{left:points[i][0]/5+"%","--y":100-metric(r)+"%"}}
        aria-label={r.title+", "+format(r)+", "+r.duration} aria-pressed={i===index}
        onMouseEnter={()=>setActive(i)} onFocus={()=>setActive(i)} onClick={()=>setActive(i)}>
        <span>{r.label}</span></button>)}
    </div>
    <footer><span>{rows[index].title} · <b>{format(rows[index])}</b> · {rows[index].duration}</span>
      <span><ShieldCheck size={15}/> Avg. risk {avg}/100</span></footer>
  </section>;
}

function Breakdown({types,total}) {
  return <section className="ud-panel ud-mix">
    <header><h2>Project types</h2><FolderKanban size={19}/></header>
    <div className="ud-donut">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {types.map((item,i)=>{
          const start = types.slice(0,i).reduce((n,r)=>n+r.projectsCount,0);
          return <circle key={item.id} cx="60" cy="60" r="51" fill="none" pathLength="100"
            stroke={item.color} strokeWidth="13" strokeDasharray={`${Math.max(.1,100*item.projectsCount/total-.8)} 100`}
            strokeDashoffset={-100*start/total}/>;
        })}
      </svg>
      <strong>{total}</strong><small>Projects</small>
    </div>
    {types.map(item=><div className="ud-kind" key={item.id}>
      <i style={{background:item.color}}/>{item.label}<b>{item.projectsCount}</b>
      <small>{(item.projectsCount*100/total).toFixed(1)}%</small>
    </div>)}
  </section>;
}


function Dashboard() {
 const {projects,user,settings}=useWorkspace();
 const globalTheme=settings.theme==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):settings.theme;
 const estimates=projects.filter(p=>p.result);
 const average=key=>{
   const values=estimates.map(key).filter(Number.isFinite);
   return values.length?Number((values.reduce((n,v)=>n+v,0)/values.length).toFixed(1)):"—";
 };
 const stats=[
   ["Total projects",projects.length,FolderKanban],
   ["Total estimates",estimates.length,BarChart3],
   ["Avg. duration",average(p=>p.result.days),Clock],
   ["Avg. risk / 100",average(p=>p.result.risk.risk_score),Activity],
 ];
 const rows=estimates.slice(0,6).reverse().map((p,i)=>({id:p.id,title:p.name,label:"P"+(i+1),hours:p.result.hours,riskScore:p.result.risk.risk_score,duration:p.result.estimated_days===null?"No capacity":p.result.estimated_days+" working days"}));
 const palette=["#95294e","#8570ca","#0d9488","#dba252","#4678b4","#d26c80"];
 const counts=new Map();
 for(const p of projects) counts.set(p.type,(counts.get(p.type)||0)+1);
 const types=[...counts].map(([label,projectsCount],i)=>({label,projectsCount,id:label,color:palette[i%palette.length]}));
 return <div className={"ud theme-"+globalTheme} data-theme={globalTheme}>
    <header className="ud-hero">
      <svg viewBox="0 0 540 180" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({length:25},(_,i)=><path key={i} d={`M0 ${170+i*4} C180 ${150-i*11} 238 ${305-i*6} 560 ${-90+i*10}`}/>)}
      </svg>
      <div><span><Sparkles size={14}/> Project overview</span>
        <h1>Welcome back, {user.name}.</h1><p>Track estimates, timelines and risks across your projects.</p></div>
      <a href="/app/estimate/new"><Plus size={17}/> Create new estimate</a>
    </header>
    <section className="ud-stats" aria-label="Project summary">
      {stats.map(([label,value,Icon],i)=><article key={label} style={{"--delay":50+i*60+"ms"}}>
        <div className="ud-icon"><Icon size={21}/></div>
        <div><small>{label}</small><strong>{typeof value==="number"?<Count value={value}/>:value}
          {i===2 && typeof value==="number" && <small> days</small>}</strong></div>
      </article>)}
    </section>
    <div className="ud-pair">{rows.length?<Trends rows={rows}/>:<section className="ud-panel"><h2>Project trends</h2><p>Create an estimate to see effort and risk.</p></section>}<Breakdown types={types} total={projects.length}/></div>
    <div className="ud-pair">
      <section className="ud-panel ud-recent">
        <header><h2>Recent projects</h2><a href="/app/projects">View all <ArrowRight size={15}/></a></header>
        {!projects.length&&<p>No projects yet.</p>}{projects.slice(0,3).map((p,i)=>{
          const Icon=[Sparkles,FolderKanban,Activity][i] || FolderKanban;
          return <div className="ud-row" key={p.id}>
            <div className="ud-icon"><Icon size={17}/></div>
            <div><a href={"/app/projects/"+p.id}><b>{p.name}</b></a><small>{p.type}</small></div>
            <span className={"ud-badge "+({Small:"low",Medium:"medium",Large:"high"}[p.result?.scope]||"")} title="Scope">{p.result?.scope||p.status}</span>
            <small><Clock size={14}/>{p.result?(p.result.estimated_days===null?"No capacity":p.result.estimated_days+" d"):"—"}</small>
          </div>;
        })}
      </section>
      <section className="ud-panel ud-actions"><header><h2>Quick actions</h2></header>
        {links.map(([name,path,Icon])=><a key={path} href={path}><span className="ud-icon"><Icon size={17}/></span>{name}<ArrowRight size={16}/></a>)}
      </section>
    </div>
  </div>;
}

export default Dashboard;


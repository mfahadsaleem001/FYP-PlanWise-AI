import BrandMark from "./BrandMark";
import {useEffect, useRef, useState} from "react";
import {ArrowRight, ArrowUp, ArrowUpRight, Menu, X, Plus, Clock3, Coins, Users, ShieldCheck, FileText, MoveDown} from "lucide-react";
import "./LandingPage.css";

const links = [["How it works","how-it-works"],["Capabilities","capabilities"],["About","why-planwise"],["FAQ","faq"]];
const steps = [
  ["Describe your project","Give it a name, choose the software type and describe the features you need. Include any integrations or access rules."],
  ["Review the estimate","See how the work breaks down into tasks, estimated hours, costs in PKR and suggested team roles."],
  ["Plan the next steps","Review risks, save the report or request development. Once a team is assigned, its availability informs the schedule."],
];
const examples = [
  [Clock3,"Effort & timeline","How much work is involved?","See the hours behind each task and how team capacity affects the delivery date.","120 hours",[["Product catalog","32 h",32],["Cart & checkout","48 h",48],["Order tracking","24 h",24],["Testing","16 h",16]]],
  [Coins,"Cost breakdown","Where will the budget go?","Review the estimate in Pakistani rupees and see how the budget is split across delivery roles.","PKR 300,000",[["Development","180,000",60],["Testing","60,000",20],["UI / UX","45,000",15],["Management","15,000",5]]],
  [Users,"Team planning","Who needs to be involved?","See suggested roles before committing to a delivery date. Actual assignments depend on availability.","3 people",[["Frontend developer","1"],["Backend developer","1"],["QA engineer","1"]]],
  [ShieldCheck,"Risk review","What could delay delivery?","Spot gaps in requirements and review practical steps to reduce delivery risk.","Review priorities",[["Failed payments","Test refunds"],["Stock conflicts","Check sync rules"],["Order access","Verify permissions"]]],
];
const questions = [
  ["What do I need to create an estimate?", "Enter your project name, type and a description. Describe what each user can do and which systems need to connect. You can leave staffing and pricing to PlanWise."],
  ["Is the estimate a fixed quote?", "No. Estimates are a starting point for discussion. Confirm scope, rates, dependencies and the availability of your team before agreeing to a budget or date."],
  ["How are working days different from effort?", "Effort is the total number of hours people spend on the work. Working days depend on how much of that work your team can do each day."],
  ["Can I return to an estimate or share it?", "Yes. Sign in to revisit saved projects, open a report and download a PDF to share with your team."],
];
function Brand(){
  return <a className="pl-brand" href="#top" aria-label="PlanWise AI home"><BrandMark/>PlanWise <em>AI</em></a>
}
function Draft(){
  return <svg className="pl-draft" viewBox="0 0 660 530" aria-hidden="true">
    <defs>
      <linearGradient id="pl-book" x2="0.8" y2="1"><stop stopColor="#9c4160"/><stop offset="1" stopColor="#57152e"/></linearGradient>
      <linearGradient id="pl-sheet" x2="0" y2="1"><stop stopColor="#fffdf9"/><stop offset="1" stopColor="#f1e8db"/></linearGradient>
      <linearGradient id="pl-brass"><stop stopColor="#a8752a"/><stop offset=".32" stopColor="#edcf97"/><stop offset=".85" stopColor="#b18a52"/><stop offset="1" stopColor="#946630"/></linearGradient>
      <pattern id="pl-grid" width="48" height="24" patternUnits="userSpaceOnUse"><path d="M0 12 24 0 48 12 24 24Z" fill="none" stroke="#b18a52" strokeWidth=".7"/></pattern>
      <radialGradient id="pl-fade"><stop offset=".54" stopColor="white"/><stop offset="1"/></radialGradient>
      <mask id="pl-mask"><ellipse cx="330" cy="276" rx="355" ry="260" fill="url(#pl-fade)"/></mask>
      <rect id="pl-page" x="0" y="0" width="360" height="310" rx="19" transform="matrix(.82 .4 -.82 .4 307 64)"/>
    </defs>
    <rect width="660" height="530" fill="url(#pl-grid)" mask="url(#pl-mask)" opacity=".46"/>
    <g fill="none" stroke="#b18a52" strokeDasharray="5 6" className="pl-trace"><path d="M53 248V144L299 24 623 182V300L341 448 53 304Z"/><path d="M84 361 342 489 608 357M339 343V487M307 23V74"/></g>
    <g fill="#b18a52">{[[54,144],[623,182],[340,488],[307,24],[84,361]].map(([x,y])=><circle key={x} cx={x} cy={y} r="4"/>)}</g>
    <use href="#pl-page" y="113" fill="#57152e" opacity=".2" style={{filter:"blur(16px)"}}/>
    {[95,50,0].map((offset,i)=><g key={i} style={{"--drop":i*120+"ms"}} className="pl-layer">
      <g transform={"translate(0 "+offset+")"}>
        {Array.from({length:i===2?7:15},(_,j)=><use key={j} href="#pl-page" y={(i===2?7:15)-j} fill={i===2?"#d9c4a4":i===1?"#a77d44":"#4b1128"}/>)}
        <use href="#pl-page" fill={["url(#pl-book)","url(#pl-brass)","url(#pl-sheet)"][i]} stroke={i===2?"#bc9964":"#f2d49f"} strokeWidth="1.5"/>
      </g></g>)}
    <g transform="matrix(.82 .4 -.82 .4 307 64)" fill="#711d3c">
      <g className="pl-ink">
        <rect x="27" y="26" width="30" height="30" rx="7"/><path d="M34 41l6 6 11-13" stroke="#fffdf9" fill="none" strokeWidth="4"/>
        <text x="70" y="49" fontFamily="Georgia,serif" fontWeight="bold" fontSize="24">Project plan</text>
        {[0,1,2].map(i=><circle key={i} cx={302+i*13} cy="41" r="4" fill="#b18a52"/>)}
        <path d="M26 72H335M26 239H335" stroke="#d9c4a4" strokeWidth="2"/>
        {Array.from({length:8},(_,i)=><path key={i} d={"M"+(96+34*i)+" 85v143"} stroke="#d6c3ab" strokeDasharray="5 4"/>)}
        {[0,1,2,3].map(i=><g key={i} transform={"translate(0 "+(91+i*35)+")"}>
          <rect x="29" y="5" width={i%2?33:46} height="8" rx="4" fill="#cdbca6"/>
          <rect className="pl-bar" x={96+44*i} width={[79,116,88,101][i]} height="18" rx="9" fill={i%2?"#b18a52":"#711d3c"} style={{animationDelay:600+i*120+"ms"}}/>
        </g>)}
        <circle cx="47" cy="269" r="16" stroke="#dccbad" strokeWidth="8" fill="none"/>
        <circle cx="47" cy="269" r="16" stroke="#711d3c" strokeWidth="8" strokeDasharray="71 100" fill="none"/>
        <path d="M79 263H166M79 276H136" stroke="#b18a52" strokeLinecap="round" strokeWidth="6"/>
        <path className="pl-line" pathLength="1" d="m208 281 31-15 24 8 27-19 18 8 23-13" fill="none" stroke="#711d3c" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round"/>
      </g>
    </g>
    <g className="pl-clock"><circle cx="516" cy="104" r="57" fill="#57152e"/><circle cx="509" cy="102" r="56" fill="#fffdf9" stroke="url(#pl-brass)" strokeWidth="9"/>
    {Array.from({length:12},(_,i)=><path key={i} transform={"rotate("+i*30+" 509 102)"} d="M509 60v6" stroke="#b18a52" strokeWidth="3"/>)}
    <path d="M509 102 489 88" stroke="#711d3c" strokeWidth="6" strokeLinecap="round"/><path className="pl-hand" d="M509 102 509 70" stroke="#711d3c" strokeWidth="4" strokeLinecap="round"/><circle cx="509" cy="102" r="5" fill="#b18a52"/></g>
    <g className="pl-coins">{[0,1,2,3,4].map(i=><g key={i} transform={"translate(0 "+(-13*i)+")"}><path d="M462 406v12a57 25 0 0 0 114 0v-12" fill="url(#pl-brass)" stroke="#956c39"/><ellipse cx="519" cy="406" rx="57" ry="25" fill="#ebcf9d" stroke="#ad844f" strokeWidth="2"/></g>)}<ellipse cx="519" cy="354" rx="45" ry="18" stroke="#b18a52" fill="none" strokeWidth="2"/><text x="519" y="362" fontSize="23" fontWeight="bold" fill="#875e2e" textAnchor="middle">Rs.</text></g>
  </svg>
}
function Preview({index,setIndex}){
 const [,title,heading,copy,value,rows]=examples[index];
 return <section className="pl-width pl-block" id="capabilities" data-enter="">
   <div className="pl-label">Capabilities</div>
   <h2>Inside an estimate</h2>
   <div className="pl-tabs" role="group" aria-label="Sample estimate">
     {examples.map(([Icon,label],i)=><button key={label} aria-pressed={index===i} onClick={()=>setIndex(i)}><Icon size={18}/>{label}</button>)}
   </div>
   <div className="pl-preview" key={index} aria-live="polite">
    <div><h3>{heading}</h3><p>{copy}</p><a href="/auth/signup">Create an estimate <ArrowUpRight size={18}/></a></div>
    <article><small>Example · Online store</small><b>{value}</b><span>{title}</span>
    {rows.map(([name,amount,length],i)=><div className="pl-row" key={name}><span>{name}</span><strong>{amount}</strong>{length&&<i style={{width:length+"%",animationDelay:i*70+"ms"}}/>}</div>)}</article>
   </div>
 </section>
}
export default function LandingPage(){
 const [index,setIndex]=useState(0);
 const [menu,setMenu]=useState(false);
 const root=useRef(null);
 const toggle=useRef(null);
 useEffect(()=>{
   const close=e=>{if(e.key==="Escape"){setMenu(false);toggle.current?.focus()}};
   if(menu) document.addEventListener("keydown",close);
   return ()=>document.removeEventListener("keydown",close);
 },[menu]);
 useEffect(()=>{
   const node=root.current;
   const target=location.hash.slice(1);
   if(target) requestAnimationFrame(()=>document.getElementById(target)?.scrollIntoView());
   if(!window.IntersectionObserver)return;
   const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
     if(e.isIntersecting){e.target.classList.add("pl-seen");observer.unobserve(e.target)}
   }),{rootMargin:"0px 0px -4% 0px"});
   node.querySelectorAll("[data-enter]").forEach(el=>observer.observe(el));
   return ()=>observer.disconnect();
 },[]);
 return <div className="pl" id="top" ref={root}>
  <header><div className="pl-width pl-nav">
    <Brand/>
    <nav id="pl-links" data-open={menu}>{links.map(([label,id])=><a key={id} href={"#"+id} onClick={()=>setMenu(false)}>{label}</a>)}</nav>
    <a className="pl-login" href="/auth/signin">Sign in</a>
    <a className="pl-btn pl-nav-cta" href="/auth/signin">Get started <ArrowUpRight size={17}/></a>
    <button className="pl-menu" ref={toggle} aria-label={menu?"Close navigation":"Open navigation"} aria-controls="pl-links" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
  </div></header>
  <main>
    <section className="pl-width pl-hero">
      <div className="pl-intro">
        <div className="pl-label">Software project estimation</div>
        <h1>From brief<br/>to <em>build plan.</em></h1>
        <p>Describe your software idea. PlanWise AI estimates the hours, budget in PKR and team you’ll need to build it.</p>
        <div className="pl-actions"><a className="pl-btn" href="/auth/signup">Create an estimate <ArrowRight size={19}/></a><a href="#how-it-works">How it works <MoveDown size={16}/></a></div>
      </div>
      <div className="pl-art"><Draft/></div>
    </section>
    <div className="pl-ribbon"><div className="pl-width">{examples.map(([Icon,label],i)=><a href="#capabilities" key={label} onClick={()=>setIndex(i)}><Icon size={24}/>{label}</a>)}</div></div>
    <section id="how-it-works" className="pl-block pl-width" data-enter="">
      <div className="pl-label">How it works</div><h2>Start with three details.</h2>
      <div className="pl-steps">{steps.map(([name,desc],i)=><article key={name}><span>0{i+1}</span><h3>{name}</h3><p>{desc}</p></article>)}</div>
    </section>
    <Preview index={index} setIndex={setIndex}/>
    <section className="pl-about" id="why-planwise" data-enter=""><div className="pl-width"><div><div className="pl-label">About PlanWise AI</div><h2>Plan before you commit.</h2></div><div><p>PlanWise AI helps teams and clients discuss software projects before development starts. It combines machine learning estimates with staffing and pricing rules to turn a short project brief into a plan you can review together.</p><a href="#faq">Read the FAQ <ArrowRight size={17}/></a></div></div></section>
    <section id="faq" className="pl-block pl-width pl-faq" data-enter=""><div><div className="pl-label">FAQ</div><h2>Common questions</h2></div>
      <div>{questions.map(([q,a])=><details key={q} name="pl-faq"><summary>{q}<Plus size={20}/></summary><p>{a}</p></details>)}</div>
    </section>
    <section className="pl-width pl-end" id="final-cta" data-enter=""><FileText size={35}/><h2>What are you building?</h2><a className="pl-btn" href="/auth/signup">Create an estimate <ArrowRight size={18}/></a></section>
  </main>
  <footer className="pl-width"><Brand/><small>© {new Date().getFullYear()} PlanWise AI</small><a href="#top">Back to top <ArrowUp size={16}/></a></footer>
 </div>
}

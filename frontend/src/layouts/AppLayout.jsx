import {useCallback,useEffect,useRef,useState} from "react";
import { Bell } from "lucide-react";
import AppSidebar from "../components/common/AppSidebar";
import {Workspace,api,tokenKey} from "../services/workspace";
import "./AppLayout.css";
import "./UserWorkspace.css";
import "./LiveWorkspace.css";

export default function AppLayout({children}){
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const pending=useRef(null);
  const refresh=useCallback(async()=>{
    pending.current?.abort();
    const controller=new AbortController();
    pending.current=controller;
    try{
      const result=await api("", "GET",undefined,controller.signal);
      if(!controller.signal.aborted){setData(result);setError("");}
    }catch(e){if(!controller.signal.aborted)setError(e.message);}
  },[]);
  useEffect(()=>{
    const update=()=>{if(!document.hidden)void refresh();};
    const account=e=>{if(e.key===tokenKey||e.key===null)location.reload();};
    const timer=setInterval(update,30000);
    window.addEventListener("focus",update);
    window.addEventListener("storage",account);
    const initial=setTimeout(refresh,0);
    return ()=>{clearTimeout(initial);clearInterval(timer);pending.current?.abort();window.removeEventListener("focus",update);window.removeEventListener("storage",account);};
  },[refresh]);
  const theme=data?.settings.theme;
  useEffect(()=>{
    if(!theme)return;
    const m=window.matchMedia("(prefers-color-scheme: dark)");
    const apply=()=>{document.documentElement.dataset.theme=theme==="system"?(m.matches?"dark":"light"):theme;};
    apply();m.addEventListener("change",apply);
    return ()=>m.removeEventListener("change",apply);
  },[theme]);
  const warning=error&&<div className="lw-error" role="alert">{error} <button onClick={refresh}>Retry</button></div>;
  if(!data)return <main className="lw-loading">{warning||"Loading your workspace…"}</main>;
  const {user,notifications}=data;
  const unread=notifications.filter(n=>!n.read).length;
  return <Workspace.Provider value={{...data,refresh}}>
    <div className={"app-layout"+(data.settings.compact?" lw-compact":"")}>
      <AppSidebar/>
      <div className="app-main">
        <header className="app-topbar">
          <div className="app-topbar-title"><span>PLANWISE AI</span><h2>Project Planning Workspace</h2></div>
          <div className="app-topbar-actions">
            <a className="topbar-icon-btn" href="/app/notifications" aria-label={unread+" unread notifications"}><Bell size={18}/>{unread>0&&<sup>{unread}</sup>}</a>
            <a className="topbar-user" href="/app/profile" aria-label="Profile">
              <div className="topbar-avatar">{user.avatar?<img src={user.avatar} alt="" className="lw-avatar"/>:user.name[0]?.toUpperCase()}</div>
              <div className="topbar-user-info"><strong>{user.name}</strong><span>{user.email}</span></div>
            </a>
          </div>
        </header>
        <main className="app-content">{warning}{children}</main>
      </div>
    </div>
  </Workspace.Provider>
}

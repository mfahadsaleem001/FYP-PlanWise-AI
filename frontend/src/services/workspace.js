import {createElement,createContext,useContext,useState,useRef} from "react";

export const Workspace = createContext(null);
export const useWorkspace = () => useContext(Workspace);
export const tokenKey = "planwise_user_token";
const base = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/,"");

export function signOut() {
  localStorage.removeItem(tokenKey);
  localStorage.removeItem("planwise_user_profile");
  window.location.replace("/auth/signin");
}

export async function api(path="",method="GET",data,signal) {
  const token=localStorage.getItem(tokenKey);
  if (!token) {signOut();throw Error("Please sign in.");}
  const route=path.startsWith("/project-requests/")?path:"/workspace"+path;
  const res=await fetch(base+"/api"+route,{
    method,signal,cache:"no-store",
    headers:{Authorization:"Bearer "+token,...(data?{"Content-Type":"application/json"}:{})},
    body:data?JSON.stringify(data):undefined
  });
  if(token!==localStorage.getItem(tokenKey)) throw Error("Account changed. Reload the page.");
  if(res.status===401 || (res.status===403 && !path)) signOut();
  const value=await res.json().catch(()=>null);
  if(!res.ok || !value) {
    const detail=value?.detail;
    throw Error(typeof detail==="string"?detail:detail?.[0]?.msg||"The server could not complete this request.");
  }
  return value;
}
export const money = n => n == null ? "Not quoted" : "PKR " + Number(n).toLocaleString("en-PK", { maximumFractionDigits: 0 });
export const hours = n => Number(n).toLocaleString("en-US", { maximumFractionDigits: 1 });
export const timeline = r => {
  if (r.estimated_days == null) return "Schedule blocked";
  if (r.available_days == null) return r.estimated_days + " working days";
  return r.estimated_days + " / " + r.available_days + " days";
};

// Round only at display time, preserving an exact sum even for odd rupees.
export function displayBreakdown(cost) {
  const rows = Object.entries(cost?.breakdown || {});
  const values = Object.fromEntries(rows.map(([key, value]) => [key, Math.floor(value)]));
  const left = Math.round(cost?.total_cost_pkr || 0) - Object.values(values).reduce((sum, n) => sum + n, 0);
  rows.sort((a,b) => (b[1] - values[b[0]]) - (a[1] - values[a[0]]));
  for (const [key] of rows.slice(0, Math.max(0, left))) values[key]++;
  return values;
}
export const date=s=>s?new Date(/[Z+]|-\d\d:\d\d$/.test(s)?s:s+"Z").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"—";
export const query=k=>new URLSearchParams(location.search).get(k);

export function useSave(){
 const {refresh}=useWorkspace();
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const lock=useRef(false);
 async function save(path,method,payload,success="Saved",after){
   if(lock.current)return;
   lock.current=true;setBusy(true);setNotice("");
   try{
     const result=await api(path,method,payload);
     await refresh();
     setNotice(success);
     after?.(result);
   }catch(e){setNotice(e.message);}
   finally{lock.current=false;setBusy(false);}
 }
 return {busy,save,notice:notice&&createElement("p",{className:"lw-notice",role:"status"},notice)};
}

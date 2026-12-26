const t = (key:string) => (window as Window & {__betterShiftText:(key:string)=>string}).__betterShiftText(key);
import * as React from "react";
import { createRoot } from "react-dom/client";
import { CalendarDays, Server, ArrowRight, RefreshCw, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type State={base:string;pending:number;dark:boolean;message?:string;error?:string};
const native=()=> (window as Window & {ServerConnection?:{postMessage:(data:string)=>void;onmessage:((event:MessageEvent)=>void)|null}}).ServerConnection;
function send(action:string, extra:object={}){native()?.postMessage(JSON.stringify({action,...extra}))}
function Setup(){
 const [state,setState]=React.useState<State>({base:"",pending:0,error:native()?undefined:t("updateWebview"),dark:matchMedia("(prefers-color-scheme: dark)").matches});
 const [address,setAddress]=React.useState("");
 const [ready,setReady]=React.useState(false);
 const [editing,setEditing]=React.useState(false);
 React.useEffect(()=>{
  const bridge=native();
  if(!bridge)return
  bridge.onmessage=(event:MessageEvent)=>{try{const value=JSON.parse(event.data) as State;setState(value);setAddress(value.base);setReady(true);if(value.error)setEditing(true)}catch{setState(s=>({...s,error:t("invalid")}))}};
  send("init");
  return ()=>{bridge.onmessage=null};
 },[]);
 React.useEffect(()=>{document.documentElement.classList.toggle("dark",state.dark)},[state.dark]);
 function connect(e:React.FormEvent){e.preventDefault();send("connect",{address:address.trim()})}
 const change=editing||!state.base;
 return <div className="min-h-screen bg-background text-foreground">
  <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-background px-4">
   <span className="flex size-[26px] shrink-0 items-center justify-center rounded-[7px] bg-brand"><CalendarDays className="size-[15px] text-white"/></span>
   <span className="flex-1 truncate text-[15px] font-semibold text-fg-strong">BetterShift</span>
   <Button variant="outline" size="icon" disabled={!ready} aria-label={t("theme")} onClick={()=>send("theme",{dark:!state.dark})}>{state.dark?<Sun/>:<Moon/>}</Button>
  </header>
  <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4 pt-8">
   <div className="space-y-2"><div className="flex size-10 items-center justify-center rounded-lg bg-brand-soft text-brand-ink"><Server className="size-5"/></div><h1 className="text-xl font-semibold text-fg-strong">{t("connection")}</h1></div>
   <section className="space-y-4 rounded-xl border border-line bg-surface-card p-4 shadow-xs">
    <form className="space-y-3" onSubmit={connect}>
     <label htmlFor="server-url" className="block text-sm font-medium text-fg-secondary">{t("address")}</label>
     <Input id="server-url" type="url" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} placeholder="https://shifts.example.com" value={address} onChange={e=>setAddress(e.target.value)} disabled={!ready||!change||state.pending!==0} required/>
     <p className="text-xs text-fg-tertiary">{t("invalidUrl")}</p>
     {state.error&&<p role="alert" className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-body">{state.error}</p>}
     {state.message&&<p role="status" className="text-sm text-fg-secondary">{state.message}</p>}
     <Button type="submit" size="lg" className="w-full" disabled={!ready||!address.trim()}>{change?t("connect"):t("open")}<ArrowRight/></Button>
     {state.base&&state.pending===0&&<Button type="button" variant="outline" className="w-full" disabled={!ready} onClick={()=>{if(change){setAddress(state.base);setEditing(false)}else setEditing(true)}}>{change?t("cancel"):t("change")}</Button>}
    </form>
   </section>
   {state.pending!==0 && <section className="space-y-3 rounded-xl border border-warning-line bg-warning-surface p-4">
    <p role="alert">{state.pending<0 ? t("unreadable") : t("protected")}</p>
    {state.pending>0 && <Button variant="outline" className="w-full" onClick={()=>send("export")}>{t("export")} ({state.pending})</Button>}
   </section>}
   <section className="space-y-2 rounded-xl border border-line bg-surface-card p-4">
    <h2 className="text-sm font-semibold text-fg-strong">{t("app")}</h2>
    <Button variant="outline" className="w-full justify-start" disabled={!ready} onClick={()=>send("updates")}><RefreshCw/> {t("updates")}</Button>
   </section>
   <p className="text-center text-xs text-fg-tertiary">BetterShift Android 0.6.2</p>
  </main>
 </div>
}
createRoot(document.getElementById("root")!).render(<Setup/>);

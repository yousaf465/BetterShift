const t = (key:string) => (window as Window & {__betterShiftText:(key:string)=>string}).__betterShiftText(key);
import * as React from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { ScanText, Plus, RefreshCw, CalendarDays, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parse, norm, preset, validLayout, readyToImport, duplicate } from "./android-roster-parser.mjs";
declare const __ANDROID_SCANNER_CSS__: string;
const css = __ANDROID_SCANNER_CSS__;

type Word = { text: string; x: number; y: number; h: number };
type Duty = { date: string; type: string; start: string; end: string; source: string; manual?: boolean; selected: boolean };
type Cal = { id: string; name: string; color?: string; capabilities?: string[] };
const scannerWindow = window as Window & {
  RosterScanner?: {postMessage: (message:string)=>void};
  __rosterOCR?: (input:Word[])=>void;
};
const bridge = () => scannerWindow.RosterScanner;
async function json(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, credentials: "same-origin", headers: { Accept: "application/json", ...init?.headers } });
  if (!response.ok) throw new Error(t("invalid")+" (HTTP "+response.status+")");
  if (!(response.headers.get("content-type") || "").includes("json")) throw new Error(t("noCalendar"));
  return response.json();
}
const Field = ({label, children}: {label: string; children: React.ReactNode}) => <label className="grid min-w-0 gap-1.5 text-sm font-medium text-fg-secondary">{label}{children}</label>;

type Column = {label:string;type:string;start:string;end:string;role?:string};
const layoutKey = "bettershift.roster.layout.v1";
function savedLayout(): Column[] | null {
  try {
    const rows = JSON.parse(localStorage.getItem(layoutKey) || "null");
    return validLayout(rows) ? rows : null;
  } catch { return null; }
}

function Scanner({host, trigger}: {host: HTMLElement; trigger: HTMLElement}) {
  const [open,setOpen] = React.useState(false);
  const [name,setName] = React.useState("");
  const [year,setYear] = React.useState(String(new Date().getFullYear()));
  const [month,setMonth] = React.useState(String(new Date().getMonth()+1));
  const [words,setWords] = React.useState<Word[]>([]);
  const [duties,setDuties] = React.useState<Duty[]>([]);
  const [calendars,setCalendars] = React.useState<Cal[]>([]);
  const [calendar,setCalendar] = React.useState("");
  const [message,setMessage] = React.useState("");
  const [busy,setBusy] = React.useState(false);
  const [confirmImport,setConfirmImport] = React.useState(false);
  const [saved,setSaved] = React.useState(savedLayout);
  const [layout,setLayout] = React.useState(saved ? "saved" : "general");
  const [columns,setColumns] = React.useState<Column[]>(()=>saved || preset("general"));
  const [settingsChanged,setStale] = React.useState(false);
  const stale = settingsChanged && duties.some(d=>!d.manual);
  const [layoutMessage,setLayoutMessage] = React.useState("");
  const valid = validLayout(columns);
  function invalidate() {
    setConfirmImport(false);
    setStale(words.length>0 && duties.length>0);
  }
  function configure(rows:Column[], kind="custom") {
    invalidate();
    setLayout(kind);
    setColumns(rows);
    setLayoutMessage("");
  }
  function changeColumn(index:number, patch:Partial<Column>) {
    configure(columns.map((c,i)=>i===index ? {...c,...patch} : c));
  }
  function saveLayout() {
    if (!valid) return;
    try {
      const rows=columns.map(({label,type,start,end,role})=>({label,type,start,end,role}));
      localStorage.setItem(layoutKey,JSON.stringify(rows));
      setSaved(rows);
      setLayout("saved");
      setLayoutMessage(t("layoutSaved"));
    } catch { setLayoutMessage(t("storage")); }
  }
  const selected = duties.filter(d=>d.selected);
  const extract = React.useCallback((input: Word[]) => {
    if(!validLayout(columns)) { setMessage(t("checkColumns")); return; }
    if(!name.split(",").some(value=>norm(value)) || !Number.isInteger(+year) || +year<1900 || +year>2200 || !Number.isInteger(+month) || +month<1 || +month>12) { setMessage(t("checkName")); return; }
    const found = parse(input,+year,+month,name.split(",").map(norm).filter(Boolean),columns) as Omit<Duty,"selected">[];
    setStale(false);
    setDuties(found.map(d=>({...d,selected:true})));
    setMessage(found.length ? t("review")+" ("+found.length+")" : t("noMatch"));
    setConfirmImport(false);
  },[name,year,month,columns]);
  React.useEffect(()=>{
    if(!open)return;
    let active=true;

    json("/api/calendars").then(data=>{
      if(!active)return;
      if(!Array.isArray(data))throw new Error(t("invalid"));
      const list=data.filter((c:Cal)=>c.id&&c.name&&(!Array.isArray(c.capabilities)||c.capabilities.includes("createShift")));
      setCalendars(list);setCalendar(old=>list.some((c:Cal)=>c.id===old)?old:(list[0]?.id||""));
      setMessage(list.length?t("choose"):t("noCalendar"));
    }).catch(e=>{if(active){setCalendars([]);setCalendar("");setMessage(e.message)}});
    return ()=>{active=false};
  },[open]);
  React.useEffect(()=>{
    if(!open)return;
    scannerWindow.__rosterOCR=(input:Word[])=>{setWords(input);extract(input)};
    return ()=>{delete scannerWindow.__rosterOCR};
  },[open,extract]);
  function edit(i:number, patch:Partial<Duty>) {setConfirmImport(false);setDuties(old=>old.map((d,j)=>j===i?{...d,...patch}:d))}
  async function save(){
    if(busy||stale||!calendar||!selected.length)return;
    if(selected.some(d=>!readyToImport(d))){setMessage(t("complete"));return}
    if(!confirmImport){setConfirmImport(true);setMessage(t("confirm")+" ("+selected.length+")");return}
    setBusy(true);setConfirmImport(false);let added=0,skipped=0;
    try {
      const existing=await json("/api/shifts?calendarId="+encodeURIComponent(calendar));
      if(!Array.isArray(existing))throw new Error(t("invalid"));
      for(const d of selected){
        if(duplicate(existing,d,calendar)){skipped++}
        else {
          const body={calendarId:calendar,date:d.date,title:d.type.trim(),startTime:d.start,endTime:d.end,color:"#2563eb",isAllDay:false};
          await json("/api/shifts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
          existing.push(body);added++;
        }
        setDuties(old=>old.map(x=>x===d?{...x,selected:false}:x));
      }
      setMessage(t("count")+" "+added+" · "+t("duplicates")+" "+skipped);
    }catch(e){setMessage(t("count")+" "+added+" · "+(e instanceof Error?e.message:String(e)))}
    finally{setBusy(false)}
  }
  return <>
    {createPortal(<Button type="button" variant="outline" size="icon" aria-label={t("scan")} title={t("scan")} onClick={()=>setOpen(true)}><ScanText/></Button>,trigger)}
    <Dialog open={open} onOpenChange={v=>{if(!busy){setOpen(v);setConfirmImport(false)}}}>
      <DialogContent closeLabel={t("close")} portalContainer={host} className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl" showCloseButton={!busy}>
        <DialogHeader className="shrink-0 border-b border-line px-4 py-4 pr-12 text-left">
          <DialogTitle>{t("importRoster")}</DialogTitle>
          <DialogDescription>BetterShift Android 0.6.2 · OCR</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="grid gap-3 rounded-xl border border-line bg-surface-panel p-3">
            <Field label={t("name")}><Input placeholder={t("aliases")} value={name} onChange={e=>{setName(e.target.value);invalidate()}} disabled={busy}/></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("year")}><Input type="number" min={1900} max={2200} value={year} onChange={e=>{setYear(e.target.value);invalidate()}} disabled={busy}/></Field>
              <Field label={t("month")}><Input type="number" min={1} max={12} value={month} onChange={e=>{setMonth(e.target.value);invalidate()}} disabled={busy}/></Field>
            </div>
            <Field label={t("calendar")}>
              <Select value={calendar} onValueChange={v=>{setCalendar(v);setConfirmImport(false)}} disabled={busy||!calendars.length}>
                <SelectTrigger className="w-full"><SelectValue placeholder={t("calendar")}/></SelectTrigger>
                <SelectContent portalContainer={host}>{calendars.map(c=><SelectItem key={c.id} value={c.id}><span className="size-2 rounded-full" style={{backgroundColor:c.color||"#2563eb"}}/>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label={t("layout")}>
              <Select value={layout} disabled={busy} onValueChange={v=>configure(v==="saved" && saved ? saved : preset(v),v)}>
                <SelectTrigger className="w-full"><SelectValue/></SelectTrigger>
                <SelectContent portalContainer={host}>
                  <SelectItem value="general">{t("general")}</SelectItem>
                  <SelectItem value="medical">{t("medical")}</SelectItem>
                  <SelectItem value="radiology">{t("radiology")}</SelectItem>
                  {saved && <SelectItem value="saved">{t("saved")}</SelectItem>}
                  {layout==="custom" && <SelectItem value="custom">{t("custom")}</SelectItem>}
                </SelectContent>
              </Select>
            </Field>
            <details>
              <summary className="cursor-pointer py-2 text-sm font-medium">{t("columns")} ({columns.length})</summary>
              <p className="text-xs text-fg-tertiary">{t("headings")}</p>
              {columns.map((c,i)=><section key={i} className="grid gap-2 border-b border-line py-3">
                <Field label={t("column")}><Input disabled={busy} value={c.label} onChange={e=>changeColumn(i,{label:e.target.value})}/></Field>
                <Field label={t("title")}><Input disabled={busy} value={c.type} onChange={e=>changeColumn(i,{type:e.target.value})}/></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label={t("start")}><Input disabled={busy} type="time" value={c.start} onChange={e=>changeColumn(i,{start:e.target.value})}/></Field>
                  <Field label={t("end")}><Input disabled={busy} type="time" value={c.end} onChange={e=>changeColumn(i,{end:e.target.value})}/></Field>
                </div>
                <Button variant="ghost" size="sm" disabled={busy||columns.length===1} onClick={()=>configure(columns.filter((_,j)=>j!==i))}><Trash2/> {t("removeCol")}</Button>
              </section>)}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled={busy} onClick={()=>configure([...columns,{label:"",type:"",start:"",end:""}])}><Plus/> {t("addCol")}</Button>
                <Button size="sm" disabled={busy||!valid} onClick={saveLayout}>{t("saveLayout")}</Button>
              </div>
              <p role="status" className="text-xs">{layoutMessage}</p>
            </details>
            {!valid && <p role="alert" className="text-sm">{t("checkColumns")}</p>}
            <Button size="lg" className="w-full" disabled={busy||!valid||!name.split(",").some(value=>norm(value))} onClick={()=>{if(bridge()){setMessage(t("choose"));bridge()?.postMessage("pick")}else setMessage(t("updateWebview"))}}><ImagePlus/> {t("choose")}</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{t("review")} ({duties.length})</h3><Button variant="outline" size="sm" disabled={busy||!valid||!words.length} onClick={()=>extract(words)}><RefreshCw/> {t("extract")}</Button></div>
          {stale && <p role="alert">{t("stale")}</p>}
          {duties.map((d,i)=><section key={i} className="space-y-3 rounded-xl border border-line bg-surface-card p-3">
            <div className="flex items-center justify-between gap-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={d.selected} disabled={busy} onChange={e=>edit(i,{selected:e.target.checked})} style={{accentColor:"var(--brand)",width:18,height:18}}/> {t("duty")} {i+1}</label><Button size="icon-sm" variant="ghost" aria-label={t("remove")} disabled={busy} onClick={()=>{setDuties(old=>old.filter((_,j)=>j!==i));setConfirmImport(false)}}><Trash2/></Button></div>
            <Field label={t("date")}><Input type="date" value={d.date} disabled={busy} onChange={e=>edit(i,{date:e.target.value})}/></Field>
            <Field label={t("duty")}><Input value={d.type} disabled={busy} onChange={e=>edit(i,{type:e.target.value})}/></Field>
            <div className="grid grid-cols-2 gap-3"><Field label={t("start")}><Input type="time" value={d.start} disabled={busy} onChange={e=>edit(i,{start:e.target.value})}/></Field><Field label={t("end")}><Input type="time" value={d.end} disabled={busy} onChange={e=>edit(i,{end:e.target.value})}/></Field></div>
            {d.selected && (!d.start||!d.end) && <p className="text-sm font-medium">{t("missing")}</p>}
            {d.start&&d.end&&d.end<d.start&&<p className="text-xs text-fg-tertiary">{t("overnight")}</p>}
            <p className="break-words text-xs text-fg-tertiary">{t("source")} · {d.source}</p>
          </section>)}
          <Button variant="outline" className="w-full" disabled={busy} onClick={()=>{setDuties(old=>[...old,{date:"",type:"",start:"",end:"",source:t("manual"),manual:true,selected:true}]);setConfirmImport(false)}}><Plus/> {t("add")}</Button>
          <p role="status" className="break-words text-sm text-fg-secondary">{message}</p>
        </div>
        <DialogFooter className="shrink-0 border-t border-line bg-background p-4"><Button variant="outline" disabled={busy} onClick={()=>setOpen(false)}>{t("close")}</Button><Button disabled={busy||stale||!calendar||!selected.length} onClick={save}><CalendarDays/>{busy?t("importing"):confirmImport?t("confirm"):t("import")+" ("+selected.length+")"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}

function install(){
  if(window.top!==window||location.pathname!=="/"||!document.body||document.getElementById("bs-roster-root"))return;
  const header=document.querySelector("header");if(!header)return;
  const host=document.createElement("div");host.id="bs-roster-root";host.className="bs-roster-ui";
  const trigger=document.createElement("div");trigger.className="bs-roster-ui";trigger.style.cssText="display:flex;align-items:center;padding:4px 16px";
  try{const sheet=new CSSStyleSheet();sheet.replaceSync(css);document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet]}catch{const style=document.createElement("style");style.textContent=css;document.head.append(style)}
  document.body.append(host);header.append(trigger);
  createRoot(host).render(<Scanner host={host} trigger={trigger}/>);
  new MutationObserver(()=>{if(!trigger.isConnected){const h=document.querySelector("header");if(h)h.append(trigger)}}).observe(document.body,{childList:true,subtree:true});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>{install();const observer=new MutationObserver(()=>{install();if(document.getElementById("bs-roster-root"))observer.disconnect()});observer.observe(document.body,{childList:true,subtree:true})});else install();

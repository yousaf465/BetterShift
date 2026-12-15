(()=>{
if(window.top!==window)return;
const defaults={"Morning":["08:00","15:00"],"Evening":["15:00","21:00"],"Night":["21:00","08:00"],"Extended day":["","20:00"],"Radiology USG":["15:00","21:00"],"Radiology day":["08:00","20:00"],"Radiology night":["21:00","08:00"],"External CT/MRI calls":["",""],"Assistant resident":["",""],"Senior resident":["",""],"Consultant on call":["",""]};
const months="jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const norm=s=>{const n=s.toLowerCase().replace(/[^a-z]/g,"").replace(/^dr(?=yousaf$|yusuf$|yususf$)/,"");return ["yusuf","yususf","yousaf"].includes(n)?"yousaf":n};
const match=(s,names)=>s.split(/\s*(?:\+|,|;|\bDr\.?\s+)/i).some(v=>names.includes(norm(v)));
function parse(words,year,month,names){
 const rows=[],out=[];const heights=words.map(w=>w.h).sort((a,b)=>a-b),tol=Math.max(3,(heights[Math.floor(heights.length/2)]||12)*.65);
 for(const w of [...words].sort((a,b)=>a.y-b.y)){let r=rows.find(r=>Math.abs(r.y-w.y)<tol);if(!r){r={y:w.y,words:[]};rows.push(r)}r.words.push(w)}
 let cols=[],date=null,previousMonth=month,rad=false;
 const emit=(type,source)=>{if(!date||!match(source,names))return;const times=defaults[type]||["",""];out.push({date,type,start:times[0],end:times[1],source})};
 for(const r of rows){const ws=r.words.sort((a,b)=>a.x-b.x),line=ws.map(w=>w.text).join(" "),low=line.toLowerCase();
 if(/morning/.test(low)&&/evening/.test(low)&&/night/.test(low)){rad=false;cols=["morning","evening","night"].map(k=>ws.find(w=>norm(w.text)===k)?.x);const m=months.indexOf(norm(ws[0].text).slice(0,3))+1;if(m){if(m<previousMonth)year++;month=m;previousMonth=m}continue}
 if(/radiology/.test(low))rad=true;
 if(/usg|external|ct\/mri|consultant/.test(low)&&!/^\d/.test(line)&&/resident|duty|calls/.test(low)){rad=true;for(const w of ws){const k=norm(w.text);if(k==="usg")cols[0]=w.x;if(k==="external"||k==="calls")cols[1]=w.x;if(k==="night")cols[2]=w.x;if(k==="assistant")cols[3]=w.x;if(k==="consultant")cols[4]=w.x}continue}
 const d=line.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/)||line.match(/^(\d{1,2})\s+(?:mon|tue|wed|thu|fri|sat|sun)/i);
 if(d){const yy=d[3]?(+d[3]<100?2000+ +d[3]:+d[3]):year,mm=d[2]?+d[2]:month,dd=+d[1];const dt=new Date(Date.UTC(yy,mm-1,dd));date=dt.getUTCDate()===dd&&dt.getUTCMonth()===mm-1?dt.toISOString().slice(0,10):null}
 if(!date)continue;
 if(rad&&/\((?:day|night|senior resident|assistant resident)\)/i.test(line)){for(const m of line.matchAll(/Dr\.?\s+([^()]+?)\s*\((day|night|senior resident|assistant resident)\)/gi)){emit({"day":"Radiology day","night":"Radiology night","senior resident":"Senior resident","assistant resident":"Assistant resident"}[m[2].toLowerCase()],m[1])}continue}
 if(cols.length<3||cols.slice(0,3).some(x=>!Number.isFinite(x)))continue;
 const cells=cols.map(()=>[]);for(const w of ws){let i=cols.findIndex((x,j)=>j===cols.length-1||w.x<(x+cols[j+1])/2);if(i>=0&&w.x>=cols[0]-(cols[1]-cols[0])/2)cells[i].push(w.text)}
 const c=cells.map(a=>a.join(" "));
 if(rad){["Radiology USG","External CT/MRI calls","Radiology night","Assistant resident","Consultant on call"].forEach((t,i)=>emit(t,c[i]||""))}
 else {emit(/cont.*2000/i.test(c[1])?"Extended day":"Morning",c[0]);emit("Evening",c[1]);emit("Night",c[2])}
 }
 return out.filter((r,i,a)=>a.findIndex(x=>x.date===r.date&&x.type===r.type)===i)
}
let panel,words=[],entries=[];
const el=(tag,txt,parent)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;if(parent)parent.append(e);return e};
function styleScanner(){
 if(document.getElementById("roster-style"))return;
 const style=el("style","",document.head);style.id="roster-style";style.textContent=`
 #roster-panel{font:inherit;font-size:14px;background:var(--surface-card);color:var(--fg-strong);border:1px solid var(--line);border-radius:14px;box-shadow:var(--elevation-sheet);display:flex;flex-direction:column;gap:12px}
 #roster-panel h2{font-size:18px;font-weight:600;margin:0}
 #roster-panel p,#roster-panel small{color:var(--fg-tertiary);font-size:12px}
 #roster-panel input:not([type=checkbox]),#roster-panel select{font:inherit;min-width:0;width:100%;height:40px;padding:8px 10px;border:1px solid var(--control);border-radius:8px;background:var(--surface-card);color:var(--fg-strong)}
 #roster-panel button,#roster-import-button{font:inherit;font-weight:600;min-height:36px;border:1px solid var(--line);border-radius:8px;padding:8px 12px;background:var(--surface-card);color:var(--fg-secondary)}
 #roster-panel button:hover,#roster-import-button:hover{background:var(--surface-sunken)}
 #roster-panel button.roster-primary{background:var(--brand);color:white;border-color:var(--brand)}
 #roster-panel button:disabled{opacity:.5}
 #roster-panel label{display:block;font-size:12px;font-weight:600;color:var(--fg-secondary)}
 #roster-panel .roster-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
 #roster-panel .roster-duty{padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-panel);display:grid;gap:8px;margin-bottom:8px}
 #roster-panel input[type=checkbox]{accent-color:var(--brand);width:18px;height:18px}
 #roster-panel .roster-footer{position:sticky;bottom:0;background:var(--surface-card);padding:10px 0;display:grid;gap:8px;border-top:1px solid var(--line)}
 `;
}
function field(parent,label,tag="input"){const l=el("label",label,parent);return el(tag,"",l)}
function open(){if(panel){panel.remove();panel=null;return}styleScanner();panel=el("section","",document.body);panel.id="roster-panel";panel.setAttribute("role","dialog");panel.setAttribute("aria-label","Import duty roster");Object.assign(panel.style,{position:"fixed",inset:"max(8px, env(safe-area-inset-top)) 8px max(8px, env(safe-area-inset-bottom))",overflow:"auto",zIndex:"2147483647",padding:"16px"});const header=el("div","",panel);Object.assign(header.style,{display:"flex",justifyContent:"space-between",alignItems:"center"});el("h2","Import duty roster",header);el("button","Close",header).onclick=()=>{panel.remove();panel=null;window.__rosterOCR=null};
 el("p","Scan a roster, review your duties and add them to your calendar.",panel);
 const name=field(panel,"Doctor name");name.placeholder="Yousaf";name.value=localStorage.getItem("rosterAliases")||"Yousaf";
 const grid=el("div","",panel);grid.className="roster-grid";
 const year=field(grid,"Year");year.type="number";year.value=new Date().getFullYear();const month=field(grid,"Month");month.type="number";month.min=1;month.max=12;month.value=new Date().getMonth()+1;
 const cal=field(panel,"Calendar","select"),status=el("p","",panel);status.setAttribute("role","status");const preview=el("div","",panel);
 fetch("/api/calendars").then(r=>{if(!r.ok)throw Error("Calendar unavailable");return r.json()}).then(cs=>cs.forEach(c=>{const o=el("option",c.name,cal);o.value=c.id})).catch(e=>status.textContent=e.message);
 const render=()=>{preview.replaceChildren();entries.forEach((r,i)=>{const row=el("div","",preview);row.className="roster-duty";const selection=el("label","Include duty ",row);const check=el("input","",selection);check.type="checkbox";check.checked=true;r.check=check;const fields=el("div","",row);fields.className="roster-grid";for(const k of ["date","type","start","end"]){const f=field(fields,({date:"Date",type:"Duty",start:"Start",end:"End"})[k]);f.value=r[k];f.type=k==="date"?"date":k==="type"?"text":"time";f.oninput=()=>r[k]=f.value}el("small",r.source,row)});status.textContent=entries.length+" candidate duties. Verify every row against the scan."};
 const extract=()=>{localStorage.setItem("rosterAliases",name.value);entries=parse(words,+year.value,+month.value,name.value.split(",").map(norm).filter(Boolean));render()};
 window.__rosterOCR=w=>{words=w;extract()};
 const scan=el("button","Choose scanned image",panel);scan.className="roster-primary";panel.insertBefore(scan,preview);scan.onclick=()=>{if(window.RosterScanner)RosterScanner.postMessage("pick");else status.textContent="OCR requires the Android app and current WebView."};
 el("button","Re-extract",panel).onclick=extract;
 el("button","Add manual row",panel).onclick=()=>{entries.push({date:"",type:"",start:"",end:"",source:"Manual"});render()};
 const footer=el("div","",panel);footer.className="roster-footer";const importButton=el("button","Import selected duties",footer);importButton.className="roster-primary";
 importButton.onclick=async()=>{const selected=entries.filter(r=>r.check.checked);if(!cal.value||!selected.length)return; if(selected.some(r=>!r.date||!r.type||!r.start||!r.end||r.start===r.end)){status.textContent="Complete all selected dates and timings first.";return}if(!confirm("Import "+selected.length+" reviewed duties?"))return;importButton.disabled=true;let added=0,skipped=0;try{const response=await fetch("/api/shifts?calendarId="+encodeURIComponent(cal.value));if(!response.ok)throw Error("Load this calendar online first.");const existing=await response.json();for(const r of selected){if(existing.some(s=>String(s.calendarDay||s.date).slice(0,10)===r.date&&s.startTime===r.start&&s.endTime===r.end)){skipped++;continue}const body={calendarId:cal.value,date:r.date,title:r.type,startTime:r.start,endTime:r.end,color:"#2563eb",isAllDay:false};const res=await fetch("/api/shifts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(!res.ok)throw Error("Import stopped: HTTP "+res.status);existing.push(body);added++;r.check.checked=false}status.textContent=added+" saved, "+skipped+" duplicates skipped. Reload calendar to view."}catch(e){status.textContent=added+" saved before stopping. "+e.message}finally{importButton.disabled=false}};
}
function mount(){if(!document.body||location.pathname!=="/"||document.getElementById("roster-import-button"))return;const header=document.querySelector("header");if(!header)return;styleScanner();const b=el("button","",header);b.id="roster-import-button";b.type="button";b.title="Scan duty roster";b.setAttribute("aria-label","Scan duty roster");b.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M7 12h10M7 9h10M7 15h7"/></svg>';Object.assign(b.style,{display:"inline-flex",alignItems:"center",justifyContent:"center",margin:"4px 16px",width:"36px",height:"36px",padding:"0"});b.onclick=open}
document.addEventListener("DOMContentLoaded",()=>{mount();new MutationObserver(mount).observe(document.body,{childList:true,subtree:true})});
})();
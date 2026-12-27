const column = (label, start="", end="", type=label, role="") => ({label,type,start,end,role});
export function preset(kind) {
  if (kind === "medical") return [
    column("Morning","08:00","15:00","Morning","morning"),
    column("Evening","15:00","21:00","Evening","evening"),
    column("Night","21:00","08:00"),
    column("Extended day","","20:00","Extended day","extended")
  ];
  if (kind === "radiology") return [
    column("USG","15:00","21:00","Radiology USG"),
    column("External, CT/MRI, External CT/MRI calls","","","External CT/MRI calls"),
    column("Day, Day duty","08:00","20:00","Radiology day"),
    column("Night, Night duty","21:00","08:00","Radiology night"),
    column("Assistant, Assistant resident","","","Assistant resident"),
    column("Senior resident"),column("Consultant, Consultant on call","","","Consultant on call")
  ];
  return [column("Morning"),column("Evening"),column("Night")];
}

export const norm = s => s.normalize("NFKC").trim().replace(/^dr(?:\.\s*|\s+)/i,"")
  .toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,"");
const matches = (s,names) => s.split(/\s*(?:\+|,|;|\bDr\.?\s+)/i)
  .some(v => norm(v) && names.includes(norm(v)));
const key = s => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
const labels = c => c.label.split(",").map(key).filter(Boolean);
const clock = s => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
export function validLayout(columns) {
  if (!Array.isArray(columns) || !columns.length) return false;
  const used = new Set();
  return columns.every(c => {
    if (!c || !["type","label","start","end"].every(k=>typeof c[k]==="string") ||
        !c.type.trim() || !labels(c).length || (c.start && !clock(c.start)) ||
        (c.end && !clock(c.end)) || (c.start && c.start===c.end)) return false;
    for (const label of labels(c)) {
      if (used.has(label)) return false;
      used.add(label);
    }
    return true;
  });
}
function validDate(date) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return false;
  const d = new Date(date+"T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0,10) === date;
}
export const readyToImport = d => validDate(d.date) && !!d.type.trim() &&
  clock(d.start) && clock(d.end) && d.start!==d.end;

// Use the same identity for extracted rows, existing calendar data and this batch.
function dutyKey(d) {
  return JSON.stringify([String(d.date).slice(0,10),key(d.type),d.start,d.end]);
}
export function duplicate(existing, duty, calendar) {
  return existing.some(s => (!s.calendarId || s.calendarId === calendar) && !s.isAllDay &&
    dutyKey({date:s.calendarDay || s.date,type:s.title || "",start:s.startTime,end:s.endTime}) === dutyKey(duty));
}

function rowsOf(words) {
  const heights = words.map(w=>w.h).sort((a,b)=>a-b);
  const tolerance = Math.max(3,(heights[Math.floor(heights.length/2)] || 12)*0.65);
  const rows = [];
  for (const word of [...words].sort((a,b)=>a.y-b.y)) {
    const row = rows.at(-1);
    if (row && word.y-row[0].y<tolerance) row.push(word);
    else rows.push([word]);
  }
  return rows.map(row=>row.sort((a,b)=>a.x-b.x));
}

// Prefer complete multi-word labels. Each anchor belongs to the printed
// column, independent of the order in which the mappings were configured.
function anchors(row, mappings) {
  const found = [];
  for (let i=0;i<row.length;i++) {
    let best;
    let phrase = "";
    for (let j=i;j<row.length;j++) {
      phrase += (j===i ? "" : " ")+key(row[j].text);
      if (mappings.has(phrase)) best = {column:mappings.get(phrase),x:(row[i].x+row[j].x)/2,first:i,last:j};
      if (![...mappings.keys()].some(label=>label.startsWith(phrase+" "))) break;
    }
    if (best) {
      found.push(best);
      i=best.last;
    }
  }
  return found;
}

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
export function parse(words,year,month,names,columns=preset("medical")) {
  if (!validLayout(columns) || !names.some(Boolean)) return [];
  const mappings = new Map(columns.flatMap(c=>labels(c).map(label=>[label,c])));
  const result = new Map();
  let header=[], date="", left=-Infinity;
  function emit(c,source) {
    if (!c || !date || !matches(source,names)) return;
    const duty = {date,type:c.type.trim(),start:c.start,end:c.end,source};
    result.set(dutyKey(duty),duty);
  }
  for (const row of rowsOf(words)) {
    const line = row.map(w=>w.text).join(" ");
    const full = line.match(/^(\d{1,2})\s*[-/.]\s*(\d{1,2})(?:\s*[-/.]\s*(\d{4}|\d{2}))?(?=\s|$)(?!\s*[-/.])/);
    const iso = line.match(/^(\d{4})-(\d\d)-(\d\d)\b/);
    // Never treat a broken date as a continuation of the previous row.
    if (!full && !iso && /^\d+\s*[-/.]/.test(line)) {
      date="";
      continue;
    }
    const day = line.match(/^(\d{1,2})(?=\s|$)/);
    if (full || iso || day) {
      const yy = iso ? +iso[1] : full?.[3] ? +full[3]+(full[3].length===2 ? 2000 : 0) : year;
      const mm = iso ? +iso[2] : full ? +full[2] : month;
      const dd = +(iso?.[3] ?? full?.[1] ?? day[1]);
      date = [yy,String(mm).padStart(2,"0"),String(dd).padStart(2,"0")].join("-");
      if (!validDate(date)) date="";
    } else if (!/\bDr\.?\s+[^()]+\(/i.test(line)) {
      const next = anchors(row,mappings);
      if (next.length) {
        header=next;
        date="";
        const first=header[0].x;
        const previous = row[header[0].first-1];
        left = previous ? (previous.x+first)/2 : first-(header[1]?.x-first || row[0].h*6)/2;
        const m=months.indexOf(key(row[0].text).slice(0,3))+1;
        if (m && previous) {
          if (m<month) year++;
          month=m;
        }
        continue;
      }
    }
    if (!date) continue;
    // Labelled roles can appear on a continuation line in radiology rosters.
    const roles = [...line.matchAll(/\bDr\.?\s+([^()]+?)\s*\(([^()]+)\)/gi)];
    for (const [,name,role] of roles) emit(mappings.get(key(role)),name);
    if (!header.length) continue;
    const cells=header.map(()=>[]);
    // Exclude only annotated spans. Adjacent columns may contain ordinary duties.
    let offset=0;
    for (const w of row) {
      const start=offset;
      offset+=w.text.length+1;
      if (roles.some(r=>start<r.index+r[0].length && offset-1>r.index)) continue;
      if (w.x<left || (w===row[0] && (full || iso || day))) continue;
      const index=header.findIndex((c,i)=>!header[i+1] || w.x<(c.x+header[i+1].x)/2);
      cells[index].push(w.text);
    }
    const text=cells.map(cell=>cell.join(" "));
    const extended=columns.find(c=>c.role==="extended");
    const continuation=header.some((c,i)=>c.column.role==="evening" && /cont.*20:?00/i.test(text[i]));
    header.forEach(({column:c},i)=>emit(extended && continuation && c.role==="morning" ? extended : c,text[i]));
  }
  return [...result.values()];
}

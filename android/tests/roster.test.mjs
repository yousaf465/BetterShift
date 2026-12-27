import test from "node:test";
import assert from "node:assert/strict";
import {parse,norm,preset,validLayout,readyToImport,duplicate} from "../../scripts/android-roster-parser.mjs";

const grid = rows => rows.flatMap((row,i)=>row.flatMap((text,j)=>
  text ? [{text,x:j*120,y:i*32,h:12}] : []));
const scan = (rows,layout,names=["unit7"]) => parse(grid(rows),2026,12,names.map(norm),layout);
const mapping = (label,type,start="15:00",end="21:00") => ({label,type,start,end});

test("only supplied variants match, with optional title and distinct numeric IDs",()=>{
  const rows=[["Date","Morning","Evening","Night"],["01/12/2026","Unit8","Dr. Unit7","UnitX"]];
  const layout=preset("medical");
  assert.deepEqual(scan(rows,layout,[]),[]);
  assert.deepEqual(scan(rows,layout,[""]),[]);
  assert.deepEqual(scan(rows,layout).map(r=>r.type),["Evening"]);
  assert.deepEqual(scan(rows,layout,["Dr Unit7","UnitX"]).map(r=>[r.start,r.end]),
    [["15:00","21:00"],["21:00","08:00"]]);
  assert.equal(norm("Dr. Équipe"),"équipe");
});

test("reordered columns, split headers, custom aliases and simultaneous duties",()=>{
  const layout=[mapping("A1, Desk A","Desk"),mapping("B2","Backup"),mapping("C","Desk","08:00","15:00")];
  const words=grid([["Date","B2","Desk","C"],["2026-12-04","Unit7","Unit7","Unit7"]]);
  words.push({text:"A",x:262,y:2,h:12});
  const found=parse(words,2026,12,["unit7"],layout);
  assert.deepEqual(found.map(d=>[d.type,d.start]),[["Backup","15:00"],["Desk","15:00"],["Desk","08:00"]]);
  const existing=[{calendarId:"c",calendarDay:"2026-12-04",title:"  DESK ",startTime:"15:00",endTime:"21:00"}];
  assert.deepEqual(found.map(d=>duplicate(existing,d,"c")),[false,true,false]);
  assert.equal(duplicate(existing,found[1],"other"),false);
  existing.push({date:"2026-12-04",title:"Backup",startTime:"15:00",endTime:"21:00"});
  assert.equal(duplicate(existing,found[0],"c"),true);
});

test("single custom column with changed labels and overnight times",()=>{
  const layout=[mapping("Late cover, L","Support","22:15","06:45")];
  const found=scan([["Date","L"],["04/12/26","Unit7"],["04/12/26","Unit7"]],layout);
  assert.equal(found.length,1);
  assert.deepEqual(found[0],{date:"2026-12-04",type:"Support",start:"22:15",end:"06:45",source:"Unit7"});
  assert.ok(readyToImport(found[0]));
});

test("medical times and extended day review",()=>{
  const rows=[["Date","Morning","Evening","Night"],["1 Mon","Unit7","Unit7","Unit7"],["2 Tue","Unit7","cont 2000","Other"]];
  const found=scan(rows,preset("medical"));
  assert.deepEqual(found.map(d=>[d.type,d.start,d.end]),[
    ["Morning","08:00","15:00"],["Evening","15:00","21:00"],["Night","21:00","08:00"],["Extended day","","20:00"]]);
  assert.equal(readyToImport(found[3]),false);
  assert.ok(readyToImport({...found[3],start:"08:00"}));
  assert.ok(scan(rows,preset("general")).every(d=>!readyToImport(d)));
});

test("radiology columns, labelled roles and missing external call times",()=>{
  const found=scan([["Date","USG","External","Night"],["8 Tue","Unit7","Unit7","Unit7"],
    ["","Dr. Unit7 (Day)"],["09/12/26","Dr Unit7 (Night)"]],preset("radiology"));
  assert.deepEqual(found.map(d=>[d.type,d.start,d.end]),[
    ["Radiology USG","15:00","21:00"],["External CT/MRI calls","",""],["Radiology night","21:00","08:00"],
    ["Radiology day","08:00","20:00"],["Radiology night","21:00","08:00"]]);
  assert.equal(readyToImport(found[1]),false);
  assert.equal(readyToImport({...found[1],start:"12:00"}),false);
});

test("invalid labels, times and dates cannot produce importable duties",()=>{
  const row=mapping("Desk","Support");
  for(const bad of [[],null,[{}],[row,mapping("D, desk","Other")],[mapping("","Support")],
    [mapping("A"," ")],[{...row,end:"25:00"}],[{...row,end:row.start}]]) assert.equal(validLayout(bad),false);
  const rows=[["Dec","Desk"],["31 Thu","Unit7"],["Jan","Desk"],["1 Fri","Unit7"],["31/02/2027","Unit7"]];
  assert.deepEqual(scan(rows,[row]).map(d=>d.date),["2026-12-31","2027-01-01"]);
  assert.equal(readyToImport({...row,date:"2026-02-31"}),false);
});

test("short numeric dates use their own month and malformed dates clear continuation",()=>{
  const rows=[["Date","Desk"],["01/12/26","Other"],["02/12","Unit7"],
    ["03.12","Unit7"],["04/xx","Unit7"],["","Unit7"],["31/02","Unit7"]];
  assert.deepEqual(scan(rows,[mapping("Desk","Support")]).map(d=>d.date),
    ["2026-12-02","2026-12-03"]);
});

test("parenthesized custom headings work alongside explicit role annotations",()=>{
  const rows=[["Date","Cover (late)","Desk"],["01","Unit7","Dr Unit7 (Backup)"]];
  const duties=scan(rows,[mapping("Cover (late)","Support"),mapping("Desk","Desk"),mapping("Backup","Backup")]);
  assert.deepEqual(duties.map(d=>d.type).sort(),["Backup","Support"]);
});

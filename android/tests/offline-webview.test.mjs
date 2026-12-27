// Browser transport tests using a small IndexedDB and fetch harness.
// Real Android WebView rendering still requires an instrumented/device test.
import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
const messages=JSON.parse(fs.readFileSync(new URL("../src/main/assets/messages/en.json",import.meta.url),"utf8"));
const script = fs.readFileSync(new URL("../src/main/assets/bettershift-offline.js",import.meta.url),"utf8");
const origin = "http://bettershift.local";
const delay = () => new Promise(r => setTimeout(r,15));
function environment(shared, server) {
  const navigator = new class Navigator { get onLine(){ return server.online; } }();
  class Navigator {}
  // Expose the prototype carrying the actual getter (the script captures it).
  const NavigatorType = navigator.constructor;
  // Exercise the actual review controls without exposing queue mutation APIs.
  function element(tag){
    return {tag,children:[],style:{},setAttribute(){},showModal(){},
      appendChild(child){child.parent=this;this.children.push(child);},
      replaceChildren(){this.children=[];},
      remove(){this.parent.children=this.parent.children.filter(c=>c!==this);}
    };
  }
  const all = node => [node,...node.children.flatMap(all)];
  const document = {body:element("body"),hidden:false,addEventListener(){},
    createElement:element,getElementById:id=>all(document.body).find(el=>el.id===id)};
  function action(label,index=0){
    const controls=all(document.body).filter(el=>el.tag==="button"&&el.textContent===label);
    assert.ok(controls[index],"Missing control "+label);
    return controls[index].onclick;
  }
  const events = new Map();
  const win = {__betterShiftText:key=>messages[key],addEventListener(name,fn){events.set(name,fn);}};
  win.top = win;
  function request(input,init){return new Request(typeof input==="string" ? new URL(input,origin) : input,init)}
  const idb = {
    open(){
      const r = {};
      queueMicrotask(()=>{
        r.result = {createObjectStore(){}, transaction(){
          const t = {objectStore(){return {
            get(key){const req={};queueMicrotask(()=>{req.result=structuredClone(shared.get(key));req.onsuccess?.();});return req;},
            put(value,key){if(server.failSave){queueMicrotask(()=>t.onabort());return;}shared.set(key,structuredClone(value));queueMicrotask(()=>t.oncomplete?.());}
          }}};
          return t;
        }};
        r.onupgradeneeded?.();r.onsuccess?.();
      });
      return r;
    }
  };
  const response = (data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
  win.fetch=async req=>{
    if(!server.online)throw new TypeError("Offline");
    const u=new URL(req.url),p=u.pathname,m=req.method;
    server.requests.push([m,p]);
    // Model the auth and external-sync responses of the updated server.
    if(p==="/api/auth/sign-in/social" && m==="POST")
      return response({url:"https://identity.example.invalid/authorize",redirect:true});
    if(p==="/api/auth/delete-account" && m==="DELETE")
      return response({error:"Incorrect password"},401);
    if(p==="/api/auth/admin/ban-user" && m==="POST")return response({error:"Not found"},404);
    if(p==="/api/external-syncs/x1/sync" && m==="POST")return response({error:"Forbidden host"},400);
    if(server.rejectCreate && p==="/api/shifts" && m==="POST")return response({error:"Invalid preset"},422);
    if(server.rejectEdit && p==="/api/shifts/server-1" && m==="PUT")return response({},403);
    if(p==="/api/auth/get-session")return response(server.user?{user:{id:server.user,name:server.user},session:{token:"do-not-cache"}}:null);
    if(p==="/api/calendars")return response([{id:"c1",name:"Roster",ownerId:server.user,signupsEnabled:true,capabilities:["viewShifts","createShift","editAnyShift","deleteAnyShift","signUpSelf"]}]);
    if(p==="/api/shifts"&&m==="GET")return response([...server.rows.values()]);
    if(p==="/api/shifts"&&m==="POST"){
      const body=await req.json(),id="server-"+(++server.created);
      const row={...body,id,signups:[],createdBy:server.user,createdAt:"v1",updatedAt:"v1"};
      server.rows.set(id,row);return response(row,201);
    }
    const gm=p.match(/^\/api\/shifts\/([^/]+)\/signups(?:\/([^/]+))?$/);
    if(gm){
      const row=server.rows.get(gm[1]);if(!row)return response({error:"not found"},404);
      if(m==="GET")return response(row.signups);
      if(m==="POST"){
        if(row.signups.some(x=>x.id===server.user))return response({error:"duplicate"},409);
        row.signups.push({id:server.user,name:server.user});server.signupPosts++;return response(row.signups,201);
      }
      if(m==="DELETE"){row.signups=row.signups.filter(x=>x.id!==gm[2]);return response({success:true});}
    }
    const sm=p.match(/^\/api\/shifts\/([^/]+)$/);
    if(sm){
      const row=server.rows.get(sm[1]);if(!row)return response({error:"not found"},404);
      if(m==="GET"){
        if(server.switchOnCheck)server.user="account2";
        return response(row);
      }
      if(m==="PUT"){Object.assign(row,await req.json(),{updatedAt:"v"+(++server.edited+1)});return response(row);}
      if(m==="DELETE"){server.rows.delete(sm[1]);return response({success:true});}
    }
    return response({error:"unsupported"},404);
  };
  const context={window:win,document,navigator,Navigator:NavigatorType,location:{origin,reload(){}},indexedDB:idb,
    Request:request,Response,URL,URLSearchParams,AbortController,crypto:globalThis.crypto,
    setTimeout,clearTimeout,setInterval:()=>0,confirm:()=>false,console};
  vm.createContext(context);vm.runInContext(script,context);
  return {fetch:(p,init)=>win.fetch(p,init),sync:async()=>{await delay();await win.__betterShiftSyncNow();},
    review:()=>document.getElementById("bettershift-android-sync").onclick(),
    click:(label,index)=>action(label,index)(),action,
    shown:text=>all(document.body).some(el=>el.textContent?.includes(text))};
}
const body = data => ({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
const put = data => ({...body(data),method:"PUT"});
function fixture(){
  return {online:true,user:"account1",requests:[],created:0,edited:0,signupPosts:0,
    rows:new Map([["s1",{id:"s1",calendarId:"c1",date:"2026-12-07",title:"Morning",startTime:"08:00",endTime:"14:00",updatedAt:"v1",createdAt:"v1",createdBy:"account1",signups:[]} ]])};
}
async function prime(app){
  assert.equal((await app.fetch("/api/auth/get-session")).status,200);
  await app.fetch("/api/calendars");await app.fetch("/api/shifts?calendarId=c1");await delay();
}
test("offline reload preserves original API data and durably replays create, edit and signup",async()=>{
  const shared=new Map(),server=fixture();let app=environment(shared,server);
  await prime(app);
  assert.equal(shared.get("account:account1").session.session.token,undefined);
  server.online=false;
  const create=await app.fetch("/api/shifts",body({calendarId:"c1",date:"2026-12-08",title:"Night",startTime:"20:00",endTime:"08:00"}));
  assert.equal(create.status,201);const local=(await create.json()).id;assert.match(local,/^offline-/);
  assert.equal((await app.fetch("/api/shifts/"+local,put({title:"Evening"}))).status,200);
  assert.equal((await app.fetch("/api/shifts/s1/signups",body({}))).status,201);
  assert.equal(shared.get("account:account1").queue.length,3);
  app=environment(shared,server);
  const cached=await (await app.fetch("/api/shifts?calendarId=c1")).json();
  assert.equal(cached.find(s=>s.id===local).title,"Evening");
  assert.equal(cached.find(s=>s.id==="s1").signups[0].id,"account1");
  server.online=true;await app.sync();
  assert.equal(shared.get("account:account1").queue.length,0);
  assert.equal(server.created,1);assert.equal(server.signupPosts,1);
  assert.equal(server.rows.get("server-1").title,"Evening");
});
test("offline withdrawal is saved and a later server permission/account change is not replayed",async()=>{
  const shared=new Map(),server=fixture();server.rows.get("s1").signups=[{id:"account1",name:"account1"}];
  const app=environment(shared,server);await prime(app);server.online=false;
  assert.equal((await app.fetch("/api/shifts/s1/signups/account1",{method:"DELETE"})).status,200);
  assert.deepEqual(await (await app.fetch("/api/shifts/s1/signups")).json(),[]);
  server.user="account2";server.online=true;await app.sync();
  assert.equal(shared.get("account:account1").queue.length,1);
  assert.equal(server.rows.get("s1").signups.length,1);
});
test("stale edits remain blocked for review, rather than overwriting another device",async()=>{
  const shared=new Map(),server=fixture(),app=environment(shared,server);await prime(app);server.online=false;
  assert.equal((await app.fetch("/api/shifts/s1",put({title:"My edit"}))).status,200);
  server.rows.get("s1").updatedAt="v2";server.rows.get("s1").title="Server edit";server.online=true;await app.sync();
  assert.equal(shared.get("account:account1").queue[0].state,"blocked");
  assert.equal(server.rows.get("s1").title,"Server edit");
});

function twoShifts(){
  const server=fixture();
  server.rows.set("s2",{...server.rows.get("s1"),id:"s2",signups:[]});
  return server;
}
test("a conflict isolates its own edits and signups while queued and online writes continue",async()=>{
  const shared=new Map(),server=twoShifts(),app=environment(shared,server);
  await prime(app);server.online=false;
  await app.fetch("/api/shifts/s1",put({title:"First"}));
  await app.fetch("/api/shifts/s1/signups",body({}));
  await app.fetch("/api/shifts/s2",put({title:"Independent"}));
  await app.fetch("/api/shifts/s2",put({title:"Second edit"}));
  server.rows.get("s1").updatedAt="v9";server.online=true;await app.sync();
  assert.equal(server.rows.get("s2").title,"Second edit");
  assert.equal(server.signupPosts,0);
  assert.deepEqual(shared.get("account:account1").queue.map(x=>x.state),["blocked","pending"]);
  const live=await app.fetch("/api/shifts/s2",put({title:"Online"}));
  assert.equal(live.headers.get("X-BetterShift-Offline"),null);
  assert.equal(server.rows.get("s2").title,"Online");
  await app.fetch("/api/shifts/s1",put({title:"Dependent"}));
  await app.sync();
  assert.equal(server.rows.get("s1").title,"Morning");
  assert.equal(shared.get("account:account1").queue.length,3);
});

test("retry checks the reviewed version again and discard keeps other conflicts across restart",async()=>{
  const shared=new Map(),server=twoShifts();
  let app=environment(shared,server);
  await prime(app);server.online=false;
  for(const id of ["s1","s2"]){
    await app.fetch("/api/shifts/"+id,put({title:"Local "+id}));
    server.rows.get(id).updatedAt="v8";
  }
  server.rows.get("s2").title="Updated elsewhere";
  server.online=true;await app.sync();
  app.review();app.click("Retry");
  server.rows.get("s1").updatedAt="v9";
  await app.click("Confirm retry");
  assert.equal(server.edited,0);
  assert.equal(shared.get("account:account1").queue[0].reviewVersion,"v9");
  app.review();app.click("Retry");await app.click("Confirm retry");
  assert.equal(server.rows.get("s1").title,"Local s1");
  assert.equal(server.edited,1);
  server.online=false;
  await app.fetch("/api/shifts/s1/signups",body({}));
  app=environment(shared,server);await app.sync();
  app.review();app.click("Discard");app.click("Cancel");
  assert.equal(shared.get("account:account1").queue.length,2);
  app.click("Discard");await app.click("Confirm discard");
  assert.deepEqual(shared.get("account:account1").queue.map(x=>x.path),["/api/shifts/s1/signups"]);
  assert.equal(server.rows.get("s2").title,"Updated elsewhere");
  assert.equal((await (await app.fetch("/api/shifts/s2")).json()).title,"Updated elsewhere");
  server.online=true;await app.sync();
  assert.equal(server.signupPosts,1);
});
test("rejected create keeps dependents, remaps their IDs and holds later changes to the server ID",async()=>{
  const shared=new Map(),server=fixture(),app=environment(shared,server);
  await prime(app);server.online=false;
  const local=(await (await app.fetch("/api/shifts",body({calendarId:"c1",title:"New"}))).json()).id;
  await app.fetch("/api/shifts/"+local,put({title:"Revised"}));
  await app.fetch("/api/shifts/s1/signups",body({}));
  server.rejectCreate=true;server.online=true;await app.sync();
  assert.equal(server.signupPosts,1);
  app.review();app.click("Discard");await app.click("Confirm discard");
  assert.ok(app.shown("Discard the waiting changes"));
  assert.equal(shared.get("account:account1").queue.length,2);
  server.rejectCreate=false;server.rejectEdit=true;
  app.click("Retry");await app.click("Confirm retry");
  assert.equal(server.created,1);
  assert.equal(shared.get("account:account1").queue[0].state,"blocked");
  await app.fetch("/api/shifts/server-1/signups",body({}));
  await app.sync();
  assert.equal(server.signupPosts,1);
  assert.equal((await (await app.fetch("/api/shifts/server-1")).json()).title,"Revised");
  server.rejectEdit=false;
  app.review();app.click("Retry");await app.click("Confirm retry");
  assert.equal(server.signupPosts,2);
  assert.equal(server.rows.get("server-1").title,"Revised");
  assert.equal(shared.get("account:account1").queue.length,0);
});
test("a failed save retains the conflict and an old review cannot act after a session switch",async()=>{
  const shared=new Map(),server=fixture(),app=environment(shared,server);
  await prime(app);server.online=false;
  await app.fetch("/api/shifts/s1",{method:"DELETE"});
  server.rows.get("s1").updatedAt="v2";
  server.online=true;await app.sync();
  app.review();app.click("Discard");server.failSave=true;
  await app.click("Confirm discard");
  assert.ok(app.shown("Unable to save"));
  server.failSave=false;app.click("Retry");
  const stale=app.action("Confirm retry");
  server.user="account2";await app.sync();
  assert.ok(!app.shown("Review sync conflicts"));
  await stale();
  assert.equal(shared.get("account:account1").queue[0].state,"blocked");
  assert.equal(shared.get("account:account2").queue.length,0);
  assert.ok(server.rows.has("s1"));
});

test("account change during preflight stops the pass before any mutation",async()=>{
  const shared=new Map(),server=twoShifts(),app=environment(shared,server);
  await prime(app);server.online=false;
  await app.fetch("/api/shifts/s1",put({title:"Pending"}));
  await app.fetch("/api/shifts/s2",{method:"DELETE"});
  server.online=true;server.switchOnCheck=true;await app.sync();
  assert.equal(shared.get("active"),"account2");
  assert.deepEqual(shared.get("account:account1").queue.map(x=>x.state),["pending","pending"]);
  assert.equal(server.edited,0);
  assert.ok(server.rows.has("s2"));
  server.switchOnCheck=false;server.user="account1";await app.sync();
  assert.equal(server.rows.get("s1").title,"Pending");
  assert.ok(!server.rows.has("s2"));
});
test("an interrupted create stays blocked after restart without stopping independent edits",async()=>{
  const shared=new Map(),server=fixture();
  let app=environment(shared,server);
  await prime(app);server.online=false;
  const local=(await (await app.fetch("/api/shifts",body({calendarId:"c1",title:"New"}))).json()).id;
  await app.fetch("/api/shifts/"+local,put({title:"Dependent"}));
  await app.fetch("/api/shifts/s1",put({title:"Independent"}));
  shared.get("account:account1").queue[0].state="sending";
  app=environment(shared,server);await app.sync();server.online=true;await app.sync();
  assert.equal(server.rows.get("s1").title,"Independent");
  assert.equal(server.created,0);
  app.review();app.click("Discard",1);await app.click("Confirm discard");
  assert.equal(shared.get("account:account1").queue.length,1);
  app.review();app.click("Discard");await app.click("Confirm discard");
  assert.equal(shared.get("account:account1").queue.length,0);
  assert.equal(server.created,0);
});

test("current and older auth account transitions are blocked while edits are queued",async()=>{
  const shared=new Map(),server=fixture(),app=environment(shared,server);
  await prime(app);server.online=false;
  await app.fetch("/api/shifts/s1",put({title:"Pending"}));
  server.online=true;
  const paths=[
    ["POST","/api/auth/sign-in/social"],["POST","/api/auth/sign-in/oauth2"],
    ["POST","/api/auth/sign-up/email"],["POST","/api/auth/sign-out"],
    ["DELETE","/api/auth/delete-account"],["POST","/api/auth/delete-user"]
  ];
  for(const [method,path] of paths){
    const result=await app.fetch(path,{...body({}),method});
    assert.equal(result.status,409,path);
    assert.ok(!server.requests.some(([m,p])=>m===method&&p===path),path);
  }
  assert.equal(shared.get("account:account1").queue.length,1);
  assert.equal(shared.get("active"),"account1");
});

test("updated server retains authority over auth and external sync responses",async()=>{
  const shared=new Map(),server=fixture(),app=environment(shared,server);
  await prime(app);
  const signin=await app.fetch("/api/auth/sign-in/social",body({provider:"custom-oidc"}));
  assert.equal(signin.status,200);
  assert.equal(signin.headers.get("X-BetterShift-Offline"),null);
  assert.equal((await signin.json()).redirect,true);
  const cases=[
    ["DELETE","/api/auth/delete-account",401],
    ["POST","/api/auth/admin/ban-user",404],
    ["POST","/api/external-syncs/x1/sync",400]
  ];
  for(const [method,path,status] of cases){
    const result=await app.fetch(path,{...body({}),method});
    assert.equal(result.status,status,path);
    assert.equal(result.headers.get("X-BetterShift-Offline"),null);
  }
  assert.equal(shared.get("active"),"account1");
  assert.equal(shared.get("account:account1").queue.length,0);
  assert.equal(shared.get("account:account1").session.session.token,undefined);
});

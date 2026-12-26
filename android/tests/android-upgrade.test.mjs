import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import vm from "node:vm";

const read = path => readFileSync(new URL("../../"+path, import.meta.url), "utf8");
const assets = "android/src/main/assets/";
const java = "android/src/main/java/com/bettershift/offline/";
const messages = {};
for (const lang of ["de","en","es","fr","it","cs"])
  messages[lang] = JSON.parse(read(assets+"messages/"+lang+".json"));

test("all six catalogs include every German key and Android lookup", () => {
  for (const dict of Object.values(messages)) {
    assert.deepEqual(Object.keys(dict).sort(), Object.keys(messages.de).sort());
    for (const value of Object.values(dict)) assert.ok(value.trim());
  }
  for (const path of [java+"MainActivity.java",java+"WebActivity.java",
    "scripts/android-server-ui.tsx","scripts/android-roster-ui.tsx",assets+"bettershift-offline.js"]) {
    for (const [,key] of read(path).matchAll(/\bt\("([^"]+)"\)/g))
      assert.ok(messages.de[key], path+" missing "+key);
  }
});

test("dashboard language follows cookie, page and regional device preferences", () => {
  const document = {cookie:"other=1; NEXT_LOCALE=cs", documentElement:{lang:"it"}};
  const navigator = {languages:["xx","fr-CA"]};
  const window = {};
  vm.runInNewContext(read("scripts/android-i18n.js").replace("__ANDROID_MESSAGES__",()=>JSON.stringify(messages)),
    {document,navigator,window});
  const check = lang => assert.equal(window.__betterShiftText("connection"), messages[lang].connection);
  check("cs");
  document.cookie = "NEXT_LOCALE=xx";
  check("it");
  document.documentElement.lang = "";
  check("fr");
  navigator.languages = [];
  check("en");
});

const recovery = read(java+"PreviousEdits.java");
const sql = key => recovery.match(new RegExp(key+' = "([^"]+)"'))[1];
for (const version of [1,2]) test("read-only v"+version+" recovery excludes cache and retains pending rows", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`PRAGMA user_version=${version};
      CREATE TABLE shifts(id TEXT PRIMARY KEY,calendar_id TEXT,json TEXT,operation TEXT,base_updated TEXT,status TEXT);
      INSERT INTO shifts VALUES ('1','c','{}','','',''), ('2','c','{}','delete','v1','blocked');`);
    if (version === 2) db.exec(`CREATE TABLE signup_outbox(shift_id TEXT,user_id TEXT,desired INTEGER,status TEXT);
      INSERT INTO signup_outbox VALUES('1','u',0,'pending');`);
    db.exec("PRAGMA query_only=ON");
    assert.deepEqual(db.prepare(sql("SHIFTS")).all().map(row=>row.id), ["2"]);
    if (version === 2) assert.equal(db.prepare(sql("SIGNUPS")).get().desired,0);
    assert.equal(db.prepare("SELECT count(*) AS n FROM shifts").get().n,2);
    assert.match(recovery,/SQLiteDatabase\.OPEN_READONLY/);
    assert.match(recovery,/if \(db.getVersion\(\) == 2\) count \+= query/);
  } finally { db.close(); }
});

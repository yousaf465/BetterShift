import fs from "node:fs";
const dir = "android/src/main/assets";
const messages = {};
for (const lang of ["de","en","es","fr","it","cs"]) {
  const dict = JSON.parse(fs.readFileSync(dir+"/messages/"+lang+".json","utf8"));
  if (messages.de && JSON.stringify(Object.keys(dict).sort()) !== JSON.stringify(Object.keys(messages.de).sort()))
    throw Error("Android translation mismatch in "+lang);
  messages[lang] = dict;
}
const source = fs.readFileSync("scripts/android-i18n.js","utf8");
fs.writeFileSync(dir+"/android-i18n.js",source.replace("__ANDROID_MESSAGES__",()=>JSON.stringify(messages)));

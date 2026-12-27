"""Check packaged Android assets against the build workspace."""
import hashlib
import json
import re
from pathlib import Path
import sys
from zipfile import ZipFile

apk = Path(sys.argv[1])
assets = Path("android/src/main/assets")
with ZipFile(apk) as archive:
    broken = archive.testzip()
    if broken:
        sys.exit(f"Corrupt entry {broken}")
    for name in ["bettershift-offline.js", "android-i18n.js", "roster-import.js",
                 "server-connection.html", "server-connection.js", "server-connection.css", "upstream-ui.json",
                 *(f"messages/{lang}.json" for lang in ("de", "en", "fr", "es", "it", "cs"))]:
        content = archive.read("assets/" + name)
        if not content or content != (assets / name).read_bytes():
            sys.exit(f"Missing or stale asset {name}")
    provenance = json.loads(archive.read("assets/upstream-ui.json"))
    pin = re.search(r"^pin=([a-f0-9]{40})$", Path("setup-ui.sh").read_text(), re.M).group(1)
    if provenance.get("repository") != "panteLx/BetterShift" or provenance.get("commit") != pin or not provenance.get("version"):
        sys.exit("Unexpected upstream UI revision")
    print("Upstream UI", provenance["version"], provenance["commit"])
    if not any(n.startswith("assets/mlkit-google-ocr-models/") and n.endswith("/lstm_model.fb")
               and archive.getinfo(n).file_size for n in archive.namelist()):
        sys.exit("Missing offline OCR model")
    if any(n.lower().endswith((".jks", ".keystore", ".p12", ".pem")) for n in archive.namelist()):
        sys.exit("Unexpected key material")
print("SHA-256", hashlib.sha256(apk.read_bytes()).hexdigest())

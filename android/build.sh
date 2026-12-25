#!/usr/bin/env bash
# Build the developer variant without any online Gradle resolution.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME}" "${KOTLIN_HOME:?Set KOTLIN_HOME}"
tools="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p build/deps
zxing=build/deps/core-3.5.3.jar
if [[ ! -f "$zxing" ]]; then
    curl -fsS --proto '=https' --max-time 60 https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar -o "$zxing.tmp"
    mv "$zxing.tmp" "$zxing"
fi
echo "8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82  $zxing" | sha256sum -c -
work=$(mktemp -d /tmp/boiler.XXXXXX)
trap 'rm -rf "$work"' EXIT
export PYTHONDONTWRITEBYTECODE=1
assets="$work/assets"
signer="$tools/apksigner"
if command -v cygpath >/dev/null; then
    CLASSPATH_SEPARATOR=";"
    assets=$(cygpath -w "$assets")
    signer="$signer.bat"
fi
node prepare.js "$assets"
cp ZXING-LICENSE.txt "$work/assets/"
cp "$KOTLIN_HOME/license/"{LICENSE,NOTICE}.txt "$work/assets/"
"$tools/aapt2" compile --dir res -o "$work/res.zip"
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -A "$work/assets" -o "$work/base.apk" "$work/res.zip"
"$KOTLIN_HOME/bin/kotlinc" src/*.kt -jvm-target 1.8 -cp "$platform${CLASSPATH_SEPARATOR:-:}$zxing" -d "$work/app.jar"
java -cp "$tools/lib/d8.jar" com.android.tools.r8.R8 --release --min-api 26 --lib "$platform" \
    --pg-conf rules.pro --output "$work" "$work/app.jar" "$zxing" "$KOTLIN_HOME/lib/kotlin-stdlib.jar"
(cd "$work" && python3 -c 'import zipfile; zipfile.ZipFile("base.apk","a").write("classes.dex")')
"$tools/zipalign" -f -p 4 "$work/base.apk" "$work/unsigned.apk"
if [[ -z "${DOM_KEYSTORE:-}" ]]; then
    cp "$work/unsigned.apk" build/unsigned.apk
    echo "Unsigned APK in android/build/unsigned.apk"
    exit
fi
: "${DOM_STORE_PASS:?Set DOM_STORE_PASS}"
"$signer" sign --ks "$DOM_KEYSTORE" --ks-pass env:DOM_STORE_PASS --v4-signing-enabled false \
    --out build/moy-dom.apk "$work/unsigned.apk"
"$signer" verify --verbose --print-certs build/moy-dom.apk
# Publish this descriptor and the signed APK together in the developer branch.
python3 - <<'PY'
import hashlib, json
from pathlib import Path
import xml.etree.ElementTree as ET
apk = Path("build/moy-dom.apk")
manifest = ET.parse("AndroidManifest.xml").getroot()
prefix = "{http://schemas.android.com/apk/res/android}"
metadata = {"versionCode": int(manifest.attrib[prefix+"versionCode"]),
            "version": manifest.attrib[prefix+"versionName"],
            "sha256": hashlib.sha256(apk.read_bytes()).hexdigest()}
apk.with_name("update.json").write_text(json.dumps(metadata, indent=2)+"\n")
PY

#!/usr/bin/env bash
# Build the developer variant without any online Gradle resolution.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME}" "${KOTLIN_HOME:?Set KOTLIN_HOME}"
tools="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p build
work=$(mktemp -d "$PWD/build/temp.XXXXXX")
trap 'rm -rf "$work"' EXIT
export PYTHONDONTWRITEBYTECODE=1
python3 prepare.py "$work/assets"
cp "$KOTLIN_HOME/license/"{LICENSE,NOTICE}.txt "$work/assets/"
"$tools/aapt2" compile --dir res -o "$work/res.zip"
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -A "$work/assets" -o "$work/base.apk" "$work/res.zip"
"$KOTLIN_HOME/bin/kotlinc" src/*.kt -jvm-target 1.8 -cp "$platform" -d "$work/app.jar"
java -cp "$tools/lib/d8.jar" com.android.tools.r8.R8 --release --min-api 26 --lib "$platform" \
    --pg-conf rules.pro --output "$work" "$work/app.jar" "$KOTLIN_HOME/lib/kotlin-stdlib.jar"
(cd "$work" && zip -q base.apk classes.dex)
"$tools/zipalign" -f -p 4 "$work/base.apk" "$work/unsigned.apk"
if [[ -z "${DOM_KEYSTORE:-}" ]]; then
    cp "$work/unsigned.apk" build/unsigned.apk
    echo "Unsigned APK in android/build/unsigned.apk"
    exit
fi
: "${DOM_STORE_PASS:?Set DOM_STORE_PASS}"
"$tools/apksigner" sign --ks "$DOM_KEYSTORE" --ks-pass env:DOM_STORE_PASS --v4-signing-enabled false \
    --out build/moy-dom.apk "$work/unsigned.apk"
"$tools/apksigner" verify --verbose --print-certs build/moy-dom.apk

#!/bin/sh
# Build a signed APK. Needs: JDK, aapt, dalvik-exchange, zipalign, apksigner, android.jar
# Usage: KEYSTORE=/path/key.jks KEYSTORE_PASS=... sh android/build.sh
set -e
cd "$(dirname "$0")"
JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
: "${KEYSTORE:?set KEYSTORE}" "${KEYSTORE_PASS:?set KEYSTORE_PASS}"
rm -rf build && mkdir -p build/classes build/assets/icons
cp -r ../vendor build/assets/
cp ../index.html ../style.css ../script.js ../map.js ../manifest.webmanifest build/assets/
cp ../icons/*.png build/assets/icons/
javac -source 8 -target 8 -bootclasspath "$JAR" -d build/classes src/io/github/priyanshu8586/skylog/MainActivity.java
dalvik-exchange --dex --output=build/classes.dex build/classes
aapt package -f -M AndroidManifest.xml -S res -A build/assets -I "$JAR" -F build/unsigned.apk
(cd build && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 build/unsigned.apk build/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --out build/SkyLog-1.2.2.apk build/aligned.apk
apksigner verify build/SkyLog-1.2.2.apk
echo "Built android/build/SkyLog-1.2.2.apk"

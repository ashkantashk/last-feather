#!/bin/sh
# Builds last-feather.apk with the Android tools that Ubuntu and Debian ship:
#   sudo apt install android-sdk-platform-23 aapt apksigner zipalign dalvik-exchange default-jdk
# No Android Studio and no Google download needed.
set -e
cd "$(dirname "$0")"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
OUT=build
rm -rf $OUT; mkdir -p $OUT/gen $OUT/classes $OUT/assets
cp -r ../public $OUT/assets/public
# PAGE=https://you.github.io/last-feather/ ./build.sh lets people invited from the app join on that page
[ -z "$PAGE" ] || sed -i "s#^window.LF_ENV = {#&\n  page: '$PAGE',#" $OUT/assets/public/js/env.js

aapt package -f -m -J $OUT/gen -M AndroidManifest.xml -S res -A $OUT/assets -I "$JAR" -F $OUT/app.apk
python3 patch_manifest.py $OUT/app.apk
mkdir -p $OUT/newer
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -bootclasspath "$JAR" -d $OUT/newer $(find newer -name '*.java') # for the compiler only, see there
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -bootclasspath "$OUT/newer:$JAR" -d $OUT/classes $(find src $OUT/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=23 --output=$OUT/classes.dex $OUT/classes
(cd $OUT && zip -q -X app.apk classes.dex)
zipalign -f 4 $OUT/app.apk $OUT/aligned.apk

# Your own signing key, made once. Keep it: updates must be signed with the same one.
KEY=${KEYSTORE:-lastfeather.keystore}
PASS=${KEYPASS:-lastfeather}
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storepass "$PASS" -keypass "$PASS" -alias app -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Last Feather"
apksigner sign --ks "$KEY" --ks-pass "pass:$PASS" --min-sdk-version 23 --out ../last-feather.apk $OUT/aligned.apk
rm -f ../last-feather.apk.idsig
echo "Built $(cd .. && pwd)/last-feather.apk"

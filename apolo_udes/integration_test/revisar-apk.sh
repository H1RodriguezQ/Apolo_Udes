#!/usr/bin/env bash
# Revisa la APK ya compilada: solo los permisos esperados, sin modo de
# depuración, sin copias en la nube y sin tráfico sin cifrar.
set -euo pipefail
APK=$1
AAPT=$(ls "${ANDROID_HOME:?}"/build-tools/*/aapt2 | sort -V | tail -1)
PERMISOS=$("$AAPT" dump permissions "$APK" | sed -n "s/^uses-permission: name='\([^']*\)'.*/\1/p" | sort -u)
MANIFIESTO=$("$AAPT" dump xmltree --file AndroidManifest.xml "$APK")
mal=0
revisar() { if eval "$2"; then echo "OK    $1"; else echo "FALLA $1"; mal=1; fi; }

echo "$PERMISOS" | sed 's/^/      /'
for p in INTERNET CAMERA; do
  revisar "tiene $p" 'grep -qx "android.permission.$p" <<<"$PERMISOS"'
done
revisar "no pide ubicación, contactos, archivos, micrófono ni teléfono" \
  '! grep -Eq "LOCATION|CONTACTS|EXTERNAL_STORAGE|READ_MEDIA|RECORD_AUDIO|PHONE|SMS" <<<"$PERMISOS"'
revisar "sin copias en la nube" 'grep -q "allowBackup.*=false" <<<"$MANIFIESTO"'
revisar "sin modo de depuración" '! grep -q "debuggable.*=true" <<<"$MANIFIESTO"'
revisar "sin tráfico sin cifrar" '! grep -q "usesCleartextTraffic.*=true" <<<"$MANIFIESTO"'
exit $mal

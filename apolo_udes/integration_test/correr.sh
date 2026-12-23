#!/usr/bin/env bash
# Prueba de la entrada en un Android conectado (adb devices), con los
# emuladores de Firebase ya abiertos. La llama `npm run test:android`.
set -euo pipefail
cd "$(dirname "$0")/.."
node ../admin-scripts/sembrar-emulador.js
adb shell svc power stayon true
# Un equipo recién creado no tiene PIN; si quedó uno de antes, se quita.
adb shell locksettings clear --old 1234 >/dev/null 2>&1 || true
node integration_test/acompanante.cjs &
ACOMPANANTE=$!
limpiar() {
  kill "$ACOMPANANTE" 2>/dev/null || true
  adb shell cmd connectivity airplane-mode disable || true
  adb shell locksettings clear --old 1234 || true
}
trap limpiar EXIT
flutter test integration_test/sin_internet_test.dart --dart-define=EMULADOR=true -d "$(adb devices | awk 'NR>1 && $2=="device" {print $1; exit}')"

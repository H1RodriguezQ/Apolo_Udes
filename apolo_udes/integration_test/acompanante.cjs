// Corre en el computador mientras la prueba corre en el Android. Hace lo que
// pide la prueba (marcas "APOLO_PRUEBA ..." en el registro del equipo) y se
// comporta como la tablet de la Entrada 2. Solo trabaja con los emuladores.
const { spawn, execFileSync } = require("child_process");
const path = require("path");
const readline = require("readline");
const { createRequire } = require("module");

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error("[X] Solo funciona con el emulador de Firestore.");
  process.exit(1);
}
const desdeScripts = createRequire(path.join(__dirname, "..", "..", "admin-scripts", "comun.js"));
const { initializeApp } = desdeScripts("firebase-admin/app");
const { getFirestore, FieldValue } = desdeScripts("firebase-admin/firestore");
initializeApp({ projectId: "apolo-udes" });

const APP = "com.example.apolo_udes";
const adb = (...a) => execFileSync("adb", ["shell", ...a], { encoding: "utf8" }).trim();
const avisar = () => getFirestore().doc("presencia/Entrada 2").set({
  tablet: "tablet-dos", operadorId: "prueba", activa: true, hora: FieldValue.serverTimestamp(),
});

let latido = setInterval(avisar, 10000);
avisar();
const acciones = {
  "poner-pin": () => adb("locksettings", "set-pin", "1234"),
  "quitar-internet": () => adb("cmd", "connectivity", "airplane-mode", "enable"),
  "devolver-internet": () => adb("cmd", "connectivity", "airplane-mode", "disable"),
  "callar-entrada-2": () => { clearInterval(latido); return "la Entrada 2 ya no avisa"; },
};

execFileSync("adb", ["logcat", "-c"]);
const registro = spawn("adb", ["logcat", "-v", "raw", "-s", "flutter"]);
readline.createInterface({ input: registro.stdout }).on("line", (linea) => {
  const marca = /APOLO_PRUEBA (.*)/.exec(linea);
  if (!marca) return;
  console.log("[prueba] " + marca[1]);
  const accion = acciones[marca[1].trim()];
  if (accion) try { console.log("[equipo] " + (accion() || "hecho")); } catch (e) { console.error("[equipo] FALLA " + e.message); }
});
process.on("exit", () => registro.kill());
console.log("[equipo] listo (" + APP + ")");

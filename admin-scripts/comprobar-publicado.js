// ============================================================================
// Revisa desde afuera lo que está publicado, como lo vería cualquiera. No usa
// credenciales ni escribe nada. Correrlo después de cada publicación:
//
//   node comprobar-publicado.js            -> compara con la versión del repositorio
// ============================================================================
const fs = require("fs");
const path = require("path");

const SITIO = process.env.APOLO_SITIO || "https://apolo-udes.web.app";
const FIRESTORE = process.env.APOLO_FIRESTORE || "https://firestore.googleapis.com";
const BASE = FIRESTORE + "/v1/projects/apolo-udes/databases/(default)/documents/";
const { COLECCIONES } = require("./comun");

const version = /^version:\s*(\S+)/m.exec(
  fs.readFileSync(path.join(__dirname, "..", "apolo_udes", "pubspec.yaml"), "utf8"))[1];

let mal = 0;
function anotar(ok, texto, detalle) {
  if (!ok) mal++;
  console.log((ok ? "  [OK] " : "  [X]  ") + texto + (ok || !detalle ? "" : "\n         " + detalle));
}
async function revisar(texto, fn) {
  try {
    const detalle = await fn();
    anotar(!detalle, texto, detalle);
  } catch (e) {
    anotar(false, texto, "no se pudo comprobar: " + (e.cause ? e.cause.message : e.message));
  }
}
const pedir = (url) => fetch(url, { signal: AbortSignal.timeout(20000) });

async function main() {
  console.log("\n  " + SITIO + "\n");
  await revisar("La versión publicada es la " + version, async () => {
    const v = await (await pedir(SITIO + "/version.json")).json();
    const hay = v.version + "+" + v.build_number;
    return hay === version ? "" : "publicada: " + hay;
  });
  for (const [ruta, texto] of [["/invitados.html", "registro"], ["/mi-qr.html", "invitación"], ["/privacidad.html", "privacidad"], ["/", "app"]]) {
    await revisar("Página de " + texto + ": abre y trae sus defensas", async () => {
      const r = await pedir(SITIO + ruta);
      if (r.status !== 200) return "responde " + r.status;
      return ["content-security-policy", "x-frame-options", "x-content-type-options"]
        .filter((h) => !r.headers.get(h)).map((h) => "falta " + h).join(", ");
    });
  }
  await revisar("El aviso de privacidad es la página real", async () =>
    (await (await pedir(SITIO + "/privacidad.html")).text()).includes("habeasdata@udes.edu.co") ? "" : "no trae el canal de habeas data");
  await revisar("Nadie sin sesión puede listar datos", async () => {
    const abiertas = [];
    for (const c of COLECCIONES) {
      const r = await pedir(BASE + c + "?pageSize=1&mask.fieldPaths=__name__");
      if (r.status !== 401 && r.status !== 403) abiertas.push(c + " (" + r.status + ")");
    }
    return abiertas.length ? "responden: " + abiertas.join(", ") : "";
  });
  await revisar("App Check está aplicado en Firestore", async () => {
    // Este documento es público: si se deja leer sin el token de App Check, el control no está aplicado.
    const r = await pedir(BASE + "configuracion/evento?mask.fieldPaths=numeroCeremonia");
    return r.status === 200 ? "Firestore respondió a un programa sin App Check. Falta pulsar Aplicar en la consola." : "";
  });
  console.log("\n  " + (mal ? mal + " por corregir." : "Todo en orden.") + "\n");
  process.exitCode = mal ? 1 : 0;
}

main();

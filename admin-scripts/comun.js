// ============================================================================
// Lo que comparten respaldo.js, restaurar.js, fin-ceremonia.js y
// datos-persona.js: la conexión, la lista de colecciones y cómo se guardan los
// valores en el JSON.
// ============================================================================
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const fs = require("fs");
const path = require("path");

const CARPETA_CLAVES = process.env.APOLO_CLAVES || path.join("C:", "Apolo-Udes", "claves");
const CARPETA_RESPALDOS = path.join(CARPETA_CLAVES, "respaldos");

// Todas las colecciones de Apolo. Si se crea una nueva en firestore.rules va
// aquí también: la prueba respaldo.test.js compara las dos listas.
const COLECCIONES = [
  "graduandos", "graduandos_publico", "invitados", "invitados_documentos", "cupos", "directivos",
  "usuarios", "configuracion", "validaciones", "usos", "auditoria", "solicitudes_correo",
  "historico_ceremonias", "presencia",
];

// Entrada que le toca a cada familia cuando falla el internet. Es la misma cuenta
// de lib/data/services/puertas_service.dart: las dos pruebas usan los mismos ejemplos.
const ENTRADAS = ["Entrada 1", "Entrada 2"];
function entradaDe(grupo) {
  let h = 7;
  for (let i = 0; i < grupo.length; i++) h = (h * 31 + grupo.charCodeAt(i)) % 1000003;
  return ENTRADAS[h % ENTRADAS.length];
}

function opcion(nombre) {
  const i = process.argv.indexOf("--" + nombre);
  return i > -1 ? process.argv[i + 1] : undefined;
}
const bandera = (nombre) => process.argv.includes("--" + nombre);

function salirConError(mensaje) {
  console.error("\n[X] " + mensaje + "\n");
  process.exit(1);
}

// Con FIRESTORE_EMULATOR_HOST trabaja en el emulador y no pide credencial.
function conectar() {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    const proyecto = process.env.GCLOUD_PROJECT || "demo-apolo";
    initializeApp({ projectId: proyecto });
    console.log("\n  Base: EMULADOR (" + proyecto + ")");
    return { db: getFirestore(), proyecto };
  }
  const ruta = opcion("credencial") || path.join(CARPETA_CLAVES, "serviceAccount.json");
  let cuenta;
  try {
    cuenta = JSON.parse(fs.readFileSync(ruta, "utf8"));
  } catch (e) {
    salirConError("No se encontro la credencial en:\n    " + ruta);
  }
  initializeApp({ credential: cert(cuenta) });
  console.log("\n  Base: PRODUCCION (" + cuenta.project_id + ")");
  return { db: getFirestore(), proyecto: cuenta.project_id };
}

// Las fechas de Firestore se guardan como texto ISO para que el JSON se lea, y
// aparte los nanosegundos, para que al restaurar queden idénticas.
function aJson(valor) {
  if (valor instanceof Timestamp) return { _fecha: valor.toDate().toISOString(), _nanos: valor.nanoseconds };
  if (Array.isArray(valor)) return valor.map(aJson);
  if (valor && typeof valor === "object") {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, aJson(v)]));
  }
  return valor;
}

// Lo contrario de aJson. Los respaldos viejos no traen _nanos.
function deJson(valor) {
  if (Array.isArray(valor)) return valor.map(deJson);
  if (valor && typeof valor === "object") {
    if (typeof valor._fecha === "string") {
      const ms = Date.parse(valor._fecha);
      if (Number.isNaN(ms)) throw new Error("fecha ilegible en el respaldo: " + valor._fecha);
      return valor._nanos === undefined
        ? Timestamp.fromMillis(ms)
        : new Timestamp(Math.floor(ms / 1000), valor._nanos);
    }
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, deJson(v)]));
  }
  return valor;
}

// Texto que no depende del orden de los campos, para comparar documentos.
function huella(valor) {
  if (Array.isArray(valor)) return "[" + valor.map(huella).join(",") + "]";
  if (valor && typeof valor === "object") {
    return "{" + Object.keys(valor).sort().map((k) => JSON.stringify(k) + ":" + huella(valor[k])).join(",") + "}";
  }
  return JSON.stringify(valor);
}

async function guardarRespaldo(db, proyecto) {
  const respaldo = { creado: new Date().toISOString(), proyecto, colecciones: {} };
  let total = 0;
  for (const c of COLECCIONES) {
    const snap = await db.collection(c).get();
    respaldo.colecciones[c] = Object.fromEntries(snap.docs.map((d) => [d.id, aJson(d.data())]));
    total += snap.size;
    console.log("  " + c.padEnd(22) + snap.size + " documentos");
  }
  // Una colección que no está en la lista se quedaría por fuera sin avisar.
  const fuera = (await db.listCollections()).map((c) => c.id).filter((c) => !COLECCIONES.includes(c));
  if (fuera.length) console.warn("\n  [!] Estas colecciones NO se respaldan: " + fuera.join(", "));

  fs.mkdirSync(CARPETA_RESPALDOS, { recursive: true });
  const archivo = path.join(CARPETA_RESPALDOS, "respaldo-" + respaldo.creado.slice(0, 19).replace(/[:T]/g, "-") + ".json");
  fs.writeFileSync(archivo, JSON.stringify(respaldo, null, 2), { mode: 0o600 });
  // Se vuelve a leer: un respaldo que no se puede abrir no sirve.
  const leido = JSON.parse(fs.readFileSync(archivo, "utf8"));
  const contados = Object.values(leido.colecciones).reduce((n, c) => n + Object.keys(c).length, 0);
  if (contados !== total) throw new Error("el archivo quedo incompleto (" + contados + " de " + total + ")");
  console.log("\n  [OK] " + total + " documentos guardados en\n       " + archivo + "\n");
  return archivo;
}

// Firestore acepta hasta 500 escrituras por lote.
async function porLotes(db, lista, accion) {
  for (let i = 0; i < lista.length; i += 400) {
    const lote = db.batch();
    lista.slice(i, i + 400).forEach((x) => accion(lote, x));
    await lote.commit();
  }
}

module.exports = {
  CARPETA_RESPALDOS, COLECCIONES, opcion, bandera, salirConError, conectar, aJson, deJson, huella,
  guardarRespaldo, porLotes, entradaDe,
};

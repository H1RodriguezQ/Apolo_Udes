// ============================================================================
// Vuelve a poner en la base los datos de un respaldo de respaldo.js.
//
// Por defecto SOLO MUESTRA lo que haría. Nunca borra documentos.
//
//   node restaurar.js C:\Apolo-Udes\claves\respaldos\respaldo-....json
//       -> muestra cuántos documentos faltan y cuántos cambiaron
//   node restaurar.js <archivo> --aplicar
//       -> crea los que FALTAN; los que cambiaron los deja como están
//   node restaurar.js <archivo> --aplicar --sobrescribir
//       -> además devuelve los que cambiaron a como estaban en el respaldo
//          (se pierde lo que se haya hecho después: confirmaciones, etc.)
//   --solo graduandos,invitados   -> solo esas colecciones
//   --credencial C:\ruta\serviceAccount.json
//
// Las cuentas (correo y contraseña de los usuarios) están en Firebase
// Authentication, no aquí: el respaldo solo trae su perfil y su rol.
// ============================================================================
const fs = require("fs");
const { COLECCIONES, opcion, bandera, conectar, aJson, deJson, huella, porLotes, salirConError } = require("./comun");

async function main() {
  const archivo = process.argv[2];
  if (!archivo || archivo.startsWith("--")) salirConError("Falta el archivo: node restaurar.js <respaldo.json> [--aplicar]");
  let respaldo;
  try {
    respaldo = JSON.parse(fs.readFileSync(archivo, "utf8"));
  } catch (e) {
    salirConError("No se pudo leer el respaldo: " + e.message);
  }
  if (!respaldo.colecciones) salirConError("Ese archivo no es un respaldo de Apolo.");
  const solo = opcion("solo") ? opcion("solo").split(",") : Object.keys(respaldo.colecciones);
  const raras = solo.filter((c) => !COLECCIONES.includes(c) || !respaldo.colecciones[c]);
  if (raras.length) salirConError("Estas colecciones no estan en el respaldo o no son de Apolo: " + raras.join(", "));

  const { db, proyecto } = conectar();
  if (respaldo.proyecto !== proyecto && !bandera("otro-proyecto")) {
    salirConError("El respaldo es de '" + respaldo.proyecto + "' y la base es '" + proyecto +
      "'. Si es a proposito, repite con --otro-proyecto.");
  }
  const aplicar = bandera("aplicar");
  const sobrescribir = bandera("sobrescribir");
  console.log("  Respaldo del " + respaldo.creado);
  console.log(aplicar ? "  Modo: APLICAR\n" : "  Modo: SIMULACION (usa --aplicar para escribir)\n");

  const escribir = [];
  let cambiados = 0;
  for (const c of solo) {
    const actuales = new Map((await db.collection(c).get()).docs.map((d) => [d.id, huella(aJson(d.data()))]));
    let faltan = 0, distintos = 0;
    for (const [id, datos] of Object.entries(respaldo.colecciones[c])) {
      const ref = db.collection(c).doc(id);
      const valores = deJson(datos);
      if (!actuales.has(id)) {
        faltan++;
        escribir.push({ ref, valores });
      } else if (actuales.get(id) !== huella(aJson(valores))) {
        distintos++;
        if (sobrescribir) escribir.push({ ref, valores });
      }
    }
    cambiados += distintos;
    console.log("  " + c.padEnd(22) + "faltan " + String(faltan).padStart(4) + " | cambiaron " + String(distintos).padStart(4));
  }
  if (cambiados && !sobrescribir) {
    console.log("\n  Los " + cambiados + " que cambiaron se dejan como estan (usa --sobrescribir para devolverlos).");
  }
  if (!aplicar) {
    console.log("\n  Se escribirian " + escribir.length + " documentos. No se escribio nada.\n");
    return;
  }
  await porLotes(db, escribir, (lote, x) => lote.set(x.ref, x.valores));
  console.log("\n  [OK] " + escribir.length + " documentos restaurados.\n");
}

main().then(() => process.exit(0), (e) => salirConError("Error: " + e.message));

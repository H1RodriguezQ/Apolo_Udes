// ============================================================================
// Borra los datos personales cuando termina la ceremonia.
//
// Es lo que promete el aviso de privacidad (web/privacidad.html): a más tardar
// 30 días después de la ceremonia se borran graduandos, invitados y directivos.
// Se conservan usuarios, configuracion, auditoria e historico_ceremonias (el
// histórico solo tiene cifras).
//
// Por defecto SOLO MUESTRA lo que haría:
//   node fin-ceremonia.js
//   node fin-ceremonia.js --aplicar
//       -> hace un respaldo, comprueba que se pueda leer y borra
//   node fin-ceremonia.js --aplicar --borrar-respaldos
//       -> además borra los respaldos de más de 30 días (también tienen datos)
//   --sin-historico   -> no exige que la ceremonia esté guardada en Histórico
//
// Con --aplicar se detiene si la ceremonia todavía no ha pasado o si no está
// guardada en el Histórico de la app.
// ============================================================================
const fs = require("fs");
const path = require("path");
const { CARPETA_RESPALDOS, bandera, conectar, guardarRespaldo, porLotes, salirConError } = require("./comun");

const SE_BORRAN = [
  "graduandos", "graduandos_publico", "invitados", "invitados_documentos", "cupos", "directivos",
  "validaciones", "usos", "solicitudes_correo", "presencia",
];
const DIA = 24 * 3600 * 1000;

function respaldosViejos() {
  if (!fs.existsSync(CARPETA_RESPALDOS)) return [];
  return fs.readdirSync(CARPETA_RESPALDOS)
    .filter((f) => /^respaldo-.*\.json$/.test(f))
    .map((f) => path.join(CARPETA_RESPALDOS, f))
    .filter((f) => Date.now() - fs.statSync(f).mtimeMs > 30 * DIA);
}

async function main() {
  const { db, proyecto } = conectar();
  const aplicar = bandera("aplicar");
  console.log(aplicar ? "  Modo: APLICAR (borra)\n" : "  Modo: SIMULACION (usa --aplicar para borrar)\n");

  const evento = (await db.doc("configuracion/evento").get()).data() || {};
  const fecha = evento.fechaCeremonia && evento.fechaCeremonia.toMillis ? evento.fechaCeremonia.toMillis() : null;
  const numero = Number(evento.numeroCeremonia) || 0;
  // Mismo ID que CeremoniaHistorica.idPara en la app: fecha de Colombia (UTC-5).
  const id = fecha && numero ? new Date(fecha - 5 * 3600 * 1000).toISOString().slice(0, 10) + "_n" + numero : null;
  const guardada = id ? (await db.doc("historico_ceremonias/" + id).get()).exists : false;
  const dias = fecha ? Math.floor((Date.now() - fecha) / DIA) : null;
  console.log("  Ceremonia en Ajustes: " + (id || "sin fecha o sin numero") + (dias === null ? "" : dias < 0 ? " (todavia no pasa)" : " (hace " + dias + " dias)"));
  console.log("  Guardada en el Historico: " + (guardada ? "si" : "NO") + "\n");

  const borrar = [];
  for (const c of SE_BORRAN) {
    const refs = await db.collection(c).listDocuments();
    borrar.push(...refs);
    console.log("  " + c.padEnd(22) + refs.length + " documentos");
  }
  const viejos = respaldosViejos();
  if (viejos.length) console.log("\n  Respaldos de mas de 30 dias en este computador: " + viejos.length);

  if (!aplicar) {
    console.log("\n  Se borrarian " + borrar.length + " documentos. No se borro nada.\n");
    return;
  }
  // Borrar antes de tiempo dejaría a todos los invitados sin poder entrar.
  if (fecha && Date.now() < fecha + DIA) {
    salirConError("DETENIDO: la ceremonia de Ajustes no ha pasado. Se puede borrar desde el dia siguiente.");
  }
  if (!guardada && !bandera("sin-historico")) {
    salirConError("DETENIDO: guarda primero la ceremonia en la app (Historico > \"Guardar ceremonia actual\"). " +
      "Si de verdad no hace falta, repite con --sin-historico.");
  }
  console.log("\n  Respaldo antes de borrar:");
  await guardarRespaldo(db, proyecto);
  await porLotes(db, borrar, (lote, ref) => lote.delete(ref));
  console.log("  [OK] " + borrar.length + " documentos borrados.");
  if (bandera("borrar-respaldos")) {
    viejos.forEach((f) => fs.unlinkSync(f));
    console.log("  [OK] " + viejos.length + " respaldos viejos borrados.");
  }
  console.log("\n  Falta a mano: el respaldo de hoy, el Excel de graduandos, la lista de entrada y los correos enviados tambien\n" +
    "  tienen datos personales. Borralos cuando ya no hagan falta (maximo 30 dias despues).\n");
}

main().then(() => process.exit(0), (e) => salirConError("Error: " + e.message));

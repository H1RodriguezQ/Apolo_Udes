// ============================================================================
// Atiende las solicitudes de datos personales (Ley 1581 de 2012): muestra o
// borra todo lo que Apolo tiene de una cédula. Plazos: 10 días hábiles para
// una consulta y 15 para un reclamo.
//
//   node datos-persona.js --documento 1098765432
//       -> muestra los datos, con la prueba de la autorización
//   node datos-persona.js --documento 1098765432 --aplicar
//       -> borra lo suyo como INVITADO y libera su cupo
//
//   node datos-persona.js --solicitudes [--aplicar]
//       -> quienes tocaron "No autorizo: borren mis datos" en su invitación;
//          con --aplicar los borra a todos
//
// Si la persona es graduando, no se borra desde aquí: hay que hacerlo en la
// app (Graduandos > Eliminar), porque arrastra a sus invitados.
// La bitácora no se puede modificar: si la nombra, se avisa.
// ============================================================================
const { opcion, bandera, conectar, aJson, salirConError } = require("./comun");

async function borrarInvitado(db, invitado) {
  const { graduandoId, documento } = invitado.data();
  await db.runTransaction(async (tx) => {
    const cupos = await tx.get(db.collection("cupos").where("graduandoId", "==", graduandoId));
    const publico = db.doc("graduandos_publico/" + graduandoId);
    const hayPublico = (await tx.get(publico)).exists;
    // Los cupos se renumeran sin huecos (1, 2, 3): la página pública pide
    // siempre el siguiente al contador y un hueco la dejaría trabada.
    const quedan = cupos.docs.map((d) => d.data()).filter((c) => c.invitadoId !== invitado.id)
      .sort((a, b) => a.numero - b.numero);
    cupos.docs.forEach((d) => { if (d.data().numero > quedan.length) tx.delete(d.ref); });
    quedan.forEach((c, i) => {
      if (c.numero === i + 1) return;
      tx.set(db.doc("cupos/" + graduandoId + "_" + (i + 1)), { ...c, numero: i + 1 });
      tx.update(db.doc("invitados/" + c.invitadoId), { cupo: i + 1 });
    });
    if (hayPublico) tx.update(publico, { cuposUsados: quedan.length });
    tx.delete(db.doc("invitados_documentos/" + graduandoId + "_" + documento));
    tx.delete(invitado.ref);
  });
}

// Los que pidieron el borrado desde su invitación (web/js/autorizacion.js).
async function atenderSolicitudes() {
  const { db } = conectar();
  const pedidos = (await db.collection("invitados").where("solicitaBorrado", "==", true).get()).docs;
  for (const d of pedidos) {
    const { fechaConfirmacion: f } = d.data();
    console.log("  " + d.id + "  pedido el " + (f ? f.toDate().toISOString().slice(0, 10) : "?"));
  }
  if (!bandera("aplicar")) {
    console.log("\n  " + pedidos.length + " solicitudes de borrado. No se borro nada (usa --aplicar).\n");
    return;
  }
  for (const d of pedidos) await borrarInvitado(db, d);
  console.log("\n  [OK] Borrados: " + pedidos.length + "\n");
}

async function main() {
  if (bandera("solicitudes")) return atenderSolicitudes();
  const documento = opcion("documento");
  if (!documento || !/^[1-9A-Za-z][A-Za-z0-9]{5,14}$/.test(documento)) salirConError("Uso: node datos-persona.js --documento <cedula o documento> [--aplicar]");
  const { db } = conectar();
  const aplicar = bandera("aplicar");
  console.log(aplicar ? "  Modo: APLICAR (borra)\n" : "  Modo: CONSULTA (usa --aplicar para borrar)\n");

  const invitados = (await db.collection("invitados").where("documento", "==", documento).get()).docs;
  const graduandos = (await db.collection("graduandos").where("documento", "==", documento).get()).docs;
  const nombres = new Set();
  for (const d of [...graduandos, ...invitados]) {
    console.log("  " + d.ref.path + "\n" + JSON.stringify(aJson(d.data()), null, 2).replace(/^/gm, "    ") + "\n");
    const x = d.data();
    const nombre = x.nombreInvitado || x.nombreCompleto || [x.nombres, x.apellidos].filter(Boolean).join(" ");
    if (nombre) nombres.add(nombre.trim().toLowerCase());
  }
  if (!invitados.length && !graduandos.length) {
    console.log("  Apolo no tiene datos de esa cedula.\n");
    return;
  }

  // Lecturas en la entrada (con nombre) y menciones en la bitácora.
  const codigos = invitados.map((d) => d.data().codigoQr).filter(Boolean);
  const lecturas = (await db.collection("validaciones").get()).docs.filter((d) => codigos.includes(d.data().codigo));
  const menciones = (await db.collection("auditoria").get()).docs.filter((d) => {
    const t = JSON.stringify(d.data()).toLowerCase();
    return t.includes(documento) || [...nombres].some((n) => t.includes(n));
  });
  console.log("  Lecturas en la entrada: " + lecturas.length + " | menciones en la bitacora: " + menciones.length + "\n");

  if (!aplicar) {
    console.log("  No se borro nada.\n");
    return;
  }
  for (const i of invitados) await borrarInvitado(db, i);
  for (const l of lecturas) await l.ref.delete();
  for (const c of codigos) await db.doc("usos/" + c).delete();
  console.log("  [OK] Borrado como invitado: " + invitados.length + " registros y " + lecturas.length + " lecturas.");
  if (graduandos.length) console.log("  [!] Tambien es graduando: eliminalo en la app (Graduandos > Eliminar).");
  if (menciones.length) console.log("  [!] La bitacora lo menciona " + menciones.length + " veces y no se modifica.");
  console.log("");
}

main().then(() => process.exit(0), (e) => salirConError("Error: " + e.message));

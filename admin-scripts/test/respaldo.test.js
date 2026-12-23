// Prueba los scripts tal como los corre una persona, contra el emulador:
//   npx firebase emulators:exec --only firestore --project demo-apolo "node --test admin-scripts/test/"
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error("[X] Falta FIRESTORE_EMULATOR_HOST: estas pruebas son solo para el emulador.");
  process.exit(1);
}
const claves = fs.mkdtempSync(path.join(os.tmpdir(), "apolo-"));
process.env.APOLO_CLAVES = claves;
process.env.GCLOUD_PROJECT = "demo-admin";
const { conectar, COLECCIONES, aJson, porLotes } = require("../comun");
const { Timestamp } = require("firebase-admin/firestore");
const { db } = conectar();
const DIA = 24 * 3600 * 1000;

function correr(script, ...args) {
  const r = spawnSync(process.execPath, [path.join(__dirname, "..", script), ...args], { encoding: "utf8", env: process.env });
  return { codigo: r.status, salida: r.stdout + r.stderr };
}
const respaldos = () => path.join(claves, "respaldos");
const ultimo = () => path.join(respaldos(), fs.readdirSync(respaldos()).filter((f) => /^respaldo-2/.test(f)).sort().at(-1));

async function todo() {
  const r = {};
  for (const c of COLECCIONES) for (const d of (await db.collection(c).get()).docs) r[c + "/" + d.id] = aJson(d.data());
  return r;
}
async function vaciar() {
  for (const c of await db.listCollections()) await porLotes(db, await c.listDocuments(), (l, ref) => l.delete(ref));
}
async function sembrar({ hace = 2, historico = true } = {}) {
  await vaciar();
  const fecha = Date.now() - hace * DIA;
  const id = new Date(fecha - 5 * 3600 * 1000).toISOString().slice(0, 10) + "_n2";
  const ts = new Timestamp(1766400000, 123456000); // con microsegundos
  const docs = {
    "graduandos/g1": { nombres: "Ana", apellidos: "Ruiz", documento: "1098765432", creado: ts },
    "graduandos_publico/g1": { nombreCompleto: "Ana Ruiz", cuposUsados: 3 },
    "directivos/d1": { nombre: "Dir", datos: { lista: [ts, 1.5, null, true] } },
    "usuarios/u1": { rol: "admin" },
    "configuracion/evento": { fechaCeremonia: Timestamp.fromMillis(fecha), numeroCeremonia: 2 },
    "validaciones/v2": { codigo: "INV-2", nombre: "Luz Mar" }, "validaciones/v3": { codigo: "INV-3", nombre: "Otra" },
    "usos/INV-2": { codigo: "INV-2" }, "usos/INV-3": { codigo: "INV-3" },
    "auditoria/a1": { accion: "Anuló a Luz Mar" }, "auditoria/a2": { accion: "Entró" },
    "solicitudes_correo/s1": { tipo: "campana" },
  };
  for (let k = 1; k <= 3; k++) {
    docs["invitados/i" + k] = { graduandoId: "g1", documento: "109876540" + k, nombreInvitado: ["", "Pepe", "Luz Mar", "Otra"][k], cupo: k, codigoQr: "INV-" + k, autorizacionVersion: "2026-12" };
    docs["cupos/g1_" + k] = { graduandoId: "g1", invitadoId: "i" + k, numero: k };
    docs["invitados_documentos/g1_109876540" + k] = { graduandoId: "g1", invitadoId: "i" + k };
  }
  if (historico) docs["historico_ceremonias/" + id] = { numero: 2, asistentes: 10 };
  for (const [r, v] of Object.entries(docs)) await db.doc(r).set(v);
}

test("la lista de colecciones es la misma de firestore.rules", () => {
  const reglas = fs.readFileSync(path.join(__dirname, "../../apolo_udes/firestore.rules"), "utf8");
  const enReglas = [...reglas.matchAll(/^    match \/([a-z_]+)\/\{/gm)].map((m) => m[1]);
  assert.deepEqual([...COLECCIONES].sort(), enReglas.sort());
});

test("respaldar, perder todo y restaurar deja la base idéntica", async () => {
  await sembrar();
  // Más de un lote de 400.
  await porLotes(db, Array.from({ length: 950 }, (_, i) => i), (l, i) => l.set(db.doc("auditoria/m" + i), { n: i }));
  const antes = await todo();
  const r = correr("respaldo.js");
  assert.equal(r.codigo, 0, r.salida);
  await vaciar();

  const sim = correr("restaurar.js", ultimo());
  assert.match(sim.salida, /No se escribio nada/);
  assert.deepEqual(await todo(), {}, "la simulación no escribe");

  const ap = correr("restaurar.js", ultimo(), "--aplicar");
  assert.equal(ap.codigo, 0, ap.salida);
  assert.deepEqual(await todo(), antes);
  assert.match(correr("restaurar.js", ultimo()).salida, /Se escribirian 0 documentos/);
});

test("restaurar no pisa lo nuevo, salvo con --sobrescribir", async () => {
  await sembrar();
  correr("respaldo.js");
  await db.doc("invitados/i1").update({ confirmacion: "confirmado" });
  await db.doc("invitados/i2").delete();
  await db.doc("invitados/nuevo").set({ a: 1 });
  correr("restaurar.js", ultimo(), "--aplicar");
  assert.equal((await db.doc("invitados/i1").get()).data().confirmacion, "confirmado");
  assert.ok((await db.doc("invitados/i2").get()).exists);
  correr("restaurar.js", ultimo(), "--aplicar", "--sobrescribir");
  assert.equal((await db.doc("invitados/i1").get()).data().confirmacion, undefined);
  assert.ok((await db.doc("invitados/nuevo").get()).exists, "nunca borra");
});

test("restaurar rechaza archivos de otro proyecto, dañados o ajenos", async () => {
  await sembrar();
  correr("respaldo.js");
  const r = JSON.parse(fs.readFileSync(ultimo(), "utf8"));
  const con = (nombre, texto) => { const f = path.join(claves, nombre); fs.writeFileSync(f, texto); return f; };
  const otro = con("otro.json", JSON.stringify({ ...r, proyecto: "otro" }));
  for (const f of [otro, con("roto.json", '{"colecc'), con("ajeno.json", "{}"), con("nohay.json", JSON.stringify({ ...r, colecciones: { x: {} } }))]) {
    assert.equal(correr("restaurar.js", f, "--aplicar").codigo, 1, f);
  }
  assert.equal(correr("restaurar.js").codigo, 1);
  // Los respaldos hechos con la versión anterior (sin nanosegundos) sirven.
  await db.doc("graduandos/g1").delete();
  const viejo = con("viejo.json", JSON.stringify(r, (k, v) => (k === "_nanos" ? undefined : v)));
  assert.equal(correr("restaurar.js", viejo, "--aplicar", "--solo", "graduandos").codigo, 0);
  assert.equal((await db.doc("graduandos/g1").get()).data().creado.seconds, 1766400000);
});

test("fin de ceremonia: simula, exige histórico y no borra antes de tiempo", async () => {
  await sembrar({ historico: false });
  const antes = await todo();
  assert.match(correr("fin-ceremonia.js").salida, /No se borro nada/);
  assert.equal(correr("fin-ceremonia.js", "--aplicar").codigo, 1);
  assert.deepEqual(await todo(), antes);
  await sembrar({ hace: -3 });
  const futuro = correr("fin-ceremonia.js", "--aplicar", "--sin-historico");
  assert.equal(futuro.codigo, 1);
  assert.match(futuro.salida, /no ha pasado/);
  assert.ok((await db.doc("invitados/i1").get()).exists);
});

test("fin de ceremonia: borra las personas, deja lo demás y guarda respaldo", async () => {
  await sembrar();
  const antes = await todo();
  const viejo = path.join(respaldos(), "respaldo-1999.json");
  fs.writeFileSync(viejo, "{}");
  fs.utimesSync(viejo, new Date(0), new Date(0));
  const r = correr("fin-ceremonia.js", "--aplicar", "--borrar-respaldos");
  assert.equal(r.codigo, 0, r.salida);
  const quedan = Object.keys(await todo());
  assert.deepEqual([...new Set(quedan.map((k) => k.split("/")[0]))].sort(), ["auditoria", "configuracion", "historico_ceremonias", "usuarios"]);
  assert.ok(!fs.existsSync(viejo));
  // Si fue un error, el respaldo que hizo alcanza para volver atrás.
  correr("restaurar.js", ultimo(), "--aplicar");
  assert.deepEqual(await todo(), antes);
});

test("datos de una persona: consulta, borrado y cupos sin huecos", async () => {
  await sembrar();
  const antes = await todo();
  const ver = correr("datos-persona.js", "--documento", "1098765402");
  assert.match(ver.salida, /Luz Mar/);
  assert.match(ver.salida, /autorizacionVersion/);
  assert.match(ver.salida, /entrada: 1 \| menciones en la bitacora: 1/);
  assert.deepEqual(await todo(), antes);
  const r = correr("datos-persona.js", "--documento", "1098765402", "--aplicar");
  assert.equal(r.codigo, 0, r.salida);
  const d = await todo();
  for (const k of ["invitados/i2", "invitados_documentos/g1_1098765402", "validaciones/v2", "usos/INV-2", "cupos/g1_3"]) assert.ok(!d[k], k);
  assert.equal(d["cupos/g1_1"].invitadoId, "i1");
  assert.deepEqual(d["cupos/g1_2"], { graduandoId: "g1", invitadoId: "i3", numero: 2 });
  assert.equal(d["invitados/i3"].cupo, 2);
  assert.equal(d["graduandos_publico/g1"].cuposUsados, 2);
  assert.ok(d["validaciones/v3"] && d["usos/INV-3"]);
  assert.match(correr("datos-persona.js", "--documento", "1098765402").salida, /no tiene datos/);
  assert.match(correr("datos-persona.js", "--documento", "1098765432", "--aplicar").salida, /eliminalo en la app/);
  assert.equal(correr("datos-persona.js", "--documento", "abc").codigo, 1);
});

test("quien no autorizó en su invitación: se lista y con --aplicar se borra", async () => {
  await sembrar();
  await db.doc("invitados/i2").update({ confirmacion: "rechazado", solicitaBorrado: true, fechaConfirmacion: Timestamp.now() });
  assert.match(correr("datos-persona.js", "--solicitudes").salida, /1 solicitudes de borrado/);
  assert.ok((await todo())["invitados/i2"]);
  const r = correr("datos-persona.js", "--solicitudes", "--aplicar");
  assert.equal(r.codigo, 0, r.salida);
  const d = await todo();
  assert.ok(!d["invitados/i2"] && !d["invitados_documentos/g1_1098765402"] && d["invitados/i1"] && d["invitados/i3"]);
  assert.equal(d["graduandos_publico/g1"].cuposUsados, 2);
});

test("lista para imprimir: solo quienes pueden entrar, sin cédula completa ni HTML ajeno", async () => {
  await sembrar();
  await db.doc("invitados/i1").update({ estado: "anulado" });
  await db.doc("invitados/i2").update({ confirmacion: "rechazado" });
  await db.doc("invitados/i4").set({ nombreInvitado: "<b>Zoe</b>", documento: "1098765404", graduandoNombre: "Ana" });
  await db.doc("directivos/d2").set({ nombre: "Beto", cargo: "Decano", confirmacion: "confirmado" });
  const r = correr("lista-entrada.js");
  assert.equal(r.codigo, 0, r.salida);
  const html = fs.readFileSync(path.join(respaldos(), fs.readdirSync(respaldos()).find((f) => f.startsWith("lista"))), "utf8");
  assert.match(html, /3 personas/);
  assert.ok(html.includes("&lt;b&gt;Zoe") && html.includes("··· 5404") && html.includes("Beto") && html.includes("Otra"));
  for (const no of ["1098765404", "Pepe", "Luz Mar", ">Dir<", "<b>"]) assert.ok(!html.includes(no), no);
});

test("la entrada de cada familia es la misma cuenta que en la app", () => {
  // Los mismos ejemplos están en apolo_udes/test/puertas_test.dart.
  const { entradaDe } = require("../comun");
  assert.deepEqual(["", "g1", "g2", "aB3xYz09", "Ñandú"].map(entradaDe),
    ["Entrada 2", "Entrada 2", "Entrada 1", "Entrada 1", "Entrada 2"]);
});

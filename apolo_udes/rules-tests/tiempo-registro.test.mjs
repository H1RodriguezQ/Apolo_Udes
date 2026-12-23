// Pruebas del tiempo por graduando para registrar invitados (5 a 7 minutos
// desde la PRIMERA vez que abre su enlace; despues, cerrado aunque recargue).
// Ver rules-tests/README.md para ejecutarlas contra el emulador.
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp, collection, deleteField } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-apolo',
  firestore: { rules: readFileSync(process.env.REGLAS || new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
});

// Con la hora en el ID, las pruebas se pueden repetir en el mismo emulador.
const marca = Date.now().toString(36) + '-';
let n = 0;
const hace = (min) => Timestamp.fromMillis(Date.now() - min * 60000);
const anon = () => env.unauthenticatedContext().firestore();
const admin = () => env.authenticatedContext('admin').firestore();

// Deja listo un graduando nuevo; `inicio` = inicioRegistro del espejo publico.
async function sembrar({ evento = { lugar: 'x' }, inicio } = {}) {
  const g = 'g' + marca + (++n);
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'usuarios/admin'), { rol: 'admin', estado: 'activo' });
    await setDoc(doc(db, 'configuracion/evento'), evento);
    await setDoc(doc(db, 'graduandos', g), { invitadosPermitidos: 2 });
    await setDoc(doc(db, 'graduandos_publico', g), {
      nombre: 'Graduando Prueba', nombreCompleto: 'Graduando Prueba', invitadosPermitidos: 2, cuposUsados: 0,
      ...(inicio ? { inicioRegistro: inicio } : {}),
    });
  });
  return g;
}

// El mismo lote que hace web/invitados.html.
function registrar(g) {
  const db = anon();
  const inv = doc(collection(db, 'invitados'));
  const b = writeBatch(db);
  b.set(inv, { id: inv.id, graduandoId: g, graduandoNombre: 'Graduando Prueba', nombreInvitado: 'Maria Fernanda',
    correoInvitado: 'invitado@prueba.co', documento: '1098765433', tipo: 'principal', estado: 'pendiente',
    fechaRegistro: serverTimestamp(), cupo: 1,
    autorizacionFecha: serverTimestamp(), autorizacionVersion: '2026-12' });
  b.set(doc(db, 'cupos', `${g}_1`), { graduandoId: g, invitadoId: inv.id, numero: 1 });
  b.set(doc(db, 'invitados_documentos', `${g}_1098765433`), { graduandoId: g, documento: '1098765433', invitadoId: inv.id });
  b.update(doc(db, 'graduandos_publico', g), { cuposUsados: 1 });
  return b.commit();
}
const marcarInicio = (g, valor = serverTimestamp()) =>
  updateDoc(doc(anon(), 'graduandos_publico', g), { inicioRegistro: valor });

const casos = [];
async function caso(nombre, fn) {
  try { await fn(); casos.push(['OK   ', nombre]); } catch (e) { casos.push(['FALLA', `${nombre} -> ${e.message}`]); }
}

await caso('abre el enlace (marca inicio) y registra', async () => {
  const g = await sembrar(); await assertSucceeds(marcarInicio(g)); await assertSucceeds(registrar(g));
});
await caso('sin haber abierto el enlace no registra', async () => {
  const g = await sembrar(); await assertFails(registrar(g));
});
await caso('abrio hace 4 min (de 7): registra', async () => {
  const g = await sembrar({ inicio: hace(4) }); await assertSucceeds(registrar(g));
});
await caso('abrio hace 8 min (de 7): rechazado', async () => {
  const g = await sembrar({ inicio: hace(8) }); await assertFails(registrar(g));
});
await caso('con 5 min en Ajustes: abrio hace 6, rechazado', async () => {
  const g = await sembrar({ evento: { minutosRegistro: 5 }, inicio: hace(6) }); await assertFails(registrar(g));
});
await caso('con 5 min en Ajustes: abrio hace 4, registra', async () => {
  const g = await sembrar({ evento: { minutosRegistro: 5 }, inicio: hace(4) }); await assertSucceeds(registrar(g));
});
await caso('recargar no reinicia el tiempo (no se marca dos veces)', async () => {
  const g = await sembrar({ inicio: hace(8) }); await assertFails(marcarInicio(g));
});
await caso('no se puede borrar el inicio desde la pagina', async () => {
  const g = await sembrar({ inicio: hace(8) });
  await assertFails(updateDoc(doc(anon(), 'graduandos_publico', g), { inicioRegistro: deleteField() }));
});
await caso('no se puede poner un inicio inventado (hora del celular)', async () => {
  const g = await sembrar(); await assertFails(marcarInicio(g, Timestamp.fromMillis(Date.now() + 3600000)));
});
await caso('al marcar el inicio no se cambia otro campo', async () => {
  const g = await sembrar();
  await assertFails(updateDoc(doc(anon(), 'graduandos_publico', g), { inicioRegistro: serverTimestamp(), invitadosPermitidos: 3 }));
});
await caso('fecha de cierre vencida sigue cerrando', async () => {
  const g = await sembrar({ evento: { cierreRegistro: hace(60 * 24) }, inicio: hace(1) }); await assertFails(registrar(g));
});
await caso('el admin si puede devolverle el tiempo (borrar inicio)', async () => {
  const g = await sembrar({ inicio: hace(8) });
  await assertSucceeds(updateDoc(doc(admin(), 'graduandos_publico', g), { inicioRegistro: deleteField() }));
});
await caso('Ajustes: minutosRegistro 8 se rechaza', async () => {
  await sembrar(); await assertFails(setDoc(doc(admin(), 'configuracion/evento'), { minutosRegistro: 8 }, { merge: true }));
});
await caso('Ajustes: minutosRegistro 4 se rechaza', async () => {
  await sembrar(); await assertFails(setDoc(doc(admin(), 'configuracion/evento'), { minutosRegistro: 4 }, { merge: true }));
});
await caso('Ajustes: minutosRegistro 6 se guarda', async () => {
  await sembrar(); await assertSucceeds(setDoc(doc(admin(), 'configuracion/evento'), { minutosRegistro: 6 }, { merge: true }));
});

for (const c of casos) console.log(c.join(' '));
await env.cleanup();
process.exit(casos.some((c) => c[0] === 'FALLA') ? 1 : 0);

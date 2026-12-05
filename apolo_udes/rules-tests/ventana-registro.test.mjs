import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, writeBatch, serverTimestamp, Timestamp, collection } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-apolo',
  firestore: { rules: readFileSync(process.env.REGLAS, 'utf8'), host: '127.0.0.1', port: 8080 },
});

let n = 0;
async function sembrar(evento) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'usuarios/admin'), { rol: 'admin', estado: 'activo' });
    if (evento) await setDoc(doc(db, 'configuracion/evento'), evento);
  });
}
async function registrar() {
  const g = 'g' + (++n);
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'graduandos', g), { invitadosPermitidos: 2 });
    await setDoc(doc(db, 'graduandos_publico', g), { nombre: 'Graduando Prueba', nombreCompleto: 'Graduando Prueba', invitadosPermitidos: 2, cuposUsados: 0 });
  });
  const db = env.unauthenticatedContext().firestore();
  const inv = doc(collection(db, 'invitados'));
  const b = writeBatch(db);
  b.set(inv, { id: inv.id, graduandoId: g, graduandoNombre: 'Graduando Prueba', nombreInvitado: 'Maria Fernanda',
    correoInvitado: 'invitado@prueba.co', documento: '1098765433', tipo: 'principal', estado: 'pendiente',
    fechaRegistro: serverTimestamp(), cupo: 1 });
  b.set(doc(db, 'cupos', `${g}_1`), { graduandoId: g, invitadoId: inv.id, numero: 1 });
  b.set(doc(db, 'invitados_documentos', `${g}_1098765433`), { graduandoId: g, documento: '1098765433', invitadoId: inv.id });
  b.update(doc(db, 'graduandos_publico', g), { cuposUsados: 1 });
  return b.commit();
}
const hace = (min) => Timestamp.fromMillis(Date.now() - min * 60000);
const admin = () => env.authenticatedContext('admin').firestore();

const casos = [];
async function caso(nombre, fn) { try { await fn(); casos.push(['OK  ', nombre]); } catch (e) { casos.push(['FALLA', nombre + ' -> ' + e.message]); } }

await caso('sin ventana (como antes) se registra', async () => { await sembrar({ lugar: 'x' }); await assertSucceeds(registrar()); });
await caso('sin documento de evento se registra', async () => { await sembrar(null); await assertSucceeds(registrar()); });
await caso('fecha de cierre vencida sigue cerrando', async () => { await sembrar({ cierreRegistro: hace(60 * 24) }); await assertFails(registrar()); });
await caso('ventana recien abierta por el admin: se registra', async () => {
  await sembrar({ lugar: 'x' });
  await assertSucceeds(setDoc(doc(admin(), 'configuracion/evento'), { aperturaRegistro: serverTimestamp(), duracionVentana: 7 }, { merge: true }));
  await assertSucceeds(registrar());
});
await caso('ventana abierta hace 3 min de 5: se registra', async () => { await sembrar({ aperturaRegistro: hace(3), duracionVentana: 5 }); await assertSucceeds(registrar()); });
await caso('ventana vencida (abierta hace 8 min de 7): rechazado', async () => { await sembrar({ aperturaRegistro: hace(8), duracionVentana: 7 }); await assertFails(registrar()); });
await caso('cerrada a mano (duracion 0): rechazado', async () => { await sembrar({ aperturaRegistro: hace(1), duracionVentana: 0 }); await assertFails(registrar()); });
await caso('apertura en el futuro: rechazado', async () => { await sembrar({ aperturaRegistro: hace(-5), duracionVentana: 7 }); await assertFails(registrar()); });
await caso('ventana abierta pero fecha de cierre vencida: rechazado', async () => { await sembrar({ aperturaRegistro: hace(1), duracionVentana: 7, cierreRegistro: hace(10) }); await assertFails(registrar()); });
await caso('admin no puede poner una ventana de 8 min', async () => { await sembrar({ lugar: 'x' }); await assertFails(setDoc(doc(admin(), 'configuracion/evento'), { duracionVentana: 8 }, { merge: true })); });
await caso('admin no puede poner duracion negativa', async () => { await sembrar({ lugar: 'x' }); await assertFails(setDoc(doc(admin(), 'configuracion/evento'), { duracionVentana: -1 }, { merge: true })); });
await caso('anonimo no abre la ventana', async () => { await sembrar({ lugar: 'x' }); await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'configuracion/evento'), { aperturaRegistro: serverTimestamp(), duracionVentana: 7 }, { merge: true })); });
await caso('admin guarda Ajustes sin campos de ventana', async () => { await sembrar({ lugar: 'x' }); await assertSucceeds(setDoc(doc(admin(), 'configuracion/evento'), { lugar: 'y', minutosRegistro: 7 }, { merge: true })); });

for (const c of casos) console.log(c.join(' '));
await env.cleanup();
process.exit(casos.some(c => c[0] === 'FALLA') ? 1 : 0);

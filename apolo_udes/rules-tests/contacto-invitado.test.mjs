// Pruebas del contacto del invitado: correo o celular (al menos uno).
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
function registrar(g, contacto = { correoInvitado: 'invitado@prueba.co' }) {
  const db = anon();
  const inv = doc(collection(db, 'invitados'));
  const b = writeBatch(db);
  b.set(inv, { id: inv.id, graduandoId: g, graduandoNombre: 'Graduando Prueba', nombreInvitado: 'Maria Fernanda',
    ...contacto, documento: '1098765433', tipo: 'principal', estado: 'pendiente',
    fechaRegistro: serverTimestamp(), cupo: 1,
    autorizacionFecha: serverTimestamp(), autorizacionVersion: '2026-12' });
  b.set(doc(db, 'cupos', `${g}_1`), { graduandoId: g, invitadoId: inv.id, numero: 1 });
  b.set(doc(db, 'invitados_documentos', `${g}_1098765433`), { graduandoId: g, documento: '1098765433', invitadoId: inv.id });
  b.update(doc(db, 'graduandos_publico', g), { cuposUsados: 1 });
  return b.commit();
}
const marcarInicio = (g) => updateDoc(doc(anon(), 'graduandos_publico', g), { inicioRegistro: serverTimestamp() });

const casos = [];
async function caso(nombre, fn) {
  try { await fn(); casos.push(['OK   ', nombre]); } catch (e) { casos.push(['FALLA', `${nombre} -> ${e.message}`]); }
}
async function listo() { const g = await sembrar(); await marcarInicio(g); return g; }

await caso('solo correo: registra', async () => {
  await assertSucceeds(registrar(await listo(), { correoInvitado: 'invitado@prueba.co' }));
});
await caso('solo celular: registra', async () => {
  await assertSucceeds(registrar(await listo(), { celularInvitado: '3001234567' }));
});
await caso('correo y celular: registra', async () => {
  await assertSucceeds(registrar(await listo(), { correoInvitado: 'invitado@prueba.co', celularInvitado: '3157654321' }));
});
await caso('sin correo ni celular: rechaza', async () => {
  await assertFails(registrar(await listo(), {}));
});
await caso('celular que no empieza por 3: rechaza', async () => {
  await assertFails(registrar(await listo(), { celularInvitado: '6071234567' }));
});
await caso('celular con +57: rechaza (la pagina lo quita antes)', async () => {
  await assertFails(registrar(await listo(), { celularInvitado: '+573001234567' }));
});
await caso('celular de 9 digitos: rechaza', async () => {
  await assertFails(registrar(await listo(), { celularInvitado: '300123456' }));
});
await caso('celular con letras: rechaza', async () => {
  await assertFails(registrar(await listo(), { celularInvitado: '300abc4567' }));
});
await caso('correo vacio y celular valido: rechaza (vacio no se manda)', async () => {
  await assertFails(registrar(await listo(), { correoInvitado: '', celularInvitado: '3001234567' }));
});

for (const [r, t] of casos) console.log(r, t);
await env.cleanup();
const fallas = casos.filter(([r]) => r.startsWith('FALLA')).length;
console.log(`\n${casos.length - fallas} de ${casos.length} casos OK`);
process.exit(fallas ? 1 : 0);

// Permisos por rol, prueba de la autorización de datos (Ley 1581), invitados
// anulados y la transacción completa de anulación.
// Ver rules-tests/README.md para ejecutarlas contra el emulador.
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, writeBatch, serverTimestamp, Timestamp,
  collection, collectionGroup, runTransaction,
} from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-apolo',
  firestore: { rules: readFileSync(process.env.REGLAS || new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
});
const marca = Date.now().toString(36);
const anon = env.unauthenticatedContext().firestore();
const como = (uid) => env.authenticatedContext(uid).firestore();
const [admin, operador, consulta, inactivo, sinPerfil] =
  ['p-admin', 'p-ope', 'p-con', 'p-ina', 'p-nadie'].map(como);

const perfil = (rol, extra = {}) => ({ rol, estado: 'activo', nombre: 'X', correo: `${rol}@a.co`, ...extra });
await env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore();
  await setDoc(doc(db, 'usuarios/p-admin'), perfil('admin'));
  await setDoc(doc(db, 'usuarios/p-ope'), perfil('operador', { puntoValidacion: 'Entrada 1' }));
  await setDoc(doc(db, 'usuarios/p-con'), perfil('consulta'));
  await setDoc(doc(db, 'usuarios/p-ina'), perfil('admin', { estado: 'inactivo' }));
  await setDoc(doc(db, 'configuracion/evento'), { lugar: 'x' });
  await setDoc(doc(db, 'historico_ceremonias/2026-01-01_n1'), { numero: 1 });
});

let n = 0;
async function graduando(permitidos = 2) {
  const g = `p${marca}-${++n}`;
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'graduandos', g), { nombres: 'Ana', documento: '1098765432', invitadosPermitidos: permitidos });
    await setDoc(doc(db, 'graduandos_publico', g), {
      nombreCompleto: 'Ana', invitadosPermitidos: permitidos, cuposUsados: 0, inicioRegistro: Timestamp.now(),
    });
  });
  return g;
}
// El mismo lote que hace web/invitados.html.
function registrar(g, { numero = 1, documento = '1098765433', cambios = {}, quitar = [], db = anon } = {}) {
  const inv = doc(collection(db, 'invitados'));
  const datos = {
    id: inv.id, graduandoId: g, graduandoNombre: 'Ana', nombreInvitado: 'Luz Mar', celularInvitado: '3001234567',
    documento, tipo: numero === 1 ? 'principal' : 'secundaria', estado: 'pendiente', fechaRegistro: serverTimestamp(),
    cupo: numero, autorizacionFecha: serverTimestamp(), autorizacionVersion: '2026-12', ...cambios,
  };
  for (const k of quitar) delete datos[k];
  const b = writeBatch(db);
  b.set(inv, datos);
  b.set(doc(db, 'cupos', `${g}_${numero}`), { graduandoId: g, invitadoId: inv.id, numero });
  b.set(doc(db, 'invitados_documentos', `${g}_${documento}`), { graduandoId: g, documento, invitadoId: inv.id });
  b.update(doc(db, 'graduandos_publico', g), { cuposUsados: numero });
  return b.commit().then(() => inv.id);
}

const casos = [];
async function caso(nombre, fn) {
  try { await fn(); casos.push(['OK   ', nombre]); } catch (e) { casos.push(['FALLA', `${nombre} -> ${e.message}`]); }
}
const leer = (db, ruta) => getDoc(doc(db, ruta));
const listar = (db, col) => getDocs(collection(db, col));

const TODAS = ['graduandos', 'graduandos_publico', 'invitados', 'invitados_documentos', 'cupos', 'directivos',
  'usuarios', 'configuracion', 'validaciones', 'usos', 'auditoria', 'solicitudes_correo', 'historico_ceremonias', 'presencia'];
for (const [quien, db] of [['anónimo', anon], ['cuenta sin perfil', sinPerfil], ['cuenta inactiva', inactivo]]) {
  await caso(`${quien}: no lista ninguna de las ${TODAS.length} colecciones`, async () => {
    for (const c of TODAS) await assertFails(listar(db, c));
  });
}
await caso('una colección que no existe en las reglas está cerrada hasta para el admin', async () => {
  await assertFails(listar(admin, 'otra')); await assertFails(setDoc(doc(admin, 'otra/x'), { a: 1 }));
  await assertFails(getDocs(collectionGroup(anon, 'invitados')));
});

const g1 = await graduando();
await caso('datos del graduando (cédula, correo, teléfono): solo el administrador', async () => {
  await assertSucceeds(leer(admin, `graduandos/${g1}`)); await assertSucceeds(listar(admin, 'graduandos'));
  for (const db of [operador, consulta, anon]) {
    await assertFails(leer(db, `graduandos/${g1}`)); await assertFails(listar(db, 'graduandos'));
  }
});
await caso('el operador lee lo que necesita en la entrada', async () => {
  for (const c of ['graduandos_publico', 'invitados', 'directivos', 'validaciones', 'cupos']) {
    await assertSucceeds(listar(operador, c));
  }
  await assertSucceeds(leer(operador, 'configuracion/evento'));
});
await caso('el operador no ve bitácora, usuarios, histórico ni correos', async () => {
  for (const c of ['auditoria', 'usuarios', 'historico_ceremonias', 'solicitudes_correo', 'usos']) {
    await assertFails(listar(operador, c));
  }
});
await caso('el operador no se cambia el rol ni el punto', async () => {
  await assertFails(updateDoc(doc(operador, 'usuarios/p-ope'), { rol: 'admin' }));
  await assertFails(updateDoc(doc(operador, 'usuarios/p-ope'), { puntoValidacion: 'Entrada 2' }));
  await assertFails(setDoc(doc(sinPerfil, 'usuarios/p-nadie'), perfil('admin')));
});

let inv1;
await caso('registro con autorización: entra', async () => { inv1 = await registrar(g1); });
await caso('la autorización queda guardada con la hora del servidor y la versión', async () => {
  const d = (await leer(anon, `invitados/${inv1}`)).data();
  if (d.autorizacionVersion !== '2026-12') throw new Error('versión');
  if (Math.abs(d.autorizacionFecha.toMillis() - Date.now()) > 60000) throw new Error('fecha');
  if (!d.autorizacionFecha.isEqual(d.fechaRegistro)) throw new Error('distinta a la de registro');
});
for (const [nombre, op] of [
  ['sin fecha de autorización', { quitar: ['autorizacionFecha'] }],
  ['sin versión del aviso', { quitar: ['autorizacionVersion'] }],
  ['con fecha de autorización inventada', { cambios: { autorizacionFecha: Timestamp.fromMillis(Date.now() - 86400000) } }],
  ['con versión que no es una versión', { cambios: { autorizacionVersion: 'si' } }],
  ['con código de acceso puesto por la página', { cambios: { codigoQr: 'INV-X' } }],
  ['ya confirmado', { cambios: { confirmacion: 'confirmado' } }],
  ['con estado enviado', { cambios: { estado: 'enviado' } }],
]) {
  await caso(`registro ${nombre}: rechaza`, async () => { await assertFails(registrar(await graduando(), op)); });
}
await caso('la misma cédula no ocupa dos cupos del mismo graduando', async () => {
  await assertFails(registrar(g1, { numero: 2 }));
  await assertSucceeds(registrar(g1, { numero: 2, documento: '1098765499' }));
  await assertFails(registrar(g1, { numero: 3, documento: '1098765498' }));
});

const responder = (id, confirmacion) =>
  updateDoc(doc(anon, 'invitados', id), { confirmacion, fechaConfirmacion: serverTimestamp() });
await caso('un invitado anulado ya no puede responder', async () => {
  const id = await registrar(await graduando());
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'invitados', id), { estado: 'anulado' }));
  await assertFails(responder(id, 'confirmado')); await assertFails(responder(id, 'rechazado'));
});
await caso('un invitado avisa que no va, una sola vez', async () => {
  const id = await registrar(await graduando());
  await assertSucceeds(responder(id, 'rechazado')); await assertFails(responder(id, 'confirmado'));
});
await caso('un directivo (sin campo estado) puede confirmar', async () => {
  const id = 'd' + marca;
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'directivos', id), { nombre: 'X', confirmacion: 'pendiente' }));
  await assertSucceeds(updateDoc(doc(anon, 'directivos', id), { confirmacion: 'confirmado', fechaConfirmacion: serverTimestamp() }));
});

// Los mismos pasos de FirestoreService.anularInvitado (la app).
async function anular(db, g, id) {
  return runTransaction(db, async (tx) => {
    const inv = await tx.get(doc(db, 'invitados', id));
    const cupos = {};
    for (let k = 1; k <= 3; k++) {
      const c = await tx.get(doc(db, 'cupos', `${g}_${k}`));
      if (c.exists() && c.data().invitadoId !== id) cupos[k] = c.data().invitadoId;
    }
    await tx.get(doc(db, 'graduandos_publico', g));
    let destino = 0;
    const usados = [];
    for (const k of Object.keys(cupos).map(Number)) {
      destino++;
      if (k !== destino) {
        tx.set(doc(db, 'cupos', `${g}_${destino}`), { graduandoId: g, invitadoId: cupos[k], numero: destino });
        tx.update(doc(db, 'invitados', cupos[k]), { cupo: destino });
        usados.push(k);
      }
    }
    for (const k of [...usados, inv.data().cupo]) if (k > destino) tx.delete(doc(db, 'cupos', `${g}_${k}`));
    tx.update(doc(db, 'invitados', id), { estado: 'anulado' });
    tx.update(doc(db, 'graduandos_publico', g), { cuposUsados: destino });
  });
}
await caso('anular al del medio renumera y deja registrar a otra persona', async () => {
  const g = await graduando(3);
  const ids = [];
  for (let k = 1; k <= 3; k++) ids.push(await registrar(g, { numero: k, documento: '109876540' + k }));
  await assertFails(anular(operador, g, ids[1]));
  await assertSucceeds(anular(admin, g, ids[1]));
  const [c1, c2, c3, pub] = await Promise.all(
    [`cupos/${g}_1`, `cupos/${g}_2`, `cupos/${g}_3`, `graduandos_publico/${g}`].map((r) => leer(admin, r)));
  if (c1.data().invitadoId !== ids[0] || c2.data().invitadoId !== ids[2] || c3.exists()) throw new Error('cupos mal renumerados');
  if (pub.data().cuposUsados !== 2) throw new Error('contador ' + pub.data().cuposUsados);
  await assertFails(registrar(g, { numero: 3, documento: '1098765402' })); // la cédula anulada no vuelve sola
  await assertSucceeds(registrar(g, { numero: 3, documento: '1098765410' }));
});

await caso('el invitado autoriza el uso de sus datos: una vez y con la hora del servidor', async () => {
  const id = await registrar(await graduando());
  const autorizar = (cambios = {}) => updateDoc(doc(anon, 'invitados', id),
    { titularFecha: serverTimestamp(), titularVersion: '2026-12', ...cambios });
  await assertFails(autorizar({ titularFecha: Timestamp.fromMillis(Date.now() - 86400000) }));
  await assertFails(autorizar({ titularVersion: 'si' }));
  await assertFails(autorizar({ nombreInvitado: 'Otro Nombre' }));
  await assertSucceeds(autorizar()); await assertFails(autorizar());
});
await caso('un invitado anulado no puede autorizar', async () => {
  const id = await registrar(await graduando());
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'invitados', id), { estado: 'anulado' }));
  await assertFails(updateDoc(doc(anon, 'invitados', id), { titularFecha: serverTimestamp(), titularVersion: '2026-12' }));
});
await caso('el invitado pide el borrado: queda como que no va y no se deshace solo', async () => {
  const id = await registrar(await graduando());
  const pedir = (cambios = {}) => updateDoc(doc(anon, 'invitados', id),
    { confirmacion: 'rechazado', fechaConfirmacion: serverTimestamp(), solicitaBorrado: true, ...cambios });
  await assertFails(pedir({ confirmacion: 'confirmado' }));
  await assertFails(pedir({ solicitaBorrado: 'si' }));
  await assertSucceeds(pedir()); await assertFails(responder(id, 'confirmado'));
  await assertFails(updateDoc(doc(anon, 'invitados', id), { solicitaBorrado: false }));
});

await caso('presencia: cada operador responde solo por su entrada', async () => {
  const poner = (db, uid, punto, activa, cambios = {}) => setDoc(doc(db, 'presencia', punto),
    { tablet: 'tab1', operadorId: uid, activa, hora: serverTimestamp(), ...cambios });
  await assertSucceeds(poner(operador, 'p-ope', 'Entrada 1', true));
  await assertFails(poner(operador, 'p-ope', 'Entrada 2', true));
  await assertSucceeds(poner(operador, 'p-ope', 'Entrada 2', false)); // marcarla cerrada
  await assertSucceeds(poner(admin, 'p-admin', 'Entrada 2', true));
  await assertFails(poner(operador, 'p-admin', 'Entrada 1', true)); // a nombre de otro
  await assertFails(poner(operador, 'p-ope', 'Entrada 1', true, { hora: Timestamp.fromMillis(0) }));
  await assertFails(poner(operador, 'p-ope', 'Entrada 1', true, { cedula: '1' }));
  await assertFails(poner(admin, 'p-admin', 'Otra', true));
  await assertFails(poner(consulta, 'p-con', 'Entrada 1', true));
  await assertFails(poner(anon, 'x', 'Entrada 1', true));
  await assertSucceeds(listar(operador, 'presencia'));
  await assertFails(deleteDoc(doc(operador, 'presencia', 'Entrada 1')));
});

await caso('verificación en dos pasos: con ella activa, la contraseña sola no abre nada', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'usuarios/p-dos'), perfil('admin', { dosPasos: true })));
  const con = (firebase) => env.authenticatedContext('p-dos', { firebase }).firestore();
  const base = { sign_in_provider: 'password', identities: {} };
  await assertFails(listar(con(base), 'graduandos'));
  await assertFails(updateDoc(doc(con(base), 'usuarios/p-dos'), { dosPasos: false }));
  await assertSucceeds(listar(con({ ...base, sign_in_second_factor: 'totp', second_factor_identifier: 'x' }), 'graduandos'));
});

await caso('una entrada (usos) y una lectura no se borran ni se cambian', async () => {
  const codigo = 'INV-' + marca;
  const uso = { codigo, puntoValidacion: 'Entrada 1', operadorId: 'p-ope', timestamp: serverTimestamp() };
  await assertFails(setDoc(doc(operador, 'usos', codigo), { ...uso, tablet: 'x'.repeat(33) }));
  await assertSucceeds(setDoc(doc(operador, 'usos', codigo), { ...uso, tablet: 'tab1' }));
  await assertFails(setDoc(doc(operador, 'usos', codigo), uso));
  await assertFails(deleteDoc(doc(admin, 'usos', codigo)));
});

for (const [r, t] of casos) console.log(r, t);
await env.cleanup();
const fallas = casos.filter(([r]) => r.startsWith('FALLA')).length;
console.log(`\n${casos.length - fallas} de ${casos.length} casos OK`);
process.exit(fallas ? 1 : 0);

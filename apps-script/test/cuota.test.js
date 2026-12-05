/**
 * cuota.test.js
 * ---------------------------------------------------------------------------
 * Cuando se acaba la cuota diaria de correos de la cuenta (100 al día en un
 * Gmail personal), el servidor NO debe marcar nada como error ni perder
 * correos: se detiene y lo deja pendiente para la siguiente vuelta.
 *
 * Se ejecutan con:  npm test
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const codigo = fs.readFileSync(path.join(__dirname, '..', 'Codigo.gs'), 'utf8');

const SIN_CUOTA = new Error('Service invoked too many times for one day: email.');

/** Carga Codigo.gs con Firestore y Gmail simulados. */
function servidor({ pendientes, cuota }) {
  const ctx = vm.createContext({ Logger: { log() {} } });
  vm.runInContext(codigo, ctx);
  const escritos = [];
  const enviados = [];
  ctx.buscarPor = (coleccion) => pendientes[coleccion] || [];
  ctx.actualizarDocumento = (coleccion, id, campos) => escritos.push({ coleccion, id, ...campos });
  const enviar = (correo) => {
    if (enviados.length >= cuota) throw SIN_CUOTA;
    enviados.push(correo);
  };
  ctx.enviarCampana = enviar;
  ctx.enviarCorreoRegistro = enviar;
  ctx.datosDeRegistro = () => ({});
  ctx.destinatariosDe = (s) => s.destinos;
  return { ctx, escritos, enviados };
}

function doc(id, campos) {
  const fields = {};
  for (const [k, v] of Object.entries(campos)) fields[k] = { stringValue: v };
  return { name: 'projects/p/databases/(default)/documents/x/' + id, fields };
}

test('reconoce el aviso de cuota en inglés y en español', () => {
  const { ctx } = servidor({ pendientes: {}, cuota: 0 });
  assert.ok(ctx.esFaltaDeCuota(SIN_CUOTA));
  assert.ok(ctx.esFaltaDeCuota(new Error('Se ha invocado el servicio demasiadas veces en un día: email.')));
  assert.ok(!ctx.esFaltaDeCuota(new Error('Invalid email: x@')));
});

test('enlaces de registro: sin cuota quedan pendientes, no en error', () => {
  const g = (id) => doc(id, { correo: id + '@udes.edu.co', correoRegistro: 'pendiente' });
  const { ctx, escritos, enviados } = servidor({
    pendientes: { graduandos: [g('a'), g('b'), g('c')] }, cuota: 1,
  });
  ctx.enviarEnlacesRegistro();
  assert.deepStrictEqual(enviados, ['a@udes.edu.co']);
  assert.deepStrictEqual(escritos.map((e) => [e.id, e.correoRegistro]), [['a', 'enviado']]);
});

test('campaña que no alcanzó a salir vuelve a pendiente y frena las demás', () => {
  const s1 = { ...doc('s1', { tipo: 'campana' }), destinos: [{ correo: 'x@a.co' }, { correo: 'y@a.co' }] };
  const s2 = { ...doc('s2', { tipo: 'campana' }), destinos: [{ correo: 'z@a.co' }] };
  const { ctx, escritos, enviados } = servidor({
    pendientes: { solicitudes_correo: [s1, s2] }, cuota: 0,
  });
  ctx.enviarSolicitudesPendientes();
  assert.deepStrictEqual(enviados, []);
  // s1 pasó a en_proceso y volvió a pendiente; s2 ni se tocó.
  assert.deepStrictEqual(escritos.map((e) => [e.id, e.estado]), [['s1', 'en_proceso'], ['s1', 'pendiente']]);
});

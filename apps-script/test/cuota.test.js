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
  // Lo que no trae estado cuenta como 'pendiente', igual que lo crea la app.
  ctx.buscarPor = (coleccion, campo, valor) => (pendientes[coleccion] || []).filter((d) =>
    ((d.fields[campo] || {}).stringValue || 'pendiente') === valor);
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

test('campaña más grande que la cuota sale por partes y sin repetir a nadie', () => {
  const destinos = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, correo: id + '@a.co' }));
  // Día 1: cuota para 2 correos.
  let sol = { ...doc('s1', { tipo: 'campana' }), destinos };
  let dia = servidor({ pendientes: { solicitudes_correo: [sol] }, cuota: 2 });
  dia.ctx.enviarSolicitudesPendientes();
  assert.deepStrictEqual(dia.enviados, ['a@a.co', 'b@a.co']);
  const fin1 = dia.escritos[dia.escritos.length - 1];
  assert.strictEqual(fin1.estado, 'pendiente');
  assert.strictEqual(fin1.enviados, 2);

  // Día 2: Firestore devuelve la solicitud con lo que guardó el día 1.
  sol = { ...sol, fields: { ...sol.fields,
    enviados: { integerValue: '2' }, enviadosA: { stringValue: fin1.enviadosA } } };
  dia = servidor({ pendientes: { solicitudes_correo: [sol] }, cuota: 100 });
  dia.ctx.enviarSolicitudesPendientes();
  assert.deepStrictEqual(dia.enviados, ['c@a.co', 'd@a.co', 'e@a.co']);
  const fin2 = dia.escritos[dia.escritos.length - 1];
  assert.strictEqual(fin2.estado, 'terminada');
  assert.strictEqual(fin2.enviados, 5);
});

test('destinatarios: nunca a anulados ni a quien dijo que no; "confirmados" sí encuentra', () => {
  const ctx = vm.createContext({ Logger: { log() {} } });
  vm.runInContext(codigo, ctx);
  const inv = (id, campos) => doc(id, { id, correoInvitado: id + '@a.co', ...campos });
  ctx.listarColeccion = () => [
    inv('normal', { estado: 'enviado' }),
    inv('confirmo', { estado: 'enviado', confirmacion: 'confirmado' }),
    inv('dijoNo', { estado: 'enviado', confirmacion: 'rechazado' }),
    inv('anulado', { estado: 'anulado', confirmacion: 'confirmado' }),
  ];
  const ids = (tipo) => Array.from(ctx.destinatariosDe(doc('x', { destinatarios: tipo }))).map((d) => d.id);
  // (copiado a un arreglo de Node: el del contexto vm no es el mismo tipo)
  assert.deepStrictEqual(ids('todos'), ['normal', 'confirmo']);
  assert.deepStrictEqual(ids('confirmados'), ['confirmo']);
  assert.deepStrictEqual(ids('pendientes'), ['normal']);
});

test('invitado sin correo: recibe código, no se le manda nada', () => {
  const ctx = vm.createContext({ Logger: { log() {} } });
  vm.runInContext(codigo, ctx);
  const escritos = [];
  const enviados = [];
  ctx.buscarPor = (col, campo, valor) => (col === 'invitados' && valor === 'pendiente'
    ? [doc('soloCel', { celularInvitado: '3001234567' }), doc('conCorreo', { correoInvitado: 'x@a.co' })]
    : []);
  ctx.actualizarDocumento = (col, id, campos) => escritos.push({ id, ...campos });
  ctx.enviarInvitacion = (correo) => enviados.push(correo);
  ctx.datosDeInvitacion = () => ({ codigoAcceso: 'X' });
  ctx.codigoInvitadoLibre = () => 'INV-PRUEBA';
  ctx.enviarInvitacionesNuevas();
  assert.deepStrictEqual(enviados, ['x@a.co']);
  const soloCel = escritos.filter((e) => e.id === 'soloCel');
  assert.strictEqual(soloCel.length, 1);
  assert.strictEqual(soloCel[0].codigoQr, 'INV-PRUEBA');
  assert.strictEqual(soloCel[0].correoAuto, 'sin_correo');
});

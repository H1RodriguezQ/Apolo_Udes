/**
 * integracion.test.js
 * ---------------------------------------------------------------------------
 * El servidor de correos hablando con un Firestore de verdad (el emulador),
 * por la misma API REST que usa en producción. Necesita el emulador:
 *
 *   npx firebase emulators:exec --only firestore --project demo-apolo \
 *     "node --test integracion.test.js"
 *
 * Sin emulador, estas pruebas se saltan.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const { servidor, aCampos } = require('./ayuda');

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const base = 'http://' + HOST;
const RAIZ = 'projects/apolo-udes/databases/(default)/documents';

/** UrlFetchApp es síncrono; en Node lo más parecido es llamar a curl. */
function fetchSincrono(url, { method = 'get', headers = {}, payload } = {}) {
  const args = ['-sS', '--noproxy', '*', '-g', '-X', method.toUpperCase(), '-w', '\n%{http_code}', url];
  for (const [k, v] of Object.entries(headers)) args.push('-H', k + ': ' + v);
  if (payload) args.push('--data-binary', '@-');
  const salida = execFileSync('curl', args, { input: payload, maxBuffer: 64 * 1024 * 1024 }).toString();
  const corte = salida.lastIndexOf('\n');
  return { getResponseCode: () => Number(salida.slice(corte + 1)), getContentText: () => salida.slice(0, corte) };
}

async function sembrar(coleccion, documentos) {
  const writes = Object.entries(documentos).map(([id, d]) => ({
    update: { name: `${RAIZ}/${coleccion}/${id}`, fields: aCampos(d) },
  }));
  for (let i = 0; i < writes.length; i += 400) {
    const r = await fetch(`${base}/v1/${RAIZ}:commit`, {
      method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes: writes.slice(i, i + 400) }),
    });
    assert.strictEqual(r.status, 200, await r.text());
  }
}

const nuevo = (opciones) => servidor({}, { base, fetch: fetchSincrono, ...opciones });

test('contra el emulador', { skip: !HOST && 'sin emulador' }, async (t) => {
  await fetch(`${base}/emulator/v1/projects/apolo-udes/databases/(default)/documents`, { method: 'DELETE' });
  const invitados = {};
  for (let i = 0; i < 1250; i++) {
    const id = 'i' + String(i).padStart(4, '0');
    invitados[id] = {
      id, graduandoId: 'g1', nombreInvitado: 'Invitado', estado: 'enviado',
      codigoQr: 'INV-' + i, correoInvitado: id + '@a.co', ...(i % 5 ? {} : { confirmacion: 'confirmado' }),
    };
  }
  await sembrar('invitados', invitados);
  await sembrar('graduandos', { g1: { nombres: 'Ana', apellidos: 'Prueba', facultad: 'Salud', programa: 'Medicina' } });
  await sembrar('configuracion', { evento: {
    numeroCeremonia: 12, lugar: 'Auditorio Mayor', fechaCeremonia: new Date('2026-12-18T15:00:00Z'),
    horasPorFacultad: { Salud: '10:30 AM' },
  } });

  await t.test('una consulta de más de 1.000 personas trae a todas, sin repetir', () => {
    const { contexto } = nuevo();
    const ids = Array.from(contexto.listarColeccion('invitados'), (d) => d.name.split('/').pop());
    assert.strictEqual(ids.length, 1250);
    assert.strictEqual(new Set(ids).size, 1250);
    assert.strictEqual(contexto.buscarPor('invitados', 'confirmacion', 'confirmado').length, 250);
    assert.strictEqual(contexto.buscarPor('invitados', 'confirmacion', 'nadie').length, 0);
  });

  await t.test('del registro en la web al correo con código, hora y estado', async () => {
    await sembrar('invitados', { web1: {
      id: 'web1', graduandoId: 'g1', nombreInvitado: 'Luz Mar', estado: 'pendiente', correoInvitado: 'luz@a.co' } });
    const s = nuevo();
    s.contexto.enviarCorreos();
    assert.deepStrictEqual(s.enviados.map((e) => e.para), ['luz@a.co']);
    assert.match(s.enviados[0].texto, /HORA: 10:30 a\. m\./);
    const doc = s.contexto.leerDocumento('invitados', 'web1');
    assert.strictEqual(doc.fields.estado.stringValue, 'enviado');
    assert.ok(s.enviados[0].texto.includes(doc.fields.codigoQr.stringValue));
    assert.strictEqual(doc.fields.nombreInvitado.stringValue, 'Luz Mar', 'no pisa los demás campos');
    assert.ok(doc.fields.fechaEnvio.timestampValue);
    // Otra vuelta no repite nada.
    const s2 = nuevo();
    s2.contexto.enviarCorreos();
    assert.strictEqual(s2.enviados.length, 0);
  });

  await t.test('campaña por partes guardada y retomada en Firestore', async () => {
    await sembrar('invitados', Object.fromEntries(Object.entries(invitados)
      .filter(([id]) => id > 'i0014').map(([id, d]) => [id, { ...d, correoInvitado: '' }])));
    await sembrar('solicitudes_correo', { s1: {
      tipo: 'campana', titulo: 'Hola', mensaje: 'M', destinatarios: 'todos', estado: 'pendiente', enviados: 0 } });
    const total = 16; // i0000 a i0014 y web1
    const dia1 = nuevo({ cuota: 6 });
    dia1.contexto.enviarCorreos();
    let sol = dia1.contexto.leerDocumento('solicitudes_correo', 's1');
    assert.deepStrictEqual([dia1.enviados.length, sol.fields.estado.stringValue], [6, 'pendiente']);
    const dia2 = nuevo();
    dia2.contexto.enviarCorreos();
    sol = dia2.contexto.leerDocumento('solicitudes_correo', 's1');
    assert.strictEqual(sol.fields.estado.stringValue, 'terminada');
    assert.strictEqual(sol.fields.enviados.integerValue, String(total));
    const todos = [...dia1.enviados, ...dia2.enviados].map((e) => e.para);
    assert.strictEqual(new Set(todos).size, total);
    assert.strictEqual(todos.length, total);
  });
});

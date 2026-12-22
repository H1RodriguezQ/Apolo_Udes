/**
 * correos.test.js
 * ---------------------------------------------------------------------------
 * El correo completo, tal como lo recibe la persona, y lo que pasa cuando algo
 * falla a mitad de camino. Se ejecutan con:  npm test
 */
process.env.TZ = 'America/Bogota'; // la zona del proyecto (appsscript.json)
const { test } = require('node:test');
const assert = require('node:assert');
const { servidor } = require('./ayuda');

/** Una ceremonia pequeña: un graduando de Ingenierías y sus invitados. */
function ceremonia(invitados = {}, extra = {}) {
  return {
    configuracion: {
      evento: {
        numeroCeremonia: 12,
        fechaCeremonia: new Date('2026-12-18T15:00:00Z'),
        lugar: 'Auditorio Mayor',
        minutosRegistro: 5,
        horasPorFacultad: { 'Ingenierías y Tecnologías': '07:00 PM', Salud: '10:30 AM' },
      },
    },
    graduandos: {
      g1: {
        nombres: 'Ana', apellidos: 'Prueba', programa: 'Ingeniería de Software',
        facultad: 'Ingenierías y Tecnologías', horaCeremonia: '08:00 AM', correo: 'ana@a.co',
      },
    },
    invitados: Object.fromEntries(Object.entries(invitados).map(([id, c]) => [id, {
      id, graduandoId: 'g1', nombreInvitado: 'Invitado ' + id, correoInvitado: id + '@a.co',
      codigoQr: 'INV-' + id, estado: 'enviado', ...c,
    }])),
    solicitudes_correo: {},
    ...extra,
  };
}

const campana = (c) => ({ tipo: 'campana', titulo: 'T', mensaje: 'M', destinatarios: 'todos', estado: 'pendiente', enviados: 0, ...c });

test('la hora es la que el admin puso en Ajustes para esa facultad, no la del Excel', () => {
  const s = servidor(ceremonia({ i1: { codigoQr: '', estado: 'pendiente' } }));
  s.contexto.enviarCorreos();
  assert.strictEqual(s.enviados.length, 1);
  assert.match(s.enviados[0].texto, /HORA: 7:00 p\. m\./);
  assert.ok(s.enviados[0].htmlBody.includes('7:00 p. m.'));
  assert.ok(!s.enviados[0].htmlBody.includes('8:00'));
});

test('sin hora para la facultad se usa la del graduando', () => {
  const datos = ceremonia({ i1: { codigoQr: '', estado: 'pendiente' } });
  datos.configuracion.evento.horasPorFacultad = { Salud: '10:30 AM' };
  const s = servidor(datos);
  s.contexto.enviarCorreos();
  assert.match(s.enviados[0].texto, /HORA: 8:00 a\. m\./);
});

test('horas en cualquier formato razonable', () => {
  const { contexto: c } = servidor();
  const casos = {
    '07:00 PM': '7:00 p. m.', '10:30 AM': '10:30 a. m.', '12:00 PM': '12:00 p. m.',
    '9:30 a. m.': '9:30 a. m.', '19:00': '7:00 p. m.', '00:15': '12:15 a. m.',
    '8 AM': '8:00 a. m.', '': 'Por confirmar', 'Por definir': 'Por definir',
  };
  for (const [entrada, salida] of Object.entries(casos)) {
    assert.strictEqual(c.horaImpresa(entrada), salida, entrada);
  }
});

test('ninguna imagen queda rota: toda <img> con cid: viaja en el correo', () => {
  const s = servidor(ceremonia({ i1: { codigoQr: '', estado: 'pendiente' } }));
  s.contexto.enviarCorreos();
  const { htmlBody, inlineImages } = s.enviados[0];
  const fuentes = [...htmlBody.matchAll(/<img[^>]*\ssrc="([^"]*)"/g)].map((m) => m[1]);
  assert.strictEqual(fuentes.length, 7); // QR, logos, birrete y 4 esquinas
  for (const f of fuentes) {
    assert.match(f, /^cid:/, 'imagen con fuente inválida: ' + f);
    const img = inlineImages[f.slice(4)];
    assert.ok(img, 'no se adjuntó ' + f);
    if (img.bytes) {
      assert.strictEqual(Buffer.from(img.bytes.slice(1, 4)).toString(), 'PNG', f);
    }
  }
  for (const nombre of Object.keys(inlineImages)) {
    assert.ok(fuentes.includes('cid:' + nombre), nombre + ' se adjunta pero no se usa');
  }
  assert.ok(!htmlBody.includes('Por confirmar'));
  assert.ok(!htmlBody.includes('{{'));
});

test('el correo trae el enlace a "Mi invitación" y al aviso de privacidad, en HTML y en texto', () => {
  const s = servidor(ceremonia({ i1: { codigoQr: '', estado: 'pendiente' } }));
  s.contexto.enviarCorreos();
  const enlace = 'https://apolo-udes.web.app/confirmar.html?id=i1';
  const politica = 'https://apolo-udes.web.app/privacidad.html';
  for (const cuerpo of [s.enviados[0].htmlBody, s.enviados[0].texto]) {
    assert.ok(cuerpo.includes(enlace));
    assert.ok(cuerpo.includes(politica));
  }
});

test('el correo de registro dice los minutos de Ajustes y a dónde va cada dato', () => {
  const datos = ceremonia();
  datos.graduandos.g1.correoRegistro = 'pendiente';
  const s = servidor(datos);
  s.contexto.enviarCorreos();
  assert.strictEqual(datos.graduandos.g1.correoRegistro, 'enviado');
  const { htmlBody, texto } = s.enviados[0];
  for (const cuerpo of [htmlBody, texto]) {
    assert.ok(cuerpo.includes('5 minutos'));
    assert.ok(cuerpo.includes('invitados.html?id=g1'));
    assert.ok(cuerpo.includes('privacidad.html'));
    assert.ok(!cuerpo.includes('{{'));
  }
  assert.ok(!htmlBody.includes('Por confirmar'));
});

test('la invitación de un directivo: su nombre, su cargo, su hora y el botón para confirmar', () => {
  const dir = {
    nombre: 'Marta Ejemplo', cargo: 'Decana', correo: 'marta@a.co', facultad: 'Salud',
    codigoQr: 'DIR-ABC', confirmacion: 'pendiente', correoInvitacion: 'pendiente',
  };
  const datos = ceremonia({}, { directivos: { d1: dir, sinCodigo: { ...dir, codigoQr: '' } } });
  const s = servidor(datos);
  s.contexto.enviarCorreos();
  assert.deepStrictEqual(s.enviados.map((e) => e.para), ['marta@a.co']);
  const { htmlBody, texto } = s.enviados[0];
  for (const cuerpo of [htmlBody, texto]) {
    for (const t of ['Marta Ejemplo', 'Decana', '10:30 a. m.', 'Confirmar mi asistencia',
      'directivos.html?id=d1', 'invitado especial']) assert.ok(cuerpo.includes(t), t);
    assert.ok(!cuerpo.includes('Por confirmar'));
    assert.ok(!cuerpo.includes('en nombre de'));
  }
  assert.strictEqual(datos.directivos.d1.correoInvitacion, 'enviado');
  assert.strictEqual(datos.directivos.sinCodigo.correoInvitacion, 'error');
});

test('sin cuota, igual todos reciben su código (el enlace de WhatsApp funciona)', () => {
  const nuevo = { codigoQr: '', estado: 'pendiente' };
  const s = servidor(ceremonia({ a: nuevo, b: nuevo, c: { ...nuevo, correoInvitado: '' } }), { cuota: 1 });
  s.contexto.enviarCorreos();
  assert.strictEqual(s.enviados.length, 1);
  const inv = s.datos.invitados;
  for (const id of ['a', 'b', 'c']) {
    assert.match(inv[id].codigoQr, /^INV-([A-HJ-NP-Z2-9]{6}-){4}[A-HJ-NP-Z2-9]{2}$/);
  }
  assert.strictEqual(new Set(['a', 'b', 'c'].map((i) => inv[i].codigoQr)).size, 3);
  assert.deepStrictEqual([inv.a.estado, inv.b.estado], ['enviado', 'pendiente']);

  // Al día siguiente sale el que faltaba, con el MISMO código.
  const codigo = inv.b.codigoQr;
  const otro = servidor(s.datos);
  otro.contexto.enviarCorreos();
  assert.deepStrictEqual(otro.enviados.map((e) => e.para), ['b@a.co']);
  assert.ok(otro.enviados[0].texto.includes(codigo));
});

test('un correo que siempre falla se intenta 3 veces y no frena a los demás', () => {
  const nuevo = { codigoQr: '', estado: 'pendiente' };
  let intentos = 0;
  const datos = ceremonia({ malo: nuevo, sano: nuevo });
  const opciones = { alEnviar: (p) => { if (p === 'malo@a.co') { intentos++; throw new Error('Invalid email'); } } };
  for (let vuelta = 0; vuelta < 6; vuelta++) servidor(datos, opciones).contexto.enviarCorreos();
  assert.strictEqual(intentos, 3);
  assert.strictEqual(datos.invitados.malo.correoAuto, 'error');
  assert.strictEqual(datos.invitados.sano.estado, 'enviado');
});

test('a quien avisó que no asiste no se le manda la invitación', () => {
  const s = servidor(ceremonia({ a: { codigoQr: '', estado: 'pendiente', confirmacion: 'rechazado' } }));
  s.contexto.enviarCorreos();
  assert.strictEqual(s.enviados.length, 0);
});

test('si Google corta la ejecución a la mitad, la siguiente vuelta sigue sin repetir', () => {
  const datos = ceremonia({ a: {}, b: {}, c: {} }, { solicitudes_correo: { s1: campana() } });
  // El corte no es un error que el código pueda atrapar: se simula con una
  // señal que el propio servidor no ve (se relanza en cada catch).
  const vuelta1 = [];
  const corte = servidor(datos, {
    alEnviar: (p) => { if (vuelta1.length === 2) throw new Error('corte'); vuelta1.push(p); },
    alEscribir: (_, __, campos) => { if (vuelta1.length === 2 && campos.omitidos !== undefined) throw new Error('corte'); },
  });
  corte.contexto.enviarCorreos();
  datos.solicitudes_correo.s1.estado = 'en_proceso'; // como quedaría en el corte real
  assert.deepStrictEqual(vuelta1, ['a@a.co', 'b@a.co']);

  const s = servidor(datos);
  s.contexto.enviarCorreos();
  assert.deepStrictEqual(s.enviados.map((e) => e.para), ['c@a.co']);
  assert.strictEqual(datos.solicitudes_correo.s1.estado, 'terminada');
  assert.strictEqual(datos.solicitudes_correo.s1.enviados, 3);
});

test('las que dejó trabadas la versión anterior se cierran sin repetir correos', () => {
  const datos = ceremonia({ a: {} }, {
    solicitudes_correo: {
      conEnvios: campana({ estado: 'en_proceso', enviados: 40 }),
      sinEnvios: campana({ estado: 'en_proceso' }),
    },
  });
  const s = servidor(datos);
  s.contexto.enviarCorreos();
  assert.strictEqual(s.enviados.length, 0);
  assert.strictEqual(datos.solicitudes_correo.conEnvios.estado, 'terminada');
  assert.strictEqual(datos.solicitudes_correo.sinEnvios.estado, 'error');
});

test('si a unos les llega y a otros no, termina y dice a cuántos no', () => {
  const datos = ceremonia({ a: {}, malo: {}, c: {} }, { solicitudes_correo: { s1: campana() } });
  const s = servidor(datos, { alEnviar: (p) => { if (p === 'malo@a.co') throw new Error('Invalid email'); } });
  s.contexto.enviarCorreos();
  const sol = datos.solicitudes_correo.s1;
  assert.deepStrictEqual([sol.estado, sol.enviados, sol.omitidos], ['terminada', 2, 1]);
  assert.ok(!s.registros.join('\n').includes('@a.co'), 'el registro no debe guardar correos de personas');
});

test('al acabarse el tiempo de ejecución lo que falta queda pendiente', () => {
  const datos = ceremonia({ a: {}, b: {}, c: {} }, { solicitudes_correo: { s1: campana() } });
  let s;
  s = servidor(datos, { alEnviar: () => { if (s.enviados.length === 1) s.contexto.INICIO_EJECUCION -= 5 * 60 * 1000; } });
  s.contexto.enviarCorreos();
  assert.strictEqual(s.enviados.length, 2);
  assert.strictEqual(datos.solicitudes_correo.s1.estado, 'pendiente');
  const s2 = servidor(datos);
  s2.contexto.enviarCorreos();
  assert.deepStrictEqual([s2.enviados.length, datos.solicitudes_correo.s1.estado], [1, 'terminada']);
});

test('dos vueltas a la vez no mandan el mismo correo dos veces', () => {
  const datos = ceremonia({ a: {}, b: {} }, { solicitudes_correo: { s1: campana() } });
  let s;
  s = servidor(datos, { alEnviar: () => s.contexto.enviarCorreos() }); // se cruza otra vuelta
  s.contexto.enviarCorreos();
  assert.strictEqual(s.enviados.length, 2);
  assert.ok(s.candado.libre, 'el candado debe quedar libre');
});

test('si un flujo falla, los otros salen y el candado se libera', () => {
  const datos = ceremonia({ a: {} }, { solicitudes_correo: { s1: campana() } });
  const s = servidor(datos);
  const buscar = s.contexto.buscarPor;
  s.contexto.buscarPor = (col, ...r) => { if (col === 'graduandos') throw new Error('HTTP 500'); return buscar(col, ...r); };
  s.contexto.enviarCorreos();
  assert.strictEqual(s.enviados.length, 1);
  assert.ok(s.candado.libre);
});

test('las pruebas manuales usan la propiedad CORREO_PRUEBA y el código no trae correos personales', () => {
  const s = servidor(ceremonia(), { propiedades: { CORREO_PRUEBA: 'yo@a.co' } });
  s.contexto.enviarPruebaInvitacion();
  s.contexto.enviarPruebaRegistro();
  assert.deepStrictEqual(s.enviados.map((e) => e.para), ['yo@a.co', 'yo@a.co']);
  s.contexto.probarRenderizador();
  assert.throws(() => servidor(ceremonia()).contexto.enviarPruebaInvitacion(), /CORREO_PRUEBA/);
  const fuente = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'Codigo.gs'), 'utf8');
  assert.ok(!/[\w.]+@(gmail|hotmail|outlook)\./.test(fuente));
});

test('los permisos son los mínimos: puede mandar correos, no leer el buzón', () => {
  const m = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'appsscript.json'), 'utf8'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/script.send_mail'));
  assert.ok(!m.oauthScopes.some((x) => /mail\.google\.com|gmail/.test(x)));
  const fuente = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'Codigo.gs'), 'utf8');
  assert.ok(!/GmailApp\./.test(fuente), 'GmailApp pediría permiso para leer todo el buzón');
});

test('PLANTILLA es una copia exacta de plantilla-invitacion.html', () => {
  const { contexto } = servidor();
  const vm = require('node:vm');
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'plantilla-invitacion.html'), 'utf8').replace(/\r\n/g, '\n');
  assert.strictEqual(vm.runInContext('PLANTILLA', contexto).replace(/\r\n/g, '\n'), html);
});

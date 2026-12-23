// Recorre las páginas públicas en un navegador real, con las cabeceras de
// seguridad (CSP) y las reglas REALES, contra los emuladores. Falla si el
// navegador bloquea algo de la propia página o si aparece un error de JS.
// Ver README.md para ejecutarlas.
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, collection, getDocs, query, where, Timestamp } from 'firebase/firestore';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5005';
const CAPTURAS = process.env.CAPTURAS; // carpeta opcional para guardar imágenes
// Los mismos archivos que sirve gstatic.com, tomados del paquete de npm.
const FIREBASE = process.env.FIREBASE_CDN || path.dirname(require.resolve('firebase-11/package.json'));
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });

const env = await initializeTestEnvironment({
  projectId: 'apolo-udes',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
});
const sembrar = (docs) => env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore();
  for (const [ruta, datos] of Object.entries(docs)) await setDoc(doc(db, ruta), datos);
});
const leer = async (ruta) => {
  let r;
  await env.withSecurityRulesDisabled(async (c) => { r = (await getDoc(doc(c.firestore(), ruta))).data(); });
  return r;
};
const invitadosDe = async (g) => {
  let r;
  await env.withSecurityRulesDisabled(async (c) => {
    r = (await getDocs(query(collection(c.firestore(), 'invitados'), where('graduandoId', '==', g)))).docs.map((d) => d.data());
  });
  return r;
};

await env.clearFirestore();
const evento = {
  // Medianoche en Colombia: en un celular con hora de México aún es el día 10.
  fechaCeremonia: Timestamp.fromDate(new Date('2030-12-11T05:00:00Z')),
  numeroCeremonia: 2, lugar: 'Auditorio Mayor', ciudad: 'Bucaramanga', horasPorFacultad: { Ingenierías: '07:00 PM' },
};
const pub = (extra = {}) => ({
  nombreCompleto: 'Ana Ruiz Peña', programa: 'Ingeniería de Sistemas', facultad: 'Ingenierías',
  invitadosPermitidos: 2, cuposUsados: 0, ...extra,
});
const inv = (extra = {}) => ({ graduandoId: 'g-ver', graduandoNombre: 'Ana Ruiz Peña', nombreInvitado: 'Luz Mar', estado: 'enviado', codigoQr: 'INV-ABC123', titularFecha: Timestamp.now(), titularVersion: '2026-12', ...extra });
// Recién registrado: el invitado todavía no abre su invitación.
const nuevo = (extra = {}) => { const { titularFecha, titularVersion, ...d } = inv(extra); return d; };
await sembrar({
  'configuracion/evento': evento,
  'graduandos/g-nuevo': { nombres: 'Ana' }, 'graduandos/g-errores': { nombres: 'Ana' },
  'graduandos_publico/g-nuevo': pub(), 'graduandos_publico/g-ver': pub({ cuposUsados: 1 }), 'graduandos_publico/g-errores': pub(),
  'graduandos_publico/g-vencido': pub({ inicioRegistro: Timestamp.fromMillis(Date.now() - 3600e3) }),
  'graduandos_publico/g-lleno': pub({ cuposUsados: 2 }),
  'graduandos_publico/g-raro': pub({ nombreCompleto: '<img src=x onerror=alert(1)>' }),
  'invitados/i-ver': inv(), 'invitados/i-sin': inv({ codigoQr: null }), 'invitados/i-no': inv({ codigoQr: 'INV-NO1' }),
  'invitados/i-anulado': inv({ estado: 'anulado' }), 'invitados/i-raro': inv({ nombreInvitado: '<img src=x onerror=alert(1)>' }),
  'invitados/i-nuevo': nuevo({ codigoQr: 'INV-NUEVO1' }), 'invitados/i-noaut': nuevo({ codigoQr: 'INV-NOAUT' }), 'invitados/i-raro2': nuevo({ codigoQr: 'INV-RARO2' }),
  'directivos/d1': { nombre: 'Dir Uno', cargo: 'Decano', facultad: 'Ingenierías', confirmacion: 'pendiente', codigoQr: 'DIR-1' },
});

// Chromium pide permiso para que una página hable con la red local; aquí los
// emuladores están en este mismo equipo.
const navegador = await chromium.launch({ executablePath: process.env.NAVEGADOR || undefined, args: ['--disable-features=LocalNetworkAccessChecks'] });
const casos = [];
const solo = process.env.SOLO;

// Una página nueva, conectada a los emuladores. `bloquear` simula una red que
// no deja llegar a los servidores de Google.
async function abrir(ruta, { bloquear = false, contexto = {} } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Bogota', locale: 'es-CO', ...contexto });
  const page = await ctx.newPage();
  const problemas = page.problemas = [];
  page.on('pageerror', (e) => problemas.push('error de JS: ' + e.message));
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) problemas.push('CSP: ' + m.text()); });
  page.on('dialog', (d) => { page.ultimoAviso = d.message(); d.accept(); });

  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => r.abort());
  if (!bloquear) {
    await page.route('https://www.gstatic.com/firebasejs/**', (r) => {
      const archivo = path.join(FIREBASE, path.basename(new URL(r.request().url()).pathname));
      let codigo = readFileSync(archivo, 'utf8');
      // Lo único que cambia frente a producción: a qué servidor se conecta.
      if (/firebase-app-check/.test(archivo)) codigo = 'export const initializeAppCheck=()=>{};export class ReCaptchaEnterpriseProvider{}';
      r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: codigo });
    });
  }
  await page.route(BASE + '/**', async (r) => {
    const resp = await r.fetch();
    const headers = { ...resp.headers() };
    const csp = headers['content-security-policy'];
    // La CSP publicada no permite el emulador: se agrega solo aquí.
    if (csp) headers['content-security-policy'] = csp.replace(/connect-src /, 'connect-src http://127.0.0.1:8080 http://127.0.0.1:9099 ');
    let body = await resp.body();
    if (/\/js\/(invitados|confirmar|directivos|mi-qr)\.js$/.test(r.request().url())) {
      const texto = body.toString('utf8');
      const nuevo = texto.replace(/import \{ getFirestore,/, 'import { connectFirestoreEmulator, getFirestore,')
        .replace(/const db = getFirestore\(app\);/, "$&\nconnectFirestoreEmulator(db, '127.0.0.1', 8080);");
      if (nuevo === texto) throw new Error('no se pudo conectar al emulador: ' + r.request().url());
      body = Buffer.from(nuevo);
    }
    await r.fulfill({ response: resp, headers, body });
  });
  const resp = await page.goto(BASE + ruta);
  return { page, ctx, problemas, resp };
}

function caso(nombre, ruta, opciones, fn) {
  if (typeof opciones === 'function') { fn = opciones; opciones = {}; }
  if (solo && !nombre.includes(solo)) return;
  casos.push(async () => {
    const { page, ctx, problemas, resp } = await abrir(ruta, opciones);
    try {
      page.setDefaultTimeout(opciones.espera || 12000);
      await fn(page, resp);
      if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nombre.replace(/[^a-záéíóúñ0-9]+/gi, '-').slice(0, 60) + '.png'), fullPage: true });
      if (problemas.length && !opciones.bloquear) throw new Error(problemas.join(' | '));
      return ['OK   ', nombre];
    } catch (e) {
      const visto = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 250);
      return ['FALLA', `${nombre} -> ${e.message.split('\n')[0]} ${problemas.join(' | ')}\n        se ve: ${visto}`];
    } finally { await ctx.close(); }
  });
}
const ver = (page, texto) => page.getByText(texto).filter({ visible: true }).first().waitFor();
const igual = (a, b, que) => { if (a !== b) throw new Error(`${que}: se esperaba ${b} y salió ${a}`); };

const PAGINAS = ['invitados', 'confirmar', 'directivos', 'mi-qr', 'restablecer', 'privacidad'];
for (const p of PAGINAS) {
  caso(`${p}.html: cabeceras de seguridad y sin errores`, `/${p}.html`, async (page, resp) => {
    const h = resp.headers();
    igual(h['x-frame-options'], 'DENY', 'x-frame-options');
    igual(h['x-content-type-options'], 'nosniff', 'nosniff');
    const csp = h['content-security-policy'] || '';
    const scripts = (/script-src ([^;]*)/.exec(csp) || [])[1] || '';
    if (!csp.startsWith("default-src 'none'") || /unsafe|\*/.test(scripts)) throw new Error('CSP floja: ' + csp);
    // Un script escrito dentro de la página (lo que haría un atacante) no corre.
    await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.colado=1'; document.head.append(s); });
    igual(await page.evaluate(() => window.colado), undefined, 'script inyectado');
    await page.waitForTimeout(200);
    // El aviso que deja ESE intento es lo esperado; cualquier otro es un error.
    const i = page.problemas.findIndex((t) => /inline script/.test(t));
    if (i > -1) page.problemas.splice(i, 1);
  });
}

const llenar = async (page, i, d) => {
  for (const [campo, valor] of Object.entries(d)) await page.fill(`#${campo}-${i}`, valor);
};
caso('registro completo: autorización, dos invitados y WhatsApp', '/invitados.html?id=g-nuevo', async (page) => {
  await page.click('#btn-empezar');
  await llenar(page, 1, { nombre: 'Luz Mar', correo: 'luz@ejemplo.com', documento: '1098765433' });
  await llenar(page, 2, { nombre: "José O'Connor", celular: '+57 300 123 4567', documento: '1098765434' });
  if (await page.isEnabled('#btn-enviar')) throw new Error('deja enviar sin autorizar');
  igual(await page.getAttribute('label:has(#autoriza) a, #formulario a[href="privacidad.html"]', 'href'), 'privacidad.html', 'enlace al aviso');
  await page.check('#autoriza');
  await page.click('#btn-enviar');
  await page.locator('#success').waitFor();
  igual(await page.locator('#lista-final li').count(), 2, 'invitados en la lista');
  const wa = await page.locator('#lista-final a.wa').nth(1).getAttribute('href');
  if (!wa.startsWith('https://wa.me/573001234567?text=')) throw new Error(wa);
  const lista = await invitadosDe('g-nuevo');
  igual(lista.length, 2, 'guardados');
  for (const x of lista) {
    igual(x.autorizacionVersion, '2026-12', 'versión');
    igual(x.autorizacionFecha.isEqual(x.fechaRegistro), true, 'fecha de autorización');
  }
  igual((await leer('graduandos_publico/g-nuevo')).cuposUsados, 2, 'contador');
});
caso('registro: datos malos se explican y no se guardan', '/invitados.html?id=g-errores', async (page) => {
  await page.click('#btn-empezar');
  await page.check('#autoriza');
  for (const [d, esperado] of [
    [{ nombre: 'Luz 123', correo: 'luz@ejemplo.com', documento: '1098765433' }, /nombre/],
    [{ nombre: 'Luz Mar', correo: 'luz@@x', documento: '1098765433' }, /correo/],
    [{ nombre: 'Luz Mar', correo: '', celular: '', documento: '1098765433' }, /al menos uno/],
    [{ nombre: 'Luz Mar', celular: '6076516500', documento: '1098765433' }, /celular/],
    [{ nombre: 'Luz Mar', celular: '3001234567', documento: '1111111111' }, /documento/],
  ]) {
    page.ultimoAviso = '';
    await llenar(page, 1, d);
    await page.click('#btn-enviar');
    if (!esperado.test(page.ultimoAviso)) throw new Error('aviso: ' + page.ultimoAviso);
  }
  igual((await invitadosDe('g-errores')).length, 0, 'guardados');
});
caso('registro con el tiempo vencido', '/invitados.html?id=g-vencido', (page) => page.locator('#error-card').waitFor());
caso('registro sin cupos', '/invitados.html?id=g-lleno', (page) => ver(page, 'No quedan cupos'));
caso('registro con enlace inventado', '/invitados.html?id=nada', (page) => ver(page, 'Enlace inválido'));
caso('registro: un nombre con HTML se muestra como texto', '/invitados.html?id=g-raro', async (page) => {
  await ver(page, '<img src=x onerror=alert(1)>');
  igual(page.ultimoAviso, undefined, 'alert');
});

caso('mi invitación: QR, fecha y hora', '/confirmar.html?id=i-ver', async (page) => {
  await ver(page, /miércoles, 11 de diciembre de 2030/);
  await ver(page, '7:00 p. m.');
  await page.locator('#qr canvas, #qr img').first().waitFor({ state: 'attached' });
});
caso('mi invitación desde un celular con hora de México: misma fecha y calendario correcto', '/confirmar.html?id=i-ver',
  { contexto: { timezoneId: 'America/Mexico_City' } }, async (page) => {
    await ver(page, /miércoles, 11 de diciembre de 2030/);
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#btn-calendario')]);
    const ics = readFileSync(await d.path(), 'utf8');
    if (!ics.includes('DTSTART:20301212T000000Z') || !ics.includes('DTEND:20301212T030000Z')) throw new Error(ics);
  });
caso('mi invitación: sin código todavía', '/confirmar.html?id=i-sin', (page) => ver(page, /está en camino/));
caso('mi invitación anulada', '/confirmar.html?id=i-anulado', (page) => ver(page, 'Invitación anulada'));
caso('avisar que no va: pregunta antes y guarda', '/confirmar.html?id=i-no&r=no', async (page) => {
  await ver(page, '¿Seguro que no podrá asistir?');
  igual((await leer('invitados/i-no')).confirmacion, undefined, 'antes de tocar');
  await page.click('#btn-no');
  await ver(page, 'Gracias por avisarnos');
  igual((await leer('invitados/i-no')).confirmacion, 'rechazado', 'guardado');
});
caso('directivo confirma y ve su QR', '/directivos.html?id=d1&r=si', async (page) => {
  const boton = page.getByRole('button', { name: /asistir/i }).filter({ visible: true }).first();
  await boton.click();
  await page.locator('#qr canvas, #qr img').first().waitFor({ state: 'attached' });
  igual((await leer('directivos/d1')).confirmacion, 'confirmado', 'guardado');
});

caso('invitación con QR: descarga la imagen y no pide confirmar', '/mi-qr.html?id=i-ver', async (page) => {
  await ver(page, 'INV-ABC123');
  igual(await page.getByText('confirmar ahora').count(), 0, 'pide confirmar');
  igual(await page.getByText('Avísenos').getAttribute('href'), 'confirmar.html?id=i-ver&r=no', 'enlace');
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar invitación' }).click()]);
  if (readFileSync(await d.path()).length < 50000) throw new Error('imagen vacía');
});
caso('invitación nueva: primero autoriza, queda la prueba y no se vuelve a pedir', '/mi-qr.html?id=i-nuevo', async (page) => {
  await ver(page, 'Autorizo y ver mi código');
  igual(await page.getByText('INV-NUEVO1').count(), 0, 'código antes de autorizar');
  await page.getByRole('button', { name: 'Autorizo y ver mi código' }).click();
  await ver(page, 'INV-NUEVO1');
  const inv = await leer('invitados/i-nuevo');
  igual(inv.titularVersion, '2026-12', 'versión');
  if (!inv.titularFecha) throw new Error('sin fecha');
  await page.reload();
  await ver(page, 'INV-NUEVO1');
});
caso('invitación nueva: no autoriza, se confirma y pide el borrado', '/mi-qr.html?id=i-noaut', async (page) => {
  await page.getByRole('button', { name: 'No autorizo: borren mis datos' }).click();
  await ver(page, /no podrá entrar a la ceremonia/);
  igual((await leer('invitados/i-noaut')).solicitaBorrado, undefined, 'antes de confirmar');
  await page.getByRole('button', { name: 'Sí, borren mis datos' }).click();
  await ver(page, 'Solicitud recibida');
  const inv = await leer('invitados/i-noaut');
  igual(inv.solicitaBorrado, true, 'solicitud');
  igual(inv.confirmacion, 'rechazado', 'confirmación');
  await page.reload();
  await ver(page, 'Solicitud recibida');
});
caso('mi invitación sin autorizar: no muestra el QR y lleva a autorizar', '/confirmar.html?id=i-raro2', async (page) => {
  igual(await page.locator('#enlace-codigo').filter({ visible: true }).getAttribute('href'), 'mi-qr.html?id=i-raro2', 'enlace');
  igual(await page.locator('#qr canvas, #qr img').count(), 0, 'QR');
});
caso('invitación: un nombre con HTML se muestra como texto', '/mi-qr.html?id=i-raro', async (page) => {
  await ver(page, '<img src=x onerror=alert(1)>');
  igual(page.ultimoAviso, undefined, 'alert');
});
caso('aviso de privacidad: lo que exige la ley', '/privacidad.html', async (page) => {
  for (const t of ['habeasdata@udes.edu.co', 'Superintendencia de Industria y Comercio', '30 días', 'Versión 2026-12']) await ver(page, t);
  const js = readFileSync(new URL('../web/js/invitados-validaciones.js', import.meta.url), 'utf8');
  const js2 = readFileSync(new URL('../web/js/autorizacion.js', import.meta.url), 'utf8');
  if (![js, js2].every((t) => t.includes("VERSION_AVISO = '2026-12'"))) throw new Error('la versión del aviso y la de invitados no coinciden');
});
for (const p of ['invitados', 'confirmar', 'directivos', 'mi-qr']) {
  caso(`${p}.html sin red: avisa a los 20 segundos`, `/${p}.html?id=x`, { bloquear: true, espera: 24000 }, (page) => ver(page, 'No se pudo cargar'));
}

// De a seis a la vez.
const resultados = [];
const cola = casos.map((c, i) => [c, i]);
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let x; (x = cola.shift());) resultados[x[1]] = await x[0]();
}));
for (const [r, t] of resultados) console.log(r, t);
await navegador.close();
await env.cleanup();
const fallas = resultados.filter(([r]) => r === 'FALLA').length;
console.log(`\n${resultados.length - fallas} de ${resultados.length} casos OK`);
process.exit(fallas ? 1 : 0);

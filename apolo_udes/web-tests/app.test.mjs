// Abre la app compilada (build/web, con --dart-define=EMULADOR=true) con la CSP
// real: entra como administrador y como operador, recorre las pantallas y abre
// el lector de QR con una cámara simulada. Falla si la CSP bloquea algo.
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5005';
const CAPTURAS = process.env.CAPTURAS;
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
// Sin internet hacia gstatic.com: copias locales de los mismos archivos.
const FIREBASE = process.env.FIREBASE_CDN_APP;
const CANVASKIT = process.env.CANVASKIT;
const TIPOS = { js: 'text/javascript', wasm: 'application/wasm', mjs: 'text/javascript' };

const navegador = await chromium.launch({
  executablePath: process.env.NAVEGADOR || undefined, // otro Chrome ya instalado
  args: ['--disable-features=LocalNetworkAccessChecks', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
let fallas = 0;
async function recorrer(nombre, correo, pantallas) {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, locale: 'es-CO', permissions: ['camera'] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const problemas = [];
  const pedidos = [];
  page.on('request', (r) => pedidos.push(r.url()));
  page.on('pageerror', (e) => problemas.push('JS: ' + e.message));
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) problemas.push('CSP: ' + m.text().slice(0, 300)); });
  const local = (r, archivo) => r.fulfill({
    contentType: TIPOS[archivo.split('.').pop()] || 'application/octet-stream',
    headers: { 'access-control-allow-origin': '*' }, body: readFileSync(archivo),
  });
  if (FIREBASE) await page.route('https://www.gstatic.com/firebasejs/**', (r) => local(r, path.join(FIREBASE, path.basename(new URL(r.request().url()).pathname))));
  if (CANVASKIT) await page.route('https://www.gstatic.com/flutter-canvaskit/**', (r) => local(r, path.join(CANVASKIT, new URL(r.request().url()).pathname.split('/').slice(3).join('/'))));
  if (FIREBASE) await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
  // La CSP publicada no permite los emuladores: se agregan solo aquí.
  await page.route(BASE + '/', async (r) => {
    const resp = await r.fetch();
    const headers = { ...resp.headers() };
    if (!headers['content-security-policy']) problemas.push('la app no trae CSP');
    headers['content-security-policy'] = headers['content-security-policy'].replace('connect-src ', 'connect-src http://localhost:8080 http://localhost:9099 ');
    await r.fulfill({ response: resp, headers });
  });
  try {
    await page.goto(BASE + '/');
    await page.locator('#carga').waitFor({ state: 'detached' });
    // Flutter dibuja en un lienzo: se activa su árbol de accesibilidad.
    await page.locator('flt-semantics-placeholder').evaluate((e) => e.click());
    const campos = page.locator('input');
    await campos.nth(1).waitFor();
    await campos.nth(0).click(); await page.keyboard.type(correo, { delay: 25 });
    await campos.nth(1).click(); await page.keyboard.type('Prueba-Apolo-2026', { delay: 25 });
    await page.keyboard.press('Enter');
    for (const [boton, espera] of pantallas) {
      if (boton) await page.getByRole('button', { name: boton }).first().click();
      await page.getByRole('button', { name: espera }).or(page.getByText(espera)).first().waitFor({ state: 'attached' });
      await page.waitForTimeout(1500);
      if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, `app-${nombre}-${String(boton || 'inicio').replace(/\W+/g, '')}.png`) });
    }
    const afuera = [...new Set(pedidos.map((u) => new URL(u)).filter((u) => /^http/.test(u.protocol)).map((u) => u.host))]
      .filter((h) => !/^(127\.0\.0\.1|localhost)|(^|\.)(gstatic|google|googleapis)\.com$/.test(h));
    if (afuera.length) problemas.push('pide archivos a: ' + afuera.join(', '));
    if (problemas.length) throw new Error([...new Set(problemas)].join('\n   '));
    if (nombre === 'operador' && !pedidos.some((u) => u.endsWith('/js/zxing.min.js'))) throw new Error('no cargó el lector de QR');
    console.log('OK   ', nombre);
  } catch (e) {
    fallas++;
    console.log('FALLA', nombre, e.message.slice(0, 1500), '\n   ', [...new Set(problemas)].join('\n    '));
    if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, `app-${nombre}-falla.png`) });
    if (process.env.VER) console.log(await page.locator('flt-semantics-host').innerText().catch(() => ''), (await page.getByRole('button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label') || b.textContent))).join(' | '));
  } finally { await ctx.close(); }
}
await Promise.all([
  recorrer('administrador', 'admin@prueba.test', [
    [null, /^Graduandos/], [/^Graduandos/, /Agregar graduando/], [/^Invitados/, /^Invitados/], [/^Directivos/, /Agregar directivo|Nuevo directivo/],
    [/^Hist/, /^Hist/], [/^Ajustes/, /Finalizar ceremonia/],
  ]),
  recorrer('operador', 'operador@prueba.test', [[null, /Encender cámara/], [/Encender cámara/, /Apunta al código/]]),
]);
await navegador.close();
process.exit(fallas ? 1 : 0);

// Abre la app compilada (build/web-pruebas, hecha con
// --dart-define=EMULADOR=true: nunca se publica) con la CSP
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
// Flutter puede perder letras mientras termina de armar el campo: se revisa lo
// escrito y, si no quedó igual, se escribe de nuevo.
async function escribir(page, campo, texto) {
  for (let i = 0; i < 4; i++) {
    await campo.click();
    await page.waitForTimeout(200);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(texto, { delay: 25 });
    await page.waitForTimeout(300);
    if (await campo.inputValue() === texto) return;
  }
  throw new Error('no se pudo escribir en el campo');
}
// La entrada como la vive el operador, digitando en vez de leer con la cámara
// (los datos los pone admin-scripts/sembrar-emulador.js).
async function entrada(page) {
  for (const [codigo, espera, nombre] of [
    // Nunca dos veces seguidas la misma respuesta: así no se confunde la de
    // ahora con la anterior, que se queda en pantalla.
    ['QR10ABCDEF', /Puede ingresar/, 'Madre de María'],
    ['QR10ABCDEF', /Código ya utilizado/],
    ['QR40ABCDEF', /Puede ingresar/, 'Madre de Laura'], // registrada, sin responder nada
    ['63000100', /Código ya utilizado/], // la cédula de la primera invitación
    ['63000200', /Puede ingresar/, 'Madre de Jo'], // por cédula
    ['QR51ABCDEF', /No puede ingresar/], // avisó que no va
    ['QR20ABCDEF', /Código ya utilizado/], // el QR de quien entró con cédula
    ['NOEXISTE99', /No puede ingresar/],
  ]) {
    await escribir(page, page.locator('input').last(), codigo);
    await page.keyboard.press('Enter');
    try {
      await page.getByText(espera).first().waitFor({ state: 'attached', timeout: 6000 });
      if (nombre) await page.getByText(nombre).first().waitFor({ state: 'attached', timeout: 6000 });
    } catch (e) {
      throw new Error(`al validar ${codigo} no salió ${espera}`);
    }
    if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, `entrada-${codigo}.png`) });
  }
}
// El emulador de Auth no tiene códigos de una app (TOTP): se contesta como lo
// hace Firebase, con las sesiones reales del emulador. La marca del segundo
// paso va en el token, y las reglas de Firestore la exigen de verdad.
async function simularDosPasos(page) {
  let tokens;
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await page.route(/accounts:signInWithPassword/, async (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    const datos = await (await r.fetch()).json();
    if (!datos.idToken) return json(r, datos, 400);
    tokens = datos;
    return json(r, { localId: datos.localId, email: datos.email, mfaPendingCredential: 'pendiente',
      mfaInfo: [{ mfaEnrollmentId: 'f1', displayName: 'App', enrolledAt: new Date().toISOString(), totpInfo: {} }] });
  });
  await page.route(/accounts\/mfaSignIn:finalize/, (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const { mfaPendingCredential, totpVerificationInfo } = r.request().postDataJSON();
    if (mfaPendingCredential !== 'pendiente' || totpVerificationInfo.verificationCode !== '123456') {
      return json(r, { error: { code: 400, message: 'INVALID_CODE' } }, 400);
    }
    const [cabeza, cuerpo] = tokens.idToken.split('.');
    const c = JSON.parse(Buffer.from(cuerpo, 'base64url'));
    c.firebase = { ...c.firebase, sign_in_second_factor: 'totp', second_factor_identifier: 'f1' };
    return json(r, { idToken: [cabeza, Buffer.from(JSON.stringify(c)).toString('base64url'), ''].join('.'), refreshToken: tokens.refreshToken });
  });
}
async function recorrer(nombre, correo, pantallas, despues, antes) {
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
  if (antes) await antes(page);
  try {
    await page.goto(BASE + '/');
    await page.locator('#carga').waitFor({ state: 'detached' });
    // Flutter dibuja en un lienzo: se activa su árbol de accesibilidad.
    await page.locator('flt-semantics-placeholder').evaluate((e) => e.click());
    const campos = page.locator('input');
    await campos.nth(1).waitFor();
    await escribir(page, campos.nth(0), correo);
    await escribir(page, campos.nth(1), 'Prueba-Apolo-2026');
    await page.keyboard.press('Enter');
    for (const [boton, espera] of pantallas) {
      if (boton) await page.getByRole('button', { name: boton }).first().click();
      await page.getByRole('button', { name: espera }).or(page.getByText(espera)).first().waitFor({ state: 'attached' });
      await page.waitForTimeout(1500);
      if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, `app-${nombre}-${String(boton || 'inicio').replace(/\W+/g, '')}.png`) });
    }
    if (despues) await despues(page);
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
  recorrer('dos pasos', 'dospasos@prueba.test', [[null, /Código de verificación/]], async (page) => {
    await escribir(page, page.locator('input').last(), '99999');
    await page.keyboard.type('9');
    await page.getByText(/Código incorrecto/).first().waitFor({ state: 'attached' });
    await escribir(page, page.locator('input').last(), '12345');
    await page.keyboard.type('6');
    await page.getByRole('button', { name: /^Graduandos/ }).first().click();
    // Los datos llegan: las reglas aceptaron la sesión con segundo paso.
    await page.getByRole('button', { name: 'Eliminar' }).first().waitFor({ state: 'attached' });
  }, simularDosPasos),
  recorrer('operador', 'operador@prueba.test', [[null, /Encender cámara/], [/Encender cámara/, /Apunta al código/]], entrada),
]);
await navegador.close();
process.exit(fallas ? 1 : 0);

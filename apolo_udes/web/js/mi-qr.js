// "09:30 AM" (como lo guarda la app) -> "9:30 a. m.". Si no se entiende, igual.
function horaLegible(texto) {
  const m = /^(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?$/i.exec((texto || '').trim());
  if (!m) return texto;
  return Number(m[1]) + ':' + m[2] + (m[3].toLowerCase() === 'a' ? ' a. m.' : ' p. m.');
}

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app-check.js';
import { getFirestore, doc, getDoc }
  from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js';
import { yaAutorizo, autorizar, pedirBorrado } from './autorizacion.js';

const app = initializeApp({
  apiKey: "AIzaSyDMcbZf2eIQrwt9mFeuui8MjD1RxynNQcQ",
  authDomain: "apolo-udes.firebaseapp.com",
  projectId: "apolo-udes",
  storageBucket: "apolo-udes.firebasestorage.app",
  messagingSenderId: "588093325085",
  appId: "1:588093325085:web:d4ebd8d59be913f4032bf4"
});
// App Check: Firestore solo responde a esta página, no a scripts que
// copien la configuración. Clave del sitio de reCAPTCHA (Fraud Defense,
// antes Enterprise; no es secreta). Vacía = desactivado. Ver docs/seguridad/FORTALECIMIENTO.md.
const CLAVE_RECAPTCHA = '6LdIWEAuAAAAANWJ_GzORgUuXy7Flg9fuvy8CSXY';
if (CLAVE_RECAPTCHA) {
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(CLAVE_RECAPTCHA), isTokenAutoRefreshEnabled: true });
}
const db = getFirestore(app);

const card = document.getElementById('card');
const params = new URLSearchParams(location.search);
const id = params.get('id');
// Invitados (por defecto) o directivos (?tipo=directivo)
const esDirectivo = params.get('tipo') === 'directivo';

// Todo el texto se inserta con textContent: nada escrito por usuarios se
// interpreta como HTML.
function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

function mostrarError(titulo, texto) {
  card.replaceChildren(
    el('span', 'cinta', 'INVITACIÓN'),
    el('p', 'error-titulo', titulo),
    el('p', 'indicacion', texto),
  );
}

// Datos de la ceremonia desde configuracion/evento, que las reglas dejan
// leer sin iniciar sesión. Si falta algo, esa casilla no se muestra: el
// código de acceso no depende de estos datos.
async function datosDeLaCeremonia(inv) {
  let conf = {};
  try {
    const snap = await getDoc(doc(db, 'configuracion', 'evento'));
    if (snap.exists()) conf = snap.data();
  } catch (e) {
    console.warn('No se pudo cargar la configuración del evento', e);
  }
  // La hora depende de la facultad: en directivos viene en su registro y
  // en invitados se busca en el espejo público del graduando.
  let facultad = inv.facultad || '';
  if (!facultad && inv.graduandoId) {
    try {
      const g = await getDoc(doc(db, 'graduandos_publico', inv.graduandoId));
      if (g.exists()) facultad = g.data().facultad || '';
    } catch (e) {
      console.warn('No se pudo cargar la facultad del graduando', e);
    }
  }
  const ts = conf.fechaCeremonia;
  const f = ts && typeof ts.toDate === 'function' ? ts.toDate() : null;
  const hora = (conf.horasPorFacultad || {})[facultad];
  return {
    ceremonia: Number.isInteger(conf.numeroCeremonia) ? 'N.º ' + conf.numeroCeremonia : '',
    fecha: f ? f.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', timeZone: 'America/Bogota' }) : '',
    dia: f ? f.toLocaleDateString('es-CO', { weekday: 'long', timeZone: 'America/Bogota' }) : '',
    hora: hora ? horaLegible(hora) : '',
    lugar: conf.lugar ? conf.lugar + (conf.ciudad ? ' · ' + conf.ciudad : '') : '',
  };
}

// Fila Ceremonia / Fecha / Hora y, debajo, Lugar: solo lo que tenga dato.
function bloqueDatos(d) {
  const frag = document.createDocumentFragment();
  const celdas = [['Ceremonia', d.ceremonia], ['Fecha', d.fecha, d.dia], ['Hora', d.hora]]
    .filter((c) => c[1]);
  if (celdas.length) {
    const fila = el('div', 'datos');
    fila.style.gridTemplateColumns = `repeat(${celdas.length},1fr)`;
    for (const [t, v, extra] of celdas) {
      const c = el('div');
      c.append(el('span', 'etiqueta', t));
      const val = el('span', 'valor', v);
      if (extra) val.append(el('small', null, extra));
      c.append(val);
      fila.append(c);
    }
    frag.append(fila);
  }
  if (d.lugar) {
    const l = el('div', 'lugar');
    l.append(el('span', 'etiqueta', 'Lugar'), el('span', 'valor', d.lugar));
    frag.append(l);
  }
  return frag;
}

// Antes del código, el invitado acepta el uso de sus datos. Se pregunta una
// sola vez. Devuelve cuando acepta; si no acepta, se queda en su mensaje.
function pedirAutorizacion(inv) {
  return new Promise((aceptada) => {
    const enlace = el('a', null, 'aviso de privacidad');
    enlace.href = 'privacidad.html';
    enlace.target = '_blank';
    enlace.rel = 'noopener';
    const texto = el('p', 'indicacion');
    texto.append((inv.graduandoNombre || 'Un graduando') + ' nos dio su nombre, su documento y su correo o celular ' +
      'para invitarle. La UDES los usa solo para enviarle la invitación y controlar la entrada, y los borra ' +
      'a más tardar 30 días después de la ceremonia. Lea el ', enlace, '.');
    const si = el('button', 'boton', 'Autorizo y ver mi código');
    si.type = 'button';
    const no = el('button', 'enlace-boton', 'No autorizo: borren mis datos');
    no.type = 'button';
    const error = el('p', 'indicacion');
    error.setAttribute('role', 'alert');

    const intentar = async (boton, accion, luego) => {
      si.disabled = no.disabled = true;
      error.textContent = '';
      try {
        await accion();
        luego();
      } catch (e) {
        console.error(e);
        error.textContent = 'No se pudo guardar. Revise su conexión e inténtelo de nuevo.';
        si.disabled = no.disabled = false;
        boton.focus();
      }
    };
    si.addEventListener('click', () => intentar(si, () => autorizar(db, id), aceptada));
    no.addEventListener('click', () => {
      if (no.dataset.seguro !== 'si') {
        no.dataset.seguro = 'si';
        no.textContent = 'Sí, borren mis datos';
        error.textContent = 'Sin sus datos no podrá entrar a la ceremonia. Si está de acuerdo, tóquelo otra vez.';
        return;
      }
      intentar(no, () => pedirBorrado(db, id), () => mostrarError('Solicitud recibida',
        'Su código ya no sirve y borraremos sus datos en máximo 15 días hábiles. Si cambia de opinión, escriba a habeasdata@udes.edu.co.'));
    });

    card.replaceChildren(
      el('span', 'cinta', 'INVITACIÓN'),
      el('p', 'para', 'Invitación personal para'),
      el('p', 'nombre', inv.nombreInvitado || ''),
      texto, si, no, error,
    );
  });
}

async function cargar() {
  if (!id) return mostrarError('Enlace inválido', 'Verifique el enlace que recibió.');

  let snap;
  try {
    snap = await getDoc(doc(db, esDirectivo ? 'directivos' : 'invitados', id));
  } catch (e) {
    console.error(e);
    return mostrarError('No se pudo cargar', 'Revise su conexión e inténtelo de nuevo.');
  }
  if (!snap.exists()) return mostrarError('Enlace inválido', 'Esta invitación no existe.');

  const inv = snap.data();

  if (inv.estado === 'anulado') {
    return mostrarError('Invitación anulada', 'Esta invitación ya no es válida. Comuníquese con la universidad.');
  }
  if (!esDirectivo && inv.solicitaBorrado) {
    return mostrarError('Solicitud recibida', 'Usted pidió que borremos sus datos. Si cambió de opinión, escriba a habeasdata@udes.edu.co.');
  }
  if (!esDirectivo && !yaAutorizo(inv) && inv.confirmacion !== 'rechazado') await pedirAutorizacion(inv);
  if (!inv.codigoQr) {
    return mostrarError('Aún no está lista', 'Su código se está generando. Vuelva a abrir este enlace en unos minutos.');
  }

  const qr = el('div');
  qr.id = 'qr';
  new QRCode(qr, {
    text: inv.codigoQr,
    width: 440,
    height: 440,
    colorDark: '#1b3463',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M,
  });
  const marcoQr = el('div', 'marco-qr');
  marcoQr.append(qr);

  let aviso;
  if (inv.confirmacion === 'confirmado') {
    aviso = el('div', 'aviso ok', 'Asistencia confirmada. Este código es válido para una persona.');
  } else if (inv.confirmacion === 'rechazado') {
    aviso = el('div', 'aviso error', 'Usted indicó que no asistirá, así que este código no dará acceso.');
  } else if (!esDirectivo) {
    // Registrarse ya cuenta como confirmación: el código sirve sin hacer
    // nada más. Solo se le pide avisar si no puede ir.
    aviso = el('div', 'aviso ok', 'Su código ya está activo y es válido para una persona. ');
    const a = el('a', null, '¿No podrá ir? Avísenos');
    a.href = 'confirmar.html?id=' + encodeURIComponent(id) + '&r=no';
    aviso.append(a);
  } else {
    aviso = el('div', 'aviso pendiente');
    aviso.append('Aún no ha confirmado su asistencia: ');
    const a = el('a', null, 'confirmar ahora');
    a.href = 'directivos.html?id=' + encodeURIComponent(id) + '&r=si';
    aviso.append(a);
  }

  const datos = await datosDeLaCeremonia(inv);
  const nombre = (esDirectivo ? inv.nombre : inv.nombreInvitado) || '';
  const detalle = esDirectivo ? (inv.cargo || '') : 'en nombre de ' + (inv.graduandoNombre || '');

  const titulo = el('h1', 'titulo', 'Ceremonia de ');
  titulo.append(el('span', null, 'Graduación'));
  const sep = el('div', 'separador');
  sep.innerHTML = '<svg width="34" height="26" aria-hidden="true"><use href="#birrete"/></svg>'; // fijo, sin datos

  const descargar = el('button', 'boton', 'Descargar invitación');
  descargar.type = 'button';
  descargar.addEventListener('click', () =>
    descargarImagen(qr, { nombre, detalle, codigo: inv.codigoQr, datos }));

  card.replaceChildren(
    el('span', 'cinta', 'INVITACIÓN'),
    titulo,
    el('p', 'para', esDirectivo ? 'Invitación especial para' : 'Invitación personal para'),
    el('p', 'nombre', nombre),
    el('p', 'detalle', detalle),
    sep,
    bloqueDatos(datos),
    marcoQr,
    el('p', 'codigo', inv.codigoQr),
    el('p', 'indicacion', 'Presente este código al ingresar, impreso o desde su celular. Es personal y válido para una sola entrada.'),
    aviso,
    descargar,
  );
}

// ── Invitación descargable (PNG) ──────────────────────────────────────
// Se dibuja aquí mismo con el MISMO diseño de la página y del correo: marco
// azul con filete dorado, tarjeta crema, esquinas, cinta y título
// caligráfico. Nada sale del celular.
function cargarImagen(src) {
  return new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
}

function esquina(g, x, y, sx, sy, k) {
  g.save();
  g.translate(x, y); g.scale(sx * k, sy * k);
  g.strokeStyle = '#b8975a'; g.lineWidth = 1 / k * 1.6;
  g.beginPath();
  g.moveTo(2, 62); g.lineTo(2, 2); g.lineTo(62, 2);
  g.moveTo(8, 62); g.lineTo(8, 8); g.lineTo(62, 8);
  g.moveTo(14, 40); g.lineTo(14, 14); g.lineTo(40, 14);
  g.moveTo(8, 8); g.lineTo(20, 20);
  g.stroke();
  g.restore();
}

function birrete(g, cx, cy, k) {
  g.save();
  g.translate(cx - 17 * k, cy - 13 * k); g.scale(k, k);
  g.fillStyle = '#a6833f';
  g.fill(new Path2D('M9 11.5v6.2c0 2.3 3.6 4.1 8 4.1s8-1.8 8-4.1v-6.2L17 15z'));
  const tapa = new Path2D('M17 3 L33 9.5 L17 16 L1 9.5 Z');
  g.fillStyle = '#c2a05a'; g.fill(tapa);
  g.strokeStyle = '#8f6f33'; g.lineWidth = 0.6; g.stroke(tapa);
  g.lineWidth = 0.9; g.stroke(new Path2D('M17 9.5 L27.5 13.2 V20'));
  g.fillStyle = '#8f6f33'; g.fill(new Path2D('M26.3 20h2.4l-0.5 3.6h-1.4z'));
  g.restore();
}

async function descargarImagen(qr, { nombre, detalle, codigo, datos }) {
  const origen = qr.querySelector('canvas') || qr.querySelector('img');
  if (!origen) return;
  // Que las letras del diseño estén cargadas antes de dibujar.
  try {
    await Promise.all([
      document.fonts.load('64px "Pinyon Script"'),
      document.fonts.load('500 40px "Cormorant Garamond"'),
      document.fonts.load('italic 24px "Cormorant Garamond"'),
      document.fonts.load('600 18px Montserrat'),
    ]);
  } catch (e) { /* si no cargan, se usa la letra del sistema */ }
  const logos = await cargarImagen('assets/logos-udes-azul.png');

  const W = 1080, H = 1800, M = 30;           // lienzo y marco azul
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const SERIF = '"Cormorant Garamond", Georgia, serif';
  const SANS = 'Montserrat, Arial, sans-serif';
  const centro = W / 2;

  // Marco azul con filetes dorados y tarjeta crema
  g.fillStyle = '#1b3463'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#b8975a'; g.fillRect(0, 0, W, 8); g.fillRect(0, H - 8, W, 8);
  const tx = M, ty = M + 8, tw = W - 2 * M, th = H - 2 * M - 16;
  g.fillStyle = '#fbf8f1'; g.fillRect(tx, ty, tw, th);
  g.strokeStyle = '#b8975a'; g.lineWidth = 2; g.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);
  const k = 1.6, e = 12;
  esquina(g, tx + e, ty + e, 1, 1, k);
  esquina(g, tx + tw - e, ty + e, -1, 1, k);
  esquina(g, tx + e, ty + th - e, 1, -1, k);
  esquina(g, tx + tw - e, ty + th - e, -1, -1, k);

  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  let y = ty + 120;

  // Cinta dorada "INVITACIÓN"
  g.font = `600 20px ${SANS}`;
  if ('letterSpacing' in g) g.letterSpacing = '8px';
  const cintaTxt = 'INVITACIÓN';
  const cw = g.measureText(cintaTxt).width + 70, ch = 50;
  const grad = g.createLinearGradient(centro - cw / 2, 0, centro + cw / 2, 0);
  [[0, '#9c7a3c'], [0.35, '#e3c983'], [0.6, '#b8954f'], [0.8, '#ecd497'], [1, '#a8853f']]
    .forEach(([o, col]) => grad.addColorStop(o, col));
  g.fillStyle = grad; g.fillRect(centro - cw / 2, y - ch / 2 - 8, cw, ch);
  g.fillStyle = '#2c2210'; g.fillText(cintaTxt, centro + 4, y + 6);
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  // Título caligráfico en dos colores
  y += 130;
  g.font = `92px "Pinyon Script", cursive`;
  const t1 = 'Ceremonia de ', t2 = 'Graduación';
  const w1 = g.measureText(t1).width, w2 = g.measureText(t2).width;
  g.textAlign = 'left';
  g.fillStyle = '#1b3463'; g.fillText(t1, centro - (w1 + w2) / 2, y);
  g.fillStyle = '#a6833f'; g.fillText(t2, centro - (w1 + w2) / 2 + w1, y);
  g.textAlign = 'center';

  // Para quién
  y += 90;
  g.fillStyle = '#6b6b6b'; g.font = `italic 32px ${SERIF}`;
  g.fillText('Invitación personal para', centro, y);
  y += 70;
  g.fillStyle = '#1b3463'; g.font = `500 62px ${SERIF}`;
  g.fillText(nombre, centro, y, tw - 120);
  y += 48;
  g.fillStyle = '#5d5d5d'; g.font = `500 24px ${SANS}`;
  g.fillText(detalle, centro, y, tw - 120);

  // Separador con birrete
  y += 60;
  g.strokeStyle = '#d3bf93'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(centro - 200, y); g.lineTo(centro - 50, y);
  g.moveTo(centro + 50, y); g.lineTo(centro + 200, y); g.stroke();
  birrete(g, centro, y, 2.2);

  // Ceremonia / Fecha / Hora y Lugar
  const celdas = [['CEREMONIA', datos.ceremonia], ['FECHA', datos.fecha, datos.dia], ['HORA', datos.hora]]
    .filter((x) => x[1]);
  if (celdas.length) {
    y += 80;
    const ancho = Math.min(300, (tw - 120) / celdas.length);
    const x0 = centro - (ancho * celdas.length) / 2;
    celdas.forEach(([t, v, extra], i) => {
      const cx = x0 + ancho * i + ancho / 2;
      if (i > 0) {
        g.strokeStyle = '#e2d6b8'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x0 + ancho * i, y - 30); g.lineTo(x0 + ancho * i, y + 60); g.stroke();
      }
      g.fillStyle = '#7a5f2f'; g.font = `600 20px ${SANS}`;
      g.fillText(t, cx, y);
      g.fillStyle = '#1b3463'; g.font = `500 38px ${SERIF}`;
      g.fillText(v, cx, y + 46, ancho - 20);
      if (extra) { g.fillStyle = '#6b6b6b'; g.font = `italic 26px ${SERIF}`; g.fillText(extra, cx, y + 80, ancho - 20); }
    });
    y += 90;
  }
  if (datos.lugar) {
    y += 50;
    g.fillStyle = '#7a5f2f'; g.font = `600 20px ${SANS}`; g.fillText('LUGAR', centro, y);
    g.fillStyle = '#1b3463'; g.font = `500 36px ${SERIF}`; g.fillText(datos.lugar, centro, y + 44, tw - 140);
    y += 44;
  }

  // QR con doble filete dorado
  const lado = 440, pad = 26;
  y += 50;
  const qx = centro - lado / 2 - pad, qy = y;
  g.fillStyle = '#ffffff'; g.fillRect(qx - 12, qy - 12, lado + 2 * pad + 24, lado + 2 * pad + 24);
  g.strokeStyle = '#e2d6b8'; g.lineWidth = 2; g.strokeRect(qx - 12, qy - 12, lado + 2 * pad + 24, lado + 2 * pad + 24);
  g.strokeStyle = '#b8975a'; g.lineWidth = 4; g.strokeRect(qx, qy, lado + 2 * pad, lado + 2 * pad);
  g.imageSmoothingEnabled = false;
  g.drawImage(origen, qx + pad, qy + pad, lado, lado);
  y = qy + lado + 2 * pad + 60;

  g.fillStyle = '#1b3463'; g.font = `700 26px Consolas, "Courier New", monospace`;
  g.fillText(codigo, centro, y, tw - 120);
  y += 50;
  g.fillStyle = '#6b6b6b'; g.font = `italic 28px ${SERIF}`;
  g.fillText('Presente este código al ingresar, impreso o desde su celular.', centro, y, tw - 120);
  g.fillText('Es personal y válido para una sola entrada.', centro, y + 36, tw - 120);

  // Logos institucionales al pie
  if (logos) {
    const lw = 620, lh = lw * logos.height / logos.width;
    g.imageSmoothingEnabled = true;
    g.drawImage(logos, centro - lw / 2, ty + th - lh - 70, lw, lh);
  }

  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = 'invitacion-udes.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

cargar();

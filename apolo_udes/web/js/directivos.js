import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app-check.js';
import { getFirestore, doc, getDoc, updateDoc, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyDMcbZf2eIQrwt9mFeuui8MjD1RxynNQcQ",
  authDomain: "apolo-udes.firebaseapp.com",
  projectId: "apolo-udes",
  storageBucket: "apolo-udes.firebasestorage.app",
  messagingSenderId: "588093325085",
  appId: "1:588093325085:web:d4ebd8d59be913f4032bf4"
};

const app = initializeApp(firebaseConfig);
// App Check: Firestore solo responde a esta página, no a scripts que
// copien la configuración. Clave del sitio de reCAPTCHA (Fraud Defense,
// antes Enterprise; no es secreta). Vacía = desactivado. Ver docs/seguridad/FORTALECIMIENTO.md.
const CLAVE_RECAPTCHA = '6LdIWEAuAAAAANWJ_GzORgUuXy7Flg9fuvy8CSXY';
if (CLAVE_RECAPTCHA) {
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(CLAVE_RECAPTCHA), isTokenAutoRefreshEnabled: true });
}
const db = getFirestore(app);
const params = new URLSearchParams(window.location.search);
const directivoId = params.get('id');
const respuesta = params.get('r'); // 'si' | 'no' (viene de los botones del correo)

// Duración que se pone en el calendario. Es un estimado: cámbielo aquí si
// la universidad publica otra.
const DURACION_HORAS = 3;

let directivo = {};
let evento = {};   // fecha, hora y lugar ya listos para mostrar

// ── Vistas ──
// Solo se ve una tarjeta a la vez. Al cambiar, el foco pasa al título de
// la nueva tarjeta y se anuncia a los lectores de pantalla.
function mostrar(id, anuncio) {
  for (const v of ['vista-cargando', 'vista-pregunta', 'vista-confirmado', 'vista-rechazado', 'vista-error']) {
    document.getElementById(v).hidden = v !== id;
  }
  const titulo = document.querySelector('#' + id + ' [tabindex="-1"]');
  if (titulo) titulo.focus();
  if (anuncio) document.getElementById('anuncio').textContent = anuncio;
  window.scrollTo({ top: 0 });
}

function mostrarError(titulo, texto) {
  document.getElementById('error-titulo').textContent = titulo;
  document.getElementById('error-texto').textContent = texto;
  mostrar('vista-error', titulo);
}

// ── Datos del evento (fecha, hora, lugar) ──
// Se arman con DOM y textContent: ningún dato pasa por innerHTML.
function filaDato(etiqueta, valor, iconoPath) {
  const fila = document.createElement('div');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '18'); svg.setAttribute('height', '18');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', '#7a5f2f');
  svg.setAttribute('stroke-width', '1.6'); svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', iconoPath);
  svg.appendChild(p);
  const caja = document.createElement('div');
  const dt = document.createElement('dt'); dt.className = 'etiqueta'; dt.textContent = etiqueta;
  const dd = document.createElement('dd'); dd.textContent = valor;
  caja.append(dt, dd);
  fila.append(svg, caja);
  return fila;
}

function pintarDatos(idLista) {
  const lista = document.getElementById(idLista);
  lista.replaceChildren(
    filaDato('Fecha', evento.fechaTexto, 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4'),
    filaDato('Hora', evento.hora ? horaLegible(evento.hora) : 'Por confirmar', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2'),
    filaDato('Lugar', evento.lugar, 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5')
  );
}

// ── QR ──
function pintarQr(codigo) {
  const caja = document.getElementById('qr');
  caja.replaceChildren(); // por si se llama dos veces
  new QRCode(caja, {
    text: codigo, width: 200, height: 200,
    colorDark: '#0F2347', colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.H,
  });
  document.getElementById('qr-texto').textContent = codigo;
}

// ── Calendario (.ics) y mapa ──
// "09:30 AM", "9:30 a. m." o "14:00" -> [horas, minutos]. null si no se entiende.
// "09:30 AM" (como lo guarda la app) -> "9:30 a. m.". Si no se entiende, igual.
function horaLegible(texto) {
  const m = /^(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?$/i.exec((texto || '').trim());
  if (!m) return texto;
  return Number(m[1]) + ':' + m[2] + (m[3].toLowerCase() === 'a' ? ' a. m.' : ' p. m.');
}

function leerHora(texto) {
  const m = /(\d{1,2}):(\d{2})\s*([ap])?/i.exec(texto || '');
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const sufijo = (m[3] || '').toLowerCase();
  if (sufijo === 'p' && h < 12) h += 12;
  if (sufijo === 'a' && h === 12) h = 0;
  return [h, min];
}

function dosDigitos(n) { return String(n).padStart(2, '0'); }

// Siempre en hora universal ("Z"): así el calendario del celular la muestra
// bien en cualquier país.
function fechaIcs(d) {
  return d.getUTCFullYear() + dosDigitos(d.getUTCMonth() + 1) + dosDigitos(d.getUTCDate()) +
    'T' + dosDigitos(d.getUTCHours()) + dosDigitos(d.getUTCMinutes()) + '00Z';
}

function prepararBotones() {
  // Cómo llegar: búsqueda del lugar en Google Maps.
  document.getElementById('btn-mapa').href =
    'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(evento.lugarMapa);

  // Agregar al calendario: solo si hay fecha y hora de verdad.
  const hm = leerHora(evento.hora);
  if (!evento.fecha || !hm) return;
  // La ceremonia es en Colombia (UTC-5) aunque el celular esté en otro país.
  const dia = new Date(evento.fecha.getTime() - 5 * 3600 * 1000);
  const inicio = new Date(Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate(), hm[0] + 5, hm[1]));
  const fin = new Date(inicio.getTime() + DURACION_HORAS * 3600 * 1000);
  const btn = document.getElementById('btn-calendario');
  btn.hidden = false;
  btn.onclick = () => {
    const limpiar = (t) => String(t).replace(/[\\,;]/g, (c) => '\\' + c).replace(/\n/g, ' ');
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UDES//Apolo//ES',
      'BEGIN:VEVENT',
      'UID:' + directivoId + '@apolo-udes',
      'DTSTAMP:' + fechaIcs(new Date()),
      'DTSTART:' + fechaIcs(inicio),
      'DTEND:' + fechaIcs(fin),
      'SUMMARY:' + limpiar('Ceremonia de grado UDES'),
      'LOCATION:' + limpiar(evento.lugarMapa),
      'END:VEVENT', 'END:VCALENDAR'
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'ceremonia-grado-udes.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}

// ── Responder ──
// Las reglas solo dejan cambiar `confirmacion` y `fechaConfirmacion`, una
// sola vez, y exigen que la fecha sea la del servidor (serverTimestamp).
// Antes se enviaba new Date() y la regla lo rechazaba.
async function responder(estado) {
  const btnSi = document.getElementById('btn-si');
  const btnNo = document.getElementById('btn-no');
  const error = document.getElementById('error-guardar');
  btnSi.disabled = btnNo.disabled = true;
  error.hidden = true;
  try {
    await updateDoc(doc(db, 'directivos', directivoId), {
      confirmacion: estado,
      fechaConfirmacion: serverTimestamp(),
    });
    if (estado === 'confirmado') verConfirmado();
    else mostrar('vista-rechazado', 'Gracias por avisarnos');
  } catch (e) {
    console.error(e);
    error.textContent = 'No se pudo guardar su respuesta. Revise su conexión e intente de nuevo.';
    error.hidden = false;
    btnSi.disabled = btnNo.disabled = false;
  }
}

function verConfirmado() {
  pintarQr(directivo.codigoQr);
  pintarDatos('datos-confirmado');
  prepararBotones();
  if (directivo.nombre) {
    document.getElementById('texto-confirmado').textContent =
      'Gracias, ' + directivo.nombre + '. Este es su código de acceso a la ceremonia.';
  }
  mostrar('vista-confirmado', 'Asistencia confirmada');
}

document.getElementById('btn-si').addEventListener('click', () => responder('confirmado'));
document.getElementById('btn-no').addEventListener('click', () => responder('rechazado'));

// ── Carga ──
async function iniciar() {
  if (!directivoId) {
    mostrarError('Enlace inválido', 'Este enlace no es válido. Revise el correo que recibió.');
    return;
  }
  const snap = await getDoc(doc(db, 'directivos', directivoId));
  if (!snap.exists()) {
    mostrarError('Enlace inválido', 'Este enlace no es válido. Revise el correo que recibió.');
    return;
  }
  directivo = snap.data();

  // configuracion/evento es de lectura pública. Si falla, la página sigue
  // con los textos por defecto.
  let conf = {};
  try {
    const c = await getDoc(doc(db, 'configuracion', 'evento'));
    if (c.exists()) conf = c.data();
  } catch (e) { /* lectura secundaria */ }

  const fecha = conf.fechaCeremonia && conf.fechaCeremonia.toDate ? conf.fechaCeremonia.toDate() : null;
  const horas = conf.horasPorFacultad || {};
  const lugarBase = conf.lugar || 'Auditorio Mayor, Campus Lagos del Cacique';
  evento = {
    fecha: fecha,
    fechaTexto: fecha
      ? fecha.toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Bogota' })
      : 'Por confirmar',
    hora: horas[directivo.facultad || directivo.cargo || ''] || conf.horaInauguracion || conf.hora || '',
    lugar: lugarBase + (conf.direccion ? ', ' + conf.direccion : ''),
    lugarMapa: lugarBase + (conf.direccion ? ', ' + conf.direccion : '') + ', ' + (conf.ciudad || 'Bucaramanga'),
  };

  // Ya respondió antes: se muestra el resultado, no la pregunta.
  if (directivo.confirmacion === 'confirmado' && directivo.codigoQr) { verConfirmado(); return; }
  if (directivo.confirmacion === 'rechazado') { mostrar('vista-rechazado', 'Ya nos había avisado que no asistirá'); return; }
  if (!directivo.codigoQr) {
    mostrarError('Invitación en preparación', 'Su invitación todavía no tiene código de acceso. Intente de nuevo más tarde o comuníquese con la universidad.');
    return;
  }

  document.getElementById('nombre-directivo').textContent = directivo.nombre || '';
  document.getElementById('cargo-directivo').textContent = directivo.cargo || '';
  pintarDatos('datos-pregunta');
  mostrar('vista-pregunta');

  // Botones "Sí / No" del correo: NO se responde solo con abrir el enlace
  // (algunos correos abren los enlaces por su cuenta para revisarlos y
  // contestarían sin que la persona lo decida). Se señala el botón elegido
  // y la persona confirma con un toque.
  if (respuesta === 'si' || respuesta === 'no') {
    const elegido = document.getElementById(respuesta === 'si' ? 'btn-si' : 'btn-no');
    elegido.focus();
    document.getElementById('anuncio').textContent =
      'Toque el botón ' + elegido.textContent.trim() + ' para confirmar su respuesta.';
  }
}

iniciar().catch((e) => {
  console.error(e);
  mostrarError('No se pudo cargar', 'Revise su conexión a internet y vuelva a abrir el enlace.');
});

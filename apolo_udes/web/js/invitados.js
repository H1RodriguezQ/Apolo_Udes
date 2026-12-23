import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app-check.js';
import { getFirestore, doc, getDoc, collection, writeBatch, serverTimestamp }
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
const graduandoId = params.get('id');

// Funciones que usa el script de registro (más abajo).
window.apolo = { db, doc, collection, getDoc, writeBatch, serverTimestamp, graduandoId };

// Límite por defecto. El real lo define el administrador por graduando
// (2, o 3 si autorizó un invitado adicional) y lo hacen cumplir las
// reglas de Firestore; este valor solo sirve para dibujar el formulario.
const INVITADOS_BASE = 2;

// Tiempo para registrar (pedido de la Dirección por el pico): cada
// graduando tiene `minutosRegistro` minutos (5 a 7, lo pone el admin en
// Ajustes; 7 si no hay valor) desde la PRIMERA vez que abre su enlace.
// Esa hora la guarda el servidor una sola vez (inicioRegistro en
// graduandos_publico), así que recargar no da más tiempo. Lo hacen cumplir
// las reglas (tiempoDelGraduando); aquí se muestra la cuenta regresiva.
const MINUTOS_DEFECTO = 7;
function mensajeCerrado() {
  mostrarError(
    'Se acabó el tiempo para registrar',
    `Tenías ${window.minutosRegistro || MINUTOS_DEFECTO} minutos desde que empezaste el registro ` +
    'y ese tiempo ya terminó. Si necesitas ayuda, comunícate con la Dirección de Graduados.'
  );
}

// Marca (una sola vez) la primera apertura del enlace con la hora del
// servidor y devuelve esa hora en milisegundos, o null si no se pudo.
async function obtenerInicio(grad) {
  const { db, doc, getDoc, writeBatch, serverTimestamp, graduandoId } = window.apolo;
  if (grad.inicioRegistro && typeof grad.inicioRegistro.toMillis === 'function') {
    return grad.inicioRegistro.toMillis();
  }
  const ref = doc(db, 'graduandos_publico', graduandoId);
  try {
    const lote = writeBatch(db);
    lote.update(ref, { inicioRegistro: serverTimestamp() });
    await lote.commit();
  } catch (e) {
    // Puede fallar porque otra pestaña ya lo marcó: se vuelve a leer.
  }
  try {
    const otra = await getDoc(ref);
    const ini = otra.exists() ? otra.data().inicioRegistro : null;
    return ini && typeof ini.toMillis === 'function' ? ini.toMillis() : null;
  } catch (e) {
    return null;
  }
}

// Muchos celulares tienen la hora corrida. Firebase Hosting responde con
// la hora del servidor en la cabecera Date; con ella se corrige el reloj
// (precisión de un segundo, suficiente). Si falla, se usa la del celular.
async function medirDesfase() {
  try {
    const antes = Date.now();
    const res = await fetch(window.location.pathname, { method: 'HEAD', cache: 'no-store' });
    const fecha = Date.parse(res.headers.get('date') || '');
    // La cabecera viene truncada al segundo: se suma medio segundo.
    if (!isNaN(fecha)) window.desfase = fecha + 500 - (antes + Date.now()) / 2;
  } catch (e) { /* sin desfase */ }
}

// ¿Ya se le acabó el tiempo?
function ventanaCerrada() {
  const v = window.ventana;
  return !!v && (Date.now() + (window.desfase || 0)) >= v.fin;
}

// El reloj se calcula contra la hora de fin (no restando de a un segundo)
// para que no se atrase si el celular duerme la pestaña. `desfase` corrige
// la hora del celular con la del servidor.
function iniciarReloj(fin) {
  const reloj = document.getElementById('reloj');
  const valor = document.getElementById('reloj-valor');
  reloj.style.display = 'flex';

  function pintar() {
    const tope = (window.minutosRegistro || MINUTOS_DEFECTO) * 60000;
    const resta = Math.min(tope, Math.max(0, fin - (Date.now() + (window.desfase || 0))));
    const s = Math.ceil(resta / 1000);
    valor.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    reloj.classList.toggle('poco', s <= 120 && s > 30);
    reloj.classList.toggle('ultimo', s <= 30);
    if (s === 60) reloj.setAttribute('aria-live', 'assertive'); // avisa al lector de pantalla
    if (resta > 0) return;

    clearInterval(window.relojId);
    document.removeEventListener('visibilitychange', pintar);
    window.ventanaVencida = true;
    // Si ya está enviando, se deja terminar: las reglas deciden qué entra.
    if (window.enviando) return;
    mensajeCerrado();
  }

  pintar();
  window.relojId = setInterval(pintar, 1000);
  document.addEventListener('visibilitychange', pintar);
}

// El error se ve igual venga de donde venga (sin id, graduando inexistente,
// sin cupos o fallo al registrar): se esconde toda la vista del registro.
function mostrarError(titulo, texto) {
  document.getElementById('vista-registro').style.display = 'none';
  document.getElementById('error-titulo').textContent = titulo;
  document.getElementById('error-texto').textContent = texto;
  document.getElementById('error-card').style.display = 'block';
}
window.mostrarError = mostrarError;
// Las usa el script de registro (más abajo), que no es un módulo.
window.ventanaCerrada = ventanaCerrada;
window.mensajeCerrado = mensajeCerrado;

if (!graduandoId) {
  mostrarError('Enlace inválido', 'Este enlace no es válido. Verifica el correo recibido.');
} else {
  getDoc(doc(db, 'graduandos_publico', graduandoId)).then(async snap => {
    document.getElementById('loading').style.display = 'none';

    if (!snap.exists()) {
      mostrarError('Enlace inválido', 'Este enlace no es válido. Verifica el correo recibido.');
      return;
    }

    const grad = snap.data();
    const permitidos = Number.isInteger(grad.invitadosPermitidos)
      ? grad.invitadosPermitidos
      : INVITADOS_BASE;

    window.graduandoData = grad;
    window.maxInvitados = permitidos;

    // Cupos ya ocupados. El contador lo sube esta página en el MISMO lote
    // de cada registro (y las reglas solo permiten subirlo si el cupo existe
    // y no salta por encima de cupos libres), así que es confiable.
    window.cuposUsados = Number.isInteger(grad.cuposUsados) ? grad.cuposUsados : 0;

    // Registros hechos antes de que existiera el contador dejan cupos
    // ocupados sin contar. Aquí se pone el contador al día y, con él, la
    // cantidad real de cupos libres.
    await repararContador();

    const usados = window.cuposUsados;
    const disponibles = Math.max(0, permitidos - usados);

    // Número de ceremonia: vive en configuracion/evento, que las reglas
    // dejan leer a cualquiera. Si no se puede leer, la casilla se queda
    // en "—" y el registro sigue funcionando igual.
    let ceremonia = '—';
    let cierre = null; // fecha de cierre del registro que pone el admin
    let minutos = MINUTOS_DEFECTO;
    try {
      const evento = await getDoc(doc(db, 'configuracion', 'evento'));
      const n = evento.exists() ? evento.data().numeroCeremonia : null;
      if (Number.isInteger(n)) ceremonia = 'N.º ' + n;
      const c = evento.exists() ? evento.data().cierreRegistro : null;
      if (c && typeof c.toDate === 'function') cierre = c.toDate();
      const m = evento.exists() ? evento.data().minutosRegistro : null;
      if (Number.isInteger(m) && m >= 5 && m <= 7) minutos = m;
    } catch (e) { /* lectura secundaria: no bloquea el registro */ }

    // Registro cerrado: las reglas ya lo rechazan en el servidor; aquí solo
    // se avisa antes de que el graduando llene el formulario.
    if (cierre && new Date() > cierre) {
      mostrarError(
        'El registro de invitados está cerrado',
        'El plazo para registrar invitados terminó el ' +
        cierre.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' }) +
        '. Si necesitas ayuda, comunícate con la Dirección de Graduados.'
      );
      return;
    }

    document.getElementById('grad-nombre').textContent = grad.nombreCompleto || '';
    document.getElementById('grad-prog').textContent = (grad.programa || '') + ' · ' + (grad.facultad || '');
    document.getElementById('stat-cupos').textContent = String(permitidos);
    document.getElementById('stat-registrados').textContent = String(usados);
    document.getElementById('stat-ceremonia').textContent = ceremonia;

    // Sin cupos libres: ni siquiera se piden los datos.
    if (disponibles === 0) {
      mostrarError(
        'No quedan cupos',
        `Ya se registraron los ${permitidos} invitados permitidos para este graduando. ` +
        'Si necesitas un cambio, comunícate con la universidad.'
      );
      return;
    }

    document.getElementById('cupo-badge').textContent =
      `Quedan ${disponibles} cupo${disponibles === 1 ? '' : 's'}. Cada invitado recibirá ` +
      'una invitación con un código de acceso personal, válido para una sola entrada: por correo o, al terminar, por WhatsApp.';

    // Formularios: uno por cupo libre (se numeran como el cupo que van a
    // ocupar). El innerHTML solo lleva texto fijo (el número del cupo, las
    // etiquetas y los títulos): ningún dato del usuario pasa por aquí, así
    // que no hay riesgo de que se interprete como HTML.
    const container = document.getElementById('invitados-container');
    window.formularios = [];
    for (let i = usados + 1; i <= permitidos; i++) {
      window.formularios.push(i);
      const card = document.createElement('div');
      card.className = 'invitado';
      const titulo = i === 1 ? 'Principal' : (i > INVITADOS_BASE ? 'Adicional autorizado' : 'Adicional');
      const ac = i === 1 ? 'name' : 'off';
      const acCorreo = i === 1 ? 'email' : 'off';
      card.innerHTML = `
        <div class="etiqueta">Invitado ${i}</div>
        <h2>Datos del invitado <small>${titulo}</small></h2>
        <div class="campo">
          <label class="etiqueta" for="nombre-${i}">Nombre completo</label>
          <input id="nombre-${i}" maxlength="80" autocomplete="${ac}" placeholder="Nombres y apellidos" aria-describedby="nombre-${i}-msj">
          <div class="msj" id="nombre-${i}-msj">Escriba solo letras, espacios, apóstrofes o guiones.</div>
        </div>
        <div class="campo">
          <label class="etiqueta" for="correo-${i}">Correo electrónico (opcional)</label>
          <input id="correo-${i}" type="email" maxlength="254" autocomplete="${acCorreo}" placeholder="Ej.: nombre@gmail.com" aria-describedby="correo-${i}-msj">
          <div class="msj" id="correo-${i}-msj">Revise el correo: allí llegará la invitación.</div>
        </div>
        <div class="campo">
          <label class="etiqueta" for="celular-${i}">Celular (opcional)</label>
          <input id="celular-${i}" type="tel" inputmode="numeric" maxlength="16" autocomplete="off" placeholder="Ej.: 3001234567" aria-describedby="celular-${i}-ayuda celular-${i}-msj">
          <div class="ayuda" id="celular-${i}-ayuda">Escriba al menos el correo o el celular. Con el celular podrá mandarle la invitación por WhatsApp al terminar.</div>
          <div class="msj" id="celular-${i}-msj">Celular colombiano de 10 dígitos que empieza por 3.</div>
        </div>
        <div class="campo">
          <label class="etiqueta" for="documento-${i}">Número de documento</label>
          <input id="documento-${i}" maxlength="20" autocomplete="off" placeholder="Solo números" aria-describedby="documento-${i}-ayuda documento-${i}-msj">
          <div class="ayuda" id="documento-${i}-ayuda">Cédula o pasaporte, sin puntos ni espacios.</div>
          <div class="msj" id="documento-${i}-msj">Entre 6 y 15 caracteres, sin empezar por 0 y sin valores de relleno.</div>
        </div>`;
      container.appendChild(card);
    }

    // Desde aquí corre su tiempo (o sigue corriendo, si ya lo había
    // empezado antes). Se mide el desfase del reloj del celular contra el
    // del servidor para que la cuenta regresiva coincida con las reglas.
    window.minutosRegistro = minutos;
    async function empezar() {
      const [inicio] = await Promise.all([obtenerInicio(grad), medirDesfase()]);
      if (inicio === null) {
        mostrarError('No se pudo abrir el registro', 'Revisa tu conexión a internet y vuelve a abrir el enlace.');
        return;
      }
      window.ventana = { fin: inicio + minutos * 60000 };
      if (ventanaCerrada()) {
        mensajeCerrado();
        return;
      }
      iniciarReloj(window.ventana.fin);
      document.getElementById('bloque-empezar').style.display = 'none';
      document.getElementById('info-graduando').style.display = 'block';
      document.getElementById('formulario').style.display = 'block';
    }

    if (grad.inicioRegistro) {
      // Ya lo había empezado: el tiempo sigue corriendo, no se pregunta.
      await empezar();
    } else {
      // Primera vez: se explica el tiempo y se espera a que el graduando
      // toque el botón. Abrir el enlace no gasta nada.
      document.getElementById('empezar-texto').textContent =
        `Tendrá ${minutos} minutos para registrar a sus invitados desde que toque el botón. ` +
        'Tenga a mano el nombre, el correo y el documento de cada uno. El tiempo no se reinicia.';
      document.getElementById('bloque-empezar').style.display = 'block';
      document.getElementById('info-graduando').style.display = 'block';
      const btn = document.getElementById('btn-empezar');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = 'Abriendo…';
        await empezar();
      }, { once: true });
    }

  }).catch((e) => {
    // El enlace que no existe ya se avisó arriba: aquí llega lo demás, casi
    // siempre falta de internet.
    console.error(e);
    mostrarError('No se pudo cargar', 'Revisa tu conexión a internet y vuelve a abrir el enlace.');
  });
}

// Las mismas validaciones que exigen las reglas de Firestore, para dar un
// mensaje claro antes de enviar. Los patrones son los de
// lib/core/validators/validadores_graduando.dart y de firestore.rules: si
// cambia uno, cambian los tres (capa 1 aquí, capa 2 en las reglas).
// Versión del aviso de privacidad (web/privacidad.html) que se acepta aquí.
// Queda guardada con cada invitado como prueba de la autorización: si cambia
// el texto del aviso, cambia esta fecha en las dos páginas.
const VERSION_AVISO = '2026-12';

// Celular colombiano: 10 dígitos que empiezan por 3 (igual que firestore.rules).
const RE_CELULAR = /^3\d{9}$/;
const RE_CORREO = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const RE_DOCUMENTO = /^[1-9A-Za-z][A-Za-z0-9]{5,14}$/;
const RE_NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ '-]*$/;

// Cédulas de relleno: un dígito repetido (1111111111) o una secuencia
// simple (123456789). Esto solo se puede comprobar aquí: RE2, el motor de
// Firestore, no admite las referencias retroactivas que harían falta.
function esDocumentoFicticio(t) {
  if (/^(\d)\1+$/.test(t)) return true;
  return '01234567890123456789'.slice(0, t.length) === t ||
         '98765432109876543210'.slice(0, t.length) === t;
}

// El error se marca en el campo (borde rojo + mensaje), como en el diseño
// aprobado, y además se informa con aria-invalid para lectores de pantalla.
function marcarCampo(el, ok) {
  el.closest('.campo').classList.toggle('con-error', !ok);
  el.setAttribute('aria-invalid', String(!ok));
}

function leerInvitado(i) {
  const nombreEl = document.getElementById(`nombre-${i}`);
  const correoEl = document.getElementById(`correo-${i}`);
  const docEl = document.getElementById(`documento-${i}`);
  const celEl = document.getElementById(`celular-${i}`);
  [nombreEl, correoEl, docEl, celEl].forEach(el => marcarCampo(el, true));

  const nombre = nombreEl.value.trim();
  const correo = correoEl.value.trim().toLowerCase();
  // Se quitan puntos, espacios y guiones: "1.098.765.432" -> "1098765432"
  const documento = docEl.value.replace(/[\s.\-]/g, '');

  // Celular: se quitan espacios, guiones, paréntesis y el +57 del país.
  const celular = celEl.value.replace(/[\s\-().]/g, '').replace(/^(\+?57)(?=3\d{9}$)/, '');
  const vacio = !nombre && !correo && !documento && !celular;
  if (vacio) return { vacio: true };

  const errores = [];
  if (!RE_NOMBRE.test(nombre) || nombre.length > 80) {
    errores.push('nombre (solo letras, espacios, apóstrofes y guiones)');
    marcarCampo(nombreEl, false);
  }
  // Correo y celular son opcionales cada uno (no todos los invitados
  // tienen correo), pero tiene que venir al menos uno para hacerle llegar
  // la invitación. Si se escriben, tienen que ser válidos.
  if (correo && (!RE_CORREO.test(correo) || correo.includes('..'))) {
    errores.push('correo');
    marcarCampo(correoEl, false);
  }
  if (celular && !RE_CELULAR.test(celular)) {
    errores.push('celular (10 dígitos, empieza por 3)');
    marcarCampo(celEl, false);
  }
  if (!correo && !celular) {
    errores.push('correo o celular (al menos uno)');
    marcarCampo(correoEl, false);
    marcarCampo(celEl, false);
  }
  if (!RE_DOCUMENTO.test(documento) || esDocumentoFicticio(documento)) {
    errores.push('documento (6 a 15 caracteres, sin empezar por 0 y sin valores de relleno)');
    marcarCampo(docEl, false);
  }

  return { vacio: false, nombre, correo, celular, documento, errores };
}

// El botón de envío solo se habilita con la autorización de Ley 1581
// marcada; si el envío falla y hay que habilitarlo otra vez, se respeta.
document.getElementById('autoriza').addEventListener('change', (e) => {
  document.getElementById('btn-enviar').disabled = !e.target.checked;
});

// El botón "Registrar invitados" está dentro de un <form>. Sin esto el
// navegador hace su envío normal: recarga la página, pierde el ?id= del
// enlace y no se registra nadie. Aquí se cancela ese envío y se usa el
// registro propio de la página.
document.getElementById('formulario').addEventListener('submit', (e) => {
  e.preventDefault();
  enviarInvitados();
});

// "Volver a mi registro" abre el mismo enlace (con su ?id=).
document.getElementById('btn-volver').href =
  window.location.pathname + window.location.search;

// Sube el contador hasta el último cupo que YA existe. Sirve para migrar
// registros hechos antes de que hubiera contador y para descartar que el
// fallo de un lote se deba a un contador atrasado. No puede inflar nada: las
// reglas solo dejan subirlo si ese cupo existe y está entre 1 y el máximo
// permitido. Devuelve { avance, enLinea }; `enLinea` es false solo cuando el
// servidor ni siquiera respondió (sin conexión).
async function repararContador() {
  const { db, doc, writeBatch, graduandoId } = window.apolo;
  const max = window.maxInvitados || 2;
  const pubRef = doc(db, 'graduandos_publico', graduandoId);
  let avance = 0;
  let enLinea = true;

  while (window.cuposUsados < max) {
    const siguiente = window.cuposUsados + 1;
    const lote = writeBatch(db);
    lote.update(pubRef, { cuposUsados: siguiente });
    try {
      await lote.commit();
      window.cuposUsados = siguiente;
      avance++;
    } catch (e) {
      // permission-denied = el servidor respondió y ese cupo está libre
      // (el contador ya estaba al día). Cualquier otro error es conexión.
      enLinea = !e || e.code === 'permission-denied';
      break;
    }
  }
  return { avance: avance, enLinea: enLinea };
}

// Escribe invitado + cupo + índice de documento + contador en UN solo lote.
// Las reglas de Firestore evalúan el estado FINAL del lote: o entra todo o
// no entra nada. Así no puede quedar un invitado sin cupo, ni un cupo sin
// invitado, ni el contador desfasado.
async function intentarRegistro(inv, numero) {
  const { db, doc, collection, writeBatch, serverTimestamp, graduandoId } = window.apolo;
  const grad = window.graduandoData || {};

  const invRef = doc(collection(db, 'invitados')); // ID aleatorio
  const cupoRef = doc(db, 'cupos', `${graduandoId}_${numero}`);
  // Índice único: ID = graduandoId_documento. Mientras exista, esa cédula no
  // puede volver a registrarse para el mismo graduando (ni ocupar otro cupo).
  const indiceRef = doc(db, 'invitados_documentos', `${graduandoId}_${inv.documento}`);
  const pubRef = doc(db, 'graduandos_publico', graduandoId);

  const lote = writeBatch(db);
  lote.set(invRef, {
    id: invRef.id,
    graduandoId: graduandoId,
    graduandoNombre: grad.nombreCompleto || '',
    nombreInvitado: inv.nombre,
    // Sin correo el campo no se manda (las reglas lo aceptan ausente).
    ...(inv.correo ? { correoInvitado: inv.correo } : {}),
    ...(inv.celular ? { celularInvitado: inv.celular } : {}),
    documento: inv.documento,
    tipo: numero === 1 ? 'principal' : 'secundaria',
    estado: 'pendiente',
    fechaRegistro: serverTimestamp(),
    cupo: numero,
    autorizacionFecha: serverTimestamp(),
    autorizacionVersion: VERSION_AVISO,
  });
  lote.set(cupoRef, {
    graduandoId: graduandoId,
    invitadoId: invRef.id,
    numero: numero,
  });
  lote.set(indiceRef, {
    graduandoId: graduandoId,
    documento: inv.documento,
    invitadoId: invRef.id,
  });
  // El contador sube hasta el cupo que se acaba de crear en este mismo lote:
  // las reglas solo lo dejan subir si ese cupo existe, así que no se puede
  // inflar ni dejar cupos huérfanos.
  lote.update(pubRef, { cuposUsados: numero });

  try {
    await lote.commit();
    return { ok: true, indiceRef: indiceRef, id: invRef.id };
  } catch (e) {
    return { ok: false, error: e, indiceRef: indiceRef };
  }
}

// Registra un invitado en el primer cupo libre. Si el lote se rechaza, se
// repara el contador (otra persona pudo registrar al mismo tiempo) y se
// reintenta con el cupo siguiente.
// Devuelve: 'ok' | 'duplicado' | 'sin-cupos' | 'error'.
async function registrarInvitado(inv) {
  const max = window.maxInvitados || 2;
  let fallas = 0;

  for (let intento = 0; intento < 5; intento++) {
    const numero = window.cuposUsados + 1;
    if (numero > max) return 'sin-cupos';

    const res = await intentarRegistro(inv, numero);
    if (res.ok) {
      window.cuposUsados = numero; // el servidor ya lo confirmó
      inv.id = res.id; // para armar su enlace en la pantalla final
      return 'ok';
    }

    // El lote entero fue rechazado: o el contador estaba atrasado, o esa
    // cédula ya estaba registrada para este graduando (índice único).
    const estado = await repararContador();
    if (!estado.enLinea) return 'error'; // sin conexión
    if (estado.avance > 0) continue; // contador atrasado: se sigue
    fallas++;
    // El cupo está libre y el servidor respondió: la causa es el índice.
    if (fallas >= 2) return 'duplicado';
  }
  return 'error';
}

async function enviarInvitados() {
  const btn = document.getElementById('btn-enviar');
  const max = window.maxInvitados || 2;

  // 1. Leer y validar todos los formularios antes de escribir nada.
  const invitados = [];
  for (const i of window.formularios) {
    const inv = leerInvitado(i);
    if (inv.vacio) continue;
    if (inv.errores.length) {
      alert(`Revisa los datos del Invitado ${i}: ${inv.errores.join(', ')}.`);
      document.querySelector('.con-error input')?.focus();
      return;
    }
    invitados.push(inv);
  }

  if (invitados.length === 0) {
    alert('Por favor completa los datos de al menos un invitado.');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Registrando…';
  window.enviando = true;

  // 2. Registrar cada invitado en el siguiente cupo libre. Cada registro es
  // un lote atómico (invitado + cupo + índice único + contador).
  const r = { ok: 0, duplicado: 0, 'sin-cupos': 0, error: 0 };
  const registrados = []; // invitados que el servidor confirmó (nombre y cupo)
  try {
    for (const inv of invitados) {
      const resultado = await registrarInvitado(inv);
      r[resultado]++;
      // Se guarda el cupo que ocupó para rotularlo bien en la lista final.
      if (resultado === 'ok') {
        registrados.push({ nombre: inv.nombre, cupo: window.cuposUsados, id: inv.id, correo: inv.correo, celular: inv.celular });
      }
      if (resultado === 'sin-cupos') break; // ya no quedan cupos
    }
  } catch (e) {
    console.error(e);
    alert('Error al registrar. Intenta de nuevo.');
    window.enviando = false;
    // Se reactiva el botón solo si la autorización sigue marcada.
    btn.disabled = !document.getElementById('autoriza').checked;
    btn.textContent = 'Registrar invitados';
    return;
  }

  // 3. Resultado. El reloj ya no hace falta.
  clearInterval(window.relojId);
  document.getElementById('vista-registro').style.display = 'none';

  // Si el tiempo se acabó mientras enviaba, las reglas rechazan el lote y
  // parecería un documento repetido: se dice la causa real.
  if (r.ok === 0 && (window.ventanaVencida || window.ventanaCerrada())) {
    window.mensajeCerrado();
    return;
  }

  if (r.ok === 0) {
    if (r.duplicado > 0) {
      window.mostrarError(
        'Documento ya registrado',
        'Ese documento ya fue registrado para este graduando y no puede ocupar ' +
        'dos cupos. Si necesitas corregir algo, comunícate con la universidad.'
      );
    } else if (r['sin-cupos'] > 0) {
      window.mostrarError(
        'No quedan cupos',
        `Ya se registraron los ${max} invitados permitidos para este graduando. ` +
        'Si necesitas un cambio, comunícate con la universidad.'
      );
    } else {
      window.mostrarError(
        'No se pudo registrar',
        'No se pudo completar el registro. Revisa los datos e intenta de nuevo.'
      );
    }
    return;
  }

  // Lista de los registrados: solo los que el servidor confirmó. Los nombres
  // van con textContent, nunca con innerHTML, porque los escribe el público.
  const lista = document.getElementById('lista-final');
  lista.replaceChildren();
  registrados.forEach((reg) => {
    const li = document.createElement('li');
    li.textContent = reg.nombre;
    const tag = document.createElement('span');
    tag.textContent = reg.cupo === 1 ? 'Principal' : 'Adicional';
    li.appendChild(tag);
    // Enlace de "Mi invitación" (mi-qr.html): ahí aparece el QR cuando el
    // servidor le asigna el código (unos minutos). Sirve para quien no
    // tiene correo y como respaldo de quien sí.
    const enlace = new URL('mi-qr.html?id=' + encodeURIComponent(reg.id), window.location.href).href;
    const caja = document.createElement('div');
    caja.className = 'compartir';
    const wa = document.createElement('a');
    wa.className = 'wa';
    wa.target = '_blank';
    wa.rel = 'noopener';
    // Con celular, el chat se abre directo con el invitado (57 = Colombia).
    wa.href = 'https://wa.me/' + (reg.celular ? '57' + reg.celular : '') + '?text=' + encodeURIComponent(
      'Hola ' + reg.nombre + ', esta es tu invitación a la ceremonia de grado de la UDES. ' +
      'Abre el enlace y muestra el código QR en la entrada, junto con tu documento: ' + enlace);
    wa.textContent = 'Enviar por WhatsApp';
    const ver = document.createElement('a');
    ver.target = '_blank';
    ver.rel = 'noopener';
    ver.href = enlace;
    ver.textContent = 'Ver invitación';
    caja.append(wa, ver);
    li.appendChild(caja);
    lista.appendChild(li);
  });

  const detalles = [];
  if ((window.ventanaVencida || window.ventanaCerrada()) && (r.duplicado > 0 || r.error > 0)) {
    detalles.push('el tiempo del registro terminó antes de enviar a todos');
  } else if (r.duplicado > 0) detalles.push(`${r.duplicado} ya registrado(s)`);
  if (r.error > 0) detalles.push(`${r.error} no se pudo(ron) registrar`);

  if (detalles.length) {
    document.getElementById('success-titulo').textContent = 'Registro parcial';
    document.getElementById('success-texto').textContent =
      `Se registraron ${r.ok} de ${invitados.length} invitados. ` +
      detalles.join(' · ') + '.';
  }
  if (!detalles.length) {
    const sinCorreo = registrados.filter((reg) => !reg.correo).length;
    document.getElementById('success-texto').textContent =
      (sinCorreo
        ? 'Mande a cada invitado su enlace por WhatsApp ahora: esta lista no se vuelve a mostrar. '
        : 'Cada invitado recibirá su invitación por correo en unos minutos; también puede mandarle el enlace por WhatsApp. ') +
      'El código QR aparece en el enlace a los pocos minutos. En la entrada también pueden ingresar con su documento.';
  }
  document.getElementById('success').style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Si a los 20 segundos sigue en "Cargando…" (por ejemplo, la red no dejó
// bajar Firebase), se avisa en vez de dejar a la persona esperando sin fin.
// No usa mostrarError: si Firebase no bajó, esa función tampoco existe.
setTimeout(() => {
  if (document.getElementById('loading').offsetParent === null) return; // ya no se ve
  document.getElementById('vista-registro').style.display = 'none';
  document.getElementById('error-titulo').textContent = 'No se pudo cargar';
  document.getElementById('error-texto').textContent = 'Revisa tu conexión a internet y vuelve a abrir el enlace.';
  document.getElementById('error-card').style.display = 'block';
}, 20000);

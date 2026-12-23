import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js';
import { getAuth, verifyPasswordResetCode, confirmPasswordReset }
  from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js';

const firebaseConfig = {
  apiKey: "AIzaSyDMcbZf2eIQrwt9mFeuui8MjD1RxynNQcQ",
  authDomain: "apolo-udes.firebaseapp.com",
  projectId: "apolo-udes",
  storageBucket: "apolo-udes.firebasestorage.app",
  messagingSenderId: "588093325085",
  appId: "1:588093325085:web:d4ebd8d59be913f4032bf4"
};
const auth = getAuth(initializeApp(firebaseConfig));
auth.languageCode = 'es';

const $ = (id) => document.getElementById(id);
function mostrar(seccion) {
  for (const s of ['cargando', 'paso-clave', 'paso-listo', 'paso-malo']) $(s).hidden = s !== seccion;
}
function enlaceMalo(motivo) {
  $('motivo').textContent = motivo;
  mostrar('paso-malo');
}

// El enlace del correo trae ?mode=resetPassword&oobCode=...
const params = new URLSearchParams(window.location.search);
const modo = params.get('mode');
const codigo = params.get('oobCode');

if (modo !== 'resetPassword' || !codigo) {
  enlaceMalo('Este enlace está incompleto.');
} else {
  try {
    // Firebase dice de qué cuenta es el enlace y si todavía sirve.
    const correo = await verifyPasswordResetCode(auth, codigo);
    $('correo').textContent = correo;
    mostrar('paso-clave');
    $('clave').focus();
  } catch (e) {
    enlaceMalo(e.code === 'auth/expired-action-code'
      ? 'El enlace venció.'
      : 'El enlace venció o ya se usó.');
  }
}

// Requisitos en vivo: el botón se activa solo cuando se cumplen todos.
function revisar() {
  const c1 = $('clave').value, c2 = $('clave2').value;
  const largo = c1.length >= 8, numero = /\d/.test(c1), igual = c1.length > 0 && c1 === c2;
  $('req-largo').classList.toggle('cumple', largo);
  $('req-numero').classList.toggle('cumple', numero);
  $('req-igual').classList.toggle('cumple', igual);
  $('guardar').disabled = !(largo && numero && igual);
}
$('clave').addEventListener('input', revisar);
$('clave2').addEventListener('input', revisar);

$('formulario').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  $('error').hidden = true;
  $('guardar').disabled = true;
  $('guardar').textContent = 'Guardando…';
  try {
    await confirmPasswordReset(auth, codigo, $('clave').value);
    mostrar('paso-listo');
  } catch (e) {
    $('guardar').textContent = 'Guardar contraseña';
    if (e.code === 'auth/weak-password') {
      $('error').textContent = 'La contraseña es muy débil. Use una más larga.';
      $('error').hidden = false;
      revisar();
    } else {
      enlaceMalo('El enlace venció o ya se usó.');
    }
  }
});

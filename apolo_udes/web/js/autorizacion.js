// Autorización del propio invitado (Ley 1581 de 2012). El graduando ya aceptó
// el aviso al registrarlo; aquí la acepta él, antes de ver su código, y queda
// guardado con la hora del servidor (`titularFecha`) y la versión del aviso.
import { doc, updateDoc, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js';

// La misma de web/privacidad.html (una prueba revisa que coincidan).
export const VERSION_AVISO = '2026-12';

export const yaAutorizo = (invitado) => Boolean(invitado.titularFecha);

export function autorizar(db, id) {
  return updateDoc(doc(db, 'invitados', id), {
    titularFecha: serverTimestamp(),
    titularVersion: VERSION_AVISO,
  });
}

// No autoriza: queda como que no asistirá y pide el borrado. Lo hace el
// administrador con `admin-scripts/datos-persona.js --solicitudes`.
export function pedirBorrado(db, id) {
  return updateDoc(doc(db, 'invitados', id), {
    confirmacion: 'rechazado',
    fechaConfirmacion: serverTimestamp(),
    solicitaBorrado: true,
  });
}

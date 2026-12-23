// Si a los 20 segundos mi-qr.html sigue en "Cargando…" (la red no dejó bajar
// Firebase), se avisa en vez de dejar a la persona esperando sin fin.
setTimeout(function () {
  var card = document.getElementById('card');
  if (!card.querySelector('.spinner')) return;
  var titulo = document.createElement('p');
  titulo.className = 'error-titulo';
  titulo.textContent = 'No se pudo cargar';
  var texto = document.createElement('p');
  texto.className = 'indicacion';
  texto.textContent = 'Revise su conexión a internet y vuelva a abrir el enlace.';
  card.replaceChildren(titulo, texto);
}, 20000);

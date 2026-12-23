// Si a los 20 segundos sigue en "Cargando…" (por ejemplo, la red no dejó
// bajar Firebase), se avisa en vez de dejar a la persona esperando sin fin.
setTimeout(function () {
  var cargando = document.getElementById('vista-cargando');
  if (!cargando || cargando.hidden) return;
  cargando.hidden = true;
  document.getElementById('error-titulo').textContent = 'No se pudo cargar';
  document.getElementById('error-texto').textContent =
    'Revise su conexión a internet y vuelva a abrir el enlace.';
  document.getElementById('vista-error').hidden = false;
  document.getElementById('error-titulo').focus();
}, 20000);

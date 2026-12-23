window.addEventListener('flutter-first-frame', function () {
  var carga = document.getElementById('carga');
  if (!carga) return;
  carga.style.opacity = '0';
  setTimeout(function () { carga.remove(); }, 300);
});

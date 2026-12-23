# Simulacro y día de la ceremonia

## Simulacro (una semana antes, con las tablets reales)

- [ ] La versión que se ve en el inicio de sesión es la misma en todas las tablets y en
      <https://apolo-udes.web.app/version.json>.
- [ ] Un graduando de prueba se registra desde un celular, llega el correo y abre el QR.
- [ ] Se lee ese QR en la tablet 1 (**Puede ingresar**) y en la 2 (**Código ya utilizado**).
- [ ] Se digita la cédula de otro invitado: puede ingresar una sola vez.
- [ ] **Modo avión:** leer 3 códigos nuevos, ver el aviso "Sin conexión", quitar el modo
      avión y comprobar que las 3 lecturas llegan al panel del administrador.
- [ ] **Cerrar jornada en modo avión:** debe avisar que faltan lecturas por enviar y no borrar nada.
- [ ] Lectura con el sol de la entrada y con la pantalla rota o con poco brillo.
- [ ] `node respaldo.js` y `node restaurar.js <archivo>`: debe decir "Se escribirian 0 documentos".
- [ ] Borrar los datos de prueba.

## El día anterior

- [ ] `node respaldo.js`.
- [ ] En Notificaciones no quedan correos pendientes ni con error.
- [ ] Tablets cargadas, con bloqueo de pantalla y sesión abierta una vez con internet
      (así guardan la lista). Una tablet de repuesto y un celular para compartir internet.
- [ ] `node lista-entrada.js` e imprimir la lista, una por entrada. Se destruye al terminar.

## Si falla durante la ceremonia

| Falla | Plan |
|---|---|
| Se cae internet | Seguir leyendo: la tablet valida con su lista y envía después. Pasarse al internet del celular. Mientras tanto, cada persona entra solo por una puerta. |
| Una tablet no lee | Digitar la cédula; comparar el nombre con el documento. |
| Se daña una tablet | Usar la de repuesto con la misma cuenta de operador. |
| Se cae Firebase del todo | Lista impresa: tachar a cada persona que entra. |
| Alguien dice que está invitado y no aparece | Lo resuelve el administrador, no el operador de la fila. |

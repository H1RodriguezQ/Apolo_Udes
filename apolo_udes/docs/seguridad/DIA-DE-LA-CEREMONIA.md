# Simulacro y día de la ceremonia

## Simulacro (una semana antes, con las tablets reales)

- [ ] La versión que se ve en el inicio de sesión es la misma en todas las tablets y en
      <https://apolo-udes.web.app/version.json>.
- [ ] Un graduando de prueba se registra desde un celular, llega el correo y abre el QR.
- [ ] Se lee ese QR en la tablet 1 (**Puede ingresar**) y en la 2 (**Código ya utilizado**).
- [ ] Se digita la cédula de otro invitado: puede ingresar una sola vez.
- [ ] **Modo avión en la tablet 1:** leer códigos de las dos entradas (la columna "Entra por"
      de `lista-entrada.js` dice cuál es cuál). Acepta los suyos y a los otros les dice
      "Vaya a la Entrada 2". La tablet 2, con internet, avisa en menos de un minuto que la
      Entrada 1 perdió el internet y tampoco acepta a sus familias. Al quitar el modo avión,
      las lecturas llegan al panel del administrador.
- [ ] **Cerrar jornada en modo avión:** debe avisar que faltan lecturas por enviar y no borrar nada.
- [ ] **Fila:** 30 personas con código en cada entrada, con el tiempo medido. Anotar cuántas
      pasan por minuto: con eso se sabe a qué hora hay que abrir puertas.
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
| Se cae internet | Seguir leyendo: la tablet valida con su lista y envía después. Pasarse al internet del celular. Mientras tanto cada familia entra por una sola puerta, y la tablet dice cuál. |
| Una tablet no lee | Digitar la cédula; comparar el nombre con el documento. |
| Se daña una tablet | Usar la de repuesto con la misma cuenta de operador y, con internet, tocar **Usar esta en su lugar**. Si la entrada se cierra del todo, en la otra tablet tocar **Ya no está en uso**. |
| Se cae Firebase del todo | Lista impresa: tachar a cada persona que entra. |
| Alguien dice que está invitado y no aparece | Lo resuelve el administrador, no el operador de la fila. |

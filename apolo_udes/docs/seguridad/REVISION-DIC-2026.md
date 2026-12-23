# Revisión de seguridad (diciembre de 2026)

Revisión de todo el sistema antes de la ceremonia: reglas de Firestore y
Storage, roles, páginas públicas, código QR en la entrada, servidor de correos
(Apps Script) y secretos en el repositorio. Ordenado de más a menos grave.

## Lo que ya estaba bien

- **Reglas de Firestore:** todo cerrado por defecto; el registro público solo
  puede ocupar cupos que existen, no inflar el contador, ni repetir cédula; la
  hora la pone el servidor; bitácoras solo de inserción.
- **Storage:** cerrado por completo.
- **Códigos QR:** 26 caracteres al azar (unos 130 bits) generados con azar
  seguro; no se pueden adivinar. Cada código entra una sola vez: la colección
  `usos` decide en el servidor quién llegó primero aunque lean dos tablets.
- **IDs de los enlaces** (graduando, invitado, directivo): aleatorios de 20
  caracteres; no se pueden recorrer.
- **Secretos:** no hay cuentas de servicio, llaves ni contraseñas en el
  repositorio ni en su historial. La `apiKey` de Firebase que aparece en las
  páginas es pública por diseño (identifica el proyecto, no da permisos).
- **Correos:** todo dato que entra a la plantilla se escapa (no se puede
  inyectar HTML); los botones de "No podré asistir" piden un toque, así que
  un antivirus que abre el enlace no responde por la persona.

## Hallazgos

| # | Gravedad | Hallazgo | Estado |
|---|---|---|---|
| 1 | Alta | App Check apagado: cualquiera que copie la configuración puede escribir en el registro público con un script, sin pasar por la página. | **Registrado (5-dic):** clave de Fraud Defense creada, app web registrada y clave puesta en las páginas. Falta publicar, mirar las métricas unos días y pulsar **Aplicar** en Firestore. Las tablets siguen sin registrar. |
| 2 | Alta | El reloj de 5–7 min empezaba al **abrir** el enlace. Los antivirus del correo (por ejemplo Safe Links de Outlook) abren los enlaces solos para revisarlos y podían gastar el tiempo del graduando antes de que él lo viera. | **Corregido:** el tiempo empieza al tocar "Empezar a registrar". |
| 3 | Alta (disponibilidad) | Cuota de correos: un Gmail personal manda unos 100 correos al día. Al acabarse, los enlaces de registro quedaban marcados como "error" y las campañas a medias no se retomaban. | **Mitigado:** al acabarse la cuota el servidor se detiene y deja todo pendiente para el día siguiente; las campañas grandes siguen por partes donde quedaron. Falta decidir la cuenta (una cuenta institucional de Workspace manda 1.500 al día). |
| 3b | Alta | Las campañas masivas buscaban estados que la app nunca escribe (`anulada`, `rechazada`, `confirmada`): "Todos" les escribía a invitados anulados y a quienes dijeron que no (gastando cuota), y "Confirmados" no le llegaba a nadie. | **Corregido:** se usan `estado: 'anulado'` y `confirmacion: 'confirmado' / 'rechazado'`, como la app. |
| 4 | Media | En la entrada se puede digitar la **cédula** en vez de leer el QR. Quien conozca la cédula de un invitado puede entrar en su lugar si llega primero. | Por diseño (plan B si el QR falla). Recomendación: con cédula digitada, el operador pide el documento físico y compara el nombre que muestra la pantalla. |
| 5 | Media | Las tablets de los operadores descargan la lista completa de invitados con sus códigos (para funcionar sin internet). Una tablet perdida o robada expone esos códigos. | Aceptado. Recomendación: tablets con bloqueo de pantalla, y si se pierde una, `regenerar-codigos.js` y reenviar. |
| 6 | Baja | Sin internet, dos tablets podrían dejar pasar el mismo código (cada una decide sola hasta reconectarse). | Aceptado; la pantalla ya avisa "sin conexión". |
| 7 | Baja | Sin Política de Seguridad de Contenido (CSP) en la web. | **Corregido (22-dic):** CSP en `firebase.json`, probada en un navegador con las 6 páginas y la app. |
| 8 | Baja | Google recomienda reCAPTCHA **Enterprise** para integraciones nuevas de App Check (el código usa reCAPTCHA v3, que sigue funcionando). | **Resuelto:** se usó Fraud Defense, como recomienda Google. |

## Pruebas

- Página de registro en Chrome contra el emulador: al abrir el enlace **no**
  se guarda `inicioRegistro` ni se ve el formulario; al tocar el botón se
  guarda la hora del servidor y el reloj marca 07:00; al recargar sigue el
  reloj sin volver a preguntar.
- `apps-script/test/cuota.test.js` (3 casos): reconoce el aviso de cuota en
  inglés y en español, deja los enlaces pendientes (no en error) y devuelve a
  "pendiente" una campaña que no alcanzó a salir. Además, una campaña más
  grande que la cuota sale por partes en varios días sin repetir a nadie
  (`enviadosA`), y los filtros de "todos / confirmados / pendientes" (5 casos).

## Invitados sin correo (celular y WhatsApp)

El correo del invitado ahora es opcional: hay que escribir **correo o
celular** (al menos uno; las reglas lo exigen). Al terminar, la página muestra
por cada invitado **Enviar por WhatsApp** (abre el chat con su número y el
enlace de "Mi invitación") y **Ver invitación**. En "Mi invitación" hay un
botón para **descargar la invitación como imagen** (se arma en el celular,
no sale a ningún servidor). El servidor de correos le asigna el código a todo
invitado registrado en la web, tenga o no correo; a quien no tiene correo no
le manda nada. Seguridad: el enlace es secreto (ID aleatorio de 20
caracteres) y el QR sigue sirviendo para una sola entrada; quien reciba el
enlace reenviado podría usarlo, igual que un correo reenviado, por eso en la
entrada se pide también el documento.

## Segunda vuelta (22 de diciembre de 2026)

Se corrigió todo lo que encontró la evaluación de requisitos. Lo más grave eran
cosas que fallaban sin avisar:

| Qué pasaba | Cómo quedó |
|---|---|
| Los directivos nunca recibían correo: el servidor de correos no miraba esa lista. | `enviarInvitacionesDirectivos()`. |
| Anular a un invitado fallaba siempre (Firestore exige leer antes de escribir). | Se corrigió el orden; prueba con el código viejo y el nuevo. |
| La hora por facultad no llegaba al correo y las 4 esquinas salían rotas. | Corregido en `Codigo.gs`. |
| Las campañas largas pasaban los 6 minutos que da Google y quedaban a medias. | Se detienen a los 4,5 min y siguen solas en la próxima vuelta. |
| Cerrar la jornada sin internet borraba lecturas sin enviar. | Espera a enviarlas; si no puede, no borra y lo dice. |
| El script de correos pedía permiso sobre todo el buzón de Gmail. | Solo pide permiso para enviar. |
| Operadores y rol consulta podían bajar cédula, correo y teléfono de todos los graduandos. | Solo el administrador. |
| Un invitado anulado podía "confirmar". | Lo rechazan las reglas. |
| Sin aviso de privacidad, sin canal y sin prueba de la autorización. | `web/privacidad.html`, y cada registro guarda fecha y versión. |
| Desde un país con otra hora la página mostraba el día anterior. | Siempre con la hora de Colombia. |
| El respaldo omitía dos colecciones y no había cómo restaurarlo. | Completo, con `restaurar.js` y prueba de ida y vuelta. |
| 10 fallas conocidas en bibliotecas de `admin-scripts` (2 críticas). | 0 en los tres `package-lock.json`. |

Agregado el 23 de diciembre: S-28 a S-31 de `FORTALECIMIENTO.md` (una sola entrada sin
internet, dos pasos, bloqueo de la tablet y autorización de cada invitado).

Limitaciones conocidas y aceptadas: los hallazgos 4, 5 y 6 de arriba; y una misma
cédula puede quedar invitada por dos graduandos distintos (dos hermanos que se
gradúan), con un código por cada invitación.

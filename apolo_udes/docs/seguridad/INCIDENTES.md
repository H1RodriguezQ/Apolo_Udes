# Qué hacer si algo sale mal

Primero se detiene el daño, después se investiga. Anotar hora y qué se hizo.

| Qué pasó | Qué hacer ya | Después |
|---|---|---|
| **Se pierde una tablet** | App → Usuarios: poner **inactivo** al operador (las reglas lo sacan de inmediato). Firebase → App Check → borrar el token de esa APK si se usa. | La tablet guarda la lista de invitados con sus códigos. Si falta más de un día para la ceremonia: `regenerar-codigos.js` y reenviar. Si es ese mismo día: pedir también el documento físico. |
| **Alguien entró a la cuenta del administrador** | Firebase → Authentication: deshabilitar la cuenta y cambiar la contraseña. | Revisar la Bitácora desde esa hora. Restaurar lo dañado con `restaurar.js`. |
| **Se filtró `serviceAccount.json`** | Google Cloud → IAM → Cuentas de servicio → Claves: **borrar esa clave** y crear otra. | Esa clave se salta las reglas: revisar qué cambió y restaurar. |
| **Entraron al Gmail o al script** | Cambiar la contraseña, cerrar las otras sesiones, y en Apps Script borrar los activadores. | Revisar los enviados y avisar a quien haya recibido algo falso. |
| **Se borraron o dañaron datos** | No importar nada más. `node restaurar.js <respaldo>` para ver qué falta y luego `--aplicar`. | Con `--sobrescribir` solo si también hay datos cambiados. |
| **La página no abre o falla tras publicar** | Firebase → Hosting → historial de versiones → **Revertir**. Las reglas se revierten aparte: Firestore → Reglas → historial. | Revisar la prueba que faltó y publicar de nuevo. |
| **No salen los correos** | App → Notificaciones muestra el motivo. Si es la cuota de Gmail (unos 100 al día), sigue solo al día siguiente. | Mandar por WhatsApp los urgentes. |

## Si se vieron o se copiaron datos personales

1. Guardar pruebas: capturas, Bitácora, hora y cuántas personas.
2. Avisar **el mismo día** a la UDES (habeasdata@udes.edu.co y la Dirección de Graduados).
3. La universidad, como responsable, lo reporta a la **SIC dentro de los 15 días hábiles**
   siguientes a detectarlo, y decide cómo avisar a las personas.
4. Escribir qué pasó, por qué y qué se cambió para que no se repita.

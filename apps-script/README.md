# Servidor de correos (Google Apps Script)

Los correos de Apolo UDES no los manda la tablet: los manda **Google Apps
Script**, que corre en los servidores de Google. La app solo deja una petición
en la colección `solicitudes_correo` de Firestore y este proyecto la procesa.

¿Por qué así? Porque si el correo saliera desde la app, la contraseña del
correo quedaría **dentro del APK**: cualquiera que descomprimiera el archivo
podría leerla. Además, el envío dependería de que la tablet siga encendida y
con datos durante la ceremonia.

## Archivos

| Archivo | Qué hace |
|---|---|
| `Codigo.gs` | Lógica del servidor: lee Firestore, arma el correo con la plantilla y lo manda con MailApp. |
| `qr.gs` | Genera el PNG del código de acceso (codificador QR propio, sin servicios externos). |
| `plantilla-invitacion.html` | La tarjeta de invitación tal como se ve en el navegador. Fuente única del diseño. |
| `imagenes.gs` | Logos, birrete y esquinas en base64: viajan dentro del correo. |
| `sincronizar-plantilla.js` | Copia el HTML dentro de la constante `PLANTILLA` de `Codigo.gs`. |
| `appsscript.json` | Ajustes del proyecto: zona horaria y permisos que se piden. |
| `test/` | Pruebas locales con Node (renderizador y QR). |

## Instalación

1. Abrir <https://script.google.com> → **Nuevo proyecto**.
2. Pegar el contenido de `Codigo.gs`, `qr.gs` e `imagenes.gs`, cada uno en
   su archivo (el editor los llama "Archivos"): **Archivo → Importar** o crearlos desde
   el menú **+**.
3. Subir `appsscript.json`: en **Ajustes del proyecto** activar
   *"Mostrar el archivo de manifiesto"* y reemplazarlo por el de esta carpeta.
4. Guardar. Al abrir el proyecto pide permiso: aceptar (pide *enviar correos*,
   Firestore vía `datastore` y peticiones de red; **no** pide leer el buzón).
5. En **Editor → Despachadores automáticos**: agregar despachador, función
   `enviarCorreos`, intervalo **cada 5 minutos**.
6. Probar con el botón **Ejecutar → enviarPruebaInvitacion** (ver abajo).

## Configuración

Al inicio de `Codigo.gs`:

| Constante | Qué es |
|---|---|
| `POLITICA_URL` | Aviso de privacidad (Ley 1581). Es `web/privacidad.html`, publicada con el Hosting. Si queda vacía, el pie sale sin enlace. |
| `LOGOS_URL` | URL absoluta del PNG de los logos oficiales ya publicado en Firebase Hosting. Si queda vacía, el correo muestra el texto alternativo de la imagen. |
| `INSCRIPCION_URL` | Página pública donde el graduando se registra y ve su QR. |

El correo que recibe las pruebas **no va en el código** (el repositorio es
público): **Ajustes del proyecto → Propiedades de la secuencia de comandos →
Agregar**, nombre `CORREO_PRUEBA`, valor: su correo.

### Si ya estaba instalado (cambio de diciembre de 2026)

1. Pegar otra vez `Codigo.gs`, `qr.gs`, `imagenes.gs` y `appsscript.json`.
2. Crear la propiedad `CORREO_PRUEBA`.
3. Ejecutar `enviarPruebaInvitacion` una vez: Google pide permiso de nuevo,
   porque ahora el script solo puede **enviar** correos.
4. Ver que el activador de `enviarCorreos` cada 5 minutos siga en la lista.

## Qué pasa si algo falla

| Situación | Qué hace el servidor |
|---|---|
| Se acaba la cuota del día (unos 100 correos en un Gmail personal) | Deja todo pendiente y sigue solo cuando Google la renueva. Los códigos se asignan igual, así que el enlace de WhatsApp funciona. |
| Google corta la ejecución (6 minutos) | A los 4,5 minutos deja de empezar envíos. Si aun así la corta, la siguiente vuelta retoma la campaña donde iba, sin repetir a nadie. |
| Dos vueltas se cruzan | Un candado (`LockService`) hace que la segunda se salte. |
| Un correo está mal escrito | Se intenta 3 veces y el invitado queda con `correoAuto: 'error'`. En las campañas se cuenta en `omitidos` y la app lo muestra. |

## Cómo probar el correo antes de la ceremonia

1. Con la propiedad `CORREO_PRUEBA` creada, ejecutar
   `enviarPruebaInvitacion` (o usar el menú **Apolo UDES** si el proyecto está
   enlazado a una hoja de cálculo).
2. Revisar el resultado en **tres** sitios, porque cada uno pinta el HTML a su
   manera:
   - Gmail en la web,
   - Gmail en el celular,
   - Outlook (el más exigente con las tablas y las fuentes).
3. Comprobar que: el QR se ve y se lee con la cámara, el nombre aparece bien
   escapado, la fecha y la hora coinciden con la de `configuracion/evento`, y
   el asunto trae el número de ceremonia.

## Cambiar el diseño del correo

1. Editar `plantilla-invitacion.html` (se puede abrir en el navegador para
   ver cómo queda).
2. Ejecutar `node sincronizar-plantilla.js`.
3. Volver a pegar `Codigo.gs` en el proyecto de Apps Script.

Las reglas del diseño de correo, por si se toca la plantilla:

- todo con **tablas** y **estilos en línea**; el bloque `<style>` solo puede
  contener las reglas `@media` de 520px y 360px (Outlook ignora las clases),
- el QR va con `<img src="cid:qr">`: **nunca** con `data:base64` (Gmail lo
  bloquea) ni apuntando a un servicio externo,
- siempre debe existir una versión en texto plano (la arma `textoPlano`).

## Pruebas locales

```bash
cd test
npm install
npm test
```

`plantilla.test.js` comprueba el renderizador: que reemplace las marcas, que
escape un `<script>` escrito en un nombre, que no deje ninguna `{{` y que el
bloque de estilos solo tenga `@media`.

`qr.test.js` comprueba el QR de verdad: genera el código, lo dibuja como imagen
y lo **lee de vuelta con jsQR** (una librería ajena, la misma idea que usan
los escáneres). Si jsQR devuelve el texto exacto, un celular lo va a poder
leer. También valida el PNG byte a byte (firma, CRC y compresión).

`correos.test.js` arma los correos completos con Google simulado: hora por
facultad, imágenes, enlaces, cuota, cortes a la mitad y vueltas cruzadas.

`integracion.test.js` hace lo mismo contra el **emulador de Firestore**, con
1.250 invitados (el comando está al inicio del archivo).

## Seguridad y datos personales

- El correo **no** lleva cédula ni teléfono: solo nombre del invitado,
  graduando, programa, datos de la ceremonia y el código de acceso.
- El contenido del correo y el código QR **nunca** se escriben en los
  registros de ejecución (`Logger`): solo se registra si algo falló.
- Las reglas de Firestore le prohíben a la app avanzar el estado de una
  solicitud de correo: mentir sobre el estado taparía un fallo de envío. Solo
  este servidor (con la cuenta de servicio) puede marcar `estado` y `enviados`.

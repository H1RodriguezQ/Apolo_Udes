# Pruebas de `firestore.rules` (capa 2)

`firestore.rules` es la **segunda capa de validación**: la primera vive en la
app (`lib/core/validators/validadores_graduando.dart`) y en la página pública
(`web/js/invitados-validaciones.js`). Este directorio comprueba que las reglas hacen lo que
la app asume y que no se cuela nada por el lado del servidor.

Todo corre contra el **emulador de Firestore con las reglas reales del
proyecto**: no hay peticiones a producción ni datos personales reales.

## Cómo se ejecuta

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File rules-tests\ejecutar.ps1
```

Sale con código distinto de 0 si alguna comprobación falla, y por eso sirve
también como paso de verificación antes de desplegar (`firebase deploy
--only firestore:rules`).

**Requisitos:** Java 17 o superior (lo necesita el emulador; se busca en el
`PATH`, en `JAVA_HOME`, en `APPOLO_JAVA_HOME` y, como último recurso, en un
JRE portátil) y el CLI de Firebase (`npm install -g firebase-tools`). No
requiere iniciar sesión en Firebase: el proyecto se llama `demo-apolo`, que es
un identificador de demostración y por eso nunca toca la nube.

## Qué comprueba `casos.ps1` (67 casos)

| Bloque | Cubre |
| --- | --- |
| A | Denegación por defecto y documentos realmente públicos (`graduandos_publico`, `configuracion`, `invitados` de la página de confirmación) |
| B | Matriz de roles: los datos completos de `graduandos` (cédula, correo, teléfono) solo los lee el administrador; el operador usa `graduandos_publico` |
| C | `configuracion` solo la escribe el administrador |
| D | `usuarios`: lectura propia vs ajena, creación válida, correo inválido, operador sin punto de validación, no autoeliminarse |
| E | `validaciones`: solo inserción, solo el propio `puntoValidacion`, `operadorId` propio y sin borrado ni edición (sin repudio) |
| F | `auditoria`: claves exactas, autor propio, lectura solo de admin, no admite ediciones |
| G | `solicitudes_correo`: solo admin, sin saltos de línea en el asunto, solo petición nueva (nunca marcar como enviada) |
| H | Registro público: lote completo (cupo + índice único + invitado + contador), validadores de nombre/correo/documento, y confirmación de asistencia **una sola vez** |

### Tiempo por graduando (`tiempo-registro.test.mjs`)

15 casos del tiempo de 5 a 7 minutos que tiene cada graduando desde la primera
vez que abre su enlace (marca única con la hora del servidor, vencido, sin
reinicio al recargar, límites de `minutosRegistro`). Usa
`@firebase/rules-unit-testing`:

```powershell
cd C:\Apolo-Udes\apolo_udes
npm ci
npm run test:reglas
```

### Correo o celular del invitado (`contacto-invitado.test.mjs`)

9 casos: el invitado se registra con correo, con celular o con los dos, pero
nunca sin ninguno; el celular es colombiano de 10 dígitos que empieza por 3
(sin `+57`, que la página quita antes). Se ejecuta igual que la anterior,
con el mismo comando.

### Permisos, autorización de datos y anulación (`permisos.test.mjs`)

También la autorización del propio invitado y su solicitud de borrado, qué tablet responde
por cada entrada (`presencia`) y que con dos pasos la contraseña sola no abra nada.

23 casos: qué puede leer cada rol en las 13 colecciones, que ningún invitado
entra sin la prueba de la autorización de datos (fecha del servidor y versión
del aviso), que un invitado anulado ya no puede responder y que anular a uno
renumera los cupos. Va en el mismo comando.

## Notas técnicas (por qué está escrito así)

- **Autenticación:** el emulador acepta JWT con `alg: "none"` y toma `sub` como
  `uid`, así se emula a cada rol sin necesitar el emulador de Auth. `Bearer
  owner` es la llave de administrador del emulador y se usa solo para sembrar
  los datos de partida (los perfiles `usuarios/{uid}`: las reglas leen el rol
  desde ahí).
- **Hora del servidor:** en REST no existe `serverTimestamp`. Van **dos
  escrituras sobre el mismo documento en el mismo commit**: primero los campos
  y luego el `transform` con `setToServerValue: REQUEST_TIME`, porque en el
  proto `Write.update` y `Write.transform` pertenecen al mismo `oneof` y no
  pueden ir en la misma escritura.
- **Máscaras:** `updateMask` va como hermano de `update` dentro del `Write`,
  nunca dentro del `Document`.
- **Repetibilidad:** los IDs llevan la marca de tiempo del arranque (`$run`),
  así la suite se puede ejecutar tantas veces como se quiera aunque el
  emulador conserve los datos entre arranques.

## Relación con la capa 1

Si se cambia un patrón de validación hay que cambiarlo en **los tres sitios**
y volver a correr ambas pruebas:

1. `lib/core/validators/validadores_graduando.dart` → `flutter test test/validadores_graduando_test.dart`
2. `firestore.rules` (funciones `esCorreo`, `esNombrePersona`, `esDocumento`) → `rules-tests\ejecutar.ps1`
3. `web/js/invitados-validaciones.js` (`RE_CORREO`, `RE_DOCUMENTO`, `RE_NOMBRE`, `esDocumentoFicticio`)

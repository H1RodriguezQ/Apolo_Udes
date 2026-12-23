# Publicar Apolo

Nada de aquí corre solo. Se publica desde el computador del administrador, con el
CLI de Firebase y las credenciales en `C:\Apolo-Udes\claves`.

## 1. Antes

1. En GitHub, el cambio tiene todas las revisiones en verde (app, reglas, páginas,
   correos, respaldos y dependencias).
2. Si cambió algo visible, subir la versión en `pubspec.yaml` y en
   `lib/core/constants/app_constants.dart` (una prueba revisa que coincidan). Con eso
   se sabe qué está publicado: <https://apolo-udes.web.app/version.json>.
3. `cd C:\Apolo-Udes\admin-scripts` y `node respaldo.js`.

## 2. Reglas y páginas, siempre juntas

```powershell
cd C:\Apolo-Udes\apolo_udes
powershell -ExecutionPolicy Bypass -File scripts\compilar.ps1 web
firebase deploy --only firestore:rules,hosting
```

**No publicar una sin la otra:** desde la 2.5.0 las reglas rechazan un registro sin la
prueba de la autorización, y esa prueba la manda la página nueva. Si solo se publica
una de las dos, nadie puede registrar invitados.

## 3. Tablets, el mismo día

```powershell
powershell -ExecutionPolicy Bypass -File scripts\compilar.ps1 apk
```

La APK queda en `build\app\outputs\flutter-apk\app-release.apk`. Las tablets con una
versión anterior a la 2.5.0 dejan de ver la lista de graduandos, porque ahora solo la
lee el administrador. Hay que instalar la nueva en todas.

## 4. Correos

Seguir "Si ya estaba instalado" en [`apps-script/README.md`](../../apps-script/README.md).

## 5. Comprobar

- [ ] `node comprobar-publicado.js` (en `admin-scripts`) no marca nada por corregir. Mientras App
      Check no esté aplicado, ese es el único `[X]` esperado.
- [ ] `privacidad.html` abre, y un registro de prueba termina y llega el correo.
- [ ] La app web entra, y el panel de Acceso enciende la cámara.
- [ ] Una tablet lee el QR de prueba dos veces: la segunda dice "Código ya utilizado".
- [ ] En el navegador (F12 → Consola) no hay avisos de "Content Security Policy".

## Devolverse

- **Páginas:** Firebase → Hosting → historial → Revertir.
- **Reglas:** Firestore → Reglas → historial → la anterior. Devolver las dos juntas.
- **Datos:** `node restaurar.js <respaldo>` (ver `admin-scripts/README.md`).

## Registro de versiones

| Fecha | Versión | Qué se publicó | Quién |
|---|---|---|---|
| antes del 22-dic-2026 | 2.4.1+1 | Lo que está hoy en línea. Sin registro de qué cambios incluye. | |
| _pendiente_ | 2.5.0+2 | PR 1 a 5: histórico, rediseño, seguridad y correcciones de la evaluación | |

## Datos de prueba

`limpieza.js` y `arreglos.js` son para los datos de prueba viejos: muestran lo que
harían y solo escriben con `--aplicar`. Al terminar una ceremonia real se usa
`admin-scripts/fin-ceremonia.js`.

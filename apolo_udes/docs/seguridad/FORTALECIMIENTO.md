# Fortalecimiento de seguridad (noviembre de 2026)

Medidas agregadas después del análisis STRIDE. Todas funcionan en el plan
gratuito de Firebase. Las que necesitan una clave quedan **apagadas** hasta
que se configure, así la app nunca deja de funcionar a mitad de camino.

| ID | Medida | Qué evita | Estado |
|---|---|---|---|
| S-13 | App Check (reCAPTCHA v3 en la web, token por tablet) | Que un script con la configuración copiada lea o escriba en Firestore | Listo en el código; falta la clave y activar el control |
| S-14 | Encabezados de seguridad en la web | Que otra página meta Apolo en un marco para engañar al usuario (clickjacking), que el navegador adivine tipos de archivo, y que se filtre la dirección con el ID del invitado | Activo al publicar |
| S-15 | APK firmada con llave propia | Que alguien instale una APK falsa encima de la real | Listo; falta crear la llave (una vez) |
| S-16 | Código ofuscado en la APK | Que se lea fácil el código si sacan la APK de una tablet | Activo con `scripts\compilar.ps1 apk` |
| S-17 | Cierre de sesión del administrador sin uso (10 min por defecto) | Que alguien use la cuenta del admin en un equipo que quedó abierto | Activo, con 3 pruebas automáticas |
| S-18 | Respaldo manual de la base (`respaldo.js`) | Perder datos si algo se borra por error (el plan gratis no tiene copias) | Activo; correrlo antes de cada ceremonia |
| S-19 | El nombre del graduando guardado en el invitado tiene que ser el real | Que alguien registre invitados con un nombre de graduando inventado, que luego sale en las listas | Activo en las reglas, con prueba |
| S-20 | Fecha de cierre del registro de invitados (Ajustes) | Que se sigan registrando invitados hasta el día del grado con un enlace reenviado | Activo en las reglas, con 2 pruebas; la fecha la pone el admin |
| S-21 | Política de seguridad de contenido (CSP) en `firebase.json` | Que un código ajeno corra en las páginas o les mande datos a otros sitios | Activo al publicar; las 6 páginas y la app se probaron con ella en un navegador |
| S-22 | Bibliotecas de QR servidas desde la propia página | Que cambien el código en cdnjs o unpkg y afecte a Apolo | Activo al publicar |
| S-23 | La cédula, el correo y el teléfono de los graduandos solo los lee el administrador | Que una tablet perdida o una cuenta de operador exponga la lista | Activo en las reglas, con pruebas |
| S-24 | Prueba de la autorización de datos en cada invitado (`autorizacionFecha`, `autorizacionVersion`) | No poder demostrar la autorización (Ley 1581, art. 9 y 17) | Activo en las reglas, con pruebas |
| S-25 | Android sin copia en la nube (`allowBackup=false`) y sesión que borra la caché al cerrar | Que los datos queden en la cuenta de Google de la tablet o en el equipo | Activo en la próxima APK |
| S-26 | Restauración (`restaurar.js`) y borrado al terminar (`fin-ceremonia.js`) | Un respaldo que no se puede usar, o guardar datos más de lo prometido | Activo, con 8 pruebas |
| S-27 | Revisión automática en cada cambio (GitHub Actions) y avisos de Dependabot | Publicar algo roto o con bibliotecas inseguras | Activo al unir los PR |
| S-28 | Una sola entrada por familia cuando falla el internet (`puertas_service.dart`) | Que un código entre por las dos puertas mientras una tablet no tiene internet | Activo en la próxima APK, con pruebas en un Android en modo avión |
| S-29 | Verificación en dos pasos del administrador con una app de códigos | Que baste con robarse la contraseña | Lista en la app y en las reglas; falta habilitarla (paso 5) |
| S-30 | La app no abre en una tablet sin PIN, patrón o clave | Que quien encuentre la tablet vea la lista | Activo en la próxima APK |
| S-31 | Cada invitado autoriza el uso de sus datos antes de ver su código | Depender solo de lo que dice el graduando | Activo al publicar |

## Pasos que hace el administrador (una sola vez)

### 1. Llave propia para la APK (S-15)
```powershell
cd C:\Apolo-Udes\apolo_udes
powershell -ExecutionPolicy Bypass -File scripts\crear-llave-apk.ps1
```
Guarda una copia de `C:\Apolo-Udes\claves\apolo-tablets.jks` y de la
contraseña fuera del computador. La primera vez hay que desinstalar la app
vieja de cada tablet, porque cambia la firma.

### 2. App Check (S-13)
1. Firebase Console → **App Check** → **Apps**.
2. App web: **hecho el 5 de diciembre de 2026.** Se creó la clave
   "Apolo UDES web" (puntuación, dominios `apolo-udes.web.app`,
   `apolo-udes.firebaseapp.com` y `localhost`) en el proyecto de Cloud
   `apolo-udes`, y la app `apolo_udes (web)` quedó registrada con
   **Fraud Defense** (antes reCAPTCHA Enterprise; Google marcó el
   reCAPTCHA clásico como obsoleto). La clave del sitio ya está en las cuatro
   páginas públicas y en `lib/main.dart` (no es secreta). Gratis hasta
   10.000 evaluaciones al mes; cada visitante gasta una por hora.
3. App Android: registrar con **Play Integrity** (lo pide la consola), luego
   en el menú de la app → **Administrar tokens de depuración** → crear uno.
   Guardarlo en `C:\Apolo-Udes\claves\appcheck-token.txt`.
   *Por qué depuración:* las tablets no instalan la app desde Play Store, y
   Play Integrity solo reconoce apps de la tienda. El token va dentro de la
   APK, así que la protección en Android es menor que en la web; se acepta
   porque las tablets son de la universidad y la APK no se publica.
4. Compilar con `scripts\compilar.ps1 apk` y `scripts\compilar.ps1 web`, y publicar.
5. Esperar unos días mirando **App Check → Métricas**. Cuando casi todas las
   peticiones salgan como *verificadas*, pulsar **Aplicar** en Cloud Firestore.
   Antes no: si se aplica sin las claves, la app y las páginas dejan de funcionar.

### 3. Cierre del registro (S-20)
En **Ajustes → Cierre del registro de invitados** se elige el último día. Desde
el día siguiente la página muestra *"El registro de invitados está cerrado"* y
las reglas rechazan cualquier registro, aunque alguien intente saltarse la página.
El administrador puede seguir agregando invitados desde la app.

**Tiempo por graduando (pedido de la Dirección por el pico).** Cada graduando
tiene 5, 6 o 7 minutos (**Ajustes → Tiempo para registrar invitados**, 7 por
defecto) desde que toca **Empezar a registrar** en su enlace (abrirlo no gasta
tiempo: los antivirus del correo abren los enlaces solos para revisarlos). Esa hora la guarda el
servidor una sola vez en `graduandos_publico/{id}.inicioRegistro`; la página
muestra un reloj y, al llegar a cero, *"Se acabó el tiempo para registrar"*.
Recargar o abrir el enlace en otro celular no da más tiempo: las reglas
(`tiempoDelGraduando`) rechazan el registro con la hora del servidor. Si hace
falta darle más tiempo a alguien, el administrador borra ese campo en la
consola de Firebase (o le registra los invitados desde la app). Pruebas:
`rules-tests/tiempo-registro.test.mjs` (15 casos).

### 4. Respaldo antes de cada ceremonia (S-18)
```powershell
cd C:\Apolo-Udes\admin-scripts
node respaldo.js
```

### 5. Verificación en dos pasos de los administradores (S-29)
Es gratis (hasta 3.000 personas al día) y no pide tarjeta.
1. Firebase Console → **Authentication** → **Configuración** → *Actualizar* a
   "Firebase Authentication con Identity Platform".
2. ```powershell
   cd C:\Apolo-Udes\admin-scripts
   node dos-pasos.js --habilitar
   ```
3. Cada administrador: **Ajustes → Verificación en dos pasos de su cuenta → Activar**, con
   Google Authenticator u otra app de códigos.
4. `node dos-pasos.js` dice quién falta. Si alguien pierde el celular:
   `node dos-pasos.js --quitar correo@udes.edu.co`.

Aparte, activarla también en las cuentas de Google y GitHub que administran el proyecto.

### 6. Comprobar lo publicado
Después de cada publicación, `node comprobar-publicado.js` (en `admin-scripts`) mira
desde afuera la versión, las defensas de las páginas, que nadie pueda listar datos y si
App Check ya está aplicado.

### 7. Control de cambios
En GitHub, **Settings → Branches → Add rule** para `main`: exigir pull request y las
pruebas `flutter`, `emuladores`, `android`, `correos` y `dependencias`.

## Lo que no se hizo y por qué
- **Copias automáticas de la base:** exigen el plan de pago; se hacen con `respaldo.js`.
- **Verificar el correo de cada invitado o poner captcha en el registro:** se
  consideró exagerado. Cada graduando tiene máximo 2 o 3 cupos, así que el
  abuso posible ya está limitado, y App Check frena a los scripts.

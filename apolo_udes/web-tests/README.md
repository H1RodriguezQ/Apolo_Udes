# Pruebas en un navegador real

Con las reglas y las cabeceras de seguridad reales, contra los emuladores. Nunca tocan
la base de datos de verdad.

```powershell
cd C:\Apolo-Udes\apolo_udes
npm ci
npx playwright install chromium      # una vez
npm run test:paginas                 # 25 casos de las páginas públicas

flutter build web --release --dart-define=EMULADOR=true -o build/web-pruebas
npm ci --prefix ../admin-scripts
npm run test:app                     # la app: administrador, operador y entrada
```

`build/web-pruebas` está conectada al emulador: **no se publica**. Necesita Node 20 o
superior y Java 21. Con `CAPTURAS=carpeta` guarda una imagen de cada caso.

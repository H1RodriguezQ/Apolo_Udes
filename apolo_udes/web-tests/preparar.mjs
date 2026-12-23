// Crea firebase.pruebas.json: el firebase.json del proyecto, tal cual (mismas
// cabeceras de seguridad y mismas reglas), pero sirviendo web/ sin compilar la
// app. Con `node preparar.mjs build/web-pruebas` sirve la app ya compilada.
import { readFileSync, writeFileSync } from 'node:fs';
const raiz = new URL('../', import.meta.url);
const c = JSON.parse(readFileSync(new URL('firebase.json', raiz), 'utf8'));
c.hosting.public = process.argv[2] || 'web';
delete c.flutter;
c.emulators = { firestore: { port: 8080 }, auth: { port: 9099 }, hosting: { port: 5005 }, ui: { enabled: false }, singleProjectMode: true };
writeFileSync(new URL('firebase.pruebas.json', raiz), JSON.stringify(c, null, 2));

# Scripts de administración

Se corren en el computador del administrador (`npm ci` la primera vez). Usan
`C:\Apolo-Udes\claves\serviceAccount.json`, que **nunca** se sube. Los que cambian datos
solo muestran lo que harían, hasta que se les agrega `--aplicar`.

| Script | Para qué |
|---|---|
| `respaldo.js` | Copia toda la base en `claves\respaldos`. Antes de cada ceremonia y de importar un Excel |
| `restaurar.js <archivo>` | Vuelve a poner lo que falta. Con `--sobrescribir` también lo que cambió. Nunca borra |
| `lista-entrada.js` | Lista para imprimir, por si fallan las tablets en la entrada |
| `fin-ceremonia.js` | Borra los datos personales al terminar (máximo 30 días). Exige el Histórico guardado y hace un respaldo antes |
| `datos-persona.js --documento N` | Muestra o borra todo lo de una cédula, para las solicitudes de la Ley 1581 |
| `datos-persona.js --solicitudes` | Invitados que pidieron borrar sus datos desde su invitación |
| `dos-pasos.js` | Habilita la verificación en dos pasos, dice qué administrador falta y la quita a quien perdió el celular |
| `comprobar-publicado.js` | Revisa desde afuera lo publicado: versión, defensas y App Check |
| `regenerar-codigos.js` | Códigos nuevos si se pierde una tablet o se filtra la lista |
| `asignar-rol.js`, `crear-espejo-publico.js`, `borrar-pruebas.js` | Tareas puntuales; cada uno explica su uso al comienzo |
| `sembrar-emulador.js` | Datos inventados, solo para el emulador |

## Pruebas

Desde `apolo_udes` (ahí está el emulador; `npm ci` la primera vez):

```powershell
npx firebase emulators:exec --only firestore --project demo-apolo "node --test ../admin-scripts/test/respaldo.test.js"
```

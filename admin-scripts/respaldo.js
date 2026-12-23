// ============================================================================
// Respaldo de la base de datos de Apolo en un archivo JSON.
//
// El plan gratuito de Firebase no hace copias automáticas, así que este
// script las hace a mano. Correrlo antes de cada ceremonia, antes de
// importar un Excel grande y antes de limpiar datos. Para volver a poner los
// datos: restaurar.js.
//
// El archivo queda en C:\Apolo-Udes\claves\respaldos (tiene datos
// personales: esa carpeta NUNCA se sube a GitHub ni se comparte, y los
// respaldos se borran con fin-ceremonia.js cuando ya no hacen falta).
//
// Uso (desde la carpeta admin-scripts):
//   node respaldo.js
//   node respaldo.js --credencial C:\ruta\serviceAccount.json
// ============================================================================
const { conectar, guardarRespaldo, salirConError } = require("./comun");

const { db, proyecto } = conectar();
guardarRespaldo(db, proyecto).then(() => process.exit(0), (e) => salirConError("Error: " + e.message));

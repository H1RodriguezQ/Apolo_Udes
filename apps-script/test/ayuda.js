/**
 * ayuda.js — lo que comparten las pruebas: carga Codigo.gs, qr.gs e
 * imagenes.gs en Node con los servicios de Google simulados.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const leer = (archivo) => fs.readFileSync(path.join(__dirname, '..', archivo), 'utf8');

/**
 * Servidor de correos con una base de datos en memoria.
 *
 * @param {Object} datos    { coleccion: { id: { campo: valor } } }
 * @param {Object} opciones
 *   cuota: correos que deja mandar Gmail · alEnviar(correo): puede lanzar
 *   fetch: reemplaza la base en memoria (pruebas contra el emulador)
 *   base:  dirección de Firestore que reemplaza a la de Google
 */
function servidor(datos = {}, opciones = {}) {
  const enviados = [];
  const registros = [];
  const candado = { libre: true };
  const cuota = opciones.cuota === undefined ? Infinity : opciones.cuota;

  const contexto = vm.createContext({
    Logger: { log: (t) => registros.push(String(t)) },
    ScriptApp: { getOAuthToken: () => 'owner' },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => (candado.libre ? !(candado.libre = false) : false),
        releaseLock: () => { candado.libre = true; },
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => (opciones.propiedades || {})[k] || null }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      getUuid: () => crypto.randomUUID(),
      // Apps Script devuelve bytes con signo (-128 a 127).
      computeDigest: (_, texto) =>
        [...crypto.createHash('sha256').update(texto).digest()].map((b) => (b > 127 ? b - 256 : b)),
      base64Decode: (t) => [...Buffer.from(t, 'base64')],
      newBlob: (bytes, tipo, nombre) => ({ bytes, tipo, nombre }),
    },
    MailApp: {
      sendEmail: (para, asunto, texto, extra) => {
        if (opciones.alEnviar) opciones.alEnviar(para);
        if (enviados.length >= cuota) {
          throw new Error('Service invoked too many times for one day: email.');
        }
        enviados.push({ para, asunto, texto, ...extra });
      },
    },
    UrlFetchApp: { fetch: opciones.fetch },
  });
  let codigo = leer('Codigo.gs');
  if (opciones.base) codigo = codigo.replace('https://firestore.googleapis.com', opciones.base);
  vm.runInContext(codigo + '\n' + leer('imagenes.gs') + '\n' + leer('qr.gs'), contexto);

  // Firestore en memoria: mismas funciones, mismos formatos de campo.
  if (!opciones.fetch) {
    const aDoc = (col, id) => ({
      name: 'projects/p/databases/(default)/documents/' + col + '/' + id,
      fields: aCampos(datos[col][id]),
    });
    contexto.leerDocumento = (col, id) => (datos[col] && datos[col][id] ? aDoc(col, id) : null);
    contexto.listarColeccion = (col) => Object.keys(datos[col] || {}).map((id) => aDoc(col, id));
    contexto.buscarPor = (col, campo, valor) => Object.keys(datos[col] || {})
      .filter((id) => datos[col][id][campo] === valor).map((id) => aDoc(col, id));
    contexto.actualizarDocumento = (col, id, campos) => {
      if (opciones.alEscribir) opciones.alEscribir(col, id, campos);
      Object.assign(datos[col][id], campos);
    };
  }
  return { contexto, datos, enviados, registros, candado };
}

/** { a: 1 } → { a: { integerValue: '1' } }, como responde Firestore. */
function aCampos(objeto) {
  const campos = {};
  for (const [k, v] of Object.entries(objeto)) {
    if (v instanceof Date || Object.prototype.toString.call(v) === '[object Date]') {
      campos[k] = { timestampValue: v.toISOString() };
    } else if (typeof v === 'number') campos[k] = { integerValue: String(v) };
    else if (typeof v === 'boolean') campos[k] = { booleanValue: v };
    else if (v && typeof v === 'object') campos[k] = { mapValue: { fields: aCampos(v) } };
    else campos[k] = { stringValue: String(v) };
  }
  return campos;
}

module.exports = { servidor, aCampos };

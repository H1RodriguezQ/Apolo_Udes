import 'dart:async';

/// Cómo terminó el cierre de jornada.
enum ResultadoCierre {
  /// Todo subió al servidor y la tablet quedó sin datos.
  cerrada,

  /// No hay internet o quedan lecturas sin subir. No se cerró ni se borró nada.
  sinConexion,

  /// La jornada se cerró, pero quedaron datos guardados en la tablet.
  datosSinBorrar,
}

/// Pasos del cierre de jornada, en el único orden seguro.
///
/// Las lecturas hechas sin internet viven en la caché de Firestore hasta que
/// suben. Borrar esa caché antes de tiempo las pierde para siempre, así que
/// primero se comprueba que el servidor responde y que no queda nada
/// pendiente; solo entonces se cierra la sesión y se borra.
///
/// Los pasos llegan como funciones para poder probar el orden sin Firebase.
Future<ResultadoCierre> ejecutarCierreJornada({
  required Future<void> Function() consultarServidor,
  required Future<void> Function() esperarPendientes,
  required Future<void> Function() auditar,
  required Future<void> Function() cerrarSesion,
  required Future<bool> Function() borrarDatos,
  Duration limite = const Duration(seconds: 10),
}) async {
  try {
    await consultarServidor().timeout(limite);
    await esperarPendientes().timeout(limite);
    await auditar().timeout(limite);
    // La constancia del cierre también tiene que haber llegado.
    await esperarPendientes().timeout(limite);
  } catch (_) {
    return ResultadoCierre.sinConexion;
  }
  await cerrarSesion();
  return await borrarDatos()
      ? ResultadoCierre.cerrada
      : ResultadoCierre.datosSinBorrar;
}

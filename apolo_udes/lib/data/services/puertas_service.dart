import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';

// ============================================================================
// Quién puede dejar entrar a cada invitado cuando falla el internet.
//
// Con internet, el servidor decide (usos/{codigo} se crea una sola vez). Sin
// internet, dos tablets no se enteran la una de la otra. Para que no acepten
// las dos el mismo código:
//   - cada familia tiene UNA entrada asignada (puntoAsignadoA), calculada
//     igual en todas las tablets y en la lista impresa;
//   - en cada entrada hay UNA tablet titular, que avisa cada 20 s que sigue en
//     contacto (presencia/{entrada});
//   - una tablet sin internet solo acepta a las familias de su entrada, y una
//     con internet no acepta a las de una entrada que perdió el contacto: las
//     manda para allá.
// ============================================================================

/// Entrada que le toca a un grupo (el ID del graduando, para que toda la
/// familia vaya a la misma). La misma cuenta está en admin-scripts/comun.js:
/// una prueba en cada lado revisa los mismos ejemplos.
String puntoAsignadoA(String grupo, List<String> puntos) {
  var h = 7;
  for (final c in grupo.codeUnits) {
    h = (h * 31 + c) % 1000003;
  }
  return puntos[h % puntos.length];
}

/// Lo último que se supo de una entrada.
class EstadoEntrada {
  final String punto;
  final String tablet;
  final bool activa;
  final DateTime? hora;

  /// Cuándo cambió `hora` según el reloj de ESTA tablet: así no importa que
  /// los relojes de las tablets no coincidan.
  final DateTime vista;

  const EstadoEntrada({
    required this.punto,
    required this.tablet,
    required this.activa,
    required this.hora,
    required this.vista,
  });
}

class PuertasService {
  PuertasService({
    required this.db,
    required this.tablet,
    required this.puntos,
    required this.alCambiar,
    DateTime Function()? reloj,
  }) : reloj = reloj ?? DateTime.now;

  final FirebaseFirestore db;
  final String tablet;
  final List<String> puntos;
  final VoidCallback alCambiar;
  final DateTime Function() reloj;

  static const cadaCuanto = Duration(seconds: 20);
  static const sinSenal = Duration(seconds: 45);

  /// Una entrada que no da señales desde hace medio día es de otra ceremonia.
  static const olvidada = Duration(hours: 12);

  final Map<String, EstadoEntrada> _entradas = {};
  StreamSubscription? _suscripcion;
  Timer? _latido;
  String? _miPunto;
  String _operador = '';
  bool _escribiendo = false;
  bool Function() _enLinea = () => true;

  CollectionReference<Map<String, dynamic>> get _coleccion => db.collection('presencia');

  /// Empieza a escuchar las entradas. [punto] es null si este equipo solo
  /// mira (el administrador, hasta que lee un código).
  void iniciar({required String operador, String? punto, required bool Function() enLinea}) {
    detener();
    _operador = operador;
    _miPunto = puntos.contains(punto) ? punto : null;
    _enLinea = enLinea;
    _suscripcion = _coleccion.snapshots().listen((snap) {
      for (final d in snap.docs) {
        recibir(d.id, d.data());
      }
      alCambiar();
    }, onError: (Object e) => debugPrint('Error escuchando las entradas: $e'));
    _latido = Timer.periodic(cadaCuanto, (_) {
      unawaited(latir());
      alCambiar(); // el paso del tiempo también cambia el estado
    });
    unawaited(latir());
  }

  @visibleForTesting
  void recibir(String punto, Map<String, dynamic> datos) {
    final ts = datos['hora'];
    final hora = ts is Timestamp ? ts.toDate() : null;
    final antes = _entradas[punto];
    final igual = antes != null && antes.hora == hora && antes.tablet == datos['tablet'];
    _entradas[punto] = EstadoEntrada(
      punto: punto,
      tablet: (datos['tablet'] as String?) ?? '',
      activa: datos['activa'] == true,
      hora: hora,
      vista: igual ? antes.vista : reloj(),
    );
  }

  bool estaActiva(String punto) {
    final e = _entradas[punto];
    if (e == null || !e.activa) return false;
    return e.hora == null || reloj().difference(e.hora!) < olvidada;
  }

  bool soyTitular(String punto) => estaActiva(punto) && _entradas[punto]!.tablet == tablet;

  bool enContacto(String punto) =>
      soyTitular(punto) || (estaActiva(punto) && reloj().difference(_entradas[punto]!.vista) < sinSenal);

  /// Otra tablet ya es la titular de mi entrada.
  bool get hayOtraEnMiEntrada => _miPunto != null && estaActiva(_miPunto!) && !soyTitular(_miPunto!);

  /// Entradas en uso, distintas de la mía, que perdieron el contacto.
  List<String> get entradasSinSenal =>
      [for (final p in puntos) if (estaActiva(p) && !enContacto(p)) p];

  /// La entrada que responde por este grupo, o null si responde esta tablet
  /// (es la titular, o no hay ninguna otra en uso).
  String? otraResponsable(String grupo) {
    final asignado = puntoAsignadoA(grupo, puntos);
    final candidatos = [asignado, ...puntos.where((p) => p != asignado)];
    for (final p in candidatos) {
      if (estaActiva(p)) return soyTitular(p) ? null : p;
    }
    return null;
  }

  /// Avisa que esta tablet sigue ahí; si la entrada está libre, la toma.
  Future<void> latir() async {
    final punto = _miPunto;
    if (punto == null || _escribiendo || !_enLinea()) return;
    if (hayOtraEnMiEntrada) return;
    _escribiendo = true;
    try {
      if (soyTitular(punto)) {
        await _coleccion.doc(punto).set(_datos(true));
      } else {
        await _tomar(punto, aunqueHayaOtra: false);
      }
    } catch (e) {
      debugPrint('No se pudo avisar que la entrada sigue activa: $e');
    } finally {
      _escribiendo = false;
    }
  }

  /// El administrador empieza a responder por una entrada solo cuando lee un
  /// código en ella, y solo si nadie la atiende.
  Future<void> atender(String punto) async {
    if (!puntos.contains(punto) || _miPunto == punto) return;
    final anterior = _miPunto;
    _miPunto = punto;
    if (anterior != null) unawaited(soltar(anterior));
    await latir().timeout(const Duration(seconds: 4), onTimeout: () {});
  }

  /// Reemplaza a la tablet titular (se dañó o se cambió por la de repuesto).
  Future<void> reemplazarTitular() async {
    if (_miPunto != null) await _tomar(_miPunto!, aunqueHayaOtra: true);
  }

  Future<void> _tomar(String punto, {required bool aunqueHayaOtra}) async {
    final ref = _coleccion.doc(punto);
    final tomada = await db.runTransaction<bool>((t) async {
      final d = await t.get(ref);
      final datos = d.data();
      if (!aunqueHayaOtra && datos != null && datos['activa'] == true && datos['tablet'] != tablet) {
        final ts = datos['hora'];
        if (ts is Timestamp && reloj().difference(ts.toDate()) < olvidada) return false;
      }
      t.set(ref, _datos(true));
      return true;
    });
    if (tomada) {
      recibir(punto, {'tablet': tablet, 'activa': true, 'hora': Timestamp.fromDate(reloj())});
      alCambiar();
    }
  }

  /// Marca una entrada como cerrada: sus familias pueden entrar por la otra.
  Future<void> cerrar(String punto) => _coleccion.doc(punto).set({..._datos(false)});

  Future<void> soltar([String? punto]) async {
    final p = punto ?? _miPunto;
    if (p == null || !soyTitular(p)) return;
    try {
      await cerrar(p);
    } catch (e) {
      debugPrint('No se pudo cerrar la entrada: $e');
    }
  }

  Map<String, dynamic> _datos(bool activa) => {
        'tablet': tablet,
        'operadorId': _operador,
        'activa': activa,
        'hora': FieldValue.serverTimestamp(),
      };

  void detener() {
    _suscripcion?.cancel();
    _latido?.cancel();
    _suscripcion = null;
    _latido = null;
    _miPunto = null;
    _entradas.clear();
  }
}

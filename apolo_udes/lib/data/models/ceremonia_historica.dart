/// Histórico de ceremonias de grado.
///
/// Cada ceremonia que termina deja aquí un RESUMEN con números (cuántos
/// graduandos, de qué facultad y programa, cuántos invitados, cuántos
/// entraron). No guarda nombres, documentos ni correos: solo conteos, para
/// que la universidad vea con los años si los graduandos suben o bajan.
///
/// Este archivo no depende de Firebase ni de Flutter: así sus cálculos se
/// pueden probar solos (test/historico_test.dart).
library;

class CeremoniaHistorica {
  /// Id del documento en `historico_ceremonias` (ver [idPara]).
  final String id;
  final DateTime fecha;
  final int numero;
  final String lugar;

  final int totalGraduandos;

  /// Graduandos que registraron al menos un invitado. Null = sin dato
  /// (ceremonias antiguas cargadas a mano).
  final int? graduandosConInvitados;
  final int? invitadosRegistrados;

  /// Personas que entraron al auditorio (códigos QR leídos una vez).
  final int? asistentes;
  final int? directivosConfirmados;

  // Detalle de la entrada (sale de `validaciones`; null en ceremonias
  // cargadas a mano o de antes de este cambio).
  final int? invitadosAsistentes;
  final int? directivosInvitados;
  final int? directivosAsistentes;
  /// Lecturas de un QR que ya había entrado (alguien intentó pasar dos veces).
  final int? lecturasRepetidas;
  /// Lecturas de códigos que no son de la lista.
  final int? lecturasInvalidas;
  /// Entradas válidas por hora del día ("17" → 120).
  final Map<String, int> entradasPorHora;
  /// Entradas válidas por punto de validación (puerta).
  final Map<String, int> entradasPorPunto;

  final Map<String, int> porFacultad;
  final Map<String, int> porPrograma;

  /// 'app' (guardada al cerrar la ceremonia), 'manual' o 'excel'.
  final String origen;

  const CeremoniaHistorica({
    required this.id,
    required this.fecha,
    required this.numero,
    this.lugar = '',
    required this.totalGraduandos,
    this.graduandosConInvitados,
    this.invitadosRegistrados,
    this.asistentes,
    this.directivosConfirmados,
    this.invitadosAsistentes,
    this.directivosInvitados,
    this.directivosAsistentes,
    this.lecturasRepetidas,
    this.lecturasInvalidas,
    this.entradasPorHora = const {},
    this.entradasPorPunto = const {},
    this.porFacultad = const {},
    this.porPrograma = const {},
    this.origen = 'app',
  });

  /// Un id legible y estable: la misma fecha y número siempre dan el mismo
  /// documento, así guardar dos veces la misma ceremonia la reemplaza en vez
  /// de duplicarla.
  static String idPara(DateTime fecha, int numero) =>
      '${fecha.year}-${_dos(fecha.month)}-${_dos(fecha.day)}_n$numero';

  /// Semestre académico: enero–junio es "-1" y julio–diciembre "-2".
  String get periodo => periodoDe(fecha);
  static String periodoDe(DateTime f) => '${f.year}-${f.month <= 6 ? 1 : 2}';

  /// Nombre corto para las gráficas: "Cer. 3 · 2026-2".
  String get etiqueta => 'Cer. $numero · $periodo';

  /// Porcentaje de invitados que realmente entraron. Null si falta el dato.
  double? get porcentajeAsistencia {
    final inv = invitadosRegistrados;
    final asis = invitadosAsistentes ?? asistentes;
    if (inv == null || asis == null || inv == 0) return null;
    return asis * 100 / inv;
  }

  Map<String, dynamic> aMapa() => {
        'numero': numero,
        'lugar': lugar,
        'periodo': periodo,
        'totalGraduandos': totalGraduandos,
        if (graduandosConInvitados != null) 'graduandosConInvitados': graduandosConInvitados,
        if (invitadosRegistrados != null) 'invitadosRegistrados': invitadosRegistrados,
        if (asistentes != null) 'asistentes': asistentes,
        if (directivosConfirmados != null) 'directivosConfirmados': directivosConfirmados,
        if (invitadosAsistentes != null) 'invitadosAsistentes': invitadosAsistentes,
        if (directivosInvitados != null) 'directivosInvitados': directivosInvitados,
        if (directivosAsistentes != null) 'directivosAsistentes': directivosAsistentes,
        if (lecturasRepetidas != null) 'lecturasRepetidas': lecturasRepetidas,
        if (lecturasInvalidas != null) 'lecturasInvalidas': lecturasInvalidas,
        'entradasPorHora': entradasPorHora,
        'entradasPorPunto': entradasPorPunto,
        'porFacultad': porFacultad,
        'porPrograma': porPrograma,
        'origen': origen,
      };

  /// [fecha] llega aparte porque en Firestore es un Timestamp.
  factory CeremoniaHistorica.desdeMapa(String id, DateTime fecha, Map<String, dynamic> d) {
    int? entero(Object? v) => v is num ? v.toInt() : null;
    Map<String, int> conteos(Object? v) => v is Map
        ? {for (final e in v.entries) '${e.key}': entero(e.value) ?? 0}
        : const {};
    return CeremoniaHistorica(
      id: id,
      fecha: fecha,
      numero: entero(d['numero']) ?? 0,
      lugar: (d['lugar'] as String?) ?? '',
      totalGraduandos: entero(d['totalGraduandos']) ?? 0,
      graduandosConInvitados: entero(d['graduandosConInvitados']),
      invitadosRegistrados: entero(d['invitadosRegistrados']),
      asistentes: entero(d['asistentes']),
      directivosConfirmados: entero(d['directivosConfirmados']),
      invitadosAsistentes: entero(d['invitadosAsistentes']),
      directivosInvitados: entero(d['directivosInvitados']),
      directivosAsistentes: entero(d['directivosAsistentes']),
      lecturasRepetidas: entero(d['lecturasRepetidas']),
      lecturasInvalidas: entero(d['lecturasInvalidas']),
      entradasPorHora: conteos(d['entradasPorHora']),
      entradasPorPunto: conteos(d['entradasPorPunto']),
      porFacultad: conteos(d['porFacultad']),
      porPrograma: conteos(d['porPrograma']),
      origen: (d['origen'] as String?) ?? 'app',
    );
  }

  /// Arma el resumen de la ceremonia actual a partir de los documentos tal
  /// como están en Firestore (`graduandos`, `invitados`, `directivos`,
  /// `validaciones`). [asistentes] es el número de documentos en `usos` (un
  /// QR leído = una persona que entró). En [validaciones], `fecha` debe venir
  /// ya convertida a DateTime (en Firestore es `timestamp`).
  factory CeremoniaHistorica.resumir({
    required DateTime fecha,
    required int numero,
    String lugar = '',
    required List<Map<String, dynamic>> graduandos,
    required List<Map<String, dynamic>> invitados,
    required List<Map<String, dynamic>> directivos,
    required int asistentes,
    List<Map<String, dynamic>> validaciones = const [],
  }) {
    final porFacultad = <String, int>{};
    final porPrograma = <String, int>{};
    for (final g in graduandos) {
      final f = _limpio(g['facultad'], 'Sin facultad');
      final p = _limpio(g['programa'], 'Sin programa');
      porFacultad[f] = (porFacultad[f] ?? 0) + 1;
      porPrograma[p] = (porPrograma[p] ?? 0) + 1;
    }
    // Los invitados anulados no cuentan (se cancelaron antes del grado).
    final validos = invitados.where((i) => i['estado'] != 'anulado').toList();
    final conInvitados = {
      for (final i in validos)
        if ('${i['graduandoId'] ?? ''}'.isNotEmpty) '${i['graduandoId']}',
    };
    // Entradas: cada código cuenta una vez aunque se haya leído en dos puertas.
    final invitadosQueEntraron = <String>{};
    final directivosQueEntraron = <String>{};
    final porHora = <String, int>{};
    final porPunto = <String, int>{};
    var repetidas = 0, invalidas = 0;
    for (final v in validaciones) {
      final resultado = v['resultado'];
      if (resultado == 'usado') repetidas++;
      if (resultado == 'invalido') invalidas++;
      if (resultado != 'valido') continue;
      final codigo = '${v['codigo'] ?? ''}';
      final nuevo = switch (v['tipo']) {
        'directivo' => directivosQueEntraron.add(codigo),
        _ => invitadosQueEntraron.add(codigo),
      };
      if (!nuevo) continue;
      final f = v['fecha'];
      if (f is DateTime) {
        final h = _dos(f.hour);
        porHora[h] = (porHora[h] ?? 0) + 1;
      }
      final punto = _limpio(v['puntoValidacion'], 'Sin punto');
      porPunto[punto] = (porPunto[punto] ?? 0) + 1;
    }
    final hayLecturas = validaciones.isNotEmpty;
    final entraron = invitadosQueEntraron.length + directivosQueEntraron.length;

    return CeremoniaHistorica(
      id: idPara(fecha, numero),
      fecha: fecha,
      numero: numero,
      lugar: lugar,
      totalGraduandos: graduandos.length,
      graduandosConInvitados: conInvitados.length,
      invitadosRegistrados: validos.length,
      asistentes: asistentes > entraron ? asistentes : entraron,
      directivosConfirmados:
          directivos.where((d) => d['confirmacion'] == 'confirmado').length,
      directivosInvitados: directivos.length,
      invitadosAsistentes: hayLecturas ? invitadosQueEntraron.length : null,
      directivosAsistentes: hayLecturas ? directivosQueEntraron.length : null,
      lecturasRepetidas: hayLecturas ? repetidas : null,
      lecturasInvalidas: hayLecturas ? invalidas : null,
      entradasPorHora: porHora,
      entradasPorPunto: porPunto,
      porFacultad: porFacultad,
      porPrograma: porPrograma,
      origen: 'app',
    );
  }

  static String _limpio(Object? v, String siVacio) {
    final t = '${v ?? ''}'.trim();
    return t.isEmpty ? siVacio : t;
  }
}

String _dos(int n) => n.toString().padLeft(2, '0');

// ── Cálculos para la pantalla Histórico ────────────────────────────────────

/// Cómo se agrupan las barras: una por ceremonia, por semestre o por año.
enum Agrupacion { ceremonia, semestre, anio }

/// Un punto de la gráfica: su etiqueta y cuántos graduandos tuvo.
class PuntoHistorico {
  final String etiqueta;
  final int graduandos;
  final int? invitados;
  final int? asistentes;
  final int ceremonias;
  const PuntoHistorico(this.etiqueta, this.graduandos,
      {this.invitados, this.asistentes, this.ceremonias = 1});
}

/// Ordena de la más antigua a la más reciente.
List<CeremoniaHistorica> ordenarPorFecha(Iterable<CeremoniaHistorica> lista) =>
    [...lista]..sort((a, b) {
        final c = a.fecha.compareTo(b.fecha);
        return c != 0 ? c : a.numero.compareTo(b.numero);
      });

/// Graduandos de la ceremonia, o solo los de [facultad] si se filtra.
int graduandosDe(CeremoniaHistorica c, String? facultad) =>
    facultad == null ? c.totalGraduandos : (c.porFacultad[facultad] ?? 0);

/// Serie para la gráfica principal. Al filtrar por facultad no se muestran
/// invitados ni asistencia, porque esos datos no se guardan por facultad.
List<PuntoHistorico> serieHistorica(
  List<CeremoniaHistorica> ceremonias,
  Agrupacion agrupacion, {
  String? facultad,
}) {
  final ordenadas = ordenarPorFecha(ceremonias);
  if (agrupacion == Agrupacion.ceremonia) {
    return [
      for (final c in ordenadas)
        PuntoHistorico(
          c.etiqueta,
          graduandosDe(c, facultad),
          invitados: facultad == null ? c.invitadosRegistrados : null,
          asistentes: facultad == null ? (c.invitadosAsistentes ?? c.asistentes) : null,
        ),
    ];
  }
  final grupos = <String, List<CeremoniaHistorica>>{};
  for (final c in ordenadas) {
    final clave = agrupacion == Agrupacion.anio ? '${c.fecha.year}' : c.periodo;
    grupos.putIfAbsent(clave, () => []).add(c);
  }
  int? suma(List<CeremoniaHistorica> l, int? Function(CeremoniaHistorica) f) {
    if (facultad != null || l.any((c) => f(c) == null)) return null;
    return l.fold<int>(0, (a, c) => a + f(c)!);
  }

  return [
    for (final e in grupos.entries)
      PuntoHistorico(
        e.key,
        e.value.fold<int>(0, (a, c) => a + graduandosDe(c, facultad)),
        invitados: suma(e.value, (c) => c.invitadosRegistrados),
        asistentes: suma(e.value, (c) => c.invitadosAsistentes ?? c.asistentes),
        ceremonias: e.value.length,
      ),
  ];
}

/// Cambio porcentual de [anterior] a [actual]. Null si no hay base (cero).
double? variacion(int actual, int anterior) =>
    anterior == 0 ? null : (actual - anterior) * 100 / anterior;

/// Suma de cada facultad en todas las ceremonias, de mayor a menor.
List<MapEntry<String, int>> totalesPorFacultad(List<CeremoniaHistorica> lista) {
  final t = <String, int>{};
  for (final c in lista) {
    c.porFacultad.forEach((f, n) => t[f] = (t[f] ?? 0) + n);
  }
  return t.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
}

/// Suma de cada programa en todas las ceremonias (o solo los de
/// [programasValidos] si se filtra por facultad), de mayor a menor.
List<MapEntry<String, int>> totalesPorPrograma(List<CeremoniaHistorica> lista,
    {Set<String>? programasValidos}) {
  final t = <String, int>{};
  for (final c in lista) {
    c.porPrograma.forEach((p, n) {
      if (programasValidos == null || programasValidos.contains(p)) {
        t[p] = (t[p] ?? 0) + n;
      }
    });
  }
  return t.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
}

/// Promedio de graduandos por ceremonia.
double promedioGraduandos(List<CeremoniaHistorica> lista) => lista.isEmpty
    ? 0
    : lista.fold<int>(0, (a, c) => a + c.totalGraduandos) / lista.length;

/// Resumen en palabras de la tendencia, para leerlo sin mirar la gráfica.
/// Lo escriben reglas fijas (no una IA): compara la última ceremonia con la
/// anterior, con el promedio y busca la facultad que más subió y bajó.
List<String> resumenEscrito(List<CeremoniaHistorica> ceremonias) {
  final l = ordenarPorFecha(ceremonias);
  if (l.isEmpty) return const ['Todavía no hay ceremonias en el histórico.'];
  final ultima = l.last;
  final frases = <String>[];
  if (l.length == 1) {
    frases.add('Hay una sola ceremonia guardada (${ultima.etiqueta}) con '
        '${ultima.totalGraduandos} graduandos. Desde la próxima se podrá ver si suben o bajan.');
    return frases;
  }

  final anterior = l[l.length - 2];
  final v = variacion(ultima.totalGraduandos, anterior.totalGraduandos);
  if (v == null || v.abs() < 0.5) {
    frases.add('La última ceremonia (${ultima.etiqueta}) tuvo ${ultima.totalGraduandos} '
        'graduandos, prácticamente igual que la anterior.');
  } else {
    frases.add('La última ceremonia (${ultima.etiqueta}) tuvo ${ultima.totalGraduandos} '
        'graduandos: ${_pct(v)} ${v > 0 ? 'más' : 'menos'} que la anterior '
        '(${anterior.totalGraduandos}).');
  }

  final prom = promedioGraduandos(l);
  final vp = prom == 0 ? null : (ultima.totalGraduandos - prom) * 100 / prom;
  if (vp != null && vp.abs() >= 0.5) {
    frases.add('Está ${_pct(vp)} ${vp > 0 ? 'por encima' : 'por debajo'} del promedio '
        'histórico de ${prom.toStringAsFixed(prom % 1 == 0 ? 0 : 1)} graduandos por ceremonia '
        '(${l.length} ceremonias).');
  }

  // Tendencia de las últimas tres: sube, baja o cambia.
  if (l.length >= 3) {
    final a = l[l.length - 3].totalGraduandos;
    final b = anterior.totalGraduandos;
    final c = ultima.totalGraduandos;
    if (a < b && b < c) {
      frases.add('Van tres ceremonias seguidas en aumento.');
    } else if (a > b && b > c) {
      frases.add('Van tres ceremonias seguidas en descenso.');
    }
  }

  // Facultad que más cambió entre las dos últimas.
  final facultades = {...ultima.porFacultad.keys, ...anterior.porFacultad.keys};
  String? sube, baja;
  var maxSube = 0, maxBaja = 0;
  for (final f in facultades) {
    final d = (ultima.porFacultad[f] ?? 0) - (anterior.porFacultad[f] ?? 0);
    if (d > maxSube) {
      maxSube = d;
      sube = f;
    }
    if (d < maxBaja) {
      maxBaja = d;
      baja = f;
    }
  }
  if (sube != null) frases.add('La facultad que más creció fue $sube (+$maxSube).');
  if (baja != null) frases.add('La que más bajó fue $baja ($maxBaja).');

  final asis = ultima.porcentajeAsistencia;
  if (asis != null) {
    frases.add('Entró el ${asis.toStringAsFixed(0)} % de los invitados registrados '
        '(${ultima.invitadosAsistentes ?? ultima.asistentes} de ${ultima.invitadosRegistrados}).');
  }
  return frases;
}

String _pct(double v) {
  final a = v.abs();
  return '${a.toStringAsFixed(a >= 10 ? 0 : 1)} %';
}

/// Hora con más entradas ("17" → "5:00 p. m. – 6:00 p. m."). Null sin datos.
MapEntry<String, int>? horaPico(Map<String, int> porHora) {
  MapEntry<String, int>? mejor;
  for (final e in porHora.entries) {
    if (mejor == null || e.value > mejor.value) mejor = e;
  }
  return mejor;
}

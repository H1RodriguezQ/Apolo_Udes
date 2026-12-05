import 'package:apolo_udes/core/constants/app_constants.dart';
import 'package:apolo_udes/data/models/ceremonia_historica.dart';

/// Ceremonias inventadas (pero realistas) para pruebas y para la demo.
List<CeremoniaHistorica> historicoDemo() {
  // Peso de cada programa: unos programas gradúan más que otros.
  const programas = AppConstants.programasPorFacultad;
  const pesos = {
    'Medicina': 9, 'Enfermería': 7, 'Fisioterapia': 5, 'Fonoaudiología': 3,
    'Bacteriología y Laboratorio Clínico': 4, 'Instrumentación Quirúrgica': 3, 'Terapia Ocupacional': 2,
    'Ingeniería Civil': 6, 'Ingeniería Industrial': 7, 'Ingeniería de Software': 8, 'Ingeniería Ambiental': 3,
    'Ingeniería en Ciencias de la Computación e Inteligencia Artificial': 4, 'Ingeniería Agroindustrial': 2,
    'Ingeniería Petroquímica': 2, 'Administración de Negocios Internacionales': 5, 'Administración Financiera': 4,
    'Contaduría Pública': 6, 'Mercadeo y Publicidad': 4, 'Medicina Veterinaria': 5, 'Microbiología Industrial': 2,
    'Geología': 2, 'Psicología': 7, 'Derecho': 8, 'Comunicación Social y Periodismo': 3, 'Antropología': 1,
    'Licenciatura en Educación Infantil': 3,
  };
  // (fecha, número, total, invitados, entraron, directivos invitados/asistieron)
  final base = [
    (DateTime(2023, 3, 24), 1, 512, 940, 851, 18, 15),
    (DateTime(2023, 9, 22), 2, 548, 1012, 930, 18, 16),
    (DateTime(2024, 3, 22), 1, 531, 990, 897, 20, 17),
    (DateTime(2024, 9, 27), 2, 587, 1105, 1018, 20, 18),
    (DateTime(2025, 3, 28), 1, 604, 1150, 1059, 22, 19),
    (DateTime(2025, 9, 26), 2, 642, 1221, 1137, 22, 21),
    (DateTime(2026, 3, 27), 1, 628, 1198, 1101, 24, 20),
    (DateTime(2026, 12, 11, 17), 2, 671, 1286, 1189, 24, 22),
  ];
  final lista = <CeremoniaHistorica>[];
  for (var k = 0; k < base.length; k++) {
    final (fecha, numero, total, inv, entraron, dirInv, dirAsis) = base[k];
    // Ingeniería de Software e IA crecen con los años; Derecho baja un poco.
    double ajuste(String p) => switch (p) {
          'Ingeniería de Software' => 1 + k * 0.08,
          'Ingeniería en Ciencias de la Computación e Inteligencia Artificial' => 1 + k * 0.15,
          'Derecho' => 1 - k * 0.04,
          _ => 1.0,
        };
    final pesoK = {for (final e in pesos.entries) e.key: e.value * ajuste(e.key)};
    final sumaK = pesoK.values.fold<double>(0, (a, b) => a + b);
    final porPrograma = {for (final e in pesoK.entries) e.key: (total * e.value / sumaK).floor()};
    // Lo que falta por el redondeo va a Medicina para que la suma cuadre.
    porPrograma['Medicina'] = porPrograma['Medicina']! + total - porPrograma.values.fold<int>(0, (a, b) => a + b);
    final porFacultad = <String, int>{
      for (final f in programas.entries)
        f.key: f.value.fold<int>(0, (a, p) => a + (porPrograma[p] ?? 0)),
    };
    final ultima = k == base.length - 1;
    lista.add(CeremoniaHistorica(
      id: CeremoniaHistorica.idPara(fecha, numero),
      fecha: fecha,
      numero: numero,
      lugar: 'Auditorio Mayor · Campus Lagos del Cacique',
      totalGraduandos: total,
      graduandosConInvitados: (total * 0.93).round(),
      invitadosRegistrados: inv,
      asistentes: entraron + dirAsis,
      invitadosAsistentes: entraron,
      directivosConfirmados: dirAsis + 1,
      directivosInvitados: dirInv,
      directivosAsistentes: dirAsis,
      lecturasRepetidas: ultima ? 37 : null,
      lecturasInvalidas: ultima ? 12 : null,
      entradasPorHora: ultima ? {'14': 96, '15': 418, '16': 571, '17': 118, '18': 8} : const {},
      entradasPorPunto: ultima ? {'Entrada principal': 702, 'Entrada lateral': 509} : const {},
      porFacultad: porFacultad,
      porPrograma: {for (final e in porPrograma.entries) if (e.value > 0) e.key: e.value},
      origen: k < 3 ? 'excel' : 'app',
    ));
  }
  return lista;
}

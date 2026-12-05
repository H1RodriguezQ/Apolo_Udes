import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:excel/excel.dart';
import 'package:apolo_udes/data/models/ceremonia_historica.dart';
import 'package:apolo_udes/data/services/historico_service.dart';
import 'package:apolo_udes/data/services/informe_pdf.dart';
import 'datos/historico_demo.dart';

CeremoniaHistorica _c(DateTime f, int n, int total, {Map<String, int> fac = const {}}) =>
    CeremoniaHistorica(id: CeremoniaHistorica.idPara(f, n), fecha: f, numero: n, totalGraduandos: total, porFacultad: fac);

void main() {
  setUpAll(() => initializeDateFormatting('es_CO'));

  group('resumen de la ceremonia actual', () {
    final c = CeremoniaHistorica.resumir(
      fecha: DateTime(2026, 12, 11, 17),
      numero: 2,
      lugar: 'Auditorio',
      graduandos: [
        {'facultad': 'Ingenierías y Tecnologías', 'programa': 'Ingeniería de Software'},
        {'facultad': 'Ingenierías y Tecnologías', 'programa': 'Ingeniería Civil'},
        {'facultad': 'Ciencias Médicas y de la Salud', 'programa': 'Medicina'},
        {'facultad': '', 'programa': ''},
      ],
      invitados: [
        {'graduandoId': 'a', 'estado': 'confirmado'},
        {'graduandoId': 'a', 'estado': 'pendiente'},
        {'graduandoId': 'b', 'estado': 'anulado'},
        {'graduandoId': 'c'},
      ],
      directivos: [
        {'confirmacion': 'confirmado'},
        {'confirmacion': 'rechazado'},
        {},
      ],
      asistentes: 3,
      validaciones: [
        {'codigo': 'Q1', 'tipo': 'invitado', 'resultado': 'valido', 'puntoValidacion': 'Principal', 'fecha': DateTime(2026, 12, 11, 15, 10)},
        // El mismo QR leído en la otra puerta no cuenta dos veces.
        {'codigo': 'Q1', 'tipo': 'invitado', 'resultado': 'valido', 'puntoValidacion': 'Lateral', 'fecha': DateTime(2026, 12, 11, 15, 11)},
        {'codigo': 'Q2', 'tipo': 'invitado', 'resultado': 'valido', 'puntoValidacion': 'Lateral', 'fecha': DateTime(2026, 12, 11, 16, 2)},
        {'codigo': 'D1', 'tipo': 'directivo', 'resultado': 'valido', 'puntoValidacion': 'Principal', 'fecha': DateTime(2026, 12, 11, 16, 30)},
        {'codigo': 'Q1', 'tipo': 'invitado', 'resultado': 'usado'},
        {'codigo': '', 'tipo': 'desconocido', 'resultado': 'invalido'},
      ],
    );

    test('cuenta graduandos por facultad y programa', () {
      expect(c.id, '2026-12-11_n2');
      expect(c.periodo, '2026-2');
      expect(c.totalGraduandos, 4);
      expect(c.porFacultad, {'Ingenierías y Tecnologías': 2, 'Ciencias Médicas y de la Salud': 1, 'Sin facultad': 1});
      expect(c.porPrograma['Sin programa'], 1);
    });

    test('invitados: los anulados no cuentan', () {
      expect(c.invitadosRegistrados, 3);
      expect(c.graduandosConInvitados, 2);
    });

    test('entrada: códigos únicos, por hora, por puerta y lecturas rechazadas', () {
      expect(c.invitadosAsistentes, 2);
      expect(c.directivosAsistentes, 1);
      expect(c.directivosInvitados, 3);
      expect(c.directivosConfirmados, 1);
      expect(c.asistentes, 3);
      expect(c.entradasPorHora, {'15': 1, '16': 2});
      expect(c.entradasPorPunto, {'Principal': 2, 'Lateral': 1});
      expect(c.lecturasRepetidas, 1);
      expect(c.lecturasInvalidas, 1);
      expect(c.porcentajeAsistencia, closeTo(66.7, 0.1));
    });

    test('ida y vuelta por el mapa de Firestore', () {
      final otra = CeremoniaHistorica.desdeMapa(c.id, c.fecha, c.aMapa());
      expect(otra.aMapa(), c.aMapa());
    });
  });

  group('tendencia', () {
    final lista = [
      _c(DateTime(2025, 9, 1), 2, 120, fac: {'A': 60, 'B': 60}),
      _c(DateTime(2024, 3, 1), 1, 100, fac: {'A': 50, 'B': 50}),
      _c(DateTime(2026, 3, 1), 1, 150, fac: {'A': 100, 'B': 50}),
      _c(DateTime(2026, 9, 1), 2, 90, fac: {'A': 40, 'B': 50}),
    ];

    test('serie por ceremonia, semestre y año en orden', () {
      expect(serieHistorica(lista, Agrupacion.ceremonia).map((p) => p.graduandos), [100, 120, 150, 90]);
      expect(serieHistorica(lista, Agrupacion.anio).map((p) => (p.etiqueta, p.graduandos)),
          [('2024', 100), ('2025', 120), ('2026', 240)]);
      expect(serieHistorica(lista, Agrupacion.semestre).map((p) => p.etiqueta), ['2024-1', '2025-2', '2026-1', '2026-2']);
      expect(serieHistorica(lista, Agrupacion.ceremonia, facultad: 'A').map((p) => p.graduandos), [50, 60, 100, 40]);
    });

    test('variación', () {
      expect(variacion(110, 100), closeTo(10, 1e-9));
      expect(variacion(5, 0), isNull);
    });

    test('resumen escrito dice si sube o baja y qué facultad cambió', () {
      final r = resumenEscrito(lista).join(' ');
      expect(r, contains('90 graduandos: 40 % menos que la anterior (150)'));
      expect(r, contains('La que más bajó fue A (-60)'));
      expect(resumenEscrito(const []).single, contains('Todavía no hay'));
    });
  });

  group('Excel', () {
    test('lo exportado se vuelve a importar igual', () {
      final demo = historicoDemo();
      final bytes = HistoricoService.crearExcel(demo)!;
      final excel = Excel.decodeBytes(bytes);
      List<List<String>> filas(String h) =>
          [for (final f in excel.tables[h]!.rows) [for (final c in f) HistoricoService.textoCelda(c?.value)]];
      final r = HistoricoService.leerFilas(filas('Ceremonias'), filas('Programas'));
      expect(r.errores, isEmpty);
      expect(r.ceremonias.length, demo.length);
      for (var i = 0; i < demo.length; i++) {
        expect(r.ceremonias[i].id, demo[i].id);
        expect(r.ceremonias[i].totalGraduandos, demo[i].totalGraduandos);
        expect(r.ceremonias[i].porPrograma, demo[i].porPrograma);
        expect(r.ceremonias[i].asistentes, demo[i].asistentes);
      }
    });

    test('filas con errores se explican y el total sale de los programas', () {
      final r = HistoricoService.leerFilas(
        [
          ['Fecha', 'Numero'],
          ['31/02/2024', '1'],
          ['15/03/2024', ''],
        ],
        [
          ['Fecha', 'Periodo', 'Numero', 'Facultad', 'Programa', 'Graduandos'],
          ['2023-09-22', '2023-2', '2', 'Ingenierías y Tecnologías', 'Ingeniería Civil', '30'],
          ['22/09/2023', '2023-2', '2', 'Ingenierías y Tecnologías', 'Ingeniería Industrial', '12'],
          ['22/09/2023', '2023-2', '2', 'X', 'Y', 'muchos'],
        ],
      );
      expect(r.ceremonias.single.totalGraduandos, 42);
      expect(r.ceremonias.single.porFacultad, {'Ingenierías y Tecnologías': 42});
      expect(r.errores.length, 3);
    });

    test('fechas', () {
      expect(HistoricoService.leerFecha('5/3/2024'), DateTime(2024, 3, 5));
      expect(HistoricoService.leerFecha('2024-03-05 00:00:00'), DateTime(2024, 3, 5));
      expect(HistoricoService.leerFecha('31/04/2024'), isNull);
      expect(HistoricoService.leerFecha('ayer'), isNull);
    });
  });

  test('el informe PDF se crea con datos completos y con una sola ceremonia mínima', () async {
    ByteData f(String n) => ByteData.sublistView(File('assets/fonts/$n.ttf').readAsBytesSync());
    final r = RecursosInforme(
      regular: f('IBMPlexSans-Regular'), semibold: f('IBMPlexSans-SemiBold'),
      bold: f('IBMPlexSans-Bold'), mono: f('IBMPlexMono-Medium'),
    );
    final demo = historicoDemo();
    final completo = await crearInformePdf(demo.last, demo, r);
    expect(String.fromCharCodes(completo.take(5)), '%PDF-');
    final minimo = await crearInformePdf(_c(DateTime(2020, 1, 1), 1, 10), const [], r);
    expect(String.fromCharCodes(minimo.take(5)), '%PDF-');
  });
}

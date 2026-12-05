import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:apolo_udes/presentation/screens/dashboard/ventana_registro.dart';

// Ventana de registro de invitados (5 a 7 minutos para todos a la vez).
void main() {
  setUpAll(() => initializeDateFormatting('es_CO'));

  group('EstadoVentana', () {
    final ahora = DateTime(2026, 12, 10, 9, 0, 0);

    test('sin aperturaRegistro nunca se ha usado', () {
      final e = EstadoVentana.desde({'lugar': 'x'});
      expect(e.usada, isFalse);
      expect(e.restante(ahora), isNull);
    });

    test('abierta hace 2 minutos de 7: le quedan 5', () {
      final e = EstadoVentana.desde({
        'aperturaRegistro': Timestamp.fromDate(ahora.subtract(const Duration(minutes: 2))),
        'duracionVentana': 7,
      });
      expect(e.restante(ahora), const Duration(minutes: 5));
    });

    test('vencida o cerrada a mano: cerrada', () {
      final vencida = EstadoVentana.desde({
        'aperturaRegistro': Timestamp.fromDate(ahora.subtract(const Duration(minutes: 7))),
        'duracionVentana': 7,
      });
      final aMano = EstadoVentana.desde({
        'aperturaRegistro': Timestamp.fromDate(ahora.subtract(const Duration(minutes: 1))),
        'duracionVentana': 0,
      });
      expect(vencida.restante(ahora), isNull);
      expect(aMano.restante(ahora), isNull);
      expect(vencida.usada && aMano.usada, isTrue);
    });

    test('recién pulsado (falta la hora del servidor): abierta con todo el tiempo', () {
      final e = EstadoVentana.desde({'aperturaRegistro': null, 'duracionVentana': 6});
      expect(e.pendiente, isTrue);
      expect(e.restante(ahora), const Duration(minutes: 6));
    });

    test('formato del reloj', () {
      expect(formatoReloj(const Duration(minutes: 5)), '5:00');
      expect(formatoReloj(const Duration(seconds: 61)), '1:01');
      expect(formatoReloj(const Duration(milliseconds: 400)), '0:01');
    });
  });

  group('Tarjeta', () {
    Widget armar(EstadoVentana e, {VoidCallback? abrir, VoidCallback? cerrar}) => MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: VistaVentanaRegistro(estado: e, minutos: 7, alAbrir: abrir ?? () {}, alCerrar: cerrar ?? () {}),
            ),
          ),
        );

    testWidgets('sin abrir: botón para abrir', (tester) async {
      var abrio = false;
      await tester.pumpWidget(armar(const EstadoVentana(), abrir: () => abrio = true));
      expect(find.text('Sin abrir'), findsOneWidget);
      await tester.tap(find.text('Abrir registro (7 min)'));
      expect(abrio, isTrue);
    });

    testWidgets('abierta: cuenta regresiva y botón para cerrar', (tester) async {
      var cerro = false;
      final e = EstadoVentana(apertura: DateTime.now().subtract(const Duration(minutes: 2)), duracion: 7);
      await tester.pumpWidget(armar(e, cerrar: () => cerro = true));
      expect(find.text('Abierto'), findsOneWidget);
      expect(find.textContaining(RegExp(r'^[45]:\d\d$')), findsOneWidget);
      await tester.tap(find.text('Cerrar ya'));
      expect(cerro, isTrue);
    });

    testWidgets('vencida: cerrada y se puede abrir otra vez', (tester) async {
      final e = EstadoVentana(apertura: DateTime.now().subtract(const Duration(minutes: 9)), duracion: 7);
      await tester.pumpWidget(armar(e));
      expect(find.text('Cerrado'), findsOneWidget);
      expect(find.text('Abrir otra vez (7 min)'), findsOneWidget);
    });
  });
}

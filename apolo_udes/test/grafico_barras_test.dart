import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:apolo_udes/presentation/widgets/common/grafico_barras.dart';

// Pruebas del gráfico de barras del Inicio y de la ceremonia.
void main() {
  Widget armar(GraficoBarras g, {double ancho = 360}) => MaterialApp(
        home: Scaffold(body: Center(child: SizedBox(width: ancho, child: g))),
      );

  testWidgets('cada barra muestra su número, también el cero', (tester) async {
    await tester.pumpWidget(armar(const GraficoBarras(
      valores: [[3], [0], [12]],
      etiquetas: ['lun 1', 'mar 2', 'hoy'],
      colores: [Colors.blue],
    )));
    expect(find.text('3'), findsOneWidget);
    expect(find.text('0'), findsOneWidget);
    expect(find.text('12'), findsOneWidget);
    expect(find.text('hoy'), findsOneWidget);
  });

  testWidgets('sin datos dice el mensaje en vez de llenar de ceros', (tester) async {
    await tester.pumpWidget(armar(const GraficoBarras(
      valores: [[0], [0]],
      etiquetas: ['a', 'b'],
      colores: [Colors.blue],
      textoVacio: 'Nada aún.',
    )));
    expect(find.text('Nada aún.'), findsOneWidget);
    expect(find.text('0'), findsNothing);
  });

  testWidgets('barras apiladas: total arriba y cada parte con su número', (tester) async {
    await tester.pumpWidget(armar(const GraficoBarras(
      valores: [[20, 10], [5, 0]],
      etiquetas: ['8:00', '8:05'],
      colores: [Colors.blue, Colors.lightBlue],
      alto: 160,
    )));
    expect(find.text('30'), findsOneWidget); // total de la primera barra
    expect(find.text('20'), findsOneWidget); // parte de abajo
    expect(find.text('10'), findsOneWidget); // parte de arriba
    expect(find.text('5'), findsOneWidget); // una sola parte: no se repite adentro
  });

  testWidgets('con muchas barras angostas no se desborda', (tester) async {
    await tester.pumpWidget(armar(
      GraficoBarras(
        valores: [for (var i = 0; i < 24; i++) [1000 + i, 999]],
        etiquetas: [for (var i = 0; i < 24; i++) '18:${i.toString().padLeft(2, '0')}'],
        colores: const [Colors.blue, Colors.lightBlue],
      ),
      ancho: 320,
    ));
    expect(tester.takeException(), isNull);
  });
}

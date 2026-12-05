import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';
import 'package:apolo_udes/core/theme/app_theme.dart';
import 'package:apolo_udes/data/models/ceremonia_historica.dart';
import 'package:apolo_udes/presentation/screens/historico/historico_screen.dart';
import 'package:apolo_udes/providers/app_provider.dart';
import 'package:apolo_udes/providers/theme_provider.dart';
import 'datos/historico_demo.dart';

// La pantalla Histórico no se desborda en tablet ni en celular, con datos,
// filtrada por facultad y sin ceremonias.
Future<void> _pintar(WidgetTester t, Size tamano, List<CeremoniaHistorica> datos) async {
  t.view.physicalSize = tamano;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MultiProvider(
    providers: [
      ChangeNotifierProvider(create: (_) => AppProvider()),
      ChangeNotifierProvider(create: (_) => ThemeProvider()),
    ],
    child: MaterialApp(
      theme: AppTheme.light,
      home: Scaffold(body: HistoricoScreen(fuente: Stream.value(datos))),
    ),
  ));
  await t.pump();
}

void main() {
  setUpAll(() => initializeDateFormatting('es_CO'));

  for (final (nombre, tamano) in [('tablet', const Size(1280, 800)), ('celular', const Size(360, 740))]) {
    testWidgets('con 8 ceremonias en $nombre', (t) async {
      await _pintar(t, tamano, historicoDemo());
      expect(find.text('Graduandos por ceremonia'), findsOneWidget);
      expect(find.textContaining('6.8 % más que la anterior'), findsOneWidget);

      await t.tap(find.text('Año'));
      await t.pump();
      expect(find.text('Graduandos por año'), findsOneWidget);
    });

    testWidgets('sin ceremonias en $nombre', (t) async {
      await _pintar(t, tamano, const []);
      expect(find.text('Todavía no hay ceremonias guardadas'), findsOneWidget);
    });
  }
}

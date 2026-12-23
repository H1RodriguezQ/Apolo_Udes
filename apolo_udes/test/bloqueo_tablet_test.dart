import 'package:apolo_udes/presentation/screens/auth/bloqueo_requerido.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const canal = MethodChannel('apolo/tablet');
  const app = MaterialApp(home: BloqueoRequerido(child: Text('la app')));

  testWidgets('sin bloqueo de pantalla no muestra la app; al ponerlo, sí', (tester) async {
    var protegida = false;
    tester.binding.defaultBinaryMessenger
        .setMockMethodCallHandler(canal, (l) async => l.method == 'tieneBloqueo' ? protegida : null);
    await tester.pumpWidget(app);
    await tester.pumpAndSettle();
    expect(find.text('la app'), findsNothing);
    expect(find.text('Esta tablet no tiene bloqueo de pantalla'), findsOneWidget);

    protegida = true;
    await tester.tap(find.text('Ya lo puse'));
    await tester.pumpAndSettle();
    expect(find.text('la app'), findsOneWidget);
  });

  testWidgets('si la tablet no contesta, la entrada no se queda sin lector', (tester) async {
    tester.binding.defaultBinaryMessenger
        .setMockMethodCallHandler(canal, (_) async => throw PlatformException(code: 'x'));
    await tester.pumpWidget(app);
    await tester.pumpAndSettle();
    expect(find.text('la app'), findsOneWidget);
  });
}

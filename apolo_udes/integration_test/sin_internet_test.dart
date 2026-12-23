// La entrada en un Android de verdad (emulador de Android), con las reglas
// reales y quitando el internet con el modo avión. Lo que la prueba no puede
// hacer desde adentro de la app (poner un PIN, el modo avión, la otra tablet)
// lo hace acompanante.cjs cuando lee estas marcas. Ver README.md.
import 'dart:async';

import 'package:apolo_udes/data/services/cierre_jornada_service.dart';
import 'package:apolo_udes/data/services/puertas_service.dart';
import 'package:apolo_udes/main.dart' as app;
import 'package:apolo_udes/providers/app_provider.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:provider/provider.dart';

// Zone.root: el `print` normal de una prueba no llega al registro del equipo.
void pedir(String que) => Zone.root.print('APOLO_PRUEBA $que');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized().framePolicy =
      LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  testWidgets('la entrada con y sin internet', (tester) async {
    Future<void> esperar(String que, bool Function() listo, {int segundos = 40}) async {
      final limite = DateTime.now().add(Duration(seconds: segundos));
      while (!listo()) {
        if (DateTime.now().isAfter(limite)) {
          final visto = find.byType(Text).evaluate().map((e) => (e.widget as Text).data).whereType<String>();
          fail('No pasó: $que. En pantalla: ${visto.join(' | ')}');
        }
        await tester.pump(const Duration(milliseconds: 250));
      }
      pedir('ok $que');
    }

    bool hay(String texto) => find.textContaining(texto).evaluate().isNotEmpty;

    await app.main();
    await esperar('sin PIN no abre', () => hay('no tiene bloqueo de pantalla'));
    pedir('poner-pin');
    await esperar('con PIN abre', () {
      final boton = find.text('Ya lo puse');
      if (boton.evaluate().isNotEmpty) (tester.widget(find.ancestor(of: boton, matching: find.byType(TextButton)).first) as TextButton).onPressed!();
      return hay('Ingresar');
    });

    Future<void> entrar() async {
      final campos = find.byType(EditableText);
      await tester.enterText(campos.at(0), 'operador@prueba.test');
      await tester.enterText(campos.at(1), 'Prueba-Apolo-2026');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await esperar('entra el operador', () => find.text('Validar').evaluate().isNotEmpty);
    }

    await entrar();
    final provider = tester.element(find.text('Validar')).read<AppProvider>();
    await esperar('llegan los invitados', () => provider.enLinea && provider.totalInvitaciones >= 12);

    // Las familias de cada entrada, con la misma cuenta que usa la app.
    final mia = [for (final n in [1, 2, 4, 7, 8]) if (puntoAsignadoA('grad$n', AppProvider.puntosDeEntrada) == 'Entrada 1') n];
    final otra = [for (final n in [1, 2, 4, 7, 8]) if (puntoAsignadoA('grad$n', AppProvider.puntosDeEntrada) == 'Entrada 2') n];
    expect(mia.length, greaterThan(1));
    expect(otra.length, greaterThan(1));

    Future<void> validar(String codigo, String espera) async {
      await tester.enterText(find.byType(EditableText).last, codigo);
      await tester.tap(find.text('Validar'));
      await esperar('$codigo: $espera', () => hay(espera), segundos: 12);
      // Para no confundir esta respuesta con la de la siguiente lectura.
      await tester.pump(const Duration(seconds: 1));
    }

    Future<bool> enServidor(String codigo) async => (await FirebaseFirestore.instance
            .collection('usos').doc(codigo).get(const GetOptions(source: Source.server)))
        .exists;

    // Esta tablet ya responde por la Entrada 1.
    var titular = false;
    FirebaseFirestore.instance.collection('presencia').doc('Entrada 1').snapshots(includeMetadataChanges: true)
        .listen((d) => titular = d.exists && !d.metadata.hasPendingWrites, onError: (_) {});
    await esperar('la tablet responde por su entrada', () => titular, segundos: 60);

    // 1. Con internet entra cualquiera por aquí, también los de la otra entrada.
    await validar('QR${otra[0]}0ABCDEF', 'Puede ingresar');
    expect(await enServidor('QR${otra[0]}0ABCDEF'), isTrue);

    // 2. Modo avión: aquí solo las familias de esta entrada, y una sola vez.
    pedir('quitar-internet');
    await esperar('avisa que no hay internet', () => hay('Sin conexión:'), segundos: 90);
    await validar('QR${otra[1]}0ABCDEF', 'Vaya a la Entrada 2');
    await validar('QR${mia[0]}0ABCDEF', 'Puede ingresar');
    await validar('QR${mia[0]}0ABCDEF', 'Código ya utilizado');
    expect(await provider.cerrarJornada(), ResultadoCierre.sinConexion);
    expect(provider.isAuthenticated, isTrue);

    // 3. Vuelve el internet: lo leído sin conexión llega al servidor.
    pedir('devolver-internet');
    await esperar('vuelve el internet', () => provider.enLinea, segundos: 120);
    await FirebaseFirestore.instance.waitForPendingWrites().timeout(const Duration(seconds: 40));
    expect(await enServidor('QR${mia[0]}0ABCDEF'), isTrue);
    expect(await enServidor('QR${otra[1]}0ABCDEF'), isFalse);

    // 4. La otra entrada se queda sin internet: sus familias se mandan para allá.
    pedir('callar-entrada-2');
    await esperar('avisa que la otra perdió el internet', () => hay('La Entrada 2 perdió el internet'), segundos: 100);
    await validar('QR${otra[1]}0ABCDEF', 'Vaya a la Entrada 2');
    await validar('QR${mia[1]}0ABCDEF', 'Puede ingresar');

    // 5. Fin del turno: ahora sí cierra y no queda nada en la tablet.
    expect(await provider.cerrarJornada(), ResultadoCierre.cerrada);
    await esperar('vuelve al inicio de sesión', () => hay('Ingresar'));

    // 6. Y la tablet queda lista para el siguiente turno, sin reiniciar la app.
    await entrar();
    await esperar('vuelven a llegar los invitados', () => provider.totalInvitaciones >= 12);
    await validar('QR${mia[1]}0ABCDEF', 'Código ya utilizado');
    pedir('fin');
  }, timeout: const Timeout(Duration(minutes: 12)));
}

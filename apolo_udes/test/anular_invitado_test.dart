import 'package:apolo_udes/data/services/firestore_service.dart';
import 'package:apolo_udes/providers/app_provider.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';

/// Anular un invitado: queda anulado, libera su cupo y no deja huecos. La base
/// en memoria exige lo mismo que Firestore: todas las lecturas de la
/// transacción antes de la primera escritura.
void main() {
  late FakeFirebaseFirestore db;

  setUp(() async {
    db = FakeFirebaseFirestore();
    FirestoreService.baseDePrueba = db;
    await db.doc('graduandos_publico/g1').set({'cuposUsados': 3, 'invitadosPermitidos': 3});
    for (var n = 1; n <= 3; n++) {
      await db.doc('cupos/g1_$n').set({'graduandoId': 'g1', 'invitadoId': 'i$n', 'numero': n});
      await db.doc('invitados/i$n').set({'graduandoId': 'g1', 'cupo': n, 'estado': 'enviado'});
    }
  });
  tearDown(() => FirestoreService.baseDePrueba = null);

  Future<Map<String, String>> cupos() async => {
        for (final d in (await db.collection('cupos').get()).docs) d.id: d['invitadoId'] as String,
      };

  for (final (anulado, quedan) in [
    ('i1', {'g1_1': 'i2', 'g1_2': 'i3'}),
    ('i2', {'g1_1': 'i1', 'g1_2': 'i3'}),
    ('i3', {'g1_1': 'i1', 'g1_2': 'i2'}),
  ]) {
    test('anular a $anulado renumera los cupos y baja el contador', () async {
      expect(await FirestoreService.anularInvitado(invitadoId: anulado, motivo: 'prueba'), 2);
      expect(await cupos(), quedan);
      expect((await db.doc('graduandos_publico/g1').get())['cuposUsados'], 2);
      expect((await db.doc('invitados/$anulado').get())['estado'], 'anulado');
      for (final e in quedan.entries) {
        expect((await db.doc('invitados/${e.value}').get())['cupo'], int.parse(e.key.split('_').last));
      }
    });
  }

  test('anular a todos, uno por uno, deja cero cupos ocupados', () async {
    for (final (id, quedan) in [('i2', 2), ('i1', 1), ('i3', 0)]) {
      expect(await FirestoreService.anularInvitado(invitadoId: id, motivo: 'p'), quedan);
    }
    expect(await cupos(), isEmpty);
    expect((await db.doc('graduandos_publico/g1').get())['cuposUsados'], 0);
  });

  test('anular dos veces no toca los cupos de los demás', () async {
    await FirestoreService.anularInvitado(invitadoId: 'i1', motivo: 'p');
    final antes = await cupos();
    await FirestoreService.anularInvitado(invitadoId: 'i1', motivo: 'p');
    expect(await cupos(), antes);
  });

  test('el espejo público del operador muestra el nombre completo, sin datos personales', () {
    final g = AppProvider.graduandoDesdeDatos('g1', {
      'nombreCompleto': 'Ana Prueba', 'programa': 'Medicina', 'facultad': 'Salud',
    });
    expect(g.nombreCompleto, 'Ana Prueba');
    expect([g.documento, g.correo, g.telefono], ['', '', '']);
  });
}

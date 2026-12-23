import 'package:apolo_udes/data/services/puertas_service.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';

// Sin internet, un código solo puede entrar por una tablet.
const puntos = ['Entrada 1', 'Entrada 2'];

void main() {
  late DateTime ahora;
  late FakeFirebaseFirestore servidor;
  final abiertas = <PuertasService>[];

  setUp(() {
    ahora = DateTime(2026, 12, 23, 9);
    servidor = FakeFirebaseFirestore();
  });
  tearDown(() {
    for (final p in abiertas) {
      p.detener();
    }
    abiertas.clear();
  });

  PuertasService tablet(String id) {
    final p = PuertasService(db: servidor, tablet: id, puntos: puntos, alCambiar: () {}, reloj: () => ahora);
    abiertas.add(p);
    return p;
  }

  Map<String, dynamic> senal(String id, {bool activa = true, DateTime? hora}) =>
      {'tablet': id, 'activa': activa, 'hora': Timestamp.fromDate(hora ?? ahora)};

  /// Lo que decide AppProvider: ¿esta tablet acepta a la familia ahora?
  bool acepta(PuertasService t, String familia, {required bool enLinea}) {
    final otra = t.otraResponsable(familia);
    return otra == null || (enLinea && t.enContacto(otra));
  }

  final familias = List.generate(300, (i) => 'graduando$i');

  test('la entrada de cada familia es la misma cuenta que en admin-scripts', () {
    // Los mismos ejemplos están en admin-scripts/test/respaldo.test.js.
    expect({for (final g in ['', 'g1', 'g2', 'aB3xYz09', 'Ñandú']) g: puntoAsignadoA(g, puntos)},
        {'': 'Entrada 2', 'g1': 'Entrada 2', 'g2': 'Entrada 1', 'aB3xYz09': 'Entrada 1', 'Ñandú': 'Entrada 2'});
  });

  test('las familias se reparten parejo', () {
    final uno = familias.where((f) => puntoAsignadoA(f, puntos) == 'Entrada 1').length;
    expect(uno, inInclusiveRange(120, 180));
  });

  test('con las dos sin internet, cada familia entra por una sola', () {
    final a = tablet('a'), b = tablet('b');
    for (final t in [a, b]) {
      t.recibir('Entrada 1', senal('a'));
      t.recibir('Entrada 2', senal('b'));
    }
    for (final f in familias) {
      expect([acepta(a, f, enLinea: false), acepta(b, f, enLinea: false)].where((x) => x).length, 1, reason: f);
    }
  });

  test('si una pierde el internet, la otra deja de aceptar a sus familias', () {
    final a = tablet('a'), b = tablet('b');
    for (final t in [a, b]) {
      t.recibir('Entrada 1', senal('a'));
      t.recibir('Entrada 2', senal('b'));
    }
    expect(familias.every((f) => acepta(a, f, enLinea: true)), isTrue);
    ahora = ahora.add(const Duration(seconds: 46)); // b dejó de avisar
    a.recibir('Entrada 1', senal('a'));
    expect(a.entradasSinSenal, ['Entrada 2']);
    for (final f in familias) {
      expect([acepta(a, f, enLinea: true), acepta(b, f, enLinea: false)].where((x) => x).length, 1, reason: f);
    }
    b.recibir('Entrada 2', senal('b'));
    a.recibir('Entrada 2', senal('b')); // volvió
    expect(a.entradasSinSenal, isEmpty);
  });

  test('un reloj atrasado en la tablet no la hace ver sin internet', () {
    final a = tablet('a');
    final atrasado = ahora.subtract(const Duration(minutes: 10));
    a.recibir('Entrada 2', senal('b', hora: atrasado));
    expect(a.enContacto('Entrada 2'), isTrue);
  });

  test('si solo se usa una entrada, acepta a todos aun sin internet', () {
    final a = tablet('a');
    a.recibir('Entrada 1', senal('a'));
    expect(familias.every((f) => acepta(a, f, enLinea: false)), isTrue);
    a.recibir('Entrada 2', senal('b', activa: false));
    expect(familias.every((f) => acepta(a, f, enLinea: false)), isTrue);
    a.recibir('Entrada 2', senal('b', hora: ahora.subtract(const Duration(hours: 13)))); // de otra ceremonia
    expect(familias.every((f) => acepta(a, f, enLinea: false)), isTrue);
  });

  test('dos tablets en la misma entrada: sin internet solo valida la titular', () {
    final a = tablet('a'), c = tablet('c');
    a.recibir('Entrada 1', senal('a'));
    c.recibir('Entrada 1', senal('a'));
    for (final f in familias) {
      expect(acepta(a, f, enLinea: false), isTrue);
      expect(acepta(c, f, enLinea: false), isFalse);
      expect(acepta(c, f, enLinea: true), isTrue);
    }
  });

  test('la segunda tablet no le quita la entrada a la primera, salvo que lo pidan', () async {
    final a = tablet('a'), c = tablet('c');
    a.iniciar(operador: 'op1', punto: 'Entrada 1', enLinea: () => true);
    await pumpEventQueue();
    c.iniciar(operador: 'op2', punto: 'Entrada 1', enLinea: () => true);
    await pumpEventQueue();
    expect(a.soyTitular('Entrada 1'), isTrue);
    expect(c.hayOtraEnMiEntrada, isTrue);
    await c.reemplazarTitular();
    await pumpEventQueue();
    expect(c.soyTitular('Entrada 1'), isTrue);
    expect(a.hayOtraEnMiEntrada, isTrue);
  });

  test('al soltar la entrada, la otra recibe a todos', () async {
    final a = tablet('a'), b = tablet('b');
    a.iniciar(operador: 'op1', punto: 'Entrada 1', enLinea: () => true);
    b.iniciar(operador: 'op2', punto: 'Entrada 2', enLinea: () => true);
    await pumpEventQueue();
    expect(familias.every((f) => acepta(a, f, enLinea: false)), isFalse);
    await b.soltar();
    await pumpEventQueue();
    expect(familias.every((f) => acepta(a, f, enLinea: false)), isTrue);
  });
}

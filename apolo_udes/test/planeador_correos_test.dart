import 'package:apolo_udes/core/planeador_correos.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('300 graduandos con 2 invitados: cuatro días de enlaces y siete de invitaciones', () {
    final plan = PlanCorreos.calcular(graduandos: 300, directivos: 20, ceremonia: DateTime(2027, 3, 20, 19));
    expect(plan.diasEnlaces, 4);
    expect(plan.diasInvitaciones, 7); // 620 correos
    expect(plan.cierreMaximo, DateTime(2027, 3, 12));
    expect(plan.envioMaximo, DateTime(2027, 3, 6));
  });
  test('sin nadie registrado no pide días', () {
    final plan = PlanCorreos.calcular(graduandos: 0, directivos: 0, ceremonia: DateTime(2027, 3, 20));
    expect(plan.diasEnlaces + plan.diasInvitaciones, 0);
  });
  test('avisa cuando la cola no alcanza a salir', () {
    final ceremonia = DateTime(2027, 3, 20, 7);
    bool alcanza(int cola, DateTime hoy) => alcanzanLosCorreos(enCola: cola, ahora: hoy, ceremonia: ceremonia);
    expect(alcanza(180, DateTime(2027, 3, 18, 23)), isTrue);
    expect(alcanza(181, DateTime(2027, 3, 18, 1)), isFalse);
    expect(alcanza(1, DateTime(2027, 3, 20)), isFalse);
    expect(alcanza(0, DateTime(2027, 3, 20)), isTrue);
    expect(alcanza(5, DateTime(2027, 3, 25)), isFalse);
  });
}

import 'dart:async';
import 'package:apolo_udes/data/services/cierre_jornada_service.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late List<String> pasos;
  setUp(() => pasos = []);

  Future<ResultadoCierre> cerrar({
    Future<void> Function()? servidor,
    Future<void> Function()? pendientes,
    bool borra = true,
  }) =>
      ejecutarCierreJornada(
        consultarServidor: servidor ?? () async => pasos.add('servidor'),
        esperarPendientes: pendientes ?? () async => pasos.add('pendientes'),
        auditar: () async => pasos.add('auditar'),
        cerrarSesion: () async => pasos.add('salir'),
        borrarDatos: () async {
          pasos.add('borrar');
          return borra;
        },
        limite: const Duration(milliseconds: 30),
      );

  test('con internet: comprueba, sube, deja constancia, sale y borra, en ese orden', () async {
    expect(await cerrar(), ResultadoCierre.cerrada);
    expect(pasos, ['servidor', 'pendientes', 'auditar', 'pendientes', 'salir', 'borrar']);
  });

  test('sin internet no cierra ni borra nada', () async {
    expect(await cerrar(servidor: () async => throw Exception('unavailable')),
        ResultadoCierre.sinConexion);
    expect(pasos, isEmpty);
  });

  test('el servidor no responde: no se queda esperando y no borra', () async {
    expect(await cerrar(servidor: () => Completer<void>().future), ResultadoCierre.sinConexion);
    expect(pasos, isEmpty);
  });

  test('lecturas sin subir: no cierra ni borra', () async {
    expect(await cerrar(pendientes: () => Completer<void>().future), ResultadoCierre.sinConexion);
    expect(pasos, ['servidor']);
  });

  test('la constancia no alcanza a subir: tampoco borra', () async {
    var vez = 0;
    expect(
        await cerrar(pendientes: () => ++vez == 1 ? Future.value() : Completer<void>().future),
        ResultadoCierre.sinConexion);
    expect(pasos, ['servidor', 'auditar']);
  });

  test('si algo no se pudo borrar, se avisa', () async {
    expect(await cerrar(borra: false), ResultadoCierre.datosSinBorrar);
  });
}

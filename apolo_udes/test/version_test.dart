import 'dart:io';

import 'package:apolo_udes/core/constants/app_constants.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  // La versión que se ve en la app y la que queda en /version.json al publicar
  // salen de sitios distintos: si no coinciden, nadie sabe qué está publicado.
  test('la versión visible es la de pubspec.yaml', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final version = RegExp(r'^version: ([\d.]+)\+\d+', multiLine: true).firstMatch(pubspec)!.group(1);
    expect(AppConstants.appVersion, startsWith('v$version '));
  });
}

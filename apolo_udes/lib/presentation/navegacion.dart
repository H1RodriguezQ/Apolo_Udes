import 'package:flutter/material.dart';
import 'widgets/shell/app_rail.dart';

/// Números de pantalla del administrador. Las 7 primeras salen en el menú
/// lateral (las 6 del lienzo más Histórico); las demás se abren desde un botón o un
/// enlace y el menú deja marcada la opción "padre".
class Nav {
  static const inicio = 0;
  static const graduandos = 1;
  static const invitados = 2;
  static const directivos = 3;
  static const ceremonia = 4; // "Acceso": lector + ceremonia en curso
  static const historico = 5; // gráficas de todas las ceremonias
  static const ajustes = 6;
  // Sin botón en el menú:
  static const recordatorio = 7; // desde Invitados e Inicio
  static const bitacora = 8; // desde Inicio
  static const usuarios = 9; // desde Ajustes

  static const menu = [
    OpcionMenu('Inicio', 'Inicio', Icons.home_outlined),
    OpcionMenu('Graduandos', 'Graduandos', Icons.school_outlined),
    OpcionMenu('Invitados', 'Invitados', Icons.people_outline),
    OpcionMenu('Directivos', 'Directivos', Icons.person_outline),
    OpcionMenu('Acceso', 'Acceso a la ceremonia', Icons.qr_code_scanner_rounded),
    OpcionMenu('Histórico', 'Histórico de ceremonias', Icons.insights_outlined),
    OpcionMenu('Ajustes', 'Ajustes', Icons.tune_rounded),
  ];

  /// Qué opción del menú se marca cuando se está en la pantalla `i`.
  static int opcionDelMenu(int i) => switch (i) {
        recordatorio => invitados,
        bitacora => inicio,
        usuarios => ajustes,
        _ => i,
      };
}

/// Pantallas del operador de entrada: el lector y su registro.
class NavOperador {
  static const acceso = 0;
  static const registro = 1;

  static const menu = [
    OpcionMenu('Acceso', 'Control de acceso', Icons.qr_code_scanner_rounded),
    OpcionMenu('Registro', 'Registro de la entrada', Icons.list_rounded),
  ];
}

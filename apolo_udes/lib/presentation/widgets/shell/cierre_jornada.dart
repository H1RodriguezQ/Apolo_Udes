import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../../data/services/cierre_jornada_service.dart';
import '../../../providers/app_provider.dart';
import '../../../core/theme/app_theme.dart';
import '../common/widgets.dart';

Future<void> confirmarCierreJornada(BuildContext context) async {
  // Todo se captura ANTES del await: después del cierre ya no hay contexto de
  // sesión válido (la app vuelve a la pantalla de login).
  final provider = context.read<AppProvider>();
  final messenger = ScaffoldMessenger.of(context);
  final accesos = provider.accesosHoy;

  final confirm = await showConfirmDialog(
    context,
    title: 'Cerrar jornada',
    content: 'Primero se comprueba que todas las lecturas estén en el '
        'servidor (hace falta internet). Después se deja constancia en la '
        'bitácora, se cierra la sesión y se borran los datos guardados en '
        'esta tablet. Accesos validados hoy: $accesos. ¿Continuar?',
    confirmLabel: 'Cerrar jornada',
    isDangerous: true,
  );
  if (confirm != true) return;

  messenger.showSnackBar(const SnackBar(
    duration: Duration(minutes: 1),
    content: Text('Comprobando que todas las lecturas hayan subido…'),
  ));
  final resultado = await provider.cerrarJornada();
  messenger.hideCurrentSnackBar();

  final aviso = switch (resultado) {
    ResultadoCierre.cerrada => null,
    ResultadoCierre.sinConexion =>
      'La jornada sigue abierta: no hay internet o quedan lecturas sin subir. '
          'No se borró nada. Conecte la tablet y vuelva a intentarlo.',
    ResultadoCierre.datosSinBorrar =>
      'La jornada se cerró, pero no se pudieron borrar todos los datos de esta '
          'tablet. Bórrelos en Ajustes de Android → Aplicaciones → Apolo UDES → '
          'Almacenamiento → Borrar datos.',
  };
  messenger.showSnackBar(SnackBar(
    backgroundColor: aviso == null ? AppColors.success : AppColors.error,
    duration: Duration(seconds: aviso == null ? 4 : 12),
    content: Text(aviso ?? 'Jornada cerrada. La tablet quedó sin datos.'),
  ));
}

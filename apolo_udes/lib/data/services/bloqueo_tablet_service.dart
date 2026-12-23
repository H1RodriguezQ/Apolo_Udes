import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Comprueba que la tablet tenga bloqueo de pantalla (PIN, patrón o clave).
/// La app guarda ahí la lista de invitados para funcionar sin internet: sin
/// bloqueo, quien encuentre la tablet la podría ver.
class BloqueoTabletService {
  static const _canal = MethodChannel('apolo/tablet');

  static bool get _esAndroid => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  static Future<bool> protegida() async {
    if (!_esAndroid) return true;
    try {
      return await _canal.invokeMethod<bool>('tieneBloqueo') ?? true;
    } catch (e) {
      debugPrint('No se pudo revisar el bloqueo de pantalla: $e');
      return true; // un error de la tablet no puede dejar la entrada sin lector
    }
  }

  static Future<void> abrirAjustes() async {
    try {
      await _canal.invokeMethod<void>('abrirAjustes');
    } catch (e) {
      debugPrint('No se pudieron abrir los ajustes: $e');
    }
  }
}

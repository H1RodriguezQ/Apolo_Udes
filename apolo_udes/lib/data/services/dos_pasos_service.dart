import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter/foundation.dart' show debugPrint;
import 'auth_service.dart';

/// Verificación en dos pasos del administrador con una app de códigos (Google
/// Authenticator, Microsoft Authenticator...). Es gratis: no manda SMS.
///
/// El segundo paso lo exige Firebase al iniciar sesión. Además se marca
/// `usuarios/{uid}.dosPasos`: con eso las reglas rechazan cualquier sesión de
/// esa cuenta que no haya pasado por el segundo paso (por ejemplo, una que
/// quedó abierta antes de activarlo).
class DosPasosService {
  DosPasosService._();

  static fb.User get _usuario {
    final u = fb.FirebaseAuth.instance.currentUser;
    if (u == null) throw AuthException('La sesión se cerró. Entre de nuevo.');
    return u;
  }

  static Future<bool> activo() async {
    final factores = await _usuario.multiFactor.getEnrolledFactors();
    return factores.isNotEmpty;
  }

  /// Primer paso: confirma la contraseña y devuelve la clave para la app de
  /// códigos. Si el correo no está verificado, manda el enlace y avisa.
  static Future<ClaveDosPasos> empezar(String contrasena) async {
    final usuario = _usuario;
    final correo = usuario.email ?? '';
    try {
      await usuario.reauthenticateWithCredential(
          fb.EmailAuthProvider.credential(email: correo, password: contrasena));
      await usuario.reload();
      if (!_usuario.emailVerified) {
        await fb.FirebaseAuth.instance.setLanguageCode('es');
        await _usuario.sendEmailVerification();
        throw AuthException('Le enviamos un enlace a $correo. Ábralo y vuelva a intentarlo.');
      }
      final sesion = await _usuario.multiFactor.getSession();
      final secreto = await fb.TotpMultiFactorGenerator.generateSecret(sesion);
      final enlace = await secreto.generateQrCodeUrl(accountName: correo, issuer: 'Apolo UDES');
      return ClaveDosPasos(secreto, enlace);
    } on fb.FirebaseAuthException catch (e) {
      throw AuthException(mensaje(e.code));
    }
  }

  /// Segundo paso: con el primer código queda activada.
  static Future<void> terminar(ClaveDosPasos clave, String codigo) async {
    final usuario = _usuario;
    try {
      final prueba = await fb.TotpMultiFactorGenerator.getAssertionForEnrollment(clave.secreto, codigo);
      await usuario.multiFactor.enroll(prueba, displayName: 'App de códigos');
    } on fb.FirebaseAuthException catch (e) {
      throw AuthException(mensaje(e.code));
    }
  }

  /// Desde aquí las reglas rechazan las sesiones sin segundo paso, incluida la
  /// de ahora. Va de último: si algo falla antes, la cuenta no queda por fuera.
  static Future<void> exigir() =>
      FirebaseFirestore.instance.collection('usuarios').doc(_usuario.uid).update({'dosPasos': true});

  static String mensaje(String codigo) {
    debugPrint('Dos pasos: $codigo');
    switch (codigo) {
      case 'wrong-password':
      case 'invalid-credential':
        return 'Contraseña incorrecta.';
      case 'invalid-verification-code':
      case 'invalid-code':
      case 'missing-verification-code':
        return 'Código incorrecto. Use el que muestra la app en este momento.';
      case 'totp-challenge-timeout':
      case 'user-token-expired':
      case 'code-expired':
        return 'Se acabó el tiempo. Empiece de nuevo.';
      case 'operation-not-allowed':
      case 'unsupported-first-factor':
        return 'Falta habilitarla en Firebase. Los pasos están en docs/seguridad/FORTALECIMIENTO.md.';
      case 'too-many-requests':
        return 'Demasiados intentos. Espere unos minutos.';
      case 'network-request-failed':
        return 'Sin conexión. Revise el internet e intente de nuevo.';
      default:
        return 'No se pudo completar. Intente de nuevo ($codigo).';
    }
  }
}

class ClaveDosPasos {
  final fb.TotpSecret secreto;

  /// Enlace otpauth:// que va en el QR.
  final String enlace;
  const ClaveDosPasos(this.secreto, this.enlace);
  String get texto => secreto.secretKey;
}

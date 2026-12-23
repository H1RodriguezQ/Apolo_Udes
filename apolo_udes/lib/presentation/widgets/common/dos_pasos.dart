import 'package:barcode/barcode.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/services/auth_service.dart';
import '../../../data/services/dos_pasos_service.dart';
import '../../../data/services/usuarios_service.dart';
import '../../../providers/app_provider.dart';

/// Campo para el código de 6 números. Avisa apenas está completo.
class CampoCodigo extends StatelessWidget {
  final TextEditingController controller;
  final VoidCallback alCompletar;
  const CampoCodigo({super.key, required this.controller, required this.alCompletar});

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
      autofocus: true,
      keyboardType: TextInputType.number,
      autofillHints: const [AutofillHints.oneTimeCode],
      inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
      style: AppTextStyles.mono(size: 24),
      textAlign: TextAlign.center,
      decoration: const InputDecoration(hintText: '000000'),
      onChanged: (v) {
        if (v.length == 6) alCompletar();
      },
      onSubmitted: (_) => alCompletar(),
    );
  }
}

/// Estado de la verificación en dos pasos de quien tiene la sesión abierta.
class PanelDosPasos extends StatefulWidget {
  const PanelDosPasos({super.key});

  @override
  State<PanelDosPasos> createState() => _PanelDosPasosState();
}

class _PanelDosPasosState extends State<PanelDosPasos> {
  late Future<bool> _activo = DosPasosService.activo();

  Future<void> _activar() async {
    final provider = context.read<AppProvider>();
    final mensajes = ScaffoldMessenger.of(context);
    final listo = await showDialog<bool>(
        context: context, barrierDismissible: false, builder: (_) => const DialogoDosPasos());
    if (listo != true) {
      if (mounted) setState(() => _activo = DosPasosService.activo());
      return;
    }
    // Se entra de nuevo, ya con el código: así se comprueba que funciona.
    mensajes.showSnackBar(const SnackBar(
      backgroundColor: AppColors.success,
      content: Text('Verificación en dos pasos activada. Entre de nuevo con el código.'),
    ));
    provider.logout();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<bool>(
      future: _activo,
      builder: (context, snap) {
        final activo = snap.data == true;
        final cargando = snap.connectionState != ConnectionState.done;
        return Row(
          children: [
            Icon(activo ? Icons.verified_user_outlined : Icons.gpp_maybe_outlined,
                color: activo ? AppColors.successText : AppColors.warningText),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                cargando
                    ? 'Consultando…'
                    : activo
                        ? 'Activa. Al entrar se pide la contraseña y un código del celular.'
                        : 'Sin activar. Con solo la contraseña se puede ver y borrar todo.',
                style: AppTextStyles.body.copyWith(height: 1.4),
              ),
            ),
            if (!cargando && !activo) ...[
              const SizedBox(width: 12),
              ElevatedButton(onPressed: _activar, child: const Text('Activar')),
            ],
          ],
        );
      },
    );
  }
}

class DialogoDosPasos extends StatefulWidget {
  const DialogoDosPasos({super.key});

  @override
  State<DialogoDosPasos> createState() => _DialogoDosPasosState();
}

class _DialogoDosPasosState extends State<DialogoDosPasos> {
  final _contrasena = TextEditingController();
  final _codigo = TextEditingController();
  ClaveDosPasos? _clave;
  String? _error;
  bool _ocupado = false;

  @override
  void dispose() {
    _contrasena.dispose();
    _codigo.dispose();
    super.dispose();
  }

  Future<void> _hacer(Future<void> Function() accion) async {
    if (_ocupado) return;
    setState(() {
      _ocupado = true;
      _error = null;
    });
    try {
      await accion();
    } on AuthException catch (e) {
      _error = e.mensaje;
    } catch (e) {
      debugPrint('Dos pasos: $e');
      _error = 'No se pudo completar. Intente de nuevo.';
    }
    if (mounted) setState(() => _ocupado = false);
  }

  Future<void> _empezar() => _hacer(() async => _clave = await DosPasosService.empezar(_contrasena.text));

  Future<void> _terminar() async {
    if (_codigo.text.length != 6) return;
    final autor = context.read<AppProvider>().usuarioActual;
    await _hacer(() async {
      await DosPasosService.terminar(_clave!, _codigo.text);
      if (autor != null) await UsuariosService.auditar(autor, 'Activó la verificación en dos pasos');
      await DosPasosService.exigir();
      if (mounted) Navigator.pop(context, true);
    });
    _codigo.clear();
  }

  @override
  Widget build(BuildContext context) {
    final clave = _clave;
    return AlertDialog(
      title: const Text('Verificación en dos pasos'),
      content: SizedBox(
        width: 420,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (clave == null) ...[
                Text(
                  'Necesita en su celular una app de códigos, como Google Authenticator. '
                  'Para empezar, escriba su contraseña.',
                  style: AppTextStyles.body.copyWith(height: 1.5),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _contrasena,
                  obscureText: true,
                  autofocus: true,
                  decoration: const InputDecoration(hintText: 'Contraseña'),
                  onSubmitted: (_) => _empezar(),
                ),
              ] else ...[
                Text('1. En la app de códigos, agregue una cuenta y lea este QR.', style: AppTextStyles.body),
                const SizedBox(height: 14),
                Center(
                  child: Container(
                    color: Colors.white,
                    padding: const EdgeInsets.all(12),
                    child: CustomPaint(size: const Size.square(190), painter: _PintorQr(clave.enlace)),
                  ),
                ),
                const SizedBox(height: 10),
                Text('Si no puede leerlo, escriba esta clave:', style: AppTextStyles.bodySmall),
                SelectableText(clave.texto, style: AppTextStyles.mono(size: 14)),
                const SizedBox(height: 16),
                Text('2. Escriba el código de 6 números que muestra la app.', style: AppTextStyles.body),
                const SizedBox(height: 8),
                CampoCodigo(controller: _codigo, alCompletar: _terminar),
              ],
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: TextStyle(color: AppColors.errorText)),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(onPressed: _ocupado ? null : () => Navigator.pop(context, false), child: const Text('Cancelar')),
        ElevatedButton(
          onPressed: _ocupado ? null : (clave == null ? _empezar : _terminar),
          child: Text(_ocupado ? 'Un momento…' : clave == null ? 'Continuar' : 'Activar'),
        ),
      ],
    );
  }
}

class _PintorQr extends CustomPainter {
  final String datos;
  const _PintorQr(this.datos);

  @override
  void paint(Canvas canvas, Size size) {
    final negro = Paint()..color = Colors.black;
    for (final e in Barcode.qrCode().make(datos, width: size.width, height: size.height)) {
      if (e is BarcodeBar && e.black) {
        canvas.drawRect(Rect.fromLTWH(e.left, e.top, e.width, e.height), negro);
      }
    }
  }

  @override
  bool shouldRepaint(_PintorQr anterior) => anterior.datos != datos;
}

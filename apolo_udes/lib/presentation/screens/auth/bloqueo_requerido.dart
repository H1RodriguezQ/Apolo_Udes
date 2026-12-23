import 'package:flutter/material.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/services/bloqueo_tablet_service.dart';

/// Deja pasar a la app solo si la tablet tiene bloqueo de pantalla. Se revisa
/// al abrir y cada vez que se vuelve a la app.
class BloqueoRequerido extends StatefulWidget {
  final Widget child;
  const BloqueoRequerido({super.key, required this.child});

  @override
  State<BloqueoRequerido> createState() => _BloqueoRequeridoState();
}

class _BloqueoRequeridoState extends State<BloqueoRequerido> with WidgetsBindingObserver {
  bool _protegida = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _revisar();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState estado) {
    if (estado == AppLifecycleState.resumed) _revisar();
  }

  Future<void> _revisar() async {
    final protegida = await BloqueoTabletService.protegida();
    if (mounted && protegida != _protegida) setState(() => _protegida = protegida);
  }

  @override
  Widget build(BuildContext context) {
    if (_protegida) return widget.child;
    return Scaffold(
      backgroundColor: AppColors.background,
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(32),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: Column(
              children: [
                Icon(Icons.lock_open_rounded, size: 56, color: AppColors.primary),
                const SizedBox(height: 20),
                Text('Esta tablet no tiene bloqueo de pantalla',
                    textAlign: TextAlign.center, style: AppTextStyles.h1),
                const SizedBox(height: 12),
                Text(
                  'Apolo guarda aquí la lista de invitados para funcionar sin internet. '
                  'Póngale un PIN, un patrón o una clave y vuelva a la app.',
                  textAlign: TextAlign.center,
                  style: AppTextStyles.body.copyWith(height: 1.5),
                ),
                const SizedBox(height: 24),
                const ElevatedButton(onPressed: BloqueoTabletService.abrirAjustes, child: Text('Poner bloqueo')),
                const SizedBox(height: 8),
                TextButton(onPressed: _revisar, child: const Text('Ya lo puse')),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

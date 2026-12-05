import 'dart:async';
import 'package:flutter/material.dart';
import '../../../core/theme/app_theme.dart';

/// Cierra la sesión si nadie toca la pantalla durante [minutos].
///
/// Solo se usa con el administrador: su cuenta puede ver y borrar todos los
/// datos, y si deja la tablet o el computador abierto, cualquiera que pase
/// tendría acceso. Al operador NO se le aplica, porque en plena ceremonia
/// puede pasar un rato sin tocar la tablet y no debe tener que volver a
/// entrar con la fila esperando.
///
/// [aviso] segundos antes del cierre aparece un aviso con la cuenta
/// regresiva y el botón "Seguir conectado", para que el administrador que
/// está leyendo algo no pierda la sesión sin saber por qué.
///
/// Si la app se va al fondo (otra app, pantalla apagada, pestaña oculta) y
/// vuelve cuando el tiempo ya pasó, se cierra apenas vuelve: en Android los
/// temporizadores se pausan con la app en segundo plano y no bastan solos.
class CierrePorInactividad extends StatefulWidget {
  final Widget child;
  final bool activo;
  final int minutos;
  final int aviso;
  final VoidCallback alVencer;

  const CierrePorInactividad({
    super.key,
    required this.child,
    required this.activo,
    required this.alVencer,
    this.minutos = 10,
    this.aviso = 60,
  });

  @override
  State<CierrePorInactividad> createState() => _CierrePorInactividadState();
}

class _CierrePorInactividadState extends State<CierrePorInactividad> with WidgetsBindingObserver {
  Timer? _timerAviso;
  Timer? _cuenta;
  DateTime _ultimaActividad = DateTime.now();
  int? _quedan; // segundos que le quedan mientras se ve el aviso

  Duration get _limite => Duration(minutes: widget.minutos);
  int get _segundosAviso {
    // El aviso nunca dura más que la mitad del tiempo total.
    final mitad = widget.minutos * 30;
    return widget.aviso.clamp(0, mitad);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _reiniciar();
  }

  @override
  void didUpdateWidget(CierrePorInactividad viejo) {
    super.didUpdateWidget(viejo);
    if (viejo.activo != widget.activo || viejo.minutos != widget.minutos || viejo.aviso != widget.aviso) {
      _reiniciar();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState estado) {
    if (!widget.activo || estado != AppLifecycleState.resumed) return;
    final paso = DateTime.now().difference(_ultimaActividad);
    if (paso >= _limite) {
      _vencer();
    } else {
      _programar(_limite - paso);
    }
  }

  // Cada toque, clic, tecla o scroll vuelve a contar desde cero.
  void _reiniciar() {
    _ultimaActividad = DateTime.now();
    _programar(_limite);
  }

  void _programar(Duration resta) {
    _timerAviso?.cancel();
    _cuenta?.cancel();
    if (_quedan != null && mounted) setState(() => _quedan = null);
    if (!widget.activo) return;

    final antesDelAviso = resta - Duration(seconds: _segundosAviso);
    _timerAviso = Timer(antesDelAviso.isNegative ? Duration.zero : antesDelAviso, () {
      if (!mounted) return;
      final segundos = antesDelAviso.isNegative ? resta.inSeconds : _segundosAviso;
      if (segundos <= 0) return _vencer();
      setState(() => _quedan = segundos);
      _cuenta = Timer.periodic(const Duration(seconds: 1), (t) {
        if (!mounted) return t.cancel();
        final q = (_quedan ?? 1) - 1;
        if (q <= 0) {
          t.cancel();
          _vencer();
        } else {
          setState(() => _quedan = q);
        }
      });
    });
  }

  void _vencer() {
    _timerAviso?.cancel();
    _cuenta?.cancel();
    if (!mounted) return;
    _quedan = null;
    widget.alVencer();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timerAviso?.cancel();
    _cuenta?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final quedan = _quedan;
    return Listener(
      behavior: HitTestBehavior.translucent,
      onPointerDown: (_) => _reiniciar(),
      onPointerSignal: (_) => _reiniciar(),
      child: Focus(
        canRequestFocus: false,
        onKeyEvent: (_, __) {
          _reiniciar();
          return KeyEventResult.ignored;
        },
        child: Stack(
          children: [
            widget.child,
            if (quedan != null) Positioned.fill(child: _AvisoCierre(segundos: quedan, alSeguir: _reiniciar)),
          ],
        ),
      ),
    );
  }
}

/// Aviso a pantalla completa: cualquier toque lo quita (el Listener de
/// arriba reinicia el tiempo), y el botón deja claro qué hacer.
class _AvisoCierre extends StatelessWidget {
  final int segundos;
  final VoidCallback alSeguir;
  const _AvisoCierre({required this.segundos, required this.alSeguir});

  @override
  Widget build(BuildContext context) {
    final mm = (segundos ~/ 60).toString();
    final ss = (segundos % 60).toString().padLeft(2, '0');
    return Material(
      color: Colors.black54,
      child: Center(
        child: Container(
          constraints: const BoxConstraints(maxWidth: 380),
          margin: const EdgeInsets.all(24),
          padding: const EdgeInsets.fromLTRB(28, 24, 28, 20),
          decoration: BoxDecoration(color: AppColors.surface, borderRadius: BorderRadius.circular(12)),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.lock_clock_outlined, size: 36, color: AppColors.textSecondary),
              const SizedBox(height: 12),
              Text('¿Sigue ahí?', style: AppTextStyles.body.copyWith(fontSize: 20, fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Text(
                'Por seguridad, la sesión se cerrará por inactividad en',
                textAlign: TextAlign.center,
                style: AppTextStyles.bodySmall.copyWith(fontSize: 14),
              ),
              const SizedBox(height: 10),
              Semantics(
                liveRegion: true,
                child: Text('$mm:$ss', style: AppTextStyles.mono(size: 34, peso: FontWeight.w600)),
              ),
              const SizedBox(height: 18),
              SizedBox(
                width: double.infinity,
                child: FilledButton(onPressed: alSeguir, child: const Text('Seguir conectado')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

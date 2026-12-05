import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/services/usuarios_service.dart';
import '../../../providers/app_provider.dart';
import '../../widgets/common/apolo_ui.dart';
import '../../widgets/common/tarjeta.dart';

/// Estado de la ventana de registro de invitados a partir de
/// configuracion/evento. Pedido de la Dirección: por el pico, el registro
/// solo se abre unos minutos (5 a 7) para TODOS los graduandos a la vez y,
/// cuando se acaba el tiempo, queda cerrado (recarguen o no). Lo hace
/// cumplir firestore.rules (dentroDeVentana); la página y esta tarjeta solo
/// lo muestran.
class EstadoVentana {
  /// Hora de apertura. Null si nunca se ha abierto una ventana, o si la
  /// escritura todavía no volvió del servidor.
  final DateTime? apertura;
  final int duracion; // minutos; 0 = cerrada a mano
  final bool pendiente; // se acaba de pulsar "Abrir" y falta la hora del servidor

  const EstadoVentana({this.apertura, this.duracion = 0, this.pendiente = false});

  factory EstadoVentana.desde(Map<String, dynamic>? datos) {
    if (datos == null || !datos.containsKey('aperturaRegistro')) return const EstadoVentana();
    final a = datos['aperturaRegistro'];
    final d = datos['duracionVentana'];
    return EstadoVentana(
      apertura: a is Timestamp ? a.toDate() : null,
      duracion: d is int ? d : 0,
      pendiente: a == null,
    );
  }

  bool get usada => apertura != null || pendiente;
  DateTime? get fin => apertura?.add(Duration(minutes: duracion));

  /// Lo que falta para que se cierre, o null si no está abierta.
  Duration? restante(DateTime ahora) {
    if (pendiente) return Duration(minutes: duracion);
    final f = fin;
    if (apertura == null || f == null || ahora.isBefore(apertura!) || !ahora.isBefore(f)) return null;
    return f.difference(ahora);
  }
}

String formatoReloj(Duration d) {
  final s = (d.inMilliseconds / 1000).ceil();
  return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

/// Tarjeta del Inicio (solo administrador) para abrir y cerrar el registro.
class TarjetaVentanaRegistro extends StatelessWidget {
  const TarjetaVentanaRegistro({super.key});

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance.collection('configuracion').doc('evento').snapshots(),
      builder: (context, snap) {
        final datos = snap.data?.data();
        final minutos = datos?['minutosRegistro'] is int ? datos!['minutosRegistro'] as int : 7;
        return VistaVentanaRegistro(
          estado: EstadoVentana.desde(datos),
          minutos: minutos.clamp(5, 7),
          alAbrir: () => _abrir(context, minutos.clamp(5, 7)),
          alCerrar: () => _cerrar(context),
        );
      },
    );
  }

  Future<void> _abrir(BuildContext context, int minutos) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('¿Abrir el registro de invitados?'),
        content: Text(
          'Todos los graduandos podrán registrar invitados durante $minutos minutos. '
          'Al terminar se cierra solo y ya nadie podrá registrar, aunque recargue la página.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancelar')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text('Abrir $minutos minutos')),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    await _escribir(context, {
      'aperturaRegistro': FieldValue.serverTimestamp(),
      'duracionVentana': minutos,
    }, 'Abrió el registro de invitados por $minutos minutos');
  }

  Future<void> _cerrar(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('¿Cerrar el registro ahora?'),
        content: const Text('Nadie más podrá registrar invitados hasta que se abra otra vez.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancelar')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Cerrar ya')),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    await _escribir(context, {'duracionVentana': 0}, 'Cerró a mano el registro de invitados');
  }

  Future<void> _escribir(BuildContext context, Map<String, dynamic> campos, String accion) async {
    final messenger = ScaffoldMessenger.of(context);
    final autor = context.read<AppProvider>().usuarioActual;
    try {
      await FirebaseFirestore.instance
          .collection('configuracion')
          .doc('evento')
          .set(campos, SetOptions(merge: true));
      if (autor != null) UsuariosService.auditar(autor, accion, tipo: 'configuracion');
    } catch (e) {
      messenger.showSnackBar(SnackBar(backgroundColor: AppColors.error, content: Text('No se pudo guardar: $e')));
    }
  }
}

/// La parte visible, separada de Firestore para poder probarla.
class VistaVentanaRegistro extends StatefulWidget {
  final EstadoVentana estado;
  final int minutos;
  final VoidCallback alAbrir;
  final VoidCallback alCerrar;

  const VistaVentanaRegistro({
    super.key,
    required this.estado,
    required this.minutos,
    required this.alAbrir,
    required this.alCerrar,
  });

  @override
  State<VistaVentanaRegistro> createState() => _VistaVentanaRegistroState();
}

class _VistaVentanaRegistroState extends State<VistaVentanaRegistro> {
  Timer? _reloj;

  @override
  void initState() {
    super.initState();
    // Repinta cada segundo para la cuenta regresiva.
    _reloj = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _reloj?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.estado;
    final ahora = DateTime.now();
    final resta = e.restante(ahora);
    final abierta = resta != null;
    final hora = DateFormat('h:mm:ss a', 'es_CO');

    final String titulo;
    final String detalle;
    if (abierta) {
      titulo = 'Abierto';
      detalle = e.pendiente ? 'Abriendo…' : 'Se cierra solo a las ${hora.format(e.fin!)}';
    } else if (e.usada) {
      titulo = 'Cerrado';
      detalle = e.duracion == 0
          ? 'Se cerró a mano.'
          : 'Se cerró a las ${hora.format(e.fin!)}. Nadie puede registrar invitados.';
    } else {
      titulo = 'Sin abrir';
      detalle = 'Aún no se ha abierto el registro con tiempo límite.';
    }

    final colorFondo = abierta ? AppColors.successLight : AppColors.pista;
    final colorTexto = abierta ? AppColors.successText : AppColors.textSecondary;

    return Tarjeta(
      titulo: 'Registro de invitados',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: colorFondo, borderRadius: BorderRadius.circular(4)),
                child: Text(titulo, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: colorTexto)),
              ),
              const Spacer(),
              if (abierta)
                Semantics(
                  label: 'Tiempo restante',
                  child: Text(formatoReloj(resta), style: AppTextStyles.mono(size: 30, peso: FontWeight.w700)),
                ),
            ],
          ),
          const SizedBox(height: 10),
          Text(detalle, style: AppTextStyles.bodySmall.copyWith(fontSize: 14)),
          const SizedBox(height: 14),
          if (abierta)
            BotonSecundario(texto: 'Cerrar ya', icono: Icons.lock_outline, peligro: true, onPressed: widget.alCerrar)
          else
            FilledButton.icon(
              onPressed: widget.alAbrir,
              icon: const Icon(Icons.lock_open_rounded, size: 18),
              label: Text(e.usada ? 'Abrir otra vez (${widget.minutos} min)' : 'Abrir registro (${widget.minutos} min)'),
            ),
        ],
      ),
    );
  }
}

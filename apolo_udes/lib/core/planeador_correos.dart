/// Cuentas para que los correos alcancen a salir antes de la ceremonia.
///
/// Salen de un Gmail personal, que manda 100 destinatarios al día. Se cuentan
/// 90: los demás quedan para reenvíos y para el uso normal de la cuenta.
const correosPorDia = 90;

int diasParaEnviar(int correos) => correos <= 0 ? 0 : (correos / correosPorDia).ceil();

class PlanCorreos {
  /// Enlaces de registro a los graduandos.
  final int diasEnlaces;

  /// Invitaciones con QR a invitados y directivos.
  final int diasInvitaciones;

  /// Último día en que se puede cerrar el registro para que la última
  /// invitación llegue con un día de margen.
  final DateTime cierreMaximo;

  /// Último día para importar a los graduandos y que tengan 2 días para registrar.
  final DateTime envioMaximo;

  const PlanCorreos(this.diasEnlaces, this.diasInvitaciones, this.cierreMaximo, this.envioMaximo);

  factory PlanCorreos.calcular({
    required int graduandos,
    required int directivos,
    required DateTime ceremonia,
    int invitadosPorGraduando = 2,
  }) {
    final enlaces = diasParaEnviar(graduandos);
    final invitaciones = diasParaEnviar(graduandos * invitadosPorGraduando + directivos);
    final dia = DateTime(ceremonia.year, ceremonia.month, ceremonia.day);
    // Con DateTime(y, m, d - n) no molestan los cambios de hora.
    final cierre = DateTime(dia.year, dia.month, dia.day - invitaciones - 1);
    return PlanCorreos(enlaces, invitaciones, cierre, DateTime(cierre.year, cierre.month, cierre.day - enlaces - 2));
  }
}

/// ¿Los correos en cola alcanzan a salir antes del día de la ceremonia?
bool alcanzanLosCorreos({required int enCola, required DateTime ahora, required DateTime ceremonia}) {
  final hoy = DateTime.utc(ahora.year, ahora.month, ahora.day);
  final dias = DateTime.utc(ceremonia.year, ceremonia.month, ceremonia.day).difference(hoy).inDays;
  return enCola <= 0 || diasParaEnviar(enCola) <= (dias < 0 ? 0 : dias);
}

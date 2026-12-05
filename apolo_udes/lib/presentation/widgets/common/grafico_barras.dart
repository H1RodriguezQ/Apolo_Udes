import 'package:flutter/material.dart';
import '../../../core/theme/app_theme.dart';

/// Gráfico de barras sencillo hecho con contenedores de Flutter.
///
/// Se hizo a mano (en vez de usar fl_chart) para que cada barra muestre su
/// número encima y se entienda sin tener que leer el eje. Cada barra puede
/// tener varias partes apiladas (por ejemplo, una por entrada del auditorio).
///
/// - [valores]: una lista por barra; cada lista tiene un número por serie.
/// - [etiquetas]: el texto debajo de cada barra.
/// - [colores]: un color por serie.
/// - [detalle]: texto opcional que sale al pasar el mouse o dejar el dedo
///   sobre la barra.
class GraficoBarras extends StatelessWidget {
  final List<List<int>> valores;
  final List<String> etiquetas;
  final List<Color> colores;
  final double alto;
  final String textoVacio;
  final String Function(int i)? detalle;

  /// Resalta una barra (por ejemplo la de "hoy").
  final int? resaltada;

  const GraficoBarras({
    super.key,
    required this.valores,
    required this.etiquetas,
    required this.colores,
    this.alto = 160,
    this.textoVacio = 'Sin datos.',
    this.detalle,
    this.resaltada,
  });

  @override
  Widget build(BuildContext context) {
    final totales = [for (final v in valores) v.fold<int>(0, (a, b) => a + b)];
    final maximo = totales.fold<int>(0, (a, b) => a > b ? a : b);

    return SizedBox(
      height: alto + 50, // espacio para el número de arriba y la etiqueta de abajo
      child: Stack(
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              for (var i = 0; i < valores.length; i++)
                Expanded(child: _barra(i, totales[i], maximo)),
            ],
          ),
          // Si todo está en cero, se dice con palabras en vez de dejar el gráfico vacío.
          if (maximo == 0)
            Positioned.fill(
              bottom: 24,
              child: Center(child: Text(textoVacio, style: AppTextStyles.label)),
            ),
        ],
      ),
    );
  }

  Widget _barra(int i, int total, int maximo) {
    // La barra más alta ocupa todo el alto; las demás, en proporción.
    final altoBarra = maximo == 0 ? 0.0 : alto * total / maximo;
    final esResaltada = resaltada == i;
    final colorPrincipal = colores.first;

    final columna = Padding(
      padding: const EdgeInsets.symmetric(horizontal: 3),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          // Número encima de la barra, grande y en negrita para leerlo de un
          // vistazo. El cero se escribe tenue: así se entiende que ese día
          // hubo 0 y no que falta el dato. FittedBox lo achica si hay muchas
          // barras y no cabe.
          SizedBox(
            height: 24,
            child: maximo == 0
                ? null
                : FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      '$total',
                      style: AppTextStyles.mono(
                        size: 16,
                        peso: total > 0 ? FontWeight.w700 : FontWeight.w400,
                        color: total == 0
                            ? AppColors.textSecondary.withValues(alpha: 0.6)
                            : esResaltada
                                ? (valores[i].length == 1 ? const Color(0xFF9A6B12) : colorPrincipal)
                                : AppColors.textPrimary,
                      ),
                    ),
                  ),
          ),
          // Partes apiladas: la primera serie abajo. Si una parte es lo
          // bastante alta, lleva su propio número adentro.
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 48),
            child: ClipRRect(
              borderRadius: const BorderRadius.vertical(top: Radius.circular(8), bottom: Radius.circular(2)),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (var s = valores[i].length - 1; s >= 0; s--)
                    if (valores[i][s] > 0)
                      _parte(valores[i][s], total, altoBarra, colores[s % colores.length],
                          variasPartes: valores[i].where((x) => x > 0).length > 1, resaltada: esResaltada),
                ],
              ),
            ),
          ),
          // Línea de base.
          Container(height: 1.5, color: AppColors.borderFuerte),
          SizedBox(
            height: 24,
            child: Padding(
              padding: const EdgeInsets.only(top: 5),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  etiquetas[i],
                  maxLines: 1,
                  style: AppTextStyles.mono(
                    size: 13,
                    peso: esResaltada ? FontWeight.w700 : FontWeight.w500,
                    color: esResaltada ? AppColors.textPrimary : AppColors.textSecondary,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );

    if (detalle == null) return columna;
    return Tooltip(message: detalle!(i), child: columna);
  }

  // Una parte de la barra. Si la barra tiene varias partes y esta mide al
  // menos 18 px, su número va adentro, en blanco u oscuro según el fondo
  // (con una sola parte no, porque repetiría el número de arriba).
  Widget _parte(int valor, int total, double altoBarra, Color color,
      {required bool variasPartes, bool resaltada = false}) {
    final altoParte = total == 0 ? 0.0 : altoBarra * valor / total;
    final conNumero = variasPartes && altoParte >= 18;
    // Una sola serie: degradado suave hacia arriba y la barra resaltada
    // (por ejemplo "hoy") en dorado.
    final base = resaltada && !variasPartes ? AppColors.dorado : color;
    final texto = base.computeLuminance() > 0.45 ? const Color(0xFF1A1F27) : Colors.white;
    return Container(
      height: altoParte,
      width: double.infinity,
      decoration: BoxDecoration(
        color: variasPartes ? color : null,
        gradient: variasPartes
            ? null
            : LinearGradient(
                begin: Alignment.bottomCenter,
                end: Alignment.topCenter,
                colors: [base, Color.lerp(base, Colors.white, 0.28)!],
              ),
      ),
      alignment: Alignment.center,
      child: conNumero
          ? FittedBox(
              fit: BoxFit.scaleDown,
              child: Text('$valor', style: AppTextStyles.mono(size: 12, peso: FontWeight.w600, color: texto)),
            )
          : null,
    );
  }
}

/// Cuadrito de color con su nombre, para explicar qué es cada color.
class Leyenda extends StatelessWidget {
  final Color color;
  final String texto;
  const Leyenda({super.key, required this.color, required this.texto});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(width: 12, height: 12, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2))),
        const SizedBox(width: 6),
        Text(texto, style: AppTextStyles.bodySmall.copyWith(fontSize: 13, color: AppColors.textPrimary)),
      ],
    );
  }
}

import 'dart:typed_data';
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import '../models/ceremonia_historica.dart';

/// Fuentes y logo para el informe. Se pasan desde afuera para que el
/// informe se pueda crear tanto en la app (rootBundle) como en las pruebas
/// (leyendo los archivos de assets/).
class RecursosInforme {
  final ByteData regular;
  final ByteData semibold;
  final ByteData bold;
  final ByteData mono;
  final Uint8List? logoBlanco;
  const RecursosInforme({
    required this.regular,
    required this.semibold,
    required this.bold,
    required this.mono,
    this.logoBlanco,
  });
}

// Colores de la app (ver app_theme.dart).
const _azulOscuro = PdfColor.fromInt(0xFF06387A);
const _azul = PdfColor.fromInt(0xFF0B4A99);
const _azulClaro = PdfColor.fromInt(0xFF9DB5DC);
const _azulFondo = PdfColor.fromInt(0xFFEEF3FA);
const _dorado = PdfColor.fromInt(0xFFC4956A);
const _verde = PdfColor.fromInt(0xFF2E7D4F);
const _rojo = PdfColor.fromInt(0xFFC8473A);
const _texto = PdfColor.fromInt(0xFF1B2430);
const _gris = PdfColor.fromInt(0xFF5B6573);
const _borde = PdfColor.fromInt(0xFFDDE3EC);

/// Informe de una ceremonia en PDF: cifras grandes arriba, gráficas de
/// facultades, asistencia y horas de entrada, el control de acceso y la
/// comparación con la ceremonia anterior. Solo lleva números, sin datos
/// personales, para que sirva de seguimiento y auditoría.
///
/// [historico] son todas las ceremonias guardadas (para comparar con la
/// anterior); puede incluir o no a [c].
Future<Uint8List> crearInformePdf(
  CeremoniaHistorica c,
  List<CeremoniaHistorica> historico,
  RecursosInforme r, {
  Map<String, String> facultadDePrograma = const {},
  DateTime? generado,
}) async {
  final tema = pw.ThemeData.withFont(
    base: pw.Font.ttf(r.regular),
    bold: pw.Font.ttf(r.bold),
  );
  final semibold = pw.Font.ttf(r.semibold);
  final mono = pw.Font.ttf(r.mono);
  final logo = r.logoBlanco == null ? null : pw.MemoryImage(r.logoBlanco!);
  final hoy = generado ?? DateTime.now();

  // Ceremonias hasta esta (inclusive), para comparar y para el resumen.
  final hasta = ordenarPorFecha([
    ...historico.where((h) => h.id != c.id && !h.fecha.isAfter(c.fecha)),
    c,
  ]);
  final anterior = hasta.length >= 2 ? hasta[hasta.length - 2] : null;

  String fechaLarga(DateTime f) => DateFormat("d 'de' MMMM 'de' yyyy", 'es_CO').format(f);
  String miles(int n) => NumberFormat.decimalPattern('es_CO').format(n);

  pw.TextStyle st(double size, {PdfColor color = _texto, pw.Font? font, double? altura}) =>
      pw.TextStyle(fontSize: size, color: color, font: font, lineSpacing: altura);

  // ── Piezas ──

  pw.Widget titulo(String t, {String? detalle}) => pw.Padding(
        padding: const pw.EdgeInsets.only(top: 18, bottom: 8),
        child: pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.end, children: [
          pw.Container(width: 4, height: 14, color: _dorado),
          pw.SizedBox(width: 8),
          pw.Text(t, style: st(13, font: semibold, color: _azulOscuro)),
          if (detalle != null) ...[
            pw.SizedBox(width: 8),
            pw.Text(detalle, style: st(9, color: _gris)),
          ],
        ]),
      );

  pw.Widget kpi(String etiqueta, String valor, String nota,
          {PdfColor acento = _azul, String? cambio, PdfColor? colorCambio}) =>
      pw.Expanded(
        child: pw.Container(
          margin: const pw.EdgeInsets.symmetric(horizontal: 4),
          padding: const pw.EdgeInsets.fromLTRB(12, 10, 12, 10),
          decoration: pw.BoxDecoration(
            color: PdfColors.white,
            borderRadius: pw.BorderRadius.circular(8),
            border: pw.Border.all(color: _borde),
          ),
          child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
            pw.Container(width: 22, height: 3, color: acento),
            pw.SizedBox(height: 6),
            pw.Text(etiqueta.toUpperCase(), style: st(7, color: _gris, font: semibold)),
            pw.SizedBox(height: 4),
            pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.end, children: [
              pw.Text(valor, style: st(24, font: mono, color: _texto)),
              if (cambio != null) ...[
                pw.SizedBox(width: 6),
                pw.Padding(
                  padding: const pw.EdgeInsets.only(bottom: 4),
                  child: pw.Text(cambio, style: st(9, font: semibold, color: colorCambio ?? _gris)),
                ),
              ],
            ]),
            pw.SizedBox(height: 2),
            pw.Text(nota, style: st(8, color: _gris)),
          ]),
        ),
      );

  /// Barra horizontal con nombre, barra y número.
  pw.Widget barraH(String nombre, int valor, int maximo, {PdfColor color = _azul, String? extra}) => pw.Padding(
        padding: const pw.EdgeInsets.symmetric(vertical: 3),
        child: pw.Row(children: [
          pw.SizedBox(width: 170, child: pw.Text(nombre, style: st(8.5), maxLines: 2)),
          pw.Expanded(
            child: pw.Stack(children: [
              pw.Container(
                  height: 12,
                  decoration: pw.BoxDecoration(color: _azulFondo, borderRadius: pw.BorderRadius.circular(3))),
              pw.LayoutBuilder(builder: (ctx, caja) {
                final w = maximo == 0 ? 0.0 : (caja!.maxWidth * valor / maximo);
                return pw.Container(
                  width: w,
                  height: 12,
                  decoration: pw.BoxDecoration(color: color, borderRadius: pw.BorderRadius.circular(3)),
                );
              }),
            ]),
          ),
          pw.SizedBox(
            width: 70,
            child: pw.Text(extra == null ? miles(valor) : '${miles(valor)}  $extra',
                style: st(9, font: mono), textAlign: pw.TextAlign.right),
          ),
        ]),
      );

  /// Columnas verticales (entradas por hora, histórico).
  pw.Widget columnas(List<(String, int)> datos, {double alto = 90, int? resaltada}) {
    final maximo = datos.fold<int>(0, (a, d) => d.$2 > a ? d.$2 : a);
    return pw.Row(
      crossAxisAlignment: pw.CrossAxisAlignment.end,
      children: [
        for (var i = 0; i < datos.length; i++)
          pw.Expanded(
            child: pw.Padding(
              padding: const pw.EdgeInsets.symmetric(horizontal: 3),
              child: pw.Column(mainAxisSize: pw.MainAxisSize.min, children: [
                pw.Text(miles(datos[i].$2), style: st(8, font: mono, color: i == resaltada ? _azulOscuro : _gris)),
                pw.SizedBox(height: 3),
                pw.Container(
                  height: maximo == 0 ? 0 : (alto * datos[i].$2 / maximo).clamp(datos[i].$2 > 0 ? 2.0 : 0.0, alto),
                  decoration: pw.BoxDecoration(
                    color: i == resaltada ? _azulOscuro : _azulClaro,
                    borderRadius: const pw.BorderRadius.vertical(top: pw.Radius.circular(3)),
                  ),
                ),
                pw.SizedBox(height: 4),
                pw.Text(datos[i].$1, style: st(7, color: _gris), textAlign: pw.TextAlign.center, maxLines: 2),
              ]),
            ),
          ),
      ],
    );
  }

  pw.Widget tablaProgramas(List<MapEntry<String, int>> filas) => pw.TableHelper.fromTextArray(
        headers: ['Programa', 'Facultad', 'Graduandos'],
        headerCount: 1,
        data: [
          for (final e in filas) [e.key, facultadDePrograma[e.key] ?? '', miles(e.value)]
        ],
        border: null,
        headerStyle: st(8, color: PdfColors.white, font: semibold),
        headerDecoration: const pw.BoxDecoration(color: _azulOscuro),
        cellStyle: st(8.5),
        rowDecoration: const pw.BoxDecoration(border: pw.Border(bottom: pw.BorderSide(color: _borde, width: .5))),
        cellAlignments: {2: pw.Alignment.centerRight},
        columnWidths: {0: const pw.FlexColumnWidth(3), 1: const pw.FlexColumnWidth(3), 2: const pw.FlexColumnWidth(1)},
        cellPadding: const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 4),
      );

  /// Título y contenido juntos: si no caben al final de la hoja, pasan
  /// enteros a la siguiente (así un título nunca queda solo).
  pw.Widget seccion(String t, pw.Widget contenido, {String? detalle, bool partible = false}) => pw.Inseparable(
      canSpan: partible,
      child: pw.Padding(
        padding: const pw.EdgeInsets.symmetric(horizontal: 32),
        child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.stretch, children: [
          titulo(t, detalle: detalle),
          contenido,
        ]),
      ));

  pw.Widget tarjeta(pw.Widget hijo) => pw.Container(
        padding: const pw.EdgeInsets.all(12),
        decoration: pw.BoxDecoration(borderRadius: pw.BorderRadius.circular(8), border: pw.Border.all(color: _borde)),
        child: hijo,
      );

  // ── Datos ──

  final vGrad = anterior == null ? null : variacion(c.totalGraduandos, anterior.totalGraduandos);
  String? textoCambio(double? v) =>
      v == null ? null : '${v >= 0 ? '+' : ''}${v.toStringAsFixed(v.abs() >= 10 ? 0 : 1)} %';
  PdfColor colorCambio(double? v) => v == null || v.abs() < 0.05 ? _gris : (v > 0 ? _verde : _rojo);

  final pct = c.porcentajeAsistencia;
  final invEntraron = c.invitadosAsistentes ?? c.asistentes;
  final facultades = c.porFacultad.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
  final maxFac = facultades.fold<int>(0, (a, e) => e.value > a ? e.value : a);
  final programas = c.porPrograma.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
  final horas = c.entradasPorHora.entries.toList()..sort((a, b) => a.key.compareTo(b.key));
  final pico = horaPico(c.entradasPorHora);
  final puntos = c.entradasPorPunto.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
  final maxPunto = puntos.fold<int>(0, (a, e) => e.value > a ? e.value : a);

  String hora12(String hh) {
    final h = int.tryParse(hh) ?? 0;
    final h12 = h % 12 == 0 ? 12 : h % 12;
    return '$h12 ${h < 12 ? 'a. m.' : 'p. m.'}';
  }

  // ── Documento ──

  final doc = pw.Document(
    title: 'Informe ceremonia ${c.numero} - Apolo UDES',
    author: 'Apolo UDES',
    creator: 'Apolo UDES',
  );

  final encabezado = pw.Container(
    padding: const pw.EdgeInsets.fromLTRB(32, 26, 32, 22),
    decoration: const pw.BoxDecoration(
      gradient:
          pw.LinearGradient(colors: [_azulOscuro, _azul], begin: pw.Alignment.topLeft, end: pw.Alignment.bottomRight),
    ),
    child: pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
      pw.Expanded(
        child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
          pw.Text('INFORME DE CEREMONIA DE GRADO', style: st(9, color: _dorado, font: semibold)),
          pw.SizedBox(height: 6),
          pw.Text('Ceremonia ${c.numero} · ${c.periodo}', style: st(26, color: PdfColors.white, font: semibold)),
          pw.SizedBox(height: 4),
          pw.Text(
            [fechaLarga(c.fecha), if (c.lugar.isNotEmpty) c.lugar].join('  ·  '),
            style: st(10, color: const PdfColor.fromInt(0xFFC7D4E8)),
          ),
        ]),
      ),
      if (logo != null) pw.SizedBox(height: 46, child: pw.Image(logo, fit: pw.BoxFit.contain)),
    ]),
  );
  final lineaDorada = pw.Container(height: 3, color: _dorado);
  final encabezadoCorto = pw.Container(
    padding: const pw.EdgeInsets.fromLTRB(32, 18, 32, 8),
    child: pw.Row(children: [
      pw.Text('Ceremonia ${c.numero} · ${c.periodo}', style: st(9, color: _azulOscuro, font: semibold)),
      pw.Spacer(),
      pw.Text('Apolo UDES', style: st(9, color: _gris)),
    ]),
  );
  pw.Widget pie(pw.Context ctx) => pw.Container(
        padding: const pw.EdgeInsets.fromLTRB(32, 6, 32, 18),
        child: pw.Row(children: [
          pw.Text(
            'Generado por Apolo UDES el ${DateFormat("d/MM/yyyy 'a las' h:mm a", 'es_CO').format(hoy)}. '
            'Solo contiene cifras, sin datos personales.',
            style: st(7, color: _gris),
          ),
          pw.Spacer(),
          pw.Text('Página ${ctx.pageNumber} de ${ctx.pagesCount}', style: st(7, color: _gris)),
        ]),
      );

  doc.addPage(
    pw.MultiPage(
      theme: tema,
      pageFormat: PdfPageFormat.a4,
      margin: pw.EdgeInsets.zero,
      header: (ctx) => ctx.pageNumber == 1 ? pw.Column(children: [encabezado, lineaDorada]) : encabezadoCorto,
      footer: pie,
      build: (ctx) => [
        pw.Padding(
          padding: const pw.EdgeInsets.fromLTRB(28, 18, 28, 0),
          child: pw.Row(children: [
            kpi(
                'Graduandos',
                miles(c.totalGraduandos),
                anterior == null
                    ? 'primera ceremonia registrada'
                    : 'frente a ${miles(anterior.totalGraduandos)} de la anterior',
                cambio: textoCambio(vGrad),
                colorCambio: colorCambio(vGrad)),
            kpi(
                'Invitados registrados',
                c.invitadosRegistrados == null ? '-' : miles(c.invitadosRegistrados!),
                c.graduandosConInvitados == null
                    ? 'sin dato'
                    : '${miles(c.graduandosConInvitados!)} graduandos registraron',
                acento: _azulClaro),
            kpi('Invitados que entraron', invEntraron == null ? '-' : miles(invEntraron),
                pct == null ? 'sin dato' : '${pct.toStringAsFixed(0)} % de los registrados',
                acento: _verde),
            kpi(
                'Directivos',
                c.directivosAsistentes == null ? miles(c.directivosConfirmados ?? 0) : miles(c.directivosAsistentes!),
                c.directivosAsistentes == null
                    ? 'confirmados'
                    : 'asistieron de ${miles(c.directivosInvitados ?? 0)} invitados',
                acento: _dorado),
          ]),
        ),
        seccion(
          'En pocas palabras',
          pw.Container(
            padding: const pw.EdgeInsets.all(12),
            decoration: pw.BoxDecoration(color: _azulFondo, borderRadius: pw.BorderRadius.circular(8)),
            child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
              for (final f in [
                ...resumenEscrito(hasta),
                if (pico != null)
                  'La hora con más entradas fue entre las ${hora12(pico.key)} y las '
                      '${hora12(((int.tryParse(pico.key) ?? 0) + 1).toString().padLeft(2, '0'))} '
                      '(${miles(pico.value)} personas).',
              ])
                pw.Padding(
                  padding: const pw.EdgeInsets.symmetric(vertical: 2),
                  child: pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
                    pw.Container(
                      width: 5,
                      height: 5,
                      margin: const pw.EdgeInsets.only(top: 4, right: 8),
                      decoration: const pw.BoxDecoration(color: _azul, shape: pw.BoxShape.circle),
                    ),
                    pw.Expanded(child: pw.Text(f, style: st(9.5, altura: 2))),
                  ]),
                ),
            ]),
          ),
        ),
        if (facultades.isNotEmpty)
          seccion(
            'Graduandos por facultad',
            detalle: '${facultades.length} facultades',
            tarjeta(pw.Column(children: [
              for (final e in facultades)
                barraH(e.key, e.value, maxFac,
                    extra:
                        c.totalGraduandos == 0 ? null : '${(e.value * 100 / c.totalGraduandos).toStringAsFixed(0)}%'),
            ])),
          ),
        if (c.invitadosRegistrados != null && invEntraron != null)
          seccion(
            'Asistencia de invitados',
            tarjeta(pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
              pw.Row(children: [
                pw.Expanded(
                  flex: invEntraron.clamp(1, 1 << 30),
                  child: pw.Container(
                    height: 14,
                    decoration: const pw.BoxDecoration(
                      color: _verde,
                      borderRadius: pw.BorderRadius.horizontal(left: pw.Radius.circular(4)),
                    ),
                  ),
                ),
                if (c.invitadosRegistrados! > invEntraron)
                  pw.Expanded(
                    flex: c.invitadosRegistrados! - invEntraron,
                    child: pw.Container(
                      height: 14,
                      decoration: const pw.BoxDecoration(
                        color: _azulClaro,
                        borderRadius: pw.BorderRadius.horizontal(right: pw.Radius.circular(4)),
                      ),
                    ),
                  ),
              ]),
              pw.SizedBox(height: 8),
              pw.Row(children: [
                for (final (col, etq, n) in [
                  (_verde, 'Entraron', invEntraron),
                  (
                    _azulClaro,
                    'Registrados que no entraron',
                    (c.invitadosRegistrados! - invEntraron).clamp(0, 1 << 30)
                  ),
                ]) ...[
                  pw.Container(width: 8, height: 8, color: col),
                  pw.SizedBox(width: 5),
                  pw.Text('$etq: ', style: st(8.5, color: _gris)),
                  pw.Text(miles(n), style: st(8.5, font: semibold)),
                  pw.SizedBox(width: 16),
                ],
                pw.Spacer(),
                if (pct != null)
                  pw.Text('${pct.toStringAsFixed(0)} % de asistencia', style: st(9, font: semibold, color: _verde)),
              ]),
            ])),
          ),
        if (horas.isNotEmpty)
          seccion(
            'Entradas por hora',
            detalle: 'personas que pasaron el control con QR válido',
            tarjeta(columnas(
              [for (final h in horas) (hora12(h.key), h.value)],
              resaltada: pico == null ? null : horas.indexWhere((h) => h.key == pico.key),
            )),
          ),
        if (puntos.isNotEmpty)
          seccion(
            'Entradas por punto de control',
            tarjeta(
                pw.Column(children: [for (final e in puntos) barraH(e.key, e.value, maxPunto, color: _azulOscuro)])),
          ),
        if (c.lecturasRepetidas != null || c.lecturasInvalidas != null)
          seccion(
            'Control de acceso',
            detalle: 'para auditoría',
            pw.Row(children: [
              for (final (etq, val, col) in [
                ('Entradas válidas', (c.invitadosAsistentes ?? 0) + (c.directivosAsistentes ?? 0), _verde),
                ('Intentos con QR ya usado (bloqueados)', c.lecturasRepetidas ?? 0, _dorado),
                ('Códigos que no eran de la lista', c.lecturasInvalidas ?? 0, _rojo),
              ])
                pw.Expanded(
                  child: pw.Container(
                    margin: const pw.EdgeInsets.only(right: 8),
                    padding: const pw.EdgeInsets.all(10),
                    decoration: pw.BoxDecoration(
                      border: pw.Border(left: pw.BorderSide(color: col, width: 3)),
                      color: const PdfColor.fromInt(0xFFF7F9FC),
                    ),
                    child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
                      pw.Text(miles(val), style: st(18, font: mono)),
                      pw.Text(etq, style: st(8, color: _gris)),
                    ]),
                  ),
                ),
            ]),
          ),
        if (hasta.length >= 2)
          seccion(
            'Cómo va la UDES',
            detalle: 'graduandos por ceremonia',
            tarjeta(columnas(
              [
                for (final h in hasta.length > 10 ? hasta.sublist(hasta.length - 10) : hasta)
                  (h.etiqueta, h.totalGraduandos)
              ],
              alto: 80,
              resaltada: (hasta.length > 10 ? 10 : hasta.length) - 1,
            )),
          ),
        pw.SizedBox(height: 12),
      ],
    ),
  );

  // Anexo: la tabla de programas empieza en una hoja propia y se parte
  // entre hojas si hace falta (repite los títulos de las columnas).
  if (programas.isNotEmpty) {
    doc.addPage(pw.MultiPage(
      theme: tema,
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.symmetric(horizontal: 32),
      header: (ctx) => pw.Padding(padding: const pw.EdgeInsets.symmetric(horizontal: -32), child: encabezadoCorto),
      footer: (ctx) => pw.Padding(padding: const pw.EdgeInsets.symmetric(horizontal: -32), child: pie(ctx)),
      build: (ctx) => [
        titulo('Anexo: detalle por programa', detalle: '${programas.length} programas'),
        tablaProgramas(programas),
      ],
    ));
  }
  return doc.save();
}

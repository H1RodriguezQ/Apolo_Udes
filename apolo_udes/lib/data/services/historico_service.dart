import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:excel/excel.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../models/ceremonia_historica.dart';
import 'informe_pdf.dart';

/// Lectura y escritura del histórico de ceremonias (`historico_ceremonias`).
///
/// Solo el administrador puede leerlo y escribirlo (ver firestore.rules).
/// Cada documento es el resumen de una ceremonia; su id sale de la fecha y el
/// número (CeremoniaHistorica.idPara), así que guardar dos veces la misma
/// ceremonia la actualiza en vez de duplicarla.
class HistoricoService {
  static final _db = FirebaseFirestore.instance;
  static CollectionReference<Map<String, dynamic>> get _col =>
      _db.collection('historico_ceremonias');

  static Stream<List<CeremoniaHistorica>> escuchar() =>
      _col.snapshots().map((s) => ordenarPorFecha(s.docs.map((d) {
            final f = d.data()['fecha'];
            return CeremoniaHistorica.desdeMapa(
                d.id, f is Timestamp ? f.toDate() : DateTime(2000), d.data());
          })));

  /// Lee la ceremonia que está en curso (configuración, graduandos,
  /// invitados, directivos y QR leídos) y arma su resumen, sin guardarlo.
  /// Devuelve null si en Ajustes no hay fecha o número de ceremonia.
  static Future<CeremoniaHistorica?> resumirCeremoniaActual() async {
    final evento = (await _db.collection('configuracion').doc('evento').get()).data() ?? {};
    final f = evento['fechaCeremonia'];
    final numero = evento['numeroCeremonia'];
    if (f is! Timestamp || numero is! num) return null;

    final resultados = await Future.wait([
      _db.collection('graduandos').get(),
      _db.collection('invitados').get(),
      _db.collection('directivos').get(),
      _db.collection('validaciones').get(),
    ]);
    // Cada documento de `usos` es un código QR que entró una vez.
    final usos = await _db.collection('usos').count().get();

    return CeremoniaHistorica.resumir(
      fecha: f.toDate(),
      numero: numero.toInt(),
      lugar: '${evento['lugarCeremonia'] ?? evento['lugar'] ?? ''}',
      graduandos: resultados[0].docs.map((d) => d.data()).toList(),
      invitados: resultados[1].docs.map((d) => d.data()).toList(),
      directivos: resultados[2].docs.map((d) => d.data()).toList(),
      asistentes: usos.count ?? 0,
      validaciones: resultados[3].docs.map((d) {
        final v = d.data();
        final t = v['timestamp'];
        return {...v, 'fecha': t is Timestamp ? t.toDate() : null};
      }).toList(),
    );
  }

  static Future<bool> existe(String id) async => (await _col.doc(id).get()).exists;

  static Future<void> guardar(CeremoniaHistorica c) async {
    await _col.doc(c.id).set({
      ...c.aMapa(),
      'fecha': Timestamp.fromDate(c.fecha),
      'guardadoEn': FieldValue.serverTimestamp(),
      'guardadoPor': FirebaseAuth.instance.currentUser?.email ?? '',
    });
  }

  static Future<void> guardarVarias(List<CeremoniaHistorica> lista) async {
    final lote = _db.batch();
    for (final c in lista) {
      lote.set(_col.doc(c.id), {
        ...c.aMapa(),
        'fecha': Timestamp.fromDate(c.fecha),
        'guardadoEn': FieldValue.serverTimestamp(),
        'guardadoPor': FirebaseAuth.instance.currentUser?.email ?? '',
      });
    }
    await lote.commit();
  }

  static Future<void> eliminar(String id) => _col.doc(id).delete();

  // ── Excel ────────────────────────────────────────────────────────────────
  //
  // El mismo formato sirve para exportar y para importar, y está pensado
  // para abrirse en Power BI: una hoja con una fila por ceremonia y otra con
  // una fila por ceremonia y programa ("formato largo").

  static const columnasCeremonias = [
    'Fecha', 'Periodo', 'Numero', 'Lugar', 'Graduandos',
    'Graduandos con invitados', 'Invitados', 'Asistentes', 'Directivos',
  ];
  static const columnasProgramas = ['Fecha', 'Periodo', 'Numero', 'Facultad', 'Programa', 'Graduandos'];

  /// Crea el Excel. Con [lista] vacía queda como plantilla para llenar.
  static List<int>? crearExcel(List<CeremoniaHistorica> lista, {Map<String, String>? facultadDePrograma}) {
    final excel = Excel.createExcel();
    final hojaC = excel['Ceremonias'];
    final hojaP = excel['Programas'];

    void encabezado(Sheet hoja, List<String> titulos) {
      for (var i = 0; i < titulos.length; i++) {
        final cell = hoja.cell(CellIndex.indexByColumnRow(columnIndex: i, rowIndex: 0));
        cell.value = TextCellValue(titulos[i]);
        cell.cellStyle = CellStyle(
          bold: true,
          backgroundColorHex: ExcelColor.fromHexString('#1A3A6B'),
          fontColorHex: ExcelColor.fromHexString('#FFFFFF'),
        );
      }
    }

    CellValue? numero(int? n) => n == null ? null : IntCellValue(n);
    CellValue fecha(DateTime f) => DateCellValue(year: f.year, month: f.month, day: f.day);

    encabezado(hojaC, columnasCeremonias);
    encabezado(hojaP, columnasProgramas);
    final ordenadas = ordenarPorFecha(lista);
    for (var i = 0; i < ordenadas.length; i++) {
      final c = ordenadas[i];
      hojaC.appendRow([
        fecha(c.fecha), TextCellValue(c.periodo), IntCellValue(c.numero), TextCellValue(c.lugar),
        IntCellValue(c.totalGraduandos), numero(c.graduandosConInvitados),
        numero(c.invitadosRegistrados), numero(c.asistentes), numero(c.directivosConfirmados),
      ]);
      // Si la ceremonia no tiene programas (cargada a mano solo por
      // facultad), se escribe una fila por facultad con el programa vacío.
      final filas = c.porPrograma.isNotEmpty
          ? c.porPrograma.entries.map((e) => (facultadDePrograma?[e.key] ?? '', e.key, e.value))
          : c.porFacultad.entries.map((e) => (e.key, '', e.value));
      for (final (fac, prog, n) in filas) {
        hojaP.appendRow([
          fecha(c.fecha), TextCellValue(c.periodo), IntCellValue(c.numero),
          TextCellValue(fac), TextCellValue(prog), IntCellValue(n),
        ]);
      }
    }
    if (excel.tables.containsKey('Sheet1')) excel.delete('Sheet1');
    return excel.save();
  }

  /// Guarda el Excel y abre "Compartir" para enviarlo o guardarlo.
  static Future<bool> exportarYCompartir(List<CeremoniaHistorica> lista,
      {Map<String, String>? facultadDePrograma}) async {
    try {
      final bytes = crearExcel(lista, facultadDePrograma: facultadDePrograma);
      if (bytes == null) return false;
      final dir = await getApplicationDocumentsDirectory();
      final nombre = lista.isEmpty ? 'plantilla_historico_apolo_udes.xlsx' : 'historico_ceremonias_apolo_udes.xlsx';
      final file = File('${dir.path}/$nombre');
      await file.writeAsBytes(bytes);
      await Share.shareXFiles([XFile(file.path)], subject: 'Histórico de ceremonias - Apolo UDES');
      return true;
    } catch (_) {
      return false;
    }
  }

  /// Crea el informe PDF de [c] y abre "Compartir" para guardarlo o enviarlo.
  static Future<bool> compartirInforme(CeremoniaHistorica c, List<CeremoniaHistorica> historico,
      {Map<String, String> facultadDePrograma = const {}}) async {
    try {
      final recursos = RecursosInforme(
        regular: await rootBundle.load('assets/fonts/IBMPlexSans-Regular.ttf'),
        semibold: await rootBundle.load('assets/fonts/IBMPlexSans-SemiBold.ttf'),
        bold: await rootBundle.load('assets/fonts/IBMPlexSans-Bold.ttf'),
        mono: await rootBundle.load('assets/fonts/IBMPlexMono-Medium.ttf'),
        logoBlanco: (await rootBundle.load('assets/images/udes_logo_blanco.png')).buffer.asUint8List(),
      );
      final bytes = await crearInformePdf(c, historico, recursos, facultadDePrograma: facultadDePrograma);
      final dir = await getApplicationDocumentsDirectory();
      final file = File('${dir.path}/informe_ceremonia_${c.id}.pdf');
      await file.writeAsBytes(bytes);
      await Share.shareXFiles([XFile(file.path, mimeType: 'application/pdf')],
          subject: 'Informe ceremonia ${c.numero} (${c.periodo}) - Apolo UDES');
      return true;
    } catch (_) {
      return false;
    }
  }

  /// Abre el selector de archivos y lee un Excel con el formato de arriba.
  static Future<ResultadoImportacion?> elegirEImportar() async {
    final r = await FilePicker.platform.pickFiles(
      type: FileType.custom, allowedExtensions: ['xlsx'], withData: true);
    if (r == null || r.files.isEmpty) return null;
    final archivo = r.files.first;
    var bytes = archivo.bytes;
    if (bytes == null && archivo.path != null) bytes = await File(archivo.path!).readAsBytes();
    if (bytes == null) return const ResultadoImportacion([], ['No se pudo leer el archivo.']);
    try {
      final excel = Excel.decodeBytes(bytes);
      List<List<String>> filas(String hoja) {
        final t = excel.tables[hoja];
        if (t == null) return const [];
        return [for (final f in t.rows) [for (final c in f) textoCelda(c?.value)]];
      }

      return leerFilas(filas('Ceremonias'), filas('Programas'));
    } catch (e) {
      return const ResultadoImportacion([], ['El archivo no es un Excel válido.']);
    }
  }

  static String textoCelda(CellValue? v) => switch (v) {
        null => '',
        IntCellValue(:final value) => '$value',
        DoubleCellValue(:final value) =>
          value == value.truncateToDouble() ? '${value.toInt()}' : '$value',
        DateCellValue(:final year, :final month, :final day) => _iso(year, month, day),
        DateTimeCellValue(:final year, :final month, :final day) => _iso(year, month, day),
        _ => v.toString().trim(),
      };

  static String _iso(int y, int m, int d) =>
      '$y-${m.toString().padLeft(2, '0')}-${d.toString().padLeft(2, '0')}';

  /// Convierte las filas de las hojas "Ceremonias" y "Programas" (con su
  /// fila de títulos) en ceremonias. Las filas con errores se saltan y se
  /// explican en [ResultadoImportacion.errores].
  static ResultadoImportacion leerFilas(List<List<String>> ceremonias, List<List<String>> programas) {
    final errores = <String>[];
    final porId = <String, _Borrador>{};

    _Borrador? borrador(List<String> f, int fila, String hoja, int colNumero) {
      final fecha = leerFecha(_celda(f, 0));
      final numero = int.tryParse(_celda(f, colNumero));
      if (fecha == null) {
        errores.add('$hoja, fila ${fila + 1}: la fecha "${_celda(f, 0)}" no se entiende (usa dd/mm/aaaa).');
        return null;
      }
      if (numero == null || numero < 1) {
        errores.add('$hoja, fila ${fila + 1}: falta el número de ceremonia.');
        return null;
      }
      return porId.putIfAbsent(CeremoniaHistorica.idPara(fecha, numero), () => _Borrador(fecha, numero));
    }

    bool vacia(List<String> f) => f.every((c) => c.trim().isEmpty);

    for (var i = 1; i < ceremonias.length; i++) {
      final f = ceremonias[i];
      if (vacia(f)) continue;
      final b = borrador(f, i, 'Ceremonias', 2);
      if (b == null) continue;
      b.lugar = _celda(f, 3);
      b.total = int.tryParse(_celda(f, 4));
      b.conInvitados = int.tryParse(_celda(f, 5));
      b.invitados = int.tryParse(_celda(f, 6));
      b.asistentes = int.tryParse(_celda(f, 7));
      b.directivos = int.tryParse(_celda(f, 8));
    }
    for (var i = 1; i < programas.length; i++) {
      final f = programas[i];
      if (vacia(f)) continue;
      final b = borrador(f, i, 'Programas', 2);
      if (b == null) continue;
      final fac = _celda(f, 3);
      final prog = _celda(f, 4);
      final n = int.tryParse(_celda(f, 5));
      if (n == null || n < 0) {
        errores.add('Programas, fila ${i + 1}: el número de graduandos no es válido.');
        continue;
      }
      if (fac.isNotEmpty) b.porFacultad[fac] = (b.porFacultad[fac] ?? 0) + n;
      if (prog.isNotEmpty) b.porPrograma[prog] = (b.porPrograma[prog] ?? 0) + n;
      b.sumaProgramas += n;
    }

    final lista = <CeremoniaHistorica>[];
    for (final b in porId.values) {
      final total = b.total ?? b.sumaProgramas;
      if (total <= 0) {
        errores.add('La ceremonia ${b.numero} del ${_iso(b.fecha.year, b.fecha.month, b.fecha.day)} no tiene graduandos.');
        continue;
      }
      lista.add(CeremoniaHistorica(
        id: CeremoniaHistorica.idPara(b.fecha, b.numero),
        fecha: b.fecha,
        numero: b.numero,
        lugar: b.lugar,
        totalGraduandos: total,
        graduandosConInvitados: b.conInvitados,
        invitadosRegistrados: b.invitados,
        asistentes: b.asistentes,
        directivosConfirmados: b.directivos,
        porFacultad: b.porFacultad,
        porPrograma: b.porPrograma,
        origen: 'excel',
      ));
    }
    return ResultadoImportacion(ordenarPorFecha(lista), errores);
  }

  /// Acepta dd/mm/aaaa, d-m-aaaa y aaaa-mm-dd.
  static DateTime? leerFecha(String t) {
    final s = t.trim().split(RegExp(r'[ T]')).first;
    final iso = RegExp(r'^(\d{4})-(\d{1,2})-(\d{1,2})$').firstMatch(s);
    final lat = RegExp(r'^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$').firstMatch(s);
    int? y, m, d;
    if (iso != null) {
      y = int.parse(iso[1]!); m = int.parse(iso[2]!); d = int.parse(iso[3]!);
    } else if (lat != null) {
      d = int.parse(lat[1]!); m = int.parse(lat[2]!); y = int.parse(lat[3]!);
    } else {
      return null;
    }
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
    final f = DateTime(y, m, d);
    return f.month == m ? f : null; // descarta 31/02
  }

  static String _celda(List<String> f, int i) => i < f.length ? f[i].trim() : '';
}

class ResultadoImportacion {
  final List<CeremoniaHistorica> ceremonias;
  final List<String> errores;
  const ResultadoImportacion(this.ceremonias, this.errores);
}

class _Borrador {
  final DateTime fecha;
  final int numero;
  String lugar = '';
  int? total, conInvitados, invitados, asistentes, directivos;
  final porFacultad = <String, int>{};
  final porPrograma = <String, int>{};
  var sumaProgramas = 0;
  _Borrador(this.fecha, this.numero);
}

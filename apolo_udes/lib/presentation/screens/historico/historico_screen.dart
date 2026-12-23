import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/theme/app_theme.dart';
import '../../../data/models/ceremonia_historica.dart';
import '../../../data/services/historico_service.dart';
import '../../widgets/common/apolo_ui.dart';
import '../../widgets/common/grafico_barras.dart';
import '../../widgets/common/tarjeta.dart';

/// Histórico de ceremonias: un tablero tipo Power BI para ver si los
/// graduandos de la UDES suben o bajan con el tiempo.
///
/// Los datos salen de `historico_ceremonias`: un resumen con números por
/// ceremonia que se guarda al terminar cada grado ("Guardar ceremonia
/// actual"), o que se carga a mano o desde Excel para ceremonias de antes
/// de Apolo. Se puede agrupar por ceremonia, semestre o año y filtrar por
/// facultad. El Excel exportado se abre directo en Power BI.
class HistoricoScreen extends StatefulWidget {
  /// Solo para pruebas: datos fijos en vez de leer Firestore.
  final Stream<List<CeremoniaHistorica>>? fuente;
  const HistoricoScreen({super.key, this.fuente});

  @override
  State<HistoricoScreen> createState() => _HistoricoScreenState();
}

class _HistoricoScreenState extends State<HistoricoScreen> {
  late final Stream<List<CeremoniaHistorica>> _stream = widget.fuente ?? HistoricoService.escuchar();
  Agrupacion _agrupacion = Agrupacion.ceremonia;
  String? _facultad; // null = todas
  bool _ocupado = false;

  static final Map<String, String> _facultadDePrograma = {
    for (final e in AppConstants.programasPorFacultad.entries)
      for (final p in e.value) p: e.key,
  };

  void _aviso(String texto, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(texto),
      backgroundColor: error ? AppColors.error : AppColors.success,
    ));
  }

  // ── Acciones ──────────────────────────────────────────────────────────────

  Future<void> _guardarActual() async {
    setState(() => _ocupado = true);
    try {
      final c = await HistoricoService.resumirCeremoniaActual();
      if (c == null) {
        _aviso('Primero configura en Ajustes la fecha y el número de la ceremonia.', error: true);
        return;
      }
      final existe = await HistoricoService.existe(c.id);
      if (!mounted) return;
      final ok = await showDialog<bool>(
        context: context,
        builder: (_) => _DialogoConfirmarGuardado(ceremonia: c, yaExiste: existe),
      );
      if (ok != true) return;
      await HistoricoService.guardar(c);
      _aviso(existe ? 'Ceremonia actualizada en el histórico.' : 'Ceremonia guardada en el histórico.');
      if (!mounted) return;
      final pdf = await _confirmar(
          '¿Descargar el informe?',
          'Se crea un PDF con todo lo de esta ceremonia (graduandos, invitados, directivos y entrada) '
              'para guardarlo como registro.',
          'Descargar PDF');
      if (pdf) await _informe(c);
    } catch (e) {
      _aviso('No se pudo guardar: $e', error: true);
    } finally {
      if (mounted) setState(() => _ocupado = false);
    }
  }

  Future<void> _agregarManual() async {
    final c = await showDialog<CeremoniaHistorica>(
      context: context,
      builder: (_) => const _DialogoCeremoniaManual(),
    );
    if (c == null) return;
    try {
      final existe = await HistoricoService.existe(c.id);
      if (existe && mounted) {
        final seguir = await _confirmar('Ya hay una ceremonia ${c.numero} con esa fecha',
            'Si continúas, sus datos se reemplazan por los que acabas de escribir.', 'Reemplazar');
        if (!seguir) return;
      }
      await HistoricoService.guardar(c);
      _aviso('Ceremonia agregada al histórico.');
    } catch (e) {
      _aviso('No se pudo guardar: $e', error: true);
    }
  }

  Future<void> _importar() async {
    setState(() => _ocupado = true);
    try {
      final r = await HistoricoService.elegirEImportar();
      if (r == null || !mounted) return;
      if (r.ceremonias.isEmpty) {
        _aviso(r.errores.isEmpty ? 'El archivo no tiene ceremonias.' : r.errores.first, error: true);
        return;
      }
      final ok = await showDialog<bool>(
        context: context,
        builder: (_) => AlertDialog(
          title: Text('Importar ${r.ceremonias.length} ceremonia${r.ceremonias.length == 1 ? '' : 's'}'),
          content: SizedBox(
            width: 460,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final c in r.ceremonias)
                    Text(
                        '• ${c.etiqueta} (${DateFormat('dd/MM/yyyy').format(c.fecha)}): ${c.totalGraduandos} graduandos',
                        style: AppTextStyles.body),
                  if (r.errores.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Text('Filas que se saltan:', style: AppTextStyles.label),
                    for (final e in r.errores.take(8))
                      Text(e, style: AppTextStyles.bodySmall.copyWith(color: AppColors.errorText)),
                    if (r.errores.length > 8) Text('… y ${r.errores.length - 8} más.', style: AppTextStyles.bodySmall),
                  ],
                  const SizedBox(height: 12),
                  Text('Si alguna ya estaba en el histórico (misma fecha y número), se reemplaza.',
                      style: AppTextStyles.bodySmall),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancelar')),
            ElevatedButton(onPressed: () => Navigator.pop(context, true), child: const Text('Importar')),
          ],
        ),
      );
      if (ok != true) return;
      await HistoricoService.guardarVarias(r.ceremonias);
      _aviso('${r.ceremonias.length} ceremonias importadas.');
    } catch (e) {
      _aviso('No se pudo importar: $e', error: true);
    } finally {
      if (mounted) setState(() => _ocupado = false);
    }
  }

  Future<void> _exportar(List<CeremoniaHistorica> lista) async {
    final ok = await HistoricoService.exportarYCompartir(lista, facultadDePrograma: _facultadDePrograma);
    if (!ok) _aviso('No se pudo crear el Excel.', error: true);
  }

  List<CeremoniaHistorica> _ultimaLista = const [];

  Future<void> _informe(CeremoniaHistorica c) async {
    setState(() => _ocupado = true);
    final ok = await HistoricoService.compartirInforme(c, _ultimaLista, facultadDePrograma: _facultadDePrograma);
    if (mounted) setState(() => _ocupado = false);
    if (!ok) _aviso('No se pudo crear el informe.', error: true);
  }

  Future<void> _eliminar(CeremoniaHistorica c) async {
    final ok = await _confirmar('Quitar ${c.etiqueta} del histórico',
        'Se borra solo el resumen de esta ceremonia. Las demás no cambian.', 'Quitar');
    if (!ok) return;
    try {
      await HistoricoService.eliminar(c.id);
      _aviso('Ceremonia quitada del histórico.');
    } catch (e) {
      _aviso('No se pudo quitar: $e', error: true);
    }
  }

  Future<bool> _confirmar(String titulo, String texto, String boton) async =>
      await showDialog<bool>(
        context: context,
        builder: (_) => AlertDialog(
          title: Text(titulo),
          content: Text(texto),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancelar')),
            ElevatedButton(onPressed: () => Navigator.pop(context, true), child: Text(boton)),
          ],
        ),
      ) ==
      true;

  // ── Pantalla ──────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<CeremoniaHistorica>>(
      stream: _stream,
      builder: (context, snap) {
        final lista = snap.data ?? const <CeremoniaHistorica>[];
        _ultimaLista = lista;
        final cargando = snap.connectionState == ConnectionState.waiting && !snap.hasData;

        final menu = PopupMenuButton<String>(
          tooltip: 'Más opciones',
          icon: const Icon(Icons.more_vert),
          onSelected: (v) => switch (v) {
            'manual' => _agregarManual(),
            'importar' => _importar(),
            'exportar' => _exportar(lista),
            'informe' => _informe(ordenarPorFecha(lista).last),
            'plantilla' => _exportar(const []),
            _ => null,
          },
          itemBuilder: (_) => [
            PopupMenuItem(
                value: 'informe', enabled: lista.isNotEmpty, child: const Text('Informe PDF de la última ceremonia')),
            const PopupMenuItem(value: 'manual', child: Text('Agregar ceremonia anterior a mano')),
            const PopupMenuItem(value: 'importar', child: Text('Importar desde Excel')),
            PopupMenuItem(
                value: 'exportar', enabled: lista.isNotEmpty, child: const Text('Exportar a Excel (Power BI)')),
            const PopupMenuItem(value: 'plantilla', child: Text('Descargar plantilla de Excel')),
          ],
        );

        final acciones = <Widget>[
          if (lista.isNotEmpty)
            BotonSecundario(
              texto: 'Informe PDF',
              icono: Icons.picture_as_pdf_outlined,
              onPressed: _ocupado ? null : () => _informe(ordenarPorFecha(lista).last),
            ),
          ElevatedButton.icon(
            onPressed: _ocupado ? null : _guardarActual,
            icon: const Icon(Icons.save_outlined, size: 18),
            label: Text(_ocupado ? 'Un momento…' : 'Guardar ceremonia actual'),
          ),
          menu,
        ];
        // En el celular el encabezado no muestra botones: van arriba del contenido.
        final angosto = MediaQuery.sizeOf(context).width < 800;
        Widget conAcciones(Widget cuerpo) => !angosto
            ? cuerpo
            : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Wrap(spacing: 10, runSpacing: 10, crossAxisAlignment: WrapCrossAlignment.center, children: acciones),
                const SizedBox(height: 16),
                cuerpo,
              ]);

        return PantallaApolo(
          desplazable: true,
          encabezado: EncabezadoPantalla(
            titulo: 'Histórico',
            detalle: lista.isEmpty ? null : '${lista.length} ceremonia${lista.length == 1 ? '' : 's'}',
            acciones: acciones,
          ),
          cuerpo: conAcciones(cargando
              ? const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator()))
              : snap.hasError
                  ? const _Vacio(
                      titulo: 'No se pudo leer el histórico',
                      texto: 'Revisa la conexión. Si el problema sigue, publica las reglas de Firestore '
                          'nuevas (firebase deploy --only firestore:rules).',
                    )
                  : lista.isEmpty
                      ? _Vacio(
                          titulo: 'Todavía no hay ceremonias guardadas',
                          texto: 'Al terminar cada grado, pulsa "Guardar ceremonia actual" ANTES de la limpieza. '
                              'Para ver la tendencia desde ya, agrega ceremonias anteriores a mano o desde Excel '
                              '(menú de tres puntos).',
                          acciones: [
                            BotonSecundario(texto: 'Agregar a mano', icono: Icons.add, onPressed: _agregarManual),
                            BotonSecundario(texto: 'Importar Excel', icono: Icons.upload_file, onPressed: _importar),
                          ],
                        )
                      : _tablero(lista)),
        );
      },
    );
  }

  Widget _tablero(List<CeremoniaHistorica> todas) {
    final ancho = MediaQuery.sizeOf(context).width;
    final facultades = {
      ...AppConstants.facultades.where((f) => todas.any((c) => c.porFacultad.containsKey(f))),
      ...totalesPorFacultad(todas).map((e) => e.key),
    }.toList();
    if (_facultad != null && !facultades.contains(_facultad)) _facultad = null;

    final ordenadas = ordenarPorFecha(todas);
    final serie = serieHistorica(ordenadas, _agrupacion, facultad: _facultad);

    final filtros = Wrap(
      spacing: 16,
      runSpacing: 12,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        FittedBox(
          fit: BoxFit.scaleDown,
          child: FiltroSegmentado<Agrupacion>(
            opciones: const [
              (Agrupacion.ceremonia, 'Ceremonia', null),
              (Agrupacion.semestre, 'Semestre', null),
              (Agrupacion.anio, 'Año', null),
            ],
            valor: _agrupacion,
            onChanged: (v) => setState(() => _agrupacion = v),
          ),
        ),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 380),
          child: DropdownButtonFormField<String?>(
            initialValue: _facultad,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Facultad', isDense: true),
            items: [
              const DropdownMenuItem(value: null, child: Text('Todas las facultades')),
              for (final f in facultades) DropdownMenuItem(value: f, child: Text(f, overflow: TextOverflow.ellipsis)),
            ],
            onChanged: (v) => setState(() => _facultad = v),
          ),
        ),
      ],
    );

    final grafico = Tarjeta(
      titulo: 'Graduandos ${switch (_agrupacion) {
        Agrupacion.ceremonia => 'por ceremonia',
        Agrupacion.semestre => 'por semestre',
        Agrupacion.anio => 'por año',
      }}${_facultad == null ? '' : ' · $_facultad'}',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          GraficoBarras(
            valores: [
              for (final p in serie) [p.graduandos]
            ],
            etiquetas: [for (final p in serie) p.etiqueta],
            colores: const [AppColors.serie1],
            alto: 180,
            resaltada: serie.isEmpty ? null : serie.length - 1,
            textoVacio: 'Sin graduandos para este filtro.',
            detalle: (i) {
              final p = serie[i];
              final previo = i == 0 ? null : variacion(p.graduandos, serie[i - 1].graduandos);
              return [
                '${p.etiqueta}: ${p.graduandos} graduandos',
                if (p.ceremonias > 1) '${p.ceremonias} ceremonias',
                if (previo != null) '${previo >= 0 ? '+' : ''}${previo.toStringAsFixed(1)} % frente al anterior',
              ].join('\n');
            },
          ),
          const SizedBox(height: 8),
          _FilaVariaciones(serie: serie),
        ],
      ),
    );

    final conAsistencia = _facultad == null
        ? serie.where((p) => p.invitados != null && p.asistentes != null).toList()
        : const <PuntoHistorico>[];
    final asistencia = conAsistencia.isEmpty
        ? null
        : Tarjeta(
            titulo: 'Invitados y asistencia',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                GraficoBarras(
                  valores: [
                    for (final p in conAsistencia) [p.asistentes!, (p.invitados! - p.asistentes!).clamp(0, 1 << 30)]
                  ],
                  etiquetas: [for (final p in conAsistencia) p.etiqueta],
                  colores: const [AppColors.serie1, AppColors.serie2],
                  alto: 140,
                  detalle: (i) {
                    final p = conAsistencia[i];
                    final pct = p.invitados == 0 ? 0 : p.asistentes! * 100 / p.invitados!;
                    return '${p.etiqueta}\n${p.invitados} invitados registrados\n'
                        '${p.asistentes} entraron (${pct.toStringAsFixed(0)} %)';
                  },
                ),
                const SizedBox(height: 8),
                const Wrap(spacing: 16, children: [
                  _Leyenda(color: AppColors.serie1, texto: 'Entraron'),
                  _Leyenda(color: AppColors.serie2, texto: 'Registrados que no entraron'),
                ]),
              ],
            ),
          );

    final programasValidos =
        _facultad == null ? null : (AppConstants.programasPorFacultad[_facultad] ?? const <String>[]).toSet();
    final porFacultad = totalesPorFacultad(ordenadas);
    final porPrograma = totalesPorPrograma(ordenadas, programasValidos: programasValidos);
    final totalFac = porFacultad.fold<int>(0, (a, e) => a + e.value);
    final totalProg = porPrograma.fold<int>(0, (a, e) => a + e.value);

    final tarjetaFacultades = Tarjeta(
      titulo: 'Graduandos por facultad (todas las ceremonias)',
      child: porFacultad.isEmpty
          ? Text('Estas ceremonias no tienen el detalle por facultad.', style: AppTextStyles.bodySmall)
          : Column(children: [
              for (final e in porFacultad)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: BarraAvance(nombre: e.key, valor: e.value, total: totalFac),
                ),
            ]),
    );
    final tarjetaProgramas = Tarjeta(
      titulo: _facultad == null ? 'Programas con más graduandos' : 'Programas de $_facultad',
      child: porPrograma.isEmpty
          ? Text('Estas ceremonias no tienen el detalle por programa.', style: AppTextStyles.bodySmall)
          : Column(children: [
              for (final e in porPrograma.take(10))
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: BarraAvance(nombre: e.key, valor: e.value, total: totalProg),
                ),
            ]),
    );

    final resumen = Tarjeta(
      titulo: 'Qué dicen los números',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final f in resumenEscrito(ordenadas))
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('•  ', style: AppTextStyles.body),
                Expanded(child: Text(f, style: AppTextStyles.body.copyWith(height: 1.45))),
              ]),
            ),
        ],
      ),
    );

    final guardadas = Tarjeta(
      titulo: 'Ceremonias guardadas',
      child: Column(
        children: [
          for (final c in ordenadas.reversed)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                Expanded(
                  child: CeldaTexto(
                    '${c.etiqueta} · ${DateFormat('dd/MM/yyyy').format(c.fecha)}',
                    debajo: [
                      '${c.totalGraduandos} graduandos',
                      if (c.invitadosRegistrados != null) '${c.invitadosRegistrados} invitados',
                      if (c.asistentes != null) '${c.asistentes} entraron',
                      switch (c.origen) {
                        'manual' => 'cargada a mano',
                        'excel' => 'desde Excel',
                        _ => 'guardada por Apolo'
                      },
                    ].join(' · '),
                    fuerte: true,
                  ),
                ),
                IconButton(
                  tooltip: 'Descargar informe PDF',
                  icon: Icon(Icons.picture_as_pdf_outlined, color: AppColors.primary),
                  onPressed: _ocupado ? null : () => _informe(c),
                ),
                IconButton(
                  tooltip: 'Quitar del histórico',
                  icon: Icon(Icons.delete_outline, color: AppColors.errorText),
                  onPressed: () => _eliminar(c),
                ),
              ]),
            ),
        ],
      ),
    );

    final kpis = _FilaKpi(ordenadas: ordenadas, facultad: _facultad);

    final izquierda = [
      grafico,
      const SizedBox(height: 20),
      if (asistencia != null) ...[asistencia, const SizedBox(height: 20)],
      tarjetaFacultades
    ];
    final derecha = [resumen, const SizedBox(height: 20), tarjetaProgramas, const SizedBox(height: 20), guardadas];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        filtros,
        const SizedBox(height: 20),
        kpis,
        const SizedBox(height: 20),
        if (ancho >= 1100)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(flex: 3, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: izquierda)),
              const SizedBox(width: 24),
              Expanded(flex: 2, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: derecha)),
            ],
          )
        else
          Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [...izquierda, const SizedBox(height: 20), ...derecha]),
      ],
    );
  }
}

// ── Piezas ──────────────────────────────────────────────────────────────────

/// Las cuatro cifras de arriba: última ceremonia (con su cambio), promedio,
/// total histórico y asistencia.
class _FilaKpi extends StatelessWidget {
  final List<CeremoniaHistorica> ordenadas;
  final String? facultad;
  const _FilaKpi({required this.ordenadas, required this.facultad});

  @override
  Widget build(BuildContext context) {
    final ultima = ordenadas.last;
    final nUltima = graduandosDe(ultima, facultad);
    final v = ordenadas.length < 2 ? null : variacion(nUltima, graduandosDe(ordenadas[ordenadas.length - 2], facultad));
    final total = ordenadas.fold<int>(0, (a, c) => a + graduandosDe(c, facultad));
    final promedio = total / ordenadas.length;
    final asis = facultad == null ? ultima.porcentajeAsistencia : null;

    final tarjetas = [
      _Kpi(etiqueta: 'Última ceremonia', valor: '$nUltima', nota: ultima.etiqueta, variacion: v),
      _Kpi(
          etiqueta: 'Promedio por ceremonia',
          valor: promedio.toStringAsFixed(promedio % 1 == 0 ? 0 : 1),
          nota: '${ordenadas.length} ceremonias'),
      _Kpi(
          etiqueta: 'Graduandos en total',
          valor: NumberFormat.decimalPattern('es_CO').format(total),
          nota: 'desde ${ordenadas.first.periodo}'),
      _Kpi(
        etiqueta: 'Asistencia última ceremonia',
        valor: asis == null ? '—' : '${asis.toStringAsFixed(0)} %',
        nota: asis == null
            ? 'sin dato'
            : '${ultima.invitadosAsistentes ?? ultima.asistentes} de ${ultima.invitadosRegistrados} invitados',
      ),
    ];
    return LayoutBuilder(builder: (context, caja) {
      final columnas = caja.maxWidth >= 900 ? 4 : 2;
      final anchoTarjeta = (caja.maxWidth - 16 * (columnas - 1)) / columnas;
      return Wrap(
        spacing: 16,
        runSpacing: 16,
        children: [for (final t in tarjetas) SizedBox(width: anchoTarjeta, child: t)],
      );
    });
  }
}

class _Kpi extends StatelessWidget {
  final String etiqueta;
  final String valor;
  final String nota;
  final double? variacion;
  const _Kpi({required this.etiqueta, required this.valor, required this.nota, this.variacion});

  @override
  Widget build(BuildContext context) {
    final v = variacion;
    final sube = v != null && v > 0.05;
    final baja = v != null && v < -0.05;
    final color = sube ? AppColors.successText : (baja ? AppColors.errorText : AppColors.textSecondary);
    return Tarjeta(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(etiqueta, style: AppTextStyles.label, maxLines: 1, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 6),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.end,
            children: [
              Text(valor, style: AppTextStyles.mono(size: 26, peso: FontWeight.w600)),
              if (v != null)
                Padding(
                  padding: const EdgeInsets.only(left: 10, bottom: 4),
                  child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Icon(sube ? Icons.trending_up : (baja ? Icons.trending_down : Icons.trending_flat),
                            size: 20, color: color),
                        const SizedBox(width: 4),
                        Text('${v >= 0 ? '+' : ''}${v.toStringAsFixed(1)} %',
                            style: AppTextStyles.mono(size: 14, peso: FontWeight.w600, color: color)),
                      ])),
                ),
            ],
          ),
          const SizedBox(height: 2),
          Text(nota, style: AppTextStyles.label, maxLines: 1, overflow: TextOverflow.ellipsis),
        ],
      ),
    );
  }
}

/// Debajo del gráfico: el cambio de cada barra frente a la anterior, en
/// verde si sube y en rojo si baja.
class _FilaVariaciones extends StatelessWidget {
  final List<PuntoHistorico> serie;
  const _FilaVariaciones({required this.serie});

  @override
  Widget build(BuildContext context) {
    if (serie.length < 2) return const SizedBox.shrink();
    return Row(
      children: [
        for (var i = 0; i < serie.length; i++)
          Expanded(
            child: Center(
              child: Builder(builder: (_) {
                final v = i == 0 ? null : variacion(serie[i].graduandos, serie[i - 1].graduandos);
                if (v == null) return Text('—', style: AppTextStyles.label);
                final color =
                    v > 0.05 ? AppColors.successText : (v < -0.05 ? AppColors.errorText : AppColors.textSecondary);
                return FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text('${v >= 0 ? '+' : ''}${v.toStringAsFixed(v.abs() >= 10 ? 0 : 1)} %',
                      style: AppTextStyles.mono(size: 12, peso: FontWeight.w600, color: color)),
                );
              }),
            ),
          ),
      ],
    );
  }
}

class _Leyenda extends StatelessWidget {
  final Color color;
  final String texto;
  const _Leyenda({required this.color, required this.texto});

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(
            width: 12, height: 12, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2))),
        const SizedBox(width: 6),
        Flexible(child: Text(texto, style: AppTextStyles.bodySmall)),
      ]);
}

class _Vacio extends StatelessWidget {
  final String titulo;
  final String texto;
  final List<Widget> acciones;
  const _Vacio({required this.titulo, required this.texto, this.acciones = const []});

  @override
  Widget build(BuildContext context) => Tarjeta(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 24),
          child: Column(children: [
            Icon(Icons.insights_outlined, size: 48, color: AppColors.textHint),
            const SizedBox(height: 12),
            Text(titulo, style: AppTextStyles.h4, textAlign: TextAlign.center),
            const SizedBox(height: 8),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: Text(texto, style: AppTextStyles.body.copyWith(height: 1.5), textAlign: TextAlign.center),
            ),
            if (acciones.isNotEmpty) ...[
              const SizedBox(height: 16),
              Wrap(spacing: 12, runSpacing: 12, alignment: WrapAlignment.center, children: acciones),
            ],
          ]),
        ),
      );
}

// ── Diálogos ────────────────────────────────────────────────────────────────

class _DialogoConfirmarGuardado extends StatelessWidget {
  final CeremoniaHistorica ceremonia;
  final bool yaExiste;
  const _DialogoConfirmarGuardado({required this.ceremonia, required this.yaExiste});

  @override
  Widget build(BuildContext context) {
    final c = ceremonia;
    Widget fila(String a, String b) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Row(children: [
            Expanded(child: Text(a, style: AppTextStyles.body)),
            Text(b, style: AppTextStyles.mono(size: 14, peso: FontWeight.w600)),
          ]),
        );
    return AlertDialog(
      title: Text('Guardar ceremonia ${c.numero} en el histórico'),
      content: SizedBox(
        width: 440,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('${DateFormat("d 'de' MMMM 'de' yyyy", 'es_CO').format(c.fecha)} · semestre ${c.periodo}',
                style: AppTextStyles.bodySmall),
            const SizedBox(height: 12),
            fila('Graduandos', '${c.totalGraduandos}'),
            fila('Con invitados registrados', '${c.graduandosConInvitados ?? 0}'),
            fila('Invitados registrados', '${c.invitadosRegistrados ?? 0}'),
            fila('Entraron (QR leídos)', '${c.asistentes ?? 0}'),
            fila('Directivos confirmados', '${c.directivosConfirmados ?? 0}'),
            fila('Facultades', '${c.porFacultad.length}'),
            fila('Programas', '${c.porPrograma.length}'),
            const SizedBox(height: 12),
            Text('Solo se guardan estos números, sin nombres ni documentos.', style: AppTextStyles.bodySmall),
            if (yaExiste) ...[
              const SizedBox(height: 8),
              Text('Esta ceremonia ya estaba en el histórico: se actualizará con los números de ahora.',
                  style: AppTextStyles.bodySmall.copyWith(color: AppColors.warningText)),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancelar')),
        ElevatedButton(onPressed: () => Navigator.pop(context, true), child: Text(yaExiste ? 'Actualizar' : 'Guardar')),
      ],
    );
  }
}

/// Para ceremonias de antes de Apolo: fecha, número, total y, si se tiene,
/// el detalle por facultad, los invitados y la asistencia.
class _DialogoCeremoniaManual extends StatefulWidget {
  const _DialogoCeremoniaManual();

  @override
  State<_DialogoCeremoniaManual> createState() => _DialogoCeremoniaManualState();
}

class _DialogoCeremoniaManualState extends State<_DialogoCeremoniaManual> {
  DateTime? _fecha;
  final _numero = TextEditingController();
  final _lugar = TextEditingController();
  final _total = TextEditingController();
  final _invitados = TextEditingController();
  final _asistentes = TextEditingController();
  final _porFacultad = {for (final f in AppConstants.facultades) f: TextEditingController()};
  String? _error;

  @override
  void dispose() {
    for (final c in [_numero, _lugar, _total, _invitados, _asistentes, ..._porFacultad.values]) {
      c.dispose();
    }
    super.dispose();
  }

  int? _n(TextEditingController c) => int.tryParse(c.text.trim());

  void _aceptar() {
    final numero = _n(_numero);
    final porFacultad = <String, int>{
      for (final e in _porFacultad.entries)
        if ((_n(e.value) ?? 0) > 0) e.key: _n(e.value)!,
    };
    final suma = porFacultad.values.fold<int>(0, (a, b) => a + b);
    final total = _total.text.trim().isEmpty ? suma : _n(_total);
    final invitados = _n(_invitados);
    final asistentes = _n(_asistentes);

    String? error;
    if (_fecha == null) {
      error = 'Elige la fecha de la ceremonia.';
    } else if (numero == null || numero < 1 || numero > 99) {
      error = 'El número de ceremonia va de 1 a 99.';
    } else if (total == null || total <= 0) {
      error = 'Escribe cuántos graduandos hubo (o el detalle por facultad).';
    } else if (porFacultad.isNotEmpty && suma != total) {
      error = 'La suma por facultad ($suma) no coincide con el total ($total).';
    } else if (invitados != null && asistentes != null && asistentes > invitados) {
      error = 'No pueden entrar más personas ($asistentes) que invitados registrados ($invitados).';
    }
    if (error != null) {
      setState(() => _error = error);
      return;
    }
    Navigator.pop(
      context,
      CeremoniaHistorica(
        id: CeremoniaHistorica.idPara(_fecha!, numero!),
        fecha: _fecha!,
        numero: numero,
        lugar: _lugar.text.trim(),
        totalGraduandos: total!,
        invitadosRegistrados: invitados,
        asistentes: asistentes,
        porFacultad: porFacultad,
        origen: 'manual',
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final soloNumeros = [FilteringTextInputFormatter.digitsOnly];
    Widget campo(TextEditingController c, String etiqueta, {bool numerico = true}) => TextField(
          controller: c,
          keyboardType: numerico ? TextInputType.number : TextInputType.text,
          inputFormatters: numerico ? soloNumeros : null,
          maxLength: numerico ? 5 : 120,
          decoration: InputDecoration(labelText: etiqueta, counterText: '', isDense: true),
        );

    return AlertDialog(
      title: const Text('Agregar ceremonia anterior'),
      content: SizedBox(
        width: 520,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(children: [
                Expanded(
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.event, size: 18),
                    label: Text(_fecha == null ? 'Fecha' : DateFormat('dd/MM/yyyy').format(_fecha!)),
                    onPressed: () async {
                      final f = await showDatePicker(
                        context: context,
                        initialDate: _fecha ?? DateTime.now(),
                        firstDate: DateTime(1990),
                        lastDate: DateTime.now().add(const Duration(days: 365)),
                      );
                      if (f != null) setState(() => _fecha = f);
                    },
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(child: campo(_numero, 'Número de ceremonia')),
              ]),
              const SizedBox(height: 12),
              campo(_lugar, 'Lugar (opcional)', numerico: false),
              const SizedBox(height: 12),
              campo(_total, 'Total de graduandos'),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: campo(_invitados, 'Invitados (opcional)')),
                const SizedBox(width: 12),
                Expanded(child: campo(_asistentes, 'Entraron (opcional)')),
              ]),
              const SizedBox(height: 16),
              Text('Graduandos por facultad (opcional)', style: AppTextStyles.label),
              const SizedBox(height: 4),
              for (final e in _porFacultad.entries)
                Padding(padding: const EdgeInsets.only(top: 8), child: campo(e.value, e.key)),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: AppTextStyles.bodySmall.copyWith(color: AppColors.errorText)),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancelar')),
        ElevatedButton(onPressed: _aceptar, child: const Text('Agregar')),
      ],
    );
  }
}

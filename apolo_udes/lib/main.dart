import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:mobile_scanner/mobile_scanner.dart' show MobileScannerPlatform;
import 'firebase_options.dart';
import 'core/theme/app_theme.dart';
import 'data/services/database_service.dart';
import 'providers/app_provider.dart';
import 'providers/theme_provider.dart';
import 'presentation/screens/auth/bloqueo_requerido.dart';
import 'presentation/screens/auth/login_screen.dart';
import 'presentation/screens/home_screen.dart';

Future<void> main() async {
  // Asegura la inicialización de los bindings de Flutter antes de llamadas asíncronas
  WidgetsFlutterBinding.ensureInitialized();

  // Inicialización de Firebase con las opciones de configuración multiplataforma
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

  // Modo de pruebas: con `--dart-define=EMULADOR=true` la app se conecta a
  // los emuladores locales de Auth y Firestore en vez de la base real. Sirve
  // para probar y tomar capturas con datos inventados. En la versión que se
  // publica esta constante es false y estas líneas no hacen nada.
  const usarEmulador = bool.fromEnvironment('EMULADOR');
  if (usarEmulador) {
    await FirebaseAuth.instance.useAuthEmulator('localhost', 9099);
    FirebaseFirestore.instance.useFirestoreEmulator('localhost', 8080);
  }

  // App Check: Firestore solo atiende peticiones que vengan de ESTA app o
  // de ESTA página web, no de un script que copió la configuración.
  //   - Web: reCAPTCHA de Fraud Defense (antes Enterprise), con la clave
  //     del sitio. No es secreta: va igual en las páginas públicas.
  //   - Tablets: no están en Play Store, así que Play Integrity no las
  //     reconoce; se usa un token de depuración registrado en la consola,
  //     uno por cada tablet autorizada.
  // El token de las tablets llega con --dart-define al compilar (ese sí no
  // va en el código). Sin token, App Check no se activa en la tablet.
  const claveRecaptcha = String.fromEnvironment('RECAPTCHA_KEY',
      defaultValue: '6LdIWEAuAAAAANWJ_GzORgUuXy7Flg9fuvy8CSXY');
  const tokenTablet = String.fromEnvironment('APPCHECK_TOKEN');
  if (!usarEmulador) {
    try {
      if (kIsWeb && claveRecaptcha.isNotEmpty) {
        await FirebaseAppCheck.instance.activate(providerWeb: ReCaptchaEnterpriseProvider(claveRecaptcha));
      } else if (!kIsWeb && tokenTablet.isNotEmpty) {
        await FirebaseAppCheck.instance.activate(
          providerAndroid: const AndroidDebugProvider(debugToken: tokenTablet),
        );
      }
    } catch (e) {
      debugPrint('App Check no se pudo activar: $e');
    }
  }

  // El lector de QR de la versión web se sirve desde la propia página, no
  // desde unpkg.com: así nadie lo puede cambiar desde afuera.
  if (kIsWeb) {
    MobileScannerPlatform.instance.setBarcodeLibraryScriptUrl('js/zxing.min.js');
  }

  // En la web la sesión dura solo mientras la pestaña esté abierta: al
  // cerrarla, la próxima vez pide correo y contraseña. En la tablet Android
  // la sesión se sigue recordando para que el operador no la escriba a cada rato.
  if (kIsWeb) {
    await FirebaseAuth.instance.setPersistence(Persistence.SESSION);
  }

  // Persistencia sin conexión: Firestore guarda en disco la última copia
  // leída, así que la tablet sigue mostrando los graduandos y validando QR
  // aunque se quede sin internet (la copia de seguridad en SQLite es
  // complementaria: sirve para abrir la app ya sin conexión).
  if (!kIsWeb) {
    FirebaseFirestore.instance.settings = const Settings(
      persistenceEnabled: true,
      // 100 MB (el máximo permitido): alcanza de sobra para cientos de
      // graduandos e invitados, y evita que Firestore borre la caché.
      cacheSizeBytes: 100 * 1024 * 1024,
    );
  }

  // Inicialización de los servicios de base de datos local
  await DatabaseService.initialize();

  // Configuración de los formatos locales de fecha en español (Colombia)
  await initializeDateFormatting('es_CO', null);

  // Carga el modo de tema guardado (claro, oscuro o sistema)
  final themeProvider = ThemeProvider();
  await themeProvider.cargar();

  runApp(ApoloUdesApp(themeProvider: themeProvider));
}

class ApoloUdesApp extends StatelessWidget {
  final ThemeProvider themeProvider;
  const ApoloUdesApp({super.key, required this.themeProvider});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        // Carga automática de los datos de los graduandos al inicializar el proveedor
        ChangeNotifierProvider(
            create: (_) => AppProvider()..cargarGraduandosDesdeDB()),
        ChangeNotifierProvider.value(value: themeProvider),
      ],
      child: Consumer<ThemeProvider>(
        builder: (context, tema, _) => MaterialApp(
          title: 'Apolo UDES',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light,
          darkTheme: AppTheme.dark,
          themeMode: tema.modo,

          // Sincroniza AppColors con el modo real y vuelve a pintar la interfaz.
          builder: (context, child) {
            final oscuro = tema.modo == ThemeMode.dark ||
                (tema.modo == ThemeMode.system &&
                    MediaQuery.platformBrightnessOf(context) ==
                        Brightness.dark);
            if (AppColors.isDark != oscuro) {
              AppColors.isDark = oscuro;
              // Los colores salen de AppColors y no del Theme, así que Flutter
              // no sabe que cambiaron. Los widgets `const` (el panel del login,
              // la tarjeta de la bitácora...) se quedaban con los colores del
              // modo anterior. Por eso, al cambiar el modo, se marca TODA la
              // interfaz para que se vuelva a construir en el siguiente cuadro.
              WidgetsBinding.instance.addPostFrameCallback((_) => _repintarTodo());
            }
            return child ?? const SizedBox.shrink();
          },

          // ── Localización para DatePicker en español ──
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: const [
            Locale('es', 'CO'),
            Locale('en', 'US'),
          ],
          locale: const Locale('es', 'CO'),

          // Widget raíz que evalúa el estado de la sesión
          home: const BloqueoRequerido(child: _AppRoot()),
        ),
      ),
    );
  }
}

/// Controla la transición visual entre la pantalla de inicio de sesión
/// y la pantalla principal (Home) según el estado de autenticación del usuario.
class _AppRoot extends StatelessWidget {
  const _AppRoot();

  @override
  Widget build(BuildContext context) {
    final isAuthenticated = context.watch<AppProvider>().isAuthenticated;

    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 300),
      child: isAuthenticated
          ? const HomeScreen(key: ValueKey('home'))
          : const LoginScreen(key: ValueKey('login')),
    );
  }
}

/// Marca todos los widgets de la app para que se vuelvan a construir.
/// Se usa solo al cambiar entre modo claro y oscuro.
void _repintarTodo() {
  void marcar(Element elemento) {
    elemento.markNeedsBuild();
    elemento.visitChildren(marcar);
  }

  WidgetsBinding.instance.rootElement?.visitChildren(marcar);
}

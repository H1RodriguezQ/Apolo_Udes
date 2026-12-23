package com.example.apolo_udes

import android.app.KeyguardManager
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // Lo usa lib/data/services/bloqueo_tablet_service.dart.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "apolo/tablet")
            .setMethodCallHandler { llamada, respuesta ->
                when (llamada.method) {
                    "tieneBloqueo" -> {
                        val pantalla = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
                        respuesta.success(pantalla.isDeviceSecure)
                    }
                    "abrirAjustes" -> {
                        startActivity(Intent(DevicePolicyManager.ACTION_SET_NEW_PASSWORD))
                        respuesta.success(null)
                    }
                    else -> respuesta.notImplemented()
                }
            }
    }
}

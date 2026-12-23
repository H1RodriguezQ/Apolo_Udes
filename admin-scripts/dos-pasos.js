// ============================================================================
// Verificación en dos pasos de los administradores (app de códigos, gratis).
//
//   node dos-pasos.js
//       -> dice si está habilitada en Firebase y quién la tiene activa
//   node dos-pasos.js --habilitar
//       -> la habilita en Firebase (una sola vez). Antes hay que pulsar
//          "Actualizar" en Firebase Console > Authentication > Configuración
//          (Firebase Authentication con Identity Platform; sirve en el plan
//          gratis y no pide tarjeta)
//   node dos-pasos.js --quitar correo@udes.edu.co
//       -> para quien perdió el celular: entra con la contraseña y la vuelve
//          a activar en Ajustes
// ============================================================================
const { conectar, opcion, bandera, salirConError } = require("./comun");
const { getAuth } = require("firebase-admin/auth");

async function main() {
  const { db } = conectar();
  const auth = getAuth();

  if (bandera("habilitar")) {
    try {
      await auth.projectConfigManager().updateProjectConfig({
        multiFactorConfig: { providerConfigs: [{ state: "ENABLED", totpProviderConfig: { adjacentIntervals: 1 } }] },
      });
    } catch (e) {
      salirConError("Firebase no la habilitó: " + e.message + "\n    Revise que ya pulsó \"Actualizar\" en Authentication > Configuración.");
    }
    console.log("\n  [OK] Habilitada. Cada administrador la activa en la app: Ajustes > Verificación en dos pasos.\n");
    return;
  }

  const correo = opcion("quitar");
  if (correo) {
    const u = await auth.getUserByEmail(correo);
    await auth.updateUser(u.uid, { multiFactor: { enrolledFactors: null } });
    await db.doc("usuarios/" + u.uid).update({ dosPasos: false });
    await auth.revokeRefreshTokens(u.uid);
    console.log("\n  [OK] " + correo + " entra solo con la contraseña. Pídale que la active de nuevo.\n");
    return;
  }

  try {
    const c = await auth.projectConfigManager().getProjectConfig();
    const lista = (c.multiFactorConfig && c.multiFactorConfig.providerConfigs) || [];
    console.log("\n  En Firebase: " + (lista.some((p) => p.state === "ENABLED" && p.totpProviderConfig) ? "habilitada" : "SIN habilitar (use --habilitar)"));
  } catch (e) {
    console.log("\n  En Firebase: no se pudo consultar (" + e.message + ")");
  }
  const admins = (await db.collection("usuarios").where("rol", "==", "admin").get()).docs
    .filter((d) => (d.data().estado || "activo") === "activo");
  let faltan = 0;
  for (const d of admins) {
    let activa = false;
    try {
      const u = await auth.getUser(d.id);
      activa = Boolean(u.multiFactor && u.multiFactor.enrolledFactors.length) && d.data().dosPasos === true;
    } catch (e) { /* perfil sin cuenta */ }
    if (!activa) faltan++;
    console.log("  " + String(d.data().correo).padEnd(38) + (activa ? "activa" : "SIN ACTIVAR"));
  }
  console.log("\n  " + (faltan ? "Faltan " + faltan + " de " + admins.length + " administradores." : "[OK] Todos los administradores la tienen.") + "\n");
}

main().then(() => process.exit(0), (e) => salirConError("Error: " + e.message));

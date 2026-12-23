// ============================================================================
// Lista para imprimir, por si la tablet o el sistema fallan en la entrada.
// Trae a quienes pueden entrar, en orden alfabético, con una casilla para
// tachar. Solo lee la base. De la cédula salen los últimos 4 dígitos.
//
//   node lista-entrada.js     -> claves\respaldos\lista-entrada-....html
//
// Abrir el archivo en el navegador, imprimir una copia por entrada y
// destruirla al terminar: tiene datos personales.
// ============================================================================
const fs = require("fs");
const path = require("path");
const { CARPETA_RESPALDOS, conectar, entradaDe, salirConError } = require("./comun");

const texto = (t) => String(t || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function main() {
  const { db } = conectar();
  const invitados = (await db.collection("invitados").get()).docs.map((d) => d.data())
    .filter((i) => i.estado !== "anulado" && i.confirmacion !== "rechazado")
    .map((i) => [i.nombreInvitado, "··· " + String(i.documento || "").slice(-4), "Invitado de " + (i.graduandoNombre || ""), entradaDe(i.graduandoId || "")]);
  // Igual que en la app: un directivo entra solo si confirmó.
  const directivos = (await db.collection("directivos").get()).docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((d) => d.confirmacion === "confirmado")
    .map((d) => [d.nombre, "", d.cargo, entradaDe(d.id)]);
  const filas = [...invitados, ...directivos].sort((a, b) => String(a[0]).localeCompare(String(b[0]), "es"));

  const html = `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><title>Lista de entrada</title>
<style>body{font:12px Arial,sans-serif}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 6px;text-align:left}
th{background:#004899;color:#fff}td:first-child{width:22px}tr{break-inside:avoid}thead{display:table-header-group}</style>
<h1 style="color:#004899;font-size:18px">Ceremonia de grado UDES: lista de entrada</h1>
<p>${filas.length} personas. Tache a cada una cuando entre. Con esta lista cada persona entra solo por la entrada que dice su fila: así nadie entra dos veces. Destruya esta lista al terminar.</p>
<table><thead><tr><th></th><th>Nombre</th><th>Documento</th><th>Detalle</th><th>Entra por</th></tr></thead><tbody>
${filas.map((f) => "<tr><td></td>" + f.map((c) => "<td>" + texto(c) + "</td>").join("") + "</tr>").join("\n")}
</tbody></table></html>`;
  fs.mkdirSync(CARPETA_RESPALDOS, { recursive: true });
  const archivo = path.join(CARPETA_RESPALDOS, "lista-entrada-" + new Date().toISOString().slice(0, 10) + ".html");
  fs.writeFileSync(archivo, html, { mode: 0o600 });
  console.log("\n  [OK] " + filas.length + " personas en\n       " + archivo + "\n");
}

main().then(() => process.exit(0), (e) => salirConError("Error: " + e.message));

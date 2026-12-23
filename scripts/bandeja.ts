// Encargos de los agentes que esperan a que alguien los resuelva.
//   npm run bandeja                              → lista
//   npm run bandeja -- ver <clave>               → encargo completo
//   npm run bandeja -- entregar <clave> <archivo> → respuesta en JSON (o texto, si el encargo no pide forma)
import { readFileSync } from "node:fs";
import { bandeja, entregar } from "../server/claude.ts";
import { PUERTO } from "../server/config.ts";
const [orden, clave, archivo] = process.argv.slice(2);
if (!orden) for (const p of bandeja()) console.log(`${p.clave}\t${p.nombre}`);
else if (orden === "ver") { const p = bandeja().find((x) => x.clave === clave); if (!p) throw new Error("No está"); console.log(JSON.stringify(p, null, 1)); }
else if (orden === "entregar" && clave && archivo) {
  const bruto = readFileSync(archivo, "utf8"); const p = bandeja().find((x) => x.clave === clave);
  const hecho = entregar(clave, p?.esquema ? JSON.parse(bruto) : bruto);
  const r = await fetch(`http://127.0.0.1:${PUERTO}/api/trabajos/${hecho.trabajo}/repetir`, { method: "POST", headers: { "x-life-os": "1" } }).catch(() => null);
  console.log(r?.ok ? "Entregado; el trabajo sigue." : "Entregado. Abre la app y pulsa Repetir en ese trabajo.");
} else { console.error("Uso: npm run bandeja [-- ver <clave> | entregar <clave> <archivo>]"); process.exit(1); }

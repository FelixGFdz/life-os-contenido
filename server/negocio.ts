import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** Tu negocio, tal como lo cuentas en negocio.yaml. Es lo único que hay que rellenar para que la app hable de ti. */
export interface Negocio {
  nombre: string; persona: string; lugar: string; publico: string; tono: string; web: string; privacidad: string; responsable: string;
  fuentesOficiales: string; palabrasVetadas: string[]; garantia: string; carpetas: { contenido: string; forge: string; flick: string };
}
const PROPIO = resolve(process.env.LIFEOS_NEGOCIO || join(RAIZ, "negocio.yaml"));
export const configurado = existsSync(PROPIO);
const y = (parse(readFileSync(configurado ? PROPIO : join(RAIZ, "negocio.ejemplo.yaml"), "utf8")) ?? {}) as Record<string, any>;
const t = (k: string, defecto = "") => String(y[k] ?? "").trim() || defecto;
const ruta = (k: string, defecto: string) => { const v = String(y.carpetas?.[k] ?? "").trim(); return v ? resolve(v.replace(/^~(?=[\\/]|$)/, homedir())) : join(homedir(), defecto); };
export const N: Negocio = {
  nombre: t("nombre", "Tu negocio"), persona: t("persona", "Tu nombre"), lugar: t("lugar"), publico: t("publico", "pendiente de definir en negocio.yaml"), tono: t("tono", "Cercano, claro y concreto. De tú."),
  web: t("web"), privacidad: t("privacidad"), responsable: t("responsable", t("nombre")), fuentesOficiales: t("fuentesOficiales", "organismos públicos y boletines oficiales"),
  palabrasVetadas: (Array.isArray(y.palabrasVetadas) ? y.palabrasVetadas : []).map((x: unknown) => String(x).trim()).filter(Boolean), garantia: t("garantia"),
  carpetas: { contenido: ruta("contenido", "Life-OS-Contenido"), forge: ruta("forge", "forge-studio-pro"), flick: ruta("flick", "FlickFaceless") },
};
export const vetadasTexto = N.palabrasVetadas.length ? N.palabrasVetadas.map((x) => `«${x}»`).join(", ") : "";
/** Las palabras que no quieres en los primeros segundos. Un asterisco al final vale por cualquier terminación. */
export const vetada = (s: string) => N.palabrasVetadas.some((x) => new RegExp(`(?<![\\p{L}\\p{N}])${x.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "\\p{L}*")}(?![\\p{L}\\p{N}])`, "iu").test(s));
/** Rellena las marcas {{…}} de las fichas de agentes/. */
export function rellenar(texto: string) {
  const v: Record<string, string> = { ...Object.fromEntries(Object.entries(N).filter((e): e is [string, string] => typeof e[1] === "string")), vetadas: vetadasTexto ? `Palabras que no se usan en el gancho ni en los primeros segundos: ${vetadasTexto}.` : "Sin jerga en el gancho ni en los primeros segundos." };
  return texto.replace(/\{\{(\w+)\}\}/g, (_, k: string) => { if (v[k] === undefined) throw new Error(`Marca desconocida: {{${k}}}`); return v[k]!; });
}
/** Tu público, con todo el detalle que quieras, en publico.md. Si no existe, vale la línea de negocio.yaml. */
export const detallePublico = () => { const f = join(dirname(PROPIO), "publico.md"); return configurado && existsSync(f) ? readFileSync(f, "utf8").slice(0, 9000) : N.publico; };

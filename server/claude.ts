import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { R } from "./config.ts";
import { escribirAtomico } from "./boveda.ts";
import { Espera, cuandoAcabe, cuandoFalle, type Contexto } from "./trabajos.ts";

/** Hora de reinicio que da Claude («resets 2:10am», «resets 15:45»), o media hora si no la dice. */
export function horaReinicio(texto: string, base = new Date()): Date {
  const m = /resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(texto);
  const defecto = new Date(base.getTime() + 30 * 60_000);
  if (!m) return defecto;
  let h = Number(m[1]); const min = Number(m[2] ?? 0);
  if (m[3]?.toLowerCase() === "pm" && h < 12) h += 12;
  if (m[3]?.toLowerCase() === "am" && h === 12) h = 0;
  if (h > 23 || min > 59) return defecto;
  const d = new Date(base); d.setHours(h, min + 1, 0, 0);
  if (d <= base) d.setDate(d.getDate() + 1);
  return d;
}
export const esLimite = (s: string) => /(hit|reached) your .{0,24}limit|usage limit|session limit|limit .{0,12}resets/i.test(s);

export interface Encargo { sistema?: string; prompt: string; modelo?: string; esquema?: object; herramientas?: string[]; escribirEn?: string[]; leerEn?: string[]; cwd?: string; tope?: number }
const permiso = (d: string) => `Edit(//${d.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, l: string) => l.toLowerCase())}/**)`;

/* ── Bandeja ──
 * Cada petición tiene una clave (trabajo + contenido). Si ya hay respuesta, se usa: repetir un trabajo no vuelve a pagar pasos hechos.
 * Si Claude no puede trabajar solo (sesión caducada), el encargo queda en la bandeja y otra sesión de Claude Code puede resolverlo. */
const BANDEJA = join(R.datos, "bandeja");
export interface EnBandeja { clave: string; trabajo: string; nombre: string; creado: string; sistema: string; prompt: string; esquema?: object; escribirEn: string[]; leerEn: string[] }
const claveDe = (id: string, e: Encargo) => `${id}--${createHash("sha256").update(JSON.stringify([e.sistema, e.prompt, e.esquema])).digest("hex").slice(0, 12)}`;
const ultima = new Map<string, string>();
cuandoFalle((id) => { const k = ultima.get(id), f = join(BANDEJA, `${k}.respuesta.json`); if (k && existsSync(f)) renameSync(f, join(BANDEJA, `${k}.descartada.json`)); });
cuandoAcabe((t) => { ultima.delete(t.id); if (!existsSync(BANDEJA)) return; for (const f of readdirSync(BANDEJA)) if (f.startsWith(`${t.id}--`) && f.endsWith(".pedido.json")) rmSync(join(BANDEJA, f)); });
/** Borra el pedido y la respuesta de un trabajo con datos de personas. */
export const borrarRastro = (id: string) => { if (existsSync(BANDEJA)) for (const f of readdirSync(BANDEJA)) if (f.startsWith(`${id}--`)) rmSync(join(BANDEJA, f), { force: true }); };
export function bandeja(): EnBandeja[] {
  if (!existsSync(BANDEJA)) return [];
  return readdirSync(BANDEJA).filter((f) => f.endsWith(".pedido.json")).map((f) => JSON.parse(readFileSync(join(BANDEJA, f), "utf8")) as EnBandeja);
}
export function entregar(clave: string, respuesta: unknown): EnBandeja {
  if (!/^[a-z0-9._-]+$/i.test(clave)) throw new Error("Clave no válida");
  const f = join(BANDEJA, `${clave}.pedido.json`);
  if (!existsSync(f)) throw new Error("Ese encargo no está en la bandeja");
  const p = JSON.parse(readFileSync(f, "utf8")) as EnBandeja;
  if (p.esquema) comprobarForma(respuesta, p.esquema as Esquema);
  escribirAtomico(join(BANDEJA, `${clave}.respuesta.json`), JSON.stringify({ respuesta }));
  renameSync(f, join(BANDEJA, `${clave}.hecho.json`));
  return p;
}
interface Esquema { type?: string; properties?: Record<string, Esquema>; required?: string[]; items?: Esquema; enum?: unknown[]; minItems?: number; maxItems?: number; minimum?: number; maximum?: number }
/** Comprobación de la parte de JSON Schema que usan nuestros agentes. */
export function comprobarForma(v: unknown, s: Esquema, donde = "respuesta"): void {
  const mal = (m: string): never => { throw new Error(`${donde}: ${m}`); };
  if (s.enum && !s.enum.includes(v)) mal(`debe ser uno de ${s.enum.join(", ")}`);
  if (s.type === "object") {
    if (typeof v !== "object" || v === null || Array.isArray(v)) mal("debe ser un objeto");
    const o = v as Record<string, unknown>;
    for (const k of s.required ?? []) if (o[k] === undefined) mal(`falta «${k}»`);
    for (const [k, h] of Object.entries(s.properties ?? {})) if (o[k] !== undefined) comprobarForma(o[k], h, `${donde}.${k}`);
  } else if (s.type === "array") {
    if (!Array.isArray(v)) return mal("debe ser una lista");
    if (s.minItems !== undefined && v.length < s.minItems) mal(`necesita al menos ${s.minItems}`);
    if (s.maxItems !== undefined && v.length > s.maxItems) mal(`admite como mucho ${s.maxItems}`);
    if (s.items) v.forEach((x, i) => comprobarForma(x, s.items!, `${donde}[${i}]`));
  } else if (s.type === "number" || s.type === "integer") {
    if (typeof v !== "number" || !Number.isFinite(v) || (s.type === "integer" && !Number.isInteger(v))) return mal("debe ser un número");
    if (s.minimum !== undefined && v < s.minimum) mal(`mínimo ${s.minimum}`);
    if (s.maximum !== undefined && v > s.maximum) mal(`máximo ${s.maximum}`);
  } else if (s.type === "string") { if (typeof v !== "string") mal("debe ser texto"); }
  else if (s.type === "boolean") { if (typeof v !== "boolean") mal("debe ser sí o no"); }
}
export const sinSesion = (s: string) => /failed to authenticate|oauth session expired|not logged in|please run \/login|invalid api key/i.test(s);

/**
 * Lanza Claude Code sin pantalla. Nunca recibe la consola ni conectores: solo lee, busca o escribe donde se le dice.
 * Lo que publica, envía o gasta no está a su alcance.
 */
export async function pedirAClaude<T = string>(c: Contexto, e: Encargo): Promise<T> {
  const clave = claveDe(c.t.id, e); const guardada = join(BANDEJA, `${clave}.respuesta.json`);
  ultima.set(c.t.id, clave);
  if (existsSync(guardada)) { c.log("Uso la respuesta que ya estaba hecha"); return (JSON.parse(readFileSync(guardada, "utf8")) as { respuesta: T }).respuesta; }
  const recordar = (r: T) => { mkdirSync(BANDEJA, { recursive: true }); escribirAtomico(guardada, JSON.stringify({ respuesta: r })); rmSync(join(BANDEJA, `${clave}.pedido.json`), { force: true }); return r; };
  const alaBandeja = (): never => {
    mkdirSync(BANDEJA, { recursive: true });
    const p: EnBandeja = { clave, trabajo: c.t.id, nombre: c.t.nombre, creado: new Date().toISOString(), sistema: e.sistema ?? "", prompt: e.prompt, escribirEn: e.escribirEn ?? [], leerEn: e.leerEn ?? [], ...(e.esquema ? { esquema: e.esquema } : {}) };
    escribirAtomico(join(BANDEJA, `${clave}.pedido.json`), JSON.stringify(p, null, 1));
    throw new Espera("Falta entrar en Claude desde la terminal. El encargo está en la bandeja.", new Date(Date.now() + 10 * 60_000));
  };
  if (process.env.LIFEOS_BANDEJA === "1") alaBandeja(); // las pruebas responden ellas mismas
  const cwd = e.cwd ?? join(R.datos, "agentes"); mkdirSync(cwd, { recursive: true });
  const base = e.herramientas ?? ["Read", "Glob", "Grep"];
  const permitidas = [...base, ...(e.escribirEn ?? []).map(permiso)];
  const args = ["-p", "--output-format", "json", "--strict-mcp-config", "--permission-mode", "dontAsk", "--model", e.modelo ?? "sonnet", "--no-session-persistence",
    "--tools", [...base.map((x) => x.replace(/\(.*/, "")), ...(e.escribirEn?.length ? ["Write", "Edit"] : [])].join(","),
    "--allowedTools", ...permitidas, "--disallowedTools", "Read(//**/.env)", "Read(//**/.env.*)", "Read(//**/*.key)", "Read(//**/*.pem)", "Read(//**/.credentials.json)"];
  const extra = [...(e.leerEn ?? []), ...(e.escribirEn ?? [])];
  if (extra.length) args.push("--add-dir", ...extra);
  if (e.sistema) args.push("--append-system-prompt", e.sistema);
  if (e.esquema) args.push("--json-schema", JSON.stringify(e.esquema));
  let salida = "";
  try { salida = (await c.ejecutar(R.claudeExe, args, { cwd, entrada: e.prompt, callado: true, tope: e.tope ?? 25 * 60_000 })).salida; }
  catch (err) { salida = (err as { salida?: string }).salida ?? ""; if (!salida) throw err; }
  const linea = salida.split("\n").findLast((l) => l.trim().startsWith("{") && l.includes('"type":"result"'));
  if (!linea) { if (esLimite(salida)) throw new Espera("Se ha agotado el uso de Claude", horaReinicio(salida)); throw new Error(`Claude no ha devuelto un resultado: ${salida.slice(-300)}`); }
  const r = JSON.parse(linea) as { is_error?: boolean; subtype?: string; result?: string; structured_output?: T; num_turns?: number; duration_ms?: number };
  const texto = r.result ?? "";
  if (r.is_error || r.subtype !== "success") {
    if (sinSesion(texto)) alaBandeja();
    if (esLimite(texto) || esLimite(salida)) throw new Espera("Se ha agotado el uso de Claude", horaReinicio(texto || salida));
    throw new Error(`Claude ha fallado: ${(texto || r.subtype || "sin detalle").slice(0, 300)}`);
  }
  c.log(`Claude: ${r.num_turns ?? "?"} pasos, ${Math.round((r.duration_ms ?? 0) / 1000)} s`);
  if (e.esquema) { if (r.structured_output === undefined) throw new Error("Claude no ha devuelto los datos con la forma pedida"); return recordar(r.structured_output); }
  return recordar(texto as T);
}

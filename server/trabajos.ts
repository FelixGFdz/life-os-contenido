import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { EstadoTrabajo, Trabajo } from "../compartido/tipos.ts";
import { R, entorno } from "./config.ts";
import { Malo, NoEsta, comprobarId, escribirAtomico, nuevoId } from "./boveda.ts";
import { ahora } from "./fechas.ts";

/** Se agotó el uso de Claude: el trabajo no ha fallado, espera y se reintenta solo. */
export class Espera extends Error { constructor(motivo: string, public hasta: Date) { super(motivo); } }
class Cancelado extends Error {}

export interface Opciones { cwd?: string; env?: Record<string, string>; entrada?: string; tope?: number; callado?: boolean; admite?: number[] }
export interface Contexto {
  t: Trabajo;
  log: (s: string) => void;
  ejecutar: (cmd: string, args: string[], o?: Opciones) => Promise<{ codigo: number; salida: string }>;
  apuntar: (cambios: Partial<Trabajo>) => void;
}
export type Ejecutor = (c: Contexto) => Promise<string[]>;

const DIR = join(R.datos, "trabajos");
const todos = new Map<string, Trabajo>();
const ejecutores = new Map<string, Ejecutor>();
const hijos = new Map<string, Set<ChildProcess>>();
const alAcabar: ((t: Trabajo) => void)[] = [];
/** Lo pesado, de uno en uno. Los agentes, de dos en dos: así el revisor no espera a que acabe un guion largo de otra pieza. */
const carriles = (t: Trabajo) => (t.tipo === "agente" ? ["agentes-1", "agentes-2"] : ["pesado"]);
const carril = (t: Trabajo) => carriles(t).find((c) => !ocupado.has(c));
const ocupado = new Map<string, string>();
const alFallar: ((id: string) => void)[] = [];
/** Un fallo descarta la última respuesta de Claude: al repetir se le vuelve a preguntar. */
export const cuandoFalle = (f: (id: string) => void) => alFallar.push(f);
export const cuandoAcabe = (f: (t: Trabajo) => void) => alAcabar.push(f);
export const registrar = (clave: string, f: Ejecutor) => ejecutores.set(clave, f);

const fichero = (id: string) => join(DIR, `${comprobarId(id)}.json`);
const registro = (id: string) => join(DIR, `${comprobarId(id)}.log`);
function salvar(t: Trabajo) { todos.set(t.id, t); mkdirSync(DIR, { recursive: true }); escribirAtomico(fichero(t.id), JSON.stringify(t, null, 1)); }

export const trabajos = () => [...todos.values()].sort((a, b) => b.creado.localeCompare(a.creado));
export function trabajo(id: string) { const t = todos.get(id); if (!t) throw new NoEsta("Ese trabajo no existe"); return t; }

/** Final del registro; los de render pueden ser largos y no hace falta leerlos enteros. */
export function leerRegistro(id: string, max = 60_000) {
  const f = registro(id); if (!existsSync(f)) return "";
  const d = openSync(f, "r");
  try { const n = fstatSync(d).size, k = Math.min(n, max), b = Buffer.alloc(k); readSync(d, b, 0, k, n - k); return b.toString("utf8"); } finally { closeSync(d); }
}
const SECRETO = /\b(sk[-_][A-Za-z0-9_-]{16,}|sk-ant-[A-Za-z0-9_-]+|AIza[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_.-]+)\b|((?:api[_-]?key|token|authorization|x-api-key)["']?\s*[:=]\s*["']?(?:Bearer\s+)?)[A-Za-z0-9._-]{12,}/gi;
export const taparClaves = (s: string) => s.replace(SECRETO, (_m, a, b) => (a ? "[clave oculta]" : `${b}[clave oculta]`));
// eslint-disable-next-line no-control-regex
const limpiar = (s: string) => taparClaves(s.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r(?!\n)/g, "\n"));

/** Cambia datos de un trabajo que no está en marcha. */
export function reescribirDatos(id: string, d: Record<string, unknown>) { const t = trabajo(id); salvar({ ...t, datos: { ...t.datos, ...d } }); }
export type Pedido = Pick<Trabajo, "tipo" | "nombre"> & Partial<Trabajo> & { ejecutor: string };
export function encolar(p: Pedido): Trabajo {
  const { ejecutor, ...resto } = p;
  if (!ejecutores.has(ejecutor)) throw new Malo(`No sé hacer «${ejecutor}»`);
  if (p.dePago && !p.confirmado) throw new Malo("Este trabajo puede gastar dinero o créditos. Falta tu confirmación.");
  const t: Trabajo = {
    creado: ahora(), empezado: "", terminado: "", carpeta: "", salidas: [], error: "", coste: "0 €", dePago: false, confirmado: false, pieza: "",
    motivoEspera: "", reintentarA: "", ...resto, estado: "en cola", id: nuevoId(p.nombre), datos: { ...(p.datos ?? {}), ejecutor },
  };
  salvar(t); setImmediate(avanzar); return t;
}

function matar(h: ChildProcess) {
  if (!h.pid || h.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(h.pid), "/T", "/F"], { windowsHide: true }); // solo el árbol que abrió este trabajo
  else h.kill("SIGKILL");
}
const avisar = (t: Trabajo) => { for (const f of alAcabar) { try { f(t); } catch (e) { console.error("al acabar", t.id, e); } } };
export function cancelar(id: string) {
  const t = trabajo(id);
  if (!["en cola", "en marcha", "en espera"].includes(t.estado)) throw new Malo("Ese trabajo ya no está en marcha");
  const marcha = t.estado === "en marcha";
  salvar({ ...t, estado: "cancelado", terminado: ahora() });
  if (marcha) for (const h of hijos.get(id) ?? []) matar(h);
  else avisar(trabajo(id));
  return trabajo(id);
}
export function reintentar(id: string, confirmo = false) {
  const t = trabajo(id);
  if (t.dePago && t.estado !== "en espera" && !confirmo) throw new Malo(`Repetirlo puede volver a gastar (${t.coste}). Falta tu confirmación.`);
  if (!["fallido", "cancelado", "en espera"].includes(t.estado)) throw new Malo("Solo se repite lo que falló, se canceló o está en espera");
  if ([...ocupado.values()].includes(id)) throw new Malo("Todavía se está cerrando. Prueba en unos segundos.");
  salvar({ ...t, estado: "en cola", error: "", terminado: "", motivoEspera: "", reintentarA: "" }); setImmediate(avanzar); return trabajo(id);
}

function contexto(id: string): Contexto {
  const f = registro(id);
  const log = (s: string) => appendFileSync(f, limpiar(s).replace(/\s*$/, "\n"));
  return {
    get t() { return trabajo(id); }, log,
    apuntar: (c) => salvar({ ...trabajo(id), ...c }),
    ejecutar: (cmd, args, o = {}) => new Promise((ok, mal) => {
      if (trabajo(id).estado === "cancelado") return mal(new Cancelado());
      const h = spawn(cmd, args, { cwd: o.cwd, env: entorno(o.env), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
      const mios = hijos.get(id) ?? new Set(); mios.add(h); hijos.set(id, mios);
      const trozos: string[] = []; let n = 0; let caduco = false;
      const toma = (c: string) => { if (!o.callado) appendFileSync(f, limpiar(c)); trozos.push(c); n += c.length; while (n > 4_000_000 && trozos.length > 1) n -= trozos.shift()!.length; };
      h.stdout.setEncoding("utf8").on("data", toma); h.stderr.setEncoding("utf8").on("data", toma);
      h.stdin.on("error", () => {}); h.stdin.end(o.entrada ?? "");
      const reloj = setTimeout(() => { caduco = true; matar(h); }, o.tope ?? 45 * 60_000);
      h.on("error", (e) => { clearTimeout(reloj); mios.delete(h); mal(new Error(`No se pudo abrir ${cmd}: ${e.message}`)); });
      h.on("close", (c) => {
        clearTimeout(reloj); mios.delete(h);
        if (trabajo(id).estado === "cancelado") return mal(new Cancelado());
        if (caduco) return mal(new Error("Ha tardado demasiado y se ha parado"));
        const codigo = c ?? 1, salida = trozos.join("");
        if (codigo !== 0 && !(o.admite ?? []).includes(codigo)) return mal(Object.assign(new Error(resumenError(salida) || `Terminó con error ${codigo}`), { salida }));
        ok({ codigo, salida });
      });
    }),
  };
}
/** La línea que explica el fallo, no la traza entera. */
export function resumenError(s: string) {
  const l = limpiar(s).split("\n").map((x) => x.trim()).filter(Boolean);
  const util = l.filter((x) => /error|falta|not found|no encontrad|inválid|invalid|cannot|failed|falló/i.test(x) && !/^at /.test(x));
  if (/Check failed$/.test(util.at(-1) ?? "")) return `Forge no da por bueno el montaje. ${(l.filter((x) => x.startsWith("✗")).at(-1) ?? "").replace(/^✗\s*/, "")}`.trim().slice(0, 400);
  return (util.at(-1) ?? l.at(-1) ?? "").slice(0, 400);
}

async function correr(t0: Trabajo, c: string) {
  const id = t0.id; ocupado.set(c, id);
  const acabar = (estado: EstadoTrabajo, extra: Partial<Trabajo> = {}) => { if (trabajo(id).estado !== "cancelado") salvar({ ...trabajo(id), ...extra, estado, terminado: estado === "en espera" ? "" : ahora() }); };
  salvar({ ...t0, estado: "en marcha", empezado: ahora(), error: "" });
  const ctx = contexto(id);
  try {
    ctx.log(`\n── ${t0.nombre} · ${ahora()} ──`);
    const salidas = await ejecutores.get(String(t0.datos.ejecutor))!(ctx);
    acabar("terminado", { salidas });
  } catch (e) {
    if (e instanceof Espera) { ctx.log(`En espera: ${e.message}`); acabar("en espera", { motivoEspera: e.message, reintentarA: e.hasta.toISOString() }); }
    else if (!(e instanceof Cancelado)) { ctx.log(`FALLO: ${(e as Error).message}`); for (const f of alFallar) f(id); acabar("fallido", { error: e instanceof TypeError ? "La respuesta ha llegado a medias o con otra forma. Repítelo." : taparClaves((e as Error).message) }); }
  } finally {
    hijos.delete(id); ocupado.delete(c);
    const t = trabajo(id);
    if (t.estado !== "en espera") avisar(t);
    setImmediate(avanzar);
  }
}
function avanzar() {
  const cola = [...todos.values()].filter((t) => t.estado === "en cola").sort((a, b) => a.creado.localeCompare(b.creado));
  for (const t of cola) { const c = carril(t); if (c) void correr(t, c); }
}
function despertar() {
  const ya = Date.now(); let n = 0;
  for (const t of todos.values()) if (t.estado === "en espera" && t.reintentarA && Date.parse(t.reintentarA) <= ya) { salvar({ ...t, estado: "en cola", motivoEspera: "", reintentarA: "" }); n++; }
  if (n) avanzar();
}

export function arrancarCola() {
  mkdirSync(DIR, { recursive: true }); const cortados: Trabajo[] = [];
  for (const f of readdirSync(DIR)) if (f.endsWith(".json")) {
    try {
      const t = JSON.parse(readFileSync(join(DIR, f), "utf8")) as Trabajo;
      // Lo que quedó a medias al cerrar la app se puede repetir: los pasos hechos no se repiten.
      if (t.estado === "en marcha") { t.estado = "fallido"; t.error = "La app se cerró mientras trabajaba. Pulsa Repetir para seguir."; t.terminado = ahora(); escribirAtomico(join(DIR, f), JSON.stringify(t, null, 1)); cortados.push(t); }
      todos.set(t.id, t);
    } catch { /* un archivo roto no impide arrancar */ }
  }
  for (const t of cortados) avisar(t); // sus piezas y grabaciones también se enteran
  setInterval(despertar, 30_000).unref(); avanzar();
}
export function pararTodo() { for (const s of hijos.values()) for (const h of s) matar(h); }
export const carpetaDe = (f: string) => dirname(f);

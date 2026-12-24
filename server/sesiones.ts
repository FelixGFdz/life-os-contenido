import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { uptime } from "node:os";
import type { Sesion } from "../compartido/tipos.ts";
import { R } from "./config.ts";

const vivo = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };
const propia = (c: string) => [R.datos, R.proyectos].some((d) => c.replaceAll("\\", "/").toLowerCase().startsWith(d.replaceAll("\\", "/").toLowerCase()));
/** Lee solo la ficha de cada sesión (nombre, carpeta y estado). Nunca lo que se habla dentro. */
export function sesionesClaude(dir = join(R.claude, "sessions")): Sesion[] {
  if (!existsSync(dir)) return []; const out: Sesion[] = [], arranque = Date.now() - uptime() * 1000;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".json")) continue;
    try {
      const s = JSON.parse(readFileSync(join(dir, f), "utf8")) as { pid: number; sessionId: string; cwd: string; name?: string; status?: string; waitingFor?: string; statusUpdatedAt?: number; startedAt?: number; kind?: string };
      if ((s.kind && s.kind !== "interactive") || propia(s.cwd ?? "")) continue; // los agentes de la app no son sesiones de la persona
      if (!s.pid || !vivo(s.pid) || (s.startedAt ?? 0) < arranque - 60_000) continue; // un número de proceso reutilizado no resucita una sesión vieja
      const cuando = s.statusUpdatedAt ?? s.startedAt ?? 0, estado: Sesion["estado"] = s.status === "waiting" ? "te espera" : s.status === "busy" ? "trabajando" : s.status === "idle" ? "lista" : "sin señal";
      out.push({ id: s.sessionId, herramienta: "Claude", nombre: s.name || (s.cwd ?? "").split(/[\\/]/).at(-1) || "Sin nombre", carpeta: s.cwd ?? "", estado, desde: cuando ? new Date(cuando).toISOString() : "", motivo: estado === "te espera" ? String(s.waitingFor ?? "Espera tu respuesta") : estado === "lista" ? "Ha terminado su turno" : "" });
    } catch { /* ficha a medio escribir */ }
  }
  return out;
}
/** Qué fue lo último que pasó, sin leer lo que se dice. */
export function ultimoCodex(cola: string): "te espera" | "lista" | "trabajando" | "" {
  const m = [...cola.matchAll(/"type":"(task_started|task_complete|turn_aborted|[a-z_]*approval_request|request_user_input)"/g)].at(-1)?.[1];
  return !m ? "" : /approval|user_input/.test(m) ? "te espera" : m === "task_started" ? "trabajando" : "lista";
}
function colaDe(f: string) { const d = openSync(f, "r"); try { const n = fstatSync(d).size, k = Math.min(n, 256_000), b = Buffer.alloc(k); readSync(d, b, 0, k, n - k); return b.toString("utf8"); } finally { closeSync(d); } }
function primeraLinea(f: string) { const d = openSync(f, "r"); try { const b = Buffer.alloc(16_384), n = readSync(d, b, 0, b.length, 0); return b.toString("utf8", 0, n); } finally { closeSync(d); } }
export function sesionesCodex(dir = join(R.codex, "sessions"), dias = 7): Sesion[] {
  if (!existsSync(dir)) return []; const out: Sesion[] = [], corte = Date.now() - dias * 864e5;
  for (let i = 0; i <= dias; i++) {
    const d = new Date(Date.now() - i * 864e5), sub = join(dir, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0"));
    if (!existsSync(sub)) continue;
    for (const f of readdirSync(sub)) {
      if (!f.endsWith(".jsonl")) continue; const p = join(sub, f), m = statSync(p).mtimeMs; if (m < corte) continue;
      const cwd = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(primeraLinea(p))?.[1]; const carpeta = cwd ? (JSON.parse(`"${cwd}"`) as string) : "";
      const edad = Date.now() - m, u = edad < 864e5 ? ultimoCodex(colaDe(p)) : "", estado: Sesion["estado"] = u === "te espera" ? u : edad < 120_000 && u !== "lista" ? "trabajando" : u === "lista" ? "lista" : "terminada";
      out.push({ id: f.replace(/\.jsonl$/, ""), herramienta: "Codex", nombre: carpeta.split(/[\\/]/).at(-1) || "Sesión de Codex", carpeta, estado, desde: new Date(m).toISOString(), motivo: estado === "te espera" ? "Pide permiso o una respuesta" : estado === "lista" ? "Ha terminado su turno" : "" });
    }
  }
  return out.sort((a, b) => b.desde.localeCompare(a.desde)).slice(0, 25);
}
const peso = { "te espera": 0, trabajando: 1, lista: 2, "sin señal": 3, terminada: 4 } as const;
let leido: { cuando: number; d: Sesion[] } | null = null;
/** Se leen cada cinco segundos como mucho: Hoy se refresca a menudo y no hace falta más. */
export const sesiones = () => { if (!leido || Date.now() - leido.cuando > 5000) leido = { cuando: Date.now(), d: [...sesionesClaude(), ...sesionesCodex()].sort((a, b) => peso[a.estado] - peso[b.estado] || b.desde.localeCompare(a.desde)) }; return leido.d; };

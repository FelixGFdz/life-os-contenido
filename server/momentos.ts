import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import type { Grabacion, Momento } from "../compartido/tipos.ts";
import { R } from "./config.ts";
import { Malo, guardar, leer, listar, nuevoId } from "./boveda.ts";
import { encolar, registrar } from "./trabajos.ts";
import { rutaPermitida } from "./http.ts";
import { ahora } from "./fechas.ts";

export const grabaciones = () => listar<Grabacion>("grabaciones").sort((a, b) => b.creada.localeCompare(a.creada));
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const guardarGrabacion = (g: Grabacion) => guardar("grabaciones", g, `# ${g.nombre}\n\n${g.momentos.map((m) => `- **${mmss(m.inicio)}-${mmss(m.fin)}** (${m.total}) ${m.frase}`).join("\n") || "Sin momentos todavía."}`);
interface Palabra { word: string; start: number; end: number }
export interface Frase { ini: number; fin: number; texto: string }

/** Agrupa las palabras en frases: por punto, por pausa o a los 14 segundos. */
export function enFrases(pal: Palabra[]): Frase[] {
  const out: Frase[] = []; let a: Palabra[] = [];
  const cierra = () => { if (a.length) out.push({ ini: a[0]!.start, fin: a.at(-1)!.end, texto: a.map((p) => p.word.trim()).join(" ") }); a = []; };
  for (const p of pal) {
    if (a.length && (p.start - a.at(-1)!.end > 0.9 || p.end - a[0]!.start > 14)) cierra();
    a.push(p); if (/[.?!…]$/.test(p.word.trim())) cierra();
  }
  cierra(); return out;
}
export function frasesDe(g: Grabacion): Frase[] {
  if (!g.transcripcion || !existsSync(g.transcripcion)) return [];
  const j = JSON.parse(readFileSync(g.transcripcion, "utf8")) as { segments?: { words?: Palabra[] }[] };
  return enFrases((j.segments ?? []).flatMap((s) => s.words ?? []).filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end)));
}

export function anadirGrabacion(archivo: string, nombre: string, modelo = "large-v3"): Grabacion {
  const f = rutaPermitida(archivo); if (!/\.(mp4|mov|mkv|webm|mp3|wav|m4a|ogg)$/i.test(f)) throw new Malo("Tiene que ser un vídeo o un audio");
  if (!["large-v3", "small", "tiny"].includes(modelo)) throw new Malo("Modelo de transcripción no válido");
  const g: Grabacion = { id: nuevoId(nombre || basename(f, extname(f))), nombre: nombre || basename(f), archivo: f, creada: ahora(), duracion: 0, estado: "transcribiendo", transcripcion: "", momentos: [], trabajo: "", error: "" };
  guardarGrabacion(g);
  const t = encolar({ tipo: "transcripcion", nombre: `Transcribir ${g.nombre}`, ejecutor: "transcribir", datos: { grabacion: g.id, modelo } });
  return guardarGrabacion({ ...g, trabajo: t.id });
}
registrar("transcribir", async (c) => {
  const id = String(c.t.datos.grabacion), g = leer<Grabacion>("grabaciones", id), dir = join(R.datos, "transcripciones"), wav = join(dir, `${id}.wav`);
  const { salida } = await c.ejecutar("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", g.archivo], { callado: true });
  await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-i", g.archivo, "-vn", "-ac", "1", "-ar", "16000", wav]);
  await c.ejecutar(join(R.forge, ".venv", "Scripts", "whisper-ctranslate2.exe"), [wav, "--model", String(c.t.datos.modelo), "--device", "cpu", "--language", "es", "--condition_on_previous_text", "False", "--word_timestamps", "True", "--output_format", "json", "--output_dir", dir], { tope: 4 * 3600_000 });
  const j = join(dir, `${id}.json`); if (!existsSync(j)) throw new Error("No ha salido la transcripción");
  const lista = { ...leer<Grabacion>("grabaciones", id), duracion: Number(salida.trim()) || 0, transcripcion: j, estado: "transcrita" as const, error: "" };
  const fr = frasesDe(lista); if (!fr.length) throw new Error("No se oye a nadie hablar en esta grabación");
  writeFileSync(join(dir, `${id}.txt`), fr.map((f) => `[${mmss(f.ini)}] ${f.texto}`).join("\n")); guardarGrabacion(lista); return [j];
});
export function grabacionFallida(id: string, error: string) { guardarGrabacion({ ...leer<Grabacion>("grabaciones", id), estado: "fallida", error }); }

/** El agente propone frases; los tiempos los pone la app, para que un clip no empiece a media palabra. */
export function encajar(fr: Frase[], crudos: { desde: number; hasta: number; resumen: string; problema: string; gancho: number; utilidad: number; tension: number }[], minimo = 18, maximo = 60): Momento[] {
  const out: Momento[] = [];
  for (const m of crudos) {
    let a = Math.max(0, m.desde), b = Math.min(fr.length - 1, m.hasta); if (!(a <= b) || !fr[a]) continue;
    while (fr[b]!.fin - fr[a]!.ini < minimo && b < fr.length - 1) b++;
    while (fr[b]!.fin - fr[a]!.ini > maximo && b > a) b--;
    const ini = fr[a]!.ini, fin = fr[b]!.fin; if (out.some((x) => Math.min(x.fin, fin) - Math.max(x.inicio, ini) > (fin - ini) * 0.5)) continue;
    out.push({ inicio: Math.max(0, Number((ini - 0.15).toFixed(2))), fin: Number((fin + 0.25).toFixed(2)), frase: fr[a]!.texto, resumen: m.resumen, problema: m.problema, gancho: m.gancho, utilidad: m.utilidad, tension: m.tension, total: Math.round((m.gancho * 4 + m.utilidad * 3 + m.tension * 3)), elegido: false });
  }
  return out.sort((x, y) => y.total - x.total);
}
/** Un momento se guarda por sus segundos, no por su puesto en la lista: buscar otra vez no cambia el clip elegido. */
export const claveMomento = (g: string, m: Pick<Momento, "inicio" | "fin">) => `${g}#${m.inicio}-${m.fin}`;
export function deClave(k: string) { const x = /^(.+)#([\d.]+)-([\d.]+)$/.exec(k); if (!x || !(Number(x[3]) > Number(x[2]))) throw new Malo("Ese momento no vale"); return { grabacion: x[1]!, inicio: Number(x[2]), fin: Number(x[3]) }; }

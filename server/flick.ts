import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join, sep } from "node:path";
import { N, R } from "./config.ts";
import { vetadasTexto } from "./negocio.ts";
import { Malo, slug } from "./boveda.ts";
import { encolar, registrar, type Contexto } from "./trabajos.ts";
import { pedirAClaude } from "./claude.ts";
import { rutaPermitida } from "./http.ts";
import { enTexto, guionDe, portadaDe } from "./forge.ts";
import type { Frase } from "../compartido/guion.ts";
import { dia } from "./fechas.ts";

const PY = () => join(R.flick, "env", "Scripts", "python.exe"), APP = () => join(R.flick, "app", "flick.py");
export interface EstiloFlick { num: number; id: string; nombre: string; descripcion: string; etiquetas: string[]; grafica: boolean; formatos: string[]; ritmo: number }
let memoria: EstiloFlick[] | null = null;
/** Catálogo leído de las fichas de Flick, sin abrirlo. */
export function catalogo(): EstiloFlick[] {
  if (memoria?.length) return memoria; const d = join(R.flick, "app", "styles"); if (!existsSync(d)) return [];
  const out: EstiloFlick[] = [];
  for (const id of readdirSync(d)) {
    const f = join(d, id, "style.json"); if (!existsSync(f)) continue;
    try {
      const j = JSON.parse(readFileSync(f, "utf8")) as Record<string, any>; const es = (x: any): string => typeof x === "string" ? x : String(x?.es ?? x?.en ?? "");
      out.push({ num: Number(j.numero ?? 0), id, nombre: es(j.nombre) || id, descripcion: es(j.descripcion), etiquetas: [String(j.categoria ?? ""), ...(j.etiquetas ?? []).map(String)].filter((x, i, l) => x && l.indexOf(x) === i), grafica: j.usa_grafica === true, formatos: (j.formatos ?? ["9:16"]).map(String), ritmo: Number(j.segundos_de_trabajo_por_segundo ?? 0) });
    } catch { /* ficha ilegible */ }
  }
  return (memoria = out.sort((a, b) => a.num - b.num));
}
const flick = async (c: Contexto, reels: string, args: string[], admite?: number[]) => {
  const r = await c.ejecutar(PY(), [APP(), ...args], { cwd: join(R.flick, "app"), env: { FLICK_HOME: R.flick, FLICK_REELS: reels, FLICK_MEM_MIN_GB: process.env.FLICK_MEM_MIN_GB ?? "3" }, tope: 60 * 60_000, ...(admite ? { admite } : {}) });
  const no = /No se puede crear:\s*(.+)/.exec(r.salida)?.[1];
  if (no) throw new Malo(/licencia/i.test(no) ? `Flick pide refrescar tu licencia. Pasos en Conexiones. (${no.trim().slice(0, 160)})` : `Flick no puede: ${no.trim().slice(0, 240)}`);
  return r;
};

function buscar(dir: string, exp: RegExp, prof = 4): string[] {
  if (prof < 0 || !existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? buscar(join(dir, e.name), exp, prof - 1) : exp.test(e.name) ? [join(dir, e.name)] : []);
}
/** El registro repite la misma queja en cada fotograma: se queda una de cada, con su primer y último segundo. */
export function resumirRegistro(t: string) {
  const m = new Map<string, { a: string; b: string; n: number }>(), out: string[] = [];
  for (const l of t.split(/\r?\n/)) { const x = /^\s*([\d.]+) s · (.+)$/.exec(l); if (!x) { if (l.trim() && !/Warning|WeightNorm|super\(\)/.test(l)) out.push(l.trimEnd()); continue; } const y = m.get(x[2]!); if (y) { y.b = x[1]!; y.n++; } else m.set(x[2]!, { a: x[1]!, b: x[1]!, n: 1 }); }
  return [...out.slice(-25), ...[...m].map(([q, y]) => `${q}: de ${y.a} a ${y.b} s (${y.n} fotogramas)`)].join("\n").slice(-5000);
}
registrar("flick", async (c) => {
  const e = catalogo().find((x) => x.num === Number(c.t.datos.estilo)); if (!e) throw new Malo("Ese estilo no existe"); const d = c.t.carpeta, tema = String(c.t.datos.tema);
  if (!existsSync(PY())) throw new Malo(`No encuentro Flick en ${R.flick}. Vuelve a instalarlo o elige otro método.`);
  const guion = join(d, "guion.json"), hecho = guionDe(c.t);
  if (!existsSync(guion)) {
    if (!buscar(d, /^guion-borrador\.json$/).length) await flick(c, d, ["crear", String(e.num), "--tema", tema, "--nombre", "reel"], [1, 2, 3]);
    const bor = buscar(d, /^guion-borrador\.json$/)[0]; if (!bor) throw new Error("Flick no ha dejado el borrador del guion");
    await pedirAClaude(c, { modelo: "opus", cwd: d, escribirEn: [d], leerEn: [join(R.flick, "app")], tope: 25 * 60_000, prompt: `Completa un guion para el estilo ${e.num} de Flick Faceless («${e.nombre}»).\nBorrador que enseña la forma exacta: ${bor}\nFicha del estilo: ${join(R.flick, "app", "styles", e.id)} (lee style.json y make_reel.py para saber qué campos valida y qué valores admite).\n\nTEMA: ${tema}\n${hecho ? `GUION YA APROBADO POR ${N.persona}. Lo que se dice sale de aquí, palabra por palabra y en este orden: reparte estas frases entre las frases que admite el estilo (puedes unir o partir), sin reescribirlas ni añadir otras. Si el estilo tiene menos huecos, une; si pide más, parte por las pausas. Rótulos, palabras clave y dibujos los adaptas tú a lo que indica PANTALLA e IMAGEN.\n${enTexto(hecho)}\n` : ""}${c.t.datos.nota ? `Notas: ${c.t.datos.nota}\n` : ""}\nEscribe ${guion}. Conserva todos los campos y su tipo; cambia textos, palabras clave y rótulos. Idioma "e" y voz "em_alex". Todo en español de España, también los rótulos. Cada palabra de «en» o «clave» tiene que aparecer tal cual en su frase. Público: ${N.publico}. Sin cifras inventadas ni promesas,${vetadasTexto ? ` y sin decir ${vetadasTexto} al principio` : ""}. Cierra con una petición sencilla.` });
  }
  JSON.parse(readFileSync(guion, "utf8"));
  let final: string | undefined;
  for (let i = 0; i < 3 && !final; i++) { // si su control rechaza el montaje, se corrige el guion y se repite
    const n = `toma${i + 1}`, r = await flick(c, d, ["crear", String(e.num), "--guion", guion, "--nombre", n], [1, 2, 3]);
    const v = buscar(d, /\.mp4$/i).filter((f) => f.includes(`${sep}${n}${sep}`) && statSync(f).size > 200_000).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    final = v.find((f) => /final|reel/i.test(basename(f))) ?? v[0];
    if (final) break;
    const reg = buscar(d, /^registro\.txt$/).find((f) => f.includes(`${sep}${n}${sep}`)), queja = resumirRegistro(reg ? readFileSync(reg, "utf8") : r.salida);
    if (i === 2) throw new Error(`Flick no ha terminado el vídeo: ${queja.split("\n").at(-1)?.slice(0, 200)}`);
    c.log(`Flick lo ha rechazado; arreglo ${i + 1} de 2`);
    await pedirAClaude(c, { modelo: "opus", cwd: d, escribirEn: [d], leerEn: [join(R.flick, "app")], tope: 25 * 60_000, prompt: `Flick ha rechazado el guion ${guion} (toma ${i + 1}). Corrígelo en ese mismo archivo para que pase su control. Mira ${join(R.flick, "app", "styles", e.id, "make_reel.py")} para entender qué mide${hecho ? ". Lo que se dice está aprobado: no lo cambies, arregla lo demás" : ""}, y el guion de ejemplo del estilo para ver qué combinaciones caben. Cambia lo mínimo: duración, ${hecho ? "rótulo" : "texto"} o palabra de entrada de lo que choca, o quita el elemento que sobra. No toques el estilo.\n\nLo que ha dicho:\n${queja}` });
  }
  if (!final) throw new Error("Flick no ha terminado el vídeo");
  // El Ojo y el Oído se vuelven a pasar aquí: lo que manda es su informe, no la frase del final.
  const inf = join(d, "revision.json");
  const rv = await flick(c, d, ["revisar", final, "--estilo", String(e.num), "--sin-informe", "--json"], [1, 2, 3]);
  writeFileSync(inf, JSON.stringify({ pasa: rv.codigo === 0, codigo: rv.codigo, salida: rv.salida.slice(-6000) }, null, 1));
  if (rv.codigo !== 0) c.log("El Ojo o el Oído piden mirarlo a mano antes de usarlo.");
  const po = await portadaDe(c, final); return [final, ...(po ? [po] : []), inf];
});
export const hayReelsFlick = () => existsSync(PY()) && existsSync(APP());
export function fabricar(d: { estilo: number | string; tema: string; grafica?: boolean; nota?: string; pieza?: string; frases?: Frase[] }) {
  const e = catalogo().find((x) => x.num === Number(d.estilo)); if (!e) throw new Malo("Ese estilo no existe");
  if (e.grafica && d.grafica !== true) throw new Malo("Ese estilo usa la tarjeta gráfica. Marca «Tengo tarjeta gráfica» en Flick si tu ordenador la tiene"); if (!hayReelsFlick()) throw new Malo(`No encuentro Flick en ${R.flick}. Vuelve a instalarlo o elige otro método.`); if (!d.tema?.trim()) throw new Malo("Di de qué va el reel");
  let carpeta = join(R.proyectos, `${dia()}-flick-${e.num}-${slug(d.tema).slice(0, 36)}`); for (let i = 2, b = carpeta; existsSync(carpeta); i++) carpeta = `${b}-${i}`; mkdirSync(carpeta, { recursive: true });
  return encolar({ tipo: "flick", nombre: `Flick ${e.num}: ${d.tema.slice(0, 60)}`, ejecutor: "flick", carpeta, datos: { estilo: e.num, estiloNombre: e.nombre, tema: d.tema, nota: d.nota ?? "", ...(d.frases?.length ? { frases: d.frases } : {}) }, pieza: d.pieza ?? "" });
}
/** Lo que el Ojo y el Oído han visto, en frases y no en código. */
export function motivosOjo(f: string): { pasa: boolean; motivos: string[] } | null {
  if (!existsSync(f)) return null; const j = JSON.parse(readFileSync(f, "utf8")) as { pasa: boolean; salida?: string }, xs: string[] = [];
  try { const i = (j.salida ?? "").indexOf("{"), r = JSON.parse((j.salida ?? "").slice(i, (j.salida ?? "").lastIndexOf("}") + 1)) as Record<string, { fallos?: string[]; avisos?: string[] }>; for (const k of ["ojo", "oido"]) xs.push(...(r[k]?.fallos ?? []), ...(r[k]?.avisos ?? [])); } catch { /* informe sin detalle */ }
  return { pasa: Boolean(j.pasa), motivos: xs.map((x) => { const v = /sonoridad (-?[\d.]+) LUFS/i.exec(x), s = /silencio de ([\d.]+) s en ([\d.]+)-([\d.]+)/i.exec(x), n = (y: string) => y.replace(".", ",").replace("-", "−"); return v ? `El volumen está a ${n(v[1]!)} LUFS y Flick espera −16. Los vídeos de Forge salen a −14 a propósito: en ellos no es un fallo.` : s ? `Hay ${n(s[1]!)} s de silencio, del segundo ${n(s[2]!)} al ${n(s[3]!)}.` : x[0]!.toUpperCase() + x.slice(1); }) };
}
registrar("ojo-oido", async (c) => {
  const f = rutaPermitida(String(c.t.datos.archivo)), r = await flick(c, c.t.carpeta, ["revisar", f, "--sin-informe", "--json"], [1, 2, 3]), o = join(c.t.carpeta, "revision.json");
  writeFileSync(o, JSON.stringify({ pasa: r.codigo === 0, codigo: r.codigo, salida: r.salida.slice(-6000) }, null, 1)); return [o];
});
/** Limpieza local con ffmpeg. Quita ruido de fondo, no eco. */
registrar("limpiar-voz", async (c) => {
  const f = rutaPermitida(String(c.t.datos.archivo)), fuerte = c.t.datos.nivel === "fuerte", o = join(c.t.carpeta, "voz-limpia.wav");
  await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-i", f, "-vn", "-af", `highpass=f=80,afftdn=nr=${fuerte ? 20 : 10}:nf=-30,deesser=i=0.3,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120,loudnorm=I=-16:TP=-1.5:LRA=9`, "-ar", "48000", "-ac", "1", o]); return [o];
});
const carpetaSuelta = (n: string) => { const d = join(R.proyectos, "_sueltos", `${dia()}-${slug(n)}-${Date.now().toString(36)}`); mkdirSync(d, { recursive: true }); return d; };
export const revisarVideo = (archivo: string) => { rutaPermitida(archivo); return encolar({ tipo: "flick", nombre: `Ojo y Oído: ${basename(archivo)}`, ejecutor: "ojo-oido", carpeta: carpetaSuelta("revision"), datos: { archivo } }); };
export const limpiarVoz = (archivo: string, nivel: string) => { rutaPermitida(archivo); return encolar({ tipo: "herramienta", nombre: `Limpiar voz: ${basename(archivo)}`, ejecutor: "limpiar-voz", carpeta: carpetaSuelta("voz"), datos: { archivo, nivel } }); };


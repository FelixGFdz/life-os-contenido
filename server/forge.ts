import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { VOZ, formato, pide } from "../compartido/formatos.ts";
import { paraVoz, type Frase } from "../compartido/guion.ts";
import type { Trabajo } from "../compartido/tipos.ts";
import { N, R, RAIZ } from "./config.ts";
import { vetadasTexto } from "./negocio.ts";
import { Malo, NoEsta, slug } from "./boveda.ts";
import { encolar, registrar, trabajo, trabajos, type Contexto } from "./trabajos.ts";
import { piezas } from "./series.ts";
import { pedirAClaude } from "./claude.ts";
import { dia } from "./fechas.ts";
import { rutaPermitida } from "./http.ts";
import { vozWindows, type VozConTiempos } from "./voz.ts";

const TSX = () => join(R.forge, "node_modules", "tsx", "dist", "cli.mjs");
const HF = () => join(R.forge, "node_modules", "hyperframes", "bin", "hyperframes.mjs");
/** Un trabajo de 0 € no puede gastar aunque algo falle: las claves de pago se tapan antes de abrir Forge. */
export const SIN_GASTO = { MUAPI_KEY: "sin-gasto", HIGGSFIELD_BACKEND: "agent", ELEVENLABS_API_KEY: "sin-gasto", OPENAI_API_KEY: "sin-gasto", HF_PUBLISH: "0" };

export const canal = (c: Contexto, nombre: string, args: string[], t: Pick<Trabajo, "dePago" | "confirmado" | "datos">, admite?: number[]) =>
  c.ejecutar(process.execPath, [TSX(), "--env-file=.env", `src/pipelines/${nombre}`, ...args], { cwd: R.forge, env: t.dePago && t.confirmado && formato(String(t.datos.formato))?.pago === "siempre" ? {} : t.datos.voz === "la de Forge" && t.confirmado ? Object.fromEntries(Object.entries(SIN_GASTO).filter(([k]) => k !== "ELEVENLABS_API_KEY")) : SIN_GASTO, tope: 90 * 60_000, ...(admite ? { admite } : {}) });
const hf = (c: Contexto, dir: string, args: string[]) => c.ejecutar(process.execPath, [HF(), ...args], { cwd: dir, tope: 60 * 60_000 });

const lee = <T,>(f: string): T => JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, "")) as T;
export function carpetaPieza(p: string) {
  const abs = rutaPermitida(p, [R.proyectos]);
  if (!statSync(abs).isDirectory()) throw new Malo("Tiene que ser una carpeta");
  if (abs.toLowerCase() === R.proyectos.toLowerCase()) throw new Malo("Elige la carpeta de una pieza, no la de todas");
  return abs;
}

export const hayFlick = () => existsSync(join(R.flick, "env", "Scripts", "python.exe")) && existsSync(join(R.flick, "app", "lib", "voz.py"));
/** Voz gratuita con el tiempo de cada palabra: la de Flick, la de Windows o una grabación tuya. Si Flick no está, no se para todo: se usa la de Windows y se dice: la de Flick si lo tienes; si no, la de Windows. */
export async function vozLocal(c: Contexto, dir: string, frases: string[], voz = "em_alex", grabada = ""): Promise<VozConTiempos> {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "guion.json"), JSON.stringify({ idioma: "e", voz, velocidad: 1, frases: frases.map((texto) => ({ texto, clave: texto.split(/\s+/)[0]!.replace(/[^\p{L}\p{N}]/gu, "") })) }));
  if (!existsSync(join(R.flick, "app", "lib", "voz.py"))) return vozWindows(c, dir, frases, grabada);
  const flick = hayFlick(); if (!flick && c.t.datos.voz !== VOZ.windows && !grabada) c.log(`No encuentro Flick en ${R.flick}: uso la voz de Windows.`);
  if (!flick || (c.t.datos.voz === VOZ.windows && !grabada)) return vozWindows(c, dir, frases, grabada);
  await c.ejecutar(join(R.flick, "env", "Scripts", "python.exe"), ["-I", join(R.flick, "app", "lib", "voz.py"), dir, ...(grabada ? ["--wav", grabada] : [])], { cwd: dir, env: { FLICK_HOME: R.flick }, tope: 10 * 60_000 });
  const v = join(dir, "voz.json"); if (!existsSync(v)) throw new Error("La voz local no ha dejado el archivo de tiempos");
  return lee<VozConTiempos>(v);
}

const REGLAS = `Trabajas para ${N.nombre}${N.lugar ? ` (${N.lugar})` : ""}. Público: ${N.publico}. Tono: ${N.tono}
No inventes cifras, casos ni testimonios. No prometas resultados. ${vetadasTexto ? `En los primeros segundos no digas ${vetadasTexto}.` : ""}
Las palabras técnicas del código van en inglés; todo lo que se lee o se oye, en español de España (sin voseo ni mexicanismos).
Marca: lee ${R.forge}/brand/brand.json, voice.json y brand.css, y usa sus colores y sus letras. Logos en ${R.forge}/brand/assets.
Escribe SOLO dentro de la carpeta de la pieza. No toques el estudio. No tienes consola: los comandos los lanza la app después de ti.
Cuando algo necesite ayuda en Instagram o TikTok: nada importante en los 250 px de arriba, los 340 de abajo ni los 120 de la derecha en 9:16; texto de 32 px o más.`;

const encargoAutor = (c: Contexto, dir: string, que: string, leer: string[] = []) => pedirAClaude(c, {
  sistema: REGLAS, modelo: "opus", cwd: dir, escribirEn: [dir], leerEn: [R.forge, join(R.datos, "estilos"), ...leer], tope: 40 * 60_000,
  prompt: `Carpeta de la pieza: ${dir}\nEstudio (solo lectura): ${R.forge}\n\n${que}\n\nAl terminar responde con una línea que diga qué archivos has dejado.`,
});
const rutaEstilo = (id: string) => { const f = [join(R.datos, "estilos", `${slug(id)}.json`), join(R.forge, "styles", `${slug(id)}.json`)].find(existsSync); if (!f) throw new Malo("Ese estilo no existe"); return f; };
/** El guion aprobado viaja entero dentro del trabajo: si luego se edita, este vídeo sigue siendo el que se pidió. */
export const guionDe = (t: Trabajo) => (Array.isArray(t.datos.frases) && t.datos.frases.length ? (t.datos.frases as Frase[]) : null);
export const enTexto = (fs: Frase[]) => fs.map((x, i) => `${i + 1}. VOZ: ${x.voz}${x.pantalla ? `\n   PANTALLA: ${x.pantalla}` : ""}${x.imagen ? `\n   IMAGEN: ${x.imagen}` : ""}`).join("\n");
const brief = (t: Trabajo) => `ENCARGO:\n${String(t.datos.brief ?? "")}${guionDe(t) ? `\n\nGUION APROBADO POR ${N.persona}. Se dice tal cual, palabra por palabra y en este orden. No lo reescribas, no quites ni añadas frases:\n${enTexto(guionDe(t)!)}` : ""}${t.datos.nota ? `\n\nNOTA DE ${N.persona}: ${String(t.datos.nota)}` : ""}${t.datos.estilo && t.datos.estilo !== "el de la marca" ? `\n\nEstilo de movimiento: lee y aplica ${rutaEstilo(String(t.datos.estilo))} (ritmo y transiciones, nunca colores ajenos).` : ""}`;

/** Lo que hay que arreglar, sin los avisos informativos de Forge: son muchos y dejaban los errores fuera del recorte. */
export const soloErrores = (salida: string) => { const out: string[] = []; let fuera = false; for (const l of salida.split(/\r?\n/)) { if (/^\s*ℹ/.test(l)) { fuera = true; continue; } if (fuera && /^\s+(Fix|Try):?\s/.test(l)) continue; fuera = false; out.push(l); } return out.join("\n"); };
/** Si solo quedan textos que se pisan, los segundos en que pasa. Vacío si hay algo que impide hacer el vídeo. */
export function detallesQueQuedan(salida: string): number[] {
  const seg: number[] = []; let parte = ""; for (const l of salida.split(/\r?\n/)) { const t = /^(Lint|Runtime|Layout|Motion|Contrast|Snapshots)\s*$/.exec(l.trim()); if (t) { parte = t[1]!; continue; } if (!/^\s*✗/.test(l)) continue; const m = /t=([\d.]+)/.exec(l); if (parte === "Contrast") continue; if (parte !== "Layout" || !m || !/content_overlap|text_occluded/.test(l)) return []; seg.push(Number(m[1])); }
  return seg.length <= 6 ? [...new Set(seg)] : [];
}
/** Lanza un paso y, si falla por lo que escribió el autor, le devuelve el error para que lo arregle. Dos arreglos como mucho. */
async function conArreglo(c: Contexto, dir: string, paso: () => Promise<unknown>, queArreglar: string, sigueIgual: (salida: string) => boolean = () => false) {
  for (let i = 0; ; i++) {
    try { return await paso(); }
    catch (e) {
      const salida = (e as { salida?: string }).salida;
      if (salida && i >= 2 && c.t.estado !== "cancelado" && sigueIgual(salida)) return;
      if (!salida || i >= 2 || c.t.estado === "cancelado") throw e;
      c.log(`Arreglo ${i + 1} de 2`);
      await encargoAutor(c, dir, `${queArreglar}\nLa comprobación ha fallado (intento ${i + 1}). Corrige la causa en los archivos y no quites la comprobación. Solo impide seguir lo marcado con ✗. Salida:\n\n${soloErrores(salida).slice(-9000)}`);
    }
  }
}

const VIDEO = /\.(mp4|mov|webm)$/i;
export function salidasDe(dir: string): string[] {
  const out: string[] = [];
  for (const s of ["final", ".", "slides", "qa"]) {
    const d = join(dir, s); if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) {
      const p = join(d, f); if (!statSync(p).isFile()) continue;
      if (s === "final" || (s === "." && (VIDEO.test(f) || /\.(png|jpg|md)$/i.test(f)) && !/^(CONTEXTO|BRIEF|GUION|design)/i.test(f)) || (s === "slides" && /^slide-\d+\.png$/.test(f)) || (s === "qa" && /render-qa\.png$|QA-REPORT\.json$/.test(f))) out.push(p);
    }
  }
  const finales = new Set(out.filter((p) => p.includes(`${sep}final${sep}`)).map((p) => basename(p)));
  return out.filter((p) => p.includes(`${sep}final${sep}`) || !finales.has(basename(p)));
}
export function informeJuez(dir: string): { pasa: boolean; fallos: number; avisos: number; detalle: string[] } | null {
  const f = join(dir, "qa", "QA-REPORT.json"); if (!existsSync(f)) return null;
  const r = lee<{ verdict: "pass" | "warn" | "fail"; issues?: { kind: string; severity: string; evidence: string; fix: string }[] }>(f), i = r.issues ?? [];
  const fallos = i.filter((x) => x.severity === "fail").length;
  return { pasa: r.verdict !== "fail", fallos, avisos: i.length - fallos, detalle: i.map((x) => `${x.evidence}${x.fix ? ` · ${x.fix}` : ""}`).slice(0, 12) };
}
const juez = async (c: Contexto, dir: string) => { try { await canal(c, "judge.ts", [dir], c.t, [1, 2]); } catch (e) { c.log(`El juez no ha podido medir: ${(e as Error).message}`); } };

/** Vídeo hecho con código: guion → voz con tiempos → composición → comprobación → render. */
async function composicion(c: Contexto, dir: string, o: { ancho: number; alto: number; nombre: string; guia: string }) {
  const t = c.t, g = join(dir, "GUION.json"), idx = join(dir, "index.html"), segundos = Number(t.datos.segundos ?? 30);
  mkdirSync(join(dir, "assets"), { recursive: true });
  const hecho = guionDe(t);
  if (!existsSync(g) && hecho) { writeFileSync(g, JSON.stringify({ titulo: String(t.datos.titulo ?? hecho[0]!.voz), frases: hecho.map((x) => ({ ...x, voz: paraVoz(x.voz) })) }, null, 1)); c.log(`Uso el guion aprobado: ${hecho.length} frases, sin cambiar una palabra.`); }
  if (!existsSync(g)) await encargoAutor(c, dir, `${brief(t)}\n\nEscribe GUION.json con esta forma: {"titulo": string, "frases": [{"voz": string, "pantalla": string, "imagen": string}]}.\nUnas ${Math.round(segundos * 2.4)} palabras de voz en total (${segundos} s). Frases cortas. La primera es el gancho: 10 palabras o menos y sin interrogante. La respuesta al gancho no aparece antes de la mitad. «pantalla» resume sin repetir la voz. «imagen» describe qué se dibuja y qué se mueve.\nEscribe los números con letras en «voz».`);
  const guion = lee<{ titulo: string; frases: { voz: string; pantalla: string; imagen: string }[] }>(g);
  if (!guion.frases?.length) throw new Error("El guion no tiene frases");
  if (!existsSync(join(dir, "assets", "voz.wav"))) {
    let grabada = t.datos.voz === VOZ.mia ? rutaPermitida(String(t.datos.audio ?? "")) : "";
    if (grabada) { const w = join(dir, "assets", "mi-voz.wav"); await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-i", grabada, "-vn", "-ac", "1", "-ar", "48000", w]); grabada = w; }
    if (t.datos.voz === "la de Forge") {
      const texto = join(dir, "voz.txt"); writeFileSync(texto, guion.frases.map((f) => f.voz).join(" "));
      await canal(c, "lanzamiento.ts", ["voice", "--project", dir, "--file", texto], t); grabada = join(dir, "assets", "vo.wav");
    }
    const v = await vozLocal(c, join(dir, "voz"), guion.frases.map((f) => f.voz), "em_alex", grabada);
    copyFileSync(join(dir, "voz", "voz.wav"), join(dir, "assets", "voz.wav"));
    writeFileSync(join(dir, "TIEMPOS.json"), JSON.stringify(v, null, 1));
  }
  const total = Number((lee<{ duracion: number }>(join(dir, "TIEMPOS.json")).duracion + 0.8).toFixed(2));
  if (!existsSync(join(dir, "assets", "baked-audio.wav"))) await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-i", "assets/voz.wav", "-af", `aresample=48000,loudnorm=I=-14:TP=-1.5:LRA=9,apad=whole_dur=${total}`, "-t", String(total), "-ac", "2", "-ar", "48000", "assets/baked-audio.wav"], { cwd: dir });
  const gsap = join(RAIZ, "node_modules", "gsap", "dist", "gsap.min.js");
  if (!existsSync(join(dir, "assets", "gsap.min.js"))) copyFileSync(gsap, join(dir, "assets", "gsap.min.js"));
  if (!existsSync(join(dir, "hyperframes.json"))) writeFileSync(join(dir, "hyperframes.json"), JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", registry: "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } }, null, 2));
  const comprobar = async () => { await hf(c, dir, ["lint"]); await hf(c, dir, ["check", "--at-transitions", "--max-transition-samples", "40", "--frame-check"]); };
  const pide = `${o.guia}\n\nDatos: GUION.json (qué se dice y qué se ve), TIEMPOS.json (segundo de cada palabra) y assets/baked-audio.wav (${total} s, ya mezclado).\nEscribe index.html: una composición de HyperFrames de ${o.ancho}×${o.alto}, 30 fps y ${total} s exactos. Antes lee ${R.forge}/.claude/skills/video-explicativo/templates/index.html.tmpl (esqueleto y contrato) y ${R.forge}/.claude/skills/video-explicativo/references/gotchas.md.\nObligatorio:\n- El audio es <audio id="aud" src="assets/baked-audio.wav" data-start="0" data-duration="${total}" data-track-index="1">.\n- GSAP desde assets/gsap.min.js; línea de tiempo en pausa registrada en window.__timelines.\n- Cada elemento entra cuando la voz lo nombra, con los tiempos de TIEMPOS.json. Algo cambia cada 2-4 segundos.\n- Subtítulos de 2 a 4 palabras con la palabra clave en color, sincronizados y dentro de la zona segura.\n- Llena el cuadro: el dibujo principal ocupa al menos el 70 % del ancho útil y la mitad del alto; nada de miniaturas flotando en un fondo vacío. En vertical, título de 84 px o más y subtítulos de 60 px o más.
- Usa los colores de la marca en superficies grandes y cambia de color de fondo o de bloque entre escenas. Un reel no es una página web sobria.
- Los cambios de escena se solapan: en ningún instante queda el cuadro vacío, negro o solo con el título. La primera imagen ya tiene dibujo en el segundo 0.
- Dibujos en SVG propios de la escena. Nada de rectángulos con texto como única imagen. Sin fotos ajenas.\n- La letra de la marca con su @font-face; nada de letra del sistema.\n- La última escena se mantiene hasta el final: sin negro.`;
  if (!existsSync(idx)) await encargoAutor(c, dir, `${brief(t)}\n\n${pide}`);
  await conArreglo(c, dir, comprobar, pide, (salida) => {
    const xs = detallesQueQuedan(salida); if (!xs.length) return false; const donde = xs.map((x) => `${Math.floor(x)} s`).join(", ");
    c.apuntar({ datos: { ...c.t.datos, dejo: `Vídeo hecho. Mira el segundo ${donde}: puede haber un texto que pise a otro` } }); c.log(`Sigo adelante: solo quedan textos que se pisan en ${donde}.`); return true;
  });
  const mp4 = join(dir, `${o.nombre}.mp4`);
  if (!existsSync(mp4) || statSync(mp4).mtimeMs < statSync(idx).mtimeMs) await hf(c, dir, ["render", "--workers", "2", "-q", "high", "-o", mp4]);
  mkdirSync(join(dir, "final"), { recursive: true }); copyFileSync(mp4, join(dir, "final", `${o.nombre}.mp4`));
  await juez(c, dir);
}

const laminas = (dir: string) => { const s = join(dir, "slides", "source"); return existsSync(s) && readdirSync(s).some((f) => /^slide-\d+\.html$/.test(f)); };
const PIDE_LAMINA = `Cada lámina es un HTML completo en slides/source/slide-NN.html (NN desde 01), sin scripts, con los colores y las letras de la marca (fuentes con su @font-face). El body mide exactamente el tamaño pedido, con overflow hidden.`;

type Paso = (c: Contexto, dir: string) => Promise<void>;
const PASOS: Record<string, Paso> = {
  "sin-cara": (c, d) => composicion(c, d, { ancho: 1080, alto: 1920, nombre: "reel", guia: "Reel vertical sin nadie a cámara. Muy visual, dibujado y animado con código, que se entienda sin sonido. Título fijo arriba dentro de la zona segura." }),
  explicativo: (c, d) => composicion(c, d, { ancho: 1920, alto: 1080, nombre: "explicativo", guia: `Vídeo explicativo horizontal con el estilo de ${R.forge}/.claude/skills/video-explicativo/references/estilo-sketch.md.` }),
  lanzamiento: async (c, d) => {
    const origen = resolve(String(c.t.datos.proyecto ?? "")); if (!existsSync(origen)) throw new Malo("No encuentro la carpeta del proyecto");
    if (!existsSync(join(d, "PROYECTO.json"))) await canal(c, "lanzamiento.ts", ["inspect", origen, "--json", join(d, "PROYECTO.json")], c.t);
    const [ancho, alto] = ({ "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] } as Record<string, [number, number]>)[String(c.t.datos.proporcion ?? "9:16")] ?? [1080, 1920];
    c.apuntar({ datos: { ...c.t.datos, segundos: 20 } });
    await composicion(c, d, { ancho, alto, nombre: "lanzamiento", guia: `Vídeo de lanzamiento de un proyecto real. Los datos están en PROYECTO.json: no afirmes nada que no salga ahí o en el encargo. Método en ${R.forge}/.claude/skills/lanzamiento/SKILL.md.` });
  },
  carrusel: async (c, d) => {
    const n = Math.min(10, Math.max(3, Number(c.t.datos.laminas ?? 6)));
    const pide = `${brief(c.t)}\n\nHaz un carrusel de ${n} láminas de 1080×1440 px. ${PIDE_LAMINA}\nUna idea por lámina, texto grande, portada con el gancho y cierre con una sola petición. Método en ${R.forge}/.claude/commands/carrusel.md. Deja también caption.txt con el texto del post.`;
    if (!laminas(d)) await encargoAutor(c, d, pide);
    await conArreglo(c, d, () => canal(c, "carousel.ts", [d, "--ratio", "3:4"], c.t), pide);
  },
  "copiar-carrusel": async (c, d) => {
    const ref = carpetaPieza(String(c.t.datos.capturas ?? "")); const n = Math.min(10, Math.max(3, Number(c.t.datos.laminas ?? 6)));
    const pide = `${brief(c.t)}\n\nCopia el ESTILO del carrusel de referencia (imágenes en ${ref}): analiza retícula, márgenes, jerarquía de tipografías por función, tratamiento de fotos y ritmo entre láminas, y apúntalo en REFERENCIA.md. Haz una plantilla con la marca de ${N.nombre}, sus colores y su letra, no las del original. Nunca copies su texto, su logo, su cara ni sus fotos.\nDespués haz ${n} láminas de 1080×1440 px con esa plantilla. ${PIDE_LAMINA}`;
    if (!laminas(d)) await encargoAutor(c, d, pide, [ref]);
    await conArreglo(c, d, () => canal(c, "carousel.ts", [d, "--ratio", "3:4"], c.t), pide);
  },
  presentacion: async (c, d) => {
    const n = Math.min(12, Math.max(2, Number(c.t.datos.laminas ?? 5))), forma = String(c.t.datos.proporcion ?? "16:9"), [w, h] = ({ "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] } as Record<string, number[]>)[forma] ?? [1920, 1080];
    const f = join(d, "PRESENTATION.json");
    const pide = `${brief(c.t)}\n\nHaz una presentación narrada de ${n} diapositivas de ${w}×${h} px. ${PIDE_LAMINA}\nY PRESENTATION.json: {"topic": string, "aspect_ratio": "${forma}", "transition_seconds": 0.5, "slides": [{"id": 1, "narration": {"text": string, "language": "es"}}]}. Entre 12 y 25 palabras por diapositiva, números con letras. Sin «music».`;
    if (!existsSync(f) || !laminas(d)) await encargoAutor(c, d, pide);
    const p = lee<{ music?: unknown; slides: { id: number; narration?: { text: string } }[] }>(f);
    if (p.music && !c.t.dePago) { delete p.music; writeFileSync(f, JSON.stringify(p, null, 2)); }
    if (c.t.datos.voz !== "la de Forge") for (const s of p.slides) {
      const wav = join(d, "assets", `slide-${String(s.id).padStart(2, "0")}.wav`);
      if (!s.narration?.text || existsSync(wav)) continue;
      const v = join(d, "voz", String(s.id)); await vozLocal(c, v, [s.narration.text]);
      mkdirSync(join(d, "assets"), { recursive: true }); copyFileSync(join(v, "voz.wav"), wav);
    }
    await conArreglo(c, d, () => canal(c, "presentation.ts", [d], c.t), pide);
    mkdirSync(join(d, "final"), { recursive: true }); copyFileSync(join(d, "presentacion.mp4"), join(d, "final", "presentacion.mp4"));
    await juez(c, d);
  },
  "editar-reel": async (c, d) => {
    prepararReel(c, d); await canal(c, "editar-reel/index.ts", [d], c.t); await juez(c, d);
  },
  "reel-rico": async (c, d) => {
    prepararReel(c, d);
    if (!existsSync(join(d, "reel-editado.mp4")) && !existsSync(join(d, "assets", "basico.mp4"))) await canal(c, "editar-reel/index.ts", [d], c.t);
    const marca = join(d, "index-basico.html");
    const pide = `${brief(c.t)}\n\nConvierte la edición básica en un reel de producción. Sigue ${R.forge}/.claude/skills/reel-edicion-local/SKILL.md y sus references/ y templates/. Ya están hechos el corte, el audio y los subtítulos: los tiempos salen de assets/ y de EDIT-REEL.json. Reescribe index.html con tarjetas a pantalla completa en cada dato, pantalla partida cuando se enseñe algo, una palabra destacada por línea y cierre. Conserva el audio y el vídeo de cámara tal y como los usa index-basico.html.`;
    if (!existsSync(marca)) { copyFileSync(join(d, "index.html"), marca); await encargoAutor(c, d, pide); }
    await conArreglo(c, d, async () => { await hf(c, d, ["lint"]); await hf(c, d, ["check", "--at-transitions", "--max-transition-samples", "40", "--frame-check", "--caption-zone", "x0=0;y0=0.823;x1=1;y1=1;severity=warning"]); }, pide);
    await hf(c, d, ["render", "--workers", "2", "-q", "high", "-o", join(d, "reel-rico.mp4")]);
    mkdirSync(join(d, "final"), { recursive: true }); copyFileSync(join(d, "reel-rico.mp4"), join(d, "final", "reel-rico.mp4"));
    for (const f of ["final/reel-editado.mp4", "reel-editado.mp4"]) if (existsSync(join(d, f))) renameSync(join(d, f), join(d, "assets", f.startsWith("final") ? "basico-final.mp4" : "basico.mp4")); // solo se entrega la versión rica
    await juez(c, d);
  },
  reel: (c, d) => conGuion(c, d, { archivo: "STORYBOARD.json", mando: "reel", canal: "reel.ts", voz: "assets/narration.wav" }),
  ugc: (c, d) => conGuion(c, d, { archivo: "STORYBOARD.json", mando: "ugc", canal: "ugc.ts", voz: "assets/voiceover.wav" }),
  "formato-largo": (c, d) => conGuion(c, d, { archivo: "STORYBOARD.json", mando: "formato-largo", canal: "longform.ts" }),
  "ads-h3": (c, d) => conGuion(c, d, { archivo: "STORYBOARD.json", mando: "ads-h3", canal: "ads-h3.ts" }),
  storyboard: (c, d) => conGuion(c, d, { archivo: "STORYBOARD.json", mando: "storyboard", canal: "storyboard.ts" }),
  demo: async (c, d) => { traer(c, d, "video", "source.mp4"); await conGuion(c, d, { archivo: "EDIT-STORYBOARD.json", mando: "demo", canal: "edit.ts" }); },
  "varias-camaras": async (c, d) => { traer(c, d, "video", "inputs/camera.mp4"); traer(c, d, "pantalla", "inputs/screen.mp4", false); traer(c, d, "micro", "inputs/mic.wav"); await conGuion(c, d, { archivo: "EDIT-STORYBOARD-multicam.json", mando: "edicion-video", canal: "edicion-video/index.ts" }); },
  exportar: async (c) => { await canal(c, "exportar-nle/index.ts", [carpetaPieza(String(c.t.datos.carpeta))], c.t); },
  juez: async (c) => { const d = carpetaPieza(String(c.t.datos.carpeta)); await canal(c, "judge.ts", [d], c.t, [1, 2]); if (!informeJuez(d)) throw new Error("El juez no ha dejado informe"); },
  auditoria: async (c) => { await canal(c, "brand-audit.ts", [carpetaPieza(String(c.t.datos.carpeta))], c.t); },
  "copiar-reel": async (c, d) => {
    const ref = String(c.t.datos.referencia ?? ""), id = slug(String(c.t.datos.nombre)); const carpeta = join(R.proyectos, "_style-refs", id);
    if (!/^https:\/\//.test(ref)) rutaPermitida(ref);
    if (/instagram\.com/i.test(ref)) throw new Malo("Instagram necesita Apify. Descarga el vídeo y elige el archivo.");
    let origen = ref;
    if (/tiktok\.com/i.test(ref)) { mkdirSync(carpeta, { recursive: true }); origen = join(carpeta, "ref.mp4"); if (!existsSync(origen)) await c.ejecutar("yt-dlp", ["-f", "mp4", "--no-playlist", "-o", origen, "--", ref], { tope: 5 * 60_000 }); }
    if (!existsSync(join(carpeta, "STYLE-DRAFT.json"))) await canal(c, "style-ref.ts", [origen, "--id", id], c.t);
    try { await canal(c, "rea.ts", [origen, "--id", id], c.t); } catch (e) { c.log(`rea no ha podido desmontarlo entero: ${(e as Error).message}`); }
    await encargoAutor(c, d, `Carpeta con la medición: ${carpeta}. Mira las hojas de fotogramas y STYLE-DRAFT.json. Escribe ESTILO.json: el borrador completo, sin ningún TODO, con el esquema de ${R.forge}/styles/motion-style.schema.json. Colores y letras como funciones de la marca, nunca valores ajenos. Y FICHA.md en español: qué hace, cuándo usarlo, cómo reparte la pantalla y qué no hace nunca.`, [carpeta]);
    const fin = join(R.datos, "estilos"); mkdirSync(fin, { recursive: true }); copyFileSync(join(d, "ESTILO.json"), join(fin, `${id}.json`));
  },
};

function traer(c: Contexto, dir: string, campo: string, destino: string, obligatorio = true) {
  const v = String(c.t.datos[campo] ?? ""); const f = join(dir, destino);
  if (existsSync(f)) return; if (!v) { if (obligatorio) throw new Malo(`Falta el archivo: ${campo}`); return; }
  const o = rutaPermitida(v); mkdirSync(join(f, ".."), { recursive: true }); copyFileSync(o, f);
}
function prepararReel(c: Contexto, d: string) {
  traer(c, d, "video", "input/reel-crudo.mp4");
  const f = join(d, "EDIT-REEL.json"); if (existsSync(f)) return;
  const x = c.t.datos, cta = x.titulo || x.subtitulo ? { cta: { ...(x.titulo ? { title: x.titulo } : {}), ...(x.subtitulo ? { subtitle: x.subtitulo } : {}) } } : {};
  writeFileSync(f, JSON.stringify({ slug: basename(d), edit_mode: "local", source: "input/reel-crudo.mp4", ...(x.gancho ? { hook: x.gancho, topic: x.gancho } : {}), ...cta, audio_edl: { pause_profile: "vlog" } }, null, 2));
}
async function conGuion(c: Contexto, d: string, o: { archivo: string; mando: string; canal: string; voz?: string }) {
  const pide = `${brief(c.t)}\n\nLee ${R.forge}/.claude/commands/${o.mando}.md y las plantillas de ${R.forge}/templates/storyboards si las hay. Escribe ${o.archivo} con el formato exacto que espera ese comando, listo para lanzarlo. No lances nada: el gasto ya está aprobado o no existe, y lo gestiona la app.`;
  if (!existsSync(join(d, o.archivo))) await encargoAutor(c, d, pide);
  if (o.voz && c.t.datos.voz !== "la de Forge" && !existsSync(join(d, o.voz))) {
    const s = lee<{ narration?: { text?: string } }>(join(d, o.archivo));
    if (s.narration?.text) { await vozLocal(c, join(d, "voz"), [s.narration.text]); mkdirSync(join(d, "assets"), { recursive: true }); copyFileSync(join(d, "voz", "voz.wav"), join(d, o.voz)); }
  }
  await canal(c, o.canal, [d], c.t); await juez(c, d);
}

registrar("forge", async (c) => {
  const f = PASOS[String(c.t.datos.formato)]; if (!f) throw new Malo("Formato desconocido");
  await f(c, c.t.carpeta); const fin = join(c.t.carpeta, "final"), v = existsSync(fin) ? readdirSync(fin).find((x) => VIDEO.test(x)) : undefined; if (v) await portadaDe(c, join(fin, v));
  const dir = ["juez", "exportar", "auditoria"].includes(String(c.t.datos.formato)) ? carpetaPieza(String(c.t.datos.carpeta)) : c.t.carpeta;
  const s = salidasDe(dir);
  if (["ESTILO.json"].some((x) => existsSync(join(dir, x)))) s.push(join(dir, "FICHA.md"));
  if (!s.length) throw new Error("Forge ha terminado, pero no ha dejado ningún archivo");
  return s;
});

/** Portada del vídeo: un fotograma con contenido, para las tarjetas y para la red. */
export async function portadaDe(c: Contexto, video: string): Promise<string> {
  const o = join(dirname(video), "portada.jpg"); try { await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-ss", "1.5", "-i", video, "-frames:v", "1", "-vf", "scale=1080:-2", "-q:v", "3", o]); return existsSync(o) ? o : ""; } catch { return ""; }
}
export function producir(id: string, datos: Record<string, unknown>, o: { confirmado?: boolean; pieza?: string; nombre?: string; carpeta?: string } = {}) {
  const f = formato(id); if (!f) throw new NoEsta("Ese formato no existe");
  for (const k of f.campos) if (k.obligatorio && pide(k, datos) && !(k.id === "brief" && Array.isArray(datos.frases) && datos.frases.length) && !String(datos[k.id] ?? "").trim()) throw new Malo(`Falta: ${k.etiqueta}`);
  for (const k of f.campos) if (k.tipo === "archivo" && pide(k, datos) && datos[k.id] && !/^https:\/\//.test(String(datos[k.id]))) rutaPermitida(String(datos[k.id])); // mejor ahora que a mitad del trabajo
  for (const k of f.campos) if (k.tipo === "opcion" && datos[k.id] && !k.opciones!.includes(String(datos[k.id])) && !(k.id === "estilo" && rutaEstilo(String(datos[k.id])))) throw new Malo(`Opción no válida en ${k.etiqueta}`);
  const conVoz = datos.voz === "la de Forge" && f.campos.some((c) => c.id === "voz"), dePago = f.pago === "siempre" || conVoz; // la voz de Forge gasta créditos de ElevenLabs
  if (dePago && !o.confirmado) throw new Malo("Este trabajo puede gastar dinero o créditos. Falta tu confirmación.");
  const nombre = o.nombre || `${f.nombre}: ${String(datos.brief ?? datos.nombre ?? datos.gancho ?? datos.carpeta ?? "pieza").split("\n")[0]!.slice(0, 60)}`;
  let carpeta = o.carpeta ?? "";
  if (!carpeta) { const base = join(R.proyectos, `${dia()}-${slug(nombre)}`); carpeta = base; for (let i = 2; existsSync(carpeta); i++) carpeta = `${base}-${i}`; }
  mkdirSync(carpeta, { recursive: true });
  return encolar({ tipo: "forge", nombre, ejecutor: "forge", carpeta, datos: { ...datos, formato: id }, dePago, confirmado: Boolean(o.confirmado), coste: conVoz ? `${f.pago === "siempre" ? `${f.coste} + ` : ""}créditos de ElevenLabs` : f.coste, pieza: o.pieza ?? "" });
}

/** Corregir una parte sin rehacer lo demás. Lo que ya está hecho se conserva. */
registrar("correccion", async (c) => {
  const d = carpetaPieza(c.t.carpeta), nota = String(c.t.datos.nota ?? "");
  const base = String(c.t.datos.formato);
  const cambiaVoz = Boolean(c.t.datos.voz_cambia);
  await encargoAutor(c, d, `Corrección de una pieza ya hecha. NOTA DE ${N.persona}: «${nota}».\nCambia solo lo que pide la nota y deja igual todo lo demás. ${cambiaVoz ? "Puedes cambiar lo que se dice." : "No cambies lo que se dice ni sus tiempos."} Apunta en NOTAS.md qué has cambiado y en qué archivo.`);
  if (cambiaVoz) throw new Malo("Cambiar lo que se dice obliga a rehacer la voz: crea una pieza nueva con el guion corregido.");
  if (["carrusel", "copiar-carrusel"].includes(base)) await canal(c, "carousel.ts", [d, "--ratio", "3:4"], c.t);
  else if (base === "presentacion") { await canal(c, "presentation.ts", [d], c.t); copyFileSync(join(d, "presentacion.mp4"), join(d, "final", "presentacion.mp4")); }
  else {
    if (!existsSync(join(d, "index.html"))) throw new Malo("Esta pieza no se puede corregir por partes");
    await conArreglo(c, d, async () => { await hf(c, d, ["lint"]); await hf(c, d, ["check", "--at-transitions", "--max-transition-samples", "40", "--frame-check"]); }, `Corrección pedida: «${nota}».`);
    const nombre = readdirSync(join(d, "final")).find((f) => VIDEO.test(f)) ?? "reel.mp4";
    await hf(c, d, ["render", "--workers", "2", "-q", "high", "-o", join(d, nombre)]); copyFileSync(join(d, nombre), join(d, "final", nombre));
  }
  if (!laminas(d)) await juez(c, d);
  return salidasDe(d);
});
export function corregir(id: string, nota: string, deQuien = "") {
  const t = trabajo(id); if (!nota.trim()) throw new Malo("Escribe qué hay que cambiar");
  if (t.tipo !== "forge" || t.estado !== "terminado") throw new Malo("Solo se corrige una pieza terminada");
  if (piezas().some((p) => (p.id === t.pieza || p.archivo.startsWith(t.carpeta + sep)) && (p.externo || ["confirmada", "publicada"].includes(p.estado)))) throw new Malo("Esa pieza ya está confirmada o programada. Quita la confirmación antes de corregirla.");
  if (trabajos().some((x) => x.carpeta === t.carpeta && ["en cola", "en marcha", "en espera"].includes(x.estado))) throw new Malo("Ya hay un trabajo en marcha con esta pieza");
  return encolar({ tipo: "forge", nombre: `Corrección: ${t.nombre}`.slice(0, 90), ejecutor: "correccion", carpeta: t.carpeta, pieza: t.pieza || deQuien, datos: { formato: t.datos.formato, nota, de: id } });
}

export function estilos() {
  const dir = (d: string, origen: string) => existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json") && !f.includes("schema")).map((f) => {
    try { const j = lee<Record<string, unknown>>(join(d, f)); return { id: f.replace(/\.json$/, ""), nombre: String(j.name ?? f.replace(/\.json$/, "")), resumen: String(j.summary ?? j.description ?? ""), origen }; } catch { return null; }
  }).filter((x) => x !== null) : [];
  return [...dir(join(R.datos, "estilos"), "Copiado por ti"), ...dir(join(R.forge, "styles"), "Forge")];
}
export function marca() {
  const b = lee<Record<string, any>>(join(R.forge, "brand", "brand.json"));
  const perfiles = join(R.forge, "brand", "profiles");
  return { nombre: String(b.name ?? ""), frase: String(b.tagline ?? ""), colores: (b.colors ?? {}) as Record<string, string>, letras: Object.fromEntries(Object.entries(b.typography ?? {}).map(([k, x]) => [k, typeof x === "string" ? x : String((x as { name?: string }).name ?? "")])), logo: join(R.forge, "brand", "assets", "logo.svg"), perfiles: existsSync(perfiles) ? readdirSync(perfiles).filter((x) => !x.startsWith("_")) : [] };
}
export function efectos() {
  const raiz = join(R.forge, "assets"); if (!existsSync(raiz)) return [];
  const out: { nombre: string; ruta: string; grupo: string }[] = [];
  for (const g of readdirSync(raiz).filter((x) => x.startsWith("sfx-"))) for (const f of readdirSync(join(raiz, g), { recursive: true }) as string[]) if (/\.(mp3|wav|ogg|m4a|flac)$/i.test(f)) out.push({ nombre: basename(f, extname(f)), ruta: join(raiz, g, f), grupo: g.replace("sfx-", "") });
  return out;
}

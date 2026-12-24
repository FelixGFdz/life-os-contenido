import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { parse, stringify } from "yaml";
import { R } from "./config.ts";

export type Coleccion = "series" | "piezas" | "tareas" | "proyectos" | "decisiones" | "grabaciones" | "propuestas" | "guiones" | "cuentas" | "ideas" | "recursos" | "informes" | "objetivos" | "oportunidades" | "semanas" | "derivados" | "secuencias";
export class Malo extends Error { codigo = 400; }
export class NoEsta extends Error { codigo = 404; }

const ID = /^[a-z0-9][a-z0-9._-]{0,119}$/i;
export function comprobarId(id: string) { if (!ID.test(id) || id.includes("..")) throw new Malo(`Identificador no válido: ${id}`); return id; }
export const slug = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "") || "sin-nombre";
export const nuevoId = (t: string) => `${slug(t).slice(0, 44).replace(/-+$/, "")}-${randomBytes(3).toString("hex")}`;

const ruta = (c: Coleccion, id: string) => join(R.boveda, c, `${comprobarId(id)}.md`);

export function escribirAtomico(destino: string, texto: string) {
  const tmp = `${destino}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, texto, "utf8");
  for (let i = 0; ; i++) {
    try { renameSync(tmp, destino); return; }
    catch (e) { if (i >= 8) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15 * (i + 1)); } // Obsidian o el antivirus pueden tenerlo abierto un instante
  }
}

/** Lo que la persona escriba bajo «## Mis notas» se conserva siempre; el resto del cuerpo lo rehace la app. */
const MIAS = "\n## Mis notas\n";
/** Una nota de Obsidian: cabecera YAML con los datos y un cuerpo legible. La cabecera es la que manda. */
export function guardar<T extends { id: string }>(c: Coleccion, datos: T, cuerpo = ""): T {
  mkdirSync(join(R.boveda, c), { recursive: true });
  const f = ruta(c, datos.id), antes = existsSync(f) ? readFileSync(f, "utf8").replaceAll("\r\n", "\n") : "", k = antes.lastIndexOf(MIAS);
  escribirAtomico(f, `---\n${stringify(datos, { lineWidth: 0 })}---\n${cuerpo ? `\n${cuerpo.trim()}\n` : ""}${k >= 0 ? `\n${antes.slice(k + 1).trim()}\n` : ""}`);
  return datos;
}
export function interpretar<T>(texto: string): T {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/.exec(texto);
  if (!m) throw new Malo("La nota no tiene cabecera");
  return parse(m[1]!) as T;
}
export function leer<T>(c: Coleccion, id: string): T {
  const f = ruta(c, id);
  if (!existsSync(f)) throw new NoEsta(`No existe: ${c}/${id}`);
  return interpretar<T>(readFileSync(f, "utf8"));
}
export const existe = (c: Coleccion, id: string) => existsSync(ruta(c, id));

export const danadas = new Map<string, string>();
export function listar<T>(c: Coleccion): T[] {
  const dir = join(R.boveda, c);
  if (!existsSync(dir)) return [];
  const out: T[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".md")) continue;
    const clave = `${c}/${f}`;
    try { out.push(interpretar<T>(readFileSync(join(dir, f), "utf8"))); danadas.delete(clave); }
    catch (e) { danadas.set(clave, (e as Error).message.split("\n")[0]!); } // una nota rota no tumba la app: se avisa
  }
  return out;
}
/** Nada se borra: va a la papelera de la bóveda. */
export function apartar(c: Coleccion, id: string) {
  const f = ruta(c, id);
  if (!existsSync(f)) throw new NoEsta(`No existe: ${c}/${id}`);
  const p = join(R.boveda, "_papelera"); mkdirSync(p, { recursive: true });
  renameSync(f, join(p, `${c}--${id}--${Date.now()}.md`));
}

import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { N, RAIZ } from "./negocio.ts";

export { N, RAIZ };
const casa = homedir();
const v = (nombre: string, defecto: string) => resolve(process.env[nombre] || defecto);

/** Dónde está cada cosa. Sale de negocio.yaml y se puede cambiar por variable de entorno; las pruebas usan otras. */
export const R = {
  boveda: v("LIFEOS_BOVEDA", join(RAIZ, "boveda")),
  proyectos: v("LIFEOS_PROYECTOS", N.carpetas.contenido),
  datos: v("LIFEOS_DATOS", join(process.env.LIFEOS_PROYECTOS || N.carpetas.contenido, "_life-os")),
  forge: v("LIFEOS_FORGE", N.carpetas.forge),
  flick: v("LIFEOS_FLICK", N.carpetas.flick),
  claude: v("LIFEOS_CLAUDE_DIR", join(casa, ".claude")),
  codex: v("LIFEOS_CODEX_DIR", join(casa, ".codex")),
  claudeExe: process.env.LIFEOS_CLAUDE_EXE || join(casa, ".local/bin/claude.exe"),
  dist: join(RAIZ, "dist"),
};
export const PUERTO = Number(process.env.LIFEOS_PUERTO || 4700);
export const ZONA = "Europe/Madrid";

for (const d of [R.boveda, R.datos, join(R.datos, "trabajos"), join(R.datos, "subidas"), join(R.datos, "transcripciones")]) mkdirSync(d, { recursive: true });

/** Entorno para los programas que lanza la app: sin marcas de otra sesión de Claude ni clave de API, para no cobrar por uso. */
export function entorno(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = {};
  for (const [k, val] of Object.entries(process.env)) {
    if (/^(CLAUDE|ANTHROPIC_|MCP_|LIFEOS_|ZERNIO_|UPLOADPOST_|APIFY_|MAILERLITE_)/i.test(k) && k !== "CLAUDE_CONFIG_DIR") continue;
    e[k] = val;
  }
  return { ...e, PYTHONUTF8: "1", PROJECTS_DIR: R.proyectos.replaceAll("\\", "/"), ...extra };
}

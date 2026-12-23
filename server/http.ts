import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, realpathSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream";
import { PUERTO, R } from "./config.ts";
import { Malo, NoEsta } from "./boveda.ts";

export interface Peticion { params: Record<string, string>; query: URLSearchParams; cuerpo: any; req: IncomingMessage; res: ServerResponse }
type Manejador = (p: Peticion) => unknown | Promise<unknown>;
const rutas: { metodo: string; exp: RegExp; claves: string[]; fn: Manejador; crudo: boolean }[] = [];
export function ruta(metodo: "GET" | "POST" | "PUT" | "DELETE", patron: string, fn: Manejador, crudo = false) {
  const claves: string[] = [];
  const exp = new RegExp("^" + patron.replace(/:([a-zA-Z]+)/g, (_, k) => { claves.push(k); return "([^/]+)"; }) + "$");
  rutas.push({ metodo, exp, claves, fn, crudo });
}

const TIPOS: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".woff2": "font/woff2",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".flac": "audio/flac",
  ".md": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".log": "text/plain; charset=utf-8",
};
export const EXT_SERVIBLES = new Set(Object.keys(TIPOS));

/** Solo se sirven archivos de contenido que estén dentro de estas carpetas. Nunca de otro sitio del disco. */
const permitidas = () => [R.proyectos, R.datos, join(R.forge, "assets"), join(R.forge, "brand", "assets"), join(R.forge, "brand", "photos"), join(R.forge, "docs", "demos")];
export function rutaPermitida(p: string, carpetas = permitidas()): string {
  if (!p || p.includes("\0")) throw new Malo("Falta la ruta");
  if (/^[\\/]{2}/.test(p)) throw new Malo("Solo archivos de este ordenador"); // antes de tocar el disco: Windows llamaría a ese servidor
  const abs = resolve(p);
  if (!existsSync(abs)) throw new NoEsta("El archivo no existe");
  const real = realpathSync(abs).toLowerCase();
  const dentro = carpetas.some((c) => existsSync(c) && (real + sep).startsWith(realpathSync(c).toLowerCase() + sep));
  if (!dentro) throw new Malo("Ese archivo está fuera de las carpetas de la app");
  return abs;
}

export function enviarArchivo(req: IncomingMessage, res: ServerResponse, f: string, cache = "no-cache") {
  const st = statSync(f);
  if (!st.isFile()) throw new Malo("No es un archivo");
  const tipo = TIPOS[extname(f).toLowerCase()] ?? "application/octet-stream";
  const base: Record<string, string> = { "content-type": tipo, "accept-ranges": "bytes", "cache-control": cache, "x-content-type-options": "nosniff" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (m && (m[1] || m[2])) {
    const ini = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2]));
    const fin = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
    if (ini > fin || ini >= st.size) { res.writeHead(416, { "content-range": `bytes */${st.size}` }).end(); return; }
    res.writeHead(206, { ...base, "content-range": `bytes ${ini}-${fin}/${st.size}`, "content-length": String(fin - ini + 1) });
    pipeline(createReadStream(f, { start: ini, end: fin }), res, () => {}); return;
  }
  res.writeHead(200, { ...base, "content-length": String(st.size) });
  if (req.method === "HEAD") { res.end(); return; }
  pipeline(createReadStream(f), res, () => {});
}

async function leerCuerpo(req: IncomingMessage) {
  const partes: Buffer[] = []; let n = 0;
  for await (const c of req) { n += (c as Buffer).length; if (n > 8e6) throw new Malo("Petición demasiado grande"); partes.push(c as Buffer); }
  if (!n) return {};
  try { return JSON.parse(Buffer.concat(partes).toString("utf8")); } catch { throw new Malo("El cuerpo no es JSON"); }
}

/** Solo este PC: se comprueba el Host (contra el truco de cambiar el DNS) y, al escribir, el origen y una cabecera propia. */
export function origenValido(req: Pick<IncomingMessage, "headers" | "method">, puerto = PUERTO) {
  const hosts = [`127.0.0.1:${puerto}`, `localhost:${puerto}`, "127.0.0.1:4701", "localhost:4701"];
  const movil = (process.env.LIFEOS_MOVIL ?? "").trim().toLowerCase(), fuera = /^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(movil) ? movil : ""; // solo tu red privada de Tailscale
  if (!hosts.includes(req.headers.host ?? "") && (!fuera || req.headers.host !== fuera)) return false;
  if (req.headers["sec-fetch-site"] === "cross-site") return false;
  if (req.method === "GET" || req.method === "HEAD") return true;
  if (req.headers["x-life-os"] !== "1") return false;
  const o = req.headers.origin;
  return !o || hosts.some((h) => o === `http://${h}`) || (!!fuera && o === `https://${fuera}`);
}

export function crearServidor() {
  return createServer(async (req, res) => {
    const json = (codigo: number, d: unknown) => { if (!res.headersSent) res.writeHead(codigo, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(d)); };
    try {
      if (!origenValido(req)) return json(403, { error: "Solo se puede usar desde este ordenador" });
      const url = new URL(req.url ?? "/", "http://local");
      const camino = decodeURIComponent(url.pathname);
      for (const r of rutas) {
        if (r.metodo !== req.method) continue;
        const m = r.exp.exec(camino); if (!m) continue;
        const params = Object.fromEntries(r.claves.map((k, i) => [k, m[i + 1]!]));
        const cuerpo = r.crudo || req.method === "GET" ? null : await leerCuerpo(req);
        const d = await r.fn({ params, query: url.searchParams, cuerpo, req, res });
        if (!r.crudo) json(200, d ?? { bien: true });
        return;
      }
      if (camino.startsWith("/api/")) return json(404, { error: "Esa dirección no existe" });
      if (req.method !== "GET" && req.method !== "HEAD") return json(405, { error: "No permitido" });
      const f = resolve(join(R.dist, camino));
      if (camino !== "/" && (f + sep).startsWith(R.dist + sep) && existsSync(f) && statSync(f).isFile()) return enviarArchivo(req, res, f, camino.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      const inicio = join(R.dist, "index.html");
      if (!existsSync(inicio)) return json(503, { error: "Falta compilar la web: npm run build" });
      enviarArchivo(req, res, inicio);
    } catch (e) {
      const c = (e as { codigo?: number }).codigo ?? 500;
      if (c === 500) console.error(e);
      json(c, { error: (e as Error).message });
    }
  });
}

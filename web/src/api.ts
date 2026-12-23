import { useCallback, useEffect, useRef, useState } from "react";
export class ErrorApi extends Error {}
export async function pedir<T>(camino: string, o: { metodo?: "GET" | "POST" | "PUT" | "DELETE"; cuerpo?: unknown; señal?: AbortSignal } = {}): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api/${camino}`, { method: o.metodo ?? "GET", signal: o.señal, headers: { "x-life-os": "1", ...(o.cuerpo !== undefined ? { "content-type": "application/json" } : {}) }, ...(o.cuerpo !== undefined ? { body: JSON.stringify(o.cuerpo) } : {}) }); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new ErrorApi("El Life OS está cerrado. Ábrelo desde el escritorio."); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new ErrorApi((j as { error?: string }).error ?? `Error ${r.status}`); return j as T;
}
export const enviar = <T,>(camino: string, cuerpo: unknown = {}, metodo: "POST" | "PUT" | "DELETE" = "POST") => pedir<T>(camino, { metodo, cuerpo });
/** Datos de una dirección, con refresco opcional. Un fallo de refresco no borra lo que ya se veía. */
export function useDatos<T>(camino: string | null, cada = 0) {
  const [e, poner] = useState<{ camino: string | null; datos: T | null; error: string }>({ camino, datos: null, error: "" }); const turno = useRef(0);
  const cargar = useCallback(async () => {
    if (!camino) return; const mio = ++turno.current;
    try { const d = await pedir<T>(camino); if (mio === turno.current) poner({ camino, datos: d, error: "" }); }
    catch (x) { if (mio === turno.current) poner((a) => ({ camino, datos: a.camino === camino ? a.datos : null, error: (x as Error).message })); }
  }, [camino]);
  useEffect(() => { void cargar(); if (!cada) return () => { turno.current++; }; const i = setInterval(() => { if (!document.hidden) void cargar(); }, cada); return () => { clearInterval(i); turno.current++; }; }, [cargar, cada]);
  const vale = e.camino === camino; return { datos: vale ? e.datos : null, error: vale ? e.error : "", cargar };
}
export const verArchivo = (ruta: string) => `/archivo?ruta=${encodeURIComponent(ruta)}`;
export const esVideo = (f: string) => /\.(mp4|mov|webm|mkv)$/i.test(f), esImagen = (f: string) => /\.(png|jpe?g|webp|gif)$/i.test(f), esAudio = (f: string) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f);
export const nombreDe = (f: string) => f.split(/[\\/]/).at(-1) ?? f;
const F = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", ...o });
export const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const cuando = (iso: string) => (iso ? F({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—");
export const diaLargo = (d: string) => (d ? new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)) : "Sin fecha");
export const cifra = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("es-ES", { useGrouping: true, maximumFractionDigits: 1 } as Intl.NumberFormatOptions));
export const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

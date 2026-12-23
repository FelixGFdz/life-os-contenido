export class SinConectar extends Error { codigo = 409; }
export class FalloRed extends Error { codigo = 502; constructor(m: string, public estado = 0, public repetible = false) { super(m); } }
export async function pedir<T>(url: string, o: RequestInit & { tope?: number } = {}): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { ...o, signal: AbortSignal.timeout(o.tope ?? 30_000), redirect: "error" }); }
  catch (e) { throw new FalloRed(`No se ha podido conectar con ${new URL(url).host}: ${(e as Error).name === "TimeoutError" ? "ha tardado demasiado" : "sin respuesta"}`, 0, true); }
  const texto = await r.text(); let j: unknown = null; try { j = texto ? JSON.parse(texto) : null; } catch { /* no es JSON */ }
  if (!r.ok) {
    const e = (j as { error?: { message?: string; code?: string } | string; message?: string } | null), d = typeof e?.error === "object" ? `${e.error.message ?? ""} ${e.error.code ?? ""}` : (e?.error ?? e?.message ?? "");
    const claro = r.status === 401 ? "La clave no vale" : r.status === 402 ? "Tu plan no lo incluye" : r.status === 429 ? "Demasiadas peticiones; prueba en un rato" : `Error ${r.status}`;
    throw new FalloRed(`${claro}${d ? `: ${String(d).trim().slice(0, 200)}` : ""}`, r.status, r.status === 429 || r.status >= 500);
  }
  return j as T;
}

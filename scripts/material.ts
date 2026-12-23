// Fabrica la grabación de prueba con la voz de Windows: así no hace falta guardar la voz de nadie en el repositorio.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { vozWindows } from "../server/voz.ts";
import type { Contexto } from "../server/trabajos.ts";
const FRASES = ["Haz la factura el mismo día que terminas el trabajo.", "Si la dejas para el domingo, el cliente ya no se acuerda.", "Yo la mando antes de guardar la herramienta.", "Pongo el importe, la fecha y cómo se paga.", "Así no tengo que perseguir a nadie.", "Se cobra antes y se discute menos.", "Vamos con las llamadas.", "Cuando no puedas contestar, avisa de cuándo lo harás.", "Un mensaje corto vale: te llamo a las seis.", "La gente espera si sabe cuánto.", "Y tú trabajas sin mirar el teléfono."];
export async function material() {
  const dir = resolve("pruebas/material"), o = resolve(dir, "charla.mp4"); if (existsSync(o)) return o; mkdirSync(dir, { recursive: true });
  const ejecutar = async (cmd: string, a: string[], p: { cwd?: string } = {}) => { const r = spawnSync(cmd, a, { cwd: p.cwd, windowsHide: true, encoding: "utf8" }); if (r.status !== 0) throw new Error(`${cmd}: ${r.stderr}`); return { salida: r.stdout, codigo: 0 }; };
  const v = await vozWindows({ ejecutar } as unknown as Contexto, dir, FRASES);
  await ejecutar("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `testsrc2=s=540x960:r=30:d=${v.duracion}`, "-i", "voz.wav", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "charla.mp4"], { cwd: dir }); return o;
}

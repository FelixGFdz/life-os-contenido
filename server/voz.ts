import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { R } from "./config.ts";
import { Malo } from "./boveda.ts";
import type { Contexto } from "./trabajos.ts";

export interface VozConTiempos { duracion: number; frases: { texto: string; ini: number; fin: number; palabras: { p: string; ini: number; fin: number }[] }[] }
const PAUSA = 0.22, r3 = (n: number) => Number(n.toFixed(3)), palabrasDe = (s: string) => s.split(/\s+/).filter(Boolean);
/** Reparte el tiempo de una frase entre sus palabras, según lo largas que son. */
export function repartir(texto: string, ini: number, fin: number) {
  const ps = palabrasDe(texto), pesos = ps.map((p) => p.length + 2), total = pesos.reduce((a, b) => a + b, 0) || 1; let t = ini;
  return ps.map((p, i) => { const a = t; t += ((fin - ini) * pesos[i]!) / total; return { p, ini: r3(a), fin: r3(t) }; });
}
/** Pone a cada palabra del guion el tiempo de la palabra oída que cae en su misma posición. */
export function casar(frases: string[], oidas: { start: number; end: number }[]): VozConTiempos["frases"] {
  const total = frases.reduce((a, f) => a + palabrasDe(f).length, 0), en = (i: number) => oidas[Math.min(oidas.length - 1, Math.floor((i * oidas.length) / total))]!; let k = 0;
  return frases.map((texto) => { const palabras = palabrasDe(texto).map((p) => { const o = en(k++); return { p, ini: r3(o.start), fin: r3(o.end) }; }); return { texto, ini: palabras[0]?.ini ?? 0, fin: palabras.at(-1)?.fin ?? 0, palabras }; });
}
const PS = `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$v = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'es*' } | Select-Object -First 1
if (-not $v) { exit 3 }
$s.SelectVoice($v.VoiceInfo.Name); $s.Rate = 1
$xs = Get-Content -Raw -Encoding UTF8 -LiteralPath 'frases.json' | ConvertFrom-Json
$i = 0
foreach ($x in $xs.frases) { $s.SetOutputToWaveFile((Join-Path (Get-Location) ("frase-{0:d3}.wav" -f $i))); $s.Speak([string]$x); $i++ }
$s.Dispose()`;
/** Voz gratuita de Windows, o los tiempos de una voz ya grabada. Deja voz.wav y voz.json. */
export async function vozWindows(c: Pick<Contexto, "ejecutar">, dir: string, frases: string[], grabada = ""): Promise<VozConTiempos> {
  const segundos = async (f: string) => { const n = Number((await c.ejecutar("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { cwd: dir, callado: true })).salida.trim()); if (!(n > 0)) throw new Error("No se puede medir la voz"); return n; };
  let v: VozConTiempos;
  if (grabada) {
    await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-i", grabada, "-ac", "1", "-ar", "24000", "voz.wav"], { cwd: dir });
    await c.ejecutar(join(R.forge, ".venv", "Scripts", "whisper-ctranslate2.exe"), ["voz.wav", "--model", "small", "--device", "cpu", "--language", "es", "--word_timestamps", "True", "--output_format", "json", "--output_dir", "oido"], { cwd: dir, tope: 20 * 60_000, callado: true });
    const oidas = (JSON.parse(readFileSync(join(dir, "oido", "voz.json"), "utf8")) as { segments?: { words?: { start: number; end: number }[] }[] }).segments?.flatMap((x) => x.words ?? []) ?? []; if (!oidas.length) throw new Error("No se entiende la voz grabada");
    v = { duracion: r3(await segundos("voz.wav")), frases: casar(frases, oidas) };
  } else {
    if (process.platform !== "win32") throw new Malo("La voz de prueba solo funciona en Windows. Usa la voz de Forge.");
    writeFileSync(join(dir, "frases.json"), JSON.stringify({ frases }));
    try { await c.ejecutar("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(PS, "utf16le").toString("base64")], { cwd: dir, tope: 5 * 60_000, callado: true }); }
    catch (e) { if (!existsSync(join(dir, "frase-000.wav"))) throw new Malo("Windows no tiene ninguna voz en español. Añádela en Configuración → Hora e idioma → Voz, o usa la voz de Forge."); throw e; }
    const fs = frases.map((_, i) => `frase-${String(i).padStart(3, "0")}.wav`), con = (f: string) => basename(f, ".wav") + "-p.wav"; let t = 0; const out: VozConTiempos["frases"] = [];
    for (const [i, f] of fs.entries()) {
      const d = await segundos(f); out.push({ texto: frases[i]!, ini: r3(t), fin: r3(t + d), palabras: repartir(frases[i]!, t, t + d) }); t += d + PAUSA;
      await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-i", f, "-af", `apad=pad_dur=${PAUSA}`, "-ac", "1", "-ar", "24000", con(f)], { cwd: dir, callado: true });
    }
    writeFileSync(join(dir, "lista.txt"), fs.map((f) => `file '${con(f)}'`).join("\n"));
    await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", "lista.txt", "-c", "copy", "voz.wav"], { cwd: dir, callado: true });
    v = { duracion: r3(await segundos("voz.wav")), frases: out };
  }
  writeFileSync(join(dir, "voz.json"), JSON.stringify(v)); return v;
}

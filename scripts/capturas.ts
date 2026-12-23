// Capturas para la documentación: npx tsx scripts/capturas.ts [puerto]. Deja docs/capturas/*.webp
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { chromium } from "playwright";
import { APARTADOS } from "./fotos.ts";
mkdirSync("docs/capturas", { recursive: true });
const puerto = process.argv[2] ?? "4700", b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1600, height: 900 } }); await c.addInitScript(() => localStorage.setItem("tema", "claro"));
for (let i = 0; i < APARTADOS.length; i += 3) await Promise.all(APARTADOS.slice(i, i + 3).map(async ([n, r]) => { const p = await c.newPage(); await p.goto(`http://127.0.0.1:${puerto}${r}`); await p.locator("h1").waitFor(); await p.waitForTimeout(3000); const f = `docs/capturas/${n}.png`; await p.screenshot({ path: f }); await p.close(); spawnSync("ffmpeg", ["-y", "-v", "error", "-i", f, "-quality", "82", f.replace(".png", ".webp")], { windowsHide: true }); rmSync(f); }));
await b.close();

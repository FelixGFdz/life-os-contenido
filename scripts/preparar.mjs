// npm run preparar — crea tus archivos de configuración si no existen y dice qué falta. No toca nada que ya tengas.
import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
const hay = (cmd, a) => spawnSync(cmd, a, { windowsHide: true }).status === 0;
const di = (bien, t, como = "") => console.log(`${bien ? "✔" : "·"} ${t}${bien || !como ? "" : `\n    ${como}`}`);
if (existsSync("negocio.yaml")) di(true, "negocio.yaml ya existe");
else { copyFileSync("negocio.ejemplo.yaml", "negocio.yaml"); di(true, "Creado negocio.yaml: ábrelo y cuenta tu negocio"); }
if (existsSync("publico.md")) di(true, "publico.md ya existe");
else { writeFileSync("publico.md", "# A quién le hablo\n\nDescribe aquí a tu cliente: a qué se dedica, qué le quita tiempo, qué frases dice y qué dudas tiene antes de comprar.\nCuanto más concreto, mejores guiones. Si borras este archivo, se usa la línea «publico» de negocio.yaml.\n"); di(true, "Creado publico.md: describe a tu cliente"); }
const claude = process.env.LIFEOS_CLAUDE_EXE || join(homedir(), ".local", "bin", "claude.exe");
di(Number(process.versions.node.split(".")[0]) >= 24, `Node ${process.versions.node}`, "Hace falta Node 24 o posterior: https://nodejs.org");
di(existsSync(claude), "Claude Code", `No está en ${claude}. Instálalo, o di dónde está con la variable LIFEOS_CLAUDE_EXE`);
di(hay("ffmpeg", ["-version"]), "FFmpeg", "winget install Gyan.FFmpeg");
di(hay("yt-dlp", ["--version"]), "yt-dlp (para medir a la competencia)", "winget install yt-dlp.yt-dlp");
console.log("\nForge Studio Pro (https://forge.lafragua.dev/comprar/) y Flick Faceless (https://jeffzambrano.com/es/faceless-reels/#pricing) se compran aparte. Di en negocio.yaml dónde los tienes; Conexiones te dice si la app los encuentra.");

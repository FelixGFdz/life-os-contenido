// Dibuja scripts/icono.ico a partir del SVG de la web.
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 256, height: 256 } });
await p.setContent(`<body style="margin:0">${readFileSync("web/public/icono.svg", "utf8").replace("<svg", '<svg width="256" height="256"')}`);
const png = await p.screenshot({ omitBackground: true }); await b.close();
const h = Buffer.alloc(22); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
writeFileSync("scripts/icono.ico", Buffer.concat([h, png]));

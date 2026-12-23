import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
// Cada archivo de pruebas trabaja en su propia bóveda y con un negocio inventado: nunca toca lo tuyo.
const d = mkdtempSync(join(tmpdir(), "life-os-")); for (const x of ["boveda", "datos", "proyectos"]) mkdirSync(join(d, x));
// Dos estilos inventados con la forma que tienen las fichas de Flick, para no depender de que esté instalado.
for (const [id, numero, usa_grafica] of [["normal", 1, false], ["pesado", 2, true]] as const) { const f = join(d, "flick", "app", "styles", id); mkdirSync(f, { recursive: true }); writeFileSync(join(f, "style.json"), JSON.stringify({ numero, nombre: { es: id }, usa_grafica })); }
Object.assign(process.env, { LIFEOS_BOVEDA: join(d, "boveda"), LIFEOS_DATOS: join(d, "datos"), LIFEOS_PROYECTOS: join(d, "proyectos"), LIFEOS_FLICK: join(d, "flick"), LIFEOS_SIN_SIEMBRA: "1", LIFEOS_NEGOCIO: resolve("pruebas/negocio-prueba.yaml") });
delete process.env.ZERNIO_API_KEY; delete process.env.UPLOADPOST_API_KEY; delete process.env.UPLOADPOST_PERFIL;

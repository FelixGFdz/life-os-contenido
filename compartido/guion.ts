import type { Guion } from "./tipos.ts";
/** Lo que se dice, en orden y una sola vez: el gancho elegido va siempre primero y el cierre, al final. Lo usan el teleprompter, Forge y Flick. */
export interface Frase { voz: string; pantalla: string; imagen: string }
export const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function frasesDe(g: Pick<Guion, "ganchos" | "elegido" | "cuerpo" | "cierre">): Frase[] {
  const gancho = (g.ganchos[g.elegido] ?? "").trim(), xs = g.cuerpo.map(({ voz, pantalla, imagen }) => ({ voz: voz.trim(), pantalla, imagen }));
  const primera = plano(xs[0]?.voz ?? ""), k = plano(gancho);
  if (gancho && xs.length && !primera.startsWith(k)) {
    const otro = g.ganchos.find((x) => plano(x) && primera.startsWith(plano(x))); // la primera frase era otro de los ganchos: se cambia por el elegido
    if (otro && plano(otro) === primera) xs[0] = { ...xs[0]!, voz: gancho };
    else if (otro && plano(otro)) { const n = otro.trim().split(/\s+/).length; xs[0] = { ...xs[0]!, voz: `${gancho} ${xs[0]!.voz.split(/\s+/).slice(n).join(" ")}`.trim() }; }
    else xs.unshift({ voz: gancho, pantalla: "", imagen: xs[0]!.imagen });
  } else if (gancho && !xs.length) xs.push({ voz: gancho, pantalla: "", imagen: "" });
  const c = g.cierre.trim(); if (c && !xs.some((x) => plano(x.voz).includes(plano(c)))) xs.push({ voz: c, pantalla: "", imagen: "Cierre: se mantiene la última imagen con la petición." });
  return xs.filter((x) => x.voz);
}
export const paraLeer = (g: Pick<Guion, "ganchos" | "elegido" | "cuerpo" | "cierre">) => frasesDe(g).map((x) => x.voz).join("\n\n");
export const palabrasDe = (g: Pick<Guion, "ganchos" | "elegido" | "cuerpo" | "cierre">) => paraLeer(g).split(/\s+/).filter(Boolean).length;
/** Segundos que dura leído, a unas 2,6 palabras por segundo. */
export const duraDe = (g: Pick<Guion, "ganchos" | "elegido" | "cuerpo" | "cierre">) => Math.round(palabrasDe(g) / 2.6);

/** Para saber si alguien lo ha cambiado mientras lo editabas. */
export const marcaGuion = (g: Pick<Guion, "ganchos" | "elegido" | "cuerpo" | "cierre">) => JSON.stringify([g.ganchos, g.elegido, g.cuerpo.map((x) => [x.voz, x.pantalla, x.imagen]), g.cierre]);
const ROTULO = /^(voz|locuci[oó]n|locutor|narrador|f[eé]lix|gancho|hook|cierre|cta|guion|audio)\s*:\s*/i, SE_LEE = /^(pantalla|texto|texto en pantalla|r[oó]tulo|se lee)\s*:\s*/i, SE_VE = /^(imagen|plano|escena|se ve|visual|v[ií]deo)\s*:\s*/i;
/**
 * Un texto pegado se parte en frases que se dicen de un tirón. La primera es el gancho y, si hay más de dos, la última es el cierre.
 * Los precios y las webs no se cortan, y lo que va entre corchetes o detrás de «PANTALLA:» o «IMAGEN:» no se dice en voz alta.
 */
export function desdeTexto(texto: string) {
  const xs: Frase[] = [];
  for (const l of texto.replace(/\r/g, "").split(/\n+/)) {
    let t = l.trim().replace(/^(?:[-–—•*]+|\d{1,2}[.)])\s+/, "").replace(/^[*_#]+|[*_]+$/g, "").trim(); const ve = [...t.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]!.trim()).join(". "); t = t.replace(/\s*\[[^\]]*\]\s*/g, " ").trim();
    const u = xs.at(-1); if (SE_LEE.test(t)) { if (u) u.pantalla = [u.pantalla, t.replace(SE_LEE, "")].filter(Boolean).join(" "); continue; } if (SE_VE.test(t)) { if (u) u.imagen = [u.imagen, t.replace(SE_VE, "")].filter(Boolean).join(" "); continue; }
    const fs = t.replace(ROTULO, "").split(/(?<!(?:^|[\s«"“(¿¡])(?:Sr|Sra|Srta|Dr|Dra|D|Dña|Ud|Uds|núm|nº|pág|tel|aprox|p\. ej|etc)\.)(?<=[.!?…]["»”)]*)\s+(?=[¿¡«"“(]*[\p{Lu}\p{N}\p{Extended_Pictographic}])/u).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
    fs.forEach((voz, i) => xs.push({ voz, pantalla: "", imagen: i ? "" : ve })); if (!fs.length && ve && u) u.imagen = [u.imagen, ve].filter(Boolean).join(". ");
  }
  const cierre = xs.length > 2 ? xs.pop()!.voz : ""; return { ganchos: [xs[0]?.voz ?? ""], elegido: 0, cuerpo: xs, cierre };
}

const U = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const D = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"], C = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
export function enLetras(n: number): string {
  if (n < 30) return U[n]!; if (n < 100) return `${D[Math.floor(n / 10)]}${n % 10 ? ` y ${U[n % 10]}` : ""}`; if (n === 100) return "cien";
  if (n < 1000) return `${C[Math.floor(n / 100)]}${n % 100 ? ` ${enLetras(n % 100)}` : ""}`;
  const m = Math.floor(n / 1000), r = n % 1000; return `${m === 1 ? "mil" : `${apocope(enLetras(m))} mil`}${r ? ` ${enLetras(r)}` : ""}`;
}
const apocope = (s: string) => s.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
/** La voz lee mejor los números escritos con letras. */
export const paraVoz = (t: string) => t
  .replace(/(\d{1,2}):(\d{2})\b/g, (_, h: string, m: string) => `${enLetras(Number(h))}${Number(m) ? ` y ${enLetras(Number(m))}` : " en punto"}`)
  .replace(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\s?(?:€|euros?|%))?/g, (todo, e: string, dec: string | undefined, u: string | undefined) => {
    const n = Number(e.replaceAll(".", "")); if (n > 999_999) return todo; const eur = !!u && /€|euro/.test(u), base = enLetras(n);
    return `${eur && !dec ? apocope(base) : base}${dec ? ` ${eur ? "" : "coma "}${eur ? `con ${enLetras(Number(dec.padEnd(2, "0").slice(0, 2)))}` : enLetras(Number(dec))}` : ""}${u ? (eur ? (n === 1 && !dec ? " euro" : " euros") : " por ciento") : ""}`;
  });

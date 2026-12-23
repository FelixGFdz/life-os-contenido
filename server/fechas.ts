import { ZONA } from "./config.ts";
/** Fecha AAAA-MM-DD en hora de Madrid. */
export const dia = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export const horaDe = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONA, hour: "2-digit", hourCycle: "h23" }).format(d));
export const diaSemana = (d: Date) => {
  const n = new Intl.DateTimeFormat("en-US", { timeZone: ZONA, weekday: "short" }).format(d);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(n);
};
export const ahora = () => new Date().toISOString();
/** Instante real de una fecha y hora de Madrid, con el desfase de ese día (+01:00 o +02:00). */
export function instanteMadrid(fecha: string, hora: string): string {
  const pared = Date.parse(`${fecha}T${hora}:00Z`);
  // Dos pasadas: la segunda mira el desfase en el instante real, que es lo que cuenta los días de cambio de hora.
  const min = desfase(new Date(pared - desfase(new Date(pared)) * 60000));
  const s = min < 0 ? "-" : "+", a = Math.abs(min);
  return `${fecha}T${hora}:00${s}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}
function desfase(base: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(base).map((x) => [x.type, x.value]));
  const visto = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!);
  return Math.round((visto - base.getTime()) / 60000);
}

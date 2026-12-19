// Sample readings for Demo mode only (app/demo-mode.tsx). Only pH and EC are used; temperature and water level stay live. Shown with a "Demo data" label; never saved or sent.
// Values drift slowly inside the healthy ranges, like a well-kept lettuce reservoir:
// pH 5.9-6.2, water 20.6-21.8 C, EC 0.92-1.08 mS/cm, water 5-6 cm below the sensor.

export type DemoReading = { pH: number; temp: number; ec: number; waterDistance: number };

const wave = (t: number, periodMin: number, phase: number) => Math.sin((t / 60_000 / periodMin) * 2 * Math.PI + phase);

/** Small repeatable jitter from the time (the same second always gives the same value) */
function jitter(t: number, salt: number) {
  const x = Math.sin(Math.floor(t / 1000) * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1; // -1..1
}

const round = (v: number, places: number) => Math.round(v * 10 ** places) / 10 ** places;

export function demoReading(t = Date.now()): DemoReading {
  return {
    pH: round(6.05 + 0.12 * wave(t, 47, 0) + 0.02 * jitter(t, 1), 2),
    temp: round(21.2 + 0.55 * wave(t, 180, 1) + 0.04 * jitter(t, 2), 2),
    ec: round(1.0 + 0.07 * wave(t, 63, 2) + 0.01 * jitter(t, 3), 2),
    waterDistance: Math.round(5.5 + 0.45 * wave(t, 90, 3)),
  };
}

/** Last 24 h as 15-min points, the same shape as /api/sensor-data?hours=24 */
export function demoSeries(now = Date.now()) {
  const step = 15 * 60_000;
  const end = Math.floor(now / step) * step;
  return Array.from({ length: 96 }, (_, i) => {
    const t = end - (95 - i) * step;
    const r = demoReading(t);
    return { t: new Date(t).toISOString(), ph: r.pH, temp: r.temp, ec: r.ec, water: r.waterDistance };
  });
}

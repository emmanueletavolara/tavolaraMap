// Calcoli astronomici per l'isola di Tavolara (40.905° N, 9.705° E), senza dipendenze esterne.
// Formule basate su elementi kepleriani J2000 (Paul Schlyter / Meeus semplificato).

export const TAVOLARA_LAT = 40.905;
export const TAVOLARA_LON = 9.705;

export type Vec3 = [number, number, number];

export type SkyDirection = {
  az: number; // gradi da Nord in senso orario (0..360)
  el: number; // altezza sull'orizzonte in gradi (-90..90)
  vec: Vec3; // vettore unitario nel sistema della scena 3D (+X est, +Y su, -Z nord)
  cardinal: string;
};

export type PlanetSnapshot = {
  id: 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn';
  name: string;
  symbol: string;
  colorHex: string;
  colorRgb: Vec3;
  size: number;
  az: number;
  el: number;
  vec: Vec3;
  cardinal: string;
  visibleNow: boolean;
  magnitudeApprox: number;
  note: string;
};

export type MoonSnapshot = {
  az: number;
  el: number;
  vec: Vec3;
  cardinal: string;
  phase: number; // 0 = nuova, 0.5 = piena, 1 = nuova
  illumination: number; // 0..1
  ageDays: number;
  phaseName: string;
  emoji: string;
  waxing: boolean;
  aboveHorizon: boolean;
};

export type MeteorShower = {
  id: string;
  name: string;
  peakLabel: string;
  startMonth: number;
  startDay: number;
  peakMonth: number;
  peakDay: number;
  endMonth: number;
  endDay: number;
  zhr: number;
  radiantRaDeg: number;
  radiantDecDeg: number;
  description: string;
};

export type MeteorShowerStatus = MeteorShower & {
  active: boolean;
  isPeakWindow: boolean;
  daysToPeak: number;
  radiant: SkyDirection;
};

export type AstronomicalEvent = {
  id: string;
  dateIso: string; // YYYY-MM-DDTHH:mmZ
  kind: 'solar_eclipse' | 'lunar_eclipse' | 'solstice' | 'equinox' | 'meteor_peak';
  title: string;
  visibilityNote: string;
  magnitude?: string;
  daysFromNow: number;
  isToday: boolean;
};

export type SolarTimes = {
  sunrise: Date | null;
  sunset: Date | null;
  civilDusk: Date | null;
  astronomicalNight: Date | null;
};

export type AstronomySnapshot = {
  date: Date;
  sun: SkyDirection;
  solarTimes: SolarTimes;
  dayStageLabel: string;
  moon: MoonSnapshot;
  planets: PlanetSnapshot[];
  activeShowers: MeteorShowerStatus[];
  nextShower: MeteorShowerStatus;
  upcomingEvents: AstronomicalEvent[];
  activeEclipse: 'none' | 'solar' | 'lunar';
};

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const SYNODIC_MONTH = 29.53058867;

function norm360(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

export function azimuthToCardinal(az: number): string {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return names[Math.round(norm360(az) / 45) % 8];
}

export function azElToVec3(azDeg: number, elDeg: number): Vec3 {
  const az = azDeg * RAD;
  const el = elDeg * RAD;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

function julianDaysSinceJ2000(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5 - 2451545.0;
}

function localSiderealRad(d: number, lonDeg: number): number {
  const gmstDeg = norm360(280.46061837 + 360.98564736629 * d);
  return norm360(gmstDeg + lonDeg) * RAD;
}

function raDecToHorizontal(
  raRad: number,
  decRad: number,
  d: number,
  latDeg: number,
  lonDeg: number
): SkyDirection {
  const lst = localSiderealRad(d, lonDeg);
  const ha = lst - raRad;
  const lat = latDeg * RAD;
  const sinEl = Math.sin(lat) * Math.sin(decRad) + Math.cos(lat) * Math.cos(decRad) * Math.cos(ha);
  const el = Math.asin(Math.max(-1, Math.min(1, sinEl)));
  const az = Math.atan2(
    -Math.sin(ha),
    Math.tan(decRad) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha)
  );
  const azDeg = norm360(az * DEG);
  const elDeg = el * DEG;
  return {
    az: azDeg,
    el: elDeg,
    vec: azElToVec3(azDeg, elDeg),
    cardinal: azimuthToCardinal(azDeg),
  };
}

function sunEcliptic(d: number): { lonRad: number; raRad: number; decRad: number; r: number } {
  const w = norm360(282.9404 + 4.70935e-5 * d) * RAD;
  const e = 0.016709 - 1.151e-9 * d;
  const M = norm360(356.047 + 0.9856002585 * d) * RAD;
  const E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
  const xv = Math.cos(E) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv);
  const r = Math.hypot(xv, yv);
  const lonRad = v + w;
  const eps = (23.4393 - 3.563e-7 * d) * RAD;
  const xs = r * Math.cos(lonRad);
  const ys = r * Math.sin(lonRad);
  const ye = ys * Math.cos(eps);
  const ze = ys * Math.sin(eps);
  const raRad = Math.atan2(ye, xs);
  const decRad = Math.atan2(ze, Math.hypot(xs, ye));
  return { lonRad, raRad, decRad, r };
}

export function getSunDirection(
  date: Date,
  lat: number = TAVOLARA_LAT,
  lon: number = TAVOLARA_LON
): SkyDirection {
  const d = julianDaysSinceJ2000(date);
  const s = sunEcliptic(d);
  return raDecToHorizontal(s.raRad, s.decRad, d, lat, lon);
}

function findCrossing(
  startMs: number,
  endMs: number,
  thresholdDeg: number,
  rising: boolean,
  lat: number,
  lon: number
): Date | null {
  const steps = 48;
  const stepMs = (endMs - startMs) / steps;
  let prevT = startMs;
  let prevEl = getSunDirection(new Date(prevT), lat, lon).el - thresholdDeg;

  for (let i = 1; i <= steps; i += 1) {
    const curT = startMs + i * stepMs;
    const curEl = getSunDirection(new Date(curT), lat, lon).el - thresholdDeg;
    const crossed = rising ? prevEl <= 0 && curEl >= 0 : prevEl >= 0 && curEl <= 0;
    if (crossed) {
      let lo = prevT;
      let hi = curT;
      for (let iter = 0; iter < 12; iter += 1) {
        const mid = (lo + hi) / 2;
        const midEl = getSunDirection(new Date(mid), lat, lon).el - thresholdDeg;
        if ((rising && midEl < 0) || (!rising && midEl > 0)) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      return new Date(Math.round((lo + hi) / 2));
    }
    prevT = curT;
    prevEl = curEl;
  }
  return null;
}

export function computeSolarTimes(
  date: Date,
  lat: number = TAVOLARA_LAT,
  lon: number = TAVOLARA_LON
): SolarTimes {
  // Giornata centrata sul mezzogiorno solare locale (~12:00 UTC - lon/15h)
  const dayUtcStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0);
  const startMs = dayUtcStart;
  const endMs = dayUtcStart + 24 * 3600 * 1000;
  return {
    sunrise: findCrossing(startMs, endMs, -0.833, true, lat, lon),
    sunset: findCrossing(startMs, endMs, -0.833, false, lat, lon),
    civilDusk: findCrossing(startMs, endMs, -6, false, lat, lon),
    astronomicalNight: findCrossing(startMs, endMs, -12, false, lat, lon),
  };
}

export function getMoonSnapshot(
  date: Date,
  lat: number = TAVOLARA_LAT,
  lon: number = TAVOLARA_LON
): MoonSnapshot {
  const d = julianDaysSinceJ2000(date);
  // Elementi lunari semplificati (Meeus / Schlyter)
  const L = norm360(218.316 + 13.176396 * d) * RAD;
  const M = norm360(134.963 + 13.064993 * d) * RAD;
  const F = norm360(93.272 + 13.22935 * d) * RAD;

  const lonEcl = L + 6.289 * RAD * Math.sin(M);
  const latEcl = 5.128 * RAD * Math.sin(F);
  const eps = (23.4393 - 3.563e-7 * d) * RAD;

  const x = Math.cos(latEcl) * Math.cos(lonEcl);
  const y = Math.cos(latEcl) * Math.sin(lonEcl);
  const z = Math.sin(latEcl);

  const ye = y * Math.cos(eps) - z * Math.sin(eps);
  const ze = y * Math.sin(eps) + z * Math.cos(eps);

  const raRad = Math.atan2(ye, x);
  const decRad = Math.atan2(ze, Math.hypot(x, ye));
  const dir = raDecToHorizontal(raRad, decRad, d, lat, lon);

  // Fase lunare rispetto al Sole
  const sun = sunEcliptic(d);
  const elongDeg = norm360((lonEcl - sun.lonRad) * DEG);
  const phase = elongDeg / 360;
  const illumination = (1 - Math.cos(elongDeg * RAD)) / 2;
  const ageDays = phase * SYNODIC_MONTH;
  const waxing = phase < 0.5;

  let phaseName = 'Luna nuova';
  let emoji = '🌑';
  if (phase < 0.03 || phase >= 0.97) {
    phaseName = 'Luna nuova';
    emoji = '🌑';
  } else if (phase < 0.22) {
    phaseName = 'Luna crescente';
    emoji = '🌒';
  } else if (phase < 0.28) {
    phaseName = 'Primo quarto';
    emoji = '🌓';
  } else if (phase < 0.47) {
    phaseName = 'Gibbosa crescente';
    emoji = '🌔';
  } else if (phase < 0.53) {
    phaseName = 'Luna piena';
    emoji = '🌕';
  } else if (phase < 0.72) {
    phaseName = 'Gibbosa calante';
    emoji = '🌖';
  } else if (phase < 0.78) {
    phaseName = 'Ultimo quarto';
    emoji = '🌗';
  } else {
    phaseName = 'Luna calante';
    emoji = '🌘';
  }

  return {
    ...dir,
    phase,
    illumination,
    ageDays,
    phaseName,
    emoji,
    waxing,
    aboveHorizon: dir.el > 0.5,
  };
}

type OrbitalElements = {
  id: PlanetSnapshot['id'];
  name: string;
  symbol: string;
  colorHex: string;
  colorRgb: Vec3;
  size: number;
  magnitudeApprox: number;
  note: string;
  N0: number;
  N1: number;
  i0: number;
  i1: number;
  w0: number;
  w1: number;
  a0: number;
  a1: number;
  e0: number;
  e1: number;
  M0: number;
  M1: number;
};

// Elementi orbitali kepleriani rispetto a d = giorni da 2000-01-01 12:00 UTC (Paul Schlyter)
const PLANET_ELEMENTS: OrbitalElements[] = [
  {
    id: 'mercury',
    name: 'Mercurio',
    symbol: '☿',
    colorHex: '#d4dce6',
    colorRgb: [0.83, 0.86, 0.9],
    size: 0.9,
    magnitudeApprox: 0.0,
    note: 'Basso sull’orizzonte vicino al Sole all’alba o al tramonto.',
    N0: 48.3313,
    N1: 3.24587e-5,
    i0: 7.0047,
    i1: 5.0e-8,
    w0: 29.1241,
    w1: 1.01444e-5,
    a0: 0.387098,
    a1: 0,
    e0: 0.205635,
    e1: 5.59e-10,
    M0: 168.6562,
    M1: 4.0923344368,
  },
  {
    id: 'venus',
    name: 'Venere',
    symbol: '♀',
    colorHex: '#fff4cf',
    colorRgb: [1.0, 0.96, 0.81],
    size: 1.5,
    magnitudeApprox: -4.0,
    note: 'L’astro più brillante dopo Sole e Luna.',
    N0: 76.6799,
    N1: 2.4659e-5,
    i0: 3.3946,
    i1: 2.75e-8,
    w0: 54.891,
    w1: 1.38374e-5,
    a0: 0.72333,
    a1: 0,
    e0: 0.006773,
    e1: -1.302e-9,
    M0: 48.0052,
    M1: 1.6021302244,
  },
  {
    id: 'mars',
    name: 'Marte',
    symbol: '♂',
    colorHex: '#ff8a65',
    colorRgb: [1.0, 0.54, 0.4],
    size: 1.15,
    magnitudeApprox: 0.5,
    note: 'Riconoscibile per la caratteristica luce rossastra.',
    N0: 49.5574,
    N1: 2.11081e-5,
    i0: 1.8497,
    i1: -1.78e-8,
    w0: 286.5016,
    w1: 2.92961e-5,
    a0: 1.523688,
    a1: 0,
    e0: 0.093405,
    e1: 2.516e-9,
    M0: 18.6021,
    M1: 0.5240207766,
  },
  {
    id: 'jupiter',
    name: 'Giove',
    symbol: '♃',
    colorHex: '#ffe3b3',
    colorRgb: [1.0, 0.89, 0.7],
    size: 1.4,
    magnitudeApprox: -2.4,
    note: 'Molto luminoso, luce ferma bianco-crema.',
    N0: 100.4542,
    N1: 2.76854e-5,
    i0: 1.303,
    i1: -1.557e-7,
    w0: 273.8777,
    w1: 1.64505e-5,
    a0: 5.20256,
    a1: 0,
    e0: 0.048498,
    e1: 4.469e-9,
    M0: 19.895,
    M1: 0.0830853001,
  },
  {
    id: 'saturn',
    name: 'Saturno',
    symbol: '♄',
    colorHex: '#f5d796',
    colorRgb: [0.96, 0.84, 0.59],
    size: 1.2,
    magnitudeApprox: 0.6,
    note: 'Luce dorata e calma, splendido al telescopio con gli anelli.',
    N0: 113.6634,
    N1: 2.3898e-5,
    i0: 2.4886,
    i1: -1.081e-7,
    w0: 339.3939,
    w1: 2.97661e-5,
    a0: 9.55475,
    a1: 0,
    e0: 0.055546,
    e1: -9.499e-9,
    M0: 316.967,
    M1: 0.0334442282,
  },
];

export function getPlanetsSnapshot(
  date: Date,
  lat: number = TAVOLARA_LAT,
  lon: number = TAVOLARA_LON
): PlanetSnapshot[] {
  // Gli elementi di Schlyter usano epoca 2000-01-00 00:00 UTC (d + 1.5 rispetto a J2000.0)
  const dJ2000 = julianDaysSinceJ2000(date);
  const d = dJ2000 + 1.5;
  const sun = sunEcliptic(dJ2000);
  const xs = sun.r * Math.cos(sun.lonRad);
  const ys = sun.r * Math.sin(sun.lonRad);
  const eps = (23.4393 - 3.563e-7 * d) * RAD;

  return PLANET_ELEMENTS.map((p) => {
    const N = norm360(p.N0 + p.N1 * d) * RAD;
    const i = (p.i0 + p.i1 * d) * RAD;
    const w = norm360(p.w0 + p.w1 * d) * RAD;
    const a = p.a0 + p.a1 * d;
    const e = p.e0 + p.e1 * d;
    const M = norm360(p.M0 + p.M1 * d) * RAD;

    // Equazione di Keplero (3 iterazioni Newton)
    let E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
    for (let iter = 0; iter < 3; iter += 1) {
      E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    }

    const xv = a * (Math.cos(E) - e);
    const yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const v = Math.atan2(yv, xv);
    const r = Math.hypot(xv, yv);

    const xh = r * (Math.cos(N) * Math.cos(v + w) - Math.sin(N) * Math.sin(v + w) * Math.cos(i));
    const yh = r * (Math.sin(N) * Math.cos(v + w) + Math.cos(N) * Math.sin(v + w) * Math.cos(i));
    const zh = r * Math.sin(v + w) * Math.sin(i);

    // Coordinate geocentriche eclittiche -> equatoriali
    const xg = xh + xs;
    const yg = yh + ys;
    const zg = zh;

    const xeq = xg;
    const yeq = yg * Math.cos(eps) - zg * Math.sin(eps);
    const zeq = yg * Math.sin(eps) + zg * Math.cos(eps);

    const raRad = Math.atan2(yeq, xeq);
    const decRad = Math.atan2(zeq, Math.hypot(xeq, yeq));
    const dir = raDecToHorizontal(raRad, decRad, dJ2000, lat, lon);

    return {
      id: p.id,
      name: p.name,
      symbol: p.symbol,
      colorHex: p.colorHex,
      colorRgb: p.colorRgb,
      size: p.size,
      az: dir.az,
      el: dir.el,
      vec: dir.vec,
      cardinal: dir.cardinal,
      visibleNow: dir.el > 2,
      magnitudeApprox: p.magnitudeApprox,
      note: p.note,
    };
  });
}

const METEOR_SHOWERS: MeteorShower[] = [
  {
    id: 'quadrantids',
    name: 'Quadrantidi',
    peakLabel: '3–4 gennaio',
    startMonth: 1,
    startDay: 1,
    peakMonth: 1,
    peakDay: 3,
    endMonth: 1,
    endDay: 6,
    zhr: 80,
    radiantRaDeg: 230,
    radiantDecDeg: 49,
    description: 'Sciame invernale intenso ma breve, ideale prima dell’alba.',
  },
  {
    id: 'lyrids',
    name: 'Liridi',
    peakLabel: '22 aprile',
    startMonth: 4,
    startDay: 16,
    peakMonth: 4,
    peakDay: 22,
    endMonth: 4,
    endDay: 25,
    zhr: 18,
    radiantRaDeg: 271,
    radiantDecDeg: 34,
    description: 'Meteore veloci e luminose della primavera.',
  },
  {
    id: 'eta_aquariids',
    name: 'Eta Aquaridi',
    peakLabel: '5–6 maggio',
    startMonth: 4,
    startDay: 19,
    peakMonth: 5,
    peakDay: 6,
    endMonth: 5,
    endDay: 28,
    zhr: 50,
    radiantRaDeg: 338,
    radiantDecDeg: -1,
    description: 'Detriti della cometa di Halley, osservabili verso est prima dell’alba.',
  },
  {
    id: 'delta_aquariids',
    name: 'Delta Aquaridi',
    peakLabel: '29–30 luglio',
    startMonth: 7,
    startDay: 12,
    peakMonth: 7,
    peakDay: 30,
    endMonth: 8,
    endDay: 23,
    zhr: 20,
    radiantRaDeg: 340,
    radiantDecDeg: -16,
    description: 'Sciame estivo visibile a sud sopra il mare di Tavolara.',
  },
  {
    id: 'perseids',
    name: 'Perseidi (San Lorenzo)',
    peakLabel: '12–13 agosto',
    startMonth: 7,
    startDay: 17,
    peakMonth: 8,
    peakDay: 12,
    endMonth: 8,
    endDay: 24,
    zhr: 100,
    radiantRaDeg: 48,
    radiantDecDeg: 58,
    description: 'Lo sciame estivo più spettacolare dell’anno, con scie lunghe e frequenti.',
  },
  {
    id: 'orionids',
    name: 'Orionidi',
    peakLabel: '21–22 ottobre',
    startMonth: 10,
    startDay: 2,
    peakMonth: 10,
    peakDay: 21,
    endMonth: 11,
    endDay: 7,
    zhr: 20,
    radiantRaDeg: 95,
    radiantDecDeg: 16,
    description: 'Sciame autunnale legato alla cometa di Halley, molto rapido.',
  },
  {
    id: 'leonids',
    name: 'Leonidi',
    peakLabel: '17–18 novembre',
    startMonth: 11,
    startDay: 6,
    peakMonth: 11,
    peakDay: 17,
    endMonth: 11,
    endDay: 30,
    zhr: 15,
    radiantRaDeg: 152,
    radiantDecDeg: 22,
    description: 'Meteore molto veloci nelle ore che precedono l’alba.',
  },
  {
    id: 'geminids',
    name: 'Geminidi',
    peakLabel: '13–14 dicembre',
    startMonth: 12,
    startDay: 4,
    peakMonth: 12,
    peakDay: 14,
    endMonth: 12,
    endDay: 20,
    zhr: 120,
    radiantRaDeg: 112,
    radiantDecDeg: 33,
    description: 'Uno degli sciami più ricchi dell’anno, con meteore lente e colorate.',
  },
  {
    id: 'ursids',
    name: 'Ursidi',
    peakLabel: '22 dicembre',
    startMonth: 12,
    startDay: 17,
    peakMonth: 12,
    peakDay: 22,
    endMonth: 12,
    endDay: 26,
    zhr: 10,
    radiantRaDeg: 217,
    radiantDecDeg: 76,
    description: 'Piccolo sciame circumpolare del solstizio d’inverno.',
  },
];

function dayOfYear(month: number, day: number): number {
  const daysBefore = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  return (daysBefore[month - 1] ?? 0) + day;
}

export function getMeteorShowersStatus(
  date: Date,
  lat: number = TAVOLARA_LAT,
  lon: number = TAVOLARA_LON
): { active: MeteorShowerStatus[]; next: MeteorShowerStatus } {
  const dJ2000 = julianDaysSinceJ2000(date);
  const todayDoy = dayOfYear(date.getUTCMonth() + 1, date.getUTCDate());

  const evaluated: MeteorShowerStatus[] = METEOR_SHOWERS.map((s) => {
    const startDoy = dayOfYear(s.startMonth, s.startDay);
    const peakDoy = dayOfYear(s.peakMonth, s.peakDay);
    const endDoy = dayOfYear(s.endMonth, s.endDay);
    const active = todayDoy >= startDoy && todayDoy <= endDoy;

    let daysToPeak = peakDoy - todayDoy;
    if (daysToPeak < -2) {
      daysToPeak += 365;
    }
    const isPeakWindow = Math.abs(peakDoy - todayDoy) <= 2;
    const radiant = raDecToHorizontal(s.radiantRaDeg * RAD, s.radiantDecDeg * RAD, dJ2000, lat, lon);

    return {
      ...s,
      active,
      isPeakWindow,
      daysToPeak,
      radiant,
    };
  });

  const active = evaluated.filter((s) => s.active);
  const next = [...evaluated].sort((a, b) => a.daysToPeak - b.daysToPeak)[0];
  return { active, next };
}

type RawAstronomicalEvent = Omit<AstronomicalEvent, 'daysFromNow' | 'isToday'>;

// Eclissi reali visibili dalla Sardegna / Tavolara e stagioni astronomiche (2026–2028)
const ASTRONOMICAL_EVENTS: RawAstronomicalEvent[] = [
  {
    id: 'ecl-sol-2026-08-12',
    dateIso: '2026-08-12T18:15:00Z',
    kind: 'solar_eclipse',
    title: 'Eclissi solare parziale profonda (~93%)',
    visibilityNote: 'Visibile in Sardegna al tramonto verso ovest-nord-ovest.',
    magnitude: '93%',
  },
  {
    id: 'ecl-lun-2026-08-28',
    dateIso: '2026-08-28T04:13:00Z',
    kind: 'lunar_eclipse',
    title: 'Eclissi lunare parziale profonda',
    visibilityNote: 'Visibile da Tavolara prima dell’alba, Luna quasi completamente in ombra.',
    magnitude: '93%',
  },
  {
    id: 'solstice-winter-2026',
    dateIso: '2026-12-21T20:50:00Z',
    kind: 'solstice',
    title: 'Solstizio d’inverno',
    visibilityNote: 'La notte più lunga dell’anno: ideale per osservare il cielo stellato.',
  },
  {
    id: 'ecl-lun-2027-02-20',
    dateIso: '2027-02-20T23:13:00Z',
    kind: 'lunar_eclipse',
    title: 'Eclissi lunare di penombra',
    visibilityNote: 'Visibile per tutta la sera sopra Tavolara con leggero oscuramento lunare.',
  },
  {
    id: 'equinox-spring-2027',
    dateIso: '2027-03-20T14:24:00Z',
    kind: 'equinox',
    title: 'Equinozio di primavera',
    visibilityNote: 'Giorno e notte hanno la stessa durata.',
  },
  {
    id: 'solstice-summer-2027',
    dateIso: '2027-06-21T08:10:00Z',
    kind: 'solstice',
    title: 'Solstizio d’estate',
    visibilityNote: 'Il giorno più lungo dell’anno e il Sole più alto su Tavolara.',
  },
  {
    id: 'ecl-sol-2027-08-02',
    dateIso: '2027-08-02T09:10:00Z',
    kind: 'solar_eclipse',
    title: 'Eclissi solare parziale (~82%)',
    visibilityNote: 'Evento eccezionale visibile in mattinata dalla Sardegna (usare filtri certificati).',
    magnitude: '82%',
  },
  {
    id: 'equinox-autumn-2027',
    dateIso: '2027-09-23T00:01:00Z',
    kind: 'equinox',
    title: 'Equinozio d’autunno',
    visibilityNote: 'Inizio dell’autunno astronomico.',
  },
  {
    id: 'solstice-winter-2027',
    dateIso: '2027-12-22T02:42:00Z',
    kind: 'solstice',
    title: 'Solstizio d’inverno',
    visibilityNote: 'Notte più lunga dell’anno per l’osservazione celeste.',
  },
  {
    id: 'ecl-lun-2028-01-12',
    dateIso: '2028-01-12T04:13:00Z',
    kind: 'lunar_eclipse',
    title: 'Eclissi lunare parziale',
    visibilityNote: 'Visibile dalla Sardegna prima dell’alba.',
  },
  {
    id: 'ecl-lun-2028-07-06',
    dateIso: '2028-07-06T18:20:00Z',
    kind: 'lunar_eclipse',
    title: 'Eclissi lunare parziale',
    visibilityNote: 'Visibile al sorgere della Luna a est-sud-est sopra il mare.',
  },
];

export function getUpcomingEvents(date: Date, limit = 5): {
  events: AstronomicalEvent[];
  activeEclipse: 'none' | 'solar' | 'lunar';
} {
  const nowMs = date.getTime();
  let activeEclipse: 'none' | 'solar' | 'lunar' = 'none';

  const events: AstronomicalEvent[] = ASTRONOMICAL_EVENTS.map((ev) => {
    const evMs = new Date(ev.dateIso).getTime();
    const diffHours = (evMs - nowMs) / 3600000;
    const daysFromNow = Math.round((evMs - nowMs) / 86400000);
    const isToday = Math.abs(diffHours) <= 12;

    if (Math.abs(diffHours) <= 2.5) {
      if (ev.kind === 'solar_eclipse') activeEclipse = 'solar';
      if (ev.kind === 'lunar_eclipse') activeEclipse = 'lunar';
    }

    return {
      ...ev,
      daysFromNow,
      isToday,
    };
  })
    .filter((ev) => ev.daysFromNow >= -1)
    .sort((a, b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime())
    .slice(0, limit);

  return { events, activeEclipse };
}

export function getDayStageLabel(sunEl: number): string {
  if (sunEl >= 10) return 'Giorno';
  if (sunEl >= 0) return 'Ora d’oro';
  if (sunEl >= -6) return 'Crepuscolo civile';
  if (sunEl >= -12) return 'Crepuscolo nautico';
  return 'Notte astronomica';
}

export function getStargazingQuality(
  cloudCover: number | null | undefined,
  moonIllumination: number,
  moonAboveHorizon: boolean
): { label: string; color: string; detail: string } {
  const cc = typeof cloudCover === 'number' && Number.isFinite(cloudCover) ? cloudCover : 0.25;
  if (cc >= 0.75) {
    return {
      label: 'Coperto',
      color: '#64748b',
      detail: 'Nubi estese: stelle e pianeti difficili da osservare.',
    };
  }
  if (cc >= 0.4) {
    return {
      label: 'Variabile',
      color: '#d97706',
      detail: 'Schiarite parziali: visibili Luna e i pianeti più luminosi.',
    };
  }
  if (moonAboveHorizon && moonIllumination > 0.75) {
    return {
      label: 'Buono (Luna luminosa)',
      color: '#2563eb',
      detail: 'Cielo limpido: ottimi Luna e pianeti, stelle deboli attenuate dal chiaro lunare.',
    };
  }
  return {
    label: 'Ottimo per le stelle',
    color: '#16a34a',
    detail: 'Cielo limpido e scuro sopra Tavolara: ideale per stelle, pianeti e meteore.',
  };
}

export function computeAstronomy(
  date: Date = new Date(),
  lat: number = TAVOLARA_LAT,
  lon: number = TAVOLARA_LON
): AstronomySnapshot {
  const sun = getSunDirection(date, lat, lon);
  const solarTimes = computeSolarTimes(date, lat, lon);
  const moon = getMoonSnapshot(date, lat, lon);
  const planets = getPlanetsSnapshot(date, lat, lon);
  const showers = getMeteorShowersStatus(date, lat, lon);
  const { events, activeEclipse } = getUpcomingEvents(date, 5);

  return {
    date,
    sun,
    solarTimes,
    dayStageLabel: getDayStageLabel(sun.el),
    moon,
    planets,
    activeShowers: showers.active,
    nextShower: showers.next,
    upcomingEvents: events,
    activeEclipse,
  };
}

export function formatRomeTime(date: Date | null): string {
  if (!date) return 'n.d.';
  return date.toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Rome',
  });
}

export function formatRomeDate(iso: string): string {
  return new Date(iso).toLocaleDateString('it-IT', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Rome',
  });
}

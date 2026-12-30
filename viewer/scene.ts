// Tavolara 3D — motore di scena WebGL1 senza dipendenze (meteo + astronomia)
import {
  AstronomySnapshot,
  computeAstronomy,
  TAVOLARA_LAT,
  TAVOLARA_LON,
} from '../utils/astronomy';

export type Vec3 = [number, number, number];
export type EyeAlert = { code?: string; level?: string; label_it?: string };
export type EyeState = {
  computed_at: string; sky_class: string | null; cloud_cover: number | null; visibility_index: number | null;
  visibility_class: string | null; haze_index: number | null; sea_state: string | null; wind_speed_kn: number | null;
  wind_gust_kn: number | null; wind_dir_deg: number | null; temperature_c: number | null; humidity_pct: number | null;
  pressure_hpa: number | null; rain: boolean | null; thunder: boolean | null; alerts: EyeAlert[] | null; summary_it: string | null;
};

export type EclipseMode = 'none' | 'solar' | 'lunar';

export type AstroPlanetVisual = {
  id: string;
  label: string;
  vec: Vec3;
  color: Vec3;
  size: number;
  el: number;
};

export type AstroVisual = {
  moon: Vec3;
  moonEl: number;
  moonIllum: number;
  moonLabel: string;
  planets: AstroPlanetVisual[];
  meteorRate: number; // 0 = spente, 0.3..1.5 = intensità scie
  meteorRadiant: Vec3;
  solarEclipse: number; // 0..1
  lunarEclipse: number; // 0..1
  showCelestialLabels: boolean;
  siderealRad: number;
};

export type Visual = {
  cloud: number; overcast: number; fog: number; haze: number; wave: number; chop: number;
  windKn: number; windDir: number; rain: number; thunder: boolean; sun: Vec3; sunEl: number;
  astro: AstroVisual;
};

export type VisualOptions = {
  date?: Date;
  eclipseOverride?: EclipseMode;
  forceMeteors?: boolean;
  showCelestialLabels?: boolean;
  astronomy?: AstronomySnapshot;
};

export type Marker = { n: string; name: string; lat: number; lon: number; kind: 'webcam' | 'stazione' };
export type Place = { name: string; lat: number; lon: number; big?: boolean; lift?: number };

export const GRID = { bbox: [9.48, 40.74, 9.82, 41.04], W: 220, H: 256, dbbox: [9.655, 40.845, 9.795, 40.93], DW: 330, DH: 265, hmax: 810 };
export const EX = 1.5;
const LAT0 = TAVOLARA_LAT, LON0 = TAVOLARA_LON;
const KX = 111.32 * Math.cos((LAT0 * Math.PI) / 180), KY = 110.95;

export const PLACES: Place[] = [
  { name: 'Tavolara', lat: 40.8997, lon: 9.7005, big: true, lift: 0.25 },
  { name: 'Molara', lat: 40.8682, lon: 9.7256, big: true, lift: 0.2 },
  { name: 'Porto San Paolo', lat: 40.87631, lon: 9.62949 },
  { name: 'Golfo Aranci', lat: 41.00648, lon: 9.61453 },
  { name: 'San Teodoro', lat: 40.77164, lon: 9.67042 },
  { name: 'Capo Coda Cavallo', lat: 40.83904, lon: 9.71319 },
  { name: 'Capo Ceraso', lat: 40.91546, lon: 9.63903 },
];
export const MARKERS: Marker[] = [
  { n: '1', name: 'Tavolara, Cala Tramontana (webcam e stazione AMP)', lat: 40.8945, lon: 9.6839, kind: 'webcam' },
  { n: '2', name: 'Porto San Paolo, Porto Taverna (Skyline)', lat: 40.86, lon: 9.652, kind: 'webcam' },
  { n: '3', name: 'Porto Taverna (Panoramicams)', lat: 40.858, lon: 9.66, kind: 'webcam' },
  { n: '5', name: 'San Teodoro, La Cinta', lat: 40.808, lon: 9.683, kind: 'webcam' },
  { n: '7', name: 'Golfo Aranci, Terza Spiaggia', lat: 40.993, lon: 9.627, kind: 'webcam' },
  { n: '8', name: 'Golfo Aranci, Spiaggia Bianca (ferma dal 2 dicembre)', lat: 40.9935, lon: 9.6195, kind: 'webcam' },
  { n: '9', name: 'Golfo Aranci, Cala Sabina', lat: 40.9925, lon: 9.5905, kind: 'webcam' },
  { n: '10', name: 'Marina di Costa Corallina (Vedetta)', lat: 40.882, lon: 9.626, kind: 'webcam' },
  { n: '11', name: 'Marina Maria (Vedetta)', lat: 40.9, lon: 9.585, kind: 'webcam' },
  { n: 'M', name: 'Aeroporto di Olbia, METAR LIEO', lat: 40.899, lon: 9.518, kind: 'stazione' },
];

export function toXZ(lon: number, lat: number): [number, number] { return [(lon - LON0) * KX, -(lat - LAT0) * KY]; }

export async function decodeGrid(b64: string): Promise<Uint8Array> {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const reader = new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = []; let total = 0;
  for (;;) { const r = await reader.read(); if (r.done) break; parts.push(r.value); total += r.value.length; }
  const out = new Uint8Array(total); let off = 0; for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

// ---------- posizione del sole (NOAA, approssimata) ----------
export function sunPosition(date: Date, lat: number, lon: number): { el: number; az: number } {
  const rad = Math.PI / 180;
  const jd = date.getTime() / 86400000 + 2440587.5; const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360; const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad; const eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)); const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24; const lst = (gmst * 15 + lon) * rad;
  const ha = lst - ra; const la = lat * rad;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return { el: el / rad, az: ((az / rad) + 360) % 360 };
}

const SEA_WAVE: Record<string, number> = { calm: 0.12, rippled: 0.3, choppy: 0.6, rough: 1.0 };
const SKY_CLOUD: Record<string, number> = { clear: 0.05, partly: 0.4, overcast: 0.95, rain: 1, fog: 0.8 };

export function visualFromState(s: EyeState, options?: VisualOptions): Visual {
  const obsDate = options?.date ?? new Date();
  const astroSnap = options?.astronomy ?? computeAstronomy(obsDate, LAT0, LON0);
  const sky = s.sky_class ?? 'clear';
  const cloud = s.cloud_cover ?? SKY_CLOUD[sky] ?? 0.3;
  const vis = s.visibility_index ?? 0.7;
  const haze = s.haze_index ?? 0.2;
  const sea = s.sea_state ?? 'calm';

  const eclipseMode: EclipseMode =
    options?.eclipseOverride && options.eclipseOverride !== 'none'
      ? options.eclipseOverride
      : astroSnap.activeEclipse;

  // Durante l'anteprima di eclissi solare, assicuriamo che il Sole sia visibile sopra l'orizzonte;
  // durante l'anteprima di eclissi lunare, assicuriamo che la Luna sia visibile nel cielo notturno.
  let sunVec: Vec3 = astroSnap.sun.vec;
  let sunEl = astroSnap.sun.el;
  let moonVec: Vec3 = astroSnap.moon.vec;
  let moonEl = astroSnap.moon.el;
  let moonIllum = astroSnap.moon.illumination;

  if (options?.eclipseOverride === 'solar' && sunEl < 12) {
    sunEl = 26;
    const az = 220 * (Math.PI / 180);
    const el = sunEl * (Math.PI / 180);
    sunVec = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  }
  if (options?.eclipseOverride === 'lunar') {
    if (sunEl > -12) {
      sunEl = -18;
      sunVec = [0, -0.31, 0.95];
    }
    if (moonEl < 14) {
      moonEl = 32;
      const az = 145 * (Math.PI / 180);
      const el = moonEl * (Math.PI / 180);
      moonVec = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
    }
    moonIllum = 1;
  }

  const primaryShower = astroSnap.activeShowers[0] ?? astroSnap.nextShower;
  const baseMeteorRate = astroSnap.activeShowers.length > 0
    ? Math.min(1.2, 0.35 + primaryShower.zhr / 110)
    : 0;
  const meteorRate = options?.forceMeteors ? Math.max(0.95, baseMeteorRate) : baseMeteorRate;
  const radiantVec: Vec3 =
    primaryShower.radiant.el > 10
      ? primaryShower.radiant.vec
      : [0.35, 0.68, -0.64];

  const jd = obsDate.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const siderealRad = (((280.4606 + 360.985647 * jd + LON0) % 360) * Math.PI) / 180;

  return {
    cloud: Math.max(0, Math.min(1, cloud)),
    overcast: sky === 'overcast' || sky === 'rain' ? 1 : sky === 'fog' ? 0.7 : Math.max(0, cloud - 0.5) * 1.4,
    fog: 0.008 + 0.05 * Math.pow(1 - Math.max(0, Math.min(1, vis)), 2) + 0.01 * haze + (sky === 'fog' ? 0.05 : 0),
    haze,
    wave: SEA_WAVE[sea] ?? 0.2,
    chop: sea === 'rough' ? 1 : sea === 'choppy' ? 0.45 : 0,
    windKn: s.wind_speed_kn ?? 0,
    windDir: s.wind_dir_deg ?? 0,
    rain: s.rain ? 1 : 0,
    thunder: !!s.thunder,
    sun: sunVec,
    sunEl,
    astro: {
      moon: moonVec,
      moonEl,
      moonIllum,
      moonLabel: `${astroSnap.moon.emoji} Luna (${Math.round(moonIllum * 100)}%)`,
      planets: astroSnap.planets
        .filter((p) => p.el > 2)
        .map((p) => ({
          id: p.id,
          label: `${p.symbol} ${p.name}`,
          vec: p.vec,
          color: p.colorRgb,
          size: p.size,
          el: p.el,
        })),
      meteorRate,
      meteorRadiant: radiantVec,
      solarEclipse: eclipseMode === 'solar' ? 1 : 0,
      lunarEclipse: eclipseMode === 'lunar' ? 1 : 0,
      showCelestialLabels: options?.showCelestialLabels ?? true,
      siderealRad,
    },
  };
}

// ---------- matrici ----------
type M4 = Float32Array;
function persp(fovy: number, a: number, n: number, f: number): M4 {
  const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = t / a; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = (2 * f * n) / (n - f); return m;
}
function lookAt(e: Vec3, c: Vec3): M4 {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const m = new Float32Array(16);
  m[0] = xx; m[1] = yx; m[2] = zx; m[4] = xy; m[5] = yy; m[6] = zy; m[8] = xz; m[9] = yz; m[10] = zz;
  m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]); m[15] = 1;
  return m;
}
function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; }
  return o;
}
function inv(m: M4): M4 {
  const a = m, o = new Float32Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5];
  const b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6], b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12];
  const b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}

// ---------- terreno ----------
function ramp(h: number, slope: number): Vec3 {
  const st: [number, Vec3][] = [[-30, [0.55, 0.62, 0.6]], [2, [0.91, 0.86, 0.71]], [12, [0.66, 0.72, 0.47]], [150, [0.47, 0.6, 0.36]], [350, [0.55, 0.58, 0.42]], [600, [0.8, 0.77, 0.7]], [900, [0.88, 0.86, 0.82]]];
  let c: Vec3 = st[st.length - 1][1];
  for (let i = 0; i < st.length - 1; i++) {
    if (h <= st[i + 1][0]) { const t = Math.max(0, (h - st[i][0]) / (st[i + 1][0] - st[i][0])); const a = st[i][1], b = st[i + 1][1]; c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; break; }
  }
  const r = h > 5 ? Math.max(0, Math.min(1, (slope - 0.45) / 0.5)) : 0;
  return [c[0] * (1 - r) + 0.72 * r, c[1] * (1 - r) + 0.69 * r, c[2] * (1 - r) + 0.64 * r];
}
const decH = (v: number): number => (v > 0 ? Math.pow((v - 1) / 254, 2) * GRID.hmax : -30);

type MeshData = { pos: Float32Array; nrm: Float32Array; col: Float32Array; idx: Uint16Array };
function buildMesh(v: Uint8Array, W: number, H: number, bb: number[]): MeshData {
  const [lon0, lat0, lon1, lat1] = bb;
  const xs = new Float32Array(W), zs = new Float32Array(H);
  for (let j = 0; j < W; j++) xs[j] = (lon0 + (j / (W - 1)) * (lon1 - lon0) - LON0) * KX;
  for (let i = 0; i < H; i++) zs[i] = -(lat1 - (i / (H - 1)) * (lat1 - lat0) - LAT0) * KY;
  const Y = new Float32Array(W * H);
  for (let k = 0; k < W * H; k++) Y[k] = (decH(v[k]) / 1000) * EX;
  const keepV = new Int32Array(W * H).fill(-1); const tris: number[] = [];
  for (let i = 0; i < H - 1; i++) for (let j = 0; j < W - 1; j++) {
    const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
    if (v[a] | v[b] | v[c] | v[d]) tris.push(a, c, b, b, c, d);
  }
  let n = 0; for (const t of tris) if (keepV[t] < 0) keepV[t] = n++;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const dx = xs[1] - xs[0], dz = zs[1] - zs[0];
  for (let k = 0; k < W * H; k++) {
    const o = keepV[k]; if (o < 0) continue;
    const i = Math.floor(k / W), j = k % W;
    const yl = Y[i * W + Math.max(0, j - 1)], yr = Y[i * W + Math.min(W - 1, j + 1)];
    const yu = Y[Math.max(0, i - 1) * W + j], yd = Y[Math.min(H - 1, i + 1) * W + j];
    const gx = (yr - yl) / (2 * dx), gz = (yd - yu) / (2 * dz);
    const l = Math.hypot(gx, 1, gz);
    pos[o * 3] = xs[j]; pos[o * 3 + 1] = Y[k]; pos[o * 3 + 2] = zs[i];
    nrm[o * 3] = -gx / l; nrm[o * 3 + 1] = 1 / l; nrm[o * 3 + 2] = -gz / l;
    const c = ramp(decH(v[k]), Math.hypot(gx, gz) / EX);
    col[o * 3] = c[0]; col[o * 3 + 1] = c[1]; col[o * 3 + 2] = c[2];
  }
  const idx = new Uint16Array(tris.length); for (let t = 0; t < tris.length; t++) idx[t] = keepV[tris[t]];
  return { pos, nrm, col, idx };
}

// ---------- shader ----------
const FOG = 'uniform vec3 uFogCol; uniform float uFog; uniform vec3 uCam; uniform float uFogOff; vec3 fogit(vec3 c, vec3 w){ float d=max(length(w-uCam)-uFogOff,0.0); float f=1.0-exp(-pow(d*uFog,2.0)); return mix(c,uFogCol,f);}';
const VS_TERR = 'attribute vec3 aP; attribute vec3 aN; attribute vec3 aC; uniform mat4 uVP; varying vec3 vN; varying vec3 vC; varying vec3 vW; void main(){vN=aN;vC=aC;vW=aP;gl_Position=uVP*vec4(aP,1.0);}';
const FS_TERR = 'precision mediump float; varying vec3 vN; varying vec3 vC; varying vec3 vW; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uAmb; uniform float uWet; ' + FOG +
  ' void main(){ vec3 n=normalize(vN); float d=max(dot(n,uSun),0.0); float sky=0.6+0.4*n.y; vec3 c=vC*(uAmb*sky+uSunCol*d); c*=mix(1.0,0.78,uWet); gl_FragColor=vec4(fogit(c,vW),1.0);}';
const VS_SEA = 'attribute vec2 aP; uniform mat4 uVP; varying vec3 vW; void main(){vW=vec3(aP.x,0.0,aP.y);gl_Position=uVP*vec4(vW,1.0);}';
const FS_SEA = 'precision highp float; varying vec3 vW; uniform float uT; uniform float uWave; uniform float uChop; uniform vec2 uWind; uniform vec3 uDeep; uniform vec3 uShal; uniform vec3 uSkyR; uniform vec3 uSun; uniform vec3 uSunCol; uniform sampler2D uCoast; uniform vec4 uBB; ' + FOG +
  ' float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}' +
  ' void main(){ vec2 p=vW.xz; vec2 wd=normalize(uWind+vec2(0.0001)); vec2 wp=vec2(-wd.y,wd.x); vec2 g=vec2(0.0);' +
  ' for(int i=0;i<5;i++){ float fi=float(i); float a=(fi-2.0)*0.38; vec2 d=wd*cos(a)+wp*sin(a); float f=3.0+fi*2.7; float s=1.4+fi*0.35; g+=d*cos(dot(d,p)*f+uT*s*(1.0+uWave))*f*(0.55/(1.0+fi)); }' +
  ' float dist=length(vW-uCam); float amp=uWave*0.05/(1.0+dist*0.06); vec3 n=normalize(vec3(-g.x*amp,1.0,-g.y*amp)); vec3 V=normalize(uCam-vW);' +
  ' float fr=0.04+0.96*pow(1.0-max(dot(n,V),0.0),5.0); vec2 uv=vec2((p.x-uBB.x)/uBB.z,(p.y-uBB.y)/uBB.w); float inb=step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0); float sh=texture2D(uCoast,uv).r*inb;' +
  ' vec3 base=mix(uDeep,uShal,smoothstep(0.05,0.85,sh)); vec3 c=mix(base,uSkyR,fr*0.75); float sp=pow(max(dot(reflect(-uSun,n),V),0.0),mix(220.0,60.0,uWave)); c+=uSunCol*sp*1.2;' +
  ' float foam=smoothstep(0.78,0.95,vn(p*14.0+uT*0.6*wd)*vn(p*5.0-uT*0.2*wp))*uChop*(1.0-smoothstep(4.0,25.0,dist)); foam+=smoothstep(0.55,0.9,sh)*smoothstep(0.6,0.9,vn(p*30.0+uT))*0.25*(0.3+uWave); c=mix(c,vec3(0.95),clamp(foam,0.0,0.85));' +
  ' gl_FragColor=vec4(fogit(c,vW),0.93);}';
const VS_SKY = 'attribute vec2 aP; varying vec2 vP; void main(){vP=aP;gl_Position=vec4(aP,0.9999,1.0);}';
const FS_SKY =
  'precision highp float; varying vec2 vP; uniform mat4 uInv; uniform vec3 uCam; uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uSunVis; uniform float uFlash; uniform vec3 uFogC;' +
  ' uniform vec3 uMoon; uniform float uMoonVis; uniform float uMoonIllum; uniform float uStarVis; uniform float uTime; uniform float uSidereal; uniform float uSolarEcl; uniform float uLunarEcl;' +
  ' float h31(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }' +
  ' void main(){ vec4 w=uInv*vec4(vP,1.0,1.0); vec3 d=normalize(w.xyz/w.w-uCam); float h=d.y;' +
  ' vec3 c=mix(uHor,uZen,pow(clamp(h,0.0,1.0),0.55)); c=mix(uFogC,c,smoothstep(-0.01,0.12,h));' +
  // Volta stellata e Via Lattea
  ' if(uStarVis>0.01 && h>0.01){' +
  '   float cs=cos(uSidereal), sn=sin(uSidereal); vec3 sr=vec3(d.x*cs-d.z*sn, d.y, d.x*sn+d.z*cs);' +
  '   vec3 cell=floor(sr*165.0); vec3 f=fract(sr*165.0)-0.5; float rnd=h31(cell);' +
  '   if(rnd>0.972){ float rad=length(f); float b=smoothstep(0.32,0.02,rad); float tw=0.78+0.22*sin(uTime*(1.6+fract(rnd*73.1)*3.2)+rnd*62.8);' +
  '     vec3 scol=mix(vec3(0.76,0.86,1.0), vec3(1.0,0.92,0.78), fract(rnd*19.7));' +
  '     c+=scol*b*tw*uStarVis*smoothstep(0.02,0.22,h)*(0.55+0.95*fract(rnd*41.3)); }' +
  '   float mw=exp(-pow(dot(sr,normalize(vec3(0.55,0.62,0.56)))*4.5,2.0));' +
  '   c+=vec3(0.09,0.11,0.18)*mw*uStarVis*smoothstep(0.05,0.35,h);' +
  ' }' +
  // Sole ed eventuale eclissi solare
  ' float s=max(dot(d,uSun),0.0);' +
  ' if(uSolarEcl>0.5){' +
  '   float disc=smoothstep(0.9990,0.99945,s); float corona=exp(-max(0.0,1.0-s)*1800.0)*1.35 + pow(s,28.0)*0.32;' +
  '   c+=vec3(1.0,0.88,0.68)*corona*uSunVis; c=mix(c,vec3(0.01,0.015,0.03),disc*uSunVis);' +
  ' } else {' +
  '   c+=uSunCol*(smoothstep(0.9993,0.9997,s)*1.6+pow(s,12.0)*0.22)*uSunVis;' +
  ' }' +
  // Luna con fase reale ed eventuale eclissi lunare ("Luna rossa")
  ' if(uMoonVis>0.01){' +
  '   float m=max(dot(d,uMoon),0.0); float mDisc=smoothstep(0.99915,0.99945,m); float mHalo=pow(m,42.0)*0.16*max(0.18,uMoonIllum);' +
  '   vec3 mRight=normalize(cross(vec3(0.0,1.0,0.0),uMoon)+vec3(0.0001)); vec3 mUp=cross(uMoon,mRight);' +
  '   vec2 mo=vec2(dot(d-uMoon,mRight),dot(d-uMoon,mUp))/0.036; float mz=sqrt(max(0.0,1.0-dot(mo,mo)));' +
  '   vec3 mNorm=normalize(mRight*mo.x+mUp*mo.y-uMoon*mz); float lit=smoothstep(-0.08,0.22,dot(mNorm,uSun));' +
  '   vec3 moonCol=mix(vec3(0.96,0.95,0.89), vec3(0.84,0.26,0.12), uLunarEcl);' +
  '   float phaseAmt=mix(0.14+0.86*lit, 0.72, uLunarEcl);' +
  '   c+=moonCol*mHalo*uMoonVis;' +
  '   c=mix(c, moonCol*phaseAmt*1.15, mDisc*uMoonVis);' +
  ' }' +
  ' c+=vec3(0.8,0.85,1.0)*uFlash; gl_FragColor=vec4(c,1.0);}';

const VS_PART = 'attribute vec3 aP; attribute vec4 aC; uniform mat4 uVP; varying vec4 vC; varying vec3 vW; void main(){vC=aC;vW=aP;gl_Position=uVP*vec4(aP,1.0);}';
const FS_PART = 'precision mediump float; varying vec4 vC; varying vec3 vW; ' + FOG + ' void main(){gl_FragColor=vec4(fogit(vC.rgb,vW),vC.a);}';
const VS_ASTRO = 'attribute vec3 aP; attribute vec4 aC; uniform mat4 uVP; varying vec4 vC; void main(){vC=aC;gl_Position=uVP*vec4(aP,1.0);}';
const FS_ASTRO = 'precision mediump float; varying vec4 vC; void main(){gl_FragColor=vC;}';
const VS_CLOUD = 'attribute vec3 aP; attribute vec3 aU; uniform mat4 uVP; varying vec3 vU; varying vec3 vW; void main(){vU=aU;vW=aP;gl_Position=uVP*vec4(aP,1.0);}';
const FS_CLOUD = 'precision mediump float; varying vec3 vU; varying vec3 vW; uniform vec3 uTop; uniform vec3 uBot; ' + FOG +
  ' void main(){ float r=length(vU.xy); float a=smoothstep(1.0,0.35,r)*vU.z; vec3 c=mix(uBot,uTop,clamp(vU.y*0.5+0.6,0.0,1.0)); gl_FragColor=vec4(fogit(c,vW),a);}';

function sh(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram {
  const mk = (t: number, s: string): WebGLShader => { const o = gl.createShader(t) as WebGLShader; gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader'); return o; };
  const p = gl.createProgram() as WebGLProgram; gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
  return p;
}
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sstep = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export type SceneVessel = {
  mmsi: string;
  name: string;
  vesselClass: 'line_ferry' | 'ferry' | 'sail' | 'motor' | 'fishing' | 'cargo' | 'other';
  isLineFerry: boolean;
  lat: number;
  lon: number;
  sogKn: number | null;
  headingDeg: number | null;
  routeDirection?: string;
  isDemo?: boolean;
};

export type SceneMarine = {
  showBathymetry: boolean;
  showCurrents: boolean;
  currentSpeedKn: number | null;
  currentDirDeg: number | null;
  tideRelativeCm: number | null;
};

export type SceneHandle = {
  setVisual: (v: Visual) => void;
  setVessels: (vessels: SceneVessel[], showLabels?: boolean) => void;
  setMarine: (marine: SceneMarine) => void;
  reset: () => void;
  dispose: () => void;
};

type ShootingStar = {
  active: boolean;
  life: number;
  maxLife: number;
  dir: Vec3;
  vel: Vec3;
};

export function createScene(canvas: HTMLCanvasElement, overlay: HTMLDivElement, coarse: Uint8Array, detail: Uint8Array, initial: Visual): SceneHandle {
  const gl = (canvas.getContext('webgl', { antialias: true, alpha: false }) || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
  if (!gl) throw new Error('WebGL non disponibile');
  let V = initial;
  const pT = sh(gl, VS_TERR, FS_TERR);
  const pS = sh(gl, VS_SEA, FS_SEA);
  const pK = sh(gl, VS_SKY, FS_SKY);
  const pP = sh(gl, VS_PART, FS_PART);
  const pC = sh(gl, VS_CLOUD, FS_CLOUD);
  const pA = sh(gl, VS_ASTRO, FS_ASTRO);

  const buf = (data: ArrayBufferView, t: number = gl.ARRAY_BUFFER, u: number = gl.STATIC_DRAW): WebGLBuffer => { const b = gl.createBuffer() as WebGLBuffer; gl.bindBuffer(t, b); gl.bufferData(t, data as unknown as BufferSource, u); return b; };
  const U = (p: WebGLProgram, n: string): WebGLUniformLocation | null => gl.getUniformLocation(p, n);
  const attr = (p: WebGLProgram, n: string, b: WebGLBuffer, size: number): number => { const l = gl.getAttribLocation(p, n); if (l < 0) return l; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); return l; };

  const meshes = [buildMesh(coarse, GRID.W, GRID.H, GRID.bbox), buildMesh(detail, GRID.DW, GRID.DH, GRID.dbbox)].map((m) => ({
    p: buf(m.pos), n: buf(m.nrm), c: buf(m.col), i: buf(m.idx, gl.ELEMENT_ARRAY_BUFFER), count: m.idx.length,
  }));

  // terra/mare per particelle e acqua bassa
  const [bl0, bt0, bl1, bt1] = GRID.bbox, [dl0, dt0, dl1, dt1] = GRID.dbbox;
  const isLand = (x: number, z: number): boolean => {
    const lon = x / KX + LON0, lat = -z / KY + LAT0;
    if (lon > dl0 && lon < dl1 && lat > dt0 && lat < dt1) {
      const j = Math.round(((lon - dl0) / (dl1 - dl0)) * (GRID.DW - 1)), i = Math.round(((dt1 - lat) / (dt1 - dt0)) * (GRID.DH - 1));
      if (detail[i * GRID.DW + j] > 0) return true;
    }
    if (lon < bl0 || lon > bl1 || lat < bt0 || lat > bt1) return false;
    const j = Math.round(((lon - bl0) / (bl1 - bl0)) * (GRID.W - 1)), i = Math.round(((bt1 - lat) / (bt1 - bt0)) * (GRID.H - 1));
    return coarse[i * GRID.W + j] > 0;
  };
  const groundY = (x: number, z: number): number => {
    const lon = x / KX + LON0, lat = -z / KY + LAT0;
    if (lon > dl0 && lon < dl1 && lat > dt0 && lat < dt1) {
      const j = Math.round(((lon - dl0) / (dl1 - dl0)) * (GRID.DW - 1)), i = Math.round(((dt1 - lat) / (dt1 - dt0)) * (GRID.DH - 1));
      const v = detail[i * GRID.DW + j]; if (v > 0) return (decH(v) / 1000) * EX;
    }
    const j = Math.round(((lon - bl0) / (bl1 - bl0)) * (GRID.W - 1)), i = Math.round(((bt1 - lat) / (bt1 - bt0)) * (GRID.H - 1));
    const v = coarse[Math.max(0, Math.min(GRID.H - 1, i)) * GRID.W + Math.max(0, Math.min(GRID.W - 1, j))];
    return v > 0 ? (decH(v) / 1000) * EX : 0;
  };
  const CW = GRID.W, CH = GRID.H; let msk = new Float32Array(CW * CH);
  for (let i = 0; i < CH; i++) for (let j = 0; j < CW; j++) {
    const x = (bl0 + (j / (CW - 1)) * (bl1 - bl0) - LON0) * KX, z = -(bt1 - (i / (CH - 1)) * (bt1 - bt0) - LAT0) * KY;
    msk[i * CW + j] = isLand(x, z) ? 1 : 0;
  }
  for (let pass = 0; pass < 3; pass++) for (const horiz of [true, false]) {
    const o = new Float32Array(CW * CH), R = 2;
    for (let i = 0; i < CH; i++) for (let j = 0; j < CW; j++) {
      let s = 0, c = 0;
      for (let k = -R; k <= R; k++) { const ii = horiz ? i : i + k, jj = horiz ? j + k : j; if (ii < 0 || jj < 0 || ii >= CH || jj >= CW) continue; s += msk[ii * CW + jj]; c++; }
      o[i * CW + j] = s / c;
    }
    msk = o;
  }
  const mb = new Uint8Array(CW * CH); for (let k = 0; k < CW * CH; k++) mb[k] = Math.min(255, Math.round(Math.sqrt(msk[k]) * 255));
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, CW, CH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, mb);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const bbx0 = (bl0 - LON0) * KX, bbz0 = -(bt1 - LAT0) * KY, bbw = (bl1 - bl0) * KX, bbh = (bt1 - bt0) * KY;

  const S = 160; const seaB = buf(new Float32Array([-S, -S, S, -S, S, S, -S, -S, S, S, -S, S]));
  const skyB = buf(new Float32Array([-1, -1, 3, -1, -1, 3]));

  // particelle: vento (nastri), pioggia (linee), nuvole (billboard)
  const NW = 700, NR = 1800, NC = 34, PUFF = 6;
  const wind = new Float32Array(NW * 4);
  const rnd = Math.random;
  const R0 = 17;
  const spawnW = (k: number): void => { for (let t = 0; t < 20; t++) { const x = (rnd() * 2 - 1) * R0, z = (rnd() * 2 - 1) * R0; if (!isLand(x, z)) { wind[k * 4] = x; wind[k * 4 + 1] = z; break; } } wind[k * 4 + 2] = 0; wind[k * 4 + 3] = 2.5 + rnd() * 4; };
  for (let k = 0; k < NW; k++) { spawnW(k); wind[k * 4 + 2] = rnd() * wind[k * 4 + 3]; }
  const windV = new Float32Array(NW * 6 * 3), windC = new Float32Array(NW * 6 * 4); const windPB = buf(windV, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW), windCB = buf(windC, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const rain = new Float32Array(NR * 3); for (let k = 0; k < NR; k++) { rain[k * 3] = (rnd() * 2 - 1) * 9; rain[k * 3 + 1] = rnd() * 2.4; rain[k * 3 + 2] = (rnd() * 2 - 1) * 9; }
  const rainV = new Float32Array(NR * 2 * 3), rainC = new Float32Array(NR * 2 * 4); const rainPB = buf(rainV, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW), rainCB = buf(rainC, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  type Cloud = { x: number; z: number; y: number; s: number; puffs: [number, number, number, number][] };
  const clouds: Cloud[] = [];
  for (let k = 0; k < NC; k++) {
    const puffs: [number, number, number, number][] = [];
    for (let q = 0; q < PUFF; q++) puffs.push([(rnd() * 2 - 1) * 1.6, rnd() * 0.3, (rnd() * 2 - 1) * 0.9, 0.7 + rnd() * 0.8]);
    clouds.push({ x: (rnd() * 2 - 1) * 24, z: (rnd() * 2 - 1) * 24, y: 2.2 + rnd() * 0.8, s: 0.8 + rnd() * 0.9, puffs });
  }
  const cloudV = new Float32Array(NC * PUFF * 6 * 3), cloudU = new Float32Array(NC * PUFF * 6 * 3); const cloudPB = buf(cloudV, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW), cloudUB = buf(cloudU, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);

  // Stelle cadenti (scie luminose nel cielo) + pianeti (quad luminosi)
  const NM = 14;
  const meteors: ShootingStar[] = Array.from({ length: NM }, () => ({
    active: false, life: 0, maxLife: 0.7, dir: [0, 0.5, -0.8], vel: [0, -0.2, 0],
  }));
  const meteorV = new Float32Array(NM * 2 * 3);
  const meteorC = new Float32Array(NM * 2 * 4);
  const meteorPB = buf(meteorV, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const meteorCB = buf(meteorC, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);

  const MAX_PLANETS = 8;
  const planetV = new Float32Array(MAX_PLANETS * 6 * 3);
  const planetC = new Float32Array(MAX_PLANETS * 6 * 4);
  const planetPB = buf(planetV, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const planetCB = buf(planetC, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);

  // Imbarcazioni AIS 3D (scafo + cabina/vela + scia)
  const MAX_VESSELS = 64;
  const VERTS_PER_VESSEL = 60;
  let vesselsList: SceneVessel[] = [];
  let showVesselLabels = true;
  const vesselP = new Float32Array(MAX_VESSELS * VERTS_PER_VESSEL * 3);
  const vesselN = new Float32Array(MAX_VESSELS * VERTS_PER_VESSEL * 3);
  const vesselC = new Float32Array(MAX_VESSELS * VERTS_PER_VESSEL * 3);
  const vesselPB = buf(vesselP, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const vesselNB = buf(vesselN, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const vesselCB = buf(vesselC, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);

  const wakeV = new Float32Array(MAX_VESSELS * 12 * 3);
  const wakeC = new Float32Array(MAX_VESSELS * 12 * 4);
  const wakePB = buf(wakeV, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const wakeCB = buf(wakeC, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);

  // Correnti marine 3D (nastri turchesi che seguono la direzione reale della corrente)
  let marineState: SceneMarine = {
    showBathymetry: false,
    showCurrents: false,
    currentSpeedKn: null,
    currentDirDeg: null,
    tideRelativeCm: null,
  };
  const NCUR = 260;
  const curPart = new Float32Array(NCUR * 4);
  const spawnCur = (k: number): void => {
    for (let t = 0; t < 20; t++) {
      const x = (rnd() * 2 - 1) * 15, z = (rnd() * 2 - 1) * 15;
      if (!isLand(x, z)) { curPart[k * 4] = x; curPart[k * 4 + 1] = z; break; }
    }
    curPart[k * 4 + 2] = 0;
    curPart[k * 4 + 3] = 3.5 + rnd() * 4.5;
  };
  for (let k = 0; k < NCUR; k++) { spawnCur(k); curPart[k * 4 + 2] = rnd() * curPart[k * 4 + 3]; }
  const curV = new Float32Array(NCUR * 6 * 3);
  const curC = new Float32Array(NCUR * 6 * 4);
  const curPB = buf(curV, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
  const curCB = buf(curC, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);

  const spawnMeteor = (m: ShootingStar, rad: Vec3): void => {
    // Parte vicino al radiante e sfreccia verso l'orizzonte
    const rx = rad[0] + (rnd() * 2 - 1) * 0.65;
    const ry = Math.max(0.24, Math.min(0.88, Math.abs(rad[1]) * 0.6 + 0.25 + rnd() * 0.45));
    const rz = rad[2] + (rnd() * 2 - 1) * 0.65;
    const rl = Math.hypot(rx, ry, rz) || 1;
    const dx = rx / rl, dy = ry / rl, dz = rz / rl;
    let vx = (rnd() * 2 - 1) * 0.42;
    let vy = -0.22 - rnd() * 0.34;
    let vz = (rnd() * 2 - 1) * 0.42;
    // Rende la velocità tangente alla volta celeste
    const dot = vx * dx + vy * dy + vz * dz;
    vx -= dx * dot; vy -= dy * dot; vz -= dz * dot;
    const vl = Math.hypot(vx, vy, vz) || 1;
    const spd = 0.55 + rnd() * 0.45;
    m.dir = [dx, dy, dz];
    m.vel = [(vx / vl) * spd, (vy / vl) * spd, (vz / vl) * spd];
    m.life = 0;
    m.maxLife = 0.5 + rnd() * 0.45;
    m.active = true;
  };

  // camera
  const home = { yaw: 0.72, pitch: 0.42, dist: canvas.clientWidth < canvas.clientHeight ? 24 : 15, tx: -0.6, ty: 0.15, tz: -0.4 };
  const cam = { ...home };
  const ptrs = new Map<number, { x: number; y: number }>();
  let pinch0 = 0, dist0 = cam.dist, mid0: [number, number] = [0, 0], tgt0: [number, number] = [0, 0];
  const onDown = (e: PointerEvent): void => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 2) { const [a, b] = Array.from(ptrs.values()); pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = cam.dist; mid0 = [(a.x + b.x) / 2, (a.y + b.y) / 2]; tgt0 = [cam.tx, cam.tz]; } };
  const onMove = (e: PointerEvent): void => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    if (ptrs.size === 1) { cam.yaw -= (e.clientX - p.x) * 0.006; cam.pitch = Math.max(-0.22, Math.min(1.45, cam.pitch + (e.clientY - p.y) * 0.005)); }
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) {
      const [a, b] = Array.from(ptrs.values()); const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) cam.dist = Math.max(3, Math.min(38, (dist0 * pinch0) / d));
      const mx = (a.x + b.x) / 2 - mid0[0], my = (a.y + b.y) / 2 - mid0[1]; const k = cam.dist / canvas.clientHeight;
      cam.tx = tgt0[0] - (Math.cos(cam.yaw) * mx + Math.sin(cam.yaw) * my) * k; cam.tz = tgt0[1] - (-Math.sin(cam.yaw) * mx + Math.cos(cam.yaw) * my) * k;
    }
  };
  const onUp = (e: PointerEvent): void => { ptrs.delete(e.pointerId); pinch0 = 0; };
  const onWheel = (e: WheelEvent): void => { e.preventDefault(); cam.dist = Math.max(3, Math.min(38, cam.dist * Math.exp(e.deltaY * 0.001))); };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false }); canvas.addEventListener('dblclick', () => Object.assign(cam, home));
  canvas.style.touchAction = 'none';

  // etichette html (luoghi, stazioni e corpi celesti)
  type Tag = { el: HTMLDivElement; p: Vec3 };
  const tags: Tag[] = [];
  const mk = (html: string, css: string): HTMLDivElement => { const d = document.createElement('div'); d.textContent = html; d.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;will-change:transform;' + css; overlay.appendChild(d); return d; };
  const txt = 'color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.75),0 0 1px rgba(0,0,0,.9);font:600 12px system-ui,sans-serif;';
  for (const pl of PLACES) { const [x, z] = toXZ(pl.lon, pl.lat); tags.push({ el: mk(pl.name, txt + (pl.big ? 'font-size:15px;letter-spacing:.04em;text-transform:uppercase;' : '')), p: [x, groundY(x, z) + (pl.lift ?? 0.12), z] }); }
  for (const m of MARKERS) {
    const [x, z] = toXZ(m.lon, m.lat); const isSt = m.kind === 'stazione';
    const el = mk(m.n, 'width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:' + (isSt ? '4px' : '50%') + ';background:' + (isSt ? '#f2b84b' : '#ff5a4e') + ';border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.5);color:#fff;font:700 10px/14px system-ui,sans-serif;text-align:center;');
    el.title = m.name; tags.push({ el, p: [x, groundY(x, z) + 0.06, z] });
  }

  // Etichette celesti dinamiche (Luna + 5 pianeti)
  const astroStyle = 'color:#fef08a;background:rgba(10,16,32,.55);padding:2px 7px;border-radius:10px;border:1px solid rgba(254,240,138,.35);font:600 11px system-ui,sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.85);';
  const moonTagEl = mk('', astroStyle);
  const planetTagEls: HTMLDivElement[] = Array.from({ length: MAX_PLANETS }, () => mk('', astroStyle));

  // Etichette AIS 3D dinamiche (traghetti di linea + barche nel raggio di Tavolara)
  const vesselTagBase = 'padding:2px 7px;border-radius:10px;font:700 11px system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.45);display:none;';
  const vesselTagEls: HTMLDivElement[] = Array.from({ length: MAX_VESSELS }, () => mk('', vesselTagBase));

  const compass = mk('N', 'left:auto;right:10px;top:10px;width:34px;height:34px;border-radius:50%;background:rgba(0,0,0,.35);color:#fff;font:700 13px/34px system-ui,sans-serif;text-align:center;');
  mk('Esagerazione verticale 1,5×', 'left:10px;top:auto;bottom:8px;color:rgba(255,255,255,.9);font:500 11px system-ui,sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.7);');

  let raf = 0, last = performance.now(), t0 = last, flash = 0, alive = true;
  const frame = (now: number): void => {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; const T = (now - t0) / 1000;
    const dpr = Math.min(window.devicePixelRatio || 1, 2); const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);

    // illuminazione meteo + astronomica
    const astro = V.astro;
    const el = V.sunEl;
    const solarDark = astro.solarEclipse * 0.85;
    const day = sstep(-6, 10, el) * (1 - solarDark);
    const night = Math.max(1 - sstep(-9, 3, el), solarDark * 0.92);
    const gold = (1 - sstep(0, 16, el)) * sstep(-8, 0, el) * (1 - solarDark);
    const oc = Math.min(1, V.overcast);

    let zen = lerp3([0.015, 0.025, 0.075], [0.24, 0.5, 0.86], day);
    let hor = lerp3([0.04, 0.06, 0.13], [0.72, 0.84, 0.94], day);
    hor = lerp3(hor, [0.98, 0.64, 0.4], gold * 0.8);
    zen = lerp3(zen, [0.3, 0.38, 0.62], gold * 0.5);
    if (astro.solarEclipse > 0.5) {
      hor = lerp3(hor, [0.26, 0.18, 0.14], 0.45);
      zen = lerp3(zen, [0.02, 0.03, 0.09], 0.7);
    }
    const grey = 0.12 + 0.62 * day;
    zen = lerp3(zen, [grey * 0.85, grey * 0.9, grey * 0.95], oc * 0.9);
    hor = lerp3(hor, [grey, grey * 1.01, grey * 1.03], oc * 0.85);
    if (V.rain > 0) {
      zen = lerp3(zen, [0.3, 0.33, 0.37].map((c) => c * (0.3 + 0.7 * day)) as Vec3, 0.6);
      hor = lerp3(hor, [0.45, 0.48, 0.5].map((c) => c * (0.3 + 0.7 * day)) as Vec3, 0.5);
    }
    const fogCol = lerp3(hor, [0.85, 0.86, 0.86].map((c) => c * (0.25 + 0.75 * day)) as Vec3, Math.min(0.6, V.haze * 0.4 + V.fog * 3));

    const moonUp = sstep(-1, 8, astro.moonEl);
    const moonPower = night * moonUp * (0.18 + 0.38 * astro.moonIllum) * (1 - oc * 0.7) * (1 - astro.lunarEclipse * 0.55);
    let sunCol = lerp3([1, 0.96, 0.88], [1, 0.62, 0.36], gold).map((c) => c * sstep(-3, 4, el) * (1 - oc * 0.75) * (1 - solarDark * 0.85) * 1.05) as Vec3;
    const moonLightCol: Vec3 = astro.lunarEclipse > 0.5 ? [0.65 * moonPower, 0.25 * moonPower, 0.18 * moonPower] : [0.7 * moonPower, 0.8 * moonPower, 1.0 * moonPower];
    const lightDir: Vec3 =
      day > 0.15
        ? (V.sun[1] < 0.02 ? [V.sun[0], 0.02, V.sun[2]] : V.sun)
        : moonUp > 0.1
          ? [astro.moon[0], Math.max(0.06, astro.moon[1]), astro.moon[2]]
          : [0, 0.3, 0.95];
    const lightCol: Vec3 = day > 0.15 ? sunCol : moonLightCol;

    let amb: Vec3 = lerp3([0.07, 0.09, 0.16], [0.42, 0.46, 0.52], day).map((c) => c * (1 + oc * 0.35)) as Vec3;
    amb = [amb[0] + moonLightCol[0] * 0.25, amb[1] + moonLightCol[1] * 0.25, amb[2] + moonLightCol[2] * 0.3];
    if (V.thunder) { flash = Math.max(0, flash - dt * 4); if (rnd() < dt * 0.18) flash = 1; } else flash = 0;
    const fl = flash * (0.5 + 0.5 * Math.sin(now * 0.05));
    amb = amb.map((c) => c + fl * 0.6) as Vec3;

    const starVis = night * (1 - oc * 0.88) * (1 - V.rain * 0.7);
    const moonVis = moonUp * (1 - oc * 0.72) * (0.35 + 0.65 * night);

    // camera
    const eye: Vec3 = [cam.tx + cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw), cam.ty + cam.dist * Math.sin(cam.pitch), cam.tz + cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
    const proj = persp((50 * Math.PI) / 180, w / h, 0.05, 260), view = lookAt(eye, [cam.tx, cam.ty, cam.tz]); const vp = mul(proj, view);
    compass.style.transform = 'rotate(' + (cam.yaw * 180) / Math.PI + 'deg)';
    gl.clearColor(hor[0], hor[1], hor[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // cielo (stelle, Via Lattea, Sole, Luna, eclissi)
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.useProgram(pK); attr(pK, 'aP', skyB, 2);
    gl.uniformMatrix4fv(U(pK, 'uInv'), false, inv(vp)); gl.uniform3fv(U(pK, 'uCam'), eye); gl.uniform3fv(U(pK, 'uZen'), zen); gl.uniform3fv(U(pK, 'uHor'), hor);
    gl.uniform3fv(U(pK, 'uSun'), V.sun); gl.uniform3fv(U(pK, 'uSunCol'), [1, 0.95, 0.85]); gl.uniform1f(U(pK, 'uSunVis'), (1 - oc) * sstep(-2, 2, el));
    gl.uniform1f(U(pK, 'uFlash'), fl * 0.5); gl.uniform3fv(U(pK, 'uFogC'), fogCol);
    gl.uniform3fv(U(pK, 'uMoon'), astro.moon); gl.uniform1f(U(pK, 'uMoonVis'), moonVis); gl.uniform1f(U(pK, 'uMoonIllum'), astro.moonIllum);
    gl.uniform1f(U(pK, 'uStarVis'), starVis); gl.uniform1f(U(pK, 'uTime'), T); gl.uniform1f(U(pK, 'uSidereal'), astro.siderealRad);
    gl.uniform1f(U(pK, 'uSolarEcl'), astro.solarEclipse); gl.uniform1f(U(pK, 'uLunarEcl'), astro.lunarEclipse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // pianeti e stelle cadenti nella volta celeste (senza depth test, prima del terreno così spariscono dietro Tavolara)
    if (starVis > 0.08) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      const rx = view[0], ry = view[4], rz = view[8];
      const ux = view[1], uy = view[5], uz = view[9];
      const skyDist = 110;

      // Pianeti visibili come astri brillanti
      const pCount = Math.min(MAX_PLANETS, astro.planets.length);
      if (pCount > 0) {
        let pv = 0;
        for (let k = 0; k < pCount; k++) {
          const pl = astro.planets[k];
          const px = eye[0] + pl.vec[0] * skyDist;
          const py = eye[1] + pl.vec[1] * skyDist;
          const pz = eye[2] + pl.vec[2] * skyDist;
          const rad = 0.52 * pl.size;
          const alpha = Math.min(1, starVis * 1.15) * sstep(1, 6, pl.el);
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
          for (const [a, b] of corners) {
            planetV[pv * 3] = px + (rx * a + ux * b) * rad;
            planetV[pv * 3 + 1] = py + (ry * a + uy * b) * rad;
            planetV[pv * 3 + 2] = pz + (rz * a + uz * b) * rad;
            planetC[pv * 4] = pl.color[0];
            planetC[pv * 4 + 1] = pl.color[1];
            planetC[pv * 4 + 2] = pl.color[2];
            planetC[pv * 4 + 3] = alpha;
            pv++;
          }
        }
        gl.useProgram(pA);
        gl.uniformMatrix4fv(U(pA, 'uVP'), false, vp);
        gl.bindBuffer(gl.ARRAY_BUFFER, planetPB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, planetV);
        gl.bindBuffer(gl.ARRAY_BUFFER, planetCB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, planetC);
        attr(pA, 'aP', planetPB, 3); attr(pA, 'aC', planetCB, 4);
        gl.drawArrays(gl.TRIANGLES, 0, pv);
      }

      // Stelle cadenti animate
      if (astro.meteorRate > 0.02) {
        let mv = 0;
        for (let k = 0; k < NM; k++) {
          const m = meteors[k];
          if (!m.active) {
            if (rnd() < dt * astro.meteorRate * 0.55) {
              spawnMeteor(m, astro.meteorRadiant);
            }
            continue;
          }
          m.life += dt;
          if (m.life >= m.maxLife) {
            m.active = false;
            continue;
          }
          const t = m.life / m.maxLife;
          const fade = Math.sin(t * Math.PI) * starVis;
          const hx = m.dir[0] + m.vel[0] * m.life;
          const hy = m.dir[1] + m.vel[1] * m.life;
          const hz = m.dir[2] + m.vel[2] * m.life;
          const hl = Math.hypot(hx, hy, hz) || 1;
          const tailDt = Math.min(m.life, 0.14);
          const tx = m.dir[0] + m.vel[0] * (m.life - tailDt);
          const ty = m.dir[1] + m.vel[1] * (m.life - tailDt);
          const tz = m.dir[2] + m.vel[2] * (m.life - tailDt);
          const tl = Math.hypot(tx, ty, tz) || 1;

          meteorV.set([
            eye[0] + (hx / hl) * skyDist, eye[1] + (hy / hl) * skyDist, eye[2] + (hz / hl) * skyDist,
            eye[0] + (tx / tl) * skyDist, eye[1] + (ty / tl) * skyDist, eye[2] + (tz / tl) * skyDist,
          ], mv * 3);
          meteorC.set([
            0.95, 0.98, 1.0, fade,
            0.65, 0.82, 1.0, 0.0,
          ], mv * 4);
          mv += 2;
        }
        if (mv > 0) {
          gl.useProgram(pA);
          gl.uniformMatrix4fv(U(pA, 'uVP'), false, vp);
          gl.bindBuffer(gl.ARRAY_BUFFER, meteorPB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, meteorV);
          gl.bindBuffer(gl.ARRAY_BUFFER, meteorCB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, meteorC);
          attr(pA, 'aP', meteorPB, 3); attr(pA, 'aC', meteorCB, 4);
          gl.drawArrays(gl.LINES, 0, mv);
        }
      }

      gl.disable(gl.BLEND);
    }

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    const fogU = (p: WebGLProgram): void => { gl.uniform3fv(U(p, 'uFogCol'), fogCol); gl.uniform1f(U(p, 'uFog'), V.fog); gl.uniform1f(U(p, 'uFogOff'), Math.max(0, cam.dist - 12)); gl.uniform3fv(U(p, 'uCam'), eye); gl.uniformMatrix4fv(U(p, 'uVP'), false, vp); };

    // terreno
    gl.useProgram(pT); fogU(pT); gl.uniform3fv(U(pT, 'uSun'), lightDir); gl.uniform3fv(U(pT, 'uSunCol'), lightCol); gl.uniform3fv(U(pT, 'uAmb'), amb); gl.uniform1f(U(pT, 'uWet'), V.rain);
    for (const m of meshes) { attr(pT, 'aP', m.p, 3); attr(pT, 'aN', m.n, 3); attr(pT, 'aC', m.c, 3); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0); }
    for (const n of ['aN', 'aC']) { const l = gl.getAttribLocation(pT, n); if (l >= 0) gl.disableVertexAttribArray(l); }

    // mare
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(pS); fogU(pS); attr(pS, 'aP', seaB, 2);
    const wr = ((V.windDir + 180) * Math.PI) / 180; const wv: [number, number] = [Math.sin(wr), -Math.cos(wr)];
    gl.uniform1f(U(pS, 'uT'), T); gl.uniform1f(U(pS, 'uWave'), V.wave); gl.uniform1f(U(pS, 'uChop'), V.chop); gl.uniform2fv(U(pS, 'uWind'), wv);
    const deepBase = lerp3(lerp3([0.02, 0.05, 0.1], [0.04, 0.24, 0.42], day), [0.16, 0.24 * (0.4 + 0.6 * day), 0.3 * (0.4 + 0.6 * day)], oc * 0.6);
    const shalBase = lerp3(lerp3([0.04, 0.1, 0.14], [0.16, 0.62, 0.66], day), [0.3, 0.42, 0.44].map((c) => c * (0.4 + 0.6 * day)) as Vec3, oc * 0.55);
    const deep = marineState.showBathymetry ? lerp3(deepBase, [0.02, 0.12, 0.34], 0.65) : deepBase;
    const shal = marineState.showBathymetry ? lerp3(shalBase, [0.14, 0.88, 0.82], 0.72) : shalBase;
    gl.uniform3fv(U(pS, 'uDeep'), deep); gl.uniform3fv(U(pS, 'uShal'), shal); gl.uniform3fv(U(pS, 'uSkyR'), lerp3(hor, zen, 0.4)); gl.uniform3fv(U(pS, 'uSun'), lightDir); gl.uniform3fv(U(pS, 'uSunCol'), lightCol);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U(pS, 'uCoast'), 0); gl.uniform4f(U(pS, 'uBB'), bbx0, bbz0, bbw, bbh);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // imbarcazioni AIS 3D (scafo illuminato + cabina o vela)
    const vCount = Math.min(MAX_VESSELS, vesselsList.length);
    let vesselVertCount = 0;
    let wakeVertCount = 0;
    if (vCount > 0) {
      const pushTri = (a: Vec3, b: Vec3, c: Vec3, col: Vec3): void => {
        if (vesselVertCount + 3 > MAX_VESSELS * VERTS_PER_VESSEL) return;
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const pts: Vec3[] = [a, b, c];
        for (const p of pts) {
          const i = vesselVertCount * 3;
          vesselP[i] = p[0]; vesselP[i + 1] = p[1]; vesselP[i + 2] = p[2];
          vesselN[i] = nx; vesselN[i + 1] = ny; vesselN[i + 2] = nz;
          vesselC[i] = col[0]; vesselC[i + 1] = col[1]; vesselC[i + 2] = col[2];
          vesselVertCount++;
        }
      };

      for (let k = 0; k < vCount; k++) {
        const vs = vesselsList[k];
        const [bx, bz] = toXZ(vs.lon, vs.lat);
        const hdgRad = ((vs.headingDeg ?? 65) * Math.PI) / 180;
        const fx = Math.sin(hdgRad), fz = -Math.cos(hdgRad);
        const rx = Math.cos(hdgRad), rz = Math.sin(hdgRad);
        const sc = (vs.isLineFerry ? 0.145 : vs.vesselClass === 'ferry' || vs.vesselClass === 'cargo' ? 0.13 : 0.095) * (0.68 + cam.dist * 0.032);
        const bob = Math.sin(T * 2.4 + k * 1.3) * 0.004 * (0.5 + V.wave);
        const y0 = 0.012 + bob;

        const pt = (fwd: number, right: number, up: number): Vec3 => [
          bx + (fx * fwd + rx * right) * sc,
          y0 + up * sc,
          bz + (fz * fwd + rz * right) * sc,
        ];

        const hullCol: Vec3 = vs.isLineFerry
          ? [0.88, 0.18, 0.16]
          : vs.vesselClass === 'sail'
            ? [0.16, 0.45, 0.78]
            : vs.vesselClass === 'ferry'
              ? [0.9, 0.42, 0.1]
              : [0.94, 0.96, 0.98];
        const topCol: Vec3 = vs.isLineFerry
          ? [0.99, 0.97, 0.92]
          : vs.vesselClass === 'sail'
            ? [0.98, 0.99, 1.0]
            : [0.12, 0.52, 0.56];

        // Scafo: prua appuntita + fianchi + poppa
        const bowT = pt(1.55, 0, 0.36);
        const bowB = pt(1.35, 0, 0.0);
        const midLT = pt(0.2, -0.52, 0.32);
        const midRT = pt(0.2, 0.52, 0.32);
        const stLT = pt(-1.25, -0.46, 0.28);
        const stRT = pt(-1.25, 0.46, 0.28);
        const stLB = pt(-1.18, -0.36, 0.0);
        const stRB = pt(-1.18, 0.36, 0.0);

        // Ponte superiore
        pushTri(bowT, midRT, midLT, topCol);
        pushTri(midLT, midRT, stRT, topCol);
        pushTri(midLT, stRT, stLT, topCol);
        // Fianchi scafo
        pushTri(bowT, bowB, midRT, hullCol);
        pushTri(midRT, bowB, stRB, hullCol);
        pushTri(midRT, stRB, stRT, hullCol);
        pushTri(bowT, midLT, bowB, hullCol);
        pushTri(midLT, stLB, bowB, hullCol);
        pushTri(midLT, stLT, stLB, hullCol);
        // Poppa
        pushTri(stLT, stRT, stRB, hullCol);
        pushTri(stLT, stRB, stLB, hullCol);

        if (vs.vesselClass === 'sail') {
          // Vela triangolare alta (doppia faccia)
          const mastTop = pt(0.15, 0, 2.25);
          const sailFore = pt(0.95, 0.02, 0.42);
          const sailAft = pt(-0.85, 0.14, 0.45);
          pushTri(mastTop, sailFore, sailAft, [0.99, 0.99, 1.0]);
          pushTri(mastTop, sailAft, sailFore, [0.92, 0.94, 0.97]);
        } else {
          // Cabina / plancia passeggeri
          const cCol: Vec3 = vs.isLineFerry ? [0.99, 0.82, 0.28] : topCol;
          const cFL = pt(0.55, -0.34, 0.32), cFR = pt(0.55, 0.34, 0.32);
          const cAL = pt(-0.85, -0.34, 0.32), cAR = pt(-0.85, 0.34, 0.32);
          const tFL = pt(0.42, -0.28, vs.isLineFerry ? 0.82 : 0.66);
          const tFR = pt(0.42, 0.28, vs.isLineFerry ? 0.82 : 0.66);
          const tAL = pt(-0.8, -0.28, vs.isLineFerry ? 0.82 : 0.66);
          const tAR = pt(-0.8, 0.28, vs.isLineFerry ? 0.82 : 0.66);
          pushTri(tFL, tFR, tAR, cCol);
          pushTri(tFL, tAR, tAL, cCol);
          pushTri(cFL, cFR, tFR, topCol);
          pushTri(cFL, tFR, tFL, topCol);
          pushTri(cFR, cAR, tAR, topCol);
          pushTri(cFR, tAR, tFR, topCol);
          pushTri(cAL, tAL, tFL, topCol);
          pushTri(cAL, tFL, cFL, topCol);
        }

        // Scia bianca animata per barche in movimento
        const speed = vs.sogKn ?? 0;
        if (speed > 1.2) {
          const wLen = Math.min(2.6, 0.35 + speed * 0.14) * (0.65 + cam.dist * 0.025);
          const wSpread = sc * 1.15;
          const sternX = bx - fx * sc * 1.2, sternZ = bz - fz * sc * 1.2;
          const tailX = sternX - fx * wLen, tailZ = sternZ - fz * wLen;
          const yW = 0.018;
          const wa = Math.min(0.75, 0.25 + speed * 0.035) * (0.4 + 0.6 * day);
          const addWakeQuad = (side: number): void => {
            const p0: Vec3 = [sternX + rx * side * sc * 0.25, yW, sternZ + rz * side * sc * 0.25];
            const p1: Vec3 = [sternX, yW, sternZ];
            const p2: Vec3 = [tailX + rx * side * wSpread, yW, tailZ + rz * side * wSpread];
            const p3: Vec3 = [tailX + rx * side * wSpread * 0.35, yW, tailZ + rz * side * wSpread * 0.35];
            const verts: [Vec3, number][] = [
              [p0, wa], [p1, wa * 0.7], [p2, 0],
              [p1, wa * 0.7], [p3, 0], [p2, 0],
            ];
            for (const [vp3, al] of verts) {
              const wi = wakeVertCount * 3;
              const ci = wakeVertCount * 4;
              wakeV[wi] = vp3[0]; wakeV[wi + 1] = vp3[1]; wakeV[wi + 2] = vp3[2];
              wakeC[ci] = 0.94; wakeC[ci + 1] = 0.98; wakeC[ci + 2] = 1.0; wakeC[ci + 3] = al;
              wakeVertCount++;
            }
          };
          addWakeQuad(1);
          addWakeQuad(-1);
        }
      }

      if (vesselVertCount > 0) {
        gl.disable(gl.BLEND);
        gl.useProgram(pT); fogU(pT);
        gl.uniform3fv(U(pT, 'uSun'), lightDir);
        gl.uniform3fv(U(pT, 'uSunCol'), lightCol);
        gl.uniform3fv(U(pT, 'uAmb'), [Math.max(0.32, amb[0]), Math.max(0.34, amb[1]), Math.max(0.38, amb[2])]);
        gl.uniform1f(U(pT, 'uWet'), 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, vesselPB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, vesselP);
        gl.bindBuffer(gl.ARRAY_BUFFER, vesselNB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, vesselN);
        gl.bindBuffer(gl.ARRAY_BUFFER, vesselCB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, vesselC);
        attr(pT, 'aP', vesselPB, 3); attr(pT, 'aN', vesselNB, 3); attr(pT, 'aC', vesselCB, 3);
        gl.drawArrays(gl.TRIANGLES, 0, vesselVertCount);
        for (const n of ['aN', 'aC']) { const l = gl.getAttribLocation(pT, n); if (l >= 0) gl.disableVertexAttribArray(l); }
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
    }

    gl.depthMask(false);

    // scie barche AIS
    if (wakeVertCount > 0) {
      gl.useProgram(pP); fogU(pP);
      gl.bindBuffer(gl.ARRAY_BUFFER, wakePB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, wakeV);
      gl.bindBuffer(gl.ARRAY_BUFFER, wakeCB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, wakeC);
      attr(pP, 'aP', wakePB, 3); attr(pP, 'aC', wakeCB, 4);
      gl.drawArrays(gl.TRIANGLES, 0, wakeVertCount);
    }

    // correnti marine 3D animate (flusso turchese nella direzione della corrente)
    if (marineState.showCurrents) {
      const cDeg = marineState.currentDirDeg ?? 0;
      const cRad = (cDeg * Math.PI) / 180;
      const cdx = Math.sin(cRad), cdz = -Math.cos(cRad);
      const cpx = -cdz, cpz = cdx;
      const cSpd = Math.max(0.16, (marineState.currentSpeedKn ?? 0.3) * 0.65);
      const cTrail = 0.45 + Math.min(0.9, (marineState.currentSpeedKn ?? 0.3) * 0.45);
      const cWid = 0.045 + cam.dist * 0.0012;
      for (let k = 0; k < NCUR; k++) {
        let x = curPart[k * 4], z = curPart[k * 4 + 1];
        let life = curPart[k * 4 + 2] + dt;
        const ml = curPart[k * 4 + 3];
        x += cdx * cSpd * dt; z += cdz * cSpd * dt;
        if (life > ml || Math.abs(x) > 15 || Math.abs(z) > 15 || isLand(x, z)) {
          spawnCur(k); x = curPart[k * 4]; z = curPart[k * 4 + 1]; life = 0;
        }
        curPart[k * 4] = x; curPart[k * 4 + 1] = z; curPart[k * 4 + 2] = life;
        const a = 0.72 * Math.min(1, life * 1.8) * Math.min(1, (ml - life) * 1.4);
        const hx = x, hz = z, tx = x - cdx * cTrail, tz = z - cdz * cTrail, y = 0.024;
        const q = [
          hx + cpx * cWid * 0.35, hz + cpz * cWid * 0.35,
          hx - cpx * cWid * 0.35, hz - cpz * cWid * 0.35,
          tx + cpx * cWid * 0.65, tz + cpz * cWid * 0.65,
          tx - cpx * cWid * 0.65, tz - cpz * cWid * 0.65,
        ];
        const ord = [0, 1, 2, 2, 1, 3];
        for (let e = 0; e < 6; e++) {
          const o = ord[e];
          const vi = (k * 6 + e) * 3;
          const ci = (k * 6 + e) * 4;
          curV[vi] = q[o * 2]; curV[vi + 1] = y; curV[vi + 2] = q[o * 2 + 1];
          curC[ci] = 0.14; curC[ci + 1] = 0.92; curC[ci + 2] = 0.98; curC[ci + 3] = o < 2 ? a : 0;
        }
      }
      gl.useProgram(pP); fogU(pP);
      gl.bindBuffer(gl.ARRAY_BUFFER, curPB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, curV);
      gl.bindBuffer(gl.ARRAY_BUFFER, curCB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, curC);
      attr(pP, 'aP', curPB, 3); attr(pP, 'aC', curCB, 4);
      gl.drawArrays(gl.TRIANGLES, 0, NCUR * 6);
    }

    // vento
    const spd = V.windKn * 0.07 + 0.05; const vx = wv[0] * spd, vz = wv[1] * spd; const trail = 0.3 + Math.min(0.8, V.windKn * 0.03);
    const px = -wv[1], pz = wv[0]; const wid = 0.03 + Math.min(0.03, V.windKn * 0.001) + cam.dist * 0.0009; const wa = Math.min(0.6, 0.35 + V.windKn * 0.015);
    for (let k = 0; k < NW; k++) {
      let x = wind[k * 4], z = wind[k * 4 + 1]; let life = wind[k * 4 + 2] + dt; const ml = wind[k * 4 + 3];
      x += vx * dt; z += vz * dt;
      if (life > ml || Math.abs(x) > R0 || Math.abs(z) > R0 || isLand(x, z)) { spawnW(k); x = wind[k * 4]; z = wind[k * 4 + 1]; life = 0; }
      wind[k * 4] = x; wind[k * 4 + 1] = z; wind[k * 4 + 2] = life;
      const a = wa * Math.min(1, life * 2) * Math.min(1, (ml - life) * 1.5);
      const hx = x, hz = z, tx = x - wv[0] * trail, tz = z - wv[1] * trail, y = 0.03;
      const q = [hx + px * wid * 0.3, hz + pz * wid * 0.3, hx - px * wid * 0.3, hz - pz * wid * 0.3, tx + px * wid * 0.5, tz + pz * wid * 0.5, tx - px * wid * 0.5, tz - pz * wid * 0.5];
      const ord = [0, 1, 2, 2, 1, 3];
      for (let e = 0; e < 6; e++) { const o = ord[e]; windV[(k * 6 + e) * 3] = q[o * 2]; windV[(k * 6 + e) * 3 + 1] = y; windV[(k * 6 + e) * 3 + 2] = q[o * 2 + 1]; windC[(k * 6 + e) * 4] = 1; windC[(k * 6 + e) * 4 + 1] = 1; windC[(k * 6 + e) * 4 + 2] = 1; windC[(k * 6 + e) * 4 + 3] = o < 2 ? a : 0; }
    }
    gl.useProgram(pP); fogU(pP);
    gl.bindBuffer(gl.ARRAY_BUFFER, windPB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, windV); gl.bindBuffer(gl.ARRAY_BUFFER, windCB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, windC);
    attr(pP, 'aP', windPB, 3); attr(pP, 'aC', windCB, 4); gl.drawArrays(gl.TRIANGLES, 0, NW * 6);

    // nuvole
    const nc = Math.round(Math.min(1, V.cloud) * NC);
    if (nc > 0) {
      const ix = view[0], iy = view[4], iz = view[8], ux = view[1], uy = view[5], uz = view[9];
      const cd = 0.015 + V.windKn * 0.012; let n = 0;
      const top = lerp3([0.25, 0.27, 0.33], [1, 1, 1], day).map((c) => c * (1 - oc * 0.3) * (1 - V.rain * 0.25) + fl) as Vec3;
      const bot = top.map((c) => c * (0.72 - oc * 0.12)) as Vec3;
      for (let k = 0; k < nc; k++) {
        const c = clouds[k]; c.x += wv[0] * cd * dt; c.z += wv[1] * cd * dt;
        if (c.x > 26) c.x -= 52; if (c.x < -26) c.x += 52; if (c.z > 26) c.z -= 52; if (c.z < -26) c.z += 52;
        const sc = c.s * (1 + oc * 0.3) * (V.rain > 0 ? 1.15 : 1); const yy = c.y;
        for (const pf of c.puffs) {
          const cx = c.x + pf[0] * sc, cy = yy + pf[1] * sc, cz = c.z + pf[2] * sc, r = pf[3] * sc;
          const ex = cam.tx - eye[0], ey = cam.ty - eye[1], ez = cam.tz - eye[2]; const el2 = ex * ex + ey * ey + ez * ez;
          const tt = Math.max(0, Math.min(1, ((cx - eye[0]) * ex + (cy - eye[1]) * ey + (cz - eye[2]) * ez) / el2));
          const ld = Math.hypot(cx - eye[0] - ex * tt, cy - eye[1] - ey * tt, cz - eye[2] - ez * tt);
          const fade = sstep(r * 0.9, r * 0.9 + 3, ld) * sstep(1.5, 5, Math.hypot(cx - eye[0], cy - eye[1], cz - eye[2]));
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
          for (const [a, b] of corners) {
            cloudV[n * 3] = cx + (ix * a + ux * b * 0.6) * r; cloudV[n * 3 + 1] = cy + (iy * a + uy * b * 0.6) * r; cloudV[n * 3 + 2] = cz + (iz * a + uz * b * 0.6) * r;
            cloudU[n * 3] = a; cloudU[n * 3 + 1] = b; cloudU[n * 3 + 2] = (0.5 + 0.3 * oc) * fade; n++;
          }
        }
      }
      gl.useProgram(pC); fogU(pC); gl.uniform3fv(U(pC, 'uTop'), top); gl.uniform3fv(U(pC, 'uBot'), bot);
      gl.bindBuffer(gl.ARRAY_BUFFER, cloudPB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cloudV); gl.bindBuffer(gl.ARRAY_BUFFER, cloudUB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cloudU);
      attr(pC, 'aP', cloudPB, 3); attr(pC, 'aU', cloudUB, 3); gl.drawArrays(gl.TRIANGLES, 0, n);
    }

    // pioggia
    if (V.rain > 0) {
      const fall = 2.2, sx = wv[0] * V.windKn * 0.03, sz = wv[1] * V.windKn * 0.03;
      for (let k = 0; k < NR; k++) {
        rain[k * 3] += sx * dt; rain[k * 3 + 1] -= fall * dt; rain[k * 3 + 2] += sz * dt;
        if (rain[k * 3 + 1] < 0) { rain[k * 3] = cam.tx + (rnd() * 2 - 1) * 9; rain[k * 3 + 1] = 2.4; rain[k * 3 + 2] = cam.tz + (rnd() * 2 - 1) * 9; }
        const x = rain[k * 3], y = rain[k * 3 + 1], z = rain[k * 3 + 2];
        rainV.set([x, y, z, x - sx * 0.05, y + 0.09, z - sz * 0.05], k * 6);
        rainC.set([0.85, 0.9, 1, 0.55, 0.85, 0.9, 1, 0], k * 8);
      }
      gl.useProgram(pP); fogU(pP);
      gl.bindBuffer(gl.ARRAY_BUFFER, rainPB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, rainV); gl.bindBuffer(gl.ARRAY_BUFFER, rainCB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, rainC);
      attr(pP, 'aP', rainPB, 3); attr(pP, 'aC', rainCB, 4); gl.drawArrays(gl.LINES, 0, NR * 2);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);

    // etichette geografiche
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    for (const tg of tags) {
      const [x, y, z] = tg.p; const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cww = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (cww <= 0.01) { tg.el.style.display = 'none'; continue; }
      const sx = (cx / cww * 0.5 + 0.5) * cw, sy = (1 - (cy / cww * 0.5 + 0.5)) * ch;
      if (sx < -40 || sx > cw + 40 || sy < -20 || sy > ch + 20) { tg.el.style.display = 'none'; continue; }
      const dd = Math.max(0, Math.hypot(x - eye[0], y - eye[1], z - eye[2]) - Math.max(0, cam.dist - 12)); const op = Math.max(0.15, Math.exp(-Math.pow(dd * V.fog, 2)));
      tg.el.style.display = 'block'; tg.el.style.opacity = String(op);
      const isTxt = !tg.el.style.width; tg.el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)' + (isTxt ? ' translate(-50%,-100%)' : '');
    }

    // etichette celesti (Luna e pianeti visibili)
    const projectSkyLabel = (elDiv: HTMLDivElement, dir: Vec3, label: string, show: boolean): void => {
      if (!show) { elDiv.style.display = 'none'; return; }
      const x = eye[0] + dir[0] * 100, y = eye[1] + dir[1] * 100, z = eye[2] + dir[2] * 100;
      const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
      const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
      const cww = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (cww <= 0.01) { elDiv.style.display = 'none'; return; }
      const sx = (cx / cww * 0.5 + 0.5) * cw, sy = (1 - (cy / cww * 0.5 + 0.5)) * ch;
      if (sx < 10 || sx > cw - 10 || sy < 44 || sy > ch - 46) { elDiv.style.display = 'none'; return; }
      elDiv.textContent = label;
      elDiv.style.display = 'block';
      elDiv.style.opacity = '0.92';
      elDiv.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-145%)';
    };

    const showLabels = astro.showCelestialLabels;
    projectSkyLabel(moonTagEl, astro.moon, astro.moonLabel, showLabels && moonVis > 0.15);
    for (let k = 0; k < MAX_PLANETS; k++) {
      const pl = astro.planets[k];
      projectSkyLabel(
        planetTagEls[k],
        pl ? pl.vec : [0, -1, 0],
        pl ? pl.label : '',
        Boolean(pl) && showLabels && starVis > 0.15
      );
    }

    // etichette barche e traghetti AIS in 3D
    for (let k = 0; k < MAX_VESSELS; k++) {
      const elDiv = vesselTagEls[k];
      const vs = k < vCount ? vesselsList[k] : null;
      if (!vs || !showVesselLabels) {
        elDiv.style.display = 'none';
        continue;
      }
      const [vx3, vz3] = toXZ(vs.lon, vs.lat);
      const vy3 = vs.isLineFerry ? 0.24 : 0.18;
      const cx = vp[0] * vx3 + vp[4] * vy3 + vp[8] * vz3 + vp[12];
      const cy = vp[1] * vx3 + vp[5] * vy3 + vp[9] * vz3 + vp[13];
      const cww = vp[3] * vx3 + vp[7] * vy3 + vp[11] * vz3 + vp[15];
      if (cww <= 0.01) { elDiv.style.display = 'none'; continue; }
      const sx = (cx / cww * 0.5 + 0.5) * cw, sy = (1 - (cy / cww * 0.5 + 0.5)) * ch;
      if (sx < 10 || sx > cw - 10 || sy < 44 || sy > ch - 52) { elDiv.style.display = 'none'; continue; }

      const icon = vs.isLineFerry ? '🚢' : vs.vesselClass === 'sail' ? '⛵' : '🚤';
      const spdTxt = vs.sogKn != null ? ` · ${vs.sogKn.toFixed(0)} kn` : '';
      elDiv.textContent = `${icon} ${vs.name}${spdTxt}`;
      elDiv.style.background = vs.isLineFerry ? 'rgba(185,28,28,.92)' : 'rgba(15,23,42,.76)';
      elDiv.style.color = '#ffffff';
      elDiv.style.border = vs.isLineFerry ? '1px solid #fde68a' : '1px solid rgba(148,163,184,.5)';
      elDiv.style.display = 'block';
      elDiv.style.opacity = '0.96';
      elDiv.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-135%)';
    }
  };
  raf = requestAnimationFrame(frame);
  return {
    setVisual: (v: Visual) => { V = v; },
    setVessels: (vessels: SceneVessel[], labels = true) => {
      vesselsList = vessels.slice(0, MAX_VESSELS);
      showVesselLabels = labels;
    },
    setMarine: (marine: SceneMarine) => {
      marineState = marine;
    },
    reset: () => { Object.assign(cam, home); },
    dispose: () => { alive = false; cancelAnimationFrame(raf); canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp); canvas.removeEventListener('wheel', onWheel); while (overlay.firstChild) overlay.removeChild(overlay.firstChild); },
  };
}

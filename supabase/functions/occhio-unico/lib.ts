// Occhio Unico – analisi immagini, OCR a template, METAR, fusione. Porting di /workspace/occhio-unico/occhio/*.py
import jpeg from "npm:jpeg-js@0.4.4";
import { GLYPHS } from "./templates.ts";

export const TAVOLARA: [number, number] = [40.905, 9.705];
export type Rect = [number, number, number, number];
export type Regions = { sky: Rect; horizon_ref: Rect; target: Rect | null; haze_top: Rect; haze_low: Rect; sea: Rect | null };
export type Source = { id: string; name: string; kind: string; latitude: number; longitude: number; sees_tavolara: boolean | null;
  image_url: string | null; page_url: string | null; transient_only: boolean; colour_reliable: boolean; regions: Regions | null; active: boolean };
export type Obs = Record<string, any>;

const clip01 = (x: number) => Math.max(0, Math.min(1, x));
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function haversineKm(a: [number, number], b: [number, number]) {
  const p = Math.PI / 180;
  const h = Math.sin((b[0] - a[0]) * p / 2) ** 2 + Math.cos(a[0] * p) * Math.cos(b[0] * p) * Math.sin((b[1] - a[1]) * p / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function sunElevation(lat: number, lon: number, t: Date) {
  const d = (t.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const rad = Math.PI / 180;
  const g = ((357.529 + 0.98560028 * d) % 360) * rad;
  const q = (280.459 + 0.98564736 * d) % 360;
  const L = ((q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) % 360) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = (((gmst * 15 + lon) % 360) * rad) - ra;
  const la = lat * rad;
  return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) / rad;
}

// ---------- immagini ----------
export type Img = { w: number; h: number; rgb: Uint8Array; c: number }; // c = canali per pixel (3 RGB, 4 RGBA)
export function decodeJpeg(bytes: Uint8Array): { full: Img; small: Img } {
  const d = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 }) as { width: number; height: number; data: Uint8Array };
  const W = d.width, H = d.height, src = d.data;
  const full: Img = { w: W, h: H, rgb: src, c: 4 }; // piena risoluzione RGBA
  const tw = Math.min(640, W), th = Math.round(H * tw / W);
  const out = new Uint8Array(tw * th * 3);
  const fx = W / tw, fy = H / th;
  for (let y = 0; y < th; y++) {
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < tw; x++) {
      const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) { let i = (yy * W + x0) * 4; for (let xx = x0; xx < x1; xx++, i += 4) { r += src[i]; g += src[i + 1]; b += src[i + 2]; n++; } }
      const o = (y * tw + x) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
    }
  }
  return { full, small: { w: tw, h: th, rgb: out, c: 3 } };
}

function rectPx(img: Img, r: Rect) {
  return [Math.floor(r[0] * img.w), Math.floor(r[1] * img.h), Math.floor(r[2] * img.w), Math.floor(r[3] * img.h)];
}
// HSV stile OpenCV (H 0-180, S,V 0-255)
function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), df = mx - mn;
  let h = 0;
  if (df > 0) { if (mx === r) h = 60 * (((g - b) / df) % 6); else if (mx === g) h = 60 * ((b - r) / df + 2); else h = 60 * ((r - g) / df + 4); }
  if (h < 0) h += 360;
  return [h / 2, mx === 0 ? 0 : df / mx * 255, mx];
}
function eachPx(img: Img, r: Rect, fn: (R: number, G: number, B: number, x: number, y: number) => void) {
  const [x0, y0, x1, y1] = rectPx(img, r);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * img.w + x) * img.c; fn(img.rgb[i], img.rgb[i + 1], img.rgb[i + 2], x, y); }
}
function gray(img: Img, r: Rect) {
  const [x0, y0, x1, y1] = rectPx(img, r); const w = x1 - x0, h = y1 - y0; const g = new Float32Array(Math.max(0, w * h));
  eachPx(img, r, (R, G, B, x, y) => { g[(y - y0) * w + (x - x0)] = 0.299 * R + 0.587 * G + 0.114 * B; });
  return { g, w, h };
}
function labL(R: number, G: number, B: number) { // L* scalato 0-255 come OpenCV
  const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const Y = 0.2126 * lin(R) + 0.7152 * lin(G) + 0.0722 * lin(B);
  const L = Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
  return L * 255 / 100;
}
function meanL(img: Img, r: Rect) { let s = 0, n = 0; eachPx(img, r, (R, G, B) => { s += labL(R, G, B); n++; }); return n ? s / n : 0; }
function meanS(img: Img, r: Rect) { let s = 0, n = 0; eachPx(img, r, (R, G, B) => { s += hsv(R, G, B)[1]; n++; }); return n ? s / n : 0; }

function skyMetrics(img: Img, r: Rect) {
  let n = 0, sv = 0, sv2 = 0, ss = 0, blue = 0, white = 0, dark = 0, glare = 0;
  eachPx(img, r, (R, G, B) => {
    const [H, S, V] = hsv(R, G, B); n++; sv += V; sv2 += V * V; ss += S;
    const gl = V >= 245; if (gl) glare++;
    if (H >= 85 && H <= 130 && S >= 35 && V >= 70 && !gl) blue++;
    if (S < 35 && V >= 110 && !gl) white++;
    if (S < 45 && V < 110 && V >= 35) dark++;
  });
  const tot = blue + white + dark, mean = sv / n;
  return { n, mean_v: mean, std_v: Math.sqrt(Math.max(0, sv2 / n - mean * mean)), mean_s: ss / n, blue_frac: blue / n, white_frac: white / n,
    dark_frac: dark / n, glare_frac: glare / n, classified_frac: tot / n, cloud_cover: tot > 0.3 * n ? (white + dark) / tot : null as number | null };
}
// sostituto di Canny: magnitudo Sobel su grigio sfocato 3x3, soglia fissa
function edgeDensity(img: Img, r: Rect, thr = 60) {
  const { g, w, h } = gray(img, r); if (w < 3 || h < 3) return 0;
  const b = blur3(g, w, h); let e = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = -b[i - w - 1] - 2 * b[i - 1] - b[i + w - 1] + b[i - w + 1] + 2 * b[i + 1] + b[i + w + 1];
    const gy = -b[i - w - 1] - 2 * b[i - w] - b[i - w + 1] + b[i + w - 1] + 2 * b[i + w] + b[i + w + 1];
    if (Math.hypot(gx, gy) > thr) e++; n++;
  }
  return n ? e / n : 0;
}
function blur3(g: Float32Array, w: number, h: number) {
  const o = new Float32Array(g.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w) { s += g[yy * w + xx]; n++; } }
    o[y * w + x] = s / n;
  }
  return o;
}
function seaMetrics(img: Img, r: Rect) {
  let n = 0, foam = 0, glint = 0, sh = 0, ss = 0, svv = 0;
  eachPx(img, r, (R, G, B) => { const [H, S, V] = hsv(R, G, B); n++; sh += H; ss += S; svv += V; const gl = V >= 240; if (gl) glint++; if (S < 40 && V >= 190 && !gl) foam++; });
  const { g, w, h } = gray(img, r); const b = blur3(g, w, h);
  let ls = 0, ls2 = 0, ln = 0, gm = 0;
  for (let i = 0; i < g.length; i++) gm += g[i]; gm /= Math.max(1, g.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const l = b[i - 1] + b[i + 1] + b[i - w] + b[i + w] - 4 * b[i]; ls += l; ls2 += l * l; ln++; }
  const lm = ls / Math.max(1, ln);
  const texture = Math.sqrt(Math.max(0, ls2 / Math.max(1, ln) - lm * lm)) / Math.max(gm, 1);
  return { whitecap_ratio: foam / n, glint_frac: glint / n, texture, width_px: w, mean_hue: sh / n, mean_s: ss / n, mean_v: svv / n };
}
// soglie ricalibrate per immagini a 640 px (vedi README_edge.md)
export const SEA_TEXTURE_RIPPLED = 0.18;
export const EDGE_THR = 110;
function classifySea(m: { whitecap_ratio: number; texture: number }) {
  const w = m.whitecap_ratio, t = m.texture;
  if (w < 0.003) return t > SEA_TEXTURE_RIPPLED ? "rippled" : "calm";
  if (w < 0.015) return "rippled";
  if (w < 0.05) return "choppy";
  return "rough";
}
function horizonStep(img: Img, r: Rect) {
  const { g, w, h } = gray(img, r); if (h < 3) return 0;
  const prof = new Float32Array(h);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) s += g[y * w + x]; prof[y] = s / w; }
  const sm = prof.map((_, i) => (prof[Math.max(0, i - 1)] + 2 * prof[i] + prof[Math.min(h - 1, i + 1)]) / 4);
  let mx = 0; for (let i = 1; i < h; i++) mx = Math.max(mx, Math.abs(sm[i] - sm[i - 1]));
  return mx;
}

export function analyseWebcam(src: Source, img: Img, full: Img, observedAt: Date): { o: Obs; m: Record<string, unknown> } {
  const R = src.regions!; const resFactor = Math.sqrt(clip01(img.w / 640)); // a 640 px tutte le immagini grandi valgono 1
  const elev = sunElevation(src.latitude, src.longitude, observedAt);
  const sky = skyMetrics(img, R.sky);
  const o: Obs = { daylight: r3(clip01((elev + 6) / 12)), sun_elevation_deg: Math.round(elev * 10) / 10, brightness: r3(sky.mean_v / 255) };
  const m: Record<string, unknown> = { sky: Object.fromEntries(Object.entries(sky).map(([k, v]) => [k, typeof v === "number" ? r3(v) : v])), w: img.w, h: img.h, res_factor: r2(resFactor), engine: "edge-640" };
  if (elev < -3) { Object.assign(o, nightNulls()); o.status = "night"; return { o, m }; }
  const cc = sky.cloud_cover;
  let ccConf = cc === null ? 0 : r2(0.7 * resFactor * clip01(sky.classified_frac / 0.7) * (1 - Math.min(sky.glare_frac * 3, 0.6)));
  if (!src.colour_reliable) ccConf = r2(ccConf * 0.1);
  let vis: number, visConf: number;
  if (R.target) {
    const lt = meanL(img, R.target), lr = meanL(img, R.horizon_ref);
    const weber = Math.abs(lt - lr) / Math.max(lr, 1), ed = edgeDensity(full, R.target, EDGE_THR);
    vis = clip01(0.7 * clip01(weber / 0.45) + 0.3 * clip01(ed / 0.06));
    visConf = r2((src.sees_tavolara ? 0.6 : 0.35) * resFactor);
    m.visibility = { weber: r3(weber), edge_density: r3(ed), l_target: Math.round(lt), l_ref: Math.round(lr) };
  } else {
    const step = horizonStep(img, R.horizon_ref);
    vis = clip01(step / 4.0); visConf = r2(0.3 * resFactor);
    m.visibility = { horizon_step: r2(step) };
  }
  const st = meanS(img, R.haze_top), sl = meanS(img, R.haze_low);
  const haze = clip01(1 - sl / Math.max(st, 1)); m.haze = { s_top: Math.round(st), s_low: Math.round(sl) };
  let skyClass: string | null = null, scConf = 0;
  if (cc !== null) {
    if (vis < 0.15 && sky.std_v < 12 && cc > 0.8) { skyClass = "fog"; scConf = 0.35; }
    else if (cc > 0.85 && sky.mean_v < 100) { skyClass = "rain"; scConf = 0.2; }
    else if (cc > 0.75) { skyClass = "overcast"; scConf = ccConf; }
    else if (cc > 0.25) { skyClass = "partly"; scConf = ccConf * 0.8; }
    else { skyClass = "clear"; scConf = ccConf; }
  }
  Object.assign(o, { cloud_cover: cc === null ? null : r3(cc), cloud_cover_conf: ccConf, sky_class: skyClass, sky_class_conf: r2(scConf),
    visibility_index: r3(vis), visibility_conf: visConf, tavolara_visible: src.sees_tavolara ? vis > 0.25 : null, haze_index: r3(haze) });
  if (R.sea) {
    const sm = seaMetrics(full, R.sea); m.sea = Object.fromEntries(Object.entries(sm).map(([k, v]) => [k, r3(v)]));
    const conf = 0.4 * Math.sqrt(clip01(sm.width_px / 500)) * (sm.glint_frac > 0.03 ? 0.3 : 1);
    Object.assign(o, { sea_state: classifySea(sm), sea_state_conf: r2(conf), whitecap_ratio: Math.round(sm.whitecap_ratio * 1e4) / 1e4, sea_texture: r3(sm.texture) });
  } else Object.assign(o, { sea_state: null, sea_state_conf: 0, whitecap_ratio: null, sea_texture: null });
  o.status = "ok";
  return { o, m };
}
export function nightNulls(): Obs {
  return { cloud_cover: null, cloud_cover_conf: 0, sky_class: null, sky_class_conf: 0, visibility_index: null, visibility_conf: 0, tavolara_visible: null,
    haze_index: null, sea_state: null, sea_state_conf: 0, whitecap_ratio: null, sea_texture: null };
}

// ---------- OCR a template della barra AMP (immagine a piena risoluzione, RGBA) ----------
type Comp = { x: number; y: number; w: number; h: number; a: number; px: Uint8Array };
function barComponents(full: Img, y0: number, y1: number, x0: number, x1: number, thr = 215): Comp[] {
  const s = full.w / 1920; const Y0 = Math.round(y0 * s), Y1 = Math.round(y1 * s), X0 = Math.round(x0 * s), X1 = Math.round(x1 * s);
  const W = X1 - X0, H = Y1 - Y0; const m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = ((Y0 + y) * full.w + X0 + x) * 4; const g = 0.299 * full.rgb[i] + 0.587 * full.rgb[i + 1] + 0.114 * full.rgb[i + 2]; m[y * W + x] = g >= thr ? 1 : 0; }
  const lab = new Int32Array(W * H); const comps: Comp[] = []; let id = 0;
  for (let p = 0; p < W * H; p++) {
    if (!m[p] || lab[p]) continue; id++; const st = [p]; lab[p] = id; const pts: number[] = [];
    while (st.length) { const q = st.pop()!; pts.push(q); const qx = q % W, qy = (q / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = qx + dx, ny = qy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const nq = ny * W + nx; if (m[nq] && !lab[nq]) { lab[nq] = id; st.push(nq); } } }
    let mnx = W, mny = H, mxx = 0, mxy = 0; for (const q of pts) { const qx = q % W, qy = (q / W) | 0; mnx = Math.min(mnx, qx); mny = Math.min(mny, qy); mxx = Math.max(mxx, qx); mxy = Math.max(mxy, qy); }
    const w = mxx - mnx + 1, h = mxy - mny + 1; const px = new Uint8Array(w * h); for (const q of pts) px[(((q / W) | 0) - mny) * w + (q % W) - mnx] = 1;
    comps.push({ x: mnx, y: mny, w, h, a: pts.length, px });
  }
  return comps.sort((a, b) => a.x - b.x);
}
function norm812(c: { w: number; h: number; px: ArrayLike<number> }) { // ridimensiona a 8x12 (media area)
  const o = new Float32Array(96);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 8; x++) {
    const sx0 = x * c.w / 8, sx1 = (x + 1) * c.w / 8, sy0 = y * c.h / 12, sy1 = (y + 1) * c.h / 12; let s = 0, n = 0;
    for (let yy = Math.floor(sy0); yy < Math.ceil(sy1); yy++) for (let xx = Math.floor(sx0); xx < Math.ceil(sx1); xx++) { s += c.px[yy * c.w + xx] || 0; n++; }
    o[y * 8 + x] = n ? s / n : 0;
  }
  return o;
}
function corr(a: Float32Array, b: Float32Array) {
  let ma = 0, mb = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; } ma /= a.length; mb /= b.length;
  let n = 0, da = 0, db = 0; for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; n += x * y; da += x * x; db += y * y; }
  return da && db ? n / Math.sqrt(da * db) : 0;
}
const TPL = GLYPHS.map((g) => ({ ch: g.ch, w: g.w, h: g.h, v: norm812({ w: g.w, h: g.h, px: g.bits.split("").map(Number) }) }));
function matchGlyph(c: Comp): { ch: string; score: number; margin: number } {
  const per: Record<string, number> = {};
  const v = norm812(c);
  for (const t of TPL) { if (Math.abs(t.w - c.w) > 2 || Math.abs(t.h - c.h) > 1) continue; const s = corr(t.v, v); if (!(t.ch in per) || s > per[t.ch]) per[t.ch] = s; }
  const ranked = Object.entries(per).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return { ch: "?", score: -1, margin: 0 };
  return { ch: ranked[0][0], score: ranked[0][1], margin: ranked.length > 1 ? ranked[0][1] - ranked[1][1] : 1 };
}
// legge il numero allineato a sinistra che inizia vicino a xStart (coordinate della striscia 80..470 a 1920 px)
function readNumber(comps: Comp[], xStart: number, minScore = 0.8): { text: string | null; score: number } {
  const seq = comps.filter((c) => c.x >= xStart - 3 && c.y >= 14);
  let txt = "", last = -1, mn = 1;
  for (const c of seq) {
    if (last >= 0 && c.x - last > 3) break;
    if (c.h <= 3 && c.w <= 3 && c.y >= 25) { txt += "."; last = c.x + c.w; continue; }
    if (c.h <= 3 && c.w >= 4 && c.y >= 21 && c.y <= 25) { txt += "-"; last = c.x + c.w; continue; }
    if (c.h < 9) break;
    const g = matchGlyph(c); if (!/[0-9]/.test(g.ch) || g.score < minScore || g.margin < 0.04) { if (txt === "") return { text: null, score: g.score }; break; }
    txt += g.ch; mn = Math.min(mn, g.score); last = c.x + c.w;
  }
  return /^-?\d+(\.\d)?$/.test(txt) ? { text: txt, score: mn } : { text: null, score: 0 };
}
export const AMP_X = { temp: 17, hum: 96, wind: 170, rain: 327 }; // inizio valori (dopo le icone), striscia x 80..470
export function ocrAmp(full: Img, refTemp: number | null, refRh: number | null) {
  const comps = barComponents(full, 1040, 1080, 80, 470).filter((c) => c.a >= 3);
  const t = readNumber(comps, AMP_X.temp), hmd = readNumber(comps, AMP_X.hum), wd = readNumber(comps, AMP_X.wind), rn = readNumber(comps, AMP_X.rain);
  let temp = t.text === null ? null : Number(t.text);
  if (temp !== null && refTemp !== null && Math.abs(temp - refTemp) > 8) temp = null;
  let hum = hmd.text === null ? null : Number(hmd.text);
  if (hum !== null && (hum < 5 || hum > 100 || (refRh !== null && Math.abs(hum - refRh) > 35))) hum = null;
  const wind = wd.text === null ? null : Number(wd.text);
  const rain = rn.text === null ? null : Number(rn.text);
  return { temperature_c: temp, humidity_pct: hum, wind_kmh: wind, rain_mm: rain,
    scores: { temp: r2(t.score), hum: r2(hmd.score), wind: r2(wd.score), rain: r2(rn.score) }, raw: { temp: t.text, hum: hmd.text, wind: wd.text, rain: rn.text } };
}
export function ocrAmpTime(full: Img): Date | null { // "dd/mm/yyyy - HH:MM:SS" ora di Roma nella barra in alto
  const comps = barComponents(full, 0, 34, 0, 260).filter((c) => c.h >= 9);
  const ds: string[] = [];
  for (const c of comps) { const g = matchGlyph(c); if (/[0-9]/.test(g.ch) && g.score >= 0.8 && g.margin >= 0.04) ds.push(g.ch); }
  if (ds.length !== 14) return null;
  const s = ds.join(""); const [d, mo, y, H, M, S] = [s.slice(0, 2), s.slice(2, 4), s.slice(4, 8), s.slice(8, 10), s.slice(10, 12), s.slice(12, 14)].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || H > 23 || M > 59 || S > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, H, M, S);
  const off = romeOffsetMin(new Date(guess));
  return new Date(guess - off * 60000);
}
function romeOffsetMin(t: Date) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(t);
  const g = (k: string) => Number(p.find((x) => x.type === k)!.value);
  return (Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second")) - t.getTime()) / 60000;
}

// ---------- METAR ----------
const COVER: Record<string, number> = { CAVOK: 0, SKC: 0, CLR: 0, NSC: 0, NCD: 0, FEW: 0.19, SCT: 0.44, BKN: 0.75, OVC: 1, VV: 1 };
export function parseMetar(js: any[]) {
  const m = js[0]; const raw: string = m.rawOb ?? "";
  const obs = new Date(m.obsTime * 1000);
  let visKm: number | null = null;
  if (m.visib != null) { const v = String(m.visib); visKm = v.endsWith("+") ? 10 : Number(v) * 1.609; }
  if (raw.includes("CAVOK")) visKm = 10;
  const covers = (m.clouds ?? []).map((c: any) => COVER[c.cover]).filter((x: any) => x !== undefined);
  const cc = covers.length ? Math.max(...covers) : (m.cover in COVER ? 0 : null);
  const wx: string = m.wxString ?? "";
  const t = m.temp, td = m.dewp; let rh: number | null = null;
  if (t != null && td != null) { const a = 17.625, b = 243.04; rh = Math.round(1000 * Math.exp(a * td / (b + td) - a * t / (b + t))) / 10; }
  const wdir = m.wdir == null || m.wdir === "VRB" ? null : Number(m.wdir);
  return { observed_at: obs, raw, temperature_c: t ?? null, dewpoint_c: td ?? null, humidity_pct: rh, wind_speed_kn: m.wspd ?? null, wind_gust_kn: m.wgst ?? null,
    wind_dir_deg: wdir, pressure_hpa: m.altim ?? null, visibility_km: visKm, cloud_cover: cc, wx,
    rain: /(RA|DZ|SH|TS)/.test(wx), thunder: wx.includes("TS"), fog: /\b(FG|BR)\b/.test(wx) };
}

// ---------- fusione ----------
const SEA_IT: Record<string, string> = { calm: "calmo", rippled: "poco mosso", choppy: "mosso", rough: "agitato" };
const SKY_IT: Record<string, string> = { clear: "sereno", partly: "poco nuvoloso", overcast: "coperto", rain: "pioggia", fog: "nebbia" };
const DIR16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
export const dirIt = (d: number | null) => d === null ? null : DIR16[Math.floor((((d % 360) + 360) % 360) / 22.5 + 0.5) % 16];
const freshness = (age: number | null) => age === null || age > 180 ? 0 : Math.exp(-Math.max(age, 0) / 90);
const STATION_KM = 40, OPTICAL_KM = 15;
function wmean(p: [number | null | undefined, number][]): [number | null, number] {
  const q = p.filter(([v, w]) => v !== null && v !== undefined && w > 0) as [number, number][];
  if (!q.length) return [null, 0];
  const W = q.reduce((s, [, w]) => s + w, 0);
  const conf = 1 - q.reduce((s, [, w]) => s * (1 - Math.min(w, 0.95)), 1);
  return [q.reduce((s, [v, w]) => s + v * w, 0) / W, r2(conf)];
}
function wvote(p: [string | boolean | null | undefined, number][]): [any, number, Record<string, number>] {
  const acc: Record<string, number> = {};
  for (const [c, w] of p) if (c !== null && c !== undefined && w > 0) acc[String(c)] = (acc[String(c)] ?? 0) + w;
  const ks = Object.keys(acc); if (!ks.length) return [null, 0, {}];
  const best = ks.reduce((a, b) => acc[a] >= acc[b] ? a : b); const tot = ks.reduce((s, k) => s + acc[k], 0);
  return [best, r2(Math.min(1, acc[best] / tot * (1 - Math.exp(-tot * 2)))), Object.fromEntries(ks.map((k) => [k, r3(acc[k])]))];
}
const seaFromWind = (kn: number) => kn < 4 ? "calm" : kn < 11 ? "rippled" : kn < 20 ? "choppy" : "rough";

export function fuse(obs: Obs[], sources: Source[], now: Date) {
  const S = Object.fromEntries(sources.map((s) => [s.id, s]));
  const W = (o: Obs, conf: number, scale = OPTICAL_KM) => {
    const s = S[o.source_id]; const age = o.observed_at ? (now.getTime() - new Date(o.observed_at).getTime()) / 60000 : null;
    return (conf || 0) * freshness(age) * Math.exp(-haversineKm([s.latitude, s.longitude], TAVOLARA) / scale);
  };
  const WS = (o: Obs, c: number) => W(o, c, STATION_KM);
  const ok = obs.filter((o) => o.status === "ok" || o.status === "night");
  const st: Obs = {};
  [st.temperature_c, st.temperature_conf] = wmean(ok.map((o) => [o.temperature_c, WS(o, o.temp_conf)]));
  [st.humidity_pct, st.humidity_conf] = wmean(ok.map((o) => [o.humidity_pct, WS(o, o.temp_conf)]));
  const sp: [number, number][] = [], vx: [number, number][] = [], vy: [number, number][] = [];
  for (const o of ok) {
    if (o.wind_speed_kn == null) continue; const w = WS(o, o.wind_conf); sp.push([o.wind_speed_kn, w]);
    if (o.wind_dir_deg != null && o.wind_speed_kn > 0) { const r = o.wind_dir_deg * Math.PI / 180; vx.push([Math.sin(r) * o.wind_speed_kn, w]); vy.push([Math.cos(r) * o.wind_speed_kn, w]); }
  }
  [st.wind_speed_kn, st.wind_conf] = wmean(sp);
  const [ex] = wmean(vx), [ey] = wmean(vy);
  st.wind_dir_deg = ex === null || ey === null ? null : Math.round((Math.atan2(ex, ey) * 180 / Math.PI + 360) % 360);
  const gusts = ok.filter((o) => o.wind_gust_kn != null && WS(o, o.wind_conf) > 0).map((o) => o.wind_gust_kn);
  st.wind_gust_kn = gusts.length ? Math.max(...gusts) : null;
  st.pressure_hpa = ok.find((o) => o.pressure_hpa)?.pressure_hpa ?? null;
  [st.cloud_cover, st.cloud_cover_conf] = wmean(ok.map((o) => [o.cloud_cover, W(o, o.cloud_cover_conf)]));
  [st.visibility_index, st.visibility_conf] = wmean(ok.map((o) => [o.visibility_index, W(o, o.visibility_conf)]));
  const [tv] = wvote(ok.filter((o) => o.tavolara_visible != null).map((o) => [o.tavolara_visible, W(o, o.visibility_conf)]));
  st.tavolara_visible = tv === null ? null : tv === "true";
  [st.haze_index] = wmean(ok.map((o) => [o.haze_index, W(o, (o.visibility_conf || 0) * 0.7)]));
  const [rp, rc] = wmean(ok.filter((o) => o.rain != null).map((o) => [o.rain ? 1 : 0, WS(o, o.rain_conf)]));
  st.rain = rp === null ? null : rp >= 0.5; st.rain_conf = rc;
  st.thunder = ok.some((o) => o.thunder);
  const seaPairs: [string | null, number][] = ok.map((o) => [o.sea_state, W(o, o.sea_state_conf)]);
  if (st.wind_speed_kn !== null) seaPairs.push([seaFromWind(Math.max(st.wind_speed_kn, (st.wind_gust_kn ?? 0) * 0.7)), 0.35 * st.wind_conf]);
  let seaVotes: Record<string, number>; [st.sea_state, st.sea_state_conf, seaVotes] = wvote(seaPairs);
  let [sky, skyConf, skyVotes] = wvote(ok.map((o) => [o.sky_class, W(o, o.sky_class_conf)]));
  const cc = st.cloud_cover;
  if (cc !== null && sky !== "rain" && sky !== "fog") sky = cc <= 0.25 ? "clear" : cc <= 0.75 ? "partly" : "overcast";
  if (st.rain) sky = "rain";
  if (st.visibility_index !== null && st.visibility_index < 0.15 && (st.humidity_pct ?? 0) >= 90) sky = "fog";
  st.sky_class = sky; st.sky_class_conf = skyConf;
  const vi = st.visibility_index;
  st.visibility_class = vi === null ? null : vi >= 0.6 ? "buona" : vi >= 0.35 ? "discreta" : vi >= 0.15 ? "ridotta" : "scarsa";
  [st.daylight] = wmean(ok.filter((o) => o.daylight != null).map((o) => [o.daylight, W(o, 1)]));
  const al: { code: string; level: string; label_it: string }[] = [];
  const ws = st.wind_speed_kn, wg = st.wind_gust_kn;
  if (ws !== null && ws >= 20) al.push({ code: "wind", level: "arancione", label_it: `Vento forte: ${Math.round(ws)} nodi da ${dirIt(st.wind_dir_deg)}` });
  if (wg !== null && wg >= 25) al.push({ code: "gust", level: "arancione", label_it: `Raffiche fino a ${Math.round(wg)} nodi` });
  if (st.sea_state === "rough" && st.sea_state_conf >= 0.2) al.push({ code: "sea", level: "arancione", label_it: "Mare agitato" });
  if (st.sky_class === "fog" || (vi !== null && vi < 0.15 && st.visibility_conf >= 0.3)) al.push({ code: "visibility", level: "gialla", label_it: "Nebbia / visibilità ridotta" });
  if (st.rain) al.push({ code: "rain", level: "gialla", label_it: "Pioggia in corso" });
  if (st.thunder) al.push({ code: "thunder", level: "rossa", label_it: "Temporale in zona" });
  st.alerts = al;
  const parts = [((SKY_IT[st.sky_class] ?? "cielo n.d.")[0].toUpperCase() + (SKY_IT[st.sky_class] ?? "cielo n.d.").slice(1))];
  if (st.temperature_c !== null) parts.push(`${Math.round(st.temperature_c)}°C`);
  if (ws !== null) parts.push(`vento ${Math.round(ws)} kn` + (st.wind_dir_deg !== null ? ` da ${dirIt(st.wind_dir_deg)}` : ""));
  if (st.sea_state) parts.push(`mare ${SEA_IT[st.sea_state]}`);
  if (st.visibility_class) parts.push(`visibilità ${st.visibility_class}`);
  if (st.daylight !== null && st.daylight < 0.2) parts.push("(notte: dati webcam non disponibili)");
  st.summary_it = parts.join(", ");
  st.sources_used = ok.filter((o) => ["cloud_cover_conf", "visibility_conf", "sea_state_conf", "wind_conf", "temp_conf"].some((k) => (k === "wind_conf" || k === "temp_conf" ? WS(o, o[k]) : W(o, o[k])) > 0)).length;
  for (const k of ["temperature_c", "humidity_pct", "wind_speed_kn"]) if (st[k] !== null) st[k] = Math.round(st[k] * 10) / 10;
  for (const k of ["cloud_cover", "visibility_index", "haze_index", "daylight"]) if (st[k] !== null) st[k] = r3(st[k]);
  st.detail = { sky_votes: skyVotes, sea_votes: seaVotes, humidity_conf: st.humidity_conf, engine: "edge" };
  delete st.humidity_conf;
  st.computed_at = now.toISOString();
  return st;
}

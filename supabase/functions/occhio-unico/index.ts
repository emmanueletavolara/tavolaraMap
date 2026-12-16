// Edge Function "occhio-unico": un giro dell'Occhio Unico meteo di Tavolara.
// POST {"mode":"run"}            orchestratore (cron): METAR + una sotto-invocazione per webcam + fusione + scrittura DB. Risponde 202 e lavora in background.
// POST {"mode":"run","wait":true} come sopra ma attende e restituisce lo stato (test manuale)
// POST {"mode":"source", ...}     interno: analizza una sola webcam (CPU separata per sorgente)
// Autenticazione: JWT del progetto (verify_jwt) + header x-occhio-secret confrontato col segreto in Vault (RPC solo service_role).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { analyseWebcam, decodeJpeg, fuse, nightNulls, ocrAmp, ocrAmpTime, parseMetar, sunElevation, type Obs, type Source } from "./lib.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const UA = "TavolaraMap-OcchioUnico/1.0 (meteo; 1 richiesta per sorgente ogni 15 min)";
const METAR_URL = "https://aviationweather.gov/api/data/metar?ids=LIEO&format=json";
const KN_PER_KMH = 0.539957;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

async function sha1Hex(b: Uint8Array) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-1", b as BufferSource));
  return Array.from(d, (x) => x.toString(16).padStart(2, "0")).join("");
}
async function fetchBytes(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const lm = r.headers.get("last-modified");
  return { bytes: new Uint8Array(await r.arrayBuffer()), lastModified: lm ? new Date(lm) : null };
}

async function analyseSource(src: Source, runId: string, refTemp: number | null, refRh: number | null): Promise<Obs[]> {
  const now = new Date();
  const o: Obs = { source_id: src.id, run_id: runId, fetched_at: now.toISOString(), status: "error" };
  const out: Obs[] = [o];
  const isAmp = src.id === "amp_tavolara_cam";
  const night = sunElevation(src.latitude, src.longitude, now) < -3;
  if (night && !isAmp) { // di notte niente richiesta all'immagine
    Object.assign(o, nightNulls(), { status: "night", observed_at: now.toISOString(), time_source: "fetch", daylight: 0,
      sun_elevation_deg: Math.round(sunElevation(src.latitude, src.longitude, now) * 10) / 10 });
    return out;
  }
  try {
    let { bytes, lastModified } = await fetchBytes(src.image_url!);
    const sha = await sha1Hex(bytes);
    // fotogramma congelato: stessa impronta gia' vista da oltre 3 ore
    const { data: first } = await db.from("eye_observations").select("fetched_at").eq("source_id", src.id).eq("image_sha1", sha)
      .order("fetched_at", { ascending: true }).limit(1);
    const firstSeen = first?.[0]?.fetched_at ? new Date(first[0].fetched_at) : null;
    const { full, small } = decodeJpeg(bytes);
    bytes = new Uint8Array(0); // nessuna copia trattenuta (Skyline: solo in memoria, mai salvata)
    let ts = lastModified, tsrc = lastModified ? "last-modified" : "fetch";
    let station: Obs | null = null;
    if (isAmp) {
      const t = ocrAmpTime(full); if (t) { ts = t; tsrc = "ocr-overlay"; }
      const a = ocrAmp(full, refTemp, refRh);
      station = { source_id: "amp_tavolara_station", run_id: runId, fetched_at: now.toISOString(), observed_at: (ts ?? now).toISOString(), time_source: tsrc,
        temperature_c: a.temperature_c, humidity_pct: a.humidity_pct, rain_mm: a.rain_mm,
        wind_speed_kn: a.wind_kmh === null ? null : Math.round(a.wind_kmh * KN_PER_KMH * 10) / 10, wind_dir_deg: null,
        temp_conf: a.temperature_c !== null ? 0.8 : 0, wind_conf: a.wind_kmh !== null ? 0.5 : 0,
        rain: a.rain_mm === 0 ? false : null, rain_conf: a.rain_mm === 0 ? 0.5 : 0,
        metrics: { template_ocr: { raw: a.raw, scores: a.scores } }, image_sha1: sha,
        status: [a.temperature_c, a.humidity_pct, a.wind_kmh, a.rain_mm].some((v) => v !== null) ? "ok" : "error" };
      if (station.status === "error") station.error = "OCR a template: nessun valore affidabile";
    }
    if (!ts && firstSeen) { ts = firstSeen; tsrc = "fetch"; } // senza Last-Modified: prima volta che si e' vista l'immagine
    const observedAt = ts ?? now;
    o.observed_at = observedAt.toISOString(); o.time_source = tsrc; o.image_sha1 = sha;
    if (src.regions) { const { o: v, m } = analyseWebcam(src, small, full, now < observedAt ? now : observedAt); Object.assign(o, v); o.metrics = m; }
    if (night) Object.assign(o, nightNulls(), { status: "night" });
    const age = (now.getTime() - observedAt.getTime()) / 60000; o.age_min = Math.round(age * 10) / 10;
    const frozen = firstSeen !== null && (now.getTime() - firstSeen.getTime()) / 60000 > 180;
    if (age > 180 || frozen) { o.status = "stale"; (o.metrics ??= {}).frozen = frozen; if (station) station.status = "stale"; }
    if (station) { station.age_min = o.age_min; out.push(station); }
  } catch (e) { o.error = String(e).slice(0, 300); }
  return out;
}

async function metarObs(runId: string): Promise<Obs> {
  const o: Obs = { source_id: "lieo_metar", run_id: runId, fetched_at: new Date().toISOString(), status: "error" };
  try {
    const r = await fetch(METAR_URL, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    const m = parseMetar(await r.json());
    Object.assign(o, { observed_at: m.observed_at.toISOString(), time_source: "metar", temperature_c: m.temperature_c, humidity_pct: m.humidity_pct,
      wind_speed_kn: m.wind_speed_kn, wind_gust_kn: m.wind_gust_kn, wind_dir_deg: m.wind_dir_deg, pressure_hpa: m.pressure_hpa, cloud_cover: m.cloud_cover,
      visibility_index: m.visibility_km === null ? null : Math.min(m.visibility_km / 10, 1), rain: m.rain, thunder: m.thunder,
      sky_class: m.fog ? "fog" : m.rain ? "rain" : null, metrics: { metar: { raw: m.raw, visibility_km: m.visibility_km, dewpoint_c: m.dewpoint_c, wx: m.wx } },
      temp_conf: 0.9, wind_conf: 0.85, cloud_cover_conf: m.cloud_cover !== null ? 0.5 : 0, visibility_conf: m.visibility_km !== null ? 0.5 : 0, rain_conf: 0.7,
      sky_class_conf: m.fog || m.rain ? 0.5 : 0, status: "ok",
      age_min: Math.round((Date.now() - m.observed_at.getTime()) / 6000) / 10 });
  } catch (e) { o.error = String(e).slice(0, 300); }
  return o;
}

const OBS_COLS = ["source_id","run_id","observed_at","fetched_at","time_source","status","age_min","daylight","sun_elevation_deg","brightness","cloud_cover","cloud_cover_conf","sky_class","sky_class_conf","visibility_index","visibility_conf","tavolara_visible","haze_index","sea_state","sea_state_conf","whitecap_ratio","sea_texture","wind_speed_kn","wind_gust_kn","wind_dir_deg","wind_conf","temperature_c","humidity_pct","temp_conf","pressure_hpa","rain","rain_mm","rain_conf","image_sha1","metrics","error"];
const STATE_COLS = ["run_id","computed_at","sky_class","sky_class_conf","cloud_cover","cloud_cover_conf","visibility_index","visibility_class","visibility_conf","tavolara_visible","haze_index","sea_state","sea_state_conf","wind_speed_kn","wind_gust_kn","wind_dir_deg","wind_conf","temperature_c","temperature_conf","humidity_pct","pressure_hpa","rain","rain_conf","thunder","daylight","alerts","summary_it","sources_used","detail"];
const pick = (o: Obs, cols: string[]) => Object.fromEntries(cols.map((c) => [c, o[c] ?? null]));

async function runAll(authHeaders: Record<string, string>) {
  const runId = crypto.randomUUID(); const t0 = Date.now();
  const { data: srcs, error } = await db.from("eye_sources").select("*").eq("active", true);
  if (error) throw error;
  const sources = srcs as Source[];
  const metar = await metarObs(runId);
  const cams = sources.filter((s) => s.kind === "webcam" && s.image_url);
  const results = await Promise.all(cams.map(async (s) => {
    try {
      const r = await fetch(URL_ + "/functions/v1/occhio-unico", { method: "POST", headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "source", run_id: runId, source_id: s.id, ref_temp: metar.temperature_c ?? null, ref_rh: metar.humidity_pct ?? null }),
        signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error("sotto-invocazione HTTP " + r.status + " " + (await r.text()).slice(0, 120));
      return (await r.json()).observations as Obs[];
    } catch (e) {
      return [{ source_id: s.id, run_id: runId, fetched_at: new Date().toISOString(), status: "error", error: String(e).slice(0, 300) }];
    }
  }));
  const obs = [metar, ...results.flat()];
  const now = new Date();
  const st = fuse(obs, sources, now); st.run_id = runId; st.detail.duration_ms = Date.now() - t0;
  const ins = await db.from("eye_observations").insert(obs.map((o) => pick(o, OBS_COLS)));
  if (ins.error) throw ins.error;
  const ins2 = await db.from("eye_state_history").insert(pick(st, STATE_COLS));
  if (ins2.error) throw ins2.error;
  return { run_id: runId, state: st, observations: obs.map((o) => pick(o, ["source_id","status","age_min","cloud_cover","sky_class","visibility_index","sea_state","temperature_c","humidity_pct","wind_speed_kn","error"])) };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "solo POST" }, 405);
  const secret = req.headers.get("x-occhio-secret") ?? "";
  const { data: okSecret, error } = await db.rpc("occhio_check_secret", { p_secret: secret });
  if (error || okSecret !== true) return json({ error: "non autorizzato" }, 401);
  const body = await req.json().catch(() => ({}));
  const authHeaders = { Authorization: req.headers.get("authorization") ?? "", "x-occhio-secret": secret };
  if (body.mode === "source") {
    const { data: s } = await db.from("eye_sources").select("*").eq("id", body.source_id).single();
    if (!s) return json({ error: "sorgente sconosciuta" }, 404);
    return json({ observations: await analyseSource(s as Source, body.run_id, body.ref_temp ?? null, body.ref_rh ?? null) });
  }
  if (body.wait) {
    try { return json(await runAll(authHeaders)); } catch (e) { return json({ error: String(e) }, 500); }
  }
  (globalThis as any).EdgeRuntime.waitUntil(runAll(authHeaders).catch((e) => console.error("occhio run fallito", e)));
  return json({ accepted: true }, 202);
});

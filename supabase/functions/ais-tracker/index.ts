// Edge Function "ais-tracker": acquisizione AIS nel raggio di Tavolara e monitoraggio traghetti
// di linea Porto San Paolo <-> Tavolara.
//
// Modalità supportate (POST JSON, protette da header x-ais-secret confrontato con env AIS_INGEST_SECRET):
// 1. {"mode":"poll"}   -> interroga la sorgente configurata (AISHub REST oppure WebSocket Open Waters / AISStream-compatible).
// 2. {"mode":"ingest","vessels":[...]} -> riceve posizioni da un ricevitore AIS locale (es. RTL-SDR + AIS-catcher a Porto San Paolo/Olbia).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// Area operativa Tavolara + Porto San Paolo + Molara + Capo Ceraso + Golfo Aranci (~15 km)
const TAVOLARA = { lat: 40.905, lon: 9.705 };
const PORTO_SAN_PAOLO = { lat: 40.88104, lon: 9.63752 };
const SPALMATORE = { lat: 40.89398, lon: 9.68316 };
const BBOX = { latMin: 40.76, lonMin: 9.52, latMax: 41.03, lonMax: 9.84 };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

type RawVessel = {
  mmsi: string;
  name?: string;
  callsign?: string | null;
  imo?: string | null;
  ais_ship_type?: number | null;
  latitude: number;
  longitude: number;
  sog_kn?: number | null;
  cog_deg?: number | null;
  heading_deg?: number | null;
  nav_status?: string;
  length_m?: number | null;
  beam_m?: number | null;
  destination?: string;
  observed_at?: string;
  source?: string;
};

type FleetRow = {
  id: string;
  name: string;
  mmsi: string | null;
};

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a))));
}

function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function classifyShipType(
  aisType: number | null | undefined,
  isLineFerry: boolean
): "line_ferry" | "ferry" | "sail" | "motor" | "fishing" | "cargo" | "other" {
  if (isLineFerry) return "line_ferry";
  if (aisType == null || !Number.isFinite(aisType)) return "motor";
  if (aisType === 36) return "sail";
  if (aisType === 37) return "motor";
  if (aisType === 30) return "fishing";
  if (aisType >= 60 && aisType <= 69) return "ferry";
  if (aisType >= 70 && aisType <= 89) return "cargo";
  return "other";
}

function inferRouteDirection(
  lat: number,
  lon: number,
  sogKn: number | null,
  cogDeg: number | null,
  isLineFerry: boolean
): "to_tavolara" | "to_porto_san_paolo" | "docked_psp" | "docked_tavolara" | "anchored" | "cruising" {
  const distPsp = haversineM(lat, lon, PORTO_SAN_PAOLO.lat, PORTO_SAN_PAOLO.lon);
  const distSpalm = haversineM(lat, lon, SPALMATORE.lat, SPALMATORE.lon);
  const speed = sogKn ?? 0;

  if (distPsp <= 350 && speed < 2.0) return "docked_psp";
  if (distSpalm <= 350 && speed < 2.0) return "docked_tavolara";
  if (speed < 0.8) return "anchored";

  if (isLineFerry && cogDeg != null && Number.isFinite(cogDeg)) {
    // Rotta Porto San Paolo -> Spalmatore: circa 65°-75° (ENE). Ritorno: circa 245°-255° (OSO).
    if (cogDeg >= 20 && cogDeg <= 130) return "to_tavolara";
    if (cogDeg >= 200 && cogDeg <= 310) return "to_porto_san_paolo";
  }
  return "cruising";
}

async function fetchFromAisHub(username: string): Promise<RawVessel[]> {
  const url =
    `https://data.aishub.net/ws.php?username=${encodeURIComponent(username)}` +
    `&format=1&output=json&compress=0` +
    `&latmin=${BBOX.latMin}&latmax=${BBOX.latMax}&lonmin=${BBOX.lonMin}&lonmax=${BBOX.lonMax}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`AISHub HTTP ${res.status}`);
  const payload = await res.json();
  const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
  const out: RawVessel[] = [];
  for (const r of rows) {
    const mmsi = String(r.MMSI ?? "").trim();
    const lat = Number(r.LATITUDE);
    const lon = Number(r.LONGITUDE);
    if (!/^[0-9]{9}$/.test(mmsi) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({
      mmsi,
      name: String(r.NAME ?? "").trim(),
      callsign: r.CALLSIGN ? String(r.CALLSIGN).trim() : null,
      imo: r.IMO ? String(r.IMO).trim() : null,
      ais_ship_type: Number.isFinite(Number(r.TYPE)) ? Number(r.TYPE) : null,
      latitude: lat,
      longitude: lon,
      sog_kn: Number.isFinite(Number(r.SOG)) ? Number(r.SOG) : null,
      cog_deg: Number.isFinite(Number(r.COG)) ? Number(r.COG) : null,
      heading_deg:
        Number.isFinite(Number(r.HEADING)) && Number(r.HEADING) <= 360 ? Number(r.HEADING) : null,
      destination: String(r.DEST ?? "").trim(),
      observed_at: r.TIME ? new Date(String(r.TIME)).toISOString() : new Date().toISOString(),
      source: "aishub",
    });
  }
  return out;
}

async function fetchFromWebSocketBurst(wsUrl: string, apiKey: string, durationMs = 7000): Promise<RawVessel[]> {
  return await new Promise((resolve, reject) => {
    const byMmsi = new Map<string, RawVessel>();
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(Array.from(byMmsi.values()));
    }, durationMs);

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          APIKey: apiKey,
          BoundingBoxes: [
            [
              [BBOX.latMin, BBOX.lonMin],
              [BBOX.latMax, BBOX.lonMax],
            ],
          ],
          FilterMessageTypes: ["PositionReport", "StandardClassBPositionReport", "ShipStaticData"],
        })
      );
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(typeof ev.data === "string" ? ev.data : "");
        const meta = msg.MetaData ?? {};
        const mmsi = String(meta.MMSI ?? "").trim();
        if (!/^[0-9]{9}$/.test(mmsi)) return;

        const existing = byMmsi.get(mmsi);
        const pos = msg.Message?.PositionReport ?? msg.Message?.StandardClassBPositionReport;
        const stat = msg.Message?.ShipStaticData;

        const lat = Number(pos?.Latitude ?? meta.latitude ?? existing?.latitude);
        const lon = Number(pos?.Longitude ?? meta.longitude ?? existing?.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

        const cog = Number(pos?.Cog);
        const hdg = Number(pos?.TrueHeading);
        const sog = Number(pos?.Sog);

        byMmsi.set(mmsi, {
          mmsi,
          name: String(meta.ShipName ?? stat?.Name ?? existing?.name ?? "").trim(),
          callsign: stat?.CallSign ? String(stat.CallSign).trim() : existing?.callsign ?? null,
          imo: stat?.ImoNumber ? String(stat.ImoNumber) : existing?.imo ?? null,
          ais_ship_type: Number.isFinite(Number(stat?.Type))
            ? Number(stat.Type)
            : existing?.ais_ship_type ?? null,
          latitude: lat,
          longitude: lon,
          sog_kn: Number.isFinite(sog) ? sog : existing?.sog_kn ?? null,
          cog_deg: Number.isFinite(cog) && cog <= 360 ? cog : existing?.cog_deg ?? null,
          heading_deg:
            Number.isFinite(hdg) && hdg <= 360 ? hdg : existing?.heading_deg ?? null,
          destination: String(stat?.Destination ?? existing?.destination ?? "").trim(),
          observed_at: meta.time_utc ? new Date(String(meta.time_utc)).toISOString() : new Date().toISOString(),
          source: wsUrl.includes("openwaters") ? "openwaters" : "ais_ws",
        });
      } catch {
        // Ignora singoli messaggi malformati.
      }
    };

    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Errore connessione WebSocket AIS"));
    };
  });
}

async function persistVessels(rawList: RawVessel[]) {
  const { data: fleetRows } = await db
    .from("ferry_fleet")
    .select("id, name, mmsi")
    .eq("active", true);
  const fleet = (fleetRows ?? []) as FleetRow[];

  const latestUpserts = [];
  const historyInserts = [];

  for (const raw of rawList) {
    if (!/^[0-9]{9}$/.test(raw.mmsi)) continue;
    if (
      raw.latitude < BBOX.latMin ||
      raw.latitude > BBOX.latMax ||
      raw.longitude < BBOX.lonMin ||
      raw.longitude > BBOX.lonMax
    ) {
      continue;
    }

    const normRawName = normalizeName(raw.name ?? "");
    const matchedFleet = fleet.find(
      (f) =>
        (f.mmsi && f.mmsi === raw.mmsi) ||
        (normRawName.length >= 4 && normalizeName(f.name) === normRawName)
    );

    const isLineFerry = Boolean(matchedFleet);
    const vesselClass = classifyShipType(raw.ais_ship_type, isLineFerry);
    const routeDir = inferRouteDirection(
      raw.latitude,
      raw.longitude,
      raw.sog_kn ?? null,
      raw.cog_deg ?? raw.heading_deg ?? null,
      isLineFerry
    );
    const distTav = haversineM(raw.latitude, raw.longitude, TAVOLARA.lat, TAVOLARA.lon);
    const observedAt = raw.observed_at ?? new Date().toISOString();

    latestUpserts.push({
      mmsi: raw.mmsi,
      name: (raw.name || matchedFleet?.name || `MMSI ${raw.mmsi}`).trim(),
      callsign: raw.callsign ?? null,
      imo: raw.imo ?? null,
      vessel_class: vesselClass,
      ais_ship_type: raw.ais_ship_type ?? null,
      is_line_ferry: isLineFerry,
      ferry_fleet_id: matchedFleet?.id ?? null,
      latitude: Number(raw.latitude.toFixed(6)),
      longitude: Number(raw.longitude.toFixed(6)),
      sog_kn: raw.sog_kn != null ? Number(raw.sog_kn.toFixed(1)) : null,
      cog_deg: raw.cog_deg != null ? Math.round(raw.cog_deg) % 360 : null,
      heading_deg: raw.heading_deg != null ? Math.round(raw.heading_deg) % 360 : null,
      nav_status: raw.nav_status ?? "",
      length_m: raw.length_m ?? null,
      beam_m: raw.beam_m ?? null,
      destination: raw.destination ?? "",
      route_direction: routeDir,
      distance_tavolara_m: distTav,
      source: raw.source ?? "ais",
      observed_at: observedAt,
    });

    historyInserts.push({
      mmsi: raw.mmsi,
      ferry_fleet_id: matchedFleet?.id ?? null,
      is_line_ferry: isLineFerry,
      latitude: Number(raw.latitude.toFixed(6)),
      longitude: Number(raw.longitude.toFixed(6)),
      sog_kn: raw.sog_kn != null ? Number(raw.sog_kn.toFixed(1)) : null,
      cog_deg: raw.cog_deg != null ? Math.round(raw.cog_deg) % 360 : null,
      heading_deg: raw.heading_deg != null ? Math.round(raw.heading_deg) % 360 : null,
      route_direction: routeDir,
      source: raw.source ?? "ais",
      observed_at: observedAt,
    });

    // Registra corse di linea Porto San Paolo <-> Tavolara
    if (isLineFerry && (routeDir === "to_tavolara" || routeDir === "to_porto_san_paolo")) {
      const { data: openCrossing } = await db
        .from("ferry_crossings_log")
        .select("id")
        .eq("mmsi", raw.mmsi)
        .eq("status", "in_transit")
        .order("departed_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!openCrossing) {
        await db.from("ferry_crossings_log").insert({
          ferry_fleet_id: matchedFleet?.id ?? null,
          mmsi: raw.mmsi,
          vessel_name: matchedFleet?.name ?? raw.name ?? raw.mmsi,
          direction: routeDir,
          departed_at: observedAt,
          avg_speed_kn: raw.sog_kn ?? null,
          status: "in_transit",
        });
      }
    } else if (isLineFerry && (routeDir === "docked_tavolara" || routeDir === "docked_psp")) {
      const { data: openCrossing } = await db
        .from("ferry_crossings_log")
        .select("id, departed_at")
        .eq("mmsi", raw.mmsi)
        .eq("status", "in_transit")
        .order("departed_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (openCrossing) {
        const durMin = Math.max(
          1,
          Math.round((new Date(observedAt).getTime() - new Date(openCrossing.departed_at).getTime()) / 60000)
        );
        await db
          .from("ferry_crossings_log")
          .update({
            arrived_at: observedAt,
            duration_min: durMin,
            status: "completed",
          })
          .eq("id", openCrossing.id);
      }
    }
  }

  if (latestUpserts.length > 0) {
    const up = await db.from("ais_vessels_latest").upsert(latestUpserts, { onConflict: "mmsi" });
    if (up.error) throw up.error;
    const hi = await db.from("ais_positions_history").insert(historyInserts);
    if (hi.error) throw hi.error;
  }

  return { saved: latestUpserts.length };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Solo POST" }, 405);

  const expectedSecret = Deno.env.get("AIS_INGEST_SECRET") ?? "";
  const providedSecret = req.headers.get("x-ais-secret") ?? "";
  if (expectedSecret && providedSecret !== expectedSecret) {
    return json({ error: "Non autorizzato" }, 401);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const mode = body.mode ?? "poll";

    if (mode === "ingest") {
      const vessels = Array.isArray(body.vessels) ? (body.vessels as RawVessel[]) : [];
      const res = await persistVessels(vessels);
      return json({ ok: true, mode, ...res });
    }

    const aisHubUser = Deno.env.get("AISHUB_USERNAME")?.trim() ?? "";
    const wsUrl = Deno.env.get("AIS_WS_URL")?.trim() ?? "wss://ais.openwaters.io/v0/stream";
    const wsKey = Deno.env.get("AIS_API_KEY")?.trim() ?? "";

    let collected: RawVessel[] = [];
    if (aisHubUser) {
      collected = await fetchFromAisHub(aisHubUser);
    } else if (wsKey) {
      collected = await fetchFromWebSocketBurst(wsUrl, wsKey, 7000);
    } else {
      return json({
        ok: false,
        status: "unconfigured",
        message: "Configura AISHUB_USERNAME oppure AIS_API_KEY (es. Open Waters) oppure invia posizioni via mode=ingest.",
      });
    }

    const res = await persistVessels(collected);
    return json({ ok: true, mode, received: collected.length, ...res });
  } catch (err) {
    return json({ ok: false, error: String(err).slice(0, 300) }, 500);
  }
});

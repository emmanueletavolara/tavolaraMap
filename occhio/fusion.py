"""Fusione: un solo 'stato unico' meteo per l'area di Tavolara + allerte in italiano."""
import math
from datetime import datetime, timezone
from .extract import haversine_km
from .sources import TAVOLARA

SEA_ORDER = ['calm', 'rippled', 'choppy', 'rough']
SEA_IT = {'calm':'calmo','rippled':'poco mosso','choppy':'mosso','rough':'agitato'}
SKY_IT = {'clear':'sereno','partly':'poco nuvoloso','overcast':'coperto','rain':'pioggia','fog':'nebbia'}
DIR16 = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSO','SO','OSO','O','ONO','NO','NNO']

def dir_it(deg): return None if deg is None else DIR16[int((deg % 360)/22.5 + 0.5) % 16]

def freshness(age_min):
    if age_min is None or age_min > 180: return 0.0   # oltre 3 ore: scartato
    return math.exp(-max(age_min, 0)/90)

# scala di distanza: le grandezze sinottiche (vento, temperatura, pressione) variano piu' lentamente nello spazio
# di quelle 'ottiche' (nuvole viste, visibilita', mare inquadrato)
STATION_KM, OPTICAL_KM = 40.0, 15.0
def dist_w(d_km, scale=OPTICAL_KM): return math.exp(-d_km/scale)

def wmean(pairs):
    pairs = [(v, w) for v, w in pairs if v is not None and w > 0]
    if not pairs: return None, 0.0
    W = sum(w for _, w in pairs)
    conf = 1 - math.prod(1 - min(w, 0.95) for _, w in pairs)
    return sum(v*w for v, w in pairs)/W, round(conf, 2)

def wvote(pairs):
    acc = {}
    for c, w in pairs:
        if c is not None and w > 0: acc[c] = acc.get(c, 0) + w
    if not acc: return None, 0.0, {}
    best = max(acc, key=acc.get); tot = sum(acc.values())
    return best, round(min(1.0, acc[best]/tot*(1 - math.exp(-tot*2))), 2), {k: round(v, 3) for k, v in acc.items()}

def sea_from_wind(kn):
    """Stima fisica grezza (Beaufort, fetch limitato nel canale di Tavolara)."""
    if kn is None: return None
    return 'calm' if kn < 4 else 'rippled' if kn < 11 else 'choppy' if kn < 20 else 'rough'

def fuse(obs, sources, now=None):
    now = now or datetime.now(timezone.utc)
    S = {s['id']: s for s in sources}
    def W(o, conf, scale=OPTICAL_KM):
        s = S[o['source_id']]
        age = (now - o['observed_at']).total_seconds()/60 if o.get('observed_at') else None
        return conf*freshness(age)*dist_w(haversine_km((s['lat'], s['lon']), TAVOLARA), scale)
    def WS(o, conf): return W(o, conf, STATION_KM)
    ok = [o for o in obs if o.get('status') in ('ok', 'night')]
    st = {}
    st['temperature_c'], st['temperature_conf'] = wmean([(o.get('temperature_c'), WS(o, o.get('temp_conf', 0))) for o in ok])
    st['humidity_pct'], st['humidity_conf'] = wmean([(o.get('humidity_pct'), WS(o, o.get('temp_conf', 0))) for o in ok])
    # vento: media vettoriale
    vx = []; vy = []; sp = []
    for o in ok:
        if o.get('wind_speed_kn') is None: continue
        w = WS(o, o.get('wind_conf', 0)); sp.append((o['wind_speed_kn'], w))
        if o.get('wind_dir_deg') is not None and o['wind_speed_kn'] > 0:
            r = math.radians(o['wind_dir_deg'])
            vx.append((math.sin(r)*o['wind_speed_kn'], w)); vy.append((math.cos(r)*o['wind_speed_kn'], w))
    st['wind_speed_kn'], st['wind_conf'] = wmean(sp)
    ex, _ = wmean(vx); ey, _ = wmean(vy)
    st['wind_dir_deg'] = None if ex is None else round((math.degrees(math.atan2(ex, ey)) + 360) % 360)
    gusts = [o['wind_gust_kn'] for o in ok if o.get('wind_gust_kn') is not None and WS(o, o.get('wind_conf', 0)) > 0]
    st['wind_gust_kn'] = max(gusts) if gusts else None
    st['pressure_hpa'] = next((o.get('pressure_hpa') for o in ok if o.get('pressure_hpa')), None)
    st['cloud_cover'], st['cloud_cover_conf'] = wmean([(o.get('cloud_cover'), W(o, o.get('cloud_cover_conf', 0))) for o in ok])
    st['visibility_index'], st['visibility_conf'] = wmean([(o.get('visibility_index'), W(o, o.get('visibility_conf', 0))) for o in ok])
    tv = [(o['tavolara_visible'], W(o, o.get('visibility_conf', 0))) for o in ok if o.get('tavolara_visible') is not None]
    st['tavolara_visible'], _, _ = wvote(tv)
    st['haze_index'], _ = wmean([(o.get('haze_index'), W(o, o.get('visibility_conf', 0)*0.7)) for o in ok])
    rain_votes = [(1.0 if o.get('rain') else 0.0, WS(o, o.get('rain_conf', 0))) for o in ok if o.get('rain') is not None]
    rain_p, rain_conf = wmean(rain_votes)
    st['rain'] = None if rain_p is None else rain_p >= 0.5
    st['rain_conf'] = rain_conf
    st['thunder'] = any(o.get('thunder') for o in ok)
    sea_pairs = [(o.get('sea_state'), W(o, o.get('sea_state_conf', 0))) for o in ok]
    if st['wind_speed_kn'] is not None:
        sea_pairs.append((sea_from_wind(max(st['wind_speed_kn'], (st['wind_gust_kn'] or 0)*0.7)), 0.35*st['wind_conf']))
    st['sea_state'], st['sea_state_conf'], st['sea_votes'] = wvote(sea_pairs)
    # classe cielo
    sky, sky_conf, votes = wvote([(o.get('sky_class'), W(o, o.get('sky_class_conf', 0))) for o in ok])
    cc = st['cloud_cover']
    if cc is not None:  # coerenza con copertura fusa
        sky_cc = 'clear' if cc <= 0.25 else 'partly' if cc <= 0.75 else 'overcast'
        if sky not in ('rain', 'fog'): sky = sky_cc
    if st['rain']: sky = 'rain'
    if st['visibility_index'] is not None and st['visibility_index'] < 0.15 and (st['humidity_pct'] or 0) >= 90: sky = 'fog'
    st['sky_class'], st['sky_class_conf'], st['sky_votes'] = sky, sky_conf, votes
    vi = st['visibility_index']
    st['visibility_class'] = None if vi is None else ('buona' if vi >= 0.6 else 'discreta' if vi >= 0.35 else 'ridotta' if vi >= 0.15 else 'scarsa')
    st['daylight'], _ = wmean([(o.get('daylight'), W(o, 1)) for o in ok if o.get('daylight') is not None])
    # allerte
    al = []
    ws, wg = st['wind_speed_kn'], st['wind_gust_kn']
    if ws is not None and ws >= 20: al.append(dict(code='wind', level='arancione', label_it=f"Vento forte: {ws:.0f} nodi da {dir_it(st['wind_dir_deg'])}"))
    if wg is not None and wg >= 25: al.append(dict(code='gust', level='arancione', label_it=f"Raffiche fino a {wg:.0f} nodi"))
    if st['sea_state'] == 'rough' and st['sea_state_conf'] >= 0.2: al.append(dict(code='sea', level='arancione', label_it='Mare agitato'))
    if st['sky_class'] == 'fog' or (vi is not None and vi < 0.15 and st['visibility_conf'] >= 0.3): al.append(dict(code='visibility', level='gialla', label_it='Nebbia / visibilità ridotta'))
    if st['rain']: al.append(dict(code='rain', level='gialla', label_it='Pioggia in corso'))
    if st['thunder']: al.append(dict(code='thunder', level='rossa', label_it='Temporale in zona'))
    st['alerts'] = al
    parts = [SKY_IT.get(st['sky_class'], 'cielo n.d.').capitalize()]
    if st['temperature_c'] is not None: parts.append(f"{st['temperature_c']:.0f}°C")
    if ws is not None: parts.append(f"vento {ws:.0f} kn" + (f" da {dir_it(st['wind_dir_deg'])}" if st['wind_dir_deg'] is not None else ''))
    if st['sea_state']: parts.append(f"mare {SEA_IT[st['sea_state']]}")
    if st['visibility_class']: parts.append(f"visibilità {st['visibility_class']}")
    st['summary_it'] = ', '.join(parts)
    st['sources_used'] = sum(1 for o in ok if any(W(o, o.get(k, 0)) > 0 for k in ('cloud_cover_conf','visibility_conf','sea_state_conf','wind_conf','temp_conf')))
    for k in ('temperature_c','humidity_pct','wind_speed_kn','cloud_cover','visibility_index','haze_index','daylight'):
        if st[k] is not None: st[k] = round(st[k], 3 if k in ('cloud_cover','visibility_index','haze_index','daylight') else 1)
    st['computed_at'] = now
    return st

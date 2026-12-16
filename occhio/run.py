"""Esegue un giro completo dell'Occhio Unico: fetch -> metriche -> fusione -> SQL -> render.
Uso: python3 -m occhio.run   (dalla cartella /workspace/occhio-unico)"""
import json, uuid, hashlib, os, sys, traceback, time
from datetime import datetime, timezone
import numpy as np, cv2
from .sources import SOURCES
from .extract import fetch, analyse_webcam, ocr_amp, ocr_amp_time, parse_metar, haversine_km
from .fusion import fuse
from . import render

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KN_PER_KMH = 0.539957

def blank(src_id, fetched):
    return dict(source_id=src_id, fetched_at=fetched, observed_at=None, time_source=None, status='error')

def main(debug=True):
    run_id = str(uuid.uuid4()); now = datetime.now(timezone.utc)
    S = {s['id']: s for s in SOURCES}; obs = []
    amp_img = None
    for s in SOURCES:
        if s['kind'] != 'webcam': continue
        o = blank(s['id'], datetime.now(timezone.utc))
        try:
            body, lm = fetch(s['image_url'])
            img = cv2.imdecode(np.frombuffer(body, np.uint8), cv2.IMREAD_COLOR)
            o['image_sha1'] = hashlib.sha1(body).hexdigest()
            if s['id'] == 'amp_tavolara_cam': amp_img = img
            del body
            ts = lm; o['time_source'] = 'last-modified' if lm else 'fetch'
            if s['id'] == 'amp_tavolara_cam':
                amp = ocr_amp_time(img)
                if amp['observed_at']: ts, o['time_source'] = amp['observed_at'], 'ocr-overlay'
            o['observed_at'] = ts or o['fetched_at']
            vals, metrics = analyse_webcam(s, img, o['observed_at'])
            o.update(vals); o['metrics'] = metrics
            age = (now - o['observed_at']).total_seconds()/60
            o['age_min'] = round(age, 1)
            if age > 180: o['status'] = 'stale'
            if debug and not s['transient_only']:
                dbg = img.copy(); h, w = dbg.shape[:2]
                cols = dict(sky=(255,200,0), sea=(0,255,0), target=(0,0,255), horizon_ref=(0,255,255))
                for k, c in cols.items():
                    r = (s['regions'] or {}).get(k)
                    if r: cv2.rectangle(dbg, (int(r[0]*w), int(r[1]*h)), (int(r[2]*w), int(r[3]*h)), c, max(2, w//400))
                os.makedirs(f'{BASE}/debug', exist_ok=True)
                cv2.imwrite(f"{BASE}/debug/{s['id']}.jpg", cv2.resize(dbg, (640, int(640*h/w))), [cv2.IMWRITE_JPEG_QUALITY, 70])
            del img
        except Exception as e:
            o['error'] = f'{type(e).__name__}: {e}'
        obs.append(o); time.sleep(0.5)
    # METAR
    o = blank('lieo_metar', datetime.now(timezone.utc))
    try:
        body, _ = fetch(S['lieo_metar']['page_url']); m = parse_metar(json.loads(body))
        o.update(observed_at=m['observed_at'], time_source='metar', temperature_c=m['temperature_c'], humidity_pct=m['humidity_pct'],
                 wind_speed_kn=m['wind_speed_kn'], wind_gust_kn=m['wind_gust_kn'], wind_dir_deg=m['wind_dir_deg'], pressure_hpa=m['pressure_hpa'],
                 cloud_cover=m['cloud_cover'], visibility_index=None if m['visibility_km'] is None else min(m['visibility_km']/10, 1.0),
                 rain=m['rain'], thunder=m['thunder'], sky_class=('fog' if m['fog'] else 'rain' if m['rain'] else None),
                 metrics=dict(metar=dict(raw=m['raw'], visibility_km=m['visibility_km'], dewpoint_c=m['dewpoint_c'], wx=m['wx'])),
                 temp_conf=0.9, wind_conf=0.85, cloud_cover_conf=0.5 if m['cloud_cover'] is not None else 0,
                 visibility_conf=0.5 if m['visibility_km'] is not None else 0, rain_conf=0.7, sky_class_conf=0.5 if (m['fog'] or m['rain']) else 0, status='ok')
        o['age_min'] = round((now - o['observed_at']).total_seconds()/60, 1)
    except Exception as e: o['error'] = f'{type(e).__name__}: {e}'
    obs.append(o)
    # stazione AMP (OCR, stessa immagine: nessuna richiesta in piu')
    o = blank('amp_tavolara_station', datetime.now(timezone.utc))
    if amp_img is not None:
        mref = next((x for x in obs if x['source_id']=='lieo_metar' and x.get('status')=='ok'), {})
        a = ocr_amp(amp_img, mref.get('temperature_c'), mref.get('humidity_pct'))
        o.update(observed_at=a['observed_at'] or o['fetched_at'], time_source='ocr-overlay' if a['observed_at'] else 'fetch',
                 temperature_c=a['temperature_c'], humidity_pct=a['humidity_pct'], rain_mm=a['rain_mm'],
                 wind_speed_kn=None if a['wind_kmh'] is None else round(a['wind_kmh']*KN_PER_KMH, 1),
                 wind_dir_deg=None, metrics=dict(ocr=dict(votes=a['votes'], raw_top=a['raw_top'], wind_dir_it=a['wind_dir'])))
        from .extract import DIRS
        if a['wind_dir'] in DIRS: o['wind_dir_deg'] = DIRS[a['wind_dir']]
        # pioggia: il valore sulla barra e' (probabilmente) cumulato giornaliero -> 0.0 significa 'nessuna pioggia oggi'
        if a['rain_mm'] == 0.0: o['rain'], o['rain_conf'] = False, 0.5
        o['temp_conf'] = 0.8 if a['temperature_c'] is not None else 0
        o['wind_conf'] = 0.5 if a['wind_kmh'] is not None else 0
        o['status'] = 'ok' if any(a[k] is not None for k in ('temperature_c','humidity_pct','wind_kmh','rain_mm')) else 'error'
        o['age_min'] = round((now - o['observed_at']).total_seconds()/60, 1)
    else: o['error'] = 'immagine AMP non disponibile'
    obs.append(o)
    state = fuse(obs, SOURCES, now); state['run_id'] = run_id
    os.makedirs(f'{BASE}/runs', exist_ok=True)
    ser = lambda x: x.isoformat() if isinstance(x, datetime) else (bool(x) if isinstance(x, np.bool_) else float(x) if isinstance(x, np.floating) else str(x))
    payload = dict(run_id=run_id, observations=obs, state=state)
    js = json.dumps(payload, default=ser, ensure_ascii=False, indent=1)
    stamp = now.strftime('%Y%m%dT%H%M%SZ')
    open(f'{BASE}/runs/{stamp}.json', 'w').write(js); open(f'{BASE}/runs/latest.json', 'w').write(js)
    open(f'{BASE}/runs/latest_insert.sql', 'w').write(to_sql(json.loads(js)))
    render.render(json.loads(js), SOURCES, f'{BASE}/occhio.svg', f'{BASE}/occhio.png')
    return payload

OBS_COLS = ['source_id','run_id','observed_at','fetched_at','time_source','status','age_min','daylight','sun_elevation_deg','brightness',
            'cloud_cover','cloud_cover_conf','sky_class','sky_class_conf','visibility_index','visibility_conf','tavolara_visible','haze_index',
            'sea_state','sea_state_conf','whitecap_ratio','sea_texture','wind_speed_kn','wind_gust_kn','wind_dir_deg','wind_conf',
            'temperature_c','humidity_pct','temp_conf','pressure_hpa','rain','rain_mm','rain_conf','image_sha1','metrics','error']
STATE_COLS = ['run_id','computed_at','sky_class','sky_class_conf','cloud_cover','cloud_cover_conf','visibility_index','visibility_class','visibility_conf',
              'tavolara_visible','haze_index','sea_state','sea_state_conf','wind_speed_kn','wind_gust_kn','wind_dir_deg','wind_conf','temperature_c',
              'temperature_conf','humidity_pct','pressure_hpa','rain','rain_conf','thunder','daylight','alerts','summary_it','sources_used','detail']

def lit(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return repr(v)
    if isinstance(v, (dict, list)): v = json.dumps(v, ensure_ascii=False); return "'" + v.replace("'", "''") + "'::jsonb"
    return "'" + str(v).replace("'", "''") + "'"

def to_sql(p):
    rows = []
    for o in p['observations']:
        o = dict(o); o['run_id'] = p['run_id']
        rows.append('(' + ','.join(lit(o.get(c)) for c in OBS_COLS) + ')')
    st = dict(p['state'])
    st['detail'] = dict(sky_votes=st.get('sky_votes'), sea_votes=st.get('sea_votes'), humidity_conf=st.get('humidity_conf'))
    sql = f"insert into public.eye_observations ({','.join(OBS_COLS)}) values\n" + ',\n'.join(rows) + ';\n'
    sql += f"insert into public.eye_state_history ({','.join(STATE_COLS)}) values (" + ','.join(lit(st.get(c)) for c in STATE_COLS) + ');\n'
    return sql

if __name__ == '__main__':
    p = main()
    print(json.dumps(p['state'], default=str, ensure_ascii=False))

"""Estrazione metriche meteo dalle immagini webcam + OCR barra AMP + METAR.
Tutto in memoria: le immagini non vengono salvate (salvo overlay di debug opzionale, mai per sorgenti transient_only)."""
import math, re, json, hashlib, subprocess, tempfile, os, urllib.request
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from zoneinfo import ZoneInfo
import numpy as np, cv2

UA = 'TavolaraMap-OcchioUnico/0.1 (prototipo meteo; 1 richiesta per sorgente)'
ROME = ZoneInfo('Europe/Rome')

def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read(); hdr = dict(r.headers)
    lm = None
    for k, v in hdr.items():
        if k.lower() == 'last-modified':
            try: lm = parsedate_to_datetime(v).astimezone(timezone.utc)
            except Exception: pass
    return body, lm

def haversine_km(a, b):
    (la1, lo1), (la2, lo2) = a, b
    p = math.pi/180
    h = math.sin((la2-la1)*p/2)**2 + math.cos(la1*p)*math.cos(la2*p)*math.sin((lo2-lo1)*p/2)**2
    return 12742*math.asin(math.sqrt(h))

def sun_elevation(lat, lon, t):
    """Elevazione solare (gradi), algoritmo NOAA semplificato."""
    d = (t - datetime(2000,1,1,12,tzinfo=timezone.utc)).total_seconds()/86400
    g = math.radians((357.529 + 0.98560028*d) % 360)
    q = (280.459 + 0.98564736*d) % 360
    L = math.radians((q + 1.915*math.sin(g) + 0.020*math.sin(2*g)) % 360)
    e = math.radians(23.439 - 0.00000036*d)
    ra = math.atan2(math.cos(e)*math.sin(L), math.cos(L)); dec = math.asin(math.sin(e)*math.sin(L))
    gmst = (18.697374558 + 24.06570982441908*d) % 24
    ha = math.radians((gmst*15 + lon) % 360) - ra
    la = math.radians(lat)
    return math.degrees(math.asin(math.sin(la)*math.sin(dec) + math.cos(la)*math.cos(dec)*math.cos(ha)))

def crop(img, r):
    h, w = img.shape[:2]
    x0, y0, x1, y1 = r
    return img[int(y0*h):int(y1*h), int(x0*w):int(x1*w)]

def clip01(x): return float(max(0.0, min(1.0, x)))

def sky_metrics(img, r):
    hsv = cv2.cvtColor(crop(img, r), cv2.COLOR_BGR2HSV).reshape(-1, 3).astype(np.int32)
    H, S, V = hsv[:,0], hsv[:,1], hsv[:,2]
    glare = V >= 245
    blue = (H >= 85) & (H <= 130) & (S >= 35) & (V >= 70) & ~glare
    white = (S < 35) & (V >= 110) & ~glare
    dark = (S < 45) & (V < 110) & (V >= 35)
    tot = blue.sum() + white.sum() + dark.sum()
    return dict(n=int(len(V)), mean_v=float(V.mean()), std_v=float(V.std()), mean_s=float(S.mean()),
                blue_frac=float(blue.mean()), white_frac=float(white.mean()), dark_frac=float(dark.mean()),
                glare_frac=float(glare.mean()), classified_frac=float(tot/len(V)),
                cloud_cover=(float((white.sum()+dark.sum())/tot) if tot > 0.3*len(V) else None))

def mean_l(img, r):
    lab = cv2.cvtColor(crop(img, r), cv2.COLOR_BGR2LAB)
    return float(lab[:,:,0].mean())

def mean_s(img, r):
    return float(cv2.cvtColor(crop(img, r), cv2.COLOR_BGR2HSV)[:,:,1].mean())

def edge_density(img, r):
    g = cv2.cvtColor(crop(img, r), cv2.COLOR_BGR2GRAY)
    e = cv2.Canny(g, 40, 120)
    return float((e > 0).mean())

def sea_metrics(img, r):
    c = crop(img, r)
    hsv = cv2.cvtColor(c, cv2.COLOR_BGR2HSV)
    S, V = hsv[:,:,1].astype(int), hsv[:,:,2].astype(int)
    glint = V >= 240
    foam = (S < 40) & (V >= 190) & ~glint
    g = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY).astype(np.float32)
    lap = cv2.Laplacian(cv2.GaussianBlur(g, (3,3), 0), cv2.CV_32F)
    texture = float(lap.std()/max(g.mean(), 1))
    return dict(whitecap_ratio=float(foam.mean()), glint_frac=float(glint.mean()), texture=texture, width_px=int(c.shape[1]),
                mean_hue=float(hsv[:,:,0].mean()), mean_s=float(S.mean()), mean_v=float(V.mean()))

def classify_sea(m):
    w, t = m['whitecap_ratio'], m['texture']
    if w < 0.003: cls = 'rippled' if t > 0.18 else 'calm'
    elif w < 0.015: cls = 'rippled'
    elif w < 0.05: cls = 'choppy'
    else: cls = 'rough'
    return cls

def analyse_webcam(src, img, observed_at):
    R = src['regions']; h, w = img.shape[:2]
    res_factor = clip01(w/1280)**0.5  # anteprime piccole -> meno fiducia
    elev = sun_elevation(src['lat'], src['lon'], observed_at)
    sky = sky_metrics(img, R['sky'])
    o = dict(daylight=clip01((elev+6)/12), sun_elevation_deg=round(elev,1), brightness=round(sky['mean_v']/255, 3))
    m = dict(sky=sky, image_w=w, image_h=h, res_factor=round(res_factor,2))
    if elev < -3:  # notte: le euristiche colore non valgono
        o.update(cloud_cover=None, cloud_cover_conf=0, sky_class=None, sky_class_conf=0, visibility_index=None, visibility_conf=0,
                 tavolara_visible=None, haze_index=None, sea_state=None, sea_state_conf=0, whitecap_ratio=None, sea_texture=None, status='night')
        return o, m
    cc = sky['cloud_cover']
    cc_conf = 0 if cc is None else round(0.7*res_factor*clip01(sky['classified_frac']/0.7)*(1-min(sky['glare_frac']*3, 0.6)), 2)
    if not src.get('colour_reliable', True): cc_conf = round(cc_conf*0.1, 2)
    # visibilita': contrasto Weber terra lontana / cielo sopra, oppure contrasto all'orizzonte
    if R.get('target'):
        lt, lr = mean_l(img, R['target']), mean_l(img, R['horizon_ref'])
        weber = abs(lt-lr)/max(lr, 1); ed = edge_density(img, R['target'])
        vis = clip01(0.7*clip01(weber/0.45) + 0.3*clip01(ed/0.06))
        vis_conf = round((0.6 if src['sees_tavolara'] else 0.35)*res_factor, 2)
        m['visibility'] = dict(weber=round(weber,3), edge_density=round(ed,4), l_target=round(lt,1), l_ref=round(lr,1))
    else:
        hz = R['horizon_ref']; ed = edge_density(img, hz)
        # mare aperto: una linea d'orizzonte netta indica buona visibilita'
        hh = crop(img, hz); g = cv2.cvtColor(hh, cv2.COLOR_BGR2GRAY).astype(np.float32)
        prof = g.mean(axis=1); step = float(np.abs(np.diff(cv2.GaussianBlur(prof.reshape(-1,1),(1,3),0).ravel())).max()) if len(prof) > 2 else 0
        vis = clip01(step/6.0)
        vis_conf = round(0.3*res_factor, 2)
        m['visibility'] = dict(horizon_step=round(step,2), edge_density=round(ed,4))
    hz_top, hz_low = mean_s(img, R['haze_top']), mean_s(img, R['haze_low'])
    haze = clip01(1 - hz_low/max(hz_top, 1))
    m['haze'] = dict(s_top=round(hz_top,1), s_low=round(hz_low,1))
    # classe cielo
    sky_class, sc_conf = None, 0
    if cc is not None:
        if vis < 0.15 and sky['std_v'] < 12 and cc > 0.8: sky_class, sc_conf = 'fog', 0.35
        elif cc > 0.85 and sky['mean_v'] < 100: sky_class, sc_conf = 'rain', 0.2   # solo indizio: cielo scuro e coperto
        elif cc > 0.75: sky_class, sc_conf = 'overcast', cc_conf
        elif cc > 0.25: sky_class, sc_conf = 'partly', cc_conf*0.8
        else: sky_class, sc_conf = 'clear', cc_conf
    o.update(cloud_cover=None if cc is None else round(cc,3), cloud_cover_conf=cc_conf, sky_class=sky_class, sky_class_conf=round(sc_conf,2),
             visibility_index=round(vis,3), visibility_conf=vis_conf,
             tavolara_visible=(vis > 0.25) if src['sees_tavolara'] else None, haze_index=round(haze,3))
    if R.get('sea'):
        sm = sea_metrics(img, R['sea']); m['sea'] = sm
        conf = 0.4*clip01(sm['width_px']/500)**0.5*(0.3 if sm['glint_frac'] > 0.03 else 1.0)
        o.update(sea_state=classify_sea(sm), sea_state_conf=round(conf,2), whitecap_ratio=round(sm['whitecap_ratio'],4), sea_texture=round(sm['texture'],3))
    else:
        o.update(sea_state=None, sea_state_conf=0, whitecap_ratio=None, sea_texture=None)
    o['status'] = 'ok'
    return o, m

# ---------- OCR barra AMP ----------
DIRS = {'N':0,'NNE':22.5,'NE':45,'ENE':67.5,'E':90,'ESE':112.5,'SE':135,'SSE':157.5,'S':180,'SSO':202.5,'SO':225,'OSO':247.5,'O':270,'ONO':292.5,'NO':315,'NNO':337.5}

def _ocr(gray_img, psm=7):
    with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as f: path = f.name
    cv2.imwrite(path, gray_img)
    try:
        out = subprocess.run(['tesseract', path, '-', '--psm', str(psm)], capture_output=True, text=True, timeout=30).stdout
    finally: os.unlink(path)
    return out.strip()

def _prep(c):
    g = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY)
    g = cv2.resize(g, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC)
    _, t = cv2.threshold(g, 175, 255, cv2.THRESH_BINARY)
    return 255 - t

AMP_FIELDS = {  # x0,x1 a 1920 px, whitelist, regex
    'temp': (92, 132, '0123456789.-', r'(-?\d{1,2}\.\d)'),
    'hum':  (176, 200, '0123456789%', r'(\d{1,3})'),
    'wind': (246, 342, '0123456789.KmhdaNSEO/ ', r'(\d{1,3}\.\d)\s*K.*da\s*([NSEO]{1,3})'),
    'rain': (404, 456, '0123456789.m ', r'(\d{1,3}\.\d)'),
}

def _ocr_wl(img, wl):
    with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as f: path = f.name
    cv2.imwrite(path, img)
    try: return subprocess.run(['tesseract', path, '-', '--psm', '7', '-c', 'tessedit_char_whitelist='+wl], capture_output=True, text=True, timeout=30).stdout.strip()
    finally: os.unlink(path)

def _vote_field(img, s, x0, x1, wl, rx):
    from collections import Counter
    c = img[int(1044*s):int(1076*s), int(x0*s):int(x1*s)]
    g = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY); votes = Counter()
    for th in (195, 205, 215, 225, 235):
        for fx in (3, 4, 5):
            gg = cv2.resize(g, None, fx=fx, fy=fx, interpolation=cv2.INTER_CUBIC)
            _, t = cv2.threshold(gg, th, 255, cv2.THRESH_BINARY)
            for dil in (0, 1):
                tt = cv2.dilate(t, np.ones((2, 2), np.uint8)) if dil else t
                tt = cv2.copyMakeBorder(255-tt, 20, 20, 20, 20, cv2.BORDER_CONSTANT, value=255)
                m = re.search(rx, _ocr_wl(tt, wl))
                if m: votes[m.groups()] += 1
    return [(k, v) for k, v in votes.most_common() if v >= 2]  # almeno 2 letture concordi

def ocr_amp_time(img):
    h, w = img.shape[:2]; s = w/1920
    tt = _ocr(_prep(img[0:int(30*s), 0:int(420*s)]))
    tt2 = re.sub(r'(?<=\d)[oO]|[oO](?=\d)', '0', re.sub(r'^[lI|]', '1', tt))
    m = re.search(r'(\d{2})/(\d{2})/(\d{4})\s*-\s*(\d{2}):(\d{2}):(\d{2})', tt2)
    if not m: return dict(observed_at=None)
    d, mo, y, H, M, S_ = map(int, m.groups())
    return dict(observed_at=datetime(y, mo, d, H, M, S_, tzinfo=ROME).astimezone(timezone.utc))

def ocr_amp(img, ref_temp=None, ref_rh=None):
    """OCR a voti della barra dati AMP. ref_* (METAR) servono solo a scartare letture implausibili (es. '5.8' per '15.8')."""
    h, w = img.shape[:2]; s = w/1920
    out = dict(temperature_c=None, humidity_pct=None, wind_kmh=None, wind_dir=None, rain_mm=None, observed_at=None, votes={})
    for k, (x0, x1, wl, rx) in AMP_FIELDS.items():
        cands = _vote_field(img, s, x0, x1, wl, rx); out['votes'][k] = [(list(a), b) for a, b in cands[:3]]
        if not cands: continue
        if k == 'temp':
            vals = [float(a[0]) for a, _ in cands]
            if ref_temp is not None:
                ok = [v for v in vals if abs(v - ref_temp) <= 8]
                out['temperature_c'] = min(ok, key=lambda v: abs(v-ref_temp)) if ok else None
            else: out['temperature_c'] = vals[0]
        elif k == 'hum':
            v = float(cands[0][0][0])
            if 5 <= v <= 100 and (ref_rh is None or abs(v - ref_rh) <= 35): out['humidity_pct'] = v
        elif k == 'wind':
            out['wind_kmh'] = float(cands[0][0][0]); out['wind_dir'] = cands[0][0][1]
        elif k == 'rain':
            out['rain_mm'] = float(cands[0][0][0])
    top = img[0:int(30*s), 0:int(420*s)]
    tt = _ocr(_prep(top)); out['raw_top'] = tt
    tt2 = re.sub(r'(?<=\d)[oO]|[oO](?=\d)', '0', re.sub(r'^[lI|]', '1', tt))
    m = re.search(r'(\d{2})/(\d{2})/(\d{4})\s*-\s*(\d{2}):(\d{2}):(\d{2})', tt2)
    if m:
        d, mo, y, H, M, S_ = map(int, m.groups())
        out['observed_at'] = datetime(y, mo, d, H, M, S_, tzinfo=ROME).astimezone(timezone.utc)
    return out

# ---------- METAR ----------
COVER = {'CAVOK':0.0,'SKC':0.0,'CLR':0.0,'NSC':0.0,'NCD':0.0,'FEW':0.19,'SCT':0.44,'BKN':0.75,'OVC':1.0,'VV':1.0}

def parse_metar(js):
    m = js[0]
    raw = m.get('rawOb', '')
    obs = datetime.fromtimestamp(m['obsTime'], tz=timezone.utc)
    vis = m.get('visib'); vis_km = None
    if vis is not None:
        v = str(vis); vis_km = 10.0 if v.endswith('+') else float(v)*1.609
    if 'CAVOK' in raw: vis_km = 10.0
    covers = [COVER.get(c.get('cover'), None) for c in (m.get('clouds') or [])]
    covers = [c for c in covers if c is not None]
    cc = max(covers) if covers else (0.0 if m.get('cover') in COVER else None)
    wx = m.get('wxString') or ''
    t, td = m.get('temp'), m.get('dewp')
    rh = None
    if t is not None and td is not None:
        a, b = 17.625, 243.04
        rh = 100*math.exp(a*td/(b+td) - a*t/(b+t))
    wdir = m.get('wdir'); wdir = None if wdir in (None, 'VRB') else float(wdir)
    return dict(observed_at=obs, raw=raw, temperature_c=t, dewpoint_c=td, humidity_pct=None if rh is None else round(rh,1),
                wind_speed_kn=m.get('wspd'), wind_gust_kn=m.get('wgst'), wind_dir_deg=wdir, wind_variable=('V' in raw.split('KT')[-1][:10]) if 'KT' in raw else None,
                pressure_hpa=m.get('altim'), visibility_km=vis_km, cloud_cover=cc, wx=wx,
                rain=bool(re.search(r'(RA|DZ|SH|TS)', wx)), thunder='TS' in wx, fog=bool(re.search(r'\b(FG|BR)\b', wx)))

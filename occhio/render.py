"""Render vettoriale stilizzato dello stato unico meteo (SVG + PNG via rsvg-convert)."""
import json, math, os, subprocess
from datetime import datetime
from zoneinfo import ZoneInfo
from .fusion import SEA_IT, SKY_IT, dir_it

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAND = json.load(open(f'{BASE}/data/land.json'))
W0, S0, E0, N0 = LAND['bbox']
MX, MY, MW, MH = 30, 130, 560, 655
FONT = "DejaVu Sans, Helvetica, Arial, sans-serif"

def P(lon, lat):
    return MX + (lon - W0)/(E0 - W0)*MW, MY + (N0 - lat)/(N0 - S0)*MH

def ring_path(coords):
    pts = [P(x, y) for x, y in coords]
    return 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in pts) + ' Z'

def geom_path(g):
    rings = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    out = []
    for poly in rings:
        for r in poly: out.append(ring_path(r))
    return ' '.join(out)

SEA_COL = dict(calm='#5fb3e0', rippled='#469ccf', choppy='#3280b3', rough='#22608c')
SKY_GRAD = dict(clear=('#7fbef5', '#dff0ff'), partly=('#9cc6ea', '#eef5fb'), overcast=('#9aa6b2', '#dfe3e8'),
                rain=('#6d7884', '#b9c1ca'), fog=('#c9cfd4', '#eef0f2'), night=('#13213a', '#2f4466'))

def cloud(cx, cy, s, fill='#ffffff', op=1.0, stroke='none'):
    return (f'<g opacity="{op:.2f}" fill="{fill}" stroke="{stroke}" stroke-width="2">'
            f'<circle cx="{cx-28*s:.1f}" cy="{cy+4*s:.1f}" r="{20*s:.1f}"/><circle cx="{cx:.1f}" cy="{cy-10*s:.1f}" r="{28*s:.1f}"/>'
            f'<circle cx="{cx+30*s:.1f}" cy="{cy+2*s:.1f}" r="{22*s:.1f}"/><rect x="{cx-48*s:.1f}" y="{cy+2*s:.1f}" width="{98*s:.1f}" height="{22*s:.1f}" rx="{11*s:.1f}"/></g>')

def sun(cx, cy, r):
    rays = ''.join(f'<line x1="{cx+math.cos(a)*(r+8):.1f}" y1="{cy+math.sin(a)*(r+8):.1f}" x2="{cx+math.cos(a)*(r+22):.1f}" y2="{cy+math.sin(a)*(r+22):.1f}"/>' for a in [i*math.pi/4 for i in range(8)])
    return f'<g stroke="#f6b400" stroke-width="5" stroke-linecap="round">{rays}</g><circle cx="{cx}" cy="{cy}" r="{r}" fill="#ffc928"/>'

def moon(cx, cy, r):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#f2e7b6"/><circle cx="{cx+r*0.45:.1f}" cy="{cy-r*0.3:.1f}" r="{r*0.85:.1f}" fill="#1d2d4b"/>'

def sky_icon(cls, cc, night, cx, cy):
    cc = 0 if cc is None else cc
    g = ''
    if cls in ('clear', 'partly', None):
        g += moon(cx-10, cy-10, 34) if night else sun(cx-10, cy-12, 34)
        if cls == 'partly' or cc > 0.15: g += cloud(cx+22, cy+22, 0.9 if cls == 'partly' else 0.6, '#ffffff', 0.97, '#c9d6e2')
    elif cls == 'overcast':
        g += cloud(cx-18, cy-6, 0.9, '#c3ccd5') + cloud(cx+20, cy+16, 1.0, '#e9eef3', 1, '#b8c3cd')
    elif cls == 'rain':
        g += cloud(cx, cy-8, 1.05, '#9aa5b0', 1, '#7f8b96')
        g += ''.join(f'<line x1="{cx-40+i*20}" y1="{cy+30}" x2="{cx-48+i*20}" y2="{cy+52}" stroke="#2f7fd0" stroke-width="4" stroke-linecap="round"/>' for i in range(5))
    elif cls == 'fog':
        g += cloud(cx, cy-14, 0.9, '#d5dbe0')
        g += ''.join(f'<line x1="{cx-55+(i%2)*10}" y1="{cy+22+i*12}" x2="{cx+55-(i%2)*10}" y2="{cy+22+i*12}" stroke="#a9b3bc" stroke-width="5" stroke-linecap="round"/>' for i in range(3))
    return g

def wind_arrow(cx, cy, deg, size, col='#1b3550', width=4):
    """deg = direzione DA cui soffia (meteo). La freccia punta dove va il vento."""
    if deg is None: return f'<circle cx="{cx}" cy="{cy}" r="{size*0.25:.1f}" fill="none" stroke="{col}" stroke-width="{width}"/>'
    to = math.radians(deg + 180)
    dx, dy = math.sin(to), -math.cos(to)
    x0, y0, x1, y1 = cx - dx*size/2, cy - dy*size/2, cx + dx*size/2, cy + dy*size/2
    hx, hy = -dy, dx; hs = size*0.28
    return (f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1-dx*hs*0.6:.1f}" y2="{y1-dy*hs*0.6:.1f}" stroke="{col}" stroke-width="{width}" stroke-linecap="round"/>'
            f'<path d="M{x1:.1f},{y1:.1f} L{x1-dx*hs+hx*hs*0.55:.1f},{y1-dy*hs+hy*hs*0.55:.1f} L{x1-dx*hs-hx*hs*0.55:.1f},{y1-dy*hs-hy*hs*0.55:.1f} Z" fill="{col}"/>')

def wave_pattern(state):
    n = dict(calm=0, rippled=1, choppy=2, rough=3).get(state, 0)
    if n == 0: return '', None
    sw, op = [0, 1.2, 1.6, 2.2][n], [0, 0.35, 0.5, 0.65][n]
    step = [0, 34, 24, 16][n]
    p = (f'<pattern id="waves" width="{step*2}" height="{step}" patternUnits="userSpaceOnUse">'
         f'<path d="M0,{step/2} q{step/2},-{step/3} {step},0 t{step},0" fill="none" stroke="#ffffff" stroke-width="{sw}" opacity="{op}"/>')
    if n == 3: p += f'<circle cx="{step*1.5}" cy="{step*0.3}" r="1.8" fill="#ffffff" opacity="0.8"/>'
    return p + '</pattern>', 'url(#waves)'

def conf_bar(x, y, c):
    c = c or 0
    return (f'<rect x="{x}" y="{y}" width="60" height="5" rx="2.5" fill="#d9e2ea"/>'
            f'<rect x="{x}" y="{y}" width="{60*min(c,1):.0f}" height="5" rx="2.5" fill="#3b7bbf"/>')

def render(payload, sources, svg_path, png_path):
    st = payload['state']; obs = {o['source_id']: o for o in payload['observations']}
    t = datetime.fromisoformat(st['computed_at']).astimezone(ZoneInfo('Europe/Rome'))
    night = (st.get('daylight') is not None and st['daylight'] < 0.2)
    cls = st.get('sky_class'); cc = st.get('cloud_cover')
    g1, g2 = SKY_GRAD['night' if night else (cls or 'clear')]
    sea_col = '#20324d' if night else SEA_COL.get(st.get('sea_state') or 'calm')
    wpat, wfill = wave_pattern(st.get('sea_state'))
    vi = st.get('visibility_index'); fog_op = 0 if vi is None else max(0, 0.75*(1 - vi/0.6)) if vi < 0.6 else 0
    o = []
    o.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="820" viewBox="0 0 1200 820" font-family="{FONT}">')
    o.append(f'<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{g1}"/><stop offset="1" stop-color="{g2}"/></linearGradient>'
             f'<clipPath id="map"><rect x="{MX}" y="{MY}" width="{MW}" height="{MH}" rx="18"/></clipPath>'
             f'<pattern id="rain" width="14" height="14" patternUnits="userSpaceOnUse"><line x1="10" y1="0" x2="4" y2="14" stroke="#2f6fb0" stroke-width="1.5" opacity="0.55"/></pattern>'
             f'{wpat}</defs>')
    o.append('<rect width="1200" height="820" fill="url(#sky)"/>')
    # intestazione
    o.append(f'<text x="30" y="52" font-size="30" font-weight="700" fill="#10263d">Occhio Unico · Meteo Tavolara</text>')
    o.append(f'<text x="30" y="82" font-size="17" fill="#22405e">{st.get("summary_it","")}</text>')
    o.append(f'<text x="1170" y="52" font-size="18" text-anchor="end" fill="#10263d">{t:%d/%m/%Y %H:%M} (ora di Roma)</text>')
    # banner allerte
    al = st.get('alerts') or []
    if al:
        colr = {'rossa':'#c62828','arancione':'#e8710a','gialla':'#f2b705'}
        lvl = 'rossa' if any(a['level']=='rossa' for a in al) else 'arancione' if any(a['level']=='arancione' for a in al) else 'gialla'
        txt = ' · '.join(a['label_it'] for a in al)
        o.append(f'<rect x="30" y="94" width="1140" height="30" rx="8" fill="{colr[lvl]}"/><text x="46" y="115" font-size="16" font-weight="700" fill="#fff">⚠ ALLERTA {lvl.upper()}: {txt}</text>')
    else:
        o.append('<rect x="30" y="96" width="170" height="26" rx="13" fill="#2e8b57"/><text x="115" y="114" font-size="14" font-weight="700" text-anchor="middle" fill="#fff">Nessuna allerta</text>')
    # mappa
    o.append(f'<g clip-path="url(#map)"><rect x="{MX}" y="{MY}" width="{MW}" height="{MH}" fill="{sea_col}"/>')
    if wfill: o.append(f'<rect x="{MX}" y="{MY}" width="{MW}" height="{MH}" fill="{wfill}"/>')
    land_col = '#3a4558' if night else '#f1e9d6'
    for gm in LAND['mainland']: o.append(f'<path d="{geom_path(gm)}" fill="{land_col}" stroke="#c9b991" stroke-width="1"/>')
    for gm in LAND['islands']:
        o.append(f'<path d="{geom_path(gm)}" fill="{land_col}" stroke="#c9b991" stroke-width="0.8"/>')
    # frecce vento sul mare
    wd, ws = st.get('wind_dir_deg'), st.get('wind_speed_kn')
    if ws is not None and ws >= 1 and wd is not None:
        L = 34 + min(ws, 30)*1.5
        for i in range(4):
            for j in range(5):
                x, y = MX + 70 + i*140 + (j % 2)*70, MY + 70 + j*130
                o.append(f'<g opacity="0.7">{wind_arrow(x, y, wd, L, "#ffffff", 3.5)}</g>')
    # nuvole sulla mappa
    if cc and not night:
        n = int(round(cc*8))
        spots = [(120,210),(420,190),(260,330),(500,420),(140,520),(380,600),(220,700),(520,700)]
        for (x, y) in spots[:n]:
            o.append(cloud(MX+x-30, MY+y-130, 1.1, '#ffffff', 0.55 if cls != 'rain' else 0.7))
    if st.get('rain'): o.append(f'<rect x="{MX}" y="{MY}" width="{MW}" height="{MH}" fill="url(#rain)"/>')
    if fog_op > 0: o.append(f'<rect x="{MX}" y="{MY}" width="{MW}" height="{MH}" fill="#eef1f3" opacity="{fog_op:.2f}"/>')
    # sorgenti (secondarie): piccoli punti e coni tenui
    for s in sources:
        x, y = P(s['lon'], s['lat'])
        ob = obs.get(s['id'], {})
        live = ob.get('status') == 'ok'
        if s['kind'] == 'webcam' and s['bearing'] is not None:
            r = 38; a0, a1 = math.radians(s['bearing'] - s['fov']/2), math.radians(s['bearing'] + s['fov']/2)
            o.append(f'<path d="M{x:.1f},{y:.1f} L{x+r*math.sin(a0):.1f},{y-r*math.cos(a0):.1f} A{r},{r} 0 0 1 {x+r*math.sin(a1):.1f},{y-r*math.cos(a1):.1f} Z" fill="#ffffff" opacity="{0.22 if live else 0.08}"/>')
        o.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{4 if s["kind"]=="station" else 3}" fill="{"#10263d" if live else "#9aa5b0"}" stroke="#fff" stroke-width="1"/>')
    for lab, lon, lat in [('Tavolara', 9.705, 40.912), ('Molara', 9.728, 40.866), ('Golfo Aranci', 9.60, 41.006), ('Porto San Paolo', 9.62, 40.872), ('San Teodoro', 9.64, 40.775), ('Olbia', 9.50, 40.93)]:
        x, y = P(lon, lat)
        o.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{16 if lab=="Tavolara" else 12}" font-weight="{700 if lab=="Tavolara" else 400}" text-anchor="middle" fill="#3b3222" stroke="#f7f2e6" stroke-width="3" paint-order="stroke">{lab}</text>')
    nx, ny = MX + MW - 40, MY + 50
    o.append(f'<g><path d="M{nx},{ny-24} L{nx+9},{ny} L{nx},{ny-6} L{nx-9},{ny} Z" fill="#10263d"/><text x="{nx}" y="{ny+18}" font-size="13" font-weight="700" text-anchor="middle" fill="#10263d">N</text></g>')
    o.append('</g>')
    o.append(f'<rect x="{MX}" y="{MY}" width="{MW}" height="{MH}" rx="18" fill="none" stroke="#ffffff" stroke-width="3" opacity="0.8"/>')
    o.append(f'<text x="{MX+12}" y="{MY+MH-12}" font-size="11" fill="#ffffff" opacity="0.9">Costa © OpenStreetMap · punti = fonti analizzate</text>')
    # pannello meteo
    PX, PY = 620, 140
    o.append(f'<rect x="{PX}" y="{PY}" width="550" height="645" rx="18" fill="#ffffff" opacity="0.88"/>')
    o.append(sky_icon(cls, cc, night, PX+110, PY+95))
    temp = st.get('temperature_c')
    o.append(f'<text x="{PX+230}" y="{PY+110}" font-size="72" font-weight="700" fill="#10263d">{"--" if temp is None else f"{temp:.0f}"}°</text>')
    o.append(f'<text x="{PX+232}" y="{PY+145}" font-size="22" fill="#22405e">{(SKY_IT.get(cls) or "n.d.").capitalize()}</text>')
    rows = []
    gust = st.get('wind_gust_kn')
    rows.append(('Vento', 'n.d.' if ws is None else f'{ws:.0f} kn' + (f' da {dir_it(wd)}' if wd is not None else ' variabile') + (f' · raffiche {gust:.0f}' if gust else ''), st.get('wind_conf'), 'wind'))
    rows.append(('Mare', SEA_IT.get(st.get('sea_state'), 'n.d.'), st.get('sea_state_conf'), 'sea'))
    tvis = st.get('tavolara_visible')
    rows.append(('Visibilità', (st.get('visibility_class') or 'n.d.') + ('' if tvis is None else (' · Tavolara visibile' if tvis else ' · Tavolara non visibile')), st.get('visibility_conf'), 'vis'))
    rows.append(('Nuvolosità', 'n.d.' if cc is None else f'{cc*100:.0f}%', st.get('cloud_cover_conf'), 'cloud'))
    rain = st.get('rain')
    rows.append(('Pioggia', 'n.d.' if rain is None else ('in corso' if rain else 'assente'), st.get('rain_conf'), 'rain'))
    hum, pr = st.get('humidity_pct'), st.get('pressure_hpa')
    rows.append(('Umidità · Pressione', ('--' if hum is None else f'{hum:.0f}%') + ' · ' + ('--' if pr is None else f'{pr:.0f} hPa'), st.get('temperature_conf'), 'hum'))
    y = PY + 200
    for lab, val, conf, key in rows:
        o.append(f'<line x1="{PX+30}" y1="{y-30}" x2="{PX+520}" y2="{y-30}" stroke="#e3e9ef"/>')
        o.append(f'<text x="{PX+30}" y="{y}" font-size="15" fill="#5a7088">{lab}</text>')
        o.append(f'<text x="{PX+30}" y="{y+26}" font-size="22" font-weight="600" fill="#10263d">{val}</text>')
        if key == 'wind': o.append(wind_arrow(PX+480, y+6, wd, 46))
        o.append(f'<text x="{PX+390}" y="{y}" font-size="11" fill="#7d90a3">affidabilità</text>' + conf_bar(PX+390, y+8, conf))
        y += 74
    n_ok = sum(1 for ob in payload['observations'] if ob.get('status') == 'ok')
    o.append(f'<text x="{PX+30}" y="{PY+630}" font-size="12" fill="#5a7088">Fonti valide {n_ok}/{len(payload["observations"])} · METAR LIEO, stazione AMP, webcam costiere · prototipo</text>')
    o.append('</svg>')
    svg = '\n'.join(o)
    open(svg_path, 'w').write(svg)
    subprocess.run(['rsvg-convert', '-w', '1200', '-o', png_path, svg_path], check=True)
    return svg_path

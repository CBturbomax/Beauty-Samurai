#!/usr/bin/env python3
"""프랑스·스페인 세관이 스스로 낸 화장품(HS 3304) 수입을 data/imports-origin.json 에 쓴다. 나라는 '원산지' 기준이다.

유로스타트(data/imports.json)는 회원국을 거쳐 온 물건을 '보낸 회원국' 것으로 센다. 두 나라 세관은 거쳐 와도 만든 나라로 세므로,
둘을 나란히 두면 다른 회원국을 거쳐 들어간 한국산이 얼마인지 보인다.

받는 곳 (모두 키·가입 없는 공개 자료, 유로)
  프랑스  douane.gouv.fr 공개자료 '국가 통계' ZIP (etalab-2.0)        매달 7~9일. 최근 13달 파일 + 해마다 파일(지난 몇 해는 매달 정정)
  스페인  sede.agenciatributaria.gob.es '월별 요약' ZIP (출처 표기)    매달 17~22일. 한 달에 파일 셋 가운데 01~39류 하나만 받는다

하나라도 못 받거나 검사를 통과 못 하면 아무것도 쓰지 않고 실패로 끝낸다(기존 값 유지, 다음 날 다시).
표준 라이브러리만 쓴다.   --check 바뀔 것만 출력   --probe 새 자료가 나왔는지만 출력   --force 스페인 옛 달까지 전부 다시 받기
"""
import argparse, datetime, html, io, json, re, time, urllib.error, urllib.parse, urllib.request, zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT, IMP, STATUS = ROOT / 'data/imports-origin.json', ROOT / 'data/imports.json', ROOT / 'data/update-status.json'
KST = datetime.timezone(datetime.timedelta(hours=9))
UA = 'Mozilla/5.0 (compatible; beauty-samurai-bot/1.0)'
START = '201701'
CATS = {'all': '', 'skin': ('330499',), 'color': ('330410', '330420', '330491')}
FR, ES = 'https://www.douane.gouv.fr', 'https://sede.agenciatributaria.gob.es'
FR_LIST = FR + '/la-douane/opendata?f%5B0%5D=categorie_opendata_facet%3A'
ES_LIST = ES + '/Sede/estadisticas/estadisticas-comercio-exterior.html'
MES = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split()


def add_m(m, k):
    n = int(m[:4]) * 12 + int(m[4:]) - 1 + k
    return f'{n // 12:04d}{n % 12 + 1:02d}'


def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=120) as r:
                return r.read()
        except Exception as e:
            err = e
            if getattr(e, 'code', 0) == 404:
                break
        if i < tries - 1:
            time.sleep(8 * (i + 1))
    raise RuntimeError(f'{url} 실패: {err}')


def links(url):
    return [urllib.parse.urljoin(url, html.unescape(h)) for h in re.findall(r'href="([^"]+)"', get(url).decode('utf-8', 'replace'))]


# ---------- 프랑스 ----------
def fr_recent():
    """최근 13달 수입 파일 주소와 그 자료의 최신 달."""
    x = [(m[1], u) for u in links(FR_LIST + '459') if (m := re.search(r'/(\d{6})-stat-national-ce-import\.zip$', u))]
    if not x:
        raise RuntimeError('프랑스 최근 13달 파일을 목록에서 못 찾음')
    return max(x)


def fr_years():
    y = {}
    for p in range(12):
        got = [(m[2], m[1], u) for u in links(f'{FR_LIST}460&page={p}') if (m := re.search(r'/(\d{6})-National-(\d{4})-import\.zip$', u))]
        for yr, ver, u in got:
            if yr >= START[:4]:
                y[yr] = max(y.get(yr, ('', '')), (ver, u))
        if y and min(y) == START[:4] and not got and p > 8:
            break
    return y


def fr_read(url):
    d = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
    z = zipfile.ZipFile(io.BytesIO(get(url)))
    big = max(z.infolist(), key=lambda i: i.file_size)   # 본자료가 가장 크다. 이름은 해마다 조금씩 다르다(NATIONAL_NC8PAYSI.txt 등)
    name = big.filename
    if name.lower().endswith('.zip'):
        z = zipfile.ZipFile(io.BytesIO(z.read(name)))
        name = max(z.infolist(), key=lambda i: i.file_size).filename
    print(f'  {url.split("/")[-1]} → {name}', flush=True)
    with z.open(name) as f:
        for ln in f:   # 흐름;달;해;CPF6;A129;NC8;나라;금액(유로);무게;수량
            c = ln.split(b';', 8)
            if c[5][:4] == b'3304':
                if c[0] != b'I':
                    raise RuntimeError(f'수입 파일에 다른 흐름 {c[0]}')
                d[c[2].decode() + c[1].decode()][c[6].decode()][c[5][:6].decode()] += float(c[7])
    print(f'프랑스 {url.split("/")[-1]}: {min(d)}~{max(d)}', flush=True)
    return d


def fr_fetch(recent):
    ver, url = recent
    ys = fr_years()
    need = [str(y) for y in range(int(START[:4]), int(ver[:4]))]
    if [y for y in need if y not in ys]:
        raise RuntimeError(f'프랑스 해마다 파일이 빠짐: {[y for y in need if y not in ys]}')
    with ThreadPoolExecutor(3) as ex:
        parts = list(ex.map(fr_read, [ys[y][1] for y in need] + [url]))
    out = {}
    for p in parts:   # 최근 13달 파일이 마지막 — 겹치는 달은 이것으로
        out.update(p)
    if max(out) != ver:
        raise RuntimeError(f'프랑스 파일 이름({ver})과 내용({max(out)})이 다름')
    return out


# ---------- 스페인 ----------
def es_pages(years):
    """{달: 그 달 쪽 주소}. 1월은 해마다 쪽 자체에 파일이 붙어 있다."""
    ix = {}
    for u in links(ES_LIST):
        if (m := re.search(r'/(\d{4})-resumenes(?:-mensuales)?\.html$', u)):
            ix[m[1]] = u
    out = {}
    for y in years:
        if y not in ix:
            continue
        for u in [ix[y]] + links(ix[y]):
            m = re.search(r'(?:' + '|'.join(MES) + r')[^/]*\.html$', u, re.I)
            if u == ix[y]:
                out[y + '01'] = u
            elif m and '/' + y in u:   # 해마다 주소 모양이 다르다. 맞는 달인지는 파일 속 연월로 다시 본다
                k = next(i for i, x in enumerate(MES) if x in u.rsplit('/', 1)[-1].lower())
                out.setdefault(f'{y}{k + 1:02d}', u)
    m = min(out)
    while m <= max(out):
        if m not in out:
            raise RuntimeError(f'스페인 {m} 쪽을 목록에서 못 찾음')
        m = add_m(m, 1)
    return out


def es_month(a):
    """그 달 쪽의 ZIP 셋 가운데 3304 가 든 것(01~39류)을 읽는다. 파일 이름이 가끔 틀려 있어서, 이름으로 못 고르면 다 열어 본다."""
    m, page = a
    zips = list(dict.fromkeys(u for u in links(page) if re.search(r'zip$', u, re.I)))
    first = [u for u in zips if re.search(r'39\.+zip$', u, re.I)]
    for u in first + [u for u in zips if u not in first]:
        f = zipfile.ZipFile(io.BytesIO(get(u)))
        d, n = defaultdict(lambda: defaultdict(float)), 0
        for ln in f.read(f.namelist()[0]).decode('latin1').splitlines():   # 해 달 나라 NC8 수입무게 수입금액(유로센트) 수량 수출무게 수출금액 수량
            c = ln.split()
            if len(c) == 10 and c[3][:4] == '3304':
                if '20' + c[0] + c[1] != m:
                    raise RuntimeError(f'스페인 {m} 파일에 {c[0]}{c[1]} 이 들어 있음 ({u})')
                if int(c[5]):
                    d[c[2]][c[3][:6]] += int(c[5]) / 100
                n += 1
        if n >= 50:
            return m, d
    raise RuntimeError(f'스페인 {m}: 3304 가 든 파일을 못 찾음 ({page}, {[u.rsplit("/", 1)[-1] for u in zips]})')


def es_fetch(months, pages):
    with ThreadPoolExecutor(5) as ex:
        jobs = [ex.submit(es_month, (m, pages[m])) for m in months]
    bad = [str(j.exception()) for j in jobs if j.exception()]
    if bad:
        raise RuntimeError(' / '.join(bad[:12]))
    out = dict(j.result() for j in jobs)
    print(f'스페인 {len(out)}달 받음 {min(out)}~{max(out)}', flush=True)
    return out


# ---------- 모으기 ----------
def fold(d, cat):
    """{나라: {hs6: 유로}} → (전체, 한국, 한국 순위) 천 유로"""
    t = {p: sum(v for h, v in x.items() if not CATS[cat] or h in CATS[cat]) for p, x in d.items()}
    kr = t.get('KR', 0)
    return round(sum(t.values()) / 1e3), round(kr / 1e3), 1 + sum(v > kr for p, v in t.items() if p != 'KR' and re.fullmatch(r'[A-Z]{2}', p) and not re.match(r'Q[P-Z]', p)) if kr > 0 else None


def series(raw, cat, months, old):
    e = {'tot': [], 'kr': [], 'rank': []}
    for i, m in enumerate(months):
        v = fold(raw[m], cat) if m in raw else tuple(old['cats'][cat][k][i] if old and i < len(old['cats'][cat][k]) else None for k in e)
        for k, x in zip(e, v):
            e[k].append(x)
    return e


def blank(new, old):
    """세관이 첫 발표 파일을 고치지 않아 유로스타트(정정본) 전체와 25% 넘게 어긋난 달은 비운다. 예: 스페인 2025-10 은 전체가 1.7배로 잘못 나왔다."""
    imp = json.loads(IMP.read_text(encoding='utf-8'))
    out = {}
    for c, v in new['importers'].items():
        eu = dict(zip(imp['meta']['months'], imp['importers'][c]['cats']['all']['tot']['eur']))
        out[c] = [m for m, t in zip(new['meta']['months'], v['cats']['all']['tot']) if t and eu.get(m) and abs(t / eu[m] - 1) > .25]
        for m in out[c]:
            for e in v['cats'].values():
                for k in e:
                    e[k][new['meta']['months'].index(m)] = None
    print('유로스타트와 크게 달라 비운 달', out)
    for c in out:   # 이번에 다시 받지 않은 나라는 저장할 때 비운 달 그대로
        was = (old or {}).get('meta', {}).get('blank', {}).get(c, [])
        out[c] = sorted(set(out[c]) | {m for m in was if new['importers'][c]['cats']['all']['tot'][new['meta']['months'].index(m)] is None})
    new['meta']['blank'] = out


def verify(new, old):
    """유로스타트가 같은 세관 자료로 낸 전체 수입과 맞는지, 저장된 값이 갑자기 달라지지 않는지."""
    imp = json.loads(IMP.read_text(encoding='utf-8'))
    ms = new['meta']['months']
    for c, v in new['importers'].items():
        a = v['cats']['all']
        if len(new['meta']['blank'][c]) > 6 or any(x is None and m not in new['meta']['blank'][c] for m, x in zip(ms[:-3], a['tot'])):
            raise RuntimeError(f'{c} 중간에 빈 달이 있거나 비운 달이 너무 많음 {new["meta"]["blank"][c]}')
        eu = dict(zip(imp['meta']['months'], imp['importers'][c]['cats']['all']['tot']['eur']))
        r = [(m, round(t / eu[m], 3)) for m, t in zip(ms, a['tot']) if t and eu.get(m)]
        off = [x for x in r if abs(x[1] - 1) > .05]
        print(f'{c}: 유로스타트 전체와 견준 {len(r)}달 가운데 5% 넘게 다른 달 {len(off)}개 {off[-8:]}')
        if len(off) > len(r) * .2:
            raise RuntimeError(f'{c} 전체가 유로스타트와 맞지 않음')
        if old:
            for f in ('tot', 'kr'):
                for i, (o, n) in enumerate(zip(old['importers'][c]['cats']['all'][f], a[f])):
                    if o and ms[i] not in new['meta']['blank'][c] and (n is None or abs(n / o - 1) > (.3 if i < len(ms) - 4 else .7)) and o > 300:
                        raise RuntimeError(f'{c} {ms[i]} {f} 값이 크게 바뀜 {o}→{n} — 쓰지 않음')


def set_status(status, latest, message):
    s = json.loads(STATUS.read_text(encoding='utf-8'))
    s['datasets']['importsOrigin'] = {'label': '프랑스·스페인 세관', 'checkedAt': datetime.datetime.now(KST).isoformat(timespec='seconds'), 'status': status, 'latest': latest, 'message': message}
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def label(d):
    f = lambda m: f'{m[:4]}-{m[4:]}'
    return f'프랑스 {f(d["meta"]["latest"]["FR"])} · 스페인 {f(d["meta"]["latest"]["ES"])}'


def main():
    ap = argparse.ArgumentParser()
    for x in ('--check', '--probe', '--force'):
        ap.add_argument(x, action='store_true')
    a = ap.parse_args()
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else None
    dry, was = a.check or a.probe, (old or {}).get('meta', {}).get('latest', {})
    try:
        fr = fr_recent()
        y = datetime.datetime.now(KST).year
        pages = es_pages([str(k) for k in range(int(START[:4]) if a.force or not old else y - 1, y + 1)])
        es = max(pages)
        print(f'프랑스 최신 {fr[0]} (저장 {was.get("FR")}) · 스페인 최신 {es} (저장 {was.get("ES")})', flush=True)
        if a.probe:
            return
        if old and not a.force and fr[0] == was['FR'] and es == was['ES']:
            if not dry:
                set_status('no_change', label(old), '새 달 없음')
            return
        raw = {'FR': fr_fetch(fr) if not old or a.force or fr[0] != was['FR'] else {},
               'ES': es_fetch(sorted(pages), pages) if not old or a.force or es != was['ES'] else {}}
        months, m = [], START
        while m <= max(fr[0], es):
            months.append(m); m = add_m(m, 1)
        new = {'meta': {'months': months, 'latest': {'FR': fr[0], 'ES': es}, 'unit': '천 유로', 'basis': '원산지'},
               'importers': {c: {'cats': {k: series(raw[c], k, months, (old or {}).get('importers', {}).get(c)) for k in CATS}} for c in raw}}
        blank(new, old)
        verify(new, old)
    except Exception as e:
        if not dry:
            set_status('error', label(old) if old else '—', f'조회 실패(기존 값 유지): {e}')
        raise
    i = {c: months.index(new['meta']['latest'][c]) for c in raw}
    msg = label(new) + ' · 한국산 ' + ' · '.join(f'{k} {new["importers"][c]["cats"]["all"]["kr"][i[c]] / 1e3:,.1f}' for c, k in (('FR', '프랑스'), ('ES', '스페인'))) + ' mil EUR'
    print(msg)
    if a.check:
        return
    OUT.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    set_status('updated', label(new), msg)


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""유럽·미국이 화장품(HS 3304)을 어느 나라에서 얼마나 수입하는지 data/imports.json 에 쓴다.

받는 곳 (모두 키 없는 공개 자료)
  EU 27개국  유로스타트 Comext DS-045409 (유로)          매달 15일 전후 새 달 + 지난 달 정정
  영국       HMRC uktradeinfo OTS API (파운드)          매달 11~15일 새 달 + 그해 정정
  미국       Census 'Imports of Merchandise' 월별 파일  매달 초 무역 발표날 새 달 (달러, HS10 → HS6 로 접음)
  환율       유럽중앙은행 월평균 (달러/유로, 파운드/유로)

원칙
  - 유럽 회원국의 '역내(회원국끼리)' 수입은 역외보다 한 달 늦게 온다. 역내가 아직 안 온 달은 전체 수입액을 비워 두고
    (합계가 급락한 것처럼 보이지 않게) 한국산 금액만 싣는다.
  - EU 27개국 합계는 역내 거래를 뺀 역외 수입이다.
  - 하나라도 못 받거나 검사를 통과 못 하면 아무것도 쓰지 않고 실패로 끝낸다(기존 값 유지, 다음 날 다시).
표준 라이브러리만 쓴다.   --check 바뀔 것만 출력   --probe 새 자료가 나왔는지만 출력   --force 새 자료가 없어도 전부 다시 받기
"""
import argparse, csv, datetime, http.client, io, json, os, re, shutil, statistics, sys, tempfile, time, urllib.error, urllib.parse, urllib.request, zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT, US_RAW, STATUS = ROOT / 'data/imports.json', ROOT / 'data/imports-us-raw.json', ROOT / 'data/update-status.json'
KST = datetime.timezone(datetime.timedelta(hours=9))
UA = 'Mozilla/5.0 (compatible; beauty-samurai-bot/1.0)'
START = '201701'   # 화면은 2018년부터 — 2018년 전년비를 내려고 한 해 앞부터 받는다
CATS = {'all': None, 'skin': ('330499',), 'color': ('330410', '330420', '330491')}
HS6 = ('330410', '330420', '330430', '330491', '330499')
EU = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split()
EU4 = ['GB', 'FR', 'DE', 'ES']
FULL = ['US', 'GB', 'EU27', 'EU4', 'FR', 'DE', 'ES', 'IT', 'NL', 'PL']   # 원산지별로 펼쳐 보는 곳
TOPN = 10
KO_EXTRA = {'EU27': 'EU 27개국(역외)', 'EU4': '유럽 4개국', 'KR': '한국'}


def add_m(m, k):
    n = int(m[:4]) * 12 + int(m[4:]) - 1 + k
    return f'{n // 12:04d}{n % 12 + 1:02d}'


def get(url, timeout=180, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                raise
            err = e
        except Exception as e:
            err = e
        if i < tries - 1:
            print(f'받기 실패({err}) {url[:110]} — 다시 {i + 1}/{tries - 1}', flush=True)
            time.sleep(15 * (i + 1))
    raise RuntimeError(f'{url[:160]} 실패: {err}')


# ---------- 환율 ----------
def fx(months):
    txt = get('https://data-api.ecb.europa.eu/service/data/EXR/M.USD+GBP.EUR.SP00.A?startPeriod=2017-01&format=csvdata').decode()
    r = {'USD': {}, 'GBP': {}}
    for x in csv.DictReader(io.StringIO(txt)):
        r[x['CURRENCY']][x['TIME_PERIOD'].replace('-', '')] = float(x['OBS_VALUE'])
    usd, gbp = r['USD'], r['GBP']
    miss = [m for m in months if m not in usd or m not in gbp]
    if miss:
        raise RuntimeError(f'환율 빠진 달: {miss}')
    out = {'usd': [1.0] * len(months), 'eur': [round(usd[m], 5) for m in months], 'gbp': [round(usd[m] / gbp[m], 5) for m in months]}
    assert all(.9 < v < 1.4 for v in out['eur']) and all(1 < v < 1.6 for v in out['gbp']), '환율이 이상함'
    return out


# ---------- 유로스타트 ----------
COMEXT = 'https://ec.europa.eu/eurostat/api/comext/dissemination/sdmx/2.1/data/DS-045409/'


def comext(key, start, end=None):
    u = f'{COMEXT}{key}?format=SDMX-CSV&startPeriod={start[:4]}-{start[4:]}' + (f'&endPeriod={end[:4]}-{end[4:]}' if end else '')
    raw = get(u, timeout=300).decode('utf-8-sig')
    if not raw.startswith('DATAFLOW'):
        raise RuntimeError('유로스타트 응답이 표가 아님: ' + raw[:200])
    return list(csv.DictReader(io.StringIO(raw)))


def eu_stamp():
    rows = comext('M.DE+FR.KR.3304.1.VALUE_IN_EUROS', add_m(datetime.datetime.now(KST).strftime('%Y%m'), -8))
    return max(r['LAST UPDATE'] for r in rows), max(r['TIME_PERIOD'].replace('-', '') for r in rows)


def eu_fetch():
    """raw[신고국][달][상대국][hs] = 천 유로. world[신고국][달] = 유로스타트가 낸 전체(대조용)."""
    raw, world = {}, defaultdict(dict)
    this_year = datetime.datetime.now(KST).year
    for rep in EU:
        d = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
        for y in range(int(START[:4]), this_year + 1, 3):
            rows = comext(f'M.{rep}..3304+{"+".join(HS6)}.1.VALUE_IN_EUROS', f'{y}01', f'{min(y + 2, this_year)}12')
            for r in rows:
                if r['OBS_VALUE'] in ('', None):
                    continue
                p, m, v = r['partner'], r['TIME_PERIOD'].replace('-', ''), float(r['OBS_VALUE']) / 1e3
                if p == 'WORLD' and r['product'] == '3304':
                    world[rep][m] = v
                if re.fullmatch(r'[A-Z]{2}', p) and p != 'EU':
                    d[m][p][r['product']] += v
            time.sleep(.5)
        for m in d:   # 영국은 GB 하나로 (북아일랜드 XI, 그 나머지 XU 로 나뉘어 오는 달도 있다)
            xi = [d[m].pop(k) for k in ('XI', 'XU') if k in d[m]]
            if 'GB' not in d[m]:
                for x in xi:
                    for h, v in x.items():
                        d[m]['GB'][h] += v
        raw[rep] = d
        print(f'유로스타트 {rep}: {len(d)}달 · 최신 {max(d)} · 한국 {d[max(d)].get("KR", {}).get("3304", 0):,.0f}천 유로', flush=True)
    # EU 27개국(역외) = 회원국 27곳의 역외 수입 합. (EU 합계를 전 상대국으로 한 번에 부르면 유로스타트가 500 을 낸다)
    tot = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
    for c in EU:
        for m, d in raw[c].items():
            for p, x in d.items():
                if p not in EU:
                    for h, v in x.items():
                        tot[m][p][h] += v
    raw['EU27_2020'] = tot
    off = {r['TIME_PERIOD'].replace('-', ''): float(r['OBS_VALUE']) / 1e3 for r in comext('M.EU27_2020.KR.3304.1.VALUE_IN_EUROS', START)}
    bad = [m for m, v in off.items() if abs(tot[m]['KR']['3304'] / v - 1) > .01]
    print(f'EU 27개국 한국산: 27곳 합과 유로스타트 합계가 1% 넘게 다른 달 {len(bad)}개 {bad[-6:]}', flush=True)
    if len(bad) > 6:
        raise RuntimeError('27개국 합이 유로스타트 EU 합계와 맞지 않음')
    return raw, world


# ---------- 영국 ----------
HMRC = 'https://api.uktradeinfo.com/'


def odata(path):
    url, out = HMRC + path, []
    while url:
        j = json.loads(get(url, timeout=300))
        out += j['value']
        url = j.get('@odata.nextLink')
        time.sleep(1.1)   # 1분 60번 제한
    return out


def q(s):
    return urllib.parse.quote(s, safe="()',/=$&?")


def uk_latest():
    since = add_m(datetime.datetime.now(KST).strftime('%Y%m'), -5)
    rows = odata(q(f"OTS?$filter=MonthId ge {since} and CommodityId eq 33049900 and FlowTypeId eq 3 and CountryId eq 728&$select=MonthId,Value"))
    return str(max(r['MonthId'] for r in rows))


def uk_fetch():
    com = {r['CommodityId']: str(r.get('Hs6Code') or '') for r in odata(q("Commodity?$filter=Hs4Code eq '3304'"))}
    cty = {r['CountryId']: (r.get('CountryCodeAlpha') or '').strip() for r in odata('Country')}
    if cty.get(728) != 'KR':
        raise RuntimeError(f'영국 나라 코드가 바뀜: 728={cty.get(728)}')
    print('영국 품목', com, flush=True)
    d = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
    for y in range(int(START[:4]), datetime.datetime.now(KST).year + 1):
        for flow in (1, 3):
            rows = odata(q(f"OTS?$filter=MonthId ge {y}01 and MonthId le {y}12 and FlowTypeId eq {flow} and Commodity/Hs4Code eq '3304'&$select=MonthId,CountryId,CommodityId,Value"))
            for r in rows:
                c = cty.get(r['CountryId']) or '??'
                v, m = float(r['Value'] or 0) / 1e3, str(r['MonthId'])
                d[m][c]['3304'] += v
                if com.get(r['CommodityId']) in HS6:
                    d[m][c][com[r['CommodityId']]] += v
    print(f'영국: {len(d)}달 · 최신 {max(d)} · 한국 {d[max(d)]["KR"]["3304"]:,.0f}천 파운드', flush=True)
    return d


# ---------- 미국 ----------
US_ISO = {'CANADA': 'CA', 'MEXICO': 'MX', 'KOREA, SOUTH': 'KR', 'FRANCE': 'FR', 'ITALY': 'IT', 'CHINA': 'CN', 'UNITED KINGDOM': 'GB', 'GERMANY': 'DE',
          'GERMANY, FEDERAL REPUBLIC OF': 'DE', 'JAPAN': 'JP', 'SPAIN': 'ES', 'SWITZERLAND': 'CH', 'POLAND': 'PL', 'BELGIUM': 'BE', 'NETHERLANDS': 'NL',
          'TAIWAN': 'TW', 'THAILAND': 'TH', 'INDIA': 'IN', 'AUSTRALIA': 'AU', 'BRAZIL': 'BR', 'ISRAEL': 'IL', 'TURKEY': 'TR', 'SWEDEN': 'SE', 'IRELAND': 'IE',
          'DENMARK': 'DK', 'AUSTRIA': 'AT', 'CZECH REPUBLIC': 'CZ', 'HONG KONG': 'HK', 'SINGAPORE': 'SG', 'MALAYSIA': 'MY', 'INDONESIA': 'ID', 'VIETNAM': 'VN',
          'GREECE': 'GR', 'PORTUGAL': 'PT', 'NEW ZEALAND': 'NZ', 'COLOMBIA': 'CO', 'ROMANIA': 'RO', 'HUNGARY': 'HU', 'LITHUANIA': 'LT', 'LATVIA': 'LV',
          'ESTONIA': 'EE', 'NORWAY': 'NO', 'FINLAND': 'FI', 'SLOVAKIA': 'SK', 'BULGARIA': 'BG', 'SLOVENIA': 'SI', 'CROATIA': 'HR', 'MONACO': 'MC',
          'DOMINICAN REPUBLIC': 'DO', 'PHILIPPINES': 'PH', 'JORDAN': 'JO', 'UNITED ARAB EMIRATES': 'AE', 'SOUTH AFRICA': 'ZA', 'ARGENTINA': 'AR', 'LUXEMBOURG': 'LU'}


def us_url(m):
    return f'https://www.census.gov/trade/downloads/{m[:4]}/Merch/im_m/IMDB{m[2:]}.ZIP'


class NoRange(RuntimeError):
    pass


class Remote(io.RawIOBase):
    """인터넷에 있는 ZIP 을 통째로 받지 않고(한 달 200MB) 필요한 자리만 4MB 씩 읽는다."""
    STEP = 4 << 20

    def __init__(self, url):
        self.url, self.pos, self.buf, self.at, self.got = url, 0, b'', 0, 0
        r = self.ask('bytes=0-0')
        self.size = int(r.headers['Content-Range'].split('/')[1])

    def ask(self, rng):
        err = None
        for i in range(4):
            try:
                r = urllib.request.urlopen(urllib.request.Request(self.url, headers={'User-Agent': UA, 'Range': rng}), timeout=120)
                if 'html' in (r.headers.get('Content-Type') or ''):   # 아직 없는 달은 안내 페이지를 주기도 한다
                    raise urllib.error.HTTPError(self.url, 404, '자료 없음', r.headers, None)
                if r.status != 206:   # 서버가 처음엔 통째로만 주다가 잠시 뒤 부분 받기를 받아 주는 때가 있다
                    r.close()
                    raise OSError(f'부분 받기가 안 됨({r.status})')
                r.data = r.read()
                return r
            except urllib.error.HTTPError as e:
                if e.code in (403, 404):
                    raise
                err = e
            except (urllib.error.URLError, OSError, http.client.HTTPException) as e:
                err = e
            time.sleep(10 * (i + 1))
        raise NoRange(f'{self.url} {rng} 실패: {err}')

    readable = seekable = lambda self: True

    def seek(self, n, how=0):
        self.pos = n if how == 0 else self.pos + n if how == 1 else self.size + n
        return self.pos

    def tell(self):
        return self.pos

    def readinto(self, b):
        if self.pos >= self.size:
            return 0
        if not self.at <= self.pos < self.at + len(self.buf):
            want = self.STEP if len(b) > 1024 or self.pos < self.size - (1 << 20) else 1 << 20
            self.buf, self.at = self.ask(f'bytes={self.pos}-{min(self.size, self.pos + want) - 1}').data, self.pos
            self.got += len(self.buf)
        x = self.buf[self.pos - self.at:][:len(b)]
        b[:len(x)] = x
        self.pos += len(x)
        return len(x)


def whole(url):
    """부분 받기를 끝내 안 받아 주면 통째로 받는다(한 달 130~245MB, 2분쯤)."""
    err = None
    for i in range(3):
        f = tempfile.TemporaryFile()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=120) as r:
                shutil.copyfileobj(r, f, 1 << 20)
                size = int(r.headers.get('Content-Length') or 0)
            if size and f.tell() != size:
                raise OSError(f'받다가 끊김 {f.tell():,}/{size:,}')
            return f
        except (urllib.error.URLError, OSError, http.client.HTTPException) as e:
            err = e
            f.close()
            time.sleep(15 * (i + 1))
    raise RuntimeError(f'{url} 통째 받기 실패: {err}')


def us_month(m):
    """한 달 파일에서 3304 만 골라 {나라: {hs6: 달러}}. 자리: 품목 1~10, 나라 11~14, 연월 23~28, 일반수입액(gen_val_mo) 179~193.
    품목 순서로 줄이 서 있어서 3304 를 지나면 그만 읽는다."""
    try:
        src = Remote(us_url(m))
        return us_read(m, src, src)
    except NoRange:
        print(f'  {m}: 부분 받기 실패 → 통째로 받음', flush=True)
        with whole(us_url(m)) as f:
            return us_read(m, f)


def us_read(m, file, src=None):
    with zipfile.ZipFile(file) as z:
        name = {n.upper().split('/')[-1]: n for n in z.namelist()}
        cty = {}
        for ln in z.read(name['COUNTRY.TXT']).decode('latin1').splitlines():   # 예전 파일에는 같은 이름의 설명서(.LAY)도 있다
            if ln[:4].isdigit():
                cty[ln[:4]] = ln[11:].strip().upper()
        d, n, prev = defaultdict(lambda: defaultdict(int)), 0, b''
        with z.open(name['IMP_DETL.TXT']) as f:
            for ln in f:
                h = ln[:4]
                if h < prev:
                    raise RuntimeError(f'미국 {m} 파일이 품목 순서가 아님 {prev}→{h}')
                prev = h
                if h < b'3304':
                    continue
                if h > b'3304':
                    break
                if ln[22:28].decode() != m:
                    raise RuntimeError(f'미국 {m} 파일에 다른 달({ln[22:28]})이 들어 있음')
                code = ln[10:14].decode()
                d[US_ISO.get(cty.get(code, code), 'us' + code)][ln[:6].decode()] += int(ln[178:193]); n += 1
        if n < 100:
            raise RuntimeError(f'미국 {m}: 3304 행이 {n}개뿐')
        if src:
            print(f'  {m}: {src.got >> 20}MB / {src.size >> 20}MB', flush=True)
        return {k: dict(v) for k, v in d.items()}


def us_out(m):
    """그 달 파일이 나왔나 (몸통은 받지 않는다)."""
    try:
        with urllib.request.urlopen(urllib.request.Request(us_url(m), headers={'User-Agent': UA, 'Range': 'bytes=0-0'}), timeout=60) as r:
            return 'zip' in (r.headers.get('Content-Type') or '')
    except urllib.error.HTTPError as e:
        if e.code in (403, 404):
            return False
        raise


def us_try(m):
    """아직 안 나온 달이면 None."""
    try:
        return us_month(m)
    except urllib.error.HTTPError as e:
        if e.code in (403, 404):
            return None
        raise


def us_fetch(raw, refresh):
    """raw = {달: {나라: {hs6: 달러}}} 를 채운다. 빠진 달은 전부, refresh 면 최근 12개월도 다시(정정)."""
    end = add_m(datetime.datetime.now(KST).strftime('%Y%m'), -1)
    m, want = START, []
    while m <= end:
        want.append(m); m = add_m(m, 1)
    have = max(raw, default='')
    for m in want:
        if m in raw and not (refresh and m >= add_m(have, -11)):
            continue
        got = us_try(m)
        if got is None:
            if m <= have or m < add_m(end, -2):
                raise RuntimeError(f'미국 {m} 파일이 없음')
            print(f'미국 {m} 아직 안 나옴', flush=True)
            break
        raw[m] = got
        print(f'미국 {m}: 전체 {sum(sum(v.values()) for v in got.values()) / 1e6:,.1f} 한국 {sum(got.get("KR", {}).values()) / 1e6:,.1f} mil USD', flush=True)
    return raw


# ---------- 모으기 ----------
def country(p):
    return len(p) == 2 and not re.match(r'Q[P-Z]', p) and p not in ('??', 'XX', 'ZZ', 'XZ', 'XY') or p.startswith('us')


def pick(x, cat):
    if cat == 'all':
        return x['3304'] if '3304' in x else sum(x.values())
    return sum(x.get(h, 0) for h in CATS[cat])


def quarters(months):
    b = defaultdict(list)
    for i, m in enumerate(months):
        b[(m[:4], (int(m[4:]) - 1) // 3)].append(i)
    return [(f'{q + 1}Q{y[2:]}', ix) for (y, q), ix in b.items() if len(ix) == 3]


def rank_of(vals):
    """vals {나라: 금액} → 한국이 몇 위인지. 한국산이 없으면 None."""
    k = vals.get('KR') or 0
    return None if k <= 0 else 1 + sum(v > k for p, v in vals.items() if p != 'KR' and country(p))


def build(eu, uk, us, stamps):
    last = max(max(us), max(uk), max(max(d) for d in eu.values()))
    months, m = [], START
    while m <= last:
        months.append(m); m = add_m(m, 1)
    rate, n = fx(months), len(months)
    ko = {c['code']: c['ko'] for c in json.loads((ROOT / 'data/trade.json').read_text(encoding='utf-8'))['countries']} | KO_EXTRA
    raws = {'US': ('usd', {m: {p: {h: v / 1e3 for h, v in x.items()} for p, x in d.items()} for m, d in us.items()}), 'GB': ('gbp', uk),
            'EU27': ('eur', {m: {p: x for p, x in d.items() if p not in EU} for m, d in eu['EU27_2020'].items()})}
    raws |= {c: ('eur', eu[c]) for c in EU}

    # 역내 자료가 온 달만 '전체'로 인정: 최근 3개월 안에서 역내 합이 직전 6개월 중앙값의 절반도 안 되면 아직 덜 온 것
    # (예전 달은 0 만 아니면 인정 — 2020년 4월처럼 정말 줄어든 달을 비우지 않게)
    done = {}
    for c in EU:
        intra = [sum(pick(x, 'all') for p, x in eu[c].get(m, {}).items() if p in EU) for m in months]
        ok = [False] * n
        for i in range(n):
            prev = [intra[j] for j in range(max(0, i - 6), i) if ok[j]]
            ok[i] = intra[i] > 0 and (i < n - 3 or not prev or intra[i] >= .5 * statistics.median(prev))
            if not ok[i]:
                print(f'{ko.get(c, c)} {months[i]} 역내 자료가 덜 옴 ({intra[i]:,.0f}천 유로) — 전체 비움')
        done[c] = ok

    def table(code, cat):
        """그 나라의 달마다 {원산지: 천(현지 통화)}. 전체가 덜 온 달은 (dict, False)."""
        cur, d = raws[code]
        return [({p: v for p, x in d[m].items() if (v := pick(x, cat))}, done[code][i] if code in done else True) if m in d else ({}, None) for i, m in enumerate(months)]

    r0 = lambda v: None if v is None else round(v)
    imp = {}
    for code in ['US', 'GB', 'EU27', 'EU4'] + EU:
        parts = EU4 if code == 'EU4' else [code]
        node = {'ko': ko.get(code, code), 'cats': {}}
        for cat in CATS:
            tabs = [(raws[p][0], table(p, cat)) for p in parts]
            full = [all(t[i][1] for _, t in tabs) for i in range(n)]
            krok = [all(t[i][1] is not None for _, t in tabs) for i in range(n)]
            usd = [defaultdict(float) for _ in months]   # 순위·상위 원산지는 달러로 합쳐서
            for cur, t in tabs:
                for i in range(n):
                    for p, v in t[i][0].items():
                        usd[i][p] += v * rate[cur][i]
            curs = sorted({c for c, _ in tabs})
            series = lambda f, ok: {c: [r0(sum(f(t[i][0]) for cc, t in tabs if cc == c)) if ok[i] else None for i in range(n)] for c in curs}
            e = {'tot': series(lambda x: sum(x.values()), full), 'kr': series(lambda x: x.get('KR', 0), krok),
                 'rank': [rank_of(usd[i]) if full[i] else None for i in range(n)],
                 'rankQ': {ql: rank_of({p: sum(usd[i][p] for i in ix) for p in {p for i in ix for p in usd[i]}}) if all(full[i] for i in ix) else None for ql, ix in quarters(months)}}
            if code in FULL and code in EU:   # 이웃 EU 나라에서 온 몫 — 화면의 'EU 전체와 나라별은 세는 범위가 다르다' 그림이 쓴다
                e['intra'] = series(lambda x: sum(v for p, v in x.items() if p in EU), full)
            if code in FULL:
                seen = [i for i in range(n) if full[i]]
                score = defaultdict(float)
                for i in seen[-12:]:
                    for p, v in usd[i].items():
                        score[p] += v
                top = [p for p in sorted(score, key=score.get, reverse=True) if country(p) and p in ko and p != 'KR'][:TOPN]
                e['org'] = {p: series(lambda x, p=p: x.get(p, 0), full) for p in ['KR'] + top}
            node['cats'][cat] = e
        imp[code] = node
    used = {p for v in imp.values() for c in v['cats'].values() for p in c.get('org', {})}
    latest = {k: next(months[i] for i in range(n - 1, -1, -1) if v['cats']['all']['tot'][next(iter(v['cats']['all']['tot']))][i] is not None) for k, v in imp.items()}
    return {'meta': {'months': months, 'latest': latest, 'stamps': stamps, 'order': list(imp), 'full': FULL, 'unit': '천(현지 통화)'},
            'names': {p: ko[p] for p in sorted(used)}, 'fx': rate, 'importers': imp}


def verify(new, old, world, eu):
    ms = new['meta']['months']
    # 나라별 합 = 유로스타트가 낸 전체
    bad = []
    for c in EU:
        tot = new['importers'][c]['cats']['all']['tot']['eur']
        for i, m in enumerate(ms):
            w = world.get(c, {}).get(m)
            if w and tot[i] is not None and abs(tot[i] / w - 1) > .01:
                bad.append((c, m, tot[i], round(w)))
    print(f'유로스타트 전체와 1% 넘게 다른 달: {len(bad)}개 {bad[:6]}')
    if len(bad) > 30:
        raise RuntimeError('나라별 합이 유로스타트 전체와 맞지 않음')
    for code, v in new['importers'].items():
        for cat, e in v['cats'].items():
            for cur, t in e['tot'].items():
                for i in range(len(ms)):
                    if t[i] is not None and (e['kr'][cur][i] or 0) > t[i] + 1:
                        raise RuntimeError(f'{code} {cat} {ms[i]} 한국산이 전체보다 큼')
    for code in ('US', 'GB', 'EU27', 'FR', 'DE'):
        t = next(iter(new['importers'][code]['cats']['all']['tot'].values()))
        if any(x is None for x in t[:-4]):
            raise RuntimeError(f'{code} 중간에 빈 달이 있음')
    notes = []
    if old:
        om = old['meta']['months']
        if len(ms) < len(om):
            raise RuntimeError('달 수가 줄어듦')
        for code in ('US', 'GB', 'EU27', 'EU4'):
            for f in ('tot', 'kr'):
                for cur, a in old['importers'][code]['cats']['all'][f].items():
                    b = new['importers'][code]['cats']['all'][f][cur]
                    for i in range(len(om)):
                        if a[i] and (b[i] is None or abs(b[i] / a[i] - 1) > (.25 if i < len(om) - 3 else .6)):
                            raise RuntimeError(f'{code} {om[i]} {f} 값이 크게 바뀜 {a[i]}→{b[i]} — 쓰지 않음')
                        if a[i] and a[i] != b[i]:
                            notes.append(om[i])
    return sorted(set(notes))


def set_status(status, latest, message, checked=True):
    s = json.loads(STATUS.read_text(encoding='utf-8'))
    s['datasets']['imports'] = {'label': '유럽·미국 수입', 'checkedAt': datetime.datetime.now(KST).isoformat(timespec='seconds'),
                                'status': status, 'latest': latest, 'message': message}
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def label(new):
    k = {'US': '미국', 'GB': '영국', 'EU27': 'EU', 'EU4': '유럽 4개국'}
    return ' · '.join(f'{v} {new["meta"]["latest"][c][:4]}-{new["meta"]["latest"][c][4:]}' for c, v in k.items())


def main():
    ap = argparse.ArgumentParser()
    for a in ('--check', '--probe', '--force'):
        ap.add_argument(a, action='store_true')
    a = ap.parse_args()
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else None
    us = json.loads(US_RAW.read_text(encoding='utf-8')) if US_RAW.exists() else {}
    dry = a.check or a.probe
    try:
        stamp, eum = eu_stamp()
        ukm = uk_latest()
        nextus = add_m(max(us), 1) if us else START
        us_new = us_out(nextus)
        was = (old or {}).get('meta', {}).get('stamps', {})
        print(f'유로스타트 {stamp} (최신 {eum}, 저장 {was.get("eu")}) · 영국 {ukm} (저장 {was.get("uk")}) · 미국 다음 달 {nextus} {"나옴" if us_new else "아직"}')
        fresh = a.force or not old or us_new or was.get('eu') != stamp or was.get('uk') != ukm
        if a.probe:
            return
        if not fresh:
            if not dry:
                set_status('no_change', label(old), '새 달·정정 없음')
            return
        us = us_fetch(us, refresh=bool(us) and (us_new or a.force))
        eu, world = eu_fetch()
        uk = uk_fetch()
        new = build(eu, uk, us, {'eu': stamp, 'uk': max(uk), 'us': max(us)})
        notes = verify(new, old, world, eu)
    except Exception as e:
        if not dry:
            set_status('error', label(old) if old else '—', f'조회 실패(기존 값 유지): {e}')
        raise
    e4 = new['importers']['EU4']['cats']['all']
    i = len(new['meta']['months']) - 1
    while e4['tot']['eur'][i] is None:
        i -= 1
    f = new['fx']; usd = lambda s: sum(s[c][i] * f[c][i] for c in s) / 1e3
    msg = f'{label(new)} · 유럽 4개국 {new["meta"]["months"][i]} 전체 {usd(e4["tot"]):,.0f} · 한국산 {usd(e4["kr"]):,.0f} mil USD' + (f' · 정정 {", ".join(notes[-6:])}' if notes else '')
    print(msg)
    if a.check:
        return
    OUT.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    US_RAW.write_text(json.dumps(us, separators=(',', ':'), sort_keys=True) + '\n', encoding='utf-8')
    set_status('updated', label(new), msg)


if __name__ == '__main__':
    main()

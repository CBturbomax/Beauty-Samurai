#!/usr/bin/env python3
"""'업계 트렌드' 칸의 구글 검색량 — 트렌드사무라이 서버에 저장된 값을 읽어 data/trends.json 에 쓴다.

- 구글에 직접 묻지 않는다. 트렌드사무라이가 '크기 비교'로 맞춰 둔 값(/api/joint)을 그대로 쓴다.
  아직 크기를 못 잰 키워드를 물으면 그 서버가 구글에 새로 물으므로, 먼저 /api/joint/state 로 잰 것만 골라 묻는다.
- 숫자 기준: BASE 브랜드 중 가장 높았던 주 = 100. 모든 차트가 같은 기준이라 차트끼리 숫자를 견줄 수 있다.
  collagen 만 예외로 100 을 넘는 값을 그대로 둔다(BIG).
  혼자 튄 값과 2026년 봄 일괄 급등(SPIKE)은 100 을 정할 때 빼고, 넘는 값은 100 에 붙인다(트렌드사무라이 화면과 같은 규칙).
- OWN('kbeauty')은 다른 키워드와 크기를 못 견줘서 자기 최고 = 100.
- 하나라도 이상하면 기존 값을 그대로 두고 실패로 끝낸다. 다음 날 저절로 다시 한다.
키워드를 더하려면: 트렌드사무라이에 키워드가 있어야 하고, 아래 NAMES 와 components/trends-view.tsx 의 NAME·GROUPS 에 적는다."""
import argparse, datetime, gzip, json, pathlib, time, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT, STATUS = ROOT / 'data/trends.json', ROOT / 'data/update-status.json'
SITE = 'https://trend-samurai-production.up.railway.app'
KST = datetime.timezone(datetime.timedelta(hours=9))
BASE = ['medicube', 'pdrn', 'anua', 'beauty of joseon', 'cosrx', 'skin1004', 'loreal', 'la roche posay', 'nivea', 'cerave', 'rhode', 'estee lauder']
NAMES = BASE + ['laneige', 'dr althea', 'biodance', 'celimax', "d'alba", 'tirtir', 'torriden', 'aestura', 'mediheal',
                'azelaic acid', 'tretinoin', 'tranexamic acid', 'copper peptide', 'exosome', 'glutathione', 'polynucleotide',
                'retinol', 'niacinamide', 'hyaluronic acid', 'ceramide', 'centella asiatica', 'ectoin', 'snail mucin', 'spicule', 'collagen mask',
                '니코틴아마이드 아데닌 다이뉴클레오타이드']   # NAD: 'nad' 는 다른 뜻이 섞이고, 영어 정식 이름은 값이 0인 주제가 먼저 잡혀 한글 정식 이름으로 넣음(구글 주제 /m/01_ygd)
BIG = ['collagen']   # 먹는 콜라겐까지 섞여 다른 것보다 열 배 넘게 큼 → 따로 물어(같이 물으면 작은 것이 뭉개짐) 100 을 넘는 값 그대로 둔다
FRESH = ['retinol', 'niacinamide', 'hyaluronic acid', 'ceramide', 'centella asiatica', 'ectoin', 'snail mucin', 'spicule', 'collagen mask', '니코틴아마이드 아데닌 다이뉴클레오타이드', *BIG]   # 12/23 에 더한 성분
TOPIC = {'니코틴아마이드 아데닌 다이뉴클레오타이드'}   # 구글 주제로 잰 값만 쓴다. 정식 이름 그대로 치는 사람은 거의 없어 검색어 값은 0에 붙는다
OWN = 'kbeauty'
SPIKE = ('2026-03-15', '2026-07-05')


def get(path):
    err = None
    for i in range(4):   # 서버를 새로 올리는 몇 분은 답이 없을 수 있다
        try:
            r = urllib.request.Request(SITE + path, headers={'Accept-Encoding': 'gzip', 'User-Agent': 'beauty-samurai-daily'})
            with urllib.request.urlopen(r, timeout=90) as f:
                b = f.read()
                return json.loads(gzip.decompress(b) if f.headers.get('Content-Encoding') == 'gzip' else b)
        except Exception as e:
            err = e
            time.sleep(20 * (i + 1))
    raise RuntimeError(f'트렌드사무라이가 답을 안 줌: {err}')


def lone(vals, w=6):
    """앞뒤 여섯 주의 가운데 값보다 세 배·20 넘게 혼자 솟은 자리(마지막 두 주는 아직 모르니 빼지 않는다)."""
    out = set()
    for i in range(len(vals) - 2):
        nb = sorted(v for v in vals[max(0, i - w):max(0, i - 1)] + vals[i + 2:i + w + 1])
        if len(nb) >= 4 and vals[i] >= 3 * max(nb[len(nb) // 2], 1) and vals[i] - nb[len(nb) // 2] >= 20:
            out.add(i)
    return out


def broken(s, n=8, gap=2, lim=2.6):
    """두 달 평균이 2주 사이 lim 배 넘게 뛰거나 꺼져 그 높이로 이어지는가. 구글이 가끔 주는 엉터리 표본이다
    (12/23 콜라겐: 구글에 따로 물으면 1.5배쯤 오른 때를 4배로 줬음). 트렌드사무라이가 다시 받으면 저절로 풀린다."""
    v = [s[k] for k in sorted(s)]
    avg = lambda i: sum(v[i:i + n]) / n
    return any(min(avg(i), avg(i + n + gap)) * lim < max(avg(i), avg(i + n + gap)) for i in range(len(v) - 2 * n - gap + 1) if max(avg(i), avg(i + n + gap)) >= .2 * max(v))


def top(s):
    ks = sorted(s)
    bad = lone([s[k] for k in ks])
    return max((s[k] for i, k in enumerate(ks) if i not in bad and not SPIKE[0] <= k <= SPIKE[1]), default=0)


def fit(s, mx, cap=100):
    """0 은 검색이 너무 적어 못 잰 값이라 비운다."""
    return {k: round(min(cap, v / mx * 100), 1) or None for k, v in s.items()}


def fetch(geo, own, had):
    size = get(f'/api/joint/state?geo={geo}')['size']
    known = {k.removesuffix(' (주제)') for k in size}
    ask = [n for n in NAMES if n in known]
    r = get(f'/api/joint?geo={geo}&names=' + urllib.parse.quote('|'.join(ask)))
    ser = r['series']
    mx = max(top(ser[n]) for n in BASE if n in ser)
    rough = set(r.get('rough', [])) - had   # 크기를 어림으로만 잰 것은 다시 잴 때까지 안 넣는다(이미 있던 것은 둔다)
    rough = rough - TOPIC | TOPIC & set(r.get('term', []))   # NAD 는 어림(오차 점수 0.76, 기준 0.7)이라도 넣는다. 서버가 다음 주간 수집 때 더 또렷이 잰다
    s = {n: fit(ser[n], mx, 1e9 if n in TOPIC else 100) for n in NAMES if n in ser and n not in rough}   # NAD 는 100 을 넘는 달이 많아 자르면 꼭대기가 평평해진다
    big = [n for n in BIG if n in known]
    if big:
        r = get(f'/api/joint?geo={geo}&names=' + urllib.parse.quote('|'.join([n for n in BASE if n in known] + big)))
        mx = max(top(r['series'][n]) for n in BASE if n in r['series'])
        s |= {n: fit(r['series'][n], mx, 1e9) for n in big if n in r['series'] and n not in set(r.get('rough', [])) - had}
    w = next((t for t in own['trends_w'] if t['gprop'] == 'web' and t['geo'] == geo), None)
    pts = {k: v[0] for k, v in (w or {'points': {}})['points'].items() if not v[1]}
    if pts:
        s[OWN] = fit(pts, top(pts) or 100)
    odd = [n for n in FRESH if n in s and broken({k: v or 0 for k, v in s[n].items()})]
    if odd:
        print(geo, '모양이 이상해 안 넣음', odd)
    return {n: v for n, v in s.items() if n not in odd}


def verify(new, old):
    today = datetime.datetime.now(KST).date()
    for geo, least in (('WW', 20), ('US', 10)):
        s = new['geo'][geo]
        assert len(s) >= least, (geo, '키워드가 너무 적음', len(s))
        gone = set((old or {}).get('geo', {}).get(geo, {})) - set(s)
        assert len(gone) <= 3, (geo, '있던 키워드가 여럿 사라짐', gone)
        for n, v in s.items():
            got = [x for x in v if x is not None]
            assert len(v) == len(new['weeks']) and len(got) >= 26 and all(0 < x <= (3000 if n in BIG or n in TOPIC else 100) for x in got), (geo, n)
    last = datetime.date.fromisoformat(new['weeks'][-1])
    assert (today - last).days <= 45, ('자료가 오래됨', last)
    assert not old or new['weeks'][-1] >= old['weeks'][-1], '새 자료가 저장된 것보다 옛날'


def set_status(status, latest, message):
    s = json.loads(STATUS.read_text(encoding='utf-8'))
    s['datasets']['trends'] = {'label': '업계 트렌드(구글 검색량)', 'checkedAt': datetime.datetime.now(KST).isoformat(timespec='seconds'), 'status': status, 'latest': latest, 'message': message}
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    ap = argparse.ArgumentParser()
    for x in ('--check', '--probe'):
        ap.add_argument(x, action='store_true')
    a = ap.parse_args()
    dry = a.check or a.probe
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else None
    week = lambda d: d['weeks'][-1] + ' 주'
    try:
        kid = next(k['id'] for k in get('/api/keywords') if k['name'] == OWN)
        own = get(f'/api/keywords/{kid}/data?lite=1')
        raw = {g: fetch(g, own, set(old['geo'][g]) if old else set()) for g in ('WW', 'US')}
        weeks = sorted({w for s in raw.values() for v in s.values() for w in v})
        new = {'weeks': weeks, 'geo': {g: {n: [v.get(w) for w in weeks] for n, v in s.items()} for g, s in raw.items()}}
        verify(new, old)
    except Exception as e:
        if not dry:
            set_status('error', week(old) if old else '—', f'조회 실패(기존 값 유지): {e}')
        raise
    miss = {g: [n for n in NAMES + BIG if n not in s] for g, s in raw.items()}
    msg = f'{week(new)}까지 · 전세계 {len(raw["WW"])}개 · 미국 {len(raw["US"])}개'
    print(msg, '· 아직 못 잰 것', miss)
    if dry:
        return
    if old == new:
        set_status('no_change', week(old), '새 주·정정 없음')
        return
    OUT.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    set_status('updated', week(new), msg)


if __name__ == '__main__':
    main()

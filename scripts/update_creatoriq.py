#!/usr/bin/env python3
"""CreatorIQ TOP10 리더보드 새 달을 public/creatoriq/index.html 에 붙인다.

표준 라이브러리만 쓴다. 이미 있는 달은 건드리지 않고, 페이지보다 뒤의 달만 붙인다.
값이 이상하면(필드 검증 실패가 많으면) 아무것도 쓰지 않고 실패로 끝낸다.
"""
import argparse, datetime, json, re, sys, time, urllib.error, urllib.request
from pathlib import Path

URL = 'https://www.creatoriq.com/top-10-leaderboard'
ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / 'public' / 'creatoriq' / 'index.html'
SUFFIX = re.compile(r'\s*\((beauty|cosmetics|fashion|skincare|haircare)\)$', re.I)


def canon(n):
    return SUFFIX.sub('', n.strip()).lower()


def fetch(url):
    req = urllib.request.Request(url, headers={
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9'})
    # 원본 사이트가 가끔 한 번씩 403을 돌려줌(12-14 실패) → 잠깐 쉬었다 몇 번 더 시도
    waits = [30, 90, 180]
    for i in range(len(waits) + 1):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode('utf-8', 'replace')
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            code = getattr(e, 'code', None)
            if i == len(waits) or (code is not None and code not in (403, 408, 429) and code < 500):
                raise
            print(f'받기 실패({code or e}) — {waits[i]}초 뒤 다시 ({i + 1}/{len(waits)})')
            time.sleep(waits[i])


def extract(html):
    m = re.search(r'<script[^>]*data-selector="top-leaderboard-data"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        raise SystemExit('리더보드 데이터 블록을 못 찾음 (페이지 구조가 바뀌었거나 막힘)')
    return json.loads(m.group(1))


def num(v):
    """'$48,881,688.00' / '27,018,538' / '0.59' / '54.00%' -> float"""
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).replace('$', '').replace(',', '').replace('%', '').strip()
    try:
        return float(s)
    except ValueError:
        return None


def orig(row, k):
    f = row.get(k)
    return f.get('original') if isinstance(f, dict) else f


def lab(row, k):
    f = row.get(k)
    return f.get('value') if isinstance(f, dict) else f


def parse_row(row):
    emv = num(orig(row, 'total_emv'))
    imp, reach, eng = (num(orig(row, k)) for k in ('impressions', 'reach', 'engagement'))
    cre, pos = num(orig(row, 'total_influencers')), num(orig(row, 'total_posts'))
    epc, ppc = orig(row, 'emv_per_influencer'), num(orig(row, 'posts_per_influencer'))
    # 필드가 한 칸씩 밀려 온 경우(26.11 영국 헤어기기): 크리에이터당 EMV 칸에 '$' 가 없다
    if epc is not None and '$' not in str(epc):
        cre, pos, epc, ppc = num(epc), num(orig(row, 'total_influencers')), num(orig(row, 'posts_per_influencer')), num(orig(row, 'total_posts'))
    else:
        epc = num(epc)
    r0 = orig(row, 'emv_retention')
    ret = None
    if r0 is not None:
        x = num(r0)
        if x is not None:
            ret = round(x) if '%' in str(r0) else round(x * 100)
    ok = True
    if emv and cre and epc:
        ok = abs(emv / cre - epc) <= max(0.02 * epc, 1)
    if ok and pos and cre and ppc is not None:
        ok = abs(pos / cre - ppc) <= 0.06
    return dict(emv=emv, imp=imp, reach=reach, eng=eng, cre=cre, pos=pos, ret=ret, ok=ok)


def rnd(v, d):
    return None if v is None else round(v / d)


def nxt(m):
    y, mo = map(int, m.split('-'))
    return f'{y + 1}-01' if mo == 12 else f'{y}-{mo + 1:02d}'


def months_of(g):
    out, m = [], g['s']
    for _ in g['m']:
        out.append(m)
        m = nxt(m)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', help='저장해 둔 리더보드 HTML/JSON 파일(시험용)')
    ap.add_argument('--page', default=str(PAGE))
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()

    if a.input:
        txt = Path(a.input).read_text(encoding='utf-8')
        data = json.loads(txt) if txt.lstrip().startswith('[') else extract(txt)
    else:
        data = extract(fetch(URL))
    print(f'원본 {len(data)}행 · 달 {min(lab(r, "date") or "" for r in data)}~{max(lab(r, "date") or "" for r in data)}')

    page = Path(a.page)
    html = page.read_text(encoding='utf-8')
    i = html.index('const RAW=') + len('const RAW=')
    RAW, end = json.JSONDecoder().raw_decode(html[i:])
    end += i
    last = max(months_of(g)[-1] for c in RAW.values() for g in c.values())

    # 1) 행 정리 · 중복 제거 (새 달만)
    rows, seen = [], set()
    for r in data:
        m, ct, cat, b = lab(r, 'date'), lab(r, 'country'), lab(r, 'category'), r.get('brand_name')
        if not m or not ct or not b or m <= last:
            continue
        k = (cat, ct, m, b.strip())
        if k in seen:
            continue
        seen.add(k)
        rows.append(dict(m=m, ct=ct, cat=cat, b=b.strip(), **parse_row(r)))
    if not rows:
        print(f'새 달 없음 (페이지 마지막 달 {last})')
        return 0

    # 2) 카테고리 표기가 빠진 묶음: 그 나라·달에 비어 있는 카테고리가 딱 하나면 그쪽으로
    nulls = {}
    for r in rows:
        if r['cat'] is None:
            nulls.setdefault((r['ct'], r['m']), []).append(r)
    for (ct, m), grp in nulls.items():
        have = {r['cat'] for r in rows if r['ct'] == ct and r['m'] == m and r['cat']}
        expect = {c for c, regs in RAW.items() if ct in regs}
        miss = sorted(expect - have)
        # 표기 빠진 묶음이 패션·헤어처럼 뷰티가 아닐 수도 있다 → 그 칸의 최근 석 달 브랜드와 40% 이상 겹칠 때만 넣는다
        # (26.11 까지 실측: 같은 칸은 10곳 중 6곳 이상, 다른 카테고리는 2곳 이하가 겹침)
        names = {canon(r['b']) for r in grp}
        g = RAW[miss[0]][ct] if len(miss) == 1 else None
        past = {canon(g['b'][x[0]]) for mm in g['m'][-3:] if mm for x in mm} if g else set()
        if g and len(names) <= 10 and len(names & past) >= 0.4 * len(names):
            print(f'카테고리 표기 없음 {ct} {m} {len(grp)}행 → {miss[0]}')
            for r in grp:
                r['cat'] = miss[0]
        else:
            print(f'경고: 카테고리 표기 없음 {ct} {m} {len(grp)}행 — 어디인지 몰라 뺌 (빈 카테고리 {miss})')
    # 이 페이지가 다루는 카테고리만 (뷰티사무라이: 스킨케어·색조·뷰티 전체)
    rows = [r for r in rows if r['cat'] in RAW]

    bad = [r for r in rows if not r['ok']]
    for r in bad:
        print(f"경고: 수치 맞지 않음 {r['cat']} {r['ct']} {r['m']} {r['b']} — EMV·노출만 씀")
    if len(bad) > max(5, 0.1 * len(rows)):
        raise SystemExit(f'수치가 맞지 않는 행이 너무 많음 ({len(bad)}/{len(rows)}) — 원본 형식이 바뀐 듯. 아무것도 안 씀')

    # 3) 붙이기 — 한 달 치가 다 나온 달만(페이지 묶음의 80% 이상). 일부만 나왔으면 다음에 다시 본다
    groups = [(c, t) for c, regs in RAW.items() for t in regs]
    new_months = []
    for m in sorted({r['m'] for r in rows}):
        got = {(r['cat'], r['ct']) for r in rows if r['m'] == m}
        if sum(g in got for g in groups) < 0.8 * len(groups):
            print(f'{m}: 아직 일부만 나옴({len(got)}묶음) — 다음 실행 때 다시 봄')
            break
        new_months.append(m)
    rows = [r for r in rows if r['m'] in new_months]
    if not rows:
        return 0
    added, unseen = 0, set()
    by = {}
    for r in rows:
        by.setdefault((r['cat'], r['ct'], r['m']), []).append(r)
    for cat, ct in sorted({(r['cat'], r['ct']) for r in rows}):
        g = RAW[cat].get(ct)
        if g is None:
            first = min(m for (c, t, m) in by if c == cat and t == ct)
            g = RAW[cat][ct] = {'s': first, 'b': [], 'm': []}
            unseen.add(f'{cat}/{ct}')
        ms = months_of(g)
        m = nxt(ms[-1]) if ms else g['s']
        while m <= new_months[-1]:
            grp = sorted(by.get((cat, ct, m), []), key=lambda r: -(r['emv'] or 0))[:10]
            if not grp:
                g['m'].append(None)
            else:
                out = []
                for r in grp:
                    idx = next((j for j, n in enumerate(g['b']) if canon(n) == canon(r['b'])), None)
                    if idx is None:
                        g['b'].append(SUFFIX.sub('', r['b']))
                        idx = len(g['b']) - 1
                    full = r['ok']
                    out.append([idx, rnd(r['emv'], 1e4), rnd(r['imp'], 1e4),
                                rnd(r['reach'], 1e5) if full else None, rnd(r['eng'], 1e4) if full else None,
                                int(r['cre']) if full and r['cre'] is not None else None,
                                int(r['pos']) if full and r['pos'] is not None else None,
                                r['ret'] if full else None])
                g['m'].append(out)
                added += 1
            m = nxt(m)
    if unseen:
        print('새 지역(화면 목록에 없으면 안 보임):', ', '.join(sorted(unseen)))

    top = new_months[-1]
    yymm = f'{top[2:4]}.{top[5:7]}'
    today = datetime.date.today().isoformat()
    html = html[:i] + json.dumps(RAW, ensure_ascii=False, separators=(',', ':')) + html[end:]
    html = re.sub(r'23\.08~\d\d\.\d\d</title>', f'23.08~{yymm}</title>', html, count=1)
    html = re.sub(r'(23년 8월부터 )\d\d년 \d+월(까지)', rf'\g<1>{top[2:4]}년 {int(top[5:7])}월\2', html, count=1)
    html = re.sub(r'26\.05~\d\d\.\d\d = 현행 페이지\([^)]*\)',
                  f'26.05~{yymm} = 현행 페이지(26.10까지 2026-11-16 조회, 26.11부터 매달 자동 수집 · 마지막 수집 {today})', html, count=1)
    print(f'붙인 칸 {added}개 · 새 달 {", ".join(new_months)}')
    if a.dry_run:
        return 0
    page.write_text(html, encoding='utf-8')
    (page.parent / 'meta.json').write_text(json.dumps({'latest': top, 'checked': today}, ensure_ascii=False) + '\n', encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())

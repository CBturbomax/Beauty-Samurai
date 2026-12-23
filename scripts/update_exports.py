"""우리 수출(관세청) 을 나라별로 받아 data/exports-official.json 에 둔다 — '유럽·미국 수입' 칸에서 그 나라 수입 통계와 견주는 자료.

- 곳: 관세청 수출입무역통계 tradedata.go.kr (이 저장소가 이미 쓰는 곳, 키 없음). 받는 함수는 update_trade_customs.py 것을 그대로 쓴다.
- 범위: 화장품 HS 3304 와 HS6 네 개, 미국·영국·EU 27개국, 2017.01~. 천 달러, 수출은 배에 실을 때 값(FOB)·수리일 기준.
- data/trade.json 의 나라별 수출은 2024.10~2026.10 이 증권사 잠정치(백만 달러 반올림)라 여기 못 쓴다.
- 새 달이 나온 날만 전부 다시 받는다(정정치 포함). 그날이 아니면 한 번만 물어보고 끝난다.
사용: python3 scripts/update_exports.py [--check] [--probe] [--force]
"""
import datetime, json, re, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_trade_customs as T
from update_imports import EU, START, add_m

ROOT = Path(__file__).resolve().parent.parent
OUT, STATUS = ROOT / 'data/exports-official.json', ROOT / 'data/update-status.json'
CTY = ['US', 'GB'] + EU
HS = {'all': ['3304'], 'skin': ['330499'], 'color': ['330410', '330420', '330491']}


def scale():
    """응답이 달러인지 천 달러인지: 저장된 2026-11 전국 수출(천 달러)과 견줘 정한다."""
    d = json.loads((ROOT / 'data/trade.json').read_text(encoding='utf-8'))
    ref = d['national']['exp'][d['meta']['months'].index(T.BASIS_START)]
    v = {T.ym(r['priodTitle']): T.amount(r.get('expUsdAmt')) for r in T.query('ETS_MNK_1020000A', '3304', T.BASIS_START, T.BASIS_START)}[T.BASIS_START]
    T.SCALE = 1000.0 if v / ref > 100 else 1.0
    if abs(v / T.SCALE / ref - 1) > .03:
        raise RuntimeError(f'단위 판정 실패: 관세청 {T.BASIS_START} {v / T.SCALE:,.0f} vs 저장 {ref:,.0f} 천 달러')


def fetch(last):
    got = {}
    for hs in sorted({h for v in HS.values() for h in v}):
        got[hs] = {}
        for y in range(int(START[:4]), int(last[:4]) + 1):
            a, b = f'{y}01', min(f'{y}12', last)
            rows = T.by_country(hs, a, b)
            if len(rows) != int(b[4:]):
                raise RuntimeError(f'관세청 {hs} {a}~{b}: {len(rows)}달만 옴')
            got[hs].update(rows)
            time.sleep(.5)
        print(f'관세청 {hs}: {len(got[hs])}달', flush=True)
    return got


def build(got, last):
    months, m = [], START
    while m <= last:
        months.append(m); m = add_m(m, 1)
    names = sorted({k for d in got['3304'].values() for k in d})
    miss = [c for c in CTY if c not in names]
    if miss:
        raise RuntimeError(f'관세청 응답에 나라 코드가 없음: {miss} — 예 {names[:12]}')
    v = lambda c, hs, m: got[hs][m].get(c, (0.0, 0.0))[0]   # 그 달 표에 없는 나라 = 수출 0
    return {'months': months, 'countries': {c: {cat: [round(sum(v(c, h, m) for h in hs)) for m in months] for cat, hs in HS.items()} for c in CTY}}


def verify(new, old, got):
    nat = {}
    for y in range(int(START[:4]), int(new['months'][-1][:4]) + 1):
        nat |= T.national('3304', f'{y}01', min(f'{y}12', new['months'][-1]))
    bad = [m for m in new['months'] if abs(sum(x[0] for x in got['3304'][m].values()) / nat[m][0] - 1) > .005]
    print(f'나라별 합이 전국과 0.5% 넘게 다른 달 {len(bad)}개 {bad[-6:]}')
    if bad:
        raise RuntimeError(f'나라별 합이 전국 수출과 다름 {bad[-6:]}')
    for c, x in new['countries'].items():
        for i, m in enumerate(new['months']):
            if x['skin'][i] + x['color'][i] > x['all'][i] + 3:
                raise RuntimeError(f'{c} {m} 기초+색조가 전체보다 큼')
    if old:
        for c in CTY[:2]:
            for i, a in enumerate(old['countries'][c]['all']):
                if a and abs(new['countries'][c]['all'][i] / a - 1) > .25:
                    raise RuntimeError(f'{c} {old["months"][i]} 값이 크게 바뀜 {a}→{new["countries"][c]["all"][i]}')


def status(st, latest, msg):
    s = json.loads(STATUS.read_text(encoding='utf-8'))
    s['datasets']['exportsOfficial'] = {'label': '우리 수출(수입과 견주는 자료)', 'checkedAt': datetime.datetime.now(T.KST).isoformat(timespec='seconds'), 'status': st, 'latest': latest, 'message': msg}
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    dry = '--check' in sys.argv or '--probe' in sys.argv
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else None
    was = old['months'][-1] if old else '—'
    try:
        T.SCALE = 1.0
        end = add_m(datetime.datetime.now(T.KST).strftime('%Y%m'), -1)
        if old and was >= end and not {'--force', '--probe'} & set(sys.argv):   # 지난달까지 다 있으면 관세청에 묻지도 않는다
            if not dry:
                status('no_change', was, '새 달 없음')
            return
        near = T.by_country('3304', add_m(end, -2), end)
        last = max(m for m, d in near.items() if len(d) >= T.MIN_COUNTRIES)   # 나라 자료가 덜 온 달은 아직 안 넣는다
        print(f'관세청 최신 {last} (저장 {was})')
        if '--probe' in sys.argv:
            return
        if old and last <= was and '--force' not in sys.argv:
            if not dry:
                status('no_change', was, '새 달 없음')
            return
        scale()
        got = fetch(last)
        new = build(got, last)
        verify(new, old, got)
    except Exception as e:
        if not dry:
            status('error', was, f'조회 실패(기존 값 유지): {e}')
        raise
    print(f'{new["months"][0]}~{last}: 미국 {new["countries"]["US"]["all"][-1] / 1e3:,.0f} · 영국 {new["countries"]["GB"]["all"][-1] / 1e3:,.0f} mil USD')
    if dry:
        return
    OUT.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    status('updated', last, f'{last[:4]}-{last[4:]}까지')


if __name__ == '__main__':
    main()

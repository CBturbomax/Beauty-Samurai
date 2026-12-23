"""실리콘투 유럽 물량을 어림하는 자료 — 우리나라에서 폴란드로 나간 기초·색조 화장품 수출을 받아 data/silicon2.json 에 둔다.

- 까닭: 실리콘투는 유럽 물량을 폴란드 법인(SKO) 창고로 보낸다. 관세청 폴란드행 HS10 두 개(기초 3304991000 + 색조 3304992000)가
  실리콘투가 공시한 '본사 → 폴란드 법인' 매출과 2Q24~3Q26 합계로 1% 남짓 차이다(분기마다는 평균 19%, 흐름만 볼 것). 네덜란드는 더하면 오히려 더 안 맞는다.
- 곳: 관세청 tradedata.go.kr (update_trade_customs.py 의 함수를 그대로 씀), 원/달러 월평균은 유럽중앙은행(update_imports.py 와 같은 곳). 둘 다 키 없음.
- 새 달이 나온 날만 전부 다시 받는다(정정치 포함).
- 공시 매출(data/silicon2-sales.json)은 손으로 넣은 값이다. 저장소에 DART_KEY 가 없어 저절로 못 받는다.
사용: python3 scripts/update_silicon2.py [--check] [--probe] [--force]
"""
import csv, datetime, io, json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_trade_customs as T
from update_exports import scale
from update_imports import add_m, get

ROOT = Path(__file__).resolve().parent.parent
OUT, STATUS = ROOT / 'data/silicon2.json', ROOT / 'data/update-status.json'
START, HS = '202301', {'skin': '3304991000', 'color': '3304992000'}


def fx(months):
    """원/달러 월평균 = (유로당 원) ÷ (유로당 달러). 아직 안 나온 달은 None."""
    txt = get(f'https://data-api.ecb.europa.eu/service/data/EXR/M.USD+KRW.EUR.SP00.A?startPeriod={START[:4]}-{START[4:]}&format=csvdata').decode()
    v = {(r['CURRENCY'], r['TIME_PERIOD'].replace('-', '')): float(r['OBS_VALUE']) for r in csv.DictReader(io.StringIO(txt)) if r['OBS_VALUE']}
    out = [round(v[('KRW', m)] / v[('USD', m)], 2) if ('KRW', m) in v and ('USD', m) in v else None for m in months]
    if any(x is None for x in out[:-1]) or any(x and not 900 < x < 2500 for x in out):
        raise RuntimeError(f'원/달러 값이 이상함 {out[-4:]}')
    return out


def fetch(last):
    months, m = [], START
    while m <= last:
        months.append(m); m = add_m(m, 1)
    pl = {}
    for k, hs in HS.items():
        got = {}
        for y in range(int(START[:4]), int(last[:4]) + 1):
            a, b = f'{y}01', min(f'{y}12', last)
            rows = T.by_country(hs, a, b)
            if len(rows) != int(b[4:]):
                raise RuntimeError(f'관세청 {hs} {a}~{b}: {len(rows)}달만 옴')
            got.update(rows)
            time.sleep(.5)
        if any(len(d) < 60 for d in got.values()):   # 이 품목은 늘 100개국 안팎으로 나간다
            raise RuntimeError(f'관세청 {hs}: 나라가 너무 적은 달이 있음')
        pl[k] = [round(got[m].get('PL', (0.0, 0.0))[0]) for m in months]
    return {'months': months, 'pl': pl, 'krw': fx(months)}


def verify(new, old):
    if not new['pl']['skin'][-1]:
        raise RuntimeError('최신 달 폴란드행 기초 수출이 0')
    n, worst = 0, 0
    for k in HS:
        for i, a in enumerate(old['pl'][k] if old else []):
            b = new['pl'][k][i]
            n += a != b
            worst = max(worst, abs(b - a))
            if max(a, b) > 1000 and abs(b / max(a, 1) - 1) > .25:
                raise RuntimeError(f'{k} {old["months"][i]} 값이 크게 바뀜 {a}→{b}')
    print(f'저장값과 다른 칸 {n}개, 가장 큰 차이 {worst} 천 달러')


def status(st, latest, msg):
    s = json.loads(STATUS.read_text(encoding='utf-8'))
    s['datasets']['silicon2'] = {'label': '실리콘투 폴란드행 수출', 'checkedAt': datetime.datetime.now(T.KST).isoformat(timespec='seconds'), 'status': st, 'latest': latest, 'message': msg}
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    dry = '--check' in sys.argv or '--probe' in sys.argv
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else None
    was = old['months'][-1] if old else '—'
    try:
        T.SCALE = 1.0
        end = add_m(datetime.datetime.now(T.KST).strftime('%Y%m'), -1)
        last = was
        if not old or was < end or old['krw'][-1] is None or {'--force', '--probe'} & set(sys.argv):   # 지난달까지 다 있으면 묻지 않는다
            near = T.by_country('3304', add_m(end, -2), end)
            last = max(m for m, d in near.items() if len(d) >= T.MIN_COUNTRIES)   # 나라 자료가 덜 온 달은 아직 안 넣는다
            print(f'관세청 최신 {last} (저장 {was})')
        if '--probe' in sys.argv:
            return
        if old and last <= was and old['krw'][-1] is not None and '--force' not in sys.argv:
            if not dry:
                status('no_change', was, '새 달 없음')
            return
        scale()
        new = fetch(last)
        verify(new, old)
    except Exception as e:
        if not dry:
            status('error', was, f'조회 실패(기존 값 유지): {e}')
        raise
    print(f'{START}~{last}: 폴란드행 기초 {new["pl"]["skin"][-1] / 1e3:,.1f} · 색조 {new["pl"]["color"][-1] / 1e3:,.1f} mil USD · 원/달러 {new["krw"][-1]}')
    if dry:
        return
    OUT.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    status('updated', last, f'{last[:4]}-{last[4:]}까지')


if __name__ == '__main__':
    main()

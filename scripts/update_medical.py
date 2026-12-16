#!/usr/bin/env python3
"""외국인 의료소비(한국관광데이터랩 '의료관광 현황' · 진료과목별 의료소비 추이)를 data/medical.json 에 쓴다.

원자료: 신한카드가 제공한 해외발급 카드(비자·마스터·JCB·아멕스) 국내 결제 데이터, 한국관광공사 집계.
진료과목 8개(성형외과·피부과·약국·대학/종합병원·치과·안과·한의학과·한약방)의 월별 결제액(원)을 받아 백만원으로 저장한다.
표준 라이브러리만 쓴다. 받아온 값이 이상하면 아무것도 쓰지 않고 실패로 끝낸다(기존 값 유지).
  --check  바뀔 것만 출력   --probe  응답 모양만 출력
"""
import argparse, datetime, json, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

BASE = 'https://datalab.visitkorea.or.kr'
URL = BASE + '/visualize/getTempleteData.do'
PAGE = BASE + '/datalab/portal/theme/getMedicalTourSearch.do'
QID = 'BY_TH_MEDIC_002_002_AMT'   # 진료과목별 의료소비액(원)
CATS = ['성형외과', '피부과', '약국', '대학/종합병원', '치과', '안과', '한의학과', '한약방']
MAIN = ['성형외과', '피부과', '약국']   # 국가별은 이 셋 + 기타(나머지 5개 진료과)로 저장
NAT_QID = 'BY_TH_MEDIC_003_001_AMT'   # 국가별 진료과목 결제액(원)
NATS = {'840': '미국', '156': '중국', '392': '일본', '158': '대만', '702': '싱가포르', '344': '홍콩', '036': '호주', '764': '태국',
        '398': '카자흐스탄', '124': '캐나다', '360': '인도네시아', '496': '몽골', '826': '영국', '458': '말레이시아', '608': '필리핀',
        '784': '아랍에미리트', '276': '독일', '250': '프랑스', '484': '멕시코', '704': '베트남', '792': '튀르키예', '682': '사우디아라비아',
        '356': '인도', '643': '러시아', '999': '기타'}
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'medical.json'
STATUS = ROOT / 'data' / 'update-status.json'
KST = datetime.timezone(datetime.timedelta(hours=9))
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'


def fetch(nat='000', qid=QID, tab='2'):
    now = datetime.datetime.now(KST)
    form = {'SGG_CD': '', 'SGG_NM': '', 'NAT_CD': nat, 'BASE_YM1': '201901', 'BASE_YM2': now.strftime('%Y%m'),
            'srchAreaDate': '1', 'tabDiv': tab, 'qid': qid}
    body = urllib.parse.urlencode(form).encode()
    req = urllib.request.Request(URL, data=body, method='POST', headers={
        'User-Agent': UA, 'Accept': 'application/json, text/javascript, */*; q=0.01',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest', 'Origin': BASE, 'Referer': PAGE, 'Accept-Language': 'ko-KR,ko;q=0.9'})
    waits = [20, 60, 120]
    for i in range(len(waits) + 1):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode('utf-8', 'replace'))
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            if i == len(waits):
                raise
            print(f'받기 실패({getattr(e, "code", None) or e}) — {waits[i]}초 뒤 다시 ({i + 1}/{len(waits)})')
            time.sleep(waits[i])


def build(raw):
    rows = raw.get('list') or []
    by = {}
    for r in rows:
        ym, cat, amt = str(r.get('BASE_YM')), r.get('KTO_CATE_SCLS_NM'), r.get('CARD_COMPT_AMT')
        if cat in CATS and len(ym) == 6 and amt is not None:
            by.setdefault(ym, {})[cat] = round(float(amt) / 1e6)
    months = sorted(by)
    # 진료과목이 다 채워진 달만 (발표 직후 일부만 있는 달은 다음 날 다시)
    while months and len(by[months[-1]]) < len(CATS):
        months.pop()
    months = [m for m in months if len(by[m]) == len(CATS)]
    return {
        'meta': {
            'source': '한국관광데이터랩 · 의료관광 현황 · 진료과목별 의료소비 추이 (신한카드 해외발급 카드 국내 결제)',
            'url': PAGE, 'unit': '백만원', 'latest': months[-1] if months else None,
            'note': '비자·마스터카드·JCB·아멕스 4개 국제 브랜드 카드 결제만. 현금·위챗페이·알리페이 등은 빠짐.',
        },
        'months': months,
        'cats': {c: [by[m].get(c) for m in months] for c in CATS},
    }


def build_nations(months, totals):
    """나라마다 성형외과·피부과·약국·기타(백만원). 나라 합이 전체와 1% 넘게 어긋나는 달이 있으면 None(기존 값 유지)."""
    out = {}
    for code, name in NATS.items():
        rows = fetch(code, NAT_QID, '3').get('list') or []
        by = {}
        for r in rows:
            ym, cat, amt = str(r.get('BASE_YM')), r.get('KTO_CATE_SCLS_NM'), r.get('CARD_COMPT_AMT_SUM')
            if amt is None or cat not in CATS:
                continue
            k = cat if cat in MAIN else '기타'
            by.setdefault(ym, {}).setdefault(k, 0.0)
            by[ym][k] += float(amt)
        out[name] = {k: [round(by.get(m, {}).get(k, 0.0) / 1e6) for m in months] for k in MAIN + ['기타']}
        time.sleep(0.3)
    for i, m in enumerate(months):
        s = sum(v[k][i] for v in out.values() for k in v)
        if totals[i] and abs(s / totals[i] - 1) > 0.01:
            print(f'국가 합계 불일치 {m}: {s} vs {totals[i]} — 국가별은 이번에 쓰지 않음')
            return None
    return out


def check(new, old):
    """이상치 막기: 달 수가 줄거나, 기존 달 합계가 크게(±15%) 바뀌면 멈춘다."""
    if len(new['months']) < 60:
        raise SystemExit(f'달 수가 너무 적음({len(new["months"])}) — 쓰지 않음')
    if not old:
        return []
    if len(new['months']) < len(old['months']):
        raise SystemExit('기존보다 달 수가 줄어듦 — 쓰지 않음')
    notes = []
    for i, m in enumerate(old['months']):
        a = sum(old['cats'][c][i] or 0 for c in CATS)
        j = new['months'].index(m) if m in new['months'] else -1
        if j < 0:
            raise SystemExit(f'{m} 이 사라짐 — 쓰지 않음')
        b = sum(new['cats'][c][j] or 0 for c in CATS)
        if a and abs(b / a - 1) > 0.15:
            raise SystemExit(f'{m} 합계가 {a}→{b} 로 크게 바뀜 — 쓰지 않음')
        if a != b:
            notes.append(f'{m} 정정 {a}→{b}')
    return notes


def set_status(status, latest, message):
    s = json.loads(STATUS.read_text(encoding='utf-8'))
    s['datasets']['medical'] = {'label': '외국인 의료소비', 'checkedAt': datetime.datetime.now(KST).isoformat(timespec='seconds'),
                                'status': status, 'latest': latest, 'message': message}
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--probe', action='store_true')
    a = ap.parse_args()
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else None
    try:
        raw = fetch()
    except Exception as e:
        if not (a.check or a.probe):
            set_status('error', (old or {}).get('meta', {}).get('latest') or '—', f'데이터랩 조회 실패: {e}')
        raise
    if a.probe:
        rows = raw.get('list') or []
        print('행 수', len(rows), '키', list(rows[0].keys()) if rows else None)
        print('첫 행', rows[:1], '마지막 행', rows[-1:])
        return
    new = build(raw)
    notes = check(new, old)
    totals = [sum(new['cats'][c][i] or 0 for c in CATS) for i in range(len(new['months']))]
    try:
        nations = build_nations(new['months'], totals)
    except Exception as e:
        print(f'국가별 조회 실패: {e} — 기존 국가별 값 유지')
        nations = None
    new['nations'] = nations if nations is not None else (old or {}).get('nations')
    if new['nations'] is not None and old and old.get('nations') and len(next(iter(new['nations'].values()))['기타']) != len(new['months']):
        new['nations'] = old['nations'] if len(next(iter(old['nations'].values()))['기타']) == len(new['months']) else None
    added = [m for m in new['months'] if not old or m not in old['months']]
    latest = new['meta']['latest']
    total = sum(new['cats'][c][-1] or 0 for c in CATS)
    msg = f'{latest[:4]}-{latest[4:]} 합계 {round(total / 100):,}억원' + (f' · 새 달 {", ".join(added)}' if added else ' · 새 달 없음') + (f' · {"; ".join(notes[:5])}' if notes else '')
    print(msg)
    if a.check:
        return
    if old != new:
        OUT.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    set_status('updated' if (added or notes) else 'no_change', f'{latest[:4]}-{latest[4:]} · 데이터랩 진료과목 8개', msg)


if __name__ == '__main__':
    main()

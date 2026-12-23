"""실리콘투가 공시한 분기 매출 두 가지를 OpenDART 정기보고서 원문에서 읽어 data/silicon2-sales.json 에 둔다.

- eu: 연결 '지역별 매출액'의 유럽연합. toPoland: 별도 '특수관계자와의 매출'의 폴란드 법인(SKO). 둘 다 백만 원.
- 보고서 값은 그해 누계라 앞 보고서를 빼서 분기로 푼다. 유럽연합은 반기보고서(2025.06)부터 따로 적혀, 2024년 값과 1Q25 는 이듬해 보고서의 전년 칸에서 읽는다
  (1Q24·2Q24 는 나눠 적힌 곳이 없어 빈칸).
- 매일 보고서 목록만 묻고, 새 보고서나 정정이 있을 때만 원문을 전부 다시 읽어 처음부터 다시 계산한다.
- 표를 못 찾거나 저장값과 크게 다르면 아무것도 바꾸지 않고 실패로 끝낸다.
- 키: 저장소 Secrets 의 DART_KEY. 없으면 건너뛰고 상태에 그렇게 적는다.
사용: python3 scripts/update_silicon2_sales.py [--check] [--probe] [--force]
"""
import datetime, html, io, json, re, sys, time, urllib.parse, zipfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_financials as F

ROOT = Path(__file__).resolve().parent.parent
OUT, STATUS = ROOT / 'data/silicon2-sales.json', ROOT / 'data/update-status.json'
STOCK, NO_EU_UNTIL = '257720', (2025, 1)   # 이 보고서까지는 유럽연합을 묶어 적지 않았다
MONTH = {3: 1, 6: 2, 9: 3, 12: 4}


def api(path, **q):
    return F.http(f'{F.API}/{path}?' + urllib.parse.urlencode({'crtfc_key': F.KEY, **q}), 120)


def reports(corp):
    """{(연도, 분기): 접수번호} — 정정이 있으면 마지막 것."""
    d = json.loads(api('list.json', corp_code=corp, bgn_de='20240401', pblntf_ty='A', last_reprt_at='Y', page_count=100))
    if d.get('status') != '000':
        raise RuntimeError(f'OpenDART 목록: {d.get("status")} {d.get("message")}')
    out = {}
    for r in sorted(d['list'], key=lambda r: r['rcept_no']):
        m = re.search(r'(?:분기|반기|사업)보고서 \((\d{4})\.(\d\d)\)', r['report_nm'])
        if m and int(m[2]) in MONTH and int(m[1]) >= 2024:
            out[(int(m[1]), MONTH[int(m[2])])] = r['rcept_no']
    return out


def text(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def num(s):
    s = s.replace(',', '').replace(' ', '')
    if s in ('-', '–', '―'): return 0
    m = re.fullmatch(r'(\()?-?(\d+)\)?', s)
    return None if not m else (-1 if m[1] or s.startswith('-') else 1) * int(m[2])


def tables(doc, a, b):
    """doc[a:b] 안의 표들: [(줄 목록, 표 바로 앞 단위)]"""
    out, unit = [], 1
    for m in re.finditer(r'<TABLE\b.*?</TABLE>|단위\s*[:：]\s*(백만원|천원|원)', doc[a:b], re.S | re.I):
        if m[1]:
            unit = {'원': 1, '천원': 1e3, '백만원': 1e6}[m[1]]; continue
        u = re.search(r'단위\s*[:：]\s*(백만원|천원|원)', text(m[0]))
        if u: unit = {'원': 1, '천원': 1e3, '백만원': 1e6}[u[1]]
        rows = [[text(c) for c in re.findall(r'<T[DHUE]\b[^>]*>(.*?)</T[DHUE]>', r, re.S | re.I)] for r in re.findall(r'<TR\b.*?</TR>', m[0], re.S | re.I)]
        out.append((rows, unit))
    return out


EU = re.compile(r'^(EU|유럽연합)\s*(\(\*?\d*\))?$')


def europe(doc):
    """연결 지역별 매출의 유럽연합 [이번 누계, 전년 누계] (원). 따로 안 적혔으면 []"""
    i = re.search(r'연결실체의\s*지역별\s*매출액은', doc)
    if not i: raise RuntimeError("'연결실체의 지역별 매출액' 을 못 찾음")
    j = re.compile(r'매출액의\s*10%').search(doc, i.end())
    got = []
    for rows, u in tables(doc, i.end(), j.start() if j else i.end() + 200000):
        for k, r in enumerate(rows):
            at = next((n for n, c in enumerate(r) if EU.match(c)), None)
            if at is None: continue
            v = [num(c) for c in r if num(c) is not None]
            if v: got += [x * u for x in v[:2]]; break       # 세로 표: EU | 당기 | 전기
            names = [c for c in r if c and not c.startswith('지역')]   # 가로 표(표준 서식): 나라 줄 아래 '수익' 줄. 끝 두 칸은 국내와 합계. 한 표에 한 해
            w = next((w for w in ([num(c) for c in s if num(c) is not None] for s in rows[k + 1:]) if w), [])
            if len(w) != len(names) + 2 or abs(sum(w[:-1]) - w[-1]) > 10:
                raise RuntimeError(f'지역별 매출표 모양이 다름: 나라 {names} 값 {w}')
            got.append(w[names.index(r[at])] * u)
            break
    return got[:2]


def poland(doc):
    """본사가 폴란드 법인에 판 금액 [이번 누계] (원) — 표가 여럿이면 맨 앞이 이번 기"""
    for i in re.finditer(r'특수관계자와의\s*매출\s*및\s*매입', doc):
        j = re.compile(r'채권\s*[ㆍ·‧・,]?\s*채무\s*잔액').search(doc, i.end())
        for rows, u in tables(doc, i.end(), j.start() if j else i.end() + 200000):
            head = [c for r in rows[:3] for c in r if re.match(r'매출|매입', c)]
            row = next((r for r in rows if any(re.match(r'SKO\s*Sp', c, re.I) for c in r)), None)
            if not row: continue
            v = [num(c) for c in row if num(c) is not None]
            if len(head) < 2 or not re.match(r'매출(?!채권)', head[0]) or not head[1].startswith('매입') or not v:
                raise RuntimeError(f'폴란드 법인 거래표 모양이 다름: {head[:3]} {row[:4]}')
            return [v[0] * u]
    raise RuntimeError('폴란드 법인과의 매출표를 못 찾음')


def document(rcept):
    raw = api('document.xml', rcept_no=rcept)
    if raw[:2] != b'PK':
        raise RuntimeError(f'원문 {rcept}: {text(raw[:300].decode("utf-8", "replace"))}')
    z = zipfile.ZipFile(io.BytesIO(raw))
    name = next((n for n in z.namelist() if n.endswith(rcept + '.xml')), None)   # 나머지는 붙임 감사보고서
    if not name: raise RuntimeError(f'원문 {rcept}: 본문 파일이 없음 {z.namelist()}')
    b = z.read(name)
    for enc in ('utf-8', 'cp949'):
        try: return b.decode(enc)
        except UnicodeDecodeError: pass
    return b.decode('utf-8', 'replace')


def build(reps):
    own, prev = {'eu': {}, 'toPoland': {}}, {'eu': {}, 'toPoland': {}}
    for (y, n), rc in sorted(reps.items()):
        doc = document(rc); time.sleep(.5)
        for k, v in (('eu', europe(doc)), ('toPoland', poland(doc))):
            print(f'  {y} {n}분기 누계 {rc} {k}: {[round(x / 1e6) for x in v]}')
            if not v and not (k == 'eu' and (y, n) <= NO_EU_UNTIL):
                raise RuntimeError(f'{y}년 {n}분기 보고서에서 {k} 값을 못 찾음')
            if v: own[k][(y, n)] = v[0]
            if k == 'eu' and len(v) > 1: prev[k][(y - 1, n)] = v[1]
    out = {'unit': '백만 원', 'source': '실리콘투 정기보고서(OpenDART) 연결 유럽연합 매출 · 본사→폴란드 법인 매출. 누계 공시를 분기로 푼 값',
           'quarters': [f'{n}Q{y % 100:02d}' for y, n in sorted(reps)]}
    for k in own:
        cum = {**prev[k], **own[k]}
        cum.update({(y, 0): 0 for y, _ in reps})
        out[k] = [None if (y, n) not in cum or (y, n - 1) not in cum else round((cum[(y, n)] - cum[(y, n - 1)]) / 1e6) for y, n in sorted(reps)]
    return out


def verify(new, old, reps):
    ks = sorted(reps)
    if any(F.qkey(a) + 1 != F.qkey(b) for a, b in zip(new['quarters'], new['quarters'][1:])) or ks[0] != (2024, 1):
        raise RuntimeError(f'빠진 분기가 있음: {new["quarters"]}')
    if new['quarters'][:len(old['quarters'])] != old['quarters']:
        raise RuntimeError('저장된 분기가 목록에서 사라짐')
    diff = []
    for k in ('eu', 'toPoland'):
        if new[k][-1] is None or new[k][-1] <= 0: raise RuntimeError(f'최신 분기 {k} 값이 이상함: {new[k][-1]}')
        for q, a, b in zip(old['quarters'], old[k], new[k]):
            if a == b: continue
            diff.append((q, k, a, b))
            if a is not None and (b is None or abs(b - a) > max(.05 * abs(a), 50)): raise RuntimeError(f'{q} {k} 가 저장값과 크게 다름 {a}→{b}')
    print(f'저장값과 다른 칸 {len(diff)}개')
    for d in diff: print('  ', d)
    return diff


def status(st, latest, msg):
    s = json.loads(STATUS.read_text(encoding='utf-8'))
    s['datasets']['silicon2Sales'] = {'label': '실리콘투 분기 매출(공시)', 'checkedAt': datetime.datetime.now(F.KST).isoformat(timespec='seconds'), 'status': st, 'latest': latest, 'message': msg}
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    probe, dry = '--probe' in sys.argv, '--check' in sys.argv or '--probe' in sys.argv
    old = json.loads(OUT.read_text(encoding='utf-8'))
    was = old['quarters'][-1]
    if not F.KEY:
        print('SKIPPED DART_KEY 없음')
        if not dry: status('partial', was, '저장소에 OpenDART 키(DART_KEY)가 없어 확인하지 못함')
        return
    try:
        corp = old.get('corp') or F.corp_codes({STOCK})[STOCK]
        reps = reports(corp)
        if not reps: raise RuntimeError('정기보고서 목록이 비어 있음')
        ids = {f'{n}Q{y % 100:02d}': rc for (y, n), rc in sorted(reps.items())}
        print(f'보고서 {len(ids)}개, 최신 {list(ids)[-1]} (저장 {was})')
        if ids == old.get('reports') and not probe and '--force' not in sys.argv:
            if not dry: status('no_change', was, '새 보고서·정정 없음')
            return
        new = build(reps)
        diff = verify(new, old, reps)
    except Exception as e:
        if not dry: status('error', was, f'조회 실패(기존 값 유지): {e}')
        raise
    for k in ('eu', 'toPoland'): print(k, dict(zip(new['quarters'], new[k])))
    if dry: return
    new.update(corp=corp, reports=ids)
    OUT.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    status('updated', new['quarters'][-1], f'{new["quarters"][-1]}까지 · 다시 계산해 바뀐 칸 {len(diff)}개')


if __name__ == '__main__':
    main()

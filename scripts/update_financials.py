"""ODM 3사 한국법인 별도(OFS) 분기 매출·영업이익을 FnGuide 재무제표 화면에서 받아 data/financials.json 에 새 분기를 붙인다.

GitHub Actions(.github/workflows/daily-update.yml)가 매일 돌린다. 표준 라이브러리만 쓴다. 키가 필요 없다.
- 새 분기만 더한다. 이미 있는 분기(DART 원 단위 확정치)는 덮어쓰지 않는다. 겹치는 분기로 출처가 맞는지 먼저 대조한다.
- 별도(ReportGB=B)만 쓴다. 연결로 대신하지 않는다. 세 회사가 모두 나온 분기만 넣는다.
사용: python3 scripts/update_financials.py [--check] [--probe]
"""
import datetime, html, json, re, sys, time, urllib.request
from pathlib import Path

KST = datetime.timezone(datetime.timedelta(hours=9))
FIN = Path("data/financials.json")
STATUS = Path("data/update-status.json")
URL = "https://comp.fnguide.com/SVO2/ASP/SVD_Finance.asp?pGB=1&gicode=A{code}&cID=&MenuYn=Y&ReportGB=B&NewMenuID=103&stkGb=701"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
ROWS = {"매출액": "매출액", "영업이익": "영업이익"}

def get(url):
    err = None
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9"})
            return urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace")
        except Exception as e:
            err = e; time.sleep(5 * (i + 1))
    raise RuntimeError("FnGuide 실패: %s" % err)

def survey():
    """--probe: 어느 주소가 이 러너에서 열리는지 본다(제목·길이·분기 표 유무)."""
    c = "192820"
    for u in [URL.format(code=c), URL.format(code=c).replace("&stkGb=701", ""), "https://comp.fnguide.com/SVO2/ASP/SVD_Main.asp?pGB=1&gicode=A%s&cID=&MenuYn=Y&ReportGB=&NewMenuID=101&stkGb=701" % c,
              "https://comp.fnguide.com/SVO2/ASP/SVD_Finance.asp?pGB=1&gicode=A%s" % c, "https://navercomp.wisereport.co.kr/v2/company/c1030001.aspx?cmp_cd=%s&cn=" % c,
              "https://finance.naver.com/item/main.naver?code=%s" % c]:
        for ref in (None, "https://comp.fnguide.com/"):
            try:
                h = {"User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9", "Accept": "text/html,application/xhtml+xml"}
                if ref: h["Referer"] = ref
                r = urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=40)
                b = r.read().decode("utf-8", "replace")
                t = re.search(r"<title>(.*?)</title>", b, re.S)
                print("~", r.status, r.geturl()[:110], "ref" if ref else "-", len(b), (t.group(1).strip()[:40] if t else None), "divSonikQ" in b)
            except Exception as e:
                print("~ ERR", u[:110], e)

def cells(tr):
    out = []
    for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", tr, re.S):
        t = html.unescape(re.sub(r"<[^>]+>", " ", c))
        out.append(re.sub(r"\s+", " ", t).strip())
    return out

def quarter_table(page):
    """'divSonikQ' 블록(분기 손익계산서)의 머리글 분기와 매출액·영업이익 줄 → {분기: {항목: 억원}}"""
    m = re.search(r'id="divSonikQ".*?<table.*?</table>', page, re.S)
    if not m:
        ids = re.findall(r'id="(div[A-Za-z]+)"', page)[:20]
        title = re.search(r"<title>(.*?)</title>", page, re.S)
        raise RuntimeError("분기 손익 표 없음 — 쪽 길이 %d, 제목 %r, div %s, 앞부분 %r" % (len(page), title and title.group(1).strip()[:80], ids, page[:300]))
    t = m.group(0)
    trs = re.findall(r"<tr[^>]*>.*?</tr>", t, re.S)
    head = cells(trs[0])
    qs = []
    for h in head[1:]:
        mm = re.match(r"(\d{4})/(\d{2})", h)
        qs.append("%dQ%s" % ((int(mm.group(2)) + 2) // 3, mm.group(1)[2:]) if mm else None)
    out = {}
    for tr in trs[1:]:
        c = cells(tr)
        if not c: continue
        name = re.sub(r"\s*(펼치기|계산에 참여한 계정 펼치기)\s*", "", c[0]).strip()
        if name not in ROWS: continue
        for q, v in zip(qs, c[1:]):
            if not q: continue
            v = v.replace(",", "").strip()
            if re.fullmatch(r"-?\d+(\.\d+)?", v):
                out.setdefault(q, {})[ROWS[name]] = float(v)
    return out, head

def qkey(q):  # '3Q26' → 2026*4+3
    return int(q[2:]) * 4 + int(q[0])

def main():
    check, probe = "--check" in sys.argv, "--probe" in sys.argv
    if probe: survey()
    now = datetime.datetime.now(KST)
    f = json.loads(FIN.read_text(encoding="utf-8"))
    corps = f["meta"]["corps"]
    got = {}
    for name, code in corps.items():
        tab, head = quarter_table(get(URL.format(code=code)))
        got[name] = tab
        if probe: print("==", name, head, json.dumps(tab, ensure_ascii=False))
    if probe: return
    qs = f["q"]
    # 겹치는 분기 대조: FnGuide 별도 억원(반올림) vs 저장값
    bad = []
    for name, tab in got.items():
        for q, row in tab.items():
            if q in qs:
                i = qs.index(q)
                for k, v in row.items():
                    old = f["companies"][name][k][i]
                    if old is not None and abs(old - v) > max(2, abs(old) * 0.01):
                        bad.append("%s %s %s 저장 %.0f vs FnGuide %.0f" % (name, q, k, old, v))
    print("겹치는 분기 대조:", sorted({q for t in got.values() for q in t if q in qs}, key=qkey), "불일치", len(bad))
    if bad:
        print("대조 불일치(새 분기 넣지 않음):"); [print("  ", b) for b in bad]
        status(now, "error", None, "FnGuide 별도 손익이 기존 DART 값과 어긋나 새 분기를 넣지 않음: " + "; ".join(bad[:3]))
        raise SystemExit(1)
    new = sorted({q for tab in got.values() for q in tab if q not in qs and qkey(q) > qkey(qs[-1])}, key=qkey)
    ready = [q for q in new if all(q in got[n] and {"매출액", "영업이익"} <= set(got[n][q]) for n in corps)]
    # 빈 분기 없이 이어지는 것만
    add = []
    for q in ready:
        last = add[-1] if add else qs[-1]
        if qkey(q) == qkey(last) + 1: add.append(q)
    if not add:
        print("NO_CHANGE 새 분기 없음 (최신 %s)" % qs[-1])
        if not check: status(now, "no_change", None, "%s KST: FnGuide 별도 손익 확인. %s가 최신, 새 분기 없음." % (now.strftime("%Y-%m-%d %H:%M"), qs[-1]))
        return
    for q in add:
        print("새 분기", q, {n: got[n][q] for n in corps})
    if check: print("CHECK_ONLY"); return
    for q in add:
        f["q"].append(q)
        for n in f["companies"]:
            for k in f["companies"][n]:
                f["companies"][n][k].append(got.get(n, {}).get(q, {}).get(k))
    prov = f["meta"].setdefault("provenance", {})
    prov.setdefault("fnguide", {})
    for q in add:
        prov["fnguide"][q] = {"source": "FnGuide 재무제표 별도(IFRS 별도) 분기 손익, 억원 반올림", "checkedAt": now.isoformat(timespec="seconds"),
                              "note": "DART 정기보고서 별도 손익을 옮긴 값. 원 단위 확정치로 바꿀 땐 DART 원문 대조."}
    FIN.write_text(json.dumps(f, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    msg = "%s KST: 새 분기 %s 별도 매출·영업이익 반영(FnGuide, 억원 반올림): " % (now.strftime("%Y-%m-%d %H:%M"), ", ".join(add))
    msg += ", ".join("%s 매출 %.0f억·영업이익 %.0f억" % (n, got[n][add[-1]]["매출액"], got[n][add[-1]]["영업이익"]) for n in corps)
    status(now, "updated", "%s · ODM 3사 별도" % add[-1], msg)
    print("UPDATED", add[-1])

def status(now, st, latest, msg):
    s = json.loads(STATUS.read_text(encoding="utf-8"))
    t = s["datasets"]["financials"]
    t.update({"checkedAt": now.isoformat(timespec="seconds"), "status": st, "message": msg})
    if latest: t["latest"] = latest
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()

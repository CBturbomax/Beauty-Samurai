"""ODM 3사 한국법인 별도(OFS) 분기 매출·영업이익을 OpenDART에서 받아 data/financials.json 을 갱신한다.

GitHub Actions(.github/workflows/daily-update.yml)가 매일 돌린다. 표준 라이브러리만 쓴다.
- 키: 저장소 Secrets 의 DART_KEY(OpenDART 인증키). 없으면 건너뛰고 상태에 그렇게 적는다.
  (FnGuide·네이버 재무 화면은 GitHub 러너(해외 IP)에서 '페이지 없음'·접속 끊김이라 못 쓴다 — 12/15 실측.)
- 기존 값과 같은 출처(DART 정기보고서 별도 손익, 원 단위)라 겹치는 분기는 0.01억원 안에서 맞아야 한다.
  어긋나면 아무것도 바꾸지 않고 실패로 끝낸다.
- 1~3분기는 분기보고서의 3개월 값, 4분기는 사업보고서 연간 − 1~3분기 합. 세 회사가 모두 나온 분기만 붙인다.
- 비어 있는 칸(공시 전이라 null)과 잠정치(provenance.preliminary)는 정기보고서 값이 나오면 채운다/바꾼다.
사용: python3 scripts/update_financials.py [--check] [--probe]
"""
import datetime, io, json, os, re, sys, time, urllib.parse, urllib.request, zipfile
from pathlib import Path

KST = datetime.timezone(datetime.timedelta(hours=9))
FIN = Path("data/financials.json")
STATUS = Path("data/update-status.json")
KEY = os.environ.get("DART_KEY", "").strip()
API = "https://opendart.fss.or.kr/api"
REPRT = {1: "11013", 2: "11012", 3: "11014", 4: "11011"}   # 1분기·반기·3분기·사업보고서
TOL = 0.01   # 억원 = 100만원. 같은 원장이라 반올림 차이만 허용.

def http(url, timeout=30):   # OpenDART 는 한 번 묻는 데 몇 분 걸리는 날이 있다(12/23 실측) — 답이 끊기면 여러 번 다시
    err = None
    for i in range(7):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=timeout).read()
        except Exception as e:
            err = e; print('OpenDART 다시', type(e).__name__); time.sleep(3 * (i + 1))
    raise RuntimeError("OpenDART 접속 실패: %s" % err)

def corp_codes(stocks):
    z = zipfile.ZipFile(io.BytesIO(http("%s/corpCode.xml?crtfc_key=%s" % (API, KEY))))
    xml = z.read(z.namelist()[0]).decode("utf-8", "replace")
    out = {}
    for blk in re.findall(r"<list>(.*?)</list>", xml, re.S):
        sc = re.search(r"<stock_code>\s*(\d{6})\s*</stock_code>", blk)
        if sc and sc.group(1) in stocks:
            out[sc.group(1)] = re.search(r"<corp_code>(\d+)</corp_code>", blk).group(1)
    missing = set(stocks) - set(out)
    if missing: raise RuntimeError("고유번호 못 찾음: %s" % sorted(missing))
    return out

def accounts(corp, year, reprt):
    q = urllib.parse.urlencode({"crtfc_key": KEY, "corp_code": corp, "bsns_year": year, "reprt_code": reprt, "fs_div": "OFS"})
    d = json.loads(http("%s/fnlttSinglAcntAll.json?%s" % (API, q)).decode("utf-8"))
    st = d.get("status")
    if st == "013": return None                      # 아직 없음
    if st != "000": raise RuntimeError("OpenDART %s %s %s: %s %s" % (corp, year, reprt, st, d.get("message")))
    return d.get("list") or []

def num(s):
    s = (s or "").replace(",", "").strip()
    return float(s) / 1e8 if re.fullmatch(r"-?\d+", s) else None

def pick(rows):
    """손익계산서(IS, 없으면 CIS)에서 매출액·영업이익의 이번 기 3개월(분기보고서) 또는 연간(사업보고서) 값, 억원."""
    out = {}
    for sj in ("IS", "CIS"):
        for r in (r for r in rows if r.get("sj_div") == sj):
            aid, nm = r.get("account_id", ""), re.sub(r"\s", "", r.get("account_nm", ""))
            if "매출액" not in out and (aid == "ifrs-full_Revenue" or nm in ("매출액", "수익(매출액)", "매출")):
                out["매출액"] = num(r.get("thstrm_amount"))
            if "영업이익" not in out and (aid == "dart_OperatingIncomeLoss" or nm in ("영업이익", "영업이익(손실)")):
                out["영업이익"] = num(r.get("thstrm_amount"))
        if {"매출액", "영업이익"} <= set(out): break
    return out

def qkey(q): return int(q[2:]) * 4 + int(q[0])
def qname(k): return "%dQ%02d" % ((k - 1) % 4 + 1, (k - 1) // 4)

def main():
    check, probe = "--check" in sys.argv, "--probe" in sys.argv
    now = datetime.datetime.now(KST)
    stamp = now.strftime("%Y-%m-%d %H:%M")
    f = json.loads(FIN.read_text(encoding="utf-8"))
    qs, comp, corps = f["q"], f["companies"], f["meta"]["corps"]
    if not KEY:
        print("SKIPPED DART_KEY 없음 — ODM 손익 자동 확인 건너뜀")
        if not check and not probe:
            status(now, "partial", None, "%s KST: ODM 손익 자동 확인 대기 — 저장소에 OpenDART 키(DART_KEY)가 등록되면 매일 확인합니다. 지금 값은 %s까지 DART 확정치." % (stamp, qs[-1]))
        return
    codes = corp_codes(set(corps.values()))
    prelim = f["meta"].get("provenance", {}).get("preliminary", {}) or {}
    last = qkey(qs[-1])
    targets = [qname(k) for k in range(last - 1, last + 3)]   # 저장된 마지막 2개 분기 대조 + 다음 2개 분기
    cache = {}
    def report(name, year, n):
        key = (name, year, n)
        if key not in cache:
            rows = accounts(codes[corps[name]], str(year), REPRT[n])
            cache[key] = None if rows is None else pick(rows)
            if probe: print("~", name, year, REPRT[n], cache[key])
        return cache[key]
    got = {}
    for name in corps:
        for q in targets:
            n, year = int(q[0]), 2000 + int(q[2:])
            r = report(name, year, n)
            if not r or None in (r.get("매출액"), r.get("영업이익")): continue
            if n == 4:   # 연간 − 1~3분기(저장값, 없으면 DART)
                parts = []
                for p in (1, 2, 3):
                    pq = "%dQ%02d" % (p, year % 100)
                    if pq in qs and all(comp[name][k][qs.index(pq)] is not None for k in r): parts.append({k: comp[name][k][qs.index(pq)] for k in r})
                    else: parts.append(report(name, year, p))
                if any(not p or None in p.values() for p in parts): continue
                r = {k: r[k] - sum(p[k] for p in parts) for k in r}
            got.setdefault(name, {})[q] = r
    if probe: print(json.dumps(got, ensure_ascii=False, indent=1)); return
    bad, fills = [], []
    for name, tab in got.items():
        for q, row in tab.items():
            if q not in qs: continue
            i = qs.index(q)
            for k, v in row.items():
                old = comp[name][k][i]
                if old is None or (prelim.get(q) or {}).get(name) is not None:
                    if old is None or abs(old - v) > 1e-9: fills.append((name, q, k, v))
                elif abs(old - v) > TOL: bad.append("%s %s %s 저장 %.2f vs DART %.2f" % (name, q, k, old, v))
    print("대조 분기:", [q for q in targets if q in qs], "불일치", len(bad), "채움", len(fills))
    if bad:
        for b in bad: print("  ", b)
        if not check: status(now, "error", None, "%s KST: DART 별도 손익이 저장값과 어긋나 아무것도 바꾸지 않음: %s" % (stamp, "; ".join(bad[:3])))
        raise SystemExit(1)
    new = []
    for k in range(last + 1, last + 3):
        q = qname(k)
        if all(q in got.get(n, {}) for n in corps): new.append(q)
        else: break
    for x in fills: print("  채움 %s %s %s → %.2f" % x)
    for q in new: print("  새 분기", q, {n: got[n][q] for n in corps})
    if not fills and not new:
        print("NO_CHANGE 최신 %s, 저장값과 DART 일치" % qs[-1])
        if not check: status(now, "no_change", None, "%s KST: OpenDART 별도 손익으로 %s 대조 — 일치. 새 분기 없음." % (stamp, ", ".join(q for q in targets if q in qs)))
        return
    if check: print("CHECK_ONLY"); return
    for name, q, k, v in fills:
        comp[name][k][qs.index(q)] = v
        if (prelim.get(q) or {}).get(name) is not None: prelim[q].pop(name, None)
    for q in new:
        qs.append(q)
        for n in comp:
            for k in comp[n]: comp[n][k].append(got.get(n, {}).get(q, {}).get(k))
    f["meta"].setdefault("provenance", {}).setdefault("opendart", {})[now.strftime("%Y-%m-%d")] = {
        "source": "OpenDART fnlttSinglAcntAll fs_div=OFS (분기보고서 3개월 / 사업보고서 연간−1~3분기)", "filled": ["%s %s %s" % x[:3] for x in fills], "added": new}
    f["meta"]["checkedAt"] = now.isoformat(timespec="seconds")
    FIN.write_text(json.dumps(f, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    lq = qs[-1]
    msg = "%s KST: OpenDART 별도 손익 반영 — %s. " % (stamp, ", ".join(new) if new else "빈칸·잠정치를 확정치로")
    msg += ", ".join("%s %s 매출 %.0f억·영업이익 %.0f억" % (n, lq, comp[n]["매출액"][-1] or 0, comp[n]["영업이익"][-1] or 0) for n in corps)
    status(now, "updated", "%s · ODM 3사 OFS 확정" % lq, msg)
    print("UPDATED", lq)

def status(now, st, latest, msg):
    s = json.loads(STATUS.read_text(encoding="utf-8"))
    t = s["datasets"]["financials"]
    t.update({"checkedAt": now.isoformat(timespec="seconds"), "status": st, "message": msg})
    if latest: t["latest"] = latest
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()

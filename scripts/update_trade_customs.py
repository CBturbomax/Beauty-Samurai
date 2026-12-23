"""관세청 수출입무역통계(tradedata.go.kr)에서 화장품(HS 3304) 새 달을 받아 data/trade.json 을 갱신한다.

GitHub Actions(.github/workflows/daily-update.yml)가 매일 돌린다. 표준 라이브러리만 쓴다. 키가 필요 없다.
- 2026-11부터의 관세청 원장 구간만 다룬다. 그 앞(삼성 잠정·옛 원장) 값은 건드리지 않는다.
- 새 달: 전국 수출입·HS10/HS6·카테고리, 국가별 수출입·카테고리, 권역·품목군 합(아프리카·기타는 전국−나머지).
- 직전 달들은 관세청 정정치로 다시 맞춘다(1천 달러 넘게 바뀐 값만).
- 국가 자료가 덜 나온 달(나라 수가 적음)은 넣지 않는다. 없는 값을 지어 넣지 않는다.
사용: python3 scripts/update_trade_customs.py [--check] [--probe]
  --check 파일을 쓰지 않고 바뀔 내용만 출력 · --probe 응답 모양만 출력
"""
import datetime, json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

BASE = "https://tradedata.go.kr/cts/hmpg/"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
KST = datetime.timezone(datetime.timedelta(hours=9))
TRADE = Path("data/trade.json")
STATUS = Path("data/update-status.json")
BASIS_START = "202611"          # 이 달부터 trade.json 은 관세청 원장
MIN_COUNTRIES = 150             # 국가 자료가 이만큼은 있어야 그 달을 넣는다(평소 170개 안팎)
HS10 = ["3304101000", "3304109000", "3304201000", "3304209000", "3304301000", "3304309000", "3304911000",
        "3304912000", "3304919000", "3304991000", "3304992000", "3304993000", "3304999000"]
SKIN = ["3304991000"]                                   # 기초
MAKEUP = ["330410", "330420", "3304992000"]             # 색조
TOL = 3.0   # 천 달러. 사이트는 천 달러 정수라 소수 둘째 자리 저장값과 반올림 차이(±2)가 난다 — 그건 수정이 아니다.

def post(path, params):
    data = urllib.parse.urlencode(params).encode()
    err = None
    for i in range(4):
        try:
            req = urllib.request.Request(BASE + path, data=data, headers={
                "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                "X-Requested-With": "XMLHttpRequest", "Referer": "https://tradedata.go.kr/cts/index.do"})
            j = json.loads(urllib.request.urlopen(req, timeout=90).read().decode("utf-8"))
            if "items" not in j or j.get("searchresult", "OK") != "OK":
                raise RuntimeError("응답 이상: %r" % list(j)[:5])
            return [x for x in j["items"] if re.fullmatch(r"\d{4}\.\d{2}", str(x.get("priodTitle") or "").strip())]
        except Exception as e:
            err = e; time.sleep(5 * (i + 1))
    raise RuntimeError("tradedata %s 실패: %s" % (path, err))

def amount(s):
    s = str(s if s is not None else "").replace(",", "").strip()
    return float(s) if s else 0.0

def ym(t): return t.strip().replace(".", "")

def query(kind, hs, fr, to):
    c = "HS%d_SGN" % len(hs)
    return post("retrieveTrade.do", {"priodKind": "MON", "priodFr": fr, "priodTo": to, "statsBase": "acptDd",
                "showPagingLine": "5000", "sortColumn": "", "sortOrder": "", "tradeKind": kind, "ttwgTpcd": "1000",
                "hsSgnGrpCol": c, "hsSgnWhrCol": c, "hsSgn": hs})

SCALE = None
def k(v):  # 응답 금액 → 천 USD (응답이 달러면 ÷1000, 천 달러면 그대로)
    return round(v / SCALE, 3)

def national(hs, fr, to):  # {월: (수출, 수입)}
    return {ym(r["priodTitle"]): (k(amount(r.get("expUsdAmt"))), k(amount(r.get("impUsdAmt"))))
            for r in query("ETS_MNK_1020000A", hs, fr, to)}

def cty_key(r):
    for f in ("cntyCd", "cntyCode", "natCd", "cntyIsoCd"):
        v = str(r.get(f) or "").strip()
        if re.fullmatch(r"[A-Z]{2}", v): return v
    return str(r.get("cntyNm") or "").strip()

def by_country(hs, fr, to):  # {월: {국가: (수출, 수입)}}
    out = {}
    for r in query("ETS_MNK_1020000E", hs, fr, to):
        key = cty_key(r)
        if not key or key in ("총계", "합계", "전체"): continue
        out.setdefault(ym(r["priodTitle"]), {})[key] = (k(amount(r.get("expUsdAmt"))), k(amount(r.get("impUsdAmt"))))
    return out

def add_m(m, n):
    y, mo = int(m[:4]), int(m[4:]); t = y * 12 + mo - 1 + n
    return "%04d%02d" % (t // 12, t % 12 + 1)

def probe(fr, to):
    for kind, hs in (("ETS_MNK_1020000A", "3304"), ("ETS_MNK_1020000E", "3304")):
        rows = query(kind, hs, fr, to)
        print("==", kind, hs, "행", len(rows), "열", sorted(rows[0]) if rows else None)
        for r in rows[:3]: print("  ", json.dumps(r, ensure_ascii=False)[:600])

def main():
    global SCALE
    check, only_probe = "--check" in sys.argv, "--probe" in sys.argv
    now = datetime.datetime.now(KST)
    d = json.loads(TRADE.read_text(encoding="utf-8"))
    months = d["meta"]["months"]
    last_closed = add_m(now.strftime("%Y%m"), -1)
    fr = max(BASIS_START, add_m(d["meta"]["latest"], -2))
    to = last_closed
    if only_probe:
        probe(fr, to); return
    if fr > to:
        print("NO_CHANGE 조회할 달 없음")
        if not check: status(now, "no_change", None, "%s KST: 조회할 새 달 없음." % now.strftime("%Y-%m-%d %H:%M"))
        return

    # 단위 판정: 이미 넣은 원장 달(2026-11)의 전국 수출과 맞춰 본다.
    raw = {ym(r["priodTitle"]): amount(r.get("expUsdAmt")) for r in query("ETS_MNK_1020000A", "3304", BASIS_START, BASIS_START)}
    ref = d["national"]["exp"][months.index(BASIS_START)]
    v = raw.get(BASIS_START)
    if not v or not ref: raise RuntimeError("단위 판정 실패: 원장 %s 값 없음" % BASIS_START)
    SCALE = 1000.0 if v / ref > 100 else 1.0
    if abs(v / SCALE - ref) / ref > 0.02:
        raise RuntimeError("단위·기준 불일치: 관세청 %s 전국 %.0f vs 저장 %.0f 천 USD" % (BASIS_START, v / SCALE, ref))
    print("단위:", "달러→천 달러 ÷1000" if SCALE == 1000 else "천 달러 그대로")

    tot = national("3304", fr, to)
    hs10 = {h: national(h, fr, to) for h in HS10}
    cty = by_country("3304", fr, to)
    cskin = [by_country(h, fr, to) for h in SKIN]
    cmake = [by_country(h, fr, to) for h in MAKEUP]

    ready = [m for m in sorted(tot) if fr <= m <= to and len(cty.get(m, {})) >= MIN_COUNTRIES]
    skipped = [m for m in sorted(tot) if m not in ready]
    if skipped: print("국가 자료 덜 나와 보류:", skipped, {m: len(cty.get(m, {})) for m in skipped})
    if not ready:
        print("NO_CHANGE 새 자료 없음 (조회 %s~%s)" % (fr, to))
        if not check: status(now, "no_change", None, "%s KST: 새 달·정정 없음." % now.strftime("%Y-%m-%d %H:%M"))
        return
    if any(m not in months and m != add_m(months[-1], 1) and m > months[-1] for m in ready):
        # 달이 건너뛰면 중간 달이 비지 않게 앞 달부터 차례로만 붙인다
        ready = [m for m in ready if m in months or m <= add_m(months[-1], len([x for x in ready if x > months[-1]]))]

    # 국가 대응표
    by_code = {c["code"]: c for c in d["countries"]}
    by_ko = {c["ko"]: c for c in d["countries"]}
    def tracker(key): return by_code.get(key) or by_ko.get(key)

    N = len(months)
    def series_lists():
        for v in d["national"]["cat"].values(): yield v
        for v in d["national"]["hs"].values(): yield v
        yield d["national"]["exp"]; yield d["national"]["imp"]
        for c in d["countries"]:
            yield c["exp"]; yield c["imp"]
            for v in c["cat"].values(): yield v
        for v in d["regional"]["exp"].values(): yield v
        for v in d["grouped"]["exp"].values(): yield v

    changes, added = [], []
    def setv(arr, i, val, label):
        old = arr[i]
        if old is None or abs(old - val) > TOL:
            changes.append("%s %s %s→%s" % (months[i], label, old, val)); arr[i] = val

    for m in ready:
        if m not in months:
            if m != add_m(months[-1], 1): continue
            months.append(m)
            for arr in series_lists():
                if len(arr) == N: arr.append(None)
            N = len(months); added.append(m)
        i = months.index(m)
        if m < BASIS_START: continue
        e, im = tot[m]
        setv(d["national"]["exp"], i, e, "전국 수출"); setv(d["national"]["imp"], i, im, "전국 수입")
        h10 = {h: hs10[h].get(m, (0.0, 0.0))[0] for h in HS10}
        if abs(sum(h10.values()) - e) > 5:
            raise RuntimeError("%s HS10 합 %.0f ≠ 전국 %.0f" % (m, sum(h10.values()), e))
        for h, val in h10.items(): setv(d["national"]["hs"][h], i, val, h)
        for h6 in [h for h in d["national"]["hs"] if len(h) == 6]:
            setv(d["national"]["hs"][h6], i, round(sum(v for h, v in h10.items() if h.startswith(h6)), 3), h6)
        skin = h10["3304991000"]
        makeup = round(h10["3304101000"] + h10["3304109000"] + h10["3304201000"] + h10["3304209000"] + h10["3304992000"], 3)
        setv(d["national"]["cat"]["기초"], i, skin, "기초"); setv(d["national"]["cat"]["색조"], i, makeup, "색조")
        setv(d["national"]["cat"]["기타"], i, round(e - skin - makeup, 3), "기타")

        unknown, seen = [], set()
        for key, (ce, ci) in cty[m].items():
            c = tracker(key)
            if not c:
                if ce or ci: unknown.append("%s %.0f" % (key, ce))
                continue
            seen.add(c["code"])
            setv(c["exp"], i, ce, c["code"] + " 수출"); setv(c["imp"], i, ci, c["code"] + " 수입")
            s = round(sum(x.get(m, {}).get(key, (0, 0))[0] for x in cskin), 3)
            mk = round(sum(x.get(m, {}).get(key, (0, 0))[0] for x in cmake), 3)
            setv(c["cat"]["기초"], i, s, c["code"] + " 기초"); setv(c["cat"]["색조"], i, mk, c["code"] + " 색조")
            setv(c["cat"]["기타"], i, round(max(ce - s - mk, 0), 3), c["code"] + " 기타")
        for c in d["countries"]:   # 원장에 행이 없는 나라 = 그 달 0
            if c["code"] not in seen:
                for arr, lab in [(c["exp"], "수출"), (c["imp"], "수입")] + [(v, kk) for kk, v in c["cat"].items()]:
                    setv(arr, i, 0.0, c["code"] + " " + lab)
        if unknown: print(m, "트래커에 없는 나라(권역 잔차에 들어감):", ", ".join(unknown[:20]))

        reg = {r: 0.0 for r in d["meta"]["regions"]}; grp = {g: 0.0 for g in d["meta"]["g2"]}
        for c in d["countries"]:
            reg[c["region"]] = reg.get(c["region"], 0) + c["exp"][i]; grp[c["g2"]] = grp.get(c["g2"], 0) + c["exp"][i]
        for r in d["meta"]["regions"]:
            if r != "아프리카": setv(d["regional"]["exp"][r], i, round(reg[r], 3), "권역 " + r)
        setv(d["regional"]["exp"]["아프리카"], i, round(e - sum(round(reg[r], 3) for r in d["meta"]["regions"] if r != "아프리카"), 3), "권역 아프리카")
        for g in d["meta"]["g2"]:
            if g != "기타": setv(d["grouped"]["exp"][g], i, round(grp[g], 3), "품목군 " + g)
        setv(d["grouped"]["exp"]["기타"], i, round(e - sum(round(grp[g], 3) for g in d["meta"]["g2"] if g != "기타"), 3), "품목군 기타")

    d["meta"]["latest"] = months[-1]
    print("반영 달:", ready, "새 달:", added, "바뀐 값:", len(changes))
    for x in changes[:80]: print("  ", x)
    if len(changes) > 80: print("   … 외", len(changes) - 80)
    if check or not changes:
        print("NO_CHANGE" if not changes else "CHECK_ONLY")
        if not check: status(now, "no_change", None, "%s KST: 관세청 HS3304 원장 %s 조회. 새 달·정정 없음." % (now.strftime("%Y-%m-%d %H:%M"), ", ".join(ready)))   # 안 적으면 화면에 '확인 지연'이 뜬다
        return
    if added:
        d["meta"]["source"] = re.sub(r"\(2026\.10 수입·HS 상세, 2026\.\d+ 전체\)|\(2026\.10 수입·HS 상세, 20\d\d\.\d\d 전체\)",
                                     "(2026.10 수입·HS 상세, %s.%s 전체)" % (months[-1][:4], months[-1][4:]), d["meta"]["source"])
    d["provenance"]["customsDaily"] = {
        "source": "관세청 수출입무역통계 tradedata.go.kr (수리일 기준, 품목·국가별) · GitHub Actions 자동 갱신",
        "checkedAt": now.isoformat(timespec="seconds"), "months": [m for m in ready if m >= BASIS_START],
        "regionalMapping": "트래커 국가 region/g2 분류로 합산, 아프리카 = 전국 − 나머지 7권역, 품목군 기타 = 전국 − 5개 그룹",
        "categories": "기초 = 3304991000, 색조 = 330410 + 330420 + 3304992000, 기타 = 3304 − 기초 − 색조"}
    TRADE.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    msg = "%s KST: 관세청 HS3304 원장 %s 조회." % (now.strftime("%Y-%m-%d %H:%M"), ", ".join(ready))
    msg += (" 새 달 %s 반영." % ", ".join(added)) if added else " 정정치 %d건 반영." % len(changes)
    print("UPDATED", months[-1])
    status(now, "updated", "%s · 관세청 HS3304 원장" % months[-1][:4] + "-" + months[-1][4:], msg)

def status(now, st, latest, msg):
    s = json.loads(STATUS.read_text(encoding="utf-8"))
    t = s["datasets"]["trade"]
    t.update({"checkedAt": now.isoformat(timespec="seconds"), "status": st, "message": msg})
    if latest: t["latest"] = latest
    STATUS.write_text(json.dumps(s, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()

"""매달 1일에 나오는 지난달 화장품(HS 3304) 잠정 수출을 data/trade-flash.json 에 넣는다.

GitHub Actions(.github/workflows/trade-flash.yml)가 돌린다. 표준 라이브러리만 쓴다.
- 읽는 곳: 한국투자증권 김명주 공개 채널(로그인 없이 보이는 t.me/s 미리보기)의 '1~30일 화장품 수출 데이터(잠정치)' 글.
- 전체는 글에 적힌 금액, 나라는 전년 같은 달 관세청 금액 × 글의 YoY. 전월 금액 × MoM 과 2% 안에서 맞고, 글의 비중과도 맞을 때만 넣는다.
- 관세청 원장(12일쯤, update_trade_customs.py)에 그 달이 들어오면 여기서 지운다. 화면도 원장을 먼저 쓴다.
사용: python3 scripts/update_trade_flash.py [--check] [--file 글.txt]
"""
import datetime, html, json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

CHANNEL, QUERY = "kmj_retailcosmetics", "화장품 수출 데이터(잠정치)"
OUT = Path("data/trade-flash.json")
KST = datetime.timezone(datetime.timedelta(hours=9))
CODE = {"중국": "CN", "미국": "US", "일본": "JP", "베트남": "VN", "홍콩": "HK", "태국": "TH", "러시아": "RU", "폴란드": "PL"}

def add_m(m, k):
    n = int(m[:4]) * 12 + int(m[4:]) - 1 + k
    return f"{n // 12}{n % 12 + 1:02d}"

def posts():
    url = f"https://t.me/s/{CHANNEL}?" + urllib.parse.urlencode({"q": QUERY}); err = None
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/124 Safari/537.36"})
            t = urllib.request.urlopen(req, timeout=40).read().decode("utf-8"); break
        except Exception as e: err = e; time.sleep(5 * (i + 1))
    else: raise SystemExit(f"채널 못 읽음: {err}")
    L = re.findall(r'js-message_text"[^>]*>(.*?)</div>', t, re.S)
    return [html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"<br\s*/?>", "\n", x))).replace("\xa0", " ") for x in L]

def parse(t):
    """→ (달, 전체 천 달러, {나라: (YoY, MoM, 비중)}, 전체 YoY, 전체 MoM). 월 전체 글이 아니면 None."""
    h = re.search(r"(\d\d)년 (\d{1,2})월 1~(2[89]|3[01])일 화장품 수출 데이터\(잠정치\)", t)
    if not h: return None
    a = re.search(r"전체: (?:(\d+)억 ?)?([\d,]+)만달러\(([+-][\d.]+)% MoM\)", t)
    b = re.search(r"전체: [^\n]*만달러\(([+-][\d.]+)% YoY\)", t)
    rows = re.findall(r"\(조업일수 미고려\) ([^\n]+)", t); sh = re.search(r"국가별 비중\(%\)\s*\n- ([^\n]+)", t)
    if not a or not b or len(rows) < 2 or not sh: return None
    pick = lambda s: {k: float(v) for k, v in re.findall(r"([가-힣]+) ([+-]?[\d.]+)%", s)}
    mm, yy, share = pick(rows[0]), pick(rows[1]), pick(sh[1])
    total = (int(a[1] or 0) * 10000 + int(a[2].replace(",", ""))) * 10      # 만 달러 → 천 달러
    return f"20{h[1]}{int(h[2]):02d}", total, {k: (yy[k], mm[k], share[k]) for k in CODE if k in yy and k in mm and k in share}, float(b[1]), float(a[3])

def ledger():
    """관세청 원장만 이은 금액: 전체, 나라별 {달: 천 달러}"""
    read = lambda n: json.loads(Path(f"data/{n}.json").read_text(encoding="utf-8"))
    t, y, c = read("trade"), read("trade-yoy-customs"), read("trade-customs-countries"); ms = t["meta"]["months"]; base = y["basisStart"]
    live = lambda arr: {m: v for m, v in zip(ms, arr) if m >= base and v is not None}
    tot = dict(zip(y["months"], y["regional"]["전체"])) | live(t["national"]["exp"])
    by = {q["code"]: q["exp"] for q in t["countries"]}
    return ms, tot, {k: dict(zip(c["months"], c["countries"][k])) | live(by[k]) for k in CODE.values()}

def main():
    now = datetime.datetime.now(KST); check = "--check" in sys.argv
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"source": "한국투자증권 김명주 공개 채널, 1~말일 HS 3304 잠정치", "unit": "천 달러", "months": {}}
    ms, tot, cty = ledger(); want = add_m(ms[-1], 1); new = {m: v for m, v in old["months"].items() if m > ms[-1]}
    texts = [Path(sys.argv[sys.argv.index("--file") + 1]).read_text(encoding="utf-8")] if "--file" in sys.argv else posts()
    got = [p for p in map(parse, texts) if p]; print("월 전체 글", [p[0] for p in got])
    for m, total, rows, yy, mm in got:
        if m != want or m in new or m >= now.strftime("%Y%m"): continue
        ly, lm = add_m(m, -12), add_m(m, -1)
        for ref, g, name in ((tot.get(ly), yy, "YoY"), (tot.get(lm), mm, "MoM")):
            if ref and abs(total / (ref * (1 + g / 100)) - 1) > .02: raise SystemExit(f"{m} 전체 금액이 {name}와 안 맞음")
        out = {}
        for k, (y, mo, s) in rows.items():
            c = CODE[k]; a, b = cty[c].get(ly), cty[c].get(lm)
            if not a or not b: continue
            v, w = a * (1 + y / 100), b * (1 + mo / 100)
            if abs(v / w - 1) > .02 or abs(v / total * 100 - s) > .15: print(f"::warning::{m} {k} 안 맞아 뺌: {v:,.0f} / {w:,.0f} / 비중 {s}%"); continue
            out[c] = round(v)
        new[m] = {"total": total, "countries": out, "checkedAt": now.isoformat(timespec="seconds")}
        print("새 잠정치", m, f"{total:,}", out)
    if new == old["months"]: print("바뀐 것 없음"); return
    if not check: OUT.write_text(json.dumps({**old, "months": new}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("UPDATED")

if __name__ == "__main__": main()

"""Røyktest av den publiserte appen: åpner alle faner med en eksempelportefølje og samler JavaScript-feil."""
import json, re, sys
from playwright.sync_api import sync_playwright

URL = "https://akara86.github.io/aksjeradar/"
# Oppdiktet eksempelportefølje med runde tall – aldri ekte beholdning. Datoene følger dagens dato,
# slik at innskuddene alltid ligger inne i 1M-grafen og testen dekker avkastning uten innskudd.
import datetime as _dt
_day = lambda n: (_dt.date.today() - _dt.timedelta(days=n)).isoformat()
PF = {"funds": [{"id": "klp_global", "value": 200000, "date": _day(35), "cost": 180000},
                {"id": "storebrand_solutions", "value": 150000, "date": _day(35), "cost": 130000},
                {"id": "gambak", "value": 100000, "date": _day(35), "cost": 80000},
                {"id": "klp_em", "value": 50000, "date": _day(35), "cost": 52000},
                {"id": "dnb_teknologi", "value": 50000, "date": _day(35), "cost": 48000}],
      "deposits": [{"id": "klp_global", "date": _day(18), "amount": 20000}, {"id": "klp_em", "date": _day(18), "amount": 10000},
                   {"id": "klp_global", "date": _day(4), "amount": 20000}],
      "basis": {"date": _day(35), "invested": 490000}}
# Snubletråd: repoet er offentlig, så porteføljen her skal være oppdiktet. Ekte beløp er sjelden hele tusen – stopp heller enn å lagre dem.
assert all(x % 1000 == 0 for x in [h[k] for h in PF["funds"] for k in ("value", "cost")] + [d["amount"] for d in PF["deposits"]] + [PF["basis"]["invested"]]), \
    "Eksempelporteføljen i tools/smoke.py skal bare ha oppdiktede, runde tall – aldri ekte beholdning."


def fasit(funds, rng, now_value, now_point):
    """Uavhengig etterregning av verdigrafen: verdi dag for dag, innskudd og tidsvektet avkastning (innskudd holdt utenfor)."""
    F = {f["id"]: f["history"] for f in funds}
    days = sorted(set().union(*[set(F[h["id"]]["dates"]) for h in PF["funds"]]))
    frm = (_dt.date.fromisoformat(days[-1]) - _dt.timedelta(days={"1U": 7, "1M": 31, "3M": 92, "6M": 183, "1Å": 366, "2Å": 740}[rng])).isoformat()
    days = days[max(0, next((k for k, x in enumerate(days) if x > frm), len(days) - 1) - 1):]

    def growth(fid, start, d, back=False):
        ds, nok = F[fid]["dates"], F[fid]["nok"]
        i = next((k for k, x in enumerate(ds) if x >= start), len(ds) - 1)
        j = max((k for k, x in enumerate(ds) if x <= d), default=-1)
        if j < 0:
            return nok[0] / nok[i] if back else 1.0
        return 1.0 if (j < i and not back) else nok[j] / nok[i]

    vals, flows = [], []
    for k, d in enumerate(days):
        v = sum(h["value"] * growth(h["id"], h["date"], d, True) for h in PF["funds"])
        v += sum(dp["amount"] * growth(dp["id"], dp["date"], d) for dp in PF["deposits"] if dp["date"] <= d)
        vals.append(v)
        flows.append(sum(dp["amount"] for dp in PF["deposits"] if k > 0 and days[k - 1] < dp["date"] <= d))
    twr = 1.0
    for k in range(1, len(vals)):
        twr *= (vals[k] - flows[k]) / vals[k - 1]
    dep, last = sum(flows), vals[-1]
    if now_point:      # «nå»-punktet: appens intradag-estimat, med innskudd som er datert etter siste dagskurs
        late = sum(dp["amount"] for dp in PF["deposits"] if dp["date"] > days[-1])
        twr *= (now_value - late) / last
        dep, last = dep + late, now_value
    return {"start": days[0], "start_verdi": round(vals[0]), "innskudd": round(dep), "kroner": round(last - vals[0] - dep), "prosent": round((twr - 1) * 100, 2)}


def tall(txt):
    return float(re.sub(r"[^0-9,\-]", "", txt.replace("−", "-")).replace(",", "."))


out = {"errors": [], "console": [], "tabs": {}}
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 390, "height": 844})
    pg.on("pageerror", lambda e: out["errors"].append(str(e)))
    pg.on("console", lambda m: out["console"].append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    pg.goto(URL, wait_until="networkidle")
    pg.evaluate(f"localStorage.setItem('ar.portfolio.v1', JSON.stringify({json.dumps(PF)}))")
    for tab in ["idag", "verdi", "marked", "utsikter", "utvalgt", "fond", "mer"]:
        pg.evaluate(f"localStorage.setItem('ar.tab','{tab}')")
        pg.reload(wait_until="networkidle"); pg.wait_for_timeout(1500)
        out["tabs"][tab] = pg.inner_text("body")[:1500]
        pg.screenshot(path=f"smoke_{tab}.png")
    for vm in ["oversikt", "fordeling", "fremtid", "risiko", "vekting"]:
        pg.evaluate("localStorage.setItem('ar.tab','verdi')"); pg.evaluate(f"localStorage.setItem('ar.vmode','{vm}')")
        pg.reload(wait_until="networkidle"); pg.wait_for_timeout(1200)
        out["tabs"]["verdi_" + vm] = pg.inner_text("body")[:2500]
    try:      # Verdigrafen med innskudd: avkastningen skal være uten innskuddene, i begge visninger og alle perioder
        pg.evaluate("localStorage.setItem('ar.tab','verdi')"); pg.evaluate("localStorage.setItem('ar.vmode','oversikt')")
        pg.reload(wait_until="networkidle"); pg.wait_for_timeout(1200)
        out["verdi_graf"] = {"innskudd_i_test": sum(d["amount"] for d in PF["deposits"])}
        funds = pg.request.get(URL + "funds.json").json()["funds"]["funds"]
        for rng in ["1U", "1M", "3M", "6M", "1Å", "2Å"]:
            pg.click(f'[data-fchart="verdi"] [data-frange="{rng}"]'); pg.wait_for_timeout(300)
            topp, ruter = pg.inner_text('[data-fchart="verdi"] .xh-label'), pg.inner_text('[data-fchart="verdi"] .levels')
            # Grafens egne tall …
            m = re.search(r"([+\-−][0-9\s\u00a0\u202f]+)kr\s*\(([+\-−][0-9,]+)\s*%\)", topp)
            dm = re.search(r"innskudd ([0-9\s\u00a0\u202f]+)kr", topp)
            app = {"kroner": tall(m.group(1)), "prosent": tall(m.group(2)), "innskudd": tall(dm.group(1)) if dm else 0}
            now_value = tall(re.search(r"NÅ\s*([0-9\s\u00a0\u202f]+)kr", ruter, re.I).group(1))
            # … mot en uavhengig etterregning fra de publiserte kursene
            f = fasit(funds, rng, now_value, "intradag" in ruter)
            ok = abs(app["kroner"] - f["kroner"]) <= 3 and abs(app["prosent"] - f["prosent"]) <= 0.06 and abs(app["innskudd"] - f["innskudd"]) <= 1
            out["verdi_graf"][rng] = {"topp": topp, "ruter": ruter, "app": app, "fasit": f, "stemmer": ok}
            if not ok:
                out["errors"].append(f"verdigraf {rng}: appen viser {app}, etterregningen gir {f}")
        pg.click('[data-fchart="verdi"] [data-frange="1M"]'); pg.wait_for_timeout(300)
        pg.locator('[data-fchart="verdi"]').screenshot(path="smoke_verdigraf_kr.png")
        pg.click('[data-vkind="pct"]'); pg.wait_for_timeout(300)
        out["verdi_graf"]["1M_prosent"] = pg.inner_text('[data-fchart="verdi"] .xh-label')
        pg.locator('[data-fchart="verdi"]').screenshot(path="smoke_verdigraf_pst.png")
        pg.click('[data-vkind="kr"]'); pg.wait_for_timeout(200)
    except Exception as e:  # noqa: BLE001
        out["errors"].append("verdigraf: " + str(e)[:300])
    for um in ["markeder", "sektorer", "fond", "om"]:      # Markedsutsikter: alle fire visningene, med hele teksten til kontroll mot kildene
        pg.evaluate("localStorage.setItem('ar.tab','utsikter')"); pg.evaluate(f"localStorage.setItem('ar.umode','{um}')")
        pg.reload(wait_until="networkidle"); pg.wait_for_timeout(1200)
        out["tabs"]["utsikter_" + um] = pg.inner_text("#view")[:12000]
        pg.screenshot(path=f"smoke_utsikter_{um}.png", full_page=True)
    try:
        pg.evaluate("localStorage.setItem('ar.umode','markeder')"); pg.reload(wait_until="networkidle"); pg.wait_for_timeout(1000)
        pg.click('[data-olinfo="spx"]'); pg.wait_for_timeout(700)
        out["tabs"]["utsikter_ark_spx"] = pg.inner_text("#sheet")[:6000]
        pg.screenshot(path="smoke_utsikter_ark.png")
        out["nav"] = pg.eval_on_selector_all("#tabs button", "els => els.map(e => [e.textContent.trim(), Math.round(e.getBoundingClientRect().width)])")
    except Exception as e:  # noqa: BLE001
        out["errors"].append("utsikter-ark: " + str(e)[:300])
    for name in ["sw.js", "app.js", "funds.json", "funds_now.json"]:
        r = pg.request.get(URL + name)
        out[name] = {"status": r.status, "len": len(r.body())}
    b.close()
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False, indent=1)
print(json.dumps({"errors": out["errors"], "console": out["console"][:10]}, ensure_ascii=False))

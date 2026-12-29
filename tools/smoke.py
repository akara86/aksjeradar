"""Røyktest av den publiserte appen: åpner alle faner med en eksempelportefølje og samler JavaScript-feil."""
import json, sys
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
                   {"id": "klp_global", "date": _day(8), "amount": 20000}],
      "basis": {"date": _day(35), "invested": 490000}}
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
        for rng in ["1U", "1M", "3M", "1Å"]:
            pg.click(f'[data-fchart="verdi"] [data-frange="{rng}"]'); pg.wait_for_timeout(300)
            out["verdi_graf"][rng] = {"topp": pg.inner_text('[data-fchart="verdi"] .xh-label'), "ruter": pg.inner_text('[data-fchart="verdi"] .levels')}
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

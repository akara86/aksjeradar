"""Kontroll: hvilke indeks-tickere finnes hos Yahoo, og hva er nivåene (til fanen Markedsutsikter)?"""
import json, sys
import pandas as pd
import yfinance as yf

T = ["1306.T", "^GSPC", "^STOXX", "^STOXX50E", "^N225", "^TPX", "^TOPX", "^NSEI", "^BSESN", "OSEBX.OL", "OSEAX.OL", "^OSEAX",
     "IEMG", "EEM", "EWJ", "URTH", "ACWI", "EURNOK=X", "USDNOK=X", "EURUSD=X", "^MXEF", "^MSCIEF", "BZ=F"]
REF = ["2025-12-30", "2025-12-31", "2026-11-12", "2026-11-13", "2026-12-24", "2026-11-27", "2026-12-04", "2026-12-07", "2026-12-10", "2026-12-15", "2026-12-16", "2026-12-17"]
out = {}
for t in T:
    try:
        df = yf.download(t, period="2y", interval="1d", auto_adjust=True, progress=False)   # justert for utbytte, som i den daglige kjøringen
        if df is None or df.empty:
            out[t] = {"error": "tom"}; continue
        c = df["Close"]
        if isinstance(c, pd.DataFrame): c = c.iloc[:, 0]
        c = c.dropna(); c.index = pd.to_datetime(c.index).tz_localize(None).normalize()
        rec = {"n": int(len(c)), "last_date": c.index[-1].strftime("%Y-%m-%d"), "last": round(float(c.iloc[-1]), 4), "max_1y": round(float(c.tail(252).max()), 4),
               "max_1y_date": c.tail(252).idxmax().strftime("%Y-%m-%d")}
        for r in REF:
            s = c[c.index <= r]
            rec[r] = round(float(s.iloc[-1]), 4) if len(s) else None
        out[t] = rec
    except Exception as e:  # noqa: BLE001
        out[t] = {"error": str(e)[:200]}
json.dump(out, open(sys.argv[1], "w"), indent=1)
print(json.dumps(out)[:3000])

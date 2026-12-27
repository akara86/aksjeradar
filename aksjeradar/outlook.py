"""Markedsutsikter: analysehusenes kursmål og forventninger for neste år, koblet mot dagens indeksnivåer.

Selve forventningene (kursmål, vekting av regioner og sektorer, valuta- og oljeprognoser, kilder) er samlet
inn for hånd og ligger i config.yaml under `outlook`, datert i `outlook.checked`. Det som regnes ut her hver
morgen, er indeksnivået nå, utviklingen hittil i år og hvor langt det er opp til kursmålene.

Noen indekser (TOPIX, MSCI Emerging Markets) finnes ikke hos Yahoo. For dem flyttes et kjent nivå på en kjent
dato (`ref_level`, `ref_date`) med kursutviklingen i et børshandlet fond som følger samme marked (`proxy`).
Slike nivåer merkes `approx` og vises som «ca.» i appen.
"""
from __future__ import annotations

import logging
import statistics

import pandas as pd

log = logging.getLogger("aksjeradar.outlook")

PASS = ("region_index", "summary", "earnings", "views", "scenarios", "sector_houses", "sectors",
        "norway", "oil", "fx", "longterm", "track", "risks", "sources")


def outlook_tickers(oc: dict) -> list[str]:
    """Alle tickere som trengs for indeksnivåene (egne tickere og stedfortredere)."""
    out: set[str] = set()
    for ix in oc.get("indices") or []:
        if ix.get("ticker"):
            out.add(ix["ticker"])
        out.update(ix.get("proxy") or [])
    return sorted(out)


def _close(df) -> pd.Series | None:
    if df is None or len(df) == 0 or "Close" not in df:
        return None
    s = df["Close"].dropna()
    if not len(s):
        return None
    idx = pd.to_datetime(s.index)
    if getattr(idx, "tz", None) is not None:
        idx = idx.tz_localize(None)
    s = s.copy()
    s.index = idx.normalize()
    return s


def _at(s: pd.Series, day: str) -> float | None:
    """Siste sluttkurs på eller før datoen."""
    x = s[s.index <= pd.Timestamp(day)]
    return float(x.iloc[-1]) if len(x) else None


def _r(x, d=4):
    return None if x is None else round(float(x), d)


def _level(ix: dict, frames: dict, prev_end: str) -> dict:
    """Nivå nå, dato og utvikling hittil i år for én indeks."""
    s = _close(frames.get(ix["ticker"])) if ix.get("ticker") else None
    if s is not None:
        last = float(s.iloc[-1])
        base = _at(s, prev_end)
        return {"last": last, "last_date": s.index[-1].strftime("%Y-%m-%d"), "approx": False,
                "ytd": (last / base - 1) if base else None}
    if ix.get("ref_level") and ix.get("ref_date"):
        for p in ix.get("proxy") or []:
            ps = _close(frames.get(p))
            if ps is None:
                continue
            ref = _at(ps, ix["ref_date"])
            if not ref or ps.index[0] > pd.Timestamp(ix["ref_date"]):
                continue
            now = float(ps.iloc[-1])
            last = float(ix["ref_level"]) * now / ref
            if ix.get("prev_close"):
                ytd = last / float(ix["prev_close"]) - 1
            else:
                base = _at(ps, prev_end)
                ytd = (now / base - 1) if base else None
            return {"last": last, "last_date": ps.index[-1].strftime("%Y-%m-%d"), "approx": True, "proxy": p, "ytd": ytd}
    return {"last": None, "last_date": None, "approx": False, "ytd": None}


def run_outlook(oc: dict, frames: dict, demo: bool = False) -> dict:
    """Bygger «outlook»-delen av funds.json."""
    year = int(oc.get("year") or pd.Timestamp.today().year + 1)
    prev_end = f"{year - 2}-12-31"          # siste handelsdag før inneværende år → «hittil i år»
    indices, dates = [], []
    for ix in oc.get("indices") or []:
        rec = {k: ix[k] for k in ("id", "name", "short", "region", "primary", "note", "src", "funds", "as_of") if ix.get(k) is not None}
        tg = [dict(t) for t in (ix.get("targets") or []) if t.get("target")]
        vals = sorted(float(t["target"]) for t in tg)
        sv = ix.get("survey") or None
        lv = _level(ix, frames, prev_end)
        if demo and (vals or sv):            # demo: tilfeldige kurser → legg nivået et realistisk stykke under kursmålene
            med0 = float(sv["median"]) if sv else statistics.median(vals)
            lv = {"last": med0 * 0.89, "last_date": lv.get("last_date"), "approx": lv.get("approx", False), "ytd": lv.get("ytd")}
        last = lv["last"]
        rec.update(last=_r(last, 2), last_date=lv["last_date"], approx=bool(lv.get("approx")), ytd=_r(lv.get("ytd")))
        if lv.get("proxy"):
            rec["proxy"] = lv["proxy"]
        if lv["last_date"]:
            dates.append(lv["last_date"])
        if vals or sv:
            med = float(sv["median"]) if sv else statistics.median(vals)
            rec.update(n=int(sv["n"]) if sv else len(vals), median=_r(med, 2),
                       mean=None if sv else _r(sum(vals) / len(vals), 1),
                       low=None if sv else vals[0], high=vals[-1] if vals else None)
            if last:
                rec["up_median"] = _r(med / last - 1)
                rec["up_mean"] = None if sv else _r(sum(vals) / len(vals) / last - 1)
                rec["up_low"] = None if sv else _r(vals[0] / last - 1)
                rec["up_high"] = _r(vals[-1] / last - 1) if vals else None
                rec["n_below"] = None if sv else sum(1 for v in vals if v < last)
                for t in tg:
                    t["upside"] = _r(float(t["target"]) / last - 1)
        if sv:
            rec["survey"] = sv
        tg.sort(key=lambda t: -float(t["target"]))
        rec["targets"] = tg
        if last is None:
            log.warning("Markedsutsikter: fant ikke nivå for %s", ix.get("id"))
        indices.append(rec)
    out = {"year": year, "checked": oc.get("checked"), "as_of": max(dates) if dates else None, "indices": indices}
    for k in PASS:
        if oc.get(k) is not None:
            out[k] = oc[k]
    return out

/* Aksjeradar – fondsapp. Leser funds.json (daglig analyse, laget av run.py) og funds_now.json
   (estimat hvert kvarter i børstiden). Ingen rammeverk, ingen avhengigheter. */
(function () {
  "use strict";

  const $ = (sel, el) => (el || document).querySelector(sel);
  const PREVIEW = !!window.__PREVIEW__;

  const TABS = [["idag", "I dag"], ["verdi", "Verdi"], ["marked", "Marked"], ["utsikter", "Markedsutsikter"], ["utvalgt", "Utvalgt"], ["fond", "Fond"], ["mer", "Mer"]];
  const state = { data: null, tab: "idag", error: null };
  try { state.tab = localStorage.getItem("ar.tab") || state.tab; } catch (e) { /* lagring utilgjengelig – ignorer */ }
  if (!TABS.some(t => t[0] === state.tab)) state.tab = "idag";

  // ---------- formatering ----------
  const isNum = x => typeof x === "number" && isFinite(x);
  const nbsp = " ";
  function num(x, d) {
    if (!isNum(x)) return "–";
    return x.toLocaleString("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(x, signed, d) {
    if (!isNum(x)) return "–";
    const v = x * 100, s = num(v, d == null ? 1 : d);
    return (signed !== false && v > 0 ? "+" : "") + s + nbsp + "%";
  }
  const sc = x => (isNum(x) ? String(Math.round(x)) : "–");
  const scClass = x => (!isNum(x) ? "" : x >= 70 ? "hi" : x >= 50 ? "mid" : "lo");
  const sign = x => (!isNum(x) || x === 0 ? "" : x > 0 ? "pos" : "neg");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = v => (isNum(v) ? num(v, 0) + nbsp + "kr" : "–");
  const signed = v => (isNum(v) ? (v >= 0 ? "+" : "") + money(v) : "–");
  function fmtDate(iso) {
    if (!iso) return "";
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("nb-NO", { day: "numeric", month: "short" });
  }
  function fmtClock(iso) {
    if (!iso) return "–";
    const d = new Date(iso);
    return isNaN(d) ? "–" : d.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
  }
  function fmtUpdated(d) {
    if (!d) return "";
    const gen = d.generated_at ? new Date(d.generated_at) : null;
    const today = new Date().toISOString().slice(0, 10);
    const when = d.run_date === today ? "i dag" : fmtDate(d.run_date);
    const clock = gen ? " " + gen.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" }) : "";
    return `Oppdatert ${when}${clock} · ${fundsData().length} fond`;
  }
  const today = () => new Date().toISOString().slice(0, 10);

  // ---------- ikoner ----------
  const I = {
    radar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 19 6"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>',
    idag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    verdi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 15h2"/></svg>',
    fond: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    marked: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 4 8-9"/><path d="M15 7h5v5"/></svg>',
    utsikter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.5" cy="15.5" r="4"/><circle cx="17.5" cy="15.5" r="4"/><path d="M10.5 15.5h3M6 11.6 8 5h2.2l.8 3M18 11.6 16 5h-2.2l-.8 3"/></svg>',
    utvalgt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3z"/></svg>',
    mer: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  };

  // ---------- data ----------
  async function load(force) {
    const btn = $("#refresh");
    if (btn) btn.classList.add("spin");
    state.error = null;
    try {
      const r = await fetch("funds.json" + (force ? "?t=" + Date.now() : ""), { cache: force ? "reload" : "default" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      state.data = await r.json();
    } catch (e) {
      if (window.__DATA__) state.data = window.__DATA__;
      else state.error = e;
    }
    if (btn) btn.classList.remove("spin");
    if (force && fundsNow) loadFundsNow(true);
    render();
    if (pendingImport) openImport();
  }
  const fundsData = () => (state.data && state.data.funds && state.data.funds.funds) || [];
  const ownedFunds = () => fundsData().filter(f => f.owned).slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
  const goodFunds = () => fundsData().filter(f => f.level === "Gunstig" || f.level === "Svært gunstig");
  const fundJournal = () => (state.data && state.data.funds && state.data.funds.journal) || [];
  const fundActions = () => (state.data && state.data.funds && state.data.funds.actions) || {};
  const picksData = () => (state.data && state.data.funds && state.data.funds.picks) || { list: [] };
  const fundById = id => fundsData().find(f => f.id === id) || picksData().list.find(f => f.id === id);

  // Estimat nå (liten fil, skrives på serveren hvert 15. min i børstiden)
  let fundsNow = null, fundsNowLoading = false, fundsTimer = null;
  const needsNow = () => state.tab === "verdi" || state.tab === "idag";
  async function loadFundsNow(force) {
    if (fundsNowLoading) return;
    fundsNowLoading = true;
    try {
      const r = await fetch("funds_now.json" + (force ? "?t=" + Date.now() : ""), { cache: force ? "reload" : "default" });
      if (r.ok) fundsNow = await r.json();
      else if (!fundsNow) fundsNow = { funds: {} };
    } catch (e) { if (!fundsNow) fundsNow = { funds: {} }; }
    fundsNowLoading = false;
    if (needsNow()) render();
  }
  function scheduleFundsRefresh() {
    if (fundsTimer) clearInterval(fundsTimer);
    fundsTimer = setInterval(() => { if (document.visibilityState === "visible" && needsNow()) loadFundsNow(true); }, 5 * 60 * 1000);
  }

  // ---------- lagring: fondene dine (bare på denne enheten) ----------
  const PF_KEY = "ar.portfolio.v1";   // samme nøkkel som før, så registrerte verdier beholdes
  function pfLoad() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(PF_KEY) || "null"); } catch (e) { /* ignorer */ }
    if (!p || typeof p !== "object") p = {};
    if (!Array.isArray(p.funds)) p.funds = [];
    return p;
  }
  function pfSave() { try { localStorage.setItem(PF_KEY, JSON.stringify(pf)); } catch (e) { /* ignorer */ } }
  let pf = pfLoad();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignorer */ }   // be om varig lagring
  const fundHoldings = () => pf.funds;

  // ---------- byggeklosser ----------
  function sectionHead(title, count) {
    return `<div class="section-head"><h2>${title}</h2>${count != null ? `<span class="count">${count}</span>` : ""}</div>`;
  }
  function summaryCard(items) {
    return `<div class="summary">${items.map(([l, v, cls, sub]) => `<div><span class="s-l">${esc(l)}</span><span class="s-v mono ${cls || ""}">${v}</span>${sub ? `<small class="mono ${cls || ""}">${sub}</small>` : ""}</div>`).join("")}</div>`;
  }
  const LEVEL_CLASS = { "Svært gunstig": "v-strong", "Gunstig": "v-buy", "Nøytral": "v-hold", "Dyr": "v-wait" };
  const AV = { "Attraktiv": "v-strong", "Nøytral": "v-hold", "Lite attraktiv": "v-wait" };
  const DEP_CLASS = { boost: "v-strong", consider: "v-buy", regular: "v-hold", wait: "v-wait" };
  const depBadge = (d, big) => d ? `<span class="vb ${DEP_CLASS[d.code] || ""} ${big ? "big" : ""}">${esc(d.action)}</span>` : "";

  function lineChart(series, dates, lbl) {
    // series: [{values, color, width, dash}] – samme skala for alle
    const W = 360, H = 170, padL = 6, padR = 52, padT = 10, padB = 22;
    const all = series.flatMap(s => s.values).filter(isNum);
    if (all.length < 2) return "";
    const n = Math.max.apply(null, series.map(s => s.values.length));
    const lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), span = hi - lo || 1;
    const x = i => padL + (n === 1 ? 0 : (i / (n - 1)) * (W - padL - padR));
    const y = v => padT + (1 - (v - lo) / span) * (H - padT - padB);
    const path = arr => arr.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join("");
    const grid = [lo, lo + span / 2, hi].map(v => `<line x1="${padL}" x2="${W - padR}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--line)"/>
      <text x="${W - padR + 6}" y="${(y(v) + 4).toFixed(1)}" font-size="10" fill="var(--muted)">${hi >= 2000 ? num(v / 1000, 1) + "k" : num(v, 0)}</text>`).join("");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Verdiutvikling">${grid}
      ${series.map(s => `<path d="${path(s.values)}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`).join("")}
      <text x="${padL}" y="${H - 6}" font-size="10" fill="var(--muted)">${(lbl || fmtDate)(dates[0])}</text>
      <text x="${W - padR}" y="${H - 6}" font-size="10" fill="var(--muted)" text-anchor="end">${(lbl || fmtDate)(dates[dates.length - 1])}</text></svg>`;
  }
  function fundChart(h) {
    // to linjer, hver indeksert til 100 ved start: fondet i NOK og indeksen i egen valuta
    if (!h || !h.nok || h.nok.length < 5) return "";
    const n0 = h.nok[0], i0 = h.idx[0];
    const nok = h.nok.map(v => v / n0 * 100), idx = h.idx.map(v => v / i0 * 100);
    return lineChart([{ values: idx, color: "var(--muted)", width: 1.3, dash: "4 3" }, { values: nok, color: "var(--accent)", width: 2.2 }], h.dates);
  }

  // Rangeringskort (alle fond)
  function fundCard(f, compact) {
    const fxLine = f.fx_relevant && isNum(f.fx_vs_sma200)
      ? `<span><i>Krone mot ${esc(f.currency)}</i><b class="mono ${f.fx_vs_sma200 < 0 ? "pos" : "neg"}">${pct(-f.fx_vs_sma200)}</b><small>${f.fx_vs_sma200 < 0 ? "sterkere enn snitt" : "svakere enn snitt"}</small></span>`
      : `<span><i>Valuta</i><b class="mono">–</b><small>${f.hedged ? "valutasikret" : "ikke relevant"}</small></span>`;
    const parts = f.attr_parts || {};
    const partRow = (l, v) => `<span class="lbl">${l}</span><span class="bar"><i style="width:${isNum(v) ? Math.max(2, v) : 0}%;${isNum(v) ? "" : "opacity:.3"}"></i></span><span class="val">${isNum(v) ? sc(v) : "–"}</span>`;
    return `<div class="fund ${AV[f.attr_verdict] || LEVEL_CLASS[f.level] || ""}">
      <div class="su-top"><span class="rank-no mono">#${f.rank || "–"}</span>${f.attr_verdict ? `<span class="vb ${AV[f.attr_verdict]}">${esc(f.attr_verdict)}</span>` : ""}<span class="vb ${LEVEL_CLASS[f.level] || ""}">Inngang · ${esc(f.level)}</span>${f.owned ? `<span class="vb own">Ditt</span>` : ""}<span class="su-mkt mono" style="margin-left:auto;margin-right:0">${esc(f.proxy)}${f.hedged ? " · sikret" : ""}</span><span class="pill ${scClass(f.attr_score)}" title="Attraktivitet">${sc(f.attr_score)}</span></div>
      <div class="fund-name">${esc(f.name)}</div>
      ${f.deposit ? `<div class="advice">→ ${esc(f.deposit.action)}</div>` : ""}
      ${f.examples ? `<div class="fund-ex">${esc(f.examples)}</div>` : ""}
      <div class="levels">
        <span><i>Fra 52u-topp</i><b class="mono ${sign(f.dd_52w)}">${pct(f.dd_52w)}</b><small>i NOK</small></span>
        <span><i>Mot 200d</i><b class="mono ${sign(f.vs_sma200)}">${pct(f.vs_sma200)}</b><small>snitt</small></span>
        <span><i>1 mnd</i><b class="mono ${sign(f.ret_1m)}">${pct(f.ret_1m)}</b><small>indeks ${pct(f.idx_ret_1m)}</small></span>
        ${fxLine}
      </div>
      ${compact ? "" : `<div class="scores fund-scores">${partRow("Inngang (20 %)", parts.entry)}${partRow("Trend (35 %)", parts.trend)}${partRow("Sektor/marked (30 %)", parts.market)}${partRow("Risiko/prising (15 %)", parts.risk)}</div>
      ${(f.attr_why || []).length ? `<ul class="vd-why" style="margin-top:8px">${f.attr_why.map(w => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
      <div class="chart" style="margin-top:10px">${fundChart(f.history)}<div class="legend"><span><i style="background:var(--accent)"></i>Fondet i NOK</span><span><i style="background:var(--muted)"></i>Indeksen i ${esc(f.currency)}</span><span>begge = 100 ved start</span></div></div>
      <ul class="vd-why" style="margin-top:10px">${(f.why || []).map(w => `<li>${esc(w)}</li>`).join("")}</ul>
      <div class="su-meta">Sist ${fmtDate(f.last_date)} · 1 år ${pct(f.ret_1y)} i NOK (indeks ${pct(f.idx_ret_1y)}) · RSI ${num(f.rsi, 0)}${f.prev_level && f.prev_level !== f.level ? ` · var ${esc(f.prev_level)} i går` : ""}</div>`}
      <button class="linkbtn" data-fundinfo="${esc(f.id)}" style="margin-top:8px;padding:0">Les dagens analyse ›</button>
    </div>`;
  }

  function sparkline(arr, W, H) {
    if (!arr || arr.length < 3) return "";
    const pts = arr.filter(isNum);
    const lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts), span = hi - lo || 1;
    const x = i => (i / (pts.length - 1)) * (W - 2) + 1, y = v => H - 2 - ((v - lo) / span) * (H - 4);
    const d = pts.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join("");
    const up = pts[pts.length - 1] >= pts[0];
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${up ? "var(--up)" : "var(--down)"}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  // Dagens rapportkort (fond du eier)
  function fundReportCard(f) {
    const d = f.deposit || {};
    const prev = d.changed ? fundActions()[d.prev_code] : null;
    const key = (d.reasons || [])[0] || (d.cautions || [])[0] || "";
    return `<button class="fund fr ${DEP_CLASS[d.code] || ""}" data-fundinfo="${esc(f.id)}">
      <span class="su-top fr-top">${depBadge(d)}${d.changed ? `<span class="chip on">Nytt råd</span>` : ""}<span class="mono muted fr-date">${fmtDate(f.last_date)}</span></span>
      <span class="fr-head"><span class="fund-name" style="margin-top:6px">${esc(f.name)}</span>${f.history && f.history.nok ? `<span class="fr-spark">${sparkline(f.history.nok.slice(-22), 90, 30)}<small class="mono ${sign(f.ret_1m)}">${pct(f.ret_1m)} 1M</small></span>` : ""}</span>
      ${key ? `<span class="fr-key">${esc(key.charAt(0).toUpperCase() + key.slice(1))}${prev ? ` · var «${esc(prev)}»` : ""}</span>` : ""}
      <span class="levels" style="margin-top:8px">
        <span><i>I dag</i><b class="mono ${sign(f.change_1d)}">${pct(f.change_1d)}</b></span>
        <span><i>Fra topp</i><b class="mono ${sign(f.dd_52w)}">${pct(f.dd_52w)}</b></span>
        <span><i>Inngang</i><b style="font-size:12.5px">${esc(f.level === "Svært gunstig" ? "Sv. gunstig" : f.level)}</b></span>
        <span><i>Trend</i><b style="font-size:12.5px">${isNum(f.vs_sma200) ? (f.vs_sma200 > 0 ? "opp" : "svak") : "–"}</b></span>
      </span>
      <span class="fr-more">Les dagens analyse ›</span>
    </button>`;
  }
  function fundJournalList(limitDays, onlyId) {
    const days = fundJournal().slice(0, limitDays || 14);
    if (!days.length) return `<div class="empty">Loggen bygges opp fra og med neste daglige kjøring.</div>`;
    return `<div class="card" style="margin-top:0"><div class="lines jl">${days.map(day => {
      const rows = day.funds.filter(r => !onlyId || r.id === onlyId);
      if (!rows.length) return "";
      return rows.map((r, i) => `<div class="ln"><span class="d">${i === 0 ? fmtDate(day.date) : ""}</span><span class="t">${onlyId ? "" : `<b>${esc(r.name)}</b>`}<span class="jl-act"><span class="${DEP_CLASS[r.code] ? "vb " + DEP_CLASS[r.code] : ""}">${esc(r.action)}</span>${r.changed ? `<span class="chip on">endret</span>` : ""}</span></span><span class="v mono ${sign(r.change_1d)}">${pct(r.change_1d)}<small class="muted">${pct(r.dd_52w)} fra topp</small></span></div>`).join("");
    }).join("")}</div></div>`;
  }

  // ---------- estimert verdi nå: dine registrerte verdier × utvikling (daglig kurve + intradag) ----------
  function navFactor(f, fromDate) {
    const h = f && f.history;
    if (!h || !h.dates || !h.nok || !h.nok.length) return { factor: 1, from: null, to: null, note: "ingen historikk" };
    const i = h.dates.findIndex(d => d >= fromDate);
    if (i < 0) return { factor: 1, from: h.dates[h.dates.length - 1], to: h.dates[h.dates.length - 1], note: "registrert etter siste kurs" };
    const note = h.dates[0] > fromDate ? `historikken starter ${fmtDate(h.dates[0])}` : null;
    return { factor: h.nok[h.nok.length - 1] / h.nok[i], from: h.dates[i], to: h.dates[h.dates.length - 1], note };
  }
  // Innskudd etter registrert verdi: hvert beløp vokser med fondet fra sin egen dato
  const deposits = () => { if (!Array.isArray(pf.deposits)) pf.deposits = []; return pf.deposits; };
  const depCounts = (d, hold) => !!d.pending || !hold || !(hold.value > 0) || d.date > hold.date;   // «under behandling» er ikke med i bankens verdi ennå   // innskudd før/samme dag som registrert verdi er allerede med
  function holdingsAll() {
    const hs = fundHoldings().slice();
    for (const d of deposits()) {
      if (!hs.some(h => h.id === d.id)) hs.push({ id: d.id, value: 0, date: deposits().filter(x => x.id === d.id).map(x => x.date).sort()[0], synthetic: true });
    }
    return hs;
  }
  // Siste dato der ALLE fondene dine har offisiell andelskurs – det banken viser (banken ligger 1–2 børsdager etter)
  function bankDate() {
    const ds = fundHoldings().map(h => fundById(h.id)).filter(Boolean)
      .map(f => (f.nav && f.nav.last_date) || (f.history && f.history.dates[f.history.dates.length - 1])).filter(Boolean).sort();
    return ds[0] || null;
  }
  function fundEstimate(hold) {
    const f = fundById(hold.id);
    if (!f) return null;
    const nf = navFactor(f, hold.date);
    const h = f.history;
    const deps = deposits().filter(d => d.id === hold.id && depCounts(d, hold));
    const depBase = deps.reduce((a, d) => a + d.amount * navFactor(f, d.date).factor, 0);
    const depSum = deps.reduce((a, d) => a + d.amount, 0);
    const est = fundsNow && fundsNow.funds ? fundsNow.funds[hold.id] : null;
    // Intradag-estimatet gjelder mot forrige børsdag. Unngå dobbelttelling hvis den daglige kurven allerede dekker dagen.
    let todayChg = 0, useIntra = false;
    if (est && isNum(est.est_change_today) && est.session && nf.to && est.session > nf.to && (!est.ref_date || est.ref_date <= nf.to)) { todayChg = est.est_change_today; useIntra = true; }
    let base = hold.value * nf.factor + depBase;
    let now = base * (1 + todayChg);
    // Dagens sluttkurs er allerede med i den daglige kurven (etter børsslutt): vis dagens endring likevel
    if (!useIntra && h && h.dates && h.dates.length > 1 && h.dates[h.dates.length - 1] === today() && hold.date < today()) {
      todayChg = h.nok[h.nok.length - 1] / h.nok[h.nok.length - 2] - 1;
      base = now / (1 + todayChg);
    }
    const invested = (hold.value || 0) + depSum;
    const costBase = hold.cost > 0 ? hold.cost + depSum : null;   // innskutt i fondet (fra banken) + senere innskudd
    // «I banken»: bare offisielle andelskurser fram til bankdatoen – ingen estimater. Skal stemme med bankappen.
    const D = bankDate();
    const valAt = (from, amt) => {
      if (!h || !D || from >= D) return amt;
      const i = h.dates.findIndex(d => d >= from); let j = -1;
      for (let k = h.dates.length - 1; k >= 0; k--) if (h.dates[k] <= D) { j = k; break; }
      return i < 0 || j < i ? amt : amt * h.nok[j] / h.nok[i];
    };
    const bDeps = deps.filter(d => !d.pending && D && d.date <= D);
    const bankDeps = bDeps.reduce((a, d) => a + d.amount, 0);
    const bank = valAt(hold.date, hold.value || 0) + bDeps.reduce((a, d) => a + valAt(d.date, d.amount), 0);
    const bankCost = hold.cost > 0 ? hold.cost + bankDeps : null;
    const bankAsOf = D && hold.date > D ? hold.date : D;
    return { f, nf, est, useIntra, base, now, today: todayChg, todayKr: now - base, deps, depSum, invested, sinceKr: now - invested, sincePct: invested ? now / invested - 1 : null,
      costBase, retKr: costBase ? now - costBase : null, retPct: costBase ? now / costBase - 1 : null, pendingSum: deps.filter(d => d.pending).reduce((a, d) => a + d.amount, 0),
      bank, bankDeps, bankCost, bankAsOf, bankRet: bankCost ? bank - bankCost : null, bankRetPct: bankCost ? bank / bankCost - 1 : null };
  }
  function estimates() { return holdingsAll().map(h => ({ h, e: fundEstimate(h) })).filter(x => x.e); }
  function totals(ests) {
    const totNow = ests.reduce((a, x) => a + x.e.now, 0), totBase = ests.reduce((a, x) => a + x.e.base, 0), totStart = ests.reduce((a, x) => a + (x.e.invested || 0), 0);
    const fresh = ests.some(x => x.e.useIntra && x.e.est.fresh);
    const anyOpen = ests.some(x => x.e.useIntra && x.e.est.market_open);
    const asOf = ests.map(x => x.e.est && x.e.useIntra ? x.e.est.as_of : null).filter(Boolean).sort().pop();
    // Bankens totale innskudd (netto) på kontoen + innskudd registrert etter den datoen / under behandling
    const b = pf.basis && pf.basis.invested > 0 ? pf.basis : null;
    const invested = b ? b.invested + deposits().filter(d => d.pending || d.date > b.date).reduce((a, d) => a + d.amount, 0) : null;
    const bankTot = ests.reduce((a, x) => a + x.e.bank, 0);
    const bankAsOf = ests.map(x => x.e.bankAsOf).filter(Boolean).sort().pop() || null;
    const bankInv = b ? b.invested + ests.reduce((a, x) => a + (x.h.date >= b.date ? x.e.bankDeps : 0), 0) : null;
    const outside = ests.reduce((a, x) => a + Math.max(0, x.e.depSum - x.e.bankDeps), 0);   // innskudd som er med i estimatet, men ikke i bankens tall ennå
    return { totNow, totBase, totStart, todayKr: totNow - totBase, since: totNow - totStart, fresh, anyOpen, asOf, invested, ret: invested ? totNow - invested : null,
      bankTot, bankAsOf, bankInv, bankRet: bankInv ? bankTot - bankInv : null, outside, sinceBank: totNow - bankTot - outside };
  }

  // ---------- grafmodul: fond dag for dag (tidsvelger, trådkors, periodestatistikk) ----------
  const RANGES = ["1D", "1U", "1M", "3M", "6M", "1Å", "2Å"];
  const chartState = { range: "3M", mode: "kr", sma: false, bars: {}, loading: {} };
  try {
    chartState.range = localStorage.getItem("ar.frange") || chartState.range;
    chartState.mode = localStorage.getItem("ar.fmode") || chartState.mode;
    chartState.sma = localStorage.getItem("ar.fsma") === "1";
    chartState.vkind = localStorage.getItem("ar.vkind") === "pct" ? "pct" : "kr";   // verdigrafen: kroner eller avkastning i prosent
  } catch (e) { /* ignorer */ }
  if (!RANGES.includes(chartState.range)) chartState.range = "3M";
  const saveChart = () => { try { localStorage.setItem("ar.frange", chartState.range); localStorage.setItem("ar.fmode", chartState.mode); localStorage.setItem("ar.fsma", chartState.sma ? "1" : "0"); } catch (e) { /* ignorer */ } };

  async function loadBars(ticker) {
    if (chartState.loading[ticker]) return;
    chartState.loading[ticker] = true;
    try {
      const r = await fetch("intraday/" + encodeURIComponent(ticker) + ".json", { cache: "no-cache" });
      chartState.bars[ticker] = r.ok ? await r.json() : null;
    } catch (e) { chartState.bars[ticker] = null; }
    chartState.loading[ticker] = false;
    rerenderCharts();
  }
  function rerenderCharts() {
    document.querySelectorAll("[data-fchart]").forEach(box => {
      const kind = box.dataset.fchart;
      box.outerHTML = kind === "verdi" ? valueChartBlock() : kind === "fx" ? fxChartInner() : kind.startsWith("mk:") ? marketChartBlock(kind.slice(3)) : fundChartBlock(fundById(kind));
    });
    bindCharts();
  }

  // Daglig serie for en periode: første punkt er siste sluttkurs på eller før startdatoen (referansen), så 1U = endringen siste uke (5 børsdager).
  // Datoene regnes i UTC, så perioden blir den samme uansett hvilken tidssone telefonen står i.
  function daysBack(range) { return { "1U": 7, "1M": 31, "3M": 92, "6M": 183, "1Å": 366, "2Å": 740 }[range] || 92; }
  function sliceDaily(h, range) {
    if (!h || !h.dates || h.dates.length < 2) return null;
    const fromIso = new Date(new Date(h.dates[h.dates.length - 1] + "T00:00:00Z").getTime() - daysBack(range) * 86400000).toISOString().slice(0, 10);
    let i1 = h.dates.findIndex(d => d > fromIso);
    if (i1 < 0) i1 = h.dates.length - 1;
    const i0 = Math.max(0, i1 - 1);
    const sl = a => (a ? a.slice(i0) : null);
    return { kind: "daily", labels: h.dates.slice(i0), nok: sl(h.nok), idx: sl(h.idx), sma: sl(h.sma200), fx: sl(h.fx), partial: i0 === 0 && h.dates[0] > fromIso };
  }
  // 1D: proxy-ETF-ens 15-minutters barer × valutakurs = fondet i NOK gjennom dagen
  function fxAt(fb, u) {
    if (!fb || !fb.u || !fb.u.length) return null;
    let lo = 0, hi = fb.u.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (fb.u[m] <= u) { ans = m; lo = m + 1; } else hi = m - 1; }
    return fb.c[ans < 0 ? 0 : ans];
  }
  function sessionHours(ticker) {
    const t = String(ticker).toUpperCase();
    if (t.endsWith(".OL")) return [9 * 60, 16 * 60 + 20];
    if (t.endsWith(".ST") || t.endsWith(".DE") || t.endsWith(".AS") || t.endsWith(".PA") || t.endsWith(".MI") || t.endsWith(".SW")) return [9 * 60, 17 * 60 + 30];
    if (t.endsWith(".CO")) return [9 * 60, 17 * 60];
    if (t.endsWith(".HE")) return [10 * 60, 18 * 60 + 30];
    if (t.endsWith(".L")) return [8 * 60, 16 * 60 + 30];
    return [9 * 60 + 30, 16 * 60];
  }
  const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  function intradaySeries(f) {
    const est = fundsNow && fundsNow.funds ? fundsNow.funds[f.id] : null;
    const proxy = est ? est.proxy : f.proxy, cur = est ? est.proxy_currency : f.currency;
    if (chartState.bars[proxy] === undefined) { loadBars(proxy); return { loading: true }; }
    const pb = chartState.bars[proxy];
    const needFx = cur !== "NOK" && !f.hedged;
    const fxT = cur + "NOK=X";
    if (needFx && chartState.bars[fxT] === undefined) { loadBars(fxT); return { loading: true }; }
    const fb = needFx ? chartState.bars[fxT] : null;
    if (!pb || !pb.c || pb.c.length < 2) return { none: true, reason: "Ingen 15-minutters kurser for " + proxy + " ennå – de kommer når børsen åpner." };
    const days = [...new Set(pb.t.map(x => x.slice(0, 10)))];
    const last = days[days.length - 1];
    const idxs = pb.t.map((x, i) => i).filter(i => pb.t[i].startsWith(last));
    const hasU = Array.isArray(pb.u) && (!fb || Array.isArray(fb.u));
    const fxOf = i => (fb && hasU ? fxAt(fb, pb.u[i]) : null);
    const prevI = idxs[0] - 1;
    const prevClose = prevI >= 0 ? pb.c[prevI] : pb.o[idxs[0]];
    const fxRef = fb ? (hasU ? fxAt(fb, prevI >= 0 ? pb.u[prevI] : pb.u[idxs[0]] - 1) : fb.c[fb.c.length - 1]) : 1;
    const nok = idxs.map(i => pb.c[i] * (fb ? (fxOf(i) || fxRef) : 1));
    const idx = idxs.map(i => pb.c[i]);
    const fx = fb ? idxs.map(i => fxOf(i) || fxRef) : null;
    const [open, close] = sessionHours(proxy);
    const mins = idxs.map(i => { const hm = pb.t[i].slice(11).split(":"); return (+hm[0]) * 60 + (+hm[1]); });
    const span = Math.max(close, mins[mins.length - 1] + 15) - open;
    const xs = mins.map(m => Math.max(0, Math.min(1, (m - open) / span)));
    const xLabels = [0, 1 / 3, 2 / 3, 1].map(q => { const m = q === 0 || q === 1 ? Math.round(open + q * span) : Math.round((open + q * span) / 30) * 30; return { t: hhmm(m), q: (m - open) / span }; });
    return { kind: "intra", labels: idxs.map(i => pb.t[i].slice(11)), date: last, nok, idx, fx, ref: prevClose * fxRef, refIdx: prevClose, refFx: fxRef, xs, xLabels,
      proxy, cur, high: Math.max.apply(null, idxs.map(i => pb.h[i] * (fb ? (fxOf(i) || fxRef) : 1))), low: Math.min.apply(null, idxs.map(i => pb.l[i] * (fb ? (fxOf(i) || fxRef) : 1))), fxMissing: !!(needFx && !fb) };
  }
  function seriesFor(f, range) {
    if (range === "1D") {
      const s = intradaySeries(f);
      if (s.loading || s.none) return s;
      // Skaler ETF-kurven til fondets kurs per andel: forrige sluttkurs i fondet = referansen
      const h = f.history || {};
      let refPrice = f.price_nok;
      if (h.dates && h.nok && h.dates.length > 1 && h.dates[h.dates.length - 1] >= s.date) refPrice = h.nok[h.nok.length - 2];
      if (isNum(refPrice) && s.ref) {
        const k = refPrice / s.ref;
        s.nok = s.nok.map(v => v * k); s.ref = refPrice; s.high *= k; s.low *= k;
      }
      return s;
    }
    const s = sliceDaily(f.history, range);
    if (!s) return { none: true, reason: "Ingen historikk ennå." };
    s.ref = s.nok[0]; s.refIdx = s.idx[0]; s.refFx = s.fx ? s.fx[0] : null;
    return s;
  }
  function niceTicks(lo, hi, n) {
    const span = hi - lo || Math.abs(hi) || 1;
    const raw = span / (n || 4);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(st => st >= raw) || raw;
    const ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v / step) * step);
    return ticks;
  }
  // Antall desimaler (0–2) som trengs for at alle strekene på aksen vises riktig – f.eks. 2,5 % som «2,5» og ikke «3»
  const tickDec = (ticks, div) => { for (let d = 0; d < 2; d++) { const m = Math.pow(10, d) / div; if (ticks.every(v => Math.abs(v * m - Math.round(v * m)) < 1e-6)) return d; } return 2; };
  function fmtTick(v, mode, ticks) {
    if (Math.abs(v) < 1e-9) v = 0;
    if (mode === "pct") return v === 0 ? "0 %" : (v > 0 ? "+" : "") + num(v, tickDec(ticks || [v], 1)) + " %";
    if (v >= 10000) return num(v / 1000, tickDec(ticks || [v], 1000)) + "k";
    return num(v, v < 3 ? 3 : v < 30 ? 2 : v < 100 ? 1 : 0);
  }
  // Stor graf: område + linje, pene akser, valgfri indeks (stiplet) og 200d-snitt. Tegner i kr eller i % fra referansen.
  function bigChart(ser, mode, withSma) {
    const W = 360, H = 230, padL = 8, padR = 50, padT = 14, padB = 24;
    const toPct = (arr, ref) => arr.map(v => (isNum(v) && ref ? (v / ref - 1) * 100 : null));
    const main = mode === "pct" ? toPct(ser.nok, ser.ref) : ser.nok.slice();
    const idxLine = mode === "pct" && ser.idx ? toPct(ser.idx, ser.refIdx) : null;
    const smaLine = withSma && mode === "kr" && ser.sma ? ser.sma : null;
    const all = main.concat(idxLine || [], smaLine || []).filter(isNum);
    if (mode === "pct") all.push(0); else if (ser.kind === "intra" && isNum(ser.ref)) all.push(ser.ref);
    if (all.length < 2) return "";
    let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    const n = main.length;
    const x = i => padL + (ser.xs ? ser.xs[i] : (n === 1 ? 0 : i / (n - 1))) * (W - padL - padR);
    const y = v => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
    const path = arr => { let d = "", pen = false; arr.forEach((v, i) => { if (!isNum(v)) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); pen = true; }); return d; };
    const lastV = main.filter(isNum).pop();
    const rise = ser.rise != null && mode !== "pct" ? !!ser.rise : isNum(lastV) && (mode === "pct" ? lastV >= 0 : (isNum(ser.ref) ? lastV >= ser.ref : true));
    const up = ser.invert ? !rise : rise;   // valuta: stigende kurs = svakere krone (rødt)
    const col = up ? "var(--up)" : "var(--down)";
    const ticks = niceTicks(lo, hi, 5).filter(v => v > lo && v < hi);
    const grid = ticks.map(v => `<line x1="${padL}" x2="${W - padR}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--line)"/><text x="${W - padR + 6}" y="${(y(v) + 3.5).toFixed(1)}" font-size="10" fill="var(--muted)">${fmtTick(v, mode, ticks)}</text>`).join("");
    const refV = mode === "pct" ? 0 : ser.ref;
    const refLine = isNum(refV) && refV > lo && refV < hi ? `<line x1="${padL}" x2="${W - padR}" y1="${y(refV).toFixed(1)}" y2="${y(refV).toFixed(1)}" stroke="var(--muted)" stroke-dasharray="3 3" opacity=".7"/>` : "";
    // x-etiketter: 3–4 jevnt fordelt
    const xl = [];
    if (ser.xLabels) {
      ser.xLabels.forEach((lbl, k) => { xl.push(`<text x="${(padL + lbl.q * (W - padL - padR)).toFixed(1)}" y="${H - 7}" font-size="10" fill="var(--muted)" text-anchor="${k === 0 ? "start" : k === ser.xLabels.length - 1 ? "end" : "middle"}">${esc(lbl.t)}</text>`); });
    } else {
      const nl = Math.min(4, n);
      for (let k = 0; k < nl; k++) { const i = Math.round((k / (nl - 1 || 1)) * (n - 1)); xl.push(`<text x="${x(i).toFixed(1)}" y="${H - 7}" font-size="10" fill="var(--muted)" text-anchor="${k === 0 ? "start" : k === nl - 1 ? "end" : "middle"}">${esc(ser.kind === "intra" ? ser.labels[i] : ser.longAxis ? new Date(ser.labels[i] + "T00:00:00").toLocaleDateString("nb-NO", { month: "short", year: "2-digit" }) : fmtDate(ser.labels[i]))}</text>`); }
    }
    const firstI = main.findIndex(isNum), lastI = main.length - 1 - main.slice().reverse().findIndex(isNum);
    const area = firstI >= 0 ? `${path(main)}L${x(lastI).toFixed(1)} ${(H - padB).toFixed(1)}L${x(firstI).toFixed(1)} ${(H - padB).toFixed(1)}Z` : "";
    const gid = "g" + Math.random().toString(36).slice(2, 7);
    return `<svg viewBox="0 0 ${W} ${H}" class="bigchart" role="img" aria-label="Kursutvikling" data-n="${n}" data-padl="${padL}" data-padr="${padR}">
      <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
      ${grid}${refLine}
      <path d="${area}" fill="url(#${gid})"/>
      ${idxLine ? `<path d="${path(idxLine)}" fill="none" stroke="var(--muted)" stroke-width="1.4" stroke-dasharray="4 3" stroke-linejoin="round"/>` : ""}
      ${smaLine ? `<path d="${path(smaLine)}" fill="none" stroke="var(--warn)" stroke-width="1.4" stroke-linejoin="round"/>` : ""}
      <path d="${path(main)}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
      ${(ser.marks || []).filter(m => isNum(main[m.i])).map(m => `<circle class="dep-dot" cx="${x(m.i).toFixed(1)}" cy="${y(main[m.i]).toFixed(1)}" r="3.6"><title>${esc(m.t)}</title></circle>`).join("")}
      ${xl.join("")}
      <g class="xh" style="display:none"><line y1="${padT}" y2="${H - padB}" stroke="var(--fg)" stroke-width="1" opacity=".5"/><circle r="4" fill="${col}" stroke="var(--surface)" stroke-width="2"/></g>
    </svg>`;
  }
  function dailyBars(h, n) {
    // søyler for daglige endringer siste n børsdager
    if (!h || !h.nok || h.nok.length < 3) return "";
    const chg = [];
    for (let i = Math.max(1, h.nok.length - n); i < h.nok.length; i++) chg.push({ d: h.dates[i], v: h.nok[i] / h.nok[i - 1] - 1 });
    const W = 360, H = 96, padB = 16, padT = 6, padR = 44;
    const m = Math.max.apply(null, chg.map(c => Math.abs(c.v))) || 0.01;
    const bw = (W - padR) / chg.length;
    const y0 = padT + (H - padT - padB) / 2;
    const sc_ = (H - padT - padB) / 2 / m;
    const bars = chg.map((c, i) => `<rect x="${(i * bw + 1).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" y="${(c.v >= 0 ? y0 - c.v * sc_ : y0).toFixed(1)}" height="${Math.max(0.5, Math.abs(c.v) * sc_).toFixed(1)}" rx="1.5" fill="${c.v >= 0 ? "var(--up)" : "var(--down)"}" opacity=".85"><title>${fmtDate(c.d)}: ${pct(c.v)}</title></rect>`).join("");
    const best = chg.reduce((a, c) => (c.v > a.v ? c : a), chg[0]), worst = chg.reduce((a, c) => (c.v < a.v ? c : a), chg[0]);
    return `<svg viewBox="0 0 ${W} ${H}" class="barchart" role="img" aria-label="Daglige endringer">
      <line x1="0" x2="${W - padR}" y1="${y0}" y2="${y0}" stroke="var(--line)"/>
      <text x="${W - padR + 6}" y="${(padT + 8).toFixed(1)}" font-size="10" fill="var(--up)">${pct(m)}</text>
      <text x="${W - padR + 6}" y="${(H - padB - 2).toFixed(1)}" font-size="10" fill="var(--down)">${pct(-m)}</text>
      ${bars}
      <text x="0" y="${H - 4}" font-size="10" fill="var(--muted)">${fmtDate(chg[0].d)}</text>
      <text x="${W - padR}" y="${H - 4}" font-size="10" fill="var(--muted)" text-anchor="end">${fmtDate(chg[chg.length - 1].d)}</text>
    </svg><div class="legend"><span>Beste dag ${fmtDate(best.d)} <b class="pos">${pct(best.v)}</b></span><span>Verste dag ${fmtDate(worst.d)} <b class="neg">${pct(worst.v)}</b></span></div>`;
  }
  function periodStats(ser, f) {
    const vals = ser.nok.filter(isNum);
    if (!vals.length) return "";
    const last = vals[vals.length - 1];
    const chg = isNum(ser.ref) && ser.ref ? last / ser.ref - 1 : null;
    const idxChg = ser.idx && isNum(ser.refIdx) && ser.refIdx ? ser.idx[ser.idx.length - 1] / ser.refIdx - 1 : null;
    const fxChg = ser.fx && isNum(ser.refFx) && ser.refFx ? ser.fx[ser.fx.length - 1] / ser.refFx - 1 : null;
    const hi = ser.kind === "intra" ? ser.high : Math.max.apply(null, vals), lo = ser.kind === "intra" ? ser.low : Math.min.apply(null, vals);
    let best = null, worst = null;
    if (ser.kind === "daily") for (let i = 1; i < ser.nok.length; i++) { const v = ser.nok[i] / ser.nok[i - 1] - 1; if (best === null || v > best.v) best = { d: ser.labels[i], v }; if (worst === null || v < worst.v) worst = { d: ser.labels[i], v }; }
    const cur = ser.cur || f.currency;
    const nokFund = !f.hedged && f.fx_relevant === false;   // norske aksjer via utenlandsk ETF: valutaen er bare omregning
    const idxBox = nokFund
      ? `<span><i>Indeksen</i><b class="mono ${sign(chg)}">${pct(chg)}</b><small>i NOK</small></span>`
      : `<span><i>Herav indeks</i><b class="mono ${sign(idxChg)}">${pct(idxChg)}</b><small>${f.hedged ? "indeks (sikret)" : "i " + esc(cur)}</small></span>`;
    const fxBox = nokFund || f.hedged || cur === "NOK"
      ? `<span><i>Valuta</i><b class="mono">–</b><small>${f.hedged ? "valutasikret" : "ikke relevant"}</small></span>`
      : `<span><i>Herav valuta</i><b class="mono ${sign(fxChg)}">${fxChg == null ? "–" : pct(fxChg)}</b><small>${esc(cur)}/NOK</small></span>`;
    return `<div class="levels">
      <span><i>${ser.kind === "intra" ? "I dag" : "Perioden"}</i><b class="mono ${sign(chg)}">${pct(chg)}</b><small>${ser.kind === "intra" ? "mot forrige slutt" : fmtDate(ser.labels[0]) + " → " + fmtDate(ser.labels[ser.labels.length - 1])}</small></span>
      ${idxBox}${fxBox}
      <span><i>Høy / lav</i><b class="mono" style="font-size:13px">${num(hi, 0)}</b><small>lav ${num(lo, 0)} kr</small></span>
    </div>${best && worst ? `<p class="muted" style="margin:6px 0 0;font-size:12.5px">Beste dag ${fmtDate(best.d)} <b class="pos">${pct(best.v)}</b> · verste dag ${fmtDate(worst.d)} <b class="neg">${pct(worst.v)}</b></p>` : ""}`;
  }
  function chartTools(showMode) {
    return `<div class="ranges">${RANGES.map(r => `<button data-frange="${r}" aria-pressed="${chartState.range === r}">${r}</button>`).join("")}</div>
      ${showMode ? `<div class="chart-opts"><div class="seg small"><button data-fmode="kr" aria-pressed="${chartState.mode === "kr"}">Kroner</button><button data-fmode="pct" aria-pressed="${chartState.mode === "pct"}">% mot indeks</button></div><button class="chip ${chartState.sma ? "on" : ""}" data-fsma="1">200d-snitt</button></div>` : ""}`;
  }
  function fundChartBlock(f) {
    if (!f) return "";
    const ser = seriesFor(f, chartState.range);
    let body;
    if (ser.loading) body = `<div class="skeleton" style="margin:0"><span style="height:230px"></span></div>`;
    else if (ser.none) body = `<div class="empty">${esc(ser.reason || "Ingen data.")}</div>`;
    else {
      const last = ser.nok.filter(isNum).pop();
      const chg = isNum(ser.ref) && ser.ref ? last / ser.ref - 1 : null;
      body = `<div class="xh-label" data-default="1"><b class="mono">${num(last, 2)} kr</b><span class="mono ${sign(chg)}">${pct(chg)}</span><span class="muted">${ser.kind === "intra" ? `i dag · ${esc(ser.proxy)} · ${esc(ser.labels[ser.labels.length - 1])}` : `siden ${fmtDate(ser.labels[0])}`}</span></div>
        ${bigChart(ser, ser.kind === "intra" ? (chartState.mode === "pct" ? "pct" : "kr") : chartState.mode, chartState.sma)}
        <div class="legend"><span><i style="background:${isNum(chg) && chg < 0 ? "var(--down)" : "var(--up)"}"></i>Fondet i NOK (estimert via ${esc(ser.proxy || f.proxy)})</span>${chartState.mode === "pct" ? `<span><i style="background:var(--muted)"></i>Indeksen i ${esc(ser.cur || f.currency)}</span>` : ""}${chartState.sma && chartState.mode === "kr" && ser.kind !== "intra" ? `<span><i style="background:var(--warn)"></i>200-dagers snitt</span>` : ""}</div>
        ${ser.fxMissing ? `<p class="muted" style="margin:6px 0 0;font-size:12px">Valutakurs intradag mangler – viser indeksen i ${esc(ser.cur)}.</p>` : ""}
        ${ser.partial ? `<p class="muted" style="margin:6px 0 0;font-size:12px">Historikken starter ${fmtDate(ser.labels[0])}.</p>` : ""}
        <div style="margin-top:10px">${periodStats(ser, f)}</div>`;
    }
    return `<div class="chart-box" data-fchart="${esc(f.id)}">${chartTools(true)}<div class="chart big">${body}</div></div>`;
  }

  // Verdigraf: estimert verdi av dagens beholdning, dag for dag (verdi × fondets kurve), pluss «nå» fra intradag.
  // Innskudd gir et hopp i verdien, men er ikke avkastning. Derfor regnes avkastningen for seg:
  //   twr[k]  = tidsvektet avkastning fra periodens start (1 = uendret) – hver dags endring regnes uten dagens innskudd
  //   gain[k] = avkastning i kroner = verdiendring minus innskudd i perioden
  function valueSeries(range) {
    const hs = holdingsAll().map(h => ({ h, f: fundById(h.id) })).filter(x => x.f && x.f.history && x.f.history.nok);
    if (!hs.length) return null;
    // Alle dager der minst ett av fondene dine har kurs. Fondene følger ulike børskalendere, og et fond uten kurs en dag står i forrige kurs.
    const master = Array.from(new Set(hs.flatMap(x => x.f.history.dates))).sort();
    const sl = sliceDaily({ dates: master, nok: master.map(() => 1) }, range);
    if (!sl) return null;
    const dates = sl.labels;
    // Kursvekst i fondet fra en dato til dag d. Registrert verdi regnes også bakover i tid; et innskudd står i sitt beløp til fondet har fått kurs etter innskuddsdatoen.
    const growth = (f, from, d, back) => {
      const hh = f.history;
      let i = hh.dates.findIndex(x => x >= from); if (i < 0) i = hh.dates.length - 1;
      let j = -1; for (let k = hh.dates.length - 1; k >= 0; k--) if (hh.dates[k] <= d) { j = k; break; }
      if (j < 0) return back ? hh.nok[0] / hh.nok[i] : 1;   // før fondets historikk starter: verdien holdes flat
      return j < i && !back ? 1 : hh.nok[j] / hh.nok[i];
    };
    // Hver «bit» av beholdningen: registrert verdi og hvert innskudd – alle vokser med sitt fond
    const pieces = [];
    hs.forEach(x => {
      if (x.h.value > 0) pieces.push({ f: x.f, from: x.h.date, amount: x.h.value, back: true });
      for (const dp of deposits()) if (dp.id === x.h.id && depCounts(dp, x.h) && dp.amount > 0) pieces.push({ f: x.f, from: dp.date, amount: dp.amount, dep: true });
    });
    const had = pieces.map(() => false), vals = [], flows = [];
    dates.forEach((d, k) => {
      let v = 0, fl = 0;
      pieces.forEach((p, pi) => {
        if (p.dep && d < p.from) return;
        v += p.amount * growth(p.f, p.from, d, p.back);
        if (!had[pi]) { had[pi] = true; if (k > 0) fl += p.amount; }   // kommer inn i kurven denne dagen → innskudd, ikke avkastning
      });
      vals.push(v); flows.push(fl);
    });
    const labels = dates.slice();
    // «nå»-punkt fra intradag-estimatet (innskudd datert etter siste dagskurs er med i «nå», men ikke i kurven)
    const ests = estimates();
    if (ests.length && ests.some(x => x.e.useIntra)) {
      const t = totals(ests);
      labels.push(dates[dates.length - 1] + " nå"); vals.push(t.totNow);
      flows.push(pieces.reduce((a, p, pi) => a + (p.dep && !had[pi] ? p.amount : 0), 0));
    }
    const twr = [1], gain = [0];
    let cum = 0;
    for (let k = 1; k < vals.length; k++) {
      cum += flows[k];
      twr.push(vals[k - 1] > 0 ? twr[k - 1] * (vals[k] - flows[k]) / vals[k - 1] : twr[k - 1]);
      gain.push(vals[k] - vals[0] - cum);
    }
    const marks = flows.map((fl, k) => (fl > 0 ? { i: k, t: "Innskudd " + money(fl) } : null)).filter(Boolean);
    return { kind: "daily", labels, nok: vals, ref: vals[0], idx: null, fx: null, nowPoint: labels.length > dates.length, regDates: hs.map(x => x.h.date), flows, twr, gain, depIn: cum, marks };
  }
  function valueChartBlock() {
    const rng = chartState.range === "1D" ? "1U" : chartState.range;
    const ser = valueSeries(rng);
    if (!ser) return "";
    const n = ser.nok.length, last = ser.nok[n - 1];
    const chg = ser.twr[n - 1] - 1, gain = ser.gain[n - 1];   // avkastning i perioden – innskudd holdt utenfor
    const hi = Math.max.apply(null, ser.nok), lo = Math.min.apply(null, ser.nok);
    const lblDate = l => (l.endsWith(" nå") ? "nå" : fmtDate(l));
    const pm = chartState.vkind === "pct";
    const serD = { ...ser, labels: ser.labels.map(l => (l.endsWith(" nå") ? l.slice(0, 10) : l)), rise: chg >= 0 };
    const earliest = ser.regDates.slice().sort()[0];
    const start = lblDate(ser.labels[0]);
    const tiles = [
      `<span><i>Avkastning i perioden</i><b class="mono ${sign(chg)}">${pct(chg)}</b><small class="mono ${sign(gain)}">${signed(gain)}</small></span>`,
      ser.depIn > 0 ? `<span><i>Innskudd i perioden</i><b class="mono">${money(ser.depIn)}</b><small>regnes ikke som avkastning</small></span>` : "",
      ser.depIn > 0 ? `<span><i>Verdi ${start}</i><b class="mono">${money(ser.ref)}</b><small>ved periodens start</small></span>` : "",
      `<span><i>Nå</i><b class="mono">${money(last)}</b><small>${ser.nowPoint ? "intradag-estimat" : "siste sluttkurs"}</small></span>`,
      `<span><i>Høyest</i><b class="mono">${money(hi)}</b></span>`,
      `<span><i>Lavest</i><b class="mono">${money(lo)}</b></span>`,
    ].join("");
    return `<div class="chart-box" data-fchart="verdi"><div class="ranges">${RANGES.filter(r => r !== "1D").map(r => `<button data-frange="${r}" aria-pressed="${rng === r}">${r}</button>`).join("")}</div>
      <div class="chart-opts"><div class="seg small"><button data-vkind="kr" aria-pressed="${!pm}">Verdi i kroner</button><button data-vkind="pct" aria-pressed="${pm}">Avkastning i %</button></div></div>
      <div class="chart big">
        <div class="xh-label" data-default="1"><b class="mono ${pm ? sign(chg) : ""}">${pm ? pct(chg) : money(last)}</b><span class="mono ${sign(gain)}">${pm ? signed(gain) : `${signed(gain)} (${pct(chg)})`}</span><span class="muted">avkastning siden ${start}${ser.depIn > 0 ? ` · innskudd ${money(ser.depIn)} holdt utenfor` : ""}</span></div>
        ${pm ? bigChart({ ...serD, nok: ser.twr, ref: 1 }, "pct", false) : bigChart(serD, "kr", false)}
        ${ser.marks.length ? `<div class="legend"><span><i class="dep-mark"></i>Innskudd${pm ? " – påvirker ikke prosenten" : " – gir et hopp i verdien"}</span></div>` : ""}
        <div class="levels two" style="margin-top:10px">${tiles}</div>
        <p class="muted" style="margin:8px 0 0;font-size:12.5px">${pm ? "Kurven viser avkastningen i prosent fra periodens start. Den følger bare kursutviklingen i fondene – innskudd flytter den ikke." : `Kurven viser hva beholdningen var verdt dag for dag, regnet fra verdien du registrerte${earliest ? ` (${fmtDate(earliest)})` : ""} og fondenes kurver i NOK. Innskudd gir et hopp i verdien, men regnes ikke som avkastning.`} Prosenten er tidsvektet: hver dags kursendring teller likt, uansett hvor mye som ble satt inn underveis.</p>
      </div></div>`;
  }

  // Trådkors: dra fingeren (eller musen) over grafen for å lese av dato og verdi
  function bindCharts() {
    document.querySelectorAll("[data-fchart]").forEach(box => {
      const svg = box.querySelector("svg.bigchart"), label = box.querySelector(".xh-label");
      if (!svg || !label || svg.dataset.bound) return;
      svg.dataset.bound = "1";
      const kind = box.dataset.fchart;
      const ser = kind === "verdi" ? valueSeries(chartState.range === "1D" ? "1U" : chartState.range) : kind === "fx" ? fxSeries() : kind.startsWith("mk:") ? marketSeries(kind.slice(3)) : seriesFor(fundById(kind), chartState.range);
      if (!ser || ser.loading || ser.none) return;
      const n = ser.nok.length, padL = +svg.dataset.padl, padR = +svg.dataset.padr;
      const defaultHtml = label.innerHTML;
      const g = svg.querySelector(".xh"), line = g.querySelector("line"), dot = g.querySelector("circle");
      const vb = svg.viewBox.baseVal;
      // y-skala må gjenskapes fra tegningen: les av path-punktene i hovedlinjen
      const pathEl = svg.querySelectorAll("path")[svg.querySelectorAll("path").length - 1];
      const pts = (pathEl.getAttribute("d").match(/[ML]([\d.]+) ([\d.]+)/g) || []).map(s => s.slice(1).split(" ").map(Number));
      const show = clientX => {
        const r = svg.getBoundingClientRect();
        const xv = ((clientX - r.left) / r.width) * vb.width;
        const frac = Math.max(0, Math.min(1, (xv - padL) / (vb.width - padL - padR)));
        let i;
        if (ser.xs) { i = 0; ser.xs.forEach((q, k) => { if (Math.abs(q - frac) < Math.abs(ser.xs[i] - frac)) i = k; }); }
        else i = Math.max(0, Math.min(n - 1, Math.round(frac * (n - 1))));
        const v = ser.nok[i];
        if (!isNum(v)) return;
        const px = padL + (ser.xs ? ser.xs[i] : (n === 1 ? 0 : i / (n - 1))) * (vb.width - padL - padR);
        const pt = pts.reduce((a, p) => (Math.abs(p[0] - px) < Math.abs(a[0] - px) ? p : a), pts[0]);
        g.style.display = ""; line.setAttribute("x1", px); line.setAttribute("x2", px); dot.setAttribute("cx", px); dot.setAttribute("cy", pt[1]);
        const chg = ser.ref ? v / ser.ref - 1 : null;
        const lbl = ser.kind === "intra" ? ser.labels[i] : (String(ser.labels[i]).endsWith(" nå") ? "nå" : fmtDate(ser.labels[i]));
        if (kind.startsWith("mk:")) { const ib = ser.idx && isNum(ser.idx[i]) && ser.refIdx ? ser.idx[i] / ser.refIdx - 1 : null; label.innerHTML = `<b class="mono ${sign(chg)}">${pct(chg)}</b><span class="muted">${esc(fmtDate(ser.labels[i]))}${ib != null ? ` · S&P 500 ${pct(ib)}` : ""}${ib != null && chg != null ? ` · <span class="${sign(chg - ib)}" style="font-weight:700">${pct(chg - ib)} relativt</span>` : ""}</span>`; return; }
        if (kind === "verdi") {   // verdi, avkastning uten innskudd og eventuelt innskudd denne dagen
          const tw = ser.twr[i] - 1, gn = ser.gain[i], pm = chartState.vkind === "pct";
          label.innerHTML = `<b class="mono ${pm ? sign(tw) : ""}">${pm ? pct(tw) : money(v)}</b><span class="mono ${sign(gn)}">${pm ? signed(gn) : `${signed(gn)} (${pct(tw)})`}</span><span class="muted">${esc(lbl)}${pm ? " · verdi " + money(v) : ""}${ser.flows[i] > 0 ? " · innskudd " + money(ser.flows[i]) : ""}</span>`;
          return;
        }
        label.innerHTML = `<b class="mono">${num(v, 2) + " kr"}</b><span class="mono ${sign(chg)}">${pct(chg)}</span><span class="muted">${esc(lbl)}${ser.idx && isNum(ser.idx[i]) && ser.refIdx ? ` · indeks ${pct(ser.idx[i] / ser.refIdx - 1)}` : ""}</span>`;
      };
      const hide = () => { g.style.display = "none"; label.innerHTML = defaultHtml; };
      svg.addEventListener("pointerdown", e => { svg.setPointerCapture && svg.setPointerCapture(e.pointerId); show(e.clientX); });
      svg.addEventListener("pointermove", e => { if (e.pressure > 0 || e.buttons || e.pointerType === "mouse") show(e.clientX); });
      svg.addEventListener("pointerup", hide); svg.addEventListener("pointercancel", hide); svg.addEventListener("pointerleave", hide);
      svg.addEventListener("touchstart", e => { show(e.touches[0].clientX); e.preventDefault(); }, { passive: false });
      svg.addEventListener("touchmove", e => { show(e.touches[0].clientX); e.preventDefault(); }, { passive: false });
      svg.addEventListener("touchend", hide);
    });
  }

  // ---------- fane: I dag ----------
  function viewIdag() {
    const d = state.data.funds || {};
    const owned = ownedFunds();
    const alerts = d.alerts || [];
    let html = "";
    if (d.demo || state.data.demo) html += `<div class="banner demo" style="margin-top:12px"><span><b>Demo-data.</b> Tallene er tilfeldige. Kjør <span class="mono">python run.py</span> for ekte data.</span></div>`;
    if (alerts.length) html += `<div class="alert" style="margin-top:12px">💱 <b>Nytt siden sist:</b> ${alerts.map(a => esc(a.text)).join(" · ")}</div>`;
    const ests = estimates();
    if (ests.length) {
      const t = totals(ests);
      html += `<button class="summary tap" data-gototab="verdi" style="margin-top:12px">
        <div><span class="s-l">I banken · ${fmtDate(t.bankAsOf)}</span><span class="s-v mono">${money(t.bankTot)}</span><small class="muted">offisielle kurser · se Verdi ›</small></div>
        ${t.bankInv ? `<div><span class="s-l">Avkastning</span><span class="s-v mono ${sign(t.bankRet)}">${signed(t.bankRet)}</span><small class="mono ${sign(t.bankRet)}">${pct(t.bankRet / t.bankInv)}</small></div>` : ""}
        <div><span class="s-l">Estimat nå</span><span class="s-v mono">${money(t.totNow)}</span><small class="mono ${sign(t.todayKr)}">i dag ${signed(t.todayKr)}</small></div>
      </button>`;
    }
    if (owned.length) {
      const act = owned.filter(f => f.deposit && (f.deposit.code === "boost" || f.deposit.code === "consider"));
      const names = act.map(f => esc(f.name));
      const joined = names.length > 1 ? names.slice(0, -1).join(", ") + " og " + names[names.length - 1] : names[0];
      html += `<div class="section">${sectionHead("Dine fond i dag", owned.length)}<p class="hint">${act.length ? `${joined}: gunstig inngang for ekstrainnskudd.` : "Ingen ekstrainnskudd anbefales i dag – fortsett spareavtalen."} Trykk på et fond for dagens analyse.</p>${owned.map(fundReportCard).join("")}</div>`;
    } else {
      html += `<div class="empty-card" style="margin-top:14px"><b>Ingen fond er merket som dine.</b><p>Sett <span class="mono">owned: true</span> på fondene dine under <span class="mono">funds.list</span> i config.yaml, så får du dagens råd her.</p></div>`;
    }
    const gf = goodFunds().filter(f => !f.owned);
    if (gf.length) {
      html += `<div class="section">${sectionHead("Andre fond – gunstig inngang nå", gf.length)}${gf.slice(0, 4).map(f => fundCard(f, true)).join("")}
        <button class="more" data-gototab="fond">Se alle fond</button></div>`;
    }
    html += `<p class="note">Rådene gjelder nye penger og sier aldri «selg». De er en mekanisk vurdering ut fra indeks-ETF, valuta, trend og aksjeanalysen for sektoren – ikke investeringsråd. Trykk <b>i</b> øverst for å se hvordan de regnes ut.</p>`;
    return html;
  }

  // ---------- fane: Verdi ----------
  function depositList() {
    const ds = deposits().map((d, i) => ({ d, i })).sort((a, b) => (b.d.date > a.d.date ? 1 : -1));
    if (!ds.length) return "";
    const hs = fundHoldings();
    return `<div class="section">${sectionHead("Innskudd", ds.length)}<div class="card" style="margin-top:0"><div class="lines">${ds.map(({ d, i }) => {
      const f = fundById(d.id), hold = hs.find(h => h.id === d.id), counts = depCounts(d, hold);
      return `<div class="ln"><span class="d">${fmtDate(d.date)}</span><span class="t">${esc(f ? f.name : d.id)}${d.pending ? `<br><span class="muted" style="font-size:12px">under behandling – ikke med i bankens verdi ennå</span>` : ""}${counts ? "" : `<br><span class="muted" style="font-size:12px">allerede med i registrert verdi (${fmtDate(hold.date)})</span>`}${d.note ? `<br><span class="muted" style="font-size:12px">${esc(d.note)}</span>` : ""}</span><span class="v">${money(d.amount)} <button class="linkbtn" data-depdel="${i}" aria-label="Fjern innskudd" style="margin-left:6px">✕</button></span></div>`;
    }).join("")}</div><p class="muted" style="font-size:12.5px;margin:8px 0 0">Hvert innskudd vokser med fondet fra sin dato. Innskudd fra før datoen på verdien du registrerte, er allerede med i den.</p></div></div>`;
  }
  function openDepositForm(push) {
    const avail = fundsData();
    const ownedFirst = avail.slice().sort((a, b) => (b.owned ? 1 : 0) - (a.owned ? 1 : 0));
    showSheet(`
      ${sheetTop("Registrer innskudd", "Beløp og dato fra ordrehistorikken")}
      <div class="gutter sheet-body"><div class="form">
        <label class="field"><span>Fond</span><select id="dp-id" class="search-input">${ownedFirst.map(f => `<option value="${esc(f.id)}">${esc(f.name)}${f.owned ? " (ditt)" : ""}</option>`).join("")}</select></label>
        <label class="field"><span>Beløp (NOK)</span><input id="dp-amount" type="number" inputmode="decimal" min="0" step="1" placeholder="f.eks. 10000"></label>
        <label class="field"><span>Dato</span><input id="dp-date" type="date" value="${today()}"></label>
        <p id="dp-msg" class="neg" style="margin:0"></p>
        <div class="btn-row"><button class="btn" id="dp-ok">Legg til</button></div>
        <p class="muted" style="font-size:13px;margin:0">Bruk registreringsdatoen fra ordren. Appen lar beløpet følge fondets utvikling fra den dagen.</p>
      </div></div>`, push, { depform: true });
  }
  // Import via lenke: …/#innskudd=<base64-JSON> – legges til etter bekreftelse, aldri automatisk
  let pendingImport = null;
  function readImportHash() {
    if (typeof location === "undefined") return;
    const m = (location.hash || "").match(/^#innskudd=([A-Za-z0-9_\-+/=]+)/);
    if (!m) return;
    try {
      const raw = decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/"))));
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) pendingImport = arr.filter(x => x && x.id && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.amount > 0).map(x => ({ id: String(x.id), date: x.date, amount: +x.amount, note: x.note ? String(x.note).slice(0, 80) : undefined }));
    } catch (e) { pendingImport = null; }
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignorer */ }
  }
  function openImport() {
    if (!pendingImport || !pendingImport.length || !state.data) return;
    const isDup = x => deposits().some(d => d.id === x.id && d.date === x.date && Math.abs(d.amount - x.amount) < 0.5);
    showSheet(`
      ${sheetTop("Legg til innskudd?", pendingImport.length + " innskudd fra lenken")}
      <div class="gutter sheet-body"><div class="card"><div class="lines">${pendingImport.map(x => { const f = fundById(x.id); return `<div class="ln"><span class="d">${fmtDate(x.date)}</span><span class="t">${esc(f ? f.name : x.id + " (ukjent fond)")}${x.note ? `<br><span class="muted" style="font-size:12px">${esc(x.note)}</span>` : ""}${isDup(x) ? `<br><span class="muted" style="font-size:12px">finnes allerede – hoppes over</span>` : ""}</span><span class="v">${money(x.amount)}</span></div>`; }).join("")}</div></div>
      <div class="btn-row"><button class="btn" id="imp-ok">Legg til</button><button class="btn secondary" id="imp-cancel">Avbryt</button></div></div>`, true, { importdep: true });
  }

  // ---------- Verdi: Fordeling · Fremtid · Risiko og kostnad ----------
  const VMODES = [["oversikt", "Oversikt"], ["fordeling", "Fordeling"], ["fremtid", "Fremtid"], ["risiko", "Risiko"], ["vekting", "Vekting"]];
  let vmode = "oversikt";
  try { vmode = localStorage.getItem("ar.vmode") || vmode; } catch (e) { /* ignorer */ }
  if (!VMODES.some(m => m[0] === vmode)) vmode = "oversikt";
  const SECTOR_NO = { technology: "Teknologi", financial_services: "Finans", industrials: "Industri", healthcare: "Helse", consumer_cyclical: "Sykliske forbruksvarer",
    consumer_defensive: "Dagligvarer", communication_services: "Kommunikasjon og medier", energy: "Energi", basic_materials: "Råvarer", utilities: "Kraft og forsyning", realestate: "Eiendom" };
  const BIGTECH = ["AAPL", "NVDA", "MSFT", "AMZN", "GOOGL", "GOOG", "META", "TSLA", "AVGO"];
  function bars(items, total) {
    const max = Math.max.apply(null, items.map(x => x.v)) || 1;
    return `<div class="dist">${items.map(x => `<div class="drow"><span class="dl">${esc(x.l)}${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span><span class="db"><i style="width:${Math.max(2, x.v / max * 100).toFixed(1)}%"></i></span><span class="dv mono">${pct(total ? x.v / total : null, false, 1)}<small>${money(x.v)}</small></span></div>`).join("")}</div>`;
  }
  function needValues() {
    return `<div class="empty-card" style="margin-top:14px"><b>Registrer fondene dine først.</b><p>Denne visningen bruker verdien av hvert fond. Legg dem inn under «Oversikt».</p><button class="btn" data-vmode="oversikt">Til oversikten</button></div>`;
  }
  function viewFordeling() {
    const ests = estimates();
    if (!ests.length) return needValues();
    const tot = ests.reduce((a, x) => a + x.e.now, 0);
    let html = "";
    // Marked
    const groups = {};
    ests.forEach(({ e }) => { const g = (e.f.exposure && e.f.exposure.group) || e.f.name; groups[g] = (groups[g] || 0) + e.now; });
    html += `<div class="section">${sectionHead("Marked")}<div class="card" style="margin-top:0">${bars(Object.entries(groups).map(([l, v]) => ({ l, v })).sort((a, b) => b.v - a.v), tot)}</div></div>`;
    // Valuta
    const nok = ests.filter(x => (x.e.f.exposure || {}).currency === "NOK" || x.e.f.fx_relevant === false || x.e.f.hedged).reduce((a, x) => a + x.e.now, 0);
    html += `<div class="section">${sectionHead("Valuta")}<div class="card" style="margin-top:0">${bars([{ l: "Utenlandsk valuta", sub: "påvirkes av kronekursen", v: tot - nok }, { l: "Norske kroner", sub: "norske aksjer eller valutasikret", v: nok }].filter(x => x.v > 0), tot)}
      <p class="muted" style="font-size:12.5px;margin:8px 0 0">${pct((tot - nok) / tot, false, 0)} av pengene dine svinger med kronekursen. Svekkes kronen, øker verdien – styrkes den, faller verdien.</p></div></div>`;
    // Sektorer
    const sec = {}; let covered = 0;
    ests.forEach(({ e }) => { const h = e.f.holdings; if (!h || !h.sectors) return; covered += e.now; const sum = Object.values(h.sectors).reduce((a, v) => a + v, 0) || 1; for (const [k, w] of Object.entries(h.sectors)) sec[k] = (sec[k] || 0) + e.now * w / sum; });
    if (covered) {
      const items = Object.entries(sec).map(([k, v]) => ({ l: SECTOR_NO[k] || k, v })).sort((a, b) => b.v - a.v).filter(x => x.v / covered > 0.005);
      html += `<div class="section">${sectionHead("Sektorer")}<div class="card" style="margin-top:0">${bars(items, covered)}${covered < tot * 0.99 ? `<p class="muted" style="font-size:12.5px;margin:8px 0 0">Sektordata mangler for ${pct(1 - covered / tot, false, 0)} av beløpet.</p>` : ""}</div></div>`;
    }
    // Underliggende selskaper
    const co = {};
    ests.forEach(({ e }) => { const h = e.f.holdings; if (!h || !h.top) return; h.top.forEach(t => { const key = t.symbol === "GOOG" ? "GOOGL" : t.symbol; if (!co[key]) co[key] = { l: t.name, v: 0, funds: new Set() }; co[key].v += e.now * t.pct; co[key].funds.add(e.f.name); }); });
    const coList = Object.entries(co).map(([k, x]) => ({ k, l: x.l, v: x.v, sub: x.funds.size > 1 ? `i ${x.funds.size} av fondene dine` : [...x.funds][0] })).sort((a, b) => b.v - a.v);
    if (coList.length) {
      const big = coList.filter(x => BIGTECH.includes(x.k)).reduce((a, x) => a + x.v, 0);
      const overlap = coList.filter(x => x.sub && x.sub.startsWith("i "));
      html += `<div class="section">${sectionHead("Største underliggende selskaper")}<div class="card" style="margin-top:0">${bars(coList.slice(0, 12), tot)}
        <p class="muted" style="font-size:12.5px;margin:8px 0 0">Fondene oppgir bare sine 10 største posisjoner, så de virkelige tallene er minst så store.</p></div></div>`;
      const ins = [];
      if (big) ins.push(`<b>${pct(big / tot, false, 1)}</b> (${money(big)}) av porteføljen ligger i de store amerikanske teknologiselskapene (Apple, NVIDIA, Microsoft, Amazon, Alphabet, Meta, Tesla, Broadcom) – bare fra fondenes 10 største posisjoner.`);
      if (overlap.length) ins.push(`${overlap.length} selskap${overlap.length > 1 ? "er" : ""} finnes i flere av fondene dine: ${overlap.slice(0, 5).map(x => esc(x.l)).join(", ")}. Det er overlapp, ikke ekstra spredning.`);
      const biggestFund = ests.slice().sort((a, b) => b.e.now - a.e.now)[0];
      if (biggestFund && biggestFund.e.now / tot > 0.4) ins.push(`${esc(biggestFund.e.f.name)} er ${pct(biggestFund.e.now / tot, false, 0)} av porteføljen.${biggestFund.e.f.fee != null && biggestFund.e.f.fee <= 0.3 ? " Det er greit for et billig, bredt indeksfond som kjerne." : ""}`);
      const techSec = covered ? (sec.technology || 0) / covered : null;
      if (techSec != null) ins.push(`Teknologi er ${pct(techSec, false, 0)} av aksjene dine, mot ca. ${pct(((ests.find(x => x.h.id === "klp_global") || {}).e || { f: {} }).f.holdings ? ests.find(x => x.h.id === "klp_global").e.f.holdings.sectors.technology : 0.31, false, 0)} i en bred verdensindeks.`);
      html += `<div class="card"><h3>Hva dette betyr</h3><ul class="reasons" style="margin:0;padding-left:18px">${ins.map(t => `<li>${t}</li>`).join("")}</ul></div>`;
    }
    html += `<p class="note">Sektorer og største posisjoner er fondenes egne tall hentet fra Morningstar via Yahoo, oppdatert jevnlig (ofte månedlig). Fordelingen bruker estimert verdi nå.</p>`;
    return html;
  }


  // ---------- Vekting: hvor diversifisert er porteføljen, og bør den vektes annerledes? ----------
  const REGION_DEFAULT = {
    klp_global: { USA: 0.72, Europa: 0.16, Japan: 0.05, "Andre industriland": 0.07 },
    storebrand_solutions: { USA: 0.55, Europa: 0.28, Japan: 0.04, Fremvoksende: 0.08, "Andre industriland": 0.05 },
    gambak: { Norge: 1 }, klp_em: { Fremvoksende: 1 },
    dnb_teknologi: { USA: 0.84, Europa: 0.07, Fremvoksende: 0.06, Japan: 0.03 },
  };
  // Verdensmarkedet (MSCI ACWI, omtrent): andel av verdens aksjeverdier
  const WORLD = { USA: 0.64, Europa: 0.15, Japan: 0.05, "Andre industriland": 0.05, Fremvoksende: 0.11, Norge: 0.002 };
  const REG_ORDER = ["USA", "Europa", "Norge", "Japan", "Andre industriland", "Fremvoksende"];
  const MODELS = [
    { id: "kjerne", l: "Kjerne og satellitter", w: { klp_global: 0.60, klp_em: 0.12, gambak: 0.12, storebrand_solutions: 0.08, dnb_teknologi: 0.08 },
      why: "Et billig globalt indeksfond som kjerne (60 %), og mindre «satellitter» med egne ideer: fremvoksende markeder, Norge, et aktivt globalt fond og teknologi. Den vanligste anbefalingen for langsiktig sparing – lav kostnad og bred spredning, men med plass til fondene du har tro på." },
    { id: "marked", l: "Som verdensmarkedet", w: { klp_global: 0.88, klp_em: 0.12 },
      why: "Bare to indeksfond som til sammen ligner hele verdens aksjemarked. Lavest mulig kostnad og ingen overlapp, men også ingen ekstra vekt på Norge, teknologi eller aktive forvaltere." },
    { id: "vekst", l: "Mer vekst", w: { klp_global: 0.50, dnb_teknologi: 0.15, klp_em: 0.15, gambak: 0.10, storebrand_solutions: 0.10 },
      why: "Kjerne på 50 %, og mer vekt på teknologi og fremvoksende markeder – områder med høyere forventet vekst, men også større svingninger. Passer en lang sparehorisont og vilje til å tåle store fall underveis." },
  ];
  let vModel = "kjerne";
  try { vModel = localStorage.getItem("ar.vmodel") || "kjerne"; } catch (e) { /* ignorer */ }
  const TAX_RATE = 0.3784;   // skatt på gevinst ved salg av aksjefond (22 % × 1,72), utenfor aksjesparekonto
  const fundRegions = f => f.regions || REGION_DEFAULT[f.id] || null;
  function retMatrix(ids, days) {
    // daglige endringer på felles datoer siste ~år
    const maps = ids.map(id => { const f = fundById(id), h = f && f.history; const m = {}; if (h) h.dates.forEach((d, i) => { m[d] = h.nok[i]; }); return m; });
    let dates = Object.keys(maps[0] || {}).filter(d => maps.every(m => m[d] != null)).sort().slice(-(days + 1));
    const R = ids.map((_, k) => dates.slice(1).map((d, i) => maps[k][d] / maps[k][dates[i]] - 1));
    return { R, n: dates.length - 1 };
  }
  function corr(a, b) {
    const n = a.length; if (n < 30) return null;
    const ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
    let sab = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
    return sab / Math.sqrt(sa * sb);
  }
  const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
  function divMetrics(w) {
    const ids = Object.keys(w).filter(id => w[id] > 0 && fundById(id));
    const tw = ids.reduce((a, id) => a + w[id], 0) || 1;
    const W = {}; ids.forEach(id => { W[id] = w[id] / tw; });
    const eff = 1 / ids.reduce((a, id) => a + W[id] ** 2, 0);
    const reg = {}; let regCov = 0;
    ids.forEach(id => { const r = fundRegions(fundById(id)); if (!r) return; regCov += W[id]; for (const [k, v] of Object.entries(r)) reg[k] = (reg[k] || 0) + W[id] * v; });
    const regDev = regCov ? REG_ORDER.reduce((a, k) => a + Math.abs((reg[k] || 0) / regCov - (WORLD[k] || 0)), 0) / 2 : null;
    const fee = ids.reduce((a, id) => { const f = fundById(id); return a + W[id] * ((f.fee || 0) + (f.tx_cost || 0)); }, 0) / 100;
    const { R, n } = retMatrix(ids, 252);
    let vol = null, wvol = null, benefit = null, C = null;
    if (n > 60) {
      const port = R[0].map((_, i) => ids.reduce((a, id, k) => a + W[id] * R[k][i], 0));
      vol = sd(port) * Math.sqrt(252);
      wvol = ids.reduce((a, id, k) => a + W[id] * sd(R[k]) * Math.sqrt(252), 0);
      benefit = 1 - vol / wvol;
      C = ids.map((_, a) => ids.map((_, b) => corr(R[a], R[b])));
    }
    let tech = null, secCov = 0, t = 0;
    ids.forEach(id => { const h = fundById(id).holdings; if (!h || !h.sectors) return; const sum = Object.values(h.sectors).reduce((a, v) => a + v, 0) || 1; secCov += W[id]; t += W[id] * (h.sectors.technology || 0) / sum; });
    if (secCov > 0.5) tech = t / secCov;
    const sEff = Math.min(1, Math.max(0, (eff - 1) / 3));
    const sReg = regDev == null ? 0.5 : Math.max(0, 1 - regDev / 0.4);
    const sDiv = benefit == null ? 0.5 : Math.min(1, Math.max(0, benefit / 0.12));
    const sSec = tech == null ? 0.5 : tech <= 0.3 ? 1 : Math.max(0, 1 - (tech - 0.3) / 0.25);
    const score = Math.round(100 * (0.25 * sEff + 0.35 * sReg + 0.2 * sDiv + 0.2 * sSec));
    return { ids, W, eff, reg, regCov, regDev, fee, vol, wvol, benefit, C, tech, score, parts: { sEff, sReg, sDiv, sSec } };
  }
  function ret2y(id) { const h = (fundById(id) || {}).history; if (!h || h.nok.length < 400) return null; const n = h.nok.length; return { r: h.nok[n - 1] / h.nok[0] - 1, from: h.dates[0] }; }
  function growFee(start, monthly, years, feeDiff) {   // ekstra sluttverdi med lavere kostnad (6,5 % brutto)
    const fv = r => { const rm = Math.pow(1 + r, 1 / 12) - 1; let v = start; for (let m = 0; m < years * 12; m++) v = v * (1 + rm) + monthly; return v; };
    return fv(0.065) - fv(0.065 - feeDiff);
  }
  function viewVekting() {
    const ests = estimates();
    if (!ests.length) return needValues();
    const tot = ests.reduce((a, x) => a + x.e.now, 0);
    const cur = {}; ests.forEach(({ h, e }) => { cur[h.id] = (cur[h.id] || 0) + e.now / tot; });
    const M = divMetrics(cur);
    const name = id => esc((fundById(id) || { name: id }).name);
    const short = id => esc(((fundById(id) || { name: id }).name).replace("KLP AksjeFremvoksende Markeder Indeks", "KLP Fremvoksende").replace("Storebrand Global Solutions", "Storebrand GS").replace("KLP AksjeGlobal Indeks", "KLP Global").replace("Alfred Berg Gambak", "Gambak"));
    const grade = M.score >= 75 ? ["Godt spredt", "v-strong"] : M.score >= 60 ? ["Ganske godt spredt", "v-buy"] : M.score >= 45 ? ["Middels spredt", "v-hold"] : ["Konsentrert", "v-wait"];
    const part = (l, v, sub) => `<span class="lbl">${l}</span><span class="bar"><i style="width:${Math.max(2, v * 100).toFixed(0)}%"></i></span><span class="val mono">${Math.round(v * 100)}</span>`;
    let html = `<div class="card" style="margin-top:12px"><div class="su-top"><span class="vb ${grade[1]}">${grade[0]}</span><span class="pill ${scClass(M.score)}" style="margin-left:auto">${M.score} / 100</span></div>
      <h3 style="margin:10px 0 6px">Diversifiseringsscore</h3>
      <div class="scores fund-scores">${part("Antall fond (25 %)", M.parts.sEff)}${part("Regioner mot verden (35 %)", M.parts.sReg)}${part("Ulike svingninger (20 %)", M.parts.sDiv)}${part("Sektorbalanse (20 %)", M.parts.sSec)}</div>
      <div class="levels two" style="margin-top:12px">
        <span><i>Effektivt antall fond</i><b class="mono">${num(M.eff, 1)}</b><small>av ${M.ids.length}</small></span>
        <span><i>Avvik fra verden</i><b class="mono">${pct(M.regDev, false, 0)}</b><small>av regionvektene</small></span>
        <span><i>Spredningsgevinst</i><b class="mono">${pct(M.benefit, false, 1)}</b><small>lavere svingning</small></span>
        <span><i>Kostnad</i><b class="mono">${pct(M.fee, false, 2)}</b><small>${money(M.fee * tot)}/år</small></span>
      </div></div>`;
    // Regioner mot verden
    const regRows = REG_ORDER.filter(k => (M.reg[k] || 0) > 0.001 || WORLD[k] > 0.01).map(k => {
      const you = (M.reg[k] || 0) / (M.regCov || 1), w = WORLD[k] || 0, d = you - w;
      return `<div class="vk-row"><span class="vk-l">${k}</span><span class="vk-bars"><i class="you" style="width:${(you * 100).toFixed(1)}%"></i><i class="wld" style="width:${(w * 100).toFixed(1)}%"></i></span><span class="vk-v mono">${pct(you, false, 0)}<small class="muted">${Math.round(d * 100) === 0 ? "±0" : (d > 0 ? "+" : "−") + num(Math.abs(d) * 100, 0)} pp</small></span></div>`;
    }).join("");
    html += `<div class="section">${sectionHead("Regioner – deg mot verden")}<div class="card" style="margin-top:0"><div class="vk-legend"><span><i class="you"></i>Din portefølje</span><span><i class="wld"></i>Verdensmarkedet</span></div>${regRows}
      <p class="muted" style="font-size:12.5px;margin:8px 0 0">Gjennom fondene dine (omtrentlig fordeling fra indeks og faktaark). «pp» = prosentpoeng over (+) eller under (−) verdensmarkedets vekt.</p></div></div>`;
    // Korrelasjon
    if (M.C) {
      const cls = v => v == null ? "" : v >= 0.9 ? "c5" : v >= 0.8 ? "c4" : v >= 0.65 ? "c3" : v >= 0.5 ? "c2" : "c1";
      html += `<div class="section">${sectionHead("Hvor likt svinger fondene?")}<div class="card" style="margin-top:0;padding:8px 6px;overflow-x:auto"><table class="heat corr"><thead><tr><th></th>${M.ids.map(id => `<th>${({ klp_global: "KLP G", storebrand_solutions: "Stb", gambak: "Gbk", klp_em: "KLP F", dnb_teknologi: "DNB T" })[id] || short(id).split(" ")[0]}</th>`).join("")}</tr></thead><tbody>
        ${M.ids.map((a, i) => `<tr><td class="nm">${short(a)}</td>${M.ids.map((b, j) => i === j ? `<td class="mono c0">–</td>` : `<td class="mono ${cls(M.C[i][j])}">${num(M.C[i][j], 2)}</td>`).join("")}</tr>`).join("")}
        </tbody></table>
        <p class="muted" style="font-size:12.5px;margin:8px 6px 0">Korrelasjon i daglige endringer siste år (i kroner). 1 = svinger helt likt, 0 = uavhengig. Over 0,85 betyr at fondene gir lite ekstra spredning hverandre imellom. Porteføljen svinger ${pct(M.vol, false, 0)} per år, mot ${pct(M.wvol, false, 0)} hvis fondene hadde svingt helt likt.</p></div></div>`;
    }
    // Drøfting
    const pts = [];
    const reg = k => (M.reg[k] || 0) / (M.regCov || 1);
    const no = reg("Norge"), us = reg("USA"), em = reg("Fremvoksende");
    if (no > 0.05) pts.push({ h: `Norge: ${pct(no, false, 0)} mot ${pct(WORLD.Norge, false, 1)} av verden`, t: `Du har mye hjemmemarked, nesten bare gjennom Gambak. <b>For:</b> norske aksjer svinger ikke med kronekursen, og Gambak har levert svært godt (+${num((((fundById("gambak") || {}).ret_1y) || 0) * 100, 0)} % siste år). Litt Norge kan også dempe fall når kronen styrkes. <b>Mot:</b> Oslo Børs er dominert av energi, sjømat og bank, og du har allerede inntekt, bolig og jobb i Norge. Rundt 10–15 % Norge er vanlig blant norske sparere; mer enn 20 % gir tydelig konsentrasjon.` });
    if (us > 0.6) pts.push({ h: `USA: ${pct(us, false, 0)} mot ${pct(WORLD.USA, false, 0)} av verden`, t: `KLP Global, Storebrand og DNB Teknologi henter alle mesteparten fra USA. Det er i tråd med verdensindeksen, men USA er i dag høyt priset historisk sett, og mange av de samme store selskapene går igjen i tre av fondene.` });
    else if (us > 0.45) pts.push({ h: `USA: ${pct(us, false, 0)} mot ${pct(WORLD.USA, false, 0)} av verden`, t: `Litt under verdensindeksens vekt – mest fordi Norge tar plass. Det er et bevisst valg det går an å stå for, men husk at amerikanske selskaper har stått for mesteparten av avkastningen i verdens aksjemarked de siste 15 årene.` });
    if (em < WORLD.Fremvoksende - 0.03) pts.push({ h: `Fremvoksende markeder: ${pct(em, false, 0)} mot ${pct(WORLD.Fremvoksende, false, 0)} av verden`, t: `Underveid. Fremvoksende markeder (Kina, India, Taiwan, Korea, Brasil) er rimeligere priset og har høyere økonomisk vekst, men større politisk risiko. Nye innskudd til KLP Fremvoksende – eller et India-fond (se «Utvalgt») – tar deg mot verdensvekten.` });
    else if (em > WORLD.Fremvoksende + 0.06) pts.push({ h: `Fremvoksende markeder: ${pct(em, false, 0)} mot ${pct(WORLD.Fremvoksende, false, 0)} av verden`, t: `Overvekt i fremvoksende markeder gir mer vekstpotensial, men også større svingninger og politisk risiko.` });
    if (M.C) {
      const i = M.ids.indexOf("klp_global"), j = M.ids.indexOf("storebrand_solutions");
      if (i >= 0 && j >= 0 && M.C[i][j] != null) {
        const sb = fundById("storebrand_solutions"), kg = fundById("klp_global");
        // samme startdato for begge (seneste av de to historikkenes første dato)
        const from = [sb.history, kg.history].map(h => h && h.dates[0]).sort().pop();
        const rr = f => { const h = f.history; if (!h || !from) return null; const i = h.dates.findIndex(d => d >= from); return i < 0 ? null : { r: h.nok[h.nok.length - 1] / h.nok[i] - 1, from: h.dates[i] }; };
        const r1 = rr(sb), r2 = rr(kg);
        pts.push({ h: `Storebrand Global Solutions og KLP Global ligner (korrelasjon ${num(M.C[i][j], 2)})`, t: `Begge er globale aksjefond, og de svinger ${M.C[i][j] >= 0.85 ? "nesten likt" : "ganske likt"}. Storebrand koster ${num(((sb.fee || 0) + (sb.tx_cost || 0)), 2)} % i året mot ${num(((kg.fee || 0) + (kg.tx_cost || 0)), 2)} % for KLP – ${money((((sb.fee || 0) + (sb.tx_cost || 0)) - ((kg.fee || 0) + (kg.tx_cost || 0))) / 100 * (cur.storebrand_solutions || 0) * tot)} mer per år på beløpet ditt.${r1 && r2 ? ` Siden ${fmtDate(r1.from)} ${new Date(r1.from).getFullYear()} har Storebrand gitt ${pct(r1.r)} mot ${pct(r2.r)} for KLP Global.` : ""} Den høye totale avkastningen i Storebrand kommer fra tidligere år. Å la Storebrand bli en mindre andel – ved å sette nye penger andre steder – er i tråd med at du vil redusere den.` });
      }
    }
    if (M.tech != null) {
      const kg = fundById("klp_global"), wt = kg && kg.holdings && kg.holdings.sectors ? (kg.holdings.sectors.technology || 0) / (Object.values(kg.holdings.sectors).reduce((a, v) => a + v, 0) || 1) : 0.27;
      pts.push({ h: `Teknologi: ${pct(M.tech, false, 0)} av aksjene mot ca. ${pct(wt, false, 0)} i verdensindeksen`, t: M.tech > wt + 0.05 ? `DNB Teknologi og de globale fondene eier mange av de samme selskapene (NVIDIA, Microsoft, Apple). Det gir mer teknologi enn markedet. Det har lønnet seg de siste årene, men teknologi faller ofte mest i nedgangstider (2022: −30–40 %).` : `Teknologiandelen er på linje med markedet – DNB Teknologi gir en moderat ekstra vekt.` });
    }
    const idx = fundById("klp_global"), idxFee = idx ? ((idx.fee || 0) + (idx.tx_cost || 0)) / 100 : 0.002;
    if (M.fee - idxFee > 0.002) {
      const pl = plan(), gain = growFee(tot, pl.monthly || 0, pl.years || 20, M.fee - idxFee);
      pts.push({ h: `Kostnader: ${pct(M.fee, false, 2)} i året (${money(M.fee * tot)})`, t: `Et rent indeksoppsett ville kostet rundt ${pct(idxFee, false, 2)}. Forskjellen er ${money((M.fee - idxFee) * tot)} i år – og med ${money(pl.monthly || 0)} i månedlig sparing over ${pl.years || 20} år utgjør den omtrent <b>${money(gain)}</b> i sluttverdi (ved 6,5 % årlig avkastning). Aktive fond må slå indeksen med minst kostnadsforskjellen hvert år for å være verdt det – det klarer et mindretall over tid, men Gambak er et av unntakene i Norge.` });
    }
    html += `<div class="section">${sectionHead("Bør du vekte annerledes?")}${pts.map(p => `<div class="card"><h3 style="font-size:15px">${p.h}</h3><p style="margin:6px 0 0">${p.t}</p></div>`).join("")}</div>`;
    // Modeller
    const mods = [{ id: "naa", l: "Slik du har det nå", w: cur }].concat(MODELS);
    const mm = mods.map(m => ({ ...m, M: m.id === "naa" ? M : divMetrics(m.w) }));
    html += `<div class="section">${sectionHead("Tre alternative vektinger")}<div class="card" style="margin-top:0;padding:6px 4px;overflow-x:auto"><table class="heat plain"><thead><tr><th></th><th>Score</th><th>Kost.</th><th>Sving.</th><th>USA</th><th>Norge</th><th>Fremv.</th></tr></thead><tbody>
      ${mm.map(m => { const r = k => (m.M.reg[k] || 0) / (m.M.regCov || 1); return `<tr ${m.id !== "naa" ? `data-vmodel="${m.id}" style="cursor:pointer"` : ""} class="${m.id === vModel ? "sel" : ""}"><td class="nm">${esc(m.l)}</td><td class="mono">${m.M.score}</td><td class="mono">${num(m.M.fee * 100, 2)}</td><td class="mono">${pct(m.M.vol, false, 0)}</td><td class="mono">${pct(r("USA"), false, 0)}</td><td class="mono">${pct(r("Norge"), false, 0)}</td><td class="mono">${pct(r("Fremvoksende"), false, 0)}</td></tr>`; }).join("")}
      </tbody></table><p class="muted" style="font-size:12.5px;margin:6px 6px 0">Høyere score betyr mer spredning – ikke nødvendigvis bedre. Gambak trekker scoren din opp fordi norske aksjer svinger annerledes enn de globale fondene, mens «Som verdensmarkedet» er billigst og mest lik markedet, men har bare to fond. Kostnad i % per år. Svingning = årlig volatilitet siste år med disse vektene. Trykk på en modell for å se hvordan du kommer dit.</p></div>
      <div class="seg" style="margin-top:12px">${MODELS.map(m => `<button data-vmodel="${m.id}" aria-pressed="${vModel === m.id}">${esc(m.l.split(" ")[0] === "Som" ? "Verden" : m.l.split(" ")[0] === "Kjerne" ? "Kjerne" : "Vekst")}</button>`).join("")}</div>`;
    const sel = mm.find(m => m.id === vModel) || mm[1];
    const allIds = [...new Set(Object.keys(cur).concat(Object.keys(sel.w)))];
    const rows = allIds.map(id => ({ id, c: cur[id] || 0, t: sel.w[id] || 0 })).sort((a, b) => b.t - a.t || b.c - a.c);
    // nye penger: fyll undervekt først
    const pl = plan(), monthly = pl.monthly > 0 ? pl.monthly : 25000;
    const fill = () => {
      const val = {}; allIds.forEach(id => { val[id] = (cur[id] || 0) * tot; });
      let total = tot, months = 0;
      const dev = () => Math.max.apply(null, allIds.map(id => Math.abs(val[id] / total - (sel.w[id] || 0))));
      while (dev() > 0.02 && months < 240) {
        total += monthly; months++;
        const short_ = allIds.map(id => ({ id, s: Math.max(0, (sel.w[id] || 0) * total - val[id]) })); const ssum = short_.reduce((a, x) => a + x.s, 0) || 1;
        short_.forEach(x => { val[x.id] += monthly * x.s / ssum; });
      }
      return months;
    };
    const months = fill();
    const nextTot = tot + monthly;
    const shortNow = allIds.map(id => ({ id, s: Math.max(0, (sel.w[id] || 0) * nextTot - (cur[id] || 0) * tot) })), ssum = shortNow.reduce((a, x) => a + x.s, 0) || 1;
    const split = shortNow.filter(x => x.s > 0).map(x => ({ id: x.id, kr: Math.round(monthly * x.s / ssum / 100) * 100 })).filter(x => x.kr > 0).sort((a, b) => b.kr - a.kr);
    const sellRows = rows.filter(r => r.c > r.t + 0.01).map(r => { const amt = (r.c - r.t) * tot, hold = fundHoldings().find(h => h.id === r.id), e = (ests.find(x => x.h.id === r.id) || {}).e; const gainShare = hold && hold.cost > 0 && e ? Math.max(0, 1 - (hold.cost + (e.depSum || 0)) / e.now) : null; return { ...r, amt, tax: gainShare == null ? null : amt * gainShare * TAX_RATE }; });
    html += `<div class="card"><h3>${esc(sel.l)}</h3><p style="margin:4px 0 10px">${esc(sel.why)}</p>
      <table class="heat plain"><thead><tr><th style="text-align:left">Fond</th><th>Nå</th><th>Mål</th><th>Endring</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="nm">${short(r.id)}</td><td class="mono">${pct(r.c, false, 0)}</td><td class="mono">${pct(r.t, false, 0)}</td><td class="mono ${r.t - r.c > 0.01 ? "pos" : r.t - r.c < -0.01 ? "neg" : ""}">${(r.t - r.c) * tot >= 0 ? "+" : "−"}${money(Math.abs((r.t - r.c) * tot))}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="card"><h3>Uten å selge: styr nye innskudd</h3><p style="margin:0 0 8px">Med ${money(monthly)} i måneden <span class="muted">(endre beløpet under «Fremtid»)</span> bør neste innskudd fordeles slik:</p>
        <div class="lines">${split.map(x => `<div class="ln"><span class="t">${name(x.id)}</span><span class="v mono">${money(x.kr)}</span></div>`).join("") || `<div class="ln"><span class="t">Du er allerede nær målet.</span></div>`}</div>
        <p class="muted" style="font-size:13px;margin:8px 0 0">${months >= 240 ? "Med bare nye innskudd tar det mer enn 20 år å nå målvektene – vurder en mellomting eller å selge litt." : `Fortsetter du slik, er porteføljen innenfor 2 prosentpoeng av målet om ca. <b>${months} måned${months === 1 ? "" : "er"}</b> (${num(months / 12, 1)} år) – uten salg og uten skatt.`}</p></div>
      ${sellRows.length ? `<div class="card"><h3>Raskere: selge og flytte</h3><div class="lines">${sellRows.map(r => `<div class="ln"><span class="t">Selge ${money(r.amt)} av ${name(r.id)}</span><span class="v mono">${r.tax == null ? "–" : "skatt ca. " + money(r.tax)}</span></div>`).join("")}</div>
        <p class="muted" style="font-size:12.5px;margin:8px 0 0">Salg utløser ${num(TAX_RATE * 100, 2)} % skatt på gevinsten i en vanlig fondskonto (regnet ut fra innskutt beløp per fond fra banken; skjermingsfradrag ikke medregnet). Ligger fondene i en <b>aksjesparekonto (ASK)</b>, kan du bytte skattefritt – sjekk hva slags konto «Mitt spareråd» er i banken. Bytte mellom fond i samme konto er ellers et salg.</p></div>` : ""}`;
    html += `<p class="note">Modellene er vanlige utgangspunkt for langsiktig fondssparing, ikke personlige råd. Regionfordelingen er omtrentlig, og fortiden sier lite om hvilket fond som gjør det best framover. Ikke investeringsråd – snakk gjerne med en uavhengig rådgiver før større omlegginger.</p>`;
    return html;
  }
  // Fremtid: sparemål og fremskriving
  function plan() { if (!pf.plan) pf.plan = { monthly: 5000, years: 20, target: 0 }; return pf.plan; }
  const SCEN = [{ id: "svak", l: "Svakt", r: 0.03, col: "var(--down)" }, { id: "normal", l: "Normalt", r: 0.065, col: "var(--accent)" }, { id: "god", l: "Godt", r: 0.09, col: "var(--up)" }];
  function project(start, monthly, rate, years) {
    const rm = Math.pow(1 + rate, 1 / 12) - 1, out = [start]; let v = start;
    for (let m = 1; m <= years * 12; m++) { v = v * (1 + rm) + monthly; if (m % 12 === 0) out.push(v); }
    return out;
  }
  function viewFremtid() {
    const ests = estimates();
    const start = ests.length ? totals(ests).totNow : 0;
    const pl = plan(), yrs = Math.max(1, Math.min(40, pl.years || 20));
    const wfee = ests.length ? ests.reduce((a, x) => a + x.e.now * ((x.e.f.fee || 0) + (x.e.f.tx_cost || 0)), 0) / (start || 1) / 100 : 0;
    const series = SCEN.map(sc => ({ ...sc, vals: project(start, pl.monthly || 0, sc.r - wfee, yrs) }));
    const dates = Array.from({ length: yrs + 1 }, (_, i) => `${new Date().getFullYear() + i}-01-01`);
    const paid = start + (pl.monthly || 0) * 12 * yrs;
    let html = `<div class="card"><h3>Dine forutsetninger</h3><div class="form">
      <label class="field"><span>Sparer per måned (kr)</span><input id="pl-monthly" type="number" inputmode="numeric" min="0" step="500" value="${pl.monthly || 0}"></label>
      <label class="field"><span>Antall år: <b id="pl-yrs-v">${yrs}</b></span><input id="pl-years" type="range" min="1" max="40" value="${yrs}"></label>
      <label class="field"><span>Mål (kr, valgfritt)</span><input id="pl-target" type="number" inputmode="numeric" min="0" step="50000" value="${pl.target || ""}" placeholder="f.eks. 2000000"></label>
    </div><p class="muted" style="font-size:12.5px;margin:8px 0 0">Starter fra dagens estimerte verdi ${money(start)}${ests.length ? "" : " (registrer fondene under «Oversikt»)"}.</p></div>`;
    const mill = v => (Math.abs(v) >= 1e6 ? num(v / 1e6, 2) + nbsp + "mill" : money(v));
    html += `<div class="section">${sectionHead(`Om ${yrs} år (${new Date().getFullYear() + yrs})`)}<div class="levels two">${series.map(sc => `<span><i>${sc.l} · ${num(sc.r * 100, 1)} %</i><b class="mono">${mill(sc.vals[sc.vals.length - 1])}</b><small>gevinst ${mill(sc.vals[sc.vals.length - 1] - paid)}</small></span>`).join("")}<span><i>Satt inn</i><b class="mono">${mill(paid)}</b><small>i dag + sparing</small></span></div>
      <div class="chart" style="margin-top:10px">${lineChart(series.map(sc => ({ values: sc.vals, color: sc.col, width: sc.id === "normal" ? 2.4 : 1.6, dash: sc.id === "normal" ? null : "4 3" })).concat(pl.target ? [{ values: dates.map(() => pl.target), color: "var(--muted)", width: 1, dash: "2 3" }] : []), dates, d => d.slice(0, 4))}
      <div class="legend">${series.map(sc => `<span><i style="background:${sc.col}"></i>${sc.l}</span>`).join("")}${pl.target ? `<span><i style="background:var(--muted)"></i>Mål</span>` : ""}</div></div></div>`;
    const rowsY = [5, 10, 15, 20, 30].filter(y => y <= yrs);
    if (rowsY.length) html += `<div class="card"><table class="heat plain"><thead><tr><th style="text-align:left">År</th>${series.map(sc => `<th>${sc.l}</th>`).join("")}</tr></thead><tbody>${rowsY.map(y => `<tr><td class="nm">${y} år (${new Date().getFullYear() + y})</td>${series.map(sc => `<td class="mono">${num(sc.vals[y] / 1e6, 2)} mill</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    if (pl.target > 0) {
      const reach = sc => { const v = project(start, pl.monthly || 0, sc.r - wfee, 50); const i = v.findIndex(x => x >= pl.target); return i < 0 ? null : i; };
      html += `<div class="card"><h3>Når når du ${money(pl.target)}?</h3><ul class="reasons" style="margin:0;padding-left:18px">${series.map(sc => { const y = reach(sc); return `<li><b>${sc.l}</b>: ${y === null ? "ikke innen 50 år" : y === 0 ? "allerede nådd" : `om ca. ${y} år (${new Date().getFullYear() + y})`}</li>`; }).join("")}</ul></div>`;
    }
    html += `<p class="note">Scenariene er årlig avkastning før kostnader: 3 % (svakt), 6,5 % (normalt) og 9 % (godt). Globale aksjer har historisk gitt rundt 7–9 % per år over lange perioder, men med store svingninger underveis. Fondenes kostnader (vektet ${num(wfee * 100, 2)} % per år) er trukket fra. Tallene er i dagens kroner uten justering for prisvekst og skatt – en illustrasjon, ikke en prognose.</p>`;
    return html;
  }

  // Risiko og kostnad
  function viewRisiko() {
    const ests = estimates();
    if (!ests.length) return needValues();
    const tot = ests.reduce((a, x) => a + x.e.now, 0);
    let html = "";
    // Kostnader
    const rows = ests.map(({ e }) => ({ f: e.f, v: e.now, fee: e.f.fee, tx: e.f.tx_cost || 0, kr: e.f.fee != null ? e.now * (e.f.fee + (e.f.tx_cost || 0)) / 100 : null }));
    const totKr = rows.reduce((a, x) => a + (x.kr || 0), 0), wfee = totKr / tot;
    const g = 0.065, yrs = 20;
    const fvAt = c => tot * Math.pow(1 + g - c, yrs);
    const lost = fvAt(0) - fvAt(wfee), vsIndex = fvAt(0.0021) - fvAt(wfee);
    html += `<div class="section">${sectionHead("Hva fondene koster deg")}<div class="card" style="margin-top:0"><div class="lines">${rows.map(x => `<div class="ln"><span class="t">${esc(x.f.name)}<br><span class="muted" style="font-size:12px">${x.fee != null ? `${num(x.fee, 2)} % + ${num(x.tx, 2)} % handel` : "kostnad ukjent"}</span></span><span class="v">${x.kr != null ? money(x.kr) + "/år" : "–"}</span></div>`).join("")}
      <div class="ln" style="border-top:1px solid var(--line);padding-top:8px"><span class="t"><b>Totalt</b><br><span class="muted" style="font-size:12px">vektet ${num(wfee * 100, 2)} % av ${money(tot)}</span></span><span class="v"><b>${money(totKr)}/år</b></span></div></div>
      <p style="margin:12px 0 0;font-size:14px;line-height:1.5">Over ${yrs} år, med ${num(g * 100, 1)} % årlig avkastning før kostnader, spiser kostnadene ca. <b>${money(lost)}</b> av sluttverdien. Hvis alt lå i et globalt indeksfond til 0,21 %, ville du hatt ca. <b>${money(vsIndex)}</b> mer – forutsatt at de aktive fondene ikke slår indeksen med mer enn de koster.</p>
      ${rows.filter(x => x.fee != null && x.fee >= 0.9).length ? `<p class="muted" style="font-size:12.5px;margin:8px 0 0">De dyreste: ${rows.filter(x => x.fee >= 0.9).sort((a, b) => b.fee - a.fee).map(x => `${esc(x.f.name)} (${num(x.fee, 2)} %)`).join(", ")}. Aktive fond må slå markedet med minst kostnaden for å lønne seg.</p>` : ""}</div></div>`;
    // Stresstest
    const scen = (state.data.funds.stress_scenarios || []);
    if (scen.length) {
      html += `<div class="section">${sectionHead("Stresstest – hvis historien gjentok seg")}<p class="hint">Største fall fra topp til bunn i NOK for hvert fond (eller indeksen det følger) i kjente krakk, regnet på dagens verdier.</p>`;
      for (const sc of scen) {
        const per = ests.map(({ e }) => ({ f: e.f, v: e.now, s: (e.f.stress || {})[sc.id] }));
        const loss = per.reduce((a, x) => a + (x.s ? x.v * x.s.drop : 0), 0), known = per.filter(x => x.s).reduce((a, x) => a + x.v, 0);
        const recs = per.filter(x => x.s && x.s.recovery_days != null).map(x => x.s.recovery_days);
        html += `<div class="card"><div class="su-top"><b style="font-size:15px">${esc(sc.name)}</b><span class="muted" style="margin-left:auto;font-size:12.5px">${esc(sc.period)}</span></div>
          <div class="levels two" style="margin-top:8px"><span><i>Porteføljen</i><b class="mono neg">${known ? pct(loss / known) : "–"}</b><small class="neg">${money(loss)}</small></span><span><i>Tilbake på topp</i><b class="mono" style="font-size:14px">${recs.length ? `${Math.round(Math.max.apply(null, recs) / 30)} mnd` : "–"}</b><small>for det tregeste fondet</small></span></div>
          <div class="lines" style="margin-top:8px">${per.map(x => `<div class="ln"><span class="t">${esc(x.f.name)}</span><span class="v mono ${x.s ? "neg" : ""}">${x.s ? pct(x.s.drop) : "for kort historikk"}</span></div>`).join("")}</div></div>`;
      }
      const w12 = ests.map(({ e }) => ({ f: e.f, v: e.now, w: (e.f.stress || {}).worst_12m })).filter(x => x.w);
      if (w12.length) html += `<div class="card"><h3>Verste 12 måneder siste 10 år</h3><div class="lines">${w12.map(x => `<div class="ln"><span class="t">${esc(x.f.name)}<br><span class="muted" style="font-size:12px">til ${fmtDate(x.w.to)} ${x.w.to.slice(0, 4)}</span></span><span class="v mono neg">${pct(x.w.ret)}<br><small>${money(x.v * x.w.ret)}</small></span></div>`).join("")}</div></div>`;
      html += `<p class="note">Fallene er målt i norske kroner, så valutaen er med: i 2020 falt kronen kraftig, noe som dempet fallet i utenlandske fond. Der fondet ikke har egen historikk så langt tilbake, brukes indeksen/ETF-en det følger. Historien gjentar seg aldri helt likt – neste krakk kan bli både mindre og større.</p></div>`;
    }
    return html;
  }
  function monthReports() {
    const rs = (state.data && state.data.funds && state.data.funds.reports) || [];
    if (!rs.length) return `<div class="empty">Første rapport kommer i starten av neste måned.</div>`;
    return rs.map((r, i) => `<details class="card mrep" ${i === 0 ? "open" : ""}><summary><b>${esc(r.title)}</b><span class="mono ${sign(r.avg)}" style="margin-left:auto">${pct(r.avg)} snitt</span></summary>
      <div class="lines" style="margin-top:10px">${r.funds.map(x => `<div class="ln"><span class="t">${esc(x.name)}<br><span class="muted" style="font-size:12px">${esc(x.advice || "")}</span></span><span class="v mono ${sign(x.ret)}">${pct(x.ret)}</span></div>`).join("")}</div>
      ${(r.changes || []).length ? `<p class="muted" style="font-size:12.5px;margin:8px 0 0">Endrede råd: ${r.changes.map(esc).join("; ")}</p>` : ""}
      ${r.market ? `<p style="font-size:13.5px;margin:8px 0 0">${esc(r.market)}</p>` : ""}</details>`).join("");
  }

  function viewVerdi() {
    if (!fundsData().length) return `<div class="empty-card" style="margin-top:14px"><b>Ingen fond er satt opp i appen.</b></div>`;
    const seg = `<div class="seg" style="margin-top:12px">${VMODES.map(([k, l]) => `<button data-vmode="${k}" aria-pressed="${vmode === k}">${l}</button>`).join("")}</div>`;
    if (vmode === "fordeling") return seg + viewFordeling();
    if (vmode === "fremtid") return seg + viewFremtid();
    if (vmode === "risiko") return seg + viewRisiko();
    if (vmode === "vekting") return seg + viewVekting();
    return seg + viewOversikt();
  }
  function viewOversikt() {
    const ests = estimates();
    let html = "";
    if (!ests.length) {
      html += `<div class="empty-card" style="margin-top:14px"><b>Registrer fondene dine.</b><p>Skriv inn verdien du ser i banken/plattformen og datoen den gjelder. Appen regner deretter ut et estimat av verdien akkurat nå – oppdatert hvert kvarter i børstiden – ut fra indeksen fondet følger og valutakursen.</p><div class="btn-row wrap"><button class="btn" data-bankpaste="1">Lim inn kode</button><button class="btn secondary" data-bankupd="1">Oppdater fra banken</button><button class="btn secondary" data-fundadd="1">Legg til fond</button><button class="btn secondary" data-depadd="1">Registrer innskudd</button></div></div>`;
    } else {
      const t = totals(ests);
      html += `<div class="section" style="margin-top:12px">${sectionHead("I banken · kurser per " + fmtDate(t.bankAsOf))}${summaryCard([
        ["Markedsverdi", money(t.bankTot)],
        t.bankInv ? ["Avkastning", signed(t.bankRet), sign(t.bankRet), pct(t.bankRet / t.bankInv)] : ["Avkastning", "–"],
        ["Innskudd", t.bankInv ? money(t.bankInv) : "–"],
        ["Tall fra banken", fmtDate(fundHoldings().map(h => h.date).sort().pop()), "", "sist lagt inn"],
      ])}<p class="hint" style="margin-top:8px">Regnet fra beholdningen din og fondenes <b>offisielle</b> andelskurser – ingen estimater. Skal stemme med bankappen når den viser kurser for ${fmtDate(t.bankAsOf)} (banken ligger 1–2 børsdager etter markedet). Du trenger bare å legge inn nye tall etter innskudd.</p></div>`;
      html += `<div class="section">${sectionHead("Estimat akkurat nå")}${summaryCard([
        ["Estimert verdi", money(t.totNow)],
        ["Siden bankens kurs", signed(t.sinceBank), sign(t.sinceBank), pct(t.bankTot ? t.sinceBank / t.bankTot : null)],
        ["I dag", signed(t.todayKr), sign(t.todayKr), pct(t.totBase ? t.todayKr / t.totBase : null)],
        ["Oppdatert", t.asOf ? fmtClock(t.asOf) + (t.fresh ? "" : t.anyOpen ? " (forsinket)" : " · børs stengt") : "siste sluttkurs", ""],
      ])}<p class="hint" style="margin-top:8px">Dagene etter ${fmtDate(t.bankAsOf)} – og i dag – er <b>anslått</b> ut fra børsene (typisk avvik 0,5–2 % per fond). Dette tallet vil derfor avvike fra banken til kursene er publisert.${t.outside > 0 ? ` Estimert verdi inkluderer ${money(t.outside)} i innskudd som ikke er med i bankens tall ennå. De er holdt utenfor «Siden bankens kurs», som bare viser kursendringen.` : ""}</p></div>`;
      html += `<div class="section">${sectionHead("Utvikling dag for dag")}${valueChartBlock()}</div>`;
      html += `<div class="section">${sectionHead("Dine fond", ests.length)}${ests.map(({ h, e }) => `
        <div class="fund v-hold" style="border-left-color:var(--accent)">
          <div class="su-top"><span class="fund-name" style="margin:0;font-size:15px">${esc(e.f.name)}</span>${h.synthetic ? "" : `<button class="linkbtn" data-fundedit="${esc(h.id)}" style="margin-left:auto">Endre</button>`}</div>
          <div class="levels two" style="margin-top:8px">
            <span><i>I banken · ${fmtDate(e.bankAsOf)}</i><b class="mono">${money(e.bank)}</b><small>${h.synthetic ? "bare innskudd" : "lagt inn " + money(h.value) + " " + fmtDate(h.date)}${e.bankDeps ? ` + innskudd ${money(e.bankDeps)}` : ""}</small></span>
            ${e.bankCost ? `<span><i>Avkastning</i><b class="mono ${sign(e.bankRet)}">${pct(e.bankRetPct, true, 2)}</b><small class="mono ${sign(e.bankRet)}">${signed(e.bankRet)}</small></span>` : `<span><i>Gevinst siden ${fmtDate(h.date)}</i><b class="mono ${sign(e.sinceKr)}">${pct(e.sincePct)}</b><small class="mono ${sign(e.sinceKr)}">${signed(e.sinceKr)}</small></span>`}
            <span><i>Nå (estimat)</i><b class="mono">${money(e.now)}</b><small class="mono ${sign(e.now - e.bank - Math.max(0, e.depSum - e.bankDeps))}">${signed(e.now - e.bank - Math.max(0, e.depSum - e.bankDeps))} siden bankkurs${e.depSum - e.bankDeps > 0 ? ` · + innskudd ${money(e.depSum - e.bankDeps)}` : ""}</small></span>
            <span><i>I dag</i><b class="mono ${sign(e.todayKr)}">${pct(e.today)}</b><small class="mono ${sign(e.todayKr)}">${signed(e.todayKr)}</small></span>
          </div>
          ${e.useIntra && e.est.fx ? `<p class="muted" style="margin:8px 0 0;font-size:12.5px">Indeks ${pct(e.est.proxy_change)} i ${esc(e.est.proxy_currency)} · valuta ${esc(e.est.fx.pair)} ${pct(e.est.fx.change)} → ${pct(e.today)} i NOK</p>` : ""}
          ${e.f.deposit ? `<button class="linkbtn" data-fundinfo="${esc(e.f.id)}" style="margin-top:8px;padding:0;text-align:left">Dagens råd: ${depBadge(e.f.deposit)} <span class="muted">analyse ›</span></button>` : ""}
          ${e.nf.note ? `<p class="muted" style="margin:6px 0 0;font-size:12.5px">${esc(e.nf.note)}</p>` : ""}
        </div>`).join("")}</div>
        ${depositList()}
        <div class="btn-row wrap"><button class="btn" data-bankpaste="1">Lim inn kode</button><button class="btn secondary" data-bankupd="1">Oppdater fra banken</button><button class="btn secondary" data-depadd="1">Registrer innskudd</button><button class="btn secondary" data-fundadd="1">Legg til fond</button><button class="btn secondary" id="pf-backup">Sikkerhetskopi</button></div>`;
    }
    html += `<p class="note">Verdien regnes fra fondenes offisielle andelskurser (publiseres én gang per dag, ofte med én dags forsinkelse). For dagene etter siste andelskurs – og i dag – estimeres utviklingen med en ETF som følger samme indeks (15-minutters kurser) og valutakursen. Verdiene du registrerer lagres bare på denne enheten – bruk «Sikkerhetskopi» for å flytte dem til en annen telefon.</p>`;
    return html;
  }

  // ---------- fane: Marked (sektorer i vinden / nedgående, regioner, nøkkeltall) ----------
  const marketData = () => (state.data && state.data.funds && state.data.funds.market) || null;
  const ST_CLASS = { "I vinden": "v-strong", "Snur opp": "v-buy", "Nøytral": "v-hold", "Svekkes": "v-wait", "Nedgående": "v-avoid" };
  const stBadge = st => `<span class="vb ${ST_CLASS[st] || ""}">${esc(st)}</span>`;
  const REG_CLASS = { "Risikovilje": "v-strong", "Blandet": "v-hold", "Forsiktig": "v-wait" };
  function mkFind(id) { const m = marketData(); return m ? (m.sectors.find(x => x.id === id) || m.regions.find(x => x.id === id)) : null; }
  function marketSeries(id) {
    const x = mkFind(id);
    if (!x) return { none: true, reason: "Ingen data." };
    const s = sliceDaily(x.history, chartState.range === "1D" ? "1M" : chartState.range);
    if (!s) return { none: true, reason: "Ingen historikk." };
    s.ref = s.nok[0]; s.refIdx = s.idx ? s.idx[0] : null; s.fx = null;
    return s;
  }
  function marketChartBlock(id) {
    const x = mkFind(id), ser = marketSeries(id);
    if (ser.none) return `<div class="empty">${esc(ser.reason)}</div>`;
    const last = ser.nok[ser.nok.length - 1], chg = ser.ref ? last / ser.ref - 1 : null;
    const ib = ser.idx && ser.refIdx ? ser.idx[ser.idx.length - 1] / ser.refIdx - 1 : null;
    return `<div class="chart-box" data-fchart="mk:${esc(id)}"><div class="ranges">${RANGES.filter(r => r !== "1D").map(r => `<button data-frange="${r}" aria-pressed="${(chartState.range === "1D" ? "1M" : chartState.range) === r}">${r}</button>`).join("")}</div>
      <div class="chart big"><div class="xh-label" data-default="1"><b class="mono ${sign(chg)}">${pct(chg)}</b><span class="muted">siden ${fmtDate(ser.labels[0])}${ib != null ? ` · S&P 500 ${pct(ib)} · <span class="${sign(chg - ib)}" style="font-weight:700">${pct(chg - ib)} relativt</span>` : ""}</span></div>
      ${bigChart(ser, "pct", false)}
      <div class="legend"><span><i style="background:${isNum(chg) && chg < 0 ? "var(--down)" : "var(--up)"}"></i>${esc(x.name)} (${esc(x.etf)}${x.history.idx ? "" : ", i NOK"})</span>${x.history.idx ? `<span><i style="background:var(--muted)"></i>S&P 500</span>` : ""}</div></div></div>`;
  }
  const relCell = v => `<td class="mono ${sign(v)} hm" style="--a:${isNum(v) ? Math.min(1, Math.abs(v) / 0.12).toFixed(2) : 0}">${isNum(v) ? (v > 0 ? "+" : "") + num(v * 100, 1) : "–"}</td>`;
  function sectorRow(x) {
    return `<button class="row mk" data-mkinfo="${esc(x.id)}">
      <span class="l"><span class="l1"><span class="tick" style="font-family:var(--font-ui);font-size:14px">${esc(x.name)}</span></span>
      <span class="l2">${stBadge(x.status)}<span class="info" style="font-family:var(--font-ui)">${esc((x.why_now || []).slice(0, 2).join(" · "))}</span></span></span>
      <span class="mid"></span><span class="r"><span class="pill ${scClass(x.forward)}" title="Fremover-score">${sc(x.forward)}</span></span></button>`;
  }

  // ---------- teknisk analyse (tall fra den daglige kjøringen; grafene regnes ut her fra kurshistorikken) ----------
  const TA_CLASS = { "Sterk": "v-strong", "Positiv": "v-buy", "Nøytral": "v-hold", "Svak": "v-wait", "Negativ": "v-avoid" };
  const taBadge = (ta, small) => ta ? `<span class="vb ${TA_CLASS[ta.verdict] || ""}">${small ? "Teknisk · " : ""}${esc(ta.verdict)}</span>` : "";
  let taRange = 126;
  try { taRange = +localStorage.getItem("ar.tarange") || 126; } catch (e) { /* ignorer */ }
  function ema(a, n) { const k = 2 / (n + 1); const out = []; let e = null; for (const v of a) { e = e == null ? v : v * k + e * (1 - k); out.push(e); } return out; }
  function sma(a, n) { const out = []; let sum = 0; for (let i = 0; i < a.length; i++) { sum += a[i]; if (i >= n) sum -= a[i - n]; out.push(i >= n - 1 ? sum / n : null); } return out; }
  function taSeries(h) {
    if (!h || !h.nok || h.nok.length < 60) return null;
    const c = h.nok.map(Number), n = c.length;
    const m20 = sma(c, 20), m50 = sma(c, 50);
    const sd = c.map((_, i) => { if (i < 19) return null; let s = 0; for (let k = i - 19; k <= i; k++) s += (c[k] - m20[i]) ** 2; return Math.sqrt(s / 19); });
    // RSI (Wilder)
    const rsi = new Array(n).fill(null); let up = 0, dn = 0;
    for (let i = 1; i < n; i++) {
      const d = c[i] - c[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
      if (i <= 14) { up += u / 14; dn += w / 14; } else { up = (up * 13 + u) / 14; dn = (dn * 13 + w) / 14; }
      if (i >= 14) rsi[i] = dn === 0 ? 100 : 100 - 100 / (1 + up / dn);
    }
    const e12 = ema(c, 12), e26 = ema(c, 26), macd = c.map((_, i) => e12[i] - e26[i]), sig = ema(macd, 9);
    const from = Math.max(0, n - taRange);
    const cut = a => a.slice(from);
    return { dates: cut(h.dates), close: cut(c), sma20: cut(m20), sma50: cut(m50), sma200: h.sma200 ? cut(h.sma200) : null,
      bbUp: cut(m20.map((m, i) => m == null || sd[i] == null ? null : m + 2 * sd[i])), bbLo: cut(m20.map((m, i) => m == null || sd[i] == null ? null : m - 2 * sd[i])),
      rsi: cut(rsi), macd: cut(macd), sig: cut(sig), hist: cut(macd.map((m, i) => m - sig[i])) };
  }
  function taPanel(kind, t, ta) {
    const W = 340, H = kind === "price" ? 150 : 70, L = 2, R = 34, T = 6, B = 6, n = t.dates.length;
    const x = i => L + (i / (n - 1)) * (W - L - R);
    const path = (arr, y) => { let d = "", pen = false; arr.forEach((v, i) => { if (!isNum(v)) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); pen = true; }); return d; };
    const lbl = (yv, txt) => `<text x="${W - R + 4}" y="${(yv + 3.5).toFixed(1)}" class="ta-ax">${txt}</text>`;
    let body = "";
    if (kind === "price") {
      const all = [].concat(t.close, t.bbUp, t.bbLo, t.sma50, ta && ta.support ? [ta.support.level] : [], ta && ta.resistance ? [ta.resistance.level] : []).filter(isNum);
      let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all); const pad = (hi - lo) * 0.04; lo -= pad; hi += pad;
      const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
      // Bollinger-bånd som flate
      let band = ""; const iu = t.bbUp.map((v, i) => [i, v]).filter(p => isNum(p[1])), il = t.bbLo.map((v, i) => [i, v]).filter(p => isNum(p[1]));
      if (iu.length > 2) band = `<path d="M${iu.map(p => x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join("L")}L${il.reverse().map(p => x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join("L")}Z" class="ta-band"/>`;
      const lvl = (o, cls, name) => o && isNum(o.level) && o.level > lo && o.level < hi ? `<line x1="${L}" x2="${W - R}" y1="${y(o.level).toFixed(1)}" y2="${y(o.level).toFixed(1)}" class="${cls}"/>${lbl(y(o.level), name)}` : "";
      body = band + lvl(ta && ta.support, "ta-sup", "støtte") + lvl(ta && ta.resistance, "ta-res", "motst.")
        + (t.sma200 ? `<path d="${path(t.sma200, y)}" class="ta-l200"/>` : "") + `<path d="${path(t.sma50, y)}" class="ta-l50"/><path d="${path(t.close, y)}" class="ta-px"/>`;
    } else if (kind === "rsi") {
      const y = v => T + (1 - v / 100) * (H - T - B);
      body = `<rect x="${L}" y="${y(70)}" width="${W - L - R}" height="${y(30) - y(70)}" class="ta-zone"/>`
        + [70, 50, 30].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="ta-grid"/>${lbl(y(v), v)}`).join("")
        + `<path d="${path(t.rsi, y)}" class="ta-rsi"/>`;
    } else {
      const all = [].concat(t.macd, t.sig, t.hist).filter(isNum); const m = Math.max.apply(null, all.map(Math.abs)) || 1;
      const y = v => T + (1 - (v + m) / (2 * m)) * (H - T - B), bw = Math.max(1, (W - L - R) / n - 0.6);
      body = `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="ta-grid"/>${lbl(y(0), "0")}`
        + t.hist.map((v, i) => isNum(v) ? `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${Math.min(y(v), y(0)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(y(v) - y(0)).toFixed(1)}" class="${v >= 0 ? "ta-hp" : "ta-hn"}"/>` : "").join("")
        + `<path d="${path(t.macd, y)}" class="ta-macd"/><path d="${path(t.sig, y)}" class="ta-sig"/>`;
    }
    return `<svg class="ta-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${kind}">${body}</svg>`;
  }
  function taBlock(ta, hist, id) {
    if (!ta) return "";
    const t = taSeries(hist);
    const groups = ["Trend", "Momentum", "Svingninger"];
    const lvl = (o, name) => o ? `<span><i>${name}</i><b class="mono">${pct(o.pct)}</b><small>${o.touches > 1 ? o.touches + " treff" : "1 treff"}</small></span>` : `<span><i>${name}</i><b class="mono">–</b><small>ingen nær</small></span>`;
    const bar = (l, v) => `<span class="lbl">${l}</span><span class="bar ta-bar"><i style="left:${v >= 0 ? 50 : 50 + v / 2}%;width:${Math.abs(v) / 2}%" class="${v >= 0 ? "p" : "n"}"></i></span><span class="val mono">${v > 0 ? "+" : ""}${v}</span>`;
    return `<div class="section" id="ta-${esc(id)}">${sectionHead("Teknisk analyse")}
      <div class="card ta-card" style="margin-top:0">
        <div class="su-top">${taBadge(ta)}<span class="pill ${ta.score >= 15 ? "hi" : ta.score <= -15 ? "lo" : "mid"}" style="margin-left:auto">${ta.score > 0 ? "+" : ""}${ta.score}</span></div>
        <p style="margin:10px 0 6px">${esc(ta.summary)}</p>
        <div class="scores fund-scores">${bar("Trend", ta.trend_score)}${bar("Momentum", ta.momentum_score)}</div>
        ${t ? `<div class="ranges ta-ranges">${[[63, "3M"], [126, "6M"], [252, "1Å"]].map(([v, l]) => `<button data-tarange="${v}" aria-pressed="${taRange === v}">${l}</button>`).join("")}</div>
        <div class="ta-legend"><span class="k px"></span>Kurs <span class="k l50"></span>50d ${t.sma200 ? `<span class="k l200"></span>200d ` : ""}<span class="k band"></span>Bollinger</div>
        ${taPanel("price", t, ta)}
        <div class="ta-lbl">RSI (14) <b class="mono">${num(ta.rsi, 0)}</b> <span class="muted">· over 70 overkjøpt, under 30 oversolgt</span></div>${taPanel("rsi", t)}
        <div class="ta-lbl">MACD (12, 26, 9) <b class="${ta.macd > ta.macd_signal ? "pos" : "neg"}">${ta.macd > ta.macd_signal ? "over signal" : "under signal"}</b>${ta.macd_cross ? ` <span class="muted">· kryss ${fmtDate(ta.macd_cross.date)}</span>` : ""}</div>${taPanel("macd", t)}` : ""}
        <div class="levels" style="margin-top:12px">
          ${lvl(ta.support, "Støtte")}${lvl(ta.resistance, "Motstand")}
          <span><i>Fra 52u-topp</i><b class="mono ${sign(ta.from_high52)}">${pct(ta.from_high52)}</b></span>
          <span><i>Volatilitet</i><b class="mono">${pct(ta.vol, false, 0)}</b><small>per år</small></span>
        </div>
      </div>
      ${groups.map(g => { const xs = (ta.signals || []).filter(x => x.group === g); return xs.length ? `<div class="card"><h3>${g}</h3><div class="lines ta-sigs">${xs.map(x => `<div class="ln"><span class="t"><b>${esc(x.name)}</b><br><span class="muted" style="font-size:12.5px">${esc(x.text)}</span></span><span class="v mono ${x.tone === "pos" ? "pos" : x.tone === "neg" ? "neg" : ""}">${esc(x.value)}</span></div>`).join("")}</div></div>` : ""; }).join("")}
      <details class="card ta-help"><summary>Slik leses teknisk analyse</summary>
        <p><b>Glidende snitt</b> (50 og 200 dager) viser trenden. Kurs over 200-dagers og 50-dagers over 200-dagers («gyllent kryss») regnes som opptrend; motsatt kalles «dødskryss».</p>
        <p><b>RSI</b> (0–100) måler hvor raskt kursen har steget eller falt de siste 14 dagene. Over 70 = overkjøpt, under 30 = oversolgt.</p>
        <p><b>MACD</b> sammenligner et raskt og et tregt snitt. Når MACD-linjen krysser over signallinjen, regnes det som et kjøpssignal – og omvendt. Søylene viser avstanden.</p>
        <p><b>Bollinger-båndene</b> (det skraverte feltet) rammer inn normale svingninger. Ved øvre bånd er kursen strukket, ved nedre presset. Smale bånd varsler ofte et større utslag.</p>
        <p><b>Støtte og motstand</b> er nivåer der kursen har snudd før (lokale bunner og topper siste 6 mnd). Flere treff = sterkere nivå.</p>
        <p class="muted">Samlet score (−100 til +100): trend teller 65 %, momentum 35 %. Teknisk analyse beskriver kursbildet – den spår ikke framtiden, og for langsiktig fondssparing er den mest nyttig for å <i>spre</i> innkjøp, ikke for å time markedet.</p>
      </details></div>`;
  }
  function taOverview() {
    const m = marketData(); if (!m) return "";
    const rows = (m.sectors || []).concat(m.regions || []).filter(x => x.ta);
    if (!rows.length) return "";
    const sorted = rows.slice().sort((a, b) => b.ta.score - a.ta.score);
    const cell = x => `<tr data-mkinfo="${esc(x.id)}"><td class="nm"><span class="dot ${TA_CLASS[x.ta.verdict] || ""}"></span>${esc(x.name)}${x.rel ? "" : ` <span class="muted" style="font-size:11px">NOK</span>`}</td><td class="mono ${x.ta.score >= 15 ? "pos" : x.ta.score <= -15 ? "neg" : ""}">${x.ta.score > 0 ? "+" : ""}${x.ta.score}</td><td class="mono ${x.ta.rsi >= 70 ? "neg" : x.ta.rsi <= 30 ? "pos" : ""}">${num(x.ta.rsi, 0)}</td><td class="${x.ta.macd > x.ta.macd_signal ? "pos" : "neg"}">${x.ta.macd > x.ta.macd_signal ? "▲" : "▼"}</td><td class="mono ${sign(x.ta.vs_sma200)}">${pct(x.ta.vs_sma200, true, 0)}</td></tr>`;
    const ob = rows.filter(x => x.ta.rsi >= 70).map(x => x.name), os = rows.filter(x => x.ta.rsi <= 30).map(x => x.name);
    return `<div class="section">${sectionHead("Teknisk oversikt", rows.length)}<p class="hint">Samlet teknisk score (trend + momentum), RSI, MACD (▲ over / ▼ under signallinjen) og avstand til 200-dagers snitt. Trykk på en rad for grafer og alle signaler.</p>
      ${ob.length || os.length ? `<div class="card" style="margin-top:0">${ob.length ? `<p style="margin:0 0 4px"><b>Overkjøpt (RSI over 70):</b> ${esc(ob.join(", "))}</p>` : ""}${os.length ? `<p style="margin:0"><b>Oversolgt (RSI under 30):</b> ${esc(os.join(", "))}</p>` : ""}</div>` : ""}
      <div class="card" style="margin-top:${ob.length || os.length ? 10 : 0}px;padding:6px 4px"><table class="heat"><thead><tr><th></th><th>Score</th><th>RSI</th><th>MACD</th><th>200d</th></tr></thead><tbody>${sorted.map(cell).join("")}</tbody></table></div></div>`;
  }
  function viewMarked() {
    const m = marketData();
    if (!m) return `<div class="empty-card" style="margin-top:14px"><b>Markedsanalysen er ikke kjørt ennå.</b><p>Den lages hver morgen sammen med fondsanalysen.</p></div>`;
    const sect = m.sectors || [];
    let html = `<div class="card mk-head"><div class="badges"><span class="vb big ${REG_CLASS[m.regime] || ""}">${esc(m.regime)}</span><span class="muted" style="font-size:12.5px">per ${fmtDate(m.as_of)}</span></div>
      ${(m.summary || []).map(t => `<p>${esc(t)}</p>`).join("")}</div>`;
    const mac = m.macro || {};
    const tiles = ["vix", "rate10", "brent", "gold", "usdnok", "eurnok"].filter(k => mac[k]).map(k => {
      const x = mac[k], dec = k === "rate10" ? 2 : (k === "usdnok" || k === "eurnok") ? 2 : 0;
      const ch = k === "rate10" ? (isNum(x.abs_1m) ? (x.abs_1m > 0 ? "+" : "") + num(x.abs_1m, 2) + " pp" : "–") : pct(x.chg_1m);
      const chv = k === "rate10" ? x.abs_1m : x.chg_1m;
      return `<div class="mtile" ${k === "usdnok" || k === "eurnok" ? `data-fxpair="${k.slice(0, 3).toUpperCase()}" data-fxscroll="1" style="cursor:pointer"` : ""}><span class="s-l">${esc(x.name)}</span><b class="mono">${num(x.last, dec)}${x.unit === "%" ? nbsp + "%" : ""}</b><small class="mono ${k === "vix" || k === "rate10" ? sign(-chv) : sign(chv)}">${ch} 1M</small>${sparkline(x.spark, 120, 26)}</div>`;
    }).join("");
    if (tiles) html += `<div class="section">${sectionHead("Nøkkeltall")}<div class="mtiles">${tiles}</div></div>`;
    html += fxSection();
    const up = sect.filter(x => x.status === "I vinden" || x.status === "Snur opp").sort((a, b) => (b.rel["3m"] || 0) - (a.rel["3m"] || 0));
    const dn = sect.filter(x => x.status === "Nedgående" || x.status === "Svekkes").sort((a, b) => (a.rel["3m"] || 0) - (b.rel["3m"] || 0));
    const fw = sect.filter(x => x.kind === "sektor").sort((a, b) => b.forward - a.forward).slice(0, 4);
    html += `<div class="section">${sectionHead("I vinden nå", up.length)}${up.length ? `<div class="list">${up.map(sectorRow).join("")}</div>` : `<div class="empty">Ingen sektorer er i tydelig opptrend akkurat nå.</div>`}</div>`;
    html += `<div class="section">${sectionHead("Nedgående", dn.length)}${dn.length ? `<div class="list">${dn.map(sectorRow).join("")}</div>` : `<div class="empty">Ingen sektorer er i tydelig nedtrend.</div>`}</div>`;
    html += `<div class="section">${sectionHead("Best posisjonert fremover")}<p class="hint">Modellens fremover-score (0–100) for de 11 sektorene: momentum siste år, trend, analytikernes kursmål, prising, inntjeningsvekst og andel aksjer i opptrend.</p>
      ${fw.map((x, i) => `<button class="fund fr ${i === 0 ? "v-strong" : "v-buy"}" data-mkinfo="${esc(x.id)}"><span class="su-top fr-top"><span class="rank-no mono">#${i + 1}</span>${stBadge(x.status)}<span class="pill ${scClass(x.forward)}" style="margin-left:auto">${sc(x.forward)}</span></span>
        <span class="fund-name" style="margin-top:6px">${esc(x.name)}</span>
        <span class="fr-key">${esc((x.why_forward || []).concat(x.note ? [x.note] : []).slice(0, 3).join(" · ") || (x.why_now || []).join(" · "))}</span></button>`).join("")}</div>`;
    html += `<div class="section">${sectionHead("Alle sektorer mot S&P 500", sect.length)}<p class="hint">Prosentpoeng bedre (+) eller dårligere (−) enn S&P 500. Trykk på en rad for detaljer.</p>
      <div class="card" style="margin-top:0;padding:6px 4px"><table class="heat"><thead><tr><th></th><th>1M</th><th>3M</th><th>6M</th><th>1Å</th><th>Fr.</th></tr></thead><tbody>
      ${sect.slice().sort((a, b) => (b.rel["3m"] || -9) - (a.rel["3m"] || -9)).map(x => `<tr data-mkinfo="${esc(x.id)}"><td class="nm"><span class="dot ${ST_CLASS[x.status] || ""}"></span>${esc(x.name)}</td>${relCell(x.rel["1m"])}${relCell(x.rel["3m"])}${relCell(x.rel["6m"])}${relCell(x.rel["1y"])}<td class="mono">${sc(x.forward)}</td></tr>`).join("")}
      </tbody></table></div></div>`;
    html += taOverview();
    const rg = m.regions || [];
    if (rg.length) html += `<div class="section">${sectionHead("Regioner i NOK", rg.length)}<div class="card" style="margin-top:0;padding:6px 4px"><table class="heat"><thead><tr><th></th><th>1M</th><th>3M</th><th>6M</th><th>1Å</th></tr></thead><tbody>
      ${rg.map(x => `<tr data-mkinfo="${esc(x.id)}"><td class="nm"><span class="dot ${ST_CLASS[x.status] || ""}"></span>${esc(x.name)}</td>${relCell(x.ret["1m"])}${relCell(x.ret["3m"])}${relCell(x.ret["6m"])}${relCell(x.ret["1y"])}</tr>`).join("")}
      </tbody></table></div></div>`;
    html += `<div class="card"><h3>Slik leses dette</h3><ul class="reasons" style="margin:0;padding-left:18px">
      <li><b>I vinden</b>: over 200-dagers snitt, 50-dagers over 200, og bedre enn S&P 500 siste 3 måneder. <b>Snur opp</b>: fortsatt under 200-dagers snitt, men har tatt seg opp over 50-dagers. <b>Svekkes</b>: i opptrend, men har falt under 50-dagers snitt. <b>Nedgående</b>: under 200-dagers snitt og svakere enn markedet.</li>
      <li><b>Fremover-score</b> veier momentum siste 12 måneder (25 %), trend (15 %), analytikernes kursmål (20 %), prising (15 %), inntjeningsvekst (15 %) og andel aksjer i opptrend (10 %) – de fire siste fra aksjeanalysen i Aksjeradar. Temaer uten egen sektor vurderes bare på kurs.</li>
      <li><b>Markedsregimet</b> teller S&P 500 mot 200- og 50-dagers snitt, andel aksjer i opptrend og uroindeksen VIX.</li>
    </ul></div>
    <p class="note">Dette er en mekanisk analyse av offentlige kurser og nøkkeltall, oppdatert hver morgen. Momentum har historisk hatt en tendens til å vare i noen måneder, men snur ofte brått – og ingen modell vet hvilke sektorer som vinner fremover. Ikke investeringsråd.</p>`;
    return html;
  }
  function openMarketItem(id, push) {
    const x = mkFind(id), m = marketData();
    if (!x) return;
    const isSector = !!x.rel, uv = x.universe, fp = x.forward_parts || {};
    const partRow = (l, v) => `<span class="lbl">${l}</span><span class="bar"><i style="width:${isNum(v) ? Math.max(2, v) : 0}%;${isNum(v) ? "" : "opacity:.3"}"></i></span><span class="val">${isNum(v) ? sc(v) : "–"}</span>`;
    const fundLinks = (x.funds || []).map(fid => fundById(fid)).filter(Boolean);
    showSheet(`
      ${sheetTop(esc(x.name), isSector ? (x.kind === "tema" ? "Tema" : "Sektor") + " · " + esc(x.etf) : "Region i NOK · " + esc(x.etf))}
      <div class="gutter sheet-body">
        <div class="badges" style="margin-top:4px">${stBadge(x.status)}${taBadge(x.ta, true)}${isSector ? `<span class="pill ${scClass(x.forward)}">Fremover ${sc(x.forward)}</span>` : ""}</div>
        ${x.note ? `<p style="margin:10px 0 0">${esc(x.note)}</p>` : ""}
        ${marketChartBlock(id)}
        <div class="levels" style="margin-top:10px">
          <span><i>1 mnd</i><b class="mono ${sign(x.ret["1m"])}">${pct(x.ret["1m"])}</b>${isSector ? `<small class="mono ${sign(x.rel["1m"])}">${pct(x.rel["1m"])} rel.</small>` : ""}</span>
          <span><i>3 mnd</i><b class="mono ${sign(x.ret["3m"])}">${pct(x.ret["3m"])}</b>${isSector ? `<small class="mono ${sign(x.rel["3m"])}">${pct(x.rel["3m"])} rel.</small>` : ""}</span>
          <span><i>1 år</i><b class="mono ${sign(x.ret["1y"])}">${pct(x.ret["1y"])}</b>${isSector ? `<small class="mono ${sign(x.rel["1y"])}">${pct(x.rel["1y"])} rel.</small>` : ""}</span>
          <span><i>Mot 200d</i><b class="mono ${sign(x.trend.vs_sma200)}">${pct(x.trend.vs_sma200)}</b><small>${x.trend.sma50_over_200 ? "50d over 200d" : "50d under 200d"}</small></span>
        </div>
        ${taBlock(x.ta, x.history, id)}
        ${isSector ? `<div class="card"><h3>Fremover-score ${sc(x.forward)}</h3><div class="scores fund-scores">${partRow("Momentum (25 %)", fp.momentum)}${partRow("Trend (15 %)", fp.trend)}${partRow("Analytikere (20 %)", fp.analysts)}${partRow("Prising (15 %)", fp.valuation)}${partRow("Vekst (15 %)", fp.growth)}${partRow("Bredde (10 %)", fp.breadth)}</div>
          ${(x.why_forward || []).length ? `<ul class="vd-why" style="margin-top:8px">${x.why_forward.map(w => `<li>${esc(w)}</li>`).join("")}</ul>` : `<p class="muted" style="margin:8px 0 0;font-size:13px">Temaet har ingen egen sektor i aksjeanalysen – vurdert på kurs alene (manglende deler teller som nøytrale 50).</p>`}</div>` : ""}
        ${uv && (uv.top || []).length ? `<div class="card"><h3>Sterkeste aksjer i sektoren</h3><div class="lines">${uv.top.map(t => `<div class="ln"><span class="t"><span class="mono">${esc(t.ticker)}</span> · ${esc(t.name)}</span><span class="v">${esc(t.verdict || "")} ${sc(t.score)}</span></div>`).join("")}</div><p class="muted" style="font-size:12.5px;margin:8px 0 0">Fra aksjeanalysen i Aksjeradar (${uv.n} aksjer i sektoren).</p></div>` : ""}
        ${fundLinks.length ? `<div class="card"><h3>Fond i appen med denne eksponeringen</h3>${fundLinks.map(f => `<button class="linkbtn" ${f.pick ? `data-pickinfo` : `data-fundinfo`}="${esc(f.id)}" style="display:block;padding:4px 0;text-align:left">${esc(f.name)}${f.owned ? " (ditt)" : ""} – ${esc((f.deposit || {}).action || "")} ›</button>`).join("")}</div>` : ""}
        <p class="note">Mekanisk analyse oppdatert ${fmtDate(m.as_of)}. Ikke investeringsråd.</p>
      </div>`, push, { mkinfo: id });
    bindCharts();
  }

  // ---------- kronekurs med skyvebryter (periode velges fritt, opptil 10 år) ----------
  const fxState = { pair: "USD", a: null, b: null };
  try { fxState.pair = localStorage.getItem("ar.fxpair") || "USD"; } catch (e) { /* ignorer */ }
  const fxCache = {};
  function fxData(pair) {
    const m = marketData(); const raw = m && m.fx && m.fx[pair];
    if (!raw) return null;
    if (!fxCache[pair] || fxCache[pair].raw !== raw) {
      const base = new Date(raw.d0 + "T00:00:00Z").getTime();
      const dates = raw.dd ? raw.dd.map(n => new Date(base + n * 86400000).toISOString().slice(0, 10)) : raw.dates;
      fxCache[pair] = { raw, dates, values: raw.values };
    }
    return fxCache[pair];
  }
  function fxPreset(n, days) {
    const d = fxData(fxState.pair); if (!d) return;
    const last = d.dates[d.dates.length - 1];
    const from = new Date(new Date(last + "T00:00:00Z").getTime() - days * 86400000).toISOString().slice(0, 10);
    let i = d.dates.findIndex(x => x > from); if (i < 0) i = 0;   // referansen = siste kurs på eller før startdatoen, som i de andre grafene
    fxState.a = days >= 99999 ? 0 : Math.max(0, i - 1); fxState.b = d.dates.length - 1; fxState.preset = n;
  }
  function fxWindow() {
    const d = fxData(fxState.pair); if (!d) return null;
    const n = d.dates.length;
    if (fxState.a == null || fxState.b == null || fxState.b >= n) fxPreset("1Å", 366);
    let a = Math.max(0, Math.min(fxState.a, n - 2)), b = Math.max(a + 1, Math.min(fxState.b, n - 1));
    return { d, a, b, n };
  }
  function fxSeries() {
    const w = fxWindow(); if (!w) return { none: true, reason: "Ingen valutadata ennå." };
    const { d, a, b } = w;
    // tynn ut lange perioder til maks ~420 punkter, men behold siste punkt
    const len = b - a + 1, step = Math.max(1, Math.ceil(len / 420));
    const idx = []; for (let i = a; i <= b; i += step) idx.push(i); if (idx[idx.length - 1] !== b) idx.push(b);
    const nok = idx.map(i => d.values[i]), labels = idx.map(i => d.dates[i]);
    // 200-dagers snitt over hele historikken
    const sma = idx.map(i => { if (i < 199) return null; let s_ = 0; for (let k = i - 199; k <= i; k++) s_ += d.values[k]; return s_ / 200; });
    return { kind: "daily", labels, nok, ref: nok[0], idx: null, fx: null, sma, a, b, invert: true, longAxis: (b - a) > 300 };
  }
  const FX_PRESETS = [["1M", 31], ["3M", 92], ["1Å", 366], ["3Å", 1096], ["5Å", 1827], ["Alt", 99999]];
  function fxChartInner() {
    const ser = fxSeries();
    if (ser.none) return `<div data-fchart="fx"><div class="empty">${esc(ser.reason)}</div></div>`;
    const last = ser.nok[ser.nok.length - 1], chg = last / ser.ref - 1;
    return `<div class="chart-box" data-fchart="fx" style="margin-top:0"><div class="chart big" style="margin-top:0">
      <div class="xh-label" data-default="1"><b class="mono">${num(last, last < 3 ? 4 : 2)} kr</b><span class="mono ${sign(-chg)}">${pct(chg)}</span><span class="muted">${fmtDate(ser.labels[0])} ${ser.labels[0].slice(0, 4)} – ${fmtDate(ser.labels[ser.labels.length - 1])} ${ser.labels[ser.labels.length - 1].slice(0, 4)}</span></div>
      ${bigChart(ser, "kr", chartState.sma)}
      <div class="legend"><span><i style="background:${chg > 0 ? "var(--down)" : "var(--up)"}"></i>1 ${esc(fxState.pair)} i kroner</span>${chartState.sma ? `<span><i style="background:var(--warn)"></i>200-dagers snitt</span>` : ""}<span>stigende = svakere krone</span></div>
    </div></div>`;
  }
  function fxStats() {
    const w = fxWindow(); if (!w) return "";
    const { d, a, b } = w, vals = d.values.slice(a, b + 1), last = d.values[d.values.length - 1];
    const hi = Math.max.apply(null, vals), lo = Math.min.apply(null, vals);
    const iHi = a + vals.indexOf(hi), iLo = a + vals.indexOf(lo);
    const all = d.values, rank = all.filter(v => v > last).length / all.length;   // andel dager med dyrere valuta = kronen svakere
    const sma200 = all.length >= 200 ? all.slice(-200).reduce((s_, v) => s_ + v, 0) / 200 : null;
    const avgAll = all.reduce((s_, v) => s_ + v, 0) / all.length;
    const yrs = Math.round((new Date(d.dates[d.dates.length - 1]) - new Date(d.dates[0])) / 3.156e10);
    const strength = rank >= 0.7 ? "sterk" : rank <= 0.3 ? "svak" : "middels";
    return `<div class="levels" style="margin-top:10px">
        <span><i>Endring</i><b class="mono ${sign(-(d.values[b] / d.values[a] - 1))}">${pct(d.values[b] / d.values[a] - 1)}</b><small>i perioden</small></span>
        <span><i>Høyest</i><b class="mono">${num(hi, hi < 3 ? 4 : 2)}</b><small>${fmtDate(d.dates[iHi])} ${d.dates[iHi].slice(2, 4)}</small></span>
        <span><i>Lavest</i><b class="mono">${num(lo, lo < 3 ? 4 : 2)}</b><small>${fmtDate(d.dates[iLo])} ${d.dates[iLo].slice(2, 4)}</small></span>
        <span><i>Mot 200d</i><b class="mono ${sign(sma200 ? -(last / sma200 - 1) : null)}">${sma200 ? pct(last / sma200 - 1) : "–"}</b><small>snitt ${sma200 ? num(sma200, sma200 < 3 ? 4 : 2) : "–"}</small></span>
      </div>
      <p style="margin:10px 0 0;font-size:14px;line-height:1.5">Kronen er <b>${strength}</b> mot ${esc(d.raw.name.toLowerCase())} nå: den har vært svakere enn i dag på <b>${pct(rank, false, 0)}</b> av dagene de siste ${yrs} årene (snitt ${num(avgAll, avgAll < 3 ? 4 : 2)} kr).
      ${rank >= 0.6 ? "En sterk krone gir flere utenlandske andeler per krone – gunstig for nye kjøp i utenlandske fond, men utenlandske fond du allerede eier er verdt mindre i kroner." : rank <= 0.4 ? "En svak krone løfter verdien av utenlandske fond målt i kroner, men gjør nye kjøp dyrere." : ""}</p>`;
  }
  function fxSection() {
    const m = marketData(); if (!m || !m.fx || !Object.keys(m.fx).length) return "";
    if (!m.fx[fxState.pair]) fxState.pair = Object.keys(m.fx)[0];
    const w = fxWindow(); const n = w ? w.n : 2;
    return `<div class="section" id="fx-section">${sectionHead("Kronekurs")}
      <div class="seg small" style="margin-bottom:8px">${Object.entries(m.fx).map(([k, x]) => `<button data-fxpair="${esc(k)}" aria-pressed="${fxState.pair === k}">${esc(x.flag || "")} ${esc(k)}</button>`).join("")}</div>
      <div class="ranges" style="margin-bottom:8px">${FX_PRESETS.map(([l, dd]) => `<button data-fxpreset="${l}" data-days="${dd}" aria-pressed="${fxState.preset === l}">${l}</button>`).join("")}</div>
      <div id="fx-chart">${fxChartInner()}</div>
      <div class="dual" aria-label="Velg periode">
        <div class="dual-track"><i id="fx-fill" style="left:${(w.a / (n - 1) * 100).toFixed(2)}%;right:${(100 - w.b / (n - 1) * 100).toFixed(2)}%"></i></div>
        <input type="range" id="fx-a" min="0" max="${n - 1}" value="${w.a}" aria-label="Fra dato">
        <input type="range" id="fx-b" min="0" max="${n - 1}" value="${w.b}" aria-label="Til dato">
      </div>
      <div class="dual-lbl"><span id="fx-la">${fmtDate(w.d.dates[w.a])} ${w.d.dates[w.a].slice(0, 4)}</span><span class="muted">dra i håndtakene for å velge periode</span><span id="fx-lb">${fmtDate(w.d.dates[w.b])} ${w.d.dates[w.b].slice(0, 4)}</span></div>
      <div id="fx-stats">${fxStats()}</div>
      <label class="chip ${chartState.sma ? "on" : ""}" data-fsma="1" style="display:inline-block;margin-top:10px;cursor:pointer">200d-snitt</label>
    </div>`;
  }
  function fxRefresh() {
    const c = $("#fx-chart"), st = $("#fx-stats"), w = fxWindow();
    if (c) c.innerHTML = fxChartInner();
    if (st) st.innerHTML = fxStats();
    if (w) {
      const n = w.n, f = $("#fx-fill"), la = $("#fx-la"), lb = $("#fx-lb"), ia = $("#fx-a"), ib = $("#fx-b");
      if (f) { f.style.left = (w.a / (n - 1) * 100).toFixed(2) + "%"; f.style.right = (100 - w.b / (n - 1) * 100).toFixed(2) + "%"; }
      if (la) la.textContent = `${fmtDate(w.d.dates[w.a])} ${w.d.dates[w.a].slice(0, 4)}`;
      if (lb) lb.textContent = `${fmtDate(w.d.dates[w.b])} ${w.d.dates[w.b].slice(0, 4)}`;
      if (ia && +ia.value !== w.a) ia.value = w.a;
      if (ib && +ib.value !== w.b) ib.value = w.b;
    }
    document.querySelectorAll("[data-fxpreset]").forEach(x => x.setAttribute("aria-pressed", String(fxState.preset === x.dataset.fxpreset)));
    bindCharts();
  }

  // ---------- fane: Utvalgt (særlig interessante fond – kuratert liste med kilder, målt løpende) ----------
  function pickCard(f) {
    const d = f.deposit || {}, lg = f.long || {};
    return `<button class="fund fr pick ${DEP_CLASS[d.code] || ""}" data-pickinfo="${esc(f.id)}">
      <span class="su-top fr-top">${depBadge(d)}<span class="pill ${scClass(f.attr_score)}" title="Attraktivitet nå" style="margin-left:auto">${sc(f.attr_score)}</span></span>
      <span class="fr-head"><span class="fund-name" style="margin-top:6px">${esc(f.name)}</span>${f.history && f.history.nok ? (() => { const h6 = f.history.nok.slice(-130); const c6 = h6[h6.length - 1] / h6[0] - 1; return `<span class="fr-spark">${sparkline(h6, 90, 30)}<small class="mono ${sign(c6)}">${pct(c6)} 6M</small></span>`; })() : ""}</span>
      <span class="fr-key" style="font-size:12px;margin-top:2px">${esc(f.provider || "")}${f.manager && !/team|Management/.test(f.manager) ? " · " + esc(f.manager) : ""}</span>
      ${f.headline ? `<span class="fr-key">${esc(f.headline)}</span>` : ""}
      <span class="levels" style="margin-top:8px">
        <span><i>Inngang</i><b style="font-size:12px;white-space:normal;line-height:1.25">${esc(f.level)}</b></span>
        <span><i>Fra topp</i><b class="mono ${sign(f.dd_52w)}">${pct(f.dd_52w)}</b></span>
        <span><i>Marked 5 år</i><b class="mono ${sign(lg.ann_5y)}">${pct(lg.ann_5y)}</b><small>årlig, NOK</small></span>
        <span><i>Kostnad</i><b style="font-size:12.5px;white-space:normal;line-height:1.2">${esc(/^\d/.test(f.fee || "") ? f.fee.replace(/ per år.*/, "").replace(/–[\d,]+/, "") : "–")}</b><small>per år</small></span>
      </span>
      <span class="fr-more">Hvorfor dette fondet ›</span>
    </button>`;
  }
  function viewUtvalgt() {
    const pk = picksData();
    if (!pk.list.length) return `<div class="empty-card" style="margin-top:14px"><b>Ingen utvalgte fond ennå.</b><p>Listen settes opp i config.yaml under <span class="mono">picks</span> og fylles ved neste daglige kjøring.</p></div>`;
    let html = `<p class="hint" style="margin-top:12px">Fond som skiller seg ut med anerkjente forvaltere, sterk historikk eller eksponering mot sektorer og økonomier med høy forventet vekst. Fakta er hentet fra fondenes egne sider (sjekket ${fmtDate(pk.checked)}); tallene for <i>nå</i> regnes ut hver morgen. Sortert etter hvor attraktivt det er å kjøpe akkurat nå.</p>`;
    const cats = pk.categories || {};
    for (const [k, label] of Object.entries(cats)) {
      const items = pk.list.filter(f => f.category === k);
      if (!items.length) continue;
      html += `<div class="section">${sectionHead(esc(label), items.length)}${items.map(pickCard).join("")}</div>`;
    }
    html += `<p class="note">Dette er en kuratert liste til inspirasjon, ikke en anbefaling om å kjøpe. Flere av forvalterne med best historikk har gjort det svakere enn indeksen de siste årene – det står under hvert fond. «Marked 5 år» er utviklingen i ETF-en fondet måles mot, ikke fondets egen avkastning. Ikke investeringsråd.</p>`;
    return html;
  }
  function openPick(id, push) {
    const f = fundById(id);
    if (!f) return;
    const d = f.deposit || {}, lg = f.long || {}, an = f.analysis || {};
    const concl = (an.sections || []).find(x => x.h === "Konklusjon");
    showSheet(`
      ${sheetTop(esc(f.name), esc(f.category_label || "Utvalgt fond"))}
      <div class="gutter sheet-body">
        <div class="badges" style="margin-top:4px">${depBadge(d, true)}</div>
        <div class="badges" style="margin-top:8px"><span class="vb ${LEVEL_CLASS[f.level] || ""}">Inngang · ${esc(f.level)}</span>${f.attr_verdict ? `<span class="vb ${AV[f.attr_verdict]}">Attraktivitet · ${esc(f.attr_verdict)} ${sc(f.attr_score)}</span>` : ""}</div>
        ${f.headline ? `<p style="margin:12px 0 0;font-size:15px;line-height:1.5">${esc(f.headline)}</p>` : ""}
        <div class="card"><h3>Fakta</h3><dl class="kv one" style="margin:0">
          <div><dt>Forvalter</dt><dd class="txt">${esc(f.manager || "–")}</dd></div>
          <div><dt>Selskap</dt><dd class="txt">${esc(f.provider || "–")}</dd></div>
          <div><dt>Kostnad</dt><dd class="txt">${esc(f.fee || "–")}</dd></div>
          <div><dt>Historikk</dt><dd class="txt">${esc(f.track || "–")}</dd></div>
        </dl></div>
        ${(f.why || []).length ? `<div class="card"><h3>Hvorfor interessant</h3><ul class="reasons" style="margin:0;padding-left:18px">${f.why.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
        ${(f.risks || []).length ? `<div class="card"><h3>Verdt å vite</h3><ul class="reasons" style="margin:0;padding-left:18px">${f.risks.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
        <div class="section">${sectionHead("Markedet fondet måles mot – " + esc(f.proxy))}
          <div class="levels">
            <span><i>3 år</i><b class="mono ${sign(lg.ann_3y)}">${pct(lg.ann_3y)}</b><small>årlig, NOK</small></span>
            <span><i>5 år</i><b class="mono ${sign(lg.ann_5y)}">${pct(lg.ann_5y)}</b><small>globalt ${pct(lg.global_ann_5y)}</small></span>
            <span><i>10 år</i><b class="mono ${sign(lg.ann_10y)}">${pct(lg.ann_10y)}</b><small>årlig, NOK</small></span>
            <span><i>Verste fall</i><b class="mono neg">${pct(lg.max_dd_5y)}</b><small>siste 5 år</small></span>
          </div>
          ${fundChartBlock(f)}
        </div>
        <div class="card"><h3>Kjøpe nå?</h3><p style="margin:0">${esc(concl ? concl.t : d.summary || "")}</p></div>
        <button class="linkbtn" data-fundinfo="${esc(f.id)}" style="padding:0;margin-top:6px">Les hele dagens analyse ›</button>
        ${(f.sources || []).length ? `<div class="card"><h3>Kilder</h3><ul class="reasons" style="margin:0;padding-left:18px">${f.sources.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a></li>`).join("")}</ul><p class="muted" style="font-size:12.5px;margin:8px 0 0">Fakta sjekket ${fmtDate(picksData().checked)}. Fondets egen avkastning kan avvike fra markedet det måles mot.</p></div>` : ""}
        <p class="note">Kuratert til inspirasjon – ikke en kjøpsanbefaling og ikke investeringsråd. Spre gjerne nye kjøp over tid.</p>
      </div>`, push, { pickinfo: id });
    bindCharts();
  }

  // ---------- fane: Fond (rangering) ----------
  function viewFond() {
    const fs = fundsData();
    if (!fs.length) return `<div class="empty-card" style="margin-top:16px"><b>Ingen fond er satt opp.</b><p>Fond kobles til en indeks-ETF i config.yaml under <span class="mono">funds.list</span>.</p></div>`;
    const sorted = fs.slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
    let html = `<p class="hint" style="margin-top:12px">Hvert fond følges via en ETF som speiler samme indeks, omregnet til NOK med dagens valutakurs. Rangeringen sier hvor attraktivt det er å sette <i>nye</i> penger i fondet nå – relativt til de andre fondene i listen.</p>`;
    html += `<div class="section">${sectionHead("Rangering etter attraktivitet", sorted.length)}${sorted.map(f => fundCard(f, false)).join("")}</div>`;
    const th = state.data.funds.thresholds || {};
    html += `<div class="card"><h3>Slik vurderes fondene</h3><ul class="reasons" style="margin:0;padding-left:18px">
      <li><b>Attraktivitet</b> (0–100) veier fire deler: <b>Inngang</b> 20 % (hvor «på salg» fondet er i NOK, som bonus), <b>Trend</b> 35 % (over 200-dagers snitt, 50-dagers over 200, positive 3 mnd, 1 år mot globalt indeksfond), <b>Sektor/marked</b> 30 % (andel aksjer i opptrend, snittscore og andel kjøpsanbefalinger i aksjeanalysen for den sektoren/børsen) og <b>Risiko/prising</b> 15 % (årlige svingninger og forventet P/E mot hele universet). ≥ 60 = Attraktiv, ≥ 45 = Nøytral.</li>
      <li><b>Inngangsscore</b> (0–100): fall fra 52-ukers topp i NOK (20 % = fullt utslag), avstand under 200-dagers snitt, RSI, og hvor sterk kronen er mot sitt 200-dagers snitt i fondets valuta (sterk krone = billigere inngang).</li>
      <li><b>Gunstig</b> = score ≥ 45 eller fall ≥ ${pct(-(th.good_drawdown || -0.08), false, 0)} fra topp. <b>Svært gunstig</b> = score ≥ 70 eller fall ≥ ${pct(-(th.strong_drawdown || -0.15), false, 0)}. <b>Dyr</b> = nær topp, langt over 200d-snitt og svak krone.</li>
      <li><b>Innskuddsrådet</b> kombinerer inngang og attraktivitet: Svært gunstig inngang gir «Ekstrainnskudd anbefales» (med mindre trend og sektor er svake), Gunstig gir «Ekstrainnskudd anbefales» ved attraktiv trend ellers «Vurder», Nøytral gir «Fortsett vanlig sparing», Dyr gir «Avvent». Rådene gjelder nye penger – de sier aldri «selg», fordi fondssparing er langsiktig og salg utløser skatt.</li>
      <li>Valutasikrede fond vurderes uten valutaeffekt. Norske fond: valutaen nøytraliseres når ETF-en regnes om til NOK.</li>
    </ul></div>
    <p class="note">Rangeringen er en mekanisk sammenligning – den vet ikke hva som skjer i morgen. En sunn fondsportefølje har et bredt globalt indeksfond som kjerne og sektor-/regionsfond som mindre satellitter uansett hva rangeringen sier denne uken. Et fall kan fortsette. Ikke investeringsråd. ETF-ene avviker litt fra fondene (honorar, én dags forsinkelse i andelskurs).</p>`;
    return html;
  }

  // ---------- fane: Mer ----------
  function viewMer() {
    let html = `<div class="section" style="margin-top:14px"><div class="list">
      <button class="row menu" id="push-menu"><span class="l"><span class="l1"><span class="tick" style="font-family:var(--font-ui)">Push-varsler</span></span><span class="l2"><span class="info" style="font-family:var(--font-ui)">Få dagens råd på låseskjermen – oppsett på to minutter</span></span></span><span class="mid"></span><span class="r">›</span></button>
      <button class="row menu" id="pf-backup"><span class="l"><span class="l1"><span class="tick" style="font-family:var(--font-ui)">Sikkerhetskopi</span></span><span class="l2"><span class="info" style="font-family:var(--font-ui)">Flytt de registrerte fondsverdiene til en annen telefon</span></span></span><span class="mid"></span><span class="r">›</span></button>
      <button class="row menu" id="info-menu"><span class="l"><span class="l1"><span class="tick" style="font-family:var(--font-ui)">Om Aksjeradar</span></span><span class="l2"><span class="info" style="font-family:var(--font-ui)">Hvordan rådene og estimatene regnes ut</span></span></span><span class="mid"></span><span class="r">›</span></button>
    </div></div>`;
    html += `<div class="section">${sectionHead("Månedsrapporter", ((state.data.funds || {}).reports || []).length)}${monthReports()}</div>`;
    html += `<div class="section">${sectionHead("Logg – slik har rådene utviklet seg", fundJournal().length)}<p class="hint">Ett innslag per børsdag for fondene dine. «Endret» markerer dagene rådet skiftet.</p>${fundJournalList(21)}</div>`;
    return html;
  }

  // ---------- fane: Markedsutsikter (analysehusenes forventninger til neste år, og fond som dekker dem) ----------
  // Kursmål og vurderinger er samlet inn for hånd (config.yaml → outlook) og datert; nivåer og avstand til målene regnes ut hver morgen.
  const outlookData = () => (state.data && state.data.funds && state.data.funds.outlook) || null;
  const UMODES = [["markeder", "Markeder"], ["sektorer", "Sektorer"], ["fond", "Fond"], ["om", "Om tallene"]];
  let umode = "markeder";
  try { umode = localStorage.getItem("ar.umode") || umode; } catch (e) { /* ignorer */ }
  if (!UMODES.some(m => m[0] === umode)) umode = "markeder";
  const olIx = id => ((outlookData() || {}).indices || []).find(x => x.id === id) || null;
  const lvl = x => (isNum(x) ? num(x, Math.abs(x) < 100 ? 2 : 0) : "–");
  const ca = ix => (ix && ix.approx ? "ca." + nbsp : "");
  const caS = ix => (ix && ix.approx ? `<small class="ol-ca">ca.</small>` : "");
  // Utvikling «hittil i år» – og hele fjoråret de tre første månedene av et nytt år, når årets tall sier lite
  function olYr(ix) {
    const y = (ix && ix.ytd_year) || (((outlookData() || {}).year || 0) - 1);
    const early = !!ix && isNum(ix.prev) && !!ix.last_date && +ix.last_date.slice(5, 7) <= 3;
    return early ? { v: ix.prev, lab: `i ${y - 1}`, tile: String(y - 1), sub: "hele året", extra: isNum(ix.ytd) ? `${ca(ix)}${pct(ix.ytd)} hittil i ${y}` : "" }
      : { v: ix ? ix.ytd : null, lab: `hittil i ${y}`, tile: String(y), sub: "hittil i år", extra: "" };
  }
  const OL_REGKEY = { "Fremvoksende markeder": "Fremvoksende" };     // navn i fanen → nøkkel i fondenes regionsfordeling
  const olRegKey = r => OL_REGKEY[r] || r;
  function olSrc(ids) {
    const S = (outlookData() || {}).sources || {}, seen = {};
    const a = (Array.isArray(ids) ? ids : ids ? [ids] : []).map(id => S[id]).filter(s => s && !seen[s.name] && (seen[s.name] = 1))
      .map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`);
    return a.length ? `<span class="ol-src">Kilde: ${a.join(" · ")}</span>` : "";
  }
  function olFund(fd) {
    const f = fundById(fd.id || fd.pick || fd.cat);
    const name = fd.name || (f && f.name) || "";
    if (!name) return "";
    const own = !!(fd.id && f && f.owned), pick = !!(fd.pick && f);
    const attr = pick ? ` data-pickinfo="${esc(fd.pick)}"` : f ? ` data-fundinfo="${esc(f.id)}"` : "";
    const tag = attr ? "button" : "span";
    return `<${tag} class="ol-fund${own ? " own" : ""}"${attr}><span class="ol-fn"><b>${esc(name)}</b>${own ? `<span class="vb own">Du eier</span>` : pick ? `<span class="vb v-hold">Utvalgt</span>` : ""}</span>${fd.note ? `<small>${esc(fd.note)}</small>` : ""}</${tag}>`;
  }
  const olFunds = list => (list && list.length ? `<div class="ol-funds">${list.map(olFund).join("")}</div>` : "");
  // Hvor mye av porteføljen ligger i hver region og sektor (bruker verdiene som er registrert på denne enheten)
  function olExposure() {
    const ests = estimates(), tot = ests.reduce((a, x) => a + x.e.now, 0);
    if (!ests.length || !tot) return null;
    const reg = {}, sec = {}, w = {}; let secCov = 0, nok = 0;
    ests.forEach(({ h, e }) => {
      const sh = e.now / tot; w[h.id] = (w[h.id] || 0) + sh;
      if ((e.f.exposure || {}).currency === "NOK" || e.f.fx_relevant === false || e.f.hedged) nok += sh;
      const r = fundRegions(e.f);
      if (r) for (const [k, v] of Object.entries(r)) reg[k] = (reg[k] || 0) + sh * v;
      const hs = e.f.holdings && e.f.holdings.sectors;
      if (hs) { const sum = Object.values(hs).reduce((a, v) => a + v, 0) || 1; secCov += sh; for (const [k, v] of Object.entries(hs)) sec[k] = (sec[k] || 0) + sh * v / sum; }
    });
    if (secCov > 0) for (const k of Object.keys(sec)) sec[k] /= secCov;
    return { reg, sec, w, secCov, fxShare: 1 - nok };
  }
  // Regnestykke: fondets regionsvekter × avstanden opp til median-kursmålet for hver region
  function olFundScenario(f, o) {
    const r = fundRegions(f); if (!r) return { v: null, cov: 0 };
    let cov = 0, sum = 0;
    for (const [k, wt] of Object.entries(r)) { const ix = olIx((o.region_index || {})[k]); if (ix && isNum(ix.up_median)) { cov += wt; sum += wt * ix.up_median; } }
    return cov >= 0.5 ? { v: sum / cov, cov } : { v: null, cov };
  }
  const OL_MIN = -0.15, OL_MAX = 0.30;
  const olX = v => (Math.min(OL_MAX, Math.max(OL_MIN, v)) - OL_MIN) / (OL_MAX - OL_MIN) * 100;
  function olAxis(ix) {
    if (!isNum(ix.up_median)) return "";
    const ups = (ix.targets || []).map(t => t.upside).filter(isNum);
    const lo = isNum(ix.up_low) ? ix.up_low : ups.length ? Math.min.apply(null, ups.concat([ix.up_median])) : ix.up_median;
    const hi = isNum(ix.up_high) ? Math.max(ix.up_high, ix.up_median) : ix.up_median;
    const a = olX(lo), b = olX(hi);
    return `<span class="ol-axis"><i class="band" style="left:${a.toFixed(1)}%;width:${Math.max(1.5, b - a).toFixed(1)}%"></i><i class="z" style="left:${olX(0).toFixed(1)}%"></i><i class="med ${sign(ix.up_median)}" style="left:${olX(ix.up_median).toFixed(1)}%"></i></span>`;
  }
  function olRow(ix) {
    const has = isNum(ix.up_median), yr = olYr(ix);
    const one = has && ix.n === 1 && (ix.targets || []).length === 1;
    const sub = one ? `${esc(ix.short || ix.name)} · ${esc(ix.targets[0].house)}: ${lvl(ix.median)}` : has ? `${esc(ix.short || ix.name)} · ${ix.n} hus · median ${lvl(ix.median)}` : `${esc(ix.short || ix.name)} · ingen publiserte kursmål`;
    const span = has && isNum(ix.up_low) && isNum(ix.up_high) && ix.n > 1 ? `spenn ${pct(ix.up_low, true, 0)} til ${pct(ix.up_high, true, 0)}` : has && ix.survey && isNum(ix.up_high) ? `høyeste kjente ${pct(ix.up_high, true, 0)}` : "";
    return `<button class="ol-row" data-olinfo="${esc(ix.id)}">
      <span class="ol-top"><span class="ol-name"><b>${esc(ix.region)}</b><small>${sub}</small></span>
        <span class="ol-up mono ${has ? sign(ix.up_median) : "muted"}">${has ? caS(ix) + pct(ix.up_median) : "–"}</span></span>
      ${olAxis(ix)}
      <span class="ol-sub"><span>${isNum(yr.v) ? `${yr.lab.charAt(0).toUpperCase() + yr.lab.slice(1)}: <b class="mono ${sign(yr.v)}">${ca(ix)}${pct(yr.v)}</b>` : ""}</span><span>${span}</span></span>
    </button>`;
  }
  function olViewCell(v) {
    return v == null ? `<span class="ol-v z">–</span>` : v > 0 ? `<span class="ol-v p" title="Overvekt">▲</span>` : v < 0 ? `<span class="ol-v n" title="Undervekt">▼</span>` : `<span class="ol-v z" title="Nøytral">●</span>`;
  }
  function olMarkeder(o) {
    const yr = o.year, prim = (o.indices || []).filter(x => x.primary);
    const ranked = prim.filter(x => isNum(x.up_median)).sort((a, b) => b.up_median - a.up_median);
    const rest = prim.filter(x => !isNum(x.up_median));
    const spx = olIx("spx"), lead = [];
    if (spx && isNum(spx.up_median)) lead.push(`Analysehusene venter oppgang i ${yr}: median-kursmålet for S&P 500 er <b>${lvl(spx.median)}</b> (${spx.n} hus) – <b>${pct(spx.up_median)}</b> fra dagens nivå.${spx.n_below ? ` ${spx.n_below} av ${spx.n} venter at indeksen ender lavere enn i dag.` : ""}`);
    if (ranked.length >= 3) { const a = ranked[0], b = ranked[1], z = ranked[ranked.length - 1]; lead.push(`Størst avstand opp til kursmålene: ${esc(a.region)} (${ca(a)}${pct(a.up_median, true, 0)}) og ${esc(b.region)} (${ca(b)}${pct(b.up_median, true, 0)}). Minst: ${esc(z.region)} (${ca(z)}${pct(z.up_median, true, 0)}).`); }
    let html = `<div class="card mk-head"><div class="badges"><span class="vb big v-buy">Kort fortalt</span><span class="muted" style="font-size:12.5px">nivåer per ${fmtDate(o.as_of)}</span></div>
      <ul class="reasons ol-lead">${lead.map(t => `<li>${t}</li>`).concat((o.summary || []).map(t => `<li>${esc(t)}</li>`)).join("")}</ul></div>`;
    // Avstand opp til kursmålene
    html += `<div class="section">${sectionHead("Hvor mye oppgang venter analytikerne?")}<p class="hint">Avstand fra dagens indeksnivå til median-kursmålet for utgangen av ${yr}. Feltet viser spennet mellom husene, streken medianen. Trykk på en rad for å se alle kursmålene.</p>
      <div class="ol-list"><div class="ol-axis-h"><span style="left:0">−15 %</span><span style="left:${olX(0).toFixed(1)}%">i dag</span><span style="left:${olX(0.15).toFixed(1)}%">+15 %</span><span style="left:100%">+30 %</span></div>
      ${ranked.concat(rest).map(olRow).join("")}</div>
      <p class="ol-foot">Kursmålene gjelder indeksene i lokal valuta, uten utbytte, kostnader og kronekurs. «ca.» betyr at indeksnivået er anslått.</p></div>`;
    // Inntjeningsvekst
    const E = o.earnings || {}, er = E.rows || [], emax = Math.max.apply(null, er.map(r => r.y1).concat([1]));
    if (er.length) {
      html += `<div class="section">${sectionHead("Ventet inntjeningsvekst " + yr)}<p class="hint">Hvor mye selskapenes overskudd per aksje ventes å vokse. Over tid er det inntjeningen som driver kursene.</p>
        <div class="card" style="margin-top:0"><div class="dist">${er.map(r => `<div class="drow"><span class="dl">${esc(r.region)}<small>${esc(r.index)}</small></span><span class="db"><i style="width:${Math.max(2, r.y1 / emax * 100).toFixed(1)}%"></i></span><span class="dv mono">+${num(r.y1, 0)}${nbsp}%<small>${yr - 1}: +${num(r.y0, 0)}${nbsp}%</small></span></div>`).join("")}</div>
        <p class="ol-foot">Anslag fra ${esc(E.by || "")} – samme kilde for alle regionene, så tallene kan sammenlignes.${olSrc(E.src)}</p>
        ${(E.spx || []).length ? `<h3 style="margin-top:14px">S&P 500 i ${yr} – husene er uenige</h3><div class="chips">${E.spx.map(x => `<span class="chip"><b class="mono">+${num(x.v, x.v % 1 ? 1 : 0)}${nbsp}%</b> ${esc(x.house)}</span>`).join("")}</div>` : ""}
        ${(E.notes || []).length ? `<ul class="reasons ol-notes">${E.notes.map(n => `<li>${esc(n.t)}${olSrc(n.src)}</li>`).join("")}</ul>` : ""}</div></div>`;
    }
    // Husenes syn på regionene
    const V = o.views || {}, VH = V.houses || [];
    if (VH.length) {
      html += `<div class="section">${sectionHead("Hva mener husene om regionene?")}<div class="card" style="margin-top:0;padding:8px 6px 12px">
        <table class="heat plain ol-views"><thead><tr><th></th>${VH.map(h => `<th>${esc(h.short || h.name)}</th>`).join("")}</tr></thead><tbody>
        ${(V.regions || []).map(r => `<tr><td class="nm">${esc(r)}</td>${VH.map(h => `<td>${olViewCell((h.v || {})[r])}</td>`).join("")}</tr>`).join("")}</tbody></table>
        <div class="ol-leg"><span><span class="ol-v p">▲</span> overvekt</span><span><span class="ol-v z">●</span> nøytral</span><span><span class="ol-v n">▼</span> undervekt</span><span>– ikke oppgitt</span></div>
        ${(V.notes || []).length ? `<ul class="reasons ol-notes" style="padding-right:8px">${V.notes.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
        <p class="ol-foot" style="margin-left:8px">${VH.map(h => `${esc(h.name)} ${fmtDate(h.date)}`).join(" · ")}${olSrc(VH.map(h => h.src))}</p></div></div>`;
    }
    const SC = o.scenarios;
    if (SC && (SC.rows || []).length) {
      html += `<div class="section">${sectionHead("Utfallsrom – " + esc(SC.by || ""))}<div class="card" style="margin-top:0"><div class="lines">${SC.rows.map(r => `<div class="ln"><span class="d" style="width:44px">${num(r.p, 0)}${nbsp}%</span><span class="t">${esc(r.name)}</span><span class="v">${esc(r.ret)}</span></div>`).join("")}</div>
        <p class="ol-foot">Sannsynlighet og avkastning i aksjemarkedet de neste tolv månedene, slik banken selv anslår det.${olSrc(SC.src)}</p></div></div>`;
    }
    html += olNorge(o);
    return html;
  }
  function olNorge(o) {
    const N = o.norway || {}, m = marketData(), mac = (m && m.macro) || {}, ose = olIx("osebx");
    const brent = mac.brent && mac.brent.last, eurnok = mac.eurnok && mac.eurnok.last, usdnok = mac.usdnok && mac.usdnok.last;
    const eurusd = isNum(eurnok) && isNum(usdnok) ? eurnok / usdnok : null;
    const tiles = [];
    const oy = olYr(ose);
    if (ose && isNum(oy.v)) tiles.push(`<span><i>Oslo Børs ${oy.tile}</i><b class="mono ${sign(oy.v)}">${pct(oy.v)}</b><small>${oy.sub}</small></span>`);
    if (isNum(brent)) tiles.push(`<span><i>Brent-olje</i><b class="mono">${num(brent, 0)}${nbsp}$</b><small>per fat nå</small></span>`);
    if (isNum(eurnok)) tiles.push(`<span><i>EUR/NOK</i><b class="mono">${num(eurnok, 2)}</b><small>nå</small></span>`);
    if (isNum(N.policy_rate)) tiles.push(`<span><i>Styringsrente</i><b class="mono">${num(N.policy_rate, 1)}${nbsp}%</b><small>Norges Bank</small></span>`);
    let html = `<div class="section">${sectionHead("Norge og kronen")}<div class="card" style="margin-top:0">
      ${tiles.length ? `<div class="levels two" style="margin-top:0">${tiles.join("")}</div>` : ""}
      ${(N.notes || []).length ? `<ul class="reasons ol-notes">${N.notes.map(n => `<li>${esc(n.t)}${olSrc(n.src)}</li>`).join("")}</ul>` : ""}`;
    const oil = o.oil || [];
    if (oil.length) html += `<h3 style="margin-top:14px">Oljeprisen ventes ned</h3><div class="lines">${oil.map(x => `<div class="ln"><span class="t">${esc(x.house)} <span class="muted">· ${esc(x.when)}</span></span><span class="v">${num(x.v, 0)}${nbsp}$${isNum(brent) ? ` <b class="${sign(x.v / brent - 1)}">${pct(x.v / brent - 1, true, 0)}</b>` : ""}</span></div>`).join("")}</div>${olSrc(oil.map(x => x.src))}`;
    const fx = o.fx || [], en = fx.filter(x => x.pair === "EURNOK"), eu = fx.filter(x => x.pair === "EURUSD");
    if (fx.length) {
      const line = (x, now, d) => `<div class="ln"><span class="t">${esc(x.house)} <span class="muted">· ${esc(x.when)}</span></span><span class="v">${num(x.v, 2)}${isNum(now) ? ` <b class="muted">${pct(x.v / now - 1, true, d)}</b>` : ""}</span></div>`;
      html += `<h3 style="margin-top:14px">Kronen – analytikerne er uenige</h3>
        ${en.length ? `<p class="ol-foot" style="margin-top:0">Euro i kroner${isNum(eurnok) ? ` (nå ${num(eurnok, 2)})` : ""}. Lavere tall betyr sterkere krone.</p><div class="lines">${en.map(x => line(x, eurnok, 1)).join("")}</div>` : ""}
        ${eu.length ? `<p class="ol-foot">Dollar per euro${isNum(eurusd) ? ` (nå ${num(eurusd, 3)})` : ""}. Høyere tall betyr svakere dollar.</p><div class="lines">${eu.map(x => line(x, eurusd, 1)).join("")}</div>` : ""}`;
      if (en.length && eu.length && isNum(usdnok)) {
        const lo = Math.min.apply(null, en.map(x => x.v)) / Math.max.apply(null, eu.map(x => x.v)), hi = Math.max.apply(null, en.map(x => x.v)) / Math.min.apply(null, eu.map(x => x.v));
        const ex = olExposure();
        html += `<p style="margin-top:10px"><b>Hva det betyr:</b> Settes prognosene sammen, havner dollaren et sted mellom ${num(lo, 2)} og ${num(hi, 2)} kroner, mot ${num(usdnok, 2)} i dag – fra ${pct(lo / usdnok - 1, true, 0)} til ${pct(hi / usdnok - 1, true, 0)}. ${ex ? `${pct(ex.fxShare, false, 0)} av porteføljen din er i utenlandsk valuta. ` : ""}En sterkere krone trekker ned verdien av utenlandske fond målt i kroner, like mye som kronen styrker seg – uansett hva børsene gjør.</p>`;
      }
      html += olSrc(fx.map(x => x.src));
    }
    return html + `</div></div>`;
  }
  function olSektorer(o) {
    const H = o.sector_houses || [], m = marketData(), ex = olExposure();
    const hn = id => (H.find(h => h.id === id) || {}).name || id;
    const rows = (o.sectors || []).map(s => { const v = Object.entries(s.views || {}); return { s, v, pos: v.filter(x => x[1] > 0).length, neg: v.filter(x => x[1] < 0).length, net: v.reduce((a, x) => a + x[1], 0) }; })
      .sort((a, b) => b.net - a.net || b.pos - a.pos);
    const verdict = r => r.net >= 3 ? ["Bred støtte", "v-strong"] : r.net > 0 ? ["Positiv", "v-buy"] : r.net <= -2 ? ["Minst støtte", "v-avoid"] : r.net < 0 ? ["Lite støtte", "v-wait"] : r.pos || r.neg ? ["Delte meninger", "v-hold"] : ["Nøytral", "v-hold"];
    let html = `<p class="hint" style="margin-top:12px">Sortert etter hvor mange analysehus som er positive til sektoren for ${o.year}. «Nå» viser hvordan sektoren faktisk går på børsen, hentet fra Marked-fanen – forventning og kursutvikling peker ikke alltid samme vei.</p>`;
    html += rows.map((r, i) => {
      const s = r.s, [vt, vc] = verdict(r), live = m ? (m.sectors || []).find(x => x.id === s.id) : null;
      const chips = r.v.slice().sort((a, b) => b[1] - a[1]).map(([h, v]) => `<span class="chip${v > 0 ? " on" : v < 0 ? " on bad" : ""}">${esc(hn(h))} ${v >= 2 ? "▲▲" : v > 0 ? "▲" : v <= -2 ? "▼▼" : v < 0 ? "▼" : "●"}</span>`).join("");
      const share = ex && isNum(ex.sec[s.key]) ? ex.sec[s.key] : null;
      return `<div class="fund ${vc}"><span class="su-top fr-top"><span class="rank-no mono">#${i + 1}</span><span class="vb ${vc}">${vt}</span>${live ? `<span class="fr-date ol-now">Nå ${stBadge(live.status)}</span>` : ""}</span>
        <div class="fund-name">${esc(s.name)}</div>
        <div class="chips" style="margin-top:8px">${chips}</div>
        <p class="ol-facts">${esc(s.facts || "")}</p>
        ${olFunds(s.funds)}${s.cover_note ? `<p class="ol-foot">${esc(s.cover_note)}</p>` : ""}
        <div class="ol-meta">${share != null ? `<span>Din andel nå: <b class="mono">${pct(share, false, 0)}</b> av porteføljen</span>` : "<span></span>"}${live ? `<button class="linkbtn" data-mkinfo="${esc(s.id)}">Kursutvikling ›</button>` : ""}</div></div>`;
    }).join("");
    html += `<div class="card"><h3>Slik leses dette</h3><ul class="reasons" style="margin:0;padding-left:18px">
      <li><b>▲▲ / ▲</b> huset har sektoren blant sine foretrukne, <b>●</b> nøytral, <b>▼ / ▼▼</b> blant dem det liker minst.</li>
      <li>Vurderingene er fra ${H.map(h => `${esc(h.name)} (${fmtDate(h.date)}${h.note ? ", " + esc(h.note) : ""})`).join(", ")}.</li>
      <li>Tallene for inntjening, prising (P/E) og kjøpsanbefalinger gjelder sektorene i S&P 500 og er FactSets tall fra desember – noen gjengitt av Schwab.</li>
      <li>«Din andel» er regnet fra hva fondene dine eier, slik fondene selv oppgir sektorfordelingen.</li></ul>${olSrc(H.map(h => h.src).concat(["factset_1218"]))}</div>`;
    return html;
  }
  function olFond(o) {
    const ex = olExposure(), V = o.views || {}, VH = V.houses || [], er = (o.earnings || {}).rows || [];
    const prim = (o.indices || []).filter(x => x.primary);
    const ranked = prim.filter(x => isNum(x.up_median)).sort((a, b) => b.up_median - a.up_median).concat(prim.filter(x => !isNum(x.up_median)));
    let html = `<p class="hint" style="margin-top:12px">Hvilke fond gir eksponering mot det analytikerne venter mest av i ${o.year}? Først regionene, sortert etter avstand opp til kursmålene, så sektorene med mest støtte. Høye forventninger er ofte allerede priset inn – listen viser hva fondene dekker, ikke hva du bør kjøpe.</p>`;
    html += `<div class="section">${sectionHead("Regioner")}${ranked.map((ix, i) => {
      const has = isNum(ix.up_median), key = olRegKey(ix.region), e = er.find(r => r.region === ix.region);
      const vh = VH.filter(h => (h.v || {})[key] != null), vs = vh.map(h => h.v[key]), ow = vs.filter(v => v > 0).length, uw = vs.filter(v => v < 0).length;
      const share = ex && isNum(ex.reg[key]) ? ex.reg[key] : null;
      const facts = [has && ix.n === 1 && (ix.targets || []).length === 1 ? `${esc(ix.name)}: kursmål ${lvl(ix.median)} fra ${esc(ix.targets[0].house)}` : has ? `${esc(ix.name)}: median-kursmål ${lvl(ix.median)} fra ${ix.n} hus` : `${esc(ix.name)}: ingen publiserte kursmål`];
      if (e) facts.push(`ventet inntjeningsvekst +${num(e.y1, 0)}${nbsp}%`);
      if (vs.length === 1) facts.push(`${esc(vh[0].name)} vekter ${vs[0] > 0 ? "opp" : vs[0] < 0 ? "ned" : "nøytralt"}`);
      else if (vs.length) facts.push(`${ow} av ${vs.length} hus overvekter${uw ? `, ${uw} undervekter` : ""}`);
      return `<div class="fund ${has ? (ix.up_median >= 0.15 ? "v-strong" : "v-buy") : "v-hold"}"><span class="su-top fr-top"><span class="rank-no mono">#${i + 1}</span><span class="fund-name" style="margin:0;flex:1">${esc(ix.region)}</span>
          <span class="pill ${has ? (ix.up_median >= 0.15 ? "hi" : "mid") : ""}">${has ? ca(ix) + pct(ix.up_median, true, 0) : "–"}</span></span>
        <p class="ol-facts">${facts.join(" · ")}.</p>
        ${olFunds(ix.funds)}
        <div class="ol-meta">${share != null ? `<span>Din andel nå: <b class="mono">${pct(share, false, 0)}</b> av porteføljen</span>` : "<span></span>"}<button class="linkbtn" data-olinfo="${esc(ix.id)}">${has ? "Alle kursmål ›" : "Detaljer ›"}</button></div></div>`;
    }).join("")}</div>`;
    const H = o.sector_houses || [];
    const secs = (o.sectors || []).map(s => { const v = Object.values(s.views || {}); return { s, pos: v.filter(x => x > 0).length, net: v.reduce((a, x) => a + x, 0) }; }).filter(x => x.net > 0).sort((a, b) => b.net - a.net || b.pos - a.pos);
    if (secs.length) html += `<div class="section">${sectionHead("Sektorer med mest støtte")}${secs.map((r, i) => {
      const s = r.s, share = ex && isNum(ex.sec[s.key]) ? ex.sec[s.key] : null;
      return `<div class="fund ${r.net >= 3 ? "v-strong" : "v-buy"}"><span class="su-top fr-top"><span class="rank-no mono">#${i + 1}</span><span class="fund-name" style="margin:0;flex:1">${esc(s.name)}</span><span class="vb ${r.net >= 3 ? "v-strong" : "v-buy"}">${r.pos} av ${H.length} hus positive</span></span>
        <p class="ol-facts">${esc(s.facts || "")}</p>
        ${olFunds(s.funds)}${s.cover_note ? `<p class="ol-foot">${esc(s.cover_note)}</p>` : ""}
        <div class="ol-meta">${share != null ? `<span>Din andel nå: <b class="mono">${pct(share, false, 0)}</b> av porteføljen</span>` : "<span></span>"}<button class="linkbtn" data-umode="sektorer">Alle sektorer ›</button></div></div>`;
    }).join("")}</div>`;
    // Regnestykke for fondene dine
    const mine = ownedFunds().map(f => ({ f, sc: olFundScenario(f, o), w: ex ? ex.w[f.id] || 0 : null }));
    if (mine.length) {
      const cov = ex ? mine.filter(x => x.sc.v != null && x.w > 0) : [], cw = cov.reduce((a, x) => a + x.w, 0);
      const tot = cw > 0 ? cov.reduce((a, x) => a + x.w * x.sc.v, 0) / cw : null;
      html += `<div class="section">${sectionHead("Fondene dine – hvis kursmålene slår til")}<p class="hint">Et regnestykke, ikke en prognose: fondets fordeling på regioner ganget med avstanden opp til median-kursmålet for hver region.</p>
        <div class="card" style="margin-top:0;padding:6px 4px"><table class="heat plain"><thead><tr><th></th>${ex ? "<th>Andel</th>" : ""}<th>Regnestykke</th></tr></thead><tbody>
        ${mine.map(x => `<tr data-fundinfo="${esc(x.f.id)}"><td class="nm" style="max-width:200px;white-space:normal">${esc(x.f.name)}</td>${ex ? `<td class="mono">${pct(x.w, false, 0)}</td>` : ""}<td class="mono ${sign(x.sc.v)}">${x.sc.v != null ? "ca." + nbsp + pct(x.sc.v, true, 0) : "–"}</td></tr>`).join("")}
        ${tot != null ? `<tr class="sel" style="cursor:default"><td class="nm">Porteføljen</td><td class="mono">${pct(cw, false, 0)}</td><td class="mono ${sign(tot)}">ca.${nbsp}${pct(tot, true, 0)}</td></tr>` : ""}
        </tbody></table></div>
        <ul class="reasons ol-notes" style="padding-left:20px">
          <li>Norske aksjer har ingen publiserte kursmål og er holdt utenfor${tot != null && cw < 0.995 ? ` – porteføljetallet gjelder de ${pct(cw, false, 0)} som har kursmål` : ""}.</li>
          <li>Tallene er i lokal valuta, uten utbytte (typisk 1–2 % i året) og før fondenes kostnader. Kronekursen kommer i tillegg – se «Norge og kronen» under Markeder.</li>
          <li>Teknologifond svinger mer enn regionene de investerer i. Analytikernes kursmål for teknologiselskapene ligger lenger over dagens kurser enn for indeksen som helhet.</li>
          <li>Analytikerne har historisk bommet med flere prosent i snitt, og langt mer i enkeltår – se «Om tallene».</li></ul></div>`;
    }
    return html;
  }
  function olOm(o) {
    const T = o.track || {}, spx = olIx("spx"), yr = o.year;
    let html = "";
    const tl = [];
    if (T.bottomup && spx && isNum(spx.last)) tl.push(`Legger man sammen analytikernes kursmål for hvert enkelt selskap i S&P 500, blir summen <b>${lvl(T.bottomup.target)}</b> for utgangen av ${yr} (${fmtDate(T.bottomup.date)}) – <b>${pct(T.bottomup.target / spx.last - 1)}</b> over dagens nivå, og klart mer enn strategenes median på ${lvl(spx.median)}.`);
    if (T.bottomup_prev && spx && isNum(spx.last)) {
      const done = (spx.ytd_year || 0) >= yr && isNum(spx.base), ref = done ? spx.base : spx.last, d = T.bottomup_prev.target / ref - 1;   // året målet gjaldt er over → sammenlign med der indeksen endte
      tl.push(`Ved inngangen til ${yr - 1} var det tilsvarende målet <b>${lvl(T.bottomup_prev.target)}</b>. ${done ? `Indeksen endte ${yr - 1} på ${lvl(ref)}` : `Indeksen står nå i ${lvl(ref)}`} – målet ${d >= 0 ? `${done ? "lå" : "ligger"} ${pct(d, false)} over` : `${done ? "ble" : "er"} passert med ${pct(-d, false)}`}.`);
    }
    html += `<div class="section">${sectionHead("Hvor ofte treffer analytikerne?")}<div class="card" style="margin-top:0"><ul class="reasons ol-notes" style="margin-top:0">
      ${tl.map(t => `<li>${t}</li>`).join("")}${(T.notes || []).map(n => `<li>${esc(n.t)}${olSrc(n.src)}</li>`).join("")}</ul>${olSrc([(T.bottomup || {}).src, (T.bottomup_prev || {}).src])}</div></div>`;
    if ((o.risks || []).length) html += `<div class="section">${sectionHead("Risikoene husene peker på")}<div class="card" style="margin-top:0"><ul class="reasons ol-notes" style="margin-top:0">${o.risks.map(n => `<li>${esc(n.t)}${olSrc(n.src)}</li>`).join("")}</ul></div></div>`;
    if ((o.longterm || []).length) html += `<div class="section">${sectionHead("På lang sikt")}<p class="hint">Ett år er kort tid i aksjemarkedet. Dette venter to store forvaltere for det neste tiåret.</p><div class="card" style="margin-top:0"><ul class="reasons ol-notes" style="margin-top:0">${o.longterm.map(n => `<li>${esc(n.t)}${olSrc(n.src)}</li>`).join("")}</ul></div></div>`;
    html += `<div class="card"><h3>Slik er tallene laget</h3><ul class="reasons" style="margin:0;padding-left:18px">
      <li>Kursmål, vektinger og sitater er hentet fra bankenes egne rapporter og fra nyhetsbyråer, og sist kontrollert <b>${fmtDate(o.checked)}</b>. De oppdateres ikke automatisk – husene justerer ofte målene sine gjennom året.</li>
      <li>Indeksnivåene, «hittil i år» og avstanden opp til kursmålene regnes ut på nytt hver morgen (sist per ${fmtDate(o.as_of)}).</li>
      <li><b>Median</b> er det midterste kursmålet når alle sorteres. Den påvirkes mindre av enkelte svært høye eller lave mål enn snittet.</li>
      <li>For TOPIX og MSCI Emerging Markets får ikke appen indeksnivået direkte. Det anslås fra et kjent nivå og kursen på et børshandlet fond som følger samme marked, og er merket «ca.».</li></ul></div>`;
    const S = Object.values(o.sources || {}).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    html += `<div class="section">${sectionHead("Kilder", S.length)}<div class="card ol-sources" style="margin-top:0">${S.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener"><b>${esc(s.name)}</b> – ${esc(s.title)}<small>${fmtDate(s.date)} ${(s.date || "").slice(0, 4)}${s.note ? " · " + esc(s.note) : ""}</small></a>`).join("")}</div></div>`;
    return html;
  }
  function viewUtsikter() {
    const o = outlookData();
    if (!o || !(o.indices || []).length) return `<div class="empty-card" style="margin-top:14px"><b>Markedsutsiktene er ikke hentet ennå.</b><p>De legges ut sammen med den daglige analysen. Trykk på oppdater-knappen øverst om litt.</p></div>`;
    const seg = `<div class="seg" style="margin-top:10px">${UMODES.map(([k, l]) => `<button data-umode="${k}" aria-pressed="${umode === k}">${l}</button>`).join("")}</div>`;
    const body = umode === "sektorer" ? olSektorer(o) : umode === "fond" ? olFond(o) : umode === "om" ? olOm(o) : olMarkeder(o);
    return `<div class="ol-h"><h2>Markedsutsikter ${o.year}</h2><span>Analysehusenes forventninger · kontrollert ${fmtDate(o.checked)}</span></div>${seg}${body}
      <p class="note">Dette er en sammenstilling av hva banker og analysehus selv har publisert, satt opp mot dagens kurser. Forventningene kan endre seg raskt, og analytikere tar ofte feil. Ikke investeringsråd.</p>`;
  }
  // Alle kursmålene på én linje, med dagens nivå og medianen
  function olDots(ix) {
    const tg = (ix.targets || []).filter(t => isNum(t.target));
    if (!tg.length || !isNum(ix.last)) return "";
    const vals = tg.map(t => t.target).concat([ix.last, ix.median]).filter(isNum);
    let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    const pad = (hi - lo) * 0.09 || hi * 0.05; lo -= pad; hi += pad;
    const W = 340, H = 100, base = 62, x = v => 10 + (v - lo) / (hi - lo) * (W - 20);
    const seen = {};
    const dots = tg.slice().sort((a, b) => a.target - b.target).map(t => {
      const k = t.target; seen[k] = (seen[k] || 0) + 1;
      return `<circle cx="${x(k).toFixed(1)}" cy="${base - 8 - (seen[k] - 1) * 9}" r="3.6" class="${t.target >= ix.last ? "up" : "dn"}"><title>${esc(t.house)} ${lvl(t.target)}</title></circle>`;
    }).join("");
    const lab = (v, txt, cls, row) => { const px = x(v), anc = px < 70 ? "start" : px > W - 70 ? "end" : "middle"; return `<line x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="${cls === "now" ? 6 : base - 44}" y2="${base + 4 + row * 13}" class="${cls}"/><text x="${px.toFixed(1)}" y="${base + 15 + row * 13}" text-anchor="${anc}" class="${cls}">${txt}</text>`; };
    return `<div class="chart" style="margin-top:12px"><svg class="ol-dots" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kursmål mot dagens nivå">
      <line x1="10" x2="${W - 10}" y1="${base}" y2="${base}" class="ax"/>${lab(ix.last, `Nå ${ca(ix)}${lvl(ix.last)}`, "now", 0)}${isNum(ix.median) ? lab(ix.median, `Median ${lvl(ix.median)}`, "med", 1) : ""}${dots}</svg>
      <div class="legend"><span><i style="background:var(--up)"></i>Kursmål over dagens nivå</span><span><i style="background:var(--down)"></i>under</span></div></div>`;
  }
  function olTargets(ix) {
    return `<div class="lines ol-tg">${(ix.targets || []).map(t => `<div class="ln"><span class="t"><b>${esc(t.house)}</b>${t.note ? `<small>${esc(t.note)}</small>` : ""}</span><span class="v">${lvl(t.target)}</span><span class="v u ${sign(t.upside)}">${isNum(t.upside) ? pct(t.upside) : ""}</span></div>`).join("")}</div>`;
  }
  function openOutlookIndex(id, push) {
    const o = outlookData(), ix = olIx(id);
    if (!o || !ix) return;
    const yr = o.year, has = isNum(ix.median), key = olRegKey(ix.region), iy = olYr(ix);
    const sibs = o.indices.filter(x => x.region === ix.region && x.id !== ix.id && (x.targets || []).length);
    const e = ((o.earnings || {}).rows || []).find(r => r.region === ix.region);
    const VH = ((o.views || {}).houses || []).filter(h => (h.v || {})[key] != null);
    const lv = (l, v, up, sub) => `<span><i>${l}</i><b class="mono">${lvl(v)}</b><small class="mono ${sign(up)}">${isNum(up) ? pct(up) : sub || ""}</small></span>`;
    const boxes = [];
    if (has) {
      if (isNum(ix.low)) boxes.push(lv("Laveste", ix.low, ix.up_low));
      boxes.push(lv("Median", ix.median, ix.up_median));
      if (isNum(ix.mean)) boxes.push(lv("Snitt", ix.mean, ix.up_mean));
      if (isNum(ix.high)) boxes.push(lv(ix.survey ? "Høyeste kjente" : "Høyeste", ix.high, ix.up_high));
    }
    showSheet(`
      ${sheetTop(esc(ix.name), esc(ix.region) + " · kursmål for utgangen av " + yr)}
      <div class="gutter sheet-body">
        <div class="price-row"><span class="price">${ca(ix)}${lvl(ix.last)}</span>${isNum(iy.v) ? `<span class="chg ${sign(iy.v)}">${pct(iy.v)} ${iy.lab}</span>` : ""}
          <span class="asof">Indeksnivå per ${fmtDate(ix.last_date)}${ix.approx ? " – anslått, se under" : ""}${iy.extra ? " · " + iy.extra : ""}</span></div>
        ${has ? `<div class="badges" style="margin-top:10px"><span class="vb big ${ix.up_median >= 0.15 ? "v-strong" : ix.up_median >= 0 ? "v-buy" : "v-avoid"}">${ca(ix)}${pct(ix.up_median)} til ${ix.n === 1 ? "kursmålet" : "median"}</span><span class="muted" style="font-size:12.5px">${ix.n} hus${ix.n_below ? ` · ${ix.n_below} venter lavere enn i dag` : ix.survey && ix.survey.below ? ` · ${ix.survey.below} ventet nedgang da de ble spurt` : ""}</span></div>` : ""}
        ${boxes.length ? `<div class="levels${boxes.length === 2 ? " two" : boxes.length === 3 ? " three" : ""}">${boxes.join("")}</div>` : ""}
        ${olDots(ix)}
        ${ix.note ? `<p class="ol-facts" style="margin-top:12px">${esc(ix.note)}</p>` : ""}
        ${(ix.targets || []).length ? `<div class="section">${sectionHead("Kursmålene", ix.targets.length)}<div class="card" style="margin-top:0">${olTargets(ix)}<p class="ol-foot">${ix.as_of ? `Listen er per ${fmtDate(ix.as_of).replace(/\.$/, "")}. ` : ""}Prosenten viser avstanden fra dagens nivå.</p></div></div>` : ""}
        ${sibs.map(s => `<div class="section">${sectionHead(esc(s.name), s.targets.length)}<div class="card" style="margin-top:0"><p class="ol-foot" style="margin-top:0">Nivå nå: ${ca(s)}${lvl(s.last)}${isNum(olYr(s).v) ? ` · ${pct(olYr(s).v)} ${olYr(s).lab}` : ""}${s.note ? " · " + esc(s.note) : ""}</p>${olTargets(s)}${olSrc(s.src)}</div></div>`).join("")}
        ${e || VH.length ? `<div class="card"><h3>Forventningene til ${esc(ix.region)}</h3><ul class="reasons" style="margin:0;padding-left:18px">
          ${e ? `<li>Ventet inntjeningsvekst i ${yr}: <b>+${num(e.y1, 0)}${nbsp}%</b>, etter +${num(e.y0, 0)}${nbsp}% i ${yr - 1} – ${esc(e.index)}, ifølge ${esc((o.earnings || {}).by || "")}.</li>` : ""}
          ${VH.map(h => `<li>${esc(h.name)} (${fmtDate(h.date)}): <b>${h.v[key] > 0 ? "overvekt" : h.v[key] < 0 ? "undervekt" : "nøytral"}</b>.</li>`).join("")}</ul></div>` : ""}
        ${(ix.funds || []).length ? `<div class="section">${sectionHead("Fond som dekker " + esc(ix.region))}${olFunds(ix.funds)}</div>` : ""}
        <p class="note">${olSrc(ix.src)}Kursmålene er husenes egne anslag og gjelder indeksen i lokal valuta, uten utbytte. Ikke investeringsråd.</p>
      </div>`, push, { olinfo: id });
  }

  // ---------- ark (detaljer, skjema, info) ----------
  function showSheet(html, push, key, replace) {
    const sheet = $("#sheet");
    const top = replace ? sheet.scrollTop : 0;
    sheet.innerHTML = html;
    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add("open"));
    sheet.scrollTop = top;
    document.body.style.overflow = "hidden";
    $("#back").addEventListener("click", () => history.back());
    if (push !== false && !replace) history.pushState(key, "", "");
  }
  function sheetTop(title, subtitle, right) {
    return `<div class="sheet-top"><div class="gutter bar">
        <button class="back" id="back" aria-label="Tilbake">${I.back}Tilbake</button>
        <div class="ttl"><b>${title}</b><span>${subtitle}</span></div>${right || ""}
      </div></div>`;
  }
  function closeSheet() {
    const sheet = $("#sheet");
    if (sheet.hidden) return;
    sheet.classList.remove("open");
    document.body.style.overflow = "";
    setTimeout(() => { if (!sheet.classList.contains("open")) sheet.hidden = true; }, 300);
  }
  window.addEventListener("popstate", e => {
    if (e.state && e.state.info) openInfo(false);
    else if (e.state && e.state.backup) openBackup(false);
    else if (e.state && e.state.pushinfo) openPush(false);
    else if (e.state && e.state.fundform !== undefined) openFundForm(e.state.fundform || null, false);
    else if (e.state && e.state.fundinfo) openFundAnalysis(e.state.fundinfo, false);
    else if (e.state && e.state.pickinfo) openPick(e.state.pickinfo, false);
    else if (e.state && e.state.mkinfo) openMarketItem(e.state.mkinfo, false);
    else if (e.state && e.state.olinfo) openOutlookIndex(e.state.olinfo, false);
    else if (e.state && e.state.depform) openDepositForm(false);
    else if (e.state && e.state.bankupd) openBankUpdate(false);
    else closeSheet();
  });

  function openFundAnalysis(id, push) {
    const f = fundById(id);
    if (!f) return;
    const d = f.deposit || {}, an = f.analysis || {};
    showSheet(`
      ${sheetTop(esc(f.name), `Dagens analyse · ${fmtDate(f.last_date)}`)}
      <div class="gutter sheet-body">
        <div class="badges" style="margin-top:4px">${depBadge(d, true)}${f.owned ? `<span class="vb own">Ditt</span>` : ""}</div>
        <div class="badges" style="margin-top:8px"><span class="vb ${LEVEL_CLASS[f.level] || ""}">Inngang · ${esc(f.level)}</span>${f.attr_verdict ? `<span class="vb ${AV[f.attr_verdict]}">Attraktivitet · ${esc(f.attr_verdict)}</span>` : ""}<span class="vb" style="background:var(--surface-2);color:var(--muted)">#${f.rank || "–"} av ${fundsData().length}</span>${taBadge(f.ta, true)}</div>
        ${d.changed ? `<div class="alert" style="margin-top:10px">Rådet er endret i dag${d.prev_code && fundActions()[d.prev_code] ? ` – var «${esc(fundActions()[d.prev_code])}»` : ""}.</div>` : ""}
        <div class="levels" style="margin-top:12px">
          <span><i>Kurs (NOK)</i><b class="mono">${num(f.price_nok, 0)}</b><small class="${sign(f.change_1d)}">${pct(f.change_1d)} i dag</small></span>
          <span><i>Fra topp</i><b class="mono ${sign(f.dd_52w)}">${pct(f.dd_52w)}</b><small>52 uker</small></span>
          <span><i>1 mnd</i><b class="mono ${sign(f.ret_1m)}">${pct(f.ret_1m)}</b></span>
          <span><i>1 år</i><b class="mono ${sign(f.ret_1y)}">${pct(f.ret_1y)}</b></span>
        </div>
        ${fundChartBlock(f)}
        ${f.nav ? `<p class="muted" style="margin:10px 0 0;font-size:12.5px">Kurven bruker fondets offisielle andelskurs (siste ${fmtDate(f.nav.last_date)}: ${num(f.nav.last, 2)} kr)${f.nav.estimated_days ? `, pluss estimat for ${f.nav.estimated_days} dag${f.nav.estimated_days > 1 ? "er" : ""} etter via ${esc(f.proxy)}` : ""}.${isNum(f.nav.te_daily) ? ` ${f.nav.model ? "Estimatet (lært av hvordan fondets egne kurser har fulgt ETF-ene)" : `Estimatet via ${esc(f.proxy)}`} avviker typisk ${num(f.nav.te_daily * 100, 1)} % per dag fra fondet.` : ""}</p>` : ""}
        ${taBlock(f.ta, f.history, id)}
        <div class="analysis" style="margin-top:14px">${(an.sections || []).map(sx => sx.h === "Hva som ville endret vurderingen" && (an.triggers || []).length
          ? `<h3>${esc(sx.h)}</h3><ul class="reasons" style="margin:0;padding-left:18px">${an.triggers.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`
          : `<h3>${esc(sx.h)}</h3><p>${esc(sx.t)}</p>`).join("")}</div>
        ${d.size ? `<div class="card"><h3>Hvor mye?</h3><p style="margin:0">${esc(d.size.charAt(0).toUpperCase() + d.size.slice(1))}. Rådene gjelder <i>nye</i> penger – fast sparing fortsetter uansett.</p></div>` : ""}
        <div class="section">${sectionHead("Dag for dag – siste 20 børsdager")}<div class="chart">${dailyBars(f.history, 20)}</div></div>
        <div class="section">${sectionHead("Tidligere vurderinger", fundJournal().filter(dd => dd.funds.some(r => r.id === id)).length)}${fundJournalList(14, id)}</div>
        <p class="note">Analysen skrives automatisk hver morgen ut fra tallene (ETF som følger samme indeks × valutakurs, trend, aksjeanalysen for sektoren/markedet, svingninger). Den vet ikke hva som skjer i morgen, og et fall kan fortsette – derfor sier rådene aldri «alt på én gang». Ikke investeringsråd.</p>
      </div>`, push, { fundinfo: id });
    bindCharts();
  }

  function openFundForm(id, push) {
    const avail = fundsData();
    const existing = id ? fundHoldings().find(h => h.id === id) : null;
    const options = avail.map(f => `<option value="${esc(f.id)}" ${existing && existing.id === f.id ? "selected" : ""}>${esc(f.name)}${f.owned ? " (ditt)" : ""}</option>`).join("");
    showSheet(`
      ${sheetTop(existing ? "Endre fond" : "Legg til fond", "Verdi slik banken viser den, og datoen den gjelder")}
      <div class="gutter sheet-body">
        <div class="form">
          <label class="field"><span>Fond</span><select id="ff-id" class="search-input" ${existing ? "disabled" : ""}>${options}</select></label>
          <label class="field"><span>Verdi (NOK)</span><input id="ff-value" type="number" inputmode="decimal" min="0" step="1" value="${existing ? existing.value : ""}" placeholder="f.eks. 250000"></label>
          <label class="field"><span>Verdien gjelder dato</span><input id="ff-date" type="date" value="${existing ? existing.date : today()}"></label>
          <p id="ff-msg" class="neg" style="margin:0"></p>
          <div class="btn-row"><button class="btn" id="ff-ok" data-id="${esc(existing ? existing.id : "")}">${existing ? "Lagre" : "Legg til"}</button>${existing ? `<button class="btn danger" id="ff-remove" data-id="${esc(existing.id)}">Fjern</button>` : ""}</div>
          <p class="muted" style="font-size:13px;margin:0">Tips: registrer verdien på en dag fondet er kurssatt (en ukedag), så blir estimatet mest presist. Oppdater verdien av og til, f.eks. etter innskudd.</p>
        </div>
      </div>`, push, { fundform: id || "" });
  }

  // ---------- «Oppdater fra banken»: alle fond på én gang (verdi, innskutt, under behandling) ----------
  function openBankUpdate(push) {
    const owned = fundsData().filter(f => f.owned || fundHoldings().some(h => h.id === f.id));
    const val = (id, k) => { const h = fundHoldings().find(x => x.id === id); return h && h[k] > 0 ? h[k] : ""; };
    showSheet(`
      ${sheetTop("Oppdater fra banken", "Skriv av tallene – eller lim inn en kode")}
      <div class="gutter sheet-body"><div class="form">
        <label class="field"><span>Lim inn kode her – lagres automatisk</span><textarea id="bu-code" class="ta" style="min-height:70px" placeholder="Kode fra Claude, f.eks. {&quot;date&quot;:…}"></textarea></label>
        <div class="btn-row"><button class="btn secondary small" id="bu-fill">Fyll inn fra kode</button></div>
        <label class="field"><span>Kursdato tallene gjelder</span><input id="bu-date" type="date" value="${prevWeekday()}"></label>
        <p class="muted" style="font-size:12.5px;margin:-4px 0 0">Banken viser verdien etter siste publiserte andelskurs – som regel forrige børsdag (står ofte som «01.01 – <i>dato</i>» ved avkastningen).</p>
        ${owned.map(f => `<div class="card" style="margin:0"><b style="font-size:14px">${esc(f.name)}</b>
          <div class="bu-row">
            <label class="field"><span>Markedsverdi</span><input id="bu-v-${esc(f.id)}" type="number" inputmode="decimal" min="0" value="${val(f.id, "value")}"></label>
            <label class="field"><span>Innskutt</span><input id="bu-c-${esc(f.id)}" type="number" inputmode="decimal" min="0" value="${val(f.id, "cost")}" placeholder="valgfritt"></label>
            <label class="field"><span>Under beh.</span><input id="bu-p-${esc(f.id)}" type="number" inputmode="decimal" min="0" placeholder="0"></label>
          </div></div>`).join("")}
        <label class="field"><span>Innskudd totalt på kontoen (valgfritt)</span><input id="bu-total" type="number" inputmode="decimal" min="0" value="${pf.basis && pf.basis.invested > 0 ? pf.basis.invested : ""}" placeholder="«Innskudd» i bankappen"></label>
        <p id="bu-msg" class="neg" style="margin:0"></p>
        <div class="btn-row"><button class="btn" id="bu-ok">Lagre</button></div>
        <p class="muted" style="font-size:13px;margin:0"><b>Innskutt</b> = markedsverdi minus avkastningen banken viser for fondet. <b>Under behandling</b> = kjøp som er bestilt, men ikke med i markedsverdien ennå. Ved lagring erstattes tidligere verdier, og registrerte innskudd fram til denne datoen fjernes (de er nå med i bankens tall).</p>
      </div></div>`, push, { bankupd: true });
    const tryCode = () => {
      const r = parseBankCode($("#bu-code").value);
      if (r && r.deps.length && !Object.keys(r.funds).length) { history.back(); setTimeout(() => applyDepositCode(r), 50); return true; }
      if (!r || !r.date) return false;
      const rows = Object.entries(r.funds).filter(([id]) => fundById(id)).map(([id, a]) => ({ id, value: a[0], cost: a[1], pend: a[2] })).filter(x => x.value > 0);
      if (!rows.length) return false;
      applyBank(r.date, rows, r.total);
      state.tab = "verdi"; try { localStorage.setItem("ar.tab", state.tab); } catch (x) { /* ignorer */ }
      render(); history.back();
      flash(`Lagret: ${rows.length} fond med bankens tall (kurs ${fmtDate(r.date)}).`, true);
      return true;
    };
    $("#bu-code").addEventListener("input", () => { if ($("#bu-code").value.trim().length > 20 && !tryCode()) { $("#bu-msg").className = "neg"; $("#bu-msg").textContent = "Koden er ikke komplett ennå – lim inn hele koden fra Claude."; } });
    $("#bu-code").addEventListener("paste", () => setTimeout(tryCode, 50));
    $("#bu-fill").addEventListener("click", () => {
      const r = parseBankCode($("#bu-code").value);
      if (!r) { $("#bu-msg").textContent = "Fant ingen gyldig kode."; return; }
      if (r.date) $("#bu-date").value = r.date;
      if (r.total) $("#bu-total").value = r.total;
      let n = 0;
      for (const [id, a] of Object.entries(r.funds)) {
        const v = $("#bu-v-" + id); if (!v) continue;
        v.value = a[0] || ""; $("#bu-c-" + id).value = a[1] || ""; $("#bu-p-" + id).value = a[2] || ""; n++;
      }
      $("#bu-msg").className = "pos"; $("#bu-msg").textContent = `Fylte inn ${n} fond. Sjekk tallene og trykk Lagre.`;
    });
  }
  // Kode: {"date":"2026-11-10","total":500000,"funds":{"klp_global":[verdi,innskutt,underBeh],…}}
  function prevWeekday() {
    const d = new Date(); d.setDate(d.getDate() - 1);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function parseBankCode(txt) {
    try {
      const o = JSON.parse(String(txt || "").trim());
      if (!o || (typeof o.funds !== "object" && !Array.isArray(o.deposits))) return null;
      const funds = {};
      for (const [id, a] of Object.entries(o.funds || {})) funds[id] = (Array.isArray(a) ? a : [a]).map(x => +x || 0);
      const deps = (o.deposits || []).filter(d => d && d.id && /^\d{4}-\d{2}-\d{2}$/.test(d.date || "") && +d.amount > 0).map(d => ({ id: d.id, date: d.date, amount: Math.round(+d.amount) }));
      return { date: /^\d{4}-\d{2}-\d{2}$/.test(o.date || "") ? o.date : null, total: +o.total || 0, funds, deps };
    } catch (e) { return null; }
  }
  function saveBankUpdate() {
    const codeTxt = ($("#bu-code").value || "").trim();
    if (codeTxt) {   // koden går foran feltene under (før ble den ignorert om man ikke trykket «Fyll inn fra kode»)
      const r = parseBankCode(codeTxt);
      const rws = r && r.date ? Object.entries(r.funds).filter(([id]) => fundById(id)).map(([id, a]) => ({ id, value: a[0], cost: a[1], pend: a[2] })).filter(x => x.value > 0) : [];
      if (!rws.length) { $("#bu-msg").className = "neg"; $("#bu-msg").textContent = "Koden i feltet øverst er ikke gyldig. Lim inn hele koden, eller tøm feltet."; return false; }
      applyBank(r.date, rws, r.total);
      return true;
    }
    const date = $("#bu-date").value || today();
    const ids = fundsData().map(f => f.id).filter(id => $("#bu-v-" + id));
    const rows = ids.map(id => ({ id, value: parseFloat($("#bu-v-" + id).value), cost: parseFloat($("#bu-c-" + id).value), pend: parseFloat($("#bu-p-" + id).value) })).filter(r => r.value > 0);
    if (!rows.length) { $("#bu-msg").textContent = "Skriv inn markedsverdien for minst ett fond."; return false; }
    const same = rows.every(r => { const h0 = fundHoldings().find(x => x.id === r.id); return h0 && Math.round(r.value) === h0.value && !(r.pend > 0); });
    if (same && rows.length === fundHoldings().length) { $("#bu-msg").className = "neg"; $("#bu-msg").textContent = "Ingen tall er endret – dette er de gamle tallene. Skriv inn nye verdier fra banken, eller lim inn en kode øverst."; return false; }
    applyBank(date, rows, parseFloat($("#bu-total").value));
    return true;
  }
  // Felles: lagre bankens tall (verdi, innskutt, under behandling) for en kursdato
  function applyBank(date, rows, tot) {
    pf = pfLoad();
    for (const r of rows) {
      const h = { id: r.id, value: Math.round(r.value), date };
      if (r.cost > 0) h.cost = Math.round(r.cost);
      const i = pf.funds.findIndex(x => x.id === r.id);
      if (i >= 0) pf.funds[i] = h; else pf.funds.push(h);
      if (!Array.isArray(pf.deposits)) pf.deposits = [];
      pf.deposits = pf.deposits.filter(d => !(d.id === r.id && (d.pending || d.date <= date)));
      if (r.pend > 0) pf.deposits.push({ id: r.id, date, amount: Math.round(r.pend), pending: true });
    }
    if (tot > 0) pf.basis = { date, invested: Math.round(tot) };
    pfSave();
  }
  function flash(msg, ok) {
    let el = document.getElementById("flash");
    if (!el) { el = document.createElement("div"); el.id = "flash"; document.body.appendChild(el); }
    el.className = ok ? "flash ok" : "flash err"; el.textContent = msg; el.hidden = false;
    clearTimeout(flash.t); flash.t = setTimeout(() => { el.hidden = true; }, 5000);
  }
  // Ett trykk: les koden fra utklippstavlen og oppdater alle fond
  // Kode med bare innskudd: legg dem til (samme fond + dato + beløp legges ikke inn to ganger)
  function applyDepositCode(r) {
    pf = pfLoad();
    if (!Array.isArray(pf.deposits)) pf.deposits = [];
    let n = 0, dup = 0;
    for (const d of r.deps.filter(d => fundById(d.id))) {
      if (pf.deposits.some(x => x.id === d.id && x.date === d.date && x.amount === d.amount)) { dup++; continue; }
      pf.deposits.push(d); n++;
    }
    pfSave();
    state.tab = "verdi"; try { localStorage.setItem("ar.tab", state.tab); } catch (x) { /* ignorer */ }
    render();
    flash(n ? `Registrert ${n} innskudd på til sammen ${money(r.deps.reduce((a, d) => a + d.amount, 0))}.${dup ? ` (${dup} var lagt inn fra før)` : ""}` : "Disse innskuddene var allerede registrert.", true);
    return true;
  }
  async function pasteBankCode() {
    let txt = "";
    try { txt = await navigator.clipboard.readText(); } catch (e) { openBankUpdate(); flash("Lim inn koden i feltet øverst – den lagres automatisk.", true); return; }
    const r = parseBankCode(txt);
    if (r && r.deps.length && !Object.keys(r.funds).length) { applyDepositCode(r); return; }
    if (!r || !r.date) { openBankUpdate(); flash("Lim inn koden i feltet øverst – den lagres automatisk.", true); return; }
    const rows = Object.entries(r.funds).filter(([id]) => fundById(id)).map(([id, a]) => ({ id, value: a[0], cost: a[1], pend: a[2] })).filter(x => x.value > 0);
    if (!rows.length) { flash("Koden inneholdt ingen kjente fond."); return; }
    applyBank(r.date, rows, r.total);
    state.tab = "verdi"; try { localStorage.setItem("ar.tab", state.tab); } catch (x) { /* ignorer */ }
    render();
    flash(`Oppdatert ${rows.length} fond med bankens tall (kurs ${fmtDate(r.date)}).`, true);
  }

  function openPush(push) {
    const p = (state.data && state.data.push) || {};
    const topic = p.topic || "";
    const server = (p.server || "https://ntfy.sh").replace(/\/$/, "");
    showSheet(`
      ${sheetTop("Push-varsler", "Via ntfy – gratis og uten konto")}
      <div class="gutter sheet-body">
        ${p.enabled && topic ? `<div class="card"><h3>Slik slår du på varsler</h3>
          <ol class="reasons" style="margin:0;padding-left:20px">
            <li>Installer appen <b>ntfy</b> fra App Store (gratis, laget av ntfy.sh).</li>
            <li>Åpne ntfy, trykk <b>+</b> (Subscribe to topic) og lim inn emnet under.</li>
            <li>Tillat varsler når iPhonen spør. Ferdig – varslene åpner Aksjeradar når du trykker på dem.</li>
          </ol>
          <div class="picked" style="margin-top:12px"><span class="tick mono" id="push-topic">${esc(topic)}</span><button class="btn small" id="push-copy">Kopier</button></div>
          <p class="muted" style="font-size:13px">Server: ${esc(server)}. Emnet er en tilfeldig kode – del den ikke, så får ingen andre varslene dine.</p>
        </div>
        <div class="card"><h3>Dette varsles</h3><ul class="reasons" style="margin:0;padding-left:18px">
          <li><b>Hver morgen</b> ca. 08:40–09:00: dagens råd for hvert av fondene dine, og fond med gunstig inngang.</li>
          <li><b>Når rådet endres</b> for et av fondene dine (f.eks. fra «vanlig sparing» til «vurder ekstrainnskudd»).</li>
          <li><b>Når et fond</b> skifter til eller fra gunstig inngang.</li>
        </ul><p class="muted" style="font-size:13px">Hva som sendes styres i config.yaml under <span class="mono">notify.push</span>.</p></div>`
        : `<div class="card"><h3>Push er ikke satt opp</h3><p>Slå på <span class="mono">notify.push</span> i config.yaml og legg inn et ntfy-emne, så vises oppskriften her.</p></div>`}
      </div>`, push, { pushinfo: true });
  }

  function openBackup(push) {
    showSheet(`
      ${sheetTop("Sikkerhetskopi", "Kopier ut – eller lim inn for å gjenopprette")}
      <div class="gutter sheet-body">
        <div class="card"><h3>Dine registrerte fond</h3>
          <textarea id="bk-out" class="ta" readonly>${esc(JSON.stringify(pf))}</textarea>
          <div class="btn-row"><button class="btn" id="bk-copy">Kopier</button></div>
          <p class="muted" style="font-size:13px">Lim teksten inn i Notater eller en e-post til deg selv. Da kan du flytte verdiene til en annen telefon.</p>
        </div>
        <div class="card"><h3>Gjenopprett</h3>
          <textarea id="bk-in" class="ta" placeholder="Lim inn en sikkerhetskopi her"></textarea>
          <p id="bk-msg" class="neg" style="margin:0"></p>
          <div class="btn-row"><button class="btn secondary" id="bk-restore">Gjenopprett</button></div>
        </div>
      </div>`, push, { backup: true });
  }

  function openInfo(push) {
    showSheet(`
      ${sheetTop("Om Aksjeradar", "Slik regnes rådene og estimatene ut")}
      <div class="gutter sheet-body">
        <div class="card"><h3>Hvordan fondene følges</h3>
          <p>Norske fond finnes knapt hos gratis datakilder, så hvert fond kobles til en børsnotert ETF som følger samme indeks (f.eks. MSCI World for et globalt indeksfond). ETF-kursen ganget med valutakursen gir fondets kurs i kroner – minus honorar, og med én dags forsinkelse i den offisielle andelskursen. Aktive fond (Gambak, Global Solutions, DNB Teknologi) avviker noe fra indeksen de måles mot.</p>
        </div>
        <div class="card"><h3>Dagens råd</h3>
          <p>Hver morgen regnes en <b>inngangsscore</b> (hvor «på salg» fondet er: fall fra 52-ukers topp i NOK, avstand under 200-dagers snitt, RSI og hvor sterk kronen er) og en <b>attraktivitet</b> (inngang, trend, sektor/marked fra aksjeanalysen, risiko og prising). Sammen gir de et innskuddsråd:</p>
          <div class="rules">${["boost", "consider", "regular", "wait"].map((c, i) => `<div>${depBadge({ code: c, action: ["Ekstrainnskudd anbefales", "Vurder ekstrainnskudd", "Fortsett vanlig sparing", "Avvent ekstrainnskudd"][i] })}<span>${["svært gunstig inngang (eller gunstig + attraktiv trend)", "gunstig inngang, men nøytral eller svak trend", "nøytral inngang – spareavtalen gjør jobben", "dyrt: nær topp, langt over snitt, svak krone"][i]}</span></div>`).join("")}</div>
          <p>Analysen under hvert fond viser tallene bak, og konkrete nivåer for når rådet ville endret seg. Rådene gjelder <i>nye</i> penger og sier aldri «selg» – fondssparing er langsiktig, og salg utløser skatt.</p>
        </div>
        <div class="card"><h3>Verdi nå</h3>
          <p>Du registrerer verdien fra banken og datoen den gjelder. Appen regner videre med fondets kurve i NOK fram til siste sluttkurs, og legger på dagens bevegelse i indeks-ETF-en (15-minutters kurser) ganget med dagens valutaendring – oppdatert hvert kvarter i børstiden. Verdiene lagres bare på telefonen din.</p>
        </div>
        <div class="card"><h3>Begrensninger</h3>
          <p>Data fra Yahoo Finance er ca. 15 minutter forsinket. Reglene er ikke backtestet, og en mekanisk «på salg»-måling vet ikke om et fall er over. Bruk rådene som et utgangspunkt for egen vurdering – dette er ikke investeringsråd.</p>
        </div>
      </div>`, push, { info: true });
  }

  // ---------- rammen ----------
  function renderHeader() {
    const d = state.data;
    $("#brand-sub").textContent = d ? fmtUpdated(d) : "";
    const banners = [];
    let dismissed = false;
    try { dismissed = localStorage.getItem("ar.hint") === "1"; } catch (e) { /* ignorer */ }
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = window.navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
    if (!PREVIEW && ios && !standalone) {
      banners.push(`<div class="banner hint"><span><b>Du ser Aksjeradar i Safari.</b> Safari og appen på Hjem-skjermen har hvert sitt lager, så tallene du har lagt inn i appen vises ikke her${fundHoldings().length ? " – tallene under kan være gamle" : ""}. Åpne Aksjeradar fra Hjem-skjermen.${dismissed ? "" : " (Ikke lagt til ennå? Trykk <b>Del</b> og velg <b>«Legg til på Hjem-skjerm»</b>.)"}</span></div>`);
    }
    $("#banners").innerHTML = banners.join("");
    const act = state.data ? ownedFunds().filter(f => f.deposit && (f.deposit.code === "boost" || f.deposit.code === "consider")).length : 0;
    $("#tabs").innerHTML = TABS.map(([k, label]) => {
      const badge = k === "idag" && act ? `<span class="badge ok">${act}</span>` : "";
      return `<button data-tab="${k}" aria-current="${k === state.tab ? "page" : "false"}">${I[k]}<span class="lbl">${label}</span>${badge}</button>`;
    }).join("");
  }
  function render() {
    renderHeader();
    const main = $("#view");
    if (state.error || !state.data) {
      main.innerHTML = `<div class="error"><p><b>Fant ingen data.</b></p><p>Kjør <code>python run.py</code> i prosjektmappen – da lages <code>docs/funds.json</code>. Åpner du filen lokalt: start <code>python -m http.server 8000 -d docs</code> og gå til <code>http://localhost:8000</code>.</p>${state.error ? `<p class="muted">${esc(state.error.message || state.error)}</p>` : ""}</div>`;
      return;
    }
    if (needsNow() && !fundsNow && !fundsNowLoading) loadFundsNow(false);
    const views = { idag: viewIdag, verdi: viewVerdi, marked: viewMarked, utsikter: viewUtsikter, utvalgt: viewUtvalgt, fond: viewFond, mer: viewMer };
    main.innerHTML = views[state.tab]();
    bindCharts();
  }
  function goTab(k) {
    state.tab = k;
    try { localStorage.setItem("ar.tab", k); } catch (x) { /* ignorer */ }
    render(); window.scrollTo(0, 0);
  }

  document.addEventListener("click", e => {
    const fxp = e.target.closest("[data-fxpair]");
    if (fxp) {
      fxState.pair = fxp.dataset.fxpair; try { localStorage.setItem("ar.fxpair", fxState.pair); } catch (x) { /* ignorer */ }
      fxState.a = fxState.b = null; const pre = FX_PRESETS.find(p_ => p_[0] === (fxState.preset || "1Å")) || ["1Å", 366]; fxPreset(pre[0], pre[1]);
      const y = window.scrollY; render(); window.scrollTo(0, y);
      if (fxp.dataset.fxscroll) { const sec = $("#fx-section"); if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: "smooth", block: "start" }); }
      return;
    }
    const fpr = e.target.closest("[data-fxpreset]");
    if (fpr) { fxPreset(fpr.dataset.fxpreset, +fpr.dataset.days); fxRefresh(); return; }
    const vmo = e.target.closest("[data-vmodel]");
    if (vmo) { vModel = vmo.dataset.vmodel; try { localStorage.setItem("ar.vmodel", vModel); } catch (x) { /* ignorer */ } const y = window.scrollY; render(); window.scrollTo(0, y); return; }
    const vm = e.target.closest("[data-vmode]");
    if (vm) { vmode = vm.dataset.vmode; try { localStorage.setItem("ar.vmode", vmode); } catch (x) { /* ignorer */ } render(); return; }
    const tr = e.target.closest("[data-tarange]");
    if (tr) {
      taRange = +tr.dataset.tarange; try { localStorage.setItem("ar.tarange", String(taRange)); } catch (x) { /* ignorer */ }
      const sec = tr.closest("[id^='ta-']"), id = sec && sec.id.slice(3);
      const src = id && (($("#sheet").innerHTML.includes("data-mkinfo") || !fundById(id)) && mkFind(id) && mkFind(id).ta ? mkFind(id) : fundById(id));
      if (src) sec.outerHTML = taBlock(src.ta, src.history, id);
      return;
    }
    const fr = e.target.closest("[data-frange]");
    if (fr) { chartState.range = fr.dataset.frange; saveChart(); rerenderCharts(); return; }
    const vk = e.target.closest("[data-vkind]");
    if (vk) { chartState.vkind = vk.dataset.vkind; try { localStorage.setItem("ar.vkind", chartState.vkind); } catch (x) { /* ignorer */ } rerenderCharts(); return; }
    const fm = e.target.closest("[data-fmode]");
    if (fm) { chartState.mode = fm.dataset.fmode; saveChart(); rerenderCharts(); return; }
    if (e.target.closest("[data-fsma]")) { chartState.sma = !chartState.sma; saveChart(); rerenderCharts(); return; }
    const um = e.target.closest("[data-umode]");
    if (um) { umode = um.dataset.umode; try { localStorage.setItem("ar.umode", umode); } catch (x) { /* ignorer */ } render(); window.scrollTo(0, 0); return; }
    const oi = e.target.closest("[data-olinfo]");
    if (oi) { openOutlookIndex(oi.dataset.olinfo); return; }
    const mi = e.target.closest("[data-mkinfo]");
    if (mi) { openMarketItem(mi.dataset.mkinfo); return; }
    const pi = e.target.closest("[data-pickinfo]");
    if (pi) { openPick(pi.dataset.pickinfo); return; }
    const fi = e.target.closest("[data-fundinfo]");
    if (fi) { openFundAnalysis(fi.dataset.fundinfo); return; }
    const gt = e.target.closest("[data-gototab]");
    if (gt) { goTab(gt.dataset.gototab); return; }
    if (e.target.closest("#info-menu") || e.target.closest("#info")) { openInfo(); return; }
    if (e.target.closest("#push-menu")) { openPush(); return; }
    if (e.target.closest("#pf-backup")) { openBackup(); return; }
    if (e.target.closest("#push-copy")) {
      const txt = $("#push-topic").textContent;
      const done = () => { $("#push-copy").textContent = "Kopiert ✓"; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done).catch(() => {});
      return;
    }
    if (e.target.closest("[data-fundadd]")) { openFundForm(null); return; }
    if (e.target.closest("[data-depadd]")) { openDepositForm(); return; }
    if (e.target.closest("[data-bankupd]")) { openBankUpdate(); return; }
    if (e.target.closest("[data-bankpaste]")) { pasteBankCode(); return; }
    if (e.target.closest("#bu-ok")) {
      if (!saveBankUpdate()) return;
      state.tab = "verdi"; try { localStorage.setItem("ar.tab", state.tab); } catch (x) { /* ignorer */ }
      render(); history.back(); return;
    }
    const dd = e.target.closest("[data-depdel]");
    if (dd) { deposits().splice(+dd.dataset.depdel, 1); pfSave(); render(); return; }
    if (e.target.closest("#dp-ok")) {
      const id = $("#dp-id").value, amount = parseFloat($("#dp-amount").value), date = $("#dp-date").value || today();
      if (!(amount > 0)) { $("#dp-msg").textContent = "Skriv inn beløpet i kroner."; return; }
      deposits().push({ id, date, amount }); pfSave();
      state.tab = "verdi"; try { localStorage.setItem("ar.tab", state.tab); } catch (x) { /* ignorer */ }
      render(); history.back(); return;
    }
    if (e.target.closest("#imp-ok")) {
      pf = pfLoad();   // les siste lagrede versjon før vi legger til
      for (const x of pendingImport || []) if (!deposits().some(d => d.id === x.id && d.date === x.date && Math.abs(d.amount - x.amount) < 0.5)) deposits().push(x);
      pendingImport = null; pfSave();
      state.tab = "verdi"; try { localStorage.setItem("ar.tab", state.tab); } catch (x) { /* ignorer */ }
      render(); history.back(); return;
    }
    if (e.target.closest("#imp-cancel")) { pendingImport = null; history.back(); return; }
    const fe = e.target.closest("[data-fundedit]");
    if (fe) { openFundForm(fe.dataset.fundedit); return; }
    const ffo = e.target.closest("#ff-ok");
    if (ffo) {
      const id = ffo.dataset.id || $("#ff-id").value, value = parseFloat($("#ff-value").value), date = $("#ff-date").value || today();
      if (!id) { $("#ff-msg").textContent = "Velg et fond."; return; }
      if (!(value > 0)) { $("#ff-msg").textContent = "Skriv inn verdien i kroner."; return; }
      const hs = fundHoldings(); const ex = hs.find(h => h.id === id);
      if (ex) { ex.value = value; ex.date = date; } else hs.push({ id, value, date });
      pfSave(); state.tab = "verdi"; try { localStorage.setItem("ar.tab", state.tab); } catch (x) { /* ignorer */ }
      render(); history.back(); return;
    }
    const ffr = e.target.closest("#ff-remove");
    if (ffr) { pf.funds = fundHoldings().filter(h => h.id !== ffr.dataset.id); pfSave(); render(); history.back(); return; }
    if (e.target.closest("#bk-copy")) {
      const txt = $("#bk-out").value;
      const done = () => { $("#bk-copy").textContent = "Kopiert ✓"; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done).catch(() => { $("#bk-out").select(); });
      else { $("#bk-out").select(); }
      return;
    }
    if (e.target.closest("#bk-restore")) {
      try {
        const obj = JSON.parse($("#bk-in").value);
        if (!obj || typeof obj !== "object" || !Array.isArray(obj.funds)) throw new Error("ugyldig");
        pf = obj; pfSave();
        $("#bk-msg").className = "pos"; $("#bk-msg").textContent = "Gjenopprettet. Gå tilbake for å se fondene.";
        render();
      } catch (x) { $("#bk-msg").textContent = "Dette ser ikke ut som en sikkerhetskopi fra Aksjeradar."; }
      return;
    }
    const tab = e.target.closest("[data-tab]");
    if (tab) { goTab(tab.dataset.tab); return; }
    if (e.target.closest("#refresh")) { load(true); return; }
    if (e.target.closest("#hint-close")) { try { localStorage.setItem("ar.hint", "1"); } catch (x) { /* ignorer */ } renderHeader(); }
  });

  // Service worker gir offline-støtte og raskere oppstart (ikke i forhåndsvisning)
  if (!PREVIEW && "serviceWorker" in navigator && /^https?:/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* ikke støttet her – appen virker likevel */ });
  }

  $("#brand-icon").innerHTML = I.radar;
  $("#refresh").innerHTML = I.refresh;
  $("#info").innerHTML = I.info;
  $("#view").innerHTML = `<div class="skeleton"><span></span><span></span><span></span></div>`;
  scheduleFundsRefresh();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && needsNow()) loadFundsNow(true); });
  const onFx = ev => {
    const t = ev.target; if (!t || (t.id !== "fx-a" && t.id !== "fx-b")) return;
    let a = +$("#fx-a").value, b = +$("#fx-b").value;
    if (t.id === "fx-a" && a > b - 5) { a = b - 5; t.value = a; }
    if (t.id === "fx-b" && b < a + 5) { b = a + 5; t.value = b; }
    fxState.a = a; fxState.b = b; fxState.preset = null;
    fxRefresh();
  };
  document.addEventListener("input", onFx);
  const onPlan = ev => {
    const t = ev.target; if (!t || !t.id || !t.id.startsWith("pl-")) return;
    const pl = plan();
    if (t.id === "pl-monthly") pl.monthly = Math.max(0, parseFloat(t.value) || 0);
    if (t.id === "pl-years") { pl.years = parseInt(t.value, 10) || 20; const yv = $("#pl-yrs-v"); if (yv) yv.textContent = pl.years; }
    if (t.id === "pl-target") pl.target = Math.max(0, parseFloat(t.value) || 0);
    pfSave();
    if (ev.type === "change") { const y = window.scrollY; render(); window.scrollTo(0, y); }
  };
  document.addEventListener("input", onPlan);
  document.addEventListener("change", onPlan);
  readImportHash();
  window.addEventListener("hashchange", () => { readImportHash(); if (pendingImport) openImport(); });
  load(false);
})();

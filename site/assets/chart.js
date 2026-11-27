// 走勢圖：S&P 500（SPY）、費半（^SOX 指數）與點選的個股（最多 5 檔），美元，從區間起點的 0% 開始；用 uPlot
// 色弱也分得出：大盤三條用不同的虛線、個股用實線；線尾直接標名稱；滑到某條線時那條變粗、其他變淡
"use strict";
const Chart = (() => {
  // 交易日數；Infinity＝全部（從 2020-02 節目開始）；"mention"＝首次提及（以最早被提到那檔的進場日為 0%）；
  // "each"＝各自起算（第二十一版：每檔從自己的首次提及起算，和 S&P 500 同期比）
  const RANGES = ["each", "mention", 5, 20, 60, 126, 252, 756, 1260, Infinity];
  // 各自起算：橫軸是距離首次提及的交易日，第 −21 天（提到前約 1 個月）到第 +252 天（1 年）
  const EACH_PRE = 21, EACH_POST = 252, EACH_TICKS = [-21, 0, 63, 126, 189, 252];
  const BAND_FILL = "rgba(110, 110, 110, 0.13)", BAND_LINE = "#8f8f8f", BG = "#fcfaf5";  // BG：走勢圖區塊的底色（style.css 的 --panel）
  const MENTION_PAD = 0.05, MENTION_PAD_MIN = 10;  // 首次提及：往前多顯示整段期間的 5%，最少 10 個交易日
  const BENCH = [
    // 第十八版：大盤線加粗約 40%、顏色加深；S&P 500 從點線改成間距大一點的虛線（13 吋螢幕、40–50 公分外也看得清楚）
    { key: "spy", name: T.spyLong, short: T.spy, color: "#2e2e2e", dash: [6, 4], priceCur: "USD" },
    { key: "sox", name: T.soxLong, short: T.sox, color: "#555555", dash: [10, 3, 2, 3], priceCur: "IDX" },
  ];
  const BENCH_W = 2.1, STOCK_W = 2.5;  // 第十八版：大盤 1.5 → 2.1、個股 2 → 2.5（個股仍然比大盤粗）
  const FONT_PX = 14;  // 軸上的字、線尾名稱（第十八版：12 → 14px）
  const MARK_PX = 13;  // 首次提及的標籤、各自起算的縱軸標題
  const faded = (hex) => hex + "8c";  // 選了股票之後，大盤線變淡一點（約 55%）但不變細
  // 2026-11-25：個股線不用藍和橘（橘＝看多、藍＝看空，是「他怎麼說」標記的顏色；同一頁一個顏色只代表一件事）
  const STOCK_COLORS = ["#6b3fa0", "#2f6f7e", "#7a5c3e", "#9d2f6b", "#5b6b2a"];
  // 畫布上的字和量字寬用的字型，和 CSS 的 --sans 同一份（2026-11-27：CSS 加了 BlinkMacSystemFont 後兩邊不一樣，量出來的寬度和畫出來的不同，刻度超出圖）
  const FONT = getComputedStyle(document.documentElement).getPropertyValue("--sans").trim() || "sans-serif";
  let u = null, el, marksEl, tip, view = null, focused = null, placed = [], band = null, endsPlaced = null;
  // 「他怎麼說」（2026-11-25）：正在看明細的那檔 { ticker, items }；2026-11-26 起畫成走勢圖正下方的多空次數柱狀圖
  let says = null, guideEl = null, bars = null, onPick = null, lastTouch = 0;

  function rebase(vals, start, base = vals.slice(start).find((v) => v != null)) {
    return vals.slice(start).map((v) => (v == null || base == null ? null : (v / base - 1) * 100));
  }

  // 首次提及模式：以最早被提到那檔的進場日為 0%。那一檔和大盤用進場日的開盤價當基準（大盤的開盤價由明細的
  // 「至今報酬」反推：最後收盤 ÷ (1 + 至今報酬)），所以那一檔線上最後的數字等於明細表的至今報酬。
  // 其他股票用進場日前一天的收盤當基準（沒有那天的開盤價）；同一天進場的用自己的進場價。
  function mentionBases(b, stocks, ai) {
    const first = stocks.reduce((a, s) => (s.entry_day < a.entry_day ? s : a));
    const last = (arr) => arr[arr.length - 1];
    const bases = { spy: last(b.spy) / (1 + first.bench.spy), sox: last(b.sox) / (1 + first.bench.sox) };
    stocks.forEach((s) => {
      bases[s.ticker] = s.entry_day === first.entry_day ? s.open
        : s.c.slice(0, ai).reverse().find((v) => v != null) ?? s.c.slice(ai).find((v) => v != null);
    });
    return bases;
  }

  // 各自起算（第二十一版）：縱軸是和 S&P 500 同期比的報酬差（%）。數字由 update.py 算好（股價檔的 x：第 t 天＝
  // （個股第 t 天收盤 ÷ 進場日開盤 − 1）−（S&P 500 同樣算法），和數據觀察第 2 章同一個算法），這裡只畫。
  // S&P 500 是 0% 的虛線；背景是第 2 章那批股票每天的中位數（灰線）和中間 50%（灰帶），在 drawBand 畫（不是 uPlot 的線，
  // 滑過去不會變粗、小視窗也不列）。不畫費半，也不需要首次提及的垂直線。還沒滿一年的線尾寫「代號（第 N 天）」
  function buildEach(b, stocks) {
    const xs = Array.from({ length: EACH_PRE + EACH_POST + 1 }, (_, i) => i - EACH_PRE);
    const at = (arr, off) => xs.map((t) => { const v = arr ? arr[t + off] : null; return v == null ? null : v * 100; });
    const bg = band && band.median ? { med: at(band.median, band.pre), lo: at(band.q25, band.pre), hi: at(band.q75, band.pre) } : null;
    // S&P 500 的名稱寫在圖裡面、虛線右端的上方（寫在圖的右邊太長，手機上畫線的區域會被擠窄）
    const lines = [{ ...BENCH[0], name: T.each.spy, short: T.each.spy, width: BENCH_W, stroke: faded(BENCH[0].color), ys: xs.map(() => 0),
                     inside: true },
      ...stocks.map((s) => {
        const last = (s.x || []).length - 1 - EACH_PRE;  // 最新一天是第幾天
        const open = last < EACH_POST ? last : null;
        return { name: s.ticker, short: open == null ? s.ticker : T.each.tail(s.ticker, open), color: s.color, dash: null, width: STOCK_W,
                 ys: at(s.x, EACH_PRE), tailAt: open, own: { ai: b.dates.indexOf(s.entry_day), c: s.c, open: s.open } };
      })];
    return { each: true, xs, lines, bg, dates: b.dates };
  }

  function build(b, stocks, days) {
    if (days === "each" && stocks.length) return buildEach(b, stocks);
    const n = b.dates.length, mention = days === "mention" && stocks.length > 0;
    let start = Math.max(0, n - 1 - (days === "mention" ? 5 : days)), bases = {};
    if (mention) {
      const ai = b.dates.indexOf(stocks.reduce((a, s) => (s.entry_day < a.entry_day ? s : a)).entry_day);
      start = Math.max(0, ai - Math.max(MENTION_PAD_MIN, Math.round(MENTION_PAD * (n - 1 - ai))));
      bases = mentionBases(b, stocks, ai);
    }
    const xs = b.dates.slice(start).map((d) => Date.parse(d + "T00:00:00Z") / 1000);
    const lines = [
      ...BENCH.map((x) => ({ ...x, width: BENCH_W, stroke: stocks.length ? faded(x.color) : x.color, price: b[x.key] })),
      ...stocks.map((s) => ({ name: s.ticker, short: s.ticker, color: s.color, dash: null, width: STOCK_W, price: s.c,
                              priceCur: "USD", entry: s.entry_day, date: s.date })),
    ];
    lines.forEach((l) => {
      const base = bases[l.key || l.name];
      l.ys = base ? rebase(l.price, start, base) : rebase(l.price, start);
      l.prices = l.price.slice(start);
    });
    return { xs, lines, dates: b.dates.slice(start) };
  }

  // 線樣小圖；vertical 是首次提及的垂直虛線
  const sample = (l, vertical) => (vertical
    ? `<svg width="6" height="12" aria-hidden="true"><line x1="3" y1="0" x2="3" y2="12" stroke="${l.color}" stroke-width="1.5" stroke-dasharray="2 3"/></svg>`
    : `<svg width="18" height="6" aria-hidden="true"><line x1="0" y1="3" x2="18" y2="3" stroke="${l.color}" ` +
      `stroke-width="2"${l.dash ? ` stroke-dasharray="${l.dash.join(" ")}"` : ""}/></svg>`);

  // 游標旁的小視窗：日期，每條線的名稱、到那天的報酬率、一股的價格，依報酬率由高到低
  function showTip() {
    const { idx, left, top } = u.cursor;
    if (!view || idx == null || left == null || left < 0) { tip.hidden = true; guideAt(null); return; }
    if (view.each) tip.innerHTML = eachTip(idx);
    else {
    const rows = view.lines.map((l) => ({ l, y: l.ys[idx], p: l.prices[idx] }))
      .sort((a, b) => (a.y == null) - (b.y == null) || b.y - a.y);
    tip.innerHTML = `<p class="tip-day">${F.date(view.dates[idx])}</p><table><tbody>` + rows.map(({ l, y, p }) =>
      `<tr><td>${sample(l)} ${F.esc(l.name)}</td><td class="n ${F.cls(y)}">${F.pct(y == null ? null : y / 100)}</td>` +
      `<td class="n">${F.price(p, l.priceCur)}</td></tr>`).join("") +
      `</tbody></table><p class="tip-note">${T.adjusted}</p>`;
    }
    const sb = saysTip(idx);  // 那一格的多空次數：「2023 年 1 月・看多 N・看空 N・觀望 N」
    if (sb) tip.insertAdjacentHTML("beforeend", `<p class="tip-says">${sb}</p>`);
    const he = hiddenEntries();  // 太近、沒寫在圖上的首次提及
    if (he.length) tip.insertAdjacentHTML("beforeend", `<p class="tip-entry">${T.entryTip(he.join("・"))}</p>`);
    guideAt(left);
    tip.hidden = false;
    const o = u.over.getBoundingClientRect(), r = el.getBoundingClientRect();
    const x0 = o.left - r.left + left, y0 = o.top - r.top + top, w = tip.offsetWidth, h = tip.offsetHeight;
    const x = x0 + 16 + w <= el.clientWidth ? x0 + 16 : Math.max(0, x0 - 16 - w);
    tip.style.transform = `translate(${x}px, ${Math.min(Math.max(0, y0 - h / 2), el.clientHeight - h)}px)`;
  }

  // 各自起算的小視窗：第幾天；每一檔的報酬差、那天的日期、個股自己的報酬（收盤 ÷ 進場日開盤 − 1），依報酬差由高到低
  function eachTip(idx) {
    const t = view.xs[idx];
    const rows = view.lines.filter((l) => l.own).map((l) => {
      const i = l.own.ai + t, y = l.ys[idx], c = i >= 0 ? l.own.c[i] : null;
      return { l, y, d: y != null && i >= 0 ? view.dates[i] : null, r: y != null && c != null ? c / l.own.open - 1 : null };
    }).sort((a, b) => (a.y == null) - (b.y == null) || b.y - a.y);
    return `<p class="tip-day">${T.each.day(t)}</p><table><thead><tr><th></th><th class="n">${T.each.vs}</th><th>${T.each.date}</th>` +
      `<th class="n">${T.each.own}</th></tr></thead><tbody>` + rows.map(({ l, y, d, r }) =>
      `<tr><td>${sample(l)} ${F.esc(l.name)}</td><td class="n ${F.cls(y)}">${F.pct(y == null ? null : y / 100)}</td>` +
      `<td>${d ? F.date(d) : "—"}</td><td class="n ${F.cls(r)}">${F.pct(r)}</td></tr>`).join("") +
      `</tbody></table><p class="tip-note">${T.each.note}</p>`;
  }

  // 各自起算的背景（在線的下面）：灰帶＝中間 50%、灰線＝中位數；第 0 天一條直線
  function drawBand(plot) {
    if (!view.each) return;
    const ctx = plot.ctx, dpr = devicePixelRatio, X = (i) => plot.valToPos(view.xs[i], "x", true), Y = (v) => plot.valToPos(v, "y", true);
    ctx.save();
    ctx.beginPath(); ctx.rect(plot.bbox.left, plot.bbox.top, plot.bbox.width, plot.bbox.height); ctx.clip();
    if (view.bg) {
      const ok = view.xs.map((_, i) => view.bg.lo[i] != null && view.bg.hi[i] != null);
      const idx = view.xs.map((_, i) => i).filter((i) => ok[i]);
      if (idx.length) {
        ctx.beginPath();
        idx.forEach((i, j) => (j ? ctx.lineTo(X(i), Y(view.bg.hi[i])) : ctx.moveTo(X(i), Y(view.bg.hi[i]))));
        idx.slice().reverse().forEach((i) => ctx.lineTo(X(i), Y(view.bg.lo[i])));
        ctx.closePath(); ctx.fillStyle = BAND_FILL; ctx.fill();
        ctx.beginPath();
        idx.forEach((i, j) => (j ? ctx.lineTo(X(i), Y(view.bg.med[i])) : ctx.moveTo(X(i), Y(view.bg.med[i]))));
        ctx.strokeStyle = BAND_LINE; ctx.lineWidth = 1.6 * dpr; ctx.stroke();
      }
    }
    const x0 = Math.round(plot.valToPos(0, "x", true));
    ctx.strokeStyle = "#5c5c5c"; ctx.lineWidth = dpr;
    ctx.beginPath(); ctx.moveTo(x0, plot.bbox.top); ctx.lineTo(x0, plot.bbox.top + plot.bbox.height); ctx.stroke();
    ctx.restore();
  }

  // 背景的範圍也要放得進圖（縱軸照線和灰帶一起決定）
  function yRange(self, min, max) {
    if (view.each && view.bg) {
      const vs = [...view.bg.lo, ...view.bg.hi].filter((v) => v != null);
      if (vs.length) { min = Math.min(min, ...vs); max = Math.max(max, ...vs); }
    }
    return uPlot.rangeNum(min, max, 0.1, true);
  }

  // ── 時間軸、首次提及、圖例（2026-11-26）────────────────────────────────────────
  // 日期寫在柱狀圖下方，只寫一次；股價圖和柱狀圖之間不放字（uPlot 的 X 軸只畫格線，不寫字）。淡淡的垂直格線同時穿過兩張圖。
  // 「代號 日期」那一排拿掉，首次提及改寫在虛線頂端。手機：百分比寫在格線左上方（圖裡面），線的名稱改成圖下方的圖例，左右用滿
  const AXIS_H = 22, BELOW_GAP = 6, ENTRY_TOP = 24;
  const phoneMQ = matchMedia("(max-width: 600px), (max-height: 500px)");
  let ticks = [], ySplits = [], entries = [], belowEl = null, legendEl = null, footEl = null;
  const measure = (() => { const c = document.createElement("canvas").getContext("2d"); return (t, px) => { c.font = `${px}px ${FONT}`; return c.measureText(t).width; }; })();

  // 刻度：一般模式半年以內放在交易日上（「11/10」，第一個和跨年加年份）；更長用月，間隔 1、2、3、6、12、24 個月裡
  // 字不會擠的最小的那個（12 個月以上只寫年份）；各自起算用固定的天數（提到前 1 個月、提到、3 個月…）
  function xTicks(pw) {
    if (view.each) return EACH_TICKS.map((v, i) => ({ v, label: T.each.ticks[i] }));
    const n = view.xs.length;
    if (n <= 130) {
      const want = Math.max(3, Math.floor(pw / 80)), step = Math.max(1, Math.ceil(n / want));
      let prev = null;
      return view.xs.filter((_, i) => i % step === 0).map((ts) => {
        const d = new Date(ts * 1000), y = d.getUTCFullYear(), out = { v: ts, label: T.axis.day(y, d.getUTCMonth() + 1, d.getUTCDate(), prev !== y) };
        prev = y;
        return out;
      });
    }
    const lo = view.xs[0], hi = view.xs[n - 1], months = (hi - lo) / 86400 / 30.44;
    const step = [1, 2, 3, 6, 12, 24].find((k) => pw / (months / k) >= 72) || 24;
    const d0 = new Date(lo * 1000), out = [];
    for (let y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1; ; m += 1) {
      if (m > 11) { m = 0; y += 1; }
      const ts = Date.UTC(y, m, 1) / 1000;
      if (ts > hi) break;
      if ((y * 12 + m) % step) continue;
      out.push({ v: ts, label: step >= 12 ? String(y) : T.axis.month(y, m + 1, !out.length || m === 0) });
    }
    return out;
  }

  // 首次提及的標籤：寫在虛線頂端（股價圖上方留的一段空白），靠近左右邊緣時往內放、不被切掉。一檔：「首次提及 2020/2/29」；
  // 多檔：「代號 2020/2/29」（該股的顏色）。太近、會互相重疊的都不寫，只留虛線，改寫在小視窗裡
  function entryLayout(plot) {
    const dpr = devicePixelRatio, list = view.each ? [] : view.lines.filter((l) => l.entry && view.dates.indexOf(l.entry) >= 0);
    const one = list.length === 1, left = plot.bbox.left / dpr, right = (plot.bbox.left + plot.bbox.width) / dpr;
    const items = list.map((l) => {
      const text = one ? T.entryOne(T.entryDate(l.date)) : `${l.short} ${T.entryDate(l.date)}`, w = measure(text, MARK_PX);
      const cx = plot.valToPos(view.xs[view.dates.indexOf(l.entry)], "x");
      const x = Math.min(Math.max(left + cx - w / 2, left), right - w);
      return { l, text, w, x, hidden: false };
    }).sort((a, b) => a.x - b.x);
    items.forEach((a, k) => { const b = items[k + 1]; if (b && a.x + a.w + 8 > b.x) { a.hidden = true; b.hidden = true; } });
    entries = items;
    placed = items.map((g) => ({ text: g.text, left: g.x, right: g.x + g.w, hidden: g.hidden, width: el.clientWidth }));  // 給瀏覽器檢查用
  }
  function drawEntries(plot) {
    const ctx = plot.ctx, dpr = devicePixelRatio;
    ctx.font = `${MARK_PX * dpr}px ${FONT}`; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    entries.filter((g) => !g.hidden).forEach((g) => {
      ctx.globalAlpha = focused == null || view.lines.indexOf(g.l) + 1 === focused ? 1 : 0.3;
      ctx.strokeStyle = BG; ctx.lineWidth = 4 * dpr; ctx.lineJoin = "round";
      ctx.strokeText(g.text, g.x * dpr, plot.bbox.top - 7 * dpr);
      ctx.fillStyle = g.l.color; ctx.fillText(g.text, g.x * dpr, plot.bbox.top - 7 * dpr);
    });
    ctx.globalAlpha = 1;
  }
  const hiddenEntries = () => entries.filter((g) => g.hidden).map((g) => `${F.esc(g.l.short)} ${T.entryDate(g.l.date)}`);

  // 手機：百分比刻度寫在每條橫格線的左上方（圖裡面），寫完整的「+1000%」
  function drawYInside(plot) {
    if (!phoneMQ.matches) return;
    const ctx = plot.ctx, dpr = devicePixelRatio;
    ctx.font = `${12 * dpr}px ${FONT}`; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    ySplits.forEach((v) => {
      const y = plot.valToPos(v, "y", true), t = F.pct(v / 100, 0);
      if (y - 14 * dpr < plot.bbox.top) return;
      ctx.strokeStyle = BG; ctx.lineWidth = 3 * dpr; ctx.lineJoin = "round";
      ctx.strokeText(t, plot.bbox.left + 3 * dpr, y - 3 * dpr);
      ctx.fillStyle = "#5c5c5c"; ctx.fillText(t, plot.bbox.left + 3 * dpr, y - 3 * dpr);
    });
  }

  function drawMarks(plot) {
    const ctx = plot.ctx, dpr = devicePixelRatio;
    ctx.save();
    const y0 = plot.valToPos(0, "y", true);
    ctx.strokeStyle = "#d8d3c4"; ctx.lineWidth = dpr;
    ctx.beginPath(); ctx.moveTo(plot.bbox.left, y0); ctx.lineTo(plot.bbox.left + plot.bbox.width, y0); ctx.stroke();
    ctx.setLineDash([2 * dpr, 3 * dpr]);  // 第一次提到那天（進場日）畫一條垂直線
    ctx.lineWidth = 1.5 * dpr;
    view.lines.forEach((l) => {
      const i = l.entry ? view.dates.indexOf(l.entry) : -1;
      if (i < 0) return;
      const x = Math.round(plot.valToPos(view.xs[i], "x", true));
      ctx.strokeStyle = l.color;
      ctx.beginPath(); ctx.moveTo(x, plot.bbox.top); ctx.lineTo(x, plot.bbox.top + plot.bbox.height); ctx.stroke();
    });
    ctx.setLineDash([]);
    drawEntries(plot);
    drawYInside(plot);
    if (view.each) {  // 縱軸標題（各自起算）：圖的左上角
      ctx.font = `${MARK_PX * dpr}px ${FONT}`;
      ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = "#5c5c5c";
      ctx.fillText(T.each.y, 2 * dpr, plot.bbox.top - 14 * dpr);
    }
    if (phoneMQ.matches) { endsPlaced = { labels: [], plotTop: 0, plotBottom: 0 }; ctx.restore(); return; }  // 手機：線的名稱在圖下方的圖例
    // 線尾的名稱（2026-11-26 改）：一起排版，只能在畫線區域的上下範圍內（不跑進下方的柱狀圖）；太近就上下錯開，
    // 離開線尾超過 4 像素的畫一條細引線連回去。圖右邊的（線尾在最右邊）、圖裡面的（各自起算還沒滿一年的線尾、「S&P 500 同期」）都算
    ctx.font = `${FONT_PX * dpr}px ${FONT}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";  // uPlot 畫座標軸時改成置右，這裡要設回來，名稱才會在線尾右邊
    const h = (FONT_PX + 3) * dpr, top = plot.bbox.top + h / 2, bot = plot.bbox.top + plot.bbox.height - h / 2;
    const rightX = plot.bbox.left + plot.bbox.width + 6 * dpr, labs = [];
    view.lines.forEach((l, k0) => {
      const k = k0 + 1, w = ctx.measureText(l.short).width;
      if (l.inside) {  // 各自起算的「S&P 500 同期」：0% 那條虛線的右端，靠右；上方或下方哪邊線少放哪邊
        const lx = plot.bbox.left + plot.bbox.width - w - 4 * dpr, y0 = plot.valToPos(0, "y", true);
        const hits = (ly) => view.lines.filter((m) => m.own).reduce((n, m) => n + m.ys.filter((v, i) => {
          if (v == null) return false;
          const px = plot.valToPos(view.xs[i], "x", true), py = plot.valToPos(v, "y", true);
          return px >= lx - 4 * dpr && px <= lx + w + 4 * dpr && Math.abs(py - ly) < 10 * dpr;
        }).length, 0);
        const ly = hits(y0 + 10 * dpr) < hits(y0 - 10 * dpr) ? y0 + 10 * dpr : y0 - 10 * dpr;
        labs.push({ l, k, w, x: lx, pref: ly, anchor: [lx + w / 2, y0], halo: true });
        return;
      }
      let j = l.ys.length - 1;
      while (j >= 0 && l.ys[j] == null) j--;
      if (j < 0) return;
      const ey = plot.valToPos(l.ys[j], "y", true), ex = plot.valToPos(view.xs[j], "x", true);
      // 還沒滿一年（各自起算）：名稱寫在線尾旁邊，不是圖的右邊；放不下就往左移
      const x = l.tailAt == null ? rightX : Math.min(ex + 6 * dpr, ctx.canvas.width - w - 2 * dpr);
      labs.push({ l, k, w, x, pref: ey, anchor: [l.tailAt == null ? plot.bbox.left + plot.bbox.width : ex, ey], halo: l.tailAt != null });
    });
    // 排版：照想要的高度由上到下，和上面左右重疊的名稱太近就往下推；超出下緣就整串往上推；最後不超出上緣
    // 左右相隔不到 16 像素也算太近（「S&P 500 同期」和右邊的 NVDA 原本貼在一起），要上下錯開
    const overlapX = (a, b) => a.x < b.x + b.w + 16 * dpr && b.x < a.x + a.w + 16 * dpr;
    labs.sort((a, b) => a.pref - b.pref).forEach((a, i) => {
      a.y = Math.min(Math.max(a.pref, top), bot);
      labs.slice(0, i).forEach((b) => { if (overlapX(a, b) && a.y < b.y + h) a.y = b.y + h; });
    });
    for (let i = labs.length - 1; i >= 0; i--) {
      const a = labs[i];
      if (a.y > bot) a.y = bot;
      labs.slice(i + 1).forEach((b) => { if (overlapX(a, b) && a.y > b.y - h) a.y = b.y - h; });
      if (a.y < top) a.y = top;
    }
    labs.forEach((a) => {
      ctx.globalAlpha = focused == null || focused === a.k ? 1 : 0.3;
      if (Math.abs(a.y - a.pref) > 4 * dpr) {  // 細引線連回線尾
        ctx.strokeStyle = a.l.color; ctx.lineWidth = dpr; ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(a.anchor[0], a.anchor[1]); ctx.lineTo(a.x - 2 * dpr, a.y); ctx.stroke();
      }
      if (a.halo) {  // 在圖裡面的名稱：先描一圈底色，別的線穿過也看得清楚
        ctx.strokeStyle = BG; ctx.lineWidth = 4 * dpr; ctx.lineJoin = "round"; ctx.strokeText(a.l.short, a.x, a.y);
      }
      ctx.fillStyle = a.l.color;
      ctx.fillText(a.l.short, a.x, a.y);
    });
    endsPlaced = { labels: labs.map((a) => ({ text: a.l.short, left: a.x / dpr, right: (a.x + a.w) / dpr, top: (a.y - h / 2) / dpr + 1.5,
                                               bottom: (a.y + h / 2) / dpr - 1.5 })),
                   plotTop: plot.bbox.top / dpr, plotBottom: (plot.bbox.top + plot.bbox.height) / dpr };
    ctx.restore();
  }

  function axisSize(self, values) {
    if (phoneMQ.matches) return 0;  // 手機：刻度寫在圖裡面（drawYInside），左邊不留空
    if (!values) return 60;
    return Math.max(48, Math.ceil(Math.max(...values.map((v) => measure(v, FONT_PX)))) + 22);
  }

  function labelRoom() {
    if (phoneMQ.matches) return 8;  // 手機：右邊不寫線的名稱
    // 線尾在圖中間的（還沒滿一年）不用留右邊的空間
    return Math.ceil(Math.max(0, ...view.lines.filter((l) => l.tailAt == null && !l.inside).map((l) => measure(l.short, FONT_PX)))) + 12;
  }

  // 走勢圖框的最下方（uPlot 下面）：柱狀圖（有「他怎麼說」的資料時）＋日期，畫線的區域讓出這一段高度
  // 那檔沒有看多、看空（2026-11-27）：只留一行字的高度，寫「這檔沒有孟恭的多空判斷」，不留白讓人以為壞了
  const NONE_H = 22;
  const barsH = () => (says ? (says.none ? NONE_H : Says.BARS_TOTAL + BELOW_GAP) : 0);
  const eachRows = () => (phoneMQ.matches ? 3 : 2);  // 各自起算的 6 個刻度文字比較長：電腦留兩排、手機三排錯開
  const axisH = () => (view && view.each ? AXIS_H + 16 * (eachRows() - 1) : AXIS_H);
  const belowH = () => barsH() + axisH();
  function size() {
    // 最少 100px（原本 150px：電腦上選了好幾檔、明細很長時走勢圖框只剩約 250px，扣掉柱狀圖和兩排刻度後畫線區域被撐到 150px，
    // 下面那一條就超出框、壓到圖下方的說明，2026-11-26 修）
    return { width: Math.max(200, el.clientWidth), height: Math.max(100, el.clientHeight - belowH()) };
  }

  // 圖下方：只列首次提及不在目前期間的（「（不在此期間）」）
  function marks() {
    if (view.each) {  // 各自起算：圖下方說明灰線和灰帶
      marksEl.innerHTML = view.bg ? `<span><svg width="18" height="6" aria-hidden="true"><line x1="0" y1="3" x2="18" y2="3" stroke="${BAND_LINE}" stroke-width="2"/></svg> ${T.each.all}</span>` +
        `<span><svg width="14" height="10" aria-hidden="true"><rect width="14" height="10" fill="${BAND_FILL}"/></svg> ${T.each.band(band.n)}</span>` : "";
      return;
    }
    const first = view.dates[0];
    marksEl.innerHTML = view.lines.filter((l) => l.entry && l.entry < first).map((l) =>
      `<span>${sample(l, true)} ${T.firstMark(F.esc(l.name), F.date(l.date))}${T.outside}</span>`).join("");
  }

  // 手機的圖例（在圖下方）：線型和圖上一樣（實線、虛線、點虛線）；電腦不顯示（style.css），線尾直接寫名稱
  function legend() {
    if (!legendEl) return;
    legendEl.innerHTML = view.lines.map((l) => `<span>${sample({ color: l.stroke || l.color, dash: l.dash })} ${F.esc(l.short)}</span>`).join("");
  }

  let last = null;
  function render(b, stocks, days) {
    last = [b, stocks, days];
    view = build(b, stocks, days);
    focused = null;
    marks();
    legend();
    const hasEntry = !view.each && view.lines.some((l) => l.entry && view.dates.indexOf(l.entry) >= 0);
    const opts = {
      ...size(),
      // 上面：各自起算的縱軸標題、首次提及的標籤。下面（電腦）：半個字高——最下面一條格線剛好在圖的底邊時，
      // 刻度文字是對著格線置中的，下半截會超出畫布被切掉（2026-11-27 修，例如 TEAM 的 −50%）；手機的字寫在格線上方，不用留
      padding: [view.each ? 30 : hasEntry ? ENTRY_TOP : 12, labelRoom(), phoneMQ.matches ? 0 : Math.ceil(FONT_PX / 2) + 2, 0],
      tzDate: (ts) => uPlot.tzDate(new Date(ts * 1e3), "Etc/UTC"),
      legend: { show: false },
      focus: { alpha: 0.3 },
      cursor: { drag: { x: false, y: false }, points: { size: 6 }, focus: { prox: 16 } },
      scales: view.each ? { x: { time: false, range: [-EACH_PRE, EACH_POST] }, y: { range: yRange } } : { x: { time: true } },
      axes: [
        // X 軸只畫格線（刻度和字在柱狀圖下方，placeBelow），所以股價圖和柱狀圖之間沒有字
        { stroke: "#5c5c5c", grid: { stroke: "#e6e1d3", width: 1 }, ticks: { show: false }, size: 2,
          splits: (u) => (ticks = xTicks(u.bbox.width / devicePixelRatio)).map((t) => t.v), values: (u, sp) => sp.map(() => "") },
        // 寬度照最長的刻度文字算（固定 56px 時「3000%」會壓到刻度線）；手機寫在圖裡面
        { stroke: "#5c5c5c", font: `${FONT_PX}px ${FONT}`, grid: { stroke: "#e6e1d3", width: 1 }, ticks: { stroke: "#d8d3c4", show: !phoneMQ.matches },
          size: axisSize,
          values: (_, vals) => { ySplits = vals; return vals.map((v) => (phoneMQ.matches ? "" : F.pct(v / 100, 0))); } },
      ],
      // S&P 500 的虛線長度照螢幕倍率放大（uPlot 的虛線是畫布像素，高解析度螢幕上會縮成點線）
      series: [{}, ...view.lines.map((l) => ({ label: l.name, stroke: l.stroke || l.color, width: l.width,
                                               dash: l.key === "spy" ? l.dash.map((v) => v * devicePixelRatio) : l.dash || undefined,
                                               spanGaps: false, points: { show: false } }))],
      hooks: {
        setCursor: [showTip],
        drawAxes: [drawBand, entryLayout],
        draw: [drawMarks, placeBelow],
        setSeries: [(p, i) => {  // 滑到的那條變粗
          focused = i;
          p.series.forEach((s, k) => { if (k) s.width = view.lines[k - 1].width * (k === i ? 2 : 1); });
          p.redraw(false);
        }],
      },
    };
    const data = [view.xs, ...view.lines.map((l) => l.ys)];
    if (u) u.destroy();
    el.innerHTML = "";
    u = new uPlot(opts, data, el);
    el.appendChild(tip);
    tip.hidden = true;
    // 重畫時沿用同一個元素（2026-11-27）：導覽第 5 頁挖亮柱狀圖，換成新元素的話挖亮的會是已經不在畫面上的舊元素
    belowEl = belowEl || document.createElement("div");
    belowEl.className = "says-bars";
    delete belowEl.dataset.key;
    el.appendChild(belowEl);  // 走勢圖框的最下方：柱狀圖＋日期，和股價圖共用同一條時間軸（左右邊界、座標一樣）
    guideEl = guideEl || document.createElement("div");  // 柱狀圖上的垂直虛線：獨立的元素，重畫時不會被清掉
    guideEl.className = "bars-guide";
    guideEl.hidden = true;
    el.appendChild(guideEl);
    placeBelow(u);
  }

  // 走勢圖下方那一條：多空次數柱狀圖（2026-11-26，見 says.js）、穿過柱狀圖的格線和首次提及虛線、日期。
  // x 座標都用 uPlot 的 valToPos，所以和股價圖的刻度、左右邊界完全對齊。柱狀圖的時間格照目前範圍的天數自動選（週、月，太細換季）
  function placeBelow(plot) {
    // uPlot 剛建好時 X 軸的範圍還沒算出來（min、max 是 null），這時候換算的位置是錯的：等它第一次畫的時候再畫（2026-11-26 修）
    if (!belowEl || !view || plot.scales.x.min == null) return;
    const er = el.getBoundingClientRect(), or = plot.over.getBoundingClientRect();
    const ox = or.left - er.left, uh = size().height, pw = plot.bbox.width / devicePixelRatio, W = el.clientWidth;
    const line = says ? view.lines.find((l) => l.name === says.ticker) : null;
    const bh = says && (!view.each || (line && line.own)) ? barsH() : 0;
    const key = [says ? says.ticker : "", plot.scales.x.min, plot.scales.x.max, view.lines.length, W, ox.toFixed(1), pw.toFixed(1), uh, bh,
                 ticks.map((t) => t.v).join(",")].join("|");
    if (belowEl.dataset.key === key) { if (bars) bars.line = line; return; }
    belowEl.dataset.key = key;
    const px = (v) => ox + plot.valToPos(v, "x");
    let body = "", unit = null;
    bars = null;
    if (bh && says.none) {
      body += `<text class="bars-none" x="${(ox + 2).toFixed(1)}" y="15">${F.esc(T.says.noCalls)}</text>`;
    } else if (bh) {
      const tradeIdx = (d) => { const i = view.dates.findIndex((x) => x >= d); return i < 0 ? view.dates.length : i; };
      let lo, hi, val, spanDays;
      if (view.each) {
        lo = -EACH_PRE; hi = EACH_POST;
        val = (d) => tradeIdx(d) - line.own.ai;
        const d0 = view.dates[Math.max(0, line.own.ai - EACH_PRE)], d1 = view.dates[Math.min(view.dates.length - 1, line.own.ai + EACH_POST)];
        spanDays = (Date.parse(d1) - Date.parse(d0)) / 864e5;
      } else {
        lo = view.xs[0]; hi = view.xs[view.xs.length - 1];
        val = (d) => Date.parse(d + "T00:00:00Z") / 1000;
        spanDays = (hi - lo) / 86400;
      }
      const x = (d) => px(Math.min(Math.max(val(d), lo), hi));  // 超出範圍的貼在邊上（柱子會被切掉）
      unit = Says.pickUnit(spanDays, pw);
      const m = Says.buckets(says.items, unit), max = Says.maxOf(m);
      // 格線和首次提及的虛線往下穿過柱狀圖
      body += ticks.map((t) => `<line class="bgrid" x1="${px(t.v).toFixed(1)}" x2="${px(t.v).toFixed(1)}" y1="0" y2="${bh}"/>`).join("");
      body += view.lines.filter((l) => l.entry && view.dates.indexOf(l.entry) >= 0).map((l) => {
        const xe = px(view.xs[view.dates.indexOf(l.entry)]).toFixed(1);
        return `<line x1="${xe}" x2="${xe}" y1="0" y2="${bh}" stroke="${l.color}" stroke-width="1.5" stroke-dasharray="2 3"/>`;
      }).join("");
      const g = Says.barsSvg(m, unit, max, { left: ox, right: ox + pw, top: BELOW_GAP, x, inside: ox < 40 });
      body += g.svg;
      bars = { hits: g.hits, unit, m, ox, line };
    }
    // 日期：置中在刻度下面，不超出框。一般模式會和前一個重疊的不寫；各自起算的 6 個刻度都要寫，擠的時候錯開到第二排
    const rowEnd = [], two = view.each;
    body += ticks.map((t) => {
      const w = measure(t.label, 12), x = Math.min(Math.max(px(t.v) - w / 2, 0), W - w);
      let r = rowEnd.findIndex((end) => x >= end + 6);
      if (r < 0) { if (!two && rowEnd.length) return ""; r = rowEnd.length; }
      if (r > (two ? eachRows() - 1 : 0)) return "";
      rowEnd[r] = x + w;
      return `<text class="xtick" x="${x.toFixed(1)}" y="${bh + 15 + r * 16}">${F.esc(t.label)}</text>`;
    }).join("");
    const H = bh + axisH();
    belowEl.style.top = `${uh}px`;
    belowEl.style.height = `${H}px`;
    belowEl.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true">${body}</svg>`;
    guideEl.style.top = `${uh + BELOW_GAP}px`;
    guideEl.style.height = `${Math.max(0, bh - BELOW_GAP)}px`;
    // 柱狀圖只畫明細正在看的那一檔（不是把選了的幾檔合在一起）：說明寫出代號，例如「TSLA：孟恭每月談到幾次」
    // 圖下方兩行（2026-11-27）：線是什麼；柱子是什麼（開頭寫代號，「每月」跟著時間格改字）
    if (footEl) footEl.innerHTML = says ? `<span class="foot-line">${T.says.lineTool}</span>` +
      (bars ? `<span class="foot-line">${F.esc(T.says.barFor(says.ticker, T.says.barsNote(T.says.unitWord[unit])))}</span>` : "") : "";
  }

  // 滑鼠在走勢圖或柱狀圖上：同一條垂直虛線（uPlot 的游標線在股價圖，這條在柱狀圖）
  function guideAt(left) {
    const gd = guideEl;
    if (!gd) return;
    if (left == null || left < 0 || !bars) { gd.hidden = true; return; }
    gd.hidden = false;
    gd.style.left = `${(bars.ox + left).toFixed(1)}px`;
  }

  // 小視窗裡多一行：游標那一天所在時間格的多空次數（觀望不畫柱子，寫在這裡）
  function saysTip(idx) {
    if (!says || !bars) return "";
    let d;
    if (view.each) {
      const i = bars.line && bars.line.own ? bars.line.own.ai + view.xs[idx] : -1;
      d = view.dates[i];
    } else d = view.dates[idx];
    if (!d) return "";
    const k = Says.bucketStart(d, bars.unit), b = bars.m.get(k) || { start: k, bull: 0, bear: 0, flat: 0 };
    return Says.tipText(b, bars.unit);
  }

  // 柱狀圖上的滑鼠、手指：移動時游標跟著（兩張圖同一條虛線、小視窗）；點一下柱子，「他怎麼說」列表篩出那一格
  function barsEvents() {
    const xIn = (e) => (e.touches ? e.touches[0].clientX : e.clientX) - el.getBoundingClientRect().left;
    const move = (e) => {
      if (!u || !bars || !e.target.closest(".says-bars")) return;
      u.setCursor({ left: xIn(e) - bars.ox, top: u.over.clientHeight / 2 });
    };
    el.addEventListener("mousemove", move);
    el.addEventListener("click", (e) => {
      if (!bars || !e.target.closest(".says-bars")) return;
      const h = Says.hitAt(bars.hits, xIn(e));
      if (h && onPick) onPick({ start: h.b.start, end: h.b.end, label: Says.label(h.b, bars.unit) });
    });
    return move;
  }

  function setSays(s) {
    // 同一檔、同一份資料就不重設：明細每次重畫都會呼叫這裡，重設會改走勢圖大小、把剛點出來的游標線和小視窗清掉
    // （手機點柱子＝同時移游標和篩選列表，篩選讓明細重畫）
    if ((s && says && s.ticker === says.ticker && (s.items === says.items || (s.none && says.none))) || (!s && !says)) return;
    says = s;
    el.style.setProperty("--says-h", `${barsH()}px`);  // 單欄（手機、平板直放）時走勢圖框加高這一段柱狀圖（style.css）
    // 等下一個畫面再量高度：明細剛換成「讀取中…」時版面還沒定，當下量到的走勢圖框是暫時變高的；之後明細變長、框縮回去，
    // ResizeObserver 不會通知（它沒看過那個暫時的高度），畫線的區域就會一直太高、超出框（2026-11-26 修）
    requestAnimationFrame(() => { if (u) { u.setSize(size()); placeBelow(u); } });
  }

  // ch2：數據觀察第 2 章已經算好的資料（各自起算的背景）
  function init(chartEl, marksBox, ch2) {
    el = chartEl; marksEl = marksBox; band = ch2 || null;
    legendEl = document.getElementById("chart-legend"); footEl = document.getElementById("says-foot");
    phoneMQ.addEventListener("change", () => { if (last) render(...last); });  // 手機和電腦的刻度、圖例畫法不同：換了就重畫
    tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    new ResizeObserver(() => u && u.setSize(size())).observe(el);
    const onBars = barsEvents();
    let barsTouch = false;
    const touch = (e) => {  // 手指按住或拖曳時顯示那一天，放開就收起（點柱狀圖的不收起，小視窗和篩選留著）
      if (!u) return;
      lastTouch = Date.now();
      barsTouch = !!e.target.closest(".says-bars");
      if (barsTouch) return onBars(e);
      const t = e.touches[0], r = u.over.getBoundingClientRect();
      u.setCursor({ left: t.clientX - r.left, top: t.clientY - r.top });
    };
    el.addEventListener("touchstart", touch, { passive: true });
    el.addEventListener("touchmove", touch, { passive: true });
    el.addEventListener("touchend", () => { if (u && !barsTouch) u.setCursor({ left: -10, top: -10 }); });
    // 手機點一下之後，瀏覽器會補送模擬的滑鼠事件（包括 mouseleave），不能因此把剛點出來的游標線收掉
    el.addEventListener("mouseleave", () => { if (u && Date.now() - lastTouch > 1000) u.setCursor({ left: -10, top: -10 }); });
  }

  // 瀏覽器檢查用（2026-11-27）：每個縱軸刻度文字的上下緣有沒有在畫布裡（電腦是對著格線置中）
  const yLabels = () => (!u ? [] : ySplits.map((v) => { const y = u.valToPos(v, "y") + u.bbox.top / devicePixelRatio;
    return { v, top: phoneMQ.matches ? y - 3 - FONT_PX : y - FONT_PX / 2, bottom: phoneMQ.matches ? y - 3 : y + FONT_PX / 2,
             height: u.height }; }));  // u.height：整個畫布的高度（含上下留白）

  return { init, render, setSays, yLabels, onPick: (fn) => { onPick = fn; }, sample, RANGES, BENCH, STOCK_COLORS, placed: () => placed, ends: () => endsPlaced };
})();

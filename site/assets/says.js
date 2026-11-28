// 「他怎麼說」（2026-11-25 心法呈現第一階段）：明細的「他怎麼說」分頁、走勢圖下方的多空次數柱狀圖、第一章。
// 只呈現他說過什麼：不用「建議」「推薦」「買進訊號」這類字。資料在 says/：index.json（第一章的數字、每檔幾條）和
// 每檔一個檔案；首頁開啟時都不載入，點了股票或第一章快到畫面裡才載入。
"use strict";
const Says = (() => {
  let indexP = null, pop = null, popPinned = null, SUMMARY = null;  // SUMMARY：首頁的 summary.json（第一章範例的首次提及日）
  const cache = new Map();
  const get = (p) => fetch(ROOT + p).then((r) => { if (!r.ok) throw new Error(p); return r.json(); });
  const num = (n) => Number(n).toLocaleString("en-US");

  function index() {
    if (!indexP) indexP = get("says/index.json").catch((e) => { indexP = null; throw e; });
    return indexP;
  }
  async function stock(t) {
    const ix = await index();
    if (!ix.counts[t]) return null;
    if (!cache.has(t)) cache.set(t, get(`says/${encodeURIComponent(t)}.json`).catch((e) => { cache.delete(t); throw e; }));
    return cache.get(t);
  }

  // 形狀本身就看得懂，顏色同時用（2026-11-25）：▲ 橘＝看多、▼ 藍＝看空、● 灰＝觀望。不用紅綠
  // （台美漲跌顏色相反、紅綠是最常見的色弱組合）；橘、藍在整個網站只代表這兩件事。顏色在 style.css
  function shape(dir, size = 12, at = "") {
    const s = size, h = s / 2;
    const body = dir === "bull" ? `<path d="M${h} 1 L${s - 1} ${s - 1.5} L1 ${s - 1.5} Z"/>`
      : dir === "bear" ? `<path d="M1 1.5 L${s - 1} 1.5 L${h} ${s - 1} Z"/>`
      : `<circle cx="${h}" cy="${h}" r="${h - 1.5}"/>`;
    return `<svg class="shape shape-${dir}" ${at}width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true" data-shape="${dir}">${body}</svg>`;
  }
  const dirHtml = (d) => `<span class="dir">${d === "none" ? "" : shape(d) + " "}${T.says.dir[d]}</span>`;

  // 一句話摘要（2026-11-26 拿掉每條的「AI 摘要」標籤，改在列表最上面和方法與限制說明）；英文沒有翻譯的照舊標「Chinese only」
  function summary(it) {
    if (LANG !== "en") return F.esc(it.s);
    return it.s_en ? F.esc(it.s_en) : `<span lang="zh-Hant">${F.esc(it.s)}</span> <span class="tag">${T.says.chineseOnly}</span>`;
  }
  const epLink = (it) => (it.url ? `<a href="${F.esc(it.url)}" target="_blank" rel="noopener noreferrer">EP${it.ep}</a>` : `EP${it.ep}`);
  const early = (it) => (it.early
    ? ` <button type="button" class="early-badge" data-early aria-expanded="false">${T.says.early}</button>` : "");
  // 原話最多 80 字（程式從逐字稿取）；原話位置沒對上的不顯示原話
  const quote = (it) => (it.q
    ? `<blockquote class="say-q" lang="zh-Hant"><p>「${F.esc(it.q)}」</p><span class="tag" lang="${LANG === "en" ? "en" : "zh-Hant"}">${T.says.byEar}</span></blockquote>`
    : `<p class="say-noq">${T.says.noQuote}</p>`);

  function row(it) {
    return `<li class="say"><p class="say-head"><span class="say-date">${F.date(it.d)}</span><span>${epLink(it)}</span>${dirHtml(it.dir)}${early(it)}</p>` +
      `<p class="say-sum">${summary(it)}</p>${quote(it)}</li>`;
  }

  // ── 多空次數柱狀圖（2026-11-26，取代三列標記：讀者不用上下來回對時間）──────────────────
  // 像股價圖下方的成交量：和股價圖共用同一條時間軸；每個時間格一根柱子，看多往上（橘）、看空往下（藍），觀望不畫
  // （放在說明框和列表）。時間格：一年以內用週，超過一年用月；柱子太細（< 3 像素）再換成更大的格（月 → 季）。
  // 柱子高度的刻度是同一檔股票、同一種時間格的最大值，左邊標出來。
  const BAR_H = 70, MIN_W = 3, UNITS = ["week", "month", "quarter"], UNIT_DAYS = { week: 7, month: 30.44, quarter: 91.3 };
  const pad2 = (n) => String(n).padStart(2, "0");
  function bucketStart(d, unit) {
    const [y, m, dd] = d.split("-").map(Number);
    if (unit === "week") {
      const x = new Date(Date.UTC(y, m - 1, dd));
      x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));  // 週一
      return x.toISOString().slice(0, 10);
    }
    return `${y}-${pad2(unit === "month" ? m : Math.floor((m - 1) / 3) * 3 + 1)}-01`;
  }
  function nextStart(s, unit) {
    const x = new Date(s + "T00:00:00Z");
    if (unit === "week") x.setUTCDate(x.getUTCDate() + 7); else x.setUTCMonth(x.getUTCMonth() + (unit === "month" ? 1 : 3));
    return x.toISOString().slice(0, 10);
  }
  // items 依時間格分組：{ start, end, bull, bear, flat, idx }；idx 包含「無明確方向」的條目（篩選列表時也列出）
  function buckets(items, unit) {
    const m = new Map();
    items.forEach((it, i) => {
      const k = bucketStart(it.d, unit);
      if (!m.has(k)) m.set(k, { start: k, end: nextStart(k, unit), bull: 0, bear: 0, flat: 0, idx: [] });
      const b = m.get(k);
      b.idx.push(i);
      if (it.dir in b && it.dir !== "idx") b[it.dir] += 1;
    });
    return m;
  }
  const maxOf = (m) => Math.max(1, ...[...m.values()].map((b) => Math.max(b.bull, b.bear)));
  // 時間格：範圍（天數）一年以內用週，超過用月；柱子寬度小於 3 像素就換成更大的格
  function pickUnit(spanDays, width) {
    let k = spanDays <= 366 ? 0 : 1;
    while (k < UNITS.length - 1 && width / (spanDays / UNIT_DAYS[UNITS[k]]) < MIN_W) k += 1;
    return UNITS[k];
  }
  function label(b, unit) {
    const [y, m] = b.start.split("-").map(Number);
    return unit === "week" ? T.says.bucket.week(F.date(b.start)) : unit === "month" ? T.says.bucket.month(y, m) : T.says.bucket.quarter(y, Math.ceil(m / 3));
  }
  const tipText = (b, unit) => T.says.tip(label(b, unit), b.bull, b.bear, b.flat);

  // 柱狀圖的 SVG 片段。g：{ left, right, top, x(日期) → 像素, inside（左邊沒有空間：列名寫在圖裡面，手機）}
  // 回傳 { svg, hits, bottom }：hits 是每根柱子的左右範圍和時間格（點柱子、滑鼠停的時候用）。
  // 2026-11-26：標題不放在股價圖和柱狀圖之間（改寫在圖下方的說明）；列名「▲ 看多」「▼ 看空」符號在左、字在右，
  // 和刻度的最大值上下錯開，彼此不重疊（瀏覽器檢查會量）
  // 量字寬的字型和 CSS 的 --sans 同一份（2026-11-27）
  const measure = (() => { const c = document.createElement("canvas").getContext("2d");
    return (t, px) => { c.font = `${px}px ${getComputedStyle(document.documentElement).getPropertyValue("--sans").trim() || "sans-serif"}`; return c.measureText(t).width; }; })();
  function barsSvg(m, unit, max, g) {
    const y0 = g.top + BAR_H / 2, half = BAR_H / 2 - 3, hits = [];
    const clip = (v) => Math.min(Math.max(v, g.left), g.right);
    let body = `<line class="bars-base" x1="${g.left}" x2="${g.right}" y1="${y0}" y2="${y0}"/>` +
      `<line class="bars-max" x1="${g.left}" x2="${g.right}" y1="${y0 - half}" y2="${y0 - half}"/>` +
      `<line class="bars-max" x1="${g.left}" x2="${g.right}" y1="${y0 + half}" y2="${y0 + half}"/>`;
    [...m.values()].forEach((b) => {
      let a = g.x(b.start), z = g.x(b.end);
      if (a == null && z == null) return;
      a = clip(a ?? g.left); z = clip(z ?? g.right);
      if (z - a < 0.5) return;
      const w = Math.max(1, z - a - (z - a > 4 ? 1 : 0));
      hits.push({ x0: a, x1: z, b });
      if (b.bull) body += `<rect class="bar-bull" x="${a.toFixed(1)}" y="${(y0 - half * b.bull / max).toFixed(1)}" width="${w.toFixed(1)}" height="${(half * b.bull / max).toFixed(1)}"/>`;
      if (b.bear) body += `<rect class="bar-bear" x="${a.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${(half * b.bear / max).toFixed(1)}"/>`;
    });
    // 2026-11-26 第二次：文字在左、符號在右（符號貼近柱子）：「看多 ▲」「看空 ▼」；列名貼著中線上下，最大值在上下兩條淡線的內側
    // （原本壓在淡線上，被切到），四個彼此上下錯開、不重疊（瀏覽器檢查會量）
    const FS = 11, rows = [["bull", y0 - 4], ["bear", y0 + 13]], maxes = [y0 - half + 12, y0 + half - 3];
    if (g.inside) {  // 左邊沒有空間（手機）：寫在圖裡面靠左，最大值在符號右邊
      rows.forEach(([d, y]) => { body += shape(d, 10, `x="${g.left + 3}" y="${y - 9}" `); });
      maxes.forEach((y) => { body += `<text class="bars-max-n halo" x="${g.left + 16}" y="${y}">${max}</text>`; });
    } else {
      const right = g.left - 4, sx = right - 10;  // 符號貼近柱子
      const compact = sx - 4 - Math.max(...rows.map(([d]) => measure(T.says.row[d], FS))) < 2;  // 放不下字就只寫符號
      rows.forEach(([d, y]) => {
        body += shape(d, 10, `x="${sx}" y="${y - 9}" `) +
          (compact ? "" : `<text class="bars-name" x="${sx - 4}" y="${y}" text-anchor="end">${T.says.row[d]}</text>`);
      });
      maxes.forEach((y) => { body += `<text class="bars-max-n" x="${right}" y="${y}" text-anchor="end">${max}</text>`; });
    }
    return { svg: body, hits, bottom: g.top + BAR_H };
  }
  const hitAt = (hits, x) => hits.find((h) => x >= h.x0 - 1 && x <= h.x1 + 1) || null;
  const BARS_TOTAL = BAR_H;

  // 「他怎麼說」列表：日期由新到舊，先顯示 30 條，按「再顯示」多 30 條。filter：點了柱子，只列那一格的條目，有「顯示全部」
  const PAGE = 30;
  function listHtml(data, shown = PAGE, filter = null) {
    if (!data || !data.items.length) return `<p class="empty">${T.says.none}</p>`;
    const items = filter ? data.items.filter((it) => it.d >= filter.start && it.d < filter.end) : data.items;
    const head = filter
      ? `<p class="says-filter"><strong>${filter.label}</strong>・${T.says.count(items.length)}` +
        ` <button type="button" class="link-btn" data-showall>${T.says.showAll}</button></p>`
      : `<p class="says-note">${T.says.listNote(num(data.items.length))}</p>`;
    const more = items.length - shown;
    return head + `<ol class="says">${items.slice(0, shown).map(row).join("")}</ol>` +
      (more > 0 ? `<button type="button" class="link-btn says-more" data-more="${shown + PAGE}">${T.says.more(Math.min(PAGE, more))}</button>` : "");
  }

  // 「早期」標記的說明框：滑過顯示；點一下（手機點一下）固定，再點一次或點別處、Esc 關閉
  function showPop(anchor, html, pin) {
    if (!pop) {
      pop = document.createElement("div");
      pop.className = "says-pop";
      pop.setAttribute("role", "dialog");
      pop.hidden = true;
      document.body.appendChild(pop);
      pop.addEventListener("mouseleave", () => { if (!popPinned) hidePop(); });
    }
    pop.innerHTML = html;
    pop.hidden = false;
    const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
    const top = r.top - h - 8 >= 8 ? r.top - h - 8 : Math.min(r.bottom + 8, innerHeight - h - 8);
    pop.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(8, top))}px)`;
    popPinned = pin ? anchor : null;
    document.querySelectorAll("[aria-expanded='true'][data-early]").forEach((b) => b !== anchor && b.setAttribute("aria-expanded", "false"));
    anchor.setAttribute("aria-expanded", String(!!pin));
  }
  function hidePop() {
    if (pop) pop.hidden = true;
    if (popPinned) popPinned.setAttribute("aria-expanded", "false");
    popPinned = null;
  }
  function initPop() {
    const html = `<p class="pop-text">${T.says.earlyNote}</p>`;
    document.addEventListener("mouseover", (e) => {
      const b = e.target.closest("[data-early]");
      if (b && !popPinned && matchMedia("(hover: hover)").matches) showPop(b, html, false);
    });
    document.addEventListener("mouseout", (e) => {
      const b = e.target.closest("[data-early]");
      if (b && !popPinned && !(e.relatedTarget && pop && pop.contains(e.relatedTarget))) hidePop();
    });
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-early]");
      if (b) { if (popPinned === b) hidePop(); else showPop(b, html, true); return; }
      if (pop && !pop.contains(e.target)) hidePop();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && pop && !pop.hidden) { const a = popPinned; hidePop(); if (a) a.focus(); }
    });
    addEventListener("scroll", () => { if (pop && !pop.hidden) hidePop(); }, { passive: true });  // 說明框不跟著捲，捲動就關
  }

  // ── 第一章 ─────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);

  // 範例股票的走勢圖（自己畫的 SVG，照容器寬度）：調整後股價一條線；正下方是多空次數柱狀圖，共用時間軸；最下面是年份。
  // 滑鼠停在任一張圖上（手機點一下）：垂直虛線穿過兩張圖、股價線上標出當天的點、說明框寫「那個月・看多 N・看空 N・觀望 N」；
  // 點柱子：「他說過的幾句話」換成那一格的條目，「顯示全部」回到原本的三條
  function drawExample(box, dates, closes, data, onPick) {
    const W = Math.max(280, box.clientWidth), small = W < 560, plotH = small ? 150 : 200;
    // 手機：價格刻度寫在格線左上方（圖裡面），左右用滿；上面留一段寫首次提及
    const pad = { l: small ? 2 : 66, r: small ? 4 : 10, t: 24 };
    const bottom = pad.t + plotH, barsTop = bottom + 6, H = barsTop + BARS_TOTAL + 26;
    const pts = closes.map((c, i) => [i, c]).filter(([, c]) => c != null);
    const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
    const X = (i) => pad.l + (i / (dates.length - 1)) * (W - pad.l - pad.r);
    const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * plotH;
    const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 3 || 1)));
    const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
    const yt = ticks.filter((_, k) => k % Math.ceil(ticks.length / 4) === 0);
    const years = [...new Set(dates.map((d) => d.slice(0, 4)))].map((y) => [y, dates.findIndex((d) => d.startsWith(y))]);
    const path = pts.map(([i, c], k) => `${k ? "L" : "M"}${X(i).toFixed(1)} ${Y(c).toFixed(1)}`).join("");
    const dateX = (d) => { const i = dates.findIndex((x) => x >= d); return i < 0 ? (d > dates[dates.length - 1] ? W - pad.r : null) : X(i); };
    const span = (Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / 86400000;
    const unit = pickUnit(span, W - pad.l - pad.r), m = buckets(data.items, unit), max = maxOf(m);
    const bars = barsSvg(m, unit, max, { left: pad.l, right: W - pad.r, top: barsTop, x: dateX, inside: small });
    // 首次提及：虛線從股價圖頂端穿過柱狀圖，標籤寫在虛線頂端，靠近邊緣往內放
    const first = SUMMARY && (SUMMARY.bubbles.find((b) => b.ticker === data.ticker) || {}).date;
    const fi = first ? dates.findIndex((x) => x >= first) : -1;
    let entry = "";
    if (fi >= 0) {
      const fx = X(fi), text = T.entryOne(T.entryDate(first)), tw = measure(text, 13);
      const tx = Math.min(Math.max(fx - tw / 2, pad.l), W - pad.r - tw);
      entry = `<line class="entry-line" x1="${fx}" x2="${fx}" y1="${pad.t}" y2="${bars.bottom}"/>` +
        `<text class="entry-label halo" x="${tx.toFixed(1)}" y="${pad.t - 7}">${F.esc(text)}</text>`;
    }
    const cap = document.getElementById("ex-cap");  // 柱狀圖的標題（跟著時間格改字）寫在圖下方，股價圖和柱狀圖之間不放字
    if (cap) cap.innerHTML = `<span class="foot-line">${T.says.lineEx}</span><span class="foot-line">${F.esc(T.says.barsNote(T.says.unitWord[unit], false))}</span>`;
    box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${F.esc(T.says.exChartLabel(data.ticker))}">` +
      yt.map((v) => `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/>` + (small
        ? `<text class="tick halo" x="${pad.l + 3}" y="${Y(v) - 3}">${F.price(v, "USD").replace(".00", "")}</text>`
        : `<text class="tick" x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end">${F.price(v, "USD").replace(".00", "")}</text>`)).join("") +
      years.map(([y, i]) =>
        `<line class="grid" x1="${X(i)}" x2="${X(i)}" y1="${pad.t}" y2="${H - 20}"/><text class="tick" x="${X(i) + 3}" y="${H - 4}">${y}</text>`).join("") +
      `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${bottom}" y2="${bottom}"/>` +
      `<path d="${path}" fill="none" stroke="#3a3a3a" stroke-width="2"/>` +  // 股價線深灰（藍是看空）
      bars.svg + entry +
      `<line class="hover-line" x1="0" x2="0" y1="${pad.t}" y2="${bars.bottom}" visibility="hidden"/>` +
      `<circle class="hover-dot" r="4" cx="0" cy="0" visibility="hidden"/></svg>` +
      `<div class="ex-tip" hidden></div>`;
    const svg = box.querySelector("svg"), line = svg.querySelector(".hover-line"), dot = svg.querySelector(".hover-dot"), tip = box.querySelector(".ex-tip");
    function show(px) {
      if (px < pad.l || px > W - pad.r) return hide();
      const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (dates.length - 1));
      const j = closes.slice(i).findIndex((c) => c != null), k = j < 0 ? i : i + j;
      const x = X(k), d = dates[k], b = m.get(bucketStart(d, unit)) || { start: bucketStart(d, unit), bull: 0, bear: 0, flat: 0 };
      line.setAttribute("x1", x); line.setAttribute("x2", x); line.setAttribute("visibility", "visible");
      if (closes[k] != null) { dot.setAttribute("cx", x); dot.setAttribute("cy", Y(closes[k])); dot.setAttribute("visibility", "visible"); }
      tip.textContent = tipText(b, unit);
      tip.hidden = false;
      tip.style.transform = `translate(${Math.round(Math.min(Math.max(0, x - tip.offsetWidth / 2), W - tip.offsetWidth))}px, ${barsTop - tip.offsetHeight - 2}px)`;
    }
    function hide() { line.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.hidden = true; }
    const px = (e) => (e.touches ? e.touches[0].clientX : e.clientX) - svg.getBoundingClientRect().left;
    svg.addEventListener("mousemove", (e) => show(px(e)));
    svg.addEventListener("mouseleave", hide);
    svg.addEventListener("touchstart", (e) => show(px(e)), { passive: true });
    svg.addEventListener("click", (e) => {
      const y = e.clientY - svg.getBoundingClientRect().top, h = hitAt(bars.hits, px(e));
      show(px(e));
      if (h && y >= barsTop && y <= bars.bottom) onPick({ start: h.b.start, end: h.b.end, label: label(h.b, unit) });
    });
  }

  // 代表性的 2 條（2026-11-27 使用者定，原本 3 條）：看多、看空都有時各一條；優先有原話的；其他依日期由新到舊。顯示時由新到舊
  const N_PICKS = 2;
  function pickTop(items, n = N_PICKS) {
    const ord = [...items].sort((a, b) => (b.q ? 1 : 0) - (a.q ? 1 : 0) || b.d.localeCompare(a.d));
    const out = [];
    if (items.some((it) => it.dir === "bull") && items.some((it) => it.dir === "bear")) {
      out.push(ord.find((it) => it.dir === "bull"), ord.find((it) => it.dir === "bear"));
    }
    for (const it of ord) { if (out.length >= n) break; if (!out.includes(it)) out.push(it); }
    return out.slice(0, n).sort((a, b) => b.d.localeCompare(a.d));
  }

  // 「看全部 N 條」的彈窗：Esc 和關閉鈕都能關（原生 dialog），關掉後焦點回到按鈕
  let allDlg = null, allFrom = null;
  function showAll(title, items, from) {
    if (!allDlg) {
      allDlg = document.createElement("dialog");
      allDlg.id = "says-all";
      allDlg.setAttribute("aria-labelledby", "says-all-title");
      allDlg.innerHTML = `<div class="dialog-head"><h2 id="says-all-title"></h2><button type="button" class="link-btn" data-close>${T.says.close}</button></div>` +
        `<div class="dialog-body"></div>`;
      document.body.appendChild(allDlg);
      allDlg.querySelector("[data-close]").addEventListener("click", () => allDlg.close());
      allDlg.addEventListener("close", () => { if (allFrom) allFrom.focus(); allFrom = null; });
    }
    allFrom = from;
    allDlg.querySelector("h2").textContent = title;
    allDlg.querySelector(".dialog-body").innerHTML = `<p class="says-note">${T.says.listNote(num(items.length))}</p><ol class="says">${items.map(row).join("")}</ol>`;
    allDlg.showModal();
    allDlg.querySelector(".dialog-body").scrollTop = 0;
  }

  async function renderChapter() {
    const ix = await index();
    $("ch1-big").innerHTML = T.says.ch1Big(shape("bull", 22), num(ix.dirs.bull || 0), shape("bear", 22), num(ix.dirs.bear || 0),
                                           shape("flat", 22), num(ix.dirs.flat || 0));
    $("ch1-sub").textContent = T.says.ch1Sub(num(ix.on_site), ix.stocks, num(ix.dirs.none || 0));
    const t = ix.example, [data, prices, bench] = await Promise.all([stock(t), get(`data/prices/${encodeURIComponent(t)}.json`),
                                                                    get("data/benchmarks.json")]);
    const body = $("ch1-body");
    body.innerHTML = `<p class="ch-note">${T.says.ch1Note(num(ix.total_all), num(ix.on_site))} ${how("m-says")}</p>` +
      `<h3>${T.says.ch1Example(t, num(data.items.length))}</h3>` +
      `<figure class="says-fig"><div class="ex-chart" id="ex-chart"></div><figcaption id="ex-cap"></figcaption></figure>` +
      `<h3 id="ch1-list-title">${T.says.quotesTitle}</h3><div id="ch1-list"></div>` +
      `<p class="ch-try"><button type="button" class="link-btn" id="ch1-try">${T.says.ch1Try}</button></p>`;
    // 列表最多 2 條（沒點柱子＝整檔、點了柱子＝那一格），超過 2 條時下面一個「看全部 N 條」打開彈窗
    let cur = { items: data.items, what: t };
    const show = (items, what, head = "") => {
      cur = { items, what };
      $("ch1-list").innerHTML = head + `<ol class="says picks">${pickTop(items).map(row).join("")}</ol>` +
        (items.length > N_PICKS ? `<p class="says-all"><button type="button" class="link-btn" data-all-ch1>${T.says.seeAll(num(items.length))}</button></p>` : "");
    };
    const picks = () => show(data.items, t);
    picks();
    const pick = (f) => {
      const items = data.items.filter((it) => it.d >= f.start && it.d < f.end);
      show(items, f.label, `<p class="says-filter"><strong>${f.label}</strong>・${T.says.count(items.length)}` +
        ` <button type="button" class="link-btn" data-showall-ch1>${T.says.clearPick}</button></p>`);
    };
    $("ch1-list").addEventListener("click", (e) => {
      if (e.target.closest("[data-showall-ch1]")) picks();
      const b = e.target.closest("[data-all-ch1]");
      if (b) showAll(T.says.allTitle(cur.what, num(cur.items.length)), cur.items, b);
    });
    const draw = () => drawExample($("ex-chart"), bench.dates, prices.c, data, pick);
    draw();
    new ResizeObserver(() => { const w = $("ex-chart").clientWidth; if (w && w !== draw.w) { draw.w = w; draw(); } }).observe($("ex-chart"));
    $("ch1-try").addEventListener("click", () => {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      $("tool").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
      setTimeout(() => Search.open(), reduce ? 0 : 450);
    });
  }

  // 「怎麼算的？」：打開方法與限制，跳到相關段落（dialogs.js 的 data-dialog／data-section）
  const how = (section) => `<button type="button" class="link-btn how" data-dialog="method" data-section="${section}">${T.says.how}</button>`;

  // ── 數據觀察（2026-11-25）：從數據觀察頁挑 4 個重點，一句話加一個大數字（數字都由程式從 summary.insights 算）──
  function renderData(summary) {
    const I = summary.insights, t = I.ch1.tests, c2 = I.ch2, c3 = I.ch3;
    // 2026-11-27：大數字改成檔數（第二個仍是百分比）；數字都由程式從 summary.insights 算
    // 提到前 60 個交易日的真正超額報酬中位數（2026-11-27 改正：終點＝節目發佈前最後收盤、分母＝起點價）；正的是多漲
    const pre = c2.pre_median, nw = (s) => `<span class="nowrap">${s}</span>`;
    const stocks = (k) => `${k}<span class="f-unit">${T.says.unitStocks}</span>`;
    const facts = [
      { big: stocks(t.wins), text: T.says.fWin(t.wins, t.n, nw) },
      ...(pre != null ? [{ big: `${pre >= 0 ? "+" : "−"}${Math.abs(Math.round(pre * 100))}%`, text: T.says.fPre(Math.round(c2.pre / 21), pre >= 0, Math.abs(Math.round(pre * 100)), nw) }] : []),
      { big: stocks(c3.fell20), text: T.says.fFell(c3.n, nw) },
      { big: stocks(c3.doubled), text: T.says.fDoubled(c3.n, nw) },
    ];
    $("chd-findings").innerHTML = facts.map((f) => `<div class="finding"><p class="f-big">${f.big}</p><p class="f-text">${f.text}</p></div>`).join("");
    $("chd-note").innerHTML = `${T.says.dataNote(I.ch1.n)} ${how("m-main")}`;
    // 數據觀察頁第 2 章「提到之前，股價已經漲了嗎？」的圖和說明（2026-11-27 使用者定）：同一份 summary.json、同一段畫圖程式
    // （insights.js）；這一章快到畫面裡才下載那段程式、才畫，首頁開啟時不載入
    loadScript(ROOT + "assets/insights.js").then(() => Insights.ch2Block($("chd-fig"), I))
      .catch(() => { $("chd-fig").textContent = T.says.fail; });
  }
  const loadScript = (src) => new Promise((ok, no) => {
    if (typeof Insights !== "undefined") return ok();
    const el = document.createElement("script");
    el.src = src; el.onload = ok; el.onerror = no;
    document.head.appendChild(el);
  });

  // 章節快到畫面裡才載入、才畫（rootMargin 往下多看 600px）；章節列標出目前在哪一章。
  // 首頁開啟時不載入：工具區剛好一個畫面，第一章就在畫面下緣，所以要「使用者捲動過」而且那一章在附近才開始
  function lazy(id, run) {
    const el = $(id);
    if (!el) return;
    let started = false, near = false, scrolled = scrollY > 0;
    const start = () => { if (!started && near && scrolled) { started = true; run(); } };
    new IntersectionObserver((es) => { near = es.some((e) => e.isIntersecting); start(); },
                             { rootMargin: "0px 0px 600px 0px" }).observe(el);
    addEventListener("scroll", () => { scrolled = true; start(); }, { passive: true });
  }

  function initChapters(summary) {
    lazy("ch1", () => renderChapter().catch(() => { $("ch1-sub").textContent = T.says.fail; }));
    lazy("chd", () => renderData(summary));
    const links = [...document.querySelectorAll("#chapnav a[data-ch]")];
    const seen = new Map();
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => seen.set(e.target.id, e.isIntersecting));
      const cur = links.map((a) => a.dataset.ch).filter((id) => seen.get(id)).pop();
      links.forEach((a) => (a.dataset.ch === cur ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
      // 手機上章節列在自己那一行左右滑：目前那章要捲進看得到的地方（只動章節列，不動整頁）
      const on = links.find((x) => x.dataset.ch === cur), nav = $("chapnav");
      if (on && nav.scrollWidth > nav.clientWidth) {
        const l = on.offsetLeft - nav.offsetLeft, r = l + on.offsetWidth;
        if (l < nav.scrollLeft || r > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = l - 12;
      }
    }, { rootMargin: "-45% 0px -50% 0px" });
    links.forEach((a) => { const s = $(a.dataset.ch); if (s) io.observe(s); });
    // 章節列的實際高度給 CSS（scroll-margin-top 用）：跳到一章時標題停在章節列下面，不被蓋住（2026-11-27）
    const bar = $("chapbar");
    if (bar) new ResizeObserver(() => document.documentElement.style.setProperty("--chapbar-h", `${bar.offsetHeight}px`)).observe(bar);
    links.forEach((a) => a.addEventListener("click", (e) => {
      const el = $(a.dataset.ch);
      if (!el) return;
      e.preventDefault();
      history.pushState(null, "", a.hash);
      goTo(el);
    }));
    const first = location.hash && document.querySelector(`.story > [id="${CSS.escape(location.hash.slice(1))}"]`);
    if (first) goTo(first);
  }

  // 跳到一章（2026-11-27 修根本原因）：上面的章節捲到附近才載入，載入後變高，會把目標往下推（點「數據觀察」原本停在第一章中間）。
  // 所以跳過去之後，內容高度一變就再對齊一次；使用者自己捲動（滾輪、手指、按鍵、滑鼠）或 6 秒後就不再管
  function goTo(el) {
    const align = () => el.scrollIntoView({ block: "start" });
    align();
    const story = document.querySelector(".story");
    if (!story) return;
    let done = false;
    const ro = new ResizeObserver(() => { if (!done) align(); });
    const quit = () => {
      if (done) return;
      done = true; ro.disconnect();
      ["wheel", "touchstart", "keydown", "mousedown"].forEach((ev) => removeEventListener(ev, quit));
    };
    ro.observe(story);
    ["wheel", "touchstart", "keydown", "mousedown"].forEach((ev) => addEventListener(ev, quit, { passive: true }));
    setTimeout(quit, 6000);
  }

  function init(summary) { SUMMARY = summary; initPop(); initChapters(summary); }

  // 有沒有看多或看空（只有觀望、無明確方向的，柱狀圖是空的）
  const hasCalls = (d) => !!d && d.items.some((it) => it.dir === "bull" || it.dir === "bear");

  return { init, goTo, hasCalls, pickTop, lazy, how, index, stock, listHtml, shape, hidePop, buckets, bucketStart, maxOf, pickUnit, barsSvg, hitAt, label, tipText, BARS_TOTAL };
})();

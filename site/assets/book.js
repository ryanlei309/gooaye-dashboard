// 心法百科和生活建議（2026-11-27，抽查通過後）：孟恭反覆說的投資原則、投資以外的生活建議。
// 只呈現孟恭說過什麼：不用「建議」「推薦」「買進訊號」這類字。資料在 book/：principles.json、life.json，
// 章節捲到附近才載入（Says.lazy）。預設只列「約在最多集裡說過」的前 12 條，其他「顯示全部」。
"use strict";
const Book = (() => {
  const TOP = 12;
  const $ = (id) => document.getElementById(id);
  const get = (p) => fetch(ROOT + p).then((r) => { if (!r.ok) throw new Error(p); return r.json(); });
  const num = (n) => Number(n).toLocaleString("en-US");
  const en = LANG === "en";

  // 英文沒有翻譯的顯示中文並標「Chinese only」（和「孟恭怎麼說」一樣）
  const tr = (zh, eng) => (!en ? F.esc(zh) : eng ? F.esc(eng)
    : `<span lang="zh-Hant">${F.esc(zh)}</span> <span class="tag">${T.says.chineseOnly}</span>`);
  const epLink = (q) => (q.url ? `<a href="${F.esc(q.url)}" target="_blank" rel="noopener noreferrer">EP${q.ep}</a>` : `EP${q.ep}`);

  // 每年在幾集裡說過的小圖：每年一根柱子，高度以這一條自己的最大值為刻度（看的是「哪幾年說得多」）
  function spark(e, years) {
    const W = 7, G = 2, H = 22, max = Math.max(1, ...years.map((y) => e.years[y] || 0));
    const bars = years.map((y, i) => {
      const v = e.years[y] || 0, h = v ? Math.max(2, Math.round((v / max) * H)) : 0;
      return v ? `<rect x="${i * (W + G)}" y="${H - h}" width="${W}" height="${h}"/>` : "";
    }).join("");
    const label = T.book.sparkLabel(years.map((y) => [y, e.years[y] || 0]));
    return `<svg class="bk-spark" width="${years.length * (W + G) - G}" height="${H + 1}" role="img" aria-label="${F.esc(label)}">` +
      `<title>${F.esc(label)}</title>${bars}<line x1="0" x2="${years.length * (W + G) - G}" y1="${H + 0.5}" y2="${H + 0.5}"/></svg>`;
  }

  function quote(q) {
    return `<li class="say"><p class="say-head"><span class="say-date">${F.date(q.d)}</span><span>${epLink(q)}</span></p>` +
      `<p class="say-sum">${tr(q.s, q.s_en)}</p>` +
      `<blockquote class="say-q" lang="zh-Hant"><p>「${F.esc(q.q)}」</p><span class="tag" lang="${en ? "en" : "zh-Hant"}">${T.says.byEar}</span></blockquote></li>`;
  }

  function card(e, years) {
    const group = e.g ? `<span class="bk-group">${T.book.groups[e.g]}</span>` : "";
    return `<li class="bk" data-key="${e.key}"><details><summary>` +
      `<span class="bk-name">${tr(e.name, e.name_en)}</span>` +
      `<span class="bk-meta">${group}<span class="bk-n">${T.book.eps(num(e.n))}</span>${years ? spark(e, years) : ""}</span></summary>` +
      `<div class="bk-body"><p class="bk-desc">${tr(e.desc, e.desc_en)}</p><ol class="says">${e.quotes.map(quote).join("")}</ol></div></details></li>`;
  }

  // 一章的列表：（原則才有）四組切換、前 12 條、「顯示全部」
  function list(box, entries, years, groups) {
    let g = "all", all = false;
    const draw = () => {
      const pool = entries.filter((e) => g === "all" || e.g === g), shown = all ? pool : pool.slice(0, TOP);
      box.querySelector(".bk-list").innerHTML = shown.map((e) => card(e, years)).join("");
      const more = box.querySelector(".bk-more");
      more.hidden = pool.length <= TOP;
      more.textContent = all ? T.book.showTop(TOP) : T.book.showAll(pool.length);
    };
    box.innerHTML = (groups ? `<div class="textseg bk-groups" role="group" aria-label="${T.book.groupLabel}">` +
      ["all", ...groups].map((k) => `<button type="button" data-g="${k}" aria-pressed="${k === "all"}">${k === "all" ? T.book.allGroups : T.book.groups[k]}` +
        ` <span class="bk-count">${entries.filter((e) => k === "all" || e.g === k).length}</span></button>`).join("") + `</div>` : "") +
      `<ol class="bk-list"></ol><p class="ch-try"><button type="button" class="link-btn bk-more"></button></p>`;
    box.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-g]");
      if (b) {
        g = b.dataset.g; all = false;
        box.querySelectorAll("[data-g]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        draw();
      } else if (ev.target.closest(".bk-more")) { all = !all; draw(); }
    });
    draw();
  }

  async function renderPrinciples() {
    const d = await get("book/principles.json");
    $("ch2-big").innerHTML = T.book.big(num(d.entries.length));
    $("ch2-sub").textContent = T.book.sub(num(d.episodes), num(d.sentences));
    const body = $("ch2-body");
    body.innerHTML = `<p class="ch-note">${T.book.note(d.years[0], d.years[d.years.length - 1])} ${Says.how("m-book")}</p><div id="ch2-list"></div>`;
    list($("ch2-list"), d.entries, d.years, d.groups);
  }

  async function renderLife() {
    const d = await get("book/life.json");
    $("ch4-big").innerHTML = T.book.lifeBig(num(d.entries.length));
    $("ch4-sub").textContent = T.book.lifeSub;
    $("ch4-body").innerHTML = `<p class="ch-note">${T.book.lifeNote} ${Says.how("m-book")}</p><div id="ch4-list"></div>`;
    list($("ch4-list"), d.entries, null, null);
  }

  function init() {
    Says.lazy("ch2", () => renderPrinciples().catch(() => { $("ch2-sub").textContent = T.says.fail; }));
    Says.lazy("ch4", () => renderLife().catch(() => { $("ch4-sub").textContent = T.says.fail; }));
  }

  return { init, spark };
})();

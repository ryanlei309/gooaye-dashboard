// 產品首頁（2026-12-08 改版）：/、/en/。開啟時只讀首頁自己的小檔 data/home.json（不含工具的泡泡資料）；
// 舊網址先由 route.js 轉到工具頁；分析的章節捲到附近才載入（says.js、book.js、cycle.js 原本的規則）；
// 說明視窗（方法與限制、製作過程）等使用者打開才下載它們要的資料。
"use strict";
(async () => {
  if (Route.go("home") || Route.langOnce()) return;
  Route.keepOnSwitch();
  const get = (p) => fetch(ROOT + p).then((r) => { if (!r.ok) throw new Error(p); return r.json(); });
  let full = null;  // 說明視窗要的三個檔，第一次打開才下載
  Dialogs.init(() => (full ||= Promise.all(["data/summary.json", "data/events.json", "data/benchmarks.json"].map(get))
    .catch((e) => { full = null; throw e; })));
  const home = await get("data/home.json");
  hero(home);
  Says.init(home);  // 第一章、數據觀察（滑到附近才載入、才畫）、章節列
  Book.init();  // 心法百科、生活建議（滑到附近才載入）
  Cycle.init();  // 彩蛋：孟恭版投資心路歷程（滑到附近才載入）
})().catch((err) => console.error(err));

// 開頭的大數字和三個重點發現（2026-12-08）：數字都由程式從 home.json 算（和工具、數據觀察同一份、每天更新）。
// 三個重點：勝率、提到前通常已經先漲、一年內曾跌 20% 的檔數（使用者定；第三個用檔數比較具體）；句子沿用數據觀察那一章的
function hero(home) {
  const $ = (id) => document.getElementById(id), m = home.main, I = home.insights;
  $("hero-num").innerHTML = T.headline(F.share(m.spy.win), m.done);
  $("hero-dates").textContent = `${T.priceDate(F.date(home.price_date))}・${T.lastEp(home.last_ep)}`;
  if (!I) return;
  const t = I.ch1.tests, c2 = I.ch2, c3 = I.ch3, pre = c2.pre_median, nw = (s) => `<span class="nowrap">${s}</span>`;
  const facts = [
    { big: F.share(t.wins / t.n), text: T.says.fWin(t.wins, t.n, nw) },
    ...(pre != null ? [{ big: `${pre >= 0 ? "+" : "−"}${Math.abs(Math.round(pre * 100))}%`,
                         text: T.says.fPre(Math.round(c2.pre / 21), pre >= 0, Math.abs(Math.round(pre * 100)), nw) }] : []),
    { big: `${c3.fell20}<span class="f-unit">${T.says.unitStocks}</span>`, text: T.says.fFellOf(c3.n, nw) },
  ];
  $("hero-facts").innerHTML = facts.map((f) => `<div class="finding"><p class="f-big">${f.big}</p><p class="f-text">${f.text}</p></div>`).join("");
  $("hero-facts-note").innerHTML = `${T.says.dataNote(I.ch1.n)} ${Says.how("m-main")}`;
}

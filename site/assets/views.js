// 瀏覽次數（2026-12-08 使用者定）：本站用 GoatCounter 計算瀏覽次數，不使用 cookie、不記錄個人資料。
// 只在公開網站（https://ryanlei309.github.io）、而且不是自動化瀏覽器時才載入；本機預覽和瀏覽器檢查一個請求都不送。
// 網站代碼放在 public/config/goatcounter.json，site_pages.py 寫進 <html data-gc>；沒有代碼就什麼都不做。
// 只連兩個網址：gc.zgo.at（GoatCounter 官方的計數程式，固定版本 v5、加完整性檢查碼）和 代碼.goatcounter.com（送出瀏覽、讀累計次數）。
// 頁尾「累計瀏覽 N 次」：讀 GoatCounter 公開的全站累計（後台要打開 Allow adding visitor counts on your website）；
// 讀不到或不是正數就不顯示這一行，不顯示 0 或錯誤訊息。
"use strict";
(() => {
  const SITE_HOST = "ryanlei309.github.io";
  const SCRIPT = "https://gc.zgo.at/count.v5.js";
  const SRI = "sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ";  // 官方文件給的，2026-12-08 下載後自己算過一致
  const code = document.documentElement.dataset.gc || "";
  if (!/^[a-z0-9-]+$/.test(code) || location.protocol !== "https:" || location.hostname !== SITE_HOST || navigator.webdriver) return;
  const base = `https://${code}.goatcounter.com`;

  const s = document.createElement("script");
  s.async = true;
  s.src = SCRIPT;
  s.integrity = SRI;
  s.crossOrigin = "anonymous";
  s.dataset.goatcounter = base + "/count";
  document.head.appendChild(s);

  fetch(base + "/counter/TOTAL.json", { credentials: "omit" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      const n = j ? Number(String(j.count).replace(/[^0-9]/g, "")) : 0;
      const box = document.getElementById("views"), out = document.getElementById("views-text");
      if (!(n > 0) || !box || !out) return;
      out.textContent = T.views(n.toLocaleString("en-US"));
      box.hidden = false;
    })
    .catch(() => {});
})();

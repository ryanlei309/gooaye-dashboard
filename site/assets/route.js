// 網址的轉址規則（2026-12-08 產品首頁改版）：首頁 /、/en/；工具 /tool/、/en/tool/；數據觀察不變。
// GitHub Pages 不能在伺服器端轉址，所以由這個檔在頁面一打開時判斷（網站的安全設定不允許寫在 HTML 裡的程式）。
// 舊網址：#tour-1～9（導覽第幾頁）、#tool（工具區）→ 工具頁；?lang=en → 英文版。其他錨點（#method、#ch1…）留在原頁。
// 網址裡其他的 ?參數 和 #錨點 原樣帶過去；用 location.replace，「上一頁」不會卡在轉址前的那頁。
// target() 是純函式（不碰 location），tests/test_site_static.py 用 node 逐條測。
"use strict";
const Route = (() => {
  const KEY_LANG = "gooaye.lang.checked";
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  };

  // page："home"／"tool"；lang："zh"／"en"。回傳相對於目前頁面的新網址；不用轉就回傳 null
  function target(page, lang, search, hash) {
    const p = new URLSearchParams(search || "");
    const toEn = lang === "zh" && p.get("lang") === "en";
    if (toEn) p.delete("lang");
    const toTool = page === "home" && (/^#tour-[1-9]$/.test(hash || "") || hash === "#tool");
    if (!toEn && !toTool) return null;
    const h = hash === "#tool" ? "" : hash || "";
    const q = p.toString();
    const path = (page === "tool" ? "../" : "") + (toEn ? "en/" : "") + (toTool || page === "tool" ? "tool/" : "");
    return path + (q ? "?" + q : "") + h;
  }

  // 一打開就檢查；要轉就轉，回傳 true（呼叫的程式就不用再做別的事）
  function go(page) {
    const to = target(page, LANG, location.search, location.hash);
    if (to === null) return false;
    location.replace(to);
    return true;
  }

  // 第一次進中文版、瀏覽器語言不是中文：轉到英文版的同一頁（只轉一次；瀏覽器不讓記就不轉，免得每次都被轉走）
  function langOnce() {
    const first = !store.get(KEY_LANG);
    if (!store.set(KEY_LANG, "1") || !first || LANG !== "zh") return false;
    const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    if (!langs[0] || langs.some((l) => /^zh\b/i.test(l || ""))) return false;
    const en = document.querySelector('[data-lang-link][hreflang="en"]');
    if (!en) return false;
    location.replace(en.getAttribute("href").split("#")[0] + location.search + location.hash);
    return true;
  }

  // 語言切換：網址跟著換，保留 ?s=… 和 #method 這類網址
  function keepOnSwitch() {
    document.querySelectorAll("[data-lang-link]").forEach((a) => a.addEventListener("click", () => {
      a.href = a.getAttribute("href").split(/[?#]/)[0] + location.search + location.hash;
    }));
  }

  return { target, go, langOnce, keepOnSwitch, store, KEY_LANG };
})();

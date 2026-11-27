// 彩蛋「孟恭版投資心路歷程」（2026-11-27 使用者定）：生活建議之後，章節列沒有它。資料在 cycle/cycle.json，捲到附近才載入。
// S&P 500 2020 年至今的月線（手繪感：SVG 位移濾鏡＋淡淡的第二筆），9 個真實轉折點各配一句孟恭那一週節目裡說的話
// （候選表 data/labels/cycle_picks_v1.xlsx，使用者挑；沒有候選的點只寫日期）。
// 文字是一句話摘要，遇到逗號換行（空格不換）；點文字跳出原話、集數連結、以原音為準。
// 引線：從轉折點斜斜拉到文字，每條角度不同；不能互相交叉、不能壓到曲線或別的文字（下面的 layout 逐一檢查，排不下就換角度、長度）。
// 整張圖畫在固定大小的座標（W×H）裡、照容器寬度縮放：手機和電腦是同一張橫向圖；手機點一下圖打開放大檢視（可以雙指縮放、左右拖動）。
"use strict";
const Cycle = (() => {
  // 英文摘要長很多：圖高一點，上下留更多位置給文字（曲線本身一樣寬）。
  // 2026-11-27 使用者定：整張圖壓扁約 15%（中文 700→595、英文 860→731），電腦一個畫面看得完標題、圖和時間軸
  const W = 1100, H = LANG === "en" ? 731 : 595, PAD = LANG === "en" ? { l: 16, r: 16, t: 196, b: 221 } : { l: 16, r: 16, t: 128, b: 162 };
  const AXIS_Y = H - 8;
  const DFS = 11.5, DLH = 15;  // 日期的字級和行高（座標單位）
  const FS = LANG === "en" ? 13 : 15, LH = LANG === "en" ? 16 : 19;  // 摘要：英文句子長，字小一點（CSS 同步）
  const PHONE = 700;  // 容器比這個窄：整張圖縮小，點一下打開放大檢視
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let data = null, pop = null, zoom = null, popFrom = null, info = null;

  // 摘要遇到逗號換行（使用者定：空格不換）；行尾的句號拿掉
  const splitText = (s) => s.replace(/[。．.]$/, "").split(/[，,]\s*/).filter(Boolean);
  // 英文句子長：逗號、分號換行；一段超過約 48 個字母時平均分成幾行（在空格換，最後一行不會只剩一個字）
  function splitEn(s, max = 48) {
    const out = [];
    s.replace(/\.$/, "").split(/(?<=[,;])\s+/).forEach((part) => {
      const words = part.split(" "), n = Math.ceil(part.length / max);
      // 最少的行數 n：從平均寬度開始，每行塞到這個寬度為止；行數超過 n 就把寬度放寬一點再試
      for (let width = Math.ceil(part.length / n); ; width += 1) {
        const ls = [];
        let line = "";
        words.forEach((w) => { if (line && (line + " " + w).length > width) { ls.push(line); line = w; } else line = line ? line + " " + w : w; });
        ls.push(line);
        if (ls.length <= n) { out.push(...ls); break; }
      }
    });
    return out;
  }
  const textOf = (p) => (LANG === "en" && p.s_en ? p.s_en : p.s);
  const linesOf = (p, max) => (LANG === "en" && p.s_en ? splitEn(p.s_en, max) : splitText(p.s));
  const WRAPS = LANG === "en" ? [48, 42, 36, 30] : [0];  // 英文排不下就換窄一點的行寬再排（中文只照逗號換行）

  // ── 座標 ───────────────────────────────────────────────────
  function scales() {
    const s = data.series, t0 = Date.parse(s[0].m + "-01"), last = s[s.length - 1].m;
    const t1 = Math.max(Date.parse(last + "-28"), ...data.points.map((p) => Date.parse(p.date)));
    const all = [...s.map((x) => ({ t: Date.parse(x.m + "-28"), c: x.c })), ...data.points.map((p) => ({ t: Date.parse(p.date), c: p.c, p }))]
      .sort((a, b) => a.t - b.t);
    const lo = Math.min(...all.map((x) => x.c)), hi = Math.max(...all.map((x) => x.c));
    const X = (t) => PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
    const Y = (c) => PAD.t + (1 - (c - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    return { all, X, Y, t0, t1 };
  }

  // ── 幾何：線段相交、方框 ─────────────────────────────────────
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function segHit(p1, p2, q1, q2) {
    const d1 = cross(q1, q2, p1), d2 = cross(q1, q2, p2), d3 = cross(p1, p2, q1), d4 = cross(p1, p2, q2);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  }
  const boxHit = (a, b, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
  function segBox(p, q, b) {  // 線段碰到方框（端點在框內，或和四邊相交）
    const inside = (z) => z[0] > b.x && z[0] < b.x + b.w && z[1] > b.y && z[1] < b.y + b.h;
    if (inside(p) || inside(q)) return true;
    const c = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
    return c.some((z, i) => segHit(p, q, z, c[(i + 1) % 4]));
  }

  // 每個點的文字放哪裡：試很多個角度和長度，挑分數最低、而且不壓到任何東西的；排不下就回頭換前一個（深度優先，有上限）
  function layout(pts, curve, obstacles) {
    const segs = curve.slice(1).map((q, i) => [curve[i], q]);
    // 只畫圓點的低點（2026-11-27 使用者選 B）：日期直接寫在圓點旁邊，不拉引線。候選位置是下面、左下、右下、上面、右邊、左邊，
    // 和有文字的點一起排（一起找所有點都不重疊的組合）；圓點本身（可以點的範圍）也不能被別的文字、引線壓到
    const dotCands = (pt) => {
      const { r, w, h } = pt, sq = { x: pt.x - r, y: pt.y - r, w: 2 * r, h: 2 * r }, out = [];
      const spots = [[-w / 2, r + 1], [-w + 6, r - 2], [-6, r - 2], [-w / 2, -r - h - 1], [r + 1, -h / 2], [-r - w - 1, -h / 2],
        [-w - r + 2, r - 4], [r - 2, r - 4], [-w - r + 2, -r - h + 4], [r - 2, -r - h + 4],  // 斜角
        [-w / 2, r + 12], [-w / 2, -r - h - 12], [r + 12, -h / 2], [-r - w - 12, -h / 2]];  // 稍微遠一點
      spots.forEach(([dx, dy], k) => {
        const box = { x: pt.x + dx, y: pt.y + dy, w, h };
        if (box.x < 4 || box.x + w > W - 4 || box.y < 4 || box.y + h > AXIS_Y - 16) return;
        if (curve.some(([cx, cy]) => cx > box.x - 3 && cx < box.x + w + 3 && cy > box.y - 3 && cy < box.y + h + 3)) return;
        if (obstacles.some((o) => boxHit(box, o, 4) || boxHit(sq, o, 2))) return;
        if (pts.some((o) => o !== pt && segBox([o.x - (o.r || 8), o.y - (o.r || 8)], [o.x + (o.r || 8), o.y + (o.r || 8)], box))) return;
        out.push({ deg: null, e: [pt.x, pt.y], s0: [pt.x, pt.y], box, sq, score: k * 10 });
      });
      return out;
    };
    // 有引線的位置：每個角度、每個長度試一次。只畫圓點的低點在旁邊都放不下時，也可以用短引線（100 以內）把日期拉開
    const leadCands = (pt, maxLen) => {
      const out = [];
      for (let deg = -165; deg <= 165; deg += 7.5) {
        if (Math.abs(deg) < 15 || Math.abs(deg) > 165) continue;  // 不要水平
        for (let len = 38; len <= maxLen; len += 14) {
          const a = (deg * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
          const e = [pt.x + dx * len, pt.y + dy * len];
          const bx = dx < -0.34 ? e[0] - pt.w + 3 : dx > 0.34 ? e[0] - 3 : e[0] - pt.w / 2;
          const box = { x: bx, y: dy < 0 ? e[1] - pt.h - 2 : e[1] + 2, w: pt.w, h: pt.h };
          if (box.x < 4 || box.x + box.w > W - 4 || box.y < 4 || box.y + box.h > AXIS_Y - 16) continue;
          const s0 = [pt.x + dx * (pt.p.dot ? 12 : 7), pt.y + dy * (pt.p.dot ? 12 : 7)];  // 引線從圓圈外面開始
          if (obstacles.some((o) => boxHit(box, o, 4) || segBox(s0, e, o))) continue;
          if (curve.some(([cx, cy]) => cx > box.x - 5 && cx < box.x + box.w + 5 && cy > box.y - 5 && cy < box.y + box.h + 5)) continue;
          if (segs.some(([c1, c2]) => segHit(s0, e, c1, c2))) continue;
          if (pts.some((o) => o !== pt && (Math.hypot(o.x - e[0], o.y - e[1]) < (o.r || 8) + 1 ||
              segBox([o.x - (o.r || 8), o.y - (o.r || 8)], [o.x + (o.r || 8), o.y + (o.r || 8)], box)))) continue;
          const wrongSide = (pt.up && dy > 0) || (!pt.up && dy < 0) ? 70 : 0;
          const steep = Math.abs(Math.abs(deg) - 90) < 12 ? 30 : 0;  // 斜的：不要垂直
          out.push({ deg, e, s0, box, score: len + wrongSide + steep });
        }
      }
      return out.sort((a, b) => a.score - b.score).slice(0, 900);
    };
    const cands = pts.map((pt) => {
      if (!pt.p.dot) return leadCands(pt, 360);
      const sq = { x: pt.x - pt.r, y: pt.y - pt.r, w: 2 * pt.r, h: 2 * pt.r };
      return [...dotCands(pt), ...leadCands(pt, 94).map((c) => ({ ...c, sq, score: c.score + 300 }))];
    });
    const chosen = [];
    let steps = 0;
    const lead = (c) => c.deg !== null;  // 只畫圓點的低點沒有引線
    const ok = (c) => chosen.every((o) => !boxHit(c.box, o.box, 6) &&
      !(lead(c) && (segBox(c.s0, c.e, o.box) || (o.sq && segBox(c.s0, c.e, o.sq)))) &&
      !(lead(o) && (segBox(o.s0, o.e, c.box) || (c.sq && segBox(o.s0, o.e, c.sq)))) &&
      !(lead(c) && lead(o) && segHit(c.s0, c.e, o.s0, o.e)) && !(c.sq && boxHit(c.sq, o.box, 2)) && !(o.sq && boxHit(o.sq, c.box, 2)));
    // 擠在一起的點先排（離最近的點不到 60 的，例如 2020-08-10 和 2020-09-23 只差約 20），其餘照選擇少的先排
    const crowd = (i) => Math.min(...pts.map((o, j) => (j === i ? 1e9 : Math.hypot(o.x - pts[i].x, o.y - pts[i].y)))) < 60 ? 0 : 1;
    const order = pts.map((_, i) => i).sort((a, b) => crowd(a) - crowd(b) || cands[a].length - cands[b].length);
    function dfs(k) {
      if (k === order.length) return true;
      const i = order[k];
      // 角度不同：和已經排好的引線角度相差 9 度以內的放後面
      const list = [...cands[i]].sort((a, b) => (a.score + near(a)) - (b.score + near(b)));
      for (const c of list) {
        if (++steps > 300000) return false;
        if (!ok(c)) continue;
        chosen[k] = c; c.i = i;
        if (dfs(k + 1)) return true;
      }
      chosen.length = k;
      return false;
    }
    const near = (c) => (c.deg !== null && chosen.some((o) => o && o.deg !== null && Math.abs(o.deg - c.deg) < 9) ? 45 : 0);
    const found = dfs(0);
    info = { counts: cands.map((c) => c.length), steps, found };  // 給瀏覽器檢查看：每個點有幾個位置可以選、試了幾次
    if (!found) return null;
    const res = [];
    chosen.forEach((c) => (res[c.i] = c));
    return res;
  }

  // ── 畫圖 ───────────────────────────────────────────────────
  function svgFor(interactive) {
    const { all, X, Y, t0, t1 } = scales();
    const curve = all.map((x) => [X(x.t), Y(x.c)]);
    const d = "M" + curve.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" L");
    // 密一點的取樣（每段切幾份）：檢查文字有沒有壓到曲線
    const dense = [];
    curve.slice(1).forEach((q, i) => { const p = curve[i], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 4));
      for (let k = 0; k < n; k++) dense.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); });
    dense.push(curve[curve.length - 1]);
    // 用標記建 SVG（瀏覽器自己給 SVG 的命名空間），程式裡不放任何網址
    const wrap = document.createElement("div");
    wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="egg-svg" role="group" aria-label="${esc(T.cycle.label.replace(/&amp;/g, "&"))}"></svg>`;
    const svg = wrap.firstChild;
    let years = "";
    for (let y = new Date(t0).getUTCFullYear() + 1; Date.parse(`${y}-01-01`) <= t1; y++) {
      const x = X(Date.parse(`${y}-01-01`));
      years += `<line class="egg-yr-line" x1="${x}" x2="${x}" y1="${PAD.t - 20}" y2="${AXIS_Y - 14}"/><text class="egg-yr" x="${x + 4}" y="${AXIS_Y}">${y}</text>`;
    }
    svg.innerHTML = `<defs><filter id="egg-rough${interactive ? "" : "-z"}" x="-2%" y="-5%" width="104%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="11"/>` +
      `<feDisplacementMap in="SourceGraphic" scale="2.4"/></filter></defs>` + years +
      `<path class="egg-curve2" d="${d}" transform="translate(1.6,1.3)" filter="url(#egg-rough${interactive ? "" : "-z"})"/>` +
      `<path class="egg-curve" d="${d}" filter="url(#egg-rough${interactive ? "" : "-z"})"/>`;
    // 右上角的方框：順時鐘轉 10 度，兩行；轉了之後也不能超出圖
    svg.insertAdjacentHTML("beforeend", `<g class="egg-joke">${T.cycle.joke.map((l, k) => `<text x="0" y="${16 + k * 18}">${esc(l)}</text>`).join("")}</g>`);
    const joke = svg.lastElementChild;
    return { svg, curve: dense, X, Y, joke };
  }

  // hitR：只畫圓點的低點，可以點的範圍（座標單位）。畫面上至少 22 像素：圖縮小時放大（2026-11-27 使用者定）
  function draw(box, interactive, hitR = 12) {
    const { svg, curve, X, Y, joke } = svgFor(interactive);
    box.innerHTML = "";
    box.appendChild(svg);
    // 方框量好大小再轉：框的四角轉了以後都要在圖裡
    const jb = joke.getBBox(), jw = jb.width + 20, jh = jb.height + 12;
    joke.insertAdjacentHTML("afterbegin", `<rect x="-10" y="-6" width="${jw}" height="${jh}" rx="2"/>`);
    const th = (10 * Math.PI) / 180, rw = jw * Math.cos(th) + jh * Math.sin(th), rh = jw * Math.sin(th) + jh * Math.cos(th);
    const cx = W - 8 - rw / 2, cy = 8 + rh / 2;
    joke.setAttribute("transform", `translate(${(cx - jw / 2 + 10).toFixed(1)},${(cy - jh / 2 + 6).toFixed(1)}) rotate(10 ${jw / 2 - 10} ${jh / 2 - 6})`);
    const jr = { x: cx - rw / 2, y: cy - rh / 2, w: rw, h: rh };
    // 每個點：日期一行（小字），摘要照逗號換行
    const labels = (max) => data.points.map((p, i) => {
      const x = X(Date.parse(p.date)), y = Y(p.c);
      const ls = p.s && !p.dot ? linesOf(p, max) : [];  // 只畫圓點的低點：只寫日期，摘要點了或滑過才看
      const zhOnly = LANG === "en" && p.s && !p.s_en;
      svg.insertAdjacentHTML("beforeend", `<g class="egg-lab"><text class="egg-date" x="0" y="${DFS}">${esc(T.cycle.date(p.date) + (p.first ? `・${T.cycle.first}` : ""))}</text>` +
        ls.map((l, k) => `<text class="egg-text" x="0" y="${DLH + 4 + FS + k * LH}"${zhOnly ? ' lang="zh-Hant"' : ""}>${esc(l)}</text>`).join("") + "</g>");
      const g = svg.lastElementChild;
      const b = g.getBBox();
      // 附近的高點寫在上面、其他寫在下面（前後約一個半月的月底收盤都不比它高＝高點）；只是偏好，排不下會換邊
      const near = data.series.filter((s) => Math.abs(Date.parse(s.m + "-15") - Date.parse(p.date)) < 50 * 864e5).map((s) => s.c);
      const up = !near.length || p.c >= Math.max(...near) * 0.985;
      // r：排版時要避開的圓點範圍＝看得到的外圈（半徑 9）；可以點的透明大圓（hitR）可以和引線重疊，不影響看
      return { p, i, x, y, g, w: Math.max(b.width, 10) + 6, h: b.height + 4, up, r: p.dot ? 10 : 8 };
    });
    let pts, res = null;
    for (const max of WRAPS) {
      if (pts) pts.forEach((pt) => pt.g.remove());
      pts = labels(max);
      res = layout(pts, curve, [jr]);
      if (res) break;
    }
    // 排不下就不畫引線、文字放在點旁邊（瀏覽器檢查會抓到「沒有引線」）；不偷偷放寬規則
    pts.forEach((pt, k) => {
      const c = res && res[k];
      const bx = c ? c.box.x : pt.x + 10, by = c ? c.box.y : pt.y - pt.h - 10;
      pt.g.setAttribute("transform", `translate(${(bx + 3).toFixed(1)},${(by + 2).toFixed(1)})`);
      // 文字靠引線那一側對齊：引線往左（文字在左邊）就靠右對齊
      if (c && Math.cos((c.deg * Math.PI) / 180) < -0.34) pt.g.querySelectorAll("text").forEach((t) => {
        t.setAttribute("text-anchor", "end"); t.setAttribute("x", pt.w - 6); });
      else if (c && Math.abs(Math.cos((c.deg * Math.PI) / 180)) <= 0.34) pt.g.querySelectorAll("text").forEach((t) => {
        t.setAttribute("text-anchor", "middle"); t.setAttribute("x", (pt.w - 6) / 2); });
      if (c && c.deg !== null) {  // 只畫圓點的低點沒有引線
        const mx = (c.s0[0] + c.e[0]) / 2 + (k % 2 ? 4 : -4), my = (c.s0[1] + c.e[1]) / 2 + (k % 2 ? -3 : 3);
        pt.g.insertAdjacentHTML("beforebegin", `<path class="egg-lead" data-i="${k}" d="M${c.s0[0].toFixed(1)},${c.s0[1].toFixed(1)} ` +
          `Q${mx.toFixed(1)},${my.toFixed(1)} ${c.e[0].toFixed(1)},${c.e[1].toFixed(1)}"/>`);
      }
      if (pt.p.dot && pt.p.s) {
        // 只畫圓點的低點：實心圓點加一圈淡淡的外圈，看得出可以點；透明的大圓是可以點的範圍（畫面上至少 22 像素）
        svg.insertAdjacentHTML("beforeend", `<g class="egg-pt" data-i="${k}"><circle class="egg-pt-hit" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${hitR.toFixed(1)}"/>` +
          `<circle class="egg-pt-ring" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="9"/>` +
          `<circle class="egg-pt-dot" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="5.5"/></g>`);
        if (interactive) {
          const d = svg.lastElementChild;
          d.setAttribute("tabindex", "0");
          d.setAttribute("role", "button");
          d.setAttribute("aria-label", `${T.cycle.date(pt.p.date)}：${textOf(pt.p)}`);
        }
      } else {
        svg.insertAdjacentHTML("beforeend", `<circle class="egg-dot" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="5"/>`);
      }
      // 整個文字框都點得到（行和行之間的空白也算）：透明的底
      pt.g.insertAdjacentHTML("afterbegin", `<rect class="egg-hit" x="-3" y="-2" width="${pt.w.toFixed(1)}" height="${pt.h.toFixed(1)}"/>`);
      pt.g.dataset.i = k;
      pt.g.dataset.box = c ? [c.box.x, c.box.y, c.box.w, c.box.h].map((v) => v.toFixed(1)).join(",") : "";
      if (pt.p.s && interactive) {
        pt.g.setAttribute("tabindex", "0");
        pt.g.setAttribute("role", "button");
        pt.g.setAttribute("aria-label", `${T.cycle.date(pt.p.date)}：${textOf(pt.p)}`);
      }
    });
    if (interactive) {
      const hit = (e) => e.target.closest(".egg-lab[role=button], .egg-pt[role=button]");
      svg.addEventListener("click", (e) => { const g = hit(e); if (g) { hideTip(); openPop(data.points[g.dataset.i], g); } });
      svg.addEventListener("keydown", (e) => {
        const g = hit(e);
        if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openPop(data.points[g.dataset.i], g); }
      });
      // 滑鼠停在只畫圓點的低點（或它的日期）上：小框寫那一週孟恭說的話（摘要），點下去才是完整的彈窗（原話、集數）
      svg.addEventListener("mouseover", (e) => {
        const g = hit(e), p = g && data.points[g.dataset.i];
        if (p && p.dot) showTip(box, g, p); else hideTip();
      });
      svg.addEventListener("mouseleave", hideTip);
    }
    return svg;
  }

  // ── 滑過的小框、原話（彈窗）、放大檢視 ──────────────────────────────
  let tip = null;
  function showTip(box, g, p) {
    if (!tip) { tip = document.createElement("div"); tip.className = "egg-tip"; tip.setAttribute("aria-hidden", "true"); }
    if (tip.parentNode !== box) box.appendChild(tip);
    tip.innerHTML = `<span class="egg-tip-d">${esc(T.cycle.date(p.date))}</span>` +
      `<span${LANG === "en" && !p.s_en ? ' lang="zh-Hant"' : ""}>${esc(textOf(p))}</span><span class="egg-tip-more">${T.cycle.tipMore}</span>`;
    const b = box.getBoundingClientRect(), r = g.getBoundingClientRect();
    tip.hidden = false;
    const left = Math.min(Math.max(r.left + r.width / 2 - b.left - tip.offsetWidth / 2, 0), b.width - tip.offsetWidth);
    const top = r.top - b.top - tip.offsetHeight - 8;
    tip.style.left = `${left}px`;
    tip.style.top = `${top < 0 ? r.bottom - b.top + 8 : top}px`;
  }
  function hideTip() { if (tip) tip.hidden = true; }
  function dialog(cls) {
    const d = document.createElement("dialog");
    d.className = cls;
    d.innerHTML = `<div class="dialog-head"><h2></h2><button type="button" class="link-btn" data-close>${T.cycle.close}</button></div><div class="dialog-body"></div>`;
    d.querySelector("[data-close]").addEventListener("click", () => d.close());
    document.body.appendChild(d);
    return d;
  }
  function openPop(p, from) {
    if (!pop) {
      pop = dialog("egg-pop");
      pop.setAttribute("aria-labelledby", "egg-pop-title");
      pop.querySelector("h2").id = "egg-pop-title";
      pop.addEventListener("close", () => { if (popFrom) popFrom.focus(); popFrom = null; });
    }
    popFrom = from;
    pop.querySelector("h2").textContent = T.cycle.date(p.date);
    const ep = T.cycle.ep(p.ep, p.d);
    const gap = Math.round((Date.parse(p.d) - Date.parse(p.date)) / 864e5);
    const aired = p.far ? `<p class="egg-pop-far">${esc(T.cycle.aired(T.cycle.date(p.d), gap))}</p>` : "";
    pop.querySelector(".dialog-body").innerHTML = `<p class="egg-pop-s"${LANG === "en" && !p.s_en ? ' lang="zh-Hant"' : ""}>${esc(textOf(p))}</p>` +
      `<blockquote class="say-q" lang="zh-Hant"><p>「${esc(p.q)}」</p></blockquote>` +
      aired + `<p class="egg-pop-src">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(ep)}</a>` : esc(ep)}・${T.cycle.byEar}</p>`;
    pop.showModal();
  }
  function openZoom(from) {
    if (!zoom) {
      zoom = dialog("egg-zoom");
      zoom.setAttribute("aria-label", T.cycle.zoomTitle);
      zoom.querySelector("h2").textContent = T.cycle.zoomTitle;
      zoom.addEventListener("close", () => { if (zoom.from) zoom.from.focus(); });
    }
    zoom.from = from;
    const body = zoom.querySelector(".dialog-body");
    body.innerHTML = '<div class="egg-zoom-box"></div>';
    zoom.showModal();
    draw(body.firstChild, true, 12);  // 放大檢視是 1:1，半徑 12＝24 像素
    body.scrollLeft = 0;
  }

  async function render() {
    const box = $("egg-chart");
    try {
      data = await fetch(ROOT + "cycle/cycle.json").then((r) => { if (!r.ok) throw new Error(); return r.json(); });
    } catch { box.textContent = T.cycle.fail; return; }
    const phone = () => box.clientWidth < PHONE;
    const redraw = () => {
      draw(box, !phone(), Math.max(12, (11.5 * W) / box.clientWidth));
      box.classList.toggle("egg-small", phone());
      $("egg-hint").hidden = !phone();
      box.setAttribute("tabindex", phone() ? "0" : "-1");
      box.setAttribute("role", phone() ? "button" : "presentation");
      box.setAttribute("aria-label", phone() ? T.cycle.zoomHint : "");
    };
    redraw();
    let w = box.clientWidth;
    new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== w) { w = box.clientWidth; redraw(); } }).observe(box);
    box.addEventListener("click", () => { if (phone()) openZoom(box); });
    box.addEventListener("keydown", (e) => { if (phone() && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openZoom(box); } });
    $("egg-note").textContent = T.cycle.note.replace(/&amp;/g, "&") +
      (LANG === "en" && data.points.some((p) => p.s && !p.s_en) ? T.cycle.zh : "");
  }

  function init() {
    if (!$("egg")) return;
    $("egg-kicker").textContent = T.cycle.kicker;
    $("egg-title").textContent = T.cycle.title;
    $("egg-sub").textContent = T.cycle.sub.replace("&amp;", "&");
    $("egg-hint").textContent = T.cycle.zoomHint;
    Says.lazy("egg", render);
  }

  return { init, layout, segHit, segBox, info: () => info };
})();

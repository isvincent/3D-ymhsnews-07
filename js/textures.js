// -*- coding: utf-8 -*-
/**
 * 楊梅高中・時空新聞廣播總部 - 3D 動態儀表板、跑馬燈顯示器與程序化材質生成器
 */
import * as THREE from "three";

/**
 * 載入學校校徽貼圖（校徽.jpg）
 */
export function loadSchoolEmblemTexture(onLoaded) {
  const loader = new THREE.TextureLoader();
  const tex = loader.load(
    "./校徽.jpg",
    (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      if (onLoaded) onLoaded(t);
    },
    undefined,
    () => {
      console.warn("校徽.jpg 載入失敗，啟用備援繪製校徽");
    }
  );
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 建立建築玻璃帷幕與燈光窗格材質貼圖
 */
export function createBuildingFacadeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#162033";
  ctx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 10;
  const padX = 10;
  const padY = 10;
  const cellW = 512 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = Math.sin(r * 3.7 + c * 2.3) > -0.25;
      if (lit) {
        const warm = (r + c) % 3 === 0;
        ctx.fillStyle = warm ? "rgba(255, 214, 145, 0.82)" : "rgba(155, 215, 255, 0.65)";
      } else {
        ctx.fillStyle = "rgba(26, 39, 62, 0.95)";
      }
      ctx.fillRect(c * cellW + padX, r * cellH + padY, cellW - padX * 2, cellH - padY * 2);
    }
  }

  // 水平金屬樓層飾條
  ctx.fillStyle = "#24324c";
  for (let r = 0; r <= rows; r++) {
    ctx.fillRect(0, r * cellH - 2, 512, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * 建立時空膠囊上方立體年份銘牌貼圖
 */
export function createCapsuleBadgeTexture({ year, count, isFuture }) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, 256, 128);

  // 背景圓角框
  const bgGrad = ctx.createLinearGradient(0, 0, 256, 128);
  if (isFuture) {
    bgGrad.addColorStop(0, "rgba(10, 26, 46, 0.92)");
    bgGrad.addColorStop(1, "rgba(16, 48, 78, 0.92)");
  } else if (count > 0) {
    bgGrad.addColorStop(0, "rgba(38, 10, 28, 0.94)");
    bgGrad.addColorStop(1, "rgba(18, 24, 42, 0.94)");
  } else {
    bgGrad.addColorStop(0, "rgba(34, 28, 16, 0.92)");
    bgGrad.addColorStop(1, "rgba(18, 24, 38, 0.92)");
  }

  roundRect(ctx, 6, 6, 244, 116, 22);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  ctx.lineWidth = 5;
  ctx.strokeStyle = isFuture ? "#38bdf8" : count > 0 ? "#ee2b88" : "#e8a838";
  ctx.stroke();

  // 年份大字（使用無斜線 0 之清晰字體，避免遠看與 8 混淆）
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 50px 'Noto Sans TC', system-ui, sans-serif";
  ctx.fillText(`${year}`, 128, 64);

  // 狀態小字
  ctx.font = "600 22px 'Noto Sans TC', sans-serif";
  if (isFuture) {
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText("未來預留膠囊", 128, 100);
  } else if (count > 0) {
    ctx.fillStyle = "#ffd166";
    ctx.fillText(`${count} 則新聞剪輯`, 128, 100);
  } else {
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("待收錄檔案", 128, 100);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 集中管理場景中所有即時運作的 3D 儀表板與電視牆顯示器
 */
export class DynamicDisplayManager {
  constructor() {
    this.headlines = [
      "歡迎蒞臨桃園市立楊梅高中・時空新聞廣播總部",
      "點選任一年份時空膠囊即可調閱當年新聞剪輯清單",
    ];
    this.yearsStats = [];
    this.selectedYear = null;
    this.activeHeadline = {
      tag: "YMHS LIVE ARCHIVE",
      title: "楊梅高中歷年新聞剪輯時空典藏系統",
      sub: "請點選廣場中央任一「時空膠囊」開啟年度新聞艙單",
      countText: "2009 - 2026 歷年典藏 + 未來 10 年預留艙",
    };

    this.tickerOffset = 0;
    this.lastBoardDraw = 0;

    // 1. 大樓外牆新聞跑馬燈 Canvas
    this.tickerCanvas = document.createElement("canvas");
    this.tickerCanvas.width = 1024;
    this.tickerCanvas.height = 128;
    this.tickerCtx = this.tickerCanvas.getContext("2d");
    this.tickerTexture = new THREE.CanvasTexture(this.tickerCanvas);
    this.tickerTexture.colorSpace = THREE.SRGBColorSpace;

    // 2. 主播台後方巨型主電視牆 Canvas
    this.mainScreenCanvas = document.createElement("canvas");
    this.mainScreenCanvas.width = 1024;
    this.mainScreenCanvas.height = 512;
    this.mainScreenCtx = this.mainScreenCanvas.getContext("2d");
    this.mainScreenTexture = new THREE.CanvasTexture(this.mainScreenCanvas);
    this.mainScreenTexture.colorSpace = THREE.SRGBColorSpace;

    // 3. 歷年新聞數據柱狀圖儀表板 Canvas
    this.chartCanvas = document.createElement("canvas");
    this.chartCanvas.width = 512;
    this.chartCanvas.height = 320;
    this.chartCtx = this.chartCanvas.getContext("2d");
    this.chartTexture = new THREE.CanvasTexture(this.chartCanvas);
    this.chartTexture.colorSpace = THREE.SRGBColorSpace;

    // 4. 衛星與無人機遙測雷達儀表板 Canvas
    this.radarCanvas = document.createElement("canvas");
    this.radarCanvas.width = 384;
    this.radarCanvas.height = 384;
    this.radarCtx = this.radarCanvas.getContext("2d");
    this.radarTexture = new THREE.CanvasTexture(this.radarCanvas);
    this.radarTexture.colorSpace = THREE.SRGBColorSpace;

    // 5. 廣播聲波示波器與輪轉印刷機轉速錶 Canvas
    this.gaugeCanvas = document.createElement("canvas");
    this.gaugeCanvas.width = 512;
    this.gaugeCanvas.height = 256;
    this.gaugeCtx = this.gaugeCanvas.getContext("2d");
    this.gaugeTexture = new THREE.CanvasTexture(this.gaugeCanvas);
    this.gaugeTexture.colorSpace = THREE.SRGBColorSpace;
  }

  setArchiveData(archive) {
    if (!archive || !Array.isArray(archive.years)) return;
    this.yearsStats = archive.years.map((y) => ({
      year: y.year,
      count: y.count || (y.clips ? y.clips.length : 0),
    }));

    const sampleHeadlines = [];
    // 從各年份挑選代表性頭條放進 3D 外牆 LED 跑馬燈
    for (let i = archive.years.length - 1; i >= 0; i--) {
      const y = archive.years[i];
      if (y.clips && y.clips.length > 0) {
        const first = y.clips[0];
        const mid = y.clips[Math.floor(y.clips.length / 2)];
        sampleHeadlines.push(`【${first.date}】${first.subject}`);
        if (mid && mid.id !== first.id) {
          sampleHeadlines.push(`【${mid.date}】${mid.subject}`);
        }
      }
      if (sampleHeadlines.length >= 18) break;
    }

    if (sampleHeadlines.length > 0) {
      this.headlines = sampleHeadlines;
    }
    this.tickerString = " ★ 梅高新聞快訊 ★ " + this.headlines.join("   ｜   ") + "   ";
    this.drawMainScreen(0);
    this.drawChartBoard();
  }

  setFocusState({ tag, title, sub, countText, selectedYear }) {
    this.selectedYear = selectedYear ?? this.selectedYear;
    this.activeHeadline = {
      tag: tag || "YMHS NEWSROOM",
      title: title || "楊梅高中歷年新聞剪輯典藏",
      sub: sub || "",
      countText: countText || "",
    };
    this.drawMainScreen(performance.now() * 0.001);
    this.drawChartBoard();
  }

  update(elapsed, telemetry = { vanAngle: 0, droneAngle: 0, pressSpeed: 1 }) {
    // 每幀更新跑馬燈（平滑滾動）
    this.drawTicker(elapsed);

    // 儀表板約每 75ms 更新一次，兼顧擬真動態與高 FPS 效能
    if (elapsed - this.lastBoardDraw > 0.075) {
      this.lastBoardDraw = elapsed;
      this.drawRadar(elapsed, telemetry);
      this.drawGauges(elapsed, telemetry);
      this.drawMainScreen(elapsed);
    }
  }

  drawTicker(elapsed) {
    const ctx = this.tickerCtx;
    const w = this.tickerCanvas.width;
    const h = this.tickerCanvas.height;

    ctx.fillStyle = "#100818";
    ctx.fillRect(0, 0, w, h);

    // 上下梅紅導光條
    ctx.fillStyle = "#c80064";
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 10, w, 10);

    // 左側 LIVE 標籤塊
    ctx.fillStyle = "#c80064";
    ctx.fillRect(0, 10, 185, h - 20);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 34px 'Noto Sans TC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("梅高快訊", 92, 76);

    // 跑馬燈文字區
    ctx.save();
    ctx.beginPath();
    ctx.rect(195, 10, w - 195, h - 20);
    ctx.clip();

    ctx.font = "600 38px 'Noto Sans TC', sans-serif";
    ctx.fillStyle = "#ffd573";
    ctx.textAlign = "left";

    const text = this.tickerString || " ★ 歡迎蒞臨楊梅高中時空新聞廣播總部 ★ ";
    const textWidth = ctx.measureText(text).width;
    const speed = 110;
    const x = 205 - ((elapsed * speed) % textWidth);

    ctx.fillText(text, x, 78);
    ctx.fillText(text, x + textWidth, 78);
    ctx.restore();

    this.tickerTexture.needsUpdate = true;
  }

  drawMainScreen(elapsed) {
    const ctx = this.mainScreenCtx;
    const w = this.mainScreenCanvas.width;
    const h = this.mainScreenCanvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#0b1426");
    grad.addColorStop(0.6, "#16233d");
    grad.addColorStop(1, "#2a0e29");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 網格背景線
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // 頂部導播列
    ctx.fillStyle = "rgba(200, 0, 100, 0.88)";
    ctx.fillRect(36, 32, 260, 48);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 24px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "left";
    const blink = Math.sin(elapsed * 5) > 0 ? "● ON AIR" : "○ ON AIR";
    ctx.fillText(blink, 54, 65);

    // 右上即時時間
    const nowStr = new Date().toLocaleTimeString("zh-TW", { hour12: false });
    ctx.fillStyle = "#93c5fd";
    ctx.font = "600 26px 'JetBrains Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText(`STUDIO TIME ${nowStr}`, w - 40, 65);

    // 標籤與主標題
    ctx.textAlign = "left";
    ctx.fillStyle = "#fbbf24";
    ctx.font = "600 26px 'JetBrains Mono', 'Noto Sans TC', sans-serif";
    ctx.fillText(this.activeHeadline.tag, 44, 145);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 46px 'Noto Serif TC', 'Noto Sans TC', serif";
    wrapCanvasText(ctx, this.activeHeadline.title, 44, 215, w - 88, 60, 2);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "500 28px 'Noto Sans TC', sans-serif";
    wrapCanvasText(ctx, this.activeHeadline.sub, 44, 355, w - 88, 40, 2);

    // 底部資訊條
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(0, h - 68, w, 68);
    ctx.fillStyle = "#f472b6";
    ctx.font = "600 25px 'Noto Sans TC', sans-serif";
    ctx.fillText("桃園市立楊梅高級中等學校｜新聞剪輯數位時空典藏", 44, h - 25);

    ctx.textAlign = "right";
    ctx.fillStyle = "#fcd34d";
    ctx.fillText(this.activeHeadline.countText, w - 44, h - 25);

    this.mainScreenTexture.needsUpdate = true;
  }

  drawChartBoard() {
    const ctx = this.chartCtx;
    const w = this.chartCanvas.width;
    const h = this.chartCanvas.height;

    ctx.fillStyle = "#0a1322";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#1e3a5f";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 22px 'Noto Sans TC', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("歷年新聞剪輯收錄量統計儀表", 20, 38);

    const stats = this.yearsStats;
    if (!stats.length) return;

    const maxCount = Math.max(10, ...stats.map((s) => s.count));
    const chartLeft = 24;
    const chartBottom = h - 44;
    const chartHeight = h - 105;
    const barGap = 4;
    const barW = Math.max(8, (w - 48) / stats.length - barGap);

    stats.forEach((item, idx) => {
      const x = chartLeft + idx * (barW + barGap);
      const ratio = item.count / maxCount;
      const bh = Math.max(4, ratio * chartHeight);
      const isSel = this.selectedYear === item.year;

      ctx.fillStyle = isSel ? "#fbbf24" : item.count > 0 ? "#ee2b88" : "#475569";
      ctx.fillRect(x, chartBottom - bh, barW, bh);

      // 每隔兩年標示年份末兩碼
      if (idx % 2 === 0 || isSel) {
        ctx.fillStyle = isSel ? "#fde68a" : "#94a3b8";
        ctx.font = "600 13px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText(String(item.year).slice(-2), x + barW / 2, h - 18);
      }
    });

    this.chartTexture.needsUpdate = true;
  }

  drawRadar(elapsed, telemetry) {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2 + 14;
    const radius = 138;

    ctx.fillStyle = "#071422";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 20px 'Noto Sans TC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SNG 採訪車 / 航拍機定位雷達", cx, 32);

    // 同心圓
    ctx.strokeStyle = "rgba(56, 189, 248, 0.32)";
    ctx.lineWidth = 1.5;
    [0.35, 0.68, 1.0].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // 十字線
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // 掃描扇形
    const sweep = elapsed * 2.1;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    grad.addColorStop(0, "rgba(56, 189, 248, 0.42)");
    grad.addColorStop(1, "rgba(56, 189, 248, 0.04)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, sweep - 0.55, sweep);
    ctx.closePath();
    ctx.fill();

    // SNG 採訪車光點
    const vx = cx + Math.cos(telemetry.vanAngle) * (radius * 0.78);
    const vy = cy + Math.sin(telemetry.vanAngle) * (radius * 0.78);
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(vx, vy, 6, 0, Math.PI * 2);
    ctx.fill();

    // 航拍無人機光點
    const dx = cx + Math.cos(telemetry.droneAngle) * (radius * 0.52);
    const dy = cy + Math.sin(telemetry.droneAngle) * (radius * 0.52);
    ctx.fillStyle = "#f43f5e";
    ctx.beginPath();
    ctx.arc(dx, dy, 6, 0, Math.PI * 2);
    ctx.fill();

    this.radarTexture.needsUpdate = true;
  }

  drawGauges(elapsed, telemetry) {
    const ctx = this.gaugeCtx;
    const w = this.gaugeCanvas.width;
    const h = this.gaugeCanvas.height;

    ctx.fillStyle = "#0b1322";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "#f472b6";
    ctx.font = "700 20px 'Noto Sans TC', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("廣播音頻示波器 & 輪轉印報機轉速", 20, 32);

    // 左半部：聲波示波器
    ctx.strokeStyle = "#1e293b";
    ctx.strokeRect(20, 52, 260, 178);

    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 250; i += 5) {
      const x = 25 + i;
      const amp = 36 * Math.sin(elapsed * 3.4 + i * 0.04) * Math.cos(elapsed * 1.7 - i * 0.02);
      const y = 141 + amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 右半部：輪轉印刷滾筒轉速圓錶
    const gx = 395;
    const gy = 148;
    const gr = 74;
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, Math.PI * 0.8, Math.PI * 2.2);
    ctx.stroke();

    const rpmRatio = Math.min(1, (0.58 + 0.12 * Math.sin(elapsed * 2.5)) * (telemetry.pressSpeed || 1));
    ctx.strokeStyle = "#ee2b88";
    ctx.beginPath();
    ctx.arc(gx, gy, gr, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * rpmRatio));
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 26px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${Math.round(rpmRatio * 1800)}`, gx, gy + 8);
    ctx.font = "500 14px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("PRESS RPM", gx, gy + 32);

    this.gaugeTexture.needsUpdate = true;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
  if (!text) return;
  const chars = Array.from(text);
  let line = "";
  let lineCount = 0;

  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      lineCount++;
      if (lineCount >= maxLines) {
        ctx.fillText(line.slice(0, -1) + "…", x, y);
        return;
      }
      ctx.fillText(line, x, y);
      line = chars[i];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
  }
}

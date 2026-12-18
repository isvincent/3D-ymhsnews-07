// -*- coding: utf-8 -*-
/**
 * 楊梅高中・時空新聞廣播總部 主應用程式控制器
 * 串聯 3D 新聞總部場景、Tone.js 音訊、人物對話，以及三段式漸進互動：
 * [全景探索] -> [點選時空膠囊才展現當年新聞剪輯清單] -> [點選新聞剪輯才展現 PDF 內容]
 */
import { NewsroomWorld } from "./world.js";
import { audioEngine } from "./audio.js";
import {
  loadMergedArchive,
  syncFromGoogleDrive,
  getSavedApiKey,
  saveApiKey,
} from "./drive-sync.js";

const FUTURE_CAPSULE_COUNT = 10;

class NewsroomApp {
  constructor() {
    this.archive = loadMergedArchive();
    this.existingYears = [];
    this.futureYears = [];
    this.allCapsules = []; // 依年份排序的完整膠囊清單（歷年 + 未來 10 年）

    this.selectedCapsule = null; // 目前開啟的膠囊年份物件
    this.filteredClips = []; // 目前膠囊篩選後的新聞清單
    this.activeClipIndex = -1; // 目前正在閱讀 PDF 的索引
    this.deferredInstallPrompt = null; // PWA 安裝提示事件

    this._cacheDom();
    this._initWorld();
    this._bindUiEvents();
    this._initPwaAndNetwork();
    this._refreshArchiveIntoScene();
    this._runBootSequence();
  }

  _cacheDom() {
    this.canvasContainer = document.getElementById("canvas-container");
    this.bootScreen = document.getElementById("boot-screen");
    this.bootProgressBar = document.getElementById("boot-progress-bar");
    this.btnEnterWorld = document.getElementById("btn-enter-world");

    this.hudSummary = document.getElementById("hud-archive-summary");
    this.offlineBadge = document.getElementById("offline-badge");
    this.btnBrandHome = document.getElementById("btn-brand-home");
    this.btnPanorama = document.getElementById("btn-panorama");
    this.btnPanoramaMobile = document.getElementById("btn-panorama-mobile");
    this.btnFocusVault = document.getElementById("btn-focus-vault");
    this.btnFocusDesk = document.getElementById("btn-focus-desk");
    this.btnDroneCam = document.getElementById("btn-drone-cam");
    this.btnDayNight = document.getElementById("btn-day-night");
    this.labelLighting = document.getElementById("label-lighting");
    this.btnAudioToggle = document.getElementById("btn-audio-toggle");
    this.labelAudio = document.getElementById("label-audio");
    this.btnSyncModal = document.getElementById("btn-sync-modal");
    this.btnPwaInstall = document.getElementById("btn-pwa-install");

    this.tooltip = document.getElementById("hover-tooltip");
    this.tooltipTag = document.getElementById("tooltip-tag");
    this.tooltipTitle = document.getElementById("tooltip-title");
    this.tooltipSub = document.getElementById("tooltip-sub");

    this.capsuleRail = document.getElementById("capsule-rail");

    // 人物對話面板
    this.charDialog = document.getElementById("character-dialog");
    this.dialogRole = document.getElementById("dialog-role");
    this.dialogName = document.getElementById("dialog-name");
    this.dialogMessage = document.getElementById("dialog-message");
    this.dialogActions = document.getElementById("dialog-actions");
    this.btnCloseDialog = document.getElementById("btn-close-dialog");

    // 時空膠囊年度清單抽屜（第二階段：點選膠囊後才顯示）
    this.capsuleDrawer = document.getElementById("capsule-drawer");
    this.drawerBadge = document.getElementById("drawer-capsule-badge");
    this.drawerYearTitle = document.getElementById("drawer-year-title");
    this.drawerClipCount = document.getElementById("drawer-clip-count");
    this.drawerSubtitle = document.getElementById("drawer-subtitle");
    this.drawerFilterBar = document.getElementById("drawer-filter-bar");
    this.inputClipSearch = document.getElementById("input-clip-search");
    this.selectClipSort = document.getElementById("select-clip-sort");
    this.clipListContainer = document.getElementById("clip-list-container");
    this.linkYearDrive = document.getElementById("link-year-drive");
    this.btnPrevCapsule = document.getElementById("btn-prev-capsule");
    this.btnNextCapsule = document.getElementById("btn-next-capsule");
    this.btnCloseDrawer = document.getElementById("btn-close-drawer");
    this.btnDrawerPanorama = document.getElementById("btn-drawer-panorama");

    // 新聞 PDF 閱覽器（第三階段：點選新聞剪輯後才顯示）
    this.pdfModal = document.getElementById("pdf-modal");
    this.pdfBackdrop = document.getElementById("pdf-modal-backdrop");
    this.pdfDateChip = document.getElementById("pdf-date-chip");
    this.pdfModalTitle = document.getElementById("pdf-modal-title");
    this.pdfIndexIndicator = document.getElementById("pdf-index-indicator");
    this.btnPrevPdf = document.getElementById("btn-prev-pdf");
    this.btnNextPdf = document.getElementById("btn-next-pdf");
    this.linkOpenRawPdf = document.getElementById("link-open-raw-pdf");
    this.btnClosePdf = document.getElementById("btn-close-pdf");
    this.pdfIframe = document.getElementById("pdf-iframe");
    this.pdfLoadingOverlay = document.getElementById("pdf-loading-overlay");
    this.pdfFilenameDisplay = document.getElementById("pdf-filename-display");

    // 雲端同步視窗
    this.syncModal = document.getElementById("sync-modal");
    this.syncBackdrop = document.getElementById("sync-modal-backdrop");
    this.btnCloseSync = document.getElementById("btn-close-sync");
    this.syncStatYears = document.getElementById("sync-stat-years");
    this.syncStatClips = document.getElementById("sync-stat-clips");
    this.syncStatFuture = document.getElementById("sync-stat-future");
    this.syncStatTime = document.getElementById("sync-stat-time");
    this.inputGdriveApikey = document.getElementById("input-gdrive-apikey");
    this.syncLog = document.getElementById("sync-log");
    this.btnRunSync = document.getElementById("btn-run-sync");
  }

  _initWorld() {
    this.world = new NewsroomWorld(this.canvasContainer, {
      onHover: (meta, x, y) => this._handle3DHover(meta, x, y),
      onInteract: (meta) => this._handle3DInteract(meta),
    });
  }

  _runBootSequence() {
    this.bootProgressBar.style.width = "70%";
    setTimeout(() => {
      this.bootProgressBar.style.width = "100%";
      this.btnEnterWorld.disabled = false;
    }, 350);

    this.btnEnterWorld.addEventListener("click", async () => {
      await audioEngine.ensureStarted();
      audioEngine.playBootJingle();
      this.bootScreen.classList.add("is-hidden");
    });
  }

  _refreshArchiveIntoScene() {
    const { existingYears, futureYears } = this.world.rebuildTimeCapsules(
      this.archive,
      FUTURE_CAPSULE_COUNT
    );
    this.existingYears = existingYears;
    this.futureYears = futureYears;
    this.allCapsules = [
      ...existingYears.map((y) => ({ ...y, isFuture: false })),
      ...futureYears.map((f) => ({ ...f, isFuture: true })),
    ];

    const minY = existingYears.length ? existingYears[0].year : "—";
    const maxY = existingYears.length ? existingYears[existingYears.length - 1].year : "—";
    const fMaxY = futureYears.length ? futureYears[futureYears.length - 1].year : "—";

    this.hudSummary.textContent = `典藏 ${minY}–${maxY} 年（共 ${this.archive.totalClips} 則新聞剪輯）｜保留至 ${fMaxY} 年預留膠囊`;

    this._renderBottomCapsuleRail();
    this._updateSyncStatsDisplay();
  }

  /**
   * 渲染底部時空膠囊年份軌道（僅顯示膠囊年份按鈕，未點擊前絕不展開新聞清單）
   */
  _renderBottomCapsuleRail() {
    this.capsuleRail.innerHTML = "";
    const frag = document.createDocumentFragment();

    this.allCapsules.forEach((cap) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "capsule-pill";
      btn.dataset.year = String(cap.year);
      if (cap.isFuture) {
        btn.classList.add("is-future");
      } else if (cap.count === 0) {
        btn.classList.add("is-empty");
      }
      if (this.selectedCapsule && this.selectedCapsule.year === cap.year) {
        btn.classList.add("is-selected");
      }

      const yearSpan = document.createElement("span");
      yearSpan.className = "pill-year";
      yearSpan.textContent = `${cap.year}`;

      const metaSpan = document.createElement("span");
      metaSpan.className = "pill-meta";
      metaSpan.textContent = cap.isFuture
        ? "未來預留"
        : cap.count > 0
        ? `${cap.count} 則`
        : "待收錄";

      btn.appendChild(yearSpan);
      btn.appendChild(metaSpan);

      btn.addEventListener("click", () => {
        this.openCapsuleByYear(cap.year);
      });

      frag.appendChild(btn);
    });

    this.capsuleRail.appendChild(frag);
  }

  _highlightRailSelection(year) {
    const buttons = this.capsuleRail.querySelectorAll(".capsule-pill");
    buttons.forEach((b) => {
      const isMatch = Number(b.dataset.year) === year;
      b.classList.toggle("is-selected", isMatch);
      if (isMatch) {
        b.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    });
  }

  _handle3DHover(meta, clientX, clientY) {
    if (!meta) {
      this.tooltip.hidden = true;
      return;
    }
    this.tooltip.hidden = false;
    this.tooltip.style.left = `${clientX}px`;
    this.tooltip.style.top = `${clientY}px`;
    this.tooltipTag.textContent = meta.tag || "互動物件";
    this.tooltipTitle.textContent = meta.title || "";
    this.tooltipSub.textContent = meta.sub || "";
  }

  _handle3DInteract(meta) {
    if (!meta) return;
    audioEngine.ensureStarted();

    switch (meta.type) {
      case "capsule":
        this.openCapsuleByYear(meta.year);
        break;
      case "character":
        this._interactWithCharacter(meta.charId);
        break;
      case "van":
        this._interactWithVan();
        break;
      case "drone":
        this._toggleDroneMode();
        break;
      case "press":
        this._interactWithPrintingPress();
        break;
      case "emblem":
        this._interactWithSchoolEmblem();
        break;
      case "kiosk":
        this._openRandomHistoricalCapsule();
        break;
      case "dashboard":
        if (meta.boardId === "gauge") {
          this._interactWithPrintingPress();
        } else {
          audioEngine.playTick(840);
          this.world.focusNewsStudio();
        }
        break;
      default:
        break;
    }
  }

  /**
   * 第二階段：點選某一顆時空膠囊後，才開啟 3D 膠囊艙罩並展現當年新聞剪輯清單
   */
  openCapsuleByYear(year) {
    const cap = this.allCapsules.find((c) => c.year === Number(year));
    if (!cap) return;

    this.selectedCapsule = cap;
    this.charDialog.hidden = true;

    audioEngine.playCapsuleOpen(cap.isFuture);
    this.world.focusAndOpenCapsule(cap.year);
    this._highlightRailSelection(cap.year);

    // 更新 3D 導播主螢幕同步顯示該年膠囊資訊
    this.world.displays.setFocusState({
      selectedYear: cap.year,
      tag: cap.isFuture ? `FUTURE CAPSULE // ${cap.year}` : `ARCHIVE CAPSULE // ${cap.year}`,
      title: cap.isFuture
        ? `${cap.year} 年楊梅高中預留時空膠囊`
        : `${cap.year} 年楊梅高中新聞剪輯典藏`,
      sub: cap.isFuture
        ? "此膠囊已預先建置保留，待未來雲端硬碟新增該年份新聞檔案後即自動啟用封存。"
        : cap.count > 0
        ? `本年度共收錄 ${cap.count} 則新聞剪輯 PDF，請從右側艙單點選調閱。`
        : "本年度雲端資料夾目前已建立，尚待上傳「日期_主題.pdf」新聞檔案。",
      countText: cap.isFuture ? "狀態：待機預留中" : `本年收錄：${cap.count} 則新聞`,
    });

    // 開啟右側年度新聞剪輯抽屜（此時仍不開啟 PDF，直到使用者點選單一新聞）
    this.capsuleDrawer.hidden = false;
    document.body.classList.add("drawer-open");
    this.capsuleDrawer.classList.toggle("is-future-mode", Boolean(cap.isFuture));

    const idx = this.allCapsules.findIndex((c) => c.year === cap.year);
    this.btnPrevCapsule.disabled = idx <= 0;
    this.btnNextCapsule.disabled = idx < 0 || idx >= this.allCapsules.length - 1;

    this.drawerYearTitle.textContent = `${cap.year} 年新聞時空膠囊`;

    if (cap.isFuture) {
      this.drawerBadge.textContent = "未來 10 年預留膠囊";
      this.drawerClipCount.textContent = "預留席位";
      this.drawerSubtitle.textContent = `為未來 ${cap.year} 年預留之專屬新聞時空膠囊艙位。`;
      this.drawerFilterBar.hidden = true;
      this.linkYearDrive.href = this.archive.rootFolderUrl;
      this.linkYearDrive.textContent = "開啟雲端硬碟主資料夾";
    } else {
      this.drawerBadge.textContent = cap.count > 0 ? "已封存典藏膠囊" : "待補檔年份膠囊";
      this.drawerClipCount.textContent = `${cap.count} 則剪輯`;
      this.drawerSubtitle.textContent =
        cap.count > 0
          ? "點選下方任一則新聞剪輯，即可開啟 PDF 報紙剪輯內容。"
          : "此年份資料夾目前尚無 PDF 檔案。";
      this.drawerFilterBar.hidden = cap.count === 0;
      this.linkYearDrive.href = cap.folderUrl || this.archive.rootFolderUrl;
      this.linkYearDrive.textContent = `開啟 ${cap.year} 年雲端硬碟資料夾`;
    }

    this.inputClipSearch.value = "";
    this._renderClipList();
  }

  _renderClipList() {
    const cap = this.selectedCapsule;
    if (!cap) return;

    this.clipListContainer.innerHTML = "";

    // 情況 A：未來 10 年預留時空膠囊
    if (cap.isFuture) {
      this.filteredClips = [];
      const box = document.createElement("div");
      box.className = "empty-capsule-box";
      box.innerHTML = `
        <h3 class="empty-capsule-title">${cap.year} 年未來預留時空膠囊（待機封存中）</h3>
        <p class="empty-capsule-desc">
          這座時空膠囊已為楊梅高中未來的榮耀與校園故事預先保留。<br/>
          當未來在 Google 雲端硬碟新增「<strong>${cap.year}年</strong>」資料夾並放入「<strong>日期_主題.pdf</strong>」後，透過頂部「雲端同步」即可自動解封並納入典藏，系統亦會自動向後遞補新的未來預留膠囊。
        </p>
      `;
      const syncBtn = document.createElement("button");
      syncBtn.type = "button";
      syncBtn.className = "btn-primary";
      syncBtn.textContent = "開啟雲端同步中心";
      syncBtn.addEventListener("click", () => this._openSyncModal());
      box.appendChild(syncBtn);
      this.clipListContainer.appendChild(box);
      return;
    }

    // 情況 B：現有年份但目前 0 筆 PDF（如 2015 年）
    if (!cap.clips || cap.clips.length === 0) {
      this.filteredClips = [];
      const box = document.createElement("div");
      box.className = "empty-capsule-box";
      box.innerHTML = `
        <h3 class="empty-capsule-title">${cap.year} 年資料夾目前尚無新聞 PDF</h3>
        <p class="empty-capsule-desc">
          雲端硬碟中已存在「${cap.label}」資料夾，但目前尚未上傳任何 PDF 剪輯檔案。<br/>
          日後將「日期_主題.pdf」上傳至該資料夾後，點選「雲端同步」即可自動載入。
        </p>
      `;
      this.clipListContainer.appendChild(box);
      return;
    }

    // 情況 C：正常篩選與排序當年新聞剪輯
    const keyword = this.inputClipSearch.value.trim().toLowerCase();
    const sortDir = this.selectClipSort.value;

    let list = cap.clips.filter((item) => {
      if (!keyword) return true;
      return (
        item.subject.toLowerCase().includes(keyword) ||
        item.date.toLowerCase().includes(keyword) ||
        item.fileName.toLowerCase().includes(keyword)
      );
    });

    list.sort((a, b) => {
      const cmp = String(a.sortKey).localeCompare(String(b.sortKey));
      return sortDir === "desc" ? -cmp : cmp;
    });

    this.filteredClips = list;

    if (list.length === 0) {
      const emptySearch = document.createElement("div");
      emptySearch.className = "empty-capsule-box";
      emptySearch.innerHTML = `
        <h3 class="empty-capsule-title">找不到符合關鍵字的新聞剪輯</h3>
        <p class="empty-capsule-desc">請嘗試清除搜尋條件或更換關鍵字。</p>
      `;
      this.clipListContainer.appendChild(emptySearch);
      return;
    }

    const frag = document.createDocumentFragment();
    list.forEach((clip, idx) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "clip-card";
      card.setAttribute("role", "listitem");

      card.innerHTML = `
        <div class="clip-card-top">
          <span class="clip-date">${this._escapeHtml(clip.date)}</span>
          <span class="clip-open-hint">調閱 PDF ▸</span>
        </div>
        <p class="clip-subject">${this._escapeHtml(clip.subject)}</p>
      `;

      card.addEventListener("click", () => {
        this.openClipPdf(idx);
      });

      frag.appendChild(card);
    });

    this.clipListContainer.appendChild(frag);
  }

  /**
   * 第三階段：在當年清單中點選某一則新聞剪輯後，才展現 PDF 內容閱覽器
   */
  openClipPdf(indexInFiltered) {
    if (!this.filteredClips.length) return;
    const clampedIdx = Math.max(0, Math.min(indexInFiltered, this.filteredClips.length - 1));
    this.activeClipIndex = clampedIdx;
    const clip = this.filteredClips[clampedIdx];

    audioEngine.playPdfLoad();

    // 標記目前閱讀中的卡片高亮
    const cards = this.clipListContainer.querySelectorAll(".clip-card");
    cards.forEach((el, i) => el.classList.toggle("is-reading", i === clampedIdx));

    // 同步將此新聞頭條投射到 3D 場景的主導播大螢幕！
    this.world.displays.setFocusState({
      selectedYear: this.selectedCapsule?.year,
      tag: `BREAKING ARCHIVE // ${clip.date}`,
      title: clip.subject,
      sub: `原始檔案：${clip.fileName}`,
      countText: `${this.selectedCapsule?.year || ""} 年度剪輯 (${clampedIdx + 1}/${this.filteredClips.length})`,
    });

    // 開啟 PDF 閱覽器 Modal
    this.pdfDateChip.textContent = clip.date;
    this.pdfModalTitle.textContent = clip.subject;
    this.pdfIndexIndicator.textContent = `${clampedIdx + 1} / ${this.filteredClips.length}`;
    this.btnPrevPdf.disabled = clampedIdx <= 0;
    this.btnNextPdf.disabled = clampedIdx >= this.filteredClips.length - 1;
    this.linkOpenRawPdf.href = clip.viewUrl;
    this.pdfFilenameDisplay.textContent = `檔案名稱：${clip.fileName}`;

    this.pdfLoadingOverlay.classList.remove("is-loaded");
    this.pdfModal.hidden = false;

    // 載入 Google Drive 官方 PDF 預覽頁面
    this.pdfIframe.src = clip.previewUrl;
  }

  closePdfModal() {
    this.pdfModal.hidden = true;
    this.pdfIframe.src = "about:blank";
    audioEngine.playTick(560);
  }

  closeCapsuleDrawer(returnToPanorama = false) {
    this.capsuleDrawer.hidden = true;
    document.body.classList.remove("drawer-open");
    this.selectedCapsule = null;
    this._highlightRailSelection(-1);
    this.world.closeActiveCapsule();
    if (returnToPanorama) {
      this.world.goToPanorama();
    }
  }

  /**
   * 4 位人物角色與場內動態設備的豐富互動對話
   */
  _interactWithCharacter(charId) {
    this.world.waveCharacter(charId);

    const latestYearObj = [...this.existingYears].reverse().find((y) => y.count > 0);
    const latestYear = latestYearObj ? latestYearObj.year : 2026;

    if (charId === "anchor") {
      audioEngine.playCharacterGreeting("anchor");
      const pick = this._pickRandomClip();
      this._showCharacterDialog({
        role: "新聞總編輯／主播",
        name: "林雅筑 總編輯",
        message: pick
          ? `歡迎來到楊梅高中時空新聞廣播總部！我們目前已封存 ${this.archive.totalYears} 個年份、共 ${this.archive.totalClips} 則新聞剪輯。為您播報一則館藏亮點：【${pick.clip.date}】「${pick.clip.subject}」。想直接前往 ${pick.year} 年膠囊看看嗎？`
          : "歡迎來到楊梅高中時空新聞廣播總部！點選廣場中央任一座時空膠囊，即可調閱當年的新聞剪輯。",
        actions: [
          pick
            ? {
                label: `開啟 ${pick.year} 年時空膠囊`,
                primary: true,
                onClick: () => this.openCapsuleByYear(pick.year),
              }
            : null,
          {
            label: `查看最新 ${latestYear} 年膠囊`,
            onClick: () => this.openCapsuleByYear(latestYear),
          },
        ].filter(Boolean),
      });
    } else if (charId === "reporter") {
      audioEngine.playCharacterGreeting("reporter");
      const sportPick = this._pickRandomClip(/奪金|標槍|跆拳|柔道|管樂|陂塘|獲獎|放榜/);
      this._showCharacterDialog({
        role: "校園特派記者",
        name: "陳冠宇 特派記者",
        message: sportPick
          ? `這裡是特派記者陳冠宇現場連線！梅高師生在體育賽事、管樂藝術、陂塘生態與升學表現屢創佳績，例如 ${sportPick.year} 年的「${sportPick.clip.subject}」就非常值得一讀！`
          : "這裡是校園特派記者現場連線！點選任何一顆發光的時空膠囊，就能回顧梅高歷年精彩報導！",
        actions: [
          sportPick
            ? {
                label: `前往 ${sportPick.year} 年膠囊調閱`,
                primary: true,
                onClick: () => this.openCapsuleByYear(sportPick.year),
              }
            : null,
          {
            label: "隨機探索歷史膠囊",
            onClick: () => this._openRandomHistoricalCapsule(),
          },
        ].filter(Boolean),
      });
    } else if (charId === "cameraman") {
      audioEngine.playCharacterGreeting("cameraman");
      this._showCharacterDialog({
        role: "資深新聞攝影師",
        name: "張哲維 攝影師",
        message:
          "鏡頭已就位！除了在地面拖曳旋轉、滾輪縮放取景之外，你也可以切換到我們空中的「新聞航拍無人機視角」，從高空俯瞰整座時空膠囊圓環與新聞廣播大樓！",
        actions: [
          {
            label: "切換航拍無人機視角",
            primary: true,
            onClick: () => this._toggleDroneMode(),
          },
          {
            label: "聚焦新聞導播室大螢幕",
            onClick: () => this.world.focusNewsStudio(),
          },
        ],
      });
    } else if (charId === "archivist") {
      audioEngine.playCharacterGreeting("archivist");
      const fFirst = this.futureYears[0]?.year || latestYear + 1;
      const fLast = this.futureYears[this.futureYears.length - 1]?.year || latestYear + 10;
      this._showCharacterDialog({
        role: "時空膠囊檔案館長",
        name: "梅伯 館長",
        message: `我正在巡檢氣動封存環！內圈是歷年已封存的新聞膠囊，外圈青藍色艙體則是我們特別保留給 ${fFirst}～${fLast} 年（未來 10 年）的預留時空膠囊。雲端硬碟有新檔案時，隨時找我同步！`,
        actions: [
          {
            label: `查看 ${fFirst} 未來預留膠囊`,
            primary: true,
            onClick: () => this.openCapsuleByYear(fFirst),
          },
          {
            label: "開啟雲端硬碟同步中心",
            onClick: () => this._openSyncModal(),
          },
        ],
      });
    }
  }

  _interactWithVan() {
    audioEngine.playVanHorn();
    this.world.pauseVanBriefly();
    const pick = this._pickRandomClip();
    this._showCharacterDialog({
      role: "移動轉播載具",
      name: "梅高 SNG 衛星新聞採訪車",
      message: pick
        ? `【SNG 衛星即時回傳】採訪車目前環場巡弋正常，車頂Ku頻段碟盤已鎖定主樓轉播塔！最新回傳歷史快訊：${pick.clip.date}《${pick.clip.subject}》。`
        : "【SNG 衛星即時回傳】採訪車衛星鏈路正常，隨時準備前往楊梅高中各大活動現場採訪！",
      actions: pick
        ? [
            {
              label: `開啟 ${pick.year} 年膠囊`,
              primary: true,
              onClick: () => this.openCapsuleByYear(pick.year),
            },
          ]
        : [],
    });
  }

  _interactWithPrintingPress() {
    audioEngine.playCapsuleOpen(false);
    this.world.triggerPressBoost();
    this._showCharacterDialog({
      role: "動態運轉設備",
      name: "梅高號外輪轉印報工坊",
      message:
        "已啟動高速趕印模式！輪轉滾筒轉速提升至 1800 RPM（請觀察導播台右側的轉速錶儀表板與玻璃工坊內的滾筒）。每一份印出的剪報都會透過氣動能量管送入中央時空膠囊封存！",
      actions: [
        {
          label: "隨機抽閱一顆時空膠囊",
          primary: true,
          onClick: () => this._openRandomHistoricalCapsule(),
        },
      ],
    });
  }

  _interactWithSchoolEmblem() {
    audioEngine.playEmblemChime();
    this._showCharacterDialog({
      role: "學校精神象徵",
      name: "桃園市立楊梅高級中等學校・校徽紀念碑",
      message: `倒三角梅紅框線與五瓣梅花象徵梅高學子堅毅綻放的精神。本典藏館完整收錄自 2009 年起共 ${this.archive.totalClips} 則媒體剪輯，並預留未來 10 年時空膠囊永續傳承。`,
      actions: [
        {
          label: "俯瞰時空膠囊陣列",
          primary: true,
          onClick: () => this.world.focusVaultOverview(),
        },
      ],
    });
  }

  _openRandomHistoricalCapsule() {
    const nonEmpty = this.existingYears.filter((y) => y.count > 0);
    if (!nonEmpty.length) return;
    const chosen = nonEmpty[Math.floor(Math.random() * nonEmpty.length)];
    this.openCapsuleByYear(chosen.year);
  }

  _pickRandomClip(regexFilter = null) {
    const pool = [];
    this.existingYears.forEach((y) => {
      (y.clips || []).forEach((clip) => {
        if (!regexFilter || regexFilter.test(clip.subject)) {
          pool.push({ year: y.year, clip });
        }
      });
    });
    if (!pool.length && regexFilter) return this._pickRandomClip(null);
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  _showCharacterDialog({ role, name, message, actions = [] }) {
    this.dialogRole.textContent = role;
    this.dialogName.textContent = name;
    this.dialogMessage.textContent = message;
    this.dialogActions.innerHTML = "";

    actions.forEach((act) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = act.primary ? "hud-btn hud-btn-accent" : "hud-btn";
      btn.textContent = act.label;
      btn.addEventListener("click", () => {
        this.charDialog.hidden = true;
        act.onClick();
      });
      this.dialogActions.appendChild(btn);
    });

    this.charDialog.hidden = false;
  }

  _toggleDroneMode() {
    audioEngine.playTick(960);
    const active = this.world.toggleDroneCamera();
    this.btnDroneCam.classList.toggle("is-active", active);
  }

  _openSyncModal() {
    audioEngine.playTick(780);
    this.inputGdriveApikey.value = getSavedApiKey();
    this._updateSyncStatsDisplay();
    this.syncModal.hidden = false;
  }

  _updateSyncStatsDisplay() {
    this.syncStatYears.textContent = `${this.archive.totalYears} 年`;
    this.syncStatClips.textContent = `${this.archive.totalClips} 則`;
    this.syncStatFuture.textContent = `${FUTURE_CAPSULE_COUNT} 座`;
    if (this.archive.syncedAt) {
      const dt = new Date(this.archive.syncedAt);
      this.syncStatTime.textContent = isNaN(dt.getTime())
        ? this.archive.syncedAt
        : dt.toLocaleString("zh-TW", { hour12: false });
    } else {
      this.syncStatTime.textContent = "內建預載";
    }
  }

  _bindUiEvents() {
    // 回到全景按鈕與左上角品牌點擊
    const resetToPanorama = () => {
      audioEngine.ensureStarted();
      audioEngine.playTick(660);
      this.btnDroneCam.classList.remove("is-active");
      this.charDialog.hidden = true;
      this.closeCapsuleDrawer(false);
      this.world.goToPanorama();
    };

    this.btnPanorama.addEventListener("click", resetToPanorama);
    if (this.btnPanoramaMobile) {
      this.btnPanoramaMobile.addEventListener("click", resetToPanorama);
    }
    this.btnBrandHome.addEventListener("click", resetToPanorama);

    this.btnFocusVault.addEventListener("click", () => {
      audioEngine.ensureStarted();
      audioEngine.playTick(720);
      this.btnDroneCam.classList.remove("is-active");
      this.world.focusVaultOverview();
    });

    this.btnFocusDesk.addEventListener("click", () => {
      audioEngine.ensureStarted();
      audioEngine.playTick(760);
      this.btnDroneCam.classList.remove("is-active");
      this.world.focusNewsStudio();
    });

    this.btnDroneCam.addEventListener("click", () => {
      audioEngine.ensureStarted();
      this._toggleDroneMode();
    });

    this.btnDayNight.addEventListener("click", () => {
      audioEngine.ensureStarted();
      audioEngine.playTick(820);
      const isNight = this.world.toggleLightingMode();
      this.labelLighting.textContent = isNight ? "夜間轉播" : "晨曦採訪";
    });

    this.btnAudioToggle.addEventListener("click", () => {
      const on = audioEngine.toggle();
      this.btnAudioToggle.setAttribute("aria-pressed", String(on));
      this.labelAudio.textContent = on ? "音效：開" : "音效：關";
    });

    // 底部年份膠囊軌支援滑鼠滾輪橫向平滑捲動
    this.capsuleRail.addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          this.capsuleRail.scrollLeft += e.deltaY;
        }
      },
      { passive: false }
    );

    // 對話框關閉
    this.btnCloseDialog.addEventListener("click", () => {
      this.charDialog.hidden = true;
    });

    // 時空膠囊抽屜操作
    this.btnCloseDrawer.addEventListener("click", () => {
      audioEngine.playTick(540);
      this.closeCapsuleDrawer(false);
    });

    this.btnDrawerPanorama.addEventListener("click", () => {
      audioEngine.playTick(620);
      this.closeCapsuleDrawer(true);
    });

    this.btnPrevCapsule.addEventListener("click", () => {
      if (!this.selectedCapsule) return;
      const idx = this.allCapsules.findIndex((c) => c.year === this.selectedCapsule.year);
      if (idx > 0) this.openCapsuleByYear(this.allCapsules[idx - 1].year);
    });

    this.btnNextCapsule.addEventListener("click", () => {
      if (!this.selectedCapsule) return;
      const idx = this.allCapsules.findIndex((c) => c.year === this.selectedCapsule.year);
      if (idx >= 0 && idx < this.allCapsules.length - 1) {
        this.openCapsuleByYear(this.allCapsules[idx + 1].year);
      }
    });

    this.inputClipSearch.addEventListener("input", () => this._renderClipList());
    this.selectClipSort.addEventListener("change", () => this._renderClipList());

    // PDF 閱覽器控制
    this.pdfIframe.addEventListener("load", () => {
      if (this.pdfIframe.src && this.pdfIframe.src !== "about:blank") {
        this.pdfLoadingOverlay.classList.add("is-loaded");
      }
    });

    this.btnClosePdf.addEventListener("click", () => this.closePdfModal());
    this.pdfBackdrop.addEventListener("click", () => this.closePdfModal());

    this.btnPrevPdf.addEventListener("click", () => {
      if (this.activeClipIndex > 0) this.openClipPdf(this.activeClipIndex - 1);
    });
    this.btnNextPdf.addEventListener("click", () => {
      if (this.activeClipIndex < this.filteredClips.length - 1) {
        this.openClipPdf(this.activeClipIndex + 1);
      }
    });

    // 雲端同步 Modal 控制
    this.btnSyncModal.addEventListener("click", () => this._openSyncModal());
    this.btnCloseSync.addEventListener("click", () => {
      this.syncModal.hidden = true;
    });
    this.syncBackdrop.addEventListener("click", () => {
      this.syncModal.hidden = true;
    });

    this.btnRunSync.addEventListener("click", async () => {
      const key = this.inputGdriveApikey.value.trim();
      saveApiKey(key);
      this.btnRunSync.disabled = true;
      try {
        const updated = await syncFromGoogleDrive({
          apiKey: key,
          onProgress: (msg) => {
            this.syncLog.textContent = msg;
          },
        });
        this.archive = updated;
        this._refreshArchiveIntoScene();
        if (this.selectedCapsule) {
          this.openCapsuleByYear(this.selectedCapsule.year);
        }
        audioEngine.playEmblemChime();
        this.syncLog.textContent = `同步完成！目前已載入 ${updated.totalYears} 個典藏年份（共 ${updated.totalClips} 則新聞剪輯），並自動保留未來 ${FUTURE_CAPSULE_COUNT} 年預留膠囊。`;
      } catch (err) {
        this.syncLog.textContent = `同步提示：${err.message || err}`;
      } finally {
        this.btnRunSync.disabled = false;
      }
    });

    // 鍵盤 Esc 快捷收合支援
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!this.pdfModal.hidden) {
          this.closePdfModal();
        } else if (!this.syncModal.hidden) {
          this.syncModal.hidden = true;
        } else if (!this.capsuleDrawer.hidden) {
          this.closeCapsuleDrawer(false);
        } else if (!this.charDialog.hidden) {
          this.charDialog.hidden = true;
        }
      }
    });
  }

  /**
   * 註冊 PWA Service Worker、處理安裝按鈕 (beforeinstallprompt / iOS 指引) 與離線狀態偵測
   */
  _initPwaAndNetwork() {
    // 1. 註冊 Service Worker（使用相對路徑 ./sw.js 相容 GitHub Pages 子路徑）
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("./sw.js", { scope: "./" })
          .catch((err) => console.warn("Service Worker 註冊略過：", err));
      });
    }

    // 2. 網路連線／離線徽章更新
    const updateOnlineState = () => {
      if (this.offlineBadge) {
        this.offlineBadge.hidden = navigator.onLine;
      }
    };
    window.addEventListener("online", updateOnlineState);
    window.addEventListener("offline", updateOnlineState);
    updateOnlineState();

    // 3. PWA 安裝提示（桌面 Chrome/Edge & Android + iOS Safari 主畫面安裝指引）
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;

    const isIosSafari =
      /iphone|ipad|ipod/i.test(navigator.userAgent) && !isStandalone;

    if (isIosSafari && this.btnPwaInstall) {
      this.btnPwaInstall.hidden = false;
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      if (this.btnPwaInstall && !isStandalone) {
        this.btnPwaInstall.hidden = false;
      }
    });

    window.addEventListener("appinstalled", () => {
      this.deferredInstallPrompt = null;
      if (this.btnPwaInstall) {
        this.btnPwaInstall.hidden = true;
      }
    });

    if (this.btnPwaInstall) {
      this.btnPwaInstall.addEventListener("click", async () => {
        audioEngine.ensureStarted();
        audioEngine.playTick(880);
        if (this.deferredInstallPrompt) {
          this.deferredInstallPrompt.prompt();
          await this.deferredInstallPrompt.userChoice;
          this.deferredInstallPrompt = null;
          this.btnPwaInstall.hidden = true;
        } else {
          this._showCharacterDialog({
            role: "PWA 行動裝置安裝指引",
            name: "將「梅高新聞館」加入主畫面",
            message:
              "在 iOS / iPadOS Safari 瀏覽器中，請點選工具列的「分享」按鈕，再選擇「加入主畫面」，即可以全螢幕 App 模式開啟楊梅高中 3D 時空新聞廣播總部並支援離線瀏覽！",
            actions: [],
          });
        }
      });
    }
  }

  _escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.ymhsApp = new NewsroomApp();
});

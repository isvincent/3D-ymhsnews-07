// -*- coding: utf-8 -*-
/**
 * 楊梅高中新聞剪輯 - Google 雲端硬碟動態擴充與同步引擎
 * 支援未來不斷新增的年份資料夾與「日期_主題.pdf」檔案解析。
 */

export const ROOT_DRIVE_FOLDER_ID = "13BCUSDr706Oahv922mA8EaUQfSoAPxsb";
const STORAGE_CACHE_KEY = "ymhs_news_archive_cache_v1";
const STORAGE_APIKEY_KEY = "ymhs_gdrive_api_key";

/**
 * 解析「日期_主題.pdf」或「YYYY.M.D主題.pdf」格式檔名
 */
export function parseClipFilename(filename, fallbackYear) {
  const stem = String(filename || "")
    .replace(/\.pdf$/i, "")
    .trim();

  // 1. 優先匹配開頭 YYYY.M.D / YYY.M.D
  const mYmd = stem.match(
    /^(\d{2,4})[./年\-](1[0-2]|0?[1-9])[./月\-](3[01]|[12]\d|0?[1-9])日?[\s\-_＿.]*(.+)$/
  );
  if (mYmd) {
    let yVal = parseInt(mYmd[1], 10);
    if (yVal < 1911) yVal += 1911;
    const mo = String(parseInt(mYmd[2], 10)).padStart(2, "0");
    const da = String(parseInt(mYmd[3], 10)).padStart(2, "0");
    const formatted = `${yVal}-${mo}-${da}`;
    return {
      rawDate: `${yVal}.${mo}.${da}`,
      date: formatted,
      sortKey: formatted,
      subject: mYmd[4].trim() || stem,
    };
  }

  // 2. 標準「日期_主題」底線分隔
  const parts = stem.split(/[_＿]/);
  let rawDate = "";
  let subject = "";
  if (parts.length >= 2 && /\d/.test(parts[0])) {
    rawDate = parts[0].trim();
    subject = parts.slice(1).join("_").trim();
  } else {
    const mNum = stem.match(/^((?:19|20)\d{6}|\d{7})[\s\-_＿.]*(.+)$/);
    if (mNum) {
      rawDate = mNum[1].trim();
      subject = mNum[2].trim();
    } else {
      rawDate = String(fallbackYear || "");
      subject = stem;
    }
  }

  let formattedDate = rawDate;
  const digits = rawDate.replace(/\D/g, "");
  if (digits.length === 8 && /^(19|20)/.test(digits)) {
    formattedDate = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  } else if (digits.length === 7) {
    const roc = parseInt(digits.slice(0, 3), 10);
    if (roc >= 80 && roc <= 160) {
      formattedDate = `${roc + 1911}-${digits.slice(3, 5)}-${digits.slice(5, 7)}`;
    }
  } else if (digits.length === 4 && fallbackYear) {
    formattedDate = `${fallbackYear}-${digits.slice(0, 2)}-${digits.slice(2, 4)}`;
  }

  return {
    rawDate,
    date: formattedDate,
    sortKey: formattedDate,
    subject: subject || stem,
  };
}

/**
 * 合併基礎靜態資料庫與前端最新同步快取（自動去重並納入新增年份與新增 PDF）
 */
export function loadMergedArchive() {
  const base = window.YMHS_NEWS_ARCHIVE || {
    rootFolderId: ROOT_DRIVE_FOLDER_ID,
    rootFolderUrl: `https://drive.google.com/drive/folders/${ROOT_DRIVE_FOLDER_ID}`,
    schoolName: "桃園市立楊梅高級中等學校",
    shortName: "楊梅高中",
    syncedAt: "",
    totalYears: 0,
    totalClips: 0,
    years: [],
  };

  try {
    const cachedRaw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (!cachedRaw) return normalizeArchive(base);
    const cached = JSON.parse(cachedRaw);
    if (!cached || !Array.isArray(cached.years)) return normalizeArchive(base);
    return mergeArchives(base, cached);
  } catch {
    return normalizeArchive(base);
  }
}

export function saveArchiveCache(archive) {
  try {
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(archive));
  } catch (e) {
    console.warn("無法寫入 localStorage 快取：", e);
  }
}

export function getSavedApiKey() {
  return localStorage.getItem(STORAGE_APIKEY_KEY) || "";
}

export function saveApiKey(key) {
  if (key) localStorage.setItem(STORAGE_APIKEY_KEY, key.trim());
  else localStorage.removeItem(STORAGE_APIKEY_KEY);
}

function normalizeArchive(arch) {
  const years = Array.isArray(arch.years) ? [...arch.years] : [];
  years.sort((a, b) => a.year - b.year);
  let totalClips = 0;
  years.forEach((y) => {
    y.clips = Array.isArray(y.clips) ? y.clips : [];
    y.clips.sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)));
    y.count = y.clips.length;
    totalClips += y.count;
  });
  return {
    ...arch,
    years,
    totalYears: years.length,
    totalClips,
  };
}

export function mergeArchives(oldArch, newArch) {
  const yearMap = new Map();

  for (const src of [oldArch, newArch]) {
    if (!src || !Array.isArray(src.years)) continue;
    for (const y of src.years) {
      if (!yearMap.has(y.year)) {
        yearMap.set(y.year, {
          year: y.year,
          label: y.label || `${y.year}年`,
          folderId: y.folderId,
          folderUrl: y.folderUrl || `https://drive.google.com/drive/folders/${y.folderId}`,
          clipsMap: new Map(),
        });
      }
      const targetY = yearMap.get(y.year);
      if (y.folderId) targetY.folderId = y.folderId;
      if (y.folderUrl) targetY.folderUrl = y.folderUrl;
      if (Array.isArray(y.clips)) {
        for (const c of y.clips) {
          targetY.clipsMap.set(c.id, c);
        }
      }
    }
  }

  const mergedYears = Array.from(yearMap.values()).map((ym) => {
    const clips = Array.from(ym.clipsMap.values());
    clips.sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)));
    return {
      year: ym.year,
      label: ym.label,
      folderId: ym.folderId,
      folderUrl: ym.folderUrl,
      count: clips.length,
      clips,
    };
  });

  return normalizeArchive({
    ...oldArch,
    ...newArch,
    syncedAt: newArch?.syncedAt || oldArch?.syncedAt || new Date().toISOString(),
    years: mergedYears,
  });
}

/**
 * 執行即時雲端同步（自動依序嘗試：1. 本機 /api/drive-sync -> 2. Google Drive API v3 -> 3. 公開嵌入頁解析）
 */
export async function syncFromGoogleDrive({ apiKey = "", onProgress } = {}) {
  const report = (msg) => {
    if (onProgress) onProgress(msg);
  };

  // 途徑 1：若透過內建 server.py 開啟，直接呼叫 /api/drive-sync（最快且無 CORS 限制）
  try {
    report("正在檢查本機同步服務 /api/drive-sync …");
    const resp = await fetch("./api/drive-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data && Array.isArray(data.years)) {
        saveArchiveCache(data);
        report(`本機伺服器同步成功！共 ${data.totalYears} 個年份、${data.totalClips} 則新聞剪輯。`);
        return normalizeArchive(data);
      }
    }
  } catch {
    // 非 server.py 環境（例如純靜態伺服器或 GitHub Pages），繼續使用前端直連方案
  }

  // 途徑 2：若使用者提供了 Google Drive API Key，直接呼叫官方 REST API v3
  if (apiKey && apiKey.trim().length > 15) {
    report("正在透過 Google Drive API v3 查詢最新年份資料夾…");
    const data = await syncViaDriveApiV3(apiKey.trim(), report);
    saveArchiveCache(data);
    return data;
  }

  // 途徑 3：純靜態免金鑰公開嵌入清單解析（透過公開 CORS 代理抓取 embeddedfolderview）
  report("正在透過公開雲端硬碟清單介面掃描新增年份與 PDF…");
  const data = await syncViaPublicEmbeddedView(report);
  saveArchiveCache(data);
  return data;
}

async function syncViaDriveApiV3(key, report) {
  const listChildren = async (folderId) => {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const fields = encodeURIComponent("files(id,name,mimeType,modifiedTime)");
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=${fields}&key=${encodeURIComponent(key)}`;
    const r = await fetch(url);
    if (!r.ok) {
      throw new Error(`Google Drive API 回應錯誤 (${r.status})，請確認 API Key 是否有效。`);
    }
    const j = await r.json();
    return j.files || [];
  };

  const rootFiles = await listChildren(ROOT_DRIVE_FOLDER_ID);
  const yearFolders = rootFiles
    .filter((f) => f.mimeType === "application/vnd.google-apps.folder")
    .map((f) => {
      const m = f.name.match(/(\d{4})/);
      let yearNum = m ? parseInt(m[1], 10) : 0;
      if (!yearNum) {
        const mRoc = f.name.match(/(\d{2,3})\s*年/);
        if (mRoc) yearNum = parseInt(mRoc[1], 10) + 1911;
      }
      return { year: yearNum, label: f.name, folderId: f.id };
    })
    .filter((y) => y.year > 1950)
    .sort((a, b) => a.year - b.year);

  const years = [];
  for (let i = 0; i < yearFolders.length; i++) {
    const yf = yearFolders[i];
    report(`正在同步 ${yf.label} (${i + 1}/${yearFolders.length})…`);
    const children = await listChildren(yf.folderId);
    const clips = children
      .filter((c) => c.mimeType === "application/pdf" || /\.pdf$/i.test(c.name))
      .map((c) => {
        const parsed = parseClipFilename(c.name, yf.year);
        return {
          id: c.id,
          fileName: c.name,
          rawDate: parsed.rawDate,
          date: parsed.date,
          sortKey: parsed.sortKey,
          subject: parsed.subject,
          viewUrl: `https://drive.google.com/file/d/${c.id}/view`,
          previewUrl: `https://drive.google.com/file/d/${c.id}/preview`,
          lastModified: c.modifiedTime ? c.modifiedTime.slice(0, 10) : "",
        };
      });

    years.push({
      year: yf.year,
      label: yf.label,
      folderId: yf.folderId,
      folderUrl: `https://drive.google.com/drive/folders/${yf.folderId}`,
      count: clips.length,
      clips,
    });
  }

  return normalizeArchive({
    rootFolderId: ROOT_DRIVE_FOLDER_ID,
    rootFolderUrl: `https://drive.google.com/drive/folders/${ROOT_DRIVE_FOLDER_ID}`,
    schoolName: "桃園市立楊梅高級中等學校",
    shortName: "楊梅高中",
    syncedAt: new Date().toISOString(),
    years,
  });
}

async function fetchEmbeddedFolderHtml(folderId) {
  const targetUrl = `https://drive.google.com/embeddedfolderview?id=${folderId}#list`;
  const proxies = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
  ];

  for (const pUrl of proxies) {
    try {
      const resp = await fetch(pUrl);
      if (resp.ok) {
        const txt = await resp.text();
        if (txt.includes("flip-entries") || txt.includes("flip-contents")) {
          return txt;
        }
      }
    } catch {
      // 嘗試下一個公開轉發端點
    }
  }
  throw new Error("純靜態跨域讀取受限；建議執行 python server.py 或填入 Google Drive API Key 以啟用即時同步。");
}

function parseEmbeddedHtmlEntries(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const entries = [];
  doc.querySelectorAll(".flip-entry").forEach((el) => {
    const rawId = el.getAttribute("id") || "";
    const id = rawId.replace(/^entry-/, "").trim();
    const linkEl = el.querySelector("a");
    const titleEl = el.querySelector(".flip-entry-title");
    const modEl = el.querySelector(".flip-entry-last-modified");
    if (!id || !linkEl || !titleEl) return;
    const href = linkEl.getAttribute("href") || "";
    entries.push({
      id,
      href,
      title: (titleEl.textContent || "").trim(),
      isFolder: href.includes("/folders/"),
      lastModified: modEl ? (modEl.textContent || "").trim() : "",
    });
  });
  return entries;
}

async function syncViaPublicEmbeddedView(report) {
  const rootHtml = await fetchEmbeddedFolderHtml(ROOT_DRIVE_FOLDER_ID);
  const rootEntries = parseEmbeddedHtmlEntries(rootHtml);
  const yearFolders = rootEntries
    .filter((e) => e.isFolder)
    .map((e) => {
      const m = e.title.match(/(\d{4})/);
      let yearNum = m ? parseInt(m[1], 10) : 0;
      if (!yearNum) {
        const mRoc = e.title.match(/(\d{2,3})\s*年/);
        if (mRoc) yearNum = parseInt(mRoc[1], 10) + 1911;
      }
      return { year: yearNum, label: e.title, folderId: e.id, folderUrl: e.href };
    })
    .filter((y) => y.year > 1950)
    .sort((a, b) => a.year - b.year);

  const currentArchive = loadMergedArchive();
  const currentYearMap = new Map(currentArchive.years.map((y) => [y.year, y]));
  const latestYearThreshold =
    yearFolders.length > 0 ? yearFolders[yearFolders.length - 1].year - 1 : 0;

  const updatedYears = [];
  for (const yf of yearFolders) {
    // 優先深度掃描「新增的年份」、「原本為 0 篇的年份」以及「最近兩年的資料夾」，加速同步回應
    const existing = currentYearMap.get(yf.year);
    const shouldDeepScan = !existing || existing.count === 0 || yf.year >= latestYearThreshold;

    if (!shouldDeepScan && existing) {
      updatedYears.push(existing);
      continue;
    }

    report(`正在檢查 ${yf.label} 最新新聞檔案…`);
    const yHtml = await fetchEmbeddedFolderHtml(yf.folderId);
    const yEntries = parseEmbeddedHtmlEntries(yHtml);
    const clips = yEntries
      .filter((e) => !e.isFolder && (/\.pdf$/i.test(e.title) || e.href.includes("/file/d/")))
      .map((e) => {
        const parsed = parseClipFilename(e.title, yf.year);
        return {
          id: e.id,
          fileName: e.title,
          rawDate: parsed.rawDate,
          date: parsed.date,
          sortKey: parsed.sortKey,
          subject: parsed.subject,
          viewUrl: `https://drive.google.com/file/d/${e.id}/view`,
          previewUrl: `https://drive.google.com/file/d/${e.id}/preview`,
          lastModified: e.lastModified,
        };
      });

    updatedYears.push({
      year: yf.year,
      label: yf.label,
      folderId: yf.folderId,
      folderUrl: yf.folderUrl,
      count: clips.length,
      clips,
    });
  }

  return mergeArchives(currentArchive, {
    syncedAt: new Date().toISOString(),
    years: updatedYears,
  });
}

# -*- coding: utf-8 -*-
"""
楊梅高中新聞剪輯雲端硬碟同步工具
自動從公開 Google Drive 資料夾擷取所有年份子資料夾與「日期_主題.pdf」檔案清單，
並輸出至 data/news_archive.js 與 data/news_archive.json。
"""
import json
import os
import re
import html
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone

ROOT_FOLDER_ID = "13BCUSDr706Oahv922mA8EaUQfSoAPxsb"

ENTRY_PATTERN = re.compile(
    r'id="entry-([^"]+)".*?<a href="([^"]+)"[^>]*>.*?<div class="flip-entry-title">([^<]+)</div>.*?<div class="flip-entry-last-modified"><div>([^<]*)</div>',
    re.S,
)


def fetch_folder_entries(folder_id: str):
    url = f"https://drive.google.com/embeddedfolderview?id={folder_id}#list"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        content = resp.read().decode("utf-8", errors="replace")
    items = []
    for eid, href, raw_title, modified in ENTRY_PATTERN.findall(content):
        title = html.unescape(raw_title).strip()
        is_folder = "/folders/" in href
        items.append(
            {
                "id": eid.strip(),
                "title": title,
                "href": html.unescape(href).strip(),
                "isFolder": is_folder,
                "lastModified": html.unescape(modified).strip(),
            }
        )
    return items


def parse_news_filename(filename: str, fallback_year: int):
    """解析『日期_主題.pdf』或『YYYY.M.D主題.pdf』格式檔名"""
    stem = re.sub(r"\.pdf$", "", filename, flags=re.I).strip()

    # 1. 優先匹配開頭 YYYY.M.D / YYY.M.D (支援 . / - 年月日格式，後面可接 _ 空白 或直接接文字)
    m_ymd = re.match(
        r"^(\d{2,4})[./年\-](1[0-2]|0?[1-9])[./月\-](3[01]|[12]\d|0?[1-9])日?[\s\-_＿.]*(.+)$",
        stem,
    )
    if m_ymd:
        y_val = int(m_ymd.group(1))
        if y_val < 1911:
            y_val += 1911
        mo_val = int(m_ymd.group(2))
        d_val = int(m_ymd.group(3))
        raw_date = f"{y_val}.{mo_val:02d}.{d_val:02d}"
        formatted_date = f"{y_val:04d}-{mo_val:02d}-{d_val:02d}"
        subject = m_ymd.group(4).strip()
        return {
            "rawDate": raw_date,
            "date": formatted_date,
            "sortKey": formatted_date,
            "title": subject or stem,
        }

    # 2. 標準『日期_主題』底線切分
    parts = re.split(r"[_＿]", stem, maxsplit=1)
    if len(parts) == 2 and re.search(r"\d", parts[0]):
        raw_date, subject = parts[0].strip(), parts[1].strip()
    else:
        # 3. 連續數字日期 YYYYMMDD (8碼) 或 YYYMMDD (7碼民國年)
        m_num = re.match(r"^((?:19|20)\d{6}|\d{7})[\s\-_＿.]*(.+)$", stem)
        if m_num:
            raw_date, subject = m_num.group(1).strip(), m_num.group(2).strip()
        else:
            raw_date, subject = f"{fallback_year}", stem

    formatted_date = raw_date
    sort_key = raw_date
    digits = re.sub(r"\D", "", raw_date)
    if len(digits) == 8 and digits.startswith(("19", "20")):
        formatted_date = f"{digits[:4]}-{digits[4:6]}-{digits[6:8]}"
        sort_key = formatted_date
    elif len(digits) == 7 and digits[:3].isdigit():
        roc_y = int(digits[:3])
        if 80 <= roc_y <= 150:
            ad_y = roc_y + 1911
            formatted_date = f"{ad_y:04d}-{digits[3:5]}-{digits[5:7]}"
            sort_key = formatted_date
    elif len(digits) == 4:
        formatted_date = f"{fallback_year:04d}-{digits[:2]}-{digits[2:4]}"
        sort_key = formatted_date

    return {
        "rawDate": raw_date,
        "date": formatted_date,
        "sortKey": sort_key,
        "title": subject or stem,
    }


def sync_all():
    print(f"正在掃描根目錄資料夾: {ROOT_FOLDER_ID} ...")
    root_items = fetch_folder_entries(ROOT_FOLDER_ID)
    year_folders = []
    root_files = []

    for item in root_items:
        if item["isFolder"]:
            m = re.search(r"(\d{4})", item["title"])
            year_num = int(m.group(1)) if m else None
            if year_num is None:
                m_roc = re.search(r"(\d{2,3})\s*年", item["title"])
                if m_roc:
                    year_num = int(m_roc.group(1)) + 1911
            year_folders.append(
                {
                    "year": year_num or 0,
                    "folderName": item["title"],
                    "folderId": item["id"],
                    "folderUrl": item["href"],
                }
            )
        else:
            root_files.append(item)

    year_folders.sort(key=lambda x: (x["year"], x["folderName"]))
    print(f"共找到 {len(year_folders)} 個年份資料夾，{len(root_files)} 個根目錄檔案。")

    years_data = []

    def load_year(yf):
        entries = fetch_folder_entries(yf["folderId"])
        clips = []
        subfolders = []
        for e in entries:
            if e["isFolder"]:
                subfolders.append(e)
            elif e["title"].lower().endswith(".pdf") or "/file/d/" in e["href"]:
                parsed = parse_news_filename(e["title"], yf["year"])
                clips.append(
                    {
                        "id": e["id"],
                        "fileName": e["title"],
                        "rawDate": parsed["rawDate"],
                        "date": parsed["date"],
                        "sortKey": parsed["sortKey"],
                        "subject": parsed["title"],
                        "viewUrl": f"https://drive.google.com/file/d/{e['id']}/view",
                        "previewUrl": f"https://drive.google.com/file/d/{e['id']}/preview",
                        "lastModified": e["lastModified"],
                    }
                )
        # 若有子資料夾也遞迴一層
        for sf in subfolders:
            sub_entries = fetch_folder_entries(sf["id"])
            for se in sub_entries:
                if not se["isFolder"] and (
                    se["title"].lower().endswith(".pdf") or "/file/d/" in se["href"]
                ):
                    parsed = parse_news_filename(se["title"], yf["year"])
                    clips.append(
                        {
                            "id": se["id"],
                            "fileName": se["title"],
                            "rawDate": parsed["rawDate"],
                            "date": parsed["date"],
                            "sortKey": parsed["sortKey"],
                            "subject": f"[{sf['title']}] {parsed['title']}",
                            "viewUrl": f"https://drive.google.com/file/d/{se['id']}/view",
                            "previewUrl": f"https://drive.google.com/file/d/{se['id']}/preview",
                            "lastModified": se["lastModified"],
                        }
                    )

        clips.sort(key=lambda c: (c["sortKey"], c["fileName"]))
        return {
            "year": yf["year"],
            "label": yf["folderName"],
            "folderId": yf["folderId"],
            "folderUrl": yf["folderUrl"],
            "count": len(clips),
            "clips": clips,
        }

    with ThreadPoolExecutor(max_workers=6) as pool:
        future_map = {pool.submit(load_year, yf): yf for yf in year_folders}
        for fut in as_completed(future_map):
            res = fut.result()
            years_data.append(res)
            print(f"  - {res['label']} ({res['year']}): {res['count']} 則新聞剪輯")

    years_data.sort(key=lambda y: (y["year"], y["label"]))
    total_clips = sum(y["count"] for y in years_data)

    payload = {
        "rootFolderId": ROOT_FOLDER_ID,
        "rootFolderUrl": f"https://drive.google.com/drive/folders/{ROOT_FOLDER_ID}",
        "schoolName": "桃園市立楊梅高級中等學校",
        "shortName": "楊梅高中",
        "syncedAt": datetime.now(timezone.utc).astimezone().isoformat(),
        "totalYears": len(years_data),
        "totalClips": total_clips,
        "rootFiles": root_files,
        "years": years_data,
    }

    os.makedirs("data", exist_ok=True)
    with open("data/news_archive.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    js_content = (
        "// 自動產生自 sync_drive.py - 楊梅高中歷年新聞剪輯資料庫\n"
        "window.YMHS_NEWS_ARCHIVE = "
        + json.dumps(payload, ensure_ascii=False, indent=2)
        + ";\n"
    )
    with open("data/news_archive.js", "w", encoding="utf-8") as f:
        f.write(js_content)

    print(f"\n同步完成！共 {len(years_data)} 個年份、{total_clips} 則新聞剪輯。")


if __name__ == "__main__":
    sync_all()

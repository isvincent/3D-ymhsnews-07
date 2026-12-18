# -*- coding: utf-8 -*-
"""
楊梅高中・時空新聞廣播總部 本機伺服器
提供 3D 靜態網頁服務，並內建 POST /api/drive-sync 即時向 Google 雲端硬碟同步最新年份與新聞 PDF。
執行方式：python server.py
"""
import http.server
import json
import os
import socketserver
import sys
from urllib.parse import urlparse

import sync_drive

PORT = int(os.environ.get("PORT", "8080"))


class NewsroomRequestHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path.rstrip("/") == "/api/drive-sync":
            try:
                sync_drive.sync_all()
                with open("data/news_archive.json", "r", encoding="utf-8") as f:
                    payload = json.load(f)
                body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as exc:
                err_body = json.dumps({"error": str(exc)}, ensure_ascii=False).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(err_body)))
                self.end_headers()
                self.wfile.write(err_body)
            return

        self.send_response(404)
        self.end_headers()


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), NewsroomRequestHandler) as httpd:
        print(f"楊梅高中・時空新聞廣播總部已啟動：http://127.0.0.1:{PORT}")
        sys.stdout.flush()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n伺服器已關閉。")

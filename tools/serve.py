#!/usr/bin/env python3
"""청첩장 편집용 로컬 서버.

    python3 tools/serve.py          # http://localhost:8080/editor.html

정적 파일을 보여주면서, 편집기가 보내는 두 가지 요청을 처리합니다.
  POST /api/save    design.json 저장 (+ index.html의 제목·공유 미리보기 문구 갱신)
  POST /api/upload  사진을 images/uploads/ 에 저장
  GET  /api/venues  예식장 검색 (카카오 장소 검색). 응답 모양은 weddingManagement의 /api/venues와 같습니다.
                    KAKAO_REST_KEY 환경변수나 .env.local 파일에 카카오 REST API 키가 있을 때만 동작합니다.

이 컴퓨터에서만 접속할 수 있고(127.0.0.1), 다른 웹사이트가 몰래 요청을 보내지 못하도록
편집기가 붙이는 X-Inv 헤더와 Origin을 확인합니다.
"""
import html
import json
import os
import re
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import urllib.request
from urllib.parse import parse_qs, quote, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPLOAD_DIR = os.path.join(ROOT, "images", "uploads")
EXT_BY_TYPE = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}
MAX_UPLOAD = 25 * 1024 * 1024
MAX_DESIGN = 5 * 1024 * 1024
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def kakao_key():
    """카카오 REST API 키. 환경변수가 우선이고, 없으면 .env.local(깃에 올리지 않는 파일)에서 읽습니다."""
    key = os.environ.get("KAKAO_REST_KEY", "").strip()
    if key:
        return key
    try:
        with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
            for line in f:
                name, _, value = line.strip().partition("=")
                if name.strip() == "KAKAO_REST_KEY":
                    return value.strip().strip("\"'")
    except OSError:
        pass
    return ""


def kakao_search(key, q):
    """weddingManagement의 kakaoSearch와 같은 요청·같은 결과 모양."""
    url = "https://dapi.kakao.com/v2/local/search/keyword.json?size=10&query=" + quote(q + " 웨딩홀")
    req = urllib.request.Request(url, headers={"Authorization": "KakaoAK " + key})
    with urllib.request.urlopen(req, timeout=6) as res:
        docs = json.loads(res.read().decode("utf-8")).get("documents") or []
    return [
        {
            "kakaoId": d.get("id"),
            "name": d.get("place_name"),
            "placeUrl": d.get("place_url"),
            "address": d.get("road_address_name") or d.get("address_name"),
            "category": d.get("category_name"),
        }
        for d in docs
    ]


def update_share_tags(info):
    """카카오톡 등에 공유할 때 보이는 제목·설명을 예식 정보로 맞춥니다."""
    groom, bride = info.get("groomKo", ""), info.get("brideKo", "")
    if not (groom and bride):
        return
    title = "%s ♥ %s 결혼합니다" % (groom, bride)
    desc = "저희 결혼식에 초대합니다"
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", info.get("date", "") or "")
    if m:
        desc = "%s년 %d월 %d일" % (m.group(1), int(m.group(2)), int(m.group(3)))
        venue = " ".join(x for x in (info.get("venueName", ""), info.get("venueHall", "")) if x)
        if venue:
            desc += " · " + venue
    path = os.path.join(ROOT, "index.html")
    with open(path, encoding="utf-8") as f:
        src = f.read()
    t, d = html.escape(title, quote=True), html.escape(desc, quote=True)
    out = re.sub(r"<title>.*?</title>", lambda _: "<title>%s</title>" % t, src, count=1, flags=re.S)
    out = re.sub(r'(<meta property="og:title" content=")[^"]*(")', lambda m: m.group(1) + t + m.group(2), out, count=1)
    out = re.sub(r'(<meta property="og:description" content=")[^"]*(")', lambda m: m.group(1) + d + m.group(2), out, count=1)
    if out != src:
        with open(path, "w", encoding="utf-8") as f:
            f.write(out)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")  # 편집 중에는 항상 최신 파일을 보여줍니다
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.command == "POST":
            super().log_message(fmt, *args)

    def reply(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        if self.headers.get("X-Inv") != "1":
            return False
        origin = self.headers.get("Origin")
        if origin:
            return urlparse(origin).hostname in LOCAL_HOSTS
        return True

    def read_body(self, limit):
        size = int(self.headers.get("Content-Length") or 0)
        if size <= 0 or size > limit:
            return None
        return self.rfile.read(size)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path != "/api/venues":
            return super().do_GET()
        q = (parse_qs(url.query).get("q") or [""])[0].strip()[:60]
        key = kakao_key()
        if not key:  # 키가 없으면 검색 없이 직접 입력하게 합니다
            return self.reply(200, {"items": [], "kakao": [], "enabled": False})
        if not q:
            return self.reply(200, {"items": [], "kakao": [], "enabled": True})
        try:
            return self.reply(200, {"items": [], "kakao": kakao_search(key, q), "enabled": True})
        except Exception as exc:  # 키가 틀렸거나 카카오맵 사용이 꺼져 있는 경우 등
            sys.stderr.write("kakao search failed: %s\n" % exc)
            return self.reply(200, {"items": [], "kakao": [], "enabled": True, "error": "카카오 검색에 실패했습니다"})

    def do_POST(self):
        url = urlparse(self.path)
        if not self.allowed():
            return self.reply(403, {"ok": False, "error": "forbidden"})
        try:
            if url.path == "/api/save":
                raw = self.read_body(MAX_DESIGN)
                if raw is None:
                    return self.reply(413, {"ok": False, "error": "too large"})
                design = json.loads(raw.decode("utf-8"))
                if not isinstance(design, dict) or not isinstance(design.get("blocks"), list):
                    return self.reply(400, {"ok": False, "error": "invalid design"})
                tmp = os.path.join(ROOT, "design.json.tmp")
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(design, f, ensure_ascii=False, indent=1)
                os.replace(tmp, os.path.join(ROOT, "design.json"))
                update_share_tags(design.get("info") or {})
                return self.reply(200, {"ok": True})

            if url.path == "/api/upload":
                ext = EXT_BY_TYPE.get((self.headers.get("Content-Type") or "").split(";")[0].strip().lower())
                if not ext:
                    return self.reply(400, {"ok": False, "error": "unsupported type"})
                raw = self.read_body(MAX_UPLOAD)
                if raw is None:
                    return self.reply(413, {"ok": False, "error": "too large"})
                name = (parse_qs(url.query).get("name") or ["photo"])[0]
                stem = re.sub(r"[^A-Za-z0-9_-]+", "-", os.path.splitext(os.path.basename(name))[0]).strip("-")[:40] or "photo"
                os.makedirs(UPLOAD_DIR, exist_ok=True)
                fname = "%d-%s%s" % (int(time.time() * 1000), stem, ext)
                with open(os.path.join(UPLOAD_DIR, fname), "wb") as f:
                    f.write(raw)
                return self.reply(200, {"ok": True, "path": "images/uploads/" + fname})
        except Exception as exc:  # 편집기에 이유를 알려줍니다
            return self.reply(500, {"ok": False, "error": str(exc)})
        return self.reply(404, {"ok": False, "error": "not found"})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print("청첩장 편집기: http://localhost:%d/editor.html" % port)
    print("하객용 화면:   http://localhost:%d/" % port)
    print("(끝내려면 Ctrl+C)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass

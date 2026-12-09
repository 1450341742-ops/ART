"""Small Supabase Auth and PostgREST client for the Streamlit course library."""

import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID, uuid4


MAX_DOCUMENT_BYTES = 12 * 1024 * 1024


class CloudError(ValueError):
    pass


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class CloudLibrary:
    def __init__(self, url, key):
        parts = urlsplit(url.strip())
        if (parts.scheme != "https" or not re.fullmatch(r"[a-z0-9]+\.supabase\.co", parts.netloc)
                or parts.path not in ("", "/") or parts.query or parts.fragment):
            raise CloudError("SUPABASE_URL 必须为项目的 HTTPS supabase.co 地址。")
        self.url = f"https://{parts.netloc}"
        self.key = key.strip()
        if not self.key or self.key.startswith("sb_secret_"):
            raise CloudError("请使用 Supabase publishable 或 anon key。")
        if self.key.startswith("ey"):
            from base64 import urlsafe_b64decode
            try:
                encoded = self.key.split(".")[1]
                claims = json.loads(urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4)))
                if claims.get("role") != "anon":
                    raise ValueError()
            except (IndexError, AttributeError, ValueError) as error:
                raise CloudError("旧版 JWT 密钥必须具有 anon 角色。") from error
        elif not self.key.startswith("sb_publishable_"):
            raise CloudError("请使用 Supabase publishable 或 anon key。")

    def _request(self, path, method="GET", body=None, token=None, prefer=None):
        headers = {"apikey": self.key, "Accept": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        if prefer:
            headers["Prefer"] = prefer
        data = None
        if body is not None:
            data = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode()
            headers["Content-Type"] = "application/json"
        request = Request(self.url + path, data=data, headers=headers, method=method)
        try:
            with build_opener(NoRedirects()).open(request, timeout=20) as response:
                result = response.read(MAX_DOCUMENT_BYTES + 65536)
                return json.loads(result) if result else None
        except HTTPError as error:
            if path.startswith("/auth/") and error.code in (400, 401, 403):
                raise CloudError("登录失败，请检查账号密码与邮箱确认状态。") from error
            if error.code in (401, 403):
                raise CloudError("无法访问云端课件。请重新登录，或检查课件表的访问权限。") from error
            raise CloudError(f"课件库请求失败（HTTP {error.code}）。") from error
        except (URLError, TimeoutError, ValueError) as error:
            raise CloudError("课件库连接失败，请重试。") from error

    def sign_in(self, email, password):
        data = self._request("/auth/v1/token?grant_type=password", "POST", {
            "email": email, "password": password,
        })
        return {"id": str(UUID(data["user"]["id"])), "token": data["access_token"]}

    def list_lessons(self, session):
        return self._request(
            "/rest/v1/art_lessons?select=id,title,updated_at&order=updated_at.desc,id.asc&limit=100",
            token=session["token"],
        )

    def open_lesson(self, session, lesson_id):
        params = urlencode({"id": "eq." + str(UUID(lesson_id)), "select": "id,revision,payload"})
        rows = self._request("/rest/v1/art_lessons?" + params, token=session["token"])
        if not rows:
            raise CloudError("找不到这份课件，或当前账号没有访问权限。")
        return rows[0]

    def save_lesson(self, session, title, payload, current=None):
        revision = str(uuid4())
        body = {"title": title, "payload": payload, "revision": revision}
        if current is None:
            lesson_id = str(uuid4())
            rows = self._request("/rest/v1/art_lessons?select=id,revision", "POST",
                dict(body, id=lesson_id, owner_id=session["id"]),
                session["token"], "return=representation")
        else:
            lesson_id = str(UUID(current["id"]))
            params = urlencode({
                "id": "eq." + lesson_id, "revision": "eq." + str(UUID(current["revision"])),
                "select": "id,revision",
            })
            rows = self._request("/rest/v1/art_lessons?" + params, "PATCH", body,
                session["token"], "return=representation")
        if not rows:
            raise CloudError("课件可能已在另一台设备更新。可以另存为新课件，或重新打开云端版本。")
        return rows[0]


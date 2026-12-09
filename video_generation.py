"""Runway image-to-video adapter. Creating a task can consume account credits."""

from base64 import b64encode
import json
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener
from uuid import UUID

from cloud_library import NoRedirects


MODEL = "gen4_turbo"
DURATION_SECONDS = 5
RATIOS = ("1280:720", "960:960", "720:1280")
ACTIVE_STATUSES = {"PENDING", "THROTTLED", "RUNNING"}
API_ROOT = "https://api.dev.runwayml.com"
MAX_VIDEO_BYTES = 32 * 1024 * 1024


class VideoError(ValueError):
    pass


def task_id(value):
    try:
        return str(UUID(str(value).strip()))
    except (TypeError, ValueError) as error:
        raise VideoError("请输入有效的 Runway 任务 ID。") from error


def api_request(path, api_key, payload=None):
    submitting = payload is not None
    request = Request(
        API_ROOT + path,
        method="POST" if submitting else "GET",
        headers={
            "Authorization": "Bearer " + api_key,
            "X-Runway-Version": "2024-11-06",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        data=json.dumps(payload).encode() if submitting else None,
    )
    try:
        with build_opener(NoRedirects()).open(request, timeout=25) as response:
            result = json.loads(response.read(1_000_000))
            if not isinstance(result, dict):
                raise ValueError()
            return result
    except HTTPError as error:
        if submitting and error.code >= 500:
            raise VideoError("服务端返回异常，任务可能已提交。请先在 Runway 后台确认，避免重复扣费。") from error
        if error.code in (401, 403):
            raise VideoError("请检查 Runway API 密钥及账号权限。") from error
        if error.code == 404 and not submitting:
            raise VideoError("当前 Runway 账号找不到此任务。") from error
        if error.code == 429:
            raise VideoError("Runway 请求过于频繁，请稍后再试。") from error
        raise VideoError(f"Runway 请求未完成（HTTP {error.code}）。请检查账号额度或输入素材。") from error
    except (URLError, TimeoutError, ValueError) as error:
        if submitting:
            raise VideoError("提交结果未确认。请先在 Runway 后台查询任务，再决定是否重新提交。") from error
        raise VideoError("暂时无法查询视频任务。请稍后刷新。") from error


def create_video(image, prompt, ratio, api_key):
    prompt = prompt.strip()
    if not 1 <= len(prompt) <= 1000 or ratio not in RATIOS:
        raise VideoError("请填写 1 至 1000 字的动作描述并选择有效比例。")
    if not image.startswith(b"\xff\xd8\xff") or len(image) > 3_300_000:
        raise VideoError("视频首帧应为 3.3 MB 以下的 JPEG。")
    data = api_request("/v1/image_to_video", api_key, {
        "model": MODEL,
        "promptImage": "data:image/jpeg;base64," + b64encode(image).decode("ascii"),
        "promptText": prompt,
        "ratio": ratio,
        "duration": DURATION_SECONDS,
    })
    try:
        return task_id(data.get("id"))
    except VideoError as error:
        raise VideoError("提交结果未确认。请先在 Runway 后台查询任务，再决定是否重新提交。") from error


def fetch_task(identifier, api_key):
    return api_request("/v1/tasks/" + task_id(identifier), api_key)


def fetch_video(task):
    output = task.get("output")
    if task.get("status") != "SUCCEEDED" or not isinstance(output, list) or not output:
        raise VideoError("视频尚未生成。")
    address = output[0]
    if not isinstance(address, str):
        raise VideoError("Runway 未返回有效的视频地址。")
    try:
        url = urlsplit(address)
    except ValueError as error:
        raise VideoError("Runway 未返回有效的视频地址。") from error
    # Fetch only a result returned by the authenticated task API, never a URL from the user.
    host = url.hostname or ""
    allowed = re.fullmatch(r"[a-z0-9-]+\.cloudfront\.net", host) or host.endswith(".runwayml.com")
    if url.scheme != "https" or url.netloc != host or not allowed:
        raise VideoError("Runway 返回了暂不受支持的下载地址。可在 Runway 后台下载。")
    try:
        with build_opener(NoRedirects()).open(Request(address), timeout=30) as response:
            video = response.read(MAX_VIDEO_BYTES + 1)
    except (HTTPError, URLError, TimeoutError) as error:
        raise VideoError("视频暂时无法下载，或生成链接已过期。请检查 Runway 后台。") from error
    if len(video) > MAX_VIDEO_BYTES or len(video) < 12 or video[4:8] != b"ftyp":
        raise VideoError("视频超出 32 MB，或返回格式不是 MP4。请在 Runway 后台下载。")
    return video


"""Streamlit controls for the optional AI teaching-video workflow."""

from io import BytesIO
from time import monotonic

from PIL import Image, ImageOps
import streamlit as st

from video_generation import (
    ACTIVE_STATUSES, DURATION_SECONDS, RATIOS, VideoError, create_video,
    fetch_task, fetch_video, task_id,
)


def prepare_frame(data):
    try:
        with Image.open(BytesIO(data)) as image:
            if image.format not in ("PNG", "JPEG") or max(image.size) > 5000:
                raise ValueError()
            if min(image.size) < 256:
                raise VideoError("首帧的宽和高至少需要 256 像素。")
            image = ImageOps.exif_transpose(image).convert("RGBA")
            image.thumbnail((1600, 1600))
            background = Image.new("RGB", image.size, (250, 247, 240))
            background.paste(image, mask=image.getchannel("A"))
            result = BytesIO()
            background.save(result, format="JPEG", quality=88)
            return result.getvalue()
    except VideoError:
        raise
    except (ValueError, OSError, Image.DecompressionBombError) as error:
        raise VideoError("请选择有效的 PNG 或 JPG 图片，单边不超过 5000 像素。") from error


def set_job(identifier, status="PENDING"):
    st.session_state.video_job = {"id": identifier, "status": status, "checked": None}
    st.session_state.pop("teaching_video_bytes", None)


def show_job(api_key):
    job = st.session_state.get("video_job")
    if not job:
        return
    st.text("任务 ID " + job["id"])
    statuses = {
        "PENDING": "等待处理", "THROTTLED": "等待生成额度", "RUNNING": "正在生成",
        "SUCCEEDED": "生成完成", "FAILED": "生成失败", "CANCELED": "已取消",
    }
    if st.button("刷新视频状态", disabled=not api_key):
        now = monotonic()
        if job["checked"] is not None and now - job["checked"] < 5:
            st.info("请至少间隔 5 秒再刷新。")
        else:
            job["checked"] = now
            try:
                result = fetch_task(job["id"], api_key)
                job["status"] = result.get("status", "UNKNOWN")
                if job["status"] == "SUCCEEDED" and "teaching_video_bytes" not in st.session_state:
                    st.session_state.teaching_video_bytes = fetch_video(result)
            except VideoError as error:
                st.error(str(error))
    st.caption("视频状态 · " + statuses.get(job["status"], "未知，请刷新"))
    if job["status"] == "FAILED":
        st.warning("请在 Runway 后台查看失败原因。可以修改首帧或动作描述后再提交。")
    video = st.session_state.get("teaching_video_bytes")
    if video:
        st.video(video, format="video/mp4")
        st.download_button("下载教学视频 MP4", video, "sketch-bloom-video.mp4",
                           mime="video/mp4", on_click="ignore")


def render_video_panel(pictures):
    with st.expander("AI 教学视频"):
        st.caption("把写生参考图或自己上传的图片作为首帧，生成 5 秒动态观察素材。")
        api_key = st.text_input("本次会话的 Runway API 密钥", type="password").strip()
        options = ["上传图片", *pictures]
        source = st.selectbox("视频首帧", options, index=1 if pictures else 0)
        if source == "上传图片":
            upload = st.file_uploader("上传 PNG 或 JPG", type=["png", "jpg", "jpeg"], key="video_frame")
            frame = upload.getvalue() if upload is not None and upload.size <= 8_000_000 else None
            if upload is not None and frame is None:
                st.caption("首帧图片须小于或等于 8 MB。")
        else:
            frame = pictures[source]
        prompt = st.text_area(
            "希望画面如何运动",
            "主体位置保持稳定，镜头缓慢从正面移动到侧前方，清楚展示轮廓、结构和明暗过渡。背景保持简洁。",
            max_chars=1000,
        )
        ratio = st.selectbox("视频比例", RATIOS, index=1, format_func={
            "1280:720": "横屏 16:9", "960:960": "方形 1:1", "720:1280": "竖屏 9:16",
        }.__getitem__)
        job = st.session_state.get("video_job")
        pending = job is not None and job["status"] in ACTIVE_STATUSES
        st.caption("提交时会把首帧和动作描述发送至 Runway，并消耗该账号的 API 额度。")
        consent = st.checkbox("确认使用上述素材并提交到 Runway")
        if st.button(f"生成 {DURATION_SECONDS} 秒视频", disabled=not (api_key and frame and consent) or pending):
            try:
                with st.spinner("正在提交视频任务…"):
                    identifier = create_video(prepare_frame(frame), prompt, ratio, api_key)
                set_job(identifier)
                st.rerun()
            except VideoError as error:
                st.error(str(error))
        if pending:
            st.caption("当前有待处理任务。请保存任务 ID，可在重新打开页面后恢复查询。")
        with st.form("restore_video_task"):
            identifier = st.text_input("恢复已有任务 ID")
            restore = st.form_submit_button("恢复查询", disabled=not api_key)
        if restore:
            try:
                identifier = task_id(identifier)
                result = fetch_task(identifier, api_key)
                set_job(identifier, result.get("status", "UNKNOWN"))
                st.session_state.video_job["checked"] = monotonic()
                if result.get("status") == "SUCCEEDED":
                    st.session_state.teaching_video_bytes = fetch_video(result)
            except VideoError as error:
                st.error(str(error))
        show_job(api_key)


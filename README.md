# 写生课间

面向美术教培老师的本地备课工作台。输入主题，选择素描、水彩、油画或国画，生成可编辑课件、写生参考图和绘画步骤，下载 PowerPoint。

## 运行

需要 Node.js 22.15+（推荐 24），无第三方依赖。从仓库根目录运行 `node server.mjs`，打开 [本地工作台](http://127.0.0.1:4317)。运行 `node --test` 验证流程。

示例模式无需密钥。复制 `.env.example` 为 `.env`，在本地填入 `OPENAI_API_KEY` 后重启以启用生成。密钥只由本地服务读取。教案请求发送课程主题、画种、级别和课时。步骤图请求还发送所选步骤文字。图片按需逐张生成，实际费用取决于账户和模型。图像的主题和视角由模型根据提示词生成，跨图的形状、细节与进度可能不同。

## 从备课到课堂

1. 填写主题、画种、等级和课时。Agent 生成教学目标、材料、知识、四步实操和课堂练习；服务端校验结构。
2. 选择正面、侧面、俯视或某一绘画步骤，按需调用图像工具。工作台内有可拖动旋转、切换视角和播放绽放的郁金香示例。
3. 教师修改后保存。课件和已生成图片存入当前浏览器的 IndexedDB，重新打开后可以继续编辑。
4. 导出 PPTX。文字保留为可选中编辑的文本，已有的参考图嵌入相应页面。

## 产品设计与后续版本

原开发手册的课件、素材、动态写生三条线，以后续低成本布局中的备课闭环为首版。Agent 是约束式流程，由教师触发课程生成和图像工具，每次请求最多生成一张图。教师审核发生在保存与导出之前，课件不会自动发布。

| 模块 | 当前实现 | 后续验收 |
| --- | --- | --- |
| AI 课件 | 教案、步骤、图像、PPTX | 教师试用评估技法、适龄与时间分配 |
| 多角度写生 | 单角度按需生成，郁金香原型支持预设视角和拖拽 | GLB 素材库中同一物体可旋转缩放并稳定复现各角度 |
| 动态与手势 | 郁金香绽放滑块与播放 | 动态素材或视频；摄像头权限启用后验证张掌播放、握拳暂停及鼠标降级 |
| 课件库与商业化 | 本地课件库 | Supabase 的账户和课件归属，云端对象存储，原子额度扣减，以及支付回调幂等 |

当前服务绑定本机回环地址。多人部署需要先加入登录、用户数据隔离及按账户限额。


## Streamlit Community Cloud

在部署界面选择仓库 `1450341742-ops/ART`、分支 `main`，将 Main file path 填为 `streamlit_app.py`。依赖由仓库根目录的 `requirements.txt` 提供。

打开应用即可编辑郁金香示例教案并下载可编辑 PPTX。AI 教案和参考图需要在侧栏输入本次会话的 OpenAI API 密钥。课件编辑和图片保存在当前会话，需要留存时请下载 PPTX。展开「3D 写生、动态与课堂视频」可使用同一套三维组件。浏览器课件库位于 Node.js 工作台。

本地运行 Streamlit 版时，先执行 `python -m pip install -r requirements.txt`，再执行 `python -m streamlit run streamlit_app.py`。

## 3D 写生、动作与手势

从 Node.js 首页点「3D 写生与手势」，或者在 Streamlit 展开同名三维区域。内置花朵、陶瓶和苹果三个程序化 GLB 模型，可拖动、缩放、切换预设视角。花朵可播放绽放动画，静态模型可自动旋转。也可导入内嵌纹理的 GLB 模型（最多 25 MB）或本地课堂视频（最多 100 MB）。

3D 查看器和手势模型需要联网加载。点击「启用手势」并授权摄像头后，张掌播放、握拳暂停、单手横移旋转、双手改变间距缩放。视频帧仅在浏览器处理，关闭手势或离开页面后释放摄像头。Streamlit 的嵌入权限可能限制摄像头，此时可打开 Node.js 的独立 3D 写生页使用手势。

当前素材通过内置模型或本地导入使用。机构账号和产品内付费额度属于后续阶段。
## 跨设备课件库与 JSON 备份

Streamlit 版可直接下载 JSON 备份，并通过「课件库和备份」导入。备份包含教案、课程设置及已生成的参考图，不含账户或 API 密钥。是否配置 Supabase 均可使用。

启用在线课件库时，在自己的 Supabase 项目中执行 [初始化 SQL](supabase/art_lessons.sql)，启用邮箱密码登录，并创建可登录的教师账号。然后在 Streamlit 应用的 Secrets 中设置以下字段（本地运行也可使用同名环境变量）。

```toml
SUPABASE_URL = "https://your-project.supabase.co"
SUPABASE_ANON_KEY = "your-publishable-or-anon-key"
```

登录课件库后，可打开最近保存的 100 份课件、保存当前课件或另存为一份。每位教师只能查看和更新自己名下的课件。另一台设备已经改过同一课件时，应用会提示刷新或另存，避免覆盖。离开或刷新浏览器后需重新登录。课件在按下保存后才会写入 Supabase。
## AI 教学视频

Streamlit 工作台的「AI 教学视频」支持使用课程参考图或上传 JPG／PNG，填写动作描述后调用 Runway Gen-4 Turbo 生成 5 秒视频。可选横屏、方形、竖屏。提交前需输入自己的 Runway API 密钥并确认消耗该账户的额度。该功能与 OpenAI 教案密钥分开配置。

提交后可继续编辑课程。使用「刷新视频状态」查询，生成成功后可预览和下载 MP4。任务 ID 可复制，页面重新打开后用同一 Runway 账号恢复查询。视频文件仅临时保存在会话中，请下载留存。该视频适合动态观察展示，生成后的形态和镜头运动由模型决定。

运行 `python -m unittest -v test_video_generation` 可验证任务提交与下载，不会调用真实模型。
## Sketch Bloom 桌面工作台

桌面工作台包含备课 Agent、素材 Agent、3D 写生和 PowerPoint 导出。输入备课目标，可查看推荐步骤并逐项确认执行。桌面课件库保存在本机；Streamlit 版仍单独提供 Supabase 课件库和 Runway 视频。

打开右上角「模型设置」，输入自己的 OpenAI API 密钥。默认文本模型为 `gpt-4.1-mini`，参考图使用原有 OpenAI 图片模型。操作系统支持加密时，密钥加密后保存在本机。示例教案、规则编排、3D 写生和 PPTX 导出可直接体验。

### 从源码启动或打包

- Windows 运行 `powershell -File desktop/setup-windows.ps1`。添加 `-Package` 可打包 Windows x64 安装器。
- macOS 运行 `bash desktop/setup-macos.sh`。添加 `--package` 可生成 Apple Silicon 和 Intel 的 DMG。
- 脚本检查 Node.js 24+ 和 npm，缺少时从 Node.js 官网下载便携工具并校验 SHA-256，再安装项目依赖。安装包内置 Electron 运行时。
- GitHub Actions 的「Build desktop installers」可在 Windows 和 macOS 构建。下载入口在运行记录的 Artifacts。当前配置未包含开发者签名和 macOS 公证。


## 阿里云百炼（北京地域）

桌面版 0.3.0 在「模型设置」选阿里云百炼，填 API Key 和北京地域 Workspace ID（ws-… 或 llm-…）。文本模型留空默认 qwen-plus。知识库需要提前在百炼上传资料、创建并发布「知识检索服务」，将服务 ID（aid-…）填入设置。

- 对话、联网搜索、知识库检索位于「教研对话与资料检索」。联网回答带有来源时，可将本轮观察要点用于生成参考图。
- 写生区点击「生成参考图」调用 wan2.6-t2i。选择生成的写生图，在「百炼图生视频」中确认提交，获得任务 ID 后可手动查询并下载 MP4。视频使用 wan2.6-i2v-flash，720P、5 秒、无声。
- Web 开发版可用环境变量 SKETCH_MODEL_PROVIDER=bailian、DASHSCOPE_API_KEY、DASHSCOPE_WORKSPACE_ID、DASHSCOPE_RETRIEVAL_ID 和可选的 SKETCH_TEXT_MODEL。不要把密钥写入仓库。
- 这次改动面向 Electron 与 Node 工作台。Python Streamlit 入口仍使用原有配置。


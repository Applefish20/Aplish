# Aplish Launcher

**作者：Applefish** · 当前版本 **4.3.2**

一个面向 Windows 的《Minecraft: Java Edition》第三方启动器。  
Electron 桌面应用 + 本地 Node 服务 + 原生 HTML/CSS/ES Modules；数据保存在本机，提供「简洁」与「原始」两套界面布局。

> GitHub：<https://github.com/Applefish20/Aplish>  
> 发布页：<https://github.com/Applefish20/Aplish/releases>  
> 官方网站：<https://applefish20.github.io/>  
> BBSMC 发布页：<https://bbsmc.net/software/aplish-launcher>

---

## 正式发布宣传片

[![Aplish Launcher 发布宣传片](docs/renders/release-poster.webp)](https://github.com/Applefish20/Aplish/releases/download/v4.1.2/Aplish-4.1.2-Official-Release.mp4)

**《Aplish Launcher 4.1.2 · 正式发布》** · 1920×1080 · 30 fps · 1 分 40 秒  
[观看 / 下载 MP4](https://github.com/Applefish20/Aplish/releases/download/v4.1.2/Aplish-4.1.2-Official-Release.mp4)

原创合成配乐与实机界面剪辑；无第三方版权音乐素材。

---

## 界面预览

| | |
|---|---|
| ![简洁主页](docs/renders/01-home.webp) 简洁主页 · 新闻 / 时钟 / 小鱼 / 版本抽屉 | ![版本选择](docs/renders/02-version-picker.webp) 版本选择抽屉 |
| ![模组](docs/renders/03-mods.webp) 模组搜索 · Modrinth / CurseForge | ![整合包](docs/renders/04-modpacks.webp) 整合包 |
| ![材质与光影](docs/renders/05-resources.webp) 材质与光影 | ![版本下载](docs/renders/06-versions.webp) 版本下载 |
| ![小鱼](docs/renders/07-xiaoyu.webp) 小鱼 · 本地诊断 | ![账户](docs/renders/08-accounts.webp) 账户管理 |
| ![皮肤](docs/renders/09-skins.webp) 皮肤预览与装配 | ![设置](docs/renders/10-settings.webp) 设置 |

---

## 下载与运行

1. 打开 [Releases](https://github.com/Applefish20/Aplish/releases)。
2. 下载 `Aplish-4.3.2-win64-full.zip` 或 `.7z`。
3. 完整解压到一个普通文件夹，不要直接在压缩包预览里运行。
4. 双击 `Aplish Launcher.exe`。
5. Windows SmartScreen 提示时先核对来源，再选择「更多信息」→「仍要运行」。

数据目录默认是 `%APPDATA%\CraftDeck`（保留旧目录名以兼容旧版本数据）。

---


## 4.3.2 新内容

- **设置菜单稳定**：先渲染内容再瞬间复位滚动（禁用 smooth），设置页关闭滚动锚定并固定 sticky 菜单图层；切到下载与网络 / 账户与登录 / 更新时左侧菜单不再乱跑。
- **应用内更新弹窗**：显示下载进度条、百分比与字节数，校验 / 解压 / 安装 / 重启阶段提示；准备好后自动重启安装，无需再点一次按钮；用 `app:quit-for-update` 避免双实例。
- **登录方式可选**：默认 Minecraft 官方登录（显示 Minecraft）；可在 设置 → 账户与登录 选择「自己的 Azure 应用」并填 Client ID；在 Azure 注册名为 Aplish 的应用并开启公共客户端流后，登录页会显示 Aplish。

- **微软正版登录修复**：不再使用 Prism Launcher 的公共 Client ID；桌面版改用 Minecraft 官方登录窗口（显示 Sign in to Minecraft），成功后自动添加账户，刷新令牌走 login.live.com 端点。
- **购买状态误报修复**：Minecraft 档案 404 时先重试，再查 entitlements 购买记录；区分「已买但未创建 Java 档案」与「没有 Java 购买记录 / 登错账号 / 只买基岩版」，并给出对应引导。
- **错误弹窗**：显示本次登录微软账户邮箱（若有）与购买项，提供个人资料页、官方启动器下载与重新登录按钮。

- **投影删除**：本地投影列表每行新增 ✕，确认后删除该投影文件（只删 schematics 里这一个文件）。
- **MCS 蓝图站**：接入 mcschematic.top 公开接口，支持封面 / 版本信息 / 原站详情 / `.litematic` 下载与下载前预览。
- **混合来源**：地图 / 投影默认合并所有来源，仍可用来源胶囊切换单个站点；可下载且有图片的条目优先。
- **新版 Litematica 兼容**：支持 BlockStatePalette 与负尺寸，MCS 投影可正常解析预览。
- **更接近 Shulkr 的投影 3D 查看**：加宽弹窗、约 600px 深蓝渐变舞台、阴影、等轴 / 俯视 / 正面视角按钮、自动旋转。
- **种子地图内嵌修复**：Electron 下直接嵌入 MinecraftSearch，不再误跳外部浏览器；打开种子地图自动载入，可填种子 / 坐标 / 版本 / 维度后重载。

- **设置页**：切换分类复位滚动，不再上下跳；普通下拉恢复系统原生下拉。
- **皮肤页**：3D/2D 开关去掉玻璃高亮重影；披风库（7 款内置）+ 网址下载，披风保存在数据目录 `capes/`（旧 `skins/capes` 自动迁移）。
- **投影预览**：搜索结果可先预览再下载；本地导入自动预览；入口改名「投影与下载」。
- **壁纸 / 按钮同步**：点击带模式的壁纸会刷新设置页，明暗按钮保持同步。
- **反馈**：新增 GitHub Issue（自动预填）与 BBSMC 入口；保留邮件。
- **应用内更新**：设置→更新直接下载约 10MB 增量包、SHA256 校验、重启并完成安装；只替换 resources/app；更新源 jsDelivr 兜底，GitHub 下载带镜像回退。

- **原始主题彻底去玻璃**：侧栏、顶栏、面板、标签与提示条改为不透明纯色并关闭背景模糊；主题 / 布局 / 明暗按钮选中改为主题蓝。
- **壁纸**：上传后选择深色 / 浅色并记住搭配，点击壁纸自动切换；编辑壁纸可改名与改模式；网络图片 / 网页壁纸先预览、可改地址再设置。
- **地图**：修复 Pixelmap 查看详情 404；新增 MCIMG、我的世界中文站来源与外链；支持加载更多。
- **版本管理**：「启动游戏」改为「图标设置」，新增「投影预览」入口。
- **赞助提醒**：每 50 次启动或约 30 天提醒一次，支持正版 / 爱发电 / 以后再说。
- **音乐页**：移除 Mineradio 外部链接；浅色玻璃提示条对比度修复。

- **修复启动视频跳过/关闭后的残留声音**：点击跳过、按键、播完、失败或超时都会立即暂停并静音视频；若不要启动视频，在启动动画里「清除视频」并保存。

- **界面边缘恢复整屏**：移除 4.2.5 的整屏向内收缩与额外边框，只保留壁纸边缘玻璃面板的柔化圆角；新闻收起标签去掉叠加的圆角；原始主题保持整屏。
- **官网动态壁纸实拍**：壁纸专区改用「我的壁纸」里真实的 Circular Equalizer、Earth Live、Light Tubes、Fluids 实机截图，并新增 `wallpapers.html` 展示页。
- **自定义下载更顺手**：默认保存到 `log\downloads`；保存位置可选任意文件夹（手填完整路径或点「选择文件夹」）；下载完成后任务条自动收起；修部分服务器多线程回退崩溃与 UUID 文件名。
- **原始主题顶栏按钮还原**：原始界面 + 简洁布局下音乐 / 控制台按钮不再带玻璃底色。
- **皮肤披风**：上传 64×32 披风 PNG、内置 Aplish 渐变披风、移除披风；3D / 2D 预览可看背面披风。
- **地图预览放大**：弹窗 1180px 宽，2D 1024px 清晰渲染、3D 约 620px 高，镜头与背景重调。
- **世界存档图标**：修复图片接口鉴权导致真实 `icon.png` 加载失败；缺少 `icon.png` 的旧存档使用默认图标。
- **收起新闻标签**：改成全圆角悬浮玻璃小胶囊，离右边缘 12px，不再贴边出现两个直角。

- **自定义多线程下载器**：百宝箱顶部输入直链即可下载，按任务选择 4 / 8 / 12 / 16 / 24 / 32 线程，≥4MB 且支持分段的文件自动并行分片。
- **本地网络测速**：下载速度、上传速度、延迟；默认快速测速，可选完整测速。
- **内存优化升级**：安全模式 + 可选 Windows 深度清理，显示整机可用内存变化。
- **壁纸**：静态壁纸鼠标视差（可在个性化关闭）；Lively 鼠标 / 音乐互动增强，Fluids 修复音频反应；高负载壁纸非首页 24 FPS、首页 30 FPS。
- **启动动画**：默认原始画面；支持上传 MP4 / WebM、可选播放视频声音、失败回退、1.25 秒缓慢消散与缓慢闪烁跳过提示。
- **主题与外观**：修复原始 / 玻璃主题切换残留；玻璃主题 + 简洁布局整体界面边缘收缩与自然玻璃边框；收起新闻标签更自然。
- **时钟 / 皮肤 / 存档**：纵向拉伸、自定义数字字体、玻璃文字材质；皮肤预览人物缩小；存档真实图标、自然预览外框、按钮对齐与「文件位置」。
- **其他**：修复下载通知弹两次、字体列表溢出、简洁布局彩蛋与 Herobrine 恢复、整合包内部文案清理、美西螈恢复浮动；解压根目录直接提供「启动 Aplish Launcher」快捷方式。

## 主要功能

- **实例与版本**：Vanilla、Fabric、Forge、Quilt、NeoForge；多实例、独立内存 / Java / JVM 参数。
- **下载器**：Mojang 官方文件 SHA1 校验、Fabric/Quilt/Forge/NeoForge 安装、多线程分段下载、取消。
- **模组与整合包**：Modrinth 优先、CurseForge 追加；Modrinth `.mrpack`、CurseForge manifest ZIP；CurseForge 安装文件强制 SHA1 校验。
- **资源**：材质包、光影包、模组汉化、皮肤、服务器列表、陶瓦联机、开服中心。
- **存档**：世界列表、种子复制、备份 / 恢复；真实地形 **2D 俯视 + 3D 浮雕**预览（支持 1.12 与 1.21+ region）；**种子地图**（MinecraftSearch，桌面版内嵌 WebView，浏览器模式外链）；导入同名地图时自动备份原存档。
- **投影预览**：`.schematic` / `.schem` / `.litematic` 文件列表，支持 **2D 俯视 + 可旋转 3D 立体**预览（WebGL）。
- **账户**：微软设备码登录、离线账户、第三方 Yggdrasil（authlib-injector）；桌面版优先使用系统安全存储加密令牌。
- **个性化**：原始 / 简洁布局、玻璃主题、自定义背景与预设、自定义字体；支持图片 / 视频 / **Lively HTML 动态壁纸（.zip）**，壁纸可重命名并显示预览（平时静态、悬停才播放 GIF/视频）；我的壁纸可收起；点击首页时钟进入编辑后可调数字字体（可上传专属字体）、大小、**纵向拉伸**、颜色、玻璃文字材质、背景、日期与秒，每一项都能单独还原；启动动画可选极光 / 玻璃 / 像素 / 极简 / 关闭，也可上传自定义启动视频，播完/结束后用 1.25 秒慢慢淡出消散。
- **性能与律动**：动态壁纸和视频在切换页面时保持可见；离开首页自动降到 15 FPS（窗口隐藏时 4 FPS），减轻编辑、导入和按键卡顿；加载动态壁纸时显示「正在加载」遮罩并阻止操作；鼠标位置会转发给网页壁纸；启动器内播放本地音乐时，通过音频桥把频谱传给 Lively 网页壁纸，暂停音乐只把频谱归零、不会停掉壁纸动画。
- **音乐**：本地上传、歌词解析、默认启动音乐、悬浮歌词、播放列表；只有明确设为默认才会在启动时自动播放。音乐面板提供 Mineradio 发布页入口（第三方独立播放器，不内嵌其音源与账号）。
- **百宝箱**：清理、诊断、内存信息、网络检测。
- **小鱼**：本地只读诊断小助手，主页右上角入口；支持启动失败、网络、Java/内存、模组搜索等本地诊断，不执行 Shell、不修改文件。
- **日志与安全**：启动日志、命令预览和诊断复制均已对 accessToken / session 脱敏。

---

## 自动更新

- 默认更新源：`https://raw.githubusercontent.com/Applefish20/Aplish/main/update.json`
- 启动时自动检查更新（可在「设置 → 更新」关闭）。
- 更新源只接受 **HTTPS**。
- `update.json` 必须提供 ZIP 的 **SHA256**；没有有效 SHA256 时启动器不显示下载链接。
- 发现新版本时，设置页会显示版本说明、SHA256 和发布包下载链接。

`update.json` 格式：

```json
{
  "version": "4.3.2",
  "url": "https://github.com/Applefish20/Aplish/releases/download/v4.3.2/Aplish-4.3.2-win64-full.zip",
  "sha256": "64位十六进制SHA256",
  "published": "2026-12-18",
  "notes": "更新说明"
}
```

发布新版本后运行：

```bash
node scripts/make-update.mjs ../Aplish-4.1.3-win64-full.zip
```

脚本会根据 `package.json` 的版本和 ZIP 计算 SHA256，更新根目录 `update.json`。提交并推送即可让旧版本检查到新版本。

> 当前自动更新是「检查 + 展示发布包链接」，不会在运行中静默覆盖启动器文件。用户下载并解压新版本即可升级；数据目录独立，不会丢存档。

---

## 源码运行

需要 Node.js 20+。

```bash
node server/server.mjs --open     # 浏览器模式
npm install                       # 只安装 Electron 开发依赖时
npm run desktop                   # Electron 桌面模式
```

测试：

```bash
node tests/smoke.mjs
node tests/ui-smoke.mjs
node tests/download-test.mjs
```

---

## 目录结构

```text
server/           本地 HTTP 服务、下载器、启动器核心、功能模块
web/              原生 ES Modules 前端、CSS、图标、资源
desktop.mjs       Electron 主进程
preload.cjs       桌面窗口窄接口
scripts/           打包、发布元数据生成、截图/测试脚本
tests/             API / UI / 下载 smoke
update.json        自动更新清单
```

---

## 许可与说明

MIT License。仅供学习与技术研究，请支持购买正版 Minecraft。  
第三方服务（Modrinth、CurseForge 公共镜像、Mojang、Microsoft、皮肤站、陶瓦联机等）由相应第三方提供，可用性不受本项目控制。

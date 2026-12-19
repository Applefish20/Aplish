# Aplish Launcher

**作者：Applefish** · 当前版本 **4.1.2**

一个面向 Windows 的《Minecraft: Java Edition》第三方启动器。  
Electron 桌面应用 + 本地 Node 服务 + 原生 HTML/CSS/ES Modules；数据保存在本机，提供「简洁」与「原始」两套界面布局。

> GitHub：<https://github.com/Applefish20/Aplish>  
> 发布页：<https://github.com/Applefish20/Aplish/releases>  
> 官方网站：<https://applefish20.github.io/>  
> BBSMC 发布页：<https://bbsmc.net/software/aplish-launcher>

---

## 正式发布宣传片

[![Aplish Launcher 4.1.2 正式发布](docs/renders/release-poster.webp)](https://github.com/Applefish20/Aplish/releases/download/v4.1.2/Aplish-4.1.2-Official-Release.mp4)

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
2. 下载 `Aplish-4.1.2-win64-full.zip` 或 `.7z`。
3. 完整解压到一个普通文件夹，不要直接在压缩包预览里运行。
4. 双击 `Aplish Launcher.exe`。
5. Windows SmartScreen 提示时先核对来源，再选择「更多信息」→「仍要运行」。

数据目录默认是 `%APPDATA%\CraftDeck`（保留旧目录名以兼容旧版本数据）。

---

## 主要功能

- **实例与版本**：Vanilla、Fabric、Forge、Quilt、NeoForge；多实例、独立内存 / Java / JVM 参数。
- **下载器**：Mojang 官方文件 SHA1 校验、Fabric/Quilt/Forge/NeoForge 安装、多线程分段下载、取消。
- **模组与整合包**：Modrinth 优先、CurseForge 追加；Modrinth `.mrpack`、CurseForge manifest ZIP；CurseForge 安装文件强制 SHA1 校验。
- **资源**：材质包、光影包、模组汉化、皮肤、服务器列表、陶瓦联机、开服中心。
- **存档**：世界列表、种子复制、备份 / 恢复；真实地形 **2D 俯视 + 3D 浮雕**预览（支持 1.12 与 1.21+ region）；**种子地图**（MinecraftSearch，桌面版内嵌 WebView，浏览器模式外链）；导入同名地图时自动备份原存档。
- **投影预览**：`.schematic` / `.schem` / `.litematic` 文件列表，支持 **2D 俯视 + 可旋转 3D 立体**预览（WebGL）。
- **账户**：微软设备码登录、离线账户、第三方 Yggdrasil（authlib-injector）；桌面版优先使用系统安全存储加密令牌。
- **个性化**：原始 / 简洁布局、玻璃主题、自定义背景与预设、自定义字体；支持图片 / 视频 / **Lively HTML 动态壁纸（.zip）**，壁纸可重命名并显示预览；点击首页时钟可自由调整字体、大小、颜色、背景和日期显示，拖动右下角圆点也能缩放；启动动画可选极光 / 玻璃 / 像素 / 极简 / 关闭，自定义标题、副标题、Logo 与时长。
- **性能与律动**：动态壁纸和视频在切换页面时保持可见；离开首页自动降低网页壁纸帧率与音乐频谱刷新频率，减轻编辑、导入和按键卡顿，窗口隐藏时暂停视频；启动器内播放本地音乐时，通过音频桥把频谱传给 Lively 网页壁纸，暂停音乐只把频谱归零、不会停掉壁纸动画。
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
  "version": "4.1.2",
  "url": "https://github.com/Applefish20/Aplish/releases/download/v4.1.2/Aplish-4.1.2-win64-full.zip",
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

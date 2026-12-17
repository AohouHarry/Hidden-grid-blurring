# 隐格打码 · 网页版和浏览器扩展

在浏览器里给截图和照片打码。粘贴截图，框住隐私信息，按回车复制打码图。所有图片处理都在本机完成，无需账号或后端服务。

![隐格打码界面，示例行程单中的电话号码已被随机色块覆盖](../preview.png)

## 从你正在做的事开始

| 场景 | 最短操作 | 分享前容易遗漏的地方 |
| --- | --- | --- |
| 电脑微信、聊天记录 | 微信或系统截图到剪贴板 → 切到隐格粘贴 → 框选 → 按回车 → 确认复制成功后粘回聊天 | 群名、头像、引用消息、气泡宽度 |
| 浏览器、工单、后台页面 | 点「截取窗口」选择标签页，或用下方扩展直接截取当前页 → 按需裁剪 → 打码复制 | 侧边栏、账号、订单号、二维码 |
| 手机截图、相册 | 选择图片 → 手指框选 → 系统分享 → 选择微信等目标。没有分享入口时先导出保存 | 通知栏、相册缩略图、照片背景 |
| 本地文件、文档配图 | 拖入图片 → 框选多处 → 复制到文档或导出 PNG | 文件名、页眉、表格合计和其他可反推信息 |

**不必在微信中先打一次码。** 用惯用的截图工具取图即可。可将隐格固定到浏览器标签栏。Mac 选区截图到剪贴板可按 Control + Shift + Command + 4，Windows 可按 Win + Shift + S。参见 [Apple 截屏说明](https://support.apple.com/zh-cn/102646) 和 [Microsoft 截图工具说明](https://support.microsoft.com/en-gb/windows/apps/use-snipping-tool-to-capture-screenshots)。

**留意复制结果。** 若浏览器没有允许复制，请直接在弹出的打码图上右键或长按复制。此时原剪贴板里可能仍是未打码的截图。工具不会替你选择联系人或自动发送消息。

## 任选一种打开方式

- **电脑离线使用**　打开仓库里的 [index.html](../index.html)，点击右上角的下载原始文件按钮（Download raw file）。保存后双击，用浏览器打开即可。只需这一个文件。
- **手机和平板**　用浏览器访问已部署的网页。iPhone 和 iPad 可通过 Safari 的分享菜单添加到主屏幕，Android 可在浏览器菜单中选择安装或添加到主屏幕。具体选项取决于系统和浏览器。
- **先试一下**　点「试用示例」，用虚构行程单体验打码、重新随机和导出。无需提供自己的照片。

在支持的浏览器中，从已部署站点安装桌面应用后，还可以尝试右键点击本地图片，在「打开方式」中选隐格。系统可能要求确认文件访问权限。参见 [桌面文件关联说明](https://developer.chrome.com/docs/capabilities/web-apis/file-handling)。

### 可选的 Chrome / Edge 扩展

1. 下载并解压整个项目，找到 [extension](../extension/) 文件夹。如果下载的是单独的扩展 ZIP，解压后选择直接包含 `manifest.json` 的文件夹。将文件夹放在准备长期保留的位置。
2. 在地址栏打开 `chrome://extensions` 或 `edge://extensions`，开启开发者模式，点「加载已解压的扩展程序」，选择上一步的文件夹。
3. 在普通网页中点击扩展图标，或右键选择「截取当前网页并打码」。默认快捷键为 Alt + Shift + Y（Mac 为 Option + Shift + Y）。只截取可见区域。新标签页内可以裁剪、打码、复制或保存。

从微信等应用切换时，可以右击扩展图标打开空白编辑器。也可以在 `chrome://extensions/shortcuts` 或 `edge://extensions/shortcuts` 给「打开空白编辑器」设快捷键。支持全局快捷键时，可以从其他应用唤起编辑器后手动粘贴。快捷键冲突时可在此处修改。

扩展仅声明 [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) 和右键菜单权限，无常驻网页脚本、全站访问或后台剪贴板读取。仅在主动触发时截取普通 HTTP(S) 网页。截图在扩展内存中一次性交接，未取走的内容在 15 秒后过期。受限页面请用系统截图。

## 编辑操作

| 操作 | 方法 |
| --- | --- |
| 打开图片 | 选择文件、拖入图片，或用 ⌘ V / Ctrl V 粘贴截图 |
| 截取窗口 | 如果浏览器支持，主动选择窗口或标签页。只取一帧，随即停止共享，不请求音频 |
| 裁剪 | 选「裁剪」后框住要保留的区域，松开生效，可撤销。至少添加一处打码才能导出 |
| 遮盖多处 | 在不同区域拖动框选。要隐藏字数，可选「整行」后上下拖动 |
| 调整范围 | 拖动色块移动，拖动四角缩放。默认向外扩展 8 个原图像素 |
| 调整样式 | 点选已有区域可修改样式。点空白处取消选中，再设置新区域 |
| 放大检查 | 使用加减按钮、双指缩放或按住空格拖动。点击百分比可切到原始尺寸 |
| 修改记录 | ⌘ Z / Ctrl Z 撤销，配合 Shift 重做。Delete 删除选中区域 |
| 保存结果 | 框选后按回车或点「复制图片」。也可导出 PNG，或在支持的设备上打开系统分享面板 |

支持静态 JPG、PNG、WebP。单张上限为 50 MiB、3200 万像素、单边 16384 像素，实际还取决于设备内存和浏览器画布限制。透明背景会合成白色。动图、视频、PDF 请先截取要分享的画面。

## 为什么色块与原图无关

常规马赛克保留了局部平均色，文字笔画的疏密会影响色块。Hill 等人的 [PoPETs 研究](https://petsymposium.org/popets/2016/popets-2016-0047.php) 展示了从马赛克和模糊文字中恢复信息的风险。

隐格把每个选区向外取整到完整像素，再用不透明颜色覆盖。随机模式通过浏览器的 `crypto.getRandomValues()` 为每个方格从预设配色中独立选色。纯色模式直接填充指定颜色。两者都不从原图取色，也不做模糊、羽化或半透明混合。随机图案只是外观选择，纯色同样可以消除选区内的原像素。

导出时，工具重新绘制单层图片，用固定文件名 `redacted.png` 生成新文件。PNG 仅保留 IHDR、IDAT 和 IEND 数据块。工具会解码这份结果，逐像素核对遮盖区的颜色和不透明度，校验失败时停止输出。复制与下载使用同一套校验流程。

**分享前请检查范围。** 校验只针对已选区域，无法判断是否有遗漏。建议盖住整个字段或整行，留足边距，特别注意压缩痕迹、文字阴影、聊天气泡宽度、头像、二维码和可推算金额的合计项。只发送导出的文件。原文件和导入前的系统剪贴板可能仍有敏感信息。

## 数据与离线使用

- 单文件版可断网打开，不加载外部脚本、字体或统计服务。网页不上传图片，也不把图片或编辑记录写入本地存储。关闭图片会清空当前编辑记录。
- 在线版首次访问需要加载静态文件。支持 Service Worker 的浏览器在缓存安装完成后可以离线重开。缓存仅含页面、安装清单和两个图标。清除站点数据或浏览器回收缓存后需重新联网加载。
- 浏览器扩展、操作系统剪贴板同步、下载目录同步和用户主动选择的分享目标由设备控制。敏感材料建议使用可信的本地副本和受控设备。
- 浏览器的「截取窗口」会出现[屏幕共享授权](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)提示。优先只选所需的单个标签页或窗口。「粘贴截图」会按需申请读取剪贴板，拒绝后仍可通过快捷键粘贴。
- 隐格未改动微信内置编辑器。通过剪贴板或[系统分享面板](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share)交接已校验的 PNG。可用目标由系统和已安装的应用决定。分享到微信前请再确认图片和收件人。

## 发布到 GitHub Pages

1. 在 GitHub 创建仓库，解压发布包，将解压后的文件和目录上传到仓库根目录。确认仓库首页直接能看到 `index.html`。
2. 打开 **Settings → Pages**，在 **Build and deployment** 中选择 **Deploy from a branch**。
3. 选择上传文件的分支（通常为 `main`）和 **/ (root)**，点击 **Save**。部署完成后，在 Pages 设置页打开站点链接即可分享。

不需要构建命令。网页使用相对路径，可部署在项目子目录。最小在线安装版包含 `index.html`、`sw.js`、`manifest.webmanifest`、`icon-192.png` 和 `icon-512.png`。更新页面或图标时同步修改 `sw.js` 中的缓存版本号，让已安装的副本获取新文件。

参考 [GitHub Pages 发布设置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) 和 [MDN 的浏览器安装说明](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)。

## 开发测试（可选）

使用 Node.js 22.4 或更新版本。在项目目录运行以下命令即可执行 [浏览器测试](../tests/smoke.cjs)。正常使用和发布无需这一步。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node --test tests/smoke.cjs
node --test tests/extension.cjs
```

修改 `index.html` 后执行 `node scripts/build-extension.mjs`，同步生成扩展的 HTML、外部脚本和图标。扩展测试依赖支持 Extensions.triggerAction 的新版 Playwright Chromium，使用独立临时配置和本机示例页。

测试涵盖敏感像素替换、随机重绘、重叠区域、错误拦截、触摸操作、离线重开、裁剪与撤销、剪贴板交接、单帧截图和系统分享。剪贴板、窗口视频源、文件关联和分享调用使用模拟数据，固定随机数仅用于隔离的对照测试。

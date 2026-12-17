# 桌面版构建与验证

[回到项目首页](../README.md)

两个程序使用同一套 [C 语言编辑器](editor.h)。坐标以截图原始像素计，右边和下边不包含在矩形内。手动触发时只冻结鼠标所在屏幕。第一次框选生成独立的裁剪位图，后续框选在位图内覆盖像素。每侧默认外扩约 4 个逻辑像素，在截图边界处截断。一次最多添加 256 个区域。撤销后重新添加区域会清除重做记录。

随机模式把系统随机字节映射到 8 个固定色值，不从原图取样。纯色模式使用不透明的深色。复制前按遮盖顺序重建期望颜色，按条带逐像素核对最后可见的遮盖范围。无选区、无打码、拖动未结束或校验失败时不会提交结果。取消和复制完成后释放截图缓冲区。操作系统、剪贴板增强工具和接收应用可能另行留存内容。

## macOS

需要 macOS 14 或更高版本，以及包含 macOS 14 或更新 SDK 的 Xcode Command Line Tools。由项目根目录运行下面的命令。

```sh
bash scripts/build-mac.sh
bash scripts/test-mac.sh
```

生成 `dist/隐格打码.app` 和 `dist/Yinge-macOS.zip`。同一应用包含 Apple 芯片和 Intel 两个架构，构建脚本仅使用本地临时签名。分发给其他用户时，可由发布者另行使用自己的 Developer ID 证书签名并公证。

[mac.m](mac.m) 使用 Carbon 系统热键、AppKit 菜单栏、[ScreenCaptureKit 单帧截图](https://developer.apple.com/documentation/screencapturekit/scscreenshotmanager) 和 NSPasteboard。快捷键只注册指定组合，不申请辅助功能权限。若系统未授权录屏，程序提供系统设置入口。不会自行尝试绕过授权。

测试需要登录图形桌面。测试程序短暂尝试注册并立即释放默认热键，使用合成事件、虚构订单和独立的测试剪贴板，不会截取真实屏幕。运行 `bash scripts/test-mac.sh docs` 会重新生成首页的四张示例图。字体、操作系统和随机色块不同，重新运行时原图差异像素数或 PNG 长度可能会变化。

## Windows

构建依赖 Python 3 和 [Zig 0.14.1](https://ziglang.org/download/)，使用 Zig 自带的 Windows 交叉编译工具链，无需在运行端安装 Zig、Python 或 Node.js。将 zig 加入 PATH 或设置环境变量 ZIG 指向可执行文件。

```sh
python3 scripts/build-windows.py
```

生成 `dist/Yinge-Windows-x64.exe` 和 `dist/Yinge-Windows-ARM64.exe`。两者均使用 Windows 图形子系统，带托盘图标，依赖系统 DLL。未做 Authenticode 发布者签名。

[windows.c](windows.c) 使用 [RegisterHotKey](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey)、[BitBlt](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-bitblt) 和 [CF_DIB](https://learn.microsoft.com/en-us/windows/win32/dataxchg/standard-clipboard-formats)。注册表当前用户下的 `Software\YingeCapture` 只用于保存快捷键偏好和首次使用提示状态。

## 共享像素测试

在有 Clang 的 Mac 或 Linux 环境运行。

```sh
clang -std=c11 -O1 -Wall -Werror -fsanitize=address,undefined tests/desktop.c -o /tmp/yinge-check
/tmp/yinge-check
```

覆盖不同缩放、边缘截断、重叠区域、整行、撤销重做、随机数来源失败、遮盖结果被改动和 Windows 自底向上位图行序。位图测试不包含 Windows 窗口管理、系统托盘或剪贴板 API。

## 实机检查建议

1. 在浏览器、全屏窗口和聊天输入框中触发快捷键，确认截图范围与鼠标所在显示器一致。
2. 用虚构信息做测试。框选后先按回车，应提示需要打码。画两处遮盖并撤销一次，再重做。按回车粘贴到空白文档，核对范围、方向、边缘和颜色。
3. 分别在多显示器、不同显示缩放比例和屏幕边缘操作。按住空格时应可隐藏工具条。Esc 不应改变剪贴板。
4. 在菜单里换一组快捷键，检查旧组合释放、新组合可用。退出后两组快捷键都应释放。
5. Windows 上另行检查任务栏重启、输入法切换和微信接收位图的兼容性。Mac 上检查首次授权、撤销授权、重新启动和全屏空间切换。

## 制作本地发布包

先准备桌面版二进制，然后执行下列命令。网页与扩展的开发说明见[浏览器版文档](../docs/browser.md)。

```sh
node scripts/build-extension.mjs
python3 scripts/package.py
```

脚本按清单选取文件，生成 `downloads/`、`dist/github/`、`dist/yinge-extension.zip` 和 `dist/yinge-github.zip`，不会联网或发布内容。

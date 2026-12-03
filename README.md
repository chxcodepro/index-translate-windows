# Index Translate 托盘代理

Windows 本地翻译代理，连接 [Index-Translate](https://github.com/bilibili/Index-Translate) 公开 API。双击启动，关闭面板后在系统托盘继续运行，电脑无需安装 Python、Node.js 或下载模型。

## 下载

- [便携版 EXE](https://github.com/chxcodepro/index-translate-windows/releases/latest/download/Index-Translate-1.2.0-x64.exe)：放到固定目录后直接运行。
- [安装版 EXE](https://github.com/chxcodepro/index-translate-windows/releases/latest/download/Index-Translate-Setup-1.2.0-x64.exe)：安装到当前用户目录。
- [全部 Releases](https://github.com/chxcodepro/index-translate-windows/releases)

支持 Windows x64。

## 连接沉浸式翻译

1. 启动程序。
2. 在沉浸式翻译中选择「自定义 AI」，填写：

   | 项目         | 值                                           |
   | ------------ | -------------------------------------------- |
   | API 接口地址 | `http://127.0.0.1:18765/v1/chat/completions` |
   | APIKEY       | `1`                                          |
   | 模型         | `Index-Translate-35B-A3B`                    |

3. 点击「测试服务」。

状态面板可复制地址、启停服务、修改端口、测试连接和打开日志。关闭面板后托盘继续工作；托盘菜单中的「退出」停止服务并释放端口。

## 开机自启

在面板或托盘菜单开启「开机自启」，程序会在当前用户登录 Windows 后静默启动。关闭该选项会移除程序自己的登录项。

便携版请先放到固定目录再开启自启。移动 EXE 后，在新位置重新设置自启，更新启动路径。

## 多渠道翻译

原有 Index-Translate 接口、图片消息、Responses、SSE 和显式生成参数继续保留。新增微软 Edge、Google、火山引擎翻译渠道，以及 DeepLX / DeepL 接口。

面板可选择默认渠道与 B站模型。客户端模型填 `auto` 时使用面板选择；填写具体 Index-Translate 模型时继续直连原 B站通道。也可用 `microsoft/mt`、`google/mt`、`volcengine/mt` 指定渠道。

### 豆包翻译

豆包渠道调用 www.doubao.com 网页版的翻译接口，需要豆包账号：在面板「豆包账号」点击「登录」，在弹出的豆包窗口完成登录后窗口自动关闭，状态变为「已登录」。登录态只保存在本程序的独立浏览器会话里，「退出登录」会清除它。

| 模型                   | 豆包翻译引擎 |
| ---------------------- | ------------ |
| `doubao/mt`            | 豆包 AI      |
| `doubao-volcengine/mt` | 火山引擎     |
| `doubao-microsoft/mt`  | 微软         |

单次请求按豆包接口上限分批（每批最多 50 段、1 万字符）。登录过期时接口返回「豆包未登录或登录已过期」，重新登录即可。豆包渠道不参与其他渠道的失败自动切换。`doubao` 不再是火山引擎渠道的别名；原先用 `doubao/mt` 调用火山引擎的客户端请改用 `volcengine/mt`。

| 接口   | 默认地址                                     |
| ------ | -------------------------------------------- |
| OpenAI | `http://127.0.0.1:18765/v1/chat/completions` |
| DeepLX | `http://127.0.0.1:18765/translate`           |
| DeepL  | `http://127.0.0.1:18765/v2/translate`        |

「翻译工作台」提供机器翻译、大模型翻译、模型选择、多渠道对比、译文复制和接口示例。DeepLX 与新增机器翻译通道支持失败自动切换、长文本分块和 HTML 处理。渠道设置保存在原配置目录的 `channels.json`，原来的端口配置和登录项沿用。

翻译原文会发送至所选上游；自动切换可能依次请求多个提供方。免费通道的可用性取决于上游服务和网络。

## 运行信息

- 默认仅监听 `127.0.0.1:18765`。更换端口后，同步修改沉浸式翻译的接口地址。
- 设置和日志位于 `%APPDATA%/IndexTranslateBridge/`。日志记录运行状态、接口路径、响应码和耗时。
- 支持模型列表、Chat Completions、Completions、Responses、图片消息和 SSE。
- 未指定生成参数时，默认关闭思考并设置温度为 0；显式传入的参数保持原值。
- 翻译内容会发送到官方公开 API，连接跟随 Windows 系统代理设置。

## 从源码构建

需要 Windows x64、Node.js 24.15 或更新版本、pnpm 和 [Vite+ CLI](https://viteplus.dev/guide/)。工程由 vibestart CLI 0.2.4 创建，采用 React SPA + Electron，使用 Vite+ 1.7.0。

```powershell
git clone https://github.com/chxcodepro/index-translate-windows.git
cd index-translate-windows
vp install
vp run typegen
vp run package:desktop
```

安装版和便携版输出到仓库上级的 `artifacts/windows/` 目录。`vp run dev` 用于开发。

- `apps/desktop`：托盘、本地代理、登录自启和 Windows 打包。
- `apps/web`：状态面板。
- `packages/electron`：主进程与面板之间的通信契约。

代理与自启状态的契约检查位于 `apps/desktop/src/main/bridge.test.ts` 和 `settings.test.ts`，豆包渠道的契约检查位于 `relay.test.ts`。

## 来源与许可

代理行为基于 [bilibili/Index-Translate 的 call_api.py](https://github.com/bilibili/Index-Translate/blob/main/inference/llm/call_api.py) 的 `--serve` 模式，用 TypeScript 实现，并增加 Windows 托盘、登录自启和状态面板。原始脚本、Apache-2.0 许可和来源版本存放在 `vendor/index-translate/`。

多渠道翻译核心来自 [firice/relay-translate](https://github.com/firice/relay-translate)，固定版本和适配说明位于 `vendor/relay-translate/source.json`，保留上游 MIT 许可。

本项目使用 [Apache-2.0](LICENSE) 许可。

## 已知事项

- 程序依赖上游公开 API 的服务可用性。
- EXE 未配置代码签名证书，首次运行可能收到 Windows 提示。

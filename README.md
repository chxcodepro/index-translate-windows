# Index Translate 托盘代理

Windows 本地翻译代理，连接 [Index-Translate](https://github.com/bilibili/Index-Translate) 公开 API。双击启动，关闭面板后在系统托盘继续运行，电脑无需安装 Python、Node.js 或下载模型。

## 下载

- [便携版 EXE](https://github.com/chxcodepro/index-translate-windows/releases/latest/download/Index-Translate-1.0.0-x64.exe)：放到固定目录后直接运行。
- [安装版 EXE](https://github.com/chxcodepro/index-translate-windows/releases/latest/download/Index-Translate-Setup-1.0.0-x64.exe)：安装到当前用户目录。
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

代理与自启状态的契约检查位于 `apps/desktop/src/main/bridge.test.ts` 和 `settings.test.ts`。

## 来源与许可

代理行为基于 [bilibili/Index-Translate 的 call_api.py](https://github.com/bilibili/Index-Translate/blob/main/inference/llm/call_api.py) 的 `--serve` 模式，用 TypeScript 实现，并增加 Windows 托盘、登录自启和状态面板。原始脚本、Apache-2.0 许可和来源版本存放在 `vendor/index-translate/`。

本项目使用 [Apache-2.0](LICENSE) 许可。

## 已知事项

- 程序依赖上游公开 API 的服务可用性。
- EXE 未配置代码签名证书，首次运行可能收到 Windows 提示。

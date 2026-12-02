# Agent Note: Windows 托盘翻译代理

Status: implemented

## Problem

沉浸式翻译直连公开 API 时遇到 HTTP 412。用户需要独立 Windows EXE、本地代理、系统托盘和可切换的登录自启，使用时无需安装 Python。

## Decision

使用 vibestart 0.2.4 的 Standard SPA + Electron 工程，Vite+ 工具链为 1.7.0。Electron 主进程持有唯一 HTTP 服务器和托盘；状态面板按需创建，关闭即销毁，代理保持运行。只监听 127.0.0.1，默认端口 18765。客户端的 Origin、Referer、Cookie 和 Authorization 不传给公开上游，使用官方 User-Agent。请求沿用 call_api.py 的关闭思考默认值，并保留显式覆盖、图片输入、普通 JSON 和 SSE。

登录自启使用 Electron 当前用户登录项 API，注册项名为 IndexTranslateBridge，参数为 --autostart。便携版本使用 electron-builder 提供的原始 EXE 路径，安装版本使用已安装路径。UI 从 launchItems 中读取名称为 IndexTranslateBridge、scope 为 user 的启动项及其 enabled 状态；写入同名自定义注册项与读取状态使用相同对象。新安装默认关闭，用户从面板或托盘启用。

构建输出到项目上级 artifacts/windows，包含 x64 安装版和便携版。主进程和 preload 打包所有 npm 运行依赖，Electron 与 Node 内置模块使用运行时提供的实现。先创建用户数据目录，再覆盖 Electron 的 userData 路径。

## Alternatives considered

- Python + PyInstaller 可直接复用脚本且包体较小。Electron 统一系统网络代理、托盘和 Windows 打包，工程由 vibestart 维护。
- 本地模型推理提供完全自托管能力；本程序处理公开 API 的客户端桥接。

## Evidence

- desktop 和 web 的 TypeScript 检查通过，主进程、preload、前端生产构建通过。
- Windows x64 上程序窗口正常显示。窗口关闭后，18765 端口的健康接口和模型列表继续响应。
- 携带扩展 Origin 和 Bearer 1 的本地翻译请求返回 HTTP 200，输出“代理已就绪。”；SSE 返回分块内容和上游 [DONE]。
- 最终便携 EXE 在用户设备运行，原生面板显示连接成功。已查看实际面板的正常、自启关闭和自启开启状态；控件与文案完整显示。
- 自启开关关闭时，本程序的 Run 项消失；重新开启时写入最终便携 EXE 路径及 --autostart，界面保持开启，无错误反馈。当前保留开启状态。
- 按用户要求，全量测试未执行。新增代理契约检查保留在 bridge.test.ts。

## Consequences

Electron 带来约 116 MiB 的分发包体，用户设备无需 Python、Node.js 或模型权重。公开 API 的网络和可用性由提供方决定；日志只记录运行状态、接口路径、响应码和耗时。EXE 未配置代码签名证书。

原始脚本和 Apache-2.0 许可保存在 vendor/index-translate。修改端口后，调用方同步修改接口地址；移动便携 EXE 后，用户重新设置登录项。实际登录后的静默启动在下一次 Windows 登录时确认。

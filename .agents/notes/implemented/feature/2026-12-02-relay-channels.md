# Agent Note: 保留 Index Translate 的 Relay 渠道接入

Status: implemented

## Problem

用户要求原 Windows 应用保留现有功能，仅接入 relay-translate 渠道，并在 chxcodepro/index-translate-windows 发布 v1.1.0。

## Decision

TranslationBridge 保留既有 Index-Translate 原始载荷转发路径、端口 18765、配置目录、安装标识和登录项。具体 Index 模型、Responses、图片消息、SSE 与显式参数继续走原处理器。新增 /translate、/v2/translate 与机器翻译模型别名走 Relay；auto 或省略模型时使用面板默认渠道，默认仍为 B站 35B-A3B。

Relay 核心固定上游版本，导出 HTTP 处理器；主程序持有唯一监听端口，注入 net.fetch 使用系统代理。channels.json 单独保存新增设置，旧 settings.json 保持其端口含义。原 Relay 网页工作台保留机器翻译、大模型、模型列表、对比、复制和接口示例。

现有 [托盘代理决定](../../implemented/feature/2026-12-02-windows-tray-bridge.md) 继续约束原转发路径。面板采用连接与设置双栏布局，开机自启在默认窗口直接可见，窄窗口保留全部控制。OpenAI / DeepLX / DeepL 地址分别可复制。VibeStart 0.2.4 工程继续使用既有 React + Electron 栈。

## Alternatives considered

- 全部 OpenAI 请求交给 Relay 可统一调度；现有直接转发支持图片、Responses 和任意显式生成参数，保留其处理路径维护已发布调用契约。
- 原始服务子进程易于包装；内置处理器复用现有监听端口、Chromium 网络代理和干净停机。

## Evidence

- bridge.test.ts 的 4 项针对性检查通过，覆盖图片载荷、SSE、显式生成参数、Responses 和机器翻译分派；desktop/web 类型检查及修改文件 lint 通过。
- 最终 Windows x64 便携 EXE 中四个渠道均返回 HTTP 200，实际提供方与请求渠道相同，两个原文段落均保留。DeepL 批量接口返回两条译文，原 Index 模型 SSE 返回完整 [DONE]。
- 已检查最终面板的明暗渲染、协议地址复制、渠道和模型设置、端口修改、连接测试、启停和转入后台。后台健康接口继续响应；开机自启读取保持启用，登录项写入逻辑沿用原实现。
- 默认双栏无溢出，560px 窄窗口保留全部操作；工作台保留三种模式和动态模型列表，机器翻译对比显示各自结果。页面无运行错误。
- 验收使用独立 user-data-dir 和端口 18768，原 18765 实例持续提供服务。按用户范围运行针对性检查，保留全量测试范围限制。

## Consequences

新增翻译核心使用上游 MIT 许可，程序包含固定来源与许可文件；Electron 分发方式、安装身份和已有设置保持一致。免费上游的响应受服务与网络影响，原文会发送至所选提供方。EXE 沿用现有未签名发布方式。

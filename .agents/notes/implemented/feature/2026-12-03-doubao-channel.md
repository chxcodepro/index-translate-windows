# Agent Note: 接入豆包原生翻译渠道

Status: implemented

## Problem

用户要求把 chxcodepro/doubao-peiduwa 的翻译渠道接入 Index Translate。该渠道调用 www.doubao.com 的 `POST /samantha/plugin/stream_article_translate`，凭豆包登录 Cookie 鉴权，按 `translate_service` 选择豆包 AI（"1"）、火山引擎（"0"）和微软（"3"）三种引擎。

## Decision

Relay 引擎新增一个 `doubao` 机器翻译渠道，使用豆包 AI 引擎（`translate_service` "1"），沿用 Relay 的模型前缀、工作台、DeepL/DeepLX/OpenAI 路由和分块。接口的 "0" 与 "3" 引擎对同一句英文返回的译文与已有 `volcengine`、`microsoft` 渠道逐字相同，只多了登录要求，因此不另设渠道。请求体保持源项目实测契约：`scene` 为数字 2，`translate_service` 为字符串，`frontend_source` 为 1；每批不超过 50 段、1 万字符，译文按 `items[].index` 回填；HTTP 200 的 JSON 错误体、`event:err` 帧和缺少译文的流都作为错误返回。

登录态唯一保存在 Electron 持久分区 `persist:doubao` 的 Cookie 库。面板「登录」打开该分区的豆包窗口，登录 Cookie 写入后探测 `user_settings/get`，返回 code 0 即自动关闭窗口；「退出登录」清空该分区。主进程把绑定该分区的 `session.fetch` 注入 Relay，豆包渠道以 `credentials: "include"` 发送，由 Chromium 携带并刷新 httpOnly Cookie。窗口与请求使用与 Electron 内核版本一致的 Chrome User-Agent。

豆包渠道不加入回退顺序：未登录用户的其他渠道失败时不会额外请求豆包。火山引擎渠道去掉上游自带的 `doubao` 别名，使该名称指向真正的豆包渠道。

1.2.0 曾按源项目提供 `doubao-volcengine`、`doubao-microsoft`，1.2.1 移除。channels.json 校验失败时（包括保存了这两个值的设置），程序与端口设置一样记录日志并使用默认渠道设置启动。

## Alternatives considered

- 手动粘贴 Cookie 串并写入配置文件：要在文件和会话中各存一份登录态，且无法跟随服务端刷新 Cookie；桌面程序可直接承载登录窗口。
- 三个渠道与源项目三个服务一一对应（1.2.0 的做法）：其中两个与已有渠道重复，还额外要求登录。

## Evidence

- `relay.test.ts` 经 TranslationBridge 和真实 Relay 引擎验证请求契约、50 段/1 万字符分批、乱序回填、CRLF 帧与繁体目标，以及未登录 JSON、`event:err`、中断流三种失败。未登录响应体取自 2026-12-03 对线上接口的实测。`settings.test.ts` 覆盖 1.2.0 保存的已移除渠道。新测试在旧实现上先失败后通过。
- 独立 user-data-dir 和端口 18769 的 Electron 实例中，面板显示「未登录」；豆包模型出现在 /v1/models 与工作台元数据；DeepL 与 OpenAI 接口经真实豆包端点返回登录提示；登录窗口以 Chrome UA 打开 doubao.com/chat/。明暗主题与 560px 窄窗口无溢出，原 18765 实例持续运行。
- 用户在验收实例登录真实账号后，日志记录登录 Cookie 写入即判定为已登录。1.2.0 的三种引擎经 DeepL、DeepLX（`?channel=`）和 OpenAI `auto` 均返回正确中文译文，并识别源语言；繁体中文、日文目标和三段 DeepL 批量正常。17,740 字符、60 段的长文 6.1 秒返回，段落数量与顺序完整，无残留英文。「退出登录」后状态为未登录，同一请求返回登录提示。
- 同一句英文经豆包接口的火山引擎、微软引擎与本程序 `volcengine/mt`、`microsoft/mt` 的译文逐字相同。

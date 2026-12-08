# 第三方来源

本项目使用 AGPL-3.0 许可证。完整文本见 LICENSE。

## Pure Live

- 原项目：https://github.com/liuchuancong/pure_live
- 作者：liuchuancong 及 Pure Live 项目贡献者。
- 原始许可：GNU Affero General Public License v3.0。
- `signature.mjs` 的 RC4、自定义 Base64 和 X-Bogus 生成逻辑移植自：
  https://github.com/liuchuancong/pure_live/blob/master/lib/shared/platforms/douyin/douyin_xbogus.dart
- `douyin.mjs` 中的直播 WebSocket 参数及签名摘要字段顺序参考：
  https://github.com/liuchuancong/pure_live/blob/master/lib/shared/platforms/douyin/douyin_danmaku.dart
- 修改说明：由 Dart 移植为 Node.js JavaScript，使用 Node crypto 生成随机数与摘要；重写本机网页服务、校验流程、界面和最小消息解码器。

## 协议字段参考

- https://github.com/wwengg/douyin/blob/master/proto/message.proto
- https://developer.open-douyin.com/docs/resource/zh-CN/live-interactive-tools/development/tutorial/app-interaction-guide

本项目不包含官方 SDK 或抖音平台私钥，不隶属于抖音。

## ws

- 来源：https://github.com/websockets/ws
- 许可：MIT。
- 通过 npm 安装；其原始许可随依赖包提供。

## 0.4 浏览器组件

Chromium 由用户通过 Termux 软件源安装，不包含在本压缩包内。本项目的管道通信与 DOM 读取实现为本项目代码。运行/平台依据：
- https://developer.chrome.com/docs/chromium/headless
- https://chromedevtools.github.io/devtools-protocol/
- https://github.com/termux/termux-packages/blob/master/x11-packages/chromium/build.sh

## 0.5 分享组件

cloudflared 由用户通过 Termux 软件源安装，不包含在本压缩包中，许可 Apache-2.0。
- https://github.com/cloudflare/cloudflared
- https://github.com/termux/termux-packages/blob/master/packages/cloudflared/build.sh
- https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/

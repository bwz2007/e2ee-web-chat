# 匿名 E2EE 聊天室 - 发行版说明

这是一个轻量级、端到端加密（E2EE）的网页聊天室，支持匿名进入、房间机制、私聊、文件传输及音视频通话。

## 文件说明

- `chat-linux-arm64`: Linux 二进制文件（适用于 ARM64 架构，如树莓派、Debian ARM 等）。
- `chat-win-x64.exe`: Windows 可执行文件。
- `worker.js`: Cloudflare Worker 部署脚本（单文件混淆版）。

## 🚀 快速开始 (自托管版)

1. **运行**:
   - Windows: 直接双击 `chat-win-x64.exe`。
   - Linux: 执行 `chmod +x chat-linux-arm64 && ./chat-linux-arm64`。
2. **访问**: 浏览器打开 `http://localhost:8080`。
3. **环境变量**:
   - `PORT`: 修改端口（默认 8080）。
   - 示例: `PORT=3000 ./chat-linux-arm64`

**注意**: 浏览器出于安全考虑，仅在 `localhost` 或 `HTTPS` 环境下允许使用加密 API。公网 IP 访问建议配合 Nginx 反代启用 HTTPS。

## ☁️ 部署到 Cloudflare Worker

1. 在 Cloudflare 控制台新建一个 Worker。
2. 将 `worker.js` 的代码全部粘贴进去。
3. **重要配置**:
   - 进入 Worker 设置 -> 变量 -> Durable Objects。
   - 添加绑定：
     - **变量名称**: `ROOMS`
     - **类名称**: `ChatRoom`
4. 保存并部署。

## 🔒 安全性说明

- **端到端加密**: 所有消息在发出前由浏览器加密，服务器仅转发密文。
- **无需信任**: 即使服务器环境被监控，由于没有房间密码，任何人都无法解密消息。
- **无痕**: 服务端不落盘、不存库。刷新页面即刻销毁本地聊天记录。

## 致谢与参考

本项目受以下开源项目的启发并参考了其优秀实现：
- [Chitchatter](https://github.com/jeremyckahn/chitchatter)
- [NodeCrypt](https://github.com/shuaiplus/NodeCrypt)
- [WorkerChat](https://github.com/gxxk-dev/workerchat-with-E2EE)
- [Anonymous Intranet Chatroom](https://github.com/CJJ-amateur-programmer/Anonymous-Intranet-Chatroom)

## 技术栈

- 前端: 原生 JS + Web Crypto API + WebRTC
- 后端: Node.js (ws) / Cloudflare Workers (Durable Objects)

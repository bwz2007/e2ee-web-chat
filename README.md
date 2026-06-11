# 匿名 E2EE 聊天室

一个同时支持 **Linux/Windows 自托管服务器** 和 **Cloudflare Workers + Durable Objects** 部署的匿名端到端加密网页聊天室。

## 已实现功能

- 匿名进入：无需注册，随机/自定义昵称
- 房间机制：房间名 + 房间密码
- 实时群聊：WebSocket 转发密文
- 在线成员列表：加入/离开提示、在线人数
- 私聊 DM：点击成员后发送一对一加密消息
- 端到端加密：
  - 群聊：PBKDF2 从房间密码派生 AES-GCM 密钥
  - 私聊：ECDH P-256 派生 AES-GCM 密钥
  - 服务端只转发密文
- 不保存聊天记录：服务端无数据库、不落盘；刷新后历史消失
- 文件/图片传输：20MB 内小文件，浏览器端 AES-GCM 加密后中继
- 移动端适配：响应式布局、底部输入栏、移动端侧栏
- 深色/浅色主题：跟随系统，可手动切换并保存
- 语音/视频通话：WebRTC，一对一和房间内多人呼叫，WebSocket 信令

## Cloudflare Workers 版本说明

Cloudflare Workers 支持本项目选择的核心功能：房间、WebSocket、E2EE 密文中继、文件密文中继、WebRTC 信令。  
但有平台限制：

- WebRTC 音视频媒体流不是经过 Worker 传输，只通过 Worker 做信令；浏览器之间直连。
- 复杂网络环境下如果 STUN 无法打洞，需要你自行配置 TURN 服务；Cloudflare Worker 本身不能充当 TURN 服务器。
- 文件通过 WebSocket 中继，受 Cloudflare 请求/连接/消息大小限制影响；建议小文件。

## Linux / Windows 自托管运行

要求：Node.js 20+

```bash
npm install
npm start
```

默认监听：

```text
http://服务器IP:8080
```

指定端口：

```bash
PORT=3000 npm start
# 或
node server/server.js --port=3000
```

Windows PowerShell：

```powershell
$env:PORT=3000; npm start
```

## Cloudflare Workers 本地运行

```bash
npm install
npm run worker:dev
```

## Cloudflare Workers 部署

先登录：

```bash
npx wrangler login
```

部署：

```bash
npm run worker:deploy
```

## 使用方式

1. 打开网页
2. 输入房间名
3. 输入房间密码
4. 输入昵称或留空
5. 点击进入聊天室
6. 群聊直接发送消息
7. 点击在线成员可以切换私聊对象或发起语音/视频
8. 点击附件按钮可发送加密文件/图片

## 安全注意

- 服务端不保存历史记录，但浏览器页面中当前会话消息仍在内存里。
- 房间密码强度决定群聊加密强度，请使用足够长的密码。
- 当前实现没有账号体系，也没有管理员审核机制。
- WebRTC 的连接成功率取决于网络环境；生产环境建议配置自己的 TURN 服务。
- 本项目避免自创底层密码算法，使用浏览器 Web Crypto API。

## 致谢

本项目在开发过程中参考了以下优秀开源项目的思路和部分实现，特此致谢：

- [Chitchatter](https://github.com/jeremyckahn/chitchatter): 提供了纯客户端 P2P 聊天与 WebRTC 结合的灵感。
- [NodeCrypt](https://github.com/shuaiplus/NodeCrypt): 提供了 Cloudflare Workers + Durable Objects 架构及多层加密设计的参考。
- [WorkerChat with E2EE](https://github.com/gxxk-dev/workerchat-with-E2EE): 提供了极简 E2EE 聊天室的实现思路。
- [Anonymous Intranet Chatroom](https://github.com/CJJ-amateur-programmer/Anonymous-Intranet-Chatroom): 提供了内网优化与文件传输的功能参考。

## 项目结构

```text
server/room-manager.js   共享房间/消息转发逻辑
server/server.js         Linux/Windows Node.js 服务器
worker/worker.js         Cloudflare Worker + Durable Object 服务器
public/index.html        前端页面
public/style.css         样式
public/app.js            前端加密、聊天、文件、WebRTC 逻辑
tests/                   Node.js 测试
wrangler.toml            Cloudflare Workers 配置
```

## 测试

```bash
npm test
```

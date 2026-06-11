import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import mime from 'mime-types';
import { RoomManager } from './room-manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '../public');
const port = Number(process.env.PORT || process.argv.find(a => a.startsWith('--port='))?.split('=')[1] || 8080);
const manager = new RoomManager();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    
    let data, contentType;
    
    // 优先从内置文件（pkg 兼容）读取
    const staticFiles = {
      '/index.html': path.join(publicDir, 'index.html'),
      '/style.css': path.join(publicDir, 'style.css'),
      '/app.js': path.join(publicDir, 'app.js')
    };

    if (staticFiles[pathname]) {
      data = await fs.readFile(staticFiles[pathname]);
      contentType = mime.lookup(pathname);
    } else {
      const filePath = path.normalize(path.join(publicDir, pathname));
      if (!filePath.startsWith(publicDir)) throw new Error('bad path');
      data = await fs.readFile(filePath);
      contentType = mime.lookup(filePath);
    }

    res.writeHead(200, { 'content-type': contentType || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: Number(process.env.MAX_WS_PAYLOAD || 25 * 1024 * 1024) });
wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const room = url.searchParams.get('room') || 'default';
  const nickname = url.searchParams.get('nickname') || '';
  const publicKey = url.searchParams.get('publicKey') || '';
  const fingerprint = url.searchParams.get('fingerprint') || '';
  const peer = manager.join(room, ws, { nickname, publicKey, fingerprint });
  ws.on('message', data => {
    try { manager.handle(peer.id, JSON.parse(data.toString())); } catch {}
  });
  ws.on('close', () => manager.leave(peer.id));
  ws.on('error', () => manager.leave(peer.id));
});

server.listen(port, '0.0.0.0', () => {
  console.log(`E2EE chat server running: http://0.0.0.0:${port}`);
});

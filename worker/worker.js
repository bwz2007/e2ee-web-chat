const RELAY_TYPES = new Set(['chat','dm','file','webrtc-offer','webrtc-answer','webrtc-ice','call-invite','call-accept','call-reject','call-end','profile']);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      const room = url.searchParams.get('room') || 'default';
      const id = env.ROOMS.idFromName(room);
      return env.ROOMS.get(id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};

export class ChatRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sessions = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.handleSession(server, url);
    return new Response(null, { status: 101, webSocket: client });
  }

  handleSession(ws, url) {
    ws.accept();
    const peer = {
      id: crypto.randomUUID(),
      ws,
      nickname: sanitize(url.searchParams.get('nickname')) || `匿名-${Math.random().toString(36).slice(2,6)}`,
      publicKey: url.searchParams.get('publicKey') || '',
      fingerprint: url.searchParams.get('fingerprint') || '',
      joinedAt: Date.now()
    };
    this.sessions.set(peer.id, peer);
    this.safeSend(peer, { type: 'welcome', peerId: peer.id, peers: this.publicPeers() });
    this.broadcast({ type: 'peer-joined', peer: this.publicPeer(peer) }, peer.id);
    this.broadcastPresence();

    ws.addEventListener('message', event => {
      try { this.handleMessage(peer, JSON.parse(event.data)); } catch {}
    });
    ws.addEventListener('close', () => this.leave(peer.id));
    ws.addEventListener('error', () => this.leave(peer.id));
  }

  handleMessage(peer, msg) {
    if (!msg || typeof msg !== 'object' || !RELAY_TYPES.has(msg.type)) return;
    if (msg.type === 'profile') {
      peer.nickname = sanitize(msg.nickname) || peer.nickname;
      peer.publicKey = msg.publicKey || peer.publicKey;
      peer.fingerprint = msg.fingerprint || peer.fingerprint;
      this.broadcastPresence();
      return;
    }
    const payload = { ...msg, from: peer.id, nickname: peer.nickname, sentAt: Date.now() };
    if (msg.to) this.sendTo(msg.to, payload);
    else this.broadcast(payload, peer.id);
  }

  leave(peerId) {
    if (!this.sessions.has(peerId)) return;
    this.sessions.delete(peerId);
    this.broadcast({ type: 'peer-left', peerId });
    this.broadcastPresence();
  }

  sendTo(to, payload) {
    const peer = this.sessions.get(to);
    if (peer) this.safeSend(peer, payload);
  }

  broadcast(payload, except = null) {
    for (const peer of this.sessions.values()) if (peer.id !== except) this.safeSend(peer, payload);
  }

  broadcastPresence() { this.broadcast({ type: 'presence', peers: this.publicPeers() }); }
  publicPeers() { return [...this.sessions.values()].map(p => this.publicPeer(p)); }
  publicPeer(p) { return { id: p.id, nickname: p.nickname, publicKey: p.publicKey, fingerprint: p.fingerprint, joinedAt: p.joinedAt }; }
  safeSend(peer, payload) { try { peer.ws.send(JSON.stringify(payload)); } catch {} }
}

function sanitize(value) { return String(value || '').trim().slice(0,64).replace(/[<>]/g, ''); }

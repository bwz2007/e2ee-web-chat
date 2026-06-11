import { randomUUID } from 'node:crypto';

const RELAY_TYPES = new Set([
  'chat', 'dm', 'file',
  'webrtc-offer', 'webrtc-answer', 'webrtc-ice', 'call-invite', 'call-accept', 'call-reject', 'call-end'
]);

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.peerIndex = new Map();
  }

  getRoom(roomId) {
    if (!this.rooms.has(roomId)) this.rooms.set(roomId, { id: roomId, peers: new Map() });
    return this.rooms.get(roomId);
  }

  join(roomId, socket, profile = {}) {
    const room = this.getRoom(roomId);
    const peer = {
      id: randomUUID(),
      roomId,
      socket,
      nickname: sanitize(profile.nickname) || `匿名-${Math.random().toString(36).slice(2, 6)}`,
      publicKey: profile.publicKey || '',
      fingerprint: profile.fingerprint || '',
      joinedAt: Date.now()
    };
    room.peers.set(peer.id, peer);
    this.peerIndex.set(peer.id, peer);
    this.safeSend(peer, { type: 'welcome', peerId: peer.id, roomId, peers: this.publicPeers(room) });
    this.broadcast(roomId, { type: 'peer-joined', peer: this.publicPeer(peer) }, peer.id);
    this.broadcastPresence(roomId);
    return peer;
  }

  leave(peerId) {
    const peer = this.peerIndex.get(peerId);
    if (!peer) return;
    const room = this.getRoom(peer.roomId);
    room.peers.delete(peerId);
    this.peerIndex.delete(peerId);
    this.broadcast(peer.roomId, { type: 'peer-left', peerId }, peerId);
    this.broadcastPresence(peer.roomId);
    if (room.peers.size === 0) this.rooms.delete(peer.roomId);
  }

  handle(peerId, msg) {
    const peer = this.peerIndex.get(peerId);
    if (!peer || !msg || typeof msg !== 'object') return;
    if (msg.type === 'profile') {
      peer.nickname = sanitize(msg.nickname) || peer.nickname;
      peer.publicKey = msg.publicKey || peer.publicKey;
      peer.fingerprint = msg.fingerprint || peer.fingerprint;
      this.broadcastPresence(peer.roomId);
      return;
    }
    if (!RELAY_TYPES.has(msg.type)) return;
    const payload = { ...msg, from: peer.id, nickname: peer.nickname, sentAt: Date.now() };
    if (msg.to) this.sendTo(peer.roomId, msg.to, payload);
    else this.broadcast(peer.roomId, payload, peer.id);
  }

  sendTo(roomId, toPeerId, payload) {
    const room = this.getRoom(roomId);
    const target = room.peers.get(toPeerId);
    if (target) this.safeSend(target, payload);
  }

  broadcast(roomId, payload, exceptPeerId = null) {
    const room = this.getRoom(roomId);
    for (const peer of room.peers.values()) {
      if (peer.id !== exceptPeerId) this.safeSend(peer, payload);
    }
  }

  broadcastPresence(roomId) {
    const room = this.getRoom(roomId);
    this.broadcast(roomId, { type: 'presence', peers: this.publicPeers(room) });
  }

  publicPeers(room) { return [...room.peers.values()].map(p => this.publicPeer(p)); }
  publicPeer(peer) { return { id: peer.id, nickname: peer.nickname, publicKey: peer.publicKey, fingerprint: peer.fingerprint, joinedAt: peer.joinedAt }; }

  safeSend(peer, payload) {
    const data = JSON.stringify(payload);
    try {
      if (peer.socket.readyState === undefined || peer.socket.readyState === 1 || peer.socket.readyState === 0) peer.socket.send(data);
    } catch {}
  }
}

function sanitize(value) {
  return String(value || '').trim().slice(0, 64).replace(/[<>]/g, '');
}

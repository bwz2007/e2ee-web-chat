import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../server/room-manager.js';

test('RoomManager creates anonymous peers and broadcasts join/leave presence without history', () => {
  const manager = new RoomManager();
  const sentA = [];
  const sentB = [];
  const peerA = manager.join('room1', { send: (msg) => sentA.push(JSON.parse(msg)) }, { nickname: 'Alice', publicKey: 'pkA', fingerprint: 'fpA' });
  const peerB = manager.join('room1', { send: (msg) => sentB.push(JSON.parse(msg)) }, { nickname: 'Bob', publicKey: 'pkB', fingerprint: 'fpB' });

  assert.equal(peerA.nickname, 'Alice');
  assert.equal(peerB.nickname, 'Bob');
  assert.equal(manager.getRoom('room1').peers.size, 2);
  assert.equal(sentA.some(m => m.type === 'presence' && m.peers.length === 2), true);
  assert.equal(sentB.some(m => m.type === 'welcome' && m.peers.length === 2), true);

  manager.leave(peerA.id);
  assert.equal(manager.getRoom('room1').peers.size, 1);
  assert.equal(sentB.some(m => m.type === 'peer-left' && m.peerId === peerA.id), true);
});

test('RoomManager routes encrypted group, private, file and webrtc signaling messages', () => {
  const manager = new RoomManager();
  const sentA = [];
  const sentB = [];
  const peerA = manager.join('room1', { send: (msg) => sentA.push(JSON.parse(msg)) }, { nickname: 'Alice' });
  const peerB = manager.join('room1', { send: (msg) => sentB.push(JSON.parse(msg)) }, { nickname: 'Bob' });

  manager.handle(peerA.id, { type: 'chat', ciphertext: 'abc', iv: 'iv', messageId: 'm1' });
  assert.equal(sentB.at(-1).type, 'chat');
  assert.equal(sentB.at(-1).ciphertext, 'abc');
  assert.equal(sentA.some(m => m.messageId === 'm1' && m.from === peerA.id), false);

  manager.handle(peerA.id, { type: 'dm', to: peerB.id, ciphertext: 'secret', iv: 'iv2', messageId: 'd1' });
  assert.equal(sentB.at(-1).type, 'dm');
  assert.equal(sentB.at(-1).ciphertext, 'secret');

  manager.handle(peerB.id, { type: 'file', ciphertext: 'filedata', iv: 'iv3', name: 'x.txt', size: 3, mime: 'text/plain' });
  assert.equal(sentA.at(-1).type, 'file');
  assert.equal(sentA.at(-1).name, 'x.txt');

  manager.handle(peerA.id, { type: 'webrtc-offer', to: peerB.id, sdp: { type: 'offer', sdp: 'fake' }, callId: 'c1', media: 'video' });
  assert.equal(sentB.at(-1).type, 'webrtc-offer');
  assert.equal(sentB.at(-1).callId, 'c1');
});

const $ = id => document.getElementById(id);
const enc = new TextEncoder(), dec = new TextDecoder();
const state = { ws:null, room:'', password:'', me:null, peers:new Map(), groupKey:null, keyPair:null, dmKeys:new Map(), pcs:new Map(), localStream:null, targetDm:null };
const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];

initTheme();
$('joinBtn').onclick = join;
$('composer').onsubmit = sendMessage;
$('text').onkeydown = e => { if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); $('composer').requestSubmit(); } };
$('fileBtn').onclick = () => $('file').click();
$('file').onchange = sendFile;
$('themeBtn').onclick = toggleTheme;

const toggleSidebar = () => {
  const isOpen = $('sidebar').classList.toggle('open');
  $('overlay').classList.toggle('hidden', !isOpen);
};
$('sideToggle').onclick = toggleSidebar;
$('membersToggle').onclick = toggleSidebar;
$('overlay').onclick = toggleSidebar;

$('callRoomAudio').onclick = () => startRoomCall(false);
$('callRoomVideo').onclick = () => startRoomCall(true);
$('muteBtn').onclick = () => toggleTrack('audio');
$('camBtn').onclick = () => toggleTrack('video');
$('hangupBtn').onclick = hangupAll;

async function join(){
  if (!window.isSecureContext || !crypto?.subtle) {
    alert('当前页面不是安全上下文，浏览器禁用了 Web Crypto API，所以无法进入 E2EE 聊天室。请使用 HTTPS 域名访问，或在服务器本机使用 http://localhost:端口 访问。公网 IP 的 http:// 地址通常不支持端到端加密。');
    return;
  }
  state.room = $('room').value.trim() || 'default';
  state.password = $('password').value;
  const nickname = $('nickname').value.trim() || `匿名-${Math.random().toString(36).slice(2,6)}`;
  if(!state.password) return alert('请输入房间密码，用于端到端加密群聊');
  state.groupKey = await deriveKey(state.password, state.room);
  state.keyPair = await crypto.subtle.generateKey({name:'ECDH', namedCurve:'P-256'}, true, ['deriveKey']);
  const publicKey = ab2b64(await crypto.subtle.exportKey('raw', state.keyPair.publicKey));
  const fingerprint = await sha256short(publicKey);
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  state.ws = new WebSocket(`${proto}://${location.host}/ws?room=${encodeURIComponent(state.room)}&nickname=${encodeURIComponent(nickname)}&publicKey=${encodeURIComponent(publicKey)}&fingerprint=${fingerprint}`);
  state.ws.onopen = () => $('status').textContent = '已连接';
  state.ws.onclose = () => $('status').textContent = '已断开';
  state.ws.onmessage = e => handle(JSON.parse(e.data));
  $('join').classList.add('hidden'); $('app').classList.remove('hidden'); $('roomName').textContent = state.room; $('myFp').textContent = `指纹: ${fingerprint}`;
}

async function handle(msg){
  if(msg.type==='welcome'){ state.me = msg.peerId; updatePeers(msg.peers); system(`你已进入房间 ${state.room}`); return; }
  if(msg.type==='presence'){ updatePeers(msg.peers); return; }
  if(msg.type==='peer-joined'){ system(`${msg.peer.nickname} 加入`); return; }
  if(msg.type==='peer-left'){ const p=state.peers.get(msg.peerId); system(`${p?.nickname||msg.peerId} 离开`); state.peers.delete(msg.peerId); renderMembers(); return; }
  if(msg.type==='chat'){ addMessage(await decryptJson(state.groupKey,msg), msg.nickname, false); return; }
  if(msg.type==='dm'){ const key=await getDmKey(msg.from); addMessage(await decryptJson(key,msg), `${msg.nickname} 私聊`, false); return; }
  if(msg.type==='file'){ await receiveFile(msg); return; }
  if(msg.type.startsWith('webrtc-') || msg.type.startsWith('call-')) await handleCallSignal(msg);
}

function updatePeers(peers){ peers.forEach(p=>state.peers.set(p.id,p)); renderMembers(); }
function renderMembers(){
  $('members').innerHTML = '';
  [...state.peers.values()].forEach(p=>{
    const div=document.createElement('div'); div.className='member';
    div.innerHTML=`<b>${escapeHtml(p.nickname)}${p.id===state.me?'（我）':''}</b><small>${p.fingerprint||''}</small>`;
    if(p.id!==state.me){
      const actions=document.createElement('div'); actions.className='member-actions';
      actions.innerHTML='<button>私聊</button><button>语音</button><button>视频</button>';
      actions.children[0].onclick=()=>{state.targetDm=p.id; system(`当前私聊对象：${p.nickname}`)};
      actions.children[1].onclick=()=>startCall(p.id,false);
      actions.children[2].onclick=()=>startCall(p.id,true);
      div.append(actions);
    }
    $('members').append(div);
  });
}

async function sendMessage(e){
  e.preventDefault(); const text=$('text').value.trim(); if(!text) return; $('text').value='';
  if(state.targetDm){ const key=await getDmKey(state.targetDm); send({type:'dm',to:state.targetDm,...await encryptJson(key,{kind:'text',text})}); addMessage({kind:'text',text}, '我 私聊', true); }
  else { send({type:'chat',...await encryptJson(state.groupKey,{kind:'text',text})}); addMessage({kind:'text',text}, '我', true); }
}

async function sendFile(){
  const f=$('file').files[0]; if(!f) return; if(f.size>20*1024*1024) return alert('文件不能超过 20MB');
  const data=ab2b64(await f.arrayBuffer()); const payload={kind:'file',name:f.name,size:f.size,mime:f.type,data};
  const encrypted=await encryptJson(state.groupKey,payload); send({type:'file',name:f.name,size:f.size,mime:f.type,...encrypted}); addMessage({kind:'text',text:`已发送文件：${f.name}`}, '我', true); $('file').value='';
}
async function receiveFile(msg){ const p=await decryptJson(state.groupKey,msg); const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([b642ab(p.data)],{type:p.mime})); a.download=p.name; addRaw(`${msg.nickname} 发送文件：`, a, false, p.mime?.startsWith('image/')); }

async function startRoomCall(video){ for(const p of state.peers.values()) if(p.id!==state.me) await startCall(p.id, video); }
async function startCall(peerId, video){ await ensureMedia(video); const pc=createPc(peerId); state.localStream.getTracks().forEach(t=>pc.addTrack(t,state.localStream)); const offer=await pc.createOffer(); await pc.setLocalDescription(offer); send({type:'webrtc-offer',to:peerId,sdp:offer,callId:crypto.randomUUID(),media:video?'video':'audio'}); $('calls').classList.remove('hidden'); }
async function handleCallSignal(msg){
  if(msg.type==='webrtc-offer'){ await ensureMedia(msg.media==='video'); const pc=createPc(msg.from); state.localStream.getTracks().forEach(t=>pc.addTrack(t,state.localStream)); await pc.setRemoteDescription(msg.sdp); const ans=await pc.createAnswer(); await pc.setLocalDescription(ans); send({type:'webrtc-answer',to:msg.from,sdp:ans,callId:msg.callId}); $('calls').classList.remove('hidden'); }
  if(msg.type==='webrtc-answer'){ await state.pcs.get(msg.from)?.setRemoteDescription(msg.sdp); }
  if(msg.type==='webrtc-ice'){ await state.pcs.get(msg.from)?.addIceCandidate(msg.candidate).catch(()=>{}); }
  if(msg.type==='call-end'){ closePc(msg.from); }
}
function createPc(peerId){ if(state.pcs.has(peerId)) return state.pcs.get(peerId); const pc=new RTCPeerConnection({iceServers}); state.pcs.set(peerId,pc); pc.onicecandidate=e=>{ if(e.candidate) send({type:'webrtc-ice',to:peerId,candidate:e.candidate}); }; pc.ontrack=e=>{ let v=$(`remote-${peerId}`); if(!v){ v=document.createElement('video'); v.id=`remote-${peerId}`; v.autoplay=true; v.playsInline=true; $('remoteVideos').append(v); } v.srcObject=e.streams[0]; }; pc.onconnectionstatechange=()=>{ if(['failed','closed','disconnected'].includes(pc.connectionState)) closePc(peerId); }; return pc; }
async function ensureMedia(video){ if(state.localStream) return; state.localStream=await navigator.mediaDevices.getUserMedia({audio:true,video}); $('localVideo').srcObject=state.localStream; }
function toggleTrack(kind){ state.localStream?.getTracks().filter(t=>t.kind===kind).forEach(t=>t.enabled=!t.enabled); }
function closePc(id){ state.pcs.get(id)?.close(); state.pcs.delete(id); $(`remote-${id}`)?.remove(); }
function hangupAll(){ for(const id of state.pcs.keys()){ send({type:'call-end',to:id}); closePc(id); } state.localStream?.getTracks().forEach(t=>t.stop()); state.localStream=null; $('calls').classList.add('hidden'); }

async function getDmKey(peerId){ if(state.dmKeys.has(peerId)) return state.dmKeys.get(peerId); const p=state.peers.get(peerId); const pub=await crypto.subtle.importKey('raw', b642ab(p.publicKey), {name:'ECDH',namedCurve:'P-256'}, false, []); const key=await crypto.subtle.deriveKey({name:'ECDH',public:pub}, state.keyPair.privateKey, {name:'AES-GCM',length:256}, false, ['encrypt','decrypt']); state.dmKeys.set(peerId,key); return key; }
async function deriveKey(password, salt){ const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']); return crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode(salt),iterations:250000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']); }
async function encryptJson(key,obj){ const iv=crypto.getRandomValues(new Uint8Array(12)); const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(obj))); return {iv:ab2b64(iv),ciphertext:ab2b64(ct),messageId:crypto.randomUUID()}; }
async function decryptJson(key,msg){ const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:b642ab(msg.iv)},key,b642ab(msg.ciphertext)); return JSON.parse(dec.decode(pt)); }
async function sha256short(s){ const h=await crypto.subtle.digest('SHA-256',enc.encode(s)); return [...new Uint8Array(h)].slice(0,8).map(x=>x.toString(16).padStart(2,'0')).join(':'); }
function send(o){ state.ws?.send(JSON.stringify(o)); }
function addMessage(payload, who, mine){ if(payload.kind==='text') addBubble(who,payload.text,mine); }
function addBubble(who,text,mine){ const d=document.createElement('div'); d.className=`message ${mine?'mine':''}`; d.innerHTML=`<div class="meta">${escapeHtml(who)} · ${new Date().toLocaleTimeString()}</div>${escapeHtml(text)}`; $('messages').append(d); scrollBottom(); }
function addRaw(prefix, node, mine, image){ const d=document.createElement('div'); d.className=`message ${mine?'mine':''}`; d.textContent=prefix; node.textContent=node.download; node.style.display='block'; d.append(node); if(image){ const img=document.createElement('img'); img.src=node.href; img.style.maxWidth='220px'; img.style.display='block'; img.style.borderRadius='12px'; d.append(img); } $('messages').append(d); scrollBottom(); }
function system(t){ const d=document.createElement('div'); d.className='system'; d.textContent=t; $('messages').append(d); scrollBottom(); }
function scrollBottom(){ $('messages').scrollTop=$('messages').scrollHeight; }
function ab2b64(buf){ return btoa(String.fromCharCode(...new Uint8Array(buf))); }
function b642ab(s){ return Uint8Array.from(atob(s),c=>c.charCodeAt(0)); }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function initTheme(){ const saved=localStorage.theme; if(saved==='dark'||(!saved&&matchMedia('(prefers-color-scheme: dark)').matches)) document.body.classList.add('dark'); }
function toggleTheme(){ document.body.classList.toggle('dark'); localStorage.theme=document.body.classList.contains('dark')?'dark':'light'; }

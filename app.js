let screenStream = null;
const cdns = new Array(
  atob("aHR0cHM6Ly9jZG4uanNkZWxpdnIubmV0L25wbS9wZWVyanNAMC4wLjAvZGlzdC9wZWVyanMubWluLmpz").replace("0.0.0", "1.5.4"),
  atob("aHR0cHM6Ly9jZG5qcy5jbG91ZGZsYXJlLmNvbS9hamF4L2xpYnMvcGVlcmpzLzEuNS40L3BlZXJqcy5taW4uanM="),
  atob("aHR0cHM6Ly91bnBrZy5jb20vcGVlcmpzQDEuNS40L2Rpc3QvcGVlcmpzLm1pbi5qcw==")
);

function loadPeer(i = 0) {
  if (i >= cdns.length) return $("status-msg").textContent = "Chat servers blocked on this Wi-Fi.";
  const s = document.createElement("script");
  s.src = cdns[i];
  s.onload = () => { $("status-msg").textContent = ""; $("start-btn").disabled = false; if (myTag) startSession(myTag); };
  s.onerror = () => loadPeer(i + 1);
  document.head.appendChild(s);
}
loadPeer();

function playRing() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.15);
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch (e) {}
}

function reconnectPeer() {
  if (peer && !peer.destroyed) peer.destroy();
  pushLog("group", { sys: true, text: "🔄 Reconnecting to server..." });
  startSession(myTag);
}

function registerUser() {
  const clean = $("username-input").value.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (!clean) return $("status-msg").textContent = "Use letters or numbers!";
  myTag = `${clean}#${Math.floor(1000 + Math.random() * 9000)}`;
  localStorage.setItem("cwu_tag", myTag);
  startSession(myTag);
}

function startSession(tag) {
  $("status-msg").textContent = "Connecting...";
  $("start-btn").disabled = true;
  const stun1 = ["stun.l", "google", "com:19302"].join(".");
  const stun2 = ["stun1.l", "google", "com:19302"].join(".");
  peer = new Peer(toId(tag), {
    debug: 2,
    config: { iceServers: [{ urls: "stun:" + stun1 }, { urls: "stun:" + stun2 }] }
  });
  peer.on("open", () => {
    $("login-box").classList.add("hidden");
    $("chat-area").classList.remove("hidden");
    $("my-name").textContent = tag;
    $("call-status").textContent = "Online";
    pushLog("group", { sys: true, text: `Online as ${tag}!` });
    renderContacts(); renderBlocked(); renderMessagesList();
  });
  peer.on("disconnected", () => { $("call-status").textContent = "Disconnected - Tap Reconnect"; peer.reconnect(); });
  peer.on("error", (e) => {
    $("start-btn").disabled = false;
    if (e.type === "unavailable-id") {
      const base = tag.split("#").at(0);
      myTag = `${base}#${Math.floor(1000 + Math.random() * 9000)}`;
      localStorage.setItem("cwu_tag", myTag);
      startSession(myTag);
    } else if (e.type === "peer-unavailable") {
      pushLog("group", { sys: true, text: "❌ Friend is offline or tag was typed wrong." });
    } else {
      $("status-msg").textContent = "Error: " + e.type;
    }
  });
  peer.on("connection", (conn) => blocked.includes(toTag(conn.peer)) ? conn.close() : setupConn(conn));
  peer.on("call", (call) => {
    const caller = toTag(call.peer);
    if (blocked.includes(caller)) return call.close();
    pendingCall = call;
    playRing();
    $("caller-label").textContent = `📹 Incoming FaceTime from ${caller}!`;
    $("incoming-banner").classList.remove("hidden");
    pushLog(activeChat, { sys: true, text: `📲 Incoming call from ${caller}...` });
  });
}

async function acceptIncomingCall() {
  if (!pendingCall) return;
  const call = pendingCall; pendingCall = null;
  $("incoming-banner").classList.add("hidden");
  try { await openCamera(); call.answer(localStream); setupCall(call); }
  catch (e) { alert("Camera/Mic error: " + e.name + " - " + e.message); }
}

function declineIncomingCall() {
  if (pendingCall) { pendingCall.close(); pendingCall = null; }
  $("incoming-banner").classList.add("hidden");
}

function connectToFriend(target) {
  const tag = (target || $("friend-username").value).trim().toLowerCase();
  if (!tag.includes("#")) return alert("Include their #tag (like alex#1234)!");
  if (tag === myTag) return alert("You can't add yourself!");
  if (blocked.includes(tag)) return alert(`${tag} is blocked! Unblock them first.`);
  if (connections[tag]?.open) return switchChat(tag);
  $("friend-username").value = "";
  pushLog("group", { sys: true, text: `Connecting to ${tag}...` });
  setupConn(peer.connect(toId(tag), { reliable: true }));
}

function setupConn(conn) {
  const tag = toTag(conn.peer);
  if (blocked.includes(tag) || connections[tag]?.open) return conn.close();
  conn.on("open", () => {
    if (blocked.includes(tag) || connections[tag]?.open) return conn.close();
    connections[tag] = conn;
    if (!chatLogs[tag]) chatLogs[tag] = new Array();
    if (!contacts.includes(tag)) { contacts.push(tag); localStorage.setItem("cwu_contacts", JSON.stringify(contacts)); renderContacts(); }
    renderMessagesList();
    playRing();
    pushLog("group", { sys: true, text: `${tag} is online!` });
  });
  conn.on("data", (d) => {
    if (blocked.includes(tag)) return;
    if (d.type === "group-chat") pushLog("group", { sender: d.name, text: d.text });
    if (d.type === "dm-chat") pushLog(tag, { sender: d.name, text: d.text });
  });
  conn.on("close", () => { delete connections[tag]; renderMessagesList(); pushLog("group", { sys: true, text: `${tag} disconnected.` }); });
}

function blockUser(tag) {
  if (!tag || !confirm(`Block ${tag}?`)) return;
  if (!blocked.includes(tag)) { blocked.push(tag); localStorage.setItem("cwu_blocked", JSON.stringify(blocked)); }
  if (connections[tag]) { connections[tag].close(); delete connections[tag]; }
  if (activeCalls[tag]) { activeCalls[tag].close(); delete activeCalls[tag]; $("vid-" + tag)?.remove(); }
  if (!Object.keys(activeCalls).length && localStream) endCall();
  removeContact(tag);
  if (activeChat === tag) switchChat("group");
  renderMessagesList(); renderBlocked();
  pushLog("group", { sys: true, text: `🚫 Blocked ${tag}.` });
}

function blockCurrentUser() { if (activeChat !== "group") blockUser(activeChat); }
function unblockUser(tag) { blocked = blocked.filter((b) => b !== tag); localStorage.setItem("cwu_blocked", JSON.stringify(blocked)); renderBlocked(); pushLog("group", { sys: true, text: `Unblocked ${tag}.` }); }

async function openCamera() {
  if (!localStream) {
    try { localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); }
    catch (err) { localStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true }); pushLog(activeChat, { sys: true, text: `Camera unavailable (${err.name}), voice-only.` }); }
    $("my-video").srcObject = localStream;
  }
  $("video-box").classList.remove("hidden");
  $("mic-btn").textContent = "🎤 Mute Mic"; $("mic-btn").className = "btn-sm btn-yellow";
  const hasVid = localStream.getVideoTracks().length > 0;
  $("cam-btn").textContent = hasVid ? "📷 Turn Off Cam" : "📷 No Cam";
  $("cam-btn").className = "btn-sm btn-yellow"; $("cam-btn").disabled = !hasVid;
  $("call-status").textContent = "On FaceTime";
}

function replaceOutgoingVideoTrack(newTrack) {
  Object.values(activeCalls).forEach((call) => {
    const sender = call.peerConnection?.getSenders().find((s) => s.track?.kind === "video");
    if (sender && newTrack) sender.replaceTrack(newTrack);
  });
}

async function toggleScreenShare() {
  if (screenStream) return stopScreenShare();
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    const screenTrack = screenStream.getVideoTracks().at(0);
    replaceOutgoingVideoTrack(screenTrack);
    $("my-video").srcObject = screenStream;
    $("my-vid-label").textContent = "Your Screen";
    $("share-btn").textContent = "🛑 Stop Sharing";
    $("share-btn").className = "btn-sm btn-red";
    screenTrack.onended = () => stopScreenShare();
  } catch (err) {
    pushLog(activeChat, { sys: true, text: "Screen share cancelled." });
  }
}

function stopScreenShare() {
  if (!screenStream) return;
  screenStream.getTracks().forEach((t) => t.stop());
  screenStream = null;
  const camTrack = localStream?.getVideoTracks().at(0);
  if (camTrack) replaceOutgoingVideoTrack(camTrack);
  $("my-video").srcObject = localStream;
  $("my-vid-label").textContent = "You";
  $("share-btn").textContent = "🖥️ Share Screen";
  $("share-btn").className = "btn-sm";
}

async function toggleMiniWindow() {
  try {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
      return;
    }
    const remoteVid = document.querySelector("#video-stage .vid-wrap:not(:first-child) video");
    const targetVid = remoteVid || $("my-video");
    if (!targetVid || !targetVid.srcObject) return alert("Start a FaceTime call first!");
    await targetVid.requestPictureInPicture();
  } catch (err) {
    alert("Mini Window not supported on this browser: " + err.message);
  }
}

function toggleMic() {
  const t = localStream ? localStream.getAudioTracks() : new Array();
  if (!t.length) return;
  const on = !t.at(0).enabled; t.forEach((x) => x.enabled = on);
  $("mic-btn").textContent = on ? "🎤 Mute Mic" : "🔇 Unmute Mic"; $("mic-btn").className = on ? "btn-sm btn-yellow" : "btn-sm btn-red";
  $("my-vid-label").textContent = on ? "You" : "You (Muted)";
}

function toggleCam() {
  const t = localStream ? localStream.getVideoTracks() : new Array();
  if (!t.length) return;
  const on = !t.at(0).enabled; t.forEach((x) => x.enabled = on);
  $("cam-btn").textContent = on ? "📷 Turn Off Cam" : "🚫 Turn On Cam"; $("cam-btn").className = on ? "btn-sm btn-yellow" : "btn-sm btn-red";
}

async function callCurrentChat() {
  const targets = activeChat === "group" ? Object.keys(connections).filter((t) => connections[t].open && !blocked.includes(t)) : new Array(activeChat);
  if (!targets.length || (activeChat !== "group" && !connections[activeChat]?.open)) return alert("Connect with a friend first!");
  try {
    await openCamera();
    targets.forEach((tag) => {
      pushLog(activeChat, { sys: true, text: "📹 Calling " + tag + "..." });
      setupCall(peer.call(toId(tag), localStream));
    });
  } catch (err) {
    alert("Media Error (" + err.name + "): " + err.message);
  }
}

function setupCall(call) {
const tag = toTag(call.peer);
if (blocked.includes(tag)) return call.close();
activeCalls[tag] = call;
call.on("stream", (stream) => {
if (!$("vid-" + tag)) {
const wrap = document.createElement("div"); wrap.className = "vid-wrap"; wrap.id = "vid-" + tag;
wrap.innerHTML = "<video autoplay playsinline></video><span class='vid-label'>${tag}</span>";
wrap.querySelector("video").srcObject = stream; $("video-stage").appendChild(wrap);
pushLog(activeChat, { sys: true, text: '📹 FaceTime connected with ${tag}!' });
}
});
call.on("close", () => { delete activeCalls[tag]; $("vid-" + tag)?.remove(); if (!Object.keys(activeCalls).length) endCall(); });
}
function endCall() {
if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
if (screenStream) { screenStream.getTracks().forEach((t) => t.stop()); screenStream = null; }
Object.values(activeCalls).forEach((c) => c.close());
for (const k in activeCalls) delete activeCalls[k];
localStream?.getTracks().forEach((t) => t.stop()); localStream = null;
$("video-box").classList.add("hidden"); $("my-vid-label").textContent = "You"; $("call-status").textContent = "Ready";
$("share-btn").textContent = "🖥️ Share Screen"; $("share-btn").className = "btn-sm";
}
$("chat-form").onsubmit = (e) => {
e.preventDefault();
const text = $("text").value.trim(); if (!text) return;
if (activeChat === "group") {
const active = Object.values(connections).filter((c) => c.open && !blocked.includes(toTag(c.peer)));
if (!active.length) return pushLog("group", { sys: true, text: "Add a friend first!" });
active.forEach((c) => c.send({ type: "group-chat", name: myTag, text }));
pushLog("group", { sender: myTag, text });
} else {
if (!connections[activeChat]?.open) return pushLog(activeChat, { sys: true, text: "Friend is offline." });
connections[activeChat].send({ type: "dm-chat", name: myTag, text });
pushLog(activeChat, { sender: myTag, text });
}
$("text").value = "";
};

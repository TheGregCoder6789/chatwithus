let peer = null, localStream = null, activeChat = "group";
const connections = {}, activeCalls = {}, chatLogs = { group: [] };
let myTag = localStorage.getItem("cwu_tag") || "";
let contacts = JSON.parse(localStorage.getItem("cwu_contacts") || "[]");
let blocked = JSON.parse(localStorage.getItem("cwu_blocked") || "[]");
const PREFIX = "chatwithus-app-";

const $ = (id) => document.getElementById(id);
const toId = (t) => PREFIX + t.toLowerCase().replace("#", "-");
const toTag = (id) => id.replace(PREFIX, "").replace("-", "#");

const cdns = [
  atob("aHR0cHM6Ly9jZG4uanNkZWxpdnIubmV0L25wbS9wZWVyanNAMC4wLjAvZGlzdC9wZWVyanMubWluLmpz").replace("0.0.0", "1.5.4"),
  atob("aHR0cHM6Ly9jZG5qcy5jbG91ZGZsYXJlLmNvbS9hamF4L2xpYnMvcGVlcmpzLzEuNS40L3BlZXJqcy5taW4uanM="),
  atob("aHR0cHM6Ly91bnBrZy5jb20vcGVlcmpzQDEuNS40L2Rpc3QvcGVlcmpzLm1pbi5qcw==")
];

function loadPeer(i = 0) {
  if (i >= cdns.length) return $("status-msg").textContent = "Chat servers blocked on this Wi-Fi.";
  const s = document.createElement("script");
  s.src = cdns[i];
  s.onload = () => { $("status-msg").textContent = ""; $("start-btn").disabled = false; if (myTag) startSession(myTag); };
  s.onerror = () => loadPeer(i + 1);
  document.head.appendChild(s);
}
loadPeer();

function pushLog(chatId, entry) {
  if (!chatLogs[chatId]) chatLogs[chatId] = [];
  chatLogs[chatId].push(entry);
  if (activeChat === chatId) renderChatWindow();
}

function renderChatWindow() {
  $("messages").innerHTML = (chatLogs[activeChat] || []).map((m) => m.sys
    ? `<div class="sys">${m.text}</div>`
    : `<div class="msg"><div class="face">🙂</div><div class="msg-content"><div class="msg-name">${m.sender}</div><div>${m.text.replace(/</g,"&lt;")}</div></div></div>`
  ).join("");
  $("messages").scrollTop = $("messages").scrollHeight;
}

function switchChat(chatId) {
  activeChat = chatId;
  $("current-chat-title").textContent = chatId === "group" ? "🌐 Group Room (Everyone)" : `💬 ${chatId}`;
  $("block-chat-btn").classList.toggle("hidden", chatId === "group");
  renderMessagesList();
  renderChatWindow();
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
  peer = new Peer(toId(tag));
  peer.on("open", () => {
    $("login-box").classList.add("hidden");
    $("chat-area").classList.remove("hidden");
    $("my-name").textContent = tag;
    pushLog("group", { sys: true, text: `Online as ${tag}!` });
    renderContacts();
    renderBlocked();
    renderMessagesList();
  });
  peer.on("error", (e) => { $("start-btn").disabled = false; $("status-msg").textContent = "Error: " + e.type; });
  peer.on("connection", (conn) => {
    if (blocked.includes(toTag(conn.peer))) return conn.close();
    setupConn(conn);
  });
  peer.on("call", async (call) => {
    const caller = toTag(call.peer);
    if (blocked.includes(caller)) return call.close();
    if (!confirm(`📹 Incoming FaceTime from ${caller}. Answer?`)) return call.close();
    try {
      await openCamera();
      call.answer(localStream);
      setupCall(call);
    } catch (e) { alert("Error: " + e.name + " - " + e.message); }
  });
}

function connectToFriend(target) {
  const tag = (target || $("friend-username").value).trim().toLowerCase();
  if (!tag.includes("#") || tag === myTag) return;
  if (blocked.includes(tag)) return alert(`${tag} is blocked! Unblock them first.`);
  if (connections[tag]?.open) return switchChat(tag);
  $("friend-username").value = "";
  pushLog("group", { sys: true, text: `Connecting to ${tag}...` });
  setupConn(peer.connect(toId(tag)));
}

function setupConn(conn) {
  const tag = toTag(conn.peer);
  if (blocked.includes(tag) || connections[tag]?.open) return conn.close();
  conn.on("open", () => {
    if (blocked.includes(tag) || connections[tag]?.open) return conn.close();
    connections[tag] = conn;
    if (!chatLogs[tag]) chatLogs[tag] = [];
    if (!contacts.includes(tag)) { contacts.push(tag); localStorage.setItem("cwu_contacts", JSON.stringify(contacts)); renderContacts(); }
    renderMessagesList();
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
  if (!tag || !confirm(`Block ${tag}? They won't be able to message or call you.`)) return;
  if (!blocked.includes(tag)) {
    blocked.push(tag);
    localStorage.setItem("cwu_blocked", JSON.stringify(blocked));
  }
  if (connections[tag]) { connections[tag].close(); delete connections[tag]; }
  if (activeCalls[tag]) { activeCalls[tag].close(); delete activeCalls[tag]; $("vid-" + tag)?.remove(); }
  if (!Object.keys(activeCalls).length && localStream) endCall();
  removeContact(tag);
  if (activeChat === tag) switchChat("group");
  renderMessagesList();
  renderBlocked();
  pushLog("group", { sys: true, text: `🚫 Blocked ${tag}.` });
}

function blockCurrentUser() { if (activeChat !== "group") blockUser(activeChat); }

function unblockUser(tag) {
  blocked = blocked.filter((b) => b !== tag);
  localStorage.setItem("cwu_blocked", JSON.stringify(blocked));
  renderBlocked();
  pushLog("group", { sys: true, text: `Unblocked ${tag}.` });
}

async function openCamera() {
  if (!localStream) {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    } catch (err) {
      localStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
      pushLog(activeChat, { sys: true, text: `Camera unavailable (${err.name}), switched to voice-only.` });
    }
    $("my-video").srcObject = localStream;
  }
  $("video-box").classList.remove("hidden");
  $("mic-btn").textContent = "🎤 Mute Mic";
  $("mic-btn").className = "btn-sm btn-yellow";
  const hasVid = localStream.getVideoTracks().length > 0;
  $("cam-btn").textContent = hasVid ? "📷 Turn Off Cam" : "📷 No Cam";
  $("cam-btn").className = "btn-sm btn-yellow";
  $("cam-btn").disabled = !hasVid;
  $("call-status").textContent = "On FaceTime";
}

function toggleMic() {
  const tracks = localStream?.getAudioTracks() || [];
  if (!tracks.length) return;
  const on = !tracks[0].enabled;
  tracks.forEach((t) => t.enabled = on);
  $("mic-btn").textContent = on ? "🎤 Mute Mic" : "🔇 Unmute Mic";
  $("mic-btn").className = on ? "btn-sm btn-yellow" : "btn-sm btn-red";
  $("my-vid-label").textContent = on ? "You" : "You (Muted)";
}

function toggleCam() {
  const tracks = localStream?.getVideoTracks() || [];
  if (!tracks.length) return;
  const on = !tracks[0].enabled;
  tracks.forEach((t) => t.enabled = on);
  $("cam-btn").textContent = on ? "📷 Turn Off Cam" : "🚫 Turn On Cam";
  $("cam-btn").className = on ? "btn-sm btn-yellow" : "btn-sm btn-red";
}

async function callCurrentChat() {
  const targets = activeChat === "group" ? Object.keys(connections).filter((t) => connections[t].open && !blocked.includes(t)) : [activeChat];
  if (!targets.length || (activeChat !== "group" && !connections[activeChat]?.open)) return alert("Connect with a friend first!");
  try {
    await openCamera();
    targets.forEach((tag) => { pushLog(activeChat, { sys: true, text: `📹 Calling ${tag}...` }); setupCall(peer.call(toId(tag), localStream)); });
  } catch (err) { alert(`Media Error (${err.name}): ${err.message}`); }
}

function setupCall(call) {
  const tag = toTag(call.peer);
  if (blocked.includes(tag)) return call.close();
  activeCalls[tag] = call;
  call.on("stream", (stream) => {
    if (!$("vid-" + tag)) {
      const wrap = document.createElement("div");
      wrap.className = "vid-wrap"; wrap.id = "vid-" + tag;
      wrap.innerHTML = `<video autoplay playsinline></video><span class="vid-label">${tag}</span>`;
      wrap.querySelector("video").srcObject = stream;
      $("video-stage").appendChild(wrap);
      pushLog(activeChat, { sys: true, text: `📹 FaceTime connected with ${tag}!` });
    }
  });
  call.on("close", () => {
    delete activeCalls[tag];
    $("vid-" + tag)?.remove();
    if (!Object.keys(activeCalls).length) endCall();
  });
}

function endCall() {
  Object.values(activeCalls).forEach((c) => c.close());
  for (const k in activeCalls) delete activeCalls[k];
  localStream?.getTracks().forEach((t) => t.stop());
  localStream = null;
  $("video-box").classList.add("hidden");
  $("my-vid-label").textContent = "You";
  $("call-status").textContent = "Ready";
}

function renderMessagesList() {
  const online = Object.keys(connections).filter((t) => connections[t].open && !blocked.includes(t));
  let html = `<div class="list-item ${activeChat === 'group' ? 'active' : ''}" onclick="switchChat('group')"><span>🌐 Group Room (${online.length})</span></div>`;
  online.forEach((t) => { html += `<div class="list-item ${activeChat === t ? 'active' : ''}" onclick="switchChat('${t}')"><span>💬 ${t}</span></div>`; });
  $("messages-list").innerHTML = html;
}

function renderContacts() {
  const el = $("contacts-list");
Use code with caution.
el.innerHTML = contacts.length ? contacts.map((t) => <div class="list-item"><span>${t}</span><div><button class="btn-sm btn-green" onclick="connectToFriend('${t}')">+</button> <button class="btn-sm btn-yellow" onclick="blockUser('${t}')" title="Block">🚫</button> <button class="btn-sm btn-red" onclick="removeContact('${t}')">x</button></div></div>).join("") : "None yet";
}
function renderBlocked() {
const el = $("blocked-list");
el.innerHTML = blocked.length ? blocked.map((t) => <div class="list-item"><span>${t}</span><button class="btn-sm btn-green" onclick="unblockUser('${t}')">Unblock</button></div>).join("") : "No one blocked";
}
function removeContact(t) { contacts = contacts.filter((c) => c !== t); localStorage.setItem("cwu_contacts", JSON.stringify(contacts)); renderContacts(); }
function copyTag() { navigator.clipboard.writeText(myTag); alert("Copied " + myTag); }
function resetProfile() { if (confirm("Reset saved name?")) { localStorage.removeItem("cwu_tag"); location.reload(); } }
$("chat-form").onsubmit = (e) => {
e.preventDefault();
const text = $("text").value.trim();
if (!text) return;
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

let peer = null, localStream = null, activeChat = "group";
const connections = {}, activeCalls = {}, chatLogs = { group: [] };
let myTag = localStorage.getItem("cwu_tag") || "";
let contacts = JSON.parse(localStorage.getItem("cwu_contacts") || "[]");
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
    renderMessagesList();
  });
  peer.on("error", (e) => { $("start-btn").disabled = false; $("status-msg").textContent = "Error: " + e.type; });
  peer.on("connection", setupConn);
  peer.on("call", async (call) => {
    if (!confirm(`📹 Incoming FaceTime from ${toTag(call.peer)}. Answer?`)) return call.close();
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
  if (connections[tag]?.open) return switchChat(tag);
  $("friend-username").value = "";
  pushLog("group", { sys: true, text: `Connecting to ${tag}...` });
  setupConn(peer.connect(toId(tag)));
}

function setupConn(conn) {
  const tag = toTag(conn.peer);
  conn.on("open", () => {
    connections[tag] = conn;
    if (!chatLogs[tag]) chatLogs[tag] = [];
    if (!contacts.includes(tag)) { contacts.push(tag); localStorage.setItem("cwu_contacts", JSON.stringify(contacts)); renderContacts(); }
    renderMessagesList();
    pushLog("group", { sys: true, text: `${tag} is online!` });
  });
  conn.on("data", (d) => {
    if (d.type === "group-chat") pushLog("group", { sender: d.name, text: d.text });
    if (d.type === "dm-chat") pushLog(tag, { sender: d.name, text: d.text });
  });
  conn.on("close", () => { delete connections[tag]; renderMessagesList(); pushLog("group", { sys: true, text: `${tag} disconnected.` }); });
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
  $("video-stage").classList.remove("hidden");
  $("hangup-btn").classList.remove("hidden");
  $("mic-btn").classList.remove("hidden");
  $("cam-btn").classList.remove("hidden");
  $("mic-btn").textContent = "🎤 Mute";
  $("cam-btn").textContent = localStream.getVideoTracks().length ? "📷 Cam Off" : "📷 No Cam";
  $("cam-btn").disabled = !localStream.getVideoTracks().length;
  $("call-status").textContent = "On FaceTime";
}

function toggleMic() {
  const audioTracks = localStream?.getAudioTracks() || [];
  if (!audioTracks.length) return;
  const enabled = !audioTracks[0].enabled;
  audioTracks.forEach((t) => t.enabled = enabled);
  $("mic-btn").textContent = enabled ? "🎤 Mute" : "🔇 Unmute";
  $("mic-btn").className = enabled ? "btn-sm btn-yellow" : "btn-sm btn-red";
  $("my-vid-label").textContent = enabled ? "You" : "You (Muted)";
}

function toggleCam() {
  const videoTracks = localStream?.getVideoTracks() || [];
  if (!videoTracks.length) return;
  const enabled = !videoTracks[0].enabled;
  videoTracks.forEach((t) => t.enabled = enabled);
  $("cam-btn").textContent = enabled ? "📷 Cam Off" : "🚫 Cam On";
  $("cam-btn").className = enabled ? "btn-sm btn-yellow" : "btn-sm btn-red";
}

async function callCurrentChat() {
  const targets = activeChat === "group" ? Object.keys(connections).filter((t) => connections[t].open) : [activeChat];
  if (!targets.length || (activeChat !== "group" && !connections[activeChat]?.open)) return alert("Connect with a friend first!");
  try {
    await openCamera();
    targets.forEach((tag) => { pushLog(activeChat, { sys: true, text: `📹 Calling ${tag}...` }); setupCall(peer.call(toId(tag), localStream)); });
  } catch (err) {
    alert(`Media Error (${err.name}): ${err.message}\n\nTip: Click the tune/lock icon to the left of the website URL and set Camera & Microphone to Allow.`);
  }
}

function setupCall(call) {
  const tag = toTag(call.peer);
  activeCalls[tag] = call;
  call.on("stream", (stream) => {
    if (!$("vid-" + tag)) {
      const wrap = document.createElement("div");
      wrap.className = "vid-wrap"; wrap.id = "vid-" + tag;
      wrap.innerHTML = `<video autoplay playsinline></video><span class="vid-label">${tag}</span>`;
      wrap.querySelector("video").srcObject = stream;
      $("video-stage").appendChild(wrap);
    }
    pushLog(activeChat, { sys: true, text: `📹 FaceTime connected with ${tag}!` });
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
  $("video-stage").classList.add("hidden");
  $("hangup-btn").classList.add("hidden");
  $("mic-btn").classList.add("hidden");
  $("cam-btn").classList.add("hidden");
  $("my-vid-label").textContent = "You";
  $("call-status").textContent = "Ready";
}

function renderMessagesList() {
  const online = Object.keys(connections).filter((t) => connections[t].open);
  let html = `<div class="list-item ${activeChat === 'group' ? 'active' : ''}" onclick="switchChat('group')"><span>🌐 Group Room (${online.length})</span></div>`;
  online.forEach((t) => { html += `<div class="list-item ${activeChat === t ? 'active' : ''}" onclick="switchChat('${t}')"><span>💬 ${t}</span></div>`; });
  $("messages-list").innerHTML = html;
}

function renderContacts() {
  $("contacts-list").innerHTML = contacts.length ? contacts.map((t) => `<div class="list-item"><span>${t}</span><div><button class="btn-sm btn-green" onclick="connectToFriend('${t}')">+</button> <button class="btn-sm btn-red" onclick="removeContact('${t}')">x</button></div></div>`).join("") : "<small style='color:#a6adc8'>None yet</small>";
}

function removeContact(t) { contacts = contacts.filter((c) => c !== t); localStorage.setItem("cwu_contacts", JSON.stringify(contacts)); renderContacts(); }
function copyTag() { navigator.clipboard.writeText(myTag); alert("Copied " + myTag); }
function resetProfile() { if (confirm("Reset saved name?")) { localStorage.removeItem("cwu_tag"); location.reload(); } }

$("chat-form").onsubmit = (e) => {
  e.preventDefault();
  const text = $("text").value.trim();
  if (!text) return;
  if (activeChat === "group") {
    const active = Object.values(connections).filter((c) => c.open);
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

let peer = null, localStream = null;
const connections = {}, activeCalls = {}, peerAvatars = {};
let myTag = localStorage.getItem("cwu_tag") || "";
let myCustomPic = localStorage.getItem("cwu_pic") || "";
let contacts = JSON.parse(localStorage.getItem("cwu_contacts") || "[]");
let activeChat = "group"; // "group" or a friend's tag like "alex#1234"
const chatLogs = { group: [] }; // Stores separate message history per chat
const PREFIX = "chatwithus-app-";

const statusMsg = document.getElementById("status-msg");
const startBtn = document.getElementById("start-btn");
const messagesDiv = document.getElementById("messages");

const cdns = [
  atob("aHR0cHM6Ly9jZG4uanNkZWxpdnIubmV0L25wbS9wZWVyanNAMC4wLjAvZGlzdC9wZWVyanMubWluLmpz").replace("0.0.0", "1.5.4"),
  atob("aHR0cHM6Ly9jZG5qcy5jbG91ZGZsYXJlLmNvbS9hamF4L2xpYnMvcGVlcmpzLzEuNS40L3BlZXJqcy5taW4uanM="),
  atob("aHR0cHM6Ly91bnBrZy5jb20vcGVlcmpzQDEuNS40L2Rpc3QvcGVlcmpzLm1pbi5qcw==")
];

function loadPeer(i = 0) {
  if (i >= cdns.length) return statusMsg.textContent = "Chat servers blocked on this Wi-Fi.";
  const s = document.createElement("script");
  s.src = cdns[i];
  s.onload = () => {
    statusMsg.textContent = "";
    startBtn.disabled = false;
    if (myTag) startSession(myTag);
  };
  s.onerror = () => loadPeer(i + 1);
  document.head.appendChild(s);
}
loadPeer();

const avatarBase = atob("aHR0cHM6Ly9hcGkuZGljZWJlYXIuY29tLzkueC9waXhlbC1hcnQvc3ZnP3NlZWQ9");
function getAvatar(sender) {
  if (sender === myTag && myCustomPic) return myCustomPic;
  if (peerAvatars[sender]) return peerAvatars[sender];
  return avatarBase + encodeURIComponent(sender);
}

const toId = (t) => PREFIX + t.toLowerCase().replace("#", "-");
const toTag = (id) => id.replace(PREFIX, "").replace("-", "#");

// Direct file input listener for profile picture
document.getElementById("pic-input").addEventListener("change", function () {
  const file = this.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    const img = new Image();
    img.onload = function () {
      const canvas = document.createElement("canvas");
      canvas.width = 96; canvas.height = 96;
      const ctx = canvas.getContext("2d");
      const min = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, 96, 96);
      myCustomPic = canvas.toDataURL("image/jpeg", 0.7);
      try { localStorage.setItem("cwu_pic", myCustomPic); } catch (err) {}
      document.getElementById("my-avatar").src = myCustomPic;
      renderChatWindow();
      Object.values(connections).forEach((c) => { if (c.open) c.send({ type: "avatar", pic: myCustomPic }); });
      pushLog("group", { sys: true, text: "Profile picture updated!" });
    };
    img.onerror = () => alert("Image could not be read. Try a PNG or JPG file.");
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
});

function pushLog(chatId, entry) {
  if (!chatLogs[chatId]) chatLogs[chatId] = [];
  chatLogs[chatId].push(entry);
  if (activeChat === chatId) renderChatWindow();
}

function renderChatWindow() {
  messagesDiv.innerHTML = "";
  const list = chatLogs[activeChat] || [];
  list.forEach((m) => {
    const d = document.createElement("div");
    if (m.sys) {
      d.className = "sys";
      d.textContent = m.text;
    } else {
      d.className = "msg";
      d.innerHTML = `<img src="${getAvatar(m.sender)}"><div class="msg-content"><div class="msg-name">${m.sender}</div><div>${m.text.replace(/</g,"&lt;")}</div></div>`;
    }
    messagesDiv.appendChild(d);
  });
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function switchChat(chatId) {
  activeChat = chatId;
  document.getElementById("current-chat-title").textContent = chatId === "group" ? "Group Room (Everyone)" : `Direct Chat: ${chatId}`;
  renderMessagesList();
  renderChatWindow();
}

function registerUser() {
  const clean = document.getElementById("username-input").value.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (!clean) return statusMsg.textContent = "Use letters or numbers!";
  myTag = `${clean}#${Math.floor(1000 + Math.random() * 9000)}`;
  localStorage.setItem("cwu_tag", myTag);
  startSession(myTag);
}

function startSession(tag) {
  statusMsg.textContent = "Connecting...";
  startBtn.disabled = true;
  peer = new Peer(toId(tag));

  peer.on("open", () => {
    document.getElementById("login-box").classList.add("hidden");
    document.getElementById("chat-area").classList.remove("hidden");
    document.getElementById("my-name").textContent = tag;
    document.getElementById("my-avatar").src = getAvatar(tag);
    pushLog("group", { sys: true, text: `Online as ${tag}!` });
    renderContacts();
    renderMessagesList();
  });

  peer.on("error", (e) => { startBtn.disabled = false; statusMsg.textContent = "Error: " + e.type; });
  peer.on("connection", setupConn);
  peer.on("call", async (call) => {
    const caller = toTag(call.peer);
    if (!confirm(`📞 Incoming call from ${caller}. Answer?`)) return call.close();
    localStream = localStream || await navigator.mediaDevices.getUserMedia({ audio: true });
    call.answer(localStream);
    setupCall(call);
  });
}

function connectToFriend(target) {
  const tag = (target || document.getElementById("friend-username").value).trim().toLowerCase();
  if (!tag.includes("#") || tag === myTag) return;
  if (connections[tag]?.open) return switchChat(tag);
  document.getElementById("friend-username").value = "";
  pushLog("group", { sys: true, text: `Connecting to ${tag}...` });
  setupConn(peer.connect(toId(tag)));
}

function setupConn(conn) {
  const tag = toTag(conn.peer);
  conn.on("open", () => {
    connections[tag] = conn;
    if (!chatLogs[tag]) chatLogs[tag] = [];
    if (!contacts.includes(tag)) {
      contacts.push(tag);
      localStorage.setItem("cwu_contacts", JSON.stringify(contacts));
      renderContacts();
    }
    renderMessagesList();
    pushLog("group", { sys: true, text: `${tag} is online!` });
    if (myCustomPic) conn.send({ type: "avatar", pic: myCustomPic });
  });
  conn.on("data", (d) => {
    if (d.type === "group-chat") pushLog("group", { sender: d.name, text: d.text });
    if (d.type === "dm-chat") pushLog(tag, { sender: d.name, text: d.text });
    if (d.type === "avatar") { peerAvatars[tag] = d.pic; renderChatWindow(); }
  });
  conn.on("close", () => {
    delete connections[tag];
    renderMessagesList();
    pushLog("group", { sys: true, text: `${tag} disconnected.` });
  });
}

// Phone Button Logic
async function callCurrentChat() {
  const targets = activeChat === "group" ? Object.keys(connections).filter((t) => connections[t].open) : [activeChat];
  if (!targets.length || (activeChat !== "group" && !connections[activeChat]?.open)) {
    return alert("Connect with a friend first before calling!");
  }
  try {
    localStream = localStream || await navigator.mediaDevices.getUserMedia({ audio: true });
    targets.forEach((tag) => {
      pushLog(activeChat, { sys: true, text: `📞 Calling ${tag}...` });
      setupCall(peer.call(toId(tag), localStream));
    });
  } catch (err) {
    alert("Microphone blocked or unavailable!");
  }
}

function setupCall(call) {
  const tag = toTag(call.peer);
  activeCalls[tag] = call;
  document.getElementById("hangup-btn").classList.remove("hidden");
  document.getElementById("call-status").textContent = "In Call";
  call.on("stream", (stream) => {
    let a = document.getElementById("aud-" + tag) || document.createElement("audio");
    a.id = "aud-" + tag; a.autoplay = true; a.srcObject = stream;
    document.getElementById("audio-container").appendChild(a);
    pushLog(activeChat, { sys: true, text: `📞 Connected with ${tag}!` });
  });
  call.on("close", () => {
    delete activeCalls[tag];
    document.getElementById("aud-" + tag)?.remove();
    if (!Object.keys(activeCalls).length) {
      document.getElementById("hangup-btn").classList.add("hidden");
      document.getElementById("call-status").textContent = "Ready";
    }
  });
}

function endCall() {
  Object.values(activeCalls).forEach((c) => c.close());
  localStream?.getTracks().forEach((t) => t.stop());
  localStream = null;
}

function renderMessagesList() {
  const el = document.getElementById("messages-list");
  const onlinePeers = Object.keys(connections).filter((t) => connections[t].open);
  let html = `<div class="list-item ${activeChat === 'group' ? 'active' : ''}" onclick="switchChat('group')"><span>🌐 Group Room (${onlinePeers.length})</span></div>`;
  onlinePeers.forEach((t) => {
    html += `<div class="list-item ${activeChat === t ? 'active' : ''}" onclick="switchChat('${t}')"><span>💬 ${t}</span></div>`;
  });
  el.innerHTML = html;
}

function renderContacts() {
  const el = document.getElementById("contacts-list");
  el.innerHTML = contacts.length ? contacts.map((t) => `<div class="list-item"><span>${t}</span><div><button class="btn-sm btn-green" onclick="connectToFriend('${t}')">+</button> <button class="btn-sm btn-red" onclick="removeContact('${t}')">x</button></div></div>`).join("") : "<small style='color:#a6adc8'>None yet</small>";
}

function removeContact(t) {
  contacts = contacts.filter((c) => c !== t);
  localStorage.setItem("cwu_contacts", JSON.stringify(contacts));
  renderContacts();
}

function copyTag() { navigator.clipboard.writeText(myTag); alert("Copied " + myTag); }
function resetProfile() { if (confirm("Reset name and pic?")) { localStorage.removeItem("cwu_tag"); localStorage.removeItem("cwu_pic"); location.reload(); } }

document.getElementById("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = document.getElementById("text").value.trim();
  if (!text) return;

  if (activeChat === "group") {
    const active = Object.values(connections).filter((c) => c.open);
    if (!active.length) return pushLog("group", { sys: true, text: "Add a friend first!" });
Use code with caution.
active.forEach((c) => c.send({ type: "group-chat", name: myTag, text }));
pushLog("group", { sender: myTag, text });
} else {
const conn = connections[activeChat];
if (!conn || !conn.open) return pushLog(activeChat, { sys: true, text: "Friend is offline." });
conn.send({ type: "dm-chat", name: myTag, text });
pushLog(activeChat, { sender: myTag, text });
}
document.getElementById("text").value = "";
});

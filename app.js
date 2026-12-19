let peer = null, localStream = null;
const connections = {}, activeCalls = {};
let myTag = localStorage.getItem("cwu_tag") || "";
let contacts = JSON.parse(localStorage.getItem("cwu_contacts") || "[]");
const PREFIX = "chatwithus-app-";

const statusMsg = document.getElementById("status-msg");
const startBtn = document.getElementById("start-btn");
const messagesDiv = document.getElementById("messages");

// Encoded URLs so they never get shortened when copied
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
const avatarUrl = (n) => avatarBase + encodeURIComponent(n);
const toId = (t) => PREFIX + t.toLowerCase().replace("#", "-");
const toTag = (id) => id.replace(PREFIX, "").replace("-", "#");

function sysMsg(txt) {
  const d = document.createElement("div");
  d.className = "sys";
  d.textContent = txt;
  messagesDiv.appendChild(d);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function chatMsg(sender, txt) {
  const d = document.createElement("div");
  d.className = "msg";
  d.innerHTML = `<img src="${avatarUrl(sender)}"><div class="msg-content"><div class="msg-name">${sender}</div><div>${txt.replace(/</g,"&lt;")}</div></div>`;
  messagesDiv.appendChild(d);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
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
    document.getElementById("my-avatar").src = avatarUrl(tag);
    sysMsg(`Online as ${tag}!`);
    renderContacts();
    renderPeers();
  });

  peer.on("error", (e) => { startBtn.disabled = false; statusMsg.textContent = "Error: " + e.type; });
  peer.on("connection", setupConn);
  peer.on("call", async (call) => {
    if (!confirm(`Incoming call from ${toTag(call.peer)}. Answer?`)) return call.close();
    localStream = localStream || await navigator.mediaDevices.getUserMedia({ audio: true });
    call.answer(localStream);
    setupCall(call);
  });
}

function connectToFriend(target) {
  const tag = (target || document.getElementById("friend-username").value).trim().toLowerCase();
  if (!tag.includes("#") || tag === myTag || connections[tag]?.open) return;
  document.getElementById("friend-username").value = "";
  sysMsg(`Connecting to ${tag}...`);
  setupConn(peer.connect(toId(tag)));
}

function setupConn(conn) {
  const tag = toTag(conn.peer);
  conn.on("open", () => {
    connections[tag] = conn;
    if (!contacts.includes(tag)) {
      contacts.push(tag);
      localStorage.setItem("cwu_contacts", JSON.stringify(contacts));
      renderContacts();
    }
    renderPeers();
    sysMsg(`${tag} joined!`);
    conn.send({ type: "peers", peers: Object.keys(connections) });
  });
  conn.on("data", (d) => {
    if (d.type === "chat") chatMsg(d.name, d.text);
    if (d.type === "peers") d.peers.forEach((p) => { if (p !== myTag && !connections[p]) connectToFriend(p); });
  });
  conn.on("close", () => { delete connections[tag]; renderPeers(); sysMsg(`${tag} left.`); });
}

async function startCall(tag) {
  localStream = localStream || await navigator.mediaDevices.getUserMedia({ audio: true });
  sysMsg(`Calling ${tag}...`);
  setupCall(peer.call(toId(tag), localStream));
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
    sysMsg(`Voice connected with ${tag}!`);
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

function renderContacts() {
  const el = document.getElementById("contacts-list");
  el.innerHTML = contacts.length ? contacts.map((t) => `<div class="list-item"><span>${t}</span><div><button class="btn-sm btn-green" onclick="connectToFriend('${t}')">+</button> <button class="btn-sm btn-red" onclick="removeContact('${t}')">x</button></div></div>`).join("") : "<small style='color:#a6adc8'>None yet</small>";
}

function removeContact(t) {
  contacts = contacts.filter((c) => c !== t);
  localStorage.setItem("cwu_contacts", JSON.stringify(contacts));
  renderContacts();
}

function renderPeers() {
  const list = Object.keys(connections);
  document.getElementById("room-count").textContent = list.length;
  document.getElementById("active-peers").innerHTML = list.length ? list.map((t) => `<div class="list-item"><span>${t}</span><button class="btn-sm btn-green" onclick="startCall('${t}')">Call</button></div>`).join("") : "<small style='color:#a6adc8'>Empty</small>";
}

function copyTag() { navigator.clipboard.writeText(myTag); alert("Copied " + myTag); }
function resetProfile() { if (confirm("Reset name?")) { localStorage.removeItem("cwu_tag"); location.reload(); } }

document.getElementById("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = document.getElementById("text").value.trim();
  const active = Object.values(connections).filter((c) => c.open);
  if (!active.length) return sysMsg("Add a friend first!");
  active.forEach((c) => c.send({ type: "chat", name: myTag, text }));
  chatMsg(myTag, text);
  document.getElementById("text").value = "";
});

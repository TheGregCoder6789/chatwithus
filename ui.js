let peer = null, localStream = null, pendingCall = null, activeChat = "group";
const connections = {}, activeCalls = {}, chatLogs = { group: new Array() };
let myTag = localStorage.getItem("cwu_tag") || "";
let contacts = JSON.parse(localStorage.getItem("cwu_contacts") || "null") || new Array();
let blocked = JSON.parse(localStorage.getItem("cwu_blocked") || "null") || new Array();
const PREFIX = "chatwithus-app-";

const $ = (id) => document.getElementById(id);
const toId = (t) => PREFIX + t.toLowerCase().replace("#", "-");
const toTag = (id) => id.replace(PREFIX, "").replace("-", "#");

function pushLog(chatId, entry) {
  if (!chatLogs[chatId]) chatLogs[chatId] = new Array();
  chatLogs[chatId].push(entry);
  if (activeChat === chatId) renderChatWindow();
}

function renderChatWindow() {
  const list = chatLogs[activeChat] || new Array();
  $("messages").innerHTML = list.map((m) => m.sys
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

function renderMessagesList() {
  const online = Object.keys(connections).filter((t) => connections[t].open && !blocked.includes(t));
  let html = `<div class="list-item ${activeChat === 'group' ? 'active' : ''}" onclick="switchChat('group')"><span>🌐 Group Room (${online.length})</span></div>`;
  online.forEach((t) => { html += `<div class="list-item ${activeChat === t ? 'active' : ''}" onclick="switchChat('${t}')"><span>💬 ${t}</span></div>`; });
  $("messages-list").innerHTML = html;
}

function renderContacts() {
  $("contacts-list").innerHTML = contacts.length ? contacts.map((t) => `<div class="list-item"><span>${t}</span><div><button class="btn-sm btn-green" onclick="connectToFriend('${t}')">+</button> <button class="btn-sm btn-yellow" onclick="blockUser('${t}')">🚫</button> <button class="btn-sm btn-red" onclick="removeContact('${t}')">x</button></div></div>`).join("") : "<small style='color:#a6adc8'>None yet</small>";
}

function renderBlocked() {
  $("blocked-list").innerHTML = blocked.length ? blocked.map((t) => `<div class="list-item"><span>${t}</span><button class="btn-sm btn-green" onclick="unblockUser('${t}')">Unblock</button></div>`).join("") : "<small style='color:#a6adc8'>No one blocked</small>";
}

function removeContact(t) { contacts = contacts.filter((c) => c !== t); localStorage.setItem("cwu_contacts", JSON.stringify(contacts)); renderContacts(); }
function copyTag() { navigator.clipboard.writeText(myTag); alert("Copied " + myTag); }
function resetProfile() { if (confirm("Reset saved name?")) { localStorage.removeItem("cwu_tag"); location.reload(); } }

let screenStream = null;

async function openCamera() {
  if (!localStream) {
    try { localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); }
    catch (err) { localStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true }); pushLog(activeChat, { sys: true, text: "Camera unavailable (" + err.name + "), voice-only." }); }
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
  } catch (err) { pushLog(activeChat, { sys: true, text: "Screen share cancelled." }); }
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
    if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return; }
    const remoteVid = document.querySelector("#video-stage .vid-wrap:not(:first-child) video");
    const targetVid = remoteVid || $("my-video");
    if (!targetVid || !targetVid.srcObject) return alert("Start a FaceTime call first!");
    await targetVid.requestPictureInPicture();
  } catch (err) { alert("Mini Window not supported: " + err.message); }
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
    targets.forEach((tag) => { pushLog(activeChat, { sys: true, text: "📹 Calling " + tag + "..." }); setupCall(peer.call(toId(tag), screenStream || localStream)); });
  } catch (err) { alert("Media Error (" + err.name + "): " + err.message); }
}

function setupCall(call) {
  const tag = toTag(call.peer);
  if (blocked.includes(tag)) return call.close();
  activeCalls[tag] = call;
  call.on("stream", (stream) => {
    if (!$("vid-" + tag)) {
      const wrap = document.createElement("div"); wrap.className = "vid-wrap"; wrap.id = "vid-" + tag;
      const vid = document.createElement("video"); vid.autoplay = true; vid.playsInline = true; vid.srcObject = stream;
      const lbl = document.createElement("span"); lbl.className = "vid-label"; lbl.textContent = tag;
      wrap.appendChild(vid); wrap.appendChild(lbl);
      $("video-stage").appendChild(wrap);
      pushLog(activeChat, { sys: true, text: "📹 FaceTime connected with " + tag + "!" });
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

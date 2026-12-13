(function() {
  try {
    for (var i = localStorage.length - 1; i >= 0; i--) {
      var k = localStorage.key(i);
      var v = localStorage.getItem(k) || "";
      if (/Simpang|Pleburan|Mentri|Supeno|6\.9912/i.test(v)) {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {}
})();

function showCourierPurpleToast(msg, isWarn = false) {
  const box = document.getElementById("nabla-courier-toast");
  if (!box) return;
  const el = document.createElement("div");
  el.className = "c-toast-card" + (isWarn ? " warn" : "");
  el.innerHTML = `<span>${isWarn ? "⚠️" : "💜"}</span><div style="flex:1; font-weight:600;">${msg}</div>`;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0"; el.style.transition = "opacity 0.2s";
    setTimeout(() => el.remove(), 220);
  }, 3000);
}
window.alert = function(msg) { showCourierPurpleToast(String(msg), false); };

const isTauri = Boolean(window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function");
const syncChannel = ("BroadcastChannel" in window) ? new BroadcastChannel("nabla_fleet_sync") : null;

let hasCenteredInitialGps = false;
let courierPos = { lat: -6.9932, lng: 110.4203 };
try {
  const _savedGps = JSON.parse(localStorage.getItem("nabla_last_gps") || "null");
  if (_savedGps && typeof _savedGps.lat === "number" && typeof _savedGps.lng === "number" && !isNaN(_savedGps.lat) && !isNaN(_savedGps.lng)) {
    courierPos = { lat: _savedGps.lat, lng: _savedGps.lng };
  }
} catch (e) {}
let targetPos = null;
let hasActiveTarget = true;
let isDeliveryStarted = false;
let isCourierOnline = true;
let currentCityContext = "Semarang";
let lastGpsPos = null;
let relayAnchorPos = null;
let deviceHeading = 0;
let targetBearing = 0;

let routeCoords = [];
let routeSteps = [];
let simInterval = null;
let simIndex = 0;

function getSelectedCourierMeta() {
  const sel = document.getElementById("courier-id-select");
  const val = sel ? sel.value : "kurir-1|Budi Santoso (H 4120 AB)";
  const [id, name] = val.split("|");
  return { id, name };
}


const DEFAULT_COURIER_ROSTER = [
  { id: "kurir-1", name: "Budi Santoso (H 4120 AB)", shortName: "Kurir #1 • Budi" },
  { id: "kurir-2", name: "Rian Pratama (H 5891 XY)", shortName: "Kurir #2 • Rian" },
  { id: "kurir-3", name: "Sari Dewi (H 3319 KL)", shortName: "Kurir #3 • Sari" }
];

function getCourierRoster() {
  try {
    const raw = localStorage.getItem("nabla_courier_roster");
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length > 0) return list;
    }
  } catch (e) {}
  return DEFAULT_COURIER_ROSTER;
}

function syncCourierSelectOptions() {
  const sel = document.getElementById("courier-id-select");
  if (!sel) return;
  const currentVal = sel.value;
  const roster = getCourierRoster();
  sel.innerHTML = roster.map(c => `<option value="${c.id}|${c.name}">${c.shortName || c.name}</option>`).join("");
  if ([...sel.options].some(o => o.value === currentVal)) sel.value = currentVal;
}
syncCourierSelectOptions();

let chatCamStream = null;
let unreadChatCount = 0;

function getChatStorageKey(courierId) {
  return `nabla_chat_${courierId}`;
}

function loadChatMessagesForCurrentCourier() {
  const meta = getSelectedCourierMeta();
  const box = document.getElementById("courier-chat-messages");
  const idLabel = document.getElementById("chat-courier-identity");
  if (idLabel) idLabel.innerText = meta.name;
  if (!box) return;

  let msgs = [];
  try { msgs = JSON.parse(localStorage.getItem(getChatStorageKey(meta.id)) || "[]"); } catch (e) {}

  if (!msgs.length) {
    box.innerHTML = '<div style="text-align:center; color:#94a3b8; font-size:0.73rem; margin:auto;">Belum ada percakapan dengan Admin.<br>Gunakan tombol 📷 untuk mengirim foto paket.</div>';
    return;
  }

  box.innerHTML = msgs.map(m => {
    const isMe = m.sender === "courier";
    const imgHtml = m.image ? `<img src="${m.image}" style="width:100%; max-height:160px; object-fit:cover; border-radius:7px; margin-top:4px;" />` : "";
    return `
      <div style="align-self:${isMe ? "flex-end" : "flex-start"}; max-width:82%; background:${isMe ? "#6d28d9" : "#ffffff"}; color:${isMe ? "#ffffff" : "#1e1b4b"}; border:${isMe ? "none" : "1px solid #cbd5e1"}; padding:7px 10px; border-radius:11px; font-size:0.75rem;">
        <div style="font-size:0.63rem; opacity:0.8; margin-bottom:2px; font-weight:700;">${isMe ? "Anda (Kurir)" : "Admin Pusat"} • ${m.time}</div>
        ${m.text ? `<div>${m.text}</div>` : ""}
        ${imgHtml}
      </div>
    `;
  }).join("");
  box.scrollTop = box.scrollHeight;
}

function sendCourierChatMessage(text, imageDataUrl = null) {
  const meta = getSelectedCourierMeta();
  const cleanText = (text || "").trim();
  if (!cleanText && !imageDataUrl) return;

  const msg = {
    id: Date.now().toString(),
    courierId: meta.id,
    sender: "courier",
    text: cleanText,
    image: imageDataUrl,
    time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
  };

  let msgs = [];
  try { msgs = JSON.parse(localStorage.getItem(getChatStorageKey(meta.id)) || "[]"); } catch (e) {}
  msgs.push(msg);
  if (msgs.length > 60) msgs.shift();
  localStorage.setItem(getChatStorageKey(meta.id), JSON.stringify(msgs));

  if (syncChannel) syncChannel.postMessage({ type: "CHAT_MSG", msg });
  loadChatMessagesForCurrentCourier();
}

function stopChatCamera() {
  if (chatCamStream) {
    chatCamStream.getTracks().forEach(t => t.stop());
    chatCamStream = null;
  }
  const camBox = document.getElementById("chat-camera-box");
  if (camBox) camBox.style.display = "none";
}

function captureFallbackPackageImage() {
  const canvas = document.getElementById("chat-cam-canvas");
  canvas.width = 480;
  canvas.height = 300;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, 480, 300);
  ctx.fillStyle = "#d97706";
  ctx.fillRect(140, 65, 200, 150);
  ctx.fillStyle = "#f59e0b";
  ctx.beginPath(); ctx.moveTo(140, 65); ctx.lineTo(175, 40); ctx.lineTo(375, 40); ctx.lineTo(340, 65); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(165, 95, 95, 55);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText("NABLA EXPRESS", 172, 115);
  ctx.font = "10px monospace";
  ctx.fillText(new Date().toLocaleString("id-ID"), 172, 134);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText("📸 Bukti Foto Kondisi Paket (Kamera Kurir)", 95, 255);
  return canvas.toDataURL("image/jpeg", 0.85);
}

document.getElementById("btn-courier-chat")?.addEventListener("click", () => {
  unreadChatCount = 0;
  const badge = document.getElementById("courier-chat-badge");
  if (badge) badge.style.display = "none";
  loadChatMessagesForCurrentCourier();
  document.getElementById("courier-chat-modal").style.display = "flex";
});

document.getElementById("btn-close-courier-chat")?.addEventListener("click", () => {
  stopChatCamera();
  document.getElementById("courier-chat-modal").style.display = "none";
});

document.getElementById("btn-send-courier-chat")?.addEventListener("click", () => {
  const inp = document.getElementById("courier-chat-input");
  sendCourierChatMessage(inp.value, null);
  inp.value = "";
});

document.getElementById("courier-chat-input")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const inp = document.getElementById("courier-chat-input");
    sendCourierChatMessage(inp.value, null);
    inp.value = "";
  }
});

function compressCourierFileToDataUrl(file, callback) {
  const reader = new FileReader();
  reader.onload = function(ev) {
    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement("canvas");
      const maxW = 640;
      const scale = img.width > maxW ? maxW / img.width : 1;
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      callback(canvas.toDataURL("image/jpeg", 0.78));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

document.getElementById("btn-open-chat-cam")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const menu = document.getElementById("courier-cam-menu");
  if (menu) menu.style.display = menu.style.display === "flex" ? "none" : "flex";
});

document.getElementById("opt-courier-live-cam")?.addEventListener("click", async () => {
  const menu = document.getElementById("courier-cam-menu");
  if (menu) menu.style.display = "none";
  const camBox = document.getElementById("chat-camera-box");
  const video = document.getElementById("chat-cam-video");
  camBox.style.display = "flex";
  try {
    chatCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    video.srcObject = chatCamStream;
  } catch (err) {
    video.poster = captureFallbackPackageImage();
  }
});

document.getElementById("opt-courier-pick-file")?.addEventListener("click", () => {
  const menu = document.getElementById("courier-cam-menu");
  if (menu) menu.style.display = "none";
  document.getElementById("courier-chat-file")?.click();
});

document.getElementById("courier-chat-file")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  compressCourierFileToDataUrl(file, (dataUrl) => {
    const activeDest = document.getElementById("target-address-text")?.innerText || "Pengiriman Aktif";
    sendCourierChatMessage(`📎 Foto paket dari file (${activeDest})`, dataUrl);
    e.target.value = "";
  });
});

document.addEventListener("click", (e) => {
  const menu = document.getElementById("courier-cam-menu");
  if (menu && !e.target.closest("#courier-cam-menu") && !e.target.closest("#btn-open-chat-cam")) {
    menu.style.display = "none";
  }
});

document.getElementById("btn-close-chat-cam")?.addEventListener("click", stopChatCamera);

document.getElementById("btn-snap-package")?.addEventListener("click", () => {
  const video = document.getElementById("chat-cam-video");
  const canvas = document.getElementById("chat-cam-canvas");
  let imgUrl = "";
  if (chatCamStream && video.videoWidth > 0) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    imgUrl = canvas.toDataURL("image/jpeg", 0.8);
  } else {
    imgUrl = captureFallbackPackageImage();
  }
  const activeDest = document.getElementById("target-address-text")?.innerText || "Pengiriman Aktif";
  sendCourierChatMessage(` Foto kondisi barang (${activeDest})`, imgUrl);
  stopChatCamera();
});

window.addEventListener("storage", (e) => {
  if (e.key === "nabla_courier_roster") syncCourierSelectOptions();
  if (e.key && e.key.startsWith("nabla_chat_")) {
    if (e.key === getChatStorageKey(getSelectedCourierMeta().id)) {
      loadChatMessagesForCurrentCourier();
      if (document.getElementById("courier-chat-modal")?.style.display !== "flex") {
        unreadChatCount++;
        const badge = document.getElementById("courier-chat-badge");
        if (badge) { badge.innerText = unreadChatCount; badge.style.display = "inline-block"; }
      }
    }
  }
});

// --- Broadcast State Masing-Masing Kurir ke Admin ---
function broadcastFleetState() {
  const meta = getSelectedCourierMeta();
  const state = {
    courierId: meta.id,
    courierName: meta.name,
    updatedAt: Date.now(),
    timeStr: new Date().toLocaleTimeString("id-ID", { hour12: false }),
    online: isCourierOnline,
    courierPos,
    targetPos: hasActiveTarget ? targetPos : null,
    isDeliveryStarted,
    activeLabel: document.getElementById("target-address-text")?.innerText || "Standby",
    statusText: document.getElementById("status-text")?.innerText || "Online",
    etaText: document.getElementById("eta-time-val")?.innerText || "-- mnt",
    roadDistText: document.getElementById("road-dist-val")?.innerText || "-- m",
    routeCoords: routeCoords,
    queue: deliveryQueue,
    history: deliveryHistory,
    logs: deliveryLogs.slice(0, 30)
  };
  try {
    const rawMap = localStorage.getItem("nabla_multi_fleet_state");
    const fleetMap = rawMap ? JSON.parse(rawMap) : {};
    fleetMap[meta.id] = state;
    localStorage.setItem("nabla_multi_fleet_state", JSON.stringify(fleetMap));
    localStorage.setItem("nabla_live_fleet_state", JSON.stringify(state));
  } catch (e) {}
  if (syncChannel) syncChannel.postMessage({ type: "FLEET_UPDATE", state });
}

document.getElementById("courier-id-select")?.addEventListener("change", () => {
  loadDeliveryHistory();
  loadDeliveryLogs();
  loadDeliveryQueue();
  broadcastFleetState();
});

// Dengarkan Order dari Admin yang ditujukan ke kurir ini
function handleIncomingDispatch(order) {
  if (!order) return;
  const myId = getSelectedCourierMeta().id;
  if (order.targetCourierId && order.targetCourierId !== "ALL" && order.targetCourierId !== myId) return;
  receiveAdminOffer(order);
}

window.addEventListener("storage", (e) => {
  if (e.key === "nabla_admin_dispatch" && e.newValue) {
    try { handleIncomingDispatch(JSON.parse(e.newValue)); } catch (err) {}
  }
});
if (syncChannel) {
  syncChannel.onmessage = (ev) => {
    if (ev.data && ev.data.type === "ADMIN_DISPATCH") handleIncomingDispatch(ev.data.order);
  };
}

// --- Tab Navigation ---
document.querySelectorAll(".nav-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-section").forEach(s => s.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab)?.classList.add("active");
    if (btn.dataset.tab === "tab-home") setTimeout(() => map.invalidateSize(), 80);
  });
});

// --- Toggle Online ---
const btnOnline = document.getElementById("btn-toggle-online");
btnOnline.addEventListener("click", () => {
  isCourierOnline = !isCourierOnline;
  const dot = document.getElementById("online-dot");
  if (isCourierOnline) {
    btnOnline.classList.add("active");
    btnOnline.innerText = "Online";
    dot.classList.remove("off");
  } else {
    btnOnline.classList.remove("active");
    btnOnline.innerText = "Offline";
    dot.classList.add("off");
  }
  broadcastFleetState();
});

// --- Viewport Mode (Split / AR Full / Peta) ---
const mapStage = document.getElementById("map-stage");
const arStage = document.getElementById("ar-container");
function setViewportMode(mode) {
  document.querySelectorAll(".btn-vp").forEach(b => b.classList.remove("active"));
  if (mode === "ar") {
    document.getElementById("btn-mode-ar").classList.add("active");
    arStage.style.display = "flex";
    arStage.style.flex = "1";
    arStage.style.minHeight = "185px";
    mapStage.style.display = "none";
    mapStage.style.height = "0px";
    mapStage.style.flex = "none";
  } else if (mode === "map") {
    document.getElementById("btn-mode-map").classList.add("active");
    arStage.style.display = "none";
    mapStage.style.display = "block";
    mapStage.style.height = "auto";
    mapStage.style.flex = "1";
  } else {
    document.getElementById("btn-mode-split").classList.add("active");
    arStage.style.display = "flex";
    arStage.style.flex = "1";
    arStage.style.minHeight = "185px";
    mapStage.style.display = "block";
    mapStage.style.flex = "none";
    mapStage.style.height = "135px";
  }
  setTimeout(() => map.invalidateSize(), 210);
}
document.getElementById("btn-mode-split")?.addEventListener("click", () => setViewportMode("split"));
document.getElementById("btn-mode-ar")?.addEventListener("click", () => setViewportMode("ar"));
document.getElementById("btn-mode-map")?.addEventListener("click", () => setViewportMode("map"));

function getStopDisplayTag(index, totalCount) {
  return totalCount === 1 ? "" : `Tujuan #${index + 1}`;
}
function getStopVoiceLabel(index, totalCount) {
  return totalCount === 1 ? "tujuan utama" : `tujuan ke ${index + 1}`;
}

// --- Suara Bahasa Indonesia ---
let voiceEnabled = true;
let announcedArrived = false;
function speakIndonesian(text, force = false) {
  if (!voiceEnabled || !("speechSynthesis" in window)) return;
  if (force) window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "id-ID";
  utter.rate = 1.05;
  window.speechSynthesis.speak(utter);
}

const btnVoice = document.getElementById("btn-voice-toggle");
btnVoice.addEventListener("click", () => {
  voiceEnabled = !voiceEnabled;
  btnVoice.innerText = voiceEnabled ? "ON" : "OFF";
  if (voiceEnabled) speakIndonesian("Navigasi suara aktif.", true);
  else if ("speechSynthesis" in window) window.speechSynthesis.cancel();
});

function formatDurationMinutes(seconds) {
  if (!seconds || seconds <= 0) return "1 mnt";
  const totalMin = Math.max(1, Math.round(seconds / 60));
  if (totalMin < 60) return `${totalMin} mnt`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hrs} jam ${mins} mnt` : `${hrs} jam`;
}

function formatArrivalClock(secondsFromNow) {
  const arrival = new Date(Date.now() + (secondsFromNow || 0) * 1000);
  return arrival.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function updateSendNowButtonUI() {
  if (typeof hasActiveTarget !== "undefined" && !hasActiveTarget) {
    document.querySelectorAll("button").forEach(function(b) {
      if ((b.textContent || "").indexOf("Kirim Sekarang") !== -1) b.style.setProperty("display", "none", "important");
    });
  }
  const btn = document.getElementById("btn-header-send");
  const btnDone = document.getElementById("btn-complete-active-stop");
  const pill = document.getElementById("task-pill-status");
  if (!btn) return;

  if (!hasActiveTarget) {
    btn.style.display = "none";
    if (btnDone) btnDone.style.display = "none";
    if (pill) pill.innerText = "Standby";
    return;
  }
  btn.style.display = "block";
  if (isDeliveryStarted) {
    btn.innerText = "Sedang Dikirim • Ikuti Rute";
    btn.classList.add("running");
    if (pill) pill.innerText = "Dikirim";
    if (btnDone) btnDone.style.display = "block";
  } else {
    btn.innerText = "Kirim Sekarang";
    btn.classList.remove("running");
    if (pill) pill.innerText = (typeof hasActiveTarget !== "undefined" && !hasActiveTarget ? "Standby" : "Siap");
    if (btnDone) btnDone.style.display = "none";
  }
}

function startDeliveryNow() {
  if (!hasActiveTarget || !targetPos) return;
  isDeliveryStarted = true;
  announcedArrived = false;
  updateSendNowButtonUI();

  const rawLabel = document.getElementById("target-address-text").innerText;
  const shortTitle = rawLabel.split(",")[0].trim().replace(/^:\s*/i, "").replace(/^#\d+\s+/, "");
  const voicePrefix = deliveryQueue.length <= 1 ? "tujuan utama, " : "";

  updateNavigation();
  fitMapToRoute();
  speakIndonesian(`Memulai pengiriman menuju ${voicePrefix}${shortTitle}. Ikuti arah panah kamera.`, true);

  const activeIdx = deliveryQueue.findIndex(s => s.id === activeStopId && !s.completed);
  appendDeliveryLog("TRANSIT", ` Mulai Pengiriman: ${shortTitle}`, `Kurir berangkat menuju lokasi tujuan.`, activeIdx !== -1 ? activeIdx + 1 : null);
  showNotificationBubble({
    mode: "transit",
    badgeText: "PENGIRIMAN DIMULAI",
    heading: shortTitle,
    subtext: rawLabel,
    statusLabel: "Proses Sedang Pengiriman",
    autoHideMs: 4500
  });
  broadcastFleetState();
}

document.getElementById("btn-header-send")?.addEventListener("click", startDeliveryNow);
document.getElementById("btn-complete-active-stop")?.addEventListener("click", () => {
  if (activeStopId) {
    completeStopInQueue(activeStopId);
  } else if (hasActiveTarget) {
    const rawLabel = document.getElementById("target-address-text").innerText;
    const parts = rawLabel.split(",");
    addPlaceToQueue({ title: parts[0].trim(), subtitle: parts.slice(1).join(",").trim(), lat: targetPos.lat, lng: targetPos.lng }, false);
    if (deliveryQueue.length > 0) completeStopInQueue(deliveryQueue[deliveryQueue.length - 1].id);
  }
});

// --- Log & Bubble ---
let deliveryLogs = [];
let activeHandoverStopId = null;
let handoverStartTimestamp = null;
let handoverTimerInterval = null;

function formatTimeWIB(dateObj = new Date()) {
  return dateObj.toLocaleTimeString("id-ID", { hour12: false });
}

function loadDeliveryLogs() {
  try { deliveryLogs = JSON.parse(localStorage.getItem(`nabla_logs_${getSelectedCourierMeta().id}`) || "[]"); } catch (e) { deliveryLogs = []; }
  renderLogDrawer();
}

function saveDeliveryLogs() {
  try { localStorage.setItem(`nabla_logs_${getSelectedCourierMeta().id}`, JSON.stringify(deliveryLogs)); } catch (e) {}
  renderLogDrawer();
  broadcastFleetState();
}

function appendDeliveryLog(type, title, detail, stopNumber = null) {
  deliveryLogs.unshift({
    id: Date.now().toString() + Math.random().toString(36).slice(2, 5),
    time: formatTimeWIB(),
    date: new Date().toLocaleDateString("id-ID"),
    type,
    stopNumber,
    title,
    detail
  });
  if (deliveryLogs.length > 100) deliveryLogs.pop();
  saveDeliveryLogs();
}

function renderLogDrawer() {
  const countEl = document.getElementById("log-count");
  const listEl = document.getElementById("log-list");
  if (countEl) countEl.innerText = deliveryLogs.length;
  if (!listEl) return;
  if (!deliveryLogs.length) {
    listEl.innerHTML = '<div style="text-align:center; color:#94a3b8; padding:12px; font-size:0.75rem;">Belum ada log laporan.</div>';
    return;
  }
  listEl.innerHTML = deliveryLogs.map(item => {
    const col = item.type === "ARRIVED" ? "#d97706" : (item.type === "COMPLETED" ? "#059669" : "#6d28d9");
    return `
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:4px solid ${col}; border-radius:9px; padding:7px 9px;">
        <div style="display:flex; justify-content:space-between; font-size:0.73rem;">
          <b style="color:${col};">${item.title}</b>
          <span style="color:#64748b; font-size:0.67rem;">${item.time}</span>
        </div>
        <div style="font-size:0.71rem; color:#334155; margin-top:2px;">${item.detail}</div>
      </div>
    `;
  }).join("");
}

function showNotificationBubble({ mode = "transit", badgeText, heading, subtext, statusLabel, stopIdToComplete = null, autoHideMs = 5000 }) {
  const stack = document.getElementById("delivery-bubble-stack");
  if (!stack) return;
  if (mode === "arrived") stack.querySelectorAll(".arrived-mode").forEach(el => el.remove());

  const card = document.createElement("div");
  card.className = `nabla-bubble-card ${mode === "arrived" ? "arrived-mode" : ""}`;
  const actionBtnHtml = stopIdToComplete
    ? `<button class="btn-bubble-finish" style="margin-top:6px; width:100%; background:#10b981; border:none; color:#fff; padding:6px; border-radius:7px; font-size:0.73rem; font-weight:800; cursor:pointer;"> Selesai Serah Terima</button>`
    : "";

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center;">
      <span style="font-size:0.66rem; font-weight:800; color:#6d28d9;">${badgeText} • ${formatTimeWIB()}</span>
      <button class="btn-close-bubble" style="background:transparent; border:none; color:#64748b; font-weight:800; cursor:pointer;"></button>
    </div>
    <div style="font-size:0.79rem; font-weight:800; margin-top:2px;">${heading}</div>
    <div style="font-size:0.69rem; color:#64748b;">${subtext}</div>
    <div class="bubble-live-status" style="margin-top:4px; font-size:0.69rem; font-weight:800; color:${mode === "arrived" ? "#d97706" : "#6d28d9"};"> ${statusLabel}</div>
    ${actionBtnHtml}
  `;
  card.querySelector(".btn-close-bubble").addEventListener("click", () => card.remove());
  if (stopIdToComplete) {
    card.querySelector(".btn-bubble-finish").addEventListener("click", () => { card.remove(); completeStopInQueue(stopIdToComplete); });
  }
  stack.appendChild(card);
  if (autoHideMs > 0) setTimeout(() => { if (card.parentNode) card.remove(); }, autoHideMs);
  return card;
}

function startHandoverProcessAtCurrentPoint(stopObj, stopNumber) {
  const stopKey = stopObj ? stopObj.id : "single-target";
  if (activeHandoverStopId === stopKey) return;
  activeHandoverStopId = stopKey;
  handoverStartTimestamp = Date.now();
  if (handoverTimerInterval) clearInterval(handoverTimerInterval);

  const labelNum = stopNumber ? (deliveryQueue.length === 1 ? "" : `Tujuan #${stopNumber}`) : "";
  const placeName = stopObj ? stopObj.title : document.getElementById("target-address-text").innerText;
  const placeSub = stopObj ? (stopObj.subtitle || "Titik Pengiriman") : "Lokasi Peta";

  document.getElementById("status-text").innerText = ` Serah Terima (${labelNum})`;
  appendDeliveryLog("ARRIVED", `📍 Tiba di ${labelNum}: ${placeName}`, `Proses sedang pengiriman / serah terima paket.`, stopNumber);

  const bubbleCard = showNotificationBubble({
    mode: "arrived",
    badgeText: `TIBA DI ${labelNum.toUpperCase()}`,
    heading: placeName,
    subtext: placeSub,
    statusLabel: "Proses Sedang Pengiriman (00:00)",
    stopIdToComplete: stopObj ? stopObj.id : null,
    autoHideMs: 0
  });

  handoverTimerInterval = setInterval(() => {
    if (!handoverStartTimestamp || !bubbleCard || !bubbleCard.parentNode) { clearInterval(handoverTimerInterval); return; }
    const elapsedSec = Math.floor((Date.now() - handoverStartTimestamp) / 1000);
    const mm = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
    const ss = String(elapsedSec % 60).padStart(2, "0");
    const liveEl = bubbleCard.querySelector(".bubble-live-status");
    if (liveEl) liveEl.innerText = ` Proses Sedang Pengiriman (${mm}:${ss})`;
  }, 1000);
  broadcastFleetState();
}

document.getElementById("btn-clear-log")?.addEventListener("click", () => { deliveryLogs = []; saveDeliveryLogs(); });
document.getElementById("btn-copy-log")?.addEventListener("click", () => {
  if (!deliveryLogs.length) return;
  navigator.clipboard.writeText(deliveryLogs.slice().reverse().map(l => `[${l.time}] ${l.title} - ${l.detail}`).join("\n")).then(() => alert("Log disalin!"));
});

// --- Jejak Pengiriman & Order Masuk ---
let deliveryHistory = [];
let pendingIncomingOffer = null;

function loadDeliveryHistory() {
  try { deliveryHistory = JSON.parse(localStorage.getItem(`nabla_history_${getSelectedCourierMeta().id}`) || "[]"); } catch (e) { deliveryHistory = []; }
  renderHistoryDrawer();
}

function saveDeliveryHistory() {
  try { localStorage.setItem(`nabla_history_${getSelectedCourierMeta().id}`, JSON.stringify(deliveryHistory)); } catch (e) {}
  renderHistoryDrawer();
  broadcastFleetState();
}

function renderHistoryDrawer() {
  const countEl = document.getElementById("history-count");
  const listEl = document.getElementById("history-list");
  if (countEl) countEl.innerText = deliveryHistory.length;

  let totalDone = 0;
  deliveryHistory.forEach(r => { totalDone += r.stops.length; });
  totalDone += deliveryQueue.filter(s => s.completed).length;
  const statDoneEl = document.getElementById("stat-done-today");
  if (statDoneEl) statDoneEl.innerText = totalDone;

  if (!listEl) return;
  if (!deliveryHistory.length) {
    listEl.innerHTML = '<div style="text-align:center; color:#94a3b8; padding:12px; font-size:0.75rem;">Belum ada arsip Jejak Pengiriman.</div>';
    return;
  }
  listEl.innerHTML = deliveryHistory.map((rec, i) => `
    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:4px solid #10b981; border-radius:9px; padding:8px 10px;">
      <div style="display:flex; justify-content:space-between; font-size:0.74rem; margin-bottom:3px;">
        <b style="color:#059669;"> Sesi #${deliveryHistory.length - i} • ${rec.date}</b>
        <span style="color:#64748b; font-size:0.67rem;">${rec.finishedAt}</span>
      </div>
      ${rec.stops.map((s, idx) => `<div style="font-size:0.71rem; color:#334155;">• ${rec.stops.length === 1 ? ":" : `#${idx + 1}`} <b>${s.title}</b> </div>`).join("")}
    </div>
  `).join("");
}

function openAllDoneSummaryModal() {
  const modal = document.getElementById("all-done-modal");
  const summaryEl = document.getElementById("all-done-summary");
  if (!modal || !summaryEl) return;
  const nowStr = formatTimeWIB();
  const listHtml = deliveryQueue.map((s, idx) =>
    `<div>✅ <b>${deliveryQueue.length === 1 ? "" : `Tujuan #${idx + 1}`}:</b> ${s.title}</div>`
  ).join("");
  summaryEl.innerHTML = `<div style="color:#6d28d9; font-weight:800; margin-bottom:4px;">Selesai pukul ${nowStr} WIB</div>${listHtml}`;
  modal.style.display = "flex";
}

function archiveTodayAndReadyForNextOffer() {
  document.getElementById("all-done-modal").style.display = "none";
  if (deliveryQueue.length > 0) {
    deliveryHistory.unshift({
      id: Date.now().toString(),
      date: new Date().toLocaleDateString("id-ID"),
      finishedAt: formatTimeWIB(),
      stops: deliveryQueue.map(s => ({ title: s.title, subtitle: s.subtitle || "", lat: s.lat, lng: s.lng }))
    });
    saveDeliveryHistory();
    appendDeliveryLog("COMPLETED", ` Jejak Pengiriman Dicatat (${deliveryQueue.length} Titik)`, `Kurir siap menerima order berikutnya.`);
  }
  deliveryQueue = [];
  activeStopId = null;
  relayAnchorPos = null;
  isDeliveryStarted = false;
  saveDeliveryQueue();

  if (lastGpsPos) {
    courierPos = { lat: lastGpsPos.lat, lng: lastGpsPos.lng };
    courierMarker.setLatLng([courierPos.lat, courierPos.lng]);
    if (!hasCenteredInitialGps && typeof map !== "undefined" && map) {
      hasCenteredInitialGps = true;
      map.setView([courierPos.lat, courierPos.lng], 17);
    }
  }
// cancelTarget() dipindah ke akhir boot
  document.getElementById("status-text").innerText = "Online • Siap Terima Order Baru";
  speakIndonesian("Pengiriman selesai dicatat ke Jejak Pengiriman. Anda siap menerima order berikutnya.", true);
  broadcastFleetState();
}

function receiveAdminOffer(order) {
  if (!order) return;
  pendingIncomingOffer = order;
  const distMeters = Math.round(getDistanceMeters(courierPos.lat, courierPos.lng, order.lat, order.lng));
  document.getElementById("incoming-offer-detail").innerHTML = `
    <div><b>Pemesan:</b> ${order.customer || "Pemesan Nabla"}</div>
    <div><b>Tujuan:</b> ${order.title} (${formatShortDistance(distMeters)})</div>
    <div style="color:#64748b; font-size:0.69rem;">${order.subtitle || ""} ${order.note ? `• <i>${order.note}</i>` : ""}</div>
  `;
  document.getElementById("incoming-offer-card").style.display = "flex";
  speakIndonesian(`Tawaran pengiriman baru masuk menuju ${order.title}.`, true);
}

document.getElementById("btn-sim-offer")?.addEventListener("click", () => {
  const samples = [
    { customer: "Pemesan • Kak Rina", title: "Lawang Sewu Semarang", subtitle: "Jl. Pemuda No. 160, Semarang Tengah", lat: -6.9839, lng: 110.4105, note: "Dokumen prioritas" },
    { customer: "Pemesan • Pak Hendra", title: "Stasiun Semarang Tawang", subtitle: "Jl. Taman Tawang No. 1, Semarang Utara", lat: -6.9644, lng: 110.4281, note: "Paket reguler" },
// disabled startup demo:     { customer: "Pemesan • Mbak Dita", title: "Lingkar Coffee Pleburan", subtitle: "Jl. Pleburan Barat No. 26, Semarang Selatan", lat: -6.9946, lng: 110.4237, note: "Titip resepsionis" }
  ];
  receiveAdminOffer(samples[Math.floor(Math.random() * samples.length)]);
});

document.getElementById("btn-accept-offer")?.addEventListener("click", () => {
  if (!pendingIncomingOffer) return;
  const accepted = pendingIncomingOffer;
  pendingIncomingOffer = null;
  document.getElementById("incoming-offer-card").style.display = "none";
  appendDeliveryLog("TRANSIT", `🤝 Terima Order: ${accepted.title}`, `${accepted.customer || "Pemesan"}`);
  isDeliveryStarted = false;
  addPlaceToQueue({ title: accepted.title, subtitle: accepted.subtitle, lat: accepted.lat, lng: accepted.lng }, true);
  speakIndonesian(`Order diterima. Tekan Kirim Sekarang saat siap berangkat menuju ${accepted.title}.`, true);
});
document.getElementById("btn-decline-offer")?.addEventListener("click", () => {
  pendingIncomingOffer = null;
  document.getElementById("incoming-offer-card").style.display = "none";
});

document.getElementById("btn-clear-history")?.addEventListener("click", () => { if (confirm("Hapus arsip Jejak?")) { deliveryHistory = []; saveDeliveryHistory(); } });
document.getElementById("btn-copy-history")?.addEventListener("click", () => {
  if (!deliveryHistory.length) return;
  navigator.clipboard.writeText(deliveryHistory.map((r, i) => `Sesi #${deliveryHistory.length - i} (${r.date} ${r.finishedAt}): ` + r.stops.map(s => s.title).join(", ")).join("\n")).then(() => alert("Jejak disalin!"));
});
document.getElementById("btn-archive-and-ready")?.addEventListener("click", archiveTodayAndReadyForNextOffer);
document.getElementById("btn-close-all-done")?.addEventListener("click", () => { document.getElementById("all-done-modal").style.display = "none"; });

// --- Antrean ---
let deliveryQueue = [];
let activeStopId = null;
let queueMarkersLayer = null;
let editingTargetStopId = null;
let editingDraftLat = null;
let editingDraftLng = null;
let isPickingOnMapForEdit = false;

function createNumberedPinIcon(label, state) {
  return L.divIcon({
    className: "nabla-pin-wrapper",
    html: `<div class="nabla-pin ${state === "done" ? "done-green" : ""}">${label}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13]
  });
}

function loadDeliveryQueue() {
  try { deliveryQueue = JSON.parse(localStorage.getItem(`nabla_queue_${getSelectedCourierMeta().id}`) || "[]"); } catch (e) { deliveryQueue = []; }
  syncActiveStopWithQueue(false);
}

function saveDeliveryQueue() {
  try { localStorage.setItem(`nabla_queue_${getSelectedCourierMeta().id}`, JSON.stringify(deliveryQueue)); } catch (e) {}
  renderQueueUI();
  renderHistoryDrawer();
  broadcastFleetState();
}

function syncActiveStopWithQueue(triggerNavigate = true) {
  const nextPending = deliveryQueue.find(s => !s.completed);
  if (nextPending) {
    const changed = activeStopId !== nextPending.id;
    activeStopId = nextPending.id;
    renderQueueUI();
    if (triggerNavigate && changed) {
      const idx = deliveryQueue.findIndex(s => s.id === nextPending.id);
      const prefixTag = deliveryQueue.length === 1 ? ":" : `#${idx + 1}`;
      selectPlace({ title: `${prefixTag} ${nextPending.title}`, subtitle: nextPending.subtitle, lat: nextPending.lat, lng: nextPending.lng }, false);
    } else if (triggerNavigate) fetchRoadRoute();
  } else {
    activeStopId = null;
    renderQueueUI();
  }
}

function addPlaceToQueue(place, navigateNow = false) {
  const id = Date.now().toString() + Math.random().toString(36).slice(2, 5);
  const cleanTitle = place.title.replace(/^:\s*/i, "").replace(/^#\d+\s+/, "");
  deliveryQueue.push({ id, title: cleanTitle, subtitle: place.subtitle || "", lat: place.lat, lng: place.lng, completed: false });
  saveDeliveryQueue();

  const pendingCount = deliveryQueue.filter(s => !s.completed).length;
  if (navigateNow || pendingCount === 1) {
    activeStopId = id;
    const idx = deliveryQueue.findIndex(s => s.id === id);
    const prefixTag = deliveryQueue.length === 1 ? ":" : `#${idx + 1}`;
    selectPlace({ title: `${prefixTag} ${cleanTitle}`, subtitle: place.subtitle || "", lat: place.lat, lng: place.lng }, false);
    renderQueueUI();
  } else {
    fetchRoadRoute().then(() => fitMapToRoute());
  }
}

function startStopFromQueue(id) {
  const idx = deliveryQueue.findIndex(s => s.id === id);
  if (idx === -1) return;
  const stop = deliveryQueue[idx];
  stop.completed = false;
  activeStopId = id;
  isDeliveryStarted = true;
  updateSendNowButtonUI();
  const prefixTag = deliveryQueue.length === 1 ? ":" : `#${idx + 1}`;
  saveDeliveryQueue();
  selectPlace({ title: `${prefixTag} ${stop.title}`, subtitle: stop.subtitle, lat: stop.lat, lng: stop.lng }, true);
}

function completeStopInQueue(id) {
  const idx = deliveryQueue.findIndex(s => s.id === id);
  if (idx === -1) return;
  const finished = deliveryQueue[idx];
  finished.completed = true;

  activeHandoverStopId = null;
  handoverStartTimestamp = null;
  if (handoverTimerInterval) clearInterval(handoverTimerInterval);
  document.querySelectorAll("#delivery-bubble-stack .arrived-mode").forEach(el => el.remove());

  appendDeliveryLog("COMPLETED", `✅ Selesai ${getStopDisplayTag(idx, deliveryQueue.length)}: ${finished.title}`, `Paket diserahkan di lokasi.`, idx + 1);

  courierPos = { lat: finished.lat, lng: finished.lng };
  relayAnchorPos = { lat: finished.lat, lng: finished.lng };
  courierMarker.setLatLng([courierPos.lat, courierPos.lng]);
  saveDeliveryQueue();

  const nextPending = deliveryQueue.find(s => !s.completed);
  if (nextPending) {
    const nextIdx = deliveryQueue.findIndex(s => s.id === nextPending.id);
    activeStopId = nextPending.id;
    isDeliveryStarted = true;
    updateSendNowButtonUI();
    renderQueueUI();
    speakIndonesian(`${getStopVoiceLabel(idx, deliveryQueue.length)}, ${finished.title}, selesai. Lanjut ${getStopVoiceLabel(nextIdx, deliveryQueue.length)}, ${nextPending.title}.`, true);
    selectPlace({ title: `#${nextIdx + 1} ${nextPending.title}`, subtitle: nextPending.subtitle, lat: nextPending.lat, lng: nextPending.lng }, false);
  } else {
    activeStopId = null;
    isDeliveryStarted = false;
    updateSendNowButtonUI();
    renderQueueUI();
    const doneVoice = deliveryQueue.length === 1
      ? `Tujuan utama, ${finished.title}, selesai. Seluruh pengiriman hari ini telah terkirim!`
      : `Tujuan ke ${idx + 1} selesai. Seluruh pengiriman hari ini telah terkirim!`;
    speakIndonesian(doneVoice, true);
    document.getElementById("status-text").innerText = "Semua Paket Selesai ";
    document.getElementById("ar-marker").style.display = "none";
    document.getElementById("turn-instruction-pill").style.display = "none";
    clearRouteLayers();
    if (map.hasLayer(targetMarker)) map.removeLayer(targetMarker);
    fitMapToRoute();
    openAllDoneSummaryModal();
  }
}

function removeStopFromQueue(id) {
  const targetIdx = deliveryQueue.findIndex(s => s.id === id);
  if (targetIdx === -1) return;
  if (!deliveryQueue[targetIdx].completed) {
    alert(`⚠️ ${getStopDisplayTag(targetIdx, deliveryQueue.length)} belum dikirim! Selesaikan terlebih dahulu.`);
    return;
  }
  deliveryQueue = deliveryQueue.filter(s => s.id !== id);
  if (!deliveryQueue.length) { activeStopId = null; relayAnchorPos = null; saveDeliveryQueue(); cancelTarget(); return; }
  saveDeliveryQueue();
  syncActiveStopWithQueue(true);
}

function clearCompletedStops() {
  const pendingList = deliveryQueue.filter(s => !s.completed);
  if (!deliveryQueue.filter(s => s.completed).length && pendingList.length > 0) {
    alert(`⚠️ Masih ada ${pendingList.length} paket yang belum dikirim!`);
    return;
  }
  deliveryQueue = pendingList;
  relayAnchorPos = null;
  saveDeliveryQueue();
  if (!deliveryQueue.length) { activeStopId = null; cancelTarget(); } else syncActiveStopWithQueue(true);
}

function optimizeDeliveryQueue() {
  const completed = deliveryQueue.filter(s => s.completed);
  const pending = deliveryQueue.filter(s => !s.completed);
  if (pending.length < 2) return;
  const sorted = [];
  let curLat = courierPos.lat, curLng = courierPos.lng;
  while (pending.length) {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < pending.length; i++) {
      const d = getDistanceMeters(curLat, curLng, pending[i].lat, pending[i].lng);
      if (d < bestD) { bestD = d; best = i; }
    }
    const nxt = pending.splice(best, 1)[0];
    sorted.push(nxt);
    curLat = nxt.lat; curLng = nxt.lng;
  }
  deliveryQueue = [...completed, ...sorted];
  saveDeliveryQueue();
  syncActiveStopWithQueue(true);
  fitMapToRoute();
}

function renderQueueUI() {
  const pendingCount = deliveryQueue.filter(s => !s.completed).length;
  const doneCount = deliveryQueue.filter(s => s.completed).length;
  document.getElementById("queue-count").innerText = pendingCount;
  document.getElementById("progress-ratio").innerText = `${doneCount}/${deliveryQueue.length} Selesai`;

  const listEl = document.getElementById("queue-list");
  listEl.innerHTML = "";
  if (queueMarkersLayer) {
    queueMarkersLayer.clearLayers();
    if (deliveryQueue.length > 0) {
      if (map.hasLayer(targetMarker)) map.removeLayer(targetMarker);
      deliveryQueue.forEach((stop, index) => {
        const badgeLabel = deliveryQueue.length === 1 ? "" : index + 1;
        const state = stop.completed ? "done" : (stop.id === activeStopId ? "active" : "pending");
        L.marker([stop.lat, stop.lng], { icon: createNumberedPinIcon(badgeLabel, state) })
          .bindPopup(`<b>${getStopDisplayTag(index, deliveryQueue.length)}:</b> ${stop.title}`)
          .addTo(queueMarkersLayer);
      });
    } else if (hasActiveTarget && targetPos && !map.hasLayer(targetMarker)) targetMarker.addTo(map);
  }

  if (!deliveryQueue.length) {
    listEl.innerHTML = '<div style="text-align:center; color:#94a3b8; padding:12px; font-size:0.75rem;">Belum ada antrean paket.</div>';
    return;
  }
  deliveryQueue.forEach((stop, index) => {
    const badgeLabel = deliveryQueue.length === 1 ? "" : index + 1;
    const isCurrent = !stop.completed && stop.id === activeStopId;
    const item = document.createElement("div");
    item.className = `queue-item ${isCurrent ? "active-stop" : ""} ${stop.completed ? "completed-stop" : ""}`;
    item.innerHTML = `
      <span class="q-num-badge ${stop.completed ? "done" : ""}">${badgeLabel}</span>
      <div style="flex:1; overflow:hidden; cursor:pointer;" class="q-info">
        <div style="font-size:0.77rem; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${stop.title}</div>
        <div style="font-size:0.67rem; color:#64748b;">${stop.completed ? " Terkirim" : getStopDisplayTag(index, deliveryQueue.length)}</div>
      </div>
      <button class="chip-btn btn-done-stop">${stop.completed ? "" : "Selesai"}</button>
      <button class="chip-btn btn-del-stop" style="color:#e11d48;"></button>
    `;
    item.querySelector(".q-info").addEventListener("click", () => startStopFromQueue(stop.id));
    item.querySelector(".btn-done-stop").addEventListener("click", () => { if (!stop.completed) completeStopInQueue(stop.id); });
    item.querySelector(".btn-del-stop").addEventListener("click", () => removeStopFromQueue(stop.id));
    listEl.appendChild(item);
  });
}

document.getElementById("btn-optimize-queue")?.addEventListener("click", optimizeDeliveryQueue);
document.getElementById("btn-clear-done")?.addEventListener("click", clearCompletedStops);

// --- Modal Ubah Lokasi ---
const editModal = document.getElementById("edit-location-modal");
const editSearchInput = document.getElementById("edit-search-input");
const editSuggestions = document.getElementById("edit-suggestions");
const editTitleInput = document.getElementById("edit-title-input");
const editSubtitleInput = document.getElementById("edit-subtitle-input");
const editCoordsLabel = document.getElementById("edit-coords-label");

function openEditLocationModal(stopId = null) {
  editingTargetStopId = stopId;
  editSearchInput.value = "";
  editSuggestions.style.display = "none";
  if (stopId) {
    const idx = deliveryQueue.findIndex(s => s.id === stopId);
    if (idx === -1) return;
    const stop = deliveryQueue[idx];
    document.getElementById("edit-modal-title").innerText = deliveryQueue.length === 1 ? " Ubah " : ` Ubah Tujuan #${idx + 1}`;
    editTitleInput.value = stop.title;
    editSubtitleInput.value = stop.subtitle || "";
    editingDraftLat = stop.lat; editingDraftLng = stop.lng;
  } else {
    if (!hasActiveTarget || !targetPos) return;
    const full = document.getElementById("target-address-text").innerText;
    const parts = full.split(",");
    document.getElementById("edit-modal-title").innerText = " Ubah ";
    editTitleInput.value = parts[0].trim().replace(/^:\s*/i, "");
    editSubtitleInput.value = parts.slice(1).join(",").trim();
    editingDraftLat = targetPos.lat; editingDraftLng = targetPos.lng;
  }
  editCoordsLabel.innerText = `Koordinat: ${editingDraftLat.toFixed(6)}, ${editingDraftLng.toFixed(6)}`;
  editModal.style.display = "flex";
}

let editDebounce = null;
editSearchInput.addEventListener("input", () => {
  clearTimeout(editDebounce);
  const q = editSearchInput.value.trim();
  if (q.length < 3) { editSuggestions.style.display = "none"; return; }
  editDebounce = setTimeout(async () => {
    const places = await fetchSmartPlaces(q);
    editSuggestions.innerHTML = "";
    places.forEach(p => {
      const row = document.createElement("div");
      row.style.cssText = "padding:6px 8px; border-bottom:1px solid #f1f5f9; cursor:pointer; font-size:0.73rem;";
      row.innerHTML = `<b>📍 ${p.title}</b><br><span style="color:#64748b;">${p.subtitle}</span>`;
      row.addEventListener("click", () => {
        editTitleInput.value = p.title; editSubtitleInput.value = p.subtitle;
        editingDraftLat = p.lat; editingDraftLng = p.lng;
        editCoordsLabel.innerText = `Koordinat: ${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;
        editSuggestions.style.display = "none";
      });
      editSuggestions.appendChild(row);
    });
    editSuggestions.style.display = places.length ? "block" : "none";
  }, 300);
});

document.getElementById("btn-edit-pick-map")?.addEventListener("click", () => { editModal.style.display = "none"; isPickingOnMapForEdit = true; alert("Klik titik baru di peta."); });
async function applyEditedLocation(newTitle, newSubtitle, newLat, newLng) {
  if (editingTargetStopId) {
    const idx = deliveryQueue.findIndex(s => s.id === editingTargetStopId);
    if (idx !== -1) {
      deliveryQueue[idx].title = newTitle || deliveryQueue[idx].title;
      deliveryQueue[idx].subtitle = newSubtitle;
      deliveryQueue[idx].lat = newLat; deliveryQueue[idx].lng = newLng;
      saveDeliveryQueue();
      const prefixTag = deliveryQueue.length === 1 ? ":" : `#${idx + 1}`;
      await selectPlace({ title: `${prefixTag} ${deliveryQueue[idx].title}`, subtitle: newSubtitle, lat: newLat, lng: newLng }, false);
    }
  } else {
    await selectPlace({ title: newTitle || "", subtitle: newSubtitle, lat: newLat, lng: newLng }, false);
  }
}
document.getElementById("btn-save-edit")?.addEventListener("click", async () => { if (editingDraftLat !== null) { editModal.style.display = "none"; await applyEditedLocation(editTitleInput.value.trim(), editSubtitleInput.value.trim(), editingDraftLat, editingDraftLng); } });
document.getElementById("btn-cancel-edit")?.addEventListener("click", () => { editModal.style.display = "none"; });
document.getElementById("btn-close-edit-x")?.addEventListener("click", () => { editModal.style.display = "none"; });
document.getElementById("btn-edit-current-target")?.addEventListener("click", () => openEditLocationModal(activeStopId));

// --- Peta Leaflet & Geocoding ---
const DEFAULT_POIS = [
// disabled startup demo:   { title: "Lingkar Coffee & Idea (Pleburan)", subtitle: "Jl. Pleburan Barat No. 26, Semarang Selatan", lat: -6.9946, lng: 110.4237 },
// disabled demo:   
  { title: "Stasiun Semarang Tawang", subtitle: "Jl. Taman Tawang No. 1, Semarang Utara", lat: -6.9644, lng: 110.4281 },
  { title: "Lawang Sewu Semarang", subtitle: "Jl. Pemuda No. 160, Sekayu, Semarang Tengah", lat: -6.9839, lng: 110.4105 }
];

function getSavedPois() {
  try { return [...JSON.parse(localStorage.getItem("nabla_saved_places") || "[]"), ...DEFAULT_POIS]; } catch (e) { return [...DEFAULT_POIS]; }
}

function saveCurrentTargetToDirectory() {
  if (!hasActiveTarget || !targetPos) return;
  const currentLabel = document.getElementById("target-address-text").innerText;
  const customName = prompt("Nama lokasi untuk disimpan:", currentLabel);
  if (!customName || !customName.trim()) return;
  try {
    const list = JSON.parse(localStorage.getItem("nabla_saved_places") || "[]");
    list.unshift({ title: customName.trim(), subtitle: currentLabel, lat: targetPos.lat, lng: targetPos.lng, saved: true });
    localStorage.setItem("nabla_saved_places", JSON.stringify(list));
    alert(`"${customName.trim()}" tersimpan!`);
  } catch (e) {}
}

const _initLat = (courierPos && typeof courierPos.lat === "number" && !isNaN(courierPos.lat)) ? courierPos.lat : -6.9932;
const _initLng = (courierPos && typeof courierPos.lng === "number" && !isNaN(courierPos.lng)) ? courierPos.lng : 110.4203;
const map = L.map("map", { zoomControl: false }).setView([_initLat, _initLng], 16);
setTimeout(() => map.invalidateSize(), 350);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OSM" }).addTo(map);
queueMarkersLayer = L.layerGroup().addTo(map);

const courierMarker = L.circleMarker([courierPos.lat, courierPos.lng], {
  radius: 8, color: "#ffffff", weight: 2.5, fillColor: "#10b981", fillOpacity: 1
}).addTo(map);
const targetMarker = L.marker(targetPos ? [targetPos.lat, targetPos.lng] : [0, 0]);
const roadOutlinePolyline = L.polyline([], { color: "#ffffff", weight: 6, opacity: 0.9 }).addTo(map);
const roadPolyline = L.polyline([], { color: "#6d28d9", weight: 4, opacity: 0.95 }).addTo(map);

function clearRouteLayers() {
  routeCoords = [];
  routeSteps = [];
  roadOutlinePolyline.setLatLngs([]);
  roadPolyline.setLatLngs([]);
}

function fitMapToRoute() {
  const points = [[courierPos.lat, courierPos.lng]];
  if (deliveryQueue.length > 0) deliveryQueue.forEach(s => points.push([s.lat, s.lng]));
  else if (hasActiveTarget && targetPos) points.push([targetPos.lat, targetPos.lng]);
  if (routeCoords.length > 0) routeCoords.forEach(c => points.push(c));
  if (points.length <= 1) { map.setView([courierPos.lat, courierPos.lng], 17); return; }
  map.fitBounds(L.latLngBounds(points), { padding: [25, 25], maxZoom: 17 });
}

function cancelTarget() {
  stopSimulation();
  hasActiveTarget = false;
  isDeliveryStarted = false;
  updateSendNowButtonUI();
  targetPos = null;
  clearRouteLayers();
  if (map.hasLayer(targetMarker)) map.removeLayer(targetMarker);
  document.getElementById("ar-marker").style.display = "none";
  document.getElementById("turn-instruction-pill").style.display = "none";
  document.getElementById("target-address-text").innerText = "Belum ada tujuan dipilih";
  document.getElementById("road-dist-val").innerText = "-- m";
  document.getElementById("eta-time-val").innerText = "-- mnt";
  document.getElementById("bearing-val").innerText = "--";
  document.getElementById("status-text").innerText = "Standby • Pilih Tujuan";
  map.setView([courierPos.lat, courierPos.lng], 17);
  broadcastFleetState();
}

function activateTargetUI(lat, lng) {
  hasActiveTarget = true;
  targetPos = { lat, lng };
  announcedArrived = false;
  updateSendNowButtonUI();
  if (deliveryQueue.length === 0) {
    if (!map.hasLayer(targetMarker)) targetMarker.addTo(map);
    targetMarker.setLatLng([lat, lng]);
  } else if (map.hasLayer(targetMarker)) map.removeLayer(targetMarker);
  document.getElementById("ar-marker").style.display = "flex";
}

function getDistanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const r = 6371000;
  const dPhi = toRad(lat2 - lat1), dLambda = toRad(lng2 - lng1);
  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLambda / 2) ** 2;
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatShortDistance(meters) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

async function fetchReverseAddressParts(lat, lng) {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${lat}&lon=${lng}`);
    const data = await res.json();
    if (data && data.address) {
      const a = data.address;
      return { title: a.road || a.pedestrian || a.amenity || "Titik Peta", subtitle: [a.suburb || a.village, a.city_district || a.city].filter(Boolean).join(", ") };
    }
  } catch (e) {}
  return { title: "Titik Peta", subtitle: `${lat.toFixed(5)}, ${lng.toFixed(5)}` };
}

async function resolveAddressName(lat, lng) {
  const parts = await fetchReverseAddressParts(lat, lng);
  document.getElementById("target-address-text").innerText = [parts.title, parts.subtitle].filter(Boolean).join(", ");
  broadcastFleetState();
}

async function fetchSmartPlaces(rawInput) {
  const direct = rawInput.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (direct) {
    const lat = parseFloat(direct[1]), lng = parseFloat(direct[2]);
    return [{ title: "Koordinat GPS", subtitle: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng, dist: getDistanceMeters(courierPos.lat, courierPos.lng, lat, lng), source: "GPS" }];
  }
  const q = `${rawInput} ${currentCityContext}`;
  const results = [];
  for (const poi of getSavedPois()) {
    if (`${poi.title} ${poi.subtitle}`.toLowerCase().includes(rawInput.toLowerCase())) {
      results.push({ ...poi, dist: getDistanceMeters(courierPos.lat, courierPos.lng, poi.lat, poi.lng), source: "Tersimpan" });
    }
  }
  try {
    const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${courierPos.lat}&lon=${courierPos.lng}&limit=6`);
    const data = await res.json();
    if (data && data.features) {
      for (const f of data.features) {
        const p = f.properties;
        const lat = f.geometry.coordinates[1], lng = f.geometry.coordinates[0];
        results.push({
          title: p.name || p.street || rawInput,
          subtitle: [p.street, p.district || p.suburb, p.city].filter(Boolean).join(", "),
          lat, lng, dist: getDistanceMeters(courierPos.lat, courierPos.lng, lat, lng), source: "Peta"
        });
      }
    }
  } catch (e) {}
  return results.slice(0, 8);
}

const addressInput = document.getElementById("address-input");
const btnClearInput = document.getElementById("btn-clear-input");
const suggestionsBox = document.getElementById("suggestions-box");
let debounceTimer = null;

async function selectPlace(place, speak = false) {
  stopSimulation();
  suggestionsBox.style.display = "none";
  addressInput.value = place.title.replace(/^:\s*/i, "");
  btnClearInput.style.display = "block";
  activateTargetUI(place.lat, place.lng);
  document.getElementById("target-address-text").innerText = place.subtitle ? `${place.title}, ${place.subtitle}` : place.title;
  updateSendNowButtonUI();
  renderQueueUI();
  await fetchRoadRoute();
  updateNavigation();
  fitMapToRoute();
  broadcastFleetState();
  if (speak && isDeliveryStarted) speakIndonesian(`Rute menuju ${place.title} siap.`, true);
}

addressInput.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  const q = addressInput.value.trim();
  btnClearInput.style.display = q.length > 0 ? "block" : "none";
  if (q.length < 3) { suggestionsBox.style.display = "none"; return; }
  debounceTimer = setTimeout(async () => {
    const places = await fetchSmartPlaces(q);
    suggestionsBox.innerHTML = "";
    places.forEach(place => {
      const div = document.createElement("div");
      div.className = "suggestion-item";
      div.innerHTML = `
        <div class="sug-main">
          <span class="sug-title">📍 ${place.title}<span class="tag-src">${place.source}</span></span>
          <span class="sug-sub">${place.subtitle} (${formatShortDistance(place.dist)})</span>
        </div>
        <button class="chip-btn">+ Paket</button>
      `;
      div.querySelector(".sug-main").addEventListener("click", () => { isDeliveryStarted = false; selectPlace(place, false); });
      div.querySelector("button").addEventListener("click", (e) => { e.stopPropagation(); suggestionsBox.style.display = "none"; addPlaceToQueue(place, false); });
      suggestionsBox.appendChild(div);
    });
    suggestionsBox.style.display = places.length ? "block" : "none";
  }, 300);
});

btnClearInput.addEventListener("click", () => { addressInput.value = ""; btnClearInput.style.display = "none"; suggestionsBox.style.display = "none"; });
document.getElementById("btn-cancel-target")?.addEventListener("click", cancelTarget);
document.getElementById("btn-save-target")?.addEventListener("click", saveCurrentTargetToDirectory);
document.getElementById("btn-add-current-queue")?.addEventListener("click", () => {
  if (!hasActiveTarget || !targetPos) return;
  const full = document.getElementById("target-address-text").innerText;
  const parts = full.split(",");
  addPlaceToQueue({ title: parts[0].trim(), subtitle: parts.slice(1).join(",").trim(), lat: targetPos.lat, lng: targetPos.lng }, false);
});

async function executeSearch() {
  const query = addressInput.value.trim();
  if (!query) return;
  const places = await fetchSmartPlaces(query);
  if (places.length) { isDeliveryStarted = false; await selectPlace(places[0], false); }
}
document.getElementById("btn-search")?.addEventListener("click", executeSearch);
addressInput.addEventListener("keydown", (e) => { if (e.key === "Enter") executeSearch(); });
document.getElementById("btn-fit")?.addEventListener("click", fitMapToRoute);

map.on("click", async (e) => {
  stopSimulation();
  const { lat, lng } = e.latlng;
  if (isPickingOnMapForEdit) { isPickingOnMapForEdit = false; const p = await fetchReverseAddressParts(lat, lng); await applyEditedLocation(p.title, p.subtitle, lat, lng); return; }
  isDeliveryStarted = false;
  updateSendNowButtonUI();
  activateTargetUI(lat, lng);
  resolveAddressName(lat, lng);
  fetchRoadRoute();
  updateNavigation();
});

// --- Simulasi & Kompas ---
document.getElementById("compass-slider")?.addEventListener("input", (e) => {
  deviceHeading = Number(e.target.value);
  document.getElementById("heading-val").innerText = deviceHeading;
  updateArrowPosition();
});

const btnSim = document.getElementById("btn-simulate");
btnSim.addEventListener("click", () => { if (hasActiveTarget) { simInterval ? stopSimulation() : startSimulation(); } });

function startSimulation() {
  if (routeCoords.length < 2) return;
  if (!isDeliveryStarted) { isDeliveryStarted = true; updateSendNowButtonUI(); }
  if (simIndex >= routeCoords.length - 1) { simIndex = 0; courierPos = { lat: routeCoords[0][0], lng: routeCoords[0][1] }; }
  btnSim.innerText = "Stop";
  speakIndonesian("Simulasi perjalanan dimulai.", true);

  simInterval = setInterval(() => {
    simIndex++;
    if (simIndex >= routeCoords.length) { stopSimulation(); return; }
    const prev = courierPos;
    courierPos = { lat: routeCoords[simIndex][0], lng: routeCoords[simIndex][1] };
    courierMarker.setLatLng([courierPos.lat, courierPos.lng]);
    map.panTo([courierPos.lat, courierPos.lng]);
    deviceHeading = Math.round(calculateFallbackNav(prev.lat, prev.lng, courierPos.lat, courierPos.lng).bearing_degrees);
    document.getElementById("heading-val").innerText = deviceHeading;
    document.getElementById("compass-slider").value = deviceHeading;
    updateNavigation();
    broadcastFleetState();
  }, 650);
}

function stopSimulation() {
  if (simInterval) { clearInterval(simInterval); simInterval = null; }
  btnSim.innerText = "Sim";
}

function formatIndonesianManeuver(step) {
  if (!step || !step.maneuver) return "";
  const mod = step.maneuver.modifier || "";
  const road = step.name ? ` ke ${step.name}` : "";
  if (step.maneuver.type === "arrive") return "Tiba di tujuan Anda";
  if (mod.includes("left")) return `Belok kiri${road}`;
  if (mod.includes("right")) return `Belok kanan${road}`;
  return `Lurus terus${road}`;
}

let latestRoadDistanceMeters = null;
async function fetchRoadRoute() {
  if (!hasActiveTarget || !targetPos) return;
  const pill = document.getElementById("turn-instruction-pill");
  const pendingStops = deliveryQueue.filter(s => !s.completed);
  const waypoints = [{ lat: courierPos.lat, lng: courierPos.lng }];
  if (pendingStops.length > 0) pendingStops.forEach(s => waypoints.push({ lat: s.lat, lng: s.lng }));
  else waypoints.push({ lat: targetPos.lat, lng: targetPos.lng });

  const coordString = waypoints.map(w => `${w.lng},${w.lat}`).join(";");
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson&steps=true`);
    const data = await res.json();
    if (data.routes && data.routes.length > 0) {
      const route = data.routes[0];
      const legs = route.legs || [];
      routeCoords = route.geometry.coordinates.map(c => [c[1], c[0]]);
      roadOutlinePolyline.setLatLngs(routeCoords);
      roadPolyline.setLatLngs(routeCoords);
      simIndex = 0;

      const activeLegDist = legs[0] ? Math.round(legs[0].distance) : Math.round(route.distance);
      latestRoadDistanceMeters = activeLegDist;
      const activeLegDur = legs[0] ? legs[0].duration : route.duration;
      document.getElementById("road-dist-val").innerText = formatShortDistance(activeLegDist);
      document.getElementById("eta-time-val").innerText = `${formatDurationMinutes(activeLegDur)} (${formatArrivalClock(activeLegDur)})`;

      const summaryEl = document.getElementById("queue-eta-summary");
      if (summaryEl) summaryEl.innerText = `${waypoints.length - 1} Titik • Total ${formatShortDistance(route.distance)} • ±${formatDurationMinutes(route.duration)}`;

      routeSteps = (legs[0] && legs[0].steps) ? legs[0].steps : [];
      if (routeSteps.length > 1) {
        pill.innerText = `${formatIndonesianManeuver(routeSteps[1])}`;
        pill.style.display = "block";
      } else pill.style.display = "none";
    }
  } catch (err) {
    latestRoadDistanceMeters = null;
    routeCoords = [[courierPos.lat, courierPos.lng], [targetPos.lat, targetPos.lng]];
    roadOutlinePolyline.setLatLngs(routeCoords);
    roadPolyline.setLatLngs(routeCoords);
  }
  updateNavigation();
  broadcastFleetState();
}

function checkVoiceGuidance(distMeters) {
  if (!isDeliveryStarted) return;
  const pill = document.getElementById("turn-instruction-pill");
  if (distMeters <= 15 && !announcedArrived) {
    announcedArrived = true;
    pill.innerText = " Tiba di tujuan — Proses serah terima...";
    pill.style.display = "block";
    speakIndonesian(deliveryQueue.length <= 1 ? "Anda telah tiba di tujuan utama. Memulai proses pengiriman paket." : "Anda telah tiba di titik tujuan. Memulai proses pengiriman paket.", true);
    const activeIdx = deliveryQueue.findIndex(s => s.id === activeStopId && !s.completed);
    startHandoverProcessAtCurrentPoint(activeIdx !== -1 ? deliveryQueue[activeIdx] : null, activeIdx !== -1 ? activeIdx + 1 : null);
  }
}

function calculateFallbackNav(cLat, cLng, tLat, tLng) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;
  const r = 6371000;
  const phi1 = toRad(cLat), phi2 = toRad(tLat);
  const dPhi = toRad(tLat - cLat), dLambda = toRad(tLng - cLng);
  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  const dist = r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const bearing = (toDeg(Math.atan2(y, x)) + 360) % 360;
  return {
    distance_meters: Math.round(dist * 10) / 10,
    bearing_degrees: Math.round(bearing * 10) / 10,
    status: dist <= 15 ? "Tiba di Tujuan!" : "Menuju Lokasi Pengiriman"
  };
}

function showSimulatedHouse() {
  const video = document.getElementById("camera-feed");
  const container = document.getElementById("ar-container");
  video.style.display = "none";
  const streetSvg = encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#bae6fd"/>
        </linearGradient>
        <linearGradient id="road" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#475569"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
      </defs>
      <rect width="800" height="240" fill="url(#sky)"/>
      <rect y="235" width="800" height="215" fill="#86efac"/>
      <polygon points="340,235 460,235 680,450 120,450" fill="url(#road)"/>
      <line x1="400" y1="245" x2="400" y2="450" stroke="#facc15" stroke-width="5" stroke-dasharray="22,18"/>
      <rect x="130" y="145" width="140" height="95" rx="4" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
      <polygon points="120,145 200,95 280,145" fill="#dc2626"/>
      <rect x="182" y="185" width="32" height="55" fill="#78350f"/>
      <rect x="540" y="130" width="150" height="110" rx="4" fill="#e0e7ff" stroke="#4f46e5" stroke-width="2"/>
      <polygon points="530,130 615,80 700,130" fill="#4338ca"/>
      <rect x="595" y="180" width="36" height="60" fill="#312e81"/>
    </svg>
  `);
  container.style.backgroundImage = `url("data:image/svg+xml,${streetSvg}")`;
  container.style.backgroundSize = "cover";
  container.style.backgroundPosition = "center";
}

async function startCamera() {
  if (isTauri) { showSimulatedHouse(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    document.getElementById("camera-feed").srcObject = stream;
  } catch (err) { showSimulatedHouse(); }
}

function updateNavigation() {
  if (!hasActiveTarget || !targetPos) return;
  const res = calculateFallbackNav(courierPos.lat, courierPos.lng, targetPos.lat, targetPos.lng);
  targetBearing = res.bearing_degrees;

  const displayDist = (simInterval || latestRoadDistanceMeters === null)
    ? formatShortDistance(res.distance_meters)
    : formatShortDistance(latestRoadDistanceMeters);

  const activeIdx = deliveryQueue.findIndex(s => s.id === activeStopId && !s.completed);
  const labelPrefix = activeIdx !== -1 ? (deliveryQueue.length === 1 ? "" : `#${activeIdx + 1} Tujuan`) : "";
  document.getElementById("marker-dist").innerText = `${labelPrefix} (${displayDist})`;
  document.getElementById("bearing-val").innerText = `${res.bearing_degrees}`;
  document.getElementById("status-text").innerText = isDeliveryStarted ? res.status : "";

  checkVoiceGuidance(res.distance_meters);
  updateArrowPosition();
}

function updateArrowPosition() {
  if (!hasActiveTarget) return;
  const markerEl = document.getElementById("ar-marker");
  let diff = ((targetBearing - deviceHeading + 540) % 360) - 180;
  let screenPercent = Math.max(15, Math.min(85, 50 + (diff / 30) * 50));
  
}

document.getElementById("btn-compass")?.addEventListener("click", () => {
  window.addEventListener("deviceorientationabsolute", (e) => {
    if (e.alpha !== null) {
      deviceHeading = Math.round(360 - e.alpha);
      document.getElementById("heading-val").innerText = deviceHeading;
      updateArrowPosition();
    }
  }, true);
  document.getElementById("btn-compass").innerText = "Aktif";
});

if ("geolocation" in navigator) {
  navigator.geolocation.watchPosition((pos) => {
    if (!simInterval) {
      courierPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      lastGpsPos = courierPos;
      courierMarker.setLatLng([courierPos.lat, courierPos.lng]);
      updateNavigation();
      broadcastFleetState();
    }
  }, () => {}, { enableHighAccuracy: true });
}

loadDeliveryHistory();
loadDeliveryLogs();
loadDeliveryQueue();
updateSendNowButtonUI();
startCamera();
if (deliveryQueue.length > 0) {
  if (deliveryQueue.every(s => s.completed)) openAllDoneSummaryModal();
  else syncActiveStopWithQueue(true);
} else {
  resolveAddressName(targetPos.lat, targetPos.lng);
  fetchRoadRoute();
  updateNavigation();
  fitMapToRoute();
}
broadcastFleetState();


window.printCourierReceipt = function(idx) {
  const item = deliveryHistory[idx];
  if (!item) return;
  const meta = getSelectedCourierMeta();
  const stopsText = (item.stops || []).map((s, i) => `${i + 1}. ${s.title}`).join("<br>");
  const w = window.open("", "_blank", "width=420,height=600");
  if (!w) { alert("Izinkan pop-up untuk mencetak struk."); return; }
  w.document.write(`
    <html><head><title>Struk Pengiriman Nabla</title></head>
    <body style="font-family:'Courier New',monospace; padding:20px; color:#0f172a;">
      <div style="max-width:340px; margin:auto; border:1.5px dashed #64748b; padding:16px; border-radius:8px;">
        <div style="text-align:center; border-bottom:1px dashed #cbd5e1; padding-bottom:8px; margin-bottom:10px;">
          <b style="font-size:16px;">NABLA EXPRESS</b><br>
          <span style="font-size:11px;">Bukti Pengiriman Kurir</span>
        </div>
        <div style="font-size:12px; line-height:1.6;">
          <div><b>Tanggal:</b> ${item.date || new Date().toLocaleDateString("id-ID")}</div>
          <div><b>Selesai:</b> ${item.finishedAt || "-"}</div>
          <div><b>Kurir:</b> ${meta.name}</div>
          <div><b>Jarak Tempuh:</b> ${item.totalDistText || "-"}</div>
          <hr style="border:none; border-top:1px dashed #cbd5e1; margin:8px 0;">
          <div><b>Daftar Tujuan Terkirim:</b><br>${stopsText || "-"}</div>
        </div>
        <div style="margin-top:18px; display:flex; justify-content:space-between; font-size:11px; text-align:center;">
          <div>Kurir<br><br><br>(${meta.name.split("(")[0].trim()})</div>
          <div>Penerima<br><br><br>(______________)</div>
        </div>
      </div>
      <script>window.onload = function() { window.print(); };</script>
    </body></html>
  `);
  w.document.close();
};

document.getElementById("btn-print-latest-jejak")?.addEventListener("click", () => {
  if (!deliveryHistory || deliveryHistory.length === 0) {
    alert("Belum ada riwayat pengiriman selesai untuk dicetak.");
    return;
  }
  window.printCourierReceipt(0);
});

function handleCourierPickedFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(ev) {
    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement("canvas");
      const maxW = 640;
      const scale = img.width > maxW ? maxW / img.width : 1;
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
      const activeDest = document.getElementById("target-address-text")?.innerText || "Pengiriman Aktif";
      sendCourierChatMessage(`📎 Foto bukti paket (${activeDest})`, dataUrl);
      if (typeof stopChatCamera === "function") stopChatCamera();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

document.getElementById("btn-courier-pick-file-direct")?.addEventListener("click", () => {
  document.getElementById("courier-chat-file-direct")?.click();
});
document.getElementById("btn-courier-box-pick-file")?.addEventListener("click", () => {
  document.getElementById("courier-chat-file-direct")?.click();
});
document.getElementById("courier-chat-file-direct")?.addEventListener("change", (e) => {
  handleCourierPickedFile(e.target.files?.[0]);
  e.target.value = "";
});














// ============================================================================
// NABLA ALWAYS-LIVE AR MARKER ENGINE (SLIDER + MAGNETOMETER + FALLBACK)
// ============================================================================
(function initAlwaysLiveNablaAR() {
  let hasAbs = false;
  let sinSum = 0;
  let cosSum = 1;
  let sensorActive = false;
  let smoothPx = 0;
  let prevTime = performance.now();

  function angleDelta(target, current) {
    return ((target - current + 540) % 360) - 180;
  }

  function onHeading(deg) {
    if (typeof deg !== "number" || isNaN(deg)) return;
    const orient = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    const norm = (deg + orient + 360) % 360;
    const rad = (norm * Math.PI) / 180;

    if (!sensorActive) {
      sinSum = Math.sin(rad);
      cosSum = Math.cos(rad);
      sensorActive = true;
    } else {
      const prevDeg = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
      const speed = Math.abs(angleDelta(norm, prevDeg));
      const alpha = Math.min(0.25, Math.max(0.08, 0.07 + speed * 0.005));
      sinSum += (Math.sin(rad) - sinSum) * alpha;
      cosSum += (Math.cos(rad) - cosSum) * alpha;
    }
  }

  function attachSensors() {
    window.addEventListener("deviceorientationabsolute", function(e) {
      if (typeof e.alpha === "number" && !isNaN(e.alpha)) {
        if (e.alpha === 0 && e.beta === 0 && e.gamma === 0) return;
        hasAbs = true;
        onHeading((360 - e.alpha) % 360);
      }
    }, true);

    window.addEventListener("deviceorientation", function(e) {
      if (hasAbs && e.absolute !== true) return;
      if (typeof e.webkitCompassHeading === "number" && !isNaN(e.webkitCompassHeading)) {
        onHeading(e.webkitCompassHeading);
      } else if (typeof e.alpha === "number" && !isNaN(e.alpha)) {
        if (e.alpha === 0 && e.beta === 0 && e.gamma === 0) return;
        onHeading((360 - e.alpha) % 360);
      }
    }, true);
  }

  attachSensors();

  // Minta izin sensor jika browser mewajibkan gesture pengguna
  document.addEventListener("click", function() {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      DeviceOrientationEvent.requestPermission().then(function(state) {
        if (state === "granted") attachSensors();
      }).catch(function() {});
    }
  }, { passive: true });

  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    const pin = document.getElementById("ar-marker");
    const bearingEl = document.getElementById("bearing-val");
    const headingEl = document.getElementById("heading-val");
    const slider = document.querySelector('input[type="range"]');
    const stage = pin ? pin.parentElement : null;

    if (pin && stage) {
      pin.style.setProperty("transition", "none", "important");
      pin.style.setProperty("left", "50%", "important");
      pin.style.setProperty("right", "auto", "important");
      pin.style.setProperty("margin-left", "0px", "important");
      pin.style.willChange = "transform";

      // Tentukan camHeading dari sensor kompas jika aktif & mengirim data, jika tidak pakai slider atau #heading-val
      let camHeading = 0;
      const hudHeading = headingEl ? parseFloat(headingEl.textContent) : NaN;
      const sliderVal = slider ? parseFloat(slider.value) : NaN;

      if (sensorActive) {
        camHeading = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
        if (headingEl) headingEl.textContent = Math.round(camHeading);
        if (slider && document.activeElement !== slider) {
          slider.value = Math.round(camHeading);
        }
      } else if (!isNaN(sliderVal)) {
        camHeading = sliderVal;
        if (headingEl) headingEl.textContent = Math.round(camHeading);
      } else if (!isNaN(hudHeading)) {
        camHeading = hudHeading;
      }

      // Ambil arah tujuan dari #bearing-val (jika masih "--", default ke 0° Utara agar tetap bisa diuji)
      let targetDeg = bearingEl ? parseFloat(bearingEl.textContent) : NaN;
      if (isNaN(targetDeg)) targetDeg = 0;

      const diff = angleDelta(targetDeg, camHeading);
      const halfFOV = 35;
      const clamped = Math.max(-halfFOV, Math.min(halfFOV, diff));

      const stageWidth = stage.clientWidth || window.innerWidth;
      const maxPx = Math.max(90, (stageWidth / 2) - 55);
      const goalPx = (clamped / halfFOV) * maxPx;

      const factor = 1 - Math.exp(-14 * dt);
      let move = (goalPx - smoothPx) * factor;
      const cap = 620 * dt;
      if (Math.abs(move) > cap) move = Math.sign(move) * cap;
      smoothPx += move;

      pin.style.setProperty("transform", "translate3d(calc(-50% + " + smoothPx.toFixed(2) + "px), 0, 0)", "important");
    }

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();


// ============================================================================
// NABLA REAL-TIME GPS AUTO-CENTER & CLEAN STANDBY ON STARTUP
// ============================================================================
(function initLiveGpsAndCleanStandby() {
  var didStartupReset = false;

  function triggerCleanStandbyIfDemo() {
    if (didStartupReset) return;
    var bodyText = document.body ? document.body.innerText : "";
    var isDemoOrUnwantedInit =
      bodyText.indexOf("Titik Peta") !== -1 ||
      bodyText.indexOf("-6.99120") !== -1 ||
      bodyText.indexOf("Mentri Supeno") !== -1 ||
      bodyText.indexOf("Simpang Lima") !== -1;

    if (isDemoOrUnwantedInit) {
      var cancelBtn = Array.from(document.querySelectorAll("button")).find(function(b) {
        return b.textContent && b.textContent.trim().indexOf("Batal") !== -1;
      });
      if (cancelBtn) {
        didStartupReset = true;
        cancelBtn.click();
      }
    }
  }

  function applyLivePosition(lat, lng) {
    try { localStorage.setItem("nabla_last_gps", JSON.stringify({ lat: lat, lng: lng })); } catch (e) {}
    if (typeof courierPos !== "undefined" && courierPos) { courierPos.lat = lat; courierPos.lng = lng; }
    if (typeof currentLat !== "undefined") currentLat = lat;
    if (typeof currentLng !== "undefined") currentLng = lng;

    if (typeof userMarker !== "undefined" && userMarker && typeof userMarker.setLatLng === "function") {
      userMarker.setLatLng([lat, lng]);
    }

    if (typeof map !== "undefined" && map && typeof map.setView === "function" && !window.__nablaMapCentered) {
      map.setView([lat, lng], 17);
      window.__nablaMapCentered = true;
    }

    triggerCleanStandbyIfDemo();
  }

  // Jalankan reset demo segera setelah DOM siap (tanpa menunggu GPS)
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function() {
      setTimeout(triggerCleanStandbyIfDemo, 120);
    });
  } else {
    setTimeout(triggerCleanStandbyIfDemo, 120);
  }

  if ("geolocation" in navigator) {
    navigator.geolocation.getCurrentPosition(
      function(pos) { applyLivePosition(pos.coords.latitude, pos.coords.longitude); },
      function() { triggerCleanStandbyIfDemo(); },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
    navigator.geolocation.watchPosition(
      function(pos) { applyLivePosition(pos.coords.latitude, pos.coords.longitude); },
      function() {},
      { enableHighAccuracy: true, maximumAge: 2000 }
    );
  }
})();


// ============================================================================
// NABLA STANDBY BANNER & HUD CLEANER
// ============================================================================
(function guardStandbyBanner() {
  setInterval(function() {
    var bearingEl = document.getElementById("bearing-val");
    var isStandby = !bearingEl || isNaN(parseFloat(bearingEl.textContent));
    // Cari pita instruksi ungu di layar AR
    var candidates = document.querySelectorAll("div, p, span");
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.children.length === 0 && el.textContent) {
        var t = el.textContent.trim();
        if (t.indexOf("Mentri Supeno") !== -1) {
          el.textContent = "";
        }
        if (isStandby && /^2 mnt .*-- km$/.test(t)) {
          el.textContent = "-- mnt • -- km";
        }
      }
    }
    // Sembunyikan kotak pita instruksi jika kosong
    var purpleBars = document.querySelectorAll('[id*="instr"], [id*="turn"], [class*="instr"], [class*="banner"]');
    for (var j = 0; j < purpleBars.length; j++) {
      var bar = purpleBars[j];
      if (bar.textContent.trim() === "") {
        bar.style.display = "none";
      } else if (bar.style.display === "none") {
        bar.style.display = "";
      }
    }
  }, 300);
})();

if (typeof cancelTarget === 'function') cancelTarget();

window.addEventListener("load", function() {
  setTimeout(function() {
    if (typeof map !== "undefined" && map && typeof map.invalidateSize === "function") {
      map.invalidateSize(true);
    }
  }, 300);
});

(function bindForceGpsRecenter() {
  document.addEventListener("click", function(e) {
    var btn = e.target && e.target.closest("#btn-recenter, #btn-center-gps, [data-action='recenter']");
    if (!btn) return;
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(function(pos) {
        var lat = pos.coords.latitude;
        var lng = pos.coords.longitude;
        if (typeof courierPos !== "undefined") courierPos = { lat: lat, lng: lng };
        if (typeof courierMarker !== "undefined" && courierMarker) courierMarker.setLatLng([lat, lng]);
        if (typeof map !== "undefined" && map) map.setView([lat, lng], 17);
        try { localStorage.setItem("nabla_last_gps", JSON.stringify({ lat: lat, lng: lng })); } catch (err) {}
      }, null, { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
    }
  }, true);
})();

(function initLiveGpsLock() {
  function applyCoords(lat, lng, forceCenter) {
    if (typeof lat !== "number" || typeof lng !== "number" || isNaN(lat) || isNaN(lng)) return;
    if (typeof courierPos !== "undefined") courierPos = { lat: lat, lng: lng };
    if (typeof courierMarker !== "undefined" && courierMarker) courierMarker.setLatLng([lat, lng]);
    if (typeof map !== "undefined" && map && (forceCenter || !hasCenteredInitialGps)) {
      hasCenteredInitialGps = true;
      map.setView([lat, lng], 17);
    }
    try { localStorage.setItem("nabla_last_gps", JSON.stringify({ lat: lat, lng: lng })); } catch (err) {}
  }

  function requestFreshGps(forceCenter) {
    if (!("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      function(pos) { applyCoords(pos.coords.latitude, pos.coords.longitude, forceCenter); },
      function(err) { console.warn("GPS startup:", err && err.message); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function() { requestFreshGps(true); });
  } else {
    requestFreshGps(true);
  }

  document.addEventListener("click", function(e) {
    var btn = e.target && e.target.closest("#btn-recenter, #btn-center-gps, [data-action='recenter']");
    if (btn) requestFreshGps(true);
  }, true);
})();



(function setupLessIsMoreUpdateLokasi() {
  const GPS_ICON_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/><circle cx="12" cy="12" r="8"/></svg>';

  function applyNewCoords(lat, lng, zoomLevel) {
    if (typeof lat !== "number" || typeof lng !== "number" || isNaN(lat) || isNaN(lng)) return;
    if (typeof courierPos !== "undefined") {
      courierPos = { lat: lat, lng: lng };
    }
    if (typeof courierMarker !== "undefined" && courierMarker && typeof courierMarker.setLatLng === "function") {
      courierMarker.setLatLng([lat, lng]);
    }
    if (typeof map !== "undefined" && map && typeof map.setView === "function") {
      map.invalidateSize(true);
      map.setView([lat, lng], zoomLevel || 17);
    }
    try {
      localStorage.setItem("nabla_last_gps", JSON.stringify({ lat: lat, lng: lng }));
    } catch (e) {}
  }

  function triggerUpdateLokasi(btn, silent) {
    if (!("geolocation" in navigator)) {
      if (!silent && typeof showCourierPurpleToast === "function") {
        showCourierPurpleToast("Perangkat tidak mendukung GPS", false);
      }
      return;
    }

    if (btn) {
      btn.setAttribute("data-loading", "true");
      btn.innerHTML = GPS_ICON_SVG + '<span>Mencari GPS...</span>';
    }

    navigator.geolocation.getCurrentPosition(
      function(pos) {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        applyNewCoords(lat, lng, 17);
        if (btn) {
          btn.removeAttribute("data-loading");
          btn.innerHTML = GPS_ICON_SVG + '<span>Update Lokasi</span>';
        }
        if (!silent && typeof showCourierPurpleToast === "function") {
          showCourierPurpleToast("Lokasi diperbarui (" + lat.toFixed(5) + ", " + lng.toFixed(5) + ")", false);
        }
      },
      function(err) {
        if (btn) {
          btn.removeAttribute("data-loading");
          btn.innerHTML = GPS_ICON_SVG + '<span>Update Lokasi</span>';
        }
        if (!silent && typeof showCourierPurpleToast === "function") {
          const msg = (err && err.code === 1)
            ? "Izin lokasi ditolak. Aktifkan GPS di pengaturan browser."
            : "Gagal mengunci GPS, coba lagi di area terbuka.";
          showCourierPurpleToast(msg, false);
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  function enforceCleanBar(bar) {
    if (!bar) return;
    bar.classList.add("ar-controls-replaced");
    bar.style.setProperty("display", "flex", "important");
    bar.style.setProperty("justify-content", "center", "important");
    bar.style.setProperty("align-items", "center", "important");

    Array.from(bar.children).forEach(function(child) {
      if (child.id !== "btn-update-lokasi") {
        child.style.setProperty("display", "none", "important");
      }
    });
  }

  function mountUpdateLokasiButton() {
    const slider = document.querySelector("input[type='range']");
    const bar = slider ? slider.parentElement : null;
    if (!bar) return;

    enforceCleanBar(bar);

    let btn = document.getElementById("btn-update-lokasi");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "btn-update-lokasi";
      btn.type = "button";
      btn.innerHTML = GPS_ICON_SVG + '<span>Update Lokasi</span>';
      btn.addEventListener("click", function() {
        triggerUpdateLokasi(btn, false);
      });
      bar.appendChild(btn);
    }

    // Pantau perubahan DOM/style di bar bawah AR agar Sim/Kompas tidak pernah muncul kembali
    const obs = new MutationObserver(function() {
      enforceCleanBar(bar);
    });
    obs.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });

    triggerUpdateLokasi(null, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountUpdateLokasiButton);
  } else {
    setTimeout(mountUpdateLokasiButton, 100);
  }
})();

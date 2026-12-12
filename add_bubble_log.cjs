const fs = require("fs");

// ==========================================
// 1. UPDATE INDEX.HTML (Tombol Log, Bubble Notifikasi Melayang, & Drawer Riwayat Log)
// ==========================================
let html = fs.readFileSync("index.html", "utf8");

// Tambah tombol Log di header
html = html.replace(
  '<button id="btn-toggle-queue"',
  '<button id="btn-toggle-log" style="background:#334155; border:1px solid #475569; color:#f8fafc; padding:4px 9px; border-radius:6px; font-size:0.75rem; font-weight:600; cursor:pointer;">📋 Log (<span id="log-count">0</span>)</button>\n        <button id="btn-toggle-queue"'
);

// Tambah kontainer Bubble Notifikasi + Drawer Log Laporan sebelum </body>
const bubbleAndLogHtml = `
  <!-- Bubble Notifikasi Laporan & Status Proses Sedang Pengiriman -->
  <div id="delivery-bubble-stack" style="position:fixed; bottom:18px; left:16px; z-index:9999; display:flex; flex-direction:column; gap:10px; max-width:340px; width:calc(100% - 32px); pointer-events:none;"></div>

  <!-- Drawer Riwayat Log Laporan Pengiriman -->
  <div id="log-drawer" style="display:none; position:fixed; top:56px; right:16px; width:340px; max-width:calc(100% - 32px); max-height:72vh; background:#0f172a; border:1px solid #334155; border-radius:10px; box-shadow:0 12px 28px rgba(0,0,0,0.65); z-index:9998; color:#f8fafc; overflow:hidden; flex-direction:column;">
    <div style="padding:10px 12px; background:#1e293b; border-bottom:1px solid #334155; display:flex; justify-content:space-between; align-items:center;">
      <span style="font-size:0.8rem; font-weight:700; color:#38bdf8;">📋 Log Laporan Pengiriman</span>
      <div style="display:flex; gap:6px;">
        <button id="btn-copy-log" style="background:#0284c7; border:none; color:#fff; padding:3px 8px; border-radius:5px; font-size:0.7rem; font-weight:600; cursor:pointer;">Salin</button>
        <button id="btn-clear-log" style="background:#475569; border:none; color:#fff; padding:3px 8px; border-radius:5px; font-size:0.7rem; cursor:pointer;">Hapus</button>
        <button id="btn-close-log" style="background:transparent; border:none; color:#94a3b8; font-size:0.9rem; cursor:pointer;">✕</button>
      </div>
    </div>
    <div id="log-list" style="padding:10px; overflow-y:auto; max-height:58vh; display:flex; flex-direction:column; gap:8px; font-size:0.74rem;"></div>
  </div>

  <style>
    @keyframes bubbleSlideIn {
      from { opacity: 0; transform: translateY(18px) scale(0.96); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes pulseDot {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.35); opacity: 0.55; }
    }
    .nabla-bubble-card {
      pointer-events: auto;
      background: rgba(15, 23, 42, 0.96);
      border: 1px solid #38bdf8;
      border-left: 5px solid #0284c7;
      border-radius: 12px;
      padding: 11px 13px;
      color: #f8fafc;
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.65);
      animation: bubbleSlideIn 0.25s ease-out;
      backdrop-filter: blur(8px);
    }
    .nabla-bubble-card.arrived-mode {
      border-color: #f59e0b;
      border-left-color: #f59e0b;
    }
    .nabla-bubble-card.done-mode {
      border-color: #10b981;
      border-left-color: #10b981;
    }
    .status-pill-process {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(245, 158, 11, 0.18);
      border: 1px solid rgba(245, 158, 11, 0.55);
      color: #fbbf24;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 0.7rem;
      font-weight: 700;
      margin-top: 6px;
    }
    .status-pill-process .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #f59e0b;
      animation: pulseDot 1.1s infinite;
    }
    .status-pill-transit {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(2, 132, 199, 0.2);
      border: 1px solid rgba(56, 189, 248, 0.5);
      color: #38bdf8;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 0.7rem;
      font-weight: 700;
      margin-top: 6px;
    }
    .log-entry-card {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 8px 10px;
      line-height: 1.4;
    }
  </style>
`;

if (!html.includes('id="delivery-bubble-stack"')) {
  html = html.replace("</body>", `${bubbleAndLogHtml}\n</body>`);
  fs.writeFileSync("index.html", html, "utf8");
}

// ==========================================
// 2. UPDATE SRC/MAIN.JS (Logika Bubble Notifikasi + Proses Sedang Pengiriman)
// ==========================================
let js = fs.readFileSync("src/main.js", "utf8");

const logEngineCode = `
// --- Sistem Log Laporan & Bubble Notifikasi Status Pengiriman ---
let deliveryLogs = [];
let activeHandoverStopId = null;
let handoverStartTimestamp = null;
let handoverTimerInterval = null;

function formatTimeWIB(dateObj = new Date()) {
  return dateObj.toLocaleTimeString("id-ID", { hour12: false });
}

function loadDeliveryLogs() {
  try {
    const raw = localStorage.getItem("nabla_delivery_logs");
    deliveryLogs = raw ? JSON.parse(raw) : [];
  } catch (e) {
    deliveryLogs = [];
  }
  renderLogDrawer();
}

function saveDeliveryLogs() {
  try {
    localStorage.setItem("nabla_delivery_logs", JSON.stringify(deliveryLogs));
  } catch (e) {}
  renderLogDrawer();
}

function appendDeliveryLog(type, title, detail, stopNumber = null) {
  const entry = {
    id: Date.now().toString() + Math.random().toString(36).slice(2, 5),
    time: formatTimeWIB(),
    date: new Date().toLocaleDateString("id-ID"),
    type,
    stopNumber,
    title,
    detail
  };
  deliveryLogs.unshift(entry);
  if (deliveryLogs.length > 100) deliveryLogs.pop();
  saveDeliveryLogs();
  return entry;
}

function renderLogDrawer() {
  const countEl = document.getElementById("log-count");
  const listEl = document.getElementById("log-list");
  if (countEl) countEl.innerText = deliveryLogs.length;
  if (!listEl) return;

  if (deliveryLogs.length === 0) {
    listEl.innerHTML = '<div style="text-align:center; color:#94a3b8; padding:16px;">Belum ada catatan laporan pengiriman.</div>';
    return;
  }

  listEl.innerHTML = deliveryLogs.map(item => {
    let badgeColor = "#38bdf8";
    if (item.type === "ARRIVED") badgeColor = "#f59e0b";
    else if (item.type === "COMPLETED") badgeColor = "#10b981";

    return \`
      <div class="log-entry-card" style="border-left: 3px solid \${badgeColor};">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
          <span style="font-weight:700; color:\${badgeColor};">\${item.title}</span>
          <span style="font-size:0.68rem; color:#94a3b8;">\${item.time}</span>
        </div>
        <div style="color:#e2e8f0; font-size:0.72rem;">\${item.detail}</div>
      </div>
    \`;
  }).join("");
}

function showNotificationBubble({ mode = "transit", badgeText, heading, subtext, statusLabel, stopIdToComplete = null, autoHideMs = 7000 }) {
  const stack = document.getElementById("delivery-bubble-stack");
  if (!stack) return;

  // Jika mode "arrived" (sedang proses pengiriman di titik), hapus bubble arrived lama agar fokus pada titik aktif
  if (mode === "arrived") {
    stack.querySelectorAll(".arrived-mode").forEach(el => el.remove());
  }

  const card = document.createElement("div");
  card.className = \`nabla-bubble-card \${mode === "arrived" ? "arrived-mode" : (mode === "done" ? "done-mode" : "")}\`;

  const actionBtnHtml = stopIdToComplete
    ? \`<div style="margin-top:9px; display:flex; gap:6px;">
         <button class="btn-bubble-finish" style="flex:1; background:#10b981; border:none; color:#fff; padding:6px 10px; border-radius:7px; font-size:0.73rem; font-weight:700; cursor:pointer;">✓ Selesai Serah Terima & Lanjut</button>
       </div>\`
    : "";

  const pillHtml = mode === "arrived"
    ? \`<div class="status-pill-process"><span class="dot"></span><span class="bubble-live-status">\${statusLabel}</span></div>\`
    : \`<div class="status-pill-transit">🚚 \${statusLabel}</div>\`;

  card.innerHTML = \`
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
      <span style="font-size:0.68rem; font-weight:700; letter-spacing:0.4px; text-transform:uppercase; color:#94a3b8;">\${badgeText} • \${formatTimeWIB()}</span>
      <button class="btn-close-bubble" style="background:transparent; border:none; color:#94a3b8; font-size:0.85rem; cursor:pointer;">✕</button>
    </div>
    <div style="font-size:0.84rem; font-weight:700; margin-top:3px; color:#f8fafc;">\${heading}</div>
    <div style="font-size:0.73rem; color:#cbd5e1; margin-top:2px;">\${subtext}</div>
    \${pillHtml}
    \${actionBtnHtml}
  \`;

  card.querySelector(".btn-close-bubble").addEventListener("click", () => {
    card.remove();
  });

  if (stopIdToComplete) {
    card.querySelector(".btn-bubble-finish").addEventListener("click", () => {
      card.remove();
      completeStopInQueue(stopIdToComplete);
    });
  }

  stack.appendChild(card);

  if (autoHideMs && autoHideMs > 0) {
    setTimeout(() => {
      if (card.parentNode) card.remove();
    }, autoHideMs);
  }
  return card;
}

function startHandoverProcessAtCurrentPoint(stopObj, stopNumber) {
  const stopKey = stopObj ? stopObj.id : "single-target";
  if (activeHandoverStopId === stopKey) return;

  activeHandoverStopId = stopKey;
  handoverStartTimestamp = Date.now();
  if (handoverTimerInterval) clearInterval(handoverTimerInterval);

  const labelNum = stopNumber ? \`Tujuan #\${stopNumber}\` : "Titik Tujuan";
  const placeName = stopObj ? stopObj.title : document.getElementById("target-address-text").innerText;
  const placeSub = stopObj ? (stopObj.subtitle || "Titik Pengiriman") : "Lokasi Peta";

  document.getElementById("status-text").innerText = \`📦 Sedang Pengiriman (\${labelNum})\`;

  appendDeliveryLog(
    "ARRIVED",
    \`📍 Tiba di \${labelNum}: \${placeName}\`,
    \`Status: Proses sedang pengiriman / serah terima paket di lokasi.\`,
    stopNumber
  );

  const bubbleCard = showNotificationBubble({
    mode: "arrived",
    badgeText: \`TIBA DI \${labelNum}\`,
    heading: placeName,
    subtext: placeSub,
    statusLabel: "Proses Sedang Pengiriman (00:00)",
    stopIdToComplete: stopObj ? stopObj.id : null,
    autoHideMs: 0 // Tetap tampil selama proses serah terima berlangsung
  });

  handoverTimerInterval = setInterval(() => {
    if (!handoverStartTimestamp || !bubbleCard || !bubbleCard.parentNode) {
      clearInterval(handoverTimerInterval);
      return;
    }
    const elapsedSec = Math.floor((Date.now() - handoverStartTimestamp) / 1000);
    const mm = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
    const ss = String(elapsedSec % 60).padStart(2, "0");
    const liveEl = bubbleCard.querySelector(".bubble-live-status");
    if (liveEl) {
      liveEl.innerText = \`Proses Sedang Pengiriman (\${mm}:\${ss})\`;
    }
  }, 1000);
}

document.getElementById("btn-toggle-log").addEventListener("click", () => {
  const drawer = document.getElementById("log-drawer");
  drawer.style.display = drawer.style.display === "flex" ? "none" : "flex";
  renderLogDrawer();
});
document.getElementById("btn-close-log").addEventListener("click", () => {
  document.getElementById("log-drawer").style.display = "none";
});
document.getElementById("btn-clear-log").addEventListener("click", () => {
  deliveryLogs = [];
  saveDeliveryLogs();
});
document.getElementById("btn-copy-log").addEventListener("click", () => {
  if (deliveryLogs.length === 0) return;
  const textReport = deliveryLogs.slice().reverse().map(l => \`[\${l.time}] \${l.title} - \${l.detail}\`).join("\\n");
  navigator.clipboard.writeText(textReport).then(() => {
    alert("Laporan log pengiriman berhasil disalin ke clipboard!");
  });
});
`;

// Sisipkan logEngineCode setelah bagian voice toggle
js = js.replace(
  "// --- Sistem Antrean Multi-Tujuan Paket",
  `${logEngineCode}\n// --- Sistem Antrean Multi-Tujuan Paket`
);

// Integrasikan saat tiba <= 15m di checkVoiceGuidance
const oldArrivedBlock = `  if (distMeters <= 15 && !announcedArrived) {
    announcedArrived = true;
    pill.innerText = "🏁 Anda telah tiba di alamat tujuan!";
    pill.style.display = "block";
    speakIndonesian("Anda telah tiba di alamat tujuan. Silakan cek nomor rumah pada kamera.", true);
  }`;

const newArrivedBlock = `  if (distMeters <= 15 && !announcedArrived) {
    announcedArrived = true;
    pill.innerText = "📦 Tiba di titik tujuan — Proses sedang pengiriman...";
    pill.style.display = "block";
    speakIndonesian("Anda telah tiba di titik tujuan. Memulai proses pengiriman paket.", true);

    const activeIdx = deliveryQueue.findIndex(s => s.id === activeStopId && !s.completed);
    const activeStopObj = activeIdx !== -1 ? deliveryQueue[activeIdx] : null;
    startHandoverProcessAtCurrentPoint(activeStopObj, activeIdx !== -1 ? activeIdx + 1 : null);
  }`;

js = js.replace(oldArrivedBlock, newArrivedBlock);

// Integrasikan saat tombol Selesai diklik (mencatat durasi proses pengiriman & menampilkan bubble lanjut rute berikutnya)
const oldCompleteBlock = `  // Pindahkan titik keberangkatan ke titik tujuan yang baru saja selesai (estafet 1 -> 2 -> 3)
  courierPos = { lat: finished.lat, lng: finished.lng };
  relayAnchorPos = { lat: finished.lat, lng: finished.lng };
  courierMarker.setLatLng([courierPos.lat, courierPos.lng]);

  saveDeliveryQueue();`;

const newCompleteBlock = `  // Hitung durasi proses pengiriman di titik ini jika sempat tercatat tiba
  let durationText = "";
  if (handoverStartTimestamp && activeHandoverStopId === finished.id) {
    const sec = Math.max(1, Math.floor((Date.now() - handoverStartTimestamp) / 1000));
    durationText = \` (Durasi serah terima: \${sec} detik)\`;
  }
  activeHandoverStopId = null;
  handoverStartTimestamp = null;
  if (handoverTimerInterval) clearInterval(handoverTimerInterval);
  document.querySelectorAll("#delivery-bubble-stack .arrived-mode").forEach(el => el.remove());

  appendDeliveryLog(
    "COMPLETED",
    \`✅ Selesai Tujuan #\${idx + 1}: \${finished.title}\`,
    \`Paket telah diserahkan\${durationText}.\`,
    idx + 1
  );

  // Pindahkan titik keberangkatan ke titik tujuan yang baru saja selesai (estafet 1 -> 2 -> 3)
  courierPos = { lat: finished.lat, lng: finished.lng };
  relayAnchorPos = { lat: finished.lat, lng: finished.lng };
  courierMarker.setLatLng([courierPos.lat, courierPos.lng]);

  saveDeliveryQueue();`;

js = js.replace(oldCompleteBlock, newCompleteBlock);

// Tampilkan bubble status "Proses Sedang Pengiriman Menuju Tujuan #N" saat lanjut ke titik berikutnya
const oldNextPendingBlock = `    speakIndonesian(\`Tujuan ke \${idx + 1}, \${finished.title}, selesai. Lanjut tujuan ke \${nextIdx + 1}, \${nextPending.title}.\`, true);
    selectPlace({`;

const newNextPendingBlock = `    speakIndonesian(\`Tujuan ke \${idx + 1}, \${finished.title}, selesai. Lanjut tujuan ke \${nextIdx + 1}, \${nextPending.title}.\`, true);
    appendDeliveryLog(
      "TRANSIT",
      \`🚚 Lanjut ke Tujuan #\${nextIdx + 1}: \${nextPending.title}\`,
      \`Berangkat dari \${finished.title} menuju \${nextPending.subtitle || nextPending.title}.\`,
      nextIdx + 1
    );
    showNotificationBubble({
      mode: "done",
      badgeText: \`TUJUAN #\${idx + 1} SELESAI\`,
      heading: \`Lanjut ke Tujuan #\${nextIdx + 1}: \${nextPending.title}\`,
      subtext: nextPending.subtitle || "Mengikuti rute jalan raya estafet",
      statusLabel: \`Proses Sedang Pengiriman ke Tujuan #\${nextIdx + 1}\`,
      autoHideMs: 6500
    });
    selectPlace({`;

js = js.replace(oldNextPendingBlock, newNextPendingBlock);

// Panggil loadDeliveryLogs() saat aplikasi dimulai
js = js.replace("loadDeliveryQueue();", "loadDeliveryLogs();\nloadDeliveryQueue();");

fs.writeFileSync("src/main.js", js, "utf8");
console.log("Fitur Log Laporan & Bubble Notifikasi berhasil dipasang!");

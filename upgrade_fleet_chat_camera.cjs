const fs = require("fs");

// ==============================================================================
// 1. UPDATE SRC/INDEX.HTML (Tambah Tombol Chat & Modal Chat + Kamera Barang di Kurir)
// ==============================================================================
let idxHtml = fs.readFileSync("src/index.html", "utf8");

// Tambah tombol Chat di header kurir
idxHtml = idxHtml.replace(
  '<button class="chip-btn" id="btn-voice-toggle">🔊 ON</button>',
  '<button class="chip-btn" id="btn-voice-toggle">🔊 ON</button>\n          <button class="chip-btn" id="btn-courier-chat" style="position:relative;">💬 Chat<span id="courier-chat-badge" style="display:none; position:absolute; top:-5px; right:-5px; background:#e11d48; color:#fff; font-size:0.6rem; padding:1px 5px; border-radius:99px;">0</span></button>'
);

// Tambah Modal Chat + Kamera Barang sebelum penutup </body>
const courierChatModal = `
    <!-- Modal Chat & Kamera Bukti Barang (Kurir <-> Admin) -->
    <div id="courier-chat-modal" class="modal-backdrop">
      <div class="modal-box" style="width:min(420px, 100%); max-height:85vh; display:flex; flex-direction:column; gap:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:6px;">
          <div>
            <b style="color:var(--primary); font-size:0.86rem;">💬 Chat dengan Admin Pusat</b>
            <div id="chat-courier-identity" style="font-size:0.68rem; color:var(--muted);">Kurir Aktif</div>
          </div>
          <button class="chip-btn" id="btn-close-courier-chat">✕</button>
        </div>

        <!-- Area Kamera Live untuk Foto Barang -->
        <div id="chat-camera-box" style="display:none; background:#0f172a; border-radius:10px; padding:8px; flex-direction:column; gap:6px; align-items:center;">
          <video id="chat-cam-video" autoplay playsinline muted style="width:100%; max-height:175px; object-fit:cover; border-radius:8px; background:#1e293b;"></video>
          <canvas id="chat-cam-canvas" style="display:none;"></canvas>
          <div style="display:flex; gap:6px; width:100%;">
            <button class="btn-send-main" id="btn-snap-package" style="padding:7px; font-size:0.75rem; background:#10b981;">📸 Jepret &amp; Kirim Foto Paket</button>
            <button class="chip-btn" id="btn-close-chat-cam" style="padding:7px 10px;">Batal</button>
          </div>
        </div>

        <div id="courier-chat-messages" style="flex:1; min-height:190px; max-height:280px; overflow-y:auto; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px; display:flex; flex-direction:column; gap:7px;"></div>

        <div style="display:flex; gap:5px; align-items:center;">
          <button class="chip-btn" id="btn-open-chat-cam" title="Buka Kamera & Foto Barang" style="padding:7px 9px; font-size:0.85rem;">📷</button>
          <input type="file" id="chat-file-input" accept="image/*" capture="environment" style="display:none;" />
          <input type="text" id="courier-chat-input" placeholder="Tulis pesan ke Admin..." style="flex:1; padding:7px 9px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.77rem;" />
          <button class="btn-go" id="btn-send-courier-chat">Kirim</button>
        </div>
      </div>
    </div>
`;

idxHtml = idxHtml.replace("    <script src=\"https://unpkg.com/leaflet@1.9.4/dist/leaflet.js\"></script>", `${courierChatModal}\n    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>`);
fs.writeFileSync("src/index.html", idxHtml, "utf8");

// ==============================================================================
// 2. UPDATE SRC/MAIN.JS (Sinkronisasi Daftar Armada Kurir + Logika Chat & Kamera)
// ==============================================================================
let mainJs = fs.readFileSync("src/main.js", "utf8");

const fleetRosterAndChatJs = `
// --- Sinkronisasi Daftar Armada Kurir dari Admin ---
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
  sel.innerHTML = roster.map(c => \`<option value="\${c.id}|\${c.name}">\${c.shortName || c.name}</option>\`).join("");
  if ([...sel.options].some(o => o.value === currentVal)) {
    sel.value = currentVal;
  }
}
syncCourierSelectOptions();

// --- Fitur Chat & Kamera Foto Barang (Kurir <-> Admin) ---
let chatCamStream = null;
let unreadChatCount = 0;

function getChatStorageKey(courierId) {
  return \`nabla_chat_\${courierId}\`;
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
    const imgHtml = m.image ? \`<img src="\${m.image}" style="width:100%; max-height:160px; object-fit:cover; border-radius:7px; margin-top:4px; border:1px solid rgba(0,0,0,0.1);" />\` : "";
    return \`
      <div style="align-self:\${isMe ? "flex-end" : "flex-start"}; max-width:82%; background:\${isMe ? "#6d28d9" : "#ffffff"}; color:\${isMe ? "#ffffff" : "#1e1b4b"}; border:\${isMe ? "none" : "1px solid #cbd5e1"}; padding:7px 10px; border-radius:11px; font-size:0.75rem; box-shadow:0 2px 6px rgba(0,0,0,0.05);">
        <div style="font-size:0.63rem; opacity:0.8; margin-bottom:2px; font-weight:700;">\${isMe ? "Anda (Kurir)" : "Admin Pusat"} • \${m.time}</div>
        \${m.text ? \`<div>\${m.text}</div>\` : ""}
        \${imgHtml}
      </div>
    \`;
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
  // Gambar ilustrasi paket kardus + label resi + timestamp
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
  ctx.fillStyle = "#38bdf8";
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

document.getElementById("btn-open-chat-cam")?.addEventListener("click", async () => {
  const camBox = document.getElementById("chat-camera-box");
  const video = document.getElementById("chat-cam-video");
  camBox.style.display = "flex";
  try {
    chatCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    video.srcObject = chatCamStream;
  } catch (err) {
    // Jika webcam tidak tersedia di WSL/desktop, langsung tawarkan jepret bukti foto paket simulasi atau pilih file
    video.poster = captureFallbackPackageImage();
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
  sendCourierChatMessage(\`📦 Foto kondisi barang (\${activeDest})\`, imgUrl);
  stopChatCamera();
});

// Dengarkan pesan chat masuk dari Admin & update armada
window.addEventListener("storage", (e) => {
  if (e.key === "nabla_courier_roster") syncCourierSelectOptions();
  if (e.key && e.key.startsWith("nabla_chat_")) {
    const myId = getSelectedCourierMeta().id;
    if (e.key === getChatStorageKey(myId)) {
      loadChatMessagesForCurrentCourier();
      const modalOpen = document.getElementById("courier-chat-modal")?.style.display === "flex";
      if (!modalOpen) {
        unreadChatCount++;
        const badge = document.getElementById("courier-chat-badge");
        if (badge) { badge.innerText = unreadChatCount; badge.style.display = "inline-block"; }
      }
    }
  }
});
`;

mainJs = mainJs.replace("// --- Broadcast State Masing-Masing Kurir ke Admin ---", `${fleetRosterAndChatJs}\n// --- Broadcast State Masing-Masing Kurir ke Admin ---`);

if (mainJs.includes('if (ev.data && ev.data.type === "ADMIN_DISPATCH") handleIncomingDispatch(ev.data.order);')) {
  mainJs = mainJs.replace(
    'if (ev.data && ev.data.type === "ADMIN_DISPATCH") handleIncomingDispatch(ev.data.order);',
    `if (ev.data && ev.data.type === "ADMIN_DISPATCH") handleIncomingDispatch(ev.data.order);
    if (ev.data && ev.data.type === "ROSTER_UPDATE") syncCourierSelectOptions();
    if (ev.data && ev.data.type === "CHAT_MSG" && ev.data.msg?.courierId === getSelectedCourierMeta().id) {
      loadChatMessagesForCurrentCourier();
      if (document.getElementById("courier-chat-modal")?.style.display !== "flex" && ev.data.msg.sender === "admin") {
        unreadChatCount++;
        const badge = document.getElementById("courier-chat-badge");
        if (badge) { badge.innerText = unreadChatCount; badge.style.display = "inline-block"; }
        speakIndonesian("Pesan baru dari Admin.", true);
      }
    }`
  );
}

fs.writeFileSync("src/main.js", mainJs, "utf8");

// ==============================================================================
// 3. UPDATE SRC/ADMIN.HTML (Tambah/Kurangi Kurir + Chat & Kamera Foto Barang)
// ==============================================================================
cat << 'ADMIN_EOF' > src/admin.html
<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Dashboard Admin Nabla - Pemantauan Real-Time Kurir</title>
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <style>
      :root {
        --primary: #6d28d9;
        --primary-soft: #ede9fe;
        --bg: #f5f3ff;
        --card: #ffffff;
        --text: #1e1b4b;
        --muted: #64748b;
        --border: #e2e8f0;
        --green: #10b981;
      }
      * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Inter', system-ui, sans-serif; }
      body { background: var(--bg); color: var(--text); display: flex; min-height: 100vh; }

      .sidebar {
        width: 225px; background: var(--card); border-right: 1px solid var(--border);
        display: flex; flex-direction: column; padding: 16px 12px; flex-shrink: 0;
      }
      .brand-box { display: flex; align-items: center; gap: 10px; padding: 4px 8px 18px; }
      .brand-logo {
        width: 34px; height: 34px; border-radius: 10px; background: var(--primary);
        color: #fff; font-weight: 900; display: flex; align-items: center; justify-content: center;
      }
      .menu-list { display: flex; flex-direction: column; gap: 5px; flex: 1; }
      .menu-item {
        padding: 9px 12px; border-radius: 10px; font-size: 0.82rem; font-weight: 700;
        color: var(--muted); cursor: pointer; display: flex; align-items: center; gap: 9px;
        text-decoration: none; border: none; background: transparent; text-align: left;
      }
      .menu-item.active { background: var(--primary); color: #fff; }

      .main-content { flex: 1; padding: 18px 22px; display: flex; flex-direction: column; gap: 15px; overflow-y: auto; }
      .topbar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
      .topbar h1 { font-size: 1.25rem; font-weight: 800; }
      .btn-admin {
        background: var(--primary); color: #fff; border: none; padding: 7px 12px;
        border-radius: 9px; font-size: 0.77rem; font-weight: 700; cursor: pointer; text-decoration: none;
      }
      .btn-mini {
        background: #f8fafc; border: 1px solid #cbd5e1; color: var(--text);
        padding: 3px 8px; border-radius: 7px; font-size: 0.7rem; font-weight: 700; cursor: pointer;
      }

      /* KPI Grid */
      .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 12px; }
      .kpi-card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 13px; }
      .kpi-top { display: flex; justify-content: space-between; color: var(--muted); font-size: 0.74rem; font-weight: 600; }
      .kpi-val { font-size: 1.38rem; font-weight: 800; margin: 4px 0 2px; }
      .kpi-foot { font-size: 0.71rem; color: var(--green); font-weight: 700; }

      /* Mid Grid */
      .fleet-grid { display: grid; grid-template-columns: 335px 1fr; gap: 14px; }
      @media (max-width: 960px) { .fleet-grid { grid-template-columns: 1fr; } .sidebar { display: none; } }

      .panel-card {
        background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 14px;
        display: flex; flex-direction: column; gap: 10px;
      }
      .courier-card-item {
        border: 1.5px solid var(--border); border-radius: 12px; padding: 10px 11px;
        cursor: pointer; transition: all 0.15s; background: #f8fafc;
      }
      .courier-card-item.selected { border-color: var(--primary); background: #f5f3ff; box-shadow: 0 4px 12px rgba(109,40,217,0.1); }
      .courier-card-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; gap: 4px; }
      .badge-live { font-size: 0.65rem; font-weight: 800; padding: 2px 7px; border-radius: 99px; }
      .badge-live.on { background: #d1fae5; color: #059669; }
      .badge-live.off { background: #e2e8f0; color: #64748b; }

      #admin-map { height: 355px; width: 100%; border-radius: 12px; border: 1px solid var(--border); z-index: 5; }

      /* Bottom Grid */
      .bottom-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 14px; }
      @media (max-width: 960px) { .bottom-grid { grid-template-columns: 1fr; } }

      .dispatch-bar {
        display: flex; gap: 7px; flex-wrap: wrap; background: #faf5ff;
        padding: 9px; border-radius: 10px; border: 1px solid #ddd6fe;
      }
      .dispatch-bar input, .dispatch-bar select {
        padding: 6px 9px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.76rem; background: #fff;
      }

      table { width: 100%; border-collapse: collapse; font-size: 0.77rem; }
      th { text-align: left; padding: 8px; color: var(--muted); border-bottom: 1px solid var(--border); font-size: 0.72rem; }
      td { padding: 9px 8px; border-bottom: 1px solid #f1f5f9; }
      .pill { padding: 3px 9px; border-radius: 99px; font-size: 0.69rem; font-weight: 700; display: inline-block; }
      .pill.active { background: var(--primary-soft); color: var(--primary); }
      .pill.done { background: #d1fae5; color: #059669; }
      .pill.wait { background: #fef3c7; color: #d97706; }

      .pin-courier-badge {
        background: #10b981; color: #fff; border: 2px solid #fff; border-radius: 99px;
        padding: 2px 8px; font-size: 0.7rem; font-weight: 800; white-space: nowrap;
        box-shadow: 0 3px 8px rgba(0,0,0,0.3);
      }
      .pin-stop-badge {
        width: 24px; height: 24px; border-radius: 50%; background: #6d28d9; color: #fff;
        border: 2px solid #fff; font-size: 0.72rem; font-weight: 800; display: flex;
        align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(0,0,0,0.3);
      }

      /* Modal */
      .modal-backdrop {
        display: none; position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55);
        z-index: 95; align-items: center; justify-content: center; padding: 14px;
      }
      .modal-card {
        background: #fff; border-radius: 14px; width: min(440px, 100%); padding: 16px;
        display: flex; flex-direction: column; gap: 10px; box-shadow: 0 18px 40px rgba(0,0,0,0.25);
      }
      .modal-card input {
        width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.8rem;
      }
    </style>
  </head>
  <body>
    <aside class="sidebar">
      <div class="brand-box">
        <div class="brand-logo">N</div>
        <div>
          <div style="font-weight:900; font-size:1rem; color:var(--primary);">Nabla Admin</div>
          <div style="font-size:0.7rem; color:var(--muted);">Fleet &amp; Route Monitor</div>
        </div>
      </div>
      <nav class="menu-list">
        <button class="menu-item active">🗺️ Pemantauan Armada</button>
        <a href="index.html" target="_blank" class="menu-item">📱 Buka App Kurir</a>
      </nav>
      <div style="background:#f8fafc; border:1px solid var(--border); border-radius:10px; padding:10px; font-size:0.72rem;">
        <div style="color:var(--green); font-weight:800;">● Sinkronisasi Real-Time</div>
        <div style="color:var(--muted); margin-top:2px;" id="last-sync-clock">Aktif memantau</div>
      </div>
    </aside>

    <main class="main-content">
      <div class="topbar">
        <div>
          <h1>Dashboard Pemantauan Kurir Nabla</h1>
          <div style="font-size:0.76rem; color:var(--muted);">Kelola armada kurir, rute jalan raya live, chat, dan bukti foto barang</div>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="btn-admin" style="background:#0284c7;" id="btn-fit-all-fleet">🌐 Lihat Semua Kurir</button>
          <a href="index.html" target="_blank" class="btn-admin">🛵 Buka Layar Kurir</a>
        </div>
      </div>

      <!-- KPI -->
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-top"><span>Armada Kurir Terdaftar</span><span>🛵</span></div>
          <div class="kpi-val"><span id="kpi-online-count">0</span> / <span id="kpi-total-fleet">3</span> Online</div>
          <div class="kpi-foot">Tambah/hapus kurir di panel kiri</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span>Total Paket Selesai</span><span>📦</span></div>
          <div class="kpi-val"><span id="kpi-done-pkg">0</span> Paket</div>
          <div class="kpi-foot" id="kpi-active-pkg">0 Sedang Dikirim</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span>ETA Kurir Terpilih</span><span>⏱️</span></div>
          <div class="kpi-val" id="kpi-selected-eta">-- mnt</div>
          <div class="kpi-foot" id="kpi-selected-dist">Jarak rute: -- m</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span>Sesi Jejak Tercatat</span><span>📜</span></div>
          <div class="kpi-val"><span id="kpi-sessions">0</span> Sesi</div>
          <div class="kpi-foot">Arsip harian tersinkron</div>
        </div>
      </div>

      <!-- Daftar Kurir (Tambah/Hapus + Chat) + Peta Rute Real-Time -->
      <div class="fleet-grid">
        <div class="panel-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <b style="font-size:0.88rem;">Daftar Armada Kurir</b>
            <button class="btn-admin" id="btn-open-add-courier" style="padding:5px 10px; font-size:0.72rem;">➕ Tambah Kurir</button>
          </div>
          <div id="courier-list-container" style="display:flex; flex-direction:column; gap:8px; max-height:330px; overflow-y:auto;"></div>
        </div>

        <div class="panel-card">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <b style="font-size:0.9rem;" id="map-panel-title">Rute Jalan Raya Live: Kurir #1 • Budi</b>
            <div style="display:flex; gap:6px; align-items:center;">
              <button class="btn-admin" id="btn-chat-selected-courier" style="padding:5px 10px; font-size:0.72rem; background:#0284c7;">💬 Chat &amp; Cek Foto Barang</button>
              <span class="pill active" id="map-live-badge">Menunggu Sinyal</span>
            </div>
          </div>
          <div id="admin-map"></div>
        </div>
      </div>

      <!-- Kirim Tugas ke Kurir + Tabel & Log -->
      <div class="bottom-grid">
        <div class="panel-card">
          <b style="font-size:0.88rem;">Kirim Order &amp; Pantau Paket Kurir</b>
          <div class="dispatch-bar">
            <select id="disp-courier-target"></select>
            <input type="text" id="disp-customer" placeholder="Nama Pemesan..." style="flex:1; min-width:115px;" />
            <div style="position:relative; flex:1.6; min-width:200px;">
              <input type="text" id="disp-address-input" autocomplete="off" placeholder="Ketik alamat / tempat tujuan bebas..." style="width:100%;" />
              <div id="disp-suggestions" style="display:none; position:absolute; left:0; right:0; top:100%; background:#fff; border:1px solid #cbd5e1; border-radius:8px; box-shadow:0 8px 20px rgba(0,0,0,0.15); max-height:180px; overflow-y:auto; z-index:60;"></div>
            </div>
            <button class="btn-admin" id="btn-dispatch-order">🚀 Kirim Order</button>
          </div>

          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>Kurir</th>
                  <th>Tujuan</th>
                  <th>Jarak / ETA</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody id="admin-package-tbody"></tbody>
            </table>
          </div>
        </div>

        <div class="panel-card">
          <b style="font-size:0.88rem;" id="log-panel-title">Log Aktivitas Kurir Terpilih</b>
          <div id="admin-live-logs" style="display:flex; flex-direction:column; gap:6px; max-height:240px; overflow-y:auto; font-size:0.74rem;"></div>
        </div>
      </div>
    </main>

    <!-- Modal 1: Tambah Kurir Baru -->
    <div id="add-courier-modal" class="modal-backdrop">
      <div class="modal-card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <b style="color:var(--primary); font-size:0.92rem;">➕ Tambah Armada Kurir Baru</b>
          <button class="btn-mini" id="btn-close-add-courier">✕</button>
        </div>
        <input type="text" id="new-courier-name" placeholder="Nama Lengkap Kurir (cth: Andi Wijaya)" />
        <input type="text" id="new-courier-plate" placeholder="Plat Kendaraan (cth: H 6721 MK)" />
        <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:4px;">
          <button class="btn-mini" id="btn-cancel-add-courier" style="padding:7px 12px;">Batal</button>
          <button class="btn-admin" id="btn-save-new-courier">Simpan Kurir</button>
        </div>
      </div>
    </div>

    <!-- Modal 2: Chat Admin <-> Kurir + Kamera Bukti Paket -->
    <div id="admin-chat-modal" class="modal-backdrop">
      <div class="modal-card" style="width:min(460px, 100%); max-height:88vh;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:8px;">
          <div>
            <b style="color:var(--primary); font-size:0.92rem;" id="admin-chat-title">💬 Chat Kurir</b>
            <div style="font-size:0.7rem; color:var(--muted);" id="admin-chat-sub">Komunikasi langsung &amp; pantau foto paket</div>
          </div>
          <button class="btn-mini" id="btn-close-admin-chat">✕</button>
        </div>

        <!-- Kamera Admin jika ingin memotret/mengirim foto referensi paket -->
        <div id="admin-cam-box" style="display:none; background:#0f172a; border-radius:10px; padding:8px; flex-direction:column; gap:6px; align-items:center;">
          <video id="admin-cam-video" autoplay playsinline muted style="width:100%; max-height:175px; object-fit:cover; border-radius:8px; background:#1e293b;"></video>
          <canvas id="admin-cam-canvas" style="display:none;"></canvas>
          <div style="display:flex; gap:6px; width:100%;">
            <button class="btn-admin" id="btn-admin-snap-photo" style="flex:1; background:#10b981;">📸 Jepret &amp; Kirim Foto</button>
            <button class="btn-mini" id="btn-admin-close-cam" style="padding:7px 10px;">Batal</button>
          </div>
        </div>

        <div id="admin-chat-messages" style="flex:1; min-height:220px; max-height:310px; overflow-y:auto; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px; display:flex; flex-direction:column; gap:8px;"></div>

        <div style="display:flex; gap:6px; align-items:center;">
          <button class="btn-mini" id="btn-admin-open-cam" title="Panggil Kamera & Foto Barang" style="padding:7px 10px; font-size:0.88rem;">📷</button>
          <button class="btn-mini" id="btn-admin-ask-photo" title="Minta Kurir Foto Barang" style="padding:7px 9px; color:var(--primary);">📦 Minta Foto</button>
          <input type="text" id="admin-chat-input" placeholder="Tulis pesan ke kurir..." style="flex:1;" />
          <button class="btn-admin" id="btn-admin-send-chat">Kirim</button>
        </div>
      </div>
    </div>

    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <script>
      const syncChannel = ("BroadcastChannel" in window) ? new BroadcastChannel("nabla_fleet_sync") : null;

      const INITIAL_ROSTER = [
        { id: "kurir-1", name: "Budi Santoso (H 4120 AB)", shortName: "Kurir #1 • Budi", defaultLat: -6.9932, defaultLng: 110.4203 },
        { id: "kurir-2", name: "Rian Pratama (H 5891 XY)", shortName: "Kurir #2 • Rian", defaultLat: -6.9855, defaultLng: 110.4130 },
        { id: "kurir-3", name: "Sari Dewi (H 3319 KL)", shortName: "Kurir #3 • Sari", defaultLat: -6.9710, defaultLng: 110.4265 }
      ];

      function getRoster() {
        try {
          const raw = localStorage.getItem("nabla_courier_roster");
          if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr) && arr.length > 0) return arr;
          }
        } catch (e) {}
        localStorage.setItem("nabla_courier_roster", JSON.stringify(INITIAL_ROSTER));
        return INITIAL_ROSTER;
      }

      function saveRoster(list) {
        localStorage.setItem("nabla_courier_roster", JSON.stringify(list));
        if (syncChannel) syncChannel.postMessage({ type: "ROSTER_UPDATE", list });
        syncDispatchDropdown();
        renderAdminDashboard(false);
      }

      function syncDispatchDropdown() {
        const sel = document.getElementById("disp-courier-target");
        const roster = getRoster();
        const prev = sel.value;
        sel.innerHTML = roster.map(c => `<option value="${c.id}">Kirim ke: ${c.shortName || c.name}</option>`).join("") +
          `<option value="ALL">Broadcast Semua Kurir</option>`;
        if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
      }

      let selectedCourierId = getRoster()[0].id;
      let activeChatCourierId = null;
      const cachedRoadGeometry = {};

      const adminMap = L.map("admin-map").setView([-6.989, 110.420], 14);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OSM" }).addTo(adminMap);
      const fleetLayer = L.layerGroup().addTo(adminMap);

      function getFleetMap() {
        const roster = getRoster();
        let savedLive = {};
        try { savedLive = JSON.parse(localStorage.getItem("nabla_multi_fleet_state") || "{}"); } catch (e) {}

        const mapObj = {};
        roster.forEach((r, idx) => {
          const live = savedLive[r.id] || {};
          mapObj[r.id] = {
            courierId: r.id,
            courierName: r.name,
            shortName: r.shortName || r.name,
            online: live.online !== undefined ? live.online : true,
            courierPos: live.courierPos || { lat: r.defaultLat || (-6.993 + idx * 0.005), lng: r.defaultLng || (110.420 - idx * 0.004) },
            targetPos: live.targetPos || null,
            isDeliveryStarted: Boolean(live.isDeliveryStarted),
            activeLabel: live.activeLabel || "Belum ada tujuan dipilih",
            statusText: live.statusText || "Online • Siap Terima Order",
            etaText: live.etaText || "-- mnt",
            roadDistText: live.roadDistText || "-- m",
            routeCoords: live.routeCoords || [],
            queue: live.queue || [],
            history: live.history || [],
            logs: live.logs || []
          };
        });
        return mapObj;
      }

      async function ensureRoadRouteForCourier(c) {
        if (!c.courierPos || !c.targetPos) return [];
        if (c.routeCoords && c.routeCoords.length > 2) return c.routeCoords;
        const key = `${c.courierId}:${c.courierPos.lat.toFixed(4)},${c.courierPos.lng.toFixed(4)}->${c.targetPos.lat.toFixed(4)},${c.targetPos.lng.toFixed(4)}`;
        if (cachedRoadGeometry[key]) return cachedRoadGeometry[key];

        try {
          const url = `https://router.project-osrm.org/route/v1/driving/${c.courierPos.lng},${c.courierPos.lat};${c.targetPos.lng},${c.targetPos.lat}?overview=full&geometries=geojson`;
          const res = await fetch(url);
          const data = await res.json();
          if (data.routes && data.routes.length > 0) {
            const coords = data.routes[0].geometry.coordinates.map(pt => [pt[1], pt[0]]);
            cachedRoadGeometry[key] = coords;
            return coords;
          }
        } catch (e) {}
        return [[c.courierPos.lat, c.courierPos.lng], [c.targetPos.lat, c.targetPos.lng]];
      }

      async function renderAdminDashboard(fitAll = false) {
        const fleet = getFleetMap();
        const couriers = Object.values(fleet);
        if (!couriers.length) return;
        if (!fleet[selectedCourierId]) selectedCourierId = couriers[0].courierId;
        const activeC = fleet[selectedCourierId];

        document.getElementById("last-sync-clock").innerText = "Update: " + new Date().toLocaleTimeString("id-ID", { hour12: false });

        // KPI
        const onlineCnt = couriers.filter(c => c.online).length;
        let totalDone = 0, totalActive = 0, totalSessions = 0;
        couriers.forEach(c => {
          totalActive += (c.queue || []).filter(q => !q.completed).length;
          totalDone += (c.queue || []).filter(q => q.completed).length;
          (c.history || []).forEach(h => { totalDone += (h.stops ? h.stops.length : 0); });
          totalSessions += (c.history || []).length;
        });

        document.getElementById("kpi-online-count").innerText = onlineCnt;
        document.getElementById("kpi-total-fleet").innerText = couriers.length;
        document.getElementById("kpi-done-pkg").innerText = totalDone;
        document.getElementById("kpi-active-pkg").innerText = `${totalActive} Sedang Dikirim / Antrean`;
        document.getElementById("kpi-selected-eta").innerText = activeC.etaText || "-- mnt";
        document.getElementById("kpi-selected-dist").innerText = `Jarak rute: ${activeC.roadDistText || "-- m"}`;
        document.getElementById("kpi-sessions").innerText = totalSessions;

        // Daftar Kartu Kurir (Dengan Tombol Chat & Hapus Kurir)
        const listEl = document.getElementById("courier-list-container");
        listEl.innerHTML = "";
        couriers.forEach(c => {
          const isSel = c.courierId === selectedCourierId;
          let msgCount = 0;
          try { msgCount = JSON.parse(localStorage.getItem(`nabla_chat_${c.courierId}`) || "[]").length; } catch (e) {}

          const card = document.createElement("div");
          card.className = `courier-card-item ${isSel ? "selected" : ""}`;
          card.innerHTML = `
            <div class="courier-card-top">
              <b style="font-size:0.79rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">🛵 ${c.courierName}</b>
              <span class="badge-live ${c.online ? "on" : "off"}">${c.online ? "Online" : "Offline"}</span>
            </div>
            <div style="font-size:0.71rem; color:var(--primary); font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              📍 ${c.activeLabel}
            </div>
            <div style="font-size:0.67rem; color:var(--muted); margin-top:3px; display:flex; justify-content:space-between; align-items:center;">
              <span>${c.roadDistText} (${c.etaText})</span>
              <div style="display:flex; gap:4px;">
                <button class="btn-mini btn-open-chat-card" style="color:var(--primary);">💬 Chat${msgCount ? ` (${msgCount})` : ""}</button>
                <button class="btn-mini btn-del-courier" title="Hapus Kurir" style="color:#e11d48;">🗑️</button>
              </div>
            </div>
          `;
          card.addEventListener("click", (e) => {
            if (e.target.closest("button")) return;
            selectedCourierId = c.courierId;
            document.getElementById("disp-courier-target").value = c.courierId;
            renderAdminDashboard(false);
          });
          card.querySelector(".btn-open-chat-card").addEventListener("click", () => openAdminChatModal(c.courierId, c.courierName));
          card.querySelector(".btn-del-courier").addEventListener("click", () => {
            const roster = getRoster();
            if (roster.length <= 1) { alert("Minimal harus tersisa 1 kurir aktif."); return; }
            if (confirm(`Hapus ${c.courierName} dari daftar armada?`)) {
              saveRoster(roster.filter(item => item.id !== c.courierId));
            }
          });
          listEl.appendChild(card);
        });

        // Peta Rute Kurir Terpilih
        document.getElementById("map-panel-title").innerText = `Rute Jalan Raya Live: ${activeC.courierName}`;
        document.getElementById("map-live-badge").innerText = activeC.statusText || "Aktif";
        document.getElementById("log-panel-title").innerText = `Log Aktivitas: ${activeC.courierName}`;

        fleetLayer.clearLayers();
        const allBounds = [];

        couriers.forEach(c => {
          if (!c.courierPos) return;
          const isSel = c.courierId === selectedCourierId;
          const icon = L.divIcon({
            className: "nabla-pin-wrapper",
            html: `<div class="pin-courier-badge" style="background:${isSel ? "#6d28d9" : (c.online ? "#10b981" : "#64748b")};">🛵 ${c.courierName.split(" ")[0]}</div>`,
            iconAnchor: [30, 12]
          });
          L.marker([c.courierPos.lat, c.courierPos.lng], { icon })
            .bindPopup(`<b>${c.courierName}</b><br>${c.statusText}`)
            .addTo(fleetLayer);
          allBounds.push([c.courierPos.lat, c.courierPos.lng]);
        });

        const selectedBounds = activeC.courierPos ? [[activeC.courierPos.lat, activeC.courierPos.lng]] : [];
        if (activeC.targetPos) {
          const roadPts = await ensureRoadRouteForCourier(activeC);
          if (roadPts.length > 0) {
            L.polyline(roadPts, { color: "#ffffff", weight: 7, opacity: 0.9 }).addTo(fleetLayer);
            L.polyline(roadPts, { color: "#6d28d9", weight: 4.5, opacity: 0.95 }).addTo(fleetLayer);
            roadPts.forEach(p => selectedBounds.push(p));
          }

          if (activeC.queue && activeC.queue.length > 0) {
            activeC.queue.forEach((st, idx) => {
              const lbl = activeC.queue.length === 1 ? "★" : idx + 1;
              const stIcon = L.divIcon({
                className: "nabla-pin-wrapper",
                html: `<div class="pin-stop-badge" style="background:${st.completed ? "#10b981" : "#6d28d9"};">${lbl}</div>`,
                iconSize: [24, 24], iconAnchor: [12, 12]
              });
              L.marker([st.lat, st.lng], { icon: stIcon }).bindPopup(`<b>${st.title}</b>`).addTo(fleetLayer);
              selectedBounds.push([st.lat, st.lng]);
            });
          } else {
            L.circleMarker([activeC.targetPos.lat, activeC.targetPos.lng], {
              radius: 8, color: "#fff", weight: 2, fillColor: "#6d28d9", fillOpacity: 1
            }).addTo(fleetLayer);
            selectedBounds.push([activeC.targetPos.lat, activeC.targetPos.lng]);
          }
        }

        if (fitAll && allBounds.length > 0) adminMap.fitBounds(L.latLngBounds(allBounds), { padding: [45, 45], maxZoom: 15 });
        else if (selectedBounds.length > 1) adminMap.fitBounds(L.latLngBounds(selectedBounds), { padding: [45, 45], maxZoom: 16 });
        else if (selectedBounds.length === 1) adminMap.setView(selectedBounds[0], 15);

        // Log Kurir Terpilih
        const logsEl = document.getElementById("admin-live-logs");
        const logs = activeC.logs || [];
        logsEl.innerHTML = logs.length
          ? logs.slice(0, 12).map(l => `<div style="padding:6px 8px; background:#f8fafc; border-radius:8px; border-left:3px solid #6d28d9;"><b>[${l.time}]</b> ${l.title}</div>`).join("")
          : '<div style="color:#94a3b8;">Belum ada aktivitas tercatat untuk kurir ini.</div>';

        // Tabel Paket
        const tbody = document.getElementById("admin-package-tbody");
        const rows = [];
        couriers.forEach(c => {
          if ((!c.queue || c.queue.length === 0) && c.targetPos) {
            rows.push({
              courier: c.courierName.split("(")[0].trim(),
              title: c.activeLabel || "Tujuan Utama",
              eta: `${c.roadDistText || "-"} • ${c.etaText || "-"}`,
              status: c.isDeliveryStarted ? "Sedang Dikirim" : "Siap Dikirim",
              cls: c.isDeliveryStarted ? "active" : "wait"
            });
          }
          (c.queue || []).forEach(q => {
            rows.push({
              courier: c.courierName.split("(")[0].trim(),
              title: q.title,
              eta: `${c.roadDistText || "-"} • ${c.etaText || "-"}`,
              status: q.completed ? "Selesai" : (c.isDeliveryStarted ? "Sedang Dikirim" : "Siap Dikirim"),
              cls: q.completed ? "done" : (c.isDeliveryStarted ? "active" : "wait")
            });
          });
          (c.history || []).forEach(h => {
            (h.stops || []).forEach(s => {
              rows.push({
                courier: c.courierName.split("(")[0].trim(),
                title: s.title,
                eta: `Tercatat ${h.finishedAt}`,
                status: "Terkirim",
                cls: "done"
              });
            });
          });
        });

        tbody.innerHTML = rows.length
          ? rows.map(r => `<tr><td><b>${r.courier}</b></td><td>${r.title}</td><td style="color:#64748b;">${r.eta}</td><td><span class="pill ${r.cls}">${r.status}</span></td></tr>`).join("")
          : '<tr><td colspan="4" style="text-align:center; color:#94a3b8; padding:14px;">Belum ada paket aktif atau tercatat.</td></tr>';
      }

      // --- Modal Tambah Kurir ---
      document.getElementById("btn-open-add-courier").addEventListener("click", () => {
        document.getElementById("new-courier-name").value = "";
        document.getElementById("new-courier-plate").value = "";
        document.getElementById("add-courier-modal").style.display = "flex";
      });
      document.getElementById("btn-close-add-courier").addEventListener("click", () => { document.getElementById("add-courier-modal").style.display = "none"; });
      document.getElementById("btn-cancel-add-courier").addEventListener("click", () => { document.getElementById("add-courier-modal").style.display = "none"; });

      document.getElementById("btn-save-new-courier").addEventListener("click", () => {
        const rawName = document.getElementById("new-courier-name").value.trim();
        const rawPlate = document.getElementById("new-courier-plate").value.trim() || "H 9900 NB";
        if (!rawName) { alert("Masukkan nama kurir terlebih dahulu."); return; }

        const roster = getRoster();
        const nextNum = roster.length + 1;
        const newId = "kurir-" + Date.now().toString().slice(-5);
        const firstWord = rawName.split(" ")[0];
        roster.push({
          id: newId,
          name: `${rawName} (${rawPlate})`,
          shortName: `Kurir #${nextNum} • ${firstWord}`,
          defaultLat: -6.9932 + (Math.random() - 0.5) * 0.015,
          defaultLng: 110.4203 + (Math.random() - 0.5) * 0.015
        });
        selectedCourierId = newId;
        saveRoster(roster);
        document.getElementById("add-courier-modal").style.display = "none";
      });

      // --- Modal Chat & Kamera Bukti Barang ---
      let adminCamStream = null;

      function renderAdminChatMessages() {
        if (!activeChatCourierId) return;
        const box = document.getElementById("admin-chat-messages");
        let msgs = [];
        try { msgs = JSON.parse(localStorage.getItem(`nabla_chat_${activeChatCourierId}`) || "[]"); } catch (e) {}

        if (!msgs.length) {
          box.innerHTML = '<div style="text-align:center; color:#94a3b8; font-size:0.75rem; margin:auto;">Belum ada pesan dengan kurir ini.<br>Klik <b>📦 Minta Foto</b> atau <b>📷</b> untuk cek kondisi barang.</div>';
          return;
        }
        box.innerHTML = msgs.map(m => {
          const isAdmin = m.sender === "admin";
          const imgHtml = m.image ? `<img src="${m.image}" style="width:100%; max-height:190px; object-fit:cover; border-radius:8px; margin-top:5px; border:1px solid rgba(0,0,0,0.12);" />` : "";
          return `
            <div style="align-self:${isAdmin ? "flex-end" : "flex-start"}; max-width:80%; background:${isAdmin ? "#6d28d9" : "#ffffff"}; color:${isAdmin ? "#ffffff" : "#1e1b4b"}; border:${isAdmin ? "none" : "1px solid #cbd5e1"}; padding:8px 11px; border-radius:11px; font-size:0.76rem; box-shadow:0 2px 6px rgba(0,0,0,0.05);">
              <div style="font-size:0.64rem; opacity:0.8; margin-bottom:2px; font-weight:700;">${isAdmin ? "Admin Pusat" : "Kurir"} • ${m.time}</div>
              ${m.text ? `<div>${m.text}</div>` : ""}
              ${imgHtml}
            </div>
          `;
        }).join("");
        box.scrollTop = box.scrollHeight;
      }

      function sendAdminChatMessage(text, imageUrl = null) {
        if (!activeChatCourierId) return;
        const cleanText = (text || "").trim();
        if (!cleanText && !imageUrl) return;

        const msg = {
          id: Date.now().toString(),
          courierId: activeChatCourierId,
          sender: "admin",
          text: cleanText,
          image: imageUrl,
          time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
        };

        let msgs = [];
        try { msgs = JSON.parse(localStorage.getItem(`nabla_chat_${activeChatCourierId}`) || "[]"); } catch (e) {}
        msgs.push(msg);
        localStorage.setItem(`nabla_chat_${activeChatCourierId}`, JSON.stringify(msgs));
        if (syncChannel) syncChannel.postMessage({ type: "CHAT_MSG", msg });
        renderAdminChatMessages();
        renderAdminDashboard(false);
      }

      function openAdminChatModal(courierId, courierName) {
        activeChatCourierId = courierId;
        document.getElementById("admin-chat-title").innerText = `💬 Chat: ${courierName}`;
        renderAdminChatMessages();
        document.getElementById("admin-chat-modal").style.display = "flex";
      }

      function stopAdminCamera() {
        if (adminCamStream) {
          adminCamStream.getTracks().forEach(t => t.stop());
          adminCamStream = null;
        }
        document.getElementById("admin-cam-box").style.display = "none";
      }

      function buildAdminFallbackSnapshot() {
        const canvas = document.getElementById("admin-cam-canvas");
        canvas.width = 460; canvas.height = 260;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#0f172a"; ctx.fillRect(0, 0, 460, 260);
        ctx.fillStyle = "#6d28d9"; ctx.fillRect(130, 55, 200, 130);
        ctx.fillStyle = "#ffffff"; ctx.font = "bold 14px sans-serif";
        ctx.fillText("📦 LAMPIRAN FOTO BARANG (ADMIN)", 115, 115);
        ctx.font = "11px monospace";
        ctx.fillText(new Date().toLocaleString("id-ID"), 155, 140);
        return canvas.toDataURL("image/jpeg", 0.85);
      }

      document.getElementById("btn-chat-selected-courier").addEventListener("click", () => {
        const fleet = getFleetMap();
        const c = fleet[selectedCourierId];
        if (c) openAdminChatModal(c.courierId, c.courierName);
      });
      document.getElementById("btn-close-admin-chat").addEventListener("click", () => { stopAdminCamera(); document.getElementById("admin-chat-modal").style.display = "none"; });

      document.getElementById("btn-admin-send-chat").addEventListener("click", () => {
        const inp = document.getElementById("admin-chat-input");
        sendAdminChatMessage(inp.value, null);
        inp.value = "";
      });
      document.getElementById("admin-chat-input").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          const inp = document.getElementById("admin-chat-input");
          sendAdminChatMessage(inp.value, null);
          inp.value = "";
        }
      });
      document.getElementById("btn-admin-ask-photo").addEventListener("click", () => {
        sendAdminChatMessage("📷 Mohon kirimkan foto kondisi barang/paket yang sedang dibawa saat ini.", null);
      });

      document.getElementById("btn-admin-open-cam").addEventListener("click", async () => {
        const box = document.getElementById("admin-cam-box");
        const video = document.getElementById("admin-cam-video");
        box.style.display = "flex";
        try {
          adminCamStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          video.srcObject = adminCamStream;
        } catch (err) {
          video.poster = buildAdminFallbackSnapshot();
        }
      });
      document.getElementById("btn-admin-close-cam").addEventListener("click", stopAdminCamera);
      document.getElementById("btn-admin-snap-photo").addEventListener("click", () => {
        const video = document.getElementById("admin-cam-video");
        const canvas = document.getElementById("admin-cam-canvas");
        let img = "";
        if (adminCamStream && video.videoWidth > 0) {
          canvas.width = video.videoWidth; canvas.height = video.videoHeight;
          canvas.getContext("2d").drawImage(video, 0, 0);
          img = canvas.toDataURL("image/jpeg", 0.8);
        } else {
          img = buildAdminFallbackSnapshot();
        }
        sendAdminChatMessage("📷 Foto referensi paket dari Admin", img);
        stopAdminCamera();
      });

      // --- Pencarian Alamat Bebas & Kirim Order ---
      let selectedDispatchPlace = null;
      const dispInput = document.getElementById("disp-address-input");
      const dispSugBox = document.getElementById("disp-suggestions");
      let dispDebounce = null;

      async function searchAdminDestination(query) {
        const direct = query.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
        if (direct) return [{ title: "Titik Koordinat", subtitle: query, lat: parseFloat(direct[1]), lng: parseFloat(direct[2]) }];
        const results = [];
        try {
          const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query + " Semarang")}&lat=-6.9932&lon=110.4203&limit=6`);
          const data = await res.json();
          if (data && data.features) {
            data.features.forEach(f => {
              const p = f.properties;
              results.push({
                title: p.name || p.street || query,
                subtitle: [p.street, p.district || p.suburb, p.city].filter(Boolean).join(", "),
                lat: f.geometry.coordinates[1],
                lng: f.geometry.coordinates[0]
              });
            });
          }
        } catch (e) {}
        return results.slice(0, 7);
      }

      dispInput.addEventListener("input", () => {
        selectedDispatchPlace = null;
        clearTimeout(dispDebounce);
        const q = dispInput.value.trim();
        if (q.length < 3) { dispSugBox.style.display = "none"; return; }
        dispDebounce = setTimeout(async () => {
          const list = await searchAdminDestination(q);
          dispSugBox.innerHTML = "";
          list.forEach(item => {
            const div = document.createElement("div");
            div.style.cssText = "padding:7px 9px; border-bottom:1px solid #f1f5f9; cursor:pointer; font-size:0.75rem;";
            div.innerHTML = `<b>📍 ${item.title}</b><br><span style="color:#64748b; font-size:0.68rem;">${item.subtitle}</span>`;
            div.addEventListener("click", () => { selectedDispatchPlace = item; dispInput.value = item.title; dispSugBox.style.display = "none"; });
            dispSugBox.appendChild(div);
          });
          dispSugBox.style.display = list.length ? "block" : "none";
        }, 300);
      });

      document.getElementById("btn-dispatch-order").addEventListener("click", async () => {
        const targetCourierId = document.getElementById("disp-courier-target").value;
        const customer = document.getElementById("disp-customer").value.trim() || "Pemesan Nabla";
        const q = dispInput.value.trim();
        if (!q) { alert("Ketik alamat atau nama tujuan terlebih dahulu."); return; }
        let place = selectedDispatchPlace;
        if (!place) {
          const found = await searchAdminDestination(q);
          if (found.length > 0) place = found[0];
        }
        if (!place) { alert("Alamat tidak ditemukan."); return; }
        const order = { targetCourierId, customer, title: place.title, subtitle: place.subtitle || "", lat: place.lat, lng: place.lng, note: "Order dari Admin", ts: Date.now() };
        localStorage.setItem("nabla_admin_dispatch", JSON.stringify(order));
        if (syncChannel) syncChannel.postMessage({ type: "ADMIN_DISPATCH", order });
        dispInput.value = ""; selectedDispatchPlace = null;
        alert(`Order menuju "${place.title}" berhasil dikirim ke kurir!`);
      });

      document.getElementById("btn-fit-all-fleet").addEventListener("click", () => renderAdminDashboard(true));

      window.addEventListener("storage", (e) => {
        if (e.key === "nabla_multi_fleet_state" || e.key === "nabla_courier_roster") {
          syncDispatchDropdown();
          renderAdminDashboard(false);
        }
        if (e.key && e.key.startsWith("nabla_chat_")) {
          renderAdminChatMessages();
          renderAdminDashboard(false);
        }
      });
      if (syncChannel) {
        syncChannel.onmessage = (ev) => {
          if (!ev.data) return;
          if (ev.data.type === "FLEET_UPDATE") renderAdminDashboard(false);
          if (ev.data.type === "CHAT_MSG") { renderAdminChatMessages(); renderAdminDashboard(false); }
        };
      }

      syncDispatchDropdown();
      renderAdminDashboard(false);
    </script>
  </body>
</html>
ADMIN_EOF

echo "Semua fitur Armada Kurir (+/-), Chat Real-Time, & Kamera Bukti Foto Barang berhasil dipasang!"

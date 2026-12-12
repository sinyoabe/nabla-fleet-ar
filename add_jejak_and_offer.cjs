const fs = require("fs");

// ==========================================
// 1. UPDATE SRC/INDEX.HTML
// ==========================================
let html = fs.readFileSync("src/index.html", "utf8");

// Tambah tombol "📜 Jejak" di Header
if (!html.includes('id="btn-toggle-history"')) {
  html = html.replace(
    '<button class="btn-top" id="btn-toggle-log"',
    '<button class="btn-top" id="btn-toggle-history" title="Riwayat Jejak Pengiriman">📜 Jejak (<span id="history-count">0</span>)</button>\n        <button class="btn-top" id="btn-toggle-log"'
  );
}

// Tambah Drawer Jejak Pengiriman + Modal Rekap Selesai Semua + Banner Tawaran Pemesan
const extraUiHtml = `
    <!-- Drawer Jejak Pengiriman (Arsip History Harian) -->
    <div id="history-drawer" style="display:none; position:fixed; top:88px; right:10px; width:min(400px, calc(100% - 20px)); max-height:74vh; background:rgba(15, 23, 42, 0.98); backdrop-filter:blur(8px); border:1px solid #10b981; border-radius:10px; box-shadow:0 12px 30px rgba(0,0,0,0.85); z-index:70; color:#f8fafc; overflow:hidden; flex-direction:column;">
      <div style="padding:10px 12px; background:#064e3b; border-bottom:1px solid #10b981; display:flex; justify-content:space-between; align-items:center;">
        <span style="font-size:0.8rem; font-weight:800; color:#6ee7b7;">📜 Jejak Pengiriman (History)</span>
        <div style="display:flex; gap:6px;">
          <button id="btn-copy-history" class="btn-q-small" style="background:#10b981; border-color:#10b981; color:#0f172a;">Salin Rekap</button>
          <button id="btn-clear-history" class="btn-q-small">Hapus</button>
          <button id="btn-close-history" class="btn-q-small">✕</button>
        </div>
      </div>
      <div id="history-list" style="padding:10px; overflow-y:auto; max-height:60vh; display:flex; flex-direction:column; gap:8px; font-size:0.74rem;"></div>
    </div>

    <!-- Modal Rekap & Sinkronisasi Selesai Pengiriman Hari Ini -->
    <div id="all-done-modal" style="display:none; position:fixed; inset:0; background:rgba(2, 6, 23, 0.82); backdrop-filter:blur(5px); z-index:95; align-items:center; justify-content:center; padding:16px;">
      <div style="background:#1e293b; border:1px solid #10b981; border-radius:14px; width:min(430px, 100%); padding:16px; box-shadow:0 20px 45px rgba(0,0,0,0.9); display:flex; flex-direction:column; gap:11px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:0.95rem; font-weight:800; color:#34d399;">🎉 Semua Pengiriman Hari Ini Selesai!</span>
          <button id="btn-close-all-done" class="btn-q-small">✕</button>
        </div>
        <div id="all-done-summary" style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px; font-size:0.76rem; color:#e2e8f0; line-height:1.5;"></div>
        <div style="font-size:0.72rem; color:#94a3b8;">
          Klik tombol di bawah untuk mengarsipkan rute ke <b>Jejak Pengiriman</b>, membersihkan antrean hari ini, dan mengaktifkan penerimaan tawaran order berikutnya dari pemesan.
        </div>
        <button id="btn-archive-and-ready" style="background:#10b981; border:none; color:#0f172a; padding:10px 12px; border-radius:8px; font-size:0.8rem; font-weight:800; cursor:pointer; box-shadow:0 4px 14px rgba(16,185,129,0.45);">
          🧹 Bersihkan Pengiriman Hari Ini &amp; Catat Jejak Pengiriman
        </button>
      </div>
    </div>

    <!-- Banner Siap Menerima Tawaran Pengiriman Selanjutnya dari Pemesan -->
    <div id="next-offer-banner" style="display:none; position:fixed; bottom:18px; right:16px; width:min(360px, calc(100% - 32px)); background:rgba(15, 23, 42, 0.97); border:1px solid #38bdf8; border-left:5px solid #10b981; border-radius:12px; padding:12px; box-shadow:0 12px 30px rgba(0,0,0,0.8); z-index:92; backdrop-filter:blur(8px);">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <span style="font-size:0.7rem; font-weight:800; color:#34d399; letter-spacing:0.4px;">🟢 SIAP TERIMA TAWARAN PEMESAN</span>
        <button id="btn-close-offer-banner" style="background:transparent; border:none; color:#94a3b8; font-size:0.85rem; cursor:pointer;">✕</button>
      </div>
      <div id="offer-body" style="margin-top:6px; font-size:0.76rem; color:#e2e8f0; line-height:1.4;">
        Menunggu tawaran pengiriman baru dari pemesan, atau cari/simulasikan order masuk.
      </div>
      <div id="offer-actions" style="margin-top:9px; display:flex; gap:6px; flex-wrap:wrap;">
        <button id="btn-sim-incoming-offer" style="background:#0284c7; border:none; color:#fff; padding:6px 10px; border-radius:7px; font-size:0.73rem; font-weight:700; cursor:pointer;">📩 Cek / Simulasi Tawaran Masuk</button>
        <button id="btn-open-history-from-banner" style="background:#334155; border:1px solid #475569; color:#f8fafc; padding:6px 10px; border-radius:7px; font-size:0.73rem; font-weight:700; cursor:pointer;">📜 Lihat Jejak</button>
      </div>
    </div>
`;

if (!html.includes('id="history-drawer"')) {
  html = html.replace('<div id="delivery-bubble-stack"></div>', `<div id="delivery-bubble-stack"></div>\n${extraUiHtml}`);
  fs.writeFileSync("src/index.html", html, "utf8");
}

// ==========================================
// 2. UPDATE SRC/MAIN.JS
// ==========================================
let js = fs.readFileSync("src/main.js", "utf8");

const jejakAndOfferCode = `
// --- Sistem Jejak Pengiriman (History Harian) & Tawaran Order Selanjutnya ---
let deliveryHistory = [];
let pendingIncomingOffer = null;

function loadDeliveryHistory() {
  try {
    const raw = localStorage.getItem("nabla_delivery_history");
    deliveryHistory = raw ? JSON.parse(raw) : [];
  } catch (e) {
    deliveryHistory = [];
  }
  renderHistoryDrawer();
}

function saveDeliveryHistory() {
  try {
    localStorage.setItem("nabla_delivery_history", JSON.stringify(deliveryHistory));
  } catch (e) {}
  renderHistoryDrawer();
}

function renderHistoryDrawer() {
  const countEl = document.getElementById("history-count");
  const listEl = document.getElementById("history-list");
  if (countEl) countEl.innerText = deliveryHistory.length;
  if (!listEl) return;

  if (deliveryHistory.length === 0) {
    listEl.innerHTML = '<div style="text-align:center; color:#94a3b8; padding:16px;">Belum ada arsip Jejak Pengiriman yang dicatat.</div>';
    return;
  }

  listEl.innerHTML = deliveryHistory.map((rec, i) => {
    const stopsHtml = rec.stops.map((s, idx) =>
      \`<div style="margin-left:8px; color:#cbd5e1;">• #\${idx + 1} <b>\${s.title}</b> <span style="color:#6ee7b7;">(✓ Terkirim)</span></div>\`
    ).join("");

    return \`
      <div class="log-entry-card" style="border-left:3px solid #10b981;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <span style="font-weight:800; color:#34d399;">📦 Sesi #\${deliveryHistory.length - i} • \${rec.date}</span>
          <span style="font-size:0.68rem; color:#94a3b8;">Selesai \${rec.finishedAt}</span>
        </div>
        <div style="font-size:0.71rem; color:#38bdf8; margin-bottom:4px;">Total \${rec.stops.length} Titik Pengiriman</div>
        \${stopsHtml}
      </div>
    \`;
  }).join("");
}

function openAllDoneSummaryModal() {
  const modal = document.getElementById("all-done-modal");
  const summaryEl = document.getElementById("all-done-summary");
  if (!modal || !summaryEl) return;

  const todayStr = new Date().toLocaleDateString("id-ID", { weekday: "long", year: "numeric", month: "short", day: "numeric" });
  const nowStr = formatTimeWIB();
  const listHtml = deliveryQueue.map((s, idx) =>
    \`<div>✅ <b>Tujuan #\${idx + 1}:</b> \${s.title} <span style="color:#94a3b8;">(\${s.subtitle || "Titik Peta"})</span></div>\`
  ).join("");

  summaryEl.innerHTML = `
    <div style="color:#38bdf8; font-weight:700; margin-bottom:6px;">📅 \${todayStr} • Selesai pukul \${nowStr} WIB</div>
    <div style="display:flex; flex-direction:column; gap:4px;">\${listHtml}</div>
  `;
  modal.style.display = "flex";
}

function archiveTodayAndReadyForNextOffer() {
  const modal = document.getElementById("all-done-modal");
  if (modal) modal.style.display = "none";

  // 1. Catat ke arsip Jejak Pengiriman
  if (deliveryQueue.length > 0) {
    const record = {
      id: Date.now().toString(),
      date: new Date().toLocaleDateString("id-ID"),
      finishedAt: formatTimeWIB(),
      stops: deliveryQueue.map(s => ({
        title: s.title,
        subtitle: s.subtitle || "",
        lat: s.lat,
        lng: s.lng
      })),
      logsSnapshot: deliveryLogs.slice(0, 30)
    };
    deliveryHistory.unshift(record);
    saveDeliveryHistory();

    appendDeliveryLog(
      "COMPLETED",
      \`📜 Jejak Pengiriman Dicatat (\${record.stops.length} Titik)\`,
      \`Seluruh pengiriman hari ini telah diarsipkan dan dibersihkan. Kurir siap menerima order baru.\`,
      null
    );
  }

  // 2. Bersihkan seluruh pengiriman hari ini, bekas rute peta, & kembalikan posisi kurir ke GPS terkini
  deliveryQueue = [];
  activeStopId = null;
  relayAnchorPos = null;
  isDeliveryStarted = false;
  saveDeliveryQueue();

  if (lastGpsPos) {
    courierPos = { lat: lastGpsPos.lat, lng: lastGpsPos.lng };
    courierMarker.setLatLng([courierPos.lat, courierPos.lng]);
  }
  cancelTarget();

  // 3. Aktifkan status & banner penerimaan tawaran pengiriman selanjutnya dari pemesan
  document.getElementById("status-text").innerText = "🟢 Siap Terima Tawaran Pemesan";
  speakIndonesian("Pengiriman hari ini telah dibersihkan dan dicatat ke Jejak Pengiriman. Anda siap menerima tawaran pengiriman selanjutnya dari pemesan.", true);

  showReadyForNextOfferBanner();
}

function showReadyForNextOfferBanner() {
  const banner = document.getElementById("next-offer-banner");
  const body = document.getElementById("offer-body");
  const actions = document.getElementById("offer-actions");
  if (!banner || !body || !actions) return;

  pendingIncomingOffer = null;
  body.innerHTML = \`Pengiriman sebelumnya telah tercatat di <b>Jejak Pengiriman</b>.<br>Status Anda saat ini <span style="color:#34d399; font-weight:700;">Online &amp; Siap Menerima Tawaran</span> dari pemesan.\`;
  actions.innerHTML = \`
    <button id="btn-sim-incoming-offer" style="background:#0284c7; border:none; color:#fff; padding:6px 10px; border-radius:7px; font-size:0.73rem; font-weight:700; cursor:pointer;">📩 Cek Tawaran Masuk</button>
    <button id="btn-open-history-from-banner" style="background:#334155; border:1px solid #475569; color:#f8fafc; padding:6px 10px; border-radius:7px; font-size:0.73rem; font-weight:700; cursor:pointer;">📜 Jejak Pengiriman</button>
  \`;
  banner.style.display = "block";

  document.getElementById("btn-sim-incoming-offer").addEventListener("click", generateIncomingCustomerOffer);
  document.getElementById("btn-open-history-from-banner").addEventListener("click", () => {
    document.getElementById("history-drawer").style.display = "flex";
    renderHistoryDrawer();
  });
}

function generateIncomingCustomerOffer() {
  const sampleOffers = [
    {
      customer: "Pemesan • Kak Rina",
      title: "Lawang Sewu Semarang",
      subtitle: "Jl. Pemuda No. 160, Sekayu, Semarang Tengah",
      lat: -6.9839,
      lng: 110.4105,
      note: "Antar dokumen prioritas"
    },
    {
      customer: "Pemesan • Pak Hendra",
      title: "Stasiun Semarang Tawang",
      subtitle: "Jl. Taman Tawang No. 1, Semarang Utara",
      lat: -6.9644,
      lng: 110.4281,
      note: "Paket reguler • COD lunas"
    },
    {
      customer: "Pemesan • Mbak Dita",
      title: "Lingkar Coffee & Idea (Pleburan)",
      subtitle: "Jl. Pleburan Barat No. 26, Semarang Selatan",
      lat: -6.9946,
      lng: 110.4237,
      note: "Titip di resepsionis"
    }
  ];

  const pick = sampleOffers[Math.floor(Math.random() * sampleOffers.length)];
  const distMeters = Math.round(getDistanceMeters(courierPos.lat, courierPos.lng, pick.lat, pick.lng));
  pendingIncomingOffer = pick;

  const body = document.getElementById("offer-body");
  const actions = document.getElementById("offer-actions");
  body.innerHTML = \`
    <div style="color:#fbbf24; font-weight:800; margin-bottom:2px;">🔔 Tawaran Pengiriman Baru (\${pick.customer})</div>
    <div><b>Tujuan:</b> \${pick.title} (\${formatShortDistance(distMeters)})</div>
    <div style="font-size:0.7rem; color:#94a3b8;">\${pick.subtitle} • <i>\${pick.note}</i></div>
  \`;
  actions.innerHTML = \`
    <button id="btn-accept-offer" style="flex:1; background:#10b981; border:none; color:#0f172a; padding:6px 10px; border-radius:7px; font-size:0.74rem; font-weight:800; cursor:pointer;">✓ Terima Tawaran</button>
    <button id="btn-decline-offer" style="background:#475569; border:none; color:#fff; padding:6px 10px; border-radius:7px; font-size:0.73rem; font-weight:700; cursor:pointer;">Lewati</button>
  \`;

  speakIndonesian(\`Tawaran pengiriman baru dari pemesan menuju \${pick.title}.\`, true);

  document.getElementById("btn-accept-offer").addEventListener("click", () => {
    if (!pendingIncomingOffer) return;
    const accepted = pendingIncomingOffer;
    pendingIncomingOffer = null;
    document.getElementById("next-offer-banner").style.display = "none";

    appendDeliveryLog(
      "TRANSIT",
      \`🤝 Terima Tawaran Pemesan: \${accepted.title}\`,
      \`\${accepted.customer} • \${accepted.note}\`,
      1
    );

    isDeliveryStarted = false;
    addPlaceToQueue({
      title: accepted.title,
      subtitle: accepted.subtitle,
      lat: accepted.lat,
      lng: accepted.lng
    }, true);
    document.getElementById("queue-drawer").style.display = "block";
    speakIndonesian(\`Tawaran diterima. Tekan Mulai Kirim saat Anda siap berangkat menuju \${accepted.title}.\`, true);
  });

  document.getElementById("btn-decline-offer").addEventListener("click", showReadyForNextOfferBanner);
}

document.getElementById("btn-toggle-history").addEventListener("click", () => {
  const drawer = document.getElementById("history-drawer");
  drawer.style.display = drawer.style.display === "flex" ? "none" : "flex";
  renderHistoryDrawer();
});
document.getElementById("btn-close-history").addEventListener("click", () => {
  document.getElementById("history-drawer").style.display = "none";
});
document.getElementById("btn-clear-history").addEventListener("click", () => {
  if (confirm("Hapus seluruh arsip Jejak Pengiriman?")) {
    deliveryHistory = [];
    saveDeliveryHistory();
  }
});
document.getElementById("btn-copy-history").addEventListener("click", () => {
  if (deliveryHistory.length === 0) return;
  const text = deliveryHistory.map((r, idx) =>
    \`Sesi #\${deliveryHistory.length - idx} (\${r.date} • Selesai \${r.finishedAt}):\\n\` +
    r.stops.map((s, i) => \`  \${i + 1}. \${s.title} - \${s.subtitle}\`).join("\\n")
  ).join("\\n\\n");
  navigator.clipboard.writeText(text).then(() => {
    alert("Rekap Jejak Pengiriman berhasil disalin!");
  });
});

document.getElementById("btn-archive-and-ready").addEventListener("click", archiveTodayAndReadyForNextOffer);
document.getElementById("btn-close-all-done").addEventListener("click", () => {
  document.getElementById("all-done-modal").style.display = "none";
});
document.getElementById("btn-close-offer-banner").addEventListener("click", () => {
  document.getElementById("next-offer-banner").style.display = "none";
});
`;

js = js.replace(
  "// --- Sistem Log Laporan & Bubble Notifikasi Status Pengiriman ---",
  `${jejakAndOfferCode}\n// --- Sistem Log Laporan & Bubble Notifikasi Status Pengiriman ---`
);

// Sinkronkan cabang "seluruh paket selesai" di completeStopInQueue agar membuka modal Bersihkan & Catat Jejak Pengiriman
const oldAllDoneBranch = `  } else {
    activeStopId = null;
    isDeliveryStarted = false;
    updateSendNowButtonUI();
    renderQueueUI();
    speakIndonesian(\`Tujuan ke \${idx + 1} selesai. Seluruh pengiriman hari ini telah terkirim!\`, true);
    document.getElementById("status-text").innerText = "Semua Paket Selesai ✓";
    document.getElementById("ar-marker").style.display = "none";
    document.getElementById("turn-instruction-pill").style.display = "none";
    clearRouteLayers();
    if (map.hasLayer(targetMarker)) map.removeLayer(targetMarker);
    fitMapToRoute();
  }`;

const newAllDoneBranch = `  } else {
    activeStopId = null;
    isDeliveryStarted = false;
    updateSendNowButtonUI();
    renderQueueUI();
    speakIndonesian(\`Tujuan ke \${idx + 1} selesai. Seluruh pengiriman hari ini telah terkirim! Silakan bersihkan pengiriman hari ini dan catat Jejak Pengiriman.\`, true);
    document.getElementById("status-text").innerText = "Semua Paket Selesai ✓";
    document.getElementById("ar-marker").style.display = "none";
    document.getElementById("turn-instruction-pill").style.display = "none";
    clearRouteLayers();
    if (map.hasLayer(targetMarker)) map.removeLayer(targetMarker);
    fitMapToRoute();
    openAllDoneSummaryModal();
  }`;

js = js.replace(oldAllDoneBranch, newAllDoneBranch);

// Juga sinkronkan tombol "🧹 Bersihkan" di drawer antrean jika seluruh paket sudah selesai
const oldClearAllDoneCheck = `  if (deliveryQueue.length === 0) {
    activeStopId = null;
    cancelTarget();
  }`;

const newClearAllDoneCheck = `  if (deliveryQueue.length === 0) {
    activeStopId = null;
    cancelTarget();
    document.getElementById("status-text").innerText = "🟢 Siap Terima Tawaran Pemesan";
    showReadyForNextOfferBanner();
  }`;

js = js.replace(oldClearAllDoneCheck, newClearAllDoneCheck);

// Muat Jejak Pengiriman saat aplikasi dibuka
js = js.replace("loadDeliveryLogs();", "loadDeliveryHistory();\nloadDeliveryLogs();");

fs.writeFileSync("src/main.js", js, "utf8");
console.log("Sinkronisasi Selesai Pengiriman, Jejak Pengiriman, & Tawaran Pemesan berhasil dipasang!");

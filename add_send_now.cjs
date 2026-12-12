const fs = require("fs");

// ==========================================
// 1. UPDATE INDEX.HTML (Tambah tombol "🚀 Kirim Sekarang")
// ==========================================
let html = fs.readFileSync("index.html", "utf8");

if (!html.includes('id="btn-send-now"')) {
  html = html.replace(
    '<button id="btn-edit-current-target"',
    '<button id="btn-send-now" style="background:#10b981; border:none; color:#ffffff; padding:4px 10px; border-radius:6px; font-size:0.74rem; font-weight:700; cursor:pointer; box-shadow:0 2px 8px rgba(16,185,129,0.4);">🚀 Kirim Sekarang</button>\n          <button id="btn-edit-current-target"'
  );
  fs.writeFileSync("index.html", html, "utf8");
}

// ==========================================
// 2. UPDATE SRC/MAIN.JS (Tahan narator & mulai pengiriman hanya saat "Kirim Sekarang" diklik)
// ==========================================
let js = fs.readFileSync("src/main.js", "utf8");

// Tambah state isDeliveryStarted
js = js.replace(
  "let hasActiveTarget = true;",
  "let hasActiveTarget = true;\nlet isDeliveryStarted = false;"
);

// Helper untuk memperbarui tampilan tombol Kirim Sekarang
const sendNowHelper = `
function updateSendNowButtonUI() {
  const btn = document.getElementById("btn-send-now");
  if (!btn) return;
  if (!hasActiveTarget) {
    btn.style.display = "none";
    return;
  }
  btn.style.display = "inline-block";
  if (isDeliveryStarted) {
    btn.innerText = "🚚 Sedang Dikirim";
    btn.style.background = "#0284c7";
    btn.style.boxShadow = "none";
  } else {
    btn.innerText = "🚀 Kirim Sekarang";
    btn.style.background = "#10b981";
    btn.style.boxShadow = "0 2px 8px rgba(16,185,129,0.45)";
  }
}

function startDeliveryNow() {
  if (!hasActiveTarget || !targetPos) return;
  isDeliveryStarted = true;
  announcedNear = false;
  announcedArrived = false;
  lastSpokenStepIndex = -1;
  updateSendNowButtonUI();

  const rawLabel = document.getElementById("target-address-text").innerText;
  const shortTitle = rawLabel.split(",")[0].trim();

  updateNavigation();
  fitMapToRoute();

  speakIndonesian(\`Memulai pengiriman menuju \${shortTitle}. Ikuti arah rute pada peta.\`, true);

  if (typeof appendDeliveryLog === "function") {
    const activeIdx = deliveryQueue.findIndex(s => s.id === activeStopId && !s.completed);
    appendDeliveryLog(
      "TRANSIT",
      \`🚀 Mulai Pengiriman: \${shortTitle}\`,
      \`Kurir berangkat menuju lokasi tujuan.\`,
      activeIdx !== -1 ? activeIdx + 1 : null
    );
  }
  if (typeof showNotificationBubble === "function") {
    showNotificationBubble({
      mode: "transit",
      badgeText: "PENGIRIMAN DIMULAI",
      heading: shortTitle,
      subtext: rawLabel,
      statusLabel: "Proses Sedang Pengiriman",
      autoHideMs: 5500
    });
  }
}

document.getElementById("btn-send-now").addEventListener("click", startDeliveryNow);
`;

js = js.replace(
  "// --- Sistem Navigasi Suara Bahasa Indonesia ---",
  `${sendNowHelper}\n// --- Sistem Navigasi Suara Bahasa Indonesia ---`
);

// Pada selectPlace: jangan biarkan narator langsung berbicara otomatis saat pencarian/Enter
js = js.replace(
  "async function selectPlace(place, speak = true) {",
  "async function selectPlace(place, speak = false) {"
);

// Saat selectPlace dipanggil dari pencarian / Enter, set mode Pratinjau (belum mulai kirim) kecuali sedang estafet aktif
const oldSelectPlaceBody = `  renderQueueUI();
  await fetchRoadRoute();
  updateNavigation();
  fitMapToRoute();
  if (speak) speakIndonesian(\`Rute menuju \${place.title} siap.\`, true);`;

const newSelectPlaceBody = `  updateSendNowButtonUI();
  renderQueueUI();
  await fetchRoadRoute();
  updateNavigation();
  fitMapToRoute();
  if (speak && isDeliveryStarted) {
    speakIndonesian(\`Rute menuju \${place.title} siap.\`, true);
  }`;

js = js.replace(oldSelectPlaceBody, newSelectPlaceBody);

// Pada executeSearch (tekan Enter / tombol Cari): pastikan isDeliveryStarted = false & speak = false
js = js.replace(
  "await selectPlace(places[0]);",
  "isDeliveryStarted = false;\n      await selectPlace(places[0], false);"
);

// Pada klik sugesti dropdown: set isDeliveryStarted = false & speak = false
js = js.replace(
  'div.querySelector(".sug-main").addEventListener("click", () => selectPlace(place));',
  'div.querySelector(".sug-main").addEventListener("click", () => { isDeliveryStarted = false; selectPlace(place, false); });'
);

// Pada klik peta: set isDeliveryStarted = false agar tidak langsung bersuara sebelum klik Kirim Sekarang
js = js.replace(
  "  activateTargetUI(clickedLat, clickedLng);\n  resolveAddressName(clickedLat, clickedLng);",
  "  isDeliveryStarted = false;\n  updateSendNowButtonUI();\n  activateTargetUI(clickedLat, clickedLng);\n  resolveAddressName(clickedLat, clickedLng);"
);

// Pada checkVoiceGuidance: narator suara & deteksi tiba hanya aktif jika isDeliveryStarted === true
js = js.replace(
  "function checkVoiceGuidance(distMeters) {\n  const pill = document.getElementById(\"turn-instruction-pill\");",
  "function checkVoiceGuidance(distMeters) {\n  if (!isDeliveryStarted) return;\n  const pill = document.getElementById(\"turn-instruction-pill\");"
);

// Pada startSimulation: otomatis aktifkan isDeliveryStarted jika tombol Simulasi ditekan
js = js.replace(
  "function startSimulation() {\n  if (routeCoords.length < 2) return;",
  "function startSimulation() {\n  if (routeCoords.length < 2) return;\n  if (!isDeliveryStarted) { isDeliveryStarted = true; updateSendNowButtonUI(); }"
);

// Pada updateNavigation: tampilkan status "Siap Dikirim (Klik Kirim Sekarang)" jika belum dimulai
js = js.replace(
  '  document.getElementById("status-text").innerText = res.status;',
  '  document.getElementById("status-text").innerText = isDeliveryStarted ? res.status : "Siap Dikirim — Tekan Kirim Sekarang";'
);

// Pada cancelTarget: reset isDeliveryStarted = false
js = js.replace(
  "  hasActiveTarget = false;\n  targetPos = null;",
  "  hasActiveTarget = false;\n  isDeliveryStarted = false;\n  updateSendNowButtonUI();\n  targetPos = null;"
);

// Pada startStopFromQueue: saat kurir klik salah satu tujuan di antrean, langsung mulai kirim ke titik tersebut
js = js.replace(
  "  stop.completed = false;\n  activeStopId = id;",
  "  stop.completed = false;\n  activeStopId = id;\n  isDeliveryStarted = true;\n  updateSendNowButtonUI();"
);

// Pada completeStopInQueue saat lanjut ke tujuan berikutnya: pertahankan status sedang pengiriman estafet
js = js.replace(
  "    activeStopId = nextPending.id;\n    renderQueueUI();",
  "    activeStopId = nextPending.id;\n    isDeliveryStarted = true;\n    updateSendNowButtonUI();\n    renderQueueUI();"
);

// Saat seluruh paket selesai: reset isDeliveryStarted
js = js.replace(
  "    activeStopId = null;\n    renderQueueUI();",
  "    activeStopId = null;\n    isDeliveryStarted = false;\n    updateSendNowButtonUI();\n    renderQueueUI();"
);

// Pastikan saat startup aplikasi pertama kali dibuka/refresh, narator belum otomatis mengarahkan sebelum klik Kirim Sekarang
js = js.replace(
  "if (deliveryQueue.length > 0) {\n  syncActiveStopWithQueue(true);",
  "updateSendNowButtonUI();\nif (deliveryQueue.length > 0) {\n  syncActiveStopWithQueue(true);"
);

fs.writeFileSync("src/main.js", js, "utf8");
console.log("Tombol Kirim Sekarang berhasil ditambahkan!");

(function() {

  // Mode Real: catat HANYA order yang diketik manual oleh Admin dan dikirim lewat tombol "Kirim Order"
  document.addEventListener("click", function(e) {
    var btn = e.target && e.target.closest("button");
    if (!btn) return;
    if (/Kirim\s*Order/i.test((btn.textContent || "").trim())) {
      var formArea = btn.parentElement;
      if (!formArea) return;
      var inputs = Array.from(formArea.querySelectorAll("input[type='text'], input:not([type])"));
      var addrInput = inputs[inputs.length - 1];
      var dest = addrInput ? addrInput.value.trim() : "";
      if (!dest) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return false;
      }
      try {
        var list = JSON.parse(localStorage.getItem("nabla_explicit_admin_orders") || "[]");
        var norm = dest.toLowerCase();
        if (list.indexOf(norm) === -1) {
          list.push(norm);
          localStorage.setItem("nabla_explicit_admin_orders", JSON.stringify(list));
        }
      } catch (err) {}
    }
  }, true);

  if (!document.getElementById("nabla-admin-split-flow-css")) {
    var style = document.createElement("style");
    style.id = "nabla-admin-split-flow-css";
    style.textContent = [
      ".nabla-admin-map-split-wrap { display: grid; grid-template-columns: 38% 62%; gap: 12px; align-items: stretch; width: 100%; margin-top: 8px; }",
      "@media (max-width: 900px) { .nabla-admin-map-split-wrap { grid-template-columns: 1fr; } }",
      ".nabla-admin-flow-panel { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; max-height: 360px; overflow-y: auto; }",
      ".nabla-flow-header { display: flex; align-items: center; justify-content: space-between; font-size: 11px; font-weight: 800; color: #334155; text-transform: uppercase; letter-spacing: 0.3px; padding-bottom: 8px; margin-bottom: 10px; border-bottom: 1px solid #e2e8f0; }",
      ".nabla-flow-draft-box { background: #fffbeb; border: 1px dashed #f59e0b; color: #92400e; border-radius: 8px; padding: 7px 9px; font-size: 11.5px; margin-bottom: 10px; }",
      ".nabla-flow-timeline { position: relative; padding-left: 22px; display: flex; flex-direction: column; gap: 10px; }",
      ".nabla-flow-timeline::before { content: ''; position: absolute; left: 8px; top: 8px; bottom: 8px; width: 2px; background: #cbd5e1; }",
      ".nabla-flow-step { position: relative; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 9px; padding: 7px 10px; font-size: 12px; }",
      ".nabla-flow-step.is-active { border: 1.5px solid #7c3aed; background: #faf5ff; }",
      ".nabla-flow-step.is-delivered { border-color: #bbf7d0; background: #f0fdf4; }",
      ".nabla-flow-dot { position: absolute; left: -20px; top: 10px; width: 14px; height: 14px; border-radius: 50%; font-size: 9px; font-weight: 800; display: flex; align-items: center; justify-content: center; color: #ffffff; background: #94a3b8; }",
      ".nabla-flow-step.is-active .nabla-flow-dot { background: #7c3aed; }",
      ".nabla-flow-step.is-delivered .nabla-flow-dot { background: #16a34a; }",
      ".nabla-flow-badge { display: inline-block; font-size: 9.5px; font-weight: 700; padding: 1px 6px; border-radius: 4px; margin-top: 4px; }",
      ".nabla-flow-badge.src-kurir { background: #e0f2fe; color: #0369a1; }",
      ".nabla-flow-badge.src-admin { background: #f3e8ff; color: #6d28d9; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function injectAdminClearAllButton() {
    var topBtn = Array.from(document.querySelectorAll("button")).find(function(b) {
      return /Buka Layar Kurir/i.test((b.textContent || "").trim());
    });
    if (!topBtn || !topBtn.parentElement || document.getElementById("nabla-admin-reset-all-btn")) return;

    var resetBtn = document.createElement("button");
    resetBtn.id = "nabla-admin-reset-all-btn";
    resetBtn.type = "button";
    resetBtn.textContent = "Reset Antrean";
    resetBtn.style.cssText = "padding:6px 12px;border-radius:8px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;font-size:11.5px;font-weight:700;cursor:pointer;margin-right:6px;";
    resetBtn.onclick = function() {
      try {
        var keys = [];
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k !== "nabla_last_gps" && !/roster|fleet/i.test(k)) keys.push(k);
        }
        keys.forEach(function(k) { localStorage.removeItem(k); });
        localStorage.setItem("nabla_admin_force_clear_ts", String(Date.now()));
      } catch (e) {}
      location.reload();
    };
    topBtn.parentElement.insertBefore(resetBtn, topBtn);
  }

  function setupSplitMapContainer() {
    var mapEl = document.querySelector(".leaflet-container") || document.getElementById("map") || document.getElementById("adminMap");
    if (!mapEl) return false;
    if (mapEl.parentElement && mapEl.parentElement.classList.contains("nabla-admin-map-split-wrap")) return true;

    var wrap = document.createElement("div");
    wrap.className = "nabla-admin-map-split-wrap";

    var leftFlow = document.createElement("div");
    leftFlow.className = "nabla-admin-flow-panel";
    leftFlow.id = "nabla-admin-left-flow";
    leftFlow.innerHTML =
      '<div class="nabla-flow-header">' +
        '<span>Alur Tujuan Pengiriman</span>' +
        '<span id="nabla-flow-count-pill" style="background:#ede9fe;color:#6d28d9;padding:2px 7px;border-radius:999px;">0 Titik</span>' +
      '</div>' +
      '<div id="nabla-flow-draft-slot"></div>' +
      '<div id="nabla-flow-steps-list" class="nabla-flow-timeline">' +
        '<div style="font-size:12px;color:#64748b;">Belum ada rute aktif.</div>' +
      '</div>';

    mapEl.parentNode.insertBefore(wrap, mapEl);
    wrap.appendChild(leftFlow);
    wrap.appendChild(mapEl);

    setTimeout(function() {
      window.dispatchEvent(new Event("resize"));
      if (typeof map !== "undefined" && map && typeof map.invalidateSize === "function") {
        map.invalidateSize();
      }
    }, 250);

    return true;
  }

  function renderAdminVerticalFlow() {
    injectAdminClearAllButton();
    setupSplitMapContainer();

    var listEl = document.getElementById("nabla-flow-steps-list");
    var draftSlot = document.getElementById("nabla-flow-draft-slot");
    var countPill = document.getElementById("nabla-flow-count-pill");
    if (!listEl) return;

    var liveData = null;
    try {
      var raw = localStorage.getItem("nabla_live_kurir_flow_sync");
      if (raw) liveData = JSON.parse(raw);
    } catch (e) {}

    if (draftSlot) {
      if (liveData && liveData.draftInput && !/^#[0-9]+/.test(liveData.draftInput)) {
        draftSlot.innerHTML =
          '<div class="nabla-flow-draft-box">' +
            '<div style="font-size:10px;font-weight:800;text-transform:uppercase;">Sedang Diketik Kurir:</div>' +
            '<div style="font-weight:700;margin-top:2px;">' + liveData.draftInput + '</div>' +
          '</div>';
      } else {
        draftSlot.innerHTML = "";
      }
    }

    // Ambil hanya daftar titik aktif/terkirim dari sinkronisasi langsung (bukan dari tabel riwayat bawah agar tidak terduplikasi)
    var stops = (liveData && Array.isArray(liveData.stops)) ? liveData.stops : [];

    // Jika liveData kosong, cek baris tabel yang statusnya masih "Sedang Dikirim" atau "Siap Dikirim" saja
    if (stops.length === 0) {
      document.querySelectorAll("table tbody tr").forEach(function(tr) {
        var tds = tr.querySelectorAll("td");
        if (tds.length >= 4) {
          var tujuan = tds[1].textContent.trim();
          var stTxt = tds[3].textContent.trim();
          if (/Sedang Dikirim|Siap Dikirim/i.test(stTxt)) {
            stops.push({
              title: tujuan,
              status: /Sedang Dikirim/i.test(stTxt) ? "active" : "queued",
              source: "Admin"
            });
          }
        }
      });
    }

    if (countPill) countPill.textContent = stops.length + " Titik";

    if (stops.length === 0) {
      listEl.innerHTML = '<div style="font-size:12px;color:#64748b;">Belum ada rute aktif.</div>';
      return;
    }

    listEl.innerHTML = stops.map(function(st, idx) {
      var cls = st.status === "delivered" ? "is-delivered" : (st.status === "active" ? "is-active" : "");
      var statusLabel = st.status === "delivered" ? "Terkirim" : (st.status === "active" ? "Tujuan Aktif" : "Antrean Berikutnya");
      var srcCls = st.source === "Kurir" ? "src-kurir" : "src-admin";
      var srcText = st.source === "Kurir" ? "Input Kurir" : "Order Admin";

      return (
        '<div class="nabla-flow-step ' + cls + '">' +
          '<span class="nabla-flow-dot">' + (idx + 1) + '</span>' +
          '<div style="font-weight:700;color:#0f172a;line-height:1.3;">' + st.title + '</div>' +
          '<div style="font-size:11px;color:#475569;margin-top:2px;">' + statusLabel + '</div>' +
          '<span class="nabla-flow-badge ' + srcCls + '">' + srcText + '</span>' +
        '</div>'
      );
    }).join("");
  }

  window.addEventListener("storage", function(e) {
    if (e.key === "nabla_live_kurir_flow_sync") renderAdminVerticalFlow();
  });

  
  var lastConfirmedTs = 0;
  function checkKurirImmediateConfirmation() {
    try {
      var raw = localStorage.getItem("nabla_kurir_confirmed_dispatch");
      if (!raw) return;
      var info = JSON.parse(raw);
      if (!info || !info.ts || info.ts === lastConfirmedTs) return;
      lastConfirmedTs = info.ts;

      // Ubah pill status kanan atas peta Admin langsung menjadi "Dalam Pengiriman"
      document.querySelectorAll("span, div, button").forEach(function(el) {
        if (el.children.length === 0) {
          var t = (el.textContent || "").trim();
          if (/Standby|Pilih Tujuan|Menuju Lokasi/i.test(t)) {
            el.textContent = "Dalam Pengiriman (" + info.confirmedAt + ")";
            el.style.background = "#dcfce7";
            el.style.color = "#15803d";
            el.style.borderColor = "#86efac";
          }
        }
      });

      // Tambahkan catatan respon instan di panel Log Aktivitas Admin
      var logHeader = Array.from(document.querySelectorAll("div, h3, h4")).find(function(el) {
        return el.children.length === 0 && /Log Aktivitas:/i.test((el.textContent || "").trim());
      });
      if (logHeader && logHeader.parentElement) {
        var note = document.createElement("div");
        note.style.cssText = "font-size:11.5px;font-weight:700;color:#15803d;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:6px 9px;margin-top:6px;";
        note.textContent = "[" + info.confirmedAt + "] Kurir konfirmasi berangkat — Status: DALAM PENGIRIMAN.";
        logHeader.parentElement.appendChild(note);
      }
    } catch (e) {}
  }

  window.addEventListener("storage", function(e) {
    if (e.key === "nabla_kurir_confirmed_dispatch") checkKurirImmediateConfirmation();
  });
  setInterval(checkKurirImmediateConfirmation, 1500);

  
  function enforceExactKurirStopsInAdmin() {
    try {
      var raw = localStorage.getItem("nabla_live_kurir_flow_sync");
      if (!raw) return;
      var live = JSON.parse(raw);
      if (!live || !Array.isArray(live.stops)) return;

      var validStops = live.stops;
      var activeStopsCount = validStops.filter(function(s) { return s.status !== "delivered"; }).length;
      var deliveredStopsCount = validStops.filter(function(s) { return s.status === "delivered"; }).length;

      // 1. Pangkas baris hantu "Sedang Dikirim / Siap Dikirim" di tabel bawah Admin yang melebihi daftar nyata kurir
      var activeRows = [];
      document.querySelectorAll("table tbody tr").forEach(function(tr) {
        var tds = tr.querySelectorAll("td");
        if (tds.length >= 4) {
          var st = (tds[3].textContent || "").trim();
          if (/Sedang Dikirim|Siap Dikirim/i.test(st)) {
            activeRows.push(tr);
          }
        }
      });

      if (activeRows.length > activeStopsCount) {
        for (var i = activeStopsCount; i < activeRows.length; i++) {
          activeRows[i].remove();
        }
      }

      // 2. Perbarui teks ringkasan "X Sedang Dikirim / Antrean" di kartu atas Admin agar akurat
      document.querySelectorAll("div, span").forEach(function(el) {
        if (el.children.length === 0) {
          var txt = (el.textContent || "").trim();
          if (/^[0-9]+\s+Sedang Dikirim\s*\/\s*Antrean$/i.test(txt)) {
            var exactTxt = activeStopsCount + " Sedang Dikirim / Antrean";
            if (txt !== exactTxt) el.textContent = exactTxt;
          }
        }
      });

      // 3. Hapus pin hantu bernomor > total titik nyata dari peta Admin
      var maxPin = validStops.length;
      if (maxPin > 0 && typeof map !== "undefined" && map && typeof map.eachLayer === "function") {
        map.eachLayer(function(layer) {
          if (!layer || typeof layer.getLatLng !== "function") return;
          var html = String((layer.options && layer.options.icon && layer.options.icon.options && layer.options.icon.options.html) || "");
          var m = html.match(/>\s*([1-9][0-9]*)\s*</);
          if (m && parseInt(m[1], 10) > maxPin) {
            map.removeLayer(layer);
          }
        });
      }
    } catch (e) {}
  }

  setInterval(enforceExactKurirStopsInAdmin, 1500);

  
  var lastProcessedFlowTs = 0;
  var lastLoggedDeliveredCount = 0;

  function applyLiveKurirProgressToAdmin() {
    try {
      var raw = localStorage.getItem("nabla_live_kurir_flow_sync");
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.stops)) return;

      var delivered = data.stops.filter(function(s) { return s.status === "delivered"; });
      var active = data.stops.filter(function(s) { return s.status !== "delivered"; });

      // 1. Update stempel waktu "Update: HH.MM.SS" di pojok kiri bawah Admin
      if (data.timeStr) {
        document.querySelectorAll("div, span").forEach(function(el) {
          if (el.children.length === 0 && /^Update:s*[0-9]{2}[:.][0-9]{2}[:.][0-9]{2}$/i.test((el.textContent || "").trim())) {
            el.textContent = "Update: " + data.timeStr;
          }
        });
      }

      // 2. Update kartu "Total Paket Selesai" & subteks "X Sedang Dikirim / Antrean"
      document.querySelectorAll("div, span, h2, h3").forEach(function(el) {
        if (el.children.length === 0) {
          var t = (el.textContent || "").trim();
          if (/^[0-9]+s+Paket$/i.test(t) && delivered.length > 0) {
            var newPkgTxt = delivered.length + " Paket";
            if (t !== newPkgTxt) el.textContent = newPkgTxt;
          }
          if (/^[0-9]+s+Sedang Dikirims*/s*Antrean$/i.test(t)) {
            var newActiveTxt = active.length + " Sedang Dikirim / Antrean";
            if (t !== newActiveTxt) el.textContent = newActiveTxt;
          }
        }
      });

      // 3. Sinkronkan status baris di tabel bawah Admin ("Sedang Dikirim" -> "Selesai")
      var tableRows = Array.from(document.querySelectorAll("table tbody tr"));
      tableRows.forEach(function(tr) {
        var tds = tr.querySelectorAll("td");
        if (tds.length >= 4) {
          var rowDest = (tds[1].textContent || "").trim().toLowerCase();
          var isDone = delivered.some(function(d) {
            return d.title && rowDest.indexOf(d.title.toLowerCase()) !== -1;
          });
          if (isDone) {
            var badge = tds[3].querySelector("span, div") || tds[3];
            if ((badge.textContent || "").trim() !== "Selesai") {
              badge.textContent = "Selesai";
              badge.style.background = "#dcfce7";
              badge.style.color = "#15803d";
            }
          }
        }
      });

      // 4. Jika semua tugas selesai (active.length === 0 && delivered.length > 0), ubah status kanan atas ke "Semua Tugas Selesai"
      if (active.length === 0 && delivered.length > 0) {
        document.querySelectorAll("span, div, button").forEach(function(el) {
          if (el.children.length === 0) {
            var t = (el.textContent || "").trim();
            if (/Dalam Pengiriman|Menuju Lokasi|Sedang Dikirim/i.test(t)) {
              el.textContent = "Selesai Semua (" + (data.timeStr || "") + ")";
              el.style.background = "#dcfce7";
              el.style.color = "#15803d";
            }
          }
        });
      }

      // 5. Tambahkan catatan otomatis di Log Aktivitas setiap kali jumlah paket selesai bertambah
      if (delivered.length > lastLoggedDeliveredCount) {
        lastLoggedDeliveredCount = delivered.length;
        var lastStop = delivered[delivered.length - 1];
        var logHeader = Array.from(document.querySelectorAll("div, h3, h4")).find(function(el) {
          return el.children.length === 0 && /Log Aktivitas:/i.test((el.textContent || "").trim());
        });
        if (logHeader && logHeader.parentElement && lastStop) {
          var entry = document.createElement("div");
          entry.style.cssText = "font-size:11.5px;font-weight:700;color:#15803d;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:6px 9px;margin-top:6px;";
          entry.textContent = "[" + (data.timeStr || "") + "] Tiba & Selesai: " + lastStop.title;
          logHeader.parentElement.appendChild(entry);
        }
      }
    } catch (e) {}
  }

  window.addEventListener("storage", function(e) {
    if (e.key === "nabla_live_kurir_flow_sync") applyLiveKurirProgressToAdmin();
  });
  setInterval(applyLiveKurirProgressToAdmin, 1500);

  window.addEventListener("load", function() {
    setTimeout(renderAdminVerticalFlow, 350);
    setInterval(renderAdminVerticalFlow, 800);
  });
})();

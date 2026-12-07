// =========================================================
// MULTIPLAYER DUAL-TRANSPORT: PEERJS P2P + WSS RELAY + LOCAL TAB
// (Menjamin Mabar Co-op & Duel 1v1 tembus beda WiFi, Kuota 4G/5G & NAT)
// =========================================================

const PEER_CONFIG = {
  debug: 1,
  config: {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "stun:global.stun.twilio.com:3478" },
    ],
  },
};

const WSS_RELAY_BROKERS = [
  "wss://broker.emqx.io:8084/mqtt",
  "wss://test.mosquitto.org:8081/mqtt",
  "wss://broker.hivemq.com:8884/mqtt",
];

let peer = null;
let conn = null;
let joinTimeoutTimer = null;
let joinRetryTimer = null;
let helloPulseTimer = null;
let outgoingMsgSeq = 0;
const seenMsgKeys = new Set();

const localTabChannel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("cswap_coop_room_v3")
    : null;

const myPeerSessionId = "usr-" + Math.random().toString(36).slice(2, 9);

function wrapEnvelope(payload) {
  return {
    _s: myPeerSessionId,
    _n: ++outgoingMsgSeq,
    p: payload,
  };
}

function receiveEnvelope(raw) {
  if (!raw || typeof raw !== "object") return;
  if (raw._s && raw.p) {
    if (raw._s === myPeerSessionId) return;
    const key = `${raw._s}:${raw._n}`;
    if (seenMsgKeys.has(key)) return;
    seenMsgKeys.add(key);
    if (seenMsgKeys.size > 500) {
      const first = seenMsgKeys.values().next().value;
      seenMsgKeys.delete(first);
    }
    handleIncomingCoopMessage(raw.p);
  } else if (raw.type) {
    handleIncomingCoopMessage(raw);
  }
}

// Lightweight zero-dependency MQTT 3.1.1 over WebSocket relay (port 443/8084/8081/8884)
const WssRelay = (() => {
  const enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  const dec = typeof TextDecoder !== "undefined" ? new TextDecoder() : null;

  let ws = null;
  let activeRoom = "";
  let ready = false;
  let brokerIdx = 0;
  let pingTimer = null;
  let connectTimer = null;
  let reconnectTimer = null;
  let pidCounter = 1;
  let onReadyCb = null;

  function encodePacket(headerByte, body) {
    const lenBytes = [];
    let x = body.length;
    do {
      let b = x % 128;
      x = Math.floor(x / 128);
      if (x > 0) b |= 0x80;
      lenBytes.push(b);
    } while (x > 0);
    return new Uint8Array([headerByte, ...lenBytes, ...body]);
  }

  function buildConnect(clientId) {
    const idBytes = enc.encode(clientId);
    const vh = [0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, 0x02, 0x00, 0x3c];
    const body = [...vh, idBytes.length >> 8, idBytes.length & 0xff, ...idBytes];
    return encodePacket(0x10, body);
  }

  function buildSubscribe(topic) {
    const pid = pidCounter++ & 0xffff || 1;
    const tb = enc.encode(topic);
    const body = [pid >> 8, pid & 0xff, tb.length >> 8, tb.length & 0xff, ...tb, 0x00];
    return encodePacket(0x82, body);
  }

  function buildPublish(topic, text) {
    const tb = enc.encode(topic);
    const mb = enc.encode(text);
    const body = [tb.length >> 8, tb.length & 0xff, ...tb, ...mb];
    return encodePacket(0x30, body);
  }

  function parsePackets(buf) {
    const out = [];
    let off = 0;
    while (off < buf.length) {
      const type = buf[off] >> 4;
      let mul = 1;
      let remLen = 0;
      let idx = off + 1;
      while (idx < buf.length) {
        const b = buf[idx++];
        remLen += (b & 127) * mul;
        mul *= 128;
        if ((b & 128) === 0) break;
      }
      if (idx + remLen > buf.length) break;
      const body = buf.slice(idx, idx + remLen);
      if (type === 3) {
        const tLen = (body[0] << 8) | body[1];
        const payload = dec.decode(body.slice(2 + tLen));
        out.push({ type, payload });
      } else {
        out.push({ type });
      }
      off = idx + remLen;
    }
    return out;
  }

  function clearTimers() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function disconnect() {
    activeRoom = "";
    ready = false;
    onReadyCb = null;
    clearTimers();
    if (ws) {
      const old = ws;
      ws = null;
      try {
        old.onopen = null;
        old.onmessage = null;
        old.onerror = null;
        old.onclose = null;
        old.close();
      } catch {}
    }
  }

  function openSocket(roomCode) {
    if (!enc || !dec || typeof WebSocket === "undefined") return;
    if (activeRoom !== roomCode) return;
    ready = false;
    clearTimers();

    const url = WSS_RELAY_BROKERS[brokerIdx % WSS_RELAY_BROKERS.length];
    const topic = `cswap/v2/room/${roomCode}`;
    let sock;
    try {
      sock = new WebSocket(url, "mqtt");
    } catch {
      brokerIdx++;
      reconnectTimer = setTimeout(() => openSocket(roomCode), 800);
      return;
    }
    ws = sock;
    sock.binaryType = "arraybuffer";

    connectTimer = setTimeout(() => {
      if (ws === sock && !ready && activeRoom === roomCode) {
        try {
          sock.close();
        } catch {}
      }
    }, 4500);

    sock.onopen = () => {
      if (ws !== sock || activeRoom !== roomCode) return;
      try {
        sock.send(buildConnect(`cswap_${myPeerSessionId}_${Math.floor(Math.random() * 9999)}`));
      } catch {}
    };

    sock.onmessage = (ev) => {
      if (ws !== sock || activeRoom !== roomCode) return;
      const pkts = parsePackets(new Uint8Array(ev.data));
      for (const p of pkts) {
        if (p.type === 2) {
          sock.send(buildSubscribe(topic));
        } else if (p.type === 9) {
          if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = null;
          }
          ready = true;
          pingTimer = setInterval(() => {
            if (ws === sock && sock.readyState === 1) {
              try {
                sock.send(new Uint8Array([0xc0, 0x00]));
              } catch {}
            }
          }, 25000);
          if (typeof onReadyCb === "function") onReadyCb();
        } else if (p.type === 3 && p.payload) {
          try {
            const env = JSON.parse(p.payload);
            receiveEnvelope(env);
          } catch {}
        }
      }
    };

    const handleCloseOrErr = () => {
      if (ws !== sock) return;
      const wasReady = ready;
      ready = false;
      clearTimers();
      ws = null;
      if (activeRoom === roomCode) {
        if (!wasReady) brokerIdx++;
        reconnectTimer = setTimeout(() => openSocket(roomCode), wasReady ? 1000 : 600);
      }
    };

    sock.onerror = handleCloseOrErr;
    sock.onclose = handleCloseOrErr;
  }

  function connect(roomCode, onReady) {
    disconnect();
    activeRoom = roomCode;
    brokerIdx = 0;
    onReadyCb = onReady || null;
    openSocket(roomCode);
  }

  function reconnectIfNeeded() {
    if (activeRoom && (!ws || ws.readyState > 1)) {
      openSocket(activeRoom);
    }
  }

  function publish(env) {
    if (!ws || !ready || ws.readyState !== 1 || !activeRoom) return false;
    try {
      ws.send(buildPublish(`cswap/v2/room/${activeRoom}`, JSON.stringify(env)));
      return true;
    } catch {
      return false;
    }
  }

  return {
    connect,
    disconnect,
    reconnectIfNeeded,
    publish,
    isReady: () => ready,
  };
})();

if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.roomCode && (state.gameMode === "COOP" || state.gameMode === "PVP")) {
      WssRelay.reconnectIfNeeded();
      if (peer && !peer.destroyed && peer.disconnected) {
        try {
          peer.reconnect();
        } catch {}
      }
    }
  });
}

function ensurePeerJsLoaded() {
  if (typeof Peer !== "undefined") return Promise.resolve(true);
  const cdns = [
    "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js",
  ];
  return new Promise((resolve) => {
    let idx = 0;
    const tryNext = () => {
      if (typeof Peer !== "undefined") return resolve(true);
      if (idx >= cdns.length) return resolve(false);
      const s = document.createElement("script");
      s.src = cdns[idx++];
      s.onload = () => resolve(typeof Peer !== "undefined");
      s.onerror = tryNext;
      document.head.appendChild(s);
    };
    tryNext();
  });
}

function stopHelloPulse() {
  if (helloPulseTimer) {
    clearInterval(helloPulseTimer);
    helloPulseTimer = null;
  }
}

function resetPeerConnectionState() {
  if (joinTimeoutTimer) {
    clearTimeout(joinTimeoutTimer);
    joinTimeoutTimer = null;
  }
  if (joinRetryTimer) {
    clearTimeout(joinRetryTimer);
    joinRetryTimer = null;
  }
  stopHelloPulse();
  WssRelay.disconnect();
  if (conn) {
    try {
      conn.close();
    } catch {}
    conn = null;
  }
  if (peer) {
    try {
      peer.destroy();
    } catch {}
    peer = null;
  }
  seenMsgKeys.clear();
  state.partner.connected = false;
  state.partner.ready = false;
  if (typeof stopReadyAlerts === "function") stopReadyAlerts();
  const nextBtn = document.getElementById("coopNextBtn");
  if (nextBtn) nextBtn.disabled = true;
}

if (localTabChannel) {
  localTabChannel.onmessage = (ev) => {
    const msg = ev.data;
    if (!msg || msg.room !== state.roomCode) return;
    if (msg.senderId === myPeerSessionId) return;
    receiveEnvelope(msg.payload);
  };
}

function getLobbySubModeSummary(subMode) {
  const diff = AI_DIFFICULTIES[state.aiDifficulty] || AI_DIFFICULTIES.normal;
  if (subMode === "COOP") {
    const livesTxt = diff.maxLives > 0 ? ` • ${diff.maxLives} Kesempatan` : " • Bebas Ulang";
    return `Co-op ${diff.label} (${diff.stageCount} Tahap${livesTxt})`;
  }
  return "Duel 1v1 • 9 Ronde (Target 5 Menang)";
}

function selectMultiSubMode(subMode) {
  SFX.click();
  state.multiSubMode = subMode;
  state.gameMode = subMode;
  document
    .getElementById("subModeCoop")
    .classList.toggle("active", subMode === "COOP");
  document
    .getElementById("subModePvp")
    .classList.toggle("active", subMode === "PVP");
  const pickerWrap = document.getElementById("coopDiffPickerWrap");
  if (pickerWrap) {
    pickerWrap.style.display = subMode === "COOP" ? "block" : "none";
  }
  const diffInfo = document.getElementById("lobbyAiDiffLabel");
  if (diffInfo) {
    diffInfo.innerText = getLobbySubModeSummary(subMode);
  }
  if (state.partner.connected && state.coopRole === "HOST") {
    sendPeer({ type: "SET_SUBMODE", subMode, aiDifficulty: state.aiDifficulty });
  }
}

function selectCoopDifficulty(diffId) {
  if (state.partner.connected && state.coopRole === "GUEST") {
    notifyToast("Hanya Tuan Rumah (Pemain 1) yang dapat mengubah kesulitan Co-op.", "warn");
    return;
  }
  selectAiDifficulty(diffId);
  if (state.partner.connected && state.coopRole === "HOST") {
    sendPeer({ type: "SET_DIFFICULTY", aiDifficulty: diffId });
  }
}

async function hostCoopRoom(retryCount = 0) {
  if (retryCount === 0) SFX.click();
  const nameVal =
    document.getElementById("inputStudentName").value.trim() || "Player 1";
  state.studentName = nameVal;

  resetPeerConnectionState();

  const random4 = Math.floor(1000 + Math.random() * 9000).toString();
  state.roomCode = random4;
  state.coopRole = "HOST";

  const statusEl = document.getElementById("coopConnStatus");
  const codeEl = document.getElementById("hostCodeDisplay");
  codeEl.innerText = `KODE RUANG: ${random4}`;
  statusEl.style.color = "#f59e0b";
  statusEl.innerText = `⏳ Menyiapkan Ruang ${random4} (${state.multiSubMode === "COOP" ? "Co-op" : "Duel 1v1"})...`;

  const markHostRoomReady = () => {
    if (!state.partner.connected && state.roomCode === random4) {
      statusEl.style.color = "#f59e0b";
      statusEl.innerText = `📡 Ruang ${random4} AKTIF [${state.multiSubMode === "COOP" ? "Co-op" : "Duel 1v1"}]! Menunggu Pemain 2...`;
    }
  };

  // Aktifkan WSS Relay agar mabar selalu tembus beda WiFi / kuota 4G-5G / NAT ketat
  WssRelay.connect(random4, markHostRoomReady);

  const peerReady = await ensurePeerJsLoaded();
  if (!peerReady || typeof Peer === "undefined") {
    if (!WssRelay.isReady()) {
      statusEl.style.color = "#f59e0b";
      statusEl.innerText = `⏳ Menghubungkan Relay Ruang ${random4}... (Tab lokal juga aktif)`;
    }
    return;
  }

  peer = new Peer("cswap-room-" + random4, PEER_CONFIG);

  peer.on("open", markHostRoomReady);

  peer.on("connection", (incomingConn) => {
    if (conn && conn !== incomingConn) {
      try {
        conn.close();
      } catch {}
    }
    conn = incomingConn;
    setupPeerDataHandlers();
  });

  peer.on("disconnected", () => {
    if (peer && !peer.destroyed) {
      try {
        peer.reconnect();
      } catch {}
    }
  });

  peer.on("error", (err) => {
    if (err.type === "unavailable-id" && retryCount < 3) {
      hostCoopRoom(retryCount + 1);
      return;
    }
    // Jika WSS Relay aktif, biarkan ruang tetap berjalan tanpa menampilkan error fatal
    if (WssRelay.isReady() || state.partner.connected) return;
    statusEl.style.color = "#ef4444";
    if (err.type === "unavailable-id") {
      statusEl.innerText = "❌ Kode bentrok di server. Tekan Buat Kode Ruang lagi.";
    } else {
      statusEl.innerText = `⏳ Jalur P2P terhambat (${err.type}), menyambung via Relay...`;
    }
  });
}

async function joinCoopRoom() {
  SFX.click();
  const code = document
    .getElementById("joinCodeInput")
    .value.replace(/\s+/g, "")
    .trim();
  if (!code) {
    notifyToast("Masukkan kode 4 angka dari Tuan Rumah!", "warn");
    return;
  }

  const nameVal =
    document.getElementById("inputStudentName").value.trim() || "Player 2";
  state.studentName = nameVal;

  resetPeerConnectionState();

  state.roomCode = code;
  state.coopRole = "GUEST";

  const statusEl = document.getElementById("coopConnStatus");
  statusEl.style.color = "#f59e0b";
  statusEl.innerText = `⏳ Mencari Ruang ${code}...`;

  const sendHelloNow = () => {
    if (!state.partner.connected && state.roomCode === code) {
      sendPeer({ type: "HELLO", name: state.studentName, cmd: state.cmd });
    }
  };

  sendHelloNow();

  // Aktifkan WSS Relay sebagai jalur utama lintas-jaringan + kirim ulang HELLO berkala hingga tersambung
  WssRelay.connect(code, () => {
    if (!state.partner.connected && state.roomCode === code) {
      statusEl.style.color = "#f59e0b";
      statusEl.innerText = `⏳ Menyambungkan ke Tuan Rumah (${code}) via Relay...`;
      sendHelloNow();
      stopHelloPulse();
      helloPulseTimer = setInterval(() => {
        if (state.partner.connected || state.roomCode !== code) {
          stopHelloPulse();
          return;
        }
        sendHelloNow();
      }, 2200);
    }
  });

  joinTimeoutTimer = setTimeout(() => {
    if (!state.partner.connected) {
      stopHelloPulse();
      statusEl.style.color = "#ef4444";
      statusEl.innerText = `❌ Batas waktu habis (20 detik): Tidak ada respons dari Ruang ${code}. Pastikan Tuan Rumah sudah membuat ruang & tetap membuka halaman lobi.`;
    }
  }, 20000);

  const peerReady = await ensurePeerJsLoaded();
  if (!peerReady || typeof Peer === "undefined") return;

  let unavailableRetries = 0;
  peer = new Peer(PEER_CONFIG);

  const attemptConnect = () => {
    if (!peer || peer.destroyed || state.partner.connected || state.roomCode !== code) return;
    conn = peer.connect("cswap-room-" + code, {
      reliable: true,
      serialization: "json",
    });
    setupPeerDataHandlers();
  };

  peer.on("open", attemptConnect);

  peer.on("disconnected", () => {
    if (peer && !peer.destroyed && !state.partner.connected) {
      try {
        peer.reconnect();
      } catch {}
    }
  });

  peer.on("error", (err) => {
    if (err.type === "peer-unavailable" && unavailableRetries < 2 && !state.partner.connected) {
      unavailableRetries++;
      joinRetryTimer = setTimeout(attemptConnect, 1500);
      return;
    }
    // Jika WSS Relay aktif, jangan ganggu status koneksi dengan error P2P
    if (WssRelay.isReady() || state.partner.connected) return;
    if (err.type === "peer-unavailable") {
      statusEl.style.color = "#ef4444";
      statusEl.innerText = `❌ Ruang ${code} belum ditemukan! Pastikan Tuan Rumah sudah klik Buat Kode Ruang.`;
    }
  });
}

function setupPeerDataHandlers() {
  if (!conn) return;

  const onConnOpen = () => {
    if (joinTimeoutTimer) clearTimeout(joinTimeoutTimer);
    if (joinRetryTimer) clearTimeout(joinRetryTimer);
    stopHelloPulse();
    state.partner.connected = true;
    sendPeer({
      type: "HELLO",
      name: state.studentName,
      cmd: state.cmd,
      subMode: state.coopRole === "HOST" ? state.multiSubMode : undefined,
      aiDifficulty: state.coopRole === "HOST" ? state.aiDifficulty : undefined,
    });
  };

  if (conn.open) {
    onConnOpen();
  } else {
    conn.on("open", onConnOpen);
  }

  conn.on("data", (msg) => {
    receiveEnvelope(msg);
  });

  conn.on("error", () => {});

  conn.on("close", () => {
    // Jika WSS Relay masih siap, sesi tetap lanjut tanpa memutus pemain
    if (WssRelay.isReady()) return;
    state.partner.connected = false;
    state.partner.ready = false;
    if (typeof stopReadyAlerts === "function") stopReadyAlerts();
    const nextBtn = document.getElementById("coopNextBtn");
    if (nextBtn) nextBtn.disabled = true;
    notifyToast("Koneksi dengan pemain lain terputus.", "err");
    const statusEl = document.getElementById("coopConnStatus");
    if (statusEl) {
      statusEl.style.color = "#ef4444";
      statusEl.innerText = "⚠️ Koneksi terputus. Tekan Buat Kode Ruang / Gabung ulang.";
    }
  });
}

function handleIncomingCoopMessage(msg) {
  if (!msg || !msg.type) return;

  if (msg.type === "HELLO") {
    if (joinTimeoutTimer) {
      clearTimeout(joinTimeoutTimer);
      joinTimeoutTimer = null;
    }
    if (joinRetryTimer) {
      clearTimeout(joinRetryTimer);
      joinRetryTimer = null;
    }
    stopHelloPulse();
    const wasConnected = state.partner.connected;
    state.partner.connected = true;
    state.partner.name = msg.name || "Teman";
    if (msg.cmd) state.partner.cmd = msg.cmd;
    if (msg.aiDifficulty && state.coopRole === "GUEST") {
      if (typeof applyDifficultyUi === "function") applyDifficultyUi(msg.aiDifficulty);
      else state.aiDifficulty = msg.aiDifficulty;
    }
    if (msg.subMode && state.coopRole === "GUEST") {
      selectMultiSubMode(msg.subMode);
    }

    const statusEl = document.getElementById("coopConnStatus");
    if (statusEl) {
      statusEl.style.color = "#22c55e";
      statusEl.innerText = `🟢 TERHUBUNG DENGAN ${state.partner.name} • Mode: ${state.multiSubMode === "COOP" ? "Co-op" : "Duel 1v1"} (Ruang ${state.roomCode})`;
    }
    const nextBtn = document.getElementById("coopNextBtn");
    if (nextBtn) nextBtn.disabled = false;

    if (!wasConnected || !msg.isReply) {
      sendPeer({
        type: "HELLO",
        name: state.studentName,
        cmd: state.cmd,
        subMode: state.coopRole === "HOST" ? state.multiSubMode : undefined,
        aiDifficulty: state.coopRole === "HOST" ? state.aiDifficulty : undefined,
        isReply: true,
      });
    }

    if (
      state.gameMode === "COOP" &&
      document.getElementById("screen-arena").classList.contains("active")
    ) {
      renderSeqStrip();
      if (state.coopRole === "HOST") {
        broadcastSharedBoard();
      }
    }
  }

  if (msg.type === "SET_SUBMODE" && state.coopRole === "GUEST") {
    if (msg.aiDifficulty) {
      if (typeof applyDifficultyUi === "function") applyDifficultyUi(msg.aiDifficulty);
      else state.aiDifficulty = msg.aiDifficulty;
    }
    selectMultiSubMode(msg.subMode);
    notifyToast(`Tuan Rumah memilih mode: ${msg.subMode === "COOP" ? "Co-op" : "Duel 1v1"}`, "info");
  }

  if (msg.type === "SET_DIFFICULTY" && state.coopRole === "GUEST" && msg.aiDifficulty) {
    if (typeof applyDifficultyUi === "function") applyDifficultyUi(msg.aiDifficulty);
    else state.aiDifficulty = msg.aiDifficulty;
    const diff = AI_DIFFICULTIES[state.aiDifficulty] || AI_DIFFICULTIES.normal;
    notifyToast(`Tuan Rumah mengubah kesulitan Co-op: ${diff.label} (${diff.stageCount} Tahap)`, "info");
  }

  if (msg.type === "SYNC_BOARD" && state.gameMode === "COOP") {
    state.lineup = msg.lineup;
    if (typeof msg.coins === "number") state.coins = msg.coins;
    state.totalSwaps = msg.totalSwaps;
    state.optimalSwaps = msg.optimalSwaps;
    if (msg.bubCursor) state.bubCursor = msg.bubCursor;
    if (msg.trackedRecipeId !== undefined) {
      state.trackedRecipeId = msg.trackedRecipeId;
    }
    if (Array.isArray(msg.trackedPetIds)) {
      state.trackedPetIds = msg.trackedPetIds;
    }
    updateArenaHud();
    renderSeqStrip();
    if (document.getElementById("shopModal")?.classList.contains("open")) {
      renderShop();
    }
    if (document.getElementById("recipeModal")?.classList.contains("open")) {
      renderRecipes();
    }
  }

  if (msg.type === "SYNC_TRACKING" && state.gameMode === "COOP") {
    if (msg.trackedRecipeId !== undefined) {
      state.trackedRecipeId = msg.trackedRecipeId;
    }
    if (Array.isArray(msg.trackedPetIds)) {
      state.trackedPetIds = msg.trackedPetIds;
    }
    renderShop();
    renderRecipes();
  }

  if (msg.type === "SYNC_SPEED") {
    state.battleSpeed = msg.speed;
    document.getElementById("speedBtn").innerText = `⏩ ${state.battleSpeed}x`;
  }

  if (msg.type === "POST_BATTLE_SYNC") {
    state.battleRunId++;
    state.myReady = false;
    state.partner.ready = false;
    state.stageIdx = msg.stageIdx;
    state.coins = msg.coins;
    if (typeof msg.livesLeft === "number") state.livesLeft = msg.livesLeft;
    state.battlesWon = msg.battlesWon;
    if (typeof msg.seqBattleScoreSum === "number") {
      state.seqBattleScoreSum = msg.seqBattleScoreSum;
      state.seqBattleCount = msg.seqBattleCount || 0;
      state.seqComboHits = msg.seqComboHits || 0;
      state.seqComboChecks = msg.seqComboChecks || 0;
    }
    state.lineup = msg.lineup;

    if (msg.finishedAll) {
      finishToEvaluation();
    } else {
      loadStage(state.stageIdx);
      rerollShop(true);
      renderShop();
      finalizeBattleToPrep("✅ SIAP BERTARUNG");
      autoOpenShopOnStagePrep();
    }
  }

  if (msg.type === "READY_STATE") {
    const prevReady = state.partner.ready;
    state.partner.ready = msg.ready;
    if (state.gameMode === "PVP" && msg.lineup) {
      state.pvpEnemyLineup = msg.lineup;
      state.pvpPartnerLineupReady = msg.ready;
    }
    if (msg.ready && !prevReady && !state.myReady && state.arenaPhase === "PREP") {
      SFX.readyPing();
      notifyToast(`🔔 ${state.partner.name} sudah SIAP (1/2)! Menunggu kamu menekan Siap.`, "info");
    }
    if (typeof syncReadyUiAndAlerts === "function") syncReadyUiAndAlerts();

    if (state.myReady && state.partner.ready && state.arenaPhase === "PREP") {
      if (typeof stopReadyAlerts === "function") stopReadyAlerts();
      if (state.gameMode === "PVP") {
        startPvpBattleSequence();
      } else {
        startBattleSequence();
      }
    }
  }

  if (msg.type === "START_BATTLE") {
    if (state.arenaPhase === "PREP") {
      if (state.gameMode === "PVP") {
        if (msg.hostLineup && state.coopRole === "GUEST") {
          state.pvpEnemyLineup = msg.hostLineup;
        }
        startPvpBattleSequence();
      } else {
        startBattleSequence();
      }
    }
  }

  if (msg.type === "POST_PVP_SYNC" && state.coopRole === "GUEST") {
    state.battleRunId++;
    state.pvpRound = msg.pvpRound;
    state.pvpMyWins = msg.guestWins;
    state.pvpPartnerWins = msg.hostWins;
    state.battlesWon = state.pvpMyWins;
    state.coins += msg.guestCoinBonus;
    state.pvpEnemyLineup = null;
    restoreLineupBaseStats();

    if (msg.finishedMatch) {
      finishToEvaluation();
    } else {
      loadPvpRoundHud();
      rerollShop(true);
      finalizeBattleToPrep("✅ SIAP DUEL 1V1");
      autoOpenShopOnStagePrep();
    }
  }
}

function sendPeer(payload) {
  const env = wrapEnvelope(payload);
  if (conn && conn.open) {
    try {
      conn.send(env);
    } catch {}
  }
  WssRelay.publish(env);
  if (localTabChannel && state.roomCode) {
    localTabChannel.postMessage({
      room: state.roomCode,
      senderId: myPeerSessionId,
      payload: env,
    });
  }
}

function broadcastSharedBoard() {
  if (state.gameMode !== "COOP") return;
  sendPeer({
    type: "SYNC_BOARD",
    lineup: state.lineup,
    coins: state.coins,
    totalSwaps: state.totalSwaps,
    optimalSwaps: state.optimalSwaps,
    bubCursor: state.bubCursor,
    trackedRecipeId: state.trackedRecipeId,
    trackedPetIds: state.trackedPetIds,
  });
}

function broadcastTracking() {
  if (state.gameMode !== "COOP") return;
  sendPeer({
    type: "SYNC_TRACKING",
    trackedRecipeId: state.trackedRecipeId,
    trackedPetIds: state.trackedPetIds,
  });
}

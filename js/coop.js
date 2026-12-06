// =========================================================
// PEERJS P2P + LOCAL TAB MULTIPLAYER ROOM (CO-OP & PVP)
// =========================================================

const PEER_CONFIG = {
  debug: 1,
  config: {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
    ],
  },
};

let peer = null;
let conn = null;
let joinTimeoutTimer = null;

const localTabChannel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("cswap_coop_room_v3")
    : null;

const myPeerSessionId = "usr-" + Math.random().toString(36).slice(2, 9);

if (localTabChannel) {
  localTabChannel.onmessage = (ev) => {
    const msg = ev.data;
    if (!msg || msg.room !== state.roomCode) return;
    if (msg.senderId === myPeerSessionId) return;
    handleIncomingCoopMessage(msg.payload);
  };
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
  const diffInfo = document.getElementById("lobbyAiDiffLabel");
  if (diffInfo) {
    diffInfo.innerText =
      subMode === "COOP" ? "Co-op 5 Tahap Seimbang" : "Duel 1v1 • 5 Ronde";
  }
  if (state.partner.connected && state.coopRole === "HOST") {
    sendPeer({ type: "SET_SUBMODE", subMode });
  }
}

function hostCoopRoom() {
  SFX.click();
  const nameVal =
    document.getElementById("inputStudentName").value.trim() || "Player 1";
  state.studentName = nameVal;

  if (peer) {
    try {
      peer.destroy();
    } catch {}
  }

  const random4 = Math.floor(1000 + Math.random() * 9000).toString();
  state.roomCode = random4;
  state.coopRole = "HOST";

  const statusEl = document.getElementById("coopConnStatus");
  const codeEl = document.getElementById("hostCodeDisplay");
  codeEl.innerText = `KODE RUANG: ${random4}`;
  statusEl.style.color = "#f59e0b";
  statusEl.innerText = `⏳ Menyiapkan Ruang ${random4} (${state.multiSubMode === "COOP" ? "Co-op" : "Duel 1v1"})...`;

  if (typeof Peer === "undefined") {
    statusEl.innerText = `⚠️ Mode Tab Lokal aktif (Kode: ${random4}). Buka tab lain dan masukkan kode ini.`;
    return;
  }

  peer = new Peer("cswap-room-" + random4, PEER_CONFIG);

  peer.on("open", () => {
    statusEl.style.color = "#f59e0b";
    statusEl.innerText = `📡 Ruang ${random4} AKTIF [${state.multiSubMode === "COOP" ? "Co-op" : "Duel 1v1"}]! Menunggu Pemain 2...`;
  });

  peer.on("connection", (incomingConn) => {
    conn = incomingConn;
    setupPeerDataHandlers();
  });

  peer.on("error", (err) => {
    statusEl.style.color = "#ef4444";
    if (err.type === "unavailable-id") {
      notifyToast("Kode bentrok, tekan Buat Kode Ruang sekali lagi.", "warn");
    } else {
      statusEl.innerText = `❌ Gagal terhubung ke jaringan (${err.type}).`;
    }
  });
}

function joinCoopRoom() {
  SFX.click();
  const code = document.getElementById("joinCodeInput").value.trim();
  if (!code) {
    notifyToast("Masukkan kode 4 angka dari Tuan Rumah!", "warn");
    return;
  }

  const nameVal =
    document.getElementById("inputStudentName").value.trim() || "Player 2";
  state.studentName = nameVal;

  if (peer) {
    try {
      peer.destroy();
    } catch {}
  }
  if (joinTimeoutTimer) clearTimeout(joinTimeoutTimer);

  state.roomCode = code;
  state.coopRole = "GUEST";

  const statusEl = document.getElementById("coopConnStatus");
  statusEl.style.color = "#f59e0b";
  statusEl.innerText = `⏳ Mencari Ruang ${code}...`;

  sendPeer({ type: "HELLO", name: state.studentName, cmd: state.cmd });

  if (typeof Peer === "undefined") return;

  peer = new Peer(PEER_CONFIG);

  peer.on("open", () => {
    statusEl.innerText = `⏳ Menyambungkan ke Tuan Rumah (${code})...`;
    conn = peer.connect("cswap-room-" + code, {
      reliable: true,
      serialization: "json",
    });
    setupPeerDataHandlers();

    joinTimeoutTimer = setTimeout(() => {
      if (!state.partner.connected) {
        statusEl.style.color = "#ef4444";
        statusEl.innerText = `❌ Batas waktu habis (12 detik): Tidak dapat terhubung ke Ruang ${code}.`;
      }
    }, 12000);
  });

  peer.on("error", (err) => {
    if (joinTimeoutTimer) clearTimeout(joinTimeoutTimer);
    statusEl.style.color = "#ef4444";
    statusEl.innerText =
      err.type === "peer-unavailable"
        ? `❌ Ruang ${code} tidak ditemukan!`
        : `❌ Gangguan jaringan: ${err.type}`;
  });
}

function setupPeerDataHandlers() {
  if (!conn) return;

  conn.on("open", () => {
    if (joinTimeoutTimer) clearTimeout(joinTimeoutTimer);
    state.partner.connected = true;
    sendPeer({
      type: "HELLO",
      name: state.studentName,
      cmd: state.cmd,
      subMode: state.coopRole === "HOST" ? state.multiSubMode : undefined,
      aiDifficulty: state.coopRole === "HOST" ? state.aiDifficulty : undefined,
    });
  });

  conn.on("data", (msg) => {
    handleIncomingCoopMessage(msg);
  });

  conn.on("close", () => {
    state.partner.connected = false;
    notifyToast("Koneksi dengan pemain lain terputus.", "err");
    const statusEl = document.getElementById("coopConnStatus");
    if (statusEl) {
      statusEl.style.color = "#ef4444";
      statusEl.innerText = "⚠️ Koneksi terputus.";
    }
  });
}

function handleIncomingCoopMessage(msg) {
  if (!msg || !msg.type) return;

  if (msg.type === "HELLO") {
    const wasConnected = state.partner.connected;
    state.partner.connected = true;
    state.partner.name = msg.name || "Teman";
    if (msg.cmd) state.partner.cmd = msg.cmd;
    if (msg.subMode && state.coopRole === "GUEST") {
      selectMultiSubMode(msg.subMode);
    }
    if (msg.aiDifficulty && state.coopRole === "GUEST") {
      state.aiDifficulty = msg.aiDifficulty;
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
    selectMultiSubMode(msg.subMode);
    if (msg.aiDifficulty) state.aiDifficulty = msg.aiDifficulty;
    notifyToast(`Tuan Rumah memilih mode: ${msg.subMode === "COOP" ? "Co-op" : "Duel 1v1"}`, "info");
  }

  if (msg.type === "SYNC_BOARD" && state.gameMode === "COOP") {
    state.lineup = msg.lineup;
    if (typeof msg.coins === "number") state.coins = msg.coins;
    state.totalSwaps = msg.totalSwaps;
    state.optimalSwaps = msg.optimalSwaps;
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
    state.battlesWon = msg.battlesWon;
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
  if (conn && conn.open) {
    conn.send(payload);
  }
  if (localTabChannel && state.roomCode) {
    localTabChannel.postMessage({
      room: state.roomCode,
      senderId: myPeerSessionId,
      payload,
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

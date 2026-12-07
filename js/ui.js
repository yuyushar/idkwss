// =========================================================
// CUSTOM ART NOTIFICATIONS, NAVIGATION, MATERI ANIMATIONS,
// REAL UI HIGHLIGHT TUTORIAL & 3-OF-6 COMMANDER SELECT
// =========================================================

let confirmCallback = null;

function notifyToast(msg, variant = "info") {
  const stack = document.getElementById("toastStack");
  if (!stack) return;
  while (stack.children.length >= 2) {
    stack.firstElementChild.remove();
  }
  const el = document.createElement("div");
  el.className = `cyber-toast ${variant}`;
  const icon =
    variant === "ok" ? "✅" : variant === "err" ? "❌" : variant === "warn" ? "⚠️" : "💠";
  el.innerHTML = `<span>${icon} ${msg}</span>`;
  stack.appendChild(el);
  const ttl = variant === "err" || variant === "warn" ? 2600 : 2000;
  setTimeout(() => {
    if (el.parentElement) el.remove();
  }, ttl);
}

function uiConfirm(title, message, onConfirm) {
  document.getElementById("confirmTitle").innerText = title;
  document.getElementById("confirmMessage").innerText = message;
  confirmCallback = onConfirm;
  openModal("confirmModal");
}

function runConfirmYes() {
  closeModal("confirmModal");
  if (typeof confirmCallback === "function") {
    const fn = confirmCallback;
    confirmCallback = null;
    fn();
  }
}

function showScreen(screenId) {
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById("screen-" + screenId).classList.add("active");
  document.body.classList.toggle("arena-no-scroll", screenId === "arena");
  if (typeof AudioCore !== "undefined") {
    const mood = ["tutorial", "commander", "arena"].includes(screenId)
      ? "focus"
      : "ambient";
    AudioCore.setMood(mood);
  }
}

async function enterLandscapeFullscreen(showWarn = false) {
  const isMobile =
    typeof navigator !== "undefined" &&
    (navigator.maxTouchPoints > 0 || window.innerWidth <= 950);
  const el = document.documentElement;
  const reqFs =
    el.requestFullscreen ||
    el.webkitRequestFullscreen ||
    el.mozRequestFullScreen ||
    el.msRequestFullscreen;
  try {
    if (!document.fullscreenElement && reqFs) {
      await reqFs.call(el);
    }
    if (
      isMobile &&
      typeof screen !== "undefined" &&
      screen.orientation &&
      typeof screen.orientation.lock === "function"
    ) {
      await screen.orientation.lock("landscape");
    }
  } catch {
    if (showWarn) {
      notifyToast(
        isMobile
          ? "Putar HP ke posisi mendatar (Landscape) bila kunci layar dibatasi browser."
          : "Klik tombol ⛶ bila browser membatasi mode Layar Penuh otomatis.",
        "info",
      );
    }
  }
}

function toggleFullScreen() {
  if (!document.fullscreenElement) {
    const isMobile =
      typeof navigator !== "undefined" &&
      (navigator.maxTouchPoints > 0 || window.innerWidth <= 950);
    if (isMobile) {
      enterLandscapeFullscreen(true);
    } else if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } else {
    if (
      typeof screen !== "undefined" &&
      screen.orientation &&
      typeof screen.orientation.unlock === "function"
    ) {
      try {
        screen.orientation.unlock();
      } catch {}
    }
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }
}

function openModal(id) {
  SFX.click();
  if (id === "shopModal") renderShop();
  if (id === "recipeModal") renderRecipes();
  document.getElementById(id).classList.add("open");
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
  if (typeof hideCraftPopover === "function") hideCraftPopover(true);
}

function openCommanderSkillModal() {
  const renderCmdBlock = (cmdObj, roleLabel) => {
    const sigRecs = RECIPES.filter((r) => r.recommendedFor === cmdObj.id)
      .map((r) => PET_CATALOG.find((p) => p.id === r.id))
      .filter(Boolean);

    return `
      <div style="background:var(--panel-2); border:1.5px solid ${cmdObj.color}; border-radius:12px; padding:14px; margin-bottom:10px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <img src="${cmdObj.avatar}" alt="${cmdObj.name}" class="cmd-portrait" style="border-color:${cmdObj.color}; width:64px; height:64px;" />
          <div>
            <span style="font-size:0.7rem; color:var(--gold); font-weight:800;">${roleLabel}</span>
            <h4 style="font-size:1.08rem; color:${cmdObj.color}; margin-top:2px;">${cmdObj.name} — ${cmdObj.title}</h4>
            <p style="font-size:0.78rem; color:var(--muted); margin-top:3px;">${cmdObj.desc}</p>
          </div>
        </div>
        <div class="cmd-aura-box" style="margin-top:10px;">
          <strong style="font-size:0.74rem; color:var(--gold);">★ AURA &amp; SKILL ASSIST:</strong>
          <p style="font-size:0.82rem; color:var(--text); margin-top:3px; line-height:1.45;">${cmdObj.auraDesc}</p>
        </div>
        ${
          sigRecs.length
            ? `<div style="margin-top:8px; font-size:0.76rem; color:var(--muted);"><strong>Rekomendasi Sintesis:</strong> ${sigRecs.map((p) => `<span style="color:${getRarityColor(p.rarity)}; font-weight:700;">${p.name} (${(RARITY_CONFIG[p.rarity] || RARITY_CONFIG.BASIC).label})</span>`).join(" • ")}</div>`
            : ""
        }
      </div>
    `;
  };

  let html = renderCmdBlock(state.cmd, `KOMANDANMU (${state.studentName})`);
  if (state.gameMode !== "SOLO" && state.partner.connected && state.partner.cmd) {
    html += renderCmdBlock(
      state.partner.cmd,
      state.gameMode === "PVP"
        ? `KOMANDAN LAWAN (${state.partner.name})`
        : `KOMANDAN REKAN CO-OP (${state.partner.name})`,
    );
  }
  document.getElementById("cmdSkillModalBody").innerHTML = html;
  openModal("cmdSkillModal");
}

function applyDifficultyUi(diffId) {
  if (!AI_DIFFICULTIES[diffId]) return;
  state.aiDifficulty = diffId;
  ["normal", "hard", "nightmare"].forEach((id) => {
    const el = document.getElementById("diffPill-" + id);
    if (el) el.classList.toggle("active", id === diffId);
    const coopEl = document.getElementById("coopDiffPill-" + id);
    if (coopEl) coopEl.classList.toggle("active", id === diffId);
  });
  const diffInfo = document.getElementById("lobbyAiDiffLabel");
  if (diffInfo && typeof getLobbySubModeSummary === "function") {
    diffInfo.innerText = getLobbySubModeSummary(state.multiSubMode);
  }
}

function selectAiDifficulty(diffId) {
  SFX.click();
  applyDifficultyUi(diffId);
}

function enterModeFlow(mode) {
  SFX.click();
  const nameInput = document.getElementById("inputStudentName");
  const nameVal = nameInput.value.trim();
  if (!nameVal) {
    nameInput.style.borderColor = "var(--red)";
    nameInput.focus();
    notifyToast("Nama Lengkap wajib diisi sebelum melanjutkan!", "warn");
    return;
  }
  nameInput.style.borderColor = "var(--border)";
  state.studentName = nameVal;

  if (mode === "SOLO") {
    state.gameMode = "SOLO";
    state.coopRole = "NONE";
    startMateriPage();
  } else {
    state.gameMode = state.multiSubMode;
    const nextBtn = document.getElementById("coopNextBtn");
    if (nextBtn) nextBtn.disabled = !state.partner.connected;
    if (!state.partner.connected) {
      const codeEl = document.getElementById("hostCodeDisplay");
      if (codeEl) codeEl.innerText = "";
      const statusEl = document.getElementById("coopConnStatus");
      if (statusEl) {
        statusEl.style.color = "var(--gold)";
        statusEl.innerText =
          "Status: Buat Ruang (P1) atau masukkan Kode Ruang teman lalu tekan Gabung (P2).";
      }
    }
    applyDifficultyUi(state.aiDifficulty);
    const pickerWrap = document.getElementById("coopDiffPickerWrap");
    if (pickerWrap) {
      pickerWrap.style.display = state.multiSubMode === "COOP" ? "block" : "none";
    }
    showScreen("coop-lobby");
  }
}

function proceedFromCoopLobby() {
  SFX.click();
  if (!state.partner.connected) {
    notifyToast("Tunggu 2 pemain terhubung di Room terlebih dahulu!", "warn");
    return;
  }
  state.gameMode = state.multiSubMode;
  startMateriPage();
}

function backFromMateri() {
  SFX.click();
  stopSeqFlowAnim();
  stopBubbleSortAnim();
  showScreen(state.gameMode === "SOLO" ? "menu" : "coop-lobby");
}

// =========================================================
// HALAMAN MATERI (ANALOGI, FLOWCHART, ANIMASI BUBBLE SORT)
// =========================================================
function startMateriPage() {
  switchMateriTab("seq");
  resetBubbleSortAnim();
  showScreen("materi");
}

function switchMateriTab(tab) {
  ["seq", "bub"].forEach((t) => {
    document.getElementById(`pill-${t}`).classList.toggle("active", tab === t);
    document.getElementById(`materi-${t}`).style.display =
      tab === t ? "block" : "none";
  });
}

function stopSeqFlowAnim() {
  if (seqAnimTimer) {
    clearInterval(seqAnimTimer);
    seqAnimTimer = null;
  }
}

function playSeqFlowAnim() {
  SFX.click();
  stopSeqFlowAnim();
  const nodes = ["fc-0", "fc-1", "fc-2", "fc-3", "fc-4"];
  let step = 0;
  const labels = [
    "Mulai: Menyiapkan langkah dari atas ke bawah.",
    "Langkah 1: Siapkan gelas & teh (di permainan: Pet #1 memperkuat).",
    "Langkah 2: Tuang air panas (di permainan: Pet #2 menyerang!).",
    "Langkah 3: Sajikan (di permainan: Pet #3 menutup serangan).",
    "Selesai: Semua langkah dijalankan tepat satu per satu!",
  ];

  const highlight = (idx) => {
    nodes.forEach((id, i) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("lit", i === idx);
    });
    const cap = document.getElementById("seqFlowCaption");
    if (cap) cap.innerText = labels[idx];
  };

  highlight(0);
  seqAnimTimer = setInterval(() => {
    step++;
    if (step >= nodes.length) {
      stopSeqFlowAnim();
      SFX.buff();
      return;
    }
    SFX.click();
    highlight(step);
  }, 850);
}

function stopBubbleSortAnim() {
  bubAnimRunning = false;
  if (bubAnimTimer) {
    clearInterval(bubAnimTimer);
    bubAnimTimer = null;
  }
}

function resetBubbleSortAnim() {
  stopBubbleSortAnim();
  bubAnimArr = [65, 25, 80, 18];
  bubAnimI = 0;
  bubAnimPass = 1;
  bubAnimSwaps = 0;
  bubAnimPhase = "COMPARE";
  bubAnimSorted = false;
  renderBubbleSortBars(-1, -1, "");
  const st = document.getElementById("bubAnimStatus");
  if (st) st.innerText = "Siap menyorot indeks [0] dan [1] (Putaran 1).";
}

function renderBubbleSortBars(cmpA, cmpB, mode) {
  const box = document.getElementById("bubAnimStage");
  if (!box) return;
  box.innerHTML = bubAnimArr
    .map((val, idx) => {
      let cls = "";
      if (bubAnimSorted && mode === "done") cls = "done";
      else if (idx === cmpA || idx === cmpB) {
        cls = mode || "comparing";
      } else if (bubAnimSorted) {
        cls = "done";
      }
      const h = 38 + Math.round((val / 85) * 84);
      return `
        <div class="bsort-bar-wrap">
          <div class="bsort-bar ${cls}" style="height:${h}px;">${val}</div>
          <span style="font-size:0.74rem; color:var(--muted);">Idx [${idx}]</span>
        </div>
      `;
    })
    .join("");
}

function stepBubbleSortAnim() {
  if (bubAnimSorted) return;
  const st = document.getElementById("bubAnimStatus");
  const n = bubAnimArr.length;

  if (bubAnimPhase === "COMPARE") {
    const limit = n - bubAnimPass;
    if (bubAnimI >= limit) {
      bubAnimPass++;
      bubAnimI = 0;
      if (bubAnimPass >= n) {
        bubAnimSorted = true;
        stopBubbleSortAnim();
        SFX.overdrive();
        renderBubbleSortBars(-1, -1, "done");
        if (st) {
          st.innerText = `✅ Selesai! Data terurut (${bubAnimArr.join(" ≤ ")}) dalam ${bubAnimSwaps} kali tukar.`;
        }
        return;
      }
    }

    const left = bubAnimArr[bubAnimI];
    const right = bubAnimArr[bubAnimI + 1];
    SFX.click();
    renderBubbleSortBars(bubAnimI, bubAnimI + 1, "comparing");
    if (st) {
      st.innerText = `Putaran ${bubAnimPass}: Sorot [${bubAnimI}] (${left}) & [${bubAnimI + 1}] (${right}) ➔ Periksa urutan...`;
    }
    bubAnimPhase = "ACT";
    return;
  }

  // Fase ACT: setelah disorot, tukar bila perlu atau tetap lalu lanjut
  const left = bubAnimArr[bubAnimI];
  const right = bubAnimArr[bubAnimI + 1];
  if (left > right) {
    SFX.swap();
    bubAnimArr[bubAnimI] = right;
    bubAnimArr[bubAnimI + 1] = left;
    bubAnimSwaps++;
    renderBubbleSortBars(bubAnimI, bubAnimI + 1, "swapping");
    if (st) {
      st.innerText = `Putaran ${bubAnimPass}: ${left} > ${right} ➔ TUKAR! (Total: ${bubAnimSwaps})`;
    }
  } else {
    SFX.click();
    renderBubbleSortBars(bubAnimI, bubAnimI + 1, "kept");
    if (st) {
      st.innerText = `Putaran ${bubAnimPass}: ${left} ≤ ${right} ➔ Tetap, lanjut!`;
    }
  }

  bubAnimI++;
  bubAnimPhase = "COMPARE";

  if (bubAnimArr.every((v, idx) => idx === 0 || bubAnimArr[idx - 1] <= v)) {
    bubAnimSorted = true;
    stopBubbleSortAnim();
    setTimeout(() => {
      if (!bubAnimSorted) return;
      SFX.overdrive();
      renderBubbleSortBars(-1, -1, "done");
      if (st) {
        st.innerText = `✅ Selesai! Data terurut (${bubAnimArr.join(" ≤ ")}) dalam ${bubAnimSwaps} kali tukar.`;
      }
    }, 540);
  }
}

function playBubbleSortAnim() {
  if (bubAnimSorted) resetBubbleSortAnim();
  if (bubAnimRunning) {
    stopBubbleSortAnim();
    return;
  }
  bubAnimRunning = true;
  stepBubbleSortAnim();
  bubAnimTimer = setInterval(() => {
    if (!bubAnimRunning || bubAnimSorted) {
      stopBubbleSortAnim();
      return;
    }
    stepBubbleSortAnim();
  }, 640);
}

// =========================================================
// HALAMAN TUTORIAL: HIGHLIGHT UI GAMEPLAY + ALURNYA
// =========================================================
const TUTORIAL_STEPS = [
  {
    zoneId: "tutUiTopbar",
    title: "Alur 1: Toko Pet, Sintesis & Kontrol Arena",
    materiLink: "Belanja, Evolusi & Pengelolaan Koin",
    desc: "Gunakan 🛒 Toko Pet untuk merekrut Pet (harga seragam: Dasar 3, Langka 5, Epik 8, Legendaris 12 Koin; acak manual 1 Koin, gratis tiap ganti tahap) dan 🧬 Sintesis untuk menggabungkan bahan di tim secara gratis. Cek pasif Komandan lewat 👑 Komandan. Menang memberi +12–14 Koin & kalah tetap dapat kompensasi (+8 dasar). Saat siap, tekan ⚔️ MULAI BERTARUNG / ✅ SIAP kapan saja!",
  },
  {
    zoneId: "tutUiStrip",
    title: "Alur 2: Bubble Sort (⇄ Tukar / ➔ Tetap) + Aksi Sequential",
    materiLink: "Konsep Inti: Bubble Sort (CS) & Sequential (Aksi)",
    desc: "1) Di jalur bawah, kamu bebas memilih ⇄ Tukar atau ➔ Tetap dari kiri ke kanan (aturan Bubble Sort naik: tukar jika CS kiri > CS kanan). Sampai ujung kanan, klik 🔁 Lanjut Iterasi di jalur slot bila ingin menyisir lagi dari Slot #1. 2) Atur urutan eksekusi Sequential (◀ Aksi #1–#5 ▶) agar Pendukung & Pemicu berjalan sebelum Penyerang!",
  },
  {
    zoneId: "tutUiOverdrive",
    title: "Alur 3: Mode Uji Netral & Overdrive",
    materiLink: "Pengujian Mandiri & Penilaian Akhir",
    desc: "Selama persiapan, perbandingan (CS 20 | 12) dan langkah (0x langkah) ditampilkan netral tanpa bocoran benar/salah. Hasilnya langsung diuji saat bertarung: jika seluruh Pet rapat dan CS urut Kecil ➔ Besar, 🔥 Overdrive (+35% Serangan & +40 Perisai) aktif! Di akhir sesi, ada 7 soal Evaluasi (Kuis 55%, Bubble Sort 15%, Sequential 10%, Arena 20%).",
  },
  {
    zoneId: "tutUiCanvas",
    title: "Alur 4: Jalannya Pertarungan & Mode Bermain",
    materiLink: "Lawan AI • Co-op • Duel 1v1",
    desc: "Di kiri arena, Komandan memberi Aura & bantuan (di Duel 1v1: garis Biru = Kamu, Merah = Lawan). Pet beraksi berurutan sesuai Aksi #1 ➔ #5. Pilih 3 mode seru: Lawan AI (Normal 5 / Sulit 6 / Taktis 7 tahap), Co-op (1 dek & koin bersama mengikuti kesulitan), atau Duel 1v1 (9 Ronde, pertama raih 5 menang).",
  },
];

function goToTutorialPage() {
  SFX.click();
  stopSeqFlowAnim();
  stopBubbleSortAnim();
  tutStepIdx = 0;
  renderTutorialStep();
  showScreen("tutorial");
}

function renderTutorialStep() {
  const step = TUTORIAL_STEPS[tutStepIdx];
  TUTORIAL_STEPS.forEach((s) => {
    const el = document.getElementById(s.zoneId);
    if (el) el.classList.toggle("spotlight", s.zoneId === step.zoneId);
  });

  document.getElementById("tutStepCounter").innerText =
    `SOROTAN ${tutStepIdx + 1} DARI ${TUTORIAL_STEPS.length}`;
  document.getElementById("tutTitle").innerText = step.title;
  document.getElementById("tutMateriTag").innerText = step.materiLink;
  document.getElementById("tutDesc").innerText = step.desc;

  document.getElementById("tutPrevBtn").disabled = tutStepIdx === 0;
  const nextBtn = document.getElementById("tutNextBtn");
  nextBtn.innerText =
    tutStepIdx === TUTORIAL_STEPS.length - 1
      ? "Pilih Komandan ➔"
      : "Sorotan Berikutnya ➔";
}

function prevTutorialStep() {
  SFX.click();
  if (tutStepIdx > 0) {
    tutStepIdx--;
    renderTutorialStep();
  }
}

function nextTutorialStep() {
  SFX.click();
  if (tutStepIdx < TUTORIAL_STEPS.length - 1) {
    tutStepIdx++;
    renderTutorialStep();
  } else {
    goToCommanderSelect();
  }
}

// =========================================================
// PILIH COMMANDER (3 ACAK DARI 6 COMMANDER, TANPA ACAK ULANG)
// =========================================================
function rollRandomCommanders() {
  const pool = [...COMMANDERS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  state.commanderChoices = pool.slice(0, 3);
  state.cmd = state.commanderChoices[0];
}

function goToCommanderSelect() {
  SFX.click();
  rollRandomCommanders();
  renderCommanders();
  showScreen("commander");
}

function renderCommanders() {
  document.getElementById("cmdGrid").innerHTML = state.commanderChoices
    .map(
      (c) => `
      <div class="cmd-card ${state.cmd.id === c.id ? "active" : ""}" onclick="pickCommander('${c.id}')">
        <div class="cmd-card-head">
          <img src="${c.avatar}" alt="${c.name}" class="cmd-portrait" style="border-color:${c.color};" />
          <div>
            <strong style="font-size:1.08rem; color:${c.color}; display:block;">${c.name}</strong>
            <span class="cmd-role-pill">${c.title}</span>
          </div>
        </div>
        <div class="cmd-aura-box">
          <span style="color:var(--gold); font-weight:800; font-size:0.74rem;">★ AURA PET:</span>
          <p style="font-size:0.78rem; color:var(--text); margin-top:2px; line-height:1.4;">${c.auraDesc}</p>
        </div>
        <p style="font-size:0.75rem; color:var(--muted); margin-top:8px; line-height:1.4;">${c.desc}</p>
      </div>
    `,
    )
    .join("");
}

function pickCommander(id) {
  SFX.click();
  state.cmd = state.commanderChoices.find((c) => c.id === id);
  renderCommanders();
}

// =========================================================
// MASUK ARENA & INSTANSI PET (CS DIBATASI SESUAI KELANGKAAN)
// =========================================================
function createPetInstance(tpl, forcedCs = null, forcedExecOrder = null) {
  const [csMin, csMax] =
    typeof getPetCsRange === "function"
      ? getPetCsRange(tpl)
      : [
          (RARITY_CONFIG[tpl.rarity] || RARITY_CONFIG.BASIC).csMin,
          (RARITY_CONFIG[tpl.rarity] || RARITY_CONFIG.BASIC).csMax,
        ];
  const csMod = state.cmd.aura.csMod || 0;
  const rawCs =
    forcedCs !== null
      ? forcedCs
      : Math.floor(Math.random() * (csMax - csMin + 1)) + csMin;

  const finalCs = Math.max(5, rawCs + csMod);
  const hpBonus = state.cmd.aura.hpBonus || 0;
  const finalHp = tpl.hp + hpBonus;
  const nextOrder =
    forcedExecOrder !== null
      ? forcedExecOrder
      : (state.lineup || []).filter(Boolean).length + 1;

  return {
    uid: Date.now() + Math.random(),
    rawId: tpl.id,
    name: tpl.name,
    rarity: tpl.rarity,
    role: tpl.role,
    sprite: tpl.sprite,
    hp: finalHp,
    maxHp: finalHp,
    atk: tpl.atk,
    shield: state.cmd.aura.shieldBonus || 0,
    cs: finalCs,
    execOrder: nextOrder,
    color: tpl.color,
    desc: tpl.desc,
    buffed: false,
    isDisconnected: false,
    isJammed: false,
    lunge: 0,
    drawLunge: 0,
    lungeY: 0,
    drawLungeY: 0,
    castGlow: 0,
    castColor: tpl.color,
    guardGlow: 0,
    hitFlash: 0,
  };
}

function enterArena() {
  SFX.click();
  enterLandscapeFullscreen(false);
  state.battleRunId++;
  state.arenaPhase = "PREP";
  state.activeStepIdx = -1;
  state.activeEnemyStepIdx = -1;
  state.battleBanner = "";
  state.cmdAssistFlash = 0;
  state.partnerAssistFlash = 0;
  state.stageIdx = 0;
  state.pvpRound = 1;
  state.pvpMyWins = 0;
  state.pvpPartnerWins = 0;
  state.pvpEnemyLineup = null;
  state.pvpPartnerLineupReady = false;
  state.totalSwaps = 0;
  state.optimalSwaps = 0;
  state.bubCursor = { pass: 1, idx: 0, swappedInPass: false, endOfPass: false, gapSkipIdx: 0 };
  state.seqBattleScoreSum = 0;
  state.seqBattleCount = 0;
  state.seqComboHits = 0;
  state.seqComboChecks = 0;
  state.battlesWon = 0;
  state.myReady = false;
  state.partner.ready = false;
  state.trackedPetIds = [];

  const sigRec = RECIPES.find((r) => r.recommendedFor === state.cmd.id);
  state.trackedRecipeId = sigRec ? sigRec.id : RECIPES[0].id;

  const diff =
    typeof getActiveDifficultyConfig === "function"
      ? getActiveDifficultyConfig()
      : AI_DIFFICULTIES[state.aiDifficulty];
  state.livesLeft = state.gameMode !== "PVP" ? diff.maxLives : 0;

  let baseCoins = diff.starterCoins;
  if (state.gameMode === "PVP") baseCoins = 16;
  state.coins = baseCoins + (state.cmd.aura.starterCoins || 0);

  // Starter Opsi A:
  // Slot #1 Fangbyte (CS 20, Aksi #1) & Slot #2 Patchkit (CS 12, Aksi #2)
  // 1) Bubble Sort kiri->kanan memindahkan Patchkit (CS 12) ke Slot #1.
  // 2) Sequential menukar Aksi #1 <-> Aksi #2 agar Patchkit membuff Fangbyte sebelum menyerang!
  const pPatch = PET_CATALOG.find((p) => p.id === "PATCH");
  const pStrike = PET_CATALOG.find((p) => p.id === "STRIKE");
  state.lineup = [
    createPetInstance(pStrike, 20, 1),
    createPetInstance(pPatch, 12, 2),
    null,
    null,
    null,
  ];

  const actionBtn = document.getElementById("battleActionBtn");
  actionBtn.disabled = false;
  actionBtn.className = "btn btn-green btn-sm";

  const modeBadge = document.getElementById("arenaModeTypeBadge");
  if (state.gameMode === "SOLO") {
    modeBadge.innerText = `🤖 Lawan AI (${diff.label})`;
    modeBadge.style.borderColor = "var(--accent)";
    modeBadge.style.color = "var(--accent)";
    loadStage(0);
    actionBtn.innerText = "⚔️ MULAI BERTARUNG";
  } else if (state.gameMode === "COOP") {
    modeBadge.innerText = `🤝 Co-op (${diff.label}) #${state.roomCode}`;
    modeBadge.style.borderColor = "var(--green)";
    modeBadge.style.color = "var(--green)";
    loadStage(0);
    actionBtn.innerText = "✅ SIAP BERTARUNG (0/2)";
    sendPeer({ type: "HELLO", name: state.studentName, cmd: state.cmd });
    if (state.coopRole === "HOST") broadcastSharedBoard();
  } else if (state.gameMode === "PVP") {
    modeBadge.innerText = `⚔️ Duel 1v1 #${state.roomCode}`;
    modeBadge.style.borderColor = "var(--red)";
    modeBadge.style.color = "#fca5a5";
    loadPvpRoundHud();
    actionBtn.innerText = "✅ SIAP DUEL 1V1 (0/2)";
    sendPeer({ type: "HELLO", name: state.studentName, cmd: state.cmd });
  }

  document.getElementById("hudPlayerName").innerText =
    `${state.studentName} (${state.cmd.name})`;
  rerollShop(true);
  renderSeqStrip();
  if (typeof syncReadyUiAndAlerts === "function") syncReadyUiAndAlerts();
  showScreen("arena");

  setTimeout(() => autoOpenShopOnStagePrep(), 220);
}

function autoOpenShopOnStagePrep() {
  const arenaEl = document.getElementById("screen-arena");
  const shopEl = document.getElementById("shopModal");
  if (
    state.arenaPhase === "PREP" &&
    arenaEl &&
    arenaEl.classList.contains("active") &&
    shopEl &&
    !shopEl.classList.contains("open")
  ) {
    openModal("shopModal");
  }
}

function confirmExitToMenu() {
  uiConfirm(
    "Kembali ke Menu Utama?",
    "Progres pertarungan pada sesi ini akan diulang dari awal.",
    () => {
      state.battleRunId++;
      state.arenaPhase = "PREP";
      state.activeStepIdx = -1;
      state.battleBanner = "";
      state.myReady = false;
      state.partner.ready = false;
      if (typeof resetPeerConnectionState === "function") {
        resetPeerConnectionState();
      }
      if (typeof stopReadyAlerts === "function") stopReadyAlerts();
      document.getElementById("screen-arena")?.classList.remove("is-battling");
      showScreen("menu");
    },
  );
}

function returnToMenuAfterEval() {
  SFX.click();
  state.battleRunId++;
  state.arenaPhase = "PREP";
  state.myReady = false;
  state.partner.ready = false;
  if (typeof resetPeerConnectionState === "function") {
    resetPeerConnectionState();
  }
  if (typeof stopReadyAlerts === "function") stopReadyAlerts();
  document.getElementById("screen-arena")?.classList.remove("is-battling");
  showScreen("menu");
}

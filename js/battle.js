// =========================================================
// STAGE LOADING, AI DIFFICULTY, CO-OP/PVP BATTLE,
// LEGENDARY SKILLS & EVALUATION (NO RAW JSON / NO RESEND)
// =========================================================

function getActiveDifficultyConfig() {
  return AI_DIFFICULTIES[state.aiDifficulty];
}

function getActiveStageCount() {
  return getActiveDifficultyConfig().stageCount;
}

function loadStage(idx) {
  state.stageIdx = idx;
  const maxStg = getActiveStageCount();
  const stg = BASE_STAGES[idx] || BASE_STAGES[0];
  const diff = getActiveDifficultyConfig();

  const prefix = state.gameMode === "COOP" ? `Co-op ` : "";
  document.getElementById("hudModeBadge").innerText =
    `${prefix}TAHAP ${idx + 1}/${maxStg}: ${stg.name.replace(/^TAHAP \d+:\s*/, "")}`;

  const stageScale = 1 + idx * (diff.stageScaleStep || 0);
  const stageShieldStep =
    diff.id === "nightmare" ? idx * 8 : diff.id === "hard" ? idx * 5 : idx * 2;

  state.enemies = stg.enemies.map((e, i) => ({
    ...e,
    id: `${idx}_${i}_${e.id}`,
    hp: Math.round(e.hp * diff.enemyMult * stageScale),
    maxHp: Math.round(e.maxHp * diff.enemyMult * stageScale),
    atk: Math.round(e.atk * diff.enemyMult * stageScale),
    shield: e.shield + diff.extraShield + stageShieldStep,
    lunge: 0,
    drawLunge: 0,
    hitFlash: 0,
  }));
}

function loadPvpRoundHud() {
  state.stageIdx = Math.min(4, Math.max(0, state.pvpRound - 1));
  document.getElementById("hudModeBadge").innerText =
    `DUEL 1V1 RONDE ${state.pvpRound}/9 • SKOR ${state.pvpMyWins}-${state.pvpPartnerWins}`;
  state.enemies = [];
}

function toggleSpeed() {
  SFX.click();
  state.battleSpeed = state.battleSpeed === 1 ? 2 : 1;
  document.getElementById("speedBtn").innerText = `⏩ ${state.battleSpeed}x`;
  if (state.gameMode === "COOP" || state.gameMode === "PVP") {
    sendPeer({ type: "SYNC_SPEED", speed: state.battleSpeed });
  }
}

const timerBlob = new Blob(
  [
    `
  self.onmessage = function(e) {
    setTimeout(() => self.postMessage(e.data), e.data.delay);
  };
`,
  ],
  { type: "application/javascript" },
);
const timerWorker = new Worker(URL.createObjectURL(timerBlob));
let timerIdCounter = 0;
const timerCallbacks = new Map();

timerWorker.onmessage = (e) => {
  const fn = timerCallbacks.get(e.data.id);
  if (fn) {
    timerCallbacks.delete(e.data.id);
    fn();
  }
};

const sleep = (ms) =>
  new Promise((resolve) => {
    const id = ++timerIdCounter;
    timerCallbacks.set(id, resolve);
    timerWorker.postMessage({ id, delay: ms / state.battleSpeed });
  });

let readyAlertTimer = null;

function stopReadyAlerts() {
  if (readyAlertTimer) {
    clearInterval(readyAlertTimer);
    readyAlertTimer = null;
  }
}

function syncReadyUiAndAlerts() {
  const badge = document.getElementById("coopReadyBadge");
  const btn = document.getElementById("battleActionBtn");
  const isMulti = state.gameMode === "COOP" || state.gameMode === "PVP";

  if (!isMulti) {
    stopReadyAlerts();
    if (badge) badge.style.display = "none";
    if (btn) btn.classList.remove("ready-pulse");
    return;
  }

  const readyCount = (state.myReady ? 1 : 0) + (state.partner.ready ? 1 : 0);
  const partnerName = state.partner.name || "Rekan";
  const baseLabel =
    state.gameMode === "PVP" ? "✅ SIAP DUEL 1V1" : "✅ SIAP BERTARUNG";

  if (badge) {
    badge.style.display = "inline-block";
    badge.classList.remove("waiting-me");
    if (readyCount === 2) {
      badge.innerText = "✅ Siap: 2/2";
    } else if (readyCount === 1 && state.partner.ready && !state.myReady) {
      badge.classList.add("waiting-me");
      badge.innerText = `🔔 Siap: 1/2 (${partnerName} Menunggumu!)`;
    } else if (readyCount === 1 && state.myReady && !state.partner.ready) {
      badge.innerText = `⏳ Siap: 1/2 (Menunggu ${partnerName})`;
    } else {
      badge.innerText = "⏳ Siap: 0/2";
    }
  }

  if (btn && state.arenaPhase === "PREP") {
    btn.classList.remove("ready-pulse");
    if (state.myReady) {
      btn.className = "btn btn-gold btn-sm";
      btn.innerText = `❌ BATAL SIAP (${readyCount}/2 Menunggu)`;
    } else if (state.partner.ready) {
      btn.className = "btn btn-green btn-sm ready-pulse";
      btn.innerText = `${baseLabel} (1/2 • ${partnerName} Menunggu!)`;
    } else {
      btn.className = "btn btn-green btn-sm";
      btn.innerText = `${baseLabel} (0/2)`;
    }
  }

  if (state.arenaPhase === "PREP" && readyCount === 1) {
    if (!readyAlertTimer) {
      readyAlertTimer = setInterval(() => {
        const curReady =
          (state.myReady ? 1 : 0) + (state.partner.ready ? 1 : 0);
        if (
          state.arenaPhase !== "PREP" ||
          curReady !== 1 ||
          (state.gameMode !== "COOP" && state.gameMode !== "PVP")
        ) {
          stopReadyAlerts();
          return;
        }
        SFX.readyPing();
      }, 3500);
    }
  } else {
    stopReadyAlerts();
  }
}

function handleReadyOrBattle() {
  if (state.arenaPhase === "BATTLE") return;
  if (!state.lineup.some(Boolean)) {
    notifyToast("Rekrut minimal 1 Pet di Toko Pet dulu!", "warn");
    return;
  }

  SFX.click();
  if (state.gameMode === "SOLO") {
    startBattleSequence();
  } else {
    state.myReady = !state.myReady;
    if (state.myReady && !state.partner.ready) {
      SFX.readyPing();
    }
    syncReadyUiAndAlerts();
    renderSeqStrip();

    sendPeer({
      type: "READY_STATE",
      ready: state.myReady,
      lineup: state.gameMode === "PVP" ? state.lineup : undefined,
    });

    if (state.myReady && state.partner.ready) {
      stopReadyAlerts();
      if (state.gameMode === "PVP") {
        sendPeer({
          type: "START_BATTLE",
          hostLineup: state.coopRole === "HOST" ? state.lineup : undefined,
        });
        startPvpBattleSequence();
      } else {
        sendPeer({ type: "START_BATTLE" });
        startBattleSequence();
      }
    }
  }
}

function getActiveLeadCommander() {
  if (state.gameMode === "COOP" && state.coopRole === "GUEST") {
    return state.partner.cmd || state.cmd;
  }
  return state.cmd;
}

function isArrayBubbleSorted(arr) {
  const { disconnected, jammed } = getSlotStatusMap(arr);
  if (disconnected.some(Boolean) || jammed.some(Boolean)) return false;

  const active = arr.filter((u) => u !== null);
  if (active.length === 1 && active[0].rawId === "APEX_AETHELION") return true;
  if (active.length < 2) return false;
  for (let i = 0; i < active.length - 1; i++) {
    if (active[i].cs > active[i + 1].cs) return false;
  }
  return true;
}

function prepareTeamForBattle(teamArr, leadCmd, sorted) {
  const { disconnected, jammed } = getSlotStatusMap(teamArr);
  const ordered =
    typeof getSequentialOrderedSlots === "function"
      ? getSequentialOrderedSlots(teamArr)
      : teamArr
          .map((u, idx) => (u ? { slotIdx: idx, unit: u } : null))
          .filter(Boolean);
  const lastActionSlotIdx = ordered.length > 0 ? ordered[ordered.length - 1].slotIdx : -1;
  teamArr.forEach((u, idx) => {
    if (!u) return;
    const tpl = PET_CATALOG.find((r) => r.id === u.rawId);
    const baseAtk = tpl ? tpl.atk : u.atk;
    const baseHp = tpl ? tpl.hp : u.maxHp;
    u.maxHp = baseHp + (leadCmd.aura.hpBonus || 0);
    u.hp = u.maxHp;
    u.atk =
      baseAtk +
      (leadCmd.aura.atkBonus || 0) +
      (idx === lastActionSlotIdx ? leadCmd.aura.slot5Atk || 0 : 0);
    u.shield = (leadCmd.aura.shieldBonus || 0) + (sorted ? 40 : 0);
    u.buffed = false;
    u.isDisconnected = disconnected[idx];
    u.isJammed = disconnected[idx] || jammed[idx];
    u.lunge = 0;
    u.drawLunge = 0;
    u.lungeY = 0;
    u.drawLungeY = 0;
    u.castGlow = 0;
    u.castColor = u.color;
    u.guardGlow = 0;
    u.hitFlash = 0;
  });
}

function restoreLineupBaseStats() {
  const leadCmd =
    state.gameMode === "PVP" ? state.cmd : getActiveLeadCommander();
  state.lineup.forEach((u) => {
    if (!u) return;
    const tpl = PET_CATALOG.find((r) => r.id === u.rawId);
    if (tpl) {
      u.atk = tpl.atk;
      u.maxHp = tpl.hp + (leadCmd.aura.hpBonus || 0);
      u.hp = u.maxHp;
      u.shield = leadCmd.aura.shieldBonus || 0;
    }
    u.buffed = false;
    u.isDisconnected = false;
    u.isJammed = false;
    u.lunge = 0;
    u.drawLunge = 0;
    u.lungeY = 0;
    u.drawLungeY = 0;
    u.castGlow = 0;
    u.castColor = u.color;
    u.guardGlow = 0;
    u.hitFlash = 0;
  });
}

function getPosHelper(isLeftSide, idx) {
  if (state.gameMode === "PVP") {
    return isLeftSide ? getPvpLeftPos(idx) : getPvpRightPos(idx);
  }
  return isLeftSide ? getAllyBattlePos(idx) : getEnemyBattlePos(idx);
}

function applyDamageToTarget(
  targetObj,
  pos,
  dmg,
  textColor = "#fca5a5",
  playDefaultHit = true,
) {
  if (playDefaultHit) SFX.hit();
  let rem = dmg;
  let absorbed = 0;
  if (targetObj.shield > 0) {
    absorbed = Math.min(targetObj.shield, rem);
    targetObj.shield -= absorbed;
    rem -= absorbed;
    targetObj.guardGlow = Math.max(targetObj.guardGlow || 0, 18);
    spawnShieldWave(pos.x, pos.y, "#38bdf8");
  }
  targetObj.hp = Math.max(0, targetObj.hp - rem);
  targetObj.hitFlash = 10;
  spawnFloatText(pos.x, pos.y - 35, `-${dmg}`, textColor);
  return absorbed;
}

function grantShieldToTarget(targetObj, pos, amount, color = "#38bdf8") {
  targetObj.shield += amount;
  spawnShieldWave(pos.x, pos.y, color);
  spawnFloatText(pos.x, pos.y - 34, `+${amount} 🛡`, "#7dd3fc");
}

function strikeFrontTarget(
  fromPos,
  oppTeam,
  isOppLeft,
  dmg,
  color,
  playDefaultHit = true,
) {
  const tIdx = oppTeam.findIndex((e) => e && e.hp > 0);
  if (tIdx === -1) return;
  const tPos = getPosHelper(isOppLeft, tIdx);
  spawnBeam(fromPos.x, fromPos.y, tPos.x, tPos.y, color);
  applyDamageToTarget(
    oppTeam[tIdx],
    tPos,
    dmg,
    isOppLeft ? "#ef4444" : "#fca5a5",
    playDefaultHit,
  );
  state.shakeTime = 6;
}

async function executePetTurn(
  actorTeam,
  oppTeam,
  orderedSlots,
  stepPos,
  sorted,
  odMult,
  chainStepCount,
  isActorLeft,
  myRunId,
) {
  const entry = orderedSlots[stepPos];
  if (!entry) return false;
  const i = entry.slotIdx;
  const u = actorTeam[i];
  if (!u || u.hp <= 0) return false;

  const nextStepSlot =
    stepPos + 1 < orderedSlots.length ? orderedSlots[stepPos + 1].slotIdx : -1;
  const next2StepSlot =
    stepPos + 2 < orderedSlots.length ? orderedSlots[stepPos + 2].slotIdx : -1;
  const prevStepSlot = stepPos > 0 ? orderedSlots[stepPos - 1].slotIdx : -1;
  const priorActiveCount = orderedSlots
    .slice(0, stepPos)
    .filter((e) => e.unit && e.unit.hp > 0 && !e.unit.isJammed).length;

  const pos = getPosHelper(isActorLeft, i);
  const isOppLeft = !isActorLeft;
  const dir = isActorLeft ? 1 : -1;

  if (u.isDisconnected) {
    SFX.jam();
    state.battleBanner = `⛔ ${u.name} TERPUTUS (Ada slot kosong di depannya!)`;
    spawnFloatText(pos.x, pos.y - 38, "⛔ TERPUTUS!", "#ef4444");
    await sleep(360);
    return false;
  }

  if (u.isJammed) {
    SFX.jam();
    state.battleBanner = `⚠️ ${u.name} MACET (CS Belum Urut - Dilewati!)`;
    spawnFloatText(pos.x, pos.y - 38, "⚠ MACET! LEWATI", "#ef4444");
    await sleep(360);
    return false;
  }

  const chainMult = 1 + chainStepCount * 0.08;
  const totalMult = odMult * chainMult;

  // Animasi gerak sesuai peran Pet:
  // - Pendukung (Buff): diam di tempat sambil mengambang ringan + aura lingkaran cahaya
  // - Pelindung (Shield): tetap di posisi kokoh + kubah perisai menyala
  // - Pemicu (Link/Hook): condong ringan + pancarkan rantai energi ke #i+1
  // - Penyerang / Pamungkas: maju menerjang ke arah musuh
  const isSupportCaster =
    u.rawId === "PATCH" ||
    u.rawId === "PULSE_WEAVER" ||
    u.rawId === "ARCANE_SERAPH" ||
    u.rawId === "CELESTIAL_KITSUNE" ||
    u.rawId === "KERNEL_DRAKE";
  const isPureShielder =
    u.rawId === "SHIELD" || u.rawId === "AEGIS_LEVIATHAN";
  const isArmoredShielder =
    u.rawId === "IRON_BASTION" ||
    u.rawId === "ASTRAL_COLOSSUS" ||
    u.rawId === "VANGUARD_RHINO" ||
    u.rawId === "OBSIDIAN_JUGGERNAUT" ||
    u.rawId === "SOVEREIGN_AEGIS";
  const isTriggerLink =
    u.rawId === "HOOK" ||
    u.rawId === "STORM_TALON" ||
    u.rawId === "TEMPEST_ROC" ||
    u.rawId === "CHRONO_LYNX";

  if (isSupportCaster) {
    u.lunge = 0;
    u.lungeY = -12;
    u.castGlow = 28;
    u.castColor = u.color || "#34d399";
    spawnAuraRing(pos.x, pos.y, u.castColor);
  } else if (isPureShielder) {
    u.lunge = 0;
    u.lungeY = 0;
    u.guardGlow = 28;
  } else if (isArmoredShielder) {
    u.lunge = 8 * dir;
    u.lungeY = 0;
    u.guardGlow = 28;
  } else if (isTriggerLink) {
    u.lunge = 14 * dir;
    u.lungeY = -4;
    u.castGlow = 22;
    u.castColor = "#c084fc";
    spawnAuraRing(pos.x, pos.y, "#c084fc");
  } else {
    u.lunge = 42 * dir;
    u.lungeY = -4;
    if (u.rawId === "PLASMA_FENRIR") {
      u.castGlow = 20;
      u.castColor = "#fb7185";
      spawnAuraRing(pos.x, pos.y, "#fb7185");
    }
  }

  await sleep(260);
  if (myRunId !== state.battleRunId) return true;

  const triggerAllyAt = async (targetIdx) => {
    if (targetIdx < 0) return;
    const nextPet = actorTeam[targetIdx];
    if (
      nextPet &&
      nextPet.hp > 0 &&
      !nextPet.isJammed &&
      oppTeam.some((e) => e && e.hp > 0)
    ) {
      const nPos = getPosHelper(isActorLeft, targetIdx);
      // Pancarkan tali/kilatan energi pemicu ke Aksi berikutnya sebelum ia menerjang
      spawnBeam(pos.x, pos.y, nPos.x, nPos.y, "#c084fc");
      spawnAuraRing(nPos.x, nPos.y, "#c084fc");
      await sleep(170);
      if (myRunId !== state.battleRunId) return;
      nextPet.lunge = 36 * dir;
      nextPet.lungeY = -4;
      SFX.trigger();
      strikeFrontTarget(
        nPos,
        oppTeam,
        isOppLeft,
        Math.round(nextPet.atk * 0.65 * totalMult),
        "#c084fc",
        false,
      );
      await sleep(170);
      nextPet.lunge = 0;
      nextPet.lungeY = 0;
    }
  };

  if (u.rawId === "PATCH") {
    const next = nextStepSlot >= 0 ? actorTeam[nextStepSlot] : null;
    if (next && next.hp > 0) {
      SFX.buff();
      next.atk += 24;
      next.buffed = true;
      const nPos = getPosHelper(isActorLeft, nextStepSlot);
      spawnBeam(pos.x, pos.y, nPos.x, nPos.y, "#34d399");
      spawnAuraRing(nPos.x, nPos.y, "#34d399");
      spawnFloatText(nPos.x, nPos.y - 35, "+24 SRG!", "#34d399");
    } else {
      spawnFloatText(pos.x, pos.y - 35, "TANPA TARGET", "#94a3b8");
    }
  } else if (u.rawId === "PULSE_WEAVER") {
    const next = nextStepSlot >= 0 ? actorTeam[nextStepSlot] : null;
    if (next && next.hp > 0) {
      SFX.buff();
      SFX.shield();
      next.atk += 35;
      next.buffed = true;
      const nPos = getPosHelper(isActorLeft, nextStepSlot);
      spawnBeam(pos.x, pos.y, nPos.x, nPos.y, "#34d399");
      spawnAuraRing(nPos.x, nPos.y, "#34d399");
      grantShieldToTarget(next, nPos, 30, "#34d399");
      spawnFloatText(nPos.x, nPos.y - 44, "+35 SRG!", "#34d399");
    } else {
      spawnFloatText(pos.x, pos.y - 35, "TANPA TARGET", "#94a3b8");
    }
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
  } else if (u.rawId === "VANGUARD_RHINO") {
    SFX.shield();
    grantShieldToTarget(u, pos, 50, "#38bdf8");
    if (prevStepSlot >= 0 && actorTeam[prevStepSlot] && actorTeam[prevStepSlot].hp > 0) {
      const pPos = getPosHelper(isActorLeft, prevStepSlot);
      grantShieldToTarget(actorTeam[prevStepSlot], pPos, 50, "#38bdf8");
    }
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
  } else if (u.rawId === "OBSIDIAN_JUGGERNAUT") {
    const aoeDmg = Math.round(45 * totalMult);
    state.shakeTime = 10;
    SFX.shield();
    SFX.aoeEpic();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        grantShieldToTarget(ally, getPosHelper(isActorLeft, idx), 65, "#a855f7");
      }
    });
    oppTeam.forEach((en, eIdx) => {
      if (en && en.hp > 0) {
        const ePos = getPosHelper(isOppLeft, eIdx);
        spawnBeam(pos.x, pos.y, ePos.x, ePos.y, "#a855f7");
        applyDamageToTarget(en, ePos, aoeDmg, isOppLeft ? "#ef4444" : "#fca5a5", false);
      }
    });
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
  } else if (u.rawId === "ARCANE_SERAPH") {
    SFX.buff();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        ally.atk += 26;
        ally.buffed = true;
        spawnFloatText(getPosHelper(isActorLeft, idx).x, getPosHelper(isActorLeft, idx).y - 30, "+26 SRG", "#c084fc");
      }
    });
    const next = nextStepSlot >= 0 ? actorTeam[nextStepSlot] : null;
    if (next && next.hp > 0) {
      next.atk += 45;
      next.buffed = true;
      const nPos = getPosHelper(isActorLeft, nextStepSlot);
      spawnBeam(pos.x, pos.y, nPos.x, nPos.y, "#c084fc");
      spawnFloatText(nPos.x, nPos.y - 46, "+45 SERAPH!", "#fde047");
    }
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
    await triggerAllyAt(nextStepSlot);
  } else if (u.rawId === "NOVA_VALIANT") {
    const aoeDmg = Math.round((u.atk + priorActiveCount * 35) * totalMult);
    state.shakeTime = 16;
    SFX.buff();
    SFX.aoeEpic();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        ally.atk += 28;
        ally.buffed = true;
        grantShieldToTarget(ally, getPosHelper(isActorLeft, idx), 65, "#fb923c");
      }
    });
    oppTeam.forEach((en, eIdx) => {
      if (en && en.hp > 0) {
        const ePos = getPosHelper(isOppLeft, eIdx);
        spawnBeam(pos.x, pos.y, ePos.x, ePos.y, "#fb923c");
        applyDamageToTarget(en, ePos, aoeDmg, isOppLeft ? "#ef4444" : "#fca5a5", false);
      }
    });
  } else if (u.rawId === "SOVEREIGN_AEGIS") {
    SFX.shield();
    SFX.buff();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        ally.atk += 30;
        ally.buffed = true;
        grantShieldToTarget(ally, getPosHelper(isActorLeft, idx), 95, "#f59e0b");
      }
    });
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
    await triggerAllyAt(nextStepSlot);
    await triggerAllyAt(next2StepSlot);
  } else if (u.rawId === "SHIELD") {
    SFX.shield();
    grantShieldToTarget(u, pos, 28, "#60a5fa");
    if (prevStepSlot >= 0 && actorTeam[prevStepSlot] && actorTeam[prevStepSlot].hp > 0) {
      const pPos = getPosHelper(isActorLeft, prevStepSlot);
      grantShieldToTarget(actorTeam[prevStepSlot], pPos, 28, "#60a5fa");
    }
  } else if (u.rawId === "IRON_BASTION") {
    SFX.shield();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        ally.atk += 10;
        ally.buffed = true;
        grantShieldToTarget(ally, getPosHelper(isActorLeft, idx), 32, "#60a5fa");
      }
    });
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
  } else if (u.rawId === "AEGIS_LEVIATHAN") {
    SFX.shield();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        grantShieldToTarget(ally, getPosHelper(isActorLeft, idx), 45, "#38bdf8");
      }
    });
    await triggerAllyAt(nextStepSlot);
  } else if (u.rawId === "ASTRAL_COLOSSUS") {
    SFX.shield();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        grantShieldToTarget(ally, getPosHelper(isActorLeft, idx), 75, "#38bdf8");
      }
    });
    SFX.finisher();
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
  } else if (u.rawId === "CELESTIAL_KITSUNE") {
    SFX.buff();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        ally.atk += 32;
        ally.buffed = true;
        spawnFloatText(getPosHelper(isActorLeft, idx).x, getPosHelper(isActorLeft, idx).y - 30, "+32 SRG!", "#34d399");
      }
    });
    const next = nextStepSlot >= 0 ? actorTeam[nextStepSlot] : null;
    if (next && next.hp > 0) {
      next.atk += 45;
      next.buffed = true;
      spawnFloatText(getPosHelper(isActorLeft, nextStepSlot).x, getPosHelper(isActorLeft, nextStepSlot).y - 46, "+45 KITSUNE!", "#fde047");
    }
    SFX.plasma();
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
  } else if (u.rawId === "KERNEL_DRAKE") {
    SFX.shield();
    actorTeam.forEach((ally, idx) => {
      if (ally && ally.hp > 0) {
        ally.atk += 18;
        ally.buffed = true;
        grantShieldToTarget(ally, getPosHelper(isActorLeft, idx), 45, "#06b6d4");
      }
    });
    strikeFrontTarget(pos, oppTeam, isOppLeft, Math.round(u.atk * totalMult), u.color, false);
    await triggerAllyAt(nextStepSlot);
  } else if (u.rawId === "CHRONO_WYRM") {
    const dmg = Math.round(u.atk * (sorted ? 2.0 : 1.0) * chainMult);
    state.shakeTime = 14;
    SFX.shield();
    SFX.aoeEpic();
    actorTeam.forEach((a, idx) => {
      if (a && a.hp > 0) grantShieldToTarget(a, getPosHelper(isActorLeft, idx), 35, "#a855f7");
    });
    oppTeam.forEach((en, eIdx) => {
      if (en && en.hp > 0) {
        const ePos = getPosHelper(isOppLeft, eIdx);
        spawnBeam(pos.x, pos.y, ePos.x, ePos.y, "#a855f7");
        applyDamageToTarget(en, ePos, dmg, isOppLeft ? "#ef4444" : "#fca5a5", false);
      }
    });
  } else if (u.rawId === "CHRONO_BAHAMUT") {
    const dmg = Math.round(u.atk * totalMult);
    state.shakeTime = 16;
    SFX.buff();
    SFX.aoeEpic();
    actorTeam.forEach((a, idx) => {
      if (a && a.hp > 0) {
        a.atk += 22;
        a.buffed = true;
        grantShieldToTarget(a, getPosHelper(isActorLeft, idx), 50, "#f59e0b");
      }
    });
    oppTeam.forEach((en, eIdx) => {
      if (en && en.hp > 0) {
        const ePos = getPosHelper(isOppLeft, eIdx);
        spawnBeam(pos.x, pos.y, ePos.x, ePos.y, "#f59e0b");
        applyDamageToTarget(en, ePos, dmg, isOppLeft ? "#ef4444" : "#fca5a5", false);
      }
    });
  } else if (u.rawId === "APEX_AETHELION") {
    // ULTIMATE 5-BASIC SYNTHESIS: +120 Shield + AoE 2x!
    const dmg = Math.round(u.atk * (sorted ? 2.0 : 1.0) * chainMult);
    state.shakeTime = 20;
    SFX.overdrive();
    grantShieldToTarget(u, pos, 120, "#fde047");
    for (let wave = 0; wave < 2; wave++) {
      SFX.aoeEpic();
      oppTeam.forEach((en, eIdx) => {
        if (en && en.hp > 0) {
          const ePos = getPosHelper(isOppLeft, eIdx);
          spawnBeam(pos.x, pos.y, ePos.x, ePos.y, wave === 0 ? "#fde047" : "#38bdf8");
          applyDamageToTarget(en, ePos, dmg, isOppLeft ? "#ef4444" : "#fca5a5", false);
        }
      });
      await sleep(220);
      if (myRunId !== state.battleRunId) return true;
    }
  } else {
    let baseDmg = u.atk;
    if (u.rawId === "STRIKE" && u.buffed) baseDmg = Math.round(baseDmg * 1.5);
    if ((u.rawId === "CRIMSON_BEHEMOTH" || u.rawId === "ECLIPSE_PANTHER") && u.buffed) {
      baseDmg = Math.round(baseDmg * 2.0);
    }
    if (u.rawId === "PULSE" || u.rawId === "VOLTAIC_RAPTOR") {
      baseDmg += priorActiveCount * 18;
    }
    if (u.rawId === "SOLAR_PHOENIX") {
      baseDmg += priorActiveCount * 30;
    }
    if (u.rawId === "ASTRAL_SIMURGH") {
      baseDmg += priorActiveCount * 45;
    }
    const finalDmg = Math.round(baseDmg * totalMult);

    if (u.rawId === "VOLTAIC_RAPTOR") {
      const next = nextStepSlot >= 0 ? actorTeam[nextStepSlot] : null;
      if (next && next.hp > 0) {
        SFX.buff();
        next.atk += 14;
        next.buffed = true;
        const nPos = getPosHelper(isActorLeft, nextStepSlot);
        spawnBeam(pos.x, pos.y, nPos.x, nPos.y, "#38bdf8");
        spawnFloatText(nPos.x, nPos.y - 34, "+14 SRG", "#38bdf8");
      }
    }

    if (u.rawId === "ECLIPSE_PANTHER") {
      SFX.shield();
      actorTeam.forEach((ally, idx) => {
        if (ally && ally.hp > 0) {
          grantShieldToTarget(ally, getPosHelper(isActorLeft, idx), 35, "#f59e0b");
        }
      });
    }

    if (u.rawId === "PLASMA_FENRIR") {
      SFX.buff();
      actorTeam.forEach((ally, idx) => {
        if (ally && ally.hp > 0) {
          ally.atk += 16;
          ally.buffed = true;
          spawnFloatText(getPosHelper(isActorLeft, idx).x, getPosHelper(isActorLeft, idx).y - 30, "+16 SRG", "#fb7185");
        }
      });
    }

    if (
      u.rawId === "CHRONO_LYNX" ||
      u.rawId === "SHADOW_HYDRA" ||
      u.rawId === "ECLIPSE_PANTHER"
    ) {
      const hitDmg =
        u.rawId === "ECLIPSE_PANTHER" ? finalDmg : Math.round(finalDmg * 0.85);
      const multiSfx = u.rawId === "CHRONO_LYNX" ? SFX.trigger : SFX.bite;
      multiSfx();
      strikeFrontTarget(pos, oppTeam, isOppLeft, hitDmg, u.color, false);
      await sleep(200);
      if (myRunId !== state.battleRunId) return true;
      multiSfx();
      strikeFrontTarget(pos, oppTeam, isOppLeft, hitDmg, u.color, false);
    } else {
      if (u.rawId === "STRIKE" || u.rawId === "CRIMSON_BEHEMOTH") {
        SFX.bite();
        strikeFrontTarget(pos, oppTeam, isOppLeft, finalDmg, u.color, false);
      } else if (u.rawId === "PLASMA_FENRIR" || u.rawId === "VOLTAIC_RAPTOR") {
        SFX.plasma();
        strikeFrontTarget(pos, oppTeam, isOppLeft, finalDmg, u.color, false);
      } else if (
        u.rawId === "PULSE" ||
        u.rawId === "SOLAR_PHOENIX" ||
        u.rawId === "ASTRAL_SIMURGH"
      ) {
        SFX.finisher();
        strikeFrontTarget(pos, oppTeam, isOppLeft, finalDmg, u.color, false);
      } else if (
        u.rawId === "HOOK" ||
        u.rawId === "STORM_TALON" ||
        u.rawId === "TEMPEST_ROC"
      ) {
        SFX.trigger();
        strikeFrontTarget(pos, oppTeam, isOppLeft, finalDmg, u.color, false);
      } else {
        strikeFrontTarget(pos, oppTeam, isOppLeft, finalDmg, u.color, true);
      }
    }

    if (u.rawId === "HOOK" || u.rawId === "STORM_TALON") {
      await triggerAllyAt(nextStepSlot);
    } else if (u.rawId === "TEMPEST_ROC") {
      await triggerAllyAt(nextStepSlot);
      await triggerAllyAt(next2StepSlot);
    }
  }

  await sleep(290);
  if (myRunId !== state.battleRunId) return true;
  u.lunge = 0;
  u.lungeY = 0;
  return true;
}

// Pelindung maju mencegat serangan musuh jika memiliki Perisai aktif!
async function deliverEnemyAttackWithShieldIntercept(
  attacker,
  attackerPos,
  defenderTeam,
  targetIdx,
  dmg,
  myRunId,
) {
  const target = defenderTeam[targetIdx];
  if (!target || target.hp <= 0) return;
  const tPos = getAllyBattlePos(targetIdx);

  // Cari Pelindung hidup yang punya Perisai aktif untuk menahan/memantulkan serangan
  let guardIdx = -1;
  if (target.role === "Pelindung" && target.shield > 0) {
    guardIdx = targetIdx;
  } else {
    guardIdx = defenderTeam.findIndex(
      (u, idx) =>
        idx !== targetIdx &&
        u &&
        u.hp > 0 &&
        u.role === "Pelindung" &&
        u.shield > 0,
    );
  }

  if (guardIdx !== -1 && guardIdx !== targetIdx) {
    // Kasus 1: Pelindung maju ke depan rekan yang ditarget untuk mencegat serangan!
    const guard = defenderTeam[guardIdx];
    const gPos = getAllyBattlePos(guardIdx);
    const interceptX = tPos.x + 48;
    const interceptY = tPos.y;

    guard.lunge = interceptX - gPos.x;
    guard.lungeY = interceptY - gPos.y;
    guard.guardGlow = 30;
    spawnAuraRing(gPos.x, gPos.y, "#38bdf8");
    await sleep(165);
    if (myRunId !== state.battleRunId) return;

    SFX.shield();
    spawnBeam(attackerPos.x, attackerPos.y, interceptX, interceptY, "#ef4444");
    spawnShieldWave(interceptX, interceptY, "#38bdf8");

    const blocked = Math.min(guard.shield, Math.round(dmg * 0.5));
    guard.shield = Math.max(0, guard.shield - blocked);
    const remDmg = Math.max(0, dmg - blocked);
    spawnFloatText(interceptX, interceptY - 40, `🛡 TAHAN -${blocked}!`, "#38bdf8");

    if (blocked > 0 && attacker && attacker.hp > 0) {
      const reflectDmg = Math.max(4, Math.round(blocked * 0.25));
      spawnBeam(interceptX, interceptY, attackerPos.x, attackerPos.y, "#38bdf8");
      applyDamageToTarget(attacker, attackerPos, reflectDmg, "#7dd3fc", false);
      spawnFloatText(attackerPos.x, attackerPos.y - 52, "⚡ PANTUL!", "#38bdf8");
    }

    if (remDmg > 0) {
      SFX.enemyHit();
      applyDamageToTarget(target, tPos, remDmg, "#ef4444", false);
    }

    state.shakeTime = 7;
    await sleep(200);
    if (myRunId !== state.battleRunId) return;
    guard.lunge = 0;
    guard.lungeY = 0;
  } else if (guardIdx === targetIdx) {
    // Kasus 2: Pelindung sendiri yang ditarget — maju sedikit mengangkat kubah perisai & memantulkan!
    target.lunge = 22;
    target.guardGlow = 28;
    await sleep(130);
    if (myRunId !== state.battleRunId) return;

    SFX.shield();
    spawnBeam(attackerPos.x, attackerPos.y, tPos.x + 22, tPos.y, "#ef4444");
    const absorbed = applyDamageToTarget(target, tPos, dmg, "#ef4444", false);
    if (absorbed > 0 && attacker && attacker.hp > 0) {
      const reflectDmg = Math.max(4, Math.round(absorbed * 0.2));
      spawnBeam(tPos.x + 22, tPos.y, attackerPos.x, attackerPos.y, "#38bdf8");
      applyDamageToTarget(attacker, attackerPos, reflectDmg, "#7dd3fc", false);
      spawnFloatText(tPos.x + 22, tPos.y - 52, "🛡 TANGKIS!", "#38bdf8");
    }

    state.shakeTime = 7;
    await sleep(190);
    if (myRunId !== state.battleRunId) return;
    target.lunge = 0;
  } else {
    // Kasus 3: Tidak ada Pelindung berperisai aktif — serangan langsung
    SFX.enemyHit();
    spawnBeam(attackerPos.x, attackerPos.y, tPos.x, tPos.y, "#ef4444");
    applyDamageToTarget(target, tPos, dmg, "#ef4444", false);
    state.shakeTime = 8;
    await sleep(200);
  }
}

async function runCommanderAssist(cmdObj, sorted, isRightSide = false, oppTeam = state.enemies, allyTeam = state.lineup) {
  if (!cmdObj) return;
  const deckPos = isRightSide ? { x: 1020, y: 155 } : { x: 79, y: 146 };
  if (isRightSide) state.partnerAssistFlash = 22;
  else state.cmdAssistFlash = 22;

  const isOppLeft = isRightSide;
  const eIdx = oppTeam.findIndex((e) => e && e.hp > 0);
  if (cmdObj.assistType === "PLASMA" && eIdx !== -1) {
    const ePos = getPosHelper(isOppLeft, eIdx);
    SFX.plasma();
    spawnBeam(deckPos.x, deckPos.y, ePos.x, ePos.y, cmdObj.color);
    applyDamageToTarget(oppTeam[eIdx], ePos, 20, "#fca5a5", false);
  } else if (cmdObj.assistType === "AEGIS") {
    SFX.shield();
    allyTeam.forEach((p, idx) => {
      if (p && p.hp > 0) grantShieldToTarget(p, getPosHelper(!isRightSide, idx), 14, cmdObj.color);
    });
  } else if (cmdObj.assistType === "CHRONO" && sorted && eIdx !== -1) {
    const ePos = getPosHelper(isOppLeft, eIdx);
    SFX.trigger();
    spawnBeam(deckPos.x, deckPos.y, ePos.x, ePos.y, cmdObj.color);
    applyDamageToTarget(oppTeam[eIdx], ePos, 26, "#fca5a5", false);
  } else if (cmdObj.assistType === "SHADOW" && eIdx !== -1) {
    const ePos = getPosHelper(isOppLeft, eIdx);
    SFX.bite();
    spawnBeam(deckPos.x, deckPos.y, ePos.x, ePos.y, cmdObj.color);
    applyDamageToTarget(oppTeam[eIdx], ePos, 18, "#fca5a5", false);
  } else if (cmdObj.assistType === "KERNEL") {
    SFX.shield();
    allyTeam.forEach((p, idx) => {
      if (p && p.hp > 0) grantShieldToTarget(p, getPosHelper(!isRightSide, idx), 12, cmdObj.color);
    });
  } else if (cmdObj.assistType === "OVERCLOCK" && sorted) {
    SFX.buff();
    spawnFloatText(deckPos.x, deckPos.y - 45, "LONJAKAN +15%", cmdObj.color);
  }
}

function finalizeBattleToPrep(label) {
  state.arenaPhase = "PREP";
  state.myReady = false;
  state.partner.ready = false;
  state.activeStepIdx = -1;
  state.activeEnemyStepIdx = -1;
  state.battleBanner = "";
  document.getElementById("screen-arena")?.classList.remove("is-battling");
  const btn = document.getElementById("battleActionBtn");
  if (btn) {
    btn.disabled = false;
    btn.className = "btn btn-green btn-sm";
    btn.innerText = label;
  }
  syncReadyUiAndAlerts();
  renderSeqStrip();
}

// =========================================================
// PVE BATTLE SEQUENCE (LAWAN AI & CO-OP)
// =========================================================
async function startBattleSequence() {
  if (state.arenaPhase === "BATTLE") return;
  state.arenaPhase = "BATTLE";
  stopReadyAlerts();
  const arenaScreenEl = document.getElementById("screen-arena");
  if (arenaScreenEl) {
    arenaScreenEl.classList.add("is-battling");
    const cBox = arenaScreenEl.querySelector
      ? arenaScreenEl.querySelector(".canvas-box")
      : null;
    if (window.innerWidth <= 768 && cBox && typeof cBox.scrollIntoView === "function") {
      cBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
  const myRunId = ++state.battleRunId;
  document.getElementById("battleActionBtn").disabled = true;
  renderArenaButtonsState();
  if (typeof renderSeqStrip === "function") renderSeqStrip();

  try {
    const leadCmd = getActiveLeadCommander();
    const sorted = isArrayBubbleSorted(state.lineup);
    if (typeof evaluateLineupSequential === "function") {
      const seqEval = evaluateLineupSequential(state.lineup);
      state.seqBattleScoreSum += seqEval.score;
      state.seqBattleCount += 1;
      state.seqComboHits += seqEval.earned;
      state.seqComboChecks += seqEval.possible;
    }
    prepareTeamForBattle(state.lineup, leadCmd, sorted);

    if (sorted) {
      SFX.overdrive();
      state.battleBanner = "🔥 OVERDRIVE AKTIF! (+35% SRG & +40 PERISAI)";
      spawnFloatText(330, 105, "OVERDRIVE AKTIF!", "#22c55e");
      await sleep(820);
      if (myRunId !== state.battleRunId) return;
    }

    const aiDiff = getActiveDifficultyConfig();

    let round = 1;
    while (round <= 9) {
      if (round === 1) {
        state.battleBanner = `👑 KOMANDO ${leadCmd.name.toUpperCase()}!`;
        await runCommanderAssist(leadCmd, sorted, false, state.enemies, state.lineup);
        if (state.gameMode === "COOP" && state.partner.connected) {
          const guestCmd = state.coopRole === "HOST" ? state.partner.cmd : state.cmd;
          await runCommanderAssist(guestCmd, sorted, false, state.enemies, state.lineup);
        }
        await sleep(340);
        if (myRunId !== state.battleRunId) return;
      } else if (leadCmd.assistType === "KERNEL") {
        await runCommanderAssist(leadCmd, sorted, false, state.enemies, state.lineup);
      }

      const odMult = sorted ? 1.35 + (leadCmd.aura.overdriveBonus || 0) : 1.0;
      let chainStep = 0;
      const orderedAlly =
        typeof getSequentialOrderedSlots === "function"
          ? getSequentialOrderedSlots(state.lineup)
          : state.lineup
              .map((u, idx) => (u ? { slotIdx: idx, unit: u } : null))
              .filter(Boolean);

      for (let stepPos = 0; stepPos < orderedAlly.length; stepPos++) {
        const slotIdx = orderedAlly[stepPos].slotIdx;
        if (!state.lineup[slotIdx] || state.lineup[slotIdx].hp <= 0) continue;
        if (state.enemies.every((e) => e.hp <= 0)) break;
        state.activeStepIdx = slotIdx;
        state.battleBanner = `AKSI #${stepPos + 1}: ${state.lineup[slotIdx].name}`;
        const acted = await executePetTurn(
          state.lineup,
          state.enemies,
          orderedAlly,
          stepPos,
          sorted,
          odMult,
          chainStep,
          true,
          myRunId,
        );
        if (myRunId !== state.battleRunId) return;
        if (acted) chainStep++;
      }

      state.activeStepIdx = -1;
      if (state.enemies.every((e) => e.hp <= 0)) break;

      state.battleBanner = "👾 GILIRAN VIRUS MENYERANG PET!";
      if (aiDiff.enemyShieldRegen > 0) {
        state.enemies.forEach((en, eIdx) => {
          if (en && en.hp > 0 && en.tier !== "minion") {
            const ePos = getEnemyBattlePos(eIdx);
            en.shield += aiDiff.enemyShieldRegen;
            spawnShieldWave(ePos.x, ePos.y, "#a855f7");
            spawnFloatText(ePos.x, ePos.y - 36, `+${aiDiff.enemyShieldRegen} 🛡`, "#c084fc");
          }
        });
      }
      if (aiDiff.virusEnrage && round >= 3) {
        state.enemies.forEach((en, eIdx) => {
          if (en && en.hp > 0) {
            en.atk = Math.round(en.atk * 1.15);
            const ePos = getEnemyBattlePos(eIdx);
            spawnFloatText(ePos.x, ePos.y - 52, "⚡ MENGAMUK +15% SRG!", "#fb7185");
          }
        });
      }
      await sleep(280);
      if (myRunId !== state.battleRunId) return;

      for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
        const en = state.enemies[eIdx];
        if (en.hp <= 0) continue;

        let targetIdx = -1;
        if (aiDiff.smartTarget) {
          let minHp = Infinity;
          state.lineup.forEach((u, idx) => {
            if (u && u.hp > 0 && u.hp < minHp) {
              minHp = u.hp;
              targetIdx = idx;
            }
          });
        } else {
          targetIdx = state.lineup.findIndex((u) => u && u.hp > 0);
        }
        if (targetIdx === -1) break;

        en.lunge = -40;
        await sleep(220);
        if (myRunId !== state.battleRunId) return;
        const ePos = getEnemyBattlePos(eIdx);
        await deliverEnemyAttackWithShieldIntercept(
          en,
          ePos,
          state.lineup,
          targetIdx,
          en.atk,
          myRunId,
        );
        if (myRunId !== state.battleRunId) return;

        if (aiDiff.bossSplash && en.tier === "boss" && en.hp > 0) {
          const secondIdx = state.lineup.findIndex(
            (u, idx) => u && u.hp > 0 && idx !== targetIdx,
          );
          if (secondIdx !== -1) {
            const sPos = getAllyBattlePos(secondIdx);
            spawnBeam(ePos.x, ePos.y, sPos.x, sPos.y, "#f97316");
            applyDamageToTarget(
              state.lineup[secondIdx],
              sPos,
              Math.round(en.atk * 0.55),
              "#ef4444",
              false,
            );
          }
        }
        await sleep(160);
        if (myRunId !== state.battleRunId) return;
        en.lunge = 0;
      }

      if (state.lineup.every((u) => !u || u.hp <= 0)) break;
      round++;
    }

    const victory = state.enemies.every((e) => e.hp <= 0);
    const maxStages = getActiveStageCount();
    let finishedAll = victory && state.stageIdx >= maxStages - 1;

    if (victory) {
      SFX.victory();
      const reward = aiDiff.winCoins || 9;
      state.battlesWon++;
      state.coins += reward;
      state.battleBanner = `🏆 MENANG! (+${reward} Koin)`;
      spawnFloatText(550, 195, `MENANG! +${reward} KOIN`, "#22c55e");
      await sleep(1100);
      if (myRunId !== state.battleRunId) return;

      if (!finishedAll) {
        loadStage(state.stageIdx + 1);
        rerollShop(true);
      }
    } else {
      if (state.gameMode !== "PVP" && aiDiff.maxLives > 0) {
        state.livesLeft = Math.max(0, state.livesLeft - 1);
        state.coins = Math.max(0, state.coins - aiDiff.loseCoinPenalty + aiDiff.loseBonusCoins);
        if (state.livesLeft === 0) {
          finishedAll = true;
          state.battleBanner = "💀 KESEMPATAN HABIS! Lanjut ke Evaluasi Akhir";
        } else {
          state.battleBanner = `💥 KALAH! Kesempatan -1 (Sisa ${state.livesLeft}) & Penalti -${aiDiff.loseCoinPenalty} Koin`;
        }
      } else {
        state.coins += aiDiff.loseBonusCoins;
        state.battleBanner = `💥 KALAH! Urutkan CS & rapatkan Pet (+${aiDiff.loseBonusCoins} Koin)`;
      }
      spawnFloatText(550, 195, "KALAH!", "#ef4444");
      await sleep(1150);
      if (myRunId !== state.battleRunId) return;
      if (!finishedAll) {
        loadStage(state.stageIdx);
        rerollShop(true);
      }
    }

    restoreLineupBaseStats();

    if (state.gameMode === "COOP") {
      if (state.coopRole === "HOST") {
        try {
          sendPeer({
            type: "POST_BATTLE_SYNC",
            stageIdx: state.stageIdx,
            coins: state.coins,
            livesLeft: state.livesLeft,
            battlesWon: state.battlesWon,
            seqBattleScoreSum: state.seqBattleScoreSum,
            seqBattleCount: state.seqBattleCount,
            seqComboHits: state.seqComboHits,
            seqComboChecks: state.seqComboChecks,
            lineup: state.lineup,
            finishedAll,
          });
        } catch (err) {
          console.error("POST_BATTLE_SYNC send failed:", err);
        }

        if (finishedAll) {
          finishToEvaluation();
        } else {
          finalizeBattleToPrep("✅ SIAP BERTARUNG");
          autoOpenShopOnStagePrep();
        }
      } else {
        const guardRunId = myRunId;
        setTimeout(() => {
          if (state.arenaPhase === "BATTLE" && state.battleRunId === guardRunId) {
            if (finishedAll) finishToEvaluation();
            else {
              rerollShop(true);
              finalizeBattleToPrep("✅ SIAP BERTARUNG");
              autoOpenShopOnStagePrep();
            }
          }
        }, 3500);
      }
      return;
    }

    if (finishedAll) {
      finishToEvaluation();
      return;
    }

    finalizeBattleToPrep("⚔️ MULAI BERTARUNG");
    autoOpenShopOnStagePrep();
  } catch (err) {
    console.error("Battle error:", err);
    restoreLineupBaseStats();
    finalizeBattleToPrep(state.gameMode === "COOP" ? "✅ SIAP BERTARUNG" : "⚔️ MULAI BERTARUNG");
  }
}

// =========================================================
// PVP 1v1 DUEL SEQUENCE (BEST OF 5)
// =========================================================
async function startPvpBattleSequence() {
  if (state.arenaPhase === "BATTLE") return;
  if (!state.pvpEnemyLineup) {
    notifyToast("Data formasi lawan belum diterima!", "warn");
    return;
  }
  state.arenaPhase = "BATTLE";
  stopReadyAlerts();
  const arenaScreenEl = document.getElementById("screen-arena");
  if (arenaScreenEl) {
    arenaScreenEl.classList.add("is-battling");
    const cBox = arenaScreenEl.querySelector
      ? arenaScreenEl.querySelector(".canvas-box")
      : null;
    if (window.innerWidth <= 768 && cBox && typeof cBox.scrollIntoView === "function") {
      cBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
  const myRunId = ++state.battleRunId;
  document.getElementById("battleActionBtn").disabled = true;
  renderArenaButtonsState();
  if (typeof renderSeqStrip === "function") renderSeqStrip();

  try {
    const amHost = state.coopRole === "HOST";
    const leftTeam = amHost
      ? JSON.parse(JSON.stringify(state.lineup))
      : JSON.parse(JSON.stringify(state.pvpEnemyLineup));
    const rightTeam = amHost
      ? JSON.parse(JSON.stringify(state.pvpEnemyLineup))
      : JSON.parse(JSON.stringify(state.lineup));
    const leftCmd = amHost ? state.cmd : state.partner.cmd;
    const rightCmd = amHost ? state.partner.cmd : state.cmd;

    const leftSorted = isArrayBubbleSorted(leftTeam);
    const rightSorted = isArrayBubbleSorted(rightTeam);
    if (typeof evaluateLineupSequential === "function") {
      const seqEval = evaluateLineupSequential(state.lineup);
      state.seqBattleScoreSum += seqEval.score;
      state.seqBattleCount += 1;
      state.seqComboHits += seqEval.earned;
      state.seqComboChecks += seqEval.possible;
    }
    prepareTeamForBattle(leftTeam, leftCmd, leftSorted);
    prepareTeamForBattle(rightTeam, rightCmd, rightSorted);

    state._pvpRenderLeft = leftTeam;
    state._pvpRenderRight = rightTeam;

    state.battleBanner = `⚔️ DUEL 1V1 RONDE ${state.pvpRound}/9!`;
    await sleep(600);
    if (myRunId !== state.battleRunId) return;

    await runCommanderAssist(leftCmd, leftSorted, false, rightTeam, leftTeam);
    await runCommanderAssist(rightCmd, rightSorted, true, leftTeam, rightTeam);
    await sleep(360);
    if (myRunId !== state.battleRunId) return;

    const leftOd = leftSorted ? 1.35 + (leftCmd.aura.overdriveBonus || 0) : 1.0;
    const rightOd = rightSorted ? 1.35 + (rightCmd.aura.overdriveBonus || 0) : 1.0;

    const leftOrdered =
      typeof getSequentialOrderedSlots === "function"
        ? getSequentialOrderedSlots(leftTeam)
        : leftTeam.map((u, idx) => (u ? { slotIdx: idx, unit: u } : null)).filter(Boolean);
    const rightOrdered =
      typeof getSequentialOrderedSlots === "function"
        ? getSequentialOrderedSlots(rightTeam)
        : rightTeam.map((u, idx) => (u ? { slotIdx: idx, unit: u } : null)).filter(Boolean);
    const maxSteps = Math.max(leftOrdered.length, rightOrdered.length);

    let round = 1;
    let leftChain = 0;
    let rightChain = 0;
    while (round <= 8) {
      for (let stepPos = 0; stepPos < maxSteps; stepPos++) {
        const lEntry = leftOrdered[stepPos];
        if (lEntry && leftTeam[lEntry.slotIdx] && leftTeam[lEntry.slotIdx].hp > 0 && rightTeam.some((u) => u && u.hp > 0)) {
          state.activeStepIdx = amHost ? lEntry.slotIdx : -1;
          state.activeEnemyStepIdx = !amHost ? lEntry.slotIdx : -1;
          state.battleBanner = `${amHost ? "KAMU" : state.partner.name} AKSI #${stepPos + 1}`;
          const acted = await executePetTurn(leftTeam, rightTeam, leftOrdered, stepPos, leftSorted, leftOd, leftChain, true, myRunId);
          if (myRunId !== state.battleRunId) return;
          if (acted) leftChain++;
        }
        const rEntry = rightOrdered[stepPos];
        if (rEntry && rightTeam[rEntry.slotIdx] && rightTeam[rEntry.slotIdx].hp > 0 && leftTeam.some((u) => u && u.hp > 0)) {
          state.activeStepIdx = !amHost ? rEntry.slotIdx : -1;
          state.activeEnemyStepIdx = amHost ? rEntry.slotIdx : -1;
          state.battleBanner = `${!amHost ? "KAMU" : state.partner.name} AKSI #${stepPos + 1}`;
          const acted = await executePetTurn(rightTeam, leftTeam, rightOrdered, stepPos, rightSorted, rightOd, rightChain, false, myRunId);
          if (myRunId !== state.battleRunId) return;
          if (acted) rightChain++;
        }
        if (leftTeam.every((u) => !u || u.hp <= 0) || rightTeam.every((u) => !u || u.hp <= 0)) break;
      }
      if (leftTeam.every((u) => !u || u.hp <= 0) || rightTeam.every((u) => !u || u.hp <= 0)) break;
      round++;
    }

    state.activeStepIdx = -1;
    state.activeEnemyStepIdx = -1;

    const leftAlive = leftTeam.some((u) => u && u.hp > 0);
    const rightAlive = rightTeam.some((u) => u && u.hp > 0);
    const leftHpSum = leftTeam.reduce((s, u) => s + (u ? u.hp : 0), 0);
    const rightHpSum = rightTeam.reduce((s, u) => s + (u ? u.hp : 0), 0);
    const hostWon = (leftAlive && !rightAlive) || (leftAlive === rightAlive && leftHpSum >= rightHpSum);

    const iWon = amHost ? hostWon : !hostWon;
    if (iWon) SFX.victory();
    state.battleBanner = iWon ? "🏆 KAMU MENANG RONDE INI!" : "💥 LAWAN MENANG RONDE INI!";
    await sleep(1150);
    if (myRunId !== state.battleRunId) return;

    if (amHost) {
      if (hostWon) {
        state.pvpMyWins++;
        state.battlesWon++;
        state.coins += 12;
      } else {
        state.pvpPartnerWins++;
        state.coins += 8;
      }

      const finishedMatch =
        state.pvpMyWins >= 5 || state.pvpPartnerWins >= 5 || state.pvpRound >= 9;
      if (!finishedMatch) state.pvpRound++;

      try {
        sendPeer({
          type: "POST_PVP_SYNC",
          pvpRound: state.pvpRound,
          hostWins: state.pvpMyWins,
          guestWins: state.pvpPartnerWins,
          guestCoinBonus: hostWon ? 8 : 12,
          finishedMatch,
        });
      } catch (err) {
        console.error("POST_PVP_SYNC failed:", err);
      }

      restoreLineupBaseStats();
      state.pvpEnemyLineup = null;

      if (finishedMatch) {
        finishToEvaluation();
      } else {
        loadPvpRoundHud();
        rerollShop(true);
        finalizeBattleToPrep("✅ SIAP DUEL 1V1");
        autoOpenShopOnStagePrep();
      }
    } else {
      const guardRunId = myRunId;
      setTimeout(() => {
        if (state.arenaPhase === "BATTLE" && state.battleRunId === guardRunId) {
          restoreLineupBaseStats();
          state.pvpEnemyLineup = null;
          loadPvpRoundHud();
          rerollShop(true);
          finalizeBattleToPrep("✅ SIAP DUEL 1V1");
          autoOpenShopOnStagePrep();
        }
      }, 3500);
    }
  } catch (err) {
    console.error("PvP error:", err);
    restoreLineupBaseStats();
    finalizeBattleToPrep("✅ SIAP DUEL 1V1");
  }
}

// =========================================================
// BRIEFING TRANSISI & EVALUASI (TANPA TOMBOL JSON / KIRIM ULANG)
// =========================================================
function shuffleArr(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildRandomizedQuiz() {
  const pgPool = shuffleArr(QUIZ_DATABASE.filter((q) => q.type === "PG"));
  const tfPool = shuffleArr(QUIZ_DATABASE.filter((q) => q.type === "TF"));

  const selectedPG = pgPool.slice(0, 5);
  const selectedTF = tfPool.slice(0, 2);

  return shuffleArr([...selectedPG, ...selectedTF]);
}

function finishToEvaluation() {
  state.arenaPhase = "PREP";
  state.myReady = false;
  state.partner.ready = false;
  stopReadyAlerts();
  document.getElementById("screen-arena")?.classList.remove("is-battling");
  state.activeStepIdx = -1;
  state.activeEnemyStepIdx = -1;
  latestReport = null;
  activeQuizList = buildRandomizedQuiz();
  activeQuizIdx = 0;
  activeQuizAnswers = {};

  // Tampilkan Briefing Transisi dulu agar siswa tidak kaget tiba-tiba muncul kuis!
  document.getElementById("evalIntroBox").style.display = "block";
  document.getElementById("evalQuizBox").style.display = "none";
  document.getElementById("finalReportCard").style.display = "none";
  showScreen("eval");
}

function beginEvalQuizFromBriefing() {
  SFX.click();
  document.getElementById("evalIntroBox").style.display = "none";
  document.getElementById("evalQuizBox").style.display = "block";
  renderEvalQuestionPage();
}

function renderEvalQuestionPage() {
  const item = activeQuizList[activeQuizIdx];
  const total = activeQuizList.length;
  const pct = Math.round(((activeQuizIdx + 1) / total) * 100);
  const picked = activeQuizAnswers[activeQuizIdx];

  document.getElementById("evalProgressText").innerText =
    `SOAL ${activeQuizIdx + 1} DARI ${total} • ${item.type === "PG" ? "PILIHAN GANDA" : "BENAR / SALAH"}`;
  document.getElementById("evalProgressFill").style.width = `${pct}%`;

  const letters = ["A", "B", "C", "D"];
  const optsHtml = item.opts
    .map((opt, oIdx) => {
      const isSel = picked === oIdx;
      const prefix =
        item.type === "PG"
          ? `<strong>${letters[oIdx]}.</strong>`
          : oIdx === 0
            ? "✅"
            : "❌";
      return `
        <button type="button" class="eval-opt-btn ${isSel ? "selected" : ""}" onclick="selectEvalAnswer(${oIdx})">
          <span>${prefix}</span>
          <span>${opt}</span>
        </button>
      `;
    })
    .join("");

  document.getElementById("quizContainer").innerHTML = `
    <div style="margin-bottom:14px;">
      <span style="font-size:0.74rem; color:var(--gold); font-weight:800;">Topik: Algoritma &amp; Berpikir Komputasional</span>
      <h3 style="font-size:1.05rem; margin-top:6px; line-height:1.5;">${item.q}</h3>
    </div>
    <div class="${item.type === "TF" ? "eval-tf-grid" : ""}" style="${item.type === "PG" ? "display:flex; flex-direction:column; gap:10px;" : ""}">
      ${optsHtml}
    </div>
  `;

  const nextBtn = document.getElementById("evalNextBtn");
  nextBtn.innerText =
    activeQuizIdx === total - 1 ? "Selesai & Hitung Nilai ✅" : "Soal Berikutnya ➔";
}

function selectEvalAnswer(optIdx) {
  SFX.click();
  activeQuizAnswers[activeQuizIdx] = optIdx;
  renderEvalQuestionPage();
}

function nextEvalQuestion() {
  if (activeQuizAnswers[activeQuizIdx] === undefined) {
    notifyToast("Pilih salah satu jawaban sebelum lanjut!", "warn");
    return;
  }
  SFX.click();
  if (activeQuizIdx < activeQuizList.length - 1) {
    activeQuizIdx++;
    renderEvalQuestionPage();
  } else {
    calculateFinalGrade();
  }
}

function calculateFinalGrade() {
  SFX.victory();
  let correct = 0;
  activeQuizList.forEach((item, idx) => {
    if (activeQuizAnswers[idx] === item.ans) correct++;
  });

  const quizScore = Math.round((correct / activeQuizList.length) * 100);
  const swapEff =
    state.totalSwaps > 0
      ? Math.round((state.optimalSwaps / state.totalSwaps) * 100)
      : 0;
  const seqScore =
    state.seqBattleCount > 0
      ? Math.round(state.seqBattleScoreSum / state.seqBattleCount)
      : typeof evaluateLineupSequential === "function"
        ? evaluateLineupSequential(state.lineup).score
        : 0;
  const maxStg = state.gameMode === "PVP" ? 5 : getActiveStageCount();
  const battleScore = Math.min(100, Math.round((state.battlesWon / maxStg) * 100));
  const finalGrade = Math.round(
    quizScore * 0.55 + swapEff * 0.15 + seqScore * 0.1 + battleScore * 0.2,
  );

  latestReport = {
    timestamp: new Date().toISOString(),
    nama_siswa: state.studentName,
    mode:
      state.gameMode === "SOLO"
        ? `Lawan AI (${AI_DIFFICULTIES[state.aiDifficulty].label})`
        : state.gameMode === "COOP"
          ? `Co-op (${AI_DIFFICULTIES[state.aiDifficulty].label} • ${maxStg} Tahap)`
          : "Duel 1v1 (9 Ronde)",
    partner_atau_lawan:
      state.gameMode !== "SOLO" ? state.partner.name : "-",
    commander: state.cmd.name,
    stage_atau_ronde_menang: `${state.battlesWon}/${maxStg}`,
    efisiensi_bubble_sort: `${swapEff}% (${state.optimalSwaps}/${state.totalSwaps})`,
    ketepatan_sequential: `${seqScore}% (${state.seqComboHits}/${state.seqComboChecks})`,
    jawaban_benar: `${correct}/${activeQuizList.length}`,
    nilai_kuis: quizScore,
    nilai_akhir: finalGrade,
  };

  document.getElementById("evalQuizBox").style.display = "none";
  document.getElementById("finalReportCard").style.display = "block";
  document.getElementById("finalScoreHero").innerHTML = `
    <div style="font-size:2.6rem; font-weight:900; color:var(--green);">${finalGrade}</div>
    <div style="font-size:0.86rem; color:var(--text); margin-top:4px;"><strong>${state.studentName}</strong> (${latestReport.mode})</div>
  `;

  document.getElementById("finalBreakdownGrid").innerHTML = `
    <div style="background:var(--panel-2); border:1px solid var(--border); border-radius:10px; padding:12px;">
      <div style="font-size:0.74rem; color:var(--muted);">📝 Evaluasi Konsep (Bobot 55%)</div>
      <div style="font-size:1.2rem; font-weight:800; color:var(--accent); margin-top:3px;">${quizScore} <span style="font-size:0.78rem; color:var(--muted);">(${correct}/${activeQuizList.length} Benar)</span></div>
    </div>
    <div style="background:var(--panel-2); border:1px solid var(--border); border-radius:10px; padding:12px;">
      <div style="font-size:0.74rem; color:var(--muted);">🫧 Efisiensi Bubble Sort (Bobot 15%)</div>
      <div style="font-size:1.2rem; font-weight:800; color:var(--purple); margin-top:3px;">${swapEff}% <span style="font-size:0.78rem; color:var(--muted);">(${state.optimalSwaps}/${state.totalSwaps} Tukar)</span></div>
    </div>
    <div style="background:var(--panel-2); border:1px solid var(--border); border-radius:10px; padding:12px;">
      <div style="font-size:0.74rem; color:var(--muted);">🔗 Ketepatan Sequential (Bobot 10%)</div>
      <div style="font-size:1.2rem; font-weight:800; color:var(--gold); margin-top:3px;">${seqScore}% <span style="font-size:0.78rem; color:var(--muted);">(${state.seqComboHits}/${state.seqComboChecks} Rantai)</span></div>
    </div>
    <div style="background:var(--panel-2); border:1px solid var(--border); border-radius:10px; padding:12px;">
      <div style="font-size:0.74rem; color:var(--muted);">⚔️ Ketuntasan Arena (Bobot 20%)</div>
      <div style="font-size:1.2rem; font-weight:800; color:var(--green); margin-top:3px;">${battleScore} <span style="font-size:0.78rem; color:var(--muted);">(${state.battlesWon}/${maxStg} Menang)</span></div>
    </div>
  `;

  sendToGoogleSheets(true);
}

async function sendToGoogleSheets(isAuto = false) {
  if (!latestReport || !state.sheetsUrl) return;
  try {
    await fetch(state.sheetsUrl, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(latestReport),
    });
  } catch {
    // Silent background auto-submit
  }
}

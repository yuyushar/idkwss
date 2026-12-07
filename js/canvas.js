// =========================================================
// SMOOTH CANVAS RENDERER (ANTI-SMEAR, HUMAN COMMANDERS,
// ANIMAL CYBER-PETS, SHIELD WAVES & ENEMY ICONS)
// =========================================================

const canvas = document.getElementById("arenaCanvas");
const ctx = canvas.getContext("2d");
let animTick = 0;

// Offscreen background cache (selalu diisi warna solid dulu agar bebas glitch/smear)
const bgOffscreen = document.createElement("canvas");
bgOffscreen.width = canvas.width;
bgOffscreen.height = canvas.height;
const bgCtx = bgOffscreen.getContext("2d");
bgCtx.fillStyle = "#050912";
bgCtx.fillRect(0, 0, bgOffscreen.width, bgOffscreen.height);
let bgReady = false;

const IMG_CACHE = {};
function getImg(src) {
  if (!src) return null;
  if (!IMG_CACHE[src]) {
    const img = new Image();
    img.src = src;
    IMG_CACHE[src] = img;
  }
  return IMG_CACHE[src];
}

const bgRawImg = new Image();
bgRawImg.onload = () => {
  if (bgRawImg.naturalWidth > 0) {
    bgCtx.fillStyle = "#050912";
    bgCtx.fillRect(0, 0, bgOffscreen.width, bgOffscreen.height);
    bgCtx.drawImage(bgRawImg, 0, 0, bgOffscreen.width, bgOffscreen.height);
    bgCtx.fillStyle = "rgba(4, 8, 18, 0.44)";
    bgCtx.fillRect(0, 0, bgOffscreen.width, bgOffscreen.height);
    bgReady = true;
  }
};
bgRawImg.src = "assets/img/bg_arena.jpg";

// Warm up sprites
COMMANDERS.forEach((c) => {
  getImg(c.avatar);
  getImg(c.bodySprite);
});
PET_CATALOG.forEach((p) => getImg(p.sprite));
[
  "assets/img/enemies/virus_minion.svg",
  "assets/img/enemies/virus_elite.svg",
  "assets/img/enemies/virus_boss.svg",
].forEach((s) => getImg(s));

function drawRoundedRect(x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

function getAllyBattlePos(idx) {
  const coords = [
    { x: 430, y: 128 },
    { x: 318, y: 192 },
    { x: 430, y: 256 },
    { x: 318, y: 318 },
    { x: 215, y: 248 },
  ];
  return coords[idx] || { x: 280, y: 220 };
}

function getEnemyBattlePos(idx) {
  const coords = [
    { x: 745, y: 140 },
    { x: 885, y: 215 },
    { x: 745, y: 290 },
    { x: 985, y: 138 },
    { x: 985, y: 292 },
  ];
  return coords[idx] || { x: 800, y: 220 };
}

function getPvpLeftPos(idx) {
  const coords = [
    { x: 420, y: 128 },
    { x: 316, y: 190 },
    { x: 420, y: 252 },
    { x: 316, y: 314 },
    { x: 215, y: 235 },
  ];
  return coords[idx] || { x: 280, y: 220 };
}

function getPvpRightPos(idx) {
  const coords = [
    { x: 680, y: 128 },
    { x: 784, y: 190 },
    { x: 680, y: 252 },
    { x: 784, y: 314 },
    { x: 885, y: 235 },
  ];
  return coords[idx] || { x: 820, y: 220 };
}

function spawnBeam(x1, y1, x2, y2, color) {
  state.vfx.push({ x1, y1, x2, y2, color, life: 14 });
}

function spawnShieldWave(x, y, color = "#e2e8f0") {
  state.shieldWaves.push({ x, y, color, life: 24, maxLife: 24 });
}

function spawnAuraRing(x, y, color = "#34d399") {
  if (!state.auraRings) state.auraRings = [];
  state.auraRings.push({ x, y, color, life: 24, maxLife: 24 });
}

function spawnFloatText(x, y, text, color) {
  state.floatTexts.push({ x, y, text, color, life: 36 });
}

function drawHumanCommander(
  x,
  y,
  cmdObj,
  label,
  sub,
  bob,
  assistFlash,
  flipX = false,
  outlineColor = "",
  badgeText = "",
) {
  ctx.save();
  ctx.translate(x, y + bob);

  if (outlineColor) {
    ctx.save();
    ctx.shadowColor = outlineColor;
    ctx.shadowBlur = 14;
    ctx.fillStyle =
      outlineColor === "#38bdf8"
        ? "rgba(56, 189, 248, 0.14)"
        : "rgba(239, 68, 68, 0.14)";
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 3;
    drawRoundedRect(-42, -60, 84, 108, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (badgeText) {
      ctx.save();
      ctx.fillStyle = outlineColor;
      drawRoundedRect(-26, -77, 52, 16, 6);
      ctx.fill();
      ctx.fillStyle = outlineColor === "#38bdf8" ? "#040811" : "#ffffff";
      ctx.font = "bold 9.5px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badgeText, 0, -68.5);
      ctx.restore();
    }
  }

  if (assistFlash > 0) {
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 44, 34 + (22 - assistFlash) * 0.4, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const img = getImg(cmdObj.bodySprite);
  ctx.save();
  if (flipX) ctx.scale(-1, 1);
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, -38, -56, 76, 104);
  } else {
    ctx.fillStyle = cmdObj.color;
    drawRoundedRect(-16, -34, 32, 68, 8);
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = outlineColor || "#f8fafc";
  ctx.font = "bold 11px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, 0, 58);
  if (sub) {
    ctx.fillStyle = outlineColor === "#38bdf8" ? "#bae6fd" : outlineColor === "#ef4444" ? "#fecaca" : "#cbd5e1";
    ctx.font = "10px Segoe UI, sans-serif";
    ctx.fillText(sub, 0, 70);
  }
  ctx.restore();
}

function drawGuardShieldBadge(cx, cy, shieldVal) {
  ctx.save();
  ctx.translate(cx, cy);
  // Vector tameng / guard crest
  ctx.beginPath();
  ctx.moveTo(-11, -9);
  ctx.lineTo(11, -9);
  ctx.lineTo(11, 1);
  ctx.quadraticCurveTo(10, 9, 0, 13);
  ctx.quadraticCurveTo(-10, 9, -11, 1);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, -9, 0, 13);
  grad.addColorStop(0, "#38bdf8");
  grad.addColorStop(1, "#0369a1");
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 9px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(shieldVal), 0, 1);
  ctx.restore();
}

function drawUnitSprite(
  x,
  y,
  spriteSrc,
  color,
  name,
  sub,
  isEnemy,
  bob,
  hpVal,
  maxHpVal,
  shieldVal,
  isActing,
  hitFlash,
  flipX = false,
  jamReason = "",
  castGlow = 0,
  castColor = "#34d399",
  guardGlow = 0,
  nameColor = "#f8fafc",
) {
  ctx.save();
  ctx.translate(x, y + bob);

  if (isActing) {
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 28, 38, 13, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Aura lingkaran sihir/buff saat Pendukung atau Pemicu beraksi di tempat
  if (castGlow > 0) {
    const p = castGlow / 28;
    ctx.save();
    ctx.globalAlpha = Math.min(0.85, p + 0.15);
    ctx.strokeStyle = castColor || color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 22, 34 + (1 - p) * 16, 12 + (1 - p) * 5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = castColor || color;
    ctx.globalAlpha = Math.min(0.24, p * 0.25);
    ctx.beginPath();
    ctx.arc(0, -4, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Aura perisai lembut di sekitar tubuh Pet jika memiliki Shield
  if (shieldVal > 0 && hpVal !== null) {
    ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -4, 36, 0, Math.PI * 2);
    ctx.stroke();
  }

  const img = getImg(spriteSrc);
  ctx.save();
  if (flipX) ctx.scale(-1, 1);
  if (img && img.complete && img.naturalWidth > 0) {
    const size = 78;
    ctx.drawImage(img, -size / 2, -size / 2 - 6, size, size);
    if (hitFlash > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      ctx.arc(0, -4, 28, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = hitFlash > 0 ? "#ffffff" : color;
    drawRoundedRect(-20, -24, 40, 44, 10);
    ctx.fill();
  }
  ctx.restore();

  // Kubah Perisai Holografik di sisi depan saat Pelindung menahan / menangkis serangan
  if (guardGlow > 0) {
    const gAlpha = Math.min(0.95, guardGlow / 24 + 0.15);
    const faceDir = flipX || isEnemy ? -1 : 1;
    ctx.save();
    ctx.globalAlpha = gAlpha;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 6;
    ctx.beginPath();
    if (faceDir > 0) {
      ctx.arc(10, -4, 40, -Math.PI * 0.42, Math.PI * 0.42);
    } else {
      ctx.arc(-10, -4, 40, Math.PI * 0.58, Math.PI * 1.42);
    }
    ctx.stroke();

    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    if (faceDir > 0) {
      ctx.arc(13, -4, 42, -Math.PI * 0.36, Math.PI * 0.36);
    } else {
      ctx.arc(-13, -4, 42, Math.PI * 0.64, Math.PI * 1.36);
    }
    ctx.stroke();
    ctx.restore();
  }

  // HP Bar dengan Angka HP di dalam + Shield Bar & Logo Tameng Guard
  if (hpVal !== null && maxHpVal > 0) {
    const hpPct = Math.max(0, Math.min(1, hpVal / maxHpVal));
    const barW = 74;
    const barH = 13;
    const barX = -barW / 2;
    const barY = -52;

    ctx.fillStyle = "rgba(10, 16, 30, 0.94)";
    drawRoundedRect(barX, barY, barW, barH, 4);
    ctx.fill();

    if (hpPct > 0) {
      ctx.fillStyle = isEnemy ? "#dc2626" : "#16a34a";
      drawRoundedRect(barX, barY, Math.max(6, barW * hpPct), barH, 4);
      ctx.fill();
    }

    if (shieldVal > 0) {
      // Mini shield bar overlay di garis atas bar HP + outline silver/cyan
      const shPct = Math.min(1, shieldVal / maxHpVal);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(barX + 1, barY + 1, Math.max(6, (barW - 2) * shPct), 3);

      ctx.strokeStyle = "#7dd3fc";
      ctx.lineWidth = 2;
      drawRoundedRect(barX - 1, barY - 1, barW + 2, barH + 2, 4);
      ctx.stroke();

      // Logo tameng Guard + nilai shield di sisi kiri bar HP
      drawGuardShieldBadge(barX - 6, barY + barH / 2, shieldVal);
    } else {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = 1;
      drawRoundedRect(barX, barY, barW, barH, 4);
      ctx.stroke();
    }

    // Angka HP tepat di dalam bar
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 9px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${hpVal}/${maxHpVal}`, 0, barY + barH / 2 + 0.5);
    ctx.textBaseline = "alphabetic";
  }

  if (jamReason) {
    ctx.fillStyle = "rgba(239, 68, 68, 0.92)";
    drawRoundedRect(-34, -71, 68, 15, 4);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 9px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(jamReason, 0, -60);
  }

  ctx.fillStyle = nameColor || "#f8fafc";
  ctx.font = "bold 11px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(name, 0, 42);
  if (sub) {
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "10px Segoe UI, sans-serif";
    ctx.fillText(sub, 0, 54);
  }
  ctx.restore();
}

function drawArenaBackground() {
  // Selalu bersihkan seluruh kanvas dengan warna solid dulu (mencegah glitch/smear di Firefox)
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#050912";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (bgReady) {
    ctx.drawImage(bgOffscreen, 0, 0);
  } else {
    ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 50) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  }
}

function renderLoop() {
  const arenaScreen = document.getElementById("screen-arena");
  if (!arenaScreen || !arenaScreen.classList.contains("active")) {
    requestAnimationFrame(renderLoop);
    return;
  }

  animTick += 0.06;
  ctx.save();
  if (state.shakeTime > 0) {
    state.shakeTime--;
    ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
  }
  if (state.cmdAssistFlash > 0) state.cmdAssistFlash--;
  if (state.partnerAssistFlash > 0) state.partnerAssistFlash--;

  drawArenaBackground();

  if (state.arenaPhase === "PREP") {
    // HEADER STATUS DI ATAS KANVAS (Bersih tanpa tombol mengambang yang menabrak chara!)
    ctx.fillStyle = "rgba(10, 16, 30, 0.88)";
    ctx.fillRect(0, 0, canvas.width, 38);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 12.5px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      state.gameMode === "PVP"
        ? `⚔️ PERSIAPAN DUEL 1V1 [Ruang: ${state.roomCode}] — Rekrut & urutkan CS di bawah, lalu pilih SIAP DUEL!`
        : state.gameMode === "COOP"
          ? `🤝 PERSIAPAN CO-OP [Ruang: ${state.roomCode}] — Atur 1 Tim Pet bersama rekan lewat tombol di atas dan bawah!`
          : `🤖 FASE PERSIAPAN (${AI_DIFFICULTIES[state.aiDifficulty].label}) — Rekrut Pet, urutkan CS, lalu pilih MULAI BERTARUNG!`,
      18,
      24,
    );

    // DEK KOMANDAN DI KIRI
    const isPvpPrep = state.gameMode === "PVP";
    ctx.fillStyle = "rgba(15, 23, 42, 0.68)";
    ctx.strokeStyle = isPvpPrep ? "#38bdf8" : "rgba(245, 158, 11, 0.45)";
    ctx.lineWidth = isPvpPrep ? 2.2 : 1.5;
    drawRoundedRect(18, 60, 122, state.gameMode === "COOP" ? 320 : 192, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isPvpPrep ? "#38bdf8" : "#fbbf24";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(isPvpPrep ? "DEK KAMU" : "DEK KOMANDAN", 79, 78);

    drawHumanCommander(
      79,
      160,
      state.cmd,
      state.cmd.name,
      `${state.studentName}`,
      Math.sin(animTick) * 2,
      0,
      false,
      isPvpPrep ? "#38bdf8" : "",
      isPvpPrep ? "KAMU" : "",
    );

    if (state.gameMode === "COOP" && state.partner.connected) {
      drawHumanCommander(
        79,
        304,
        state.partner.cmd,
        state.partner.cmd.name,
        `${state.partner.name} (${state.partner.ready ? "SIAP" : "Atur"})`,
        Math.sin(animTick + 1) * 2,
        0,
      );
    }

    // FORMASI PET SIAP TEMPUR DI TENGAH-KIRI
    const { disconnected, jammed } = getSlotStatusMap(state.lineup);
    for (let i = 0; i < 5; i++) {
      const pet = state.lineup[i];
      const pos = getAllyBattlePos(i);
      if (pet) {
        const badge = disconnected[i]
          ? "⛔ TERPUTUS"
          : jammed[i]
            ? "⚠ MACET"
            : "";
        const petRarColor = getRarityColor(pet.rarity);
        drawUnitSprite(
          pos.x,
          pos.y,
          pet.sprite,
          pet.color,
          `${pet.name}`,
          `Slot #${i + 1} • Aksi #${pet.execOrder || i + 1} • CS:${pet.cs}`,
          false,
          Math.sin(animTick + i) * 3,
          pet.hp,
          pet.maxHp,
          pet.shield,
          false,
          0,
          false,
          badge,
          0,
          pet.color,
          0,
          petRarColor,
        );
      } else {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`#${i + 1}`, pos.x, pos.y + 4);
      }
    }

    // TARGET MUSUH / LAWAN PVP DI SISI KANAN (Dengan Outline Merah untuk Lawan!)
    if (state.gameMode === "PVP") {
      ctx.fillStyle = "rgba(24, 14, 30, 0.78)";
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2;
      drawRoundedRect(690, 108, 380, 198, 12);
      ctx.fill();
      ctx.stroke();

      drawHumanCommander(
        995,
        205,
        state.partner.cmd,
        state.partner.cmd.name,
        state.partner.name,
        Math.sin(animTick + 1) * 2,
        0,
        true,
        "#ef4444",
        "LAWAN",
      );

      ctx.fillStyle = "#fca5a5";
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`LAWAN DUEL 1V1`, 712, 140);
      ctx.fillStyle = state.partner.ready ? "#22c55e" : "#f59e0b";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(
        state.partner.ready ? "✅ Lawan SIAP DUEL!" : "⏳ Merakit formasi...",
        712,
        182,
      );
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillText(
        `Skor (9 Ronde): Kamu ${state.pvpMyWins} — ${state.pvpPartnerWins} Lawan`,
        712,
        214,
      );
    } else {
      ctx.fillStyle = "rgba(24, 14, 30, 0.55)";
      ctx.strokeStyle = "rgba(239, 68, 68, 0.5)";
      ctx.lineWidth = 1.5;
      drawRoundedRect(640, 56, 440, 344, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fca5a5";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("MUSUH TAHAP INI:", 860, 76);

      state.enemies.forEach((en, idx) => {
        const pos = getEnemyBattlePos(idx);
        drawUnitSprite(
          pos.x,
          pos.y,
          en.sprite,
          en.color,
          en.name,
          `HP:${en.hp} | SRG:${en.atk}`,
          true,
          Math.sin(animTick * 1.1 + en.animOffset) * 3.5,
          en.hp,
          en.maxHp,
          en.shield,
          false,
          0,
        );
      });
    }
  } else if (state.gameMode === "PVP") {
    // BATTLE ARENA: PVP 1v1
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(550, 45);
    ctx.lineTo(550, 405);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(10, 16, 30, 0.88)";
    ctx.fillRect(0, 0, canvas.width, 40);
    ctx.fillStyle = "#f59e0b";
    ctx.font = "bold 13.5px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(state.battleBanner || "DUEL 1V1 BERLANGSUNG", 550, 25);

    const amHost = state.coopRole === "HOST";
    const leftCmd = amHost ? state.cmd : state.partner.cmd;
    const rightCmd = amHost ? state.partner.cmd : state.cmd;

    drawHumanCommander(
      72,
      195,
      leftCmd,
      leftCmd.name,
      amHost ? state.studentName : state.partner.name,
      Math.sin(animTick) * 2,
      state.cmdAssistFlash,
      false,
      amHost ? "#38bdf8" : "#ef4444",
      amHost ? "KAMU" : "LAWAN",
    );
    drawHumanCommander(
      1028,
      195,
      rightCmd,
      rightCmd.name,
      !amHost ? state.studentName : state.partner.name,
      Math.sin(animTick + 1) * 2,
      state.partnerAssistFlash,
      true,
      amHost ? "#ef4444" : "#38bdf8",
      amHost ? "LAWAN" : "KAMU",
    );

    const leftTeam = state._pvpRenderLeft || [];
    const rightTeam = state._pvpRenderRight || [];

    for (let i = 0; i < 5; i++) {
      const lu = leftTeam[i];
      if (lu && lu.hp > 0) {
        if (lu.hitFlash > 0) lu.hitFlash--;
        if (lu.castGlow > 0) lu.castGlow--;
        if (lu.guardGlow > 0) lu.guardGlow--;
        lu.drawLunge = (lu.drawLunge || 0) + ((lu.lunge || 0) - (lu.drawLunge || 0)) * 0.28;
        lu.drawLungeY = (lu.drawLungeY || 0) + ((lu.lungeY || 0) - (lu.drawLungeY || 0)) * 0.28;
        const pos = getPvpLeftPos(i);
        drawUnitSprite(
          pos.x + lu.drawLunge,
          pos.y + lu.drawLungeY,
          lu.sprite,
          lu.color,
          `${lu.name}`,
          `Aksi #${lu.execOrder || i + 1} • CS:${lu.cs} | SRG:${lu.atk}`,
          !amHost,
          Math.sin(animTick + i) * 3,
          lu.hp,
          lu.maxHp,
          lu.shield,
          amHost ? state.activeStepIdx === i : state.activeEnemyStepIdx === i,
          lu.hitFlash,
          false,
          lu.isDisconnected ? "⛔ TERPUTUS" : lu.isJammed ? "⚠ MACET" : "",
          lu.castGlow || 0,
          lu.castColor || lu.color,
          lu.guardGlow || 0,
          getRarityColor(lu.rarity),
        );
      }

      const ru = rightTeam[i];
      if (ru && ru.hp > 0) {
        if (ru.hitFlash > 0) ru.hitFlash--;
        if (ru.castGlow > 0) ru.castGlow--;
        if (ru.guardGlow > 0) ru.guardGlow--;
        ru.drawLunge = (ru.drawLunge || 0) + ((ru.lunge || 0) - (ru.drawLunge || 0)) * 0.28;
        ru.drawLungeY = (ru.drawLungeY || 0) + ((ru.lungeY || 0) - (ru.drawLungeY || 0)) * 0.28;
        const pos = getPvpRightPos(i);
        drawUnitSprite(
          pos.x + ru.drawLunge,
          pos.y + ru.drawLungeY,
          ru.sprite,
          ru.color,
          `${ru.name}`,
          `Aksi #${ru.execOrder || i + 1} • CS:${ru.cs} | SRG:${ru.atk}`,
          amHost,
          Math.sin(animTick + i + 1) * 3,
          ru.hp,
          ru.maxHp,
          ru.shield,
          !amHost ? state.activeStepIdx === i : state.activeEnemyStepIdx === i,
          ru.hitFlash,
          true,
          ru.isDisconnected ? "⛔ TERPUTUS" : ru.isJammed ? "⚠ MACET" : "",
          ru.castGlow || 0,
          ru.castColor || ru.color,
          ru.guardGlow || 0,
          getRarityColor(ru.rarity),
        );
      }
    }
  } else {
    // BATTLE ARENA: PVE (VS AI / CO-OP)
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(565, 45);
    ctx.lineTo(565, 405);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(10, 16, 30, 0.88)";
    ctx.fillRect(0, 0, canvas.width, 40);
    ctx.fillStyle = "#f59e0b";
    ctx.font = "bold 13.5px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(state.battleBanner || "PERTARUNGAN BERLANGSUNG", 550, 25);

    ctx.fillStyle = "rgba(15, 23, 42, 0.68)";
    ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
    ctx.lineWidth = 1.5;
    drawRoundedRect(18, 60, 122, state.gameMode === "COOP" ? 320 : 175, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("DEK KOMANDAN", 79, 78);

    drawHumanCommander(
      79,
      146,
      state.cmd,
      state.cmd.name,
      "Memantau",
      Math.sin(animTick) * 2,
      state.cmdAssistFlash,
    );

    if (state.gameMode === "COOP" && state.partner.connected) {
      drawHumanCommander(
        79,
        296,
        state.partner.cmd,
        state.partner.cmd.name,
        state.partner.name,
        Math.sin(animTick + 1) * 2,
        state.partnerAssistFlash,
      );
    }

    for (let i = 0; i < 5; i++) {
      const u = state.lineup[i];
      if (!u || u.hp <= 0) continue;
      if (u.hitFlash > 0) u.hitFlash--;
      if (u.castGlow > 0) u.castGlow--;
      if (u.guardGlow > 0) u.guardGlow--;
      u.drawLunge = (u.drawLunge || 0) + ((u.lunge || 0) - (u.drawLunge || 0)) * 0.28;
      u.drawLungeY = (u.drawLungeY || 0) + ((u.lungeY || 0) - (u.drawLungeY || 0)) * 0.28;
      const pos = getAllyBattlePos(i);
      const bob = Math.sin(animTick + i) * 3.5;
      drawUnitSprite(
        pos.x + u.drawLunge,
        pos.y + u.drawLungeY,
        u.sprite,
        u.color,
        `${u.name}`,
        `Aksi #${u.execOrder || i + 1} • CS:${u.cs} | SRG:${u.atk}`,
        false,
        bob,
        u.hp,
        u.maxHp,
        u.shield,
        state.activeStepIdx === i,
        u.hitFlash,
        false,
        u.isDisconnected ? "⛔ TERPUTUS" : u.isJammed ? "⚠ MACET" : "",
        u.castGlow || 0,
        u.castColor || u.color,
        u.guardGlow || 0,
        getRarityColor(u.rarity),
      );
    }

    for (let i = 0; i < state.enemies.length; i++) {
      const en = state.enemies[i];
      if (en.hp <= 0) continue;
      if (en.hitFlash > 0) en.hitFlash--;
      en.drawLunge = (en.drawLunge || 0) + ((en.lunge || 0) - (en.drawLunge || 0)) * 0.28;
      const pos = getEnemyBattlePos(i);
      const bob = Math.sin(animTick * 1.2 + en.animOffset) * 4.5;
      drawUnitSprite(
        pos.x + en.drawLunge,
        pos.y,
        en.sprite,
        en.color,
        en.name,
        `HP:${en.hp} | SRG:${en.atk}`,
        true,
        bob,
        en.hp,
        en.maxHp,
        en.shield,
        false,
        en.hitFlash,
      );
    }
  }

  // VFX Shield Waves (Gelombang Silver di bawah kaki target saat ngeshield)
  state.shieldWaves = state.shieldWaves.filter((w) => w.life > 0);
  for (const w of state.shieldWaves) {
    const progress = 1 - w.life / w.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, w.life / w.maxLife);
    ctx.fillStyle = "rgba(226, 232, 240, 0.25)";
    ctx.beginPath();
    ctx.ellipse(w.x, w.y + 26, 28 + progress * 18, 10 + progress * 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = w.color || "#e2e8f0";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(w.x, w.y + 26, 24 + progress * 24, 9 + progress * 8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    w.life--;
  }

  // VFX Aura Rings (Lingkaran cahaya saat Pendukung / Pemicu menyalurkan buff & rantai)
  state.auraRings = (state.auraRings || []).filter((r) => r.life > 0);
  for (const r of state.auraRings) {
    const progress = 1 - r.life / r.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, (r.life / r.maxLife) * 0.85);
    ctx.strokeStyle = r.color || "#34d399";
    ctx.lineWidth = 3 * (1 - progress * 0.5);
    ctx.beginPath();
    ctx.arc(r.x, r.y - 4, 18 + progress * 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    r.life--;
  }

  // VFX Beams
  state.vfx = state.vfx.filter((v) => v.life > 0);
  for (const v of state.vfx) {
    ctx.strokeStyle = v.color;
    ctx.lineWidth = v.life * 0.45;
    ctx.beginPath();
    ctx.moveTo(v.x1, v.y1);
    ctx.lineTo(v.x2, v.y2);
    ctx.stroke();
    v.life--;
  }

  // Floating Numbers
  state.floatTexts = state.floatTexts.filter((f) => f.life > 0);
  for (const f of state.floatTexts) {
    ctx.fillStyle = f.color;
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(f.text, f.x, f.y);
    f.y -= 0.9;
    f.life--;
  }

  ctx.restore();
  requestAnimationFrame(renderLoop);
}

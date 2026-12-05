// =========================================================
// PET SHOP (STAGE RARITY RATES, TRACK PETS & RECIPES),
// MULTI-TIER LAB SINTESIS & CONTIGUOUS SEQ + BUBBLE STRIP
// =========================================================

// Mengembalikan status tiap slot:
// - disconnected: ada slot kosong sebelumnya sehingga rantai Sequential terputus!
// - jammed: melanggar urutan Bubble Sort (CS kiri > CS kanan)
function getSlotStatusMap(lineup) {
  const disconnected = [false, false, false, false, false];
  const jammed = [false, false, false, false, false];

  const firstGap = lineup.findIndex((u) => u === null);
  if (firstGap !== -1) {
    for (let i = firstGap + 1; i < lineup.length; i++) {
      if (lineup[i]) disconnected[i] = true;
    }
  }

  const connectedIndices = [];
  for (let i = 0; i < lineup.length; i++) {
    if (lineup[i] && !disconnected[i]) connectedIndices.push(i);
  }

  for (let k = 0; k < connectedIndices.length - 1; k++) {
    const l = connectedIndices[k];
    const r = connectedIndices[k + 1];
    if (lineup[l].cs > lineup[r].cs) {
      jammed[l] = true;
      jammed[r] = true;
    }
  }

  return { disconnected, jammed };
}

function getDesyncSlotMap(lineup) {
  const { disconnected, jammed } = getSlotStatusMap(lineup);
  return lineup.map((_, i) => disconnected[i] || jammed[i]);
}

function pickWeightedShopPet(stageIdx) {
  const w = getStageRarityWeights(stageIdx);
  const r = Math.random();
  const legChance = w.LEGENDARY || 0;
  let rarity = "BASIC";
  if (r < legChance) rarity = "LEGENDARY";
  else if (r < legChance + w.EPIC) rarity = "EPIC";
  else if (r < legChance + w.EPIC + w.RARE) rarity = "RARE";

  let pool = PET_CATALOG.filter(
    (p) => p.rarity === rarity && p.id !== "APEX_AETHELION",
  );
  if (pool.length === 0) pool = PET_CATALOG.filter((p) => p.rarity === "BASIC");
  return pool[Math.floor(Math.random() * pool.length)];
}

function rerollShop(free = false) {
  if (!free) {
    if (state.arenaPhase === "BATTLE" || state.myReady) {
      notifyToast("Tidak bisa mengacak toko saat Siap atau Bertarung!", "warn");
      return;
    }
    if (state.coins < 1) {
      notifyToast("Koin tidak cukup untuk mengacak toko!", "err");
      return;
    }
    SFX.click();
    state.coins--;
    broadcastSharedBoard();
  }
  state.shop = [];
  for (let i = 0; i < 4; i++) {
    state.shop.push({ ...pickWeightedShopPet(state.stageIdx) });
  }
  updateArenaHud();
  renderShop();
}

function toggleTrackPet(petId) {
  SFX.click();
  const idx = state.trackedPetIds.indexOf(petId);
  if (idx === -1) {
    state.trackedPetIds.push(petId);
    const tpl = PET_CATALOG.find((p) => p.id === petId);
    notifyToast(`Melacak Pet: ${tpl ? tpl.name : petId}`, "info");
  } else {
    state.trackedPetIds.splice(idx, 1);
  }
  renderShop();
}

// Kembalikan seluruh ID Pet (langsung maupun sub-bahan rekursif) untuk suatu resep
function getRecursiveIngredientIds(recipeId, visited = new Set()) {
  const result = { direct: new Set(), sub: new Set(), subRecipes: new Set() };
  if (visited.has(recipeId)) return result;
  visited.add(recipeId);

  const rec = RECIPES.find((r) => r.id === recipeId);
  if (!rec) return result;

  rec.ingredients.forEach((ingId) => {
    result.direct.add(ingId);
    const subRec = RECIPES.find((r) => r.id === ingId);
    if (subRec) {
      result.subRecipes.add(ingId);
      const nested = getRecursiveIngredientIds(ingId, visited);
      nested.direct.forEach((x) => result.sub.add(x));
      nested.sub.forEach((x) => result.sub.add(x));
      nested.subRecipes.forEach((x) => result.subRecipes.add(x));
    }
  });
  return result;
}

function getOwnedPetCount(petId) {
  return state.lineup.filter((u) => u && u.rawId === petId).length;
}

function renderShop() {
  const coinBadge = document.getElementById("shopCoinDisplay");
  if (coinBadge) coinBadge.innerText = state.coins;

  const w = getStageRarityWeights(state.stageIdx);
  const rateEl = document.getElementById("shopRarityInfo");
  if (rateEl) {
    rateEl.innerText = `Peluang Tahap ${state.stageIdx + 1}: Dasar ${Math.round(w.BASIC * 100)}% • Langka ${Math.round(w.RARE * 100)}% • Epik ${Math.round(w.EPIC * 100)}% • Legendaris ${Math.round((w.LEGENDARY || 0) * 100)}%`;
  }

  const trackerBox = document.getElementById("petTrackerBar");
  if (trackerBox) {
    const shopPets = PET_CATALOG.filter((p) => p.id !== "APEX_AETHELION");
    trackerBox.innerHTML = shopPets
      .map((p) => {
        const active = state.trackedPetIds.includes(p.id);
        const rar = RARITY_CONFIG[p.rarity] || RARITY_CONFIG.BASIC;
        return `<button type="button" class="btn btn-sm ${active ? "btn-gold" : "btn-outline"}" style="padding:3px 8px; font-size:0.7rem; border-color:${active ? "var(--gold)" : rar.color};" onclick="toggleTrackPet('${p.id}')">${active ? "🎯" : "○"} ${p.name} <span style="opacity:0.75;">(${rar.label[0]})</span></button>`;
      })
      .join("");
  }

  const trackedRec = RECIPES.find((r) => r.id === state.trackedRecipeId);
  const recTree = trackedRec
    ? getRecursiveIngredientIds(trackedRec.id)
    : { direct: new Set(), sub: new Set() };
  const trackedPet = trackedRec
    ? PET_CATALOG.find((p) => p.id === trackedRec.id)
    : null;

  document.getElementById("shopGrid").innerHTML = state.shop
    .map((item, idx) => {
      if (!item) {
        return `<div class="shop-item" style="opacity:0.35; align-items:center; justify-content:center;">TERBELI</div>`;
      }
      const isDirectIng = recTree.direct.has(item.id);
      const isSubIng = !isDirectIng && recTree.sub.has(item.id);
      const isTrackedTarget = state.trackedRecipeId === item.id;
      const isManualTracked = state.trackedPetIds.includes(item.id);
      const isTracked = isTrackedTarget || isDirectIng || isSubIng || isManualTracked;
      const rar = RARITY_CONFIG[item.rarity] || RARITY_CONFIG.BASIC;
      const rarCls = `rarity-${(item.rarity || "BASIC").toLowerCase()}`;
      const ownedCount = getOwnedPetCount(item.id);

      let trackLabel = "";
      if (isManualTracked) trackLabel = "🎯 Pet Dilacak";
      else if (isTrackedTarget) trackLabel = "🎯 Target Sintesis Dilacak!";
      else if (isDirectIng && trackedPet) {
        trackLabel = `🎯 Bahan: ${trackedPet.name}`;
      } else if (isSubIng && trackedPet) {
        trackLabel = `🔗 Sub-bahan: ${trackedPet.name}`;
      }

      return `
        <div class="shop-item ${rarCls} ${isTracked ? "tracked is-tracked" : ""}">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <div style="display:flex; align-items:center; gap:8px;">
                <img src="${item.sprite}" alt="${item.name}" class="pet-thumb" />
                <div>
                  <strong style="color:${item.color}; display:block; font-size:0.88rem;">${item.name}</strong>
                  <span style="font-size:0.66rem; font-weight:800; color:${rar.color};">${rar.label} • CS ${rar.csMin}-${rar.csMax}</span>
                </div>
              </div>
              <span style="color:var(--gold); font-weight:800;">💰 ${item.cost}</span>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-top:6px;">
              <span class="owned-pill ${ownedCount > 0 ? "has" : ""}">Dimiliki: ${ownedCount}</span>
              ${trackLabel ? `<span style="font-size:0.69rem; color:var(--gold); font-weight:800;">${trackLabel}</span>` : ""}
            </div>
            <div style="font-size:0.73rem; color:var(--muted); margin-top:4px;">HP:${item.hp} | SRG:${item.atk} | ${item.role}</div>
            <p style="font-size:0.74rem; margin-top:4px; line-height:1.35;">${item.desc}</p>
          </div>
          <div style="display:flex; gap:6px; margin-top:8px;">
            <button class="btn btn-sm" style="flex:1;" onclick="buyRawUnit(${idx})">Rekrut</button>
            <button class="btn btn-sm ${isManualTracked ? "btn-gold" : "btn-outline"}" title="Lacak Pet ini" onclick="toggleTrackPet('${item.id}')">🎯</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function buyRawUnit(idx) {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa membeli Pet saat Siap atau Bertarung!", "warn");
    return;
  }
  const item = state.shop[idx];
  if (!item) return;
  if (state.coins < item.cost) {
    notifyToast("Koin tidak cukup!", "err");
    return;
  }
  const emptyIdx = state.lineup.findIndex((s) => s === null);
  if (emptyIdx === -1) {
    notifyToast("Slot Pet penuh (5/5)! Sintesis atau lepas Pet dulu.", "warn");
    return;
  }

  SFX.buy();
  state.coins -= item.cost;
  state.lineup[emptyIdx] = createPetInstance(item, null);
  state.shop[idx] = null;
  updateArenaHud();
  renderShop();
  renderSeqStrip();
  broadcastSharedBoard();
  const buyRar = (RARITY_CONFIG[item.rarity] || RARITY_CONFIG.BASIC).label;
  notifyToast(`${item.name} (${buyRar}) direkrut ke slot #${emptyIdx + 1}!`, "ok");
}

function sellUnit(slotIdx) {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa melepas Pet saat Siap atau Bertarung!", "warn");
    return;
  }
  const u = state.lineup[slotIdx];
  if (!u) return;
  SFX.click();
  const refund =
    u.rarity === "LEGENDARY" ? 7 : u.rarity === "EPIC" ? 4 : u.rarity === "RARE" ? 2 : 1;
  state.coins += refund;
  state.lineup[slotIdx] = null;
  updateArenaHud();
  renderSeqStrip();
  broadcastSharedBoard();
  notifyToast(`${u.name} dilepas (+${refund} 💰)`, "info");
}

function renderRecipeCard(
  rec,
  ownedIds,
  showRecBadge,
  trackedSubRecipes = new Set(),
  trackedName = "",
  isSubPathForMyCmd = false,
) {
  const resultPet = PET_CATALOG.find((p) => p.id === rec.id);
  if (!resultPet) return "";

  const tempOwned = [...ownedIds];
  const ingStatus = rec.ingredients.map((reqId) => {
    const foundIdx = tempOwned.indexOf(reqId);
    if (foundIdx !== -1) {
      tempOwned.splice(foundIdx, 1);
      return { id: reqId, has: true };
    }
    return { id: reqId, has: false };
  });
  const canCraft = ingStatus.every((x) => x.has);
  const isTracked = state.trackedRecipeId === rec.id;
  const isSubForTracked = !isTracked && trackedSubRecipes.has(rec.id);
  const isMySignature = rec.recommendedFor === state.cmd.id;
  const isPartnerSignature =
    state.gameMode === "COOP" &&
    state.partner.connected &&
    rec.recommendedFor === state.partner.cmd.id;
  const ownerCmd =
    isMySignature
      ? state.cmd
      : isPartnerSignature
        ? state.partner.cmd
        : null;
  const rar = RARITY_CONFIG[rec.rarity] || RARITY_CONFIG.RARE;

  const rarCls = `rarity-${(rec.rarity || "RARE").toLowerCase()}`;
  const cardClasses = ["recipe-card", rarCls];
  if (rec.rarity === "LEGENDARY") cardClasses.push("legendary");
  else if (isSubForTracked || (showRecBadge && (isMySignature || isPartnerSignature || isSubPathForMyCmd))) {
    cardClasses.push("recommended");
  }
  if (isTracked) cardClasses.push("is-tracked");
  else if (isSubForTracked) cardClasses.push("is-tracked-sub");

  return `
    <div class="${cardClasses.join(" ")}">
      <div class="recipe-card-top">
        <div class="recipe-card-info">
          <img src="${resultPet.sprite}" alt="${resultPet.name}" class="pet-thumb" />
          <div style="min-width:0;">
            <strong style="font-size:0.95rem; color:${resultPet.color};">${resultPet.name}</strong>
            <span style="font-size:0.68rem; font-weight:800; color:${rar.color}; background:#090e1a; padding:2px 7px; border-radius:5px; margin-left:4px; display:inline-block;">${rar.label} • ${resultPet.role} (CS ${rar.csMin}-${rar.csMax})</span>
            ${
              showRecBadge && ownerCmd
                ? `<span style="font-size:0.68rem; background:rgba(56,189,248,0.16); border:1px solid ${ownerCmd.color}; color:${ownerCmd.color}; padding:2px 7px; border-radius:5px; margin-left:4px; display:inline-block;">★ Rekomendasi ${ownerCmd.name}</span>`
                : showRecBadge && isSubPathForMyCmd
                  ? `<span style="font-size:0.68rem; background:rgba(245,158,11,0.14); border:1px solid var(--gold); color:var(--gold); padding:2px 7px; border-radius:5px; margin-left:4px; display:inline-block;">🔗 Bahan Rantai ${state.cmd.name}</span>`
                  : ""
            }
            ${
              isTracked
                ? `<span style="font-size:0.68rem; background:rgba(250,204,21,0.2); border:1px solid #fde047; color:#fde047; padding:2px 7px; border-radius:5px; margin-left:4px; display:inline-block;">🎯 Sedang Dilacak</span>`
                : ""
            }
            ${
              isSubForTracked
                ? `<span style="font-size:0.68rem; background:rgba(245,158,11,0.16); border:1px solid var(--gold); color:var(--gold); padding:2px 7px; border-radius:5px; margin-left:4px; display:inline-block;">🔗 Bahan untuk ${trackedName}</span>`
                : ""
            }
          </div>
        </div>
        <div class="recipe-card-actions">
          <button class="btn btn-sm ${isTracked ? "btn-gold" : "btn-outline"}" onclick="trackRecipe('${rec.id}')">
            ${isTracked ? "🎯 Dilacak" : "Lacak"}
          </button>
          <button class="btn btn-green btn-sm" ${canCraft ? "" : "disabled"} onclick="craftRecipe('${rec.id}')">
            🧬 Sintesis
          </button>
        </div>
      </div>
      <p style="font-size:0.78rem; color:var(--text); margin-top:6px;">${resultPet.desc}</p>
      <div style="margin-top:6px; font-size:0.76rem; color:var(--muted);">
        <strong>Bahan:</strong>
        ${ingStatus
          .map((st) => {
            const rawObj = PET_CATALOG.find((r) => r.id === st.id);
            const rawRar = rawObj ? (RARITY_CONFIG[rawObj.rarity] || RARITY_CONFIG.BASIC).label : "";
            return `<span class="ing-chip ${st.has ? "owned" : ""}">${st.has ? "✔" : "○"} ${rawObj ? rawObj.name : st.id} (${rawRar})</span>`;
          })
          .join(" + ")}
      </div>
    </div>
  `;
}

function renderRecipes() {
  const ownedIds = state.lineup.filter((u) => u).map((u) => u.rawId);
  const trackedTree = state.trackedRecipeId
    ? getRecursiveIngredientIds(state.trackedRecipeId)
    : { subRecipes: new Set() };
  const trackedPetObj = PET_CATALOG.find((p) => p.id === state.trackedRecipeId);
  const trackedName = trackedPetObj ? trackedPetObj.name : "";

  // Kumpulkan juga sub-resep dari resep rekomendasi Komandanmu (dan rekan jika Ko-op)
  const mySignature = RECIPES.filter(
    (r) =>
      r.recommendedFor === state.cmd.id ||
      (state.gameMode === "COOP" &&
        state.partner.connected &&
        r.recommendedFor === state.partner.cmd.id),
  );
  const mySubRecipeIds = new Set();
  mySignature.forEach((sig) => {
    getRecursiveIngredientIds(sig.id).subRecipes.forEach((id) => mySubRecipeIds.add(id));
  });

  const isCmdRecommendedGroup = (r) =>
    r.recommendedFor === state.cmd.id ||
    (state.gameMode === "COOP" &&
      state.partner.connected &&
      r.recommendedFor === state.partner.cmd.id) ||
    mySubRecipeIds.has(r.id);

  const recommendedGroup = RECIPES.filter(isCmdRecommendedGroup);
  const globalRecipes = RECIPES.filter(
    (r) => r.recommendedFor === null && !mySubRecipeIds.has(r.id),
  );
  const otherSignatures = RECIPES.filter(
    (r) => r.recommendedFor !== null && !isCmdRecommendedGroup(r),
  );

  let html = "";
  html += `<div class="recipe-section-title">★ Rekomendasi Untuk Komandanmu (${state.cmd.name}) &amp; Jalur Bahannya</div>`;
  html += recommendedGroup
    .map((r) =>
      renderRecipeCard(
        r,
        ownedIds,
        true,
        trackedTree.subRecipes,
        trackedName,
        mySubRecipeIds.has(r.id) && r.recommendedFor !== state.cmd.id,
      ),
    )
    .join("");

  html += `<div class="recipe-section-title" style="color:var(--gold);">🌐 Resep Umum &amp; Utama (Bebas Untuk Semua Komandan)</div>`;
  html += globalRecipes
    .map((r) => renderRecipeCard(r, ownedIds, false, trackedTree.subRecipes, trackedName))
    .join("");

  html += `<div class="recipe-section-title" style="color:var(--muted);">🧪 Resep Tambahan Lainnya</div>`;
  html += otherSignatures
    .map((r) => renderRecipeCard(r, ownedIds, false, trackedTree.subRecipes, trackedName))
    .join("");

  document.getElementById("recipeListBox").innerHTML = html;
}

function trackRecipe(recId) {
  SFX.click();
  state.trackedRecipeId = state.trackedRecipeId === recId ? null : recId;
  renderRecipes();
  renderShop();
}

function craftRecipe(recId) {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa sintesis saat Siap atau sedang Gelut!", "warn");
    return;
  }
  const rec = RECIPES.find((r) => r.id === recId);
  const resultPet = PET_CATALOG.find((p) => p.id === recId);
  if (!rec || !resultPet) return;

  const consumedIndices = [];
  for (const reqId of rec.ingredients) {
    const idx = state.lineup.findIndex(
      (u, i) => u && u.rawId === reqId && !consumedIndices.includes(i),
    );
    if (idx === -1) {
      notifyToast("Pet bahan di tim belum lengkap!", "warn");
      return;
    }
    consumedIndices.push(idx);
  }
  const targetSlot = rec.id === "APEX_AETHELION" ? 0 : consumedIndices[0];
  consumedIndices.forEach((i) => {
    state.lineup[i] = null;
  });

  SFX.craft();
  state.lineup[targetSlot] = createPetInstance(resultPet, null);
  renderSeqStrip();
  renderRecipes();
  const craftRar = (RARITY_CONFIG[resultPet.rarity] || RARITY_CONFIG.BASIC).label;
  spawnFloatText(450, 190, `EVOLUSI ${craftRar}: ${resultPet.name}!`, "#f59e0b");
  broadcastSharedBoard();
  notifyToast(`Sintesis berhasil: ${resultPet.name} (${craftRar})!`, "ok");
}

function swapSlots(leftIdx) {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa menukar posisi saat Siap atau Bertarung!", "warn");
    return;
  }
  const rightIdx = leftIdx + 1;
  const a = state.lineup[leftIdx];
  const b = state.lineup[rightIdx];
  if (!a && !b) return;

  SFX.swap();
  state.totalSwaps++;
  // Optimal swap: mendorong Pet mengisi gap kosong ke kiri, ATAU menukar CS Kiri > CS Kanan
  if ((a === null && b !== null) || (a && b && a.cs > b.cs)) {
    state.optimalSwaps++;
  }
  state.lineup[leftIdx] = b;
  state.lineup[rightIdx] = a;
  updateArenaHud();
  renderSeqStrip();
  broadcastSharedBoard();
}

function checkBubbleSorted() {
  const { disconnected, jammed } = getSlotStatusMap(state.lineup);
  if (disconnected.some(Boolean) || jammed.some(Boolean)) return false;

  const active = state.lineup.filter((u) => u !== null);
  if (active.length === 1 && active[0].rawId === "APEX_AETHELION") return true;
  if (active.length < 2) return false;
  for (let i = 0; i < active.length - 1; i++) {
    if (active[i].cs > active[i + 1].cs) return false;
  }
  return true;
}

function renderArenaButtonsState() {
  const locked = state.arenaPhase === "BATTLE" || state.myReady;
  const btnShop = document.getElementById("btnShop");
  const btnRecipe = document.getElementById("btnRecipe");
  if (btnShop) btnShop.disabled = locked;
  if (btnRecipe) btnRecipe.disabled = locked;
}

function renderSeqStrip() {
  const strip = document.getElementById("seqStrip");
  const locked = state.arenaPhase === "BATTLE" || state.myReady;
  const { disconnected, jammed } = getSlotStatusMap(state.lineup);
  let html = "";

  for (let i = 0; i < 5; i++) {
    const u = state.lineup[i];
    if (u) {
      const rar = RARITY_CONFIG[u.rarity] || RARITY_CONFIG.BASIC;
      let cls = "";
      if (u.rarity === "LEGENDARY") cls = "legend-slot";
      else if (u.rarity === "EPIC") cls = "epic-slot";
      else if (u.rarity === "RARE") cls = "sig-slot";

      const isDisc = disconnected[i];
      const isJam = jammed[i];
      const refund =
        u.rarity === "LEGENDARY" ? 7 : u.rarity === "EPIC" ? 4 : u.rarity === "RARE" ? 2 : 1;

      html += `
        <div class="seq-slot ${cls}" style="${isDisc || isJam ? "border-color:var(--red);" : ""}">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="order-tag">#${i + 1}</span>
            <span style="font-size:0.63rem; font-weight:800; color:${rar.color};">${rar.label}</span>
            <span class="cs-tag">CS: ${u.cs}</span>
          </div>
          <div style="display:flex; align-items:center; gap:7px; margin-top:6px;">
            <img src="${u.sprite}" alt="${u.name}" class="pet-slot-img" />
            <div>
              <div style="font-weight:800; font-size:0.79rem; color:${u.color};">${u.name}</div>
              <div style="font-size:0.69rem; color:var(--muted);">HP:${u.hp} • SRG:${u.atk}</div>
            </div>
          </div>
          <p style="font-size:0.67rem; color:#cbd5e1; margin-top:4px; line-height:1.3; min-height:26px;">${u.desc}</p>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
            <button class="btn btn-outline" ${locked ? "disabled" : ""} style="padding:2px 6px; font-size:0.64rem;" onclick="sellUnit(${i})">Lepas (+${refund}💰)</button>
            ${
              isDisc
                ? `<span style="font-size:0.64rem; color:#fca5a5; font-weight:800;">⛔ TERPUTUS</span>`
                : isJam
                  ? `<span style="font-size:0.64rem; color:#fca5a5; font-weight:800;">⚠ MACET</span>`
                  : ""
            }
          </div>
        </div>
      `;
    } else {
      const hasPetAfter = state.lineup.slice(i + 1).some(Boolean);
      html += `
        <div class="seq-slot empty-slot" style="border-style:dashed; ${hasPetAfter ? "border-color:var(--red); opacity:0.85;" : "opacity:0.5;"}">
          <span class="order-tag">#${i + 1}</span>
          <div style="height:86px; display:flex; flex-direction:column; align-items:center; justify-content:center; font-size:0.72rem; color:${hasPetAfter ? "#fca5a5" : "var(--muted)"}; text-align:center;">
            ${hasPetAfter ? "⛔ Slot Kosong!<br/>Rantai Putus" : "Slot Pet Kosong"}
          </div>
        </div>
      `;
    }

    if (i < 4) {
      const leftU = state.lineup[i];
      const rightU = state.lineup[i + 1];
      let cmpHtml = `<span class="cmp-pill">➔</span>`;
      if (leftU && rightU && !disconnected[i] && !disconnected[i + 1]) {
        cmpHtml =
          leftU.cs > rightU.cs
            ? `<span class="cmp-pill cmp-bad">${leftU.cs} &gt; ${rightU.cs}</span>`
            : `<span class="cmp-pill cmp-ok">${leftU.cs} ≤ ${rightU.cs}</span>`;
      } else if (!leftU && rightU) {
        cmpHtml = `<span class="cmp-pill cmp-bad">PUTUS</span>`;
      }
      html += `
        <div class="swap-zone">
          ${cmpHtml}
          <button class="swap-btn" ${locked ? "disabled" : ""} onclick="swapSlots(${i})">⇄</button>
        </div>
      `;
    }
  }
  strip.innerHTML = html;

  const sorted = checkBubbleSorted();
  const anyDisc = disconnected.some(Boolean);
  const anyJam = jammed.some(Boolean);
  const banner = document.getElementById("hintStrip");
  const msg = document.getElementById("hintMessage");
  const od = document.getElementById("overdriveStatus");

  if (sorted) {
    banner.classList.add("sorted");
    msg.innerHTML = `✅ <strong>Barisan Rapat &amp; CS Terurut</strong> • Rantai <code>#1 ➔ #5</code> lancar (+8% Berantai)!`;
    od.style.color = "#22c55e";
    od.innerText = "🔥 OVERDRIVE AKTIF (+35% SRG & +40 Perisai)";
  } else {
    banner.classList.remove("sorted");
    if (anyDisc) {
      msg.innerHTML = `⛔ <strong>Barisan Terputus!</strong> Geser Pet dengan <code>⇄</code> agar rapat mulai dari <code>#1</code> tanpa slot kosong!`;
    } else if (anyJam) {
      msg.innerHTML = `⚠️ <strong>CS Belum Terurut!</strong> Pet bertanda <code>⚠ MACET</code> akan dilewati saat bertarung!`;
    } else {
      msg.innerHTML = `🫧 <strong>Bubble Sort:</strong> Rekrut min. 2 Pet berurutan &amp; urutkan <code>CS</code> Kecil ➔ Besar`;
    }
    od.style.color = "#f59e0b";
    od.innerText = "❄️ OVERDRIVE: TERKUNCI";
  }
  renderArenaButtonsState();
  updateArenaHud();
}

function updateArenaHud() {
  document.getElementById("hudCoins").innerText = state.coins;
  const pct =
    state.totalSwaps > 0
      ? Math.round((state.optimalSwaps / state.totalSwaps) * 100)
      : 100;
  document.getElementById("hudSwaps").innerText =
    `${pct}% (${state.optimalSwaps}/${state.totalSwaps})`;

  const livesEl = document.getElementById("hudLivesWrap");
  const livesVal = document.getElementById("hudLives");
  if (livesEl && livesVal) {
    if (state.gameMode === "SOLO" && AI_DIFFICULTIES[state.aiDifficulty].maxLives > 0) {
      livesEl.style.display = "inline";
      livesVal.innerText = `${state.livesLeft}/${AI_DIFFICULTIES[state.aiDifficulty].maxLives}`;
    } else {
      livesEl.style.display = "none";
    }
  }

  const coinBadge = document.getElementById("shopCoinDisplay");
  if (coinBadge) coinBadge.innerText = state.coins;
}

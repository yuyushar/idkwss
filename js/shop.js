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
  if (typeof broadcastTracking === "function") broadcastTracking();
}

// =========================================================
// CRAFTING TABLE INSPECTOR (HOVER DESKTOP + TAP HP)
// =========================================================
let craftPopoverPinned = false;

function buildCraftInspectorHtml(petId, pinned = false) {
  const pet = PET_CATALOG.find((p) => p.id === petId);
  if (!pet) return "";
  const rar = RARITY_CONFIG[pet.rarity] || RARITY_CONFIG.BASIC;
  const ownedIds = state.lineup.filter((u) => u).map((u) => u.rawId);

  const ownRecipe = RECIPES.find((r) => r.id === petId);
  const usedIn = RECIPES.filter((r) => r.ingredients.includes(petId));

  let materialsHtml = "";
  if (ownRecipe) {
    const tempOwned = [...ownedIds];
    const items = ownRecipe.ingredients
      .map((ingId) => {
        const idx = tempOwned.indexOf(ingId);
        const has = idx !== -1;
        if (has) tempOwned.splice(idx, 1);
        const ingPet = PET_CATALOG.find((p) => p.id === ingId);
        const ingRar = ingPet
          ? (RARITY_CONFIG[ingPet.rarity] || RARITY_CONFIG.BASIC).label
          : "";
        return `<span class="ing-chip ${has ? "owned" : ""}" style="margin:2px 3px 0 0; cursor:default;">${has ? "✔" : "○"} ${ingPet ? ingPet.name : ingId} (${ingRar})</span>`;
      })
      .join(" ");
    materialsHtml = `
      <div class="craft-popover-sec">
        <div style="font-size:0.7rem; font-weight:800; color:var(--accent);">🧬 Bahan untuk membuat ${pet.name}:</div>
        <div style="margin-top:3px;">${items}</div>
      </div>
    `;
  } else {
    materialsHtml = `
      <div class="craft-popover-sec" style="color:var(--muted); font-size:0.71rem;">
        🛒 <strong>Pet Dasar:</strong> Didapat langsung dari Toko Pet.
      </div>
    `;
  }

  let buildsIntoHtml = "";
  if (usedIn.length > 0) {
    const rows = usedIn
      .map((r) => {
        const target = PET_CATALOG.find((p) => p.id === r.id);
        if (!target) return "";
        const tRar = RARITY_CONFIG[target.rarity] || RARITY_CONFIG.RARE;
        const others = r.ingredients.filter((id) => id !== petId);
        let partnerStr = "";
        if (r.id === "APEX_AETHELION") {
          partnerStr = "+ 4 Pet Dasar lain";
        } else {
          partnerStr =
            "+ " +
            others
              .map((oid) => {
                const op = PET_CATALOG.find((p) => p.id === oid);
                return op ? op.name : oid;
              })
              .join(" + ");
        }
        return `
          <div class="craft-popover-row">
            <span style="color:${getRarityColor(target.rarity)}; font-weight:800;">➔ ${target.name}</span>
            <span style="color:${tRar.color}; font-size:0.66rem; font-weight:800; white-space:nowrap;">${partnerStr}</span>
          </div>
        `;
      })
      .join("");
    buildsIntoHtml = `
      <div class="craft-popover-sec">
        <div style="font-size:0.7rem; font-weight:800; color:var(--gold);">⚒️ Bisa Diolah Menjadi (${usedIn.length} Resep):</div>
        ${rows}
      </div>
    `;
  } else {
    buildsIntoHtml = `
      <div class="craft-popover-sec" style="color:var(--gold); font-size:0.71rem;">
        👑 <strong>Tingkat Puncak:</strong> Evolusi akhir paling kuat!
      </div>
    `;
  }

  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
      <div style="display:flex; align-items:center; gap:8px;">
        <img src="${pet.sprite}" alt="${pet.name}" style="width:30px; height:30px; object-fit:contain;" />
        <div>
          <strong style="color:${rar.color}; font-size:0.84rem; display:block;">${pet.name}</strong>
          <span style="font-size:0.66rem; font-weight:800; color:${rar.color};">${rar.label} • ${pet.role} • HP:${pet.hp} SRG:${pet.atk}</span>
        </div>
      </div>
      ${
        pinned
          ? `<button type="button" class="btn btn-red btn-sm" style="padding:2px 7px; font-size:0.7rem;" onclick="hideCraftPopover(true)">✕</button>`
          : ""
      }
    </div>
    ${materialsHtml}
    ${buildsIntoHtml}
  `;
}

function showCraftPopover(petId, evt, pinned = false) {
  const pop = document.getElementById("craftPopover");
  if (!pop) return;
  if (!pinned && craftPopoverPinned) return;

  craftPopoverPinned = pinned;
  pop.innerHTML = buildCraftInspectorHtml(petId, pinned);
  pop.classList.add("open");
  pop.classList.toggle("pinned", pinned);
  pop.setAttribute("aria-hidden", "false");

  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;

  if (pinned && vw <= 640) {
    pop.style.left = "50%";
    pop.style.top = "50%";
    pop.style.transform = "translate(-50%, -50%)";
    return;
  }

  pop.style.transform = "none";
  let x = 20;
  let y = 20;
  if (evt && typeof evt.clientX === "number" && typeof evt.clientY === "number") {
    x = evt.clientX + 14;
    y = evt.clientY + 14;
  } else if (evt && evt.currentTarget && typeof evt.currentTarget.getBoundingClientRect === "function") {
    const rect = evt.currentTarget.getBoundingClientRect();
    x = rect.left;
    y = rect.bottom + 8;
  }

  const popW = 304;
  const popH = 240;
  if (x + popW > vw - 10) x = Math.max(10, vw - popW - 10);
  if (y + popH > vh - 10) y = Math.max(10, vh - popH - 10);
  pop.style.left = x + "px";
  pop.style.top = y + "px";
}

function hideCraftPopover(force = false) {
  if (!force && craftPopoverPinned) return;
  craftPopoverPinned = false;
  const pop = document.getElementById("craftPopover");
  if (!pop) return;
  pop.classList.remove("open", "pinned");
  pop.setAttribute("aria-hidden", "true");
}

if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("click", (e) => {
    if (!craftPopoverPinned) return;
    const pop = document.getElementById("craftPopover");
    if (pop && pop.contains(e.target)) return;
    if (e.target && e.target.closest && e.target.closest(".craft-trigger")) return;
    hideCraftPopover(true);
  });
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
        return `<button type="button" class="btn btn-sm ${active ? "btn-gold" : "btn-slate"}" style="padding:3px 8px; font-size:0.7rem; border-color:${active ? "var(--gold)" : rar.color}; ${active ? "" : `color:${rar.color};`}" onmouseenter="showCraftPopover('${p.id}', event, false)" onmouseleave="hideCraftPopover(false)" onclick="toggleTrackPet('${p.id}')">${active ? "🎯" : "○"} ${p.name} <span style="opacity:0.75;">(${rar.label[0]})</span></button>`;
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
        return `<div class="shop-item bought-slot"><span>✅ TERBELI</span><small>Stok baru tiap tahap</small></div>`;
      }
      const isDirectIng = recTree.direct.has(item.id);
      const isSubIng = !isDirectIng && recTree.sub.has(item.id);
      const isTrackedTarget = state.trackedRecipeId === item.id;
      const isManualTracked = state.trackedPetIds.includes(item.id);
      const isTracked = isTrackedTarget || isDirectIng || isSubIng || isManualTracked;
      const rar = RARITY_CONFIG[item.rarity] || RARITY_CONFIG.BASIC;
      const [cMin, cMax] =
        typeof getPetCsRange === "function"
          ? getPetCsRange(item)
          : [rar.csMin, rar.csMax];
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
            <div class="craft-trigger" style="display:flex; justify-content:space-between; align-items:center; gap:6px;" onmouseenter="showCraftPopover('${item.id}', event, false)" onmouseleave="hideCraftPopover(false)">
              <div style="display:flex; align-items:center; gap:8px;">
                <img src="${item.sprite}" alt="${item.name}" class="pet-thumb" />
                <div>
                  <strong style="color:${rar.color}; display:block; font-size:0.88rem;">${item.name}</strong>
                  <span style="font-size:0.66rem; font-weight:800; color:${rar.color};">${rar.label} • CS ${cMin}-${cMax}</span>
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
            <button class="btn btn-blue btn-sm" style="flex:1;" onclick="buyRawUnit(${idx})">Rekrut</button>
            <button class="btn btn-teal btn-sm craft-trigger" title="Lihat pohon resep &amp; bahan" onclick="event.stopPropagation(); showCraftPopover('${item.id}', event, true)">ℹ️</button>
            <button class="btn btn-sm ${isManualTracked ? "btn-gold" : "btn-slate"}" title="Lacak Pet ini" onclick="toggleTrackPet('${item.id}')">🎯</button>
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
  normalizeExecOrders(state.lineup);
  syncBubbleCursor(true);
  updateArenaHud();
  renderShop();
  renderSeqStrip();
  broadcastSharedBoard();
  const buyRar = (RARITY_CONFIG[item.rarity] || RARITY_CONFIG.BASIC).label;
  notifyToast(`${item.name} (${buyRar}) direkrut ke Slot #${emptyIdx + 1}!`, "ok");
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
  normalizeExecOrders(state.lineup);
  syncBubbleCursor(true);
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
  const [cMin, cMax] =
    typeof getPetCsRange === "function"
      ? getPetCsRange(resultPet)
      : [rar.csMin, rar.csMax];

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
        <div class="recipe-card-info craft-trigger" onmouseenter="showCraftPopover('${rec.id}', event, false)" onmouseleave="hideCraftPopover(false)">
          <img src="${resultPet.sprite}" alt="${resultPet.name}" class="pet-thumb" />
          <div style="min-width:0;">
            <strong style="font-size:0.95rem; color:${rar.color};">${resultPet.name}</strong>
            <span style="font-size:0.68rem; font-weight:800; color:${rar.color}; background:#090e1a; padding:2px 7px; border-radius:5px; margin-left:4px; display:inline-block;">${rar.label} • ${resultPet.role} (CS ${cMin}-${cMax})</span>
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
          <button class="btn btn-teal btn-sm craft-trigger" title="Lihat pohon bahan &amp; evolusi" onclick="event.stopPropagation(); showCraftPopover('${rec.id}', event, true)">ℹ️</button>
          <button class="btn btn-sm ${isTracked ? "btn-gold" : "btn-indigo"}" onclick="trackRecipe('${rec.id}')">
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
            return `<span class="ing-chip craft-trigger ${st.has ? "owned" : ""}" onmouseenter="showCraftPopover('${st.id}', event, false)" onmouseleave="hideCraftPopover(false)" onclick="event.stopPropagation(); showCraftPopover('${st.id}', event, true)">${st.has ? "✔" : "○"} ${rawObj ? rawObj.name : st.id} (${rawRar})</span>`;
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

  // Kumpulkan juga sub-resep dari resep rekomendasi Komandanmu (dan rekan jika Co-op)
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
  if (typeof broadcastTracking === "function") broadcastTracking();
}

function craftRecipe(recId) {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa sintesis saat Siap atau Bertarung!", "warn");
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
  const preservedOrder = state.lineup[consumedIndices[0]]?.execOrder || null;
  consumedIndices.forEach((i) => {
    state.lineup[i] = null;
  });

  SFX.craft();
  state.lineup[targetSlot] = createPetInstance(resultPet, null, preservedOrder);
  normalizeExecOrders(state.lineup);
  syncBubbleCursor(true);
  renderSeqStrip();
  renderRecipes();
  const craftRar = (RARITY_CONFIG[resultPet.rarity] || RARITY_CONFIG.BASIC).label;
  spawnFloatText(450, 190, `EVOLUSI ${craftRar}: ${resultPet.name}!`, "#f59e0b");
  broadcastSharedBoard();
  notifyToast(`Sintesis berhasil: ${resultPet.name} (${craftRar})!`, "ok");
}

const SEQ_BUFFER_IDS = [
  "PATCH",
  "PULSE_WEAVER",
  "VOLTAIC_RAPTOR",
  "IRON_BASTION",
  "PLASMA_FENRIR",
  "ARCANE_SERAPH",
  "KERNEL_DRAKE",
  "CELESTIAL_KITSUNE",
  "NOVA_VALIANT",
  "SOVEREIGN_AEGIS",
  "CHRONO_BAHAMUT",
];

function getSequentialOrderedSlots(lineup) {
  const active = [];
  for (let i = 0; i < lineup.length; i++) {
    if (lineup[i]) {
      active.push({ slotIdx: i, unit: lineup[i] });
    }
  }
  active.sort((a, b) => {
    const oa = typeof a.unit.execOrder === "number" ? a.unit.execOrder : a.slotIdx + 1;
    const ob = typeof b.unit.execOrder === "number" ? b.unit.execOrder : b.slotIdx + 1;
    return oa !== ob ? oa - ob : a.slotIdx - b.slotIdx;
  });
  return active;
}

function normalizeExecOrders(lineup) {
  const ordered = getSequentialOrderedSlots(lineup);
  ordered.forEach((entry, k) => {
    entry.unit.execOrder = k + 1;
  });
  return ordered;
}

function shiftExecOrder(slotIdx, delta) {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa mengubah urutan Aksi saat Siap atau Bertarung!", "warn");
    return;
  }
  const ordered = normalizeExecOrders(state.lineup);
  const pos = ordered.findIndex((e) => e.slotIdx === slotIdx);
  if (pos === -1) return;
  const targetPos = pos + delta;
  if (targetPos < 0 || targetPos >= ordered.length) return;

  const curUnit = ordered[pos].unit;
  const otherUnit = ordered[targetPos].unit;
  const tmp = curUnit.execOrder;
  curUnit.execOrder = otherUnit.execOrder;
  otherUnit.execOrder = tmp;

  SFX.click();
  renderSeqStrip();
  broadcastSharedBoard();
}

function syncBubbleCursor(reset = false) {
  if (!state.bubCursor || reset) {
    state.bubCursor = {
      pass: 1,
      idx: 0,
      swappedInPass: false,
      endOfPass: false,
      finalized: false,
      gapSkipIdx: 0,
    };
  }
  const activeCount = state.lineup.filter(Boolean).length;
  if (activeCount < 2) {
    state.bubCursor = {
      pass: 1,
      idx: 0,
      swappedInPass: false,
      endOfPass: false,
      finalized: false,
      gapSkipIdx: 0,
    };
    return;
  }
  if (!state.bubCursor.pass || state.bubCursor.pass < 1) {
    state.bubCursor.pass = 1;
  }
  let lastFilledIdx = 0;
  for (let i = 0; i < state.lineup.length; i++) {
    if (state.lineup[i]) lastFilledIdx = i;
  }
  if (!state.bubCursor.endOfPass && !state.bubCursor.finalized) {
    if (typeof state.bubCursor.idx !== "number" || state.bubCursor.idx < 0) {
      state.bubCursor.idx = 0;
    }
    if (state.bubCursor.idx >= lastFilledIdx) {
      state.bubCursor.idx = Math.max(0, lastFilledIdx - 1);
    }
  }
}

function getActiveBubbleCursorState(lineup) {
  const activeCount = lineup.filter(Boolean).length;
  if (activeCount < 2) return { mode: "DONE", idx: -1, pass: 1 };

  const cur = state.bubCursor || {
    pass: 1,
    idx: 0,
    swappedInPass: false,
    endOfPass: false,
    finalized: false,
    gapSkipIdx: 0,
  };
  if (cur.finalized) {
    return { mode: "FINAL", idx: -1, pass: cur.pass || 1 };
  }
  if (cur.endOfPass) {
    return { mode: "END_OF_PASS", idx: -1, pass: cur.pass || 1 };
  }

  let lastFilledIdx = 0;
  for (let i = 0; i < lineup.length; i++) {
    if (lineup[i]) lastFilledIdx = i;
  }
  const skipFrom = cur.gapSkipIdx || 0;
  for (let g = skipFrom; g < lastFilledIdx; g++) {
    if (!lineup[g] && lineup[g + 1]) {
      return { mode: "GAP", idx: g, pass: cur.pass || 1, lastFilledIdx };
    }
  }

  const pass = Math.max(1, cur.pass || 1);
  const idx = Math.min(Math.max(0, cur.idx || 0), Math.max(0, lastFilledIdx - 1));
  return { mode: "PASS", idx, pass, limit: lastFilledIdx, lastFilledIdx };
}

// Evaluasi ketepatan urutan Aksi Sequential (Aksi #1 -> #N) & integritas rantai
function evaluateLineupSequential(lineup) {
  const { disconnected, jammed } = getSlotStatusMap(lineup);
  const ordered = getSequentialOrderedSlots(lineup);
  if (ordered.length === 0) {
    return { score: 0, earned: 0, possible: 0, comboActive: 0, comboPossible: 0 };
  }

  const teamHasAnyBuffer = ordered.some((e) => SEQ_BUFFER_IDS.includes(e.unit.rawId));
  let earned = 0;
  let possible = 0;
  let comboActive = 0;
  let comboPossible = 0;

  for (let stepPos = 0; stepPos < ordered.length; stepPos++) {
    const { slotIdx, unit: u } = ordered[stepPos];
    const okSlot = !disconnected[slotIdx] && !jammed[slotIdx];

    possible += 1;
    if (okSlot) earned += 1;

    if (ordered.length < 2) continue;

    const nextEntry = stepPos + 1 < ordered.length ? ordered[stepPos + 1] : null;
    const nextOk =
      nextEntry && !disconnected[nextEntry.slotIdx] && !jammed[nextEntry.slotIdx];
    const prevEntry = stepPos > 0 ? ordered[stepPos - 1] : null;
    const prevOk =
      prevEntry && !disconnected[prevEntry.slotIdx] && !jammed[prevEntry.slotIdx];
    const priorOkUnits = ordered
      .slice(0, stepPos)
      .filter((e) => !disconnected[e.slotIdx] && !jammed[e.slotIdx])
      .map((e) => e.unit);

    if (u.rawId === "PATCH" || u.rawId === "PULSE_WEAVER") {
      possible += 1;
      comboPossible += 1;
      if (okSlot && nextOk) {
        earned += 1;
        comboActive += 1;
      }
    } else if (u.rawId === "SHIELD" || u.rawId === "VANGUARD_RHINO") {
      possible += 1;
      comboPossible += 1;
      if (okSlot && prevOk) {
        earned += 1;
        comboActive += 1;
      }
    } else if (
      u.rawId === "STRIKE" ||
      u.rawId === "CRIMSON_BEHEMOTH" ||
      u.rawId === "ECLIPSE_PANTHER"
    ) {
      if (teamHasAnyBuffer) {
        possible += 1;
        comboPossible += 1;
        const hasBufBefore = priorOkUnits.some((a) => SEQ_BUFFER_IDS.includes(a.rawId));
        if (okSlot && hasBufBefore) {
          earned += 1;
          comboActive += 1;
        }
      }
    } else if (
      [
        "HOOK",
        "STORM_TALON",
        "AEGIS_LEVIATHAN",
        "ARCANE_SERAPH",
        "KERNEL_DRAKE",
        "SOVEREIGN_AEGIS",
        "TEMPEST_ROC",
      ].includes(u.rawId)
    ) {
      possible += 1;
      comboPossible += 1;
      if (okSlot && nextOk) {
        earned += 1;
        comboActive += 1;
      }
    } else if (
      ["PULSE", "VOLTAIC_RAPTOR", "SOLAR_PHOENIX", "NOVA_VALIANT", "ASTRAL_SIMURGH"].includes(
        u.rawId,
      )
    ) {
      possible += 1;
      comboPossible += 1;
      if (okSlot && (priorOkUnits.length > 0 || (u.rawId === "VOLTAIC_RAPTOR" && nextOk))) {
        earned += 1;
        comboActive += 1;
      }
    }
  }

  const score = possible > 0 ? Math.round((earned / possible) * 100) : 100;
  return { score, earned, possible, comboActive, comboPossible };
}

function bubbleCursorAction(leftIdx, choice = "swap") {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa mengubah posisi saat Siap atau Bertarung!", "warn");
    return;
  }
  const cur = getActiveBubbleCursorState(state.lineup);
  if (cur.mode === "DONE" || cur.mode === "FINAL") {
    notifyToast("Formasi sudah Final! Klik 'Ubah Lagi' jika ingin mengedit posisi.", "info");
    return;
  }
  if (cur.mode === "END_OF_PASS") {
    notifyToast("Sudah sampai ujung! Pilih Lanjut Iterasi atau Final.", "info");
    return;
  }
  if (leftIdx !== cur.idx) {
    notifyToast(
      `Kursor sedang mengecek Slot #${cur.idx + 1} & #${cur.idx + 2}.`,
      "warn",
    );
    return;
  }

  const rightIdx = leftIdx + 1;
  const a = state.lineup[leftIdx];
  const b = state.lineup[rightIdx];
  const lastFilled = cur.lastFilledIdx || (state.lineup.filter(Boolean).length - 1);
  const wantSwap = choice !== "stay";

  if (cur.mode === "GAP") {
    if (wantSwap && !a && b) {
      SFX.swap();
      state.totalSwaps++;
      state.optimalSwaps++;
      state.lineup[leftIdx] = b;
      state.lineup[rightIdx] = null;
      syncBubbleCursor(true);
    } else {
      SFX.click();
      state.totalSwaps++;
      const nextSkip = leftIdx + 1;
      const reachedEnd = nextSkip >= lastFilled;
      state.bubCursor = {
        pass: cur.pass || 1,
        idx: reachedEnd ? nextSkip : nextSkip,
        swappedInPass: state.bubCursor?.swappedInPass || false,
        endOfPass: reachedEnd,
        finalized: false,
        gapSkipIdx: nextSkip,
      };
    }
  } else if (cur.mode === "PASS") {
    if (a && b) {
      const needsSwap = a.cs > b.cs;
      if (wantSwap) {
        SFX.swap();
        state.totalSwaps++;
        if (needsSwap) state.optimalSwaps++;
        state.lineup[leftIdx] = b;
        state.lineup[rightIdx] = a;
      } else {
        SFX.click();
        state.totalSwaps++;
        if (!needsSwap) state.optimalSwaps++;
      }
    } else if (wantSwap && (a || b)) {
      SFX.swap();
      state.totalSwaps++;
      state.lineup[leftIdx] = b;
      state.lineup[rightIdx] = a;
    } else {
      SFX.click();
    }

    const nextIdx = cur.idx + 1;
    const swappedAny = (state.bubCursor?.swappedInPass || false) || wantSwap;
    if (nextIdx >= lastFilled) {
      state.bubCursor = {
        pass: cur.pass,
        idx: nextIdx,
        swappedInPass: swappedAny,
        endOfPass: true,
        finalized: false,
        gapSkipIdx: state.bubCursor?.gapSkipIdx || 0,
      };
      notifyToast(`🫧 Ujung Iterasi #${cur.pass} tercapai! Pilih Lanjut Iterasi atau Final.`, "info");
    } else {
      state.bubCursor = {
        pass: cur.pass,
        idx: nextIdx,
        swappedInPass: swappedAny,
        endOfPass: false,
        finalized: false,
        gapSkipIdx: state.bubCursor?.gapSkipIdx || 0,
      };
    }
  }

  updateArenaHud();
  renderSeqStrip();
  broadcastSharedBoard();
}

function continueBubbleIteration() {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa mengubah iterasi saat Siap atau Bertarung!", "warn");
    return;
  }
  const nextPass = (state.bubCursor?.pass || 1) + 1;
  state.bubCursor = {
    pass: nextPass,
    idx: 0,
    swappedInPass: false,
    endOfPass: false,
    finalized: false,
    gapSkipIdx: 0,
  };
  SFX.click();
  notifyToast(`🔁 Lanjut Iterasi #${nextPass} dari Slot #1!`, "info");
  renderSeqStrip();
  broadcastSharedBoard();
}

function finalizeBubbleIteration() {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa mengunci saat Siap atau Bertarung!", "warn");
    return;
  }
  state.bubCursor = {
    pass: state.bubCursor?.pass || 1,
    idx: -1,
    swappedInPass: false,
    endOfPass: false,
    finalized: true,
    gapSkipIdx: 0,
  };
  if (checkBubbleSorted()) {
    SFX.overdrive();
    notifyToast("🔥 Formasi Final! CS urut — Overdrive AKTIF!", "ok");
  } else {
    SFX.click();
    notifyToast("✅ Formasi Final dikunci sesuai pilihanmu!", "ok");
  }
  renderSeqStrip();
  broadcastSharedBoard();
}

function reopenBubbleIteration() {
  if (state.arenaPhase === "BATTLE" || state.myReady) {
    notifyToast("Tidak bisa mengedit saat Siap atau Bertarung!", "warn");
    return;
  }
  continueBubbleIteration();
}

function swapSlots(leftIdx, choice = "swap") {
  bubbleCursorAction(leftIdx, choice);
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

function getSequentialComboBadge(lineup, slotIdx, isDisc, isJam) {
  if (isDisc || isJam) return "";
  const ordered = getSequentialOrderedSlots(lineup);
  const stepPos = ordered.findIndex((e) => e.slotIdx === slotIdx);
  if (stepPos === -1) return "";
  const u = ordered[stepPos].unit;

  const nextEntry = stepPos + 1 < ordered.length ? ordered[stepPos + 1] : null;
  const prevEntry = stepPos > 0 ? ordered[stepPos - 1] : null;
  const priorUnits = ordered.slice(0, stepPos).map((e) => e.unit);
  const hasBufferBefore = priorUnits.some((a) => SEQ_BUFFER_IDS.includes(a.rawId));

  if (u.rawId === "PATCH" || u.rawId === "PULSE_WEAVER") {
    const buffLbl = u.rawId === "PULSE_WEAVER" ? "+35 SRG & +30 PRS" : "+24 SRG";
    return nextEntry
      ? `<span class="seq-combo-pill ok">🔗 ${buffLbl} ➔ Aksi #${stepPos + 2}</span>`
      : `<span class="seq-combo-pill warn">⚠ Butuh Aksi #${stepPos + 2}</span>`;
  }
  if (u.rawId === "CELESTIAL_KITSUNE") {
    return nextEntry
      ? `<span class="seq-combo-pill ok">🔗 +77 SRG ➔ Aksi #${stepPos + 2}</span>`
      : `<span class="seq-combo-pill ok">🔗 +32 SRG Tim</span>`;
  }
  if (u.rawId === "SHIELD" || u.rawId === "VANGUARD_RHINO") {
    const shLbl = u.rawId === "VANGUARD_RHINO" ? "Perisai +50" : "Perisai";
    return prevEntry
      ? `<span class="seq-combo-pill ok">🔗 ${shLbl} ➔ Aksi #${stepPos}</span>`
      : `<span class="seq-combo-pill warn">⚠ Butuh Aksi Sebelumnya</span>`;
  }
  if (
    u.rawId === "STRIKE" ||
    u.rawId === "CRIMSON_BEHEMOTH" ||
    u.rawId === "ECLIPSE_PANTHER"
  ) {
    return hasBufferBefore
      ? `<span class="seq-combo-pill ok">🔗 Kritis Siap!</span>`
      : "";
  }
  if (
    [
      "HOOK",
      "STORM_TALON",
      "AEGIS_LEVIATHAN",
      "ARCANE_SERAPH",
      "KERNEL_DRAKE",
      "SOVEREIGN_AEGIS",
      "TEMPEST_ROC",
    ].includes(u.rawId)
  ) {
    return nextEntry
      ? `<span class="seq-combo-pill ok">🔗 Picu ➔ Aksi #${stepPos + 2}</span>`
      : `<span class="seq-combo-pill warn">⚠ Butuh Aksi #${stepPos + 2}</span>`;
  }
  if (
    ["PULSE", "VOLTAIC_RAPTOR", "SOLAR_PHOENIX", "NOVA_VALIANT", "ASTRAL_SIMURGH"].includes(
      u.rawId,
    )
  ) {
    const perBefore =
      u.rawId === "ASTRAL_SIMURGH"
        ? 45
        : u.rawId === "NOVA_VALIANT"
          ? 35
          : u.rawId === "SOLAR_PHOENIX"
            ? 30
            : 18;
    if (priorUnits.length > 0) {
      return `<span class="seq-combo-pill ok">🔗 +${priorUnits.length * perBefore} SRG (${priorUnits.length} sblm)</span>`;
    }
    return u.rawId === "VOLTAIC_RAPTOR" && nextEntry
      ? `<span class="seq-combo-pill ok">🔗 +14 SRG ➔ Aksi #${stepPos + 2}</span>`
      : `<span class="seq-combo-pill warn">⚠ Lebih kuat di Aksi akhir</span>`;
  }
  return "";
}

function renderSeqStrip() {
  const strip = document.getElementById("seqStrip");
  const locked = state.arenaPhase === "BATTLE" || state.myReady;
  const ordered = normalizeExecOrders(state.lineup);
  const { disconnected, jammed } = getSlotStatusMap(state.lineup);
  const cursor = getActiveBubbleCursorState(state.lineup);
  const totalActive = ordered.length;
  let html = "";

  for (let i = 0; i < 5; i++) {
    const u = state.lineup[i];
    const inActiveCursor =
      (cursor.mode === "PASS" || cursor.mode === "GAP") &&
      (i === cursor.idx || i === cursor.idx + 1);

    if (u) {
      const rar = RARITY_CONFIG[u.rarity] || RARITY_CONFIG.BASIC;
      let cls = "";
      if (u.rarity === "LEGENDARY") cls = "legend-slot";
      else if (u.rarity === "EPIC") cls = "epic-slot";
      else if (u.rarity === "RARE") cls = "sig-slot";
      if (inActiveCursor) cls += " cursor-pair-slot";

      const isDisc = disconnected[i];
      const isJam = jammed[i];
      const refund =
        u.rarity === "LEGENDARY" ? 7 : u.rarity === "EPIC" ? 4 : u.rarity === "RARE" ? 2 : 1;

      const statusBadgeHtml = isDisc
        ? `<span class="slot-status-alert">⛔ TERPUTUS</span>`
        : isJam
          ? `<span class="slot-status-alert">⚠ MACET</span>`
          : getSequentialComboBadge(state.lineup, i, isDisc, isJam);

      const orderVal = u.execOrder || 1;

      html += `
        <div class="seq-slot ${cls}" style="${isDisc || isJam ? "border-color:var(--red);" : ""}">
          <div class="slot-head-row">
            <span class="order-tag">Slot #${i + 1}</span>
            <span class="slot-rarity-tag" style="color:${rar.color};">${rar.label}</span>
            <span class="cs-tag">CS:${u.cs}</span>
          </div>
          <div class="craft-trigger slot-pet-row" onmouseenter="showCraftPopover('${u.rawId}', event, false)" onmouseleave="hideCraftPopover(false)">
            <img src="${u.sprite}" alt="${u.name}" class="pet-slot-img" />
            <div class="slot-pet-meta">
              <div class="slot-pet-name" style="color:${rar.color};" title="${u.name}">${u.name}</div>
              <div class="slot-pet-stats">HP:${u.hp} • SRG:${u.atk}</div>
            </div>
          </div>
          <div class="slot-seq-row">
            <button type="button" class="seq-step-btn" ${locked || orderVal <= 1 ? "disabled" : ""} title="Majukan ke Aksi lebih awal" onclick="shiftExecOrder(${i}, -1)">◀</button>
            <span class="seq-step-pill">Aksi #${orderVal}</span>
            <button type="button" class="seq-step-btn" ${locked || orderVal >= totalActive ? "disabled" : ""} title="Undurkan ke Aksi berikutnya" onclick="shiftExecOrder(${i}, 1)">▶</button>
          </div>
          <p class="slot-desc" title="${u.desc}">${u.desc}</p>
          <div class="slot-status-row">${statusBadgeHtml}</div>
          <div class="slot-actions-row">
            <button class="btn btn-slate slot-sell-btn" ${locked ? "disabled" : ""} onclick="sellUnit(${i})">Lepas (+${refund}💰)</button>
            <button class="btn btn-teal craft-trigger slot-info-btn" title="Lihat resep evolusi Pet ini" onclick="event.stopPropagation(); showCraftPopover('${u.rawId}', event, true)">ℹ️</button>
          </div>
        </div>
      `;
    } else {
      const hasPetAfter = state.lineup.slice(i + 1).some(Boolean);
      const emptyCls = inActiveCursor ? "cursor-pair-slot" : "";
      html += `
        <div class="seq-slot empty-slot ${emptyCls}" style="border-style:dashed; ${hasPetAfter ? "border-color:var(--red); opacity:0.85;" : "opacity:0.5;"}">
          <div class="slot-head-row">
            <span class="order-tag">Slot #${i + 1}</span>
          </div>
          <div class="slot-empty-body" style="color:${hasPetAfter ? "#fca5a5" : "var(--muted)"};">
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
        if (leftU.cs > rightU.cs) {
          cmpHtml = `<span class="cmp-pill cmp-bad">${leftU.cs} &gt; ${rightU.cs}</span>`;
        } else if (leftU.cs === rightU.cs) {
          cmpHtml = `<span class="cmp-pill cmp-tie">${leftU.cs} = ${rightU.cs}</span>`;
        } else {
          cmpHtml = `<span class="cmp-pill cmp-ok">${leftU.cs} ≤ ${rightU.cs}</span>`;
        }
      } else if (!leftU && rightU) {
        cmpHtml = `<span class="cmp-pill cmp-bad">PUTUS</span>`;
      }

      const isCursorPair =
        (cursor.mode === "PASS" || cursor.mode === "GAP") && i === cursor.idx;
      const canClick = !locked && isCursorPair;
      let buttonsHtml = "";

      if (isCursorPair) {
        const swapLabel = cursor.mode === "GAP" ? "⇄ Geser" : "⇄ Tukar";
        const stayLabel = "➔ Tetap";
        buttonsHtml = `
          <button type="button" class="swap-btn choice-btn active-swap" ${canClick ? "" : "disabled"} title="${cursor.mode === "GAP" ? "Geser Pet ke kiri menutup celah" : "Tukar posisi Pet kiri & kanan"}" onclick="bubbleCursorAction(${i}, 'swap')">${swapLabel}</button>
          <button type="button" class="swap-btn choice-btn active-keep" ${canClick ? "" : "disabled"} title="Pertahankan posisi sekarang & lanjut kanan" onclick="bubbleCursorAction(${i}, 'stay')">${stayLabel}</button>
        `;
      } else if (cursor.mode === "FINAL" || cursor.mode === "DONE") {
        buttonsHtml = `<button type="button" class="swap-btn done" disabled title="Iterasi sudah Final">✓</button>`;
      } else if (cursor.mode === "END_OF_PASS") {
        buttonsHtml = `<button type="button" class="swap-btn done" disabled title="Pilih Lanjut Iterasi atau Final di atas">⏭</button>`;
      } else {
        buttonsHtml = `<button type="button" class="swap-btn" disabled title="Kursor belum di pasangan ini">🔒</button>`;
      }

      html += `
        <div class="swap-zone ${isCursorPair ? "cursor-active" : ""}">
          ${isCursorPair ? `<span class="cursor-pass-tag">Iterasi ${cursor.pass}</span>` : ""}
          ${cmpHtml}
          ${buttonsHtml}
        </div>
      `;
    }
  }
  strip.innerHTML = html;

  const sorted = checkBubbleSorted();
  const seqInfo = evaluateLineupSequential(state.lineup);
  const anyDisc = disconnected.some(Boolean);
  const banner = document.getElementById("hintStrip");
  const msg = document.getElementById("hintMessage");
  const od = document.getElementById("overdriveStatus");

  const chainHtml = ordered.length
    ? ordered
        .map((e, idx) => `<span style="color:${getRarityColor(e.unit.rarity)}; font-weight:800;">#${idx + 1} ${e.unit.name}</span>`)
        .join(" ➔ ")
    : "-";

  if (sorted) {
    banner.classList.add("sorted");
    od.style.color = "#22c55e";
    od.innerText = "🔥 OVERDRIVE AKTIF (+35% SRG & +40 Perisai)";
  } else {
    banner.classList.remove("sorted");
    od.style.color = "#f59e0b";
    od.innerText = "❄️ OVERDRIVE: NONAKTIF";
  }

  if (cursor.mode === "END_OF_PASS") {
    msg.innerHTML = `🫧 <strong>Ujung Iterasi #${cursor.pass}!</strong> (${sorted ? "✅ CS sudah urut" : "Formasi bebas / CS belum urut"}) <span class="hint-actions"><button type="button" class="btn btn-blue hint-iter-btn" ${locked ? "disabled" : ""} onclick="continueBubbleIteration()">🔁 Lanjut Iterasi</button><button type="button" class="btn btn-green hint-iter-btn" ${locked ? "disabled" : ""} onclick="finalizeBubbleIteration()">✅ Final</button></span>`;
  } else if (cursor.mode === "FINAL") {
    msg.innerHTML = `✅ <strong>Iterasi Final</strong> • 🔗 Aksi: ${chainHtml} <span style="color:var(--muted);">(${seqInfo.score}%)</span> <span class="hint-actions"><button type="button" class="btn btn-slate hint-iter-btn" ${locked ? "disabled" : ""} onclick="reopenBubbleIteration()">✏️ Ubah Lagi</button></span>`;
  } else if (cursor.mode === "GAP") {
    msg.innerHTML = `⛔ <strong>Celah Slot #${cursor.idx + 1}:</strong> Pilih <code>⇄ Geser</code> (rapatkan) atau <code>➔ Tetap</code> • 🔗 Aksi: ${chainHtml}`;
  } else if (cursor.mode === "PASS") {
    const lPet = state.lineup[cursor.idx];
    const rPet = state.lineup[cursor.idx + 1];
    const cmpTxt =
      lPet && rPet ? `<code>${lPet.cs} vs ${rPet.cs}</code>` : "";
    msg.innerHTML = `🫧 <strong>Iterasi #${cursor.pass}</strong> Cek <code>Slot #${cursor.idx + 1}</code> &amp; <code>#${cursor.idx + 2}</code> (${cmpTxt}) — Bebas pilih <code>⇄ Tukar</code> atau <code>➔ Tetap</code> • 🔗 ${chainHtml}`;
  } else {
    msg.innerHTML = `🫧 Rekrut min. 2 Pet lalu atur posisi &amp; <strong>Aksi #1 ➔ #5</strong> • 🔗 Aksi: ${chainHtml}`;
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

  const hudSeqEl = document.getElementById("hudSeqScore");
  if (hudSeqEl) {
    const seqInfo = evaluateLineupSequential(state.lineup);
    hudSeqEl.innerText = `${seqInfo.score}%`;
    hudSeqEl.style.color =
      seqInfo.score >= 85
        ? "var(--green)"
        : seqInfo.score >= 55
          ? "var(--gold)"
          : "var(--red)";
  }

  const livesEl = document.getElementById("hudLivesWrap");
  const livesVal = document.getElementById("hudLives");
  if (livesEl && livesVal) {
    if (state.gameMode !== "PVP" && AI_DIFFICULTIES[state.aiDifficulty].maxLives > 0) {
      livesEl.style.display = "inline";
      livesVal.innerText = `${state.livesLeft}/${AI_DIFFICULTIES[state.aiDifficulty].maxLives}`;
    } else {
      livesEl.style.display = "none";
    }
  }

  const coinBadge = document.getElementById("shopCoinDisplay");
  if (coinBadge) coinBadge.innerText = state.coins;
}

const brandLogo = document.getElementById("brandLogo");
const gridEl = document.getElementById("catalogGrid");
const emptyEl = document.getElementById("emptyState");
const emptyMessageEl = document.getElementById("emptyMessage");
const resetFilterBtn = document.getElementById("resetFilterBtn");
const resultsBar = document.getElementById("resultsBar");
const resultsText = document.getElementById("resultsText");
const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const filterButtons = document.querySelectorAll(".filter-btn");
const dialog = document.getElementById("ootdDialog");
const dialogThumb = document.getElementById("dialogThumb");
const dialogCode = document.getElementById("dialogCode");
const dialogPersona = document.getElementById("dialogPersona");
const dialogTitle = document.getElementById("dialogTitle");
const dialogBody = document.getElementById("dialogBody");
const dialogItemCount = document.getElementById("dialogItemCount");
const copyLinkBtn = document.getElementById("copyLinkBtn");
const yearEl = document.getElementById("year");

if (yearEl) {
  yearEl.textContent = String(new Date().getFullYear());
}

// Local preview fallback jika dijalankan tanpa Vercel rewrite (/brand -> /public/brand)
if (brandLogo) {
  let triedBrandFallback = false;
  brandLogo.addEventListener("error", () => {
    if (!triedBrandFallback && brandLogo.getAttribute("src")?.startsWith("/brand/")) {
      triedBrandFallback = true;
      brandLogo.src = `./public${brandLogo.getAttribute("src")}`;
    }
  });
}

let catalogData = [];
let activeFilter = "all";
let currentEntry = null;
let copyResetTimer = null;

// --- Top-layer exit animation fallback (Firefox / Safari) ---
let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay();
}

async function closeDialogSmoothly() {
  if (!dialog || !dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!dialog.hasAttribute("data-closing")) return;
    dialog.removeAttribute("data-closing");
  }
  dialog.close();
}

if (dialog) {
  dialog.addEventListener("cancel", (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      closeDialogSmoothly();
    }
  });

  dialog.addEventListener("close", () => {
    dialog.returnValue = "";
    currentEntry = null;
    clearUrlCodeParam();
  });

  // Fallback light-dismiss untuk browser tanpa dukungan <dialog closedby="any"> (mis. Safari)
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const isOutside = (event) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (event) => {
      pressedOutside = isOutside(event);
    });
    dialog.addEventListener("pointerup", (event) => {
      if (pressedOutside && isOutside(event)) {
        closeDialogSmoothly();
      }
    });
  }
}

function getSearchCode(entry) {
  if (entry?.search_code) {
    return String(entry.search_code).trim().toLowerCase();
  }
  return String(entry?.id || "").replace(/_/g, "").toLowerCase();
}

function normalizeToken(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function stripLeadingZeros(token) {
  return token.replace(/^([a-z]+)0+(\d+)$/, "$1$2");
}

function getPersonaLabel(character) {
  if (character === "Milla") return "Milla · Non-Hijab";
  if (character === "Fitri") return "Fitri · Hijab";
  return character || "Fimi Outfit";
}

function resolveThumbWithFallback(imgEl, thumbPath, onFinalError) {
  let triedLocalFallback = false;
  imgEl.src = thumbPath;
  imgEl.onerror = () => {
    if (!triedLocalFallback && thumbPath.startsWith("/thumbs/")) {
      triedLocalFallback = true;
      imgEl.src = `./public${thumbPath}`;
      return;
    }
    if (onFinalError) onFinalError();
  };
}

function setUrlCodeParam(code) {
  const url = new URL(window.location.href);
  url.searchParams.delete("id");
  url.searchParams.set("code", code);
  window.history.replaceState(null, "", url);
}

function clearUrlCodeParam() {
  const url = new URL(window.location.href);
  if (url.searchParams.has("code") || url.searchParams.has("id")) {
    url.searchParams.delete("code");
    url.searchParams.delete("id");
    window.history.replaceState(null, "", url);
  }
}

function openOotdModal(entry) {
  currentEntry = entry;
  const code = getSearchCode(entry);

  dialogCode.textContent = code;
  dialogPersona.textContent = getPersonaLabel(entry.character);
  dialogTitle.textContent = entry.title;

  if (entry.thumbnail) {
    dialogThumb.hidden = false;
    dialogThumb.alt = `${entry.character} — ${entry.title}`;
    resolveThumbWithFallback(dialogThumb, entry.thumbnail, () => {
      dialogThumb.hidden = true;
    });
  } else {
    dialogThumb.hidden = true;
  }

  const items = entry.items || [];
  dialogItemCount.textContent = `${items.length} produk di outfit ini`;
  dialogBody.replaceChildren();

  for (const item of items) {
    const row = document.createElement("div");
    row.className = "item-row";

    const info = document.createElement("div");
    info.className = "item-info";

    if (item.category) {
      const cat = document.createElement("span");
      cat.className = "item-category";
      cat.textContent = item.category;
      info.append(cat);
    }

    const name = document.createElement("p");
    name.className = "item-name";
    name.textContent = item.name;

    const price = document.createElement("p");
    price.className = "item-price";
    price.textContent = item.price;

    info.append(name, price);
    row.append(info);

    if (item.in_stock) {
      const link = document.createElement("a");
      link.className = "item-cta";
      link.href = item.link;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Beli di Shopee ↗";
      row.append(link);
    } else {
      const badge = document.createElement("span");
      badge.className = "item-out-of-stock";
      badge.textContent = "Stok Habis";
      row.append(badge);
    }

    dialogBody.append(row);
  }

  if (copyLinkBtn) {
    copyLinkBtn.textContent = "Salin Link Outfit";
    copyLinkBtn.classList.remove("is-copied");
  }

  setUrlCodeParam(code);
  dialog.removeAttribute("data-closing");
  dialog.showModal();
}

function createCard(entry, index) {
  const code = getSearchCode(entry);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ootd-card";
  button.setAttribute("aria-label", `Lihat produk ${code} — ${entry.title}`);

  const img = document.createElement("img");
  img.alt = `${entry.character} — ${entry.title}`;
  img.width = 720;
  img.height = 900;
  img.decoding = "async";

  // Prioritaskan gambar LCP teratas, lazy-load kartu di bawah fold
  if (index < 2) {
    img.fetchPriority = "high";
  } else if (index >= 6) {
    img.loading = "lazy";
  }

  resolveThumbWithFallback(img, entry.thumbnail, () => {
    const placeholder = document.createElement("div");
    placeholder.className = "ootd-placeholder";
    placeholder.textContent = `${entry.character}\n${code}`;
    img.replaceWith(placeholder);
  });

  const overlay = document.createElement("div");
  overlay.className = "ootd-overlay";

  const codeEl = document.createElement("span");
  codeEl.className = "ootd-code";
  codeEl.textContent = code;

  const titleEl = document.createElement("p");
  titleEl.className = "ootd-title";
  titleEl.textContent = entry.title;

  overlay.append(codeEl, titleEl);
  button.append(img, overlay);
  button.addEventListener("click", () => openOotdModal(entry));

  return button;
}

function renderCatalog() {
  const rawQuery = searchInput?.value || "";
  const query = rawQuery.trim().toLowerCase();
  const normalizedQuery = normalizeToken(query);

  if (clearSearchBtn) {
    clearSearchBtn.hidden = rawQuery.length === 0;
  }

  const filtered = catalogData.filter((entry) => {
    const matchesCharacter = activeFilter === "all" || entry.character === activeFilter;
    if (!matchesCharacter) return false;
    if (!query) return true;

    const rawHaystack = [
      entry.id,
      entry.search_code || "",
      entry.title,
      entry.character,
      ...(entry.items || []).flatMap((i) => [i.name, i.category || ""]),
    ]
      .join(" ")
      .toLowerCase();

    if (rawHaystack.includes(query)) return true;

    if (normalizedQuery) {
      const codeTokens = [entry.id, entry.search_code || ""].map(normalizeToken);
      if (codeTokens.some((tok) => tok.includes(normalizedQuery))) return true;
      const compactQuery = stripLeadingZeros(normalizedQuery);
      if (codeTokens.some((tok) => stripLeadingZeros(tok) === compactQuery)) return true;
    }

    return false;
  });

  gridEl.replaceChildren(...filtered.map((entry, idx) => createCard(entry, idx)));

  const isFiltered = Boolean(query) || activeFilter !== "all";
  if (resultsBar && resultsText) {
    if (isFiltered && filtered.length > 0) {
      resultsBar.hidden = false;
      const parts = [`${filtered.length} outfit`];
      if (activeFilter !== "all") parts.push(activeFilter);
      if (query) parts.push(`"${rawQuery.trim()}"`);
      resultsText.textContent = `Menampilkan ${parts.join(" · ")}`;
    } else {
      resultsBar.hidden = true;
    }
  }

  emptyEl.hidden = filtered.length > 0;
  if (filtered.length === 0 && emptyMessageEl) {
    emptyMessageEl.textContent = query
      ? `Tidak ada outfit yang cocok untuk "${rawQuery.trim()}".`
      : `Belum ada outfit untuk ${activeFilter}.`;
  }
}

function resetFilters() {
  if (searchInput) searchInput.value = "";
  activeFilter = "all";
  for (const btn of filterButtons) {
    const isAll = btn.dataset.filter === "all";
    btn.classList.toggle("is-active", isAll);
    btn.setAttribute("aria-pressed", String(isAll));
  }
  renderCatalog();
}

for (const btn of filterButtons) {
  btn.addEventListener("click", () => {
    activeFilter = btn.dataset.filter || "all";
    for (const other of filterButtons) {
      const active = other === btn;
      other.classList.toggle("is-active", active);
      other.setAttribute("aria-pressed", String(active));
    }
    renderCatalog();
  });
}

searchInput?.addEventListener("input", renderCatalog);

clearSearchBtn?.addEventListener("click", () => {
  if (searchInput) {
    searchInput.value = "";
    searchInput.focus();
  }
  renderCatalog();
});

resetFilterBtn?.addEventListener("click", resetFilters);

copyLinkBtn?.addEventListener("click", async () => {
  if (!currentEntry) return;
  const code = getSearchCode(currentEntry);
  const shareUrl = `${window.location.origin}${window.location.pathname}?code=${encodeURIComponent(code)}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    copyLinkBtn.textContent = "Link Tersalin ✓";
    copyLinkBtn.classList.add("is-copied");
    clearTimeout(copyResetTimer);
    copyResetTimer = setTimeout(() => {
      copyLinkBtn.textContent = "Salin Link Outfit";
      copyLinkBtn.classList.remove("is-copied");
    }, 1800);
  } catch {
    copyLinkBtn.textContent = shareUrl;
  }
});

function findByDeepLinkParam(param) {
  const normTarget = normalizeToken(param);
  const compactTarget = stripLeadingZeros(normTarget);
  return catalogData.find((entry) => {
    if (entry.id === param) return true;
    const tokens = [entry.id, entry.search_code || ""].map(normalizeToken);
    return tokens.some((tok) => tok === normTarget || stripLeadingZeros(tok) === compactTarget);
  });
}

async function init() {
  try {
    const response = await fetch("./data/catalog.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    catalogData = await response.json();
    renderCatalog();

    // Dukungan deep-link: ?code=milla001, ?code=milla1, ?id=milla_001
    const params = new URLSearchParams(window.location.search);
    const targetParam = params.get("code") || params.get("id");
    if (targetParam) {
      const match = findByDeepLinkParam(targetParam);
      if (match) openOotdModal(match);
    }
  } catch (error) {
    emptyEl.hidden = false;
    if (emptyMessageEl) {
      emptyMessageEl.textContent = "Gagal memuat katalog. Pastikan data/catalog.json tersedia.";
    }
    console.error("Catalog load error:", error);
  }
}

init();

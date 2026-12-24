const brandLogo = document.getElementById("brandLogo");
const gridEl = document.getElementById("catalogGrid");
const loadMoreWrap = document.getElementById("loadMoreWrap");
const loadMoreBtn = document.getElementById("loadMoreBtn");
const scrollSentinel = document.getElementById("scrollSentinel");
const emptyEl = document.getElementById("emptyState");
const emptyMessageEl = document.getElementById("emptyMessage");
const emptySuggestionsEl = document.getElementById("emptySuggestions");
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

const PAGE_SIZE = 24;
const DEFER_RENDER_AFTER = 12;
const SEARCH_DEBOUNCE_MS = 120;
const VALID_PERSONAS = new Set(["Fitri", "Milla"]);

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
let filteredEntries = [];
let renderedCount = 0;
let activeFilter = "all";
let currentEntry = null;
let copyResetTimer = null;
let searchDebounceTimer = null;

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
  if (entry?._code) return entry._code;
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

// Pre-compute search index sekali saat load agar pencarian ratusan outfit tetap instan
function indexCatalog(entries) {
  return entries.map((entry) => {
    const code = getSearchCode(entry);
    const codeTokens = [entry.id, entry.search_code || code]
      .map(normalizeToken)
      .filter(Boolean);
    const compactTokens = codeTokens.map(stripLeadingZeros);
    const haystack = [
      entry.id,
      code,
      entry.title,
      entry.character,
      ...(entry.items || []).flatMap((i) => [i.name, i.category || ""]),
    ]
      .join(" ")
      .toLowerCase();

    return {
      ...entry,
      _code: code,
      _haystack: haystack,
      _codeTokens: codeTokens,
      _compactTokens: compactTokens,
    };
  });
}

function getPersonaLabel(character) {
  if (character === "Milla") return "Milla · Non-Hijab";
  if (character === "Fitri") return "Fitri · Hijab";
  return character || "Fimi Outfit";
}

function getCategoryKey(category) {
  const raw = String(category || "").trim().toLowerCase();
  if (!raw) return "default";
  if (raw.includes("outer") || raw.includes("cardigan") || raw.includes("blazer") || raw.includes("jaket")) return "outer";
  if (raw.includes("inner") || raw.includes("manset")) return "inner";
  if (raw.includes("atasan") || raw.includes("tunik") || raw.includes("kemeja") || raw.includes("blouse") || raw.includes("top")) return "atasan";
  if (raw.includes("bawahan") || raw.includes("celana") || raw.includes("rok") || raw.includes("jeans") || raw.includes("kulot")) return "bawahan";
  if (raw.includes("hijab") || raw.includes("pashmina") || raw.includes("kerudung")) return "hijab";
  if (raw.includes("sepatu") || raw.includes("sneaker") || raw.includes("sandal") || raw.includes("flat") || raw.includes("heel")) return "sepatu";
  if (raw.includes("tas") || raw.includes("bag")) return "tas";
  if (raw.includes("dress") || raw.includes("gamis") || raw.includes("set")) return "dress";
  if (raw.includes("aksesori") || raw.includes("belt") || raw.includes("kacamata")) return "aksesori";
  return "default";
}

function createExternalArrowIcon() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("class", "market-btn-icon");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.1");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("d", "M4.5 11.5 11.5 4.5M6 4.5h5.5V10");
  svg.append(path);
  return svg;
}

function createPlaceholderIcon() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("class", "product-placeholder-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const p1 = document.createElementNS(svgNS, "path");
  p1.setAttribute("d", "M6 8h12l-1 12H7L6 8Z");
  const p2 = document.createElementNS(svgNS, "path");
  p2.setAttribute("d", "M9 8V6a3 3 0 0 1 6 0v2");
  svg.append(p1, p2);
  return svg;
}

function detectPlatform(platformHint, url) {
  const hint = String(platformHint || "").trim().toLowerCase();
  const lowerUrl = String(url || "").toLowerCase();
  if (hint.includes("shopee") || lowerUrl.includes("shopee")) {
    return { key: "shopee", label: "Shopee" };
  }
  if (hint.includes("tiktok") || lowerUrl.includes("tiktok")) {
    return { key: "tiktok", label: "TikTok" };
  }
  if (hint.includes("tokopedia") || lowerUrl.includes("tokopedia")) {
    return { key: "tokopedia", label: "Tokopedia" };
  }
  return { key: "other", label: platformHint || "Beli" };
}

function getItemLinks(item) {
  const result = [];
  const seen = new Set();
  const pushLink = (platformHint, url) => {
    const cleanUrl = String(url || "").trim();
    if (!cleanUrl || seen.has(cleanUrl)) return;
    seen.add(cleanUrl);
    const meta = detectPlatform(platformHint, cleanUrl);
    result.push({ platform: meta.key, label: meta.label, url: cleanUrl });
  };

  if (Array.isArray(item.links)) {
    for (const entry of item.links) {
      if (entry && entry.url) pushLink(entry.platform || entry.label, entry.url);
    }
  }
  if (item.link) pushLink("shopee", item.link);
  if (item.tiktok_link) pushLink("tiktok", item.tiktok_link);
  if (item.tokopedia_link) pushLink("tokopedia", item.tokopedia_link);
  return result;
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

function syncPersonaUrlParam(filterValue) {
  const url = new URL(window.location.href);
  if (VALID_PERSONAS.has(filterValue)) {
    url.searchParams.set("persona", filterValue);
  } else {
    url.searchParams.delete("persona");
  }
  window.history.replaceState(null, "", url);
}

function setActiveFilterUI(filterValue) {
  activeFilter = filterValue;
  for (const btn of filterButtons) {
    const active = (btn.dataset.filter || "all") === filterValue;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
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

  // 2-kolom auto-layout (masonry): urutan kiri-kanan natural & tinggi tiap kartu fleksibel
  const colLeft = document.createElement("div");
  colLeft.className = "masonry-col";
  const colRight = document.createElement("div");
  colRight.className = "masonry-col";
  dialogBody.append(colLeft, colRight);

  items.forEach((item, idx) => {
    const card = document.createElement("article");
    card.className = item.in_stock ? "product-card" : "product-card is-sold-out";

    const catKey = getCategoryKey(item.category);
    const links = item.in_stock ? getItemLinks(item) : [];
    const primaryLink = links[0] || null;

    // --- Top Media (4:5 photo + floating category badge) ---
    const media = document.createElement("div");
    media.className = "product-media";
    media.dataset.category = catKey;

    if (item.category) {
      const cat = document.createElement("span");
      cat.className = "item-category product-cat-badge";
      cat.dataset.category = catKey;
      cat.textContent = item.category;
      media.append(cat);
    }

    const buildPlaceholder = () => {
      const ph = document.createElement("div");
      ph.className = "product-placeholder";
      ph.append(createPlaceholderIcon());
      const phText = document.createElement("span");
      phText.textContent = item.category || "Produk";
      ph.append(phText);
      return ph;
    };

    const imgUrl = item.image_url || item.imageUrl || "";
    let mediaContent;
    if (imgUrl) {
      const img = document.createElement("img");
      img.className = "product-img";
      img.src = imgUrl;
      img.alt = item.name;
      img.width = 240;
      img.height = 240;
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => {
        img.replaceWith(buildPlaceholder());
      });
      mediaContent = img;
    } else {
      mediaContent = buildPlaceholder();
    }

    if (primaryLink) {
      const mediaLink = document.createElement("a");
      mediaLink.className = "product-media-link";
      mediaLink.href = primaryLink.url;
      mediaLink.target = "_blank";
      mediaLink.rel = "noopener noreferrer";
      mediaLink.setAttribute("aria-label", `Buka ${item.name} di ${primaryLink.label}`);
      mediaLink.append(mediaContent);
      media.append(mediaLink);
    } else {
      media.append(mediaContent);
    }

    // --- Bottom Info (Compact Name, Price, Marketplace Actions) ---
    const body = document.createElement("div");
    body.className = "product-body";

    const name = document.createElement("p");
    name.className = "product-name";
    name.textContent = item.name;

    const price = document.createElement("p");
    price.className = "product-price";
    price.textContent = item.price;

    const actions = document.createElement("div");
    actions.className = "product-actions";

    if (links.length > 0) {
      for (const linkObj of links) {
        const btn = document.createElement("a");
        btn.className = "market-btn";
        btn.dataset.platform = linkObj.platform;
        btn.href = linkObj.url;
        btn.target = "_blank";
        btn.rel = "noopener noreferrer";
        btn.append(document.createTextNode(linkObj.label), createExternalArrowIcon());
        actions.append(btn);
      }
    } else {
      const badge = document.createElement("span");
      badge.className = "item-out-of-stock";
      badge.textContent = "Stok Habis";
      actions.append(badge);
    }

    body.append(name, price, actions);
    card.append(media, body);
    (idx % 2 === 0 ? colLeft : colRight).append(card);
  });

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
  button.className = index >= DEFER_RENDER_AFTER ? "ootd-card is-deferred" : "ootd-card";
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
  codeEl.setAttribute("translate", "no");
  codeEl.textContent = code;

  const titleEl = document.createElement("p");
  titleEl.className = "ootd-title";
  titleEl.textContent = entry.title;

  overlay.append(codeEl, titleEl);
  button.append(img, overlay);
  button.addEventListener("click", () => openOotdModal(entry));

  return button;
}

function updateLoadMoreUI() {
  if (!loadMoreWrap || !loadMoreBtn) return;
  const remaining = filteredEntries.length - renderedCount;
  if (remaining > 0) {
    loadMoreWrap.hidden = false;
    loadMoreBtn.textContent = `Muat Lebih Banyak (${remaining} lagi)`;
  } else {
    loadMoreWrap.hidden = true;
  }
}

function appendNextBatch() {
  if (renderedCount >= filteredEntries.length) return;
  const end = Math.min(renderedCount + PAGE_SIZE, filteredEntries.length);
  const fragment = document.createDocumentFragment();
  for (let i = renderedCount; i < end; i++) {
    fragment.append(createCard(filteredEntries[i], i));
  }
  gridEl.append(fragment);
  renderedCount = end;
  updateLoadMoreUI();
}

function renderEmptySuggestions() {
  if (!emptySuggestionsEl) return;
  const sample = catalogData.slice(0, 3);
  if (sample.length === 0) {
    emptySuggestionsEl.hidden = true;
    return;
  }
  emptySuggestionsEl.replaceChildren();
  const label = document.createElement("span");
  label.className = "suggestion-label";
  label.textContent = "Coba kode:";
  emptySuggestionsEl.append(label);

  for (const entry of sample) {
    const code = getSearchCode(entry);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "suggestion-chip";
    chip.setAttribute("translate", "no");
    chip.textContent = code;
    chip.addEventListener("click", () => {
      if (searchInput) searchInput.value = code;
      setActiveFilterUI("all");
      syncPersonaUrlParam("all");
      renderCatalog();
      openOotdModal(entry);
    });
    emptySuggestionsEl.append(chip);
  }
  emptySuggestionsEl.hidden = false;
}

function renderCatalog() {
  const rawQuery = searchInput?.value || "";
  const query = rawQuery.trim().toLowerCase();
  const normalizedQuery = normalizeToken(query);
  const compactQuery = normalizedQuery ? stripLeadingZeros(normalizedQuery) : "";

  if (clearSearchBtn) {
    clearSearchBtn.hidden = rawQuery.length === 0;
  }

  filteredEntries = catalogData.filter((entry) => {
    const matchesCharacter = activeFilter === "all" || entry.character === activeFilter;
    if (!matchesCharacter) return false;
    if (!query) return true;

    if (entry._haystack.includes(query)) return true;

    if (normalizedQuery) {
      if (entry._codeTokens.some((tok) => tok.includes(normalizedQuery))) return true;
      if (entry._compactTokens.some((tok) => tok === compactQuery)) return true;
    }

    return false;
  });

  renderedCount = 0;
  gridEl.replaceChildren();
  gridEl.setAttribute("aria-busy", "false");
  appendNextBatch();

  const isFiltered = Boolean(query) || activeFilter !== "all";
  if (resultsBar && resultsText) {
    if (isFiltered && filteredEntries.length > 0) {
      resultsBar.hidden = false;
      const parts = [`${filteredEntries.length} outfit`];
      if (activeFilter !== "all") parts.push(activeFilter);
      if (query) parts.push(`“${rawQuery.trim()}”`);
      resultsText.textContent = `Menampilkan ${parts.join(" · ")}`;
    } else {
      resultsBar.hidden = true;
    }
  }

  emptyEl.hidden = filteredEntries.length > 0;
  if (filteredEntries.length === 0) {
    if (emptyMessageEl) {
      emptyMessageEl.textContent = query
        ? `Tidak ada outfit yang cocok untuk “${rawQuery.trim()}”.`
        : `Belum ada outfit untuk ${activeFilter}.`;
    }
    renderEmptySuggestions();
  }
}

function resetFilters() {
  clearTimeout(searchDebounceTimer);
  if (searchInput) searchInput.value = "";
  setActiveFilterUI("all");
  syncPersonaUrlParam("all");
  renderCatalog();
}

for (const btn of filterButtons) {
  btn.addEventListener("click", () => {
    clearTimeout(searchDebounceTimer);
    const nextFilter = btn.dataset.filter || "all";
    setActiveFilterUI(nextFilter);
    syncPersonaUrlParam(nextFilter);
    renderCatalog();
  });
}

searchInput?.addEventListener("input", () => {
  if (clearSearchBtn) {
    clearSearchBtn.hidden = searchInput.value.length === 0;
  }
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(renderCatalog, SEARCH_DEBOUNCE_MS);
});

clearSearchBtn?.addEventListener("click", () => {
  clearTimeout(searchDebounceTimer);
  if (searchInput) {
    searchInput.value = "";
    searchInput.focus();
  }
  renderCatalog();
});

resetFilterBtn?.addEventListener("click", resetFilters);
loadMoreBtn?.addEventListener("click", appendNextBatch);

// Infinite scroll otomatis saat pengunjung mendekati akhir grid
if (scrollSentinel && "IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        appendNextBatch();
      }
    },
    { rootMargin: "320px 0px" }
  );
  observer.observe(scrollSentinel);
}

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
    return (
      entry._codeTokens.includes(normTarget) ||
      entry._compactTokens.includes(compactTarget)
    );
  });
}

async function init() {
  try {
    // Biarkan CDN Vercel + ETag browser mengelola cache (otomatis fresh di setiap deploy baru)
    const response = await fetch("./data/catalog.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const raw = await response.json();
    catalogData = indexCatalog(raw);

    const params = new URLSearchParams(window.location.search);
    const personaParam = params.get("persona");
    if (personaParam) {
      const matchedPersona = [...VALID_PERSONAS].find(
        (p) => p.toLowerCase() === personaParam.trim().toLowerCase()
      );
      if (matchedPersona) {
        setActiveFilterUI(matchedPersona);
      }
    }

    renderCatalog();

    // Dukungan deep-link: ?code=milla001, ?code=milla1, ?id=milla_001
    const targetParam = params.get("code") || params.get("id");
    if (targetParam) {
      const match = findByDeepLinkParam(targetParam);
      if (match) openOotdModal(match);
    }
  } catch (error) {
    gridEl.replaceChildren();
    gridEl.setAttribute("aria-busy", "false");
    emptyEl.hidden = false;
    if (emptyMessageEl) {
      emptyMessageEl.textContent = "Gagal memuat katalog. Coba muat ulang halaman ini.";
    }
    console.error("Catalog load error:", error);
  }
}

init();

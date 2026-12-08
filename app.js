import { APP_CONFIG } from "./config.js";
import { ensureStoryFontLoaded, generateStoryImage } from "./story-generator.js";

// ۳۲ حرف الفبای فارسی در چیدمان ۲ ردیف ۱۶تایی (حرف «ا» شامل «آ» نیز هست)
const GRID_LETTERS = [
  "ا", "ب", "پ", "ت", "ث", "ج", "چ", "ح", "خ", "د", "ذ", "ر", "ز", "ژ", "س", "ش",
  "ص", "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ک", "گ", "ل", "م", "ن", "و", "ه", "ی",
];

const SORT_ALPHABET = ["آ", ...GRID_LETTERS];
const CHAR_ORDER = Object.fromEntries(SORT_ALPHABET.map((ch, i) => [ch, i + 1]));

const state = {
  poems: [],
  sourceMode: "loading", // "api" | "fallback"
  activeTab: "poems",    // "poems" | "poets"
  poetGroup: "all",      // "all" | "prolific" | "few" | "unknown"
  poetTableSearch: "",
  filters: {
    search: "",
    poet: "",
    startLetter: "",
    endLetter: "",
  },
  pendingAdminCallback: null,
  activeStoryObjectUrl: null,
};

const els = {
  dataSourceBadge: document.getElementById("dataSourceBadge"),
  tokenSettingsBtn: document.getElementById("tokenSettingsBtn"),
  openAddModalBtn: document.getElementById("openAddModalBtn"),
  searchInput: document.getElementById("searchInput"),
  poetPillBtn: document.getElementById("poetPillBtn"),
  startPillBtn: document.getElementById("startPillBtn"),
  endPillBtn: document.getElementById("endPillBtn"),
  startLetterGrid: document.getElementById("startLetterGrid"),
  endLetterGrid: document.getElementById("endLetterGrid"),
  resultsSummary: document.getElementById("resultsSummary"),
  resetFiltersBtn: document.getElementById("resetFiltersBtn"),
  refreshBtn: document.getElementById("refreshBtn"),

  tabPoemsBtn: document.getElementById("tabPoemsBtn"),
  tabPoetsBtn: document.getElementById("tabPoetsBtn"),
  tabPoemsCount: document.getElementById("tabPoemsCount"),
  tabPoetsCount: document.getElementById("tabPoetsCount"),
  poemsView: document.getElementById("poemsView"),
  poetsView: document.getElementById("poetsView"),

  poemsGrid: document.getElementById("poemsGrid"),
  emptyState: document.getElementById("emptyState"),
  emptyResetBtn: document.getElementById("emptyResetBtn"),

  poetGroupTabs: document.getElementById("poetGroupTabs"),
  poetTableSearch: document.getElementById("poetTableSearch"),
  poetsTableBody: document.getElementById("poetsTableBody"),
  poetsEmptyState: document.getElementById("poetsEmptyState"),

  addPoemModal: document.getElementById("addPoemModal"),
  addPoemForm: document.getElementById("addPoemForm"),
  newPoetInput: document.getElementById("newPoetInput"),
  poetsDatalist: document.getElementById("poetsDatalist"),
  addLineFieldBtn: document.getElementById("addLineFieldBtn"),
  newLinesContainer: document.getElementById("newLinesContainer"),
  submitAddPoemBtn: document.getElementById("submitAddPoemBtn"),

  tokenModal: document.getElementById("tokenModal"),
  tokenForm: document.getElementById("tokenForm"),
  adminTokenInput: document.getElementById("adminTokenInput"),
  clearTokenBtn: document.getElementById("clearTokenBtn"),

  storyModal: document.getElementById("storyModal"),
  storyPreviewImg: document.getElementById("storyPreviewImg"),
  storyFileLabel: document.getElementById("storyFileLabel"),
  storyDownloadLink: document.getElementById("storyDownloadLink"),

  toastContainer: document.getElementById("toastContainer"),
};

function toPersianDigits(val) {
  return String(val).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

/**
 * Normalizes Persian text for search matching (unifies Arabic Yeh/Kaf, Alef forms,
 * strips diacritics, tatweel, and ZWNJ).
 */
function normalizeForSearch(text) {
  return String(text || "")
    .replace(/\u064a|\u0649/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/\u06c0|\u0629/g, "ه")
    .replace(/[آأإ]/g, "ا")
    .replace(/[\u064b-\u065f\u0670\u0640\u0654]/g, "")
    .replace(/\u200c/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalizes letters for start/end matching against the 32-letter grid (`آ` maps to `ا`).
 */
function normalizeLetterChar(ch) {
  if (!ch) return "";
  return ch
    .replace(/\u064a|\u0649/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/\u06c0|\u0629/g, "ه")
    .replace(/[آأإ]/g, "ا");
}

function getPoemEdgeLetters(lines) {
  if (!Array.isArray(lines) || lines.length === 0) {
    return { start: "", end: "" };
  }
  const cleanEdge = (str) =>
    normalizeLetterChar(String(str || ""))
      .replace(/[\u064b-\u065f\u0670\u0640\u0654\u200c]/g, "")
      .replace(/^[^\u0621-\u06cc]+|[^\u0621-\u06cc]+$/g, "");

  const firstClean = cleanEdge(lines[0]);
  const lastClean = cleanEdge(lines[lines.length - 1]);

  return {
    start: firstClean ? firstClean[0] : "",
    end: lastClean ? lastClean[lastClean.length - 1] : "",
  };
}

function comparePersian(a, b) {
  const strip = (s) => String(s || "").replace(/[\u200c\u0654\u064e\u064f\u0650\u0651\u0652]/g, "");
  const sa = strip(a);
  const sb = strip(b);
  const len = Math.min(sa.length, sb.length);

  for (let i = 0; i < len; i++) {
    if (sa[i] === sb[i]) continue;
    const oa = sa[i] === " " ? 0 : (CHAR_ORDER[sa[i]] || 1000 + sa[i].charCodeAt(0));
    const ob = sb[i] === " " ? 0 : (CHAR_ORDER[sb[i]] || 1000 + sb[i].charCodeAt(0));
    if (oa !== ob) return oa - ob;
  }
  return sa.length - sb.length;
}

function sortPoemsList(list) {
  return [...list].sort((a, b) => comparePersian(a.poet, b.poet) || (Number(a.id) - Number(b.id)));
}

function showToast(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " is-error" : ""}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4000);
}

function hasConfiguredApiUrl() {
  const url = String(APP_CONFIG.WEB_APP_URL || "").trim();
  return Boolean(url && !url.includes("YOUR_") && /^https?:\/\//i.test(url));
}

function updateDataSourceBadge(mode) {
  state.sourceMode = mode;
  els.dataSourceBadge.classList.remove("is-online", "is-fallback");
  if (mode === "api") {
    els.dataSourceBadge.textContent = "متصل به Google Sheet";
    els.dataSourceBadge.classList.add("is-online");
  } else {
    els.dataSourceBadge.textContent = "حالت آفلاین (poems.json)";
    els.dataSourceBadge.classList.add("is-fallback");
  }
}

async function loadPoems() {
  els.resultsSummary.textContent = "در حال دریافت ابیات...";

  if (hasConfiguredApiUrl()) {
    try {
      const response = await fetch(APP_CONFIG.WEB_APP_URL, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      const rawPoems = Array.isArray(data) ? data : data.poems;
      if (!Array.isArray(rawPoems)) {
        throw new Error(data.error || "ساختار پاسخ سرور معتبر نیست.");
      }
      state.poems = sortPoemsList(rawPoems);
      updateDataSourceBadge("api");
      refreshAllViews();
      return;
    } catch (err) {
      console.warn("API fetch failed, falling back to local poems.json:", err);
      showToast("اتصال به Google Apps Script برقرار نشد؛ نسخه محلی نمایش داده می‌شود.", true);
    }
  }

  try {
    const res = await fetch(APP_CONFIG.FALLBACK_DATA_URL);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const localPoems = await res.json();
    state.poems = sortPoemsList(Array.isArray(localPoems) ? localPoems : []);
    updateDataSourceBadge("fallback");
    refreshAllViews();
  } catch (err) {
    els.resultsSummary.textContent = "خطا در بارگذاری ابیات";
    showToast(`بارگذاری داده‌ها ناموفق بود: ${err.message}`, true);
  }
}

function buildAlphabetGrids() {
  const renderGrid = (container, type) => {
    container.innerHTML = "";
    for (const letter of GRID_LETTERS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "letter-cell";
      btn.dataset.letter = letter;
      btn.textContent = letter;
      btn.title = letter === "ا" ? "ا / آ" : letter;
      btn.addEventListener("click", () => {
        if (type === "start") {
          state.filters.startLetter = state.filters.startLetter === letter ? "" : letter;
        } else {
          state.filters.endLetter = state.filters.endLetter === letter ? "" : letter;
        }
        if (state.activeTab !== "poems") {
          setActiveTab("poems");
        }
        syncFilterControlsUI();
        renderPoems();
      });
      container.appendChild(btn);
    }
  };

  renderGrid(els.startLetterGrid, "start");
  renderGrid(els.endLetterGrid, "end");
}

function syncFilterControlsUI() {
  const { poet, startLetter, endLetter } = state.filters;

  els.startLetterGrid.querySelectorAll(".letter-cell").forEach((cell) => {
    cell.classList.toggle("is-selected", cell.dataset.letter === startLetter);
  });
  els.endLetterGrid.querySelectorAll(".letter-cell").forEach((cell) => {
    cell.classList.toggle("is-selected", cell.dataset.letter === endLetter);
  });

  els.poetPillBtn.textContent = poet ? `شاعر: ${poet} ×` : "شاعر: همه";
  els.poetPillBtn.classList.toggle("is-active", Boolean(poet));

  els.startPillBtn.textContent = startLetter ? `آغازین: ${startLetter}` : "آغازین: همه";
  els.startPillBtn.classList.toggle("is-active", Boolean(startLetter));

  els.endPillBtn.textContent = endLetter ? `پایانی: ${endLetter}` : "پایانی: همه";
  els.endPillBtn.classList.toggle("is-active", Boolean(endLetter));
}

function getPoetsDirectoryData() {
  const map = new Map();
  for (const poem of state.poems) {
    const poet = poem.poet || "نامشخص";
    if (!map.has(poet)) {
      map.set(poet, {
        poet,
        count: 0,
        sample: (poem.lines && poem.lines[0]) || "",
      });
    }
    map.get(poet).count += 1;
  }

  return [...map.values()].sort((a, b) => comparePersian(a.poet, b.poet));
}

function populatePoetsDatalist() {
  const poets = getPoetsDirectoryData();
  els.poetsDatalist.innerHTML = "";
  for (const item of poets) {
    if (item.poet !== "نامشخص") {
      const opt = document.createElement("option");
      opt.value = item.poet;
      els.poetsDatalist.appendChild(opt);
    }
  }
  if (state.filters.poet && !poets.some((p) => p.poet === state.filters.poet)) {
    state.filters.poet = "";
  }
  els.tabPoetsCount.textContent = toPersianDigits(poets.length);
}

function renderPoetsTable() {
  const allPoets = getPoetsDirectoryData();
  const query = normalizeForSearch(state.poetTableSearch);

  const filteredPoets = allPoets.filter((item) => {
    if (state.poetGroup === "prolific" && item.count < 5) return false;
    if (state.poetGroup === "few" && (item.count >= 5 || item.poet === "نامشخص" || item.poet === "لاادری")) return false;
    if (state.poetGroup === "unknown" && item.poet !== "نامشخص" && item.poet !== "لاادری") return false;

    if (query && !normalizeForSearch(item.poet).includes(query)) return false;
    return true;
  });

  els.poetsTableBody.innerHTML = "";
  els.poetsEmptyState.hidden = filteredPoets.length > 0;

  const fragment = document.createDocumentFragment();
  filteredPoets.forEach((item, idx) => {
    const tr = document.createElement("tr");
    if (state.filters.poet === item.poet) {
      tr.classList.add("is-selected");
    }

    const tdRow = document.createElement("td");
    tdRow.className = "col-row";
    tdRow.textContent = toPersianDigits(idx + 1);

    const tdName = document.createElement("td");
    tdName.className = "col-name";
    tdName.textContent = item.poet;

    const tdSample = document.createElement("td");
    tdSample.className = "col-sample";
    tdSample.textContent = item.sample;

    const tdCount = document.createElement("td");
    tdCount.className = "col-count";
    tdCount.textContent = `${toPersianDigits(item.count)} مورد`;

    const tdArrow = document.createElement("td");
    tdArrow.className = "col-arrow";
    tdArrow.textContent = "←";

    tr.append(tdRow, tdName, tdSample, tdCount, tdArrow);
    tr.addEventListener("click", () => {
      state.filters.poet = item.poet;
      syncFilterControlsUI();
      setActiveTab("poems");
      renderPoems();
    });

    fragment.appendChild(tr);
  });

  els.poetsTableBody.appendChild(fragment);
}

function setActiveTab(tabName) {
  state.activeTab = tabName;
  const isPoems = tabName === "poems";
  els.tabPoemsBtn.classList.toggle("is-active", isPoems);
  els.tabPoemsBtn.setAttribute("aria-selected", String(isPoems));
  els.tabPoetsBtn.classList.toggle("is-active", !isPoems);
  els.tabPoetsBtn.setAttribute("aria-selected", String(!isPoems));

  els.poemsView.hidden = !isPoems;
  els.poetsView.hidden = isPoems;

  if (!isPoems) {
    renderPoetsTable();
  }
}

function getFilteredPoems() {
  const queryNorm = normalizeForSearch(state.filters.search);
  const queryCompact = queryNorm.replace(/\s+/g, "");
  const { poet, startLetter, endLetter } = state.filters;

  return state.poems.filter((poem) => {
    if (poet && (poem.poet || "نامشخص") !== poet) {
      return false;
    }

    if (startLetter || endLetter) {
      const edges = getPoemEdgeLetters(poem.lines);
      if (startLetter && edges.start !== startLetter) return false;
      if (endLetter && edges.end !== endLetter) return false;
    }

    if (queryNorm) {
      const hay = normalizeForSearch(`${poem.poet || ""} ${(poem.lines || []).join(" ")}`);
      const hayCompact = hay.replace(/\s+/g, "");
      if (!hay.includes(queryNorm) && !hayCompact.includes(queryCompact)) {
        return false;
      }
    }

    return true;
  });
}

function renderPoems() {
  const filtered = getFilteredPoems();
  const hasActiveFilter = Boolean(
    state.filters.search.trim() ||
    state.filters.poet ||
    state.filters.startLetter ||
    state.filters.endLetter
  );

  els.resetFiltersBtn.hidden = !hasActiveFilter;
  els.tabPoemsCount.textContent = toPersianDigits(filtered.length);
  els.resultsSummary.textContent = `نمایش ${toPersianDigits(filtered.length)} از ${toPersianDigits(state.poems.length)} شعر`;

  els.poemsGrid.innerHTML = "";
  els.emptyState.hidden = filtered.length > 0;

  const fragment = document.createDocumentFragment();
  for (const poem of filtered) {
    fragment.appendChild(createPoemCard(poem));
  }
  els.poemsGrid.appendChild(fragment);
}

function refreshAllViews() {
  populatePoetsDatalist();
  syncFilterControlsUI();
  renderPoems();
  if (state.activeTab === "poets") {
    renderPoetsTable();
  }
}

function createPoemCard(poem) {
  const card = document.createElement("article");
  card.className = "poem-card";
  card.dataset.id = String(poem.id);

  const linesBox = document.createElement("div");
  linesBox.className = "poem-lines";
  for (const line of poem.lines || []) {
    const p = document.createElement("p");
    p.className = "poem-line";
    p.textContent = line;
    linesBox.appendChild(p);
  }

  const footer = document.createElement("div");
  footer.className = "poem-card-footer";

  const meta = document.createElement("div");
  meta.className = "poem-meta";

  const poetBtn = document.createElement("button");
  poetBtn.type = "button";
  poetBtn.className = "poet-chip";
  poetBtn.textContent = poem.poet || "نامشخص";
  poetBtn.title = "فیلتر بر اساس این شاعر";
  poetBtn.addEventListener("click", () => {
    state.filters.poet = state.filters.poet === poetBtn.textContent ? "" : poetBtn.textContent;
    syncFilterControlsUI();
    renderPoems();
  });

  const idLabel = document.createElement("span");
  idLabel.className = "poem-id";
  idLabel.textContent = `#${poem.id}`;

  meta.append(poetBtn, idLabel);

  const actions = document.createElement("div");
  actions.className = "card-actions";

  const storyBtn = document.createElement("button");
  storyBtn.type = "button";
  storyBtn.className = "btn btn-ghost btn-sm";
  storyBtn.textContent = "ساخت استوری / دانلود";
  storyBtn.addEventListener("click", () => handleGenerateStory(poem, storyBtn));

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "btn btn-danger-ghost btn-sm";
  deleteBtn.textContent = "حذف";
  deleteBtn.addEventListener("click", () => handleDeletePoem(poem, deleteBtn));

  actions.append(storyBtn, deleteBtn);
  footer.append(meta, actions);
  card.append(linesBox, footer);

  return card;
}

async function handleGenerateStory(poem, triggerBtn) {
  const prevText = triggerBtn.textContent;
  triggerBtn.disabled = true;
  triggerBtn.textContent = "در حال ساخت...";

  try {
    const { dataUrl, filename } = await generateStoryImage(poem);

    if (state.activeStoryObjectUrl) {
      URL.revokeObjectURL(state.activeStoryObjectUrl);
    }
    state.activeStoryObjectUrl = dataUrl;

    els.storyPreviewImg.src = dataUrl;
    els.storyFileLabel.textContent = filename;
    els.storyDownloadLink.href = dataUrl;
    els.storyDownloadLink.download = filename;

    openModal("storyModal");

    const autoLink = document.createElement("a");
    autoLink.href = dataUrl;
    autoLink.download = filename;
    document.body.appendChild(autoLink);
    autoLink.click();
    autoLink.remove();

    showToast("استوری با موفقیت ساخته و دانلود شد.");
  } catch (err) {
    showToast(`خطا در ساخت استوری: ${err.message}`, true);
  } finally {
    triggerBtn.disabled = false;
    triggerBtn.textContent = prevText;
  }
}

function getStoredToken() {
  return String(localStorage.getItem(APP_CONFIG.ADMIN_TOKEN_STORAGE_KEY) || "").trim();
}

function requestAdminTokenThen(callback) {
  const existing = getStoredToken();
  if (existing) {
    callback(existing);
    return;
  }
  state.pendingAdminCallback = callback;
  els.adminTokenInput.value = "";
  openModal("tokenModal");
  els.adminTokenInput.focus();
}

async function postToAppsScript(payload) {
  if (!hasConfiguredApiUrl()) {
    throw new Error("آدرس Web App در فایل config.js تنظیم نشده است.");
  }

  const response = await fetch(APP_CONFIG.WEB_APP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const result = await response.json();
  if (!result.ok) {
    if (String(result.error || "").toLowerCase().includes("unauthorized")) {
      localStorage.removeItem(APP_CONFIG.ADMIN_TOKEN_STORAGE_KEY);
    }
    throw new Error(result.error || "عملیات در سرور انجام نشد.");
  }
  return result;
}

async function handleDeletePoem(poem, triggerBtn) {
  if (!hasConfiguredApiUrl()) {
    showToast("برای حذف، ابتدا آدرس Web App را در config.js قرار دهید.", true);
    return;
  }

  const confirmed = window.confirm(`آیا از حذف شعر شماره ${poem.id} مطمئن هستید؟`);
  if (!confirmed) return;

  requestAdminTokenThen(async (token) => {
    triggerBtn.disabled = true;
    try {
      await postToAppsScript({
        action: "delete",
        token,
        id: poem.id,
      });
      state.poems = state.poems.filter((p) => String(p.id) !== String(poem.id));
      refreshAllViews();
      showToast(`شعر شماره ${poem.id} حذف شد.`);
    } catch (err) {
      showToast(`خطا در حذف: ${err.message}`, true);
    } finally {
      triggerBtn.disabled = false;
    }
  });
}

function createLineInputRow(value = "", index = 1) {
  const row = document.createElement("div");
  row.className = "line-input-row";

  const input = document.createElement("input");
  input.type = "text";
  input.name = "poemLine";
  input.value = value;
  input.placeholder = `مصرع ${index}`;
  if (index === 1) input.required = true;

  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "icon-btn";
  removeBtn.textContent = "−";
  removeBtn.title = "حذف این مصرع";
  removeBtn.addEventListener("click", () => {
    if (els.newLinesContainer.children.length <= 1) return;
    row.remove();
    refreshLineInputPlaceholders();
  });

  row.append(input, removeBtn);
  return row;
}

function refreshLineInputPlaceholders() {
  const rows = [...els.newLinesContainer.querySelectorAll(".line-input-row")];
  rows.forEach((row, idx) => {
    const input = row.querySelector("input");
    const btn = row.querySelector("button");
    input.placeholder = `مصرع ${idx + 1}`;
    input.required = idx === 0;
    btn.disabled = rows.length <= 1;
  });
  els.addLineFieldBtn.disabled = rows.length >= 4;
}

function resetAddForm() {
  els.newPoetInput.value = "";
  els.newLinesContainer.innerHTML = "";
  els.newLinesContainer.appendChild(createLineInputRow("", 1));
  els.newLinesContainer.appendChild(createLineInputRow("", 2));
  refreshLineInputPlaceholders();
}

function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.hidden = false;
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.hidden = true;
}

function resetFilters() {
  state.filters = { search: "", poet: "", startLetter: "", endLetter: "" };
  els.searchInput.value = "";
  syncFilterControlsUI();
  renderPoems();
  if (state.activeTab === "poets") {
    renderPoetsTable();
  }
}

function bindEvents() {
  els.searchInput.addEventListener("input", (e) => {
    state.filters.search = e.target.value;
    if (state.activeTab !== "poems" && state.filters.search.trim()) {
      setActiveTab("poems");
    }
    renderPoems();
  });

  els.poetPillBtn.addEventListener("click", () => {
    if (state.filters.poet) {
      state.filters.poet = "";
      syncFilterControlsUI();
      renderPoems();
      if (state.activeTab === "poets") renderPoetsTable();
    } else {
      setActiveTab(state.activeTab === "poets" ? "poems" : "poets");
    }
  });

  els.startPillBtn.addEventListener("click", () => {
    if (!state.filters.startLetter) return;
    state.filters.startLetter = "";
    syncFilterControlsUI();
    renderPoems();
  });

  els.endPillBtn.addEventListener("click", () => {
    if (!state.filters.endLetter) return;
    state.filters.endLetter = "";
    syncFilterControlsUI();
    renderPoems();
  });

  els.tabPoemsBtn.addEventListener("click", () => setActiveTab("poems"));
  els.tabPoetsBtn.addEventListener("click", () => setActiveTab("poets"));

  els.poetGroupTabs.querySelectorAll(".group-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.poetGroup = pill.dataset.poetGroup || "all";
      els.poetGroupTabs.querySelectorAll(".group-pill").forEach((p) => {
        p.classList.toggle("is-active", p === pill);
      });
      renderPoetsTable();
    });
  });

  els.poetTableSearch.addEventListener("input", (e) => {
    state.poetTableSearch = e.target.value;
    renderPoetsTable();
  });

  els.resetFiltersBtn.addEventListener("click", resetFilters);
  els.emptyResetBtn.addEventListener("click", resetFilters);
  els.refreshBtn.addEventListener("click", loadPoems);

  els.openAddModalBtn.addEventListener("click", () => {
    resetAddForm();
    openModal("addPoemModal");
    els.newPoetInput.focus();
  });

  els.addLineFieldBtn.addEventListener("click", () => {
    const count = els.newLinesContainer.children.length;
    if (count >= 4) return;
    els.newLinesContainer.appendChild(createLineInputRow("", count + 1));
    refreshLineInputPlaceholders();
  });

  els.addPoemForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!hasConfiguredApiUrl()) {
      showToast("برای افزودن شعر، ابتدا آدرس Web App را در config.js قرار دهید.", true);
      return;
    }

    const lines = [...els.newLinesContainer.querySelectorAll("input")]
      .map((inp) => inp.value.trim())
      .filter(Boolean)
      .slice(0, 4);

    if (lines.length === 0) {
      showToast("حداقل یک مصرع وارد کنید.", true);
      return;
    }

    const poet = els.newPoetInput.value.trim() || "نامشخص";

    requestAdminTokenThen(async (token) => {
      els.submitAddPoemBtn.disabled = true;
      els.submitAddPoemBtn.textContent = "در حال ثبت...";
      try {
        const res = await postToAppsScript({
          action: "add",
          token,
          poet,
          lines,
          source_file: "",
        });
        state.poems = sortPoemsList([...state.poems, res.poem]);
        refreshAllViews();
        closeModal("addPoemModal");
        showToast("شعر جدید با موفقیت در شیت ثبت شد.");
      } catch (err) {
        showToast(`خطا در ثبت شعر: ${err.message}`, true);
      } finally {
        els.submitAddPoemBtn.disabled = false;
        els.submitAddPoemBtn.textContent = "ثبت در شیت";
      }
    });
  });

  els.tokenSettingsBtn.addEventListener("click", () => {
    state.pendingAdminCallback = null;
    els.adminTokenInput.value = getStoredToken();
    openModal("tokenModal");
    els.adminTokenInput.focus();
  });

  els.tokenForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const token = els.adminTokenInput.value.trim();
    if (!token) {
      showToast("لطفاً توکن معتبر وارد کنید.", true);
      return;
    }
    localStorage.setItem(APP_CONFIG.ADMIN_TOKEN_STORAGE_KEY, token);
    closeModal("tokenModal");
    showToast("توکن مدیر ذخیره شد.");

    if (typeof state.pendingAdminCallback === "function") {
      const cb = state.pendingAdminCallback;
      state.pendingAdminCallback = null;
      cb(token);
    }
  });

  els.clearTokenBtn.addEventListener("click", () => {
    localStorage.removeItem(APP_CONFIG.ADMIN_TOKEN_STORAGE_KEY);
    els.adminTokenInput.value = "";
    state.pendingAdminCallback = null;
    closeModal("tokenModal");
    showToast("توکن مدیر از مرورگر پاک شد.");
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeModal(btn.getAttribute("data-close-modal"));
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        backdrop.hidden = true;
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop").forEach((m) => {
        m.hidden = true;
      });
    }
  });
}

async function init() {
  buildAlphabetGrids();
  bindEvents();
  ensureStoryFontLoaded().catch(() => {});
  await loadPoems();
}

init();

/* BBC Sounds Podcast Recommendation System — Full-Featured Web Client */
(() => {
  const { t, setLanguage } = window.BBCI18n;
  const { launchGameModal } = window.BBCGames;
  const Anim = window.BBCAnim;

  const NAV_TABS = [
    "Home",
    "Genres",
    "For you",
    "Favourites",
    "Downloads",
    "History",
    "Ratings",
    "Report",
    "Settings",
  ];

  const PODCASTS_PER_PAGE = 24;

  const PREMADE_AVATARS = [
    ["default", "Classic"],
    ["vinyl", "Vinyl"],
    ["headphones", "Studio"],
    ["mic", "Host"],
    ["waves", "Waves"],
    ["owl", "Night Owl"],
    ["bot", "Bot"],
    ["sunset", "Sunset"],
  ];

  const GENRE_CIRCLE_COLOURS = [
    ["#b34d5b", "#8a2432", "#ff6b7d"],
    ["#2f8394", "#125c6b", "#5ce1f7"],
    ["#9c6b34", "#6e4619", "#ffbe6b"],
    ["#bd562e", "#8f3411", "#ff9466"],
    ["#64338a", "#3d165c", "#c88aff"],
    ["#2e5da8", "#163b78", "#6ea8ff"],
    ["#28857e", "#115953", "#5ef2e6"],
    ["#3a639c", "#1d3d6b", "#82b4f5"],
    ["#7334b5", "#48167d", "#be85ff"],
    ["#a82f70", "#731547", "#ff7ac1"],
    ["#2d8748", "#155c2a", "#66ed91"],
    ["#2e809e", "#15556e", "#73dbfa"],
  ];

  const state = {
    sessionToken: localStorage.getItem("bbc_session_token") || "",
    user: null,
    genresCatalog: [],
    allGenres: [],
    activeTab: "Home",
    lastNonDetailTab: "Home",
    activeDetailPodcast: null, // full podcast object when on Programme details
    detailOrigin: null,        // { type: 'card' | 'mini_bar', pid, scrollTop }
    transitionActive: false,
    searchQuery: "",
    armedEasterEgg: null,
    bbcClickLog: {},
    cooldownTimer: null,
    paginationMemory: {},
    tabOrderCache: {},
    showcaseSpec: null,        // { mode, action, podcastId, ghostCard, returnTab, returnDetailId, showDownloadNotice }
  };

  // --- DOM References ---
  const loginView = document.getElementById("login-view");
  const appShell = document.getElementById("app-shell");
  const viewportArea = document.getElementById("viewport-area");
  const navContainer = document.getElementById("main-nav");
  const mainScroll = document.getElementById("main-scroll");
  const pageStage = document.getElementById("page-stage");
  const searchInput = document.getElementById("global-search-input");
  const clearSearchBtn = document.getElementById("clear-search-btn");
  const signOutBtn = document.getElementById("sign-out-btn");
  const miniBar = document.getElementById("mini-bar");
  const miniBarClickZone = document.getElementById("mini-bar-click-zone");
  const miniBarCover = document.getElementById("mini-bar-cover");
  const miniBarTitle = document.getElementById("mini-bar-title");
  const miniBarSub = document.getElementById("mini-bar-subtitle");
  const miniBarNotice = document.getElementById("mini-bar-notice");
  const miniBarPlayBtn = document.getElementById("mini-bar-play-btn");
  const miniBarDismissBtn = document.getElementById("mini-bar-dismiss-btn");
  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalCard = document.getElementById("modal-card");
  const heroLayer = document.getElementById("hero-layer");
  const loginCurtain = document.getElementById("login-curtain");
  const genreCurtain = document.getElementById("genre-curtain");
  const vinylCanvas = document.getElementById("vinyl-canvas");
  const vinylFxCanvas = document.getElementById("vinyl-fx-canvas");

  function isReducedMotion() {
    return Boolean(state.user?.accessibility?.reduced_motion);
  }

  const vinylCtrl = Anim.createVinylController(vinylCanvas, vinylFxCanvas, isReducedMotion);

  // --- Utility Helpers ---

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function speak(text) {
    if (!state.user?.accessibility?.screen_reader || !text) return;
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(String(text));
      utter.lang = state.user.accessibility.language === "cy" ? "cy-GB" : "en-GB";
      utter.rate = 1.04;
      window.speechSynthesis.speak(utter);
    } catch (_e) {
      /* ignore */
    }
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && typeof options.body === "object") {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.body);
    }
    if (state.sessionToken) {
      headers["X-Session-Token"] = state.sessionToken;
    }
    const res = await fetch(path, {
      credentials: "same-origin",
      ...options,
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function applyAccessibilityToDOM(acc) {
    const a = acc || {
      text_scale: 1.0,
      theme: "dark",
      language: "en",
      reduced_motion: false,
      screen_reader: false,
    };
    document.documentElement.setAttribute("data-theme", a.theme || "dark");
    document.documentElement.style.setProperty("--text-scale", String(a.text_scale || 1));
    document.documentElement.classList.toggle("reduced-motion", Boolean(a.reduced_motion));
    setLanguage(a.language || "en");
    searchInput.placeholder = t("Search programmes...");
    signOutBtn.textContent = t("Sign out");
    miniBarPlayBtn.textContent = t("▶  Play");
    miniBarDismissBtn.textContent = t("Dismiss");
  }

  function passwordStrength(pw) {
    const s = String(pw || "");
    if (!s) return { text: "", color: "var(--text-gray)" };
    let score = 0;
    if (s.length >= 8) score++;
    if (s.length >= 12) score++;
    if (/[A-Z]/.test(s) && /[a-z]/.test(s)) score++;
    if (/\d/.test(s)) score++;
    if (/[^A-Za-z0-9]/.test(s)) score++;
    if (score <= 2 || s.length < 8) {
      return { text: "Strength: Weak  ·  Use 8+ chars, upper, lower & a number", color: "#ff6b6b" };
    }
    if (score === 3) {
      return { text: "Strength: Fair  ·  Meets policy (add length or a symbol to strengthen)", color: "#ffb347" };
    }
    return { text: "Strength: Strong", color: "#7ce38b" };
  }

  function renderCoverHTML(item) {
    const bg = esc(item.fallback_color || "#373e79");
    const glyph = esc(item.fallback_glyph || (item.category || "P").slice(0, 1).toUpperCase());
    if (item.cover_url) {
      return `<div class="podcast-cover" style="--fallback-bg:${bg}">
        <img src="${esc(item.cover_url)}" alt="${esc(item.title)}" crossorigin="anonymous"
             onerror="this.remove();this.parentElement.innerHTML='<div class=\\'podcast-cover-fallback\\'><div class=\\'podcast-cover-glyph\\'>${glyph}</div></div>';" />
      </div>`;
    }
    return `<div class="podcast-cover" style="--fallback-bg:${bg}">
      <div class="podcast-cover-fallback">
        <div class="podcast-cover-glyph">${glyph}</div>
      </div>
    </div>`;
  }

  function renderAvatarSVG(key = "default", size = 96, selected = false) {
    const valid = PREMADE_AVATARS.some(([k]) => k === key) ? key : "default";
    const bgMap = {
      default: "#55585e",
      vinyl: "#181a20",
      headphones: "#1e2a4a",
      mic: "#4f1d2e",
      waves: "#ff751f",
      owl: "#262147",
      bot: "#173c47",
      sunset: "#2a2042",
    };
    const bg = bgMap[valid];
    const ring = selected ? "var(--orange-accent)" : "#e7e8ea";
    const strokeW = selected ? 4.2 : 2.5;
    let inner = "";
    if (valid === "default") {
      inner = `<circle cx="50" cy="38" r="16" fill="#f4f4f5"/>
               <ellipse cx="50" cy="76" rx="27" ry="19" fill="#f4f4f5"/>`;
    } else if (valid === "vinyl") {
      inner = `<circle cx="50" cy="50" r="34" fill="none" stroke="#2f3440" stroke-width="1.5"/>
               <circle cx="50" cy="50" r="26" fill="none" stroke="#292d38" stroke-width="1.5"/>
               <circle cx="50" cy="50" r="17" fill="#ff751f" stroke="#ffffff" stroke-width="2"/>
               <circle cx="50" cy="50" r="5" fill="#111215" stroke="#ffffff" stroke-width="1.2"/>`;
    } else if (valid === "headphones") {
      inner = `<path d="M25 54 A25 25 0 0 1 75 54" fill="none" stroke="#f4f4f5" stroke-width="6.5" stroke-linecap="round"/>
               <rect x="20" y="48" width="12" height="22" rx="5" fill="#ff751f"/>
               <rect x="68" y="48" width="12" height="22" rx="5" fill="#ff751f"/>`;
    } else if (valid === "mic") {
      inner = `<rect x="38" y="22" width="24" height="34" rx="12" fill="#f4f4f5"/>
               <path d="M30 46 A20 20 0 0 0 70 46" fill="none" stroke="#ff751f" stroke-width="5" stroke-linecap="round"/>
               <line x1="50" y1="66" x2="50" y2="79" stroke="#f4f4f5" stroke-width="4.5" stroke-linecap="round"/>
               <line x1="38" y1="79" x2="62" y2="79" stroke="#f4f4f5" stroke-width="4.5" stroke-linecap="round"/>`;
    } else if (valid === "waves") {
      const hs = [18, 36, 50, 34, 20];
      inner = hs
        .map((h, idx) => {
          const x = 26 + idx * 12;
          return `<line x1="${x}" y1="${50 - h / 2}" x2="${x}" y2="${50 + h / 2}" stroke="#ffffff" stroke-width="6.5" stroke-linecap="round"/>`;
        })
        .join("");
    } else if (valid === "owl") {
      inner = `<polygon points="28,24 41,34 28,44" fill="#d8dcf0"/>
               <polygon points="72,24 59,34 72,44" fill="#d8dcf0"/>
               <circle cx="50" cy="54" r="23" fill="#d8dcf0"/>
               <circle cx="41" cy="50" r="7.5" fill="#262147"/><circle cx="59" cy="50" r="7.5" fill="#262147"/>
               <circle cx="41" cy="50" r="3.5" fill="#ffd166"/><circle cx="59" cy="50" r="3.5" fill="#ffd166"/>
               <polygon points="46,58 54,58 50,65" fill="#ff751f"/>`;
    } else if (valid === "bot") {
      inner = `<line x1="50" y1="19" x2="50" y2="29" stroke="#f4f4f5" stroke-width="4"/>
               <circle cx="50" cy="17" r="4.5" fill="#ff751f"/>
               <rect x="26" y="30" width="48" height="38" rx="10" fill="#d9eef2"/>
               <circle cx="40" cy="46" r="5" fill="#173c47"/><circle cx="60" cy="46" r="5" fill="#173c47"/>
               <rect x="38" y="57" width="24" height="4.5" rx="2" fill="#ff751f"/>`;
    } else if (valid === "sunset") {
      inner = `<circle cx="50" cy="47" r="20" fill="#ff751f"/>
               <rect x="14" y="55" width="72" height="32" fill="#1a132b"/>
               <line x1="26" y1="62" x2="74" y2="62" stroke="#ffd166" stroke-width="3" stroke-linecap="round"/>
               <line x1="34" y1="70" x2="66" y2="70" stroke="#ff914d" stroke-width="2.5" stroke-linecap="round"/>`;
    }
    return `<span class="avatar-svg-wrap" style="width:${size}px;height:${size}px">
      <svg viewBox="0 0 100 100" width="${size}" height="${size}">
        <defs><clipPath id="avClip-${valid}-${size}"><circle cx="50" cy="50" r="45"/></clipPath></defs>
        <circle cx="50" cy="50" r="45" fill="${bg}"/>
        <g clip-path="url(#avClip-${valid}-${size})">${inner}</g>
        <circle cx="50" cy="50" r="45" fill="none" stroke="${ring}" stroke-width="${strokeW}"/>
      </svg>
    </span>`;
  }

  let detailNoticeTimer = null;
  let miniNoticeTimer = null;

  function flashNotice(el, message, isMini = false) {
    if (!el) return;
    el.textContent = t(message);
    el.classList.add("visible");
    if (isMini) {
      clearTimeout(miniNoticeTimer);
      miniNoticeTimer = setTimeout(() => el.classList.remove("visible"), 1550);
    } else {
      clearTimeout(detailNoticeTimer);
      detailNoticeTimer = setTimeout(() => el.classList.remove("visible"), 1650);
    }
  }

  // --- Modals ---

  let activeModalCloseCb = null;

  function openModal(html, opts = {}) {
    modalCard.className = "modal-card" + (opts.wide ? " modal-card--wide" : "");
    modalCard.innerHTML = html;
    modalBackdrop.classList.remove("hidden");
    activeModalCloseCb = opts.onClose || null;
  }

  function closeModal() {
    modalBackdrop.classList.add("hidden");
    modalCard.innerHTML = "";
    if (activeModalCloseCb) {
      const fn = activeModalCloseCb;
      activeModalCloseCb = null;
      fn();
    }
  }

  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) closeModal();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modalBackdrop.classList.contains("hidden")) {
      closeModal();
    }
  });

  function confirmDialog(titleText, bodyText, confirmLabel, onConfirm) {
    openModal(
      `<h3 style="margin:0 0 6px;font-size:1.22rem;">${esc(t(titleText))}</h3>
       <p style="margin:0 0 18px;font-size:0.9rem;color:var(--text-gray);">${esc(t(bodyText))}</p>
       <div style="display:flex;gap:8px;justify-content:flex-end;">
         <button id="dlg-cancel" type="button" class="pill-btn pill-btn--compact">${esc(t("Cancel"))}</button>
         <button id="dlg-ok" type="button" class="pill-btn pill-btn--primary pill-btn--compact">${esc(t(confirmLabel))}</button>
       </div>`
    );
    document.getElementById("dlg-cancel").onclick = closeModal;
    document.getElementById("dlg-ok").onclick = async () => {
      closeModal();
      await onConfirm();
    };
  }

  // --- Genre Card Curtain Animation ---

  function animateGenreCurtain(cardEl, genreObj, applyFilter) {
    if (isReducedMotion() || !cardEl) {
      applyFilter();
      return;
    }
    const areaRect = viewportArea.getBoundingClientRect();
    const r = cardEl.getBoundingClientRect();
    genreCurtain.innerHTML = `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;padding:24px;text-align:center;">
      <div style="width:46px;height:38px;border-radius:8px;background:rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.2rem;margin-bottom:10px;">${esc(genreObj.icon)}</div>
      <div style="font-size:1.65rem;font-weight:800;letter-spacing:0.04em;">${esc(t(genreObj.name.toUpperCase()))}</div>
      <div style="font-size:0.95rem;opacity:0.9;margin-top:6px;">${esc(t(genreObj.description))}</div>
    </div>`;
    genreCurtain.classList.remove("hidden");
    genreCurtain.style.background = `linear-gradient(180deg, ${genreObj.grad_top}, ${genreObj.grad_bottom})`;
    genreCurtain.style.borderRadius = "12px";
    genreCurtain.style.left = `${r.left}px`;
    genreCurtain.style.top = `${r.top}px`;
    genreCurtain.style.width = `${r.width}px`;
    genreCurtain.style.height = `${r.height}px`;
    genreCurtain.style.transform = "translateY(0)";
    genreCurtain.style.opacity = "1";
    genreCurtain.style.transition = "none";

    requestAnimationFrame(() => {
      genreCurtain.style.transition = "all 0.25s cubic-bezier(0.22, 1, 0.36, 1)";
      genreCurtain.style.left = `${areaRect.left}px`;
      genreCurtain.style.top = `${areaRect.top}px`;
      genreCurtain.style.width = `${areaRect.width}px`;
      genreCurtain.style.height = `${areaRect.height}px`;
      genreCurtain.style.borderRadius = "0px";
      setTimeout(async () => {
        await applyFilter();
        genreCurtain.style.transition = "transform 0.23s cubic-bezier(0.22, 1, 0.36, 1)";
        genreCurtain.style.transform = "translateY(-102%)";
        setTimeout(() => {
          genreCurtain.classList.add("hidden");
          genreCurtain.style.transform = "";
          genreCurtain.innerHTML = "";
        }, 240);
      }, 280);
    });
  }

  // --- Navigation Bar & Mini-Bar ---

  function renderNavBar() {
    navContainer.innerHTML = "";
    const highlightTab =
      state.activeTab === "Programme details" ? state.lastNonDetailTab : state.activeTab;
    NAV_TABS.forEach((tabName) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nav-tab" + (highlightTab === tabName ? " active" : "");
      btn.textContent = t(tabName.toUpperCase());
      btn.onclick = () => navigateToTab(tabName);
      btn.onmouseenter = () => speak(t(tabName));
      navContainer.appendChild(btn);
    });
  }

  function renderMiniBar() {
    const last = state.user?.last_listened;
    const hideOnDetail = state.activeTab === "Programme details";
    if (!last || hideOnDetail) {
      miniBar.classList.add("hidden");
      return;
    }
    miniBar.classList.remove("hidden");
    miniBarCover.innerHTML = renderCoverHTML(last);
    miniBarTitle.textContent = last.title;
    const showAvg = state.activeTab !== "Settings";
    let sub = `${t("Last played")}  ·  ${t(last.category)}`;
    if (showAvg && last.average_text) {
      sub += `  ·  ${t(last.average_text)}`;
    }
    miniBarSub.textContent = sub;
    miniBarPlayBtn.textContent = t("▶  Play");
    miniBarDismissBtn.textContent = t("Dismiss");
  }

  miniBarClickZone.onclick = () => {
    if (state.transitionActive) return;
    const last = state.user?.last_listened;
    if (!last) return;
    state.detailOrigin = {
      type: "mini_bar",
      pid: last.id,
      scrollTop: mainScroll.scrollTop,
    };
    openPodcastDetailWithHero(last, {
      sourceKind: "mini_bar",
      sourceBoxEl: miniBar,
      sourceCoverEl: miniBarCover,
      sourceTitleEl: miniBarTitle,
    });
  };

  miniBarPlayBtn.onclick = async (e) => {
    e.stopPropagation();
    const last = state.user?.last_listened;
    if (!last) return;
    try {
      const res = await api(`/api/podcasts/${last.id}/listen`, { method: "POST", body: {} });
      state.user.last_listened = res.last_listened;
      renderMiniBar();
      flashNotice(miniBarNotice, "Playback is simulated", true);
    } catch (err) {
      alert(err.message);
    }
  };

  miniBarDismissBtn.onclick = async (e) => {
    e.stopPropagation();
    if (state.transitionActive) return;
    const last = state.user?.last_listened;
    if (!last) return;
    try {
      await api("/api/mini-bar/dismiss", { method: "POST", body: { podcast_id: last.id } });
    } catch (_e) {
      /* ignore */
    }
    Anim.animateMiniBarCRTDismiss(miniBar, heroLayer, isReducedMotion(), () => {
      if (state.user) state.user.last_listened = null;
      renderMiniBar();
    });
  };

  // --- BBC Logo Easter Egg Trigger ---

  document.getElementById("shell-bbc-logo").addEventListener("click", (e) => {
    const tile = e.target.closest("[data-bbc-letter]");
    if (!tile || !state.armedEasterEgg) {
      navigateToTab("Home");
      return;
    }
    const now = performance.now();
    const key = tile.getAttribute("data-bbc-letter");
    state.bbcClickLog[key] = now;
    tile.classList.add("armed-hit");
    setTimeout(() => tile.classList.remove("armed-hit"), 450);

    const keys = ["B1", "B2", "C"];
    if (keys.every((k) => state.bbcClickLog[k] && now - state.bbcClickLog[k] <= 2000)) {
      const gameKind = state.armedEasterEgg;
      state.bbcClickLog = {};
      launchGameModal(gameKind, openModal, closeModal);
    }
  });

  // --- Search Bar & Sign-Out ---

  let searchDebounce = null;
  searchInput.addEventListener("input", () => {
    state.searchQuery = searchInput.value;
    clearSearchBtn.classList.toggle("hidden", !state.searchQuery);
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      delete state.tabOrderCache[`search:${state.searchQuery.trim()}`];
      if (state.activeTab !== "Genres") {
        navigateToTab("Genres");
      } else {
        renderGenresSearchResults();
      }
    }, 150);
  });

  clearSearchBtn.onclick = () => {
    searchInput.value = "";
    state.searchQuery = "";
    clearSearchBtn.classList.add("hidden");
    if (state.activeTab === "Genres") {
      renderGenresSearchResults();
    }
  };

  signOutBtn.onclick = async () => {
    if (state.transitionActive) return;
    state.transitionActive = true;
    try {
      await api("/api/auth/logout", { method: "POST", body: {} });
    } catch (_e) {
      /* ignore */
    }
    localStorage.removeItem("bbc_session_token");
    state.sessionToken = "";
    const reduced = isReducedMotion();
    state.user = null;
    state.armedEasterEgg = null;
    state.tabOrderCache = {};
    state.paginationMemory = {};

    Anim.shrinkPageToLoginButton(
      loginCurtain,
      () => {
        applyAccessibilityToDOM(null);
        appShell.classList.add("hidden");
        loginView.classList.remove("hidden");
        vinylCtrl.paintStatic();
      },
      () => document.getElementById("login-submit-btn"),
      reduced,
      () => {
        state.transitionActive = false;
        vinylCtrl.start();
      }
    );
  };

  // --- Reusable Podcast Grid + Pagination + Card Play Morph ---

  function buildPodcastGrid(items, opts = {}) {
    const {
      showPlay = false,
      showRemove = false,
      ratingsMode = false,
      showUserRating = false,
      showEnd = true,
      onRemove = null,
      paginatedKey = null,
    } = opts;

    if (!items || items.length === 0) {
      const wrap = document.createElement("div");
      wrap.className = "empty-card";
      wrap.innerHTML = `<h3 class="empty-title">${esc(t("No programmes to show yet"))}</h3>
        <p class="empty-sub">${esc(t("Try another search, or explore all programmes."))}</p>`;
      return wrap;
    }

    if (paginatedKey && items.length > PODCASTS_PER_PAGE) {
      const container = document.createElement("div");
      const topBar = document.createElement("div");
      topBar.className = "pagination-bar";
      const holder = document.createElement("div");
      holder.className = "pagination-holder";
      const botBar = document.createElement("div");
      botBar.className = "pagination-bar";
      container.append(topBar, holder, botBar);

      let curPage = state.paginationMemory[paginatedKey] || 0;
      const totalPages = Math.ceil(items.length / PODCASTS_PER_PAGE);
      curPage = Math.max(0, Math.min(totalPages - 1, curPage));

      function syncBars() {
        state.paginationMemory[paginatedKey] = curPage;
        const makeControls = (barEl, scrollOnChange) => {
          barEl.innerHTML = "";
          const prevBtn = document.createElement("button");
          prevBtn.type = "button";
          prevBtn.className = "pill-btn pill-btn--compact";
          prevBtn.textContent = t("‹ Previous");
          prevBtn.disabled = curPage === 0;
          prevBtn.onclick = () => goPage(curPage - 1, scrollOnChange);

          const lbl = document.createElement("span");
          lbl.className = "pagination-label";
          lbl.textContent = t(`Page ${curPage + 1} of ${totalPages}`);

          const nextBtn = document.createElement("button");
          nextBtn.type = "button";
          nextBtn.className = "pill-btn pill-btn--compact";
          nextBtn.textContent = t("Next ›");
          nextBtn.disabled = curPage >= totalPages - 1;
          nextBtn.onclick = () => goPage(curPage + 1, scrollOnChange);

          barEl.append(prevBtn, lbl, nextBtn);
        };
        makeControls(topBar, false);
        makeControls(botBar, true);
      }

      function fillSlice() {
        holder.innerHTML = "";
        const isLast = curPage === totalPages - 1;
        const slice = items.slice(curPage * PODCASTS_PER_PAGE, (curPage + 1) * PODCASTS_PER_PAGE);
        holder.appendChild(
          buildPodcastGrid(slice, { ...opts, paginatedKey: null, showEnd: showEnd && isLast })
        );
      }

      function goPage(nextNum, scrollUp) {
        if (nextNum < 0 || nextNum >= totalPages || nextNum === curPage) return;
        const dir = nextNum > curPage ? 1 : -1;
        curPage = nextNum;
        syncBars();
        if (scrollUp) {
          container.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        Anim.slidePaginationSwap(holder, dir, isReducedMotion(), fillSlice);
      }

      syncBars();
      fillSlice();
      return container;
    }

    const grid = document.createElement("div");
    grid.className = "podcast-grid";

    items.forEach((item) => {
      const card = document.createElement("article");
      card.className = "podcast-card";
      card.dataset.pid = String(item.id);
      card.style.setProperty("--card-accent", item.accent_color || "var(--orange-accent)");

      const metaParts = [t(item.category || "Programme")];
      if (item.length_mins != null && !ratingsMode) {
        metaParts.push(`${item.length_mins} min`);
      }

      let ratingHTML = "";
      if (ratingsMode || (showUserRating && item.user_rating != null)) {
        const score = Math.max(0, Math.min(5, Number(item.user_rating || 0)));
        const stars = Array.from({ length: 5 }, (_, idx) =>
          `<span class="${idx < score ? "card-star-filled" : "card-star-empty"}">★</span>`
        ).join("");
        ratingHTML = `<div class="podcast-card-user-rating">${esc(t("Your rating"))}</div>
                      <div class="card-stars">${stars}</div>`;
      }

      card.innerHTML = `
        ${renderCoverHTML(item)}
        <div class="podcast-card-body">
          <h3 class="podcast-card-title">${esc(item.title)}</h3>
          <div class="podcast-card-meta">${esc(metaParts.join("  ·  "))}</div>
          <div class="podcast-card-avg">${esc(t(item.average_text || "Not yet rated"))}</div>
          ${ratingHTML}
          <div class="podcast-card-actions">
            <div class="podcast-card-actions-left"></div>
            <div class="podcast-card-actions-right"></div>
          </div>
        </div>
      `;

      const leftBox = card.querySelector(".podcast-card-actions-left");
      const rightBox = card.querySelector(".podcast-card-actions-right");
      const coverEl = card.querySelector(".podcast-cover");
      const titleEl = card.querySelector(".podcast-card-title");

      const openCardDetail = () => {
        if (state.transitionActive) return;
        state.detailOrigin = {
          type: "card",
          pid: item.id,
          scrollTop: mainScroll.scrollTop,
        };
        openPodcastDetailWithHero(item, {
          sourceKind: "card",
          sourceBoxEl: card,
          sourceCoverEl: coverEl,
          sourceTitleEl: titleEl,
        });
      };

      card.onmouseenter = () => speak(`${item.title}, ${t(item.category)}`);
      card.onclick = openCardDetail;

      if (ratingsMode) {
        const chBtn = document.createElement("button");
        chBtn.type = "button";
        chBtn.className = "pill-btn pill-btn--compact";
        chBtn.textContent = t("Change rating");
        chBtn.onclick = (e) => {
          e.stopPropagation();
          openRatingModal(item.id, item.user_rating || 5, () => renderRatingsPage());
        };
        leftBox.appendChild(chBtn);

        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "pill-btn pill-btn--compact";
        rmBtn.textContent = t("Remove");
        rmBtn.onclick = (e) => {
          e.stopPropagation();
          confirmDialog("Remove rating", "Remove your rating for this programme?", "Remove", async () => {
            await api(`/api/podcasts/${item.id}/rate`, { method: "DELETE" });
            Anim.evaporateCardWithReflow(card, heroLayer, isReducedMotion(), () => renderRatingsPage());
          });
        };
        rightBox.appendChild(rmBtn);
      } else {
        const detBtn = document.createElement("button");
        detBtn.type = "button";
        detBtn.className = "pill-btn pill-btn--compact";
        detBtn.textContent = t("Details");
        detBtn.onclick = (e) => {
          e.stopPropagation();
          openCardDetail();
        };
        leftBox.appendChild(detBtn);

        if (showRemove && onRemove) {
          const rmBtn = document.createElement("button");
          rmBtn.type = "button";
          rmBtn.className = "pill-btn pill-btn--compact";
          rmBtn.textContent = t("Remove");
          rmBtn.onclick = (e) => {
            e.stopPropagation();
            onRemove(item, card);
          };
          leftBox.appendChild(rmBtn);
        }

        if (showPlay) {
          const playBtn = document.createElement("button");
          playBtn.type = "button";
          playBtn.className = "pill-btn pill-btn--primary pill-btn--compact pill-btn--icon-play";
          playBtn.textContent = "▶";
          playBtn.title = t("▶  Play");
          playBtn.onclick = async (e) => {
            e.stopPropagation();
            if (state.transitionActive) return;
            const alreadyInBar =
              state.user?.last_listened && String(state.user.last_listened.id) === String(item.id);
            const returnTab = state.activeTab;
            try {
              const res = await api(`/api/podcasts/${item.id}/listen`, { method: "POST", body: {} });
              state.user.last_listened = res.last_listened;
              renderMiniBar();

              // First-time listen showcase: slide to History, drop card into slot 0, and return!
              if (res.first_time && !isReducedMotion() && returnTab !== "History") {
                state.showcaseSpec = {
                  mode: "history",
                  action: "insert",
                  podcastId: item.id,
                  returnTab,
                };
                navigateToTab("History");
                return;
              }

              if (alreadyInBar) {
                flashNotice(miniBarNotice, "Playback is simulated", true);
              } else {
                Anim.animateCardPlayToMiniBar({
                  sourceCoverEl: coverEl,
                  sourcePlayBtnEl: playBtn,
                  miniBarEl: miniBar,
                  heroLayerEl: heroLayer,
                  coverHTML: renderCoverHTML(item),
                  isReducedMotion: isReducedMotion(),
                });
              }
            } catch (err) {
              alert(err.message);
            }
          };
          rightBox.appendChild(playBtn);
        }
      }

      grid.appendChild(card);
    });

    if (showEnd && items.length % 4 !== 0 && items.length >= 4) {
      const endSlot = document.createElement("div");
      endSlot.className = "grid-end-slot";
      endSlot.textContent = t("No more results");
      grid.appendChild(endSlot);
    }

    return grid;
  }

  // --- Rating Picker Modal ---

  function openRatingModal(podcastId, initialScore = 5, onSaved = null) {
    let selected = Math.max(1, Math.min(5, Number(initialScore || 5)));
    openModal(
      `<div style="text-align:center;">
         <h3 style="margin:0;font-size:1.25rem;">${esc(t(initialScore ? "Update your rating" : "Rate this programme"))}</h3>
         <p style="margin:5px 0 8px;font-size:0.86rem;color:var(--text-gray);">${esc(t("Select a star rating from 1 to 5."))}</p>
         <div id="modal-stars" class="modal-stars-row"></div>
         <div id="modal-star-score" style="font-weight:800;color:var(--gold-star);margin-bottom:16px;">${selected} / 5</div>
         <div style="display:flex;justify-content:center;gap:8px;">
           <button id="save-rating-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">${esc(t("Save rating"))}</button>
           <button id="cancel-rating-btn" type="button" class="pill-btn pill-btn--compact">${esc(t("Cancel"))}</button>
         </div>
       </div>`
    );

    const row = document.getElementById("modal-stars");
    const scoreLbl = document.getElementById("modal-star-score");
    const btns = [];

    function paint(n) {
      btns.forEach((b, idx) => b.classList.toggle("lit", idx + 1 <= n));
      scoreLbl.textContent = `${n} / 5`;
    }

    for (let s = 1; s <= 5; s++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "modal-star-btn";
      b.textContent = "★";
      b.onmouseenter = () => paint(s);
      b.onclick = () => {
        selected = s;
        paint(s);
      };
      btns.push(b);
      row.appendChild(b);
    }
    row.onmouseleave = () => paint(selected);
    paint(selected);

    document.getElementById("cancel-rating-btn").onclick = closeModal;
    document.getElementById("save-rating-btn").onclick = async () => {
      try {
        const res = await api(`/api/podcasts/${podcastId}/rate`, {
          method: "POST",
          body: { rating: selected },
        });
        closeModal();
        if (onSaved) onSaved(res);
      } catch (err) {
        alert(t(err.message));
      }
    };
  }

  // --- Page Transitions (Including Chained Detail Shrink -> Tab Slide!) ---

  async function renderTabContent(tabName, opts = {}) {
    if (tabName === "Home") await renderHomePage();
    else if (tabName === "Genres") await renderGenresPage();
    else if (tabName === "For you") await renderForYouPage();
    else if (tabName === "Favourites") await renderFavouritesPage();
    else if (tabName === "Downloads") await renderDownloadsPage();
    else if (tabName === "History") await renderHistoryPage();
    else if (tabName === "Ratings") await renderRatingsPage();
    else if (tabName === "Report") await renderReportPage();
    else if (tabName === "Settings") {
      if (opts.openSurvey) renderSurveyEditorPage();
      else await renderSettingsPage();
    }
  }

  async function navigateToTab(tabName, opts = {}) {
    if (state.transitionActive) return;
    if (tabName === state.activeTab && !opts.openSurvey && !opts.force) return;

    // Clear shuffled order cache when actually switching between different non-detail tabs
    if (tabName !== "Programme details" && tabName !== state.lastNonDetailTab && !state.showcaseSpec) {
      state.tabOrderCache = {};
      state.paginationMemory = {};
    }

    // If leaving Programme details WITHOUT an active showcase animation, run the reverse hero shrink
    // (and if the user clicked a DIFFERENT navbar tab than where they came from, shrink back first, then slide!).
    if (
      state.activeTab === "Programme details" &&
      state.activeDetailPodcast &&
      !state.showcaseSpec &&
      !opts.skipDetailShrink
    ) {
      const p = state.activeDetailPodcast;
      const backTab = state.lastNonDetailTab || "Home";
      const origin = state.detailOrigin;
      const isInMiniBar =
        state.user?.last_listened && String(state.user.last_listened.id) === String(p.id);
      const targetKind =
        origin && String(origin.pid) === String(p.id)
          ? origin.type
          : isInMiniBar
          ? "mini_bar"
          : null;

      if (targetKind) {
        state.transitionActive = true;
        const switchingOtherTab = tabName !== backTab;
        const shrinkDestTab = switchingOtherTab ? backTab : tabName;

        await Anim.shrinkDetailToOrigin({
          targetKind,
          podcastId: p.id,
          savedScrollTop: origin ? origin.scrollTop : 0,
          viewportEl: viewportArea,
          scrollEl: mainScroll,
          miniBarEl: miniBar,
          heroLayerEl: heroLayer,
          coverHTML: renderCoverHTML(p),
          titleText: p.title,
          categoryText: p.category,
          isReducedMotion: isReducedMotion(),
          renderDestAsync: async () => {
            state.activeTab = shrinkDestTab;
            state.lastNonDetailTab = shrinkDestTab;
            state.activeDetailPodcast = null;
            state.detailOrigin = null;
            renderNavBar();
            renderMiniBar();
            await renderTabContent(shrinkDestTab, switchingOtherTab ? {} : opts);
          },
        });
        state.transitionActive = false;

        if (switchingOtherTab) {
          await navigateToTab(tabName, opts);
        }
        return;
      }
    }

    const prevIdx = NAV_TABS.indexOf(
      state.activeTab === "Programme details" ? state.lastNonDetailTab : state.activeTab
    );
    const nextIdx = NAV_TABS.indexOf(tabName);
    const tabDist = prevIdx >= 0 && nextIdx >= 0 ? Math.max(1, Math.abs(nextIdx - prevIdx)) : 1;
    const dir =
      opts.direction !== undefined
        ? opts.direction
        : prevIdx >= 0 && nextIdx >= 0 && nextIdx !== prevIdx
        ? nextIdx > prevIdx
          ? 1
          : -1
        : 1;

    state.transitionActive = true;
    state.activeTab = tabName;
    if (tabName !== "Programme details") {
      state.lastNonDetailTab = tabName;
      state.activeDetailPodcast = null;
    }
    renderNavBar();
    renderMiniBar();
    speak(t(tabName));

    try {
      if (opts.noSlide) {
        await renderTabContent(tabName, opts);
        mainScroll.scrollTop = 0;
      } else {
        await Anim.slideStageTransition(
          pageStage,
          mainScroll,
          dir,
          tabDist,
          isReducedMotion(),
          () => renderTabContent(tabName, opts)
        );
      }
    } finally {
      state.transitionActive = false;
    }
  }

  // --- 1. HOME PAGE ---

  async function renderHomePage() {
    const data = await api("/api/home");
    state.user = data.user;
    renderMiniBar();

    const cleanName = (state.user.name || "").trim();
    const greeting = cleanName ? t(`Good to have you back, ${cleanName}!`) : t("Good to have you back!");
    const genresStr = (state.user.favorite_genres || []).map((g) => t(g)).join(" · ");
    const lenStr = state.user.length_preference ? t(state.user.length_preference) : "";
    const bannerHint = genresStr
      ? `Picked for ${genresStr}${lenStr ? ` · ${lenStr} episodes` : ""}`
      : t("Search thousands of programmes and explore by genre.");

    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(greeting)}</h1>
        <p class="page-subtitle">${esc(t("Settle in and find something worth listening to."))}</p>
      </div>

      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-value">${data.stats.history_count}</div>
          <div class="stat-caption">${esc(t("programmes in your history"))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${data.stats.favourite_count}</div>
          <div class="stat-caption">${esc(t("favourites saved"))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${data.stats.rating_count}</div>
          <div class="stat-caption">${esc(t("ratings given"))}</div>
        </div>
      </div>

      <div class="report-strip">
        <div class="report-strip-left">
          <span class="eyebrow">${esc(t("YOUR LISTENING, SUMMARISED"))}</span>
          <span style="font-size:0.88rem;color:var(--text-gray);">${esc(t("See your plays, most-listened programme and average rating."))}</span>
        </div>
        <button id="home-report-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">
          ${esc(t("Generate listening report"))}
        </button>
      </div>

      <div class="banner-card">
        <div>
          <h2 class="banner-title">${esc(t("Find your next favourite listen"))}</h2>
          <p class="banner-sub">${esc(bannerHint)}</p>
        </div>
        <button id="home-explore-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">
          ${esc(t("Explore programmes  →"))}
        </button>
      </div>

      <div id="home-recs-slot"></div>
      <div id="home-history-slot"></div>
    `;

    document.getElementById("home-report-btn").onclick = () => navigateToTab("Report");
    document.getElementById("home-explore-btn").onclick = () => navigateToTab("Genres");

    const recsSlot = document.getElementById("home-recs-slot");
    if (data.made_for_you && data.made_for_you.length > 0) {
      recsSlot.innerHTML = `
        <div class="section-header">
          <div>
            <h2 class="section-title">${esc(t("Made for you"))}</h2>
            <p class="section-subtitle">${esc(t("A match for your favourite genres and episode length."))}</p>
          </div>
          <button id="home-see-all-recs" type="button" class="pill-btn pill-btn--compact">${esc(t("See all"))}</button>
        </div>
      `;
      recsSlot.querySelector("#home-see-all-recs").onclick = () => navigateToTab("For you");
      recsSlot.appendChild(buildPodcastGrid(data.made_for_you.slice(0, 6), { showPlay: true, showEnd: false }));
    } else if (!state.user.complete_survey) {
      recsSlot.innerHTML = `
        <div class="section-header"><h2 class="section-title">${esc(t("Make recommendations personal"))}</h2></div>
        <div class="empty-card">
          <h3 class="empty-title">${esc(t("Tell us what you like"))}</h3>
          <p class="empty-sub" style="margin-bottom:12px;">${esc(t("Choose a few genres and your preferred episode length to get tailored picks."))}</p>
          <button id="home-survey-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">${esc(t("Choose your genres  →"))}</button>
        </div>
      `;
      recsSlot.querySelector("#home-survey-btn").onclick = () =>
        navigateToTab("Settings", { openSurvey: true });
    }

    const histSlot = document.getElementById("home-history-slot");
    if (data.pick_up && data.pick_up.length > 0) {
      histSlot.innerHTML = `
        <div class="section-header">
          <div>
            <h2 class="section-title">${esc(t("Pick up where you left off"))}</h2>
            <p class="section-subtitle">${esc(t("Your most played programmes."))}</p>
          </div>
          <button id="home-hist-btn" type="button" class="pill-btn pill-btn--compact">${esc(t("Listening history"))}</button>
        </div>
      `;
      histSlot.querySelector("#home-hist-btn").onclick = () => navigateToTab("History");
      histSlot.appendChild(buildPodcastGrid(data.pick_up.slice(0, 6), { showPlay: true, showEnd: false }));
    } else {
      histSlot.innerHTML = `<div class="section-header"><h2 class="section-title">${esc(t("Explore the catalogue"))}</h2></div>`;
      histSlot.appendChild(buildPodcastGrid((data.catalogue || []).slice(0, 6), { showPlay: true, showEnd: false }));
    }
  }

  // --- 2. GENRES & SEARCH PAGE ---

  async function renderGenresPage() {
    if (!state.genresCatalog.length) {
      const res = await api("/api/podcasts?limit=24");
      state.genresCatalog = res.genres || [];
    }
    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(t("Browse genres"))}</h1>
        <p class="page-subtitle">${esc(t("Choose a genre below, or use the search bar above."))}</p>
      </div>

      <div class="section-header">
        <div>
          <h2 class="section-title">${esc(t("All genres"))}</h2>
          <p class="section-subtitle">${esc(t("Select a genre to see every matching programme."))}</p>
        </div>
      </div>
      <div id="genre-cards-grid" class="genre-grid"></div>

      <div id="programmes-anchor" class="section-header">
        <h2 class="section-title">${esc(t("Programmes"))}</h2>
      </div>
      <div id="genres-results-pane"></div>
    `;

    const genreGrid = document.getElementById("genre-cards-grid");
    state.genresCatalog.forEach((g) => {
      const card = document.createElement("div");
      card.className = "genre-card";
      card.style.setProperty("--g-top", g.grad_top);
      card.style.setProperty("--g-bot", g.grad_bottom);
      card.style.setProperty("--g-acc", g.accent);
      card.innerHTML = `
        <div class="genre-card-top">
          <span class="genre-badge">${esc(g.icon)}</span>
          <span class="genre-card-title">${esc(t(g.name.toUpperCase()))}</span>
        </div>
        <p class="genre-card-desc">${esc(t(g.description))}</p>
        <div class="genre-card-cta">${esc(t("BROWSE PROGRAMMES  →"))}</div>
      `;
      card.onmouseenter = () => speak(t(g.name));
      card.onclick = () => {
        if (state.transitionActive) return;
        animateGenreCurtain(card, g, async () => {
          searchInput.value = g.name;
          state.searchQuery = g.name;
          delete state.tabOrderCache[`search:${g.name}`];
          clearSearchBtn.classList.remove("hidden");
          await renderGenresSearchResults();
          const anchor = document.getElementById("programmes-anchor");
          if (anchor) anchor.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      };
      genreGrid.appendChild(card);
    });

    await renderGenresSearchResults();
  }

  async function renderGenresSearchResults() {
    const pane = document.getElementById("genres-results-pane");
    if (!pane) return;
    const q = (state.searchQuery || "").trim();
    const normQ = q.toLowerCase().replace(/\s+/g, " ");

    const eggKey =
      normQ === "snake" || normQ === "snake game"
        ? "snake"
        : ["match cards", "card match", "memory", "memory game", "matching cards"].includes(normQ)
        ? "memory"
        : ["flappy bird", "flappy", "flappy game"].includes(normQ)
        ? "flappy"
        : null;

    if (eggKey) {
      const titles = {
        snake: "BBC Sounds Snake",
        memory: "BBC Sounds Card Match",
        flappy: "BBC Sounds Flappy Bird",
      };
      const isArmed = state.armedEasterEgg === eggKey;
      pane.innerHTML = `
        <div class="egg-banner">
          <div>
            <div class="eyebrow">${esc(t("SECRET EASTER EGG"))}</div>
            <h3 style="margin:4px 0 6px;font-size:1.18rem;">${esc(t(titles[eggKey]))}</h3>
            <p style="margin:0;font-size:0.86rem;color:var(--text-light);">
              ${esc(
                isArmed
                  ? 'Activated! Click all three letters of "BBC" (B, B, and C) in the top-left logo within 2 seconds to launch!'
                  : 'Activate the easter egg, then click all three letters of "BBC" (B, B, and C) in the top-left logo within 2 seconds to launch.'
              )}
            </p>
          </div>
          <button id="arm-egg-btn" type="button" class="pill-btn ${isArmed ? "" : "pill-btn--primary"} pill-btn--compact" ${isArmed ? "disabled" : ""}>
            ${esc(t(isArmed ? "Easter egg activated ✓" : "Activate easter egg"))}
          </button>
        </div>
      `;
      document.getElementById("arm-egg-btn").onclick = () => {
        state.armedEasterEgg = eggKey;
        renderGenresSearchResults();
      };
      return;
    }

    const cacheKey = `search:${q}`;
    let items = state.tabOrderCache[cacheKey];
    if (!items) {
      const data = await api(`/api/podcasts?q=${encodeURIComponent(q)}&limit=100&shuffle=1`);
      items = data.items || [];
      state.tabOrderCache[cacheKey] = items;
    }
    pane.innerHTML = `<div style="font-size:0.86rem;color:var(--text-gray);margin:4px 0 10px;">${esc(
      t(`${items.length} programmes`)
    )}</div>`;
    pane.appendChild(
      buildPodcastGrid(items, { showPlay: true, paginatedKey: `genres:${q || "all"}` })
    );
  }

  // --- 3. FOR YOU PAGE ---

  async function renderForYouPage() {
    let data = state.tabOrderCache["for_you_payload"];
    if (!data) {
      data = await api("/api/recommendations");
      state.tabOrderCache["for_you_payload"] = data;
    }
    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(t("Picked for you"))}</h1>
        <p class="page-subtitle">${esc(t("Recommendations use your selected genres and preferred episode length."))}</p>
      </div>
      <div id="for-you-body"></div>
    `;
    const body = document.getElementById("for-you-body");
    if (!data.configured) {
      body.innerHTML = `
        <div class="empty-card">
          <h3 class="empty-title">${esc(t("Your listening profile is ready for a few details"))}</h3>
          <p class="empty-sub" style="margin-bottom:14px;">${esc(t("Choose your favourite genres and episode length to unlock tailored recommendations."))}</p>
          <button id="setup-prefs-btn" type="button" class="pill-btn pill-btn--primary">${esc(t("Set up your preferences  →"))}</button>
        </div>
        <div class="section-header"><h2 class="section-title">${esc(t("Explore the catalogue while you decide"))}</h2></div>
      `;
      body.querySelector("#setup-prefs-btn").onclick = () =>
        navigateToTab("Settings", { openSurvey: true });
      body.appendChild(buildPodcastGrid(data.fallback || [], { showPlay: true }));
      return;
    }

    const formattedGenres = data.genres.map((g) => t(g)).join("  ·  ");
    const rangeTxt = data.length_range
      ? `${t(data.length_preference)} (${data.length_range[0]}–${data.length_range[1]} min)`
      : t(data.length_preference);

    const summary = document.createElement("div");
    summary.style.cssText = "display:grid;grid-template-columns:2fr 1fr;gap:12px;margin-bottom:14px;";
    summary.innerHTML = `
      <div class="sub-card">
        <div class="meta-cell-cap">${esc(t("YOUR GENRES"))}</div>
        <div style="margin-top:4px;font-weight:700;color:var(--orange-hl);">${esc(formattedGenres)}</div>
      </div>
      <div class="sub-card">
        <div class="meta-cell-cap">${esc(t("EPISODE LENGTH"))}</div>
        <div style="margin-top:4px;font-weight:700;color:var(--orange-hl);">${esc(rangeTxt)}</div>
      </div>
    `;
    body.appendChild(summary);
    body.appendChild(buildPodcastGrid(data.items, { showPlay: true, paginatedKey: "for_you" }));
  }

  // --- 4. FAVOURITES & 5. DOWNLOADS PAGES (With Full Neighbor-Shift Insert & Evaporate + Hero Return) ---

  async function renderCollectionShowcasePage(kind) {
    const isFav = kind === "favourites";
    const tabTitle = isFav ? "Favourites" : "Downloads";
    const endpoint = isFav ? "/api/favourites" : "/api/downloads";
    const data = await api(endpoint);
    let items = data.items || [];

    const spec = state.showcaseSpec && state.showcaseSpec.mode === kind ? state.showcaseSpec : null;
    state.showcaseSpec = null;

    if (spec && spec.action === "insert") {
      const idx = items.findIndex((x) => String(x.id) === String(spec.podcastId));
      if (idx > 0) {
        const [picked] = items.splice(idx, 1);
        items.unshift(picked);
      }
    } else if (spec && spec.action === "evaporate" && spec.ghostCard) {
      if (!items.some((x) => String(x.id) === String(spec.podcastId))) {
        items.unshift(spec.ghostCard);
      }
    }

    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(t(isFav ? "Your favourites" : "Your downloads"))}</h1>
        <p class="page-subtitle">${esc(
          t(isFav ? "The programmes you have saved for later." : "Programmes saved to your simulated downloads.")
        )}</p>
      </div>
      <div id="collection-slot"></div>
    `;

    const slot = document.getElementById("collection-slot");
    if (!items.length) {
      slot.innerHTML = `
        <div class="empty-card">
          <h3 class="empty-title">${esc(t(isFav ? "No favourites saved yet" : "No downloads yet"))}</h3>
          <p class="empty-sub" style="margin-bottom:12px;">${esc(
            t(
              isFav
                ? "Open any programme and tap the heart to keep it here."
                : "Open any programme and click Download to keep it here."
            )
          )}</p>
          <button id="find-prog-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">${esc(t("Find a programme"))}</button>
        </div>
      `;
      slot.querySelector("#find-prog-btn").onclick = () => navigateToTab("Genres");
      return;
    }

    const gridEl = buildPodcastGrid(items, {
      showPlay: true,
      paginatedKey: spec ? null : kind,
    });
    slot.appendChild(gridEl);

    if (spec) {
      const returnToDetail = () => {
        if (state.activeTab !== tabTitle || !spec.returnDetailId) return;
        const inMini =
          state.user?.last_listened && String(state.user.last_listened.id) === String(spec.returnDetailId);
        const cardEl = gridEl.querySelector(`.podcast-card[data-pid="${spec.returnDetailId}"]`);
        if (inMini && !miniBar.classList.contains("hidden")) {
          state.detailOrigin = { type: "mini_bar", pid: spec.returnDetailId, scrollTop: 0 };
          openPodcastDetailWithHero(state.user.last_listened, {
            sourceKind: "mini_bar",
            sourceBoxEl: miniBar,
            sourceCoverEl: miniBarCover,
            sourceTitleEl: miniBarTitle,
            showDownloadNotice: spec.showDownloadNotice,
          });
        } else if (cardEl && spec.action === "insert") {
          state.detailOrigin = { type: "card", pid: spec.returnDetailId, scrollTop: 0 };
          openPodcastDetailWithHero(items[0], {
            sourceKind: "card",
            sourceBoxEl: cardEl,
            sourceCoverEl: cardEl.querySelector(".podcast-cover"),
            sourceTitleEl: cardEl.querySelector(".podcast-card-title"),
            showDownloadNotice: spec.showDownloadNotice,
          });
        } else {
          openPodcastDetail(spec.returnDetailId, { showDownloadNotice: spec.showDownloadNotice });
        }
      };

      // Wait briefly for the incoming tab slide to settle before running the showcase!
      setTimeout(() => {
        if (spec.action === "insert") {
          Anim.animateGridInsert(gridEl, isReducedMotion(), returnToDetail);
        } else if (spec.action === "evaporate") {
          const cardEl = gridEl.querySelector(`.podcast-card[data-pid="${spec.podcastId}"]`);
          Anim.evaporateCardWithReflow(cardEl, heroLayer, isReducedMotion(), () => {
            setTimeout(returnToDetail, 260);
          });
        }
      }, 310);
    }
  }

  const renderFavouritesPage = () => renderCollectionShowcasePage("favourites");
  const renderDownloadsPage = () => renderCollectionShowcasePage("downloads");

  // --- 6. HISTORY PAGE ---

  async function renderHistoryPage() {
    const data = await api("/api/history");
    let items = data.items || [];
    const spec = state.showcaseSpec && state.showcaseSpec.mode === "history" ? state.showcaseSpec : null;
    state.showcaseSpec = null;

    if (spec && spec.action === "insert") {
      const idx = items.findIndex((x) => String(x.id) === String(spec.podcastId));
      if (idx > 0) {
        const [picked] = items.splice(idx, 1);
        items.unshift(picked);
      }
    }

    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(t("Listening history"))}</h1>
        <p class="page-subtitle">${esc(t("A record of what you have played in BBC Sounds."))}</p>
      </div>
      <div id="history-slot"></div>
    `;

    const slot = document.getElementById("history-slot");
    if (!items.length) {
      slot.innerHTML = `
        <div class="empty-card">
          <h3 class="empty-title">${esc(t("Your history is empty"))}</h3>
          <p class="empty-sub" style="margin-bottom:12px;">${esc(t("Play a programme and it will appear here."))}</p>
          <button id="hist-explore-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">${esc(t("Explore programmes"))}</button>
        </div>
      `;
      slot.querySelector("#hist-explore-btn").onclick = () => navigateToTab("Genres");
      return;
    }

    const bar = document.createElement("div");
    bar.style.cssText = "display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;";
    bar.innerHTML = `
      <span style="font-size:0.88rem;color:var(--text-gray);">${esc(t(`${items.length} programmes`))}</span>
      <button id="clear-hist-btn" type="button" class="pill-btn pill-btn--compact">${esc(t("Clear history"))}</button>
    `;
    bar.querySelector("#clear-hist-btn").onclick = () => {
      confirmDialog(
        "Clear listening history",
        "Remove all programmes from your listening history?",
        "Clear history",
        async () => {
          const res = await api("/api/history", { method: "DELETE" });
          state.user.last_listened = res.last_listened;
          renderMiniBar();
          renderHistoryPage();
        }
      );
    };
    slot.appendChild(bar);

    const gridEl = buildPodcastGrid(items, {
      showPlay: true,
      showRemove: true,
      paginatedKey: spec ? null : "history",
      onRemove: (item, cardEl) => {
        confirmDialog(
          "Remove from history",
          "Remove this programme from your listening history?",
          "Remove",
          async () => {
            const res = await api(`/api/history/${item.id}`, { method: "DELETE" });
            state.user.last_listened = res.last_listened;
            renderMiniBar();
            Anim.evaporateCardWithReflow(cardEl, heroLayer, isReducedMotion(), () => renderHistoryPage());
          }
        );
      },
    });
    slot.appendChild(gridEl);

    if (spec) {
      setTimeout(() => {
        Anim.animateGridInsert(gridEl, isReducedMotion(), () => {
          if (state.activeTab !== "History") return;
          if (spec.returnDetailId) {
            if (state.user?.last_listened && !miniBar.classList.contains("hidden")) {
              state.detailOrigin = { type: "mini_bar", pid: spec.returnDetailId, scrollTop: 0 };
              openPodcastDetailWithHero(state.user.last_listened, {
                sourceKind: "mini_bar",
                sourceBoxEl: miniBar,
                sourceCoverEl: miniBarCover,
                sourceTitleEl: miniBarTitle,
                showSimulatedNotice: true,
              });
            } else {
              openPodcastDetail(spec.returnDetailId, { showSimulatedNotice: true });
            }
          } else if (spec.returnTab) {
            navigateToTab(spec.returnTab, { direction: -1 });
          }
        });
      }, 310);
    }
  }

  // --- 7. RATINGS PAGE ---

  async function renderRatingsPage() {
    const data = await api("/api/ratings");
    const items = data.items || [];
    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(t("Podcasts you rated"))}</h1>
        <p class="page-subtitle">${esc(t("Every programme you have scored is collected here."))}</p>
      </div>
      <div id="ratings-slot"></div>
    `;
    const slot = document.getElementById("ratings-slot");
    if (!items.length) {
      slot.innerHTML = `
        <div class="empty-card">
          <h3 class="empty-title">${esc(t("No ratings yet"))}</h3>
          <p class="empty-sub" style="margin-bottom:12px;">${esc(t("Listen to a programme, then add a rating from its details page."))}</p>
          <button id="rat-explore-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">${esc(t("Explore programmes"))}</button>
        </div>
      `;
      slot.querySelector("#rat-explore-btn").onclick = () => navigateToTab("Genres");
      return;
    }

    const sumBar = document.createElement("div");
    sumBar.className = "report-strip";
    sumBar.innerHTML = `
      <div style="display:flex;align-items:baseline;gap:10px;">
        <span style="font-size:1.65rem;font-weight:800;color:var(--orange-accent);">${items.length}</span>
        <span style="font-size:0.88rem;color:var(--text-gray);">${esc(t("ratings in your library"))}</span>
      </div>
      <span style="font-size:0.86rem;color:var(--text-light);">${esc(t("Select a programme to update or remove its score."))}</span>
    `;
    slot.appendChild(sumBar);
    slot.appendChild(buildPodcastGrid(items, { ratingsMode: true, paginatedKey: "ratings" }));
  }

  // --- 8. REPORT PAGE ---

  async function renderReportPage() {
    const data = await api("/api/report");
    const avgTxt = data.average_rating != null ? `${data.average_rating.toFixed(1)} / 5` : "—";

    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(t("Your listening report"))}</h1>
        <p class="page-subtitle">${esc(t("A snapshot of your recent listening activity."))}</p>
      </div>

      <div class="stat-grid">
        <div class="stat-card stat-card--centered">
          <div class="stat-value">${data.total_plays}</div>
          <div class="stat-caption">${esc(t("total plays"))}</div>
        </div>
        <div class="stat-card stat-card--centered">
          <div class="stat-value">${data.unique_programmes}</div>
          <div class="stat-caption">${esc(t("programmes played"))}</div>
        </div>
        <div class="stat-card stat-card--centered">
          <div class="stat-value">${esc(avgTxt)}</div>
          <div class="stat-caption">${esc(t("average rating"))}</div>
        </div>
      </div>

      <div class="section-header"><h2 class="section-title">${esc(t("Your listening highlights"))}</h2></div>
      <div id="report-highlight-slot"></div>
      <div id="report-rated-slot"></div>
    `;

    const hiSlot = document.getElementById("report-highlight-slot");
    if (data.most_played) {
      const mp = data.most_played;
      const playsStr = t(`${mp.times_listened || 0} ${(mp.times_listened || 0) === 1 ? "play" : "plays"}`);
      hiSlot.innerHTML = `
        <div class="highlight-card">
          <div id="report-hi-cover" class="highlight-cover">${renderCoverHTML(mp)}</div>
          <div style="flex:1;min-width:200px;">
            <div class="eyebrow">${esc(t("MOST PLAYED"))}</div>
            <h3 style="margin:4px 0;font-size:1.25rem;cursor:pointer;" id="report-hi-title">${esc(mp.title)}</h3>
            <div style="font-size:0.86rem;color:var(--text-gray);">${esc(playsStr)}  ·  ${esc(t(mp.category))}</div>
            <div style="margin-top:4px;font-size:0.82rem;font-weight:700;color:var(--gold-star);">${esc(t(mp.average_text))}</div>
          </div>
          <button id="report-listen-again" type="button" class="pill-btn pill-btn--primary pill-btn--compact">
            ${esc(t("▶  Listen again"))}
          </button>
        </div>
      `;
      const cov = document.getElementById("report-hi-cover");
      const tit = document.getElementById("report-hi-title");
      const hiCard = hiSlot.querySelector(".highlight-card");
      const openHi = () => {
        if (state.transitionActive) return;
        state.detailOrigin = { type: "card", pid: mp.id, scrollTop: mainScroll.scrollTop };
        openPodcastDetailWithHero(mp, {
          sourceKind: "card",
          sourceBoxEl: hiCard,
          sourceCoverEl: cov,
          sourceTitleEl: tit,
        });
      };
      cov.onclick = openHi;
      tit.onclick = openHi;
      const listenBtn = document.getElementById("report-listen-again");
      listenBtn.onclick = async () => {
        const alreadyInBar =
          state.user?.last_listened && String(state.user.last_listened.id) === String(mp.id);
        const res = await api(`/api/podcasts/${mp.id}/listen`, { method: "POST", body: {} });
        state.user.last_listened = res.last_listened;
        renderMiniBar();
        if (alreadyInBar) {
          flashNotice(miniBarNotice, "Playback is simulated", true);
        } else {
          Anim.animateCardPlayToMiniBar({
            sourceCoverEl: cov,
            sourcePlayBtnEl: listenBtn,
            miniBarEl: miniBar,
            heroLayerEl: heroLayer,
            coverHTML: renderCoverHTML(mp),
            isReducedMotion: isReducedMotion(),
          });
        }
      };
    } else {
      hiSlot.innerHTML = `
        <div class="empty-card">
          <h3 class="empty-title">${esc(t("No listening data yet"))}</h3>
          <p class="empty-sub">${esc(t("Play a programme to start your personal report."))}</p>
        </div>
      `;
    }

    if (data.rated_programmes && data.rated_programmes.length > 0) {
      const rSlot = document.getElementById("report-rated-slot");
      rSlot.innerHTML = `<div class="section-header"><h2 class="section-title">${esc(t("Your rated programmes"))}</h2></div>`;
      rSlot.appendChild(buildPodcastGrid(data.rated_programmes, { showUserRating: true, showEnd: false }));
    }
  }

  // --- 9. SETTINGS / PROFILE & SURVEY PAGES ---

  async function renderSettingsPage() {
    const sess = await api("/api/session");
    if (sess.authenticated) state.user = sess.user;
    const u = state.user;
    const acc = u.accessibility;
    const genresText = u.favorite_genres.length
      ? u.favorite_genres.map((g) => t(g)).join("  ·  ")
      : t("None selected");
    const lenText = u.length_preference ? t(u.length_preference) : t("Not selected");
    const pct = Math.round((acc.text_scale || 1) * 100);
    const scaleStatus =
      pct === 100 ? t("100%  ·  Default") : t(`${pct}%  ·  ${pct > 100 ? "Larger" : "Smaller"}`);

    const qaItems = [
      [
        "How are my recommendations chosen?",
        "Recommendations on the For you tab match your saved favourite genres and preferred episode length (Short, Medium, or Long), weighted toward higher-rated programmes.",
      ],
      [
        "How do I rate a programme?",
        "Open any podcast by clicking its picture or Details button, press Listen now at least once, and then click Rate this programme to choose a 1 to 5 star score.",
      ],
      [
        "Why does it say playback is simulated?",
        "This prototype simulates audio playback so you can explore recommendations, track your listening history, and rate programmes without streaming live audio.",
      ],
      [
        "How do I save or remove favourites?",
        "Click any podcast picture to open its details page, then click Save to favourites. Saved shows appear in the Favourites tab and can be removed at any time.",
      ],
      [
        "How do I change text size or switch themes?",
        "Use the Accessibility settings above to adjust text size (80%–140%) or switch between Dark, Light, and High contrast themes. Your choices are saved automatically to your Listener ID.",
      ],
      [
        "Can I update or reset my listening survey?",
        "Yes — click Edit survey answers above to update your favourite genres (up to five) or preferred episode length, or click Reset survey to clear your saved preferences.",
      ],
    ];

    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(t("Profile & survey"))}</h1>
        <p class="page-subtitle">${esc(t("Update your preferences whenever your listening changes."))}</p>
      </div>

      <div class="profile-card">
        <div class="profile-section">
          <div class="profile-top-row">
            <div id="profile-main-avatar">${renderAvatarSVG(u.avatar, 108, false)}</div>
            <div style="flex:1;min-width:240px;">
              <div class="eyebrow">${esc(t("YOUR PROFILE"))}</div>
              <h2 id="profile-display-name" style="margin:4px 0;font-size:1.45rem;">${esc(
                u.name || t("BBC Sounds listener")
              )}</h2>
              <div style="font-size:0.86rem;color:var(--text-gray);">${esc(t(`Listener ID  ·  ${u.listener_id}`))}</div>
              <div class="inline-form-row">
                <input id="profile-name-input" class="inline-input" style="width:240px;" type="text" maxlength="40"
                       value="${esc(u.name || "")}" placeholder="${esc(t("Choose your name..."))}" />
                <button id="save-name-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">${esc(t("Save name"))}</button>
                <button id="clear-name-btn" type="button" class="pill-btn pill-btn--compact" ${u.name ? "" : "disabled"}>${esc(t("Clear"))}</button>
              </div>
              <div id="name-status-msg" style="margin-top:6px;font-size:0.8rem;color:var(--orange-hl);"></div>
            </div>
          </div>
        </div>

        <div class="profile-section">
          <div class="meta-cell-cap">${esc(t("CHOOSE PROFILE PICTURE"))}</div>
          <div id="avatar-picker" class="avatar-picker-row"></div>
        </div>

        <div class="profile-section">
          <div class="meta-cell-cap" style="margin-bottom:8px;">${esc(t("CHANGE PASSWORD"))}</div>
          <div class="pw-grid">
            <div>
              <div style="font-size:0.75rem;color:var(--text-gray);margin-bottom:3px;">${esc(t("Current password"))}</div>
              <input id="pw-cur" class="inline-input" type="password" style="width:175px;" />
            </div>
            <div>
              <div style="font-size:0.75rem;color:var(--text-gray);margin-bottom:3px;">${esc(t("New password"))}</div>
              <input id="pw-new" class="inline-input" type="password" style="width:175px;" />
            </div>
            <div>
              <div style="font-size:0.75rem;color:var(--text-gray);margin-bottom:3px;">${esc(t("Confirm password"))}</div>
              <input id="pw-cfm" class="inline-input" type="password" style="width:175px;" />
            </div>
            <button id="update-pw-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact">${esc(t("Update password"))}</button>
          </div>
          <div id="pw-status-msg" style="margin-top:7px;font-size:0.8rem;"></div>
        </div>
      </div>

      <div class="section-header">
        <div>
          <h2 class="section-title">${esc(t("Listening preferences"))}</h2>
          <p class="section-subtitle">${esc(
            t(u.complete_survey ? "Survey status: complete" : "Survey status: not completed")
          )}</p>
        </div>
      </div>

      <div class="profile-card" style="display:grid;grid-template-columns:1fr 1fr;">
        <div class="profile-section" style="text-align:center;">
          <div class="meta-cell-cap">${esc(t("FAVOURITE GENRES"))}</div>
          <div style="margin-top:6px;font-weight:700;font-size:1.02rem;">${esc(genresText)}</div>
        </div>
        <div class="profile-section" style="text-align:center;border-top:none;border-left:1px solid var(--border-line);">
          <div class="meta-cell-cap">${esc(t("PREFERRED EPISODE LENGTH"))}</div>
          <div style="margin-top:6px;font-weight:700;font-size:1.02rem;">${esc(lenText)}</div>
        </div>
      </div>

      <div style="display:flex;justify-content:center;gap:10px;margin:12px 0 8px;">
        <button id="edit-survey-btn" type="button" class="pill-btn pill-btn--primary">${esc(t("Edit survey answers"))}</button>
        ${
          u.complete_survey
            ? `<button id="reset-survey-btn" type="button" class="pill-btn pill-btn--compact">${esc(t("Reset survey"))}</button>`
            : ""
        }
      </div>

      <div class="section-header">
        <div>
          <h2 class="section-title">${esc(t("Accessibility settings"))}</h2>
          <p class="section-subtitle">${esc(t("Adjust text size and switch between Dark, Light, and High contrast themes."))}</p>
        </div>
      </div>

      <div class="profile-card">
        <div class="setting-row">
          <div>
            <div class="meta-cell-cap">${esc(t("TEXT SIZE"))}</div>
            <div style="margin-top:4px;font-weight:700;">${esc(scaleStatus)}</div>
          </div>
          <div class="setting-controls">
            <button id="scale-down-btn" type="button" class="pill-btn pill-btn--compact" ${acc.text_scale <= 0.81 ? "disabled" : ""}>${esc(t("A−  Smaller"))}</button>
            <button id="scale-up-btn" type="button" class="pill-btn pill-btn--primary pill-btn--compact" ${acc.text_scale >= 1.39 ? "disabled" : ""}>${esc(t("A+  Larger"))}</button>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="meta-cell-cap">${esc(t("APPEARANCE THEME"))}</div>
            <div style="margin-top:4px;font-weight:700;">${esc(
              t({ dark: "Dark  ·  Default", light: "Light", high_contrast: "High contrast" }[acc.theme] || "Dark  ·  Default")
            )}</div>
          </div>
          <div class="setting-controls" id="theme-btns"></div>
        </div>

        <div class="setting-row">
          <div>
            <div class="meta-cell-cap">${esc(t("LANGUAGE"))}</div>
            <div style="margin-top:4px;font-weight:700;">${esc(
              t(acc.language === "cy" ? "Cymraeg  ·  Welsh" : "English  ·  Default")
            )}</div>
          </div>
          <div class="setting-controls" id="lang-btns"></div>
        </div>

        <div class="setting-row">
          <div>
            <div class="meta-cell-cap">${esc(t("ANIMATIONS"))}</div>
            <div style="margin-top:4px;font-weight:700;">${esc(
              t(acc.reduced_motion ? "Reduced motion  ·  Faster on older devices" : "Smooth  ·  Default")
            )}</div>
          </div>
          <div class="setting-controls" id="motion-btns"></div>
        </div>

        <div class="setting-row">
          <div>
            <div class="meta-cell-cap">${esc(t("SCREEN READER"))}</div>
            <div style="margin-top:4px;font-weight:700;">${esc(
              t(acc.screen_reader ? "On  ·  Reads buttons, pages, and cards aloud" : "Off  ·  Default")
            )}</div>
          </div>
          <div class="setting-controls" id="sr-btns"></div>
        </div>

        <div class="setting-row" style="justify-content:flex-end;">
          <button id="reset-acc-btn" type="button" class="pill-btn pill-btn--compact">${esc(t("Reset accessibility settings"))}</button>
        </div>
      </div>

      <div class="section-header">
        <div>
          <h2 class="section-title">${esc(t("Q&A"))}</h2>
          <p class="section-subtitle">${esc(t("Select a question below to see how BBC Sounds features work."))}</p>
        </div>
      </div>

      <div id="qa-accordion" class="qa-card"></div>
    `;

    const nameInput = document.getElementById("profile-name-input");
    const nameHeading = document.getElementById("profile-display-name");
    const nameMsg = document.getElementById("name-status-msg");
    const clearNameBtn = document.getElementById("clear-name-btn");

    const saveName = async (val) => {
      const res = await api("/api/profile/name", { method: "POST", body: { name: val } });
      state.user.name = res.name;
      nameInput.value = res.name;
      nameHeading.textContent = res.name || t("BBC Sounds listener");
      clearNameBtn.disabled = !res.name;
      nameMsg.textContent = res.name
        ? `Saved — Home will greet you as "Good to have you back, ${res.name}!"`
        : t("Name cleared.");
    };
    document.getElementById("save-name-btn").onclick = () => saveName(nameInput.value);
    nameInput.onkeydown = (e) => {
      if (e.key === "Enter") saveName(nameInput.value);
    };
    clearNameBtn.onclick = () => saveName("");

    const avRow = document.getElementById("avatar-picker");
    PREMADE_AVATARS.forEach(([key, label]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "avatar-choice" + (u.avatar === key ? " selected" : "");
      btn.innerHTML = `${renderAvatarSVG(key, 52, u.avatar === key)}<span>${esc(label)}</span>`;
      btn.onclick = async () => {
        const res = await api("/api/profile/avatar", { method: "POST", body: { avatar: key } });
        state.user.avatar = res.avatar;
        renderSettingsPage();
      };
      avRow.appendChild(btn);
    });

    const pwCur = document.getElementById("pw-cur");
    const pwNew = document.getElementById("pw-new");
    const pwCfm = document.getElementById("pw-cfm");
    const pwMsg = document.getElementById("pw-status-msg");

    const refreshPwHint = () => {
      const p1 = pwNew.value;
      const p2 = pwCfm.value;
      if (p2 && p1 !== p2) {
        pwMsg.textContent = "Passwords must match.";
        pwMsg.style.color = "#ff6b6b";
        return;
      }
      const st = passwordStrength(p1);
      pwMsg.textContent = p2 && p1 === p2 && st.text ? `${st.text}  ·  Passwords match ✓` : st.text;
      pwMsg.style.color = st.color;
    };
    pwNew.oninput = refreshPwHint;
    pwCfm.oninput = refreshPwHint;

    document.getElementById("update-pw-btn").onclick = async () => {
      try {
        await api("/api/profile/password", {
          method: "POST",
          body: {
            current_password: pwCur.value,
            new_password: pwNew.value,
            confirm_password: pwCfm.value,
          },
        });
        pwCur.value = "";
        pwNew.value = "";
        pwCfm.value = "";
        pwMsg.textContent = t("Password updated.");
        pwMsg.style.color = "#7ce38b";
      } catch (err) {
        pwMsg.textContent = err.message;
        pwMsg.style.color = "#ff9868";
      }
    };

    document.getElementById("edit-survey-btn").onclick = () =>
      Anim.slideStageTransition(pageStage, mainScroll, 1, 1, isReducedMotion(), () =>
        Promise.resolve(renderSurveyEditorPage())
      );

    const resetSurveyBtn = document.getElementById("reset-survey-btn");
    if (resetSurveyBtn) {
      resetSurveyBtn.onclick = () => {
        confirmDialog(
          "Reset survey",
          "Clear your favourite genres and episode-length preference?",
          "Reset survey",
          async () => {
            const res = await api("/api/profile/preferences", { method: "DELETE" });
            state.user = res.user;
            delete state.tabOrderCache["for_you_payload"];
            renderSettingsPage();
          }
        );
      };
    }

    const updateAcc = async (patch) => {
      const res = await api("/api/profile/accessibility", { method: "POST", body: patch });
      state.user.accessibility = res.accessibility;
      applyAccessibilityToDOM(res.accessibility);
      renderNavBar();
      renderMiniBar();
      renderSettingsPage();
    };

    document.getElementById("scale-down-btn").onclick = () =>
      updateAcc({ text_scale: Math.max(0.8, Number((acc.text_scale - 0.1).toFixed(2))) });
    document.getElementById("scale-up-btn").onclick = () =>
      updateAcc({ text_scale: Math.min(1.4, Number((acc.text_scale + 0.1).toFixed(2))) });
    document.getElementById("reset-acc-btn").onclick = () => updateAcc({ reset: true });

    const mountToggleGroup = (containerId, options, activeVal, onPick) => {
      const box = document.getElementById(containerId);
      options.forEach(([val, label]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pill-btn pill-btn--compact" + (activeVal === val ? " pill-btn--primary" : "");
        b.textContent = t(label);
        b.onclick = () => onPick(val);
        box.appendChild(b);
      });
    };

    mountToggleGroup(
      "theme-btns",
      [
        ["dark", "Dark"],
        ["light", "Light"],
        ["high_contrast", "High contrast"],
      ],
      acc.theme,
      (v) => updateAcc({ theme: v })
    );
    mountToggleGroup(
      "lang-btns",
      [
        ["en", "English"],
        ["cy", "Cymraeg (Welsh)"],
      ],
      acc.language,
      (v) => updateAcc({ language: v })
    );
    mountToggleGroup(
      "motion-btns",
      [
        [false, "Smooth"],
        [true, "Reduced motion"],
      ],
      Boolean(acc.reduced_motion),
      (v) => updateAcc({ reduced_motion: v })
    );
    mountToggleGroup(
      "sr-btns",
      [
        [false, "Off"],
        [true, "On"],
      ],
      Boolean(acc.screen_reader),
      (v) => updateAcc({ screen_reader: v })
    );

    const qaBox = document.getElementById("qa-accordion");
    qaItems.forEach(([qText, aText]) => {
      const item = document.createElement("div");
      item.className = "qa-item";
      item.innerHTML = `
        <button type="button" class="qa-question">
          <span class="qa-arrow">▸</span>
          <span>${esc(t(qText))}</span>
        </button>
        <div class="qa-answer">${esc(t(aText))}</div>
      `;
      item.querySelector(".qa-question").onclick = () => item.classList.toggle("open");
      qaBox.appendChild(item);
    });
  }

  function renderSurveyEditorPage() {
    const selectedGenres = [...(state.user?.favorite_genres || [])].slice(0, 5);
    let selectedLength = state.user?.length_preference || "Medium";
    if (!["Short", "Medium", "Long"].includes(selectedLength)) selectedLength = "Medium";

    const genresList = state.allGenres.length
      ? state.allGenres
      : [
          "News", "Travel", "History", "Comedy", "True Crime", "Technology",
          "Science", "Business", "Gaming", "Entertainment", "Sport", "Health",
        ];

    pageStage.innerHTML = `
      <div class="page-header">
        <h1 class="page-title">${esc(t("Build your listening profile"))}</h1>
        <p class="page-subtitle">${esc(t("Choose up to five genres and an episode length."))}</p>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;">
        <span class="meta-cell-cap">${esc(t("FAVOURITE GENRES"))}</span>
        <span id="survey-counter" style="font-size:0.84rem;font-weight:700;color:var(--orange-hl);"></span>
      </div>
      <div id="survey-genres-grid" class="survey-genre-grid"></div>

      <div class="section-header">
        <div>
          <h2 class="section-title">${esc(t("Episode length"))}</h2>
          <p class="section-subtitle">${esc(t("Pick the average episode length you enjoy most."))}</p>
        </div>
      </div>
      <div id="survey-length-row" class="length-choices"></div>

      <div id="survey-err" style="min-height:1.2rem;font-size:0.86rem;color:#ff9868;margin-bottom:8px;"></div>
      <div style="display:flex;gap:10px;">
        <button id="save-survey-btn" type="button" class="pill-btn pill-btn--primary">${esc(t("Save preferences"))}</button>
        <button id="cancel-survey-btn" type="button" class="pill-btn pill-btn--compact">${esc(t("Cancel"))}</button>
      </div>
    `;

    const counterEl = document.getElementById("survey-counter");
    const gridEl = document.getElementById("survey-genres-grid");
    const lenRow = document.getElementById("survey-length-row");
    const errEl = document.getElementById("survey-err");

    function renderTiles() {
      counterEl.textContent = `${selectedGenres.length} / 5 selected`;
      gridEl.innerHTML = "";
      genresList.forEach((gName, idx) => {
        const isSel = selectedGenres.includes(gName);
        const [lightCol, midCol, outCol] = GENRE_CIRCLE_COLOURS[idx % GENRE_CIRCLE_COLOURS.length];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "survey-tile" + (isSel ? " selected" : "");
        btn.innerHTML = `
          <svg width="56" height="56" viewBox="0 0 56 56">
            <circle cx="28" cy="28" r="26" fill="${outCol}"/>
            <circle cx="28" cy="28" r="22" fill="${midCol}"/>
            <circle cx="28" cy="28" r="17" fill="${lightCol}"/>
            <circle cx="28" cy="28" r="11" fill="${midCol}"/>
            <text x="28" y="33" text-anchor="middle" fill="#ffffff" font-size="16" font-weight="800">${esc(
              gName.slice(0, 1).toUpperCase()
            )}</text>
          </svg>
          <span class="survey-tile-label">${esc(t(gName))}</span>
        `;
        btn.onclick = () => {
          errEl.textContent = "";
          const pos = selectedGenres.indexOf(gName);
          if (pos >= 0) selectedGenres.splice(pos, 1);
          else if (selectedGenres.length >= 5) {
            errEl.textContent = "Choose up to five favourite genres.";
            return;
          } else {
            selectedGenres.push(gName);
          }
          renderTiles();
        };
        gridEl.appendChild(btn);
      });
    }

    function renderLengths() {
      lenRow.innerHTML = "";
      ["Short", "Medium", "Long"].forEach((lenKey) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pill-btn" + (selectedLength === lenKey ? " pill-btn--primary" : "");
        b.textContent = `${t(lenKey)} episodes`;
        b.onclick = () => {
          selectedLength = lenKey;
          renderLengths();
        };
        lenRow.appendChild(b);
      });
    }

    renderTiles();
    renderLengths();

    document.getElementById("cancel-survey-btn").onclick = () =>
      Anim.slideStageTransition(pageStage, mainScroll, -1, 1, isReducedMotion(), () => renderSettingsPage());

    document.getElementById("save-survey-btn").onclick = async () => {
      if (!selectedGenres.length) {
        errEl.textContent = "Select at least one favourite genre to continue.";
        return;
      }
      try {
        const res = await api("/api/profile/preferences", {
          method: "POST",
          body: { genres: selectedGenres, length_preference: selectedLength },
        });
        state.user = res.user;
        delete state.tabOrderCache["for_you_payload"];
        navigateToTab("For you");
      } catch (err) {
        errEl.textContent = err.message;
      }
    };
  }

  // --- PROGRAMME DETAILS PAGE + HERO TRANSITION ENGINE ---

  async function openPodcastDetailWithHero(itemSummary, heroOpts) {
    if (state.transitionActive) return;
    state.transitionActive = true;
    try {
      await Anim.animateHeroToDetail({
        sourceKind: heroOpts.sourceKind,
        sourceBoxEl: heroOpts.sourceBoxEl,
        sourceCoverEl: heroOpts.sourceCoverEl,
        sourceTitleEl: heroOpts.sourceTitleEl,
        miniBarEl: miniBar,
        viewportEl: viewportArea,
        heroLayerEl: heroLayer,
        coverHTML: renderCoverHTML(itemSummary),
        titleText: itemSummary.title,
        categoryText: itemSummary.category,
        avgText: itemSummary.average_text,
        isReducedMotion: isReducedMotion(),
        renderDetailAsync: () =>
          openPodcastDetail(itemSummary.id, {
            showSimulatedNotice: heroOpts.showSimulatedNotice,
            showDownloadNotice: heroOpts.showDownloadNotice,
          }),
      });
    } finally {
      state.transitionActive = false;
    }
  }

  async function openPodcastDetail(podcastId, opts = {}) {
    if (state.activeTab !== "Programme details") {
      state.lastNonDetailTab = state.activeTab;
    }
    state.activeTab = "Programme details";
    renderNavBar();
    renderMiniBar();
    mainScroll.scrollTop = 0;

    const data = await api(`/api/podcasts/${podcastId}`);
    const p = data.podcast;
    state.activeDetailPodcast = p;
    speak(`${p.title}, ${t(p.category)}`);

    const backName = state.lastNonDetailTab || "Genres";
    const lenText = p.length_mins == null ? "Episode length not listed" : `${p.length_mins} minutes`;
    const playsCount = p.times_listened || 0;
    const playsSummary = playsCount
      ? `<div id="detail-plays-text" class="detail-plays-big">${esc(
          t(`${playsCount} ${playsCount === 1 ? "play" : "plays"}`)
        )}</div>`
      : `<div id="detail-plays-text" class="detail-plays-empty">${esc(
          t("You haven't listened to this podcast yet.")
        )}</div>`;

    const starSVGPath =
      "M15 1.8 L18.9 9.8 L27.7 11.1 L21.3 17.3 L22.8 26.1 L15 21.9 L7.2 26.1 L8.7 17.3 L2.3 11.1 L11.1 9.8 Z";

    function buildRatingBarsHTML(counts) {
      const vals = [5, 4, 3, 2, 1].map((s) => Number(counts[String(s)] || 0));
      const maxC = Math.max(1, ...vals);
      return [5, 4, 3, 2, 1]
        .map((star) => {
          const c = Number(counts[String(star)] || 0);
          const pct = Math.round((c / maxC) * 100);
          return `<div class="rating-bar-row">
            <span class="rating-bar-label">${star} ★</span>
            <div class="rating-bar-track"><div class="rating-bar-fill" style="width:${pct}%"></div></div>
            <span class="rating-bar-count ${c > 0 ? "non-zero" : ""}">${c}</span>
          </div>`;
        })
        .join("");
    }

    pageStage.style.transform = "";
    pageStage.innerHTML = `
      <div class="detail-top-bar">
        <button id="detail-back-btn" type="button" class="pill-btn pill-btn--compact">
          ${esc(t(`←  Back to ${backName}`))}
        </button>
        <span class="eyebrow">${esc(t("NOW PLAYING"))}</span>
      </div>

      <div class="detail-column">
        <hr class="detail-rule" />

        <div class="detail-hero">
          <div id="detail-cover-target" class="detail-cover-wrap">
            ${renderCoverHTML(p)}
          </div>

          <div class="detail-right">
            <div class="eyebrow">${esc(t((p.category || "Programme").toUpperCase()))}</div>
            <h1 class="detail-title">${esc(p.title)}</h1>
            <div class="detail-meta">BBC SOUNDS  ·  ${esc(lenText)}</div>

            <div class="detail-controls-row">
              <button id="detail-listen-btn" type="button" class="detail-play-group">
                <span class="detail-play-sq">
                  <svg viewBox="0 0 24 24"><polygon points="7,4 7,20 20,12"/></svg>
                </span>
                <span class="detail-play-label">${esc(t("Listen now"))}</span>
              </button>

              <div class="detail-v-divider"></div>

              <div class="detail-action-stack">
                <button id="detail-fav-btn" type="button" class="pill-btn ${
                  p.is_favourite ? "pill-btn--primary" : ""
                } pill-btn--compact">
                  ${esc(t(p.is_favourite ? "♥  Remove from favourites" : "♥  Save to favourites"))}
                </button>
                <button id="detail-rate-btn" type="button" class="pill-btn pill-btn--compact">
                  ${esc(t("★  Rate this programme"))}
                </button>
              </div>
            </div>

            <div style="margin-top:12px;">
              <span id="detail-sim-notice" class="sim-notice"></span>
            </div>
          </div>
        </div>

        <hr class="detail-rule" style="margin-bottom:20px;" />

        <div class="detail-bottom-grid">
          <div class="sub-card">
            <div class="eyebrow">${esc(t("YOUR LISTENING"))}</div>
            ${playsSummary}
            <hr class="thin-divider" />
            <div class="detail-rating-head">
              <span class="meta-cell-cap">${esc(t("YOUR RATING"))}</span>
              <span id="detail-user-score" style="font-size:0.86rem;font-weight:800;color:${
                p.user_rating > 0 ? "var(--gold-star)" : "var(--text-gray)"
              };">${p.user_rating > 0 ? `${p.user_rating} / 5` : esc(t("Not rated"))}</span>
            </div>
            <div id="detail-stars-box" class="detail-stars-row">
              ${[1, 2, 3, 4, 5]
                .map(
                  (s) => `<svg class="detail-star-svg" data-star="${s}" viewBox="0 0 30 28">
                    <path d="${starSVGPath}" fill="${s <= p.user_rating ? "var(--gold-star)" : "var(--star-empty)"}"/>
                  </svg>`
                )
                .join("")}
            </div>
          </div>

          <div class="sub-card">
            <div class="eyebrow">${esc(t("LISTENER RATINGS"))}</div>
            <div id="detail-ratings-sub" style="margin-top:3px;font-size:0.84rem;color:${
              p.total_ratings ? "var(--text-white)" : "var(--text-gray)"
            };">${
      p.total_ratings
        ? `${p.total_ratings} ${p.total_ratings === 1 ? "rating" : "ratings"}  ·  <span id="detail-ratings-avg">${esc(t(p.average_text))}</span>`
        : `<span id="detail-ratings-avg">${esc(t("No listener ratings yet."))}</span>`
    }</div>
            <div id="detail-ratings-bars" class="ratings-bars">
              ${buildRatingBarsHTML(p.rating_counts)}
            </div>
          </div>
        </div>

        <div class="sub-card" style="margin-bottom:20px;">
          <div class="eyebrow">${esc(t("PROGRAMME DETAILS"))}</div>
          <div class="detail-info-grid">
            <div>
              <div class="meta-cell-cap">${esc(t("NEW EPISODES"))}</div>
              <div class="meta-cell-val">${esc(p.release_frequency)}</div>
            </div>
            <div>
              <div class="meta-cell-cap">${esc(t("BBC REGION"))}</div>
              <div class="meta-cell-val">${esc(p.region)}</div>
            </div>
            <div>
              <div class="meta-cell-cap">${esc(t("DOWNLOADS"))}</div>
              <div id="detail-dl-count" class="meta-cell-val">${Number(p.download_count || 0).toLocaleString()}</div>
            </div>
            <div>
              <div class="meta-cell-cap">${esc(t("AWARD WINNER"))}</div>
              <div class="meta-cell-val ${p.award_winner ? "award" : ""}">${esc(
      p.award_winner ? t("★  Award Winner") : t("No")
    )}</div>
            </div>
            <div>
              <button id="detail-dl-btn" type="button" class="pill-btn ${
                p.is_downloaded ? "" : "pill-btn--primary"
              } pill-btn--compact">
                ${esc(p.is_downloaded ? t("×  Remove download") : `☁  ${t("Download")}`)}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    const noticeEl = document.getElementById("detail-sim-notice");
    if (opts.showSimulatedNotice) flashNotice(noticeEl, "Playback is simulated");
    else if (opts.showDownloadNotice) flashNotice(noticeEl, "Download is simulated");

    // Back button -> navigateToTab(backName) automatically runs shrinkDetailToOrigin!
    document.getElementById("detail-back-btn").onclick = () => navigateToTab(backName);

    // Listen Now
    document.getElementById("detail-listen-btn").onclick = async () => {
      if (state.transitionActive) return;
      const res = await api(`/api/podcasts/${p.id}/listen`, { method: "POST", body: {} });
      state.user.last_listened = res.last_listened;
      state.detailOrigin = null; // Going back now shrinks into the mini-bar!
      p.times_listened = res.times_listened;

      if (res.first_time && !isReducedMotion()) {
        state.showcaseSpec = {
          mode: "history",
          action: "insert",
          podcastId: p.id,
          returnDetailId: p.id,
        };
        navigateToTab("History");
        return;
      }

      const playsEl = document.getElementById("detail-plays-text");
      playsEl.className = "detail-plays-big";
      playsEl.textContent = t(`${res.times_listened} ${res.times_listened === 1 ? "play" : "plays"}`);
      flashNotice(noticeEl, "Playback is simulated");
    };

    // Save / Remove Favourite with Showcase Transition
    document.getElementById("detail-fav-btn").onclick = async () => {
      if (state.transitionActive) return;
      const res = await api(`/api/podcasts/${p.id}/favourite`, { method: "POST", body: {} });
      state.user.favorite_podcasts = res.favorite_podcasts;
      state.detailOrigin = null;
      if (!isReducedMotion()) {
        state.showcaseSpec = {
          mode: "favourites",
          action: res.is_favourite ? "insert" : "evaporate",
          podcastId: p.id,
          ghostCard: p,
          returnDetailId: p.id,
        };
        navigateToTab("Favourites");
      } else {
        openPodcastDetail(p.id);
      }
    };

    // Download Toggle with Showcase Transition
    document.getElementById("detail-dl-btn").onclick = async () => {
      if (state.transitionActive) return;
      const res = await api(`/api/podcasts/${p.id}/download`, { method: "POST", body: {} });
      state.detailOrigin = null;
      if (!isReducedMotion()) {
        state.showcaseSpec = {
          mode: "downloads",
          action: res.is_downloaded ? "insert" : "evaporate",
          podcastId: p.id,
          ghostCard: p,
          returnDetailId: p.id,
          showDownloadNotice: res.is_downloaded,
        };
        navigateToTab("Downloads");
      } else {
        openPodcastDetail(p.id, { showDownloadNotice: res.is_downloaded });
      }
    };

    // Rate Programme (button + inline stars) with Elastic Golden Star-Wave + Live Bar Growth
    const triggerRate = () => {
      if (!p.times_listened && !p.user_rating) {
        flashNotice(noticeEl, "You can't rate this programme until you've listened to it.");
        return;
      }
      openRatingModal(p.id, p.user_rating || 5, (res) => {
        p.user_rating = res.user_rating;
        p.rating_counts = res.rating_counts;
        p.total_ratings = res.total_ratings;
        p.average_text = res.average_text;

        const scoreEl = document.getElementById("detail-user-score");
        scoreEl.textContent = `${res.user_rating} / 5`;
        scoreEl.style.color = "var(--gold-star)";

        const starEls = document.querySelectorAll("#detail-stars-box .detail-star-svg");
        starEls.forEach((svgEl, idx) => {
          const lit = idx + 1 <= res.user_rating;
          const pathEl = svgEl.querySelector("path");
          svgEl.classList.remove("pop-wave");
          if (lit && !isReducedMotion()) {
            pathEl.setAttribute("fill", "var(--star-empty)");
            setTimeout(() => {
              pathEl.setAttribute("fill", "var(--gold-star)");
              void svgEl.offsetWidth;
              svgEl.style.animationDelay = "0ms";
              svgEl.classList.add("pop-wave");
            }, idx * 105);
          } else {
            pathEl.setAttribute("fill", lit ? "var(--gold-star)" : "var(--star-empty)");
          }
        });

        const subEl = document.getElementById("detail-ratings-sub");
        subEl.style.color = "var(--text-white)";
        subEl.textContent = `${res.total_ratings} ${res.total_ratings === 1 ? "rating" : "ratings"}  ·  ${t(
          res.average_text
        )}`;
        document.getElementById("detail-ratings-bars").innerHTML = buildRatingBarsHTML(res.rating_counts);
      });
    };

    document.getElementById("detail-rate-btn").onclick = triggerRate;
    document.querySelectorAll("#detail-stars-box .detail-star-svg").forEach((svgEl) => {
      svgEl.onclick = triggerRate;
    });
  }

  // --- Login Form, Create Account & Reset Password Modals ---

  function bindLoginEvents() {
    const form = document.getElementById("login-form");
    const idInput = document.getElementById("login-id-input");
    const pwInput = document.getElementById("login-pw-input");
    const statusEl = document.getElementById("login-status");
    const submitBtn = document.getElementById("login-submit-btn");

    function startCooldown(seconds) {
      clearInterval(state.cooldownTimer);
      let rem = seconds;
      idInput.disabled = true;
      pwInput.disabled = true;
      submitBtn.disabled = true;
      statusEl.classList.remove("ok");
      statusEl.textContent = `Too many failed attempts. Try again in ${rem}s.`;
      state.cooldownTimer = setInterval(() => {
        rem--;
        if (rem <= 0) {
          clearInterval(state.cooldownTimer);
          idInput.disabled = false;
          pwInput.disabled = false;
          submitBtn.disabled = false;
          statusEl.textContent = "You can try signing in again.";
          pwInput.focus();
        } else {
          statusEl.textContent = `Too many failed attempts. Try again in ${rem}s.`;
        }
      }, 1000);
    }

    form.onsubmit = async (e) => {
      e.preventDefault();
      if (state.transitionActive) return;
      statusEl.classList.remove("ok");
      statusEl.textContent = "";
      try {
        const res = await api("/api/auth/login", {
          method: "POST",
          body: { listener_id: idInput.value.trim(), password: pwInput.value },
        });
        state.sessionToken = res.token || "";
        if (state.sessionToken) localStorage.setItem("bbc_session_token", state.sessionToken);
        state.user = res.user;
        state.genresCatalog = res.genres || [];
        state.allGenres = res.all_genres || [];
        pwInput.value = "";
        state.transitionActive = true;
        vinylCtrl.stop();

        Anim.expandLoginButtonToHome(
          submitBtn,
          loginCurtain,
          isReducedMotion(),
          async () => {
            applyAccessibilityToDOM(state.user.accessibility);
            loginView.classList.add("hidden");
            appShell.classList.remove("hidden");
            state.activeTab = "Home";
            state.lastNonDetailTab = "Home";
            renderNavBar();
            renderMiniBar();
            await renderHomePage();
          },
          () => {
            state.transitionActive = false;
          }
        );
      } catch (err) {
        pwInput.value = "";
        if (err.status === 429 && err.data?.retry_after) {
          startCooldown(err.data.retry_after);
        } else {
          statusEl.textContent = err.message;
        }
      }
    };

    // Create Account Modal
    document.getElementById("open-register-btn").onclick = () => {
      let chosenAge = "19-25";
      openModal(
        `<h3 style="margin:0 0 4px;font-size:1.25rem;">Create a new account</h3>
         <p style="margin:0 0 12px;font-size:0.84rem;color:var(--text-gray);">
           A new Listener ID will be assigned to you automatically. Choose your age group and a password.
         </p>
         <div class="field-caption">AGE GROUP</div>
         <div id="reg-age-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;"></div>

         <label class="field-caption" for="reg-pw">PASSWORD</label>
         <div class="input-shell"><input id="reg-pw" type="password" /></div>
         <div id="reg-strength" style="font-size:0.76rem;margin:5px 0 6px;"></div>

         <label class="field-caption" for="reg-cfm">CONFIRM PASSWORD</label>
         <div class="input-shell"><input id="reg-cfm" type="password" /></div>
         <div id="reg-match" style="font-size:0.76rem;margin:5px 0 8px;"></div>

         <div id="reg-err" style="font-size:0.82rem;color:#ff9868;min-height:1.1rem;margin-bottom:8px;"></div>
         <div style="display:flex;gap:8px;">
           <button id="reg-submit" type="button" class="pill-btn pill-btn--primary pill-btn--compact">Create account</button>
           <button id="reg-cancel" type="button" class="pill-btn pill-btn--compact">Cancel</button>
         </div>`
      );

      const ageRow = document.getElementById("reg-age-row");
      const paintAges = () => {
        ageRow.innerHTML = "";
        ["16-18", "19-25", "26-35", "36-50", "50+"].forEach((ag) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "pill-btn pill-btn--compact" + (chosenAge === ag ? " pill-btn--primary" : "");
          b.textContent = ag;
          b.onclick = () => {
            chosenAge = ag;
            paintAges();
          };
          ageRow.appendChild(b);
        });
      };
      paintAges();

      const pw1 = document.getElementById("reg-pw");
      const pw2 = document.getElementById("reg-cfm");
      const stEl = document.getElementById("reg-strength");
      const mtEl = document.getElementById("reg-match");
      const errEl = document.getElementById("reg-err");

      const updateHints = () => {
        const s = passwordStrength(pw1.value);
        stEl.textContent = s.text;
        stEl.style.color = s.color;
        if (!pw2.value) mtEl.textContent = "";
        else if (pw1.value === pw2.value) {
          mtEl.textContent = "Passwords match ✓";
          mtEl.style.color = "#7ce38b";
        } else {
          mtEl.textContent = "Passwords must match.";
          mtEl.style.color = "#ff6b6b";
        }
      };
      pw1.oninput = updateHints;
      pw2.oninput = updateHints;

      document.getElementById("reg-cancel").onclick = closeModal;
      document.getElementById("reg-submit").onclick = async () => {
        try {
          const res = await api("/api/auth/register", {
            method: "POST",
            body: { age_group: chosenAge, password: pw1.value, confirm_password: pw2.value },
          });
          idInput.value = String(res.listener_id);
          pwInput.value = "";
          statusEl.classList.add("ok");
          statusEl.textContent = `Account created! Your new Listener ID is ${res.listener_id}. Enter your password to sign in.`;
          closeModal();
          pwInput.focus();
        } catch (err) {
          errEl.textContent = err.message;
        }
      };
    };

    // Reset Password Modal
    document.getElementById("open-reset-pw-btn").onclick = () => {
      openModal(
        `<h3 style="margin:0 0 4px;font-size:1.25rem;">Reset password</h3>
         <p style="margin:0 0 12px;font-size:0.84rem;color:var(--text-gray);">
           Enter your listener ID and choose a new password.
         </p>
         <label class="field-caption" for="rst-id">LISTENER ID</label>
         <div class="input-shell"><input id="rst-id" type="text" value="${esc(idInput.value.trim())}" /></div>

         <label class="field-caption" for="rst-pw">NEW PASSWORD</label>
         <div class="input-shell"><input id="rst-pw" type="password" /></div>
         <div id="rst-strength" style="font-size:0.76rem;margin:5px 0 6px;"></div>

         <label class="field-caption" for="rst-cfm">CONFIRM NEW PASSWORD</label>
         <div class="input-shell"><input id="rst-cfm" type="password" /></div>
         <div id="rst-match" style="font-size:0.76rem;margin:5px 0 8px;"></div>

         <div id="rst-err" style="font-size:0.82rem;color:#ff9868;min-height:1.1rem;margin-bottom:8px;"></div>
         <div style="display:flex;gap:8px;">
           <button id="rst-submit" type="button" class="pill-btn pill-btn--primary pill-btn--compact">Save password</button>
           <button id="rst-cancel" type="button" class="pill-btn pill-btn--compact">Cancel</button>
         </div>`
      );

      const rid = document.getElementById("rst-id");
      const rpw = document.getElementById("rst-pw");
      const rcfm = document.getElementById("rst-cfm");
      const stEl = document.getElementById("rst-strength");
      const mtEl = document.getElementById("rst-match");
      const errEl = document.getElementById("rst-err");

      const updateHints = () => {
        const s = passwordStrength(rpw.value);
        stEl.textContent = s.text;
        stEl.style.color = s.color;
        if (!rcfm.value) mtEl.textContent = "";
        else if (rpw.value === rcfm.value) {
          mtEl.textContent = "Passwords match ✓";
          mtEl.style.color = "#7ce38b";
        } else {
          mtEl.textContent = "Passwords must match.";
          mtEl.style.color = "#ff6b6b";
        }
      };
      rpw.oninput = updateHints;
      rcfm.oninput = updateHints;

      document.getElementById("rst-cancel").onclick = closeModal;
      document.getElementById("rst-submit").onclick = async () => {
        try {
          const res = await api("/api/auth/reset-password", {
            method: "POST",
            body: {
              listener_id: rid.value.trim(),
              new_password: rpw.value,
              confirm_password: rcfm.value,
            },
          });
          idInput.value = String(res.listener_id);
          pwInput.value = "";
          statusEl.classList.add("ok");
          statusEl.textContent = `Password updated for listener ${res.listener_id}. You can now sign in.`;
          closeModal();
          pwInput.focus();
        } catch (err) {
          errEl.textContent = err.message;
        }
      };
    };
  }

  // --- Bootstrap ---

  async function init() {
    bindLoginEvents();
    try {
      const sess = await api("/api/session");
      state.genresCatalog = sess.genres || [];
      state.allGenres = sess.all_genres || [];
      if (sess.authenticated && sess.user) {
        state.user = sess.user;
        applyAccessibilityToDOM(state.user.accessibility);
        loginView.classList.add("hidden");
        appShell.classList.remove("hidden");
        await navigateToTab("Home", { noSlide: true, force: true });
        return;
      }
    } catch (_e) {
      /* fall back to login view */
    }
    loginView.classList.remove("hidden");
    appShell.classList.add("hidden");
    vinylCtrl.start();
  }

  init();
})();

/* =====================================================================
   FAUNAGUESSR GAME
   ===================================================================== */
(function () {
  "use strict";

  /* ---------------- CONFIG ---------------- */
  const MAX_GUESSES = 15;
  const DAILY_HINT_UNLOCK = 5;                 // Daily: clues unlock after this many guesses
  const DAILY_EPOCH_UTC = Date.UTC(2026, 11, 2); // Daily #1 = Dec 2, 2026
  const DAILY_COOLDOWN_DAYS = 60;              // an animal can't repeat within this many days (capped to list size)
  const WEIGHT_HIT = 0.05;                     // within 5%  -> green
  const WEIGHT_NEAR = 0.25;                    // within 25% -> yellow
  const BG_FOLDER = "images/backgrounds/";
  const BG_INTERVAL_MS = 7000;

  const IUCN = {
    LC: { rank: 0, label: "Least Concern" },
    NT: { rank: 1, label: "Near Threatened" },
    VU: { rank: 2, label: "Vulnerable" },
    EN: { rank: 3, label: "Endangered" },
    CR: { rank: 4, label: "Critically Endangered" },
    EW: { rank: 5, label: "Extinct in the Wild" },
    DD: { rank: null, label: "Data Deficient" }
  };
  const CONTINENT_CODES = {
    "Africa": "AF", "Asia": "AS", "Europe": "EU", "North America": "NA",
    "South America": "SA", "Oceania": "OC", "Antarctica": "AN"
  };

  const STORE = {
    stats: "faunaguessr_stats",
    daily: "faunaguessr_daily",
    settings: "faunaguessr_settings",
    seenRules: "faunaguessr_seen_rules"
  };

  const $ = (id) => document.getElementById(id);

  /* ---------------- UTILITIES ---------------- */
  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; }
    return h;
  }
  function seededRandom(seed) {          // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  function readJSON(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full / blocked */ }
  }
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  const genusOf = (a) => a.scientific.split(" ")[0].toLowerCase();
  const byName = new Map(ANIMALS.map((a) => [a.name.toLowerCase(), a]));

  function formatWeight(kg) {
    const fmt = (n) => n.toLocaleString("en", { maximumFractionDigits: n < 10 ? 1 : 0 });
    if (kg < 1) return fmt(kg * 1000) + " g";
    if (kg >= 1000) return fmt(kg / 1000) + " t";
    return fmt(kg) + " kg";
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------------- DAILY PICK ---------------- */
  function dayNumber(date) {
    const d = date || new Date();
    return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - DAILY_EPOCH_UTC) / 86400000);
  }
  // Seeded pick per day, re-rolled if it was a daily within the cooldown window.
  // Same for everyone because it only depends on the date and the animal list.
  const dailyCache = {};
  function dailyAnimal(day) {
    const n = ANIMALS.length;
    if (day < 0) return ANIMALS[((day % n) + n) % n];
    if (dailyCache[day]) return dailyCache[day];
    const cooldown = Math.min(DAILY_COOLDOWN_DAYS, n - 1);
    const picks = [];
    for (let d = 0; d <= day; d++) {
      const recent = new Set(picks.slice(-cooldown));
      const rand = seededRandom(hashString("faunaguessr-daily-" + d));
      let p;
      do { p = Math.floor(rand() * n); } while (recent.has(p));
      picks.push(p);
    }
    dailyCache[day] = ANIMALS[picks[day]];
    return dailyCache[day];
  }

  // Endless: avoid repeating the last few animals.
  const recentEndless = [];
  function randomAnimal() {
    const avoid = Math.min(Math.floor(ANIMALS.length * 0.6), 40);
    const pool = ANIMALS.filter((a) => !recentEndless.includes(a.name));
    const pick = (pool.length ? pool : ANIMALS)[Math.floor(Math.random() * (pool.length || ANIMALS.length))];
    recentEndless.push(pick.name);
    while (recentEndless.length > avoid) recentEndless.shift();
    return pick;
  }

  /* ---------------- COMPARISON ---------------- */
  function compareSets(a, b) {
    const A = new Set(a), B = new Set(b);
    const same = A.size === B.size && [...A].every((x) => B.has(x));
    if (same) return "hit";
    return [...A].some((x) => B.has(x)) ? "near" : "miss";
  }

  function compare(guess, target) {
    const out = {};
    out.species = guess === target ? "hit" : genusOf(guess) === genusOf(target) ? "near" : "miss";
    out.continent = compareSets(guess.continents, target.continents);
    out.habitat = compareSets(guess.habitats, target.habitats);
    out.diet = guess.diet === target.diet ? "hit" : "miss";

    const gr = IUCN[guess.iucn] ? IUCN[guess.iucn].rank : null;
    const tr = IUCN[target.iucn] ? IUCN[target.iucn].rank : null;
    if (guess.iucn === target.iucn) { out.iucn = "hit"; out.iucnArrow = ""; }
    else if (gr == null || tr == null) { out.iucn = "miss"; out.iucnArrow = ""; }
    else {
      out.iucn = Math.abs(gr - tr) === 1 ? "near" : "miss";
      out.iucnArrow = tr > gr ? "↑" : "↓";
    }

    out.class = guess.class === target.class ? "hit" : "miss";
    out.order = guess.order === target.order ? "hit" : "miss";
    out.family = guess.family === target.family ? "hit" : "miss";

    const diff = Math.abs(guess.weight - target.weight) / target.weight;
    if (guess === target || diff <= WEIGHT_HIT) { out.weight = "hit"; out.weightArrow = ""; }
    else {
      out.weight = diff <= WEIGHT_NEAR ? "near" : "miss";
      out.weightArrow = target.weight > guess.weight ? "↑" : "↓";
    }
    return out;
  }

  /* ---------------- STATE ---------------- */
  // One state per mode, so flipping between Daily and Endless keeps both rounds.
  const states = { daily: null, endless: null };
  let mode = "daily";
  const S = () => states[mode];

  function newState(target) {
    return { target, guesses: [], gameOver: false, won: false, hintsShown: 0, hintView: 0 };
  }

  function loadDailyState() {
    const today = dayNumber();
    const target = dailyAnimal(today);
    const st = newState(target);
    st.day = today;
    const saved = readJSON(STORE.daily, null);
    if (saved && saved.day === today) {
      st.guesses = (saved.guesses || []).map((n) => byName.get(String(n).toLowerCase())).filter(Boolean);
      st.gameOver = !!saved.done;
      st.won = !!saved.won;
      st.hintsShown = saved.hintsShown || 0;
      // If the list changed since the save, re-check the end state from the guesses.
      if (st.guesses.includes(target)) { st.gameOver = true; st.won = true; }
    }
    return st;
  }
  function saveDailyState() {
    const st = states.daily;
    if (!st) return;
    writeJSON(STORE.daily, {
      day: st.day,
      guesses: st.guesses.map((a) => a.name),
      done: st.gameOver,
      won: st.won,
      hintsShown: st.hintsShown
    });
  }

  /* ---------------- STATS (kept separately per mode) ---------------- */
  function blankStats() {
    return { played: 0, won: 0, streak: 0, best: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, "6+": 0 } };
  }
  function getStats(m) {
    const all = readJSON(STORE.stats, {});
    return Object.assign(blankStats(), all[m] || {});
  }
  function recordResult(m, won, guesses) {
    const all = readJSON(STORE.stats, {});
    const s = Object.assign(blankStats(), all[m] || {});
    s.played++;
    if (won) {
      s.won++;
      s.streak++;
      s.best = Math.max(s.best, s.streak);
      const key = guesses <= 5 ? String(guesses) : "6+";
      s.dist[key] = (s.dist[key] || 0) + 1;
    } else {
      s.streak = 0;
    }
    all[m] = s;
    writeJSON(STORE.stats, all);
    return s;
  }
  function renderStatStrip() {
    const s = getStats(mode);
    $("statStreak").textContent = s.streak;
    $("statBest").textContent = s.best;
    $("statWon").textContent = s.won + "/" + s.played;
  }

  /* ---------------- DOM refs ---------------- */
  const guessInput = $("guessInput");
  const guessBtn = $("guessBtn");
  const hintBtn = $("hintBtn");
  const giveUpBtn = $("giveUpBtn");
  const playAgainMain = $("playAgainMain");
  const resultsBtn = $("resultsBtn");
  const suggestionsEl = $("suggestions");
  const boardRows = $("boardRows");
  const boardEmpty = $("boardEmpty");
  const boardScroll = $("boardScroll");

  /* ---------------- BOARD ---------------- */
  function tile(cls, extraCls) {
    const t = el("div", "tile " + cls + (extraCls ? " " + extraCls : ""));
    return t;
  }
  function addArrow(t, arrow, title) {
    if (!arrow) return;
    const a = el("span", "arrow", arrow);
    a.title = title;
    t.appendChild(a);
  }
  function latinTile(cls, text) {
    const t = tile(cls);
    const s = el("span", "t-latin" + (text.length > 13 ? " xlong" : text.length > 10 ? " long" : ""), text);
    t.appendChild(s);
    return t;
  }

  function buildRow(guess, target, opts) {
    const c = compare(guess, target);
    const row = el("div", "board-row" + (opts.animate ? " reveal" : "") + (opts.answer ? " answer-row" : ""));
    const tiles = [];

    // Species
    const sp = tile(c.species, "tile-species");
    sp.appendChild(el("span", "t-name", guess.name));
    sp.appendChild(el("span", "t-sci", guess.scientific));
    if (c.species === "near") sp.title = "Same genus as the answer";
    if (opts.answer) sp.appendChild(el("span", "answer-tag", "Answer"));
    tiles.push(sp);

    // Continent
    const co = tile(c.continent);
    co.appendChild(el("span", "t-codes", guess.continents.map((n) => CONTINENT_CODES[n] || n).join(" · ")));
    co.title = guess.continents.join(", ");
    tiles.push(co);

    // Habitat
    const ha = tile(c.habitat);
    const haList = el("div", "t-list");
    guess.habitats.forEach((h) => haList.appendChild(el("span", null, h)));
    ha.appendChild(haList);
    tiles.push(ha);

    // Diet
    tiles.push(Object.assign(tile(c.diet), { textContent: guess.diet }));

    // IUCN
    const iu = tile(c.iucn);
    iu.appendChild(el("span", "t-big", guess.iucn));
    iu.appendChild(el("span", "t-small", IUCN[guess.iucn] ? IUCN[guess.iucn].label : ""));
    addArrow(iu, c.iucnArrow, c.iucnArrow === "↑" ? "The answer is more threatened" : "The answer is less threatened");
    tiles.push(iu);

    // Class / Order / Family
    tiles.push(latinTile(c.class, guess.class));
    tiles.push(latinTile(c.order, guess.order));
    tiles.push(latinTile(c.family, guess.family));

    // Weight
    const we = tile(c.weight);
    we.appendChild(el("span", "t-big", formatWeight(guess.weight)));
    addArrow(we, c.weightArrow, c.weightArrow === "↑" ? "The answer is heavier" : "The answer is lighter");
    tiles.push(we);

    tiles.forEach((t, i) => { t.style.setProperty("--i", i); row.appendChild(t); });
    row._result = c;
    return row;
  }

  function renderBoard(animateLast) {
    const st = S();
    boardRows.innerHTML = "";
    // Newest guess on top.
    const list = st.guesses.slice().reverse();
    if (st.gameOver && !st.won) {
      boardRows.appendChild(buildRow(st.target, st.target, { animate: false, answer: true }));
    }
    list.forEach((g, i) => {
      boardRows.appendChild(buildRow(g, st.target, { animate: animateLast && i === 0 }));
    });
    boardEmpty.hidden = st.guesses.length > 0 || st.gameOver;
    boardScroll.scrollLeft = 0;
  }

  /* ---------------- FIELD CARD (Wikipedia) ---------------- */
  const wikiCache = new Map();
  function fetchWiki(title) {
    if (wikiCache.has(title)) return wikiCache.get(title);
    const url = "https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(title.replace(/ /g, "_"));
    const req = fetch(url, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || d.type === "disambiguation") return null;
        return {
          extract: d.extract || "",
          thumb: d.thumbnail ? d.thumbnail.source : null,
          url: d.content_urls && d.content_urls.desktop ? d.content_urls.desktop.page : null
        };
      })
      .catch(() => { wikiCache.delete(title); return null; });
    wikiCache.set(title, req);
    return req;
  }
  const wikiUrl = (a) => "https://en.wikipedia.org/wiki/" + encodeURIComponent((a.wiki || a.name).replace(/ /g, "_"));
  function biggerThumb(src, px) {
    return src ? src.replace(/\/(\d+)px-/, "/" + px + "px-") : src;
  }

  let fieldToken = 0;
  function setFieldPhoto(src, alt, position) {
    const box = $("fieldPhoto"), img = $("fieldImg");
    img.style.objectPosition = position || "";
    if (src) {
      img.onload = () => box.classList.add("has-img");
      img.onerror = () => box.classList.remove("has-img");
      img.alt = alt;
      img.src = src;
    } else {
      box.classList.remove("has-img");
      img.removeAttribute("src");
    }
  }
  function resetFieldCard() {
    fieldToken++;
    $("fieldName").textContent = "Your last guess shows up here";
    $("fieldSci").textContent = "";
    $("fieldText").textContent = "Each guess pulls a short summary and photo from Wikipedia, so you learn something even when you miss.";
    $("fieldLink").hidden = true;
    setFieldPhoto(null);
  }
  function showFieldCard(animal) {
    const token = ++fieldToken;
    $("fieldName").textContent = animal.name;
    $("fieldSci").textContent = animal.scientific;
    $("fieldText").textContent = "Loading from Wikipedia…";
    const link = $("fieldLink");
    link.href = wikiUrl(animal);
    link.hidden = false;
    setFieldPhoto(animal.image || null, animal.name, animal.imagePos);
    fetchWiki(animal.wiki || animal.name).then((info) => {
      if (token !== fieldToken) return;
      $("fieldText").textContent = info && info.extract ? info.extract : "No Wikipedia summary available.";
      if (info && info.url) link.href = info.url;
      if (!animal.image) setFieldPhoto(info ? info.thumb : null, animal.name, animal.imagePos);
    });
  }

  /* ---------------- HINTS ---------------- */
  function renderHint() {
    const st = S();
    const box = $("hintBox");
    if (!st.hintsShown) { box.hidden = true; return; }
    box.hidden = false;
    const i = Math.min(st.hintView, st.hintsShown - 1);
    $("hintLabel").textContent = "Clue " + (i + 1) + " of " + st.target.hints.length;
    $("hintText").textContent = st.target.hints[i];
    $("hintNav").hidden = st.hintsShown < 2;
    $("hintPrevBtn").disabled = i <= 0;
    $("hintNextBtn").disabled = i >= st.hintsShown - 1;
  }
  function updateHintButton() {
    const st = S();
    const used = st.hintsShown >= st.target.hints.length;
    hintBtn.disabled = st.gameOver || used;
    hintBtn.title = used ? "No more clues" : "";
  }
  function useHint() {
    const st = S();
    if (st.gameOver) return;
    if (mode === "daily" && st.guesses.length < DAILY_HINT_UNLOCK) {
      const left = DAILY_HINT_UNLOCK - st.guesses.length;
      toast("Clues unlock after " + DAILY_HINT_UNLOCK + " guesses in Daily. " + left + " to go.");
      return;
    }
    if (st.hintsShown >= st.target.hints.length) return;
    st.hintsShown++;
    st.hintView = st.hintsShown - 1;
    if (mode === "daily") saveDailyState();
    renderHint();
    updateHintButton();
  }

  /* ---------------- CONTROLS / UI SYNC ---------------- */
  function renderCounter() {
    const n = S().guesses.length;
    $("guessCounter").innerHTML = "<b>" + n + "</b> / " + MAX_GUESSES + " guesses";
  }

  function syncControls() {
    const st = S();
    const done = st.gameOver;
    guessInput.disabled = done;
    guessBtn.disabled = done;
    giveUpBtn.hidden = done;
    hintBtn.hidden = done;
    resultsBtn.hidden = !done;
    playAgainMain.hidden = !done;
    playAgainMain.textContent = mode === "daily" ? "Play Endless" : "New animal";
    if (done && mode === "daily") guessInput.placeholder = "Come back tomorrow for a new animal";
    else if (done) guessInput.placeholder = "Round over";
    else guessInput.placeholder = "Name an animal…";
    if (!done) updateHintButton();
  }

  function renderAll(animateLast) {
    renderBoard(animateLast);
    renderCounter();
    renderHint();
    syncControls();
    renderStatStrip();
    closeSuggestions();
    const st = S();
    if (st.guesses.length) {
      const last = st.guesses[st.guesses.length - 1];
      showFieldCard(last);
    } else {
      resetFieldCard();
    }
  }

  function setMode(m) {
    if (m === mode && S()) return;
    mode = m;
    if (!states[m]) states[m] = m === "daily" ? loadDailyState() : newState(randomAnimal());
    $("modeDaily").classList.toggle("active", m === "daily");
    $("modeEndless").classList.toggle("active", m === "endless");
    $("modeDaily").setAttribute("aria-selected", m === "daily");
    $("modeEndless").setAttribute("aria-selected", m === "endless");
    renderAll(false);
  }

  function newEndlessRound() {
    states.endless = newState(randomAnimal());
    if (mode !== "endless") setMode("endless");
    else renderAll(false);
    guessInput.focus();
  }

  /* ---------------- AUTOCOMPLETE ---------------- */
  let suggestions = [];
  let activeIndex = -1;

  function findMatches(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    const guessed = new Set(S().guesses.map((a) => a.name));
    const scored = [];
    ANIMALS.forEach((a) => {
      if (guessed.has(a.name)) return;
      const name = a.name.toLowerCase();
      const sci = a.scientific.toLowerCase();
      let score = -1;
      if (name.startsWith(q)) score = 0;
      else if (name.split(/[\s-]+/).some((w) => w.startsWith(q))) score = 1;
      else if (sci.startsWith(q) || sci.split(" ").some((w) => w.startsWith(q))) score = 2;
      if (score >= 0) scored.push({ a, score });
    });
    scored.sort((x, y) => x.score - y.score || x.a.name.localeCompare(y.a.name));
    return scored.slice(0, 8).map((s) => s.a);
  }

  function highlight(text, q) {
    const frag = document.createDocumentFragment();
    const lower = text.toLowerCase();
    let idx = lower.startsWith(q) ? 0 : lower.indexOf(" " + q);
    if (idx > 0) idx += 1;
    if (!q || idx < 0) { frag.append(text); return frag; }
    frag.append(text.slice(0, idx));
    frag.append(el("mark", null, text.slice(idx, idx + q.length)));
    frag.append(text.slice(idx + q.length));
    return frag;
  }

  function openSuggestions() {
    const q = guessInput.value.trim().toLowerCase();
    suggestions = S().gameOver ? [] : findMatches(q);
    activeIndex = -1;
    suggestionsEl.innerHTML = "";
    if (!suggestions.length) { suggestionsEl.classList.remove("open"); return; }
    suggestions.forEach((a, i) => {
      const li = el("li");
      li.setAttribute("role", "option");
      li.dataset.index = i;
      const n = el("span", "s-name");
      n.appendChild(highlight(a.name, q));
      li.appendChild(n);
      li.appendChild(el("span", "s-sci", a.scientific));
      suggestionsEl.appendChild(li);
    });
    suggestionsEl.classList.add("open");
  }
  function closeSuggestions() {
    suggestions = [];
    activeIndex = -1;
    suggestionsEl.innerHTML = "";
    suggestionsEl.classList.remove("open");
  }
  function paintActive() {
    [...suggestionsEl.children].forEach((li, i) => {
      li.classList.toggle("active", i === activeIndex);
      if (i === activeIndex) li.scrollIntoView({ block: "nearest" });
    });
  }
  function chooseFromInput() {
    if (activeIndex >= 0 && suggestions[activeIndex]) return suggestions[activeIndex];
    const typed = guessInput.value.trim().toLowerCase();
    if (!typed) return null;
    const exact = byName.get(typed) || ANIMALS.find((a) => a.scientific.toLowerCase() === typed);
    if (exact) return exact;
    return suggestions[0] || null;
  }

  guessInput.addEventListener("input", openSuggestions);
  guessInput.addEventListener("focus", () => { if (guessInput.value.trim()) openSuggestions(); });
  guessInput.addEventListener("keydown", (e) => {
    const open = suggestionsEl.classList.contains("open");
    if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, suggestions.length - 1);
      paintActive();
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      paintActive();
    } else if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape") {
      closeSuggestions();
    }
  });
  suggestionsEl.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the input
  suggestionsEl.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-index]");
    if (!li) return;
    activeIndex = Number(li.dataset.index);
    submit();
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".input-wrap")) closeSuggestions();
  });
  guessBtn.addEventListener("click", submit);

  function flashError(msg) {
    guessInput.classList.remove("error");
    void guessInput.offsetWidth;
    guessInput.classList.add("error");
    setTimeout(() => guessInput.classList.remove("error"), 900);
    toast(msg);
  }

  /* ---------------- GUESSING ---------------- */
  function submit() {
    const st = S();
    if (st.gameOver) return;
    if (!guessInput.value.trim()) return;
    const animal = chooseFromInput();
    if (!animal) { flashError("That animal isn't in the database (yet)."); return; }
    if (st.guesses.includes(animal)) { flashError("You already guessed " + animal.name + "."); return; }

    st.guesses.push(animal);
    guessInput.value = "";
    closeSuggestions();

    if (animal === st.target) { st.gameOver = true; st.won = true; }
    else if (st.guesses.length >= MAX_GUESSES) { st.gameOver = true; st.won = false; }

    renderBoard(true);
    renderCounter();
    showFieldCard(animal);
    syncControls();
    if (mode === "daily") saveDailyState();

    if (st.gameOver) finishRound();
  }

  function giveUp() {
    const st = S();
    if (st.gameOver) return;
    if (!confirm("Give up and reveal the animal? This ends your streak.")) return;
    st.gameOver = true;
    st.won = false;
    if (mode === "daily") saveDailyState();
    renderBoard(false);
    syncControls();
    finishRound();
  }

  function finishRound() {
    const st = S();
    const stats = recordResult(mode, st.won, st.guesses.length);
    renderStatStrip();
    if (!st.won) renderBoard(false); // shows the answer row
    // Let the tile flip finish before the modal covers it.
    setTimeout(() => openResult(stats), st.won ? 1200 : 500);
  }

  /* ---------------- RESULT MODAL ---------------- */
  let countdownTimer = null;
  function updateCountdown() {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    let s = Math.max(0, Math.floor((midnight - now) / 1000));
    const h = String(Math.floor(s / 3600)).padStart(2, "0"); s %= 3600;
    const m = String(Math.floor(s / 60)).padStart(2, "0");
    const sec = String(s % 60).padStart(2, "0");
    $("countdown").textContent = h + ":" + m + ":" + sec;
  }

  function openResult(statsArg) {
    const st = S();
    const stats = statsArg || getStats(mode);
    const t = st.target;
    const n = st.guesses.length;

    const kicker = $("resultKicker");
    kicker.textContent = st.won ? (mode === "daily" ? "Daily solved" : "Found it") : "Not this time";
    kicker.classList.toggle("lost", !st.won);
    $("resultTitle").textContent = t.name;
    $("resultSci").textContent = t.scientific;
    $("resultMsg").textContent = st.won
      ? (n === 1 ? "First try. Show-off." : "You tracked it down in " + n + " guesses.")
      : "The answer was the " + t.name + ". Better luck next round.";

    $("rsPlayed").textContent = stats.played;
    $("rsWinPct").textContent = stats.played ? Math.round((stats.won / stats.played) * 100) : 0;
    $("rsStreak").textContent = stats.streak;
    $("rsBest").textContent = stats.best;

    const distRows = $("distRows");
    distRows.innerHTML = "";
    const max = Math.max(1, ...Object.values(stats.dist));
    const currentKey = st.won ? (n <= 5 ? String(n) : "6+") : null;
    Object.keys(stats.dist).forEach((k) => {
      const row = el("div", "dist-row");
      row.appendChild(el("span", null, k));
      const bar = el("div", "dist-bar");
      const fill = el("div", "dist-fill" + (k === currentKey ? " current" : ""), String(stats.dist[k]));
      fill.style.width = Math.max(8, (stats.dist[k] / max) * 100) + "%";
      bar.appendChild(fill);
      row.appendChild(bar);
      distRows.appendChild(row);
    });

    // Banner photo
    const banner = $("resultBanner"), img = $("resultImg");
    banner.classList.add("no-img");
    img.onload = () => banner.classList.remove("no-img");
    img.onerror = null;
    img.alt = t.name;
    if (t.image) img.src = t.image;
    else fetchWiki(t.wiki || t.name).then((info) => {
      if (!info || !info.thumb) return;
      // Wikimedia only serves standard widths; fall back to the API's own size if 500px fails.
      img.onerror = () => { img.onerror = null; img.src = info.thumb; };
      img.src = biggerThumb(info.thumb, 500);
    });
    $("resultWiki").href = wikiUrl(t);

    $("playAgainBtn").textContent = mode === "daily" ? "Play Endless" : "New animal";
    $("shareStatus").hidden = true;

    const cd = $("countdownWrap");
    clearInterval(countdownTimer);
    if (mode === "daily") {
      cd.hidden = false;
      updateCountdown();
      countdownTimer = setInterval(updateCountdown, 1000);
    } else {
      cd.hidden = true;
    }
    openOverlay("resultOverlay");
  }

  function shareText() {
    const st = S();
    const order = ["species", "continent", "habitat", "diet", "iucn", "class", "order", "family", "weight"];
    const emoji = { hit: "🟩", near: "🟨", miss: "🟥" };
    const grid = st.guesses.map((g) => {
      const c = compare(g, st.target);
      return order.map((k) => emoji[c[k]]).join("");
    }).join("\n");
    const score = st.won ? st.guesses.length : "X";
    const head = mode === "daily"
      ? "FaunaGuessr Daily #" + (st.day + 1) + "  " + score + "/" + MAX_GUESSES
      : "FaunaGuessr Endless: " + st.target.name + "  " + score + "/" + MAX_GUESSES;
    const site = /^https?:/.test(location.protocol) ? "\n" + location.origin + location.pathname : "";
    return head + "\n\n" + grid + site;
  }
  $("shareBtn").addEventListener("click", () => {
    const text = shareText();
    const done = () => { $("shareStatus").hidden = false; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => window.prompt("Copy your result:", text));
    } else {
      window.prompt("Copy your result:", text);
    }
  });
  $("playAgainBtn").addEventListener("click", () => { closeOverlay("resultOverlay"); newEndlessRound(); });
  playAgainMain.addEventListener("click", newEndlessRound);
  resultsBtn.addEventListener("click", () => openResult());

  hintBtn.addEventListener("click", useHint);
  giveUpBtn.addEventListener("click", giveUp);
  $("hintPrevBtn").addEventListener("click", () => { S().hintView--; renderHint(); });
  $("hintNextBtn").addEventListener("click", () => { S().hintView++; renderHint(); });
  $("modeDaily").addEventListener("click", () => setMode("daily"));
  $("modeEndless").addEventListener("click", () => setMode("endless"));

  /* ---------------- MODALS ---------------- */
  function openOverlay(id) { $(id).classList.add("show"); }
  function closeOverlay(id) {
    $(id).classList.remove("show");
    if (id === "resultOverlay") clearInterval(countdownTimer);
    if (id === "rulesOverlay") { try { localStorage.setItem(STORE.seenRules, "1"); } catch (e) {} }
  }
  document.querySelectorAll(".overlay").forEach((ov) => {
    ov.addEventListener("click", (e) => {
      if (e.target === ov || e.target.closest("[data-close]")) closeOverlay(ov.id);
    });
  });
  document.addEventListener("keydown", (e) => {
    const open = document.querySelector(".overlay.show");
    if (e.key === "Escape" && open) { closeOverlay(open.id); return; }
    if (open || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = document.activeElement;
    if (a && (a.tagName === "INPUT" || a.tagName === "SELECT" || a.tagName === "TEXTAREA")) return;
    const k = e.key.toLowerCase();
    if (k === "g") { e.preventDefault(); guessInput.focus(); }
    else if (k === "h") { e.preventDefault(); useHint(); }
  });
  $("rulesBtn").addEventListener("click", () => openOverlay("rulesOverlay"));
  $("settingsBtn").addEventListener("click", () => openOverlay("settingsOverlay"));
  $("privacyBtn").addEventListener("click", () => openOverlay("privacyOverlay"));
  $("dbBtn").addEventListener("click", () => { renderDb(); openOverlay("dbOverlay"); });

  /* ---------------- SETTINGS ---------------- */
  const root = document.documentElement;
  const settings = Object.assign(
    { slideshow: true, adaptive: true, dim: 10, colorblind: "none" },
    readJSON(STORE.settings, {})
  );
  function saveSettings() { writeJSON(STORE.settings, settings); }
  function applyColorblind() {
    root.classList.remove("cb-deuteranopia", "cb-protanopia", "cb-tritanopia");
    if (settings.colorblind !== "none") root.classList.add("cb-" + settings.colorblind);
  }
  function applyDim() {
    root.style.setProperty("--dim", String(settings.dim / 100));
    $("dimValue").textContent = settings.dim + "%";
  }

  // Theme: the inline script in <head> already applied it before paint; this keeps the toggle in sync.
  $("themeBtn").addEventListener("click", () => {
    const dark = !root.classList.contains("dark");
    root.classList.toggle("dark", dark);
    settings.theme = dark ? "dark" : "light";
    saveSettings();
  });

  $("slideshowToggle").checked = settings.slideshow;
  $("adaptiveToggle").checked = settings.adaptive;
  $("dimRange").value = settings.dim;
  $("colorblindSelect").value = settings.colorblind;
  $("slideshowToggle").addEventListener("change", (e) => {
    settings.slideshow = e.target.checked;
    saveSettings();
    startSlideshow();
  });
  $("adaptiveToggle").addEventListener("change", (e) => {
    settings.adaptive = e.target.checked;
    saveSettings();
    applyHues();
  });
  $("dimRange").addEventListener("input", (e) => {
    settings.dim = Number(e.target.value);
    saveSettings();
    applyDim();
  });
  $("colorblindSelect").addEventListener("change", (e) => {
    settings.colorblind = e.target.value;
    saveSettings();
    applyColorblind();
  });

  /* ---------------- BACKGROUND SLIDESHOW ---------------- */
  /* Random order, every time: the list is reshuffled at the start of each pass
     (and on every page load), so you never get the same sequence twice. A new
     pass never starts with the picture that was just on screen. */
  let bgList = shuffle((typeof BACKGROUNDS !== "undefined" ? BACKGROUNDS : []).filter((b) => b && b.file));
  let bgIndex = 0;          // position in bgList of the picture on screen (-1 = new pass, nothing shown from it yet)
  let bgShown = null;       // the picture on screen
  function reshuffleIfDone() {
    if (bgIndex + 1 < bgList.length) return;
    bgList = shuffle(bgList.slice());
    if (bgList.length > 1 && bgList[0] === bgShown) {
      const j = 1 + Math.floor(Math.random() * (bgList.length - 1));
      [bgList[0], bgList[j]] = [bgList[j], bgList[0]];
    }
    bgIndex = -1;
  }
  let bgTimer = null;
  let bgFront = $("bgLayerA"), bgBack = $("bgLayerB");
  let creditFront = $("photoCreditA"), creditBack = $("photoCreditB");
  const bgReady = new Map();

  const bgUrl = (b) => BG_FOLDER + b.file;
  function preload(b) {
    const url = bgUrl(b);
    if (bgReady.has(url)) return;
    const img = new Image();
    const entry = { done: false };
    img.onload = img.onerror = () => { entry.done = true; };
    img.src = url;
    bgReady.set(url, entry);
  }
  /* Header accent: the photo's dominant hue (not the plain average, which turns
     muddy brown), as a saturated mid-tone. Only works when the page is served
     over http(s); opened as a local file the browser blocks reading the pixels,
     so the accent just stays ochre. */
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  const accentCache = new Map();
  function photoAccent(url) {
    if (accentCache.has(url)) return accentCache.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const size = 48;
          const cv = document.createElement("canvas");
          cv.width = cv.height = size;
          const ctx = cv.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, size, size);
          const px = ctx.getImageData(0, 0, size, size).data;
          const bins = new Array(36).fill(0);
          let total = 0;
          for (let i = 0; i < px.length; i += 4) {
            const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
            if (s < 0.22 || l < 0.1 || l > 0.9) continue;    // skip greys, shadows, highlights
            const w = s * s * Math.max(0, 1 - Math.abs(l - 0.5) * 1.4); // vivid mid-tones count most
            bins[Math.floor(h / 10) % 36] += w;
            total += w;
          }
          if (total < (size * size) * 0.004) return resolve(null);  // basically colourless photo
          let best = 0, bestScore = -1;
          for (let i = 0; i < 36; i++) {
            const score = bins[(i + 35) % 36] * 0.5 + bins[i] + bins[(i + 1) % 36] * 0.5;
            if (score > bestScore) { bestScore = score; best = i; }
          }
          resolve(best * 10 + 5);
        } catch (e) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    accentCache.set(url, p);
    return p;
  }
  /* Two hues come from the photo (see the top of styles.css):
       --brand-hue  "Guessr" + studio logo, always
       --hue        the whole interface, when "Match UI to background" is on
     Defaults (no photo / unreadable photo): green UI, ochre brand. */
  const DEFAULT_HUE = 155, DEFAULT_BRAND_HUE = 36;
  let photoHue = null;
  let fadeTimer = null;
  /* The finished colours (not the hue number) are what fade, so blue -> orange
     blends straight across instead of passing through green and yellow.
     The fade is only switched on for this change, so the light/dark toggle
     stays instant. */
  function applyHues() {
    const brand = String(photoHue == null ? DEFAULT_BRAND_HUE : photoHue);
    const ui = String(photoHue != null && settings.adaptive ? photoHue : DEFAULT_HUE);
    if (root.style.getPropertyValue("--brand-hue") === brand && root.style.getPropertyValue("--hue") === ui) return;
    root.classList.add("hue-fading");
    root.style.setProperty("--brand-hue", brand);
    root.style.setProperty("--hue", ui);
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => root.classList.remove("hue-fading"), 1800);
  }
  function applyAccent(url) {
    photoAccent(url).then((hue) => {
      photoHue = hue;
      applyHues();
    });
  }

  function showBg(b) {
    bgShown = b;
    applyAccent(bgUrl(b));
    bgBack.style.backgroundImage = 'url("' + bgUrl(b) + '")';
    bgBack.classList.add("visible");
    bgFront.classList.remove("visible");
    [bgFront, bgBack] = [bgBack, bgFront];
    creditBack.textContent = b.credit || "";
    creditBack.classList.add("visible");
    creditFront.classList.remove("visible");
    [creditFront, creditBack] = [creditBack, creditFront];
  }
  function nextBg() {
    if (document.hidden) return;
    reshuffleIfDone();
    const next = bgList[bgIndex + 1];
    const entry = bgReady.get(bgUrl(next));
    if (!entry || !entry.done) { preload(next); return; } // wait for it on slow connections
    bgIndex++;
    showBg(next);
    reshuffleIfDone();
    preload(bgList[bgIndex + 1]);
  }
  function startSlideshow() {
    clearInterval(bgTimer);
    if (!bgList.length) {
      document.body.classList.remove("has-bg");
      photoHue = null;
      applyHues();
      return;
    }
    document.body.classList.add("has-bg");
    if (bgIndex < 0) bgIndex = 0;
    showBg(bgList[bgIndex]);
    if (settings.slideshow && bgList.length > 1) {
      reshuffleIfDone();
      preload(bgList[bgIndex + 1]);
      bgTimer = setInterval(nextBg, BG_INTERVAL_MS);
    }
  }

  /* ---------------- DATABASE MODAL ---------------- */
  const dbState = { sort: "name", dir: 1 };
  (function initDbFilters() {
    const classes = [...new Set(ANIMALS.map((a) => a.class))].sort();
    const diets = [...new Set(ANIMALS.map((a) => a.diet))].sort();
    classes.forEach((c) => $("dbClass").appendChild(Object.assign(el("option", null, c), { value: c })));
    diets.forEach((d) => $("dbDiet").appendChild(Object.assign(el("option", null, d), { value: d })));
  })();
  function dbSortValue(a, key) {
    if (key === "iucn") return IUCN[a.iucn] && IUCN[a.iucn].rank != null ? IUCN[a.iucn].rank : 99;
    if (key === "weight") return a.weight;
    if (key === "continents") return a.continents.join(", ");
    return String(a[key]).toLowerCase();
  }
  function renderDb() {
    const q = $("dbSearch").value.trim().toLowerCase();
    const cls = $("dbClass").value, diet = $("dbDiet").value;
    const rows = ANIMALS.filter((a) =>
      (!q || a.name.toLowerCase().includes(q) || a.scientific.toLowerCase().includes(q)) &&
      (cls === "all" || a.class === cls) &&
      (diet === "all" || a.diet === diet)
    ).sort((x, y) => {
      const a = dbSortValue(x, dbState.sort), b = dbSortValue(y, dbState.sort);
      return (a > b ? 1 : a < b ? -1 : 0) * dbState.dir;
    });
    const body = $("dbBody");
    body.innerHTML = "";
    rows.forEach((a) => {
      const tr = el("tr");
      const name = el("td", "db-name");
      name.appendChild(el("b", null, a.name));
      name.appendChild(el("i", null, a.scientific));
      tr.appendChild(name);
      tr.appendChild(el("td", null, a.continents.map((c) => CONTINENT_CODES[c] || c).join(" · ")));
      tr.appendChild(el("td", null, a.diet));
      const iu = el("td", null, a.iucn);
      iu.title = IUCN[a.iucn] ? IUCN[a.iucn].label : "";
      tr.appendChild(iu);
      tr.appendChild(el("td", null, a.class));
      tr.appendChild(el("td", null, a.order));
      tr.appendChild(el("td", null, a.family));
      tr.appendChild(el("td", "num", formatWeight(a.weight)));
      body.appendChild(tr);
    });
    $("dbCount").textContent = rows.length + " of " + ANIMALS.length + " animals";
    document.querySelectorAll(".db-table th").forEach((th) => {
      th.classList.toggle("asc", th.dataset.sort === dbState.sort && dbState.dir === 1);
      th.classList.toggle("desc", th.dataset.sort === dbState.sort && dbState.dir === -1);
    });
  }
  $("dbSearch").addEventListener("input", renderDb);
  $("dbClass").addEventListener("change", renderDb);
  $("dbDiet").addEventListener("change", renderDb);
  document.querySelectorAll(".db-table th").forEach((th) => {
    th.addEventListener("click", () => {
      if (dbState.sort === th.dataset.sort) dbState.dir *= -1;
      else { dbState.sort = th.dataset.sort; dbState.dir = 1; }
      renderDb();
    });
  });

  /* ---------------- BOOT ---------------- */
  applyColorblind();
  applyDim();
  startSlideshow();
  $("dailyNum").textContent = "#" + Math.max(1, dayNumber() + 1);
  setMode("daily");
  if (!localStorage.getItem(STORE.seenRules)) openOverlay("rulesOverlay");

  // New day while the tab is open: reload Daily when the player comes back.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !states.daily || states.daily.day === dayNumber()) return;
    states.daily = null;
    $("dailyNum").textContent = "#" + Math.max(1, dayNumber() + 1);
    if (mode === "daily") { mode = ""; setMode("daily"); }
  });
})();

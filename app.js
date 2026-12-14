(() => {
  "use strict";
  const cfg = window.APP_CONFIG || {};
  const configured = cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes("YOUR-PROJECT") && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.startsWith("YOUR-");
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const SUGGESTIONS = [
    "How do mangroves protect coastlines?", "Photosynthesis explained", "Carnivorous plants",
    "Deforestation in the Amazon", "How do bees help plants?", "Vertical farming",
    "Coral reefs and climate change", "Medicinal plants of India", "Soil health and composting",
  ];

  const views = ["hero", "loading", "error", "viewer", "recent"].reduce((o, k) => ((o[k] = $("#" + k)), o), {});
  const show = (...names) => Object.entries(views).forEach(([k, el]) => (el.hidden = !names.includes(k)));

  let slides = [], idx = 0, current = null, lastTopic = "", busy = false;

  // ---------- Supabase REST (no SDK needed) ----------
  const headers = () => {
    const h = { apikey: cfg.SUPABASE_ANON_KEY, "Content-Type": "application/json" };
    if (cfg.SUPABASE_ANON_KEY.startsWith("eyJ")) h.Authorization = "Bearer " + cfg.SUPABASE_ANON_KEY;
    return h;
  };
  async function fetchRecent() {
    if (!configured) return [];
    const q = "select=slug,topic,created_at,title:content->>title,emoji:content->>emoji,subtitle:content->>subtitle&featured=eq.true&order=created_at.desc&limit=12";
    const r = await fetch(`${cfg.SUPABASE_URL}/rest/v1/presentations?${q}`, { headers: headers() });
    if (!r.ok) throw new Error("recent " + r.status);
    return r.json();
  }
  async function fetchBySlug(slug) {
    if (!configured) return null;
    const r = await fetch(`${cfg.SUPABASE_URL}/rest/v1/presentations?slug=eq.${encodeURIComponent(slug)}&select=*&limit=1`, { headers: headers() });
    if (!r.ok) return null;
    return (await r.json())[0] || null;
  }

  // ---------- AI call with client-side retries ----------
  async function generate(topic, lang) {
    if (!configured) throw Object.assign(new Error("not_configured"), { code: "not_configured" });
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(`${cfg.SUPABASE_URL}/functions/v1/${cfg.FUNCTION_NAME || "generate-presentation"}`, {
          method: "POST", headers: headers(), body: JSON.stringify({ topic, lang: lang || "en" }),
          signal: AbortSignal.timeout(125000),
        });
        const data = await r.json().catch(() => ({}));
        if (r.ok && data.content) return data;
        if (r.status === 400 || r.status === 422 || r.status === 429) throw Object.assign(new Error(data.message || "Invalid topic"), { code: data.error, final: true });
        lastErr = new Error(data.message || "HTTP " + r.status);
      } catch (e) {
        if (e.final) throw e;
        lastErr = e;
      }
      await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
    }
    throw lastErr || new Error("failed");
  }

  // ---------- Loading animation ----------
  let loadTimer;
  function startLoading(topic) {
    const steps = [
      ["Searching Google…", "Finding the latest sources about “" + topic + "”"],
      ["Reading the best pages…", "Checking facts and numbers"],
      ["Designing your slides…", "Choosing layouts and visuals"],
      ["Writing the quiz…", "Almost there"],
      ["Still working…", "Popular topics can take a little longer, thanks for waiting"],
    ];
    let i = 0, pct = 6;
    const tick = () => {
      const s = steps[Math.min(i, steps.length - 1)];
      $("#loadTitle").textContent = s[0]; $("#loadSub").textContent = s[1];
      pct = Math.min(pct + 16, 92); $("#loadBar").style.width = pct + "%"; i++;
    };
    tick(); clearInterval(loadTimer); loadTimer = setInterval(tick, 6000);
    show("loading");
  }
  const stopLoading = () => clearInterval(loadTimer);

  // ---------- Slide building ----------
  function buildSlides(p) {
    const c = p.content, out = [];
    out.push({ layout: "title", heading: c.title, sub: c.subtitle, emoji: c.emoji || "🌿", notes: "Introduce the topic: " + p.topic });
    (c.slides || []).forEach((s) => out.push(s));
    if (c.keyTakeaways?.length) out.push({ layout: "bullets", heading: "Key takeaways", bullets: c.keyTakeaways, notes: "Recap before the quiz." });
    (c.quiz || []).forEach((q, i) => out.push({ layout: "quiz", heading: `Quick quiz ${i + 1}/${c.quiz.length}`, q, notes: "Ask the audience first." }));
    if (p.sources?.length) out.push({ layout: "sources", heading: "Sources (via Google Search)", sources: p.sources, notes: "Facts were grounded with Google Search." });
    return out;
  }

  function slideBody(s) {
    switch (s.layout) {
      case "title":
        return `<div class="title-slide" style="display:flex;flex-direction:column;align-items:center"><div class="big">${esc(s.emoji)}</div><h2>${esc(s.heading)}</h2><p>${esc(s.sub)}</p></div>`;
      case "stats":
        return `<h2>${esc(s.heading)}</h2><div class="stats">${(s.stats || []).map((x) => `<div class="stat"><b>${esc(x.value)}</b><span>${esc(x.label)}</span></div>`).join("")}</div>`;
      case "timeline":
        return `<h2>${esc(s.heading)}</h2><div class="tl">${(s.timeline || []).map((x) => `<div><b>${esc(x.when)}</b><br>${esc(x.what)}</div>`).join("")}</div>`;
      case "compare": {
        const c = s.compare || {};
        const col = (t, a) => `<div><h3>${esc(t)}</h3><ul>${(a || []).map((b) => `<li>${esc(b)}</li>`).join("")}</ul></div>`;
        return `<h2>${esc(s.heading)}</h2><div class="cmp">${col(c.leftTitle, c.left)}${col(c.rightTitle, c.right)}</div>`;
      }
      case "fact":
        return `<h2>${esc(s.heading)}</h2><p class="fact">${esc(s.fact)}</p>`;
      case "quiz": {
        const q = s.q || {};
        return `<div class="quiz"><h2>${esc(s.heading)}</h2><h3>${esc(q.q)}</h3><div class="opts">${(q.options || []).map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join("")}</div><p class="explain" hidden></p></div>`;
      }
      case "sources":
        return `<h2>${esc(s.heading)}</h2><ul class="srcs">${(s.sources || []).slice(0, 10).map((x) => `<li><a href="${esc(x.uri)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a></li>`).join("")}</ul>`;
      default:
        return `<h2>${esc(s.heading)}</h2><ul class="${esc(s.kind || "")}">${(s.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`;
    }
  }

  function slideHtml(s) {
    const body = slideBody(s);
    if (s.imageQuery && !["title", "quiz", "sources"].includes(s.layout)) {
      return `<div class="split"><div>${body}</div><figure class="pic-wrap" data-q="${esc(s.imageQuery)}" style="margin:0"><div class="pic"></div><figcaption class="credit"></figcaption></figure></div>`;
    }
    return body;
  }

  const imgCache = new Map();
  async function wikiImage(q) {
    if (imgCache.has(q)) return imgCache.get(q);
    const p = (async () => {
      const u = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=1&prop=pageimages|info&inprop=url&piprop=thumbnail&pithumbsize=900&format=json&origin=*`;
      const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
      const d = await r.json();
      const pg = Object.values(d.query?.pages || {})[0];
      return pg?.thumbnail?.source ? { src: pg.thumbnail.source, title: pg.title, url: pg.fullurl } : null;
    })().catch(() => null);
    imgCache.set(q, p);
    return p;
  }
  async function hydrateImages(root) {
    for (const fig of root.querySelectorAll(".pic-wrap")) {
      const img = await wikiImage(fig.dataset.q);
      if (!root.contains(fig)) continue;
      if (!img) { const split = fig.closest(".split"); fig.remove(); if (split) split.style.gridTemplateColumns = "1fr"; continue; }
      fig.querySelector(".pic").innerHTML = `<img alt="${esc(img.title)}" src="${esc(img.src)}" loading="lazy">`;
      fig.querySelector(".credit").innerHTML = `Image: <a href="${esc(img.url)}" target="_blank" rel="noopener noreferrer">Wikipedia</a>`;
    }
  }

  function wireQuiz(root, s) {
    root.querySelectorAll(".opt").forEach((b) => b.addEventListener("click", () => {
      const ans = s.q.answer, pick = +b.dataset.i;
      root.querySelectorAll(".opt").forEach((o) => { o.disabled = true; if (+o.dataset.i === ans) o.classList.add("ok"); });
      if (pick !== ans) b.classList.add("no");
      const ex = root.querySelector(".explain"); ex.hidden = false;
      ex.textContent = (pick === ans ? "Correct! " : "Not quite. ") + (s.q.explain || "");
    }));
  }

  function render() {
    const s = slides[idx], st = $("#stage");
    st.innerHTML = slideHtml(s);
    st.style.animation = "none"; void st.offsetWidth; st.style.animation = "";
    if (s.layout === "quiz") wireQuiz(st, s);
    hydrateImages(st);
    $("#prog").style.width = ((idx + 1) / slides.length) * 100 + "%";
    $("#notes").textContent = s.notes || "No notes for this slide.";
    $("#dots").innerHTML = slides.map((_, i) => `<button class="${i === idx ? "on" : ""}" data-i="${i}" aria-label="Slide ${i + 1}"></button>`).join("");
    $("#prev").style.visibility = idx === 0 ? "hidden" : "visible";
    $("#next").style.visibility = idx === slides.length - 1 ? "hidden" : "visible";
  }
  const go = (n) => { idx = Math.max(0, Math.min(slides.length - 1, n)); render(); };

  function open(p, pushHash = true) {
    current = p; slides = buildSlides(p); idx = 0;
    $("#meta").textContent = (p.cached ? "Instant (saved) · " : "") + (p.model ? "Model: " + p.model : "");
    if (pushHash && p.slug) history.replaceState(null, "", "#/p/" + p.slug);
    stopLoading(); show("viewer", "recent"); render();
    $("#viewer").scrollIntoView({ behavior: "smooth", block: "start" });
    loadRecent();
  }

  // ---------- Flows ----------
  async function run(topic) {
    topic = topic.trim();
    if (topic.length < 2 || busy) return;
    busy = true; lastTopic = topic; $("#go").disabled = true;
    startLoading(topic);
    try {
      open(await generate(topic, $("#lang").value));
    } catch (e) {
      stopLoading();
      const offTopic = e.code === "off_topic", nc = e.code === "not_configured";
      $("#errTitle").textContent = offTopic ? "Let's stick to plants & nature 🌿" : nc ? "Almost ready" : "The AI is busy right now";
      $("#errMsg").textContent = nc ? "Add your Supabase details to config.js. You can still try the demo presentation." : (e.message && e.message !== "failed" ? e.message : "Please try again in a few seconds.");
      $("#retry").hidden = offTopic || nc;
      show("error");
    } finally { busy = false; $("#go").disabled = false; }
  }

  async function loadFromHash() {
    const m = location.hash.match(/^#\/p\/(.+)$/);
    if (!m) return false;
    if (m[1] === "demo-photosynthesis") { open(window.DEMO_PRESENTATION, false); return true; }
    startLoading("saved presentation");
    try {
      const p = await fetchBySlug(decodeURIComponent(m[1]));
      if (p) { p.cached = true; open(p, false); return true; }
    } catch { /* fall through */ }
    stopLoading(); show("hero", "recent"); return false;
  }

  async function loadRecent() {
    const g = $("#recentGrid");
    try {
      const rows = await fetchRecent();
      if (!rows.length) { g.innerHTML = `<p class="muted">Nothing here yet. Create the first presentation!</p>`; return; }
      g.innerHTML = rows.map((r) => `<button class="card" data-slug="${esc(r.slug)}"><div class="e">${esc(r.emoji || "🌿")}</div><b>${esc(r.title || r.topic)}</b><span>${esc(r.subtitle || r.topic)}</span></button>`).join("");
    } catch {
      g.innerHTML = `<button class="card" data-slug="demo-photosynthesis"><div class="e">🌿</div><b>Photosynthesis (demo)</b><span>Built-in sample presentation</span></button>`;
    }
  }

  // ---------- Events ----------
  $("#form").addEventListener("submit", (e) => { e.preventDefault(); run($("#topic").value); });
  $("#retry").addEventListener("click", () => run(lastTopic));
  $("#demoBtn").addEventListener("click", () => open(window.DEMO_PRESENTATION));
  $("#back").addEventListener("click", () => { history.replaceState(null, "", location.pathname); show("hero", "recent"); window.scrollTo({ top: 0, behavior: "smooth" }); });
  $("#home").addEventListener("click", (e) => { e.preventDefault(); $("#back").click(); });
  $("#prev").addEventListener("click", () => go(idx - 1));
  $("#next").addEventListener("click", () => go(idx + 1));
  $("#dots").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(+b.dataset.i); });
  $("#recentGrid").addEventListener("click", async (e) => {
    const c = e.target.closest(".card"); if (!c) return;
    if (c.dataset.slug === "demo-photosynthesis") return open(window.DEMO_PRESENTATION);
    const p = await fetchBySlug(c.dataset.slug);
    if (p) { p.cached = true; open(p); }
  });
  $("#copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); $("#copy").textContent = "Copied ✓"; } catch { $("#copy").textContent = "Copy failed"; }
    setTimeout(() => ($("#copy").textContent = "Copy link"), 1500);
  });
  $("#fs").addEventListener("click", () => {
    const w = $("#stageWrap");
    document.fullscreenElement ? document.exitFullscreen() : w.requestFullscreen?.();
  });
  $("#print").addEventListener("click", () => {
    $("#printArea").innerHTML = slides.map((s) => `<section>${slideHtml(s).replace(/<figure[\s\S]*?<\/figure>/g, "")}</section>`).join("");
    window.print();
  });
  document.addEventListener("keydown", (e) => {
    if (views.viewer.hidden || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (["ArrowRight", " ", "PageDown"].includes(e.key)) { e.preventDefault(); go(idx + 1); }
    if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); go(idx - 1); }
    if (e.key === "f") $("#fs").click();
  });
  let tx = 0;
  $("#stageWrap").addEventListener("touchstart", (e) => (tx = e.touches[0].clientX), { passive: true });
  $("#stageWrap").addEventListener("touchend", (e) => { const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 60) go(idx + (d < 0 ? 1 : -1)); });

  // ---------- Init ----------
  $("#chips").innerHTML = SUGGESTIONS.map((s) => `<button type="button" class="chip">${esc(s)}</button>`).join("");
  $("#chips").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (c) { $("#topic").value = c.textContent; run(c.textContent); } });
  try { const l = localStorage.getItem("lang"); if (l) $("#lang").value = l; } catch { /* ignore */ }
  $("#lang").addEventListener("change", () => { try { localStorage.setItem("lang", $("#lang").value); } catch { /* ignore */ } });
  if (!configured) $("#cfgWarn").hidden = false;
  show("hero", "recent");
  loadRecent();
  loadFromHash();
})();

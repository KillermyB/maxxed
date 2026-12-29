/* Page Nouveautés : le numéro qui roule, le comparateur, les vidéos, et les petites scènes de chaque version. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement, lang = root.lang;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const once = (el, fn, threshold = 0.35) => {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn(); } }, { threshold });
  io.observe(el);
};

/* Une seule boucle, qui s'arrête quand tout est posé. */
const acts = new Set();
let beat = 0, before = 0;
const pulse = (now) => {
  const dt = Math.min(0.032, (now - before) / 1000 || 0.016); before = now;
  acts.forEach((fn) => { if (!fn(now, dt)) acts.delete(fn); });
  beat = acts.size ? requestAnimationFrame(pulse) : 0;
};
const act = (fn) => { acts.add(fn); if (!beat) { before = performance.now(); beat = requestAnimationFrame(pulse); } };

/* Thème, avec le même fondu que l'accueil et que l'app. */
const tint = () => $$("meta[name=theme-color]").forEach((m) => { m.content = root.dataset.theme === "dark" ? "#0a0a0a" : "#ffffff"; });
let swap = null;
$("#theme").addEventListener("click", () => {
  swap?.skipTransition();
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  const commit = () => { root.dataset.theme = next; root.style.colorScheme = next; try { localStorage.setItem("maxxed-theme", next); } catch { /* sans stockage */ } tint(); };
  if (!document.startViewTransition || still) return commit();
  root.classList.add("swap");
  const mine = swap = document.startViewTransition(commit), end = () => { if (swap === mine) { swap = null; root.classList.remove("swap"); } };
  mine.ready.catch(() => {}); mine.finished.then(end, end);
});
tint();

/* Langue : une page par langue. Le choix est retenu, l'accueil le suit. */
$$("[data-lang]").forEach((a) => a.addEventListener("click", () => { document.cookie = `maxxed-lang=${a.dataset.lang}; path=/; max-age=31536000; samesite=lax`; }));

/* Les dates, à l'heure de la personne. */
const when = new Intl.DateTimeFormat(lang === "fr" ? "fr-CH" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
const clock = new Intl.DateTimeFormat(lang === "fr" ? "fr-CH" : "en-GB", { hour: "2-digit", minute: "2-digit" });
const stamp = (iso) => `${when.format(new Date(iso))}, ${clock.format(new Date(iso))}`;
$$("time[datetime]").forEach((el) => { el.textContent = stamp(el.dateTime); });

/* Un numéro de version en rouleaux : chaque chiffre glisse, et sa case prend la largeur du chiffre. */
let widths = null;
const measure = () => {
  if (widths) return widths;
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;font:600 200px Geist,Arial,sans-serif;white-space:pre";
  document.body.append(probe);
  widths = {};
  for (const c of "0123456789.") { probe.textContent = c.repeat(10); widths[c] = probe.getBoundingClientRect().width / 2000 - 0.05; }
  probe.remove();
  return widths;
};
const roller = (el) => {
  let shape = "";
  return (text) => {
    const w = measure(), now = text.replace(/\d/g, "0");
    if (now !== shape) {
      shape = now;
      el.innerHTML = [...text].map((c) => `<span class="case">${c === "." ? "." : `<span class="bande">${[..."0123456789"].map((d) => `<span>${d}</span>`).join("")}</span>`}</span>`).join("");
    }
    [...text].forEach((c, i) => {
      const box = el.children[i], strip = box.firstElementChild;
      box.style.width = `${w[c].toFixed(4)}em`;
      if (strip) { strip.style.transitionDelay = `${i * 35}ms`; strip.style.transform = `translateY(${-c}em)`; }
    });
  };
};

/* La version en cours de lecture. */
const cards = $$(".nv-card"), links = $$(".nv-liste a"), list = $(".nv-liste");
let here = -1, ticking = 0, show = () => {};
const follow = () => {
  ticking = 0;
  let now = 0;
  cards.forEach((c, i) => { if (c.getBoundingClientRect().top < innerHeight * 0.45) now = i; });
  if (now === here) return;
  here = now;
  show(cards[now].dataset.v);
  $("#jour").textContent = stamp(cards[now].dataset.date);
  links.forEach((a, i) => { if (i === now) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
  const a = links[now], top = a.offsetTop - list.offsetTop;
  if (top < list.scrollTop || top + a.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTo({ top: top - list.clientHeight / 2, behavior: still ? "auto" : "smooth" });
};
addEventListener("scroll", () => { ticking ||= requestAnimationFrame(follow); }, { passive: true });
addEventListener("resize", () => { ticking ||= requestAnimationFrame(follow); });
document.fonts.ready.then(() => { show = roller($("#geant")); show(cards[Math.max(here, 0)].dataset.v); $$(".nv-maj").forEach(update); });
follow();

/* Avant et après : on glisse sur l'image, ou avec les flèches du clavier. */
$$(".nv-compare").forEach((box) => {
  const range = $("input", box), [left, right] = $$(".nv-mot", box);
  const rest = +range.value; /* là où la grille d’activité se voit des deux côtés */
  let at = rest, goal = rest, held = false;
  const draw = () => { box.style.setProperty("--p", `${at.toFixed(2)}%`); left.classList.toggle("cache", at < 14); right.classList.toggle("cache", at > 86); };
  const glide = (_, dt) => { at += (goal - at) * (1 - Math.exp(-dt * (held ? 30 : 7))); const more = Math.abs(goal - at) > 0.05; if (!more) at = goal; draw(); return more; };
  const go = (v) => { goal = clamp(v, 0, 100); range.value = Math.round(goal); if (still) { at = goal; draw(); } else act(glide); };
  const from = (e) => { const r = box.getBoundingClientRect(); go(((e.clientX - r.left) / r.width) * 100); };
  box.addEventListener("pointerdown", (e) => { if (e.button) return; held = true; box.classList.add("tient"); box.setPointerCapture(e.pointerId); from(e); });
  box.addEventListener("pointermove", (e) => { if (held) from(e); });
  for (const n of ["pointerup", "pointercancel"]) box.addEventListener(n, () => { held = false; box.classList.remove("tient"); });
  box.addEventListener("dragstart", (e) => e.preventDefault());
  range.addEventListener("input", () => go(+range.value));
  if (!still) { at = goal = 100; draw(); once(box, () => setTimeout(() => { if (!held && goal === 100) go(rest); }, 500), 0.4); }
});

/* Les vidéos ne tournent que sous les yeux. Elles partent de zéro, leur affiche aussi, sauf si la lecture est refusée. */
if (!still) {
  const io = new IntersectionObserver((seen) => seen.forEach(({ target, isIntersecting }) => { if (isIntersecting) target.play().catch((e) => { if (e.name === "NotAllowedError") target.poster = target.dataset.fin; }); else target.pause(); }), { threshold: 0.3 });
  $$(".nv-dessins video").forEach((v) => { v.dataset.fin = v.poster; v.poster = v.dataset.debut; io.observe(v); });
}

/* Les IA lues : les nouvelles s'allument, et le compte monte. */
$$(".nv-ia").forEach((box) => {
  const out = $("b", box), low = +box.dataset.avant, top = +box.dataset.total;
  if (still) return box.classList.add("la");
  out.textContent = low;
  once(box, () => {
    box.classList.add("la");
    let t = -0.2;
    act((_, dt) => { t += dt; out.textContent = Math.round(low + (top - low) * clamp(t / 0.95)); return t < 0.95; });
  }, 0.4);
});

/* La mise à jour en un clic, en schéma : la barre se remplit, le numéro change. */
function update(box) {
  const roll = roller($(".nv-roule", box)), cells = $$(".nv-barre i", box), button = $("button", box), label = button.textContent;
  let busy = false, reset = 0;
  const paint = (n, done) => cells.forEach((c, i) => { c.className = i < n ? (i === n - 1 && !done ? "tete" : "on") : ""; });
  const end = () => { paint(40, true); roll(box.dataset.a); button.textContent = button.dataset.pret; busy = false; reset = setTimeout(() => { button.textContent = label; }, 2600); };
  const run = () => {
    if (busy) return;
    busy = true; clearTimeout(reset); button.textContent = label;
    if (still) return end();
    roll(box.dataset.de); paint(0);
    let t = -0.45;
    act((_, dt) => { t += dt; const p = clamp(t / 1.5); paint(Math.round(40 * p * p * (3 - 2 * p))); if (p < 1) return true; end(); return false; });
  };
  roll(still ? box.dataset.a : box.dataset.de);
  if (still) paint(40, true); else once(box, run, 0.5);
  button.addEventListener("click", run);
}

/* Bouton : le lime part du pointeur, comme sur l'accueil. */
$$(".xb").forEach((b) => {
  const from = (e) => { const r = b.getBoundingClientRect(); b.style.setProperty("--x", `${e.clientX - r.left}px`); b.style.setProperty("--y", `${e.clientY - r.top}px`); };
  if (fine) { b.addEventListener("pointerenter", (e) => { from(e); b.classList.add("on"); }); b.addEventListener("pointerleave", (e) => { from(e); b.classList.remove("on"); }); }
  b.addEventListener("focus", () => { if (b.matches(":focus-visible")) b.classList.add("on"); }); b.addEventListener("blur", () => b.classList.remove("on"));
});

/* Entrées en cascade. */
let batch = 0, timer = 0;
const enter = new IntersectionObserver((seen) => seen.forEach((e) => {
  if (!e.isIntersecting) return;
  enter.unobserve(e.target);
  e.target.style.setProperty("--k", batch++); e.target.classList.add("in");
  clearTimeout(timer); timer = setTimeout(() => { batch = 0; }, 120);
}), { rootMargin: "0px 0px -6% 0px" });
$$("[data-enter]").forEach((el) => enter.observe(el));

import("./myrak.js").then((m) => m.signature({ $, $$, still, fine, clamp, act, once, play() {} })).catch(() => $(".myrak").classList.add("la"));


"use strict";
const PER_PAGE = 25, GAL_PER_PAGE = 120, CM_PREVIEW = 3;
const LATA = (window.NOSACZ_LATA || []).sort((a, b) => a.y - b.y);
window.NOSACZ_DATA = window.NOSACZ_DATA || {};
const $ = s => document.querySelector(s);
const state = { year: "all", month: "", page: 1, view: "wpisy", sort: "new", q: "", onlyImg: false, openCm: false, cmImg: true, entry: null,
  real: localStorage.getItem("nosaczReal") === "1" };
const opened = new Set();
let lbList = [], lbIdx = 0;

/* ---------- wczytywanie danych (dziala z dysku, bez serwera) ---------- */
function loadYear(y) {
  if (window.NOSACZ_DATA[y]) return Promise.resolve();
  const P = window.__yp || (window.__yp = {});
  return P[y] || (P[y] = decJson(`dane/${y}.bin`).then(d => { window.NOSACZ_DATA[y] = d; }));
}
async function entriesFor(year) {
  const ys = year === "all" ? LATA.map(l => l.y) : [+year];
  await Promise.all(ys.map(loadYear));
  return ys.flatMap(y => window.NOSACZ_DATA[y] || []);
}

/* ---------- formatowanie tresci ---------- */
const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function inline(s) {
  s = esc(s);
  const keep = [];
  const stash = h => `\u0000${keep.push(h) - 1}\u0000`;
  s = s.replace(/`([^`\n]+)`/g, (_, c) => stash(`<code>${c}</code>`));
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => stash(`<a href="${u}" target="_blank" rel="noopener">${t}</a>`));
  s = s.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]]/g, u => stash(`<a href="${u}" target="_blank" rel="noopener">${u.length > 60 ? u.slice(0, 57) + "…" : u}</a>`));
  s = s.replace(/(^|[^\w&])#([\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+)/g, (_, p, t) => `${p}<span class="tg">#${t}</span>`);
  s = s.replace(/(^|[^\w])@([\w.\-]+[\w])/g, (_, p, n) => `${p}<span class="mn">@${n}</span>`);
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  s = s.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?]|$)/g, "$1<i>$2</i>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
}
function fmt(text) {
  const lines = text.replace(/\r/g, "").trim().split("\n");
  let out = "", quote = [], spoil = null;
  const flushQ = () => { if (quote.length) { out += `<blockquote>${quote.join("<br>")}</blockquote>`; quote = []; } };
  const flushS = () => {
    if (!spoil) return;
    while (spoil.length && spoil[spoil.length - 1] === "") spoil.pop();
    out += `<div class="spoiler"><button type="button" class="sp-btn">pokaż spoiler</button><div class="sp-body">${spoil.join("<br>")}</div></div>`;
    spoil = null;
  };
  for (const l of lines) {
    if (/^!\s?/.test(l)) { flushQ(); (spoil = spoil || []).push(inline(l.replace(/^!\s?/, ""))); continue; }
    if (spoil && !l.trim()) { spoil.push(""); continue; }   // pusta linia nie konczy spoilera
    flushS();
    if (/^>\s?/.test(l)) { quote.push(inline(l.replace(/^>\s?/, ""))); continue; }
    flushQ();
    out += inline(l) + "<br>";
  }
  flushQ(); flushS();
  return out.replace(/(<br>)+$/, "").replace(/(<br>){3,}/g, "<br><br>");
}

/* ---------- daty ---------- */
function ago(d) {
  const t = new Date(d.replace(" ", "T")), s = (Date.now() - t) / 1000;
  if (isNaN(s)) return d;
  const u = [[31536000, "lat", "rok", "lata"], [2592000, "mies.", "mies.", "mies."], [86400, "dni", "dzień", "dni"], [3600, "godz.", "godz.", "godz."], [60, "min", "min", "min"]];
  for (const [sec, many, one, few] of u) {
    const n = Math.floor(s / sec);
    if (n >= 1) return `${n} ${n === 1 ? one : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many)} temu`;
  }
  return "przed chwilą";
}
/* krotki zapis czasu jak na obecnym Wykopie: "7 l.", "3 mies.", "5 d.", "2 godz.", "4 min" */
function agoShort(d) {
  const t = new Date(d.replace(" ", "T")), s = (Date.now() - t) / 1000;
  if (isNaN(s)) return d;
  for (const [sec, u] of [[31536000, "l."], [2592000, "mies."], [86400, "d."], [3600, "godz."], [60, "min"]]) {
    const n = Math.floor(s / sec); if (n >= 1) return `${n} ${u}`;
  }
  return "teraz";
}

/* ---------- renderowanie ---------- */
const isVid = u => /\.mp4$/i.test(u);
const thumb = (u, w) => /^https:\/\/wykop\.pl\/cdn\/.*\.(jpe?g|png|webp)$/i.test(u) ? u.replace(/(\.\w+)$/, ",w" + w + "$1") : u;
function media(list, ctx) {
  if (!list.length) return "";
  return `<div class="media">${list.map(u => {
    const idx = lbList.push(u) - 1;
    return isVid(u)
      ? `<div class="im"><video src="${esc(u)}" controls preload="metadata"></video></div>`
      : `<div class="im"><img loading="lazy" src="${esc(thumb(u, 800))}" data-lb="${idx}" alt="" onload="markLong(this)" onerror="this.closest('.im').innerHTML='<a href=&quot;${esc(u)}&quot; target=_blank>[obrazek niedostępny]</a>'"></div>`;
  }).join("")}</div>`;
}
function markLong(img) {
  if (img.naturalHeight > 560 && img.naturalHeight / img.naturalWidth > 1.6 && !img.parentNode.querySelector(".long"))
    img.insertAdjacentHTML("afterend", `<div class="long">długi obrazek – kliknij, by zobaczyć całość</div>`);
}
function avatar(au, small) {
  const sex = au.g === "m" ? "m" : au.g === "f" ? "f" : "";
  if (au.x && !(state.real && au.rn)) return `<div class="av"><div class="ph del"></div><div class="sex ${sex}"></div></div>`;
  if (au.x) au = { ...au, n: au.rn, a: (window.NOSACZ_AV || {})[au.ra] || "" };
  const letter = esc((au.n || "?")[0].toUpperCase());
  const nc = "nc-" + esc(au.c || "orange");  // kolor nicka: na obecnym Wykopie to tlo domyslnego awatara
  const img = au.a ? `<img loading="lazy" src="${esc(au.a)}" alt="" onerror="this.outerHTML='<div class=&quot;ph ${nc}&quot;>${letter}</div>'">` : `<div class="ph ${nc}">${letter}</div>`;
  return `<div class="av">${img}<div class="sex ${sex}"></div></div>`;
}
function post(p, opNick) {
  const op = opNick && p.au.n === opNick ? " op" : "";
  return `<div class="post">${avatar(p.au)}<div>
    <div class="head">${p.au.x && state.real && p.au.rn
        ? (p.au.rs === "zastepczy"
          ? `<span class="nick ${esc(p.au.c)} real fake" title="Konto usunięte (${esc(p.au.n)}). Prawdziwej nazwy nie udało się odzyskać – to zmyślony nick zastępczy.">${esc(p.au.rn)}</span><span class="delmark fake">zmyślony</span>`
          : `<span class="nick ${esc(p.au.c)} real" title="Konto usunięte. Nazwę odzyskano ${p.au.rs === "archiwum" ? "z kopii strony w archiwum Wayback" : p.au.rs === "inny_watek" ? "z innego wątku, w którym ta sama maska (" + esc(p.au.n) + ") miała odpowiedź @nazwa – może być niepewna" : "z odpowiedzi @nazwa w tym samym wątku"}">${esc(p.au.rn)}</span><span class="delmark${p.au.rs === "inny_watek" ? " guess" : ""}">usunięte</span>`)
        : p.au.x ? `<span class="nick del" title="${esc(p.au.n)}">konto usunięte</span>`
        : `<a class="nick ${esc(p.au.c)}${op}" href="https://wykop.pl/ludzie/${encodeURIComponent(p.au.n)}" target="_blank">${esc(p.au.n)}</a>`}
      <span class="when" title="${esc(p.d)}"><span class="w-l">${ago(p.d)}</span><span class="w-s">${agoShort(p.d)}</span></span>
      <span class="plus ${p.v ? "" : "zero"}"><i class="pl">+</i>${p.v}</span></div>
    <div class="txt">${fmt(p.t)}</div>
    ${media(p.img)}
    ${p.em ? `<div class="emb">▶ <a href="${esc(p.em)}" target="_blank" rel="noopener">${esc(p.em)}</a></div>` : ""}
  </div></div>`;
}
function entryHtml(e) {
  const all = opened.has(e.id) || state.openCm || e.cm.length <= CM_PREVIEW + 1;
  const shown = all ? e.cm : e.cm.slice(0, CM_PREVIEW);
  return `<article class="entry${state.entry == e.id ? " hl" : ""}" id="e${e.id}">
    ${post(e)}
    <div class="foot" style="padding:0 12px 10px 70px">
      <span>${e.cm.length} komentarzy</span>
      <a href="#wpis/${e.id}">link do wpisu</a>
      <a href="https://wykop.pl/wpis/${e.id}/${esc(e.s)}" target="_blank" rel="noopener">otwórz na Wykopie</a>
    </div>
    ${e.cm.length ? `<div class="comments">${shown.map(c => `<div class="comment">${post(c, e.au.n)}</div>`).join("")}
      ${all ? "" : `<a class="more" href="#" data-open="${e.id}">pokaż wszystkie komentarze (${e.cm.length})</a>`}</div>` : ""}
  </article>`;
}
function pager(total, per) {
  const pages = Math.ceil(total / per);
  if (pages <= 1) return "";
  const p = state.page, nums = new Set([1, 2, pages - 1, pages, p - 2, p - 1, p, p + 1, p + 2]);
  let h = p > 1 ? `<a href="#" data-page="${p - 1}">« poprzednia</a>` : "", last = 0;
  [...nums].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b).forEach(n => {
    if (n - last > 1) h += "<span>…</span>";
    h += `<a href="#" data-page="${n}" class="${n === p ? "on" : ""}">${n}</a>`; last = n;
  });
  if (p < pages) h += `<a href="#" data-page="${p + 1}">następna »</a>`;
  return `<nav class="pager">${h}</nav>`;
}

function filterSort(list) {
  const q = state.q.trim().toLowerCase();
  let r = list;
  const nm = au => (au.n + " " + (au.rn || "")).toLowerCase();
  const tagQ = /^#[\wąćęłńóśźż]+$/.test(q) ? new RegExp(q + "(?![\\wąćęłńóśźż])", "i") : null;
  if (tagQ) r = r.filter(e => tagQ.test(e.t) || e.cm.some(c => tagQ.test(c.t)));
  else if (q) r = r.filter(e => nm(e.au).includes(q) || e.t.toLowerCase().includes(q)
      || e.cm.some(c => nm(c.au).includes(q) || c.t.toLowerCase().includes(q)));
  if (state.onlyImg) r = r.filter(e => e.img.length || e.cm.some(c => c.img.length));
  const by = { new: (a, b) => b.d.localeCompare(a.d), old: (a, b) => a.d.localeCompare(b.d),
               plus: (a, b) => b.v - a.v, cm: (a, b) => b.cm.length - a.cm.length }[state.sort];
  return [...r].sort(by);
}

async function render() {
  const main = $("#main");
  let list;
  try { list = await entriesFor(state.entry ? "all" : state.year); }
  catch (err) { main.innerHTML = `<div class="empty">${esc(err.message)}<br>Uruchom <code>python zbuduj_przegladarke.py</code>.</div>`; return; }
  lbList = [];

  if (state.entry) {
    const e = list.find(x => x.id == state.entry);
    opened.add(+state.entry);
    main.innerHTML = e ? `<div class="info"><a href="#">« wróć do listy</a></div>${entryHtml(e)}` : `<div class="empty">Nie znaleziono wpisu ${esc(state.entry)}.</div>`;
    sidebar(e ? [e] : []); return;
  }

  const yearList = list;
  if (state.month && state.year !== "all") list = list.filter(e => e.d.slice(5, 7) === state.month);
  const r = filterSort(list);
  sidebar(r, yearList);
  if (!r.length) { main.innerHTML = `<div class="empty">Brak wpisów dla tych filtrów.</div>`; return; }

  if (state.view === "galeria") {
    const pics = [];
    for (const e of r) {
      e.img.forEach(u => pics.push([u, e]));
      if (state.cmImg) e.cm.forEach(c => c.img.forEach(u => pics.push([u, e])));
    }
    const pages = Math.max(1, Math.ceil(pics.length / GAL_PER_PAGE));
    state.page = Math.min(state.page, pages);
    const slice = pics.slice((state.page - 1) * GAL_PER_PAGE, state.page * GAL_PER_PAGE);
    lbList = slice.map(p => p[0]);
    main.innerHTML = `<div class="info">${pics.length} obrazków · kliknij, by powiększyć (strzałki ← → przewijają)</div>
      <div class="gallery">${slice.map(([u, e], i) => `<a href="#" data-lb="${i}" title="${esc(e.au.n)} · ${esc(e.d)}">
        ${isVid(u) ? `<video src="${esc(u)}" muted preload="metadata" style="width:100%;height:100%;object-fit:cover"></video>` : `<img loading="lazy" src="${esc(thumb(u, 300))}" alt="">`}
        <span>+${e.v} · ${esc(e.d.slice(0, 10))}</span></a>`).join("")}</div>${pager(pics.length, GAL_PER_PAGE)}`;
  } else {
    const pages = Math.ceil(r.length / PER_PAGE);
    state.page = Math.min(state.page, pages);
    main.innerHTML = r.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE).map(entryHtml).join("") + pager(r.length, PER_PAGE);
  }
}

const MIES = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
function sidebar(r, yearList) {
  const totalAll = LATA.reduce((s, l) => s + l.n, 0);
  $("#bannerMeta").textContent = LATA.length
    ? `${totalAll.toLocaleString("pl")} wpisów · lata ${LATA[0].y}–${LATA[LATA.length - 1].y}`
    : "brak danych";
  $("#years").innerHTML = `<a href="#" data-year="all" class="${state.year === "all" ? "on" : ""}">wszystkie <small>${totalAll}</small></a>`
    + [...LATA].reverse().map(l => `<a href="#" data-year="${l.y}" class="${state.year == l.y && !state.month ? "on" : ""}">${l.y} <small>${l.n}</small></a>`
      + (state.year == l.y && yearList ? months(yearList) : "")).join("");
  const mOn = $(".months a.on");
  if (mOn) mOn.parentNode.scrollLeft = mOn.offsetLeft - mOn.parentNode.offsetLeft - 60;
  const imgs = r.reduce((s, e) => s + e.img.length + e.cm.reduce((t, c) => t + c.img.length, 0), 0);
  const cms = r.reduce((s, e) => s + e.cm.length, 0);
  const authors = {};
  r.forEach(e => authors[e.au.n] = (authors[e.au.n] || 0) + 1);
  const topAuthor = Object.entries(authors).sort((a, b) => b[1] - a[1])[0];
  $("#stats").innerHTML = `<div>wpisów <b>${r.length}</b></div><div>komentarzy <b>${cms}</b></div><div>obrazków <b>${imgs}</b></div>`
    + (topAuthor ? `<div>najaktywniejszy <b>${esc(topAuthor[0])}</b></div>` : "");
  $("#top3").innerHTML = [...r].sort((a, b) => b.v - a.v).slice(0, 5)
    .map(e => `<a href="#wpis/${e.id}">+${e.v} · ${esc(e.au.n)} · ${esc(e.d.slice(0, 10))}</a>`).join("") || "–";
  // powiazane tagi: inne tagi we wpisach z wybranego okresu (i aktualnych filtrow)
  const tags = {};
  r.forEach(e => new Set((e.t.match(/#[\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+/g) || []).map(t => t.slice(1).toLowerCase()))
    .forEach(t => { if (t !== MAIN_TAG) tags[t] = (tags[t] || 0) + 1; }));
  $("#reltags").innerHTML = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 20)
    .map(([t, n]) => `<a href="#" data-tag="${esc(t)}" title="${n} wpisów w tym widoku">${esc(t)}<small>${n}</small></a>`).join(" ") || "–";
}
const MAIN_TAG = "konkursnanajbardziejgownianymemznosaczem";

function months(list) {
  const n = {};
  list.forEach(e => { const m = e.d.slice(5, 7); n[m] = (n[m] || 0) + 1; });
  return `<div class="months">${Object.keys(n).sort().map(m =>
    `<a href="#" data-month="${m}" class="${state.month === m ? "on" : ""}">${MIES[+m - 1]} <small>${n[m]}</small></a>`).join("")}</div>`;
}

/* ---------- stan w adresie (#rok/strona) ---------- */
function readHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  const m = h.match(/^wpis\/(\d+)/);
  state.entry = m ? m[1] : null;
  if (!m) {
    const p = Object.fromEntries(h.split("&").filter(Boolean).map(kv => kv.split("=")));
    state.year = p.rok || "all"; state.month = state.year !== "all" && /^\d\d$/.test(p.mies || "") ? p.mies : ""; state.page = +p.strona || 1; state.view = p.widok || "wpisy";
  }
  $("#navWpisy").classList.toggle("on", state.view === "wpisy");
  $("#navGaleria").classList.toggle("on", state.view === "galeria");
}
function go(changes) {
  Object.assign(state, changes, { entry: null });
  const h = `rok=${state.year}${state.month && state.year !== "all" ? "&mies=" + state.month : ""}&strona=${state.page}&widok=${state.view}`;
  if (location.hash.slice(1) === h) render(); else location.hash = h;
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", () => { readHash(); render(); window.scrollTo(0, 0); });

/* ---------- zdarzenia ---------- */
document.addEventListener("click", ev => {
  const a = ev.target.closest("[data-tag],[data-year],[data-month],[data-page],[data-view],[data-open],[data-lb],.spoiler,.logo");
  if (!a) return;
  if (a.classList.contains("spoiler")) { if (ev.target.closest(".sp-btn")) a.classList.add("open"); return; }
  if (a.dataset.lb !== undefined) { ev.preventDefault(); openLb(+a.dataset.lb); return; }
  ev.preventDefault();
  if (a.dataset.tag) { const v = "#" + a.dataset.tag; $("#q").value = state.q === v ? "" : v; state.q = $("#q").value; go({ page: 1 }); }
  else if (a.dataset.year) go({ year: a.dataset.year, month: "", page: 1 });
  else if (a.dataset.month) go({ month: a.dataset.month === state.month ? "" : a.dataset.month, page: 1 });
  else if (a.dataset.page) go({ page: +a.dataset.page });
  else if (a.dataset.view) go({ view: a.dataset.view, page: 1 });
  else if (a.dataset.open) { opened.add(+a.dataset.open); const y = scrollY; render().then(() => scrollTo(0, y)); }
  else if (a.classList.contains("logo")) { $("#q").value = ""; state.q = ""; go({ year: "all", month: "", page: 1, view: "wpisy" }); }
});
$("#more").addEventListener("click", () => { const a = $("aside"); a.classList.toggle("open");
  $("#more").textContent = "filtry, sortowanie i statystyki " + (a.classList.contains("open") ? "▴" : "▾"); });
let qTimer;
$("#q").addEventListener("input", e => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value; go({ page: 1 }); }, 250); });
$("#sort").addEventListener("change", e => { state.sort = e.target.value; go({ page: 1 }); });
$("#onlyImg").addEventListener("change", e => { state.onlyImg = e.target.checked; go({ page: 1 }); });
$("#openCm").addEventListener("change", e => { state.openCm = e.target.checked; render(); });
$("#cmImg").addEventListener("change", e => { state.cmImg = e.target.checked; go({ page: 1 }); });
$("#realDel").checked = state.real;
$("#realDel").addEventListener("change", e => { state.real = e.target.checked; localStorage.setItem("nosaczReal", state.real ? "1" : "0"); render(); });

/* ---------- powiekszenie ---------- */
const lb = $("#lb");
function openLb(i) { lbIdx = (i + lbList.length) % lbList.length; lb.querySelector("img").src = lbList[lbIdx]; lb.classList.add("on"); lb.scrollTop = 0; }
lb.addEventListener("click", ev => {
  if (ev.target.classList.contains("prev")) return openLb(lbIdx - 1);
  if (ev.target.classList.contains("next")) return openLb(lbIdx + 1);
  lb.classList.remove("on");
});
document.addEventListener("keydown", ev => {
  if (!lb.classList.contains("on")) return;
  if (ev.key === "Escape") lb.classList.remove("on");
  if (ev.key === "ArrowLeft") openLb(lbIdx - 1);
  if (ev.key === "ArrowRight") openLb(lbIdx + 1);
});

/* ---------- style z okresow ---------- */
const ERA_NOTE = {
  t2005: "Wykop 1.0 (2005 – połowa 2007). Kolory i czcionki ze strony zapisanej w archiwum w marcu 2007.",
  t2007: "Wykop 2.0 (połowa 2007 – 2008). Kolory ze zrzutu ekranu z listopada 2007.",
  t2009: "Wykop 3.0 (2009 – marzec 2010). Kolory i czcionki ze strony zapisanej w archiwum w styczniu 2009.",
  t2010: "Wykop 4.0 (marzec 2010 – wrzesień 2011). Wartości ze strony zapisanej w czerwcu 2011 i ze zrzutu ekranu.",
  t2011: "Wykop 5.0–5.1 (22.09.2011 – 01.06.2014). Wartości z mikrobloga zapisanego w grudniu 2012.",
  t2014: "Wykop 6.0–7.1 (02.06.2014 – 16.01.2023). Wartości z mikrobloga zapisanego w 2016 i 2022 roku.",
  t2014n: "Wykop 6–7, tryb nocny. Kolory odczytane ze zrzutów ekranu z maja 2016 i kwietnia 2017.",
  t2023: "Wykop 8, nazywany „2.0” (od 17.01.2023). Kolory z obecnego CSS wykop.pl.",
  t2023n: "Wykop 8, tryb nocny. Kolory z obecnego CSS wykop.pl."
};
function eraFor(year) {
  const y = +year || (LATA.length ? LATA[LATA.length - 1].y : new Date().getFullYear());
  return y <= 2006 ? "t2005" : y <= 2008 ? "t2007" : y === 2009 ? "t2009" : y === 2010 ? "t2010" : y <= 2013 ? "t2011" : y <= 2022 ? "t2014" : "t2023";
}
function applyTheme() {
  const pick = $("#theme").value;
  let t = pick;
  if (pick === "auto") {
    const e = state.entry && Object.values(window.NOSACZ_DATA).flat().find(x => x.id == state.entry);
    t = eraFor(e ? e.d.slice(0, 4) : state.year);
  }
  document.documentElement.dataset.theme = t === "t2014" ? "" : t;
  $("#eraNote").textContent = ERA_NOTE[t] + (pick === "auto" ? " (dobrany automatycznie do roku)" : "");
}
$("#theme").value = localStorage.getItem("nosaczTheme") || "auto";
$("#theme").addEventListener("change", e => { localStorage.setItem("nosaczTheme", e.target.value); applyTheme(); });
const _render = render;
render = async function () { await _render(); applyTheme(); };

readHash();
if (!location.hash && LATA.length) state.year = "all";
render();

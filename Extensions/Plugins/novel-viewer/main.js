/// <reference path="./plugin.d.ts" />
/// <reference path="./app.d.ts" />
/// <reference path="./core.d.ts" />

/**
 * Novel Viewer v2 - full-page Seanime plugin
 *
 * Adds a "Novels" button to the Seanime sidebar. It opens a full-page screen
 * (a webview) with:
 *   - Search: title, sort, genres, tags, status, year range, score range, adult
 *   - My List: your AniList novels, filterable by status
 *   - Details: info, characters, staff, relations, recommendations
 *   - Status / chapter / volume editing (AniList only, no reading)
 *
 * The page talks to AniList directly with your AniList token.
 *
 * Optional link with the "Chronological Order" plugin: when it is installed and enabled, the
 * details page gets a "Read order" button, and novels clicked in its map open here.
 * Without it nothing changes: there is simply no Read order button.
 *
 * Manifest "plugin" block:
 *   "permissions": {
 *     "scopes": ["database", "anilist-token"],
 *     "allow": { "networkAccess": { "allowedDomains": ["graphql.anilist.co"], "reasoning": "..." } }
 *   }
 *
 * NOTE: the UI context cannot see globals declared outside init(), so every
 * constant lives inside the $ui.register callback.
 * NOTE: PAGE_HTML must not contain backticks, "${" or backslashes.
 */
function init() {
  $ui.register((ctx) => {
    const TAG = "[novel-viewer]";
    const SELF = "novel-viewer";
    const PEER = "chronological-order";
    const BEACON_PREFIX = "seanime-ext-";
    const BEACON_TTL = 30000;
    const BEACON_EVERY = 10000;

    const ICON =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>' +
      '<path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>';

    const PAGE_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
:root{color-scheme:dark;--bg:#09090b;--panel:#111114;--panel2:#1a1a20;--text:#f2f2f5;--muted:#9a9aa8;--accent:#7c6cf2;--accent2:#6152df;--border:#26262e}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--bg);color:var(--text);font:14px/1.5 Inter,-apple-system,system-ui,"Segoe UI",Roboto,sans-serif}
button,input,select{font:inherit;color:inherit}
.hidden{display:none!important}
.top{display:flex;align-items:center;gap:20px;padding:14px 32px;border-bottom:1px solid var(--border);background:rgba(17,17,20,.85)}
.brand{font-weight:800;font-size:18px;letter-spacing:-.01em}
.tab{background:none;border:0;padding:8px 16px;border-radius:8px;cursor:pointer;color:var(--muted)}
.tab:hover{color:var(--text)}
.tab.active{background:var(--panel2);color:var(--text)}
.notice{margin:16px 32px 0;padding:10px 14px;border-radius:10px;background:var(--panel2);color:var(--muted)}
.error{margin:16px 32px 0;padding:10px 14px;border-radius:10px;background:#3a1b1b;color:#ffb4ae}
.layout{display:grid;grid-template-columns:290px 1fr;gap:28px;padding:24px 32px}
@media(max-width:900px){.layout{grid-template-columns:1fr}}
.filters{background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:16px;align-self:start;display:flex;flex-direction:column;gap:14px}
.lbl{display:block;font-size:11px;color:var(--muted);margin-bottom:5px;text-transform:uppercase;letter-spacing:.05em}
input[type=text],input[type=number],select{width:100%;padding:8px 10px;background:var(--panel2);border:1px solid var(--border);border-radius:8px;outline:none}
input:focus,select:focus{border-color:var(--accent)}
.row{display:flex;gap:8px}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{padding:4px 10px;border-radius:999px;background:var(--panel2);border:1px solid var(--border);cursor:pointer;font-size:12px;user-select:none}
.chip.on{background:var(--accent2);border-color:var(--accent);color:#fff}
.btn{padding:8px 14px;border-radius:8px;border:1px solid var(--border);background:var(--panel2);cursor:pointer}
.btn:hover{border-color:var(--accent)}
.btn.primary{background:var(--accent2);border-color:var(--accent);color:#fff}
.btn.danger{color:#ffb4ae}
.btn[disabled]{opacity:.4;cursor:default}
a.btn{display:inline-block;text-decoration:none;color:var(--text)}
.extlink{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:22px 18px}
.card{cursor:pointer;transition:transform .15s}
.card:hover{transform:translateY(-3px)}
.card:hover .cover{border-color:var(--accent)}
.cover{position:relative;aspect-ratio:2/3;background:var(--panel2);border-radius:10px;overflow:hidden;border:1px solid var(--border)}
.cover img{width:100%;height:100%;object-fit:cover;display:block}
.badge{position:absolute;left:8px;top:8px;padding:2px 8px;border-radius:6px;background:rgba(0,0,0,.78);font-size:11px;font-weight:600}
.info{padding:10px 2px 0}
.title{font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.meta{color:var(--muted);font-size:12px;margin-top:3px}
.hint{color:var(--muted);padding:34px;text-align:center;grid-column:1/-1}
.pager{display:flex;gap:14px;align-items:center;justify-content:center;margin-top:26px}
.page{padding:24px 32px}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:20px}
.hero{position:relative;overflow:hidden}
.hero-bg{position:absolute;inset:0;background-size:cover;background-position:center 25%;opacity:.45}
.hero-bg.blur{filter:blur(28px);transform:scale(1.2);opacity:.35}
.hero-fade{position:absolute;inset:0;background:linear-gradient(to bottom,rgba(9,9,11,.25) 0%,rgba(9,9,11,.75) 60%,var(--bg) 100%)}
.hero-inner{position:relative;padding:20px 32px 32px}
.d-head{display:flex;gap:32px;margin-top:24px;flex-wrap:wrap}
.d-cover{width:250px;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.6);background:var(--panel2);align-self:flex-start}
.d-main{flex:1;min-width:300px}
h1{margin:0 0 6px;font-size:40px;line-height:1.1;letter-spacing:-.02em;font-weight:800}
h2{font-size:26px;font-weight:700;margin:34px 0 14px;letter-spacing:-.01em}
.sub{color:var(--muted)}
.subtitle{font-size:20px;font-weight:700;color:var(--muted)}
.metarow{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:16px;font-size:16px}
.metarow strong{font-size:20px}
.metarow .sep{width:1px;height:18px;background:var(--border)}
.facts{margin-top:10px;color:var(--muted);display:flex;flex-wrap:wrap;font-size:13px}
.fact + .fact::before{content:"•";margin:0 8px;opacity:.5}
.genrerow{margin-top:10px;display:flex;flex-wrap:wrap;gap:6px 14px;color:var(--muted);font-weight:500;align-items:center}
.score{color:#5fd39a;font-weight:700}
.desc{margin-top:14px;max-width:920px;color:#c9c9d3;white-space:pre-wrap}
.desc.clamp{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.linklike{background:none;border:0;color:var(--accent);cursor:pointer;padding:0;margin-top:6px}
.panel{background:rgba(255,255,255,.03);border:1px solid var(--border);border-radius:14px;padding:16px;margin-top:20px;display:flex;flex-direction:column;gap:12px}
.stepper{display:flex;align-items:center;gap:10px}
.section{padding:0 32px 56px}
.chars{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px 28px}
.prow{display:flex;gap:14px;align-items:center}
.prow img,.pph{width:76px;height:76px;border-radius:8px;object-fit:cover;background:var(--panel2);flex-shrink:0;display:block}
.pname{font-weight:600;font-size:16px}
.psub{color:var(--muted);font-size:13px}
.prole{color:var(--muted);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-top:2px}
.relgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:22px 18px}
.reltag{position:absolute;right:0;top:0;padding:6px 12px;border-bottom-left-radius:10px;background:rgba(0,0,0,.82);font-weight:700;font-size:13px}
</style>
</head>
<body>
<header class="top">
  <div class="brand">Novels</div>
  <nav>
    <button id="tab-search" class="tab active">Search</button>
    <button id="tab-list" class="tab">My List</button>
  </nav>
</header>
<div id="notice" class="notice hidden"></div>
<div id="error" class="error hidden"></div>

<main id="view-search" class="layout">
  <aside class="filters">
    <div>
      <span class="lbl">Title</span>
      <input id="q" type="text" placeholder="Search novels..." autocomplete="off">
    </div>
    <div class="row">
      <button id="btn-search" class="btn primary" style="flex:1">Search</button>
      <button id="btn-reset" class="btn">Reset</button>
    </div>
    <div>
      <span class="lbl">Sort by</span>
      <select id="sort"></select>
    </div>
    <div>
      <span class="lbl">Status</span>
      <select id="status"></select>
    </div>
    <div>
      <span class="lbl">Genres</span>
      <div id="genre-chips" class="chips"></div>
    </div>
    <div>
      <span class="lbl">Tags</span>
      <input id="tag-input" type="text" list="tag-list" placeholder="Type to add a tag..." autocomplete="off">
      <datalist id="tag-list"></datalist>
      <div id="tag-chips" class="chips" style="margin-top:8px"></div>
    </div>
    <div>
      <span class="lbl">Year</span>
      <div class="row">
        <input id="year-from" type="number" placeholder="From" min="1900" max="2100">
        <input id="year-to" type="number" placeholder="To" min="1900" max="2100">
      </div>
    </div>
    <div>
      <span class="lbl">Average score</span>
      <div class="row">
        <input id="score-min" type="number" placeholder="Min" min="0" max="100">
        <input id="score-max" type="number" placeholder="Max" min="0" max="100">
      </div>
    </div>
    <label style="display:flex;gap:8px;align-items:center;cursor:pointer">
      <input id="adult" type="checkbox"> Include adult content
    </label>
  </aside>
  <section>
    <div id="grid" class="grid"></div>
    <div id="pager" class="pager"></div>
  </section>
</main>

<main id="view-list" class="page hidden">
  <div id="list-bar" class="bar"></div>
  <div id="list-grid" class="grid"></div>
</main>

<div id="view-detail" class="hidden"></div>

<script>
(function () {
  "use strict";

  var ANILIST = "https://graphql.anilist.co";
  var TOKEN = __ANILIST_TOKEN__;
  var TOKEN_REASON = __TOKEN_REASON__;
  var PER_PAGE = 30;
  var NL = String.fromCharCode(10);
  var NO_TOKEN = "No AniList token is available. Search still works, but My List and editing need an AniList login in Seanime and the 'database' + 'anilist-token' permissions granted to this extension (Extensions page)." + (TOKEN_REASON ? " Details: " + TOKEN_REASON : "");

  var GENRES = ["Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror", "Mahou Shoujo", "Mecha", "Music", "Mystery", "Psychological", "Romance", "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Thriller"];
  var SORTS = [["POPULARITY_DESC", "Popularity"], ["SCORE_DESC", "Average score"], ["TRENDING_DESC", "Trending"], ["START_DATE_DESC", "Newest"], ["START_DATE", "Oldest"], ["TITLE_ROMAJI", "Title (A-Z)"], ["SEARCH_MATCH", "Best match (needs a title)"]];
  var MEDIA_STATUS = [["", "Any status"], ["FINISHED", "Finished"], ["RELEASING", "Releasing"], ["NOT_YET_RELEASED", "Not yet released"], ["CANCELLED", "Cancelled"], ["HIATUS", "Hiatus"]];
  var LIST_STATUS = [["CURRENT", "Reading"], ["PLANNING", "Plan to read"], ["COMPLETED", "Completed"], ["PAUSED", "Paused"], ["DROPPED", "Dropped"]];
  var LIST_LABEL = { CURRENT: "Reading", PLANNING: "Plan to read", COMPLETED: "Completed", PAUSED: "Paused", DROPPED: "Dropped", REPEATING: "Rereading" };

  // ---------------------------------------------------------------- GraphQL
  // IMPORTANT: optional filters are only sent when they have a value.
  // AniList treats an explicit null as a real filter ("= null") and answers
  // "Illegal operator and value combination".
  var SEARCH_QUERY = "query ($page: Int, $perPage: Int, $search: String, $sort: [MediaSort], $genreIn: [String], $tagIn: [String], $status: MediaStatus, $minScore: Int, $maxScore: Int, $startGreater: FuzzyDateInt, $startLesser: FuzzyDateInt, $adult: Boolean) { Page(page: $page, perPage: $perPage) { pageInfo { total currentPage lastPage hasNextPage } media(type: MANGA, format: NOVEL, search: $search, sort: $sort, genre_in: $genreIn, tag_in: $tagIn, status: $status, averageScore_greater: $minScore, averageScore_lesser: $maxScore, startDate_greater: $startGreater, startDate_lesser: $startLesser, isAdult: $adult) { id format status averageScore chapters volumes title { romaji english } coverImage { large medium } startDate { year } } } }";

  var DETAIL_QUERY = "query ($id: Int) { Media(id: $id, type: MANGA) { id siteUrl format status isAdult genres averageScore popularity chapters volumes source description(asHtml: false) bannerImage title { romaji english native } coverImage { extraLarge large medium } startDate { year month day } endDate { year month day } mediaListEntry { id status progress progressVolumes } characters(perPage: 12, sort: [ROLE, RELEVANCE]) { edges { role node { id name { full } age image { medium } } } } staff(perPage: 8) { edges { role node { id name { full } image { medium } } } } relations { edges { relationType(version: 2) node { id type format status averageScore title { romaji english } coverImage { large medium } startDate { year } } } } recommendations(perPage: 12, sort: [RATING_DESC]) { nodes { rating mediaRecommendation { id type format status averageScore title { romaji english } coverImage { large medium } startDate { year } } } } } }";

  var LIST_QUERY = "query ($userId: Int, $chunk: Int) { MediaListCollection(userId: $userId, type: MANGA, chunk: $chunk, perChunk: 500) { hasNextChunk lists { entries { id status progress progressVolumes media { id format status averageScore chapters volumes title { romaji english } coverImage { large medium } startDate { year } } } } } }";

  var SAVE_MUTATION = "mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int, $progressVolumes: Int) { SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress, progressVolumes: $progressVolumes) { id status progress progressVolumes } }";

  var DELETE_MUTATION = "mutation ($id: Int) { DeleteMediaListEntry(id: $id) { deleted } }";

  async function gql(query, variables) {
    var headers = { "Content-Type": "application/json", "Accept": "application/json" };
    if (TOKEN) headers["Authorization"] = "Bearer " + TOKEN;
    var res = await fetch(ANILIST, {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ query: query, variables: variables || {} })
    });
    var json;
    try {
      json = await res.json();
    } catch (err) {
      throw new Error("AniList returned HTTP " + res.status);
    }
    if (json.errors && json.errors.length) {
      if (res.status === 429) throw new Error("AniList rate limit reached, wait a minute and retry.");
      throw new Error(json.errors[0].message);
    }
    return json.data;
  }

  // ------------------------------------------------------------------ state
  var S = {
    tab: "search",
    results: [],
    page: 1,
    lastPage: 1,
    total: 0,
    loading: false,
    genres: [],
    tags: [],
    allTags: [],
    myList: null,
    listFilter: "ALL",
    viewerId: null,
    listFailed: false,
    orderAvailable: false,
    handledSeq: 0,
    current: null
  };

  // ---------------------------------------------------------------- helpers
  function $(id) { return document.getElementById(id); }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function el(tag, attrs, kids) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
        else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v);
      });
    }
    (kids || []).forEach(function (c) {
      if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function showError(msg) {
    var box = $("error");
    if (!msg) { box.classList.add("hidden"); box.textContent = ""; return; }
    box.textContent = msg;
    box.classList.remove("hidden");
  }

  function titleOf(m) {
    var t = (m && m.title) || {};
    return t.romaji || t.english || "Untitled";
  }

  function pretty(s) {
    if (!s) return "";
    var t = String(s).split("_").join(" ").toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function plainText(html) {
    if (!html) return "";
    var s = String(html).split("<br>").join(NL).split("<br/>").join(NL).split("<br />").join(NL);
    var doc = new DOMParser().parseFromString(s, "text/html");
    return (doc.body.textContent || "").trim();
  }

  function fmtDate(d) {
    if (!d || !d.year) return "";
    var out = String(d.year);
    if (d.month) out += "-" + (d.month < 10 ? "0" : "") + d.month;
    if (d.day) out += "-" + (d.day < 10 ? "0" : "") + d.day;
    return out;
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var FORMAT_LABEL = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music", MANGA: "Manga", NOVEL: "Novel", ONE_SHOT: "One shot" };

  function fmtMonthYear(d) {
    if (!d || !d.year) return "";
    return (d.month ? MONTHS[d.month - 1] + " " : "") + d.year;
  }

  function showView(name) {
    $("view-search").classList.toggle("hidden", name !== "search");
    $("view-list").classList.toggle("hidden", name !== "list");
    $("view-detail").classList.toggle("hidden", name !== "detail");
    $("tab-search").classList.toggle("active", S.tab === "search");
    $("tab-list").classList.toggle("active", S.tab === "list");
  }

  // ---------------------------------------------------------------- filters
  function buildFilters() {
    SORTS.forEach(function (s) { $("sort").appendChild(el("option", { value: s[0], text: s[1] })); });
    MEDIA_STATUS.forEach(function (s) { $("status").appendChild(el("option", { value: s[0], text: s[1] })); });

    GENRES.forEach(function (g) {
      var chip = el("span", { class: "chip", text: g });
      chip.addEventListener("click", function () {
        var i = S.genres.indexOf(g);
        if (i === -1) { S.genres.push(g); chip.classList.add("on"); }
        else { S.genres.splice(i, 1); chip.classList.remove("on"); }
      });
      $("genre-chips").appendChild(chip);
    });

    $("tag-input").addEventListener("change", addTagFromInput);
    $("adult").addEventListener("change", fillTagList);
    $("btn-search").addEventListener("click", function () { doSearch(1); });
    $("btn-reset").addEventListener("click", resetFilters);
    $("q").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") doSearch(1);
    });
  }

  function renderTagChips() {
    var box = $("tag-chips");
    clear(box);
    S.tags.forEach(function (t) {
      box.appendChild(el("span", {
        class: "chip on",
        text: t + "  x",
        onclick: function () {
          S.tags.splice(S.tags.indexOf(t), 1);
          renderTagChips();
        }
      }));
    });
  }

  function addTagFromInput() {
    var inp = $("tag-input");
    var v = inp.value.trim().toLowerCase();
    if (!v) return;
    var hit = S.allTags.filter(function (t) { return t.name.toLowerCase() === v; })[0];
    if (hit && S.tags.indexOf(hit.name) === -1) {
      S.tags.push(hit.name);
      renderTagChips();
    }
    inp.value = "";
  }

  function fillTagList() {
    var dl = $("tag-list");
    clear(dl);
    var adult = $("adult").checked;
    S.allTags.forEach(function (t) {
      if (!t.isAdult || adult) dl.appendChild(el("option", { value: t.name }));
    });
  }

  async function loadTags() {
    try {
      var d = await gql("query { MediaTagCollection { name isAdult } }");
      S.allTags = d.MediaTagCollection || [];
      fillTagList();
    } catch (err) {
      console.error("tags", err);
    }
  }

  function resetFilters() {
    $("q").value = "";
    $("sort").value = "POPULARITY_DESC";
    $("status").value = "";
    $("year-from").value = "";
    $("year-to").value = "";
    $("score-min").value = "";
    $("score-max").value = "";
    $("adult").checked = false;
    $("tag-input").value = "";
    S.genres = [];
    S.tags = [];
    Array.prototype.forEach.call($("genre-chips").children, function (c) { c.classList.remove("on"); });
    renderTagChips();
    fillTagList();
    doSearch(1);
  }

  function buildSearchVars(page) {
    var v = { page: page, perPage: PER_PAGE };
    var q = $("q").value.trim();
    if (q) v.search = q;

    var sort = $("sort").value || "POPULARITY_DESC";
    if (sort === "SEARCH_MATCH" && !q) sort = "POPULARITY_DESC";
    v.sort = [sort];

    if (S.genres.length) v.genreIn = S.genres.slice();
    if (S.tags.length) v.tagIn = S.tags.slice();

    var st = $("status").value;
    if (st) v.status = st;

    var mn = parseInt($("score-min").value, 10);
    if (!isNaN(mn) && mn > 0) v.minScore = mn - 1;
    var mx = parseInt($("score-max").value, 10);
    if (!isNaN(mx) && mx < 100) v.maxScore = mx + 1;

    // FuzzyDateInt = YYYYMMDD
    var yf = parseInt($("year-from").value, 10);
    if (!isNaN(yf)) v.startGreater = (yf - 1) * 10000 + 1231;
    var yt = parseInt($("year-to").value, 10);
    if (!isNaN(yt)) v.startLesser = (yt + 1) * 10000;

    if (!$("adult").checked) v.adult = false;
    return v;
  }

  // ----------------------------------------------------------------- search
  async function doSearch(page) {
    showError("");
    S.loading = true;
    renderGrid();
    try {
      var d = await gql(SEARCH_QUERY, buildSearchVars(page));
      var p = d.Page;
      S.results = p.media || [];
      S.page = p.pageInfo.currentPage || 1;
      S.lastPage = p.pageInfo.lastPage || 1;
      S.total = p.pageInfo.total || 0;
    } catch (err) {
      S.results = [];
      showError("Search failed: " + err.message);
    }
    S.loading = false;
    renderGrid();
  }

  function card(m, entry) {
    var t = titleOf(m);
    var cover = el("div", { class: "cover" });
    var url = m.coverImage && (m.coverImage.large || m.coverImage.medium);
    if (url) cover.appendChild(el("img", { src: url, alt: t, loading: "lazy" }));
    if (entry) cover.appendChild(el("span", { class: "badge", text: LIST_LABEL[entry.status] || entry.status }));

    var meta = [];
    if (m.startDate && m.startDate.year) meta.push(String(m.startDate.year));
    if (m.averageScore) meta.push(m.averageScore + "%");

    var kids = [el("div", { class: "title", text: t }), el("div", { class: "meta", text: meta.join(" • ") })];
    if (entry) {
      var prog = "Ch. " + (entry.progress || 0) + (m.chapters ? "/" + m.chapters : "");
      if (entry.progressVolumes || m.volumes) {
        prog += " • Vol. " + (entry.progressVolumes || 0) + (m.volumes ? "/" + m.volumes : "");
      }
      kids.push(el("div", { class: "meta", text: prog }));
    }

    return el("div", { class: "card", onclick: function () { openDetail(m.id); } }, [cover, el("div", { class: "info" }, kids)]);
  }

  function renderGrid() {
    var grid = $("grid");
    var pager = $("pager");
    clear(grid);
    clear(pager);

    if (S.loading) {
      grid.appendChild(el("div", { class: "hint", text: "Loading..." }));
      return;
    }
    if (!S.results.length) {
      grid.appendChild(el("div", { class: "hint", text: "No novels found." }));
      return;
    }
    S.results.forEach(function (m) {
      grid.appendChild(card(m, S.myList ? S.myList[m.id] : null));
    });

    pager.appendChild(el("button", {
      class: "btn", text: "← Prev", disabled: S.page <= 1,
      onclick: function () { doSearch(S.page - 1); }
    }));
    pager.appendChild(el("span", { class: "sub", text: "Page " + S.page + " of " + S.lastPage + " • " + S.total + " results" }));
    pager.appendChild(el("button", {
      class: "btn", text: "Next →", disabled: S.page >= S.lastPage,
      onclick: function () { doSearch(S.page + 1); }
    }));
  }

  // ---------------------------------------------------------------- my list
  async function loadMyList() {
    if (!TOKEN) throw new Error(NO_TOKEN);

    if (!S.viewerId) {
      var v = await gql("query { Viewer { id name } }");
      S.viewerId = v.Viewer.id;
    }

    var map = {};
    var chunk = 1;
    while (true) {
      var d = await gql(LIST_QUERY, { userId: S.viewerId, chunk: chunk });
      var col = d.MediaListCollection;
      ((col && col.lists) || []).forEach(function (list) {
        (list.entries || []).forEach(function (e) {
          // novels live in the MANGA list with format NOVEL
          if (e.media && e.media.format === "NOVEL") map[e.media.id] = e;
        });
      });
      if (!col || !col.hasNextChunk) break;
      chunk++;
    }
    S.myList = map;
    S.listFailed = false;
  }

  async function refreshList() {
    showError("");
    try {
      await loadMyList();
    } catch (err) {
      S.listFailed = true;
      showError("Could not load your list: " + err.message);
    }
    renderList();
    renderGrid();
  }

  function renderList() {
    var bar = $("list-bar");
    var grid = $("list-grid");
    clear(bar);
    clear(grid);

    if (!TOKEN) {
      grid.appendChild(el("div", { class: "hint", text: NO_TOKEN }));
      return;
    }
    if (!S.myList) {
      if (S.listFailed) {
        bar.appendChild(el("button", { class: "btn", text: "Refresh", onclick: refreshList }));
        grid.appendChild(el("div", { class: "hint", text: "Could not load your list. Press Refresh to try again." }));
      } else {
        grid.appendChild(el("div", { class: "hint", text: "Loading your list..." }));
      }
      return;
    }

    var entries = Object.keys(S.myList).map(function (k) { return S.myList[k]; });
    var filters = [["ALL", "All"]].concat(LIST_STATUS).concat([["REPEATING", "Rereading"]]);
    filters.forEach(function (f) {
      var n = f[0] === "ALL" ? entries.length : entries.filter(function (e) { return e.status === f[0]; }).length;
      if (f[0] === "REPEATING" && n === 0) return;
      bar.appendChild(el("span", {
        class: "chip" + (S.listFilter === f[0] ? " on" : ""),
        text: f[1] + " (" + n + ")",
        onclick: function () { S.listFilter = f[0]; renderList(); }
      }));
    });
    bar.appendChild(el("button", { class: "btn", text: "Refresh", onclick: refreshList }));

    var shown = entries.filter(function (e) { return S.listFilter === "ALL" || e.status === S.listFilter; });
    shown.sort(function (a, b) { return titleOf(a.media).localeCompare(titleOf(b.media)); });

    if (!shown.length) {
      grid.appendChild(el("div", { class: "hint", text: "No novels here yet." }));
      return;
    }
    shown.forEach(function (e) { grid.appendChild(card(e.media, e)); });
  }

  // ----------------------------------------------------------------- detail
  function backFromDetail() {
    S.current = null;
    showView(S.tab);
  }

  async function openDetail(id) {
    showError("");
    showView("detail");
    var box = $("view-detail");
    clear(box);
    box.appendChild(el("div", { class: "hint", text: "Loading..." }));
    window.scrollTo(0, 0);
    try { box.scrollIntoView(); } catch (err) { /* ignore */ }
    try {
      var d = await gql(DETAIL_QUERY, { id: id });
      S.current = d.Media;
      renderDetail();
    } catch (err) {
      showError("Could not load novel: " + err.message);
      backFromDetail();
    }
  }

  async function save(fields) {
    var m = S.current;
    showError("");
    var vars = { mediaId: m.id };
    Object.keys(fields).forEach(function (k) { vars[k] = fields[k]; });
    try {
      var d = await gql(SAVE_MUTATION, vars);
      var e = d.SaveMediaListEntry;
      m.mediaListEntry = { id: e.id, status: e.status, progress: e.progress, progressVolumes: e.progressVolumes };
      if (S.myList) {
        S.myList[m.id] = { id: e.id, status: e.status, progress: e.progress, progressVolumes: e.progressVolumes, media: m };
      }
      renderDetail();
      renderGrid();
      renderList();
    } catch (err) {
      showError("Could not update your list: " + err.message);
    }
  }

  async function removeEntry() {
    var m = S.current;
    if (!m || !m.mediaListEntry) return;
    showError("");
    try {
      await gql(DELETE_MUTATION, { id: m.mediaListEntry.id });
      m.mediaListEntry = null;
      if (S.myList) delete S.myList[m.id];
      renderDetail();
      renderGrid();
      renderList();
    } catch (err) {
      showError("Could not remove the entry: " + err.message);
    }
  }

  function bump(field, delta, total, current) {
    var next = current + delta;
    if (next < 0) next = 0;
    if (total && next > total) next = total;
    if (next === current) return;
    var f = {};
    f[field] = next;
    if (!S.current.mediaListEntry) f.status = "CURRENT";
    save(f);
  }

  function stepper(label, field, total, current) {
    return el("div", { class: "stepper" }, [
      el("span", { class: "sub", text: label }),
      el("button", { class: "btn", text: "−", onclick: function () { bump(field, -1, total, current); } }),
      el("strong", { text: current + (total ? " / " + total : "") }),
      el("button", { class: "btn", text: "+", onclick: function () { bump(field, 1, total, current); } })
    ]);
  }

  // Ask the plugin (and so Seanime) to open the native anime / manga page.
  function openNative(type, id) {
    if (window.webview && typeof window.webview.send === "function") {
      window.webview.send("open-media", { type: type, id: id });
    } else {
      showError("Cannot reach Seanime from this page, use the AniList link instead.");
    }
  }

  function personRow(node, lines, role) {
    var img = node.image && node.image.medium;
    var info = el("div", {}, [el("div", { class: "pname", text: node.name.full })]);
    lines.forEach(function (l) { if (l) info.appendChild(el("div", { class: "psub", text: l })); });
    if (role) info.appendChild(el("div", { class: "prole", text: role }));
    return el("div", { class: "prow" }, [
      img ? el("img", { src: img, alt: node.name.full, loading: "lazy" }) : el("div", { class: "pph" }),
      info
    ]);
  }

  // Poster card for a relation or a recommendation: novels open here,
  // anime / manga open Seanime's own page.
  function mediaCard(n, tag) {
    var isNovel = n.type === "MANGA" && n.format === "NOVEL";
    var poster = el("div", { class: "cover" });
    var url = n.coverImage && (n.coverImage.large || n.coverImage.medium);
    if (url) poster.appendChild(el("img", { src: url, alt: titleOf(n), loading: "lazy" }));
    if (tag) poster.appendChild(el("span", { class: "reltag", text: tag }));

    var sub = [];
    if (n.format) sub.push(FORMAT_LABEL[n.format] || pretty(n.format));
    if (n.startDate && n.startDate.year) sub.push(String(n.startDate.year));

    var attrs = {
      class: "card",
      onclick: function () {
        if (isNovel) openDetail(n.id);
        else openNative(n.type === "ANIME" ? "ANIME" : "MANGA", n.id);
      }
    };
    if (!isNovel) attrs.title = "Opens the Seanime page";
    return el("div", attrs, [
      poster,
      el("div", { class: "info" }, [
        el("div", { class: "title", text: titleOf(n) }),
        el("div", { class: "meta", text: sub.join(" • ") })
      ])
    ]);
  }

  function relCard(e) { return mediaCard(e.node, pretty(e.relationType)); }

  function renderDetail() {
    var m = S.current;
    var box = $("view-detail");
    clear(box);
    if (!m) return;
    var entry = m.mediaListEntry;

    // ---- hero (banner behind the header, like Seanime's own entry pages)
    var hero = el("div", { class: "hero" });
    var bg = el("div", { class: "hero-bg" + (m.bannerImage ? "" : " blur") });
    var bgUrl = m.bannerImage || (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large));
    if (bgUrl) bg.style.backgroundImage = "url(" + bgUrl + ")";
    hero.appendChild(bg);
    hero.appendChild(el("div", { class: "hero-fade" }));

    var inner = el("div", { class: "hero-inner" });
    inner.appendChild(el("button", { class: "btn", text: "← Back", onclick: backFromDetail }));

    var head = el("div", { class: "d-head" });
    var coverUrl = m.coverImage && (m.coverImage.extraLarge || m.coverImage.large);
    if (coverUrl) head.appendChild(el("img", { class: "d-cover", src: coverUrl, alt: titleOf(m) }));

    var main = el("div", { class: "d-main" });
    main.appendChild(el("h1", { text: titleOf(m) }));
    if (m.title.english && m.title.english !== m.title.romaji) main.appendChild(el("div", { class: "subtitle", text: m.title.english }));
    if (m.title.native) main.appendChild(el("div", { class: "sub", text: m.title.native }));

    // progress / list status / start date
    var metaRow = el("div", { class: "metarow" });
    if (entry) {
      metaRow.appendChild(el("strong", { text: (entry.progress || 0) + (m.chapters ? "/" + m.chapters : "") }));
      metaRow.appendChild(el("span", { text: LIST_LABEL[entry.status] || entry.status }));
    } else if (TOKEN) {
      metaRow.appendChild(el("span", { class: "sub", text: "Not in your list" }));
    }
    if (m.startDate && m.startDate.year) {
      if (metaRow.children.length) metaRow.appendChild(el("span", { class: "sep" }));
      metaRow.appendChild(el("span", { class: "sub", text: fmtMonthYear(m.startDate) }));
    }
    if (metaRow.children.length) main.appendChild(metaRow);

    // score + genres
    var genreRow = el("div", { class: "genrerow" });
    if (m.averageScore) genreRow.appendChild(el("span", { class: "score", text: "♡ " + (m.averageScore / 10).toFixed(1) }));
    (m.genres || []).forEach(function (x) { genreRow.appendChild(el("span", { text: x })); });
    if (genreRow.children.length) main.appendChild(genreRow);

    // facts (nothing removed: status, dates, size, readers, source)
    var facts = [];
    if (m.status) facts.push(pretty(m.status));
    if (m.startDate && m.startDate.year) facts.push("Started " + fmtDate(m.startDate));
    if (m.endDate && m.endDate.year) facts.push("Ended " + fmtDate(m.endDate));
    if (m.chapters) facts.push(m.chapters + " chapters");
    if (m.volumes) facts.push(m.volumes + " volumes");
    if (m.averageScore) facts.push(m.averageScore + "% average");
    if (m.popularity) facts.push(m.popularity + " readers");
    if (m.source) facts.push("Source: " + pretty(m.source));
    var factsRow = el("div", { class: "facts" });
    facts.forEach(function (f) { factsRow.appendChild(el("span", { class: "fact", text: f })); });
    main.appendChild(factsRow);

    // description (clamped like Seanime, with a toggle)
    var desc = plainText(m.description);
    if (desc) {
      var d = el("div", { class: "desc" + (desc.length > 320 ? " clamp" : ""), text: desc });
      main.appendChild(d);
      if (desc.length > 320) {
        var tog = el("button", { class: "linklike", text: "Show more" });
        tog.addEventListener("click", function () {
          var clamped = d.classList.toggle("clamp");
          tog.textContent = clamped ? "Show more" : "Show less";
        });
        main.appendChild(tog);
      }
    }

    // AniList link
    var aniUrl = m.siteUrl || ("https://anilist.co/manga/" + m.id);
    var linkKids = [
      el("a", { class: "btn", href: aniUrl, target: "_blank", rel: "noopener noreferrer", text: "Open on AniList ↗" })
    ];
    if (S.orderAvailable) {
      linkKids.push(el("button", { class: "btn", text: "Read order", onclick: function () { openOrder(m); } }));
    }
    linkKids.push(el("span", { class: "sub", text: aniUrl }));
    main.appendChild(el("div", { class: "extlink" }, linkKids));

    // list controls
    var panel = el("div", { class: "panel" });
    panel.appendChild(el("strong", { text: "Your list" }));
    if (!TOKEN) {
      panel.appendChild(el("div", { class: "sub", text: NO_TOKEN }));
    } else {
      var cur = entry ? (LIST_LABEL[entry.status] || entry.status) : "Not in your list";
      panel.appendChild(el("div", { class: "sub", text: "Status: " + cur }));

      var row = el("div", { class: "chips" });
      LIST_STATUS.forEach(function (st) {
        row.appendChild(el("button", {
          class: "btn" + (entry && entry.status === st[0] ? " primary" : ""),
          text: st[1],
          onclick: function () { save({ status: st[0] }); }
        }));
      });
      panel.appendChild(row);

      panel.appendChild(stepper("Chapters", "progress", m.chapters, entry ? entry.progress || 0 : 0));
      panel.appendChild(stepper("Volumes", "progressVolumes", m.volumes, entry ? entry.progressVolumes || 0 : 0));

      if (entry) {
        panel.appendChild(el("div", {}, [el("button", { class: "btn danger", text: "Remove from list", onclick: removeEntry })]));
      }
    }
    main.appendChild(panel);

    head.appendChild(main);
    inner.appendChild(head);
    hero.appendChild(inner);
    box.appendChild(hero);

    // ---- sections
    var sec = el("div", { class: "section" });

    var chars = (m.characters && m.characters.edges) || [];
    if (chars.length) {
      sec.appendChild(el("h2", { text: "Characters" }));
      var cg = el("div", { class: "chars" });
      chars.forEach(function (e) {
        var age = e.node.age && /^[0-9]+$/.test(e.node.age) ? e.node.age + " years old" : (e.node.age || "");
        cg.appendChild(personRow(e.node, [age], e.role || ""));
      });
      sec.appendChild(cg);
    }

    var staff = (m.staff && m.staff.edges) || [];
    if (staff.length) {
      sec.appendChild(el("h2", { text: "Staff" }));
      var sg = el("div", { class: "chars" });
      staff.forEach(function (e) { sg.appendChild(personRow(e.node, [e.role || ""], "")); });
      sec.appendChild(sg);
    }

    // relations: novels open here, anime / manga open Seanime's own page
    var rels = ((m.relations && m.relations.edges) || []).filter(function (e) {
      return e.node && (e.node.type === "ANIME" || e.node.type === "MANGA");
    });
    if (rels.length) {
      sec.appendChild(el("h2", { text: "Relations" }));
      var rg = el("div", { class: "relgrid" });
      rels.forEach(function (e) { rg.appendChild(relCard(e)); });
      sec.appendChild(rg);
    }

    // recommendations, below the relations (like Seanime's own pages)
    var recs = ((m.recommendations && m.recommendations.nodes) || []).filter(function (x) {
      return x && x.mediaRecommendation && (x.mediaRecommendation.type === "ANIME" || x.mediaRecommendation.type === "MANGA");
    });
    if (recs.length) {
      sec.appendChild(el("h2", { text: "Recommendations" }));
      var rcg = el("div", { class: "relgrid" });
      recs.forEach(function (x) { rcg.appendChild(mediaCard(x.mediaRecommendation, "")); });
      sec.appendChild(rcg);
    }

    box.appendChild(sec);
  }

  // ------------------------------------------------------------------ start
  $("tab-search").addEventListener("click", function () {
    S.tab = "search";
    showView("search");
  });

  $("tab-list").addEventListener("click", function () {
    S.tab = "list";
    showView("list");
    renderList();
    if (TOKEN && !S.myList) refreshList();
  });

  buildFilters();
  if (TOKEN) S.tab = "list";   // "Novels" opens on My List (Search when there is no AniList token)
  showView(S.tab);
  renderGrid();
  renderList();

  if (!TOKEN) {
    $("notice").textContent = NO_TOKEN;
    $("notice").classList.remove("hidden");
  }

  loadTags();
  var listLoad = TOKEN
    ? loadMyList().catch(function (err) { S.listFailed = true; showError("Could not load your list: " + err.message); })
    : Promise.resolve();
  doSearch(1);
  listLoad.then(function () { renderGrid(); renderList(); });

  // ---- link with the plugin: Chronological Order availability, "open this novel" requests
  function openOrder(m) {
    if (window.webview && typeof window.webview.send === "function") {
      window.webview.send("open-order", { id: m.id });
    } else {
      showError("Cannot reach Seanime from this page.");
    }
  }

  function applyEnv(env) {
    if (!env) return;
    var avail = !!env.orderAvailable;
    if (avail !== S.orderAvailable) {
      S.orderAvailable = avail;
      if (S.current) renderDetail();
    }
    if (env.openNovelId && env.openSeq && env.openSeq !== S.handledSeq && env.openAt && Date.now() - env.openAt < 20000) {
      S.handledSeq = env.openSeq;
      openDetail(env.openNovelId);
      if (window.webview && typeof window.webview.send === "function") window.webview.send("opened");
    }
  }

  if (window.webview && typeof window.webview.on === "function") {
    window.webview.on("env", applyEnv);
    window.webview.send("ready");
  }
})();
</script>
</body>
</html>`;

    const webview = ctx.newWebview({
      slot: "screen",
      fullWidth: true,
      autoHeight: true,
      sidebar: {
        label: "Novels",
        icon: ICON,
      },
    });

    // Reads the AniList token and, when it cannot, says exactly why.
    function readToken() {
      if (
        typeof $database === "undefined" ||
        !$database ||
        !$database.anilist
      ) {
        return {
          token: "",
          reason:
            "$database is not available, so the 'database' permission is not active for the installed extension. Update the installed manifest (scopes: database + anilist-token), then reload the extension and accept the permissions.",
        };
      }
      try {
        const t = $database.anilist.getToken();
        const token = t ? String(t) : "";
        if (token) return { token: token, reason: "" };
        return {
          token: "",
          reason:
            "Seanime returned an empty token. Make sure you are logged in to AniList in Seanime, then reload the extension.",
        };
      } catch (e) {
        return {
          token: "",
          reason:
            "Reading the token failed (" +
            (e && e.message ? e.message : e) +
            "). The 'anilist-token' permission is probably missing: update the installed manifest and accept the permissions.",
        };
      }
    }

    // Safe to put inside a <script>: JSON string with "<" escaped.
    function jsString(s) {
      return JSON.stringify(String(s)).split("<").join("\\u003c");
    }

    // The page asks us to open an anime / manga in Seanime's own screens.
    webview.channel.on("open-media", (msg) => {
      try {
        const id = parseInt(msg && msg.id, 10);
        if (!id || id < 1) return;
        const path = msg.type === "ANIME" ? "/entry" : "/manga/entry";
        ctx.screen.navigateTo(path, { id: String(id) });
      } catch (e) {
        console.error(
          TAG,
          "could not open the Seanime page:",
          e && e.message ? e.message : e,
        );
      }
    });

    // ---------------------------------------------------------------- Chronological Order
    // The "Read order" button only exists when the Chronological Order plugin is alive.
    // env: what the page needs to know. openNovelId: "open this novel" request.
    const env = ctx.state({
      orderAvailable: false,
      openNovelId: null,
      openSeq: 0,
      openAt: 0,
      nonce: 0,
    });
    function patchEnv(patch) {
      env.set(Object.assign({}, env.get(), patch));
    }
    webview.channel.sync("env", env);

    let resume = null; // novel we sent to Chronological Order: reopen it when the user comes back

    webview.channel.on("ready", () => {
      const patch = { nonce: Date.now() };
      if (resume && Date.now() - resume.at < 600000) {
        patch.openNovelId = resume.id;
        patch.openSeq = env.get().openSeq + 1;
        patch.openAt = Date.now();
      }
      resume = null;
      patchEnv(patch);
      tick();
    });

    webview.channel.on("opened", () => {
      patchEnv({ openNovelId: null });
    });

    webview.channel.on("open-order", (msg) => {
      try {
        const id = parseInt(msg && msg.id, 10);
        if (!id || id < 1) return;
        resume = { id: id, at: Date.now() };
        ctx.screen.navigateTo("/webview", {
          id: PEER,
          mediaId: String(id),
          mediaType: "MANGA",
        });
      } catch (e) {
        console.error(
          TAG,
          "could not open Chronological Order:",
          e && e.message ? e.message : e,
        );
      }
    });

    // Chronological Order sends people here to open a novel: /webview?id=novel-viewer&novel=123
    ctx.screen.onNavigate((e) => {
      try {
        if (
          e.pathname === "/webview" &&
          e.searchParams &&
          e.searchParams.id === SELF &&
          e.searchParams.novel
        ) {
          const id = parseInt(e.searchParams.novel, 10);
          if (id) {
            resume = null;
            patchEnv({
              openNovelId: id,
              openSeq: env.get().openSeq + 1,
              openAt: Date.now(),
              nonce: Date.now(),
            });
          }
        }
      } catch (err) {
        console.error(
          TAG,
          "navigation handler failed:",
          err && err.message ? err.message : err,
        );
      }
    });

    // Presence: hidden element id "seanime-ext-<plugin id>" with a heartbeat timestamp,
    // refreshed every few seconds so a disabled or removed plugin is noticed.
    let creating = false;
    async function ensureBeacon() {
      const id = BEACON_PREFIX + SELF;
      let node = await ctx.dom.queryOne("#" + id);
      if (!node) {
        if (creating) return;
        creating = true;
        try {
          const body = await ctx.dom.queryOne("body");
          node = await ctx.dom.createElement("div");
          await node.setAttribute("id", id);
          await node.setAttribute("hidden", "");
          await node.setAttribute("style", "display:none");
          body.append(node);
        } finally {
          creating = false;
        }
      }
      await node.setAttribute("data-hb", String(Date.now()));
    }

    async function peerAlive() {
      const node = await ctx.dom.queryOne("#" + BEACON_PREFIX + PEER);
      if (!node) return false;
      const hb = parseInt(await node.getAttribute("data-hb"), 10);
      return !!hb && Date.now() - hb < BEACON_TTL;
    }

    let lastPeer = false;
    let ticking = false;
    async function tick() {
      if (ticking) return;
      ticking = true;
      try {
        try {
          await ensureBeacon();
        } catch (e) {
          console.warn(TAG, "beacon:", e && e.message ? e.message : e);
        }
        let alive = false;
        try {
          alive = await peerAlive();
        } catch (e) {
          alive = false;
        }
        if (alive !== lastPeer) {
          lastPeer = alive;
          patchEnv({ orderAvailable: alive });
          console.log(
            TAG,
            "Chronological Order",
            alive ? "detected" : "not detected",
          );
        }
      } finally {
        ticking = false;
      }
    }

    function loop() {
      ctx.setTimeout(loop, BEACON_EVERY);
      tick();
    }
    loop();
    ctx.setTimeout(tick, 2500);
    try {
      ctx.dom.onReady(() => tick());
    } catch (e) {
      /* optional */
    }

    let auth = readToken();
    if (!auth.token) console.warn(TAG, "no AniList token:", auth.reason);

    webview.setContent(() => {
      // Try again every time the page is opened (login / permissions may have changed).
      if (!auth.token) {
        auth = readToken();
        if (!auth.token) console.warn(TAG, "no AniList token:", auth.reason);
      }
      // A function replacer avoids "$" patterns in the replacement string.
      return PAGE_HTML.replace("__ANILIST_TOKEN__", () =>
        jsString(auth.token),
      ).replace("__TOKEN_REASON__", () => jsString(auth.reason));
    });

    console.log(TAG, "ready");
  });
}

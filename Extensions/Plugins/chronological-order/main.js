/// <reference path="./plugin.d.ts" />
/// <reference path="./app.d.ts" />
/// <reference path="./core.d.ts" />

/**
 * Chronological Order - Seanime plugin (v2)
 *
 * Adds two buttons to anime and manga pages:
 *   - Chronological order: a zoomable / pannable map of everything related to a series
 *     (sequels, prequels, side stories, spin-offs, adaptations...), light novels included.
 *   - Next: jumps straight to the next entry of the series you have not completed yet,
 *     and when there is none left, to the novel / manga the series is based on.
 *
 * Works alone, and works together with the "Novel Viewer" plugin:
 *   - novels always appear in the map; clicking one asks Novel Viewer to open it
 *   - the "Open novels in" setting (Filters menu) switches that to the AniList website,
 *     for people who do not have Novel Viewer
 *   - Novel Viewer always shows "Chronological Order" and "Next" buttons that use this plugin
 *
 * Manifest "plugin" block:
 *   "permissions": {
 *     "scopes": ["storage", "database", "anilist-token"],
 *     "allow": { "networkAccess": { "allowedDomains": ["graphql.anilist.co"], "reasoning": "..." } }
 *   }
 *
 * NOTE: the UI context cannot see globals declared outside init(), so every constant
 * lives inside the $ui.register callback.
 * NOTE: PAGE_HTML must not contain backticks, "${" or backslashes.
 */
function init() {
  $ui.register((ctx) => {
    const TAG = "[chronological-order]";
    const SELF = "chronological-order";
    const NOVEL_VIEWER = "novel-viewer";
    const ANILIST = "https://graphql.anilist.co";

    const ICON_ORDER_B64 =
      "PHN2ZyB3aWR0aD0iNDgiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCA0OCA0OCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNOCAxMmgxMk04IDI0aDMwTTggMzZoMjAiIHN0cm9rZT0iI2NhY2FjYSIgc3Ryb2tlLXdpZHRoPSI0IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48Y2lyY2xlIGN4PSIzMiIgY3k9IjEyIiByPSI0LjUiIGZpbGw9IiNjYWNhY2EiLz48Y2lyY2xlIGN4PSI0MiIgY3k9IjI0IiByPSIwLjEiIGZpbGw9IiNjYWNhY2EiLz48Y2lyY2xlIGN4PSI0MCIgY3k9IjM2IiByPSI0LjUiIGZpbGw9IiNjYWNhY2EiLz48L3N2Zz4=";
    const ICON_NEXT_B64 =
      "PHN2ZyB3aWR0aD0iNDgiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCA0OCA0OCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNOCAyNGgyOE0yNiAxMmwxMiAxMi0xMiAxMiIgc3Ryb2tlPSIjY2FjYWNhIiBzdHJva2Utd2lkdGg9IjQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg==";

    const PAGE_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
:root{color-scheme:dark;--bg:#09090b;--panel:#0f0f13;--panel2:#15151b;--panel3:#1d1d26;--text:#ececf2;--muted:#8e8e9d;--faint:#5f5f6d;--line:rgba(255,255,255,.07);--line2:rgba(255,255,255,.14);--brand:#7c6cf2;--brand2:#6152df;--brand-soft:rgba(124,108,242,.16);--brand-ring:rgba(124,108,242,.5);--green:#3ecf8e;--red:#f0616d;--amber:#f5b942;--blue:#5aa9ff;--border:var(--line);--accent:var(--brand);--accent2:var(--brand2);--r:8px;--r2:12px;--ease:.14s ease}
*{box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#2a2a35 transparent}
html,body{margin:0;padding:0}
body{background:var(--bg);color:var(--text);font:13px/1.45 Inter,-apple-system,system-ui,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
::selection{background:var(--brand-ring)}
::-webkit-scrollbar{width:9px;height:9px}
::-webkit-scrollbar-thumb{background:#262631;border-radius:8px;border:2px solid var(--bg)}
::-webkit-scrollbar-track{background:transparent}
button,input,select,textarea{font:inherit;color:inherit}
.hidden{display:none!important}
a{color:var(--brand)}
.sub{color:var(--muted)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:var(--r);border:1px solid var(--line);background:rgba(255,255,255,.045);color:var(--text);font-weight:500;font-size:13px;line-height:1;white-space:nowrap;cursor:pointer;text-decoration:none;transition:background var(--ease),border-color var(--ease),box-shadow var(--ease),transform .06s}
.btn:hover{background:rgba(255,255,255,.085);border-color:var(--line2)}
.btn:active{transform:translateY(1px)}
.btn:focus-visible{outline:none;box-shadow:0 0 0 2px var(--brand-ring)}
.btn svg{width:15px;height:15px;flex:none;display:block}
a.btn{color:var(--text)}
.btn.primary{background:var(--brand2);border-color:transparent;color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.14)}
.btn.primary:hover{background:var(--brand)}
.btn.on{background:var(--brand-soft);border-color:rgba(124,108,242,.5);color:#fff}
.btn.ghost{background:transparent;border-color:transparent;color:var(--muted)}
.btn.ghost:hover{background:rgba(255,255,255,.06);color:var(--text)}
.btn.ghost.on{background:var(--brand-soft);color:#fff}
.btn.danger{color:#ff9aa2;background:rgba(240,97,109,.08);border-color:rgba(240,97,109,.22)}
.btn.danger:hover{background:rgba(240,97,109,.17)}
.btn.sm{height:26px;padding:0 9px;font-size:12px;border-radius:7px}
.btn[disabled],.btn:disabled{opacity:.45;cursor:default;pointer-events:none}
.ico-btn{gap:7px}
input[type=text],input[type=search],input[type=number],input[type=date],select,textarea{width:100%;height:32px;padding:0 10px;background:var(--panel2);border:1px solid var(--line);border-radius:var(--r);outline:none;transition:border-color var(--ease),box-shadow var(--ease)}
input::placeholder,textarea::placeholder{color:var(--faint)}
textarea{height:auto;padding:8px 10px;resize:vertical}
select{appearance:none;-webkit-appearance:none;padding-right:26px;cursor:pointer;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%238e8e9d' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>");background-repeat:no-repeat;background-position:right 10px center}
select option{background:#15151b;color:var(--text)}
input:focus,select:focus,textarea:focus{border-color:var(--brand);box-shadow:0 0 0 3px var(--brand-soft)}
input[type=checkbox]{accent-color:var(--brand2);width:15px;height:15px;margin:0}
input[type=date]{color-scheme:dark}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;border-radius:999px;background:transparent;border:1px solid var(--line);color:var(--muted);font-size:12px;font-weight:500;cursor:pointer;user-select:none;transition:background var(--ease),border-color var(--ease),color var(--ease)}
.chip:hover{color:var(--text);border-color:var(--line2);background:rgba(255,255,255,.04)}
.chip.on{background:var(--brand-soft);border-color:rgba(124,108,242,.55);color:#fff}
.notice{display:flex;align-items:flex-start;gap:12px;justify-content:space-between;padding:9px 12px;border-radius:var(--r);background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--brand);color:var(--muted)}
.overlay{position:fixed;inset:0;z-index:60;display:flex;align-items:flex-start;justify-content:center;padding:56px 16px 32px;overflow-y:auto;overscroll-behavior:contain;background:rgba(4,4,6,.72);backdrop-filter:blur(5px)}
.modal{width:100%;max-width:520px;background:var(--panel);border:1px solid var(--line2);border-radius:14px;padding:16px;box-shadow:0 24px 70px rgba(0,0,0,.65)}
.modal h3{margin:0 0 12px;font-size:15px;font-weight:600}
.spin{width:24px;height:24px;border-radius:50%;border:3px solid var(--panel3);border-top-color:var(--brand);margin:0 auto 12px;animation:sp .8s linear infinite}
@keyframes sp{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation:none}*{transition:none!important}}
.brand-mark{display:inline-flex;align-items:center;gap:9px;font-weight:700;letter-spacing:-.01em}
.brand-mark::before{content:"";width:9px;height:9px;border-radius:3px;background:linear-gradient(135deg,var(--brand),#a78bfa);box-shadow:0 0 12px rgba(124,108,242,.7)}
.wrap{padding:14px 20px 32px}
.bar{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:12px}
.kicker{color:var(--brand);font-size:10.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
h1{margin:1px 0 0;font-size:22px;line-height:1.15;letter-spacing:-.02em;font-weight:800}
.tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap;position:relative}
.tools .btn{height:30px;padding:0 10px}
.btn.on{background:var(--brand-soft);border-color:rgba(124,108,242,.5)}
.zl{min-width:44px;text-align:center;color:var(--muted);font-variant-numeric:tabular-nums;font-size:12px}
.searchbox{position:relative}
.searchbox input{width:230px;height:30px}
.dropdown{position:absolute;right:0;top:36px;width:340px;max-height:420px;overflow:auto;background:var(--panel);border:1px solid var(--line2);border-radius:var(--r2);box-shadow:0 18px 48px rgba(0,0,0,.65);z-index:30;padding:4px}
.sres{display:flex;gap:10px;align-items:center;padding:7px 8px;cursor:pointer;border-radius:8px}
.sres:hover{background:rgba(255,255,255,.06)}
.sres img{width:32px;height:46px;object-fit:cover;border-radius:5px;background:var(--panel2);flex-shrink:0}
.sres .t{font-weight:600;line-height:1.25}
.sres .m{color:var(--muted);font-size:11.5px}
.sempty{padding:12px;color:var(--muted)}
.popover{position:absolute;right:0;top:36px;width:320px;background:var(--panel);border:1px solid var(--line2);border-radius:var(--r2);box-shadow:0 18px 48px rgba(0,0,0,.65);z-index:30;padding:14px;display:flex;flex-direction:column;gap:12px}
.popover h4{margin:0 0 6px;font-size:10.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--faint);font-weight:700}
.checks{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px}
.check{display:flex;gap:8px;align-items:center;cursor:pointer;font-size:12.5px;color:var(--muted)}
.check:hover{color:var(--text)}
.popover select{width:100%}
.notice{margin:0 0 12px;word-break:break-all}
.viewport{position:relative;overflow:hidden;border:1px solid var(--line);border-radius:var(--r2);background-color:#0a0a0d;background-image:radial-gradient(#1d1d25 1px,transparent 1px);background-size:22px 22px;cursor:grab;touch-action:none;user-select:none;box-shadow:inset 0 0 80px rgba(0,0,0,.5)}
.viewport.dragging{cursor:grabbing}
.stage{position:absolute;left:0;top:0;transform-origin:0 0}
.stage svg{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
.msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--muted);text-align:center;padding:30px;pointer-events:none}
.gnode{position:absolute;width:230px;height:96px;display:flex;gap:11px;align-items:center;padding:9px;background:var(--panel2);border:2px solid var(--line2);border-radius:12px;cursor:pointer;overflow:hidden;box-shadow:0 6px 18px rgba(0,0,0,.4);transition:opacity .15s,background .15s,box-shadow .15s}
.gnode:hover{background:var(--panel3);box-shadow:0 8px 24px rgba(0,0,0,.55)}
.gnode.current{box-shadow:0 0 0 3px var(--brand),0 0 26px rgba(124,108,242,.35)}
.gnode.done{opacity:.55}
.gnode.dim{opacity:.22}
.gnode img,.gph{width:50px;height:76px;object-fit:cover;border-radius:6px;flex-shrink:0;background:var(--bg);display:block}
.gtxt{min-width:0;flex:1}
.gtitle{font-weight:600;font-size:13px;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.gmeta{color:var(--muted);font-size:11.5px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gmeta.list{color:#b9aefc}
.fb{display:inline-block;padding:0 6px;border-radius:5px;font-size:10px;font-weight:800;letter-spacing:.03em;color:#0b0b0e;margin-right:5px;vertical-align:1px}
.fb.ANIME{background:var(--blue)}
.fb.MANGA{background:var(--amber)}
.fb.NOVEL{background:var(--green)}
.edge{fill:none;stroke:#454553;stroke-width:2;stroke-dasharray:6 4;transition:opacity .15s}
.edge.alt{stroke:#32323d;stroke-width:1.5;stroke-dasharray:2 5}
.edge.hl{stroke:var(--brand);stroke-dasharray:none;stroke-width:2.5}
.edge.dim{opacity:.12}
.lbl rect{fill:#131318;stroke:#2a2a35}
.lbl text{fill:#a9a9b8;font-size:11px;text-anchor:middle;dominant-baseline:central}
.lbl.alt text{fill:#6f6f7e;font-size:10px}
.lbl.hl rect{stroke:var(--brand)}
.lbl.hl text{fill:#fff}
.lbl.dim{opacity:.15}
.ctx{position:fixed;z-index:50;min-width:210px;background:var(--panel);border:1px solid var(--line2);border-radius:10px;box-shadow:0 18px 48px rgba(0,0,0,.65);padding:4px}
.ctx div{padding:7px 11px;border-radius:7px;cursor:pointer}
.ctx div:hover{background:rgba(255,255,255,.07)}
.legend{display:flex;flex-wrap:wrap;gap:14px;margin-top:10px;color:var(--muted);font-size:12px;align-items:center}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.hint{margin-top:8px;color:var(--faint);font-size:12px}
</style>
</head>
<body>
<div class="wrap">
  <div class="bar">
    <div>
      <div class="kicker">Chronological order</div>
      <h1 id="title">Chronological order</h1>
      <div id="subtitle" class="sub"></div>
    </div>
    <div class="tools">
      <div class="searchbox">
        <input id="sq" type="text" placeholder="Search a series..." autocomplete="off">
        <div id="sres" class="dropdown hidden"></div>
      </div>
      <button id="fbtn" class="btn" title="Filter the map">Filters ▾</button>
      <button id="zout" class="btn" title="Zoom out">−</button>
      <span id="zlabel" class="zl">100%</span>
      <button id="zin" class="btn" title="Zoom in">+</button>
      <button id="fit" class="btn" title="Fit everything on screen">Fit</button>
      <button id="center" class="btn" title="Center on this series">Center</button>
      <button id="refresh" class="btn" title="Load this series again">Refresh</button>
      <div id="fpop" class="popover hidden"></div>
    </div>
  </div>
  <div id="notice" class="notice hidden"></div>
  <div id="viewport" class="viewport">
    <div id="stage" class="stage"></div>
    <div id="msg" class="msg">Search a series above, or open one from its anime or manga page.</div>
  </div>
  <div id="legend" class="legend"></div>
  <div class="hint">Drag to move • scroll to zoom • click an entry to open it • right-click for more • Ctrl+click opens AniList. Arrows go from earlier or source entries to later ones.</div>
</div>
<div id="ctx" class="ctx hidden"></div>

<script>
(function () {
  "use strict";

  var ANILIST = "https://graphql.anilist.co";
  var TOKEN = __ANILIST_TOKEN__;
  var TOKEN_REASON = __TOKEN_REASON__;

  var RELATIONS = ["SEQUEL", "PREQUEL", "SPIN_OFF", "PARENT", "SIDE_STORY", "ALTERNATIVE", "SUMMARY", "ADAPTATION", "SOURCE"];
  var MAX_NODES = 60;
  var QUERY = "query ($ids: [Int]) { Page(page: 1, perPage: 50) { media(id_in: $ids) { id type format status episodes chapters volumes title { romaji english } coverImage { medium } startDate { year } mediaListEntry { status progress progressVolumes } relations { edges { relationType(version: 2) node { id type format } } } } } }";
  var SEARCH_QUERY = "query ($q: String) { Page(page: 1, perPage: 8) { media(search: $q, sort: POPULARITY_DESC) { id type format status title { romaji english } coverImage { medium } startDate { year } } } }";
  var STATUS_COLOR = { FINISHED: "#4a89dc", RELEASING: "#a0d468", NOT_YET_RELEASED: "#ffce54", CANCELLED: "#ed5565", HIATUS: "#ac92ec" };
  var FORMAT_LABEL = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music", MANGA: "Manga", NOVEL: "Novel", ONE_SHOT: "One shot" };
  var LIST_ANIME = { CURRENT: "Watching", PLANNING: "Planning", COMPLETED: "Completed", PAUSED: "Paused", DROPPED: "Dropped", REPEATING: "Rewatching" };
  var LIST_MANGA = { CURRENT: "Reading", PLANNING: "Planning", COMPLETED: "Completed", PAUSED: "Paused", DROPPED: "Dropped", REPEATING: "Rereading" };

  var NODE_W = 230, NODE_H = 96, GAP_X = 150, GAP_Y = 24, PAD = 40;

  var S = {
    rootId: null, cache: {}, loadingFor: null, lay: null, graph: null, nodeEls: {},
    novelMode: "viewer",
    filters: { anime: true, manga: true, novel: true, special: true, side: true, spin: true, alt: true, summary: true },
    hiddenCount: 0
  };
  var view = { k: 1, tx: 0, ty: 0 };
  var moved = false;

  function $(id) { return document.getElementById(id); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function r1(n) { return Math.round(n * 10) / 10; }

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
    (kids || []).forEach(function (c) { if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return node;
  }
  function svgEl(tag, attrs) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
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
  function send(name, payload) {
    if (window.webview && typeof window.webview.send === "function") window.webview.send(name, payload);
  }
  function setMsg(text) {
    var m = $("msg");
    m.textContent = text || "";
    m.classList.toggle("hidden", !text);
  }
  function showNotice(text) {
    var n = $("notice");
    n.textContent = text || "";
    n.classList.toggle("hidden", !text);
  }
  function isNovelNode(md) { return md.type === "MANGA" && md.format === "NOVEL"; }
  function mediumOf(md) { return md.type === "ANIME" ? "ANIME" : (md.format === "NOVEL" ? "NOVEL" : "MANGA"); }
  function aniUrl(md) { return "https://anilist.co/" + (md.type === "ANIME" ? "anime" : "manga") + "/" + md.id; }

  // ------------------------------------------------------------------- AniList
  async function gql(query, variables) {
    var headers = { "Content-Type": "application/json", "Accept": "application/json" };
    if (TOKEN) headers["Authorization"] = "Bearer " + TOKEN;
    var res = await fetch(ANILIST, { method: "POST", headers: headers, body: JSON.stringify({ query: query, variables: variables || {} }) });
    var json;
    try { json = await res.json(); } catch (err) { throw new Error("AniList returned HTTP " + res.status); }
    if (json.errors && json.errors.length) {
      if (res.status === 429) throw new Error("AniList rate limit reached, wait a minute and retry.");
      throw new Error(json.errors[0].message);
    }
    return json.data;
  }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  // Walks the relations of the starting entry, then of everything it leads to.
  async function crawl(startId, onProgress) {
    var nodes = {}, edges = [], keys = {}, seen = {}, seenCount = 1, queue = [startId], requests = 0;
    seen[startId] = true;

    function addEdge(a, b, rt) {
      var from = a, to = b, label = rt;
      if (rt === "PARENT") return;                                   // the child already has the forward edge
      if (rt === "PREQUEL") { from = b; to = a; label = "SEQUEL"; }  // always point forward
      else if (rt === "SOURCE") { from = b; to = a; label = "ADAPTATION"; }
      var key = label === "ALTERNATIVE" ? Math.min(from, to) + "-" + Math.max(from, to) + "-" + label : from + "-" + to + "-" + label;
      if (keys[key]) return;
      keys[key] = true;
      edges.push({ from: from, to: to, label: label });
    }

    while (queue.length && requests < 20) {
      var batch = queue.splice(0, 40);
      var d = await gql(QUERY, { ids: batch });
      requests++;
      (d.Page.media || []).forEach(function (md) {
        nodes[md.id] = md;
        ((md.relations && md.relations.edges) || []).forEach(function (re) {
          var n = re.node;
          if (!n || (n.type !== "ANIME" && n.type !== "MANGA")) return;
          if (RELATIONS.indexOf(re.relationType) === -1) return;
          if (!seen[n.id] && seenCount >= MAX_NODES) return;         // size cap, closest entries win
          addEdge(md.id, n.id, re.relationType);
          if (!seen[n.id]) { seen[n.id] = true; seenCount++; queue.push(n.id); }
        });
      });
      if (onProgress) onProgress(Object.keys(nodes).length);
      if (queue.length) await sleep(350);                            // gentle with AniList's rate limit
    }
    var good = edges.filter(function (e) { return nodes[e.from] && nodes[e.to]; });
    return { nodes: nodes, edges: good, capped: seenCount >= MAX_NODES };
  }

  // ------------------------------------------------------------ map filters
  // Hides formats and relation types, always keeps the centre entry, and drops whatever
  // is no longer connected to it.
  function filteredGraph(g) {
    var f = S.filters;
    var special = { SPECIAL: true, OVA: true, MUSIC: true };
    var visible = {};
    Object.keys(g.nodes).forEach(function (id) {
      var md = g.nodes[id];
      var ok;
      if (Number(id) === S.rootId) ok = true;
      else {
        var medium = mediumOf(md);
        ok = (medium === "ANIME" ? f.anime : (medium === "NOVEL" ? f.novel : f.manga)) && !(special[md.format] && !f.special);
      }
      if (ok) visible[id] = true;
    });
    var hideLabel = { SIDE_STORY: !f.side, SPIN_OFF: !f.spin, ALTERNATIVE: !f.alt, SUMMARY: !f.summary };
    var edges = g.edges.filter(function (e) { return visible[e.from] && visible[e.to] && !hideLabel[e.label]; });

    // keep only what is still connected to the centre entry
    var adj = {};
    edges.forEach(function (e) {
      (adj[e.from] = adj[e.from] || []).push(e.to);
      (adj[e.to] = adj[e.to] || []).push(e.from);
    });
    var keep = {}, queue = [];
    if (visible[S.rootId]) { keep[S.rootId] = true; queue.push(S.rootId); }
    for (var i = 0; i < queue.length; i++) {
      (adj[queue[i]] || []).forEach(function (n) { if (!keep[n]) { keep[n] = true; queue.push(n); } });
    }
    var nodes = {};
    Object.keys(keep).forEach(function (id) { nodes[id] = g.nodes[id]; });
    edges = edges.filter(function (e) { return keep[e.from] && keep[e.to]; });
    return { nodes: nodes, edges: edges, capped: g.capped, hidden: Object.keys(g.nodes).length - Object.keys(nodes).length };
  }

  // -------------------------------------------------------------------- layout
  // Layered layout (left to right): longest-path ranks, dummy nodes for long edges,
  // crossing reduction by barycenter sweeps, and optimal vertical placement.
  function basisPath(pts) {
    var d = "", samples = [], cx = 0, cy = 0, x0 = 0, y0 = 0, x1 = 0, y1 = 0, st = 0;
    function line(x, y) { d += "L" + r1(x) + " " + r1(y); samples.push({ x: x, y: y }); cx = x; cy = y; }
    function cubic(x, y) {
      var c1x = (2 * x0 + x1) / 3, c1y = (2 * y0 + y1) / 3, c2x = (x0 + 2 * x1) / 3, c2y = (y0 + 2 * y1) / 3;
      var ex = (x0 + 4 * x1 + x) / 6, ey = (y0 + 4 * y1 + y) / 6;
      for (var t = 0.1; t <= 1.0001; t += 0.1) {
        var u = 1 - t;
        samples.push({
          x: u * u * u * cx + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * ex,
          y: u * u * u * cy + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ey
        });
      }
      d += "C" + r1(c1x) + " " + r1(c1y) + " " + r1(c2x) + " " + r1(c2y) + " " + r1(ex) + " " + r1(ey);
      cx = ex; cy = ey;
    }
    for (var i = 0; i < pts.length; i++) {
      var x = pts[i].x, y = pts[i].y;
      if (st === 0) { st = 1; d += "M" + r1(x) + " " + r1(y); cx = x; cy = y; samples.push({ x: x, y: y }); }
      else if (st === 1) { st = 2; }
      else {
        if (st === 2) { st = 3; line((5 * x0 + x1) / 6, (5 * y0 + y1) / 6); }
        cubic(x, y);
      }
      x0 = x1; x1 = x; y0 = y1; y1 = y;
    }
    if (st === 3) cubic(x1, y1);
    if (st >= 2) line(x1, y1);
    return { d: d, samples: samples };
  }

  function layout(g, rootId) {
    var ids = Object.keys(g.nodes).map(Number);
    var altEdges = [], mainEdges = [];
    g.edges.forEach(function (e) { (e.label === "ALTERNATIVE" ? altEdges : mainEdges).push(e); });

    // 1. break cycles (rare, bad data) so ranking always terminates
    var adj = {};
    mainEdges.forEach(function (e) { (adj[e.from] = adj[e.from] || []).push(e); });
    var state = {}, dag = [], backEdges = [];
    function dfs(u) {
      state[u] = 1;
      (adj[u] || []).forEach(function (e) {
        if (state[e.to] === 1) { backEdges.push(e); return; }
        dag.push(e);
        if (!state[e.to]) dfs(e.to);
      });
      state[u] = 2;
    }
    [rootId].concat(ids).forEach(function (id) { if (g.nodes[id] && !state[id]) dfs(id); });

    // 2. ranks (columns)
    var rank = {}, indeg = {}, succ = {}, pred = {};
    ids.forEach(function (id) { rank[id] = 0; indeg[id] = 0; succ[id] = []; pred[id] = []; });
    dag.forEach(function (e) { indeg[e.to]++; succ[e.from].push(e.to); pred[e.to].push(e.from); });
    var queue = ids.filter(function (id) { return indeg[id] === 0; });
    for (var qi = 0; qi < queue.length; qi++) {
      var u = queue[qi];
      succ[u].forEach(function (v) {
        if (rank[v] < rank[u] + 1) rank[v] = rank[u] + 1;
        if (--indeg[v] === 0) queue.push(v);
      });
    }
    ids.forEach(function (id) {                       // sources sit right before their first successor
      if (!pred[id].length && succ[id].length) {
        var m = Infinity;
        succ[id].forEach(function (v) { if (rank[v] < m) m = rank[v]; });
        rank[id] = m - 1;
      }
    });
    var hasDag = {};
    dag.forEach(function (e) { hasDag[e.from] = true; hasDag[e.to] = true; });
    altEdges.forEach(function (e) {                   // alternative versions sit next to their partner
      if (!hasDag[e.to] && hasDag[e.from]) rank[e.to] = rank[e.from];
      else if (!hasDag[e.from] && hasDag[e.to]) rank[e.from] = rank[e.to];
    });

    // 3. nodes, dummy nodes for edges that span several columns
    var nodes = {}, links = [], chains = [], arcs = [], dn = 0;
    ids.forEach(function (id) { nodes[id] = { key: String(id), id: id, real: true, h: NODE_H, rank: rank[id], y: 0 }; });
    function addChain(e, alt) {
      var keys = [String(e.from)];
      for (var r = rank[e.from] + 1; r < rank[e.to]; r++) {
        var k = "d" + (dn++);
        nodes[k] = { key: k, real: false, h: 14, rank: r, y: 0 };
        keys.push(k);
      }
      keys.push(String(e.to));
      for (var i = 0; i + 1 < keys.length; i++) links.push({ a: keys[i], b: keys[i + 1] });
      chains.push({ e: e, keys: keys, alt: alt, outOff: 0, inOff: 0 });
    }
    dag.forEach(function (e) {
      if (rank[e.to] <= rank[e.from]) arcs.push(e); else addChain(e, false);
    });
    backEdges.forEach(function (e) { arcs.push(e); });
    altEdges.forEach(function (e) {
      // alternative links follow the same routes as the others, just drawn quietly
      if (rank[e.from] === rank[e.to]) arcs.push(e);
      else if (rank[e.from] < rank[e.to]) addChain(e, true);
      else addChain({ from: e.to, to: e.from, label: e.label }, true);
    });

    // compress ranks into consecutive columns
    var used = {};
    Object.keys(nodes).forEach(function (k) { used[nodes[k].rank] = true; });
    var rankList = Object.keys(used).map(Number).sort(function (a, b) { return a - b; });
    var colOf = {};
    rankList.forEach(function (r, i) { colOf[r] = i; });
    var cols = rankList.map(function () { return []; });
    Object.keys(nodes).forEach(function (k) { var n = nodes[k]; n.ci = colOf[n.rank]; cols[n.ci].push(n); });

    var up = {}, down = {};
    links.forEach(function (l) {
      (down[l.a] = down[l.a] || []).push(l.b);
      (up[l.b] = up[l.b] || []).push(l.a);
    });

    // 4. order inside columns
    var pos = {};
    function reindex(col) { col.forEach(function (n, i) { pos[n.key] = i; }); }
    function yearOf(n) {
      if (!n.real) return 5000;
      var d = g.nodes[n.id].startDate;
      return d && d.year ? d.year : 9999;
    }
    function bary(keys) {
      if (!keys || !keys.length) return null;
      var s = 0;
      keys.forEach(function (k) { s += pos[k]; });
      return s / keys.length;
    }
    function sortCol(col, nb) {
      var cur = {};
      col.forEach(function (n, i) { cur[n.key] = i; });
      var keyed = col.map(function (n) { var b = bary(nb[n.key]); return { n: n, k: b === null ? cur[n.key] : b, i: cur[n.key] }; });
      keyed.sort(function (a, b) { return a.k - b.k || a.i - b.i; });
      keyed.forEach(function (x, i) { col[i] = x.n; });
      reindex(col);
    }
    cols.forEach(function (col, ci) {
      if (ci === 0) {
        col.sort(function (a, b) { return yearOf(a) - yearOf(b) || (a.id || 0) - (b.id || 0); });
      } else {
        var keyed = col.map(function (n, i) {
          var b = bary(up[n.key]);
          return { n: n, k: b === null ? 1000000 + yearOf(n) : b, i: i };
        });
        keyed.sort(function (a, b) { return a.k - b.k || a.i - b.i; });
        keyed.forEach(function (x, i) { col[i] = x.n; });
      }
      reindex(col);
    });
    function crossings() {
      var total = 0;
      for (var c = 0; c + 1 < cols.length; c++) {
        var ls = links.filter(function (l) { return nodes[l.a].ci === c; });
        for (var i = 0; i < ls.length; i++) {
          for (var j = i + 1; j < ls.length; j++) {
            if ((pos[ls[i].a] - pos[ls[j].a]) * (pos[ls[i].b] - pos[ls[j].b]) < 0) total++;
          }
        }
      }
      return total;
    }
    function snapshot() { return cols.map(function (col) { return col.map(function (n) { return n.key; }); }); }
    function restore(snap) {
      snap.forEach(function (keys, c) { cols[c] = keys.map(function (k) { return nodes[k]; }); reindex(cols[c]); });
    }
    var best = snapshot(), bestC = crossings();
    for (var it = 0; it < 14 && bestC > 0; it++) {
      for (var c1 = 1; c1 < cols.length; c1++) sortCol(cols[c1], up);
      for (var c2 = cols.length - 2; c2 >= 0; c2--) sortCol(cols[c2], down);
      var cr = crossings();
      if (cr < bestC) { bestC = cr; best = snapshot(); }
    }
    restore(best);
    arcs.forEach(function (e) {                       // same-column partners right next to each other
      var a = nodes[e.from], b = nodes[e.to];
      if (!a || !b || a.ci !== b.ci) return;
      var col = cols[a.ci];
      col.splice(col.indexOf(b), 1);
      col.splice(col.indexOf(a) + 1, 0, b);
      reindex(col);
    });

    // 5. vertical positions: minimise distance to linked neighbours, never overlap
    function sep(a, b) { return (a.h + b.h) / 2 + (a.real && b.real ? GAP_Y : 10); }
    function place(col, targets) {
      var n = col.length;
      if (!n) return;
      var cum = [0], i;
      for (i = 1; i < n; i++) cum[i] = cum[i - 1] + sep(col[i - 1], col[i]);
      var blocks = [];
      for (i = 0; i < n; i++) {
        blocks.push({ sum: targets[i] - cum[i], count: 1 });
        while (blocks.length > 1) {
          var b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
          if (a.sum / a.count > b.sum / b.count) { a.sum += b.sum; a.count += b.count; blocks.pop(); } else break;
        }
      }
      var idx = 0;
      blocks.forEach(function (bl) {
        var z = bl.sum / bl.count;
        for (var k = 0; k < bl.count; k++) { col[idx].y = z + cum[idx]; idx++; }
      });
    }
    function pull(col, lists) {
      place(col, col.map(function (n) {
        var ys = [];
        lists.forEach(function (nb) { (nb[n.key] || []).forEach(function (k) { ys.push(nodes[k].y); }); });
        if (!ys.length) return n.y;
        var s = 0;
        ys.forEach(function (y) { s += y; });
        return s / ys.length;
      }));
    }
    cols.forEach(function (col) {
      var y = 0;
      col.forEach(function (n, i) { if (i) y += sep(col[i - 1], n); n.y = y; });
      var shift = y / 2;
      col.forEach(function (n) { n.y -= shift; });
    });
    for (var p = 0; p < 12; p++) {
      for (var c3 = 1; c3 < cols.length; c3++) pull(cols[c3], [up]);
      for (var c4 = cols.length - 2; c4 >= 0; c4--) pull(cols[c4], [down]);
    }
    for (var c5 = 0; c5 < cols.length; c5++) pull(cols[c5], [up, down]);

    var minTop = Infinity, maxBottom = -Infinity;
    Object.keys(nodes).forEach(function (k) {
      var n = nodes[k];
      if (n.y - n.h / 2 < minTop) minTop = n.y - n.h / 2;
      if (n.y + n.h / 2 > maxBottom) maxBottom = n.y + n.h / 2;
    });
    var dy = PAD - minTop;
    Object.keys(nodes).forEach(function (k) {
      var n = nodes[k];
      n.y += dy;
      n.left = PAD + n.ci * (NODE_W + GAP_X);
    });
    var width = PAD * 2 + cols.length * NODE_W + (cols.length - 1) * GAP_X + 70;
    var height = maxBottom + dy + PAD;

    // 6. edge ports: lines leave and enter a card at different heights instead of one point
    var outs = {}, ins = {};
    chains.forEach(function (ch) {
      var a = ch.keys[0], b = ch.keys[ch.keys.length - 1];
      (outs[a] = outs[a] || []).push({ ch: ch, y: nodes[ch.keys[1]].y });
      (ins[b] = ins[b] || []).push({ ch: ch, y: nodes[ch.keys[ch.keys.length - 2]].y });
    });
    function spread(map, field) {
      Object.keys(map).forEach(function (k) {
        var list = map[k].sort(function (p1, q1) { return p1.y - q1.y; });
        var n = list.length;
        var step = n > 1 ? Math.min(14, (NODE_H - 34) / (n - 1)) : 0;
        list.forEach(function (item, i) { item.ch[field] = (i - (n - 1) / 2) * step; });
      });
    }
    spread(outs, "outOff");
    spread(ins, "inOff");

    // 7. edges and labels
    var out = [];
    var gapLabels = {};
    function labelBox(text, small) { return { w: text.length * (small ? 5.8 : 6.4) + 16, h: small ? 18 : 20 }; }

    chains.forEach(function (ch) {
      var a = nodes[ch.keys[0]], b = nodes[ch.keys[ch.keys.length - 1]];
      var x1 = a.left + NODE_W, y1 = a.y + ch.outOff, x2 = b.left, y2 = b.y + ch.inOff;
      var pts = [{ x: x1, y: y1 }, { x: x1 + 34, y: y1 }];
      for (var i = 1; i < ch.keys.length - 1; i++) {
        var dnode = nodes[ch.keys[i]];
        pts.push({ x: dnode.left + NODE_W / 2, y: dnode.y });
      }
      pts.push({ x: x2 - 34, y: y2 }, { x: x2, y: y2 });
      var bp = basisPath(pts);
      var text = pretty(ch.e.label);
      var box = labelBox(text, ch.alt);
      var gx = x1 + GAP_X / 2, bestS = bp.samples[0];
      bp.samples.forEach(function (s) { if (Math.abs(s.x - gx) < Math.abs(bestS.x - gx)) bestS = s; });
      var item = { e: ch.e, d: bp.d, arrow: !ch.alt, alt: ch.alt, label: { text: text, x: gx, y: bestS.y, w: box.w, h: box.h } };
      out.push(item);
      (gapLabels["g" + a.ci] = gapLabels["g" + a.ci] || []).push(item.label);
    });

    arcs.forEach(function (e) {                         // same column or cycle: arc on the right side
      var a = nodes[e.from], b = nodes[e.to];
      if (!a || !b) return;
      var alt = e.label === "ALTERNATIVE";
      var text = pretty(e.label);
      var box = labelBox(text, alt);
      var upper = a.y <= b.y ? a : b, lower = a.y <= b.y ? b : a;
      var xr = Math.max(a.left, b.left) + NODE_W, bulge = 46;
      var d = "M" + r1(xr) + " " + r1(upper.y) + " C" + r1(xr + bulge) + " " + r1(upper.y) + " " + r1(xr + bulge) + " " + r1(lower.y) + " " + r1(xr) + " " + r1(lower.y);
      var arcItem = { e: e, d: d, arrow: false, alt: alt, label: { text: text, x: xr + bulge * 0.75 + box.w / 2, y: (upper.y + lower.y) / 2, w: box.w, h: box.h } };
      out.push(arcItem);
      (gapLabels["g" + Math.max(a.ci, b.ci)] = gapLabels["g" + Math.max(a.ci, b.ci)] || []).push(arcItem.label);   // spaced with the other labels of that gap
    });

    // keep labels in the same gap from overlapping each other
    Object.keys(gapLabels).forEach(function (k) {
      var list = gapLabels[k].sort(function (a, b) { return a.y - b.y; });
      for (var i = 1; i < list.length; i++) {
        var minY = list[i - 1].y + (list[i - 1].h + list[i].h) / 2 + 3;
        if (list[i].y < minY) list[i].y = minY;
      }
    });

    return { nodes: nodes, cols: cols, edges: out, width: width, height: height + 20 };
  }

  // ----------------------------------------------------------------- rendering
  function listStatus(md) {
    var le = md.mediaListEntry;
    if (!le || !le.status) return "";
    var map = md.type === "ANIME" ? LIST_ANIME : LIST_MANGA;
    var label = map[le.status] || pretty(le.status);
    var count = "";
    if (md.type === "ANIME") {
      if (le.progress) count = le.progress + (md.episodes ? "/" + md.episodes : "");
    } else if (isNovelNode(md) && md.volumes && le.progressVolumes) {
      count = "Vol. " + le.progressVolumes + "/" + md.volumes;
    } else if (le.progress) {
      count = le.progress + (md.chapters ? "/" + md.chapters : "");
    }
    return label + (count ? " • " + count : "");
  }

  function applyView() {
    $("stage").style.transform = "translate(" + r1(view.tx) + "px," + r1(view.ty) + "px) scale(" + view.k + ")";
    $("zlabel").textContent = Math.round(view.k * 100) + "%";
  }
  function zoomAt(px, py, factor) {
    var nk = clamp(view.k * factor, 0.15, 2.5);
    var f = nk / view.k;
    view.tx = px - (px - view.tx) * f;
    view.ty = py - (py - view.ty) * f;
    view.k = nk;
    applyView();
  }
  function fitAll() {
    if (!S.lay) return;
    var vp = $("viewport");
    var k = Math.min(vp.clientWidth / S.lay.width, vp.clientHeight / S.lay.height, 1);
    view.k = k;
    view.tx = (vp.clientWidth - S.lay.width * k) / 2;
    view.ty = (vp.clientHeight - S.lay.height * k) / 2;
    applyView();
  }
  function centerOnRoot(k) {
    if (!S.lay || !S.lay.nodes[S.rootId]) return;
    var vp = $("viewport"), n = S.lay.nodes[S.rootId];
    view.k = k || Math.max(view.k, 0.85);
    view.tx = vp.clientWidth / 2 - (n.left + NODE_W / 2) * view.k;
    view.ty = vp.clientHeight / 2 - n.y * view.k;
    applyView();
  }

  function openExternal(url) {
    var w = null;
    try { w = window.open(url, "_blank"); } catch (err) { w = null; }
    if (!w) showNotice("Your browser blocked the link. Copy it from here: " + url);
  }

  function openNode(md) {
    if (isNovelNode(md)) {
      if (S.novelMode === "anilist") openExternal(aniUrl(md));
      else send("open-novel", { id: md.id });          // handled by the Novel Viewer extension
      return;
    }
    send("open-media", { type: md.type === "ANIME" ? "ANIME" : "MANGA", id: md.id });
  }

  function nodeClick(ev, md) {
    if (moved) return;
    if (ev.ctrlKey || ev.metaKey) { openExternal(aniUrl(md)); return; }
    openNode(md);
  }

  function highlight(id) {
    var linked = {};
    linked[id] = true;
    S.lay.edges.forEach(function (e) {
      var on = e.e.from === id || e.e.to === id;
      e.pathEl.classList.toggle("hl", on);
      e.pathEl.classList.toggle("dim", !on);
      e.labelEl.classList.toggle("hl", on);
      e.labelEl.classList.toggle("dim", !on);
      if (on) { linked[e.e.from] = true; linked[e.e.to] = true; }
    });
    Object.keys(S.nodeEls).forEach(function (k) { S.nodeEls[k].classList.toggle("dim", !linked[k]); });
  }
  function unhighlight() {
    if (!S.lay) return;
    S.lay.edges.forEach(function (e) {
      e.pathEl.classList.remove("hl", "dim");
      e.labelEl.classList.remove("hl", "dim");
    });
    Object.keys(S.nodeEls).forEach(function (k) { S.nodeEls[k].classList.remove("dim"); });
  }

  // right-click menu
  function hideMenu() { $("ctx").classList.add("hidden"); }
  function showMenu(ev, md) {
    ev.preventDefault();
    var menu = $("ctx");
    clear(menu);
    var novel = isNovelNode(md);
    var first = novel ? (S.novelMode === "anilist" ? "Open on AniList (novel)" : "Open in Novel Viewer") : "Open in Seanime";
    menu.appendChild(el("div", { text: first, onclick: function () { hideMenu(); openNode(md); } }));
    menu.appendChild(el("div", { text: "Open on AniList ↗", onclick: function () { hideMenu(); openExternal(aniUrl(md)); } }));
    menu.appendChild(el("div", { text: "Center the map on this entry", onclick: function () { hideMenu(); setRoot(md.id); } }));
    menu.classList.remove("hidden");
    menu.style.left = Math.min(ev.clientX, window.innerWidth - 230) + "px";
    menu.style.top = Math.min(ev.clientY, window.innerHeight - 130) + "px";
  }

  // the viewport is only as tall as the map needs (up to most of the screen)
  function sizeViewport(lay) {
    var screenH = (window.screen && (window.screen.availHeight || window.screen.height)) || 900;
    var maxH = clamp(screenH - 300, 460, 900);
    $("viewport").style.height = clamp(Math.round(lay.height + 70), 340, maxH) + "px";
  }

  function render() {
    var g = filteredGraph(S.graph);
    S.hiddenCount = g.hidden;
    var lay = layout(g, S.rootId);
    S.lay = lay;
    S.nodeEls = {};

    var stage = $("stage");
    clear(stage);
    stage.style.width = lay.width + "px";
    stage.style.height = lay.height + "px";
    sizeViewport(lay);

    var svg = svgEl("svg", { width: lay.width, height: lay.height });
    var defs = svgEl("defs");
    var mk = svgEl("marker", { id: "arrow", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto" });
    mk.appendChild(svgEl("path", { d: "M0 0L10 5L0 10z", fill: "#6a6a78" }));
    defs.appendChild(mk);
    svg.appendChild(defs);

    lay.edges.forEach(function (e) {
      var p = svgEl("path", { d: e.d, class: "edge" + (e.alt ? " alt" : "") });
      if (e.arrow) p.setAttribute("marker-end", "url(#arrow)");
      svg.appendChild(p);
      e.pathEl = p;
    });
    lay.edges.forEach(function (e) {
      var l = e.label;
      var gEl = svgEl("g", { class: "lbl" + (e.alt ? " alt" : "") });
      gEl.appendChild(svgEl("rect", { x: r1(l.x - l.w / 2), y: r1(l.y - l.h / 2), width: r1(l.w), height: l.h, rx: 10 }));
      var t = svgEl("text", { x: r1(l.x), y: r1(l.y) });
      t.textContent = l.text;
      gEl.appendChild(t);
      svg.appendChild(gEl);
      e.labelEl = gEl;
    });
    stage.appendChild(svg);

    // titles that appear more than once get their format added ("Black Bullet · Novel")
    var dup = {};
    Object.keys(g.nodes).forEach(function (id) {
      var k = titleOf(g.nodes[id]).toLowerCase();
      dup[k] = (dup[k] || 0) + 1;
    });

    Object.keys(g.nodes).forEach(function (id) {
      var md = g.nodes[id], n = lay.nodes[id];
      var year = md.startDate && md.startDate.year ? String(md.startDate.year) : "Upcoming";
      var img = md.coverImage && md.coverImage.medium;
      var ls = listStatus(md);
      var done = md.mediaListEntry && md.mediaListEntry.status === "COMPLETED";
      var fmt = FORMAT_LABEL[md.format] || pretty(md.format) || "";
      var name = titleOf(md);
      var shown = dup[name.toLowerCase()] > 1 ? name + " · " + fmt : name;
      var tip = [md.title && md.title.romaji, md.title && md.title.english].filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join(" / ") + " (" + fmt + ")";
      var kids = [
        el("div", { class: "gtitle", text: shown }),
        el("div", { class: "gmeta" }, [el("span", { class: "fb " + mediumOf(md), text: fmt.toUpperCase() }), year])
      ];
      if (ls) kids.push(el("div", { class: "gmeta list", text: ls }));
      var node = el("div", {
        class: "gnode" + (Number(id) === S.rootId ? " current" : "") + (done ? " done" : ""),
        style: "left:" + n.left + "px;top:" + r1(n.y - NODE_H / 2) + "px;border-color:" + (STATUS_COLOR[md.status] || "#4a89dc"),
        title: tip + (isNovelNode(md) ? (S.novelMode === "anilist" ? " - opens AniList" : " - opens in Novel Viewer") : ""),
        onclick: function (ev) { nodeClick(ev, md); }
      }, [img ? el("img", { src: img, alt: "", draggable: "false" }) : el("div", { class: "gph" }), el("div", { class: "gtxt" }, kids)]);
      node.addEventListener("mouseenter", function () { highlight(Number(id)); });
      node.addEventListener("mouseleave", unhighlight);
      node.addEventListener("contextmenu", function (ev) { showMenu(ev, md); });
      node.addEventListener("auxclick", function (ev) { if (ev.button === 1) { ev.preventDefault(); openExternal(aniUrl(md)); } });
      stage.appendChild(node);
      S.nodeEls[id] = node;
    });

    var root = S.graph.nodes[S.rootId];
    $("title").textContent = root ? titleOf(root) + " · " + (FORMAT_LABEL[root.format] || pretty(root.format)) : "Chronological order";
    var total = Object.keys(S.graph.nodes).length;
    var counts = {};
    Object.keys(S.graph.nodes).forEach(function (id) { var m = mediumOf(S.graph.nodes[id]); counts[m] = (counts[m] || 0) + 1; });
    var parts = [];
    if (counts.ANIME) parts.push(counts.ANIME + " anime");
    if (counts.MANGA) parts.push(counts.MANGA + " manga");
    if (counts.NOVEL) parts.push(counts.NOVEL + (counts.NOVEL === 1 ? " novel" : " novels"));
    $("subtitle").textContent = total + " related entries (" + parts.join(", ") + ")" +
      (S.hiddenCount ? " • " + S.hiddenCount + " hidden by filters" : "") +
      (S.graph.capped ? " • showing the " + MAX_NODES + " closest" : "");
    setMsg("");

    var vp = $("viewport");
    var fitK = Math.min(vp.clientWidth / lay.width, vp.clientHeight / lay.height, 1);
    if (fitK >= 0.55) fitAll(); else centerOnRoot(0.85);
  }

  function buildLegend() {
    var lg = $("legend");
    clear(lg);
    [["Finished", "FINISHED"], ["Releasing", "RELEASING"], ["Not yet released", "NOT_YET_RELEASED"], ["Cancelled", "CANCELLED"], ["Hiatus", "HIATUS"]].forEach(function (l) {
      var i = el("i");
      i.style.background = STATUS_COLOR[l[1]];
      lg.appendChild(el("span", {}, [i, l[0]]));
    });
    lg.appendChild(el("span", {}, [el("span", { class: "fb ANIME", text: "ANIME" }), el("span", { class: "fb MANGA", text: "MANGA" }), el("span", { class: "fb NOVEL", text: "NOVEL" })]));
    lg.appendChild(el("span", { text: TOKEN ? "Faded entries are completed in your list." : "Sign in to AniList in Seanime to see your list status here." }));
  }

  // ------------------------------------------------------------------- loading
  async function load(id) {
    S.rootId = id;
    S.loadingFor = id;
    $("title").textContent = "Chronological order";
    $("subtitle").textContent = "";
    clear($("stage"));
    S.lay = null;
    showNotice("");
    setMsg("Loading relations...");
    try {
      var g = S.cache[id];
      if (!g) {
        g = await crawl(id, function (n) { if (S.loadingFor === id) setMsg("Loading relations... (" + n + " found)"); });
        Object.keys(g.nodes).forEach(function (k) { S.cache[k] = g; });
      }
      if (S.loadingFor !== id) return;
      S.graph = g;
      render();
    } catch (err) {
      setMsg("Could not load the relations: " + err.message);
    }
  }

  function setRoot(id) {
    if (!S.graph || !S.graph.nodes[id]) return;
    S.rootId = id;
    render();
  }

  function refresh() {
    if (!S.rootId) return;
    if (S.graph) Object.keys(S.graph.nodes).forEach(function (k) { delete S.cache[k]; });
    delete S.cache[S.rootId];
    load(S.rootId);
  }

  // -------------------------------------------------------------------- search
  var searchTimer = null;
  function closeSearch() { $("sres").classList.add("hidden"); }

  async function runSearch() {
    var q = $("sq").value.trim();
    var box = $("sres");
    if (!q) { closeSearch(); return; }
    clear(box);
    box.classList.remove("hidden");
    box.appendChild(el("div", { class: "sempty", text: "Searching..." }));
    try {
      var d = await gql(SEARCH_QUERY, { q: q });
      var list = (d.Page.media || []).filter(function (m) { return m.type === "ANIME" || m.type === "MANGA"; });
      clear(box);
      if (!list.length) { box.appendChild(el("div", { class: "sempty", text: "Nothing found." })); return; }
      list.forEach(function (m) {
        var meta = [FORMAT_LABEL[m.format] || pretty(m.format), m.startDate && m.startDate.year ? String(m.startDate.year) : ""].filter(Boolean).join(" • ");
        box.appendChild(el("div", {
          class: "sres",
          onclick: function () { closeSearch(); $("sq").value = ""; load(m.id); }
        }, [
          m.coverImage && m.coverImage.medium ? el("img", { src: m.coverImage.medium, alt: "" }) : el("div"),
          el("div", {}, [el("div", { class: "t", text: titleOf(m) }), el("div", { class: "m", text: meta })])
        ]));
      });
    } catch (err) {
      clear(box);
      box.appendChild(el("div", { class: "sempty", text: "Search failed: " + err.message }));
    }
  }

  // ------------------------------------------------------------------- filters
  var FILTER_ROWS = [
    ["Show formats", [["anime", "Anime"], ["manga", "Manga"], ["novel", "Novels"], ["special", "Specials / OVAs"]]],
    ["Show relations", [["side", "Side stories"], ["spin", "Spin-offs"], ["alt", "Alternatives"], ["summary", "Summaries"]]]
  ];

  function buildFilterMenu() {
    var pop = $("fpop");
    clear(pop);
    FILTER_ROWS.forEach(function (row) {
      var box = el("div", {}, [el("h4", { text: row[0] })]);
      var grid = el("div", { class: "checks" });
      row[1].forEach(function (f) {
        var cb = el("input", { type: "checkbox" });
        cb.checked = !!S.filters[f[0]];
        cb.addEventListener("change", function () {
          S.filters[f[0]] = cb.checked;
          if (S.graph) render();
        });
        grid.appendChild(el("label", { class: "check" }, [cb, f[1]]));
      });
      box.appendChild(grid);
      pop.appendChild(box);
    });

    var sel = el("select");
    sel.appendChild(el("option", { value: "viewer", text: "Novel Viewer extension" }));
    sel.appendChild(el("option", { value: "anilist", text: "AniList website" }));
    sel.value = S.novelMode;
    sel.addEventListener("change", function () {
      S.novelMode = sel.value;
      send("set-mode", { mode: sel.value });
      if (S.graph) render();
    });
    pop.appendChild(el("div", {}, [
      el("h4", { text: "Open novels in" }), sel,
      el("div", { class: "sub", style: "margin-top:6px;font-size:12px", text: "Choose the website if you do not use Novel Viewer. The centre entry is always shown, and entries cut off from it are hidden." })
    ]));
    pop.appendChild(el("div", {}, [el("button", {
      class: "btn", text: "Reset filters",
      onclick: function () {
        Object.keys(S.filters).forEach(function (k) { S.filters[k] = true; });
        buildFilterMenu();
        if (S.graph) render();
      }
    })]));
  }

  // ---------------------------------------------------------------- interaction
  var vp = $("viewport");
  vp.addEventListener("wheel", function (ev) {
    ev.preventDefault();
    var r = vp.getBoundingClientRect();
    zoomAt(ev.clientX - r.left, ev.clientY - r.top, ev.deltaY < 0 ? 1.1 : 1 / 1.1);
  }, { passive: false });

  var drag = null;
  vp.addEventListener("pointerdown", function (ev) {
    hideMenu();
    if (ev.button !== 0) return;
    drag = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, captured: false };
    moved = false;
  });
  vp.addEventListener("pointermove", function (ev) {
    if (!drag) return;
    var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    if (!moved) {
      moved = true;
      vp.classList.add("dragging");
      try { vp.setPointerCapture(drag.id); drag.captured = true; } catch (err) { /* ignore */ }
    }
    view.tx += dx; view.ty += dy;
    drag.x = ev.clientX; drag.y = ev.clientY;
    applyView();
  });
  function endDrag() {
    if (!drag) return;
    drag = null;
    vp.classList.remove("dragging");
    setTimeout(function () { moved = false; }, 0);
  }
  vp.addEventListener("pointerup", endDrag);
  vp.addEventListener("pointercancel", endDrag);

  $("zin").addEventListener("click", function () { zoomAt(vp.clientWidth / 2, vp.clientHeight / 2, 1.25); });
  $("zout").addEventListener("click", function () { zoomAt(vp.clientWidth / 2, vp.clientHeight / 2, 1 / 1.25); });
  $("fit").addEventListener("click", fitAll);
  $("center").addEventListener("click", function () { centerOnRoot(1); });
  $("refresh").addEventListener("click", refresh);

  $("fbtn").addEventListener("click", function (ev) {
    ev.stopPropagation();
    var pop = $("fpop");
    var open = pop.classList.contains("hidden");
    if (open) buildFilterMenu();
    pop.classList.toggle("hidden", !open);
    $("fbtn").classList.toggle("on", open);
  });
  $("fpop").addEventListener("click", function (ev) { ev.stopPropagation(); });
  document.addEventListener("click", function (ev) {
    hideMenu();
    $("fpop").classList.add("hidden");
    $("fbtn").classList.remove("on");
    if (!$("sres").contains(ev.target) && ev.target !== $("sq")) closeSearch();
  });

  $("sq").addEventListener("input", function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 350);
  });
  $("sq").addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") { clearTimeout(searchTimer); runSearch(); }
    if (ev.key === "Escape") closeSearch();
  });

  // a viewport that fills most of the screen until a map is loaded
  var screenH0 = (window.screen && (window.screen.availHeight || window.screen.height)) || 900;
  vp.style.height = clamp(screenH0 - 300, 460, 900) + "px";

  // ----------------------------------------------------------------- Seanime link
  buildLegend();
  if (!TOKEN && TOKEN_REASON) console.warn(TOKEN_REASON);

  if (window.webview && typeof window.webview.on === "function") {
    window.webview.on("view", function (v) {
      if (!v) return;
      if (v.novelMode && v.novelMode !== S.novelMode) { S.novelMode = v.novelMode; if (S.graph) render(); }
      if (v.mediaId && v.mediaId !== S.rootId) load(v.mediaId);
    });
    window.webview.send("ready");
  } else {
    setMsg("This page has to be opened from Seanime.");
  }
})();
</script>
</body>
</html>`;

    // ---------------------------------------------------------------- helpers
    // Reads the AniList token (optional here: it only adds your list status and lets "Next" skip what you finished).
    function readToken() {
      if (
        typeof $database === "undefined" ||
        !$database ||
        !$database.anilist
      ) {
        return {
          token: "",
          reason:
            "$database is not available (permission 'database' not active).",
        };
      }
      try {
        const t = $database.anilist.getToken();
        const token = t ? String(t) : "";
        if (token) return { token: token, reason: "" };
        return {
          token: "",
          reason:
            "Seanime returned an empty token (not logged in to AniList?).",
        };
      } catch (e) {
        return {
          token: "",
          reason:
            "Reading the token failed (" +
            (e && e.message ? e.message : e) +
            ").",
        };
      }
    }

    // Safe to put inside a <script>: JSON string with "<" escaped.
    function jsString(s) {
      return JSON.stringify(String(s)).split("<").join("\\u003c");
    }

    function toast(kind, message) {
      try {
        const t = ctx.toast;
        const fn = t[kind] || t.info || t.success || t.error;
        fn.call(t, message);
      } catch (e) {
        console.log(TAG, message);
      }
    }

    // ---------------------------------------------------------------- saved setting
    // "Open novels in": the Novel Viewer extension (default) or the AniList website.
    let novelMode = "viewer";
    try {
      const saved = $storage.get("co_novelMode");
      if (saved === "anilist" || saved === "viewer") novelMode = saved;
    } catch (e) {
      /* no storage permission: the choice lasts until Seanime restarts */
    }

    // ---------------------------------------------------------------- state / page
    // view: what the page shows.
    const view = ctx.state({
      mediaId: null,
      mediaType: null,
      novelMode: novelMode,
      nonce: 0,
    });

    function patchView(patch) {
      view.set(Object.assign({}, view.get(), patch));
    }

    const webview = ctx.newWebview({
      slot: "screen",
      fullWidth: true,
      autoHeight: true,
    });

    webview.channel.sync("view", view);

    // The page announces itself when it loads: send it the current state again.
    webview.channel.on("ready", () => {
      patchView({ nonce: Date.now(), novelMode: novelMode });
      // Re-read the current address, so the page opens the right series even if we missed the navigation event.
      try {
        ctx.screen.loadCurrent();
      } catch (e) {
        /* optional */
      }
    });

    webview.channel.on("set-mode", (msg) => {
      const mode = msg && msg.mode === "anilist" ? "anilist" : "viewer";
      novelMode = mode;
      try {
        $storage.set("co_novelMode", mode);
      } catch (e) {
        /* ignore */
      }
      patchView({ novelMode: mode });
    });

    webview.channel.on("open-media", (msg) => {
      try {
        const id = parseInt(msg && msg.id, 10);
        if (!id || id < 1) return;
        ctx.screen.navigateTo(
          msg.type === "ANIME" ? "/entry" : "/manga/entry",
          { id: String(id) },
        );
      } catch (e) {
        console.error(
          TAG,
          "could not open the Seanime page:",
          e && e.message ? e.message : e,
        );
      }
    });

    webview.channel.on("open-novel", (msg) => {
      try {
        const id = parseInt(msg && msg.id, 10);
        if (!id || id < 1) return;
        // Novel Viewer watches navigation and opens the novel on its own page.
        ctx.screen.navigateTo("/webview", {
          id: NOVEL_VIEWER,
          novel: String(id),
        });
      } catch (e) {
        console.error(
          TAG,
          "could not open the novel:",
          e && e.message ? e.message : e,
        );
      }
    });

    let auth = readToken();
    if (!auth.token) console.warn(TAG, "no AniList token:", auth.reason);

    webview.setContent(() => {
      if (!auth.token) auth = readToken();
      return PAGE_HTML.replace("__ANILIST_TOKEN__", () =>
        jsString(auth.token),
      ).replace("__TOKEN_REASON__", () => jsString(auth.reason));
    });

    // ---------------------------------------------------------------- "Next" logic
    // From the entry you are on: the first sequel (same kind of media) you have not completed.
    // None left? Then the novel / manga the series is based on. Otherwise: you are caught up.
    const JUMP_QUERY =
      "query ($id: Int) { Media(id: $id) { id type format status title { romaji } startDate { year month day } " +
      "relations { edges { relationType(version: 2) node { id type format status title { romaji } startDate { year month day } mediaListEntry { status } } } } } }";

    async function anilistQuery(query, variables) {
      const headers = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      if (auth.token) headers["Authorization"] = "Bearer " + auth.token;
      const res = await ctx.fetch(ANILIST, {
        method: "POST",
        headers: headers,
        body: JSON.stringify({ query: query, variables: variables }),
      });
      const json =
        typeof res.json === "function"
          ? await res.json()
          : JSON.parse(await res.text());
      if (json.errors && json.errors.length)
        throw new Error(json.errors[0].message);
      return json.data;
    }

    async function fetchMedia(id) {
      const data = await anilistQuery(JUMP_QUERY, { id: id });
      if (!data || !data.Media)
        throw new Error("AniList did not return entry " + id);
      return data.Media;
    }

    function mediumOf(n) {
      return n.type === "ANIME"
        ? "ANIME"
        : n.format === "NOVEL"
          ? "NOVEL"
          : "MANGA";
    }
    function dateKey(d) {
      return d && d.year
        ? d.year * 10000 + (d.month || 0) * 100 + (d.day || 0)
        : 99999999;
    }
    function formatRank(cur, node) {
      if (node.format === cur.format) return 0;
      if (["MOVIE", "OVA", "ONA", "SPECIAL"].indexOf(node.format) !== -1)
        return 1;
      return 2;
    }

    async function findNext(startId) {
      const first = await fetchMedia(startId);
      const medium = mediumOf(first);
      const seen = {};
      seen[first.id] = true;
      let cur = first;

      for (let hop = 0; hop < 20; hop++) {
        const sequels = (cur.relations.edges || []).filter(
          (e) =>
            e.relationType === "SEQUEL" &&
            e.node &&
            mediumOf(e.node) === medium &&
            !seen[e.node.id],
        );
        if (!sequels.length) break;
        sequels.sort(
          (a, b) =>
            formatRank(cur, a.node) - formatRank(cur, b.node) ||
            dateKey(a.node.startDate) - dateKey(b.node.startDate),
        );
        const pick = sequels[0].node;
        seen[pick.id] = true;
        const status = pick.mediaListEntry && pick.mediaListEntry.status;
        if (status !== "COMPLETED") return { node: pick, kind: "sequel" };
        cur = await fetchMedia(pick.id); // already completed: keep walking
      }

      // nothing left to continue with: the source material, from this entry or from the start of its chain
      let base = first;
      const visited = {};
      for (let hop = 0; hop < 12 && base; hop++) {
        visited[base.id] = true;
        const source = (base.relations.edges || []).filter(
          (e) =>
            e.relationType === "SOURCE" &&
            e.node &&
            (e.node.type === "ANIME" || e.node.type === "MANGA"),
        )[0];
        if (source) return { node: source.node, kind: "source" };
        const prequels = (base.relations.edges || []).filter(
          (e) =>
            e.relationType === "PREQUEL" &&
            e.node &&
            mediumOf(e.node) === medium &&
            !visited[e.node.id],
        );
        if (!prequels.length) break;
        prequels.sort(
          (a, b) => dateKey(a.node.startDate) - dateKey(b.node.startDate),
        );
        base = await fetchMedia(prequels[0].node.id);
      }
      return null;
    }

    function openTarget(n) {
      if (n.type === "ANIME") {
        ctx.screen.navigateTo("/entry", { id: String(n.id) });
      } else if (n.format === "NOVEL") {
        if (novelMode === "anilist") {
          toast(
            "info",
            "Novel: https://anilist.co/manga/" +
              n.id +
              " (Novel Viewer is switched off in the map filters)",
          );
        } else {
          ctx.screen.navigateTo("/webview", {
            id: NOVEL_VIEWER,
            novel: String(n.id),
          });
        }
      } else {
        ctx.screen.navigateTo("/manga/entry", { id: String(n.id) });
      }
    }

    let jumping = false;
    async function jumpNext(id, backToNovel) {
      if (!id || jumping) return;
      if (id >= 2147483648) {
        toast("error", "Next is not available for custom sources.");
        return;
      }
      jumping = true;
      try {
        const result = await findNext(id);
        if (!result) {
          toast("info", "You are caught up on this series.");
          if (backToNovel)
            ctx.screen.navigateTo("/webview", {
              id: NOVEL_VIEWER,
              novel: String(id),
            });
          return;
        }
        toast(
          "info",
          result.kind === "source"
            ? "Nothing left to continue, opening the source."
            : "Opening the next entry.",
        );
        openTarget(result.node);
      } catch (e) {
        console.error(TAG, "next failed:", e && e.message ? e.message : e);
        toast(
          "error",
          "Could not look up the next entry: " +
            (e && e.message ? e.message : e),
        );
        if (backToNovel) {
          try {
            ctx.screen.navigateTo("/webview", {
              id: NOVEL_VIEWER,
              novel: String(id),
            });
          } catch (err) {
            /* ignore */
          }
        }
      } finally {
        jumping = false;
      }
    }

    // ---------------------------------------------------------------- navigation
    // Someone (a button below, or Novel Viewer) asked for the map or for "Next".
    ctx.screen.onNavigate((e) => {
      try {
        if (
          e.pathname === "/webview" &&
          e.searchParams &&
          e.searchParams.id === SELF
        ) {
          const jump = parseInt(e.searchParams.jump, 10);
          if (jump) {
            jumpNext(jump, true);
            return;
          }
          const id = parseInt(e.searchParams.mediaId, 10);
          if (id) {
            patchView({
              mediaId: id,
              mediaType: e.searchParams.mediaType || null,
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

    // ---------------------------------------------------------------- page buttons
    function iconStyle(b64) {
      return {
        backgroundImage: "url(data:image/svg+xml;base64," + b64 + ")",
        backgroundRepeat: "no-repeat",
        backgroundPosition: "center",
        backgroundSize: "21.5px 21.5px",
        width: "40px",
        padding: "0",
        paddingInlineStart: "0.5rem",
      };
    }

    function openOrder(media, type) {
      const id = media && media.id;
      if (!id) return;
      if (id >= 2147483648) {
        toast(
          "error",
          "Chronological order is not available for custom sources.",
        );
        return;
      }
      patchView({ mediaId: id, mediaType: type, nonce: Date.now() });
      ctx.screen.navigateTo("/webview", {
        id: SELF,
        mediaId: String(id),
        mediaType: type,
      });
    }

    const orderAnime = ctx.action.newAnimePageButton({
      label: "\u200b",
      intent: "gray-subtle",
      style: iconStyle(ICON_ORDER_B64),
      tooltipText: "Chronological order",
    });
    orderAnime.mount();
    orderAnime.onClick((e) => openOrder(e.media, "ANIME"));

    const orderManga = ctx.action.newMangaPageButton({
      label: "\u200b",
      intent: "gray-subtle",
      style: iconStyle(ICON_ORDER_B64),
      tooltipText: "Chronological order",
    });
    orderManga.mount();
    orderManga.onClick((e) => openOrder(e.media, "MANGA"));

    const nextAnime = ctx.action.newAnimePageButton({
      label: "\u200b",
      intent: "gray-subtle",
      style: iconStyle(ICON_NEXT_B64),
      tooltipText: "Next in this series",
    });
    nextAnime.mount();
    nextAnime.onClick((e) => jumpNext(e.media && e.media.id, false));

    const nextManga = ctx.action.newMangaPageButton({
      label: "\u200b",
      intent: "gray-subtle",
      style: iconStyle(ICON_NEXT_B64),
      tooltipText: "Next in this series",
    });
    nextManga.mount();
    nextManga.onClick((e) => jumpNext(e.media && e.media.id, false));

    console.log(TAG, "ready");
  });
}

/// <reference path="./plugin.d.ts" />
/// <reference path="./app.d.ts" />
/// <reference path="./core.d.ts" />

/**
 * Chronological Order - Seanime plugin
 *
 * Adds a button to anime and manga pages that opens a zoomable / pannable map of
 * everything related to a series (sequels, prequels, side stories, spin-offs,
 * adaptations...), light novels included. Earlier / source entries are on the left.
 *
 * Works alone, and works together with the "Novel Viewer" plugin:
 *   - alone:         novels appear in the map but cannot be opened
 *   - with Novel Viewer: novels open in Novel Viewer, and Novel Viewer gets a button here
 *
 * Both plugins announce themselves with a small hidden DOM element (id
 * "seanime-ext-<plugin id>") that is refreshed every few seconds, so they can see each
 * other without any permission, and notice when the other one is disabled or removed.
 *
 * Manifest "plugin" block:
 *   "permissions": {
 *     "scopes": ["database", "anilist-token"],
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
    const PEER = "novel-viewer";
    const BEACON_PREFIX = "seanime-ext-";
    const BEACON_TTL = 30000;
    const BEACON_EVERY = 10000;

    const ICON_B64 =
      "PHN2ZyB3aWR0aD0iNDgiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCA0OCA0OCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNOCAxMmgxMk04IDI0aDMwTTggMzZoMjAiIHN0cm9rZT0iI2NhY2FjYSIgc3Ryb2tlLXdpZHRoPSI0IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48Y2lyY2xlIGN4PSIzMiIgY3k9IjEyIiByPSI0LjUiIGZpbGw9IiNjYWNhY2EiLz48Y2lyY2xlIGN4PSI0MiIgY3k9IjI0IiByPSIwLjEiIGZpbGw9IiNjYWNhY2EiLz48Y2lyY2xlIGN4PSI0MCIgY3k9IjM2IiByPSI0LjUiIGZpbGw9IiNjYWNhY2EiLz48L3N2Zz4=";

    const PAGE_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
:root{color-scheme:dark;--bg:#09090b;--panel:#111114;--panel2:#1a1a20;--text:#f2f2f5;--muted:#9a9aa8;--accent:#7c6cf2;--accent2:#6152df;--border:#26262e}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--bg);color:var(--text);font:14px/1.5 Inter,-apple-system,system-ui,"Segoe UI",Roboto,sans-serif}
button{font:inherit;color:inherit}
.hidden{display:none!important}
.wrap{padding:20px 32px 40px}
.bar{display:flex;gap:20px;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;margin-bottom:16px}
.kicker{color:var(--muted);font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
h1{margin:2px 0 0;font-size:30px;line-height:1.15;letter-spacing:-.02em;font-weight:800}
.sub{color:var(--muted)}
.tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.btn{padding:7px 13px;border-radius:8px;border:1px solid var(--border);background:var(--panel2);cursor:pointer}
.btn:hover{border-color:var(--accent)}
.zl{min-width:48px;text-align:center;color:var(--muted);font-variant-numeric:tabular-nums}
.pill{padding:4px 10px;border-radius:999px;border:1px solid var(--border);font-size:12px;color:var(--muted)}
.pill.ok{color:#7fe0b0;border-color:#2c5a45}
.notice{margin:0 0 14px;padding:10px 14px;border-radius:10px;background:var(--panel2);color:var(--muted)}
.viewport{position:relative;overflow:hidden;border:1px solid var(--border);border-radius:14px;background-color:#0d0d11;background-image:radial-gradient(#23232c 1px,transparent 1px);background-size:22px 22px;cursor:grab;touch-action:none;user-select:none}
.viewport.dragging{cursor:grabbing}
.stage{position:absolute;left:0;top:0;transform-origin:0 0}
.stage svg{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
.msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--muted);text-align:center;padding:30px;pointer-events:none}
.gnode{position:absolute;width:230px;height:96px;display:flex;gap:11px;align-items:center;padding:9px;background:var(--panel2);border:2px solid var(--border);border-radius:11px;cursor:pointer;overflow:hidden;transition:opacity .15s,background .15s}
.gnode:hover{background:#262630}
.gnode.current{box-shadow:0 0 0 3px var(--accent)}
.gnode.done{opacity:.55}
.gnode.dim{opacity:.22}
.gnode.locked{cursor:not-allowed}
.gnode img,.gph{width:50px;height:76px;object-fit:cover;border-radius:6px;flex-shrink:0;background:var(--bg);display:block}
.gtxt{min-width:0;flex:1}
.gtitle{font-weight:600;font-size:13.5px;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.gmeta{color:var(--muted);font-size:11.5px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gmeta.list{color:#b9aefc}
.edge{fill:none;stroke:#4a4a58;stroke-width:2;stroke-dasharray:6 4;transition:opacity .15s}
.edge.hl{stroke:var(--accent);stroke-dasharray:none;stroke-width:2.5}
.edge.dim{opacity:.12}
.lbl rect{fill:#15151b;stroke:#2c2c38}
.lbl text{fill:#a9a9b8;font-size:11px;text-anchor:middle;dominant-baseline:central}
.lbl.hl rect{stroke:var(--accent)}
.lbl.hl text{fill:#fff}
.lbl.dim{opacity:.15}
.legend{display:flex;flex-wrap:wrap;gap:14px;margin-top:12px;color:var(--muted);font-size:12px}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.hint{margin-top:8px;color:var(--muted);font-size:12px}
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
      <span id="nv" class="pill"></span>
      <button id="zout" class="btn" title="Zoom out">−</button>
      <span id="zlabel" class="zl">100%</span>
      <button id="zin" class="btn" title="Zoom in">+</button>
      <button id="fit" class="btn" title="Fit everything on screen">Fit</button>
      <button id="center" class="btn" title="Center on this series">Center</button>
    </div>
  </div>
  <div id="notice" class="notice hidden"></div>
  <div id="viewport" class="viewport">
    <div id="stage" class="stage"></div>
    <div id="msg" class="msg">Open a series from its anime or manga page, or from Novel Viewer.</div>
  </div>
  <div id="legend" class="legend"></div>
  <div class="hint">Drag to move • scroll to zoom • click an entry to open it. Arrows go from earlier or source entries to later ones.</div>
</div>

<script>
(function () {
  "use strict";

  var ANILIST = "https://graphql.anilist.co";
  var TOKEN = __ANILIST_TOKEN__;
  var TOKEN_REASON = __TOKEN_REASON__;

  var RELATIONS = ["SEQUEL", "PREQUEL", "SPIN_OFF", "PARENT", "SIDE_STORY", "ALTERNATIVE", "SUMMARY", "ADAPTATION", "SOURCE"];
  var MAX_NODES = 60;
  var QUERY = "query ($ids: [Int]) { Page(page: 1, perPage: 50) { media(id_in: $ids) { id type format status title { romaji english } coverImage { medium } startDate { year } mediaListEntry { status progress } relations { edges { relationType(version: 2) node { id type format } } } } } }";
  var STATUS_COLOR = { FINISHED: "#4a89dc", RELEASING: "#a0d468", NOT_YET_RELEASED: "#ffce54", CANCELLED: "#ed5565", HIATUS: "#ac92ec" };
  var FORMAT_LABEL = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music", MANGA: "Manga", NOVEL: "Novel", ONE_SHOT: "One shot" };
  var LIST_ANIME = { CURRENT: "Watching", PLANNING: "Planning", COMPLETED: "Completed", PAUSED: "Paused", DROPPED: "Dropped", REPEATING: "Rewatching" };
  var LIST_MANGA = { CURRENT: "Reading", PLANNING: "Planning", COMPLETED: "Completed", PAUSED: "Paused", DROPPED: "Dropped", REPEATING: "Rereading" };

  var NODE_W = 230, NODE_H = 96, GAP_X = 150, GAP_Y = 24, PAD = 40;

  var S = { rootId: null, nv: false, cache: {}, loadingFor: null, lay: null, graph: null, novelEls: [] };
  var view = { k: 1, tx: 0, ty: 0 };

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
    dag.forEach(function (e) {
      if (rank[e.to] <= rank[e.from]) { arcs.push(e); return; }
      var keys = [String(e.from)];
      for (var r = rank[e.from] + 1; r < rank[e.to]; r++) {
        var k = "d" + (dn++);
        nodes[k] = { key: k, real: false, h: 14, rank: r, y: 0 };
        keys.push(k);
      }
      keys.push(String(e.to));
      for (var i = 0; i + 1 < keys.length; i++) links.push({ a: keys[i], b: keys[i + 1] });
      chains.push({ e: e, keys: keys });
    });
    backEdges.forEach(function (e) { arcs.push(e); });
    altEdges.forEach(function (e) { arcs.push(e); });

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
    arcs.forEach(function (e) {                       // alternative partners right next to each other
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

    // 6. edges and labels
    var out = [];
    var gapLabels = {};
    function labelBox(text) { return { w: text.length * 6.4 + 16, h: 20 }; }

    chains.forEach(function (ch) {
      var a = nodes[ch.keys[0]], b = nodes[ch.keys[ch.keys.length - 1]];
      var x1 = a.left + NODE_W, y1 = a.y, x2 = b.left, y2 = b.y;
      var pts = [{ x: x1, y: y1 }, { x: x1 + 34, y: y1 }];
      for (var i = 1; i < ch.keys.length - 1; i++) {
        var dnode = nodes[ch.keys[i]];
        pts.push({ x: dnode.left + NODE_W / 2, y: dnode.y });
      }
      pts.push({ x: x2 - 34, y: y2 }, { x: x2, y: y2 });
      var bp = basisPath(pts);
      var text = pretty(ch.e.label);
      var box = labelBox(text);
      var gx = x1 + GAP_X / 2, bestS = bp.samples[0];
      bp.samples.forEach(function (s) { if (Math.abs(s.x - gx) < Math.abs(bestS.x - gx)) bestS = s; });
      var item = { e: ch.e, d: bp.d, arrow: true, label: { text: text, x: gx, y: bestS.y, w: box.w, h: box.h } };
      out.push(item);
      (gapLabels["g" + a.ci] = gapLabels["g" + a.ci] || []).push(item.label);
    });

    arcs.forEach(function (e) {
      var a = nodes[e.from], b = nodes[e.to];
      if (!a || !b) return;
      var text = pretty(e.label);
      var box = labelBox(text);
      var d, lx, ly;
      if (a.ci === b.ci) {                              // same column: arc on the right side
        var upper = a.y <= b.y ? a : b, lower = a.y <= b.y ? b : a;
        var xr = a.left + NODE_W, bulge = 46;
        d = "M" + r1(xr) + " " + r1(upper.y) + " C" + r1(xr + bulge) + " " + r1(upper.y) + " " + r1(xr + bulge) + " " + r1(lower.y) + " " + r1(xr) + " " + r1(lower.y);
        lx = xr + bulge * 0.75 + box.w / 2; ly = (upper.y + lower.y) / 2;
        out.push({ e: e, d: d, arrow: false, label: { text: text, x: lx, y: ly, w: box.w, h: box.h } });
      } else {
        var left = a.ci < b.ci ? a : b, right = a.ci < b.ci ? b : a;
        var sx = left.left + NODE_W, sy = left.y, tx = right.left, ty = right.y;
        var pp = basisPath([{ x: sx, y: sy }, { x: sx + 34, y: sy }, { x: tx - 34, y: ty }, { x: tx, y: ty }]);
        var gx2 = sx + GAP_X / 2, bs = pp.samples[0];
        pp.samples.forEach(function (s) { if (Math.abs(s.x - gx2) < Math.abs(bs.x - gx2)) bs = s; });
        var it2 = { e: e, d: pp.d, arrow: e.label !== "ALTERNATIVE", label: { text: text, x: gx2, y: bs.y, w: box.w, h: box.h } };
        out.push(it2);
        (gapLabels["g" + left.ci] = gapLabels["g" + left.ci] || []).push(it2.label);
      }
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
    return (map[le.status] || pretty(le.status)) + (le.progress ? " • " + le.progress : "");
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

  var moved = false;

  function nodeClick(md) {
    if (moved) return;
    var isNovel = md.type === "MANGA" && md.format === "NOVEL";
    if (isNovel) {
      if (S.nv) send("open-novel", { id: md.id });
      return;
    }
    send("open-media", { type: md.type === "ANIME" ? "ANIME" : "MANGA", id: md.id });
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
    S.lay.edges.forEach(function (e) {
      e.pathEl.classList.remove("hl", "dim");
      e.labelEl.classList.remove("hl", "dim");
    });
    Object.keys(S.nodeEls).forEach(function (k) { S.nodeEls[k].classList.remove("dim"); });
  }

  function render(g) {
    S.graph = g;
    var lay = layout(g, S.rootId);
    S.lay = lay;
    S.novelEls = [];
    S.nodeEls = {};

    var stage = $("stage");
    clear(stage);
    stage.style.width = lay.width + "px";
    stage.style.height = lay.height + "px";

    var svg = svgEl("svg", { width: lay.width, height: lay.height });
    var defs = svgEl("defs");
    var mk = svgEl("marker", { id: "arrow", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto" });
    mk.appendChild(svgEl("path", { d: "M0 0L10 5L0 10z", fill: "#6a6a78" }));
    defs.appendChild(mk);
    svg.appendChild(defs);

    lay.edges.forEach(function (e) {
      var p = svgEl("path", { d: e.d, class: "edge" });
      if (e.arrow) p.setAttribute("marker-end", "url(#arrow)");
      svg.appendChild(p);
      e.pathEl = p;
    });
    lay.edges.forEach(function (e) {
      var l = e.label;
      var gEl = svgEl("g", { class: "lbl" });
      gEl.appendChild(svgEl("rect", { x: r1(l.x - l.w / 2), y: r1(l.y - l.h / 2), width: r1(l.w), height: l.h, rx: 10 }));
      var t = svgEl("text", { x: r1(l.x), y: r1(l.y) });
      t.textContent = l.text;
      gEl.appendChild(t);
      svg.appendChild(gEl);
      e.labelEl = gEl;
    });
    stage.appendChild(svg);

    Object.keys(g.nodes).forEach(function (id) {
      var md = g.nodes[id], n = lay.nodes[id];
      var isNovel = md.type === "MANGA" && md.format === "NOVEL";
      var year = md.startDate && md.startDate.year ? String(md.startDate.year) : "Upcoming";
      var img = md.coverImage && md.coverImage.medium;
      var ls = listStatus(md);
      var done = md.mediaListEntry && md.mediaListEntry.status === "COMPLETED";
      var kids = [
        el("div", { class: "gtitle", text: titleOf(md) }),
        el("div", { class: "gmeta", text: (FORMAT_LABEL[md.format] || pretty(md.format) || "") + " • " + year })
      ];
      if (ls) kids.push(el("div", { class: "gmeta list", text: ls }));
      var locked = isNovel && !S.nv;
      var node = el("div", {
        class: "gnode" + (Number(id) === S.rootId ? " current" : "") + (done ? " done" : "") + (locked ? " locked" : ""),
        style: "left:" + n.left + "px;top:" + r1(n.y - NODE_H / 2) + "px;border-color:" + (STATUS_COLOR[md.status] || "#4a89dc"),
        title: titleOf(md) + (locked ? " (install the Novel Viewer extension to open novels)" : ""),
        onclick: function () { nodeClick(md); }
      }, [img ? el("img", { src: img, alt: "", draggable: "false" }) : el("div", { class: "gph" }), el("div", { class: "gtxt" }, kids)]);
      node.addEventListener("mouseenter", function () { highlight(Number(id)); });
      node.addEventListener("mouseleave", unhighlight);
      stage.appendChild(node);
      S.nodeEls[id] = node;
      if (isNovel) S.novelEls.push(node);
    });

    var root = g.nodes[S.rootId];
    $("title").textContent = root ? titleOf(root) : "Chronological order";
    $("subtitle").textContent = Object.keys(g.nodes).length + " related entries" + (g.capped ? " (showing the " + MAX_NODES + " closest)" : "");
    setMsg("");

    var vp = $("viewport");
    var fitK = Math.min(vp.clientWidth / lay.width, vp.clientHeight / lay.height, 1);
    if (fitK >= 0.55) fitAll(); else centerOnRoot(0.85);
  }

  function refreshNovelState() {
    var pill = $("nv");
    pill.textContent = S.nv ? "Novel Viewer detected" : "Novel Viewer not detected";
    pill.classList.toggle("ok", S.nv);
    (S.novelEls || []).forEach(function (n) { n.classList.toggle("locked", !S.nv); });
    if (S.nv) $("notice").classList.add("hidden");
  }

  function buildLegend() {
    var lg = $("legend");
    clear(lg);
    [["Finished", "FINISHED"], ["Releasing", "RELEASING"], ["Not yet released", "NOT_YET_RELEASED"], ["Cancelled", "CANCELLED"], ["Hiatus", "HIATUS"]].forEach(function (l) {
      var i = el("i");
      i.style.background = STATUS_COLOR[l[1]];
      lg.appendChild(el("span", {}, [i, l[0]]));
    });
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
    setMsg("Loading relations...");
    try {
      var g = S.cache[id];
      if (!g) {
        g = await crawl(id, function (n) { if (S.loadingFor === id) setMsg("Loading relations... (" + n + " found)"); });
        Object.keys(g.nodes).forEach(function (k) { S.cache[k] = g; });
      }
      if (S.loadingFor !== id) return;
      render(g);
      refreshNovelState();
    } catch (err) {
      setMsg("Could not load the relations: " + err.message);
    }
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

  // a viewport that fills most of the screen (the page itself grows with its content)
  var screenH = (window.screen && (window.screen.availHeight || window.screen.height)) || 900;
  vp.style.height = clamp(screenH - 300, 460, 900) + "px";

  // ----------------------------------------------------------------- Seanime link
  buildLegend();
  refreshNovelState();
  if (!TOKEN && TOKEN_REASON) console.warn(TOKEN_REASON);

  if (window.webview && typeof window.webview.on === "function") {
    window.webview.on("view", function (v) {
      if (!v) return;
      var nv = !!v.novelViewer;
      if (nv !== S.nv) { S.nv = nv; refreshNovelState(); }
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
    // Reads the AniList token (optional here: it is only used to show your list status).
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

    // ---------------------------------------------------------------- state / page
    // view: what the page shows. novelViewer: is the Novel Viewer plugin alive.
    const view = ctx.state({
      mediaId: null,
      mediaType: null,
      novelViewer: false,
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
      patchView({ nonce: Date.now() });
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
        ctx.screen.navigateTo("/webview", { id: PEER, novel: String(id) });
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

    // ---------------------------------------------------------------- navigation
    // Someone (a button below, or Novel Viewer) asked to see the map of a media.
    ctx.screen.onNavigate((e) => {
      try {
        if (
          e.pathname === "/webview" &&
          e.searchParams &&
          e.searchParams.id === SELF
        ) {
          const id = parseInt(e.searchParams.mediaId, 10);
          if (id) {
            patchView({
              mediaId: id,
              mediaType: e.searchParams.mediaType || null,
              nonce: Date.now(),
            });
            tick();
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
    const buttonStyle = {
      backgroundImage: "url(data:image/svg+xml;base64," + ICON_B64 + ")",
      backgroundRepeat: "no-repeat",
      backgroundPosition: "center",
      backgroundSize: "21.5px 21.5px",
      width: "40px",
      padding: "0",
      paddingInlineStart: "0.5rem",
    };

    function openOrder(media, type) {
      const id = media && media.id;
      if (!id) return;
      if (id >= 2147483648) {
        ctx.toast.error(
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

    const animeButton = ctx.action.newAnimePageButton({
      label: "\u200b",
      intent: "gray-subtle",
      style: buttonStyle,
      tooltipText: "Chronological order",
    });
    animeButton.mount();
    animeButton.onClick((e) => openOrder(e.media, "ANIME"));

    const mangaButton = ctx.action.newMangaPageButton({
      label: "\u200b",
      intent: "gray-subtle",
      style: buttonStyle,
      tooltipText: "Chronological order",
    });
    mangaButton.mount();
    mangaButton.onClick((e) => openOrder(e.media, "MANGA"));

    // ---------------------------------------------------------------- presence
    // Hidden element id "seanime-ext-<plugin id>" with a heartbeat timestamp.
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
          patchView({ novelViewer: alive });
          console.log(TAG, "Novel Viewer", alive ? "detected" : "not detected");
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

    console.log(TAG, "ready");
  });
}
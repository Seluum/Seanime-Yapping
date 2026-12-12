/// <reference path="./plugin.d.ts" />
/// <reference path="./app.d.ts" />
/// <reference path="./core.d.ts" />

/**
 * Novel Viewer - full-page Seanime plugin (v3)
 *
 * Adds a "Novels" button to the Seanime sidebar. It opens a full-page screen (a webview) with:
 *   - Search:   title, sort, status, origin, genres, tags, year, score, adult, hide-what-I-have
 *   - My List:  your AniList novels, with status chips, search and sort
 *   - Details:  info, tags, rankings, credits, characters, staff, relations, recommendations
 *   - Editing:  status, chapters, volumes, score, dates, rereads, notes, favorite
 *   - Settings: title language, startup tab, card size, blur 18+, default sort/origin, ...
 *
 * The page talks to AniList directly with your AniList token. Settings, custom links, the tag cache
 * and the last session are saved by this plugin ($storage), because the page itself is sandboxed.
 *
 * Link with the "Chronological Order" plugin: the details page always has a "Chronological Order"
 * button (and "Next"). They open that plugin, so they only do something when it is installed.
 * Novels clicked in its map open here.
 *
 * Manifest "plugin" block:
 *   "permissions": {
 *     "scopes": ["storage", "database", "anilist-token"],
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
    const STORE_KEYS = ["settings", "links", "tags", "session"];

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
:root{--card-min:160px}
.top{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:16px;height:50px;padding:0 20px;background:rgba(9,9,11,.82);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.top::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,rgba(124,108,242,.55),transparent);opacity:.7;pointer-events:none}
.brand{font-weight:700;font-size:15px;letter-spacing:-.01em}
.top nav{display:flex;gap:2px;padding:3px;background:var(--panel);border:1px solid var(--line);border-radius:10px}
.tab{display:inline-flex;align-items:center;height:26px;padding:0 13px;background:none;border:0;border-radius:7px;cursor:pointer;color:var(--muted);font-weight:500;transition:background var(--ease),color var(--ease)}
.tab:hover{color:var(--text)}
.tab.active{background:var(--panel3);color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 1px 3px rgba(0,0,0,.45)}
.notice{margin:14px 20px 0}
.error{margin:14px 20px 0;padding:9px 12px;border-radius:var(--r);background:rgba(240,97,109,.1);border:1px solid rgba(240,97,109,.28);color:#ffb0b6}
.layout{display:grid;grid-template-columns:272px 1fr;gap:20px;padding:18px 20px 40px}
.layout.nofilters{grid-template-columns:1fr}
.layout.nofilters .filters{display:none}
@media(max-width:900px){.layout{grid-template-columns:1fr}}
.filters{background:var(--panel);border:1px solid var(--line);border-radius:var(--r2);padding:12px;align-self:start;display:flex;flex-direction:column;gap:11px;overflow-y:auto}
.lbl{display:block;font-size:10.5px;color:var(--faint);margin-bottom:4px;text-transform:uppercase;letter-spacing:.07em;font-weight:600}
.row{display:flex;gap:8px;align-items:center}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.fold{border:1px solid var(--line);border-radius:var(--r);padding:0 10px;background:rgba(255,255,255,.015)}
.fold summary{cursor:pointer;padding:8px 0;font-weight:600;font-size:12px;color:var(--muted);list-style:none;display:flex;align-items:center;justify-content:space-between}
.fold summary::-webkit-details-marker{display:none}
.fold summary::after{content:"+";color:var(--faint);font-weight:400;font-size:15px}
.fold[open] summary::after{content:"-"}
.fold[open] summary{margin-bottom:8px;color:var(--text)}
.fold > div,.fold > input{margin-bottom:10px}
.check{display:flex;gap:8px;align-items:center;cursor:pointer;color:var(--muted)}
.check:hover{color:var(--text)}
.rhead{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.rhead .grow{flex:1}
.pager-inline{display:flex;gap:8px;align-items:center}
.extlink{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--card-min),1fr));gap:18px 14px}
.card{cursor:pointer;transition:transform .15s}
.card:hover{transform:translateY(-3px)}
.card:hover .cover{border-color:var(--brand);box-shadow:0 8px 26px rgba(0,0,0,.55),0 0 0 1px rgba(124,108,242,.35)}
.card.done .cover,.card.done .info{opacity:.55}
.cover{position:relative;aspect-ratio:2/3;background:var(--panel2);border-radius:10px;overflow:hidden;border:1px solid var(--line);transition:border-color var(--ease),box-shadow var(--ease)}
.cover img{width:100%;height:100%;object-fit:cover;display:block;transition:filter .15s}
.blur-adult .cover.adult img{filter:blur(16px)}
.blur-adult .cover.adult:hover img{filter:none}
.dot{position:absolute;left:8px;top:8px;width:10px;height:10px;border-radius:50%;border:2px solid rgba(0,0,0,.7);box-shadow:0 0 8px rgba(0,0,0,.6)}
.pbar{position:absolute;left:0;right:0;bottom:0;height:3px;background:rgba(0,0,0,.6)}
.pbar i{display:block;height:100%}
.info{padding:8px 2px 0}
.title{font-weight:600;font-size:13px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.alt{color:var(--muted);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta{color:var(--muted);font-size:11.5px;margin-top:2px}
.stat{font-size:11.5px;margin-top:2px;font-weight:600}
.hint{color:var(--muted);padding:34px;text-align:center;grid-column:1/-1}
.pager{display:flex;gap:12px;align-items:center;justify-content:center;margin-top:22px}
.page{padding:18px 20px 40px}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:16px}
.bar .grow{flex:1}
.bar input[type=text]{width:220px}
.bar select{width:auto}
.hero{position:relative;overflow:hidden}
.hero-bg{position:absolute;inset:0;background-size:cover;background-position:center 25%;opacity:.5}
.hero-bg.blur{filter:blur(28px);transform:scale(1.2);opacity:.35}
.hero-fade{position:absolute;inset:0;background:linear-gradient(to bottom,rgba(9,9,11,.3) 0%,rgba(9,9,11,.8) 62%,var(--bg) 100%)}
.hero-inner{position:relative;padding:14px 20px 24px}
.d-head{display:flex;gap:24px;margin-top:16px;flex-wrap:wrap}
.d-cover{width:210px;border-radius:var(--r2);border:1px solid var(--line2);box-shadow:0 14px 44px rgba(0,0,0,.65);background:var(--panel2);align-self:flex-start}
.d-cover.adult{transition:filter .15s}
.blur-adult .d-cover.adult{filter:blur(18px)}
.blur-adult .d-cover.adult:hover{filter:none}
.d-main{flex:1;min-width:320px}
.d-side{width:300px;flex-shrink:0;display:flex;flex-direction:column;gap:10px}
@media(max-width:1250px){.d-side{width:100%}}
h1{margin:0 0 4px;font-size:30px;line-height:1.12;letter-spacing:-.02em;font-weight:800}
h2{font-size:17px;font-weight:700;margin:26px 0 12px;letter-spacing:-.01em}
h3{font-size:10.5px;margin:0 0 8px;text-transform:uppercase;letter-spacing:.08em;color:var(--faint);font-weight:700}
.subtitle{font-size:16px;font-weight:600;color:var(--muted)}
.credits{margin-top:8px;color:#c4c4d0}
.metarow{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:14px;font-size:13px}
.metarow strong{font-size:15px}
.metarow .sep{width:1px;height:16px;background:var(--line2)}
.status-btn{height:28px;padding:0 10px;background:var(--brand-soft);border-color:rgba(124,108,242,.4);color:#fff}
.status-btn:hover{background:rgba(124,108,242,.26);border-color:var(--brand)}
.status-btn.primary{background:var(--brand2);border-color:transparent}
.status-btn.primary:hover{background:var(--brand)}
.sdot{width:8px;height:8px;border-radius:50%;flex:none;display:inline-block}
.facts{margin-top:10px;color:var(--muted);display:flex;flex-wrap:wrap;font-size:12px}
.fact + .fact::before{content:"•";margin:0 8px;opacity:.4}
.genrerow{margin-top:10px;display:flex;flex-wrap:wrap;gap:4px 12px;color:var(--muted);font-weight:500;align-items:center}
.score{color:var(--green);font-weight:700}
.desc{margin-top:12px;max-width:900px;color:#c4c4d0;white-space:pre-wrap}
.desc.clamp{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.linklike{background:none;border:0;color:var(--brand);cursor:pointer;padding:0;margin-top:6px;font-weight:500}
.linklike:hover{text-decoration:underline}
.panel{background:rgba(255,255,255,.03);border:1px solid var(--line);border-radius:var(--r2);padding:14px;margin-top:16px;display:flex;flex-direction:column;gap:12px}
.side-card{background:rgba(10,10,13,.55);backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:var(--r2);padding:12px}
.rank{margin-bottom:3px}
.rank b{color:var(--amber)}
.tagrow{display:flex;flex-wrap:wrap;gap:5px}
.tag{padding:2px 9px;border-radius:999px;background:rgba(255,255,255,.04);border:1px solid var(--line);font-size:11.5px}
.tag.spoiler{border-style:dashed;color:#e6b3ff}
.tag em{font-style:normal;color:var(--muted);margin-left:4px}
.stepper{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.stepper .lab{min-width:70px;color:var(--muted)}
.stepper input{width:70px;text-align:center}
.pills{display:flex;flex-wrap:wrap;gap:4px}
.pill{min-width:30px;text-align:center;padding:3px 7px;border-radius:7px;background:var(--panel2);border:1px solid var(--line);cursor:pointer;font-size:11.5px;user-select:none;transition:background var(--ease),border-color var(--ease)}
.pill:hover{border-color:var(--brand)}
.pill.on{background:var(--brand2);border-color:transparent;color:#fff}
.pill.upto{background:var(--brand-soft);border-color:rgba(124,108,242,.3)}
.form{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.section{padding:0 20px 48px}
.chars{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px 24px}
.prow{display:flex;gap:12px;align-items:center}
.prow img,.pph{width:64px;height:64px;border-radius:8px;object-fit:cover;background:var(--panel2);flex-shrink:0;display:block}
.pph{display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;color:#fff}
.pname{font-weight:600;font-size:14px}
.psub{color:var(--muted);font-size:12px}
.prole{color:var(--faint);font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-top:2px}
.relgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:18px 14px}
.reltag{position:absolute;right:0;top:0;padding:4px 10px;border-bottom-left-radius:9px;background:rgba(0,0,0,.82);font-weight:700;font-size:11.5px}
.setgroup{max-width:860px;display:flex;flex-direction:column;gap:2px;margin-bottom:24px}
.setrow{display:flex;gap:18px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:11px 14px;border:1px solid var(--line);border-radius:var(--r2);background:var(--panel);margin-bottom:6px}
.setrow .t{font-weight:600}
.setrow .d{color:var(--muted);font-size:12px;max-width:520px}
.setrow.col{flex-direction:column;align-items:stretch}
.ta{min-height:90px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px}
.modal{max-width:560px;padding:0;overflow:hidden}
.mhead{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line)}
.mtitle{font-size:15px;font-weight:700}
.mbody{display:flex;flex-direction:column;gap:14px;padding:16px;max-height:calc(100vh - 220px);overflow-y:auto}
.mfoot{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 16px;border-top:1px solid var(--line);background:rgba(255,255,255,.02)}
.btn.fav.on svg{color:#ff6b8b}
</style>
</head>
<body>
<header class="top">
  <div class="brand brand-mark">Novels</div>
  <nav>
    <button id="tab-list" class="tab">My List</button>
    <button id="tab-search" class="tab active">Search</button>
    <button id="tab-settings" class="tab">Settings</button>
  </nav>
</header>
<div id="notice" class="notice hidden"></div>
<div id="error" class="error hidden"></div>

<main id="view-search" class="layout">
  <aside id="filters" class="filters">
    <div>
      <span class="lbl">Title</span>
      <input id="q" type="text" placeholder="Search novels..." autocomplete="off">
    </div>
    <div class="row">
      <button id="btn-search" class="btn primary" style="flex:1">Search</button>
      <button id="btn-reset" class="btn">Reset</button>
    </div>
    <div class="row2">
      <div>
        <span class="lbl">Sort by</span>
        <select id="sort"></select>
      </div>
      <div>
        <span class="lbl">Status</span>
        <select id="status"></select>
      </div>
    </div>
    <div>
      <span class="lbl">Origin</span>
      <div id="origin-pills" class="chips"></div>
    </div>
    <details class="fold">
      <summary>Genres</summary>
      <div id="genre-chips" class="chips"></div>
    </details>
    <details class="fold">
      <summary>Tags</summary>
      <input id="tag-input" type="text" list="tag-list" placeholder="Type to add a tag..." autocomplete="off">
      <datalist id="tag-list"></datalist>
      <div id="tag-chips" class="chips"></div>
    </details>
    <details class="fold">
      <summary>Year and score</summary>
      <div class="row2" style="margin-bottom:8px">
        <input id="year-from" type="number" placeholder="Year from" min="1900" max="2100">
        <input id="year-to" type="number" placeholder="Year to" min="1900" max="2100">
      </div>
      <div class="row2">
        <input id="score-min" type="number" placeholder="Min score" min="0" max="100">
        <input id="score-max" type="number" placeholder="Max score" min="0" max="100">
      </div>
    </details>
    <label class="check"><input id="adult" type="checkbox"> Include adult content</label>
    <label class="check"><input id="hide-mine" type="checkbox"> Hide novels already in My List</label>
  </aside>
  <section>
    <div class="rhead">
      <button id="filters-toggle" class="btn sm">Hide filters</button>
      <span id="results-count" class="sub grow"></span>
      <div id="pager-top" class="pager-inline"></div>
    </div>
    <div id="grid" class="grid"><div class="hint">Loading...</div></div>
    <div id="pager" class="pager"></div>
  </section>
</main>

<main id="view-list" class="page hidden">
  <div id="list-bar" class="bar">
    <div id="list-chips" class="chips"></div>
    <span class="grow"></span>
    <input id="list-q" type="text" placeholder="Search my list..." autocomplete="off">
    <select id="list-sort"></select>
  </div>
  <div id="list-grid" class="grid"></div>
</main>

<main id="view-settings" class="page hidden"></main>

<div id="view-detail" class="hidden"></div>

<script>
(function () {
  "use strict";

  var ANILIST = "https://graphql.anilist.co";
  var TOKEN = __ANILIST_TOKEN__;
  var TOKEN_REASON = __TOKEN_REASON__;
  var BOOT_RAW = __BOOT__;
  var PER_PAGE = 30;
  var NL = String.fromCharCode(10);
  var NO_TOKEN = "No AniList token is available. Search still works, but My List and editing need an AniList login in Seanime and the 'database' + 'anilist-token' permissions granted to this extension (Extensions page)." + (TOKEN_REASON ? " Details: " + TOKEN_REASON : "");

  var GENRES = ["Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror", "Mahou Shoujo", "Mecha", "Music", "Mystery", "Psychological", "Romance", "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Thriller"];
  var SORTS = [["POPULARITY_DESC", "Popularity"], ["SCORE_DESC", "Average score"], ["TRENDING_DESC", "Trending"], ["START_DATE_DESC", "Newest"], ["START_DATE", "Oldest"], ["TITLE_ROMAJI", "Title (A-Z)"], ["SEARCH_MATCH", "Best match (needs a title)"]];
  var MEDIA_STATUS = [["", "Any status"], ["FINISHED", "Finished"], ["RELEASING", "Releasing"], ["NOT_YET_RELEASED", "Not yet released"], ["CANCELLED", "Cancelled"], ["HIATUS", "Hiatus"]];
  var ORIGINS = [["", "All"], ["JP", "JP"], ["KR", "KR"], ["CN", "CN"], ["TW", "TW"]];
  var LIST_STATUS = [["CURRENT", "Reading"], ["PLANNING", "Plan to read"], ["COMPLETED", "Completed"], ["PAUSED", "Paused"], ["DROPPED", "Dropped"]];
  var LIST_LABEL = { CURRENT: "Reading", PLANNING: "Plan to read", COMPLETED: "Completed", PAUSED: "Paused", DROPPED: "Dropped", REPEATING: "Rereading" };
  var ANIME_LABEL = { CURRENT: "Watching", PLANNING: "Planning", COMPLETED: "Completed", PAUSED: "Paused", DROPPED: "Dropped", REPEATING: "Rewatching" };
  var STATUS_COLOR = { CURRENT: "#4ade80", PLANNING: "#60a5fa", COMPLETED: "#a78bfa", PAUSED: "#fbbf24", DROPPED: "#f87171", REPEATING: "#22d3ee" };
  var STATUS_ORDER = { CURRENT: 0, REPEATING: 1, PAUSED: 2, PLANNING: 3, COMPLETED: 4, DROPPED: 5 };
  var LIST_SORTS = [["title", "Title A-Z"], ["avg", "Average score"], ["myscore", "My score"], ["progress", "Progress"], ["status", "Status"], ["updated", "Recently updated"]];
  var CARD_MIN = { compact: 130, normal: 165, large: 210 };
  var DEFAULT_SETTINGS = { titleLang: "romaji", startTab: "list", cardSize: "normal", blurAdult: false, listSort: "title", origin: "", autoComplete: false, quickStep: 5, spoilerTags: "hidden" };
  var ICON_ORDER = '<svg viewBox="0 0 48 48" width="18" height="18" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M8 12h12M8 24h30M8 36h20"/><circle cx="32" cy="12" r="4.5" fill="currentColor" stroke="none"/><circle cx="40" cy="36" r="4.5" fill="currentColor" stroke="none"/></svg>';
  var ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  var ICON_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  var ICON_HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.8l8.8-8.8a5.2 5.2 0 0 0 0-7.4z"/></svg>';
  var ICON_HEART_ON = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.8l8.8-8.8a5.2 5.2 0 0 0 0-7.4z"/></svg>';
  var ICON_NEXT = '<svg viewBox="0 0 48 48" width="18" height="18" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 24h28M26 12l12 12-12 12"/></svg>';

  // ---------------------------------------------------------------- GraphQL
  // IMPORTANT: optional filters are only sent when they have a value.
  // AniList treats an explicit null as a real filter ("= null") and answers
  // "Illegal operator and value combination".
  var SEARCH_QUERY = "query ($page: Int, $perPage: Int, $search: String, $sort: [MediaSort], $genreIn: [String], $tagIn: [String], $status: MediaStatus, $country: CountryCode, $minScore: Int, $maxScore: Int, $startGreater: FuzzyDateInt, $startLesser: FuzzyDateInt, $adult: Boolean) { Page(page: $page, perPage: $perPage) { pageInfo { total currentPage lastPage hasNextPage } media(type: MANGA, format: NOVEL, search: $search, sort: $sort, genre_in: $genreIn, tag_in: $tagIn, status: $status, countryOfOrigin: $country, averageScore_greater: $minScore, averageScore_lesser: $maxScore, startDate_greater: $startGreater, startDate_lesser: $startLesser, isAdult: $adult) { id format status isAdult averageScore chapters volumes title { romaji english native } coverImage { large medium } startDate { year } } } }";

  var DETAIL_QUERY = "query ($id: Int) { Media(id: $id, type: MANGA) { id siteUrl format status isAdult isFavourite countryOfOrigin genres averageScore popularity chapters volumes source description(asHtml: false) bannerImage title { romaji english native } coverImage { extraLarge large medium } startDate { year month day } endDate { year month day } tags { name rank isMediaSpoiler isGeneralSpoiler } rankings { rank type allTime year season context } mediaListEntry { id status progress progressVolumes score startedAt { year month day } completedAt { year month day } repeat notes } characters(perPage: 12, sort: [ROLE, RELEVANCE]) { edges { role node { id name { full } age image { medium } } } } staff(perPage: 14) { edges { role node { id name { full } image { medium } } } } relations { edges { relationType(version: 2) node { id type format status isAdult averageScore title { romaji english native } coverImage { large medium } startDate { year } mediaListEntry { status } } } } recommendations(perPage: 12, sort: [RATING_DESC]) { nodes { rating mediaRecommendation { id type format status isAdult averageScore title { romaji english native } coverImage { large medium } startDate { year } mediaListEntry { status } } } } } }";

  var LIST_QUERY = "query ($userId: Int, $chunk: Int) { MediaListCollection(userId: $userId, type: MANGA, chunk: $chunk, perChunk: 500) { hasNextChunk lists { entries { id status progress progressVolumes score updatedAt media { id format status isAdult averageScore chapters volumes title { romaji english native } coverImage { large medium } startDate { year } } } } } }";

  var VIEWER_QUERY = "query { Viewer { id name mediaListOptions { scoreFormat } } }";

  var SAVE_MUTATION = "mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int, $progressVolumes: Int, $score: Float, $startedAt: FuzzyDateInput, $completedAt: FuzzyDateInput, $repeat: Int, $notes: String) { SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress, progressVolumes: $progressVolumes, score: $score, startedAt: $startedAt, completedAt: $completedAt, repeat: $repeat, notes: $notes) { id status progress progressVolumes score startedAt { year month day } completedAt { year month day } repeat notes } }";

  var DELETE_MUTATION = "mutation ($id: Int) { DeleteMediaListEntry(id: $id) { deleted } }";

  var FAVOURITE_MUTATION = "mutation ($id: Int) { ToggleFavourite(mangaId: $id) { manga { pageInfo { total } } } }";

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

  // ------------------------------------------------- saved data (via the plugin)
  var BOOT = {};
  try { BOOT = JSON.parse(BOOT_RAW) || {}; } catch (err) { BOOT = {}; }

  function send(name, payload) {
    if (window.webview && typeof window.webview.send === "function") window.webview.send(name, payload);
  }
  function loadStore(key, fallback) {
    try { return BOOT[key] ? JSON.parse(BOOT[key]) : fallback; } catch (err) { return fallback; }
  }
  function persist(key, value) {
    BOOT[key] = JSON.stringify(value);
    send("persist", { key: key, value: BOOT[key] });
  }
  function merge(base, extra) {
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    Object.keys(extra || {}).forEach(function (k) { if (k in base) out[k] = extra[k]; });
    return out;
  }

  // ------------------------------------------------------------------ state
  var settings = merge(DEFAULT_SETTINGS, {});
  var S = {
    started: false,
    pendingEnv: null,
    tab: "search",
    results: [],
    page: 1,
    lastPage: 1,
    total: 0,
    loading: false,
    genres: [],
    tags: [],
    allTags: [],
    origin: "",
    filtersOpen: true,
    myList: null,
    listFilter: "ALL",
    listSort: "title",
    listQuery: "",
    viewerId: null,
    scoreFormat: "POINT_10",
    listFailed: false,
    handledSeq: 0,
    links: {},
    current: null,
    history: [],
    detailCache: {},
    spoilers: false,
    lastCard: null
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

  function isNovel(n) { return n.type === "MANGA" && n.format === "NOVEL"; }

  // titles follow the "Title language" setting
  function titleOf(m) {
    var t = (m && m.title) || {};
    var order = settings.titleLang === "english" ? [t.english, t.romaji, t.native]
      : settings.titleLang === "native" ? [t.native, t.romaji, t.english]
      : [t.romaji, t.english, t.native];
    return order.filter(Boolean)[0] || "Untitled";
  }
  function subtitleOf(m) {
    var t = (m && m.title) || {};
    var main = titleOf(m);
    var cand = settings.titleLang === "romaji" ? [t.english, t.native]
      : settings.titleLang === "english" ? [t.romaji, t.native]
      : [t.romaji, t.english];
    return cand.filter(function (x) { return x && x !== main; })[0] || "";
  }
  function allTitles(m) {
    var t = (m && m.title) || {};
    var seen = {}, out = [];
    [t.romaji, t.english, t.native].forEach(function (x) { if (x && !seen[x]) { seen[x] = true; out.push(x); } });
    return out.join(" / ");
  }

  function listLabel(type, status) {
    var map = type === "ANIME" ? ANIME_LABEL : LIST_LABEL;
    return map[status] || pretty(status);
  }

  function hueOf(name) {
    var h = 0, s = String(name || "?");
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  // picture, or a letter avatar when AniList only has its grey placeholder
  function avatar(name, url) {
    if (url && url.indexOf("/default.") === -1) return el("img", { src: url, alt: name, loading: "lazy" });
    var a = el("div", { class: "pph", text: String(name || "?").charAt(0).toUpperCase() });
    a.style.background = "hsl(" + hueOf(name) + ",45%,32%)";
    return a;
  }

  function copyText(text, btn) {
    var old = btn.textContent;
    function done(ok) {
      btn.textContent = ok ? "Copied ✓" : "Press Ctrl+C: " + text;
      setTimeout(function () { btn.textContent = old; }, ok ? 1600 : 6000);
    }
    function fallback() {
      var ta = el("textarea", { style: "position:fixed;left:-999px;top:0;opacity:0" });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      document.body.removeChild(ta);
      done(ok);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
        return;
      }
    } catch (err) { /* fall through */ }
    fallback();
  }

  function showView(name) {
    $("view-search").classList.toggle("hidden", name !== "search");
    $("view-list").classList.toggle("hidden", name !== "list");
    $("view-settings").classList.toggle("hidden", name !== "settings");
    $("view-detail").classList.toggle("hidden", name !== "detail");
    $("tab-search").classList.toggle("active", S.tab === "search");
    $("tab-list").classList.toggle("active", S.tab === "list");
    $("tab-settings").classList.toggle("active", S.tab === "settings");
  }

  function setTab(name) {
    S.editOpen = false;
    S.tab = name;
    S.current = null;
    S.history = [];
    showView(name);
    if (name === "list") { renderList(); if (TOKEN && !S.myList && !S.listFailed) refreshList(); }
    if (name === "settings") renderSettings();
    saveSession();
  }

  // ------------------------------------------------------ session (tab, filters)
  var sessionTimer = null;
  function currentSession() {
    return {
      at: Date.now(), tab: S.tab, page: S.page,
      q: $("q").value, sort: $("sort").value, status: $("status").value,
      genres: S.genres, tags: S.tags, origin: S.origin,
      yf: $("year-from").value, yt: $("year-to").value, smin: $("score-min").value, smax: $("score-max").value,
      adult: $("adult").checked, hideMine: $("hide-mine").checked, filtersOpen: S.filtersOpen,
      listFilter: S.listFilter, listSort: S.listSort, listQuery: S.listQuery
    };
  }
  function saveSession() {
    if (!S.started) return;
    clearTimeout(sessionTimer);
    sessionTimer = setTimeout(function () { persist("session", currentSession()); }, 500);
  }
  function restoreSession(ss) {
    $("q").value = ss.q || "";
    if (ss.sort) $("sort").value = ss.sort;
    if (ss.status !== undefined) $("status").value = ss.status;
    S.genres = ss.genres || [];
    S.tags = ss.tags || [];
    S.origin = ss.origin || "";
    $("year-from").value = ss.yf || "";
    $("year-to").value = ss.yt || "";
    $("score-min").value = ss.smin || "";
    $("score-max").value = ss.smax || "";
    $("adult").checked = !!ss.adult;
    $("hide-mine").checked = !!ss.hideMine;
    S.filtersOpen = ss.filtersOpen !== false;
    S.listFilter = ss.listFilter || "ALL";
    S.listSort = ss.listSort || settings.listSort;
    S.listQuery = ss.listQuery || "";
  }

  // --------------------------------------------------------------- settings
  function applySettings() {
    document.documentElement.style.setProperty("--card-min", (CARD_MIN[settings.cardSize] || 165) + "px");
    document.body.classList.toggle("blur-adult", !!settings.blurAdult);
  }
  function saveSettings() {
    persist("settings", settings);
    applySettings();
  }

  function seg(key, options) {
    var box = el("div", { class: "chips" });
    options.forEach(function (o) {
      box.appendChild(el("span", {
        class: "chip" + (settings[key] === o[0] ? " on" : ""),
        text: o[1],
        onclick: function () {
          settings[key] = o[0];
          saveSettings();
          if (key === "origin") { S.origin = o[0]; renderOriginPills(); }
          if (key === "listSort") { S.listSort = o[0]; $("list-sort").value = o[0]; }
          renderSettings();
          renderGrid();
          renderList();
          if (S.current) renderDetail();
        }
      }));
    });
    return box;
  }

  function setRow(title, desc, control) {
    return el("div", { class: "setrow" }, [
      el("div", {}, [el("div", { class: "t", text: title }), el("div", { class: "d", text: desc })]),
      control
    ]);
  }

  function renderSettings() {
    var box = $("view-settings");
    clear(box);
    var g = el("div", { class: "setgroup" });
    g.appendChild(el("h2", { text: "Settings", style: "margin-top:0" }));

    g.appendChild(setRow("Title language", "Main title on cards and pages. The other titles show underneath.",
      seg("titleLang", [["romaji", "Romaji"], ["english", "English"], ["native", "Native"]])));
    g.appendChild(setRow("Default startup tab", "Tab that opens first (Search when you have no AniList token).",
      seg("startTab", [["list", "My List"], ["search", "Search"]])));
    g.appendChild(setRow("Card size", "Size of the posters in Search and My List.",
      seg("cardSize", [["compact", "Compact"], ["normal", "Normal"], ["large", "Large"]])));
    g.appendChild(setRow("Blur 18+ covers", "Blurs the cover of adult entries until you hover it.",
      seg("blurAdult", [[true, "On"], [false, "Off"]])));
    g.appendChild(setRow("Default My List sort", "Order used when My List opens.",
      seg("listSort", LIST_SORTS.slice(0, 5))));
    g.appendChild(setRow("Default search origin", "Country of origin selected when Search opens.",
      seg("origin", ORIGINS)));
    g.appendChild(setRow("Auto-complete at the last volume / chapter", "Sets the status to Completed when progress reaches a known total.",
      seg("autoComplete", [[true, "On"], [false, "Off"]])));
    g.appendChild(setRow("Quick-step amount", "Size of the extra step button next to the chapter counter.",
      seg("quickStep", [[5, "+5"], [10, "+10"], [25, "+25"]])));
    g.appendChild(setRow("Spoiler tags", "Whether spoiler tags start hidden or visible on a novel page.",
      seg("spoilerTags", [["hidden", "Hidden"], ["visible", "Visible"]])));

    g.appendChild(el("h2", { text: "Data", style: "font-size:20px" }));

    var tagMsg = el("span", { class: "sub" });
    var refreshTags = el("button", { class: "btn", text: "Refresh tag cache" });
    refreshTags.addEventListener("click", function () {
      persist("tags", { ts: 0, list: [] });
      tagMsg.textContent = "Loading...";
      loadTags(true).then(function () { tagMsg.textContent = S.allTags.length + " tags loaded."; });
    });
    g.appendChild(setRow("Tag cache", "Tag names for the Search autocomplete are kept for 7 days.", el("div", { class: "row" }, [refreshTags, tagMsg])));

    var resetBtn = el("button", { class: "btn danger", text: "Reset settings" });
    resetBtn.addEventListener("click", function () {
      settings = merge(DEFAULT_SETTINGS, {});
      saveSettings();
      S.origin = settings.origin;
      S.listSort = settings.listSort;
      $("list-sort").value = S.listSort;
      renderOriginPills();
      renderSettings();
      renderGrid();
      renderList();
    });
    g.appendChild(setRow("Reset settings", "Restores every option above to its default.", resetBtn));
    box.appendChild(g);
  }

  // ---------------------------------------------------------------- filters
  function renderOriginPills() {
    var box = $("origin-pills");
    clear(box);
    ORIGINS.forEach(function (o) {
      box.appendChild(el("span", {
        class: "chip" + (S.origin === o[0] ? " on" : ""),
        text: o[1],
        onclick: function () { S.origin = o[0]; renderOriginPills(); saveSession(); }
      }));
    });
  }

  function renderGenreChips() {
    Array.prototype.forEach.call($("genre-chips").children, function (c) {
      c.classList.toggle("on", S.genres.indexOf(c.textContent) !== -1);
    });
  }

  function applyFiltersOpen() {
    $("view-search").classList.toggle("nofilters", !S.filtersOpen);
    $("filters-toggle").textContent = S.filtersOpen ? "Hide filters" : "Show filters";
  }

  function buildFilters() {
    SORTS.forEach(function (s) { $("sort").appendChild(el("option", { value: s[0], text: s[1] })); });
    MEDIA_STATUS.forEach(function (s) { $("status").appendChild(el("option", { value: s[0], text: s[1] })); });

    GENRES.forEach(function (g) {
      var chip = el("span", { class: "chip", text: g });
      chip.addEventListener("click", function () {
        var i = S.genres.indexOf(g);
        if (i === -1) S.genres.push(g); else S.genres.splice(i, 1);
        chip.classList.toggle("on", i === -1);
        saveSession();
      });
      $("genre-chips").appendChild(chip);
    });

    $("tag-input").addEventListener("change", addTagFromInput);
    $("adult").addEventListener("change", function () { fillTagList(); saveSession(); });
    $("hide-mine").addEventListener("change", function () { renderGrid(); saveSession(); });
    ["sort", "status", "year-from", "year-to", "score-min", "score-max"].forEach(function (id) {
      $(id).addEventListener("change", saveSession);
    });
    $("btn-search").addEventListener("click", function () { doSearch(1); });
    $("btn-reset").addEventListener("click", resetFilters);
    $("q").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") doSearch(1);
    });
    $("filters-toggle").addEventListener("click", function () {
      S.filtersOpen = !S.filtersOpen;
      applyFiltersOpen();
      saveSession();
    });

    // the filter panel scrolls on its own so it never gets taller than the screen
    var screenH = (window.screen && (window.screen.availHeight || window.screen.height)) || 900;
    $("filters").style.maxHeight = Math.max(380, Math.min(screenH - 220, 900)) + "px";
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
          saveSession();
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
      saveSession();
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

  // tag names are cached for 7 days (saved by the plugin)
  async function loadTags(force) {
    var cached = loadStore("tags", null);
    if (!force && cached && cached.list && cached.list.length && Date.now() - cached.ts < 7 * 86400000) {
      S.allTags = cached.list;
      fillTagList();
      return;
    }
    try {
      var d = await gql("query { MediaTagCollection { name isAdult } }");
      S.allTags = d.MediaTagCollection || [];
      persist("tags", { ts: Date.now(), list: S.allTags });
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
    $("hide-mine").checked = false;
    $("tag-input").value = "";
    S.genres = [];
    S.tags = [];
    S.origin = settings.origin || "";
    renderGenreChips();
    renderTagChips();
    renderOriginPills();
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
    if (S.origin) v.country = S.origin;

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
    saveSession();
  }

  // progress shown on cards: "Ch. 0 / ?" when the total is not known yet
  function progressText(m, entry) {
    var text = "Ch. " + (entry.progress || 0) + " / " + (m.chapters ? m.chapters : "?");
    text += " • Vol. " + (entry.progressVolumes || 0) + " / " + (m.volumes ? m.volumes : "?");
    return text;
  }

  function progressPct(m, entry) {
    if (m.chapters) return Math.min(100, Math.round(((entry.progress || 0) / m.chapters) * 100));
    if (m.volumes) return Math.min(100, Math.round(((entry.progressVolumes || 0) / m.volumes) * 100));
    return 0;
  }

  // Poster card. Status is a small dot + a thin bar; the poster itself stays clean.
  function card(m, entry) {
    var t = titleOf(m);
    var cover = el("div", { class: "cover" + (m.isAdult ? " adult" : "") });
    var url = m.coverImage && (m.coverImage.large || m.coverImage.medium);
    if (url) cover.appendChild(el("img", { src: url, alt: t, loading: "lazy" }));
    if (entry) {
      var dot = el("span", { class: "dot", title: LIST_LABEL[entry.status] || entry.status });
      dot.style.background = STATUS_COLOR[entry.status] || "#888";
      cover.appendChild(dot);
      var pct = progressPct(m, entry);
      if (pct > 0) {
        var bar = el("i");
        bar.style.width = pct + "%";
        bar.style.background = STATUS_COLOR[entry.status] || "#888";
        cover.appendChild(el("div", { class: "pbar" }, [bar]));
      }
    }

    var meta = [];
    if (m.startDate && m.startDate.year) meta.push(String(m.startDate.year));
    if (m.averageScore) meta.push(m.averageScore + "%");

    var kids = [el("div", { class: "title", text: t })];
    var sub = subtitleOf(m);
    if (sub) kids.push(el("div", { class: "alt", text: sub }));
    kids.push(el("div", { class: "meta", text: meta.join(" • ") }));
    if (entry) {
      kids.push(el("div", { class: "meta", text: progressText(m, entry) }));
      var st = el("div", { class: "stat", text: LIST_LABEL[entry.status] || entry.status });
      st.style.color = STATUS_COLOR[entry.status] || "#aaa";
      kids.push(st);
    }

    return el("div", {
      class: "card",
      "data-id": String(m.id),
      title: allTitles(m),
      onclick: function () { S.lastCard = m.id; openDetail(m.id); }
    }, [cover, el("div", { class: "info" }, kids)]);
  }

  function pagerButtons(box) {
    box.appendChild(el("button", {
      class: "btn sm", text: "← Prev", disabled: S.page <= 1,
      onclick: function () { doSearch(S.page - 1); }
    }));
    box.appendChild(el("span", { class: "sub", text: "Page " + S.page + " of " + S.lastPage }));
    box.appendChild(el("button", {
      class: "btn sm", text: "Next →", disabled: S.page >= S.lastPage,
      onclick: function () { doSearch(S.page + 1); }
    }));
  }

  function renderGrid() {
    var grid = $("grid");
    var pager = $("pager");
    var top = $("pager-top");
    clear(grid);
    clear(pager);
    clear(top);

    if (S.loading) {
      $("results-count").textContent = "";
      grid.appendChild(el("div", { class: "hint", text: "Loading..." }));
      return;
    }
    var hide = $("hide-mine").checked && S.myList;
    var shown = S.results.filter(function (m) { return !(hide && S.myList[m.id]); });
    var hidden = S.results.length - shown.length;
    $("results-count").textContent = S.total + " results" + (hidden ? " • " + hidden + " hidden (already in your list)" : "");

    if (!shown.length) {
      grid.appendChild(el("div", { class: "hint", text: S.results.length ? "Everything on this page is already in your list." : "No novels found." }));
    } else {
      shown.forEach(function (m) {
        grid.appendChild(card(m, S.myList ? S.myList[m.id] : null));
      });
    }
    if (S.results.length) {
      pagerButtons(pager);
      pagerButtons(top);
    }
  }

  // ---------------------------------------------------------------- my list
  async function ensureViewer() {
    if (S.viewerId || !TOKEN) return;
    var v = await gql(VIEWER_QUERY);
    S.viewerId = v.Viewer.id;
    if (v.Viewer.mediaListOptions && v.Viewer.mediaListOptions.scoreFormat) {
      S.scoreFormat = v.Viewer.mediaListOptions.scoreFormat;
      if (S.current) renderDetail();
    }
  }

  async function loadMyList() {
    if (!TOKEN) throw new Error(NO_TOKEN);
    await ensureViewer();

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

  function buildListBar() {
    LIST_SORTS.forEach(function (s) { $("list-sort").appendChild(el("option", { value: s[0], text: s[1] })); });
    $("list-sort").addEventListener("change", function () { S.listSort = $("list-sort").value; renderList(); saveSession(); });
    $("list-q").addEventListener("input", function () { S.listQuery = $("list-q").value; renderList(); saveSession(); });
  }

  function sortEntries(list) {
    var by = S.listSort;
    var name = function (e) { return titleOf(e.media).toLowerCase(); };
    list.sort(function (a, b) {
      var r = 0;
      if (by === "avg") r = (b.media.averageScore || 0) - (a.media.averageScore || 0);
      else if (by === "myscore") r = (b.score || 0) - (a.score || 0);
      else if (by === "progress") r = progressPct(b.media, b) - progressPct(a.media, a) || (b.progress || 0) - (a.progress || 0);
      else if (by === "status") r = (STATUS_ORDER[a.status] || 0) - (STATUS_ORDER[b.status] || 0);
      else if (by === "updated") r = (b.updatedAt || 0) - (a.updatedAt || 0);
      return r || name(a).localeCompare(name(b));
    });
  }

  function renderList() {
    var chipsBox = $("list-chips");
    var grid = $("list-grid");
    clear(chipsBox);
    clear(grid);
    $("list-q").value = S.listQuery;
    $("list-sort").value = S.listSort;

    if (!TOKEN) {
      grid.appendChild(el("div", { class: "hint", text: NO_TOKEN }));
      return;
    }
    if (!S.myList) {
      if (S.listFailed) {
        chipsBox.appendChild(el("span", { class: "chip", text: "↻ Refresh", onclick: refreshList }));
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
      if (n === 0 && f[0] !== "ALL") return;           // empty statuses are hidden
      chipsBox.appendChild(el("span", {
        class: "chip" + (S.listFilter === f[0] ? " on" : ""),
        text: f[1] + " (" + n + ")",
        onclick: function () { S.listFilter = f[0]; renderList(); saveSession(); }
      }));
    });
    chipsBox.appendChild(el("span", { class: "chip", text: "↻ Refresh", onclick: refreshList }));

    var q = S.listQuery.trim().toLowerCase();
    var shown = entries.filter(function (e) {
      if (S.listFilter !== "ALL" && e.status !== S.listFilter) return false;
      if (!q) return true;
      return (allTitles(e.media) + " " + titleOf(e.media)).toLowerCase().indexOf(q) !== -1;
    });
    sortEntries(shown);

    if (!shown.length) {
      grid.appendChild(el("div", { class: "hint", text: entries.length ? "Nothing matches." : "No novels in your list yet." }));
      return;
    }
    shown.forEach(function (e) { grid.appendChild(card(e.media, e)); });
  }

  // ----------------------------------------------------------------- detail
  function backFromDetail() {
    S.editOpen = false;
    if (S.history.length) {
      var prev = S.history.pop();
      openDetail(prev, true);
      return;
    }
    S.current = null;
    showView(S.tab);
    restoreScroll();
  }

  // bring the card we came from back into view (the page scrolls inside Seanime)
  function restoreScroll() {
    if (!S.lastCard) return;
    var gridId = S.tab === "list" ? "list-grid" : "grid";
    var target = document.querySelector("#" + gridId + ' .card[data-id="' + S.lastCard + '"]');
    if (target) {
      try { target.scrollIntoView({ block: "center" }); } catch (err) { /* ignore */ }
    }
  }

  async function openDetail(id, fromBack) {
    S.editOpen = false;
    showError("");
    if (!fromBack && S.current && S.current.id !== id) S.history.push(S.current.id);
    showView("detail");
    var box = $("view-detail");
    window.scrollTo(0, 0);
    try { box.scrollIntoView(); } catch (err) { /* ignore */ }
    try {
      var cached = S.detailCache[id];
      if (!cached || Date.now() - cached.at > 300000) {
        clear(box);
        box.appendChild(el("div", { class: "hint", text: "Loading..." }));
        var d = await gql(DETAIL_QUERY, { id: id });
        cached = { at: Date.now(), media: d.Media };
        S.detailCache[id] = cached;
      }
      S.current = cached.media;
      S.spoilers = settings.spoilerTags === "visible";
      renderDetail();
    } catch (err) {
      showError("Could not load novel: " + err.message);
      S.current = null;
      S.history = [];
      showView(S.tab);
    }
  }

  function applyEntry(m, e) {
    m.mediaListEntry = {
      id: e.id, status: e.status, progress: e.progress, progressVolumes: e.progressVolumes,
      score: e.score, startedAt: e.startedAt, completedAt: e.completedAt, repeat: e.repeat, notes: e.notes
    };
    if (S.myList) {
      S.myList[m.id] = {
        id: e.id, status: e.status, progress: e.progress, progressVolumes: e.progressVolumes,
        score: e.score, updatedAt: Math.floor(Date.now() / 1000), media: m
      };
    }
  }

  async function save(fields) {
    var m = S.current;
    showError("");
    var entry = m.mediaListEntry;
    var vars = { mediaId: m.id };
    Object.keys(fields).forEach(function (k) { vars[k] = fields[k]; });
    // auto-complete when the last known chapter / volume is reached
    if (settings.autoComplete && vars.status === undefined) {
      if ((vars.progress !== undefined && m.chapters && vars.progress >= m.chapters) ||
          (vars.progressVolumes !== undefined && m.volumes && vars.progressVolumes >= m.volumes)) {
        vars.status = "COMPLETED";
      }
    }
    if (!entry && vars.status === undefined) vars.status = "CURRENT";
    try {
      var d = await gql(SAVE_MUTATION, vars);
      applyEntry(m, d.SaveMediaListEntry);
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

  async function toggleFavourite() {
    var m = S.current;
    showError("");
    try {
      await gql(FAVOURITE_MUTATION, { id: m.id });
      m.isFavourite = !m.isFavourite;
      renderDetail();
    } catch (err) {
      showError("Could not change the favorite: " + err.message);
    }
  }

  // chapters: -1 / +1 / typed number / quick step
  function chapterControl(m, entry) {
    var total = m.chapters;
    var cur = entry ? entry.progress || 0 : 0;
    function setTo(n) {
      n = Math.max(0, n);
      if (total && n > total) n = total;
      if (n === cur) return;
      save({ progress: n });
    }
    var input = el("input", { type: "number", min: "0", value: String(cur) });
    input.addEventListener("change", function () {
      var n = parseInt(input.value, 10);
      setTo(isNaN(n) ? cur : n);
      input.value = String(cur);
    });
    return el("div", { class: "stepper" }, [
      el("span", { class: "lab", text: "Chapters" }),
      el("button", { class: "btn sm", text: "−", onclick: function () { setTo(cur - 1); } }),
      input,
      el("span", { class: "sub", text: "/ " + (total ? total : "?") }),
      el("button", { class: "btn sm", text: "+", onclick: function () { setTo(cur + 1); } }),
      el("button", { class: "btn sm", text: "+" + settings.quickStep, title: "Quick step (Settings)", onclick: function () { setTo(cur + settings.quickStep); } })
    ]);
  }

  // volumes: numbered pills when the total is known, a number box otherwise
  function volumeControl(m, entry) {
    var total = m.volumes;
    var cur = entry ? entry.progressVolumes || 0 : 0;
    var wrap = el("div", { class: "stepper", style: "align-items:flex-start" });
    wrap.appendChild(el("span", { class: "lab", text: "Volumes" }));

    function setTo(n) {
      if (n === cur) return;
      save({ progressVolumes: n });
    }

    if (total && total > 0 && total <= 80) {
      var box = el("div", { style: "display:flex;flex-direction:column;gap:6px" });
      box.appendChild(el("strong", { text: cur + " / " + total }));
      var pills = el("div", { class: "pills" });
      for (var i = 1; i <= total; i++) {
        (function (n) {
          pills.appendChild(el("span", {
            class: "pill" + (n === cur ? " on" : (n < cur ? " upto" : "")),
            text: String(n),
            onclick: function () { setTo(n === cur ? 0 : n); }   // the active pill again resets to 0
          }));
        })(i);
      }
      box.appendChild(pills);
      wrap.appendChild(box);
    } else {
      // total unknown (or very long): no pills, just a number
      var input = el("input", { type: "number", min: "0", value: String(cur) });
      input.addEventListener("change", function () {
        var n = parseInt(input.value, 10);
        setTo(isNaN(n) ? cur : Math.max(0, total ? Math.min(total, n) : n));
        input.value = String(cur);
      });
      wrap.appendChild(input);
      wrap.appendChild(el("span", { class: "sub", text: "/ " + (total ? total : "?") }));
    }
    return wrap;
  }

  // score input that follows the AniList score format of the user
  function scoreControl(entry) {
    var fmt = S.scoreFormat;
    var cur = entry && entry.score ? entry.score : 0;
    var ctl;
    if (fmt === "POINT_100") {
      ctl = el("input", { type: "number", min: "0", max: "100", step: "1", value: cur ? String(cur) : "" });
    } else if (fmt === "POINT_10_DECIMAL") {
      ctl = el("input", { type: "number", min: "0", max: "10", step: "0.1", value: cur ? String(cur) : "" });
    } else {
      var max = fmt === "POINT_5" ? 5 : (fmt === "POINT_3" ? 3 : 10);
      ctl = el("select");
      for (var i = 0; i <= max; i++) {
        var label = i === 0 ? "No score" : (fmt === "POINT_5" ? new Array(i + 1).join("★") : (fmt === "POINT_3" ? ["", "😞", "😐", "🙂"][i] : String(i)));
        ctl.appendChild(el("option", { value: String(i), text: label }));
      }
      ctl.value = String(Math.max(0, Math.min(max, Math.round(cur))));   // never an option that does not exist
    }
    return ctl;
  }

  function dateInput(d) {
    var v = "";
    if (d && d.year) v = d.year + "-" + (d.month < 10 ? "0" : "") + (d.month || 1) + "-" + (d.day < 10 ? "0" : "") + (d.day || 1);
    return el("input", { type: "date", value: v });
  }
  function dateValue(input) {
    if (!input.value) return { year: null, month: null, day: null };
    var p = input.value.split("-");
    return { year: parseInt(p[0], 10), month: parseInt(p[1], 10), day: parseInt(p[2], 10) };
  }
  function field(label, ctl) {
    return el("div", {}, [el("span", { class: "lbl", text: label }), ctl]);
  }

  function entryForm(m, entry) {
    var score = scoreControl(entry);
    var started = dateInput(entry && entry.startedAt);
    var completed = dateInput(entry && entry.completedAt);
    var repeat = el("input", { type: "number", min: "0", value: String(entry && entry.repeat ? entry.repeat : 0) });
    var notes = el("textarea", { rows: "3", placeholder: "Private notes" });
    notes.value = entry && entry.notes ? entry.notes : "";

    var saveBtn = el("button", { class: "btn primary", text: "Save details" });
    saveBtn.addEventListener("click", function () {
      var fields = {
        startedAt: dateValue(started),
        completedAt: dateValue(completed),
        repeat: Math.max(0, parseInt(repeat.value, 10) || 0),
        notes: notes.value
      };
      var sv = parseFloat(score.value);
      fields.score = isNaN(sv) ? 0 : sv;
      save(fields);
    });

    return el("div", { style: "display:flex;flex-direction:column;gap:10px" }, [
      el("div", { class: "form" }, [
        field("Score", score), field("Started", started), field("Completed", completed), field("Rereads", repeat)
      ]),
      field("Notes", notes),
      el("div", { class: "row" }, [saveBtn])
    ]);
  }

  function creditsOf(m) {
    var out = [];
    var want = ["story", "original", "author", "writer", "art", "illustration", "character design"];
    ((m.staff && m.staff.edges) || []).forEach(function (e) {
      var role = String(e.role || "");
      var low = role.toLowerCase();
      var ok = want.some(function (w) { return low.indexOf(w) !== -1; }) && low.indexOf("translat") === -1;
      if (ok && out.length < 4) out.push({ role: role, name: e.node.name.full });
    });
    return out;
  }

  function rankingText(r) {
    var kind = r.type === "RATED" ? "Highest Rated" : "Most Popular";
    var when = r.allTime ? "All Time" : ((r.season ? pretty(r.season) + " " : "") + (r.year || ""));
    return { rank: "#" + r.rank, text: kind + " " + when };
  }

  function sidePanel(m) {
    var side = el("div", { class: "d-side" });

    var credits = creditsOf(m);
    if (credits.length) {
      var c = el("div", { class: "side-card" }, [el("h3", { text: "Credits" })]);
      credits.forEach(function (x) { c.appendChild(el("div", {}, [el("span", { class: "sub", text: x.role + ": " }), x.name])); });
      side.appendChild(c);
    }

    var ranks = (m.rankings || []).slice(0, 4);
    if (ranks.length) {
      var rk = el("div", { class: "side-card" }, [el("h3", { text: "Rankings" })]);
      ranks.forEach(function (r) {
        var t = rankingText(r);
        rk.appendChild(el("div", { class: "rank" }, [el("b", { text: t.rank + " " }), t.text]));
      });
      side.appendChild(rk);
    }

    var tags = (m.tags || []).slice().sort(function (a, b) { return (b.rank || 0) - (a.rank || 0); });
    if (tags.length) {
      var spoilerCount = tags.filter(function (t) { return t.isMediaSpoiler || t.isGeneralSpoiler; }).length;
      var tc = el("div", { class: "side-card" }, [el("h3", { text: "Tags" })]);
      var row = el("div", { class: "tagrow" });
      tags.forEach(function (t) {
        var spoiler = t.isMediaSpoiler || t.isGeneralSpoiler;
        if (spoiler && !S.spoilers) return;
        row.appendChild(el("span", { class: "tag" + (spoiler ? " spoiler" : "") }, [t.name, el("em", { text: (t.rank || 0) + "%" })]));
      });
      tc.appendChild(row);
      if (spoilerCount) {
        tc.appendChild(el("button", {
          class: "linklike",
          text: S.spoilers ? "Hide spoiler tags" : "Show " + spoilerCount + " spoiler tag(s)",
          onclick: function () { S.spoilers = !S.spoilers; renderDetail(); }
        }));
      }
      side.appendChild(tc);
    }
    return side;
  }

  // Ask the plugin (and so Seanime) to open the native anime / manga page.
  function openNative(type, id) {
    if (window.webview && typeof window.webview.send === "function") {
      window.webview.send("open-media", { type: type, id: id, from: S.current ? S.current.id : null });
    } else {
      showError("Cannot reach Seanime from this page, use the AniList link instead.");
    }
  }

  function personRow(node, lines, role) {
    var info = el("div", {}, [el("div", { class: "pname", text: node.name.full })]);
    lines.forEach(function (l) { if (l) info.appendChild(el("div", { class: "psub", text: l })); });
    if (role) info.appendChild(el("div", { class: "prole", text: role }));
    return el("div", { class: "prow" }, [avatar(node.name.full, node.image && node.image.medium), info]);
  }

  // Poster card for a relation or a recommendation: novels open here,
  // anime / manga open Seanime's own page.
  function mediaCard(n, tag) {
    var novel = isNovel(n);
    var poster = el("div", { class: "cover" + (n.isAdult ? " adult" : "") });
    var url = n.coverImage && (n.coverImage.large || n.coverImage.medium);
    if (url) poster.appendChild(el("img", { src: url, alt: titleOf(n), loading: "lazy" }));
    if (tag) poster.appendChild(el("span", { class: "reltag", text: tag }));

    var sub = [];
    if (n.format) sub.push(FORMAT_LABEL[n.format] || pretty(n.format));
    if (n.startDate && n.startDate.year) sub.push(String(n.startDate.year));

    var st = (n.mediaListEntry && n.mediaListEntry.status) || (novel && S.myList && S.myList[n.id] && S.myList[n.id].status) || "";
    var kids = [
      el("div", { class: "title", text: titleOf(n) }),
      el("div", { class: "meta", text: sub.join(" • ") })
    ];
    if (st) {
      var sl = el("div", { class: "stat", text: listLabel(n.type, st) });
      sl.style.color = STATUS_COLOR[st] || "#aaa";
      kids.push(sl);
    }
    var attrs = {
      class: "card" + (st === "COMPLETED" ? " done" : ""),
      title: allTitles(n) + (novel ? "" : " (opens the Seanime page)"),
      onclick: function () {
        if (novel) openDetail(n.id);
        else openNative(n.type === "ANIME" ? "ANIME" : "MANGA", n.id);
      }
    };
    return el("div", attrs, [poster, el("div", { class: "info" }, kids)]);
  }

  function relCard(e) { return mediaCard(e.node, pretty(e.relationType)); }

  function renderDetail() {
    var m = S.current;
    var box = $("view-detail");
    var oldBody = box.querySelector(".mbody");
    var keepScroll = oldBody ? oldBody.scrollTop : 0;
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
    if (coverUrl) head.appendChild(el("img", { class: "d-cover" + (m.isAdult ? " adult" : ""), src: coverUrl, alt: titleOf(m) }));

    var main = el("div", { class: "d-main" });
    main.appendChild(el("h1", { text: titleOf(m), title: allTitles(m) }));
    var sub = subtitleOf(m);
    if (sub) main.appendChild(el("div", { class: "subtitle", text: sub }));
    var others = [m.title.romaji, m.title.english, m.title.native].filter(function (x) { return x && x !== titleOf(m) && x !== sub; });
    if (others.length) main.appendChild(el("div", { class: "sub", text: others.join(" / ") }));

    var credits = creditsOf(m);
    if (credits.length) {
      main.appendChild(el("div", { class: "credits", text: credits.map(function (c) { return c.role + ": " + c.name; }).join("  •  ") }));
    }

    // progress / list status / start date
    var metaRow = el("div", { class: "metarow" });
    if (entry) {
      metaRow.appendChild(el("strong", { text: (entry.progress || 0) + "/" + (m.chapters ? m.chapters : "?") }));
    }
    if (TOKEN) {
      var stBtn = el("button", {
        class: "btn status-btn" + (entry ? "" : " primary"),
        title: entry ? "Edit your list entry" : "Add this novel to your list",
        onclick: function () { S.editOpen = true; renderDetail(); }
      });
      stBtn.innerHTML = (entry ? '<i class="sdot"></i>' : "") + "<span></span>" + (entry ? ICON_EDIT : ICON_PLUS);
      stBtn.querySelector("span").textContent = entry ? (LIST_LABEL[entry.status] || entry.status) : "Add to list";
      if (entry) stBtn.querySelector(".sdot").style.background = STATUS_COLOR[entry.status] || "#888";
      metaRow.appendChild(stBtn);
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

    // facts
    var facts = [];
    if (m.status) facts.push(pretty(m.status));
    if (m.startDate && m.startDate.year) facts.push("Started " + fmtDate(m.startDate));
    if (m.endDate && m.endDate.year) facts.push("Ended " + fmtDate(m.endDate));
    if (m.chapters) facts.push(m.chapters + " chapters");
    if (m.volumes) facts.push(m.volumes + " volumes");
    if (m.averageScore) facts.push(m.averageScore + "% average");
    if (m.popularity) facts.push(m.popularity + " readers");
    if (m.countryOfOrigin) facts.push("Origin: " + m.countryOfOrigin);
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

    // action row: AniList, favorite, Chronological Order, Next
    var aniUrl = m.siteUrl || ("https://anilist.co/manga/" + m.id);
    var actions = el("div", { class: "extlink" });
    actions.appendChild(el("a", { class: "btn", href: aniUrl, target: "_blank", rel: "noopener noreferrer", text: "Open on AniList ↗" }));
    if (TOKEN) {
      var favBtn = el("button", {
        class: "btn ico-btn fav" + (m.isFavourite ? " on" : ""),
        title: m.isFavourite ? "Remove from your favorites" : "Add to your favorites",
        onclick: toggleFavourite
      });
      favBtn.innerHTML = (m.isFavourite ? ICON_HEART_ON : ICON_HEART) + "<span>Favorite</span>";
      actions.appendChild(favBtn);
    }

    var orderBtn = el("button", {
      class: "btn ico-btn",
      title: "Opens the Chronological Order extension (it has to be installed)",
      onclick: function () { openOrder(m); }
    });
    orderBtn.innerHTML = ICON_ORDER + "<span>Chronological Order</span>";
    actions.appendChild(orderBtn);
    var nextBtn = el("button", {
      class: "btn ico-btn",
      title: "Jump to the next entry of this series (needs the Chronological Order extension)",
      onclick: function () { openNext(m); }
    });
    nextBtn.innerHTML = ICON_NEXT + "<span>Next</span>";
    actions.appendChild(nextBtn);
    main.appendChild(actions);

    head.appendChild(main);
    head.appendChild(sidePanel(m));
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

    if (S.editOpen && TOKEN) {
      var ov = listModal(m, entry);
      box.appendChild(ov);
      var mb = ov.querySelector(".mbody");
      if (mb && keepScroll) mb.scrollTop = keepScroll;
    }
  }

  // "Your list" window: opened from the status button on the novel page
  function closeEdit() {
    S.editOpen = false;
    renderDetail();
  }

  function listModal(m, entry) {
    var cur = entry ? (LIST_LABEL[entry.status] || entry.status) : "Not in your list";
    var head = el("div", { class: "mhead" }, [
      el("div", {}, [el("div", { class: "mtitle", text: "Your list" }), el("div", { class: "sub", text: "Status: " + cur })]),
      el("button", { class: "btn ghost sm", title: "Close", text: "✕", onclick: closeEdit })
    ]);

    var body = el("div", { class: "mbody" });
    var row = el("div", { class: "chips" });
    LIST_STATUS.forEach(function (st) {
      row.appendChild(el("button", {
        class: "chip" + (entry && entry.status === st[0] ? " on" : ""),
        text: st[1],
        onclick: function () { save({ status: st[0] }); }
      }));
    });
    body.appendChild(row);
    body.appendChild(chapterControl(m, entry));
    body.appendChild(volumeControl(m, entry));
    body.appendChild(entryForm(m, entry));

    var foot = el("div", { class: "mfoot" }, [
      entry ? el("button", { class: "btn danger", text: "Remove from list", onclick: function () { S.editOpen = false; removeEntry(); } }) : el("span"),
      el("button", { class: "btn primary", text: "Done", onclick: closeEdit })
    ]);

    var modal = el("div", { class: "modal" }, [head, body, foot]);
    return el("div", { class: "overlay", onclick: function (e) { if (e.target === e.currentTarget) closeEdit(); } }, [modal]);
  }

  // ------------------------------------------------------ start / plugin link
  function openOrder(m) {
    if (window.webview && typeof window.webview.send === "function") window.webview.send("open-order", { id: m.id });
    else showError("Cannot reach Seanime from this page.");
  }
  function openNext(m) {
    if (window.webview && typeof window.webview.send === "function") window.webview.send("open-next", { id: m.id });
    else showError("Cannot reach Seanime from this page.");
  }

  function handleEnv(env) {
    if (env.openNovelId && env.openSeq && env.openSeq !== S.handledSeq && env.openAt && Date.now() - env.openAt < 20000) {
      S.handledSeq = env.openSeq;
      S.history = [];
      openDetail(env.openNovelId);
      send("opened");
    }
  }

  function applyEnv(env) {
    if (!env) return;
    if (!S.started) { S.pendingEnv = env; return; }
    handleEnv(env);
  }

  function start() {
    if (S.started) return;
    S.started = true;

    settings = merge(DEFAULT_SETTINGS, loadStore("settings", {}));
    S.links = loadStore("links", {});
    applySettings();

    var ss = loadStore("session", null);
    var fresh = ss && ss.at && Date.now() - ss.at < 600000;
    S.origin = settings.origin || "";
    S.listSort = settings.listSort;
    if (fresh) restoreSession(ss);

    renderGenreChips();
    renderTagChips();
    renderOriginPills();
    applyFiltersOpen();

    var startTab = "search";
    if (TOKEN) {
      var wanted = fresh && ss.tab && ss.tab !== "settings" ? ss.tab : settings.startTab;
      startTab = wanted === "list" ? "list" : "search";
    }
    S.tab = startTab;
    showView(startTab);

    if (!TOKEN) {
      $("notice").textContent = NO_TOKEN;
      $("notice").classList.remove("hidden");
    }

    loadTags(false);
    var listLoad = TOKEN
      ? loadMyList().catch(function (err) { S.listFailed = true; showError("Could not load your list: " + err.message); })
      : Promise.resolve();
    doSearch(fresh && ss.page ? ss.page : 1);
    renderList();
    listLoad.then(function () { renderGrid(); renderList(); });

    if (S.pendingEnv) { var env = S.pendingEnv; S.pendingEnv = null; handleEnv(env); }
  }

  function begin(store) {
    if (store) {
      Object.keys(store).forEach(function (k) { if (store[k]) BOOT[k] = store[k]; });
    }
    start();
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && S.editOpen) closeEdit();
  });
  $("tab-search").addEventListener("click", function () { setTab("search"); });
  $("tab-list").addEventListener("click", function () { setTab("list"); });
  $("tab-settings").addEventListener("click", function () { setTab("settings"); });

  buildFilters();
  buildListBar();

  if (window.webview && typeof window.webview.on === "function") {
    // the plugin sends the saved data right after "ready"; if nothing arrives we start with what the page was built with
    window.webview.on("boot", function (b) { if (b && b.rev && !S.started) begin(b.store); });
    window.webview.on("env", applyEnv);
    window.webview.send("ready");
    setTimeout(function () { if (!S.started) begin(null); }, 900);
  } else {
    begin(null);
  }
})();
</script>
</body>
</html>`;

    // ---------------------------------------------------------------- helpers
    function readToken() {
      if (
        typeof $database === "undefined" ||
        !$database ||
        !$database.anilist
      ) {
        return {
          token: "",
          reason:
            "$database is not available, so the 'database' permission is not active for the installed extension. Update the installed manifest (scopes: storage, database + anilist-token), then reload the extension and accept the permissions.",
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

    // ---------------------------------------------------------------- saved data
    // The page is sandboxed (no localStorage), so settings, links, the tag cache and the
    // last session are kept here with $storage and handed to the page when it opens.
    const store = {};
    STORE_KEYS.forEach((k) => {
      store[k] = "";
      try {
        const v = $storage.get("nv_" + k);
        if (typeof v === "string") store[k] = v;
      } catch (e) {
        /* no storage permission: the page still works for this session */
      }
    });

    function saveStore(key, value) {
      if (STORE_KEYS.indexOf(key) === -1) return;
      store[key] = String(value || "");
      try {
        $storage.set("nv_" + key, store[key]);
      } catch (e) {
        /* ignore */
      }
    }

    const boot = ctx.state({ rev: 0, store: {} });

    // ---------------------------------------------------------------- the screen
    const webview = ctx.newWebview({
      slot: "screen",
      fullWidth: true,
      autoHeight: true,
      sidebar: {
        label: "Novels",
        icon: ICON,
      },
    });

    webview.channel.sync("boot", boot);

    webview.channel.on("persist", (msg) => {
      if (msg) saveStore(msg.key, msg.value);
    });

    // The page asks us to open an anime / manga in Seanime's own screens.
    webview.channel.on("open-media", (msg) => {
      try {
        const id = parseInt(msg && msg.id, 10);
        if (!id || id < 1) return;
        const from = parseInt(msg && msg.from, 10);
        if (from) resume = { id: from, at: Date.now() }; // come back to the same novel afterwards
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

    // ---------------------------------------------------------------- Chronological Order link
    // env: what the page needs to know. openNovelId: "open this novel" request.
    const env = ctx.state({
      openNovelId: null,
      openSeq: 0,
      openAt: 0,
      nonce: 0,
    });
    function patchEnv(patch) {
      env.set(Object.assign({}, env.get(), patch));
    }
    webview.channel.sync("env", env);

    let resume = null; // novel we left from: reopen it when the user comes back

    webview.channel.on("ready", () => {
      const patch = { nonce: Date.now() };
      if (resume && Date.now() - resume.at < 600000) {
        patch.openNovelId = resume.id;
        patch.openSeq = env.get().openSeq + 1;
        patch.openAt = Date.now();
      }
      resume = null;
      boot.set({ rev: Date.now(), store: Object.assign({}, store) });
      patchEnv(patch);
      // Re-read the current address, so a "?novel=" request is picked up even if we missed the event.
      try {
        ctx.screen.loadCurrent();
      } catch (e) {
        /* optional */
      }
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

    webview.channel.on("open-next", (msg) => {
      try {
        const id = parseInt(msg && msg.id, 10);
        if (!id || id < 1) return;
        resume = { id: id, at: Date.now() };
        ctx.screen.navigateTo("/webview", {
          id: PEER,
          jump: String(id),
          mediaType: "MANGA",
        });
      } catch (e) {
        console.error(
          TAG,
          "could not ask for the next entry:",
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

    let auth = readToken();
    if (!auth.token) console.warn(TAG, "no AniList token:", auth.reason);

    webview.setContent(() => {
      // Try again every time the page is opened (login / permissions may have changed).
      if (!auth.token) {
        auth = readToken();
        if (!auth.token) console.warn(TAG, "no AniList token:", auth.reason);
      }
      // A function replacer avoids "$" patterns in the replacement string.
      return PAGE_HTML.replace("__ANILIST_TOKEN__", () => jsString(auth.token))
        .replace("__TOKEN_REASON__", () => jsString(auth.reason))
        .replace("__BOOT__", () => jsString(JSON.stringify(store)));
    });

    console.log(TAG, "ready");
  });
}

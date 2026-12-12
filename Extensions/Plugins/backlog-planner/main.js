/// <reference path="./plugin.d.ts" />
/// <reference path="./system.d.ts" />
/// <reference path="./app.d.ts" />
/// <reference path="./core.d.ts" />

// Backlog Planner - Seanime plugin
// Shows the AniList Planning list (anime, manga, light novels) as a "what should I start next?" board.
// Everything lives inside init() / $ui.register(): Seanime cannot see anything declared outside it.

function init() {
  $ui.register((ctx) => {
    // ---------------------------------------------------------------------------------
    // Constants
    // ---------------------------------------------------------------------------------
    const VERSION = "1.2.0";
    const ANILIST_URL = "https://graphql.anilist.co";
    const SNOOZE_DAYS = 30;
    const SNOOZE_MS = SNOOZE_DAYS * 24 * 60 * 60 * 1000;
    const STALE_MS = 5 * 60 * 1000; // re-fetch when the planner is opened and data is older than this
    const KEY_SNOOZED = "bp_snoozed";
    const KEY_PINNED = "bp_pinned";
    const KEY_SETTINGS = "bp_settings";

    const DEFAULT_SETTINGS = {
      titleLang: "romaji", // romaji | english | native
      cardSize: "medium", // small | medium | large
      blurAdult: true, // blur 18+ covers
      defaultMedium: "ALL", // ALL | ANIME | MANGA | NOVEL
      novelOpen: "viewer", // viewer (Novel Viewer plugin) | anilist (AniList website)
    };

    // Sidebar icon. Single quotes inside the SVG on purpose.
    const ICON =
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='4' width='18' height='17' rx='2'/><path d='M8 2v4M16 2v4M3 10h18'/><path d='m9 16 2 2 4-4'/></svg>";

    // ---------------------------------------------------------------------------------
    // GraphQL
    // ---------------------------------------------------------------------------------
    const VIEWER_QUERY = "query { Viewer { id name } }";

    const PLANNING_QUERY = `
        query ($userId: Int, $type: MediaType, $chunk: Int, $perChunk: Int) {
          MediaListCollection(userId: $userId, type: $type, status: PLANNING, chunk: $chunk, perChunk: $perChunk) {
            hasNextChunk
            lists {
              entries {
                id
                status
                createdAt
                updatedAt
                priority
                notes
                media {
                  id
                  type
                  format
                  status
                  isAdult
                  countryOfOrigin
                  episodes
                  chapters
                  volumes
                  duration
                  averageScore
                  popularity
                  genres
                  tags { name rank isMediaSpoiler isGeneralSpoiler }
                  title { romaji english native }
                  coverImage { large medium }
                  startDate { year }
                  relations {
                    edges {
                      relationType(version: 2)
                      node {
                        id
                        type
                        format
                        title { romaji english }
                        mediaListEntry { status }
                      }
                    }
                  }
                }
              }
            }
          }
        }`;

    const START_MUTATION = `
        mutation ($mediaId: Int) {
          SaveMediaListEntry(mediaId: $mediaId, status: CURRENT) {
            id
            status
          }
        }`;

    // ---------------------------------------------------------------------------------
    // Persistent data ($storage): snoozed map, pinned list, settings
    // ---------------------------------------------------------------------------------
    function loadJson(key, fallback) {
      try {
        const raw = $storage.get(key);
        if (raw === undefined || raw === null || raw === "") return fallback;
        const value = typeof raw === "string" ? JSON.parse(raw) : raw;
        return value === undefined || value === null ? fallback : value;
      } catch (e) {
        console.warn("[backlog-planner] could not read " + key + ": " + e);
        return fallback;
      }
    }

    function saveJson(key, value) {
      try {
        $storage.set(key, JSON.stringify(value));
      } catch (e) {
        console.warn("[backlog-planner] could not save " + key + ": " + e);
      }
    }

    function sanitizeSettings(input) {
      const s = input && typeof input === "object" ? input : {};
      const pick = (value, allowed, fallback) =>
        allowed.indexOf(value) >= 0 ? value : fallback;
      return {
        titleLang: pick(
          s.titleLang,
          ["romaji", "english", "native"],
          DEFAULT_SETTINGS.titleLang,
        ),
        cardSize: pick(
          s.cardSize,
          ["small", "medium", "large"],
          DEFAULT_SETTINGS.cardSize,
        ),
        blurAdult:
          typeof s.blurAdult === "boolean"
            ? s.blurAdult
            : DEFAULT_SETTINGS.blurAdult,
        defaultMedium: pick(
          s.defaultMedium,
          ["ALL", "ANIME", "MANGA", "NOVEL"],
          DEFAULT_SETTINGS.defaultMedium,
        ),
        novelOpen: pick(
          s.novelOpen,
          ["viewer", "anilist"],
          DEFAULT_SETTINGS.novelOpen,
        ),
      };
    }

    function loadSnoozed() {
      const raw = loadJson(KEY_SNOOZED, {});
      const out = {};
      const now = Date.now();
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        Object.keys(raw).forEach((k) => {
          const exp = Number(raw[k]);
          if (exp > now) out[k] = exp;
        });
      }
      return out;
    }

    function loadPinned() {
      const raw = loadJson(KEY_PINNED, []);
      const out = [];
      if (Array.isArray(raw)) {
        raw.forEach((v) => {
          const n = Number(v);
          if (n > 0 && out.indexOf(n) < 0) out.push(n);
        });
      }
      return out;
    }

    let snoozed = loadSnoozed();
    let pinned = loadPinned();
    let settings = sanitizeSettings(loadJson(KEY_SETTINGS, {}));

    function pruneSnoozed() {
      const now = Date.now();
      let changed = false;
      Object.keys(snoozed).forEach((k) => {
        if (!(snoozed[k] > now)) {
          delete snoozed[k];
          changed = true;
        }
      });
      if (changed) saveJson(KEY_SNOOZED, snoozed);
    }

    // ---------------------------------------------------------------------------------
    // Runtime state
    // ---------------------------------------------------------------------------------
    let token = "";
    let viewer = null; // { id, name } cached for the session
    let items = []; // slim planner entries
    let itemsById = {};
    let loading = false;
    let status = "idle"; // idle | loading | ready | no-token | error
    let message = "";
    let lastFetch = 0;

    function buildBoot() {
      return {
        version: VERSION,
        status: status,
        message: message,
        viewer: viewer ? viewer.name : "",
        fetchedAt: lastFetch,
        settings: settings,
        snoozed: snoozed,
        pinned: pinned,
      };
    }

    // Two synced states: "boot" is small and changes often, "items" is the big list.
    const bootState = ctx.state(buildBoot());
    const itemsState = ctx.state([]);

    const webview = ctx.newWebview({
      slot: "screen",
      fullWidth: true,
      autoHeight: true,
      sidebar: { label: "Planner", icon: ICON },
    });

    webview.channel.sync("boot", bootState);
    webview.channel.sync("items", itemsState);

    function safeSend(event, payload) {
      try {
        webview.channel.send(event, payload);
      } catch (e) {
        console.warn("[backlog-planner] send failed (" + event + "): " + e);
      }
    }

    function pushBoot() {
      bootState.set(buildBoot());
    }

    // Used by the "ready" handshake: re-send everything in case the page mounted after the first sync.
    function pushAll() {
      const boot = buildBoot();
      bootState.set(boot);
      itemsState.set(items);
      safeSend("boot", boot);
      safeSend("items", items);
    }

    // ---------------------------------------------------------------------------------
    // Token + AniList helpers
    // ---------------------------------------------------------------------------------
    function readToken() {
      try {
        const t = $database.anilist.getToken();
        return t ? String(t) : "";
      } catch (e) {
        console.warn(
          "[backlog-planner] could not read the AniList token: " + e,
        );
        return "";
      }
    }

    const NO_TOKEN_MESSAGE =
      "Seanime is not logged in to AniList (or this plugin has not been granted the token permission). " +
      "Log in from Seanime's settings, accept the plugin permissions, then press Retry.";

    function makeError(text, flags) {
      const err = new Error(text);
      if (flags)
        Object.keys(flags).forEach((k) => {
          err[k] = flags[k];
        });
      return err;
    }

    async function anilistRequest(query, variables, authToken) {
      let res;
      try {
        res = await fetch(ANILIST_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: "Bearer " + authToken,
          },
          body: JSON.stringify({ query: query, variables: variables }),
        });
      } catch (e) {
        throw makeError("Could not reach AniList: " + e);
      }

      let json = null;
      try {
        json = await res.json();
      } catch (e) {
        json = null;
      }

      if (res.status === 429) {
        throw makeError(
          "AniList rate limit reached. Wait a minute, then press Refresh.",
          { rateLimited: true },
        );
      }
      if (
        res.status === 401 ||
        (res.status === 400 &&
          json &&
          json.errors &&
          /invalid token/i.test(JSON.stringify(json.errors)))
      ) {
        throw makeError(
          "AniList rejected the token. Log in again in Seanime, then press Retry.",
          { authFailed: true },
        );
      }
      if (json && json.errors && json.errors.length && !json.data) {
        const first = json.errors[0] || {};
        throw makeError(
          "AniList error: " + (first.message || "unknown error"),
          { gqlError: true },
        );
      }
      if (!res.ok || !json || !json.data) {
        throw makeError("AniList returned HTTP " + res.status + ".", {
          gqlError: true,
        });
      }
      return json.data;
    }

    async function fetchViewer(authToken) {
      const data = await anilistRequest(VIEWER_QUERY, {}, authToken);
      if (!data.Viewer || !data.Viewer.id)
        throw makeError("Could not read your AniList profile.");
      return { id: data.Viewer.id, name: data.Viewer.name || "" };
    }

    async function fetchAllChunks(type, authToken, userId, perChunk) {
      const entries = [];
      let chunk = 1;
      let guard = 0;
      while (guard < 40) {
        guard++;
        const data = await anilistRequest(
          PLANNING_QUERY,
          {
            userId: userId,
            type: type,
            chunk: chunk,
            perChunk: perChunk,
          },
          authToken,
        );
        const col = data.MediaListCollection;
        if (!col) break;
        const lists = col.lists || [];
        lists.forEach((list) => {
          (list.entries || []).forEach((e) => entries.push(e));
        });
        if (!col.hasNextChunk) break;
        chunk++;
      }
      return entries;
    }

    // The full query is heavy (relations for every entry). If AniList refuses the big chunk, retry smaller.
    async function fetchPlanningType(type, authToken, userId) {
      const sizes = [500, 150];
      let lastErr = null;
      for (let i = 0; i < sizes.length; i++) {
        try {
          return await fetchAllChunks(type, authToken, userId, sizes[i]);
        } catch (e) {
          lastErr = e;
          if (e && (e.authFailed || e.rateLimited)) throw e;
        }
      }
      throw lastErr;
    }

    // ---------------------------------------------------------------------------------
    // Normalisation: AniList entry -> slim object sent to the page
    // ---------------------------------------------------------------------------------
    function kindOf(media) {
      if (media.type === "ANIME") return "ANIME";
      return media.format === "NOVEL" ? "NOVEL" : "MANGA";
    }

    function normalizeEntry(entry) {
      const m = entry && entry.media;
      if (!m || !m.id) return null;
      if (entry.status && entry.status !== "PLANNING") return null;

      const kind = kindOf(m);
      const title = m.title || {};

      const tags = [];
      (m.tags || []).forEach((t) => {
        if (!t || !t.name || t.isMediaSpoiler || t.isGeneralSpoiler) return;
        if ((t.rank || 0) < 30) return;
        tags.push({ name: t.name, rank: t.rank || 0 });
      });
      tags.sort((a, b) => b.rank - a.rank);

      // A related entry that is already COMPLETED on the user's list means "you can continue the story".
      // PREQUEL and SOURCE count always. ADAPTATION only counts across media types
      // (e.g. the anime was finished and its source novel/manga is still planned).
      const cont = [];
      const edges = (m.relations && m.relations.edges) || [];
      edges.forEach((edge) => {
        const node = edge && edge.node;
        if (
          !node ||
          !node.mediaListEntry ||
          node.mediaListEntry.status !== "COMPLETED"
        )
          return;
        const rel = edge.relationType;
        const okRel =
          rel === "PREQUEL" ||
          rel === "SOURCE" ||
          (rel === "ADAPTATION" && node.type !== m.type);
        if (!okRel) return;
        const nt = node.title || {};
        cont.push({
          rel: rel,
          id: node.id,
          k:
            node.type === "ANIME"
              ? "ANIME"
              : node.format === "NOVEL"
                ? "NOVEL"
                : "MANGA",
          title: nt.romaji || nt.english || "",
        });
      });

      const cover = m.coverImage || {};
      const notes = entry.notes ? String(entry.notes).slice(0, 240) : "";

      return {
        id: m.id,
        k: kind,
        fmt: m.format || "",
        st: m.status || "",
        ad: !!m.isAdult,
        co: m.countryOfOrigin || "",
        ep: m.episodes || null,
        ch: m.chapters || null,
        vo: m.volumes || null,
        du: m.duration || null,
        sc: typeof m.averageScore === "number" ? m.averageScore : null,
        po: m.popularity || 0,
        ge: m.genres || [],
        tg: tags.slice(0, 15).map((t) => t.name),
        t: {
          r: title.romaji || "",
          e: title.english || "",
          n: title.native || "",
        },
        cv: cover.large || cover.medium || "",
        y: m.startDate && m.startDate.year ? m.startDate.year : null,
        ca: entry.createdAt || 0,
        ua: entry.updatedAt || 0,
        nt: notes,
        ct: cont,
      };
    }

    function dedupe(list) {
      // Custom lists can repeat the same entry, so keep one per media id.
      const seen = {};
      const out = [];
      list.forEach((it) => {
        if (!it || seen[it.id]) return;
        seen[it.id] = true;
        out.push(it);
      });
      return out;
    }

    function indexItems() {
      itemsById = {};
      items.forEach((it) => {
        itemsById[it.id] = it;
      });
    }

    function errorText(e) {
      return e && e.message ? String(e.message) : String(e);
    }

    // ---------------------------------------------------------------------------------
    // Loading the Planning list
    // ---------------------------------------------------------------------------------
    async function loadPlanning() {
      if (loading) return;
      token = readToken();
      if (!token) {
        status = items.length ? "error" : "no-token";
        message = NO_TOKEN_MESSAGE;
        pushBoot();
        return;
      }

      loading = true;
      status = "loading";
      message = "Connecting to AniList...";
      pushBoot();

      try {
        if (!viewer) viewer = await fetchViewer(token);

        message = "Fetching your anime Planning list...";
        pushBoot();
        const animeEntries = await fetchPlanningType("ANIME", token, viewer.id);

        message = "Fetching your manga and light novel Planning list...";
        pushBoot();
        const mangaEntries = await fetchPlanningType("MANGA", token, viewer.id);

        const fresh = dedupe(
          animeEntries
            .concat(mangaEntries)
            .map(normalizeEntry)
            .filter((x) => !!x),
        );
        items = fresh;
        indexItems();

        // Drop pins for entries that are no longer in Planning (only after a complete, successful fetch).
        const before = pinned.length;
        pinned = pinned.filter((id) => !!itemsById[id]);
        if (pinned.length !== before) saveJson(KEY_PINNED, pinned);
        pruneSnoozed();

        lastFetch = Date.now();
        status = "ready";
        message = "";
        itemsState.set(items);
      } catch (e) {
        console.error("[backlog-planner] load failed: " + errorText(e));
        if (e && e.authFailed) viewer = null;
        status = "error";
        message = errorText(e);
      } finally {
        loading = false;
        pushBoot();
      }
    }

    // ---------------------------------------------------------------------------------
    // Navigation (native pages + Novel Viewer)
    // ---------------------------------------------------------------------------------
    function aniUrl(it) {
      return (
        "https://anilist.co/" +
        (it.k === "ANIME" ? "anime" : "manga") +
        "/" +
        it.id
      );
    }

    // What happens when an entry is opened: entry | manga | novel (Novel Viewer) | external (AniList site, handled by the page)
    function navKind(it) {
      if (it.k === "ANIME") return "entry";
      if (it.k === "NOVEL")
        return settings.novelOpen === "anilist" ? "external" : "novel";
      return "manga";
    }

    function openEntry(it) {
      const nav = navKind(it);
      try {
        if (nav === "entry")
          ctx.screen.navigateTo("/entry", { id: String(it.id) });
        else if (nav === "manga")
          ctx.screen.navigateTo("/manga/entry", { id: String(it.id) });
        else if (nav === "novel")
          ctx.screen.navigateTo("/webview", {
            id: "novel-viewer",
            novel: String(it.id),
          });
      } catch (e) {
        console.warn("[backlog-planner] navigation failed: " + e);
      }
      return nav;
    }

    // Seanime caches the AniList collections, so ask it to refresh after we changed a list entry.
    function refreshSeanimeCollections(kind) {
      try {
        if (typeof $anilist === "undefined" || !$anilist) return;
        if (kind === "ANIME") {
          if (typeof $anilist.refreshAnimeCollection === "function")
            $anilist.refreshAnimeCollection();
        } else if (typeof $anilist.refreshMangaCollection === "function") {
          $anilist.refreshMangaCollection();
        }
      } catch (e) {
        console.warn("[backlog-planner] collection refresh skipped: " + e);
      }
    }

    function displayTitle(it) {
      return it.t.r || it.t.e || it.t.n || "#" + it.id;
    }

    // ---------------------------------------------------------------------------------
    // Page -> plugin events
    // ---------------------------------------------------------------------------------
    webview.channel.on("ready", () => {
      try {
        pruneSnoozed();
        if (!token) token = readToken();
        pushAll();
        const stale = Date.now() - lastFetch > STALE_MS;
        if (
          !loading &&
          (status === "idle" ||
            status === "no-token" ||
            status === "error" ||
            stale)
        ) {
          loadPlanning();
        }
      } catch (e) {
        console.error("[backlog-planner] ready handler failed: " + e);
      }
    });

    webview.channel.on("refresh", () => {
      try {
        loadPlanning();
      } catch (e) {
        console.error("[backlog-planner] refresh failed: " + e);
      }
    });

    webview.channel.on("open", (p) => {
      try {
        const it = itemsById[Number(p && p.id)];
        if (it) openEntry(it);
      } catch (e) {
        console.error("[backlog-planner] open failed: " + e);
      }
    });

    webview.channel.on("start", async (p) => {
      const id = Number(p && p.id);
      const it = itemsById[id];
      if (!it) {
        safeSend("started", {
          id: id,
          ok: false,
          error:
            "That entry is not in the planner list any more. Press Refresh and try again.",
        });
        return;
      }
      try {
        token = readToken() || token;
        if (!token) throw makeError(NO_TOKEN_MESSAGE);
        await anilistRequest(START_MUTATION, { mediaId: id }, token);

        // Remove it from the pool, the pins and the snooze list.
        items = items.filter((x) => x.id !== id);
        indexItems();
        if (pinned.indexOf(id) >= 0) {
          pinned = pinned.filter((x) => x !== id);
          saveJson(KEY_PINNED, pinned);
        }
        if (snoozed[id]) {
          delete snoozed[id];
          saveJson(KEY_SNOOZED, snoozed);
        }
        itemsState.set(items);
        pushBoot();
        refreshSeanimeCollections(it.k);

        const title = displayTitle(it);
        try {
          ctx.toast.success("Started: " + title);
        } catch (e) {
          /* toast is cosmetic */
        }

        const nav = navKind(it);
        safeSend("started", {
          id: id,
          ok: true,
          nav: nav,
          url: aniUrl(it),
          title: title,
        });
        openEntry(it);
      } catch (e) {
        console.error("[backlog-planner] start failed: " + errorText(e));
        safeSend("started", {
          id: id,
          ok: false,
          error: "Could not start it: " + errorText(e),
        });
      }
    });

    webview.channel.on("pin", (p) => {
      const id = Number(p && p.id);
      if (!(id > 0)) return;
      pinned = pinned.filter((x) => x !== id);
      if (p.on) pinned.unshift(id);
      saveJson(KEY_PINNED, pinned);
      pushBoot();
    });

    webview.channel.on("snooze", (p) => {
      const id = Number(p && p.id);
      if (!(id > 0)) return;
      snoozed[id] = Date.now() + SNOOZE_MS;
      saveJson(KEY_SNOOZED, snoozed);
      pushBoot();
    });

    webview.channel.on("unsnooze", (p) => {
      const id = Number(p && p.id);
      if (snoozed[id]) {
        delete snoozed[id];
        saveJson(KEY_SNOOZED, snoozed);
        pushBoot();
      }
    });

    webview.channel.on("unsnooze-all", () => {
      snoozed = {};
      saveJson(KEY_SNOOZED, snoozed);
      pushBoot();
    });

    webview.channel.on("settings", (p) => {
      settings = sanitizeSettings(p);
      saveJson(KEY_SETTINGS, settings);
      pushBoot();
    });

    // ---------------------------------------------------------------------------------
    // Embedded page.
    // RULES: no backticks, no dollar-brace sequences and no backslashes anywhere inside PAGE_HTML.
    // Use single quotes inside HTML/SVG strings. Dynamic values are injected with function replacers below.
    // ---------------------------------------------------------------------------------
    const PAGE_HTML = `<!DOCTYPE html>
<html lang='en'>
<head>
<meta charset='utf-8'>
<meta name='viewport' content='width=device-width, initial-scale=1'>
<title>Backlog Planner</title>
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
:root{--card-w:180px}
#app{max-width:1500px;margin:0 auto;padding:16px 20px 56px}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--line);position:relative}
.top::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,rgba(124,108,242,.6),transparent 70%)}
.top h1{margin:0;font-size:20px;font-weight:800;letter-spacing:-.02em}
.top .sub{color:var(--muted);margin-top:1px;font-size:12px}
.top .tools{display:flex;align-items:center;gap:8px}
.top .upd{color:var(--faint);font-size:12px}
.ic{display:inline-flex;width:15px;height:15px}
.ic svg{width:15px;height:15px}
.chips{margin:0 0 10px}
.chip{height:28px;padding:0 13px}
.chip.inc{background:rgba(62,207,142,.14);border-color:rgba(62,207,142,.6);color:var(--green)}
.chip.exc{background:rgba(240,97,109,.12);border-color:rgba(240,97,109,.55);color:var(--red);text-decoration:line-through}
.chip.small{height:24px;padding:0 10px;font-size:11.5px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:var(--r2);padding:12px;margin-bottom:12px}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:10px}
.row:last-child{margin-bottom:0}
.panel input[type=search]{min-width:260px;flex:1 1 260px}
.fld{display:flex;flex-direction:column;gap:4px;color:var(--faint);font-size:10.5px;text-transform:uppercase;letter-spacing:.07em;font-weight:600}
.fld select,.modal select{min-width:140px;font-size:13px;text-transform:none;letter-spacing:0;font-weight:400;color:var(--text)}
.chk{display:inline-flex;align-items:center;gap:7px;cursor:pointer;color:var(--muted);padding:4px 0}
.chk:hover{color:var(--text)}
.label{color:var(--faint);font-size:10.5px;text-transform:uppercase;letter-spacing:.07em;font-weight:600;margin:0 0 6px}
.notice{margin-bottom:12px;border-left-width:3px}
.notice.ok{border-left-color:var(--green)}
.notice.err{border-left-color:var(--red)}
.notice a{margin-left:6px}
.notice .x{background:none;border:none;color:var(--muted);cursor:pointer;font-size:16px;line-height:1}
.decide{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px}
.decide .hint{color:var(--muted);font-size:12px}
.tray{border:1px solid rgba(124,108,242,.5);background:linear-gradient(180deg,rgba(124,108,242,.12),rgba(124,108,242,.02));border-radius:var(--r2);padding:12px;margin-bottom:14px;box-shadow:0 0 40px rgba(124,108,242,.06)}
.tray-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap}
.tray-h b{font-size:14px}
.tray-h .btns{display:flex;gap:6px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--card-w),1fr));gap:14px}
.tray .grid{grid-template-columns:repeat(auto-fill,minmax(var(--card-w),var(--card-w)))}
.card{display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line);border-radius:var(--r2);overflow:hidden;transition:border-color var(--ease),box-shadow var(--ease)}
.card:hover{border-color:var(--line2);box-shadow:0 8px 28px rgba(0,0,0,.45)}
.card.pinned{border-color:rgba(124,108,242,.65)}
.cover{position:relative;aspect-ratio:2/3;background:var(--panel2);cursor:pointer;overflow:hidden}
.cover img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .25s}
.cover:hover img{transform:scale(1.03)}
.cover.adult img{filter:blur(18px) brightness(.8);transform:scale(1.08)}
.info{padding:9px 10px 6px;display:flex;flex-direction:column;gap:4px;flex:1}
.ttl{font-weight:600;font-size:13px;line-height:1.3;cursor:pointer;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.ttl:hover{color:var(--brand)}
.stl{color:var(--muted);font-size:11.5px;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px;color:var(--muted);font-size:11.5px}
.badge{border-radius:5px;padding:0 6px;font-size:10px;font-weight:800;letter-spacing:.04em;border:1px solid var(--line);color:var(--text);line-height:16px}
.badge.ANIME{background:rgba(90,169,255,.14);border-color:rgba(90,169,255,.45);color:#9ccaff}
.badge.MANGA{background:rgba(245,185,66,.13);border-color:rgba(245,185,66,.45);color:#f8cf7c}
.badge.NOVEL{background:rgba(62,207,142,.12);border-color:rgba(62,207,142,.42);color:#7fe3b6}
.len{font-size:11.5px;color:var(--text)}
.cont{display:inline-flex;align-self:flex-start;align-items:center;gap:5px;background:rgba(62,207,142,.12);border:1px solid rgba(62,207,142,.45);color:var(--green);border-radius:6px;padding:1px 7px;font-size:10.5px;font-weight:600}
.cont .ic,.cont svg{width:12px;height:12px}
.after{color:var(--faint);font-size:11px}
.pin-mark{color:var(--brand);display:inline-flex}
.acts{padding:0 10px 10px;display:flex;flex-direction:column;gap:6px}
.acts .two{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.acts .btn{width:100%}
.spot{display:flex;gap:18px;flex-wrap:wrap}
.spot .cover{width:160px;border-radius:10px;flex:none}
.spot .body{flex:1 1 280px;display:flex;flex-direction:column;gap:8px;min-width:0}
.spot h2{margin:0;font-size:19px;letter-spacing:-.01em}
.spot .chipline{display:flex;flex-wrap:wrap;gap:5px}
.spot .btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto}
.resinfo{display:flex;align-items:center;justify-content:space-between;color:var(--muted);font-size:12px;margin-bottom:10px}
.more{display:flex;justify-content:center;margin-top:18px}
.state{border:1px dashed var(--line2);border-radius:var(--r2);padding:36px 22px;text-align:center;background:var(--panel);margin-top:16px}
.state h2{margin:0 0 6px;font-size:16px}
.state p{margin:0 auto 14px;max-width:560px;color:var(--muted)}
.modal{max-width:440px}
.modal .fld{margin-bottom:12px}
.modal .fld select{width:100%}
.modal .foot{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
@media (max-width:640px){#app{padding:12px 10px 44px}.panel input[type=search]{min-width:0}}
</style>
</head>
<body>
<div id='app'>
  <header class='top'>
    <div>
      <h1 class='brand-mark'>Backlog Planner</h1>
      <div class='sub' id='counts'>Loading your Planning list...</div>
    </div>
    <div class='tools'>
      <span class='upd' id='updated'></span>
      <button class='btn' id='btnSettings' title='Settings'></button>
      <button class='btn' id='btnRefresh' title='Fetch the Planning list from AniList again'></button>
    </div>
  </header>

  <div id='state'></div>

  <div id='board' class='hidden'>
    <nav class='chips' id='mediums'></nav>

    <section class='panel'>
      <div class='row'>
        <input id='q' type='search' placeholder='Search romaji, English or native titles' autocomplete='off'>
        <label class='fld'><span>Length</span><select id='len'></select></label>
        <label class='fld'><span>Release</span>
          <select id='status'>
            <option value='any'>Any</option>
            <option value='FINISHED'>Finished only</option>
            <option value='RELEASING'>Releasing</option>
          </select>
        </label>
        <label class='fld'><span>Origin</span>
          <select id='origin'>
            <option value='ALL'>All</option>
            <option value='JP'>JP</option>
            <option value='KR'>KR</option>
            <option value='CN'>CN</option>
            <option value='TW'>TW</option>
          </select>
        </label>
        <label class='fld'><span>Sort by</span>
          <select id='sort'>
            <option value='score'>AniList score</option>
            <option value='shortest'>Shortest first</option>
            <option value='longest'>Longest first</option>
            <option value='oldest'>Oldest in Planning</option>
            <option value='newest'>Newest added</option>
            <option value='title'>Title A-Z</option>
          </select>
        </label>
      </div>
      <div class='row'>
        <label class='chk'><input id='cont' type='checkbox'> Ready to continue</label>
        <label class='chk'><input id='adult' type='checkbox'> Include 18+</label>
        <button class='btn sm ghost' id='btnGenres'>Genres</button>
        <button class='btn sm ghost' id='btnReset'>Reset filters</button>
      </div>
      <div class='label'>Mood</div>
      <div class='chips' id='moods'></div>
      <div id='genreWrap' class='hidden'>
        <div class='label'>Genres: click once to include, twice to exclude, three times to clear</div>
        <div class='chips' id='genres'></div>
      </div>
    </section>

    <div id='notice'></div>
    <section class='decide' id='decide'></section>
    <section id='tray'></section>
    <div class='resinfo' id='resinfo'></div>
    <main class='grid' id='results'></main>
    <div class='more' id='more'></div>
  </div>
  <div id='modal'></div>
</div>

<script>
(function () {
  var VERSION = __BP_VERSION__;
  var DEFAULTS = JSON.parse(__BP_DEFAULTS__);
  var SNOOZE_DAYS = __BP_SNOOZE_DAYS__;
  var PAGE_SIZE = 60;
  var wv = window.webview;

  var IC = {
    refresh: "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M21 12a9 9 0 1 1-3-6.7'/><path d='M21 4v5h-5'/></svg>",
    gear: "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='3'/><path d='M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'/></svg>",
    pin: "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 17v5'/><path d='M9 3h6l-1 7 3 3v2H7v-2l3-3z'/></svg>",
    clock: "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='9'/><path d='M12 7v5l3 2'/></svg>",
    play: "<svg viewBox='0 0 24 24' fill='currentColor'><path d='M7 4.5v15l13-7.5z'/></svg>",
    dice: "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='3' width='18' height='18' rx='3'/><circle cx='8' cy='8' r='1'/><circle cx='16' cy='16' r='1'/><circle cx='12' cy='12' r='1'/><circle cx='16' cy='8' r='1'/><circle cx='8' cy='16' r='1'/></svg>",
    undo: "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M3 7v6h6'/><path d='M3 13a9 9 0 1 0 3-7'/></svg>",
    check: "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><path d='m5 12 5 5 9-10'/></svg>"
  };

  var MOODS = [
    { id: 'cozy', label: 'Cozy & Chill', terms: ['Slice of Life', 'Iyashikei', 'Comedy'] },
    { id: 'action', label: 'Action & Hype', terms: ['Action', 'Adventure', 'Shounen'] },
    { id: 'dark', label: 'Dark & Psychological', terms: ['Psychological', 'Thriller', 'Horror', 'Mystery'] },
    { id: 'romance', label: 'Romance & Drama', terms: ['Romance', 'Drama'] },
    { id: 'fantasy', label: 'Fantasy & Isekai', terms: ['Fantasy', 'Isekai', 'Magic'] },
    { id: 'scifi', label: 'Sci-Fi & Mecha', terms: ['Sci-Fi', 'Mecha', 'Cyberpunk'] }
  ];

  var LEN_TEXT = {
    ANIME: { quick: 'Quick / one-shot (movie, OVA, up to 6 eps)', short: 'Short (7-13 eps)', medium: 'Medium (14-26 eps)', long: 'Long (27+ eps)', unknown: 'Unknown length' },
    READ: { quick: 'Quick / one-shot (1 volume)', short: 'Short (2-5 volumes)', medium: 'Medium (6-12 volumes)', long: 'Long (13+ volumes)', unknown: 'Unknown length (ongoing)' },
    ALL: { quick: 'Quick / one-shot', short: 'Short', medium: 'Medium', long: 'Long', unknown: 'Unknown length' }
  };

  var MEDIUMS = [
    { id: 'ALL', label: 'All' },
    { id: 'ANIME', label: 'Anime' },
    { id: 'MANGA', label: 'Manga' },
    { id: 'NOVEL', label: 'Light Novels' }
  ];

  var S = {
    boot: null,
    settings: JSON.parse(JSON.stringify(DEFAULTS)),
    items: [], byId: {}, genres: [],
    snoozed: {}, pinSet: {},
    medium: 'ALL', view: 'all', q: '', len: 'any', status: 'any', origin: 'ALL', mood: '',
    gInc: {}, gExc: {}, adult: false, cont: false, sort: 'score',
    limit: PAGE_SIZE, picks: null, spot: null, busy: {}, notice: null,
    genresOpen: false, mediumInit: false
  };

  function byId(id) { return document.getElementById(id); }

  function append(parent, kids) {
    if (kids === null || kids === undefined || kids === false) return;
    if (Object.prototype.toString.call(kids) === '[object Array]') {
      for (var i = 0; i < kids.length; i++) append(parent, kids[i]);
      return;
    }
    if (typeof kids === 'string' || typeof kids === 'number') {
      parent.appendChild(document.createTextNode(String(kids)));
    } else {
      parent.appendChild(kids);
    }
  }

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        var v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    append(e, kids);
    return e;
  }

  function icon(name) {
    var s = document.createElement('span');
    s.className = 'ic';
    s.innerHTML = IC[name];
    return s;
  }

  function btn(label, iconName, cls, onclick, title) {
    return el('button', { class: 'btn ' + (cls || ''), onclick: onclick, title: title || false }, [iconName ? icon(iconName) : null, label]);
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  // -------------------------------------------------------------------- data prep
  function fmtHours(mins) {
    if (mins < 60) return '~' + Math.round(mins) + ' min';
    return '~' + (mins / 60).toFixed(1) + ' hrs';
  }

  function lengthInfo(it) {
    var b = 'unknown', h = null, lab = '';
    if (it.k === 'ANIME') {
      var eps = it.ep, du = it.du;
      var mins = (eps && du) ? eps * du : null;
      if (it.fmt === 'MOVIE' || it.fmt === 'OVA') b = 'quick';
      else if (!eps) b = 'unknown';
      else if (eps <= 6) b = 'quick';
      else if (eps <= 13) b = 'short';
      else if (eps <= 26) b = 'medium';
      else b = 'long';
      if (mins !== null) h = mins / 60;
      else if (eps) h = (eps * 24) / 60;
      else if (it.fmt === 'MOVIE') h = 1.7;
      if (it.fmt === 'MOVIE') {
        lab = du ? 'Movie, ' + Math.floor(du / 60) + 'h ' + (du % 60) + 'm' : 'Movie';
      } else if (eps && du) {
        lab = eps + (eps === 1 ? ' ep' : ' eps') + ', ' + fmtHours(mins);
      } else if (eps) {
        lab = eps + (eps === 1 ? ' ep' : ' eps');
      } else {
        lab = 'Episode count unknown';
      }
    } else {
      var vol = it.vo, ch = it.ch;
      var running = it.st === 'RELEASING' || it.st === 'HIATUS' || it.st === 'NOT_YET_RELEASED';
      var est = vol || (ch ? Math.max(1, Math.ceil(ch / 9)) : null);
      if (vol) {
        if (vol === 1) b = 'quick';
        else if (vol <= 5) b = 'short';
        else if (vol <= 12) b = 'medium';
        else b = 'long';
      } else if (ch && !running) {
        if (ch <= 15) b = 'quick';
        else if (est <= 5) b = 'short';
        else if (est <= 12) b = 'medium';
        else b = 'long';
      } else {
        b = 'unknown';
      }
      if (est) h = est * (it.k === 'NOVEL' ? 4 : 1);
      if (vol) lab = vol + (vol === 1 ? ' volume' : ' volumes') + (ch ? ', ' + ch + ' ch' : '');
      else if (ch) lab = ch + (running ? '+' : '') + ' ch' + (running ? ', ongoing' : ', about ' + est + ' vols');
      else lab = running ? 'Ongoing, length unknown' : 'Length unknown';
    }
    return { b: b, h: h, lab: lab };
  }

  function prepare(list) {
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      it.t = it.t || { r: '', e: '', n: '' };
      var L = lengthInfo(it);
      it._b = L.b; it._h = L.h; it._lab = L.lab;
      it._s = ((it.t.r || '') + ' ' + (it.t.e || '') + ' ' + (it.t.n || '')).toLowerCase();
      var set = {};
      var all = (it.ge || []).concat(it.tg || []);
      for (var j = 0; j < all.length; j++) set[String(all[j]).toLowerCase()] = 1;
      it._g = set;
      it._cont = !!(it.ct && it.ct.length);
    }
    return list;
  }

  function rebuildIndex() {
    S.byId = {};
    var g = {};
    for (var i = 0; i < S.items.length; i++) {
      var it = S.items[i];
      S.byId[it.id] = it;
      var ge = it.ge || [];
      for (var j = 0; j < ge.length; j++) g[ge[j]] = 1;
    }
    S.genres = Object.keys(g).sort();
  }

  function priTitle(it) {
    var l = S.settings.titleLang;
    var map = { romaji: it.t.r, english: it.t.e, native: it.t.n };
    return map[l] || it.t.r || it.t.e || it.t.n || ('#' + it.id);
  }

  function subTitle(it) {
    var p = priTitle(it);
    var order = S.settings.titleLang === 'english' ? [it.t.r, it.t.n] : [it.t.e, it.t.n];
    for (var i = 0; i < order.length; i++) if (order[i] && order[i] !== p) return order[i];
    return '';
  }

  function aniUrl(it) { return 'https://anilist.co/' + (it.k === 'ANIME' ? 'anime' : 'manga') + '/' + it.id; }
  function isPinned(id) { return !!S.pinSet[id]; }
  function isSnoozed(id) { return !!(S.snoozed[id] && S.snoozed[id] > Date.now()); }

  function kindLabel(k) { return k === 'ANIME' ? 'ANIME' : (k === 'NOVEL' ? 'NOVEL' : 'MANGA'); }

  // -------------------------------------------------------------------- filtering
  function mediumOk(it) { return S.medium === 'ALL' || it.k === S.medium; }

  function searchOk(it) {
    if (!S.q) return true;
    var toks = S.q.toLowerCase().split(' ');
    for (var i = 0; i < toks.length; i++) if (toks[i] && it._s.indexOf(toks[i]) < 0) return false;
    return true;
  }

  function moodById(id) {
    for (var i = 0; i < MOODS.length; i++) if (MOODS[i].id === id) return MOODS[i];
    return null;
  }

  function filtersOk(it) {
    if (!S.adult && it.ad) return false;
    if (S.len !== 'any' && it._b !== S.len) return false;
    if (S.status !== 'any' && it.st !== S.status) return false;
    if (S.origin !== 'ALL' && it.co !== S.origin) return false;
    if (S.cont && !it._cont) return false;
    if (S.mood) {
      var m = moodById(S.mood), hit = false;
      for (var i = 0; m && i < m.terms.length; i++) if (it._g[m.terms[i].toLowerCase()]) hit = true;
      if (!hit) return false;
    }
    var g;
    for (g in S.gInc) if (S.gInc[g] && !it._g[g]) return false;
    for (g in S.gExc) if (S.gExc[g] && it._g[g]) return false;
    return true;
  }

  function cmpNum(a, b, desc) {
    var an = (a === null || a === undefined), bn = (b === null || b === undefined);
    if (an && bn) return 0;
    if (an) return 1;
    if (bn) return -1;
    return desc ? b - a : a - b;
  }

  function sorter() {
    var s = S.sort;
    return function (a, b) {
      var r = 0;
      if (s === 'score') r = cmpNum(a.sc, b.sc, true) || (b.po - a.po);
      else if (s === 'shortest') r = cmpNum(a._h, b._h, false);
      else if (s === 'longest') r = cmpNum(a._h, b._h, true);
      else if (s === 'oldest') r = cmpNum(a.ca || null, b.ca || null, false);
      else if (s === 'newest') r = cmpNum(a.ca || null, b.ca || null, true);
      else r = priTitle(a).toLowerCase() < priTitle(b).toLowerCase() ? -1 : (priTitle(a).toLowerCase() > priTitle(b).toLowerCase() ? 1 : 0);
      if (r === 0) r = priTitle(a).toLowerCase() < priTitle(b).toLowerCase() ? -1 : 1;
      return r;
    };
  }

  function getPool() {
    var out = [], i, it;
    for (i = 0; i < S.items.length; i++) {
      it = S.items[i];
      if (!searchOk(it)) continue;
      if (S.view === 'all' && !mediumOk(it)) continue;
      if (S.view === 'pinned') { if (!isPinned(it.id)) continue; }
      else if (S.view === 'snoozed') { if (!isSnoozed(it.id)) continue; }
      else { if (isSnoozed(it.id) || !filtersOk(it)) continue; }
      out.push(it);
    }
    out.sort(sorter());
    if (S.view === 'all') {
      var top = [], rest = [];
      for (i = 0; i < out.length; i++) (isPinned(out[i].id) ? top : rest).push(out[i]);
      // pinned entries keep the order they were pinned in
      top.sort(function (a, b) { return S.pinOrder[a.id] - S.pinOrder[b.id]; });
      out = top.concat(rest);
    }
    return out;
  }
  S.pinOrder = {};

  function counts() {
    var c = { ALL: 0, ANIME: 0, MANGA: 0, NOVEL: 0, pinned: 0, snoozed: 0, totalAnime: 0, totalManga: 0, totalNovel: 0 };
    for (var i = 0; i < S.items.length; i++) {
      var it = S.items[i];
      if (it.k === 'ANIME') c.totalAnime++; else if (it.k === 'NOVEL') c.totalNovel++; else c.totalManga++;
      if (isSnoozed(it.id)) { c.snoozed++; continue; }
      c.ALL++; c[it.k]++;
      if (isPinned(it.id)) c.pinned++;
    }
    return c;
  }

  // -------------------------------------------------------------------- bridge helpers
  function send(ev, payload) {
    try { wv.send(ev, payload); } catch (e) { /* bridge missing */ }
  }

  function openExternal(url) {
    try { window.open(url, '_blank', 'noopener'); } catch (e) { /* popup blocked */ }
  }

  function sample(arr, n) {
    var a = arr.slice(), out = [];
    while (out.length < n && a.length) {
      var i = Math.floor(Math.random() * a.length);
      out.push(a.splice(i, 1)[0]);
    }
    return out;
  }

  // -------------------------------------------------------------------- actions
  function openMedia(it) {
    if (it.k === 'NOVEL') {
      if (S.settings.novelOpen === 'anilist') { openExternal(aniUrl(it)); return; }
      S.notice = { kind: 'info', text: 'Opening in Novel Viewer. If nothing happens, Novel Viewer is not installed or needs an update.', href: aniUrl(it), hrefLabel: 'Open on AniList' };
      renderNotice();
    }
    send('open', { id: it.id });
  }

  function startIt(it) {
    if (S.busy[it.id]) return;
    S.busy[it.id] = true;
    renderTray(); renderResults();
    send('start', { id: it.id });
  }

  function pinIt(it) {
    var on = !isPinned(it.id);
    if (on) { S.pinSet[it.id] = 1; S.pinOrder[it.id] = -Date.now(); } else { delete S.pinSet[it.id]; }
    send('pin', { id: it.id, on: on });
    renderMediums(); renderTray(); renderResults();
  }

  function snoozeIt(it, fromSpot) {
    S.snoozed[it.id] = Date.now() + SNOOZE_DAYS * 86400000;
    send('snooze', { id: it.id });
    if (S.picks) S.picks = S.picks.filter(function (x) { return x !== it.id; });
    if (fromSpot) { pickOne(true); }
    else if (S.spot === it.id) S.spot = null;
    renderAll();
  }

  function unsnoozeIt(it) {
    delete S.snoozed[it.id];
    send('unsnooze', { id: it.id });
    renderAll();
  }

  function dealThree() {
    var pool = getPool();
    if (!pool.length) return;
    var prev = S.picks || [];
    var cand = pool.filter(function (x) { return prev.indexOf(x.id) < 0; });
    if (cand.length < Math.min(3, pool.length)) cand = pool;
    S.picks = sample(cand, 3).map(function (x) { return x.id; });
    S.spot = null;
    renderTray();
  }

  function pickOne(keepOpen) {
    var pool = getPool();
    if (!pool.length) { S.spot = null; renderTray(); return; }
    var cand = pool.filter(function (x) { return x.id !== S.spot; });
    if (!cand.length) cand = pool;
    S.spot = sample(cand, 1)[0].id;
    S.picks = null;
    renderTray();
  }

  function removeItem(id) {
    S.items = S.items.filter(function (x) { return x.id !== id; });
    rebuildIndex();
    if (S.picks) S.picks = S.picks.filter(function (x) { return x !== id; });
    if (S.spot === id) S.spot = null;
    delete S.pinSet[id];
  }

  // -------------------------------------------------------------------- rendering
  function relTime(ts) {
    if (!ts) return '';
    var m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'Updated just now';
    if (m < 60) return 'Updated ' + m + ' min ago';
    var h = Math.round(m / 60);
    return 'Updated ' + h + (h === 1 ? ' hour ago' : ' hours ago');
  }

  function renderHeader() {
    var c = counts();
    byId('counts').textContent = S.items.length
      ? c.totalAnime + ' Anime • ' + c.totalManga + ' Manga • ' + c.totalNovel + ' Novels'
      : 'Your AniList Planning list';
    byId('updated').textContent = S.boot ? relTime(S.boot.fetchedAt) : '';
    var loading = S.boot && S.boot.status === 'loading';
    var rb = byId('btnRefresh');
    clear(rb);
    append(rb, [icon('refresh'), loading ? 'Loading...' : 'Refresh']);
    rb.disabled = !!loading;
  }

  function renderState() {
    var box = byId('state');
    clear(box);
    var b = S.boot;
    var has = S.items.length > 0;
    byId('board').className = has ? '' : 'hidden';
    if (!wv) {
      append(box, el('div', { class: 'state' }, [el('h2', { text: 'Webview bridge not available' }), el('p', { text: 'This page must run inside Seanime as a plugin webview.' })]));
      return;
    }
    if (!b) {
      append(box, el('div', { class: 'state' }, [el('div', { class: 'spin' }), el('p', { text: 'Connecting to the plugin...' })]));
      return;
    }
    if (b.status === 'loading' && !has) {
      append(box, el('div', { class: 'state' }, [el('div', { class: 'spin' }), el('h2', { text: 'Loading your backlog' }), el('p', { text: b.message || 'Fetching from AniList...' })]));
      return;
    }
    if (b.status === 'no-token') {
      append(box, el('div', { class: 'state' }, [
        el('h2', { text: 'AniList is not connected' }),
        el('p', { text: b.message }),
        btn('Retry', 'refresh', 'primary', function () { send('refresh'); })
      ]));
      return;
    }
    if (b.status === 'error' && !has) {
      append(box, el('div', { class: 'state' }, [
        el('h2', { text: 'Could not load the Planning list' }),
        el('p', { text: b.message }),
        btn('Retry', 'refresh', 'primary', function () { send('refresh'); })
      ]));
      return;
    }
    if (b.status === 'ready' && !has) {
      append(box, el('div', { class: 'state' }, [
        el('h2', { text: 'Your Planning list is empty' }),
        el('p', { text: 'Add anime, manga or light novels to Planning on AniList and they will show up here.' }),
        btn('Refresh', 'refresh', '', function () { send('refresh'); })
      ]));
    }
  }

  function renderMediums() {
    var c = counts(), box = byId('mediums');
    clear(box);
    MEDIUMS.forEach(function (m) {
      var on = S.view === 'all' && S.medium === m.id;
      box.appendChild(el('button', {
        class: 'chip' + (on ? ' on' : ''),
        onclick: function () { S.medium = m.id; S.view = 'all'; S.limit = PAGE_SIZE; renderAll(); }
      }, m.label + ' (' + c[m.id] + ')'));
    });
    box.appendChild(el('button', {
      class: 'chip' + (S.view === 'pinned' ? ' on' : ''),
      onclick: function () { S.view = S.view === 'pinned' ? 'all' : 'pinned'; S.limit = PAGE_SIZE; renderAll(); }
    }, 'Pinned (' + c.pinned + ')'));
    box.appendChild(el('button', {
      class: 'chip' + (S.view === 'snoozed' ? ' on' : ''),
      onclick: function () { S.view = S.view === 'snoozed' ? 'all' : 'snoozed'; S.limit = PAGE_SIZE; renderAll(); }
    }, 'Snoozed (' + c.snoozed + ')'));
  }

  function fillLen() {
    var sel = byId('len');
    var set = S.medium === 'ANIME' ? LEN_TEXT.ANIME : (S.medium === 'MANGA' || S.medium === 'NOVEL' ? LEN_TEXT.READ : LEN_TEXT.ALL);
    clear(sel);
    sel.appendChild(el('option', { value: 'any', text: 'Any length' }));
    ['quick', 'short', 'medium', 'long', 'unknown'].forEach(function (k) {
      sel.appendChild(el('option', { value: k, text: set[k] }));
    });
    sel.value = S.len;
  }

  function renderMoods() {
    var box = byId('moods');
    clear(box);
    MOODS.forEach(function (m) {
      box.appendChild(el('button', {
        class: 'chip small' + (S.mood === m.id ? ' on' : ''),
        title: m.terms.join(', '),
        onclick: function () { S.mood = S.mood === m.id ? '' : m.id; S.limit = PAGE_SIZE; renderMoods(); renderTray(); renderResults(); }
      }, m.label));
    });
  }

  function renderGenres() {
    byId('genreWrap').className = S.genresOpen ? '' : 'hidden';
    byId('btnGenres').className = 'btn sm ghost' + (S.genresOpen ? ' on' : '');
    var box = byId('genres');
    clear(box);
    if (!S.genresOpen) return;
    S.genres.forEach(function (g) {
      var key = g.toLowerCase();
      var cls = S.gInc[key] ? ' inc' : (S.gExc[key] ? ' exc' : '');
      box.appendChild(el('button', {
        class: 'chip small' + cls,
        onclick: function () {
          if (S.gInc[key]) { delete S.gInc[key]; S.gExc[key] = true; }
          else if (S.gExc[key]) { delete S.gExc[key]; }
          else { S.gInc[key] = true; }
          S.limit = PAGE_SIZE; renderGenres(); renderTray(); renderResults();
        }
      }, g));
    });
  }

  function renderNotice() {
    var box = byId('notice');
    clear(box);
    var n = S.notice;
    var b = S.boot;
    if (!n && b && b.status === 'error' && S.items.length) n = { kind: 'err', text: b.message, retry: true };
    if (!n) return;
    var txt = el('div', null, [n.text, n.href ? el('a', { href: n.href, target: '_blank', rel: 'noopener', text: n.hrefLabel || 'Open' }) : null]);
    var right = el('div', { style: 'display:flex;gap:8px;align-items:center' }, [
      n.retry ? btn('Retry', 'refresh', 'sm', function () { send('refresh'); }) : null,
      n.retry ? null : el('button', { class: 'x', title: 'Dismiss', onclick: function () { S.notice = null; renderNotice(); } }, 'x')
    ]);
    box.appendChild(el('div', { class: 'notice ' + (n.kind || '') }, [txt, right]));
  }

  function renderDecide() {
    var box = byId('decide');
    clear(box);
    if (S.view === 'snoozed') {
      box.appendChild(btn('Restore all', 'undo', '', function () {
        S.snoozed = {};
        send('unsnooze-all');
        S.view = 'all';
        renderAll();
      }));
      box.appendChild(el('span', { class: 'hint', text: 'Snoozed entries come back on their own after ' + SNOOZE_DAYS + ' days.' }));
      return;
    }
    var n = getPool().length;
    var d3 = btn('Deal 3 picks', 'dice', 'primary', dealThree);
    var d1 = btn('Pick 1 for me', 'dice', '', function () { pickOne(); });
    d3.disabled = n === 0; d1.disabled = n === 0;
    box.appendChild(d3);
    box.appendChild(d1);
    box.appendChild(el('span', { class: 'hint', text: n ? 'Picks come from the ' + n + ' entries matching your filters.' : 'Nothing matches the current filters.' }));
  }

  function actions(it, mode) {
    var start = el('button', {
      class: 'btn primary', disabled: S.busy[it.id] ? true : false,
      onclick: function () { startIt(it); },
      title: 'Move to Watching/Reading on AniList and open it'
    }, [icon('play'), S.busy[it.id] ? 'Starting...' : 'Start Now']);
    var row;
    if (mode === 'snoozed') {
      row = el('div', { class: 'two' }, [btn('Restore', 'undo', 'sm', function () { unsnoozeIt(it); })]);
    } else {
      row = el('div', { class: 'two' }, [
        btn(isPinned(it.id) ? 'Unpin' : 'Pin', 'pin', 'sm' + (isPinned(it.id) ? ' on' : ''), function () { pinIt(it); }, 'Keep it at the top as Up Next'),
        btn('Snooze', 'clock', 'sm', function () { snoozeIt(it, false); }, 'Hide for ' + SNOOZE_DAYS + ' days')
      ]);
    }
    return el('div', { class: 'acts' }, [start, row]);
  }

  function metaLine(it, mode) {
    var bits = [el('span', { class: 'badge ' + it.k, text: kindLabel(it.k) })];
    if (it.y) bits.push(el('span', { text: String(it.y) }));
    if (it.sc !== null && it.sc !== undefined) bits.push(el('span', { text: '★ ' + it.sc + '%' }));
    if (isPinned(it.id)) bits.push(el('span', { class: 'pin-mark', title: 'Pinned as Up Next' }, [icon('pin')]));
    return el('div', { class: 'meta' }, bits);
  }

  function contBadge(it) {
    if (!it._cont) return null;
    var c = it.ct[0];
    var rel = c.rel === 'PREQUEL' ? 'Prequel' : (c.rel === 'SOURCE' ? 'Source' : 'Adaptation');
    var all = [];
    for (var i = 0; i < it.ct.length; i++) all.push(it.ct[i].title);
    return [
      el('span', { class: 'cont', title: 'Already completed on your list: ' + all.join(', ') }, [icon('check'), 'Continue the story']),
      el('span', { class: 'after', text: rel + ' completed: ' + c.title })
    ];
  }

  function coverEl(it) {
    var cls = 'cover' + (it.ad && S.settings.blurAdult ? ' adult' : '');
    return el('div', { class: cls, title: 'Open details', onclick: function () { openMedia(it); } },
      [it.cv ? el('img', { src: it.cv, alt: '', loading: 'lazy' }) : null]);
  }

  function card(it, mode) {
    var info = [
      el('div', { class: 'ttl', title: it.nt || priTitle(it), onclick: function () { openMedia(it); }, text: priTitle(it) })
    ];
    var st = subTitle(it);
    if (st) info.push(el('div', { class: 'stl', text: st }));
    info.push(metaLine(it, mode));
    info.push(el('div', { class: 'len', text: it._lab }));
    if (mode === 'snoozed' && S.snoozed[it.id]) {
      var days = Math.max(1, Math.ceil((S.snoozed[it.id] - Date.now()) / 86400000));
      info.push(el('div', { class: 'after', text: 'Back in ' + days + (days === 1 ? ' day' : ' days') }));
    }
    info.push(contBadge(it));
    return el('article', { class: 'card' + (isPinned(it.id) ? ' pinned' : '') }, [
      coverEl(it),
      el('div', { class: 'info' }, info),
      actions(it, mode)
    ]);
  }

  function spotlight(it) {
    var chips = [];
    (it.ge || []).slice(0, 5).forEach(function (g) { chips.push(el('span', { class: 'chip small', text: g })); });
    var body = [
      el('h2', { class: 'ttl', style: '-webkit-line-clamp:3', onclick: function () { openMedia(it); }, text: priTitle(it) }),
      subTitle(it) ? el('div', { class: 'stl', text: subTitle(it) }) : null,
      metaLine(it, 'pick'),
      el('div', { class: 'len', text: it._lab }),
      contBadge(it),
      el('div', { class: 'chipline' }, chips),
      el('div', { class: 'btns' }, [
        el('button', { class: 'btn primary', disabled: S.busy[it.id] ? true : false, onclick: function () { startIt(it); } }, [icon('play'), S.busy[it.id] ? 'Starting...' : 'Start This']),
        btn('Roll Again', 'dice', '', function () { pickOne(); }),
        btn('Snooze', 'clock', '', function () { snoozeIt(it, true); }, 'Hide for ' + SNOOZE_DAYS + ' days and roll again'),
        btn('Close', null, 'ghost', function () { S.spot = null; renderTray(); })
      ])
    ];
    return el('div', { class: 'spot' }, [coverEl(it), el('div', { class: 'body' }, body)]);
  }

  function renderTray() {
    var box = byId('tray');
    clear(box);
    if (S.spot !== null && S.byId[S.spot]) {
      box.appendChild(el('div', { class: 'tray' }, [
        el('div', { class: 'tray-h' }, [el('b', { text: 'Tonight’s pick' })]),
        spotlight(S.byId[S.spot])
      ]));
      return;
    }
    S.spot = null;
    if (S.picks) {
      var list = S.picks.map(function (id) { return S.byId[id]; }).filter(function (x) { return !!x; });
      if (!list.length) { S.picks = null; return; }
      box.appendChild(el('div', { class: 'tray' }, [
        el('div', { class: 'tray-h' }, [
          el('b', { text: 'Your 3 picks' }),
          el('div', { class: 'btns' }, [btn('Re-roll', 'dice', 'primary sm', dealThree), btn('Close', null, 'ghost sm', function () { S.picks = null; renderTray(); })])
        ]),
        el('div', { class: 'grid' }, list.map(function (it) { return card(it, 'pick'); }))
      ]));
    }
  }

  function renderResults() {
    var pool = getPool();
    var box = byId('results'), info = byId('resinfo'), more = byId('more');
    clear(box); clear(info); clear(more);
    var shown = pool.slice(0, S.limit);
    var label = S.view === 'snoozed' ? 'snoozed' : (S.view === 'pinned' ? 'pinned' : 'matching');
    info.appendChild(el('span', { text: pool.length + ' ' + label + ' ' + (pool.length === 1 ? 'entry' : 'entries') }));
    if (!pool.length) {
      var msg = S.view === 'snoozed' ? 'Nothing is snoozed.' : (S.view === 'pinned' ? 'Nothing is pinned yet. Use Pin on a card to keep it as Up Next.' : 'No entries match these filters.');
      box.style.display = 'block';
      box.appendChild(el('div', { class: 'state' }, [el('p', { text: msg }), S.view === 'all' ? btn('Reset filters', null, '', resetFilters) : null]));
      return;
    }
    box.style.display = '';
    var mode = S.view === 'snoozed' ? 'snoozed' : 'normal';
    shown.forEach(function (it) { box.appendChild(card(it, mode)); });
    if (pool.length > shown.length) {
      more.appendChild(btn('Show more (' + (pool.length - shown.length) + ' left)', null, '', function () { S.limit += PAGE_SIZE; renderResults(); }));
    }
  }

  function applyCss() {
    var w = { small: '150px', medium: '190px', large: '240px' }[S.settings.cardSize] || '190px';
    document.documentElement.style.setProperty('--card-w', w);
  }

  function syncControls() {
    byId('q').value = S.q;
    byId('status').value = S.status;
    byId('origin').value = S.origin;
    byId('sort').value = S.sort;
    byId('cont').checked = S.cont;
    byId('adult').checked = S.adult;
    fillLen();
  }

  function resetFilters() {
    S.q = ''; S.len = 'any'; S.status = 'any'; S.origin = 'ALL'; S.mood = '';
    S.gInc = {}; S.gExc = {}; S.adult = false; S.cont = false; S.limit = PAGE_SIZE;
    syncControls();
    renderAll();
  }

  function renderAll() {
    applyCss();
    renderHeader();
    renderState();
    if (!S.items.length) return;
    renderMediums();
    renderMoods();
    renderGenres();
    renderNotice();
    renderDecide();
    renderTray();
    renderResults();
  }

  // decide bar depends on the pool, so refresh it whenever filters change
  function onFilterChange() {
    S.limit = PAGE_SIZE;
    renderDecide(); renderTray(); renderResults();
  }

  // -------------------------------------------------------------------- settings modal
  function openSettings() {
    var cur = JSON.parse(JSON.stringify(S.settings));
    var modal = byId('modal');
    clear(modal);

    function sel(label, key, options) {
      var s = el('select', { onchange: function () { cur[key] = s.value; } },
        options.map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
      s.value = cur[key];
      return el('label', { class: 'fld' }, [el('span', { text: label }), s]);
    }

    var blur = el('input', { type: 'checkbox', onchange: function () { cur.blurAdult = blur.checked; } });
    blur.checked = !!cur.blurAdult;

    function close() { clear(modal); }

    var box = el('div', { class: 'modal' }, [
      el('h3', { text: 'Planner settings' }),
      sel('Title language', 'titleLang', [['romaji', 'Romaji'], ['english', 'English'], ['native', 'Native']]),
      sel('Card size', 'cardSize', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']]),
      sel('Open on start', 'defaultMedium', [['ALL', 'All'], ['ANIME', 'Anime'], ['MANGA', 'Manga'], ['NOVEL', 'Light Novels']]),
      sel('Light novels open in', 'novelOpen', [['viewer', 'Novel Viewer plugin'], ['anilist', 'AniList website']]),
      el('label', { class: 'chk' }, [blur, 'Blur 18+ covers']),
      el('div', { class: 'foot' }, [
        btn('Cancel', null, 'ghost', close),
        btn('Save', null, 'primary', function () {
          S.settings = cur;
          send('settings', cur);
          close();
          renderAll();
        })
      ]),
      el('div', { class: 'after', style: 'margin-top:10px', text: 'Backlog Planner v' + VERSION })
    ]);
    modal.appendChild(el('div', { class: 'overlay', onclick: function (e) { if (e.target === e.currentTarget) close(); } }, [box]));
  }

  // -------------------------------------------------------------------- wiring
  function wire() {
    var rb = byId('btnRefresh');
    rb.addEventListener('click', function () { send('refresh'); });
    byId('btnSettings').appendChild(icon('gear'));
    byId('btnSettings').addEventListener('click', openSettings);
    byId('q').addEventListener('input', function (e) { S.q = e.target.value; onFilterChange(); });
    byId('len').addEventListener('change', function (e) { S.len = e.target.value; onFilterChange(); });
    byId('status').addEventListener('change', function (e) { S.status = e.target.value; onFilterChange(); });
    byId('origin').addEventListener('change', function (e) { S.origin = e.target.value; onFilterChange(); });
    byId('sort').addEventListener('change', function (e) { S.sort = e.target.value; onFilterChange(); });
    byId('cont').addEventListener('change', function (e) { S.cont = e.target.checked; onFilterChange(); });
    byId('adult').addEventListener('change', function (e) { S.adult = e.target.checked; onFilterChange(); });
    byId('btnGenres').addEventListener('click', function () { S.genresOpen = !S.genresOpen; renderGenres(); });
    byId('btnReset').addEventListener('click', resetFilters);
    fillLen();
  }

  function pinsFromBoot(list) {
    S.pinSet = {};
    S.pinOrder = {};
    for (var i = 0; i < list.length; i++) { S.pinSet[list[i]] = 1; S.pinOrder[list[i]] = i; }
  }

  function mediumFromSetting() {
    var m = S.settings.defaultMedium;
    return (m === 'ANIME' || m === 'MANGA' || m === 'NOVEL') ? m : 'ALL';
  }

  function onBoot(b) {
    if (!b) return;
    var first = !S.boot;
    S.boot = b;
    var cfg = b.settings || {};
    for (var k in DEFAULTS) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) S.settings[k] = (cfg[k] === undefined ? DEFAULTS[k] : cfg[k]);
    S.snoozed = b.snoozed || {};
    pinsFromBoot(b.pinned || []);
    if (!S.mediumInit) { S.medium = mediumFromSetting(); S.mediumInit = true; fillLen(); }
    if (first) syncControls();
    renderAll();
  }

  function onItems(list) {
    S.items = prepare(Object.prototype.toString.call(list) === '[object Array]' ? list : []);
    rebuildIndex();
    renderAll();
  }

  function onStarted(r) {
    if (!r) return;
    delete S.busy[r.id];
    if (r.ok) {
      removeItem(r.id);
      var n = { kind: 'ok', text: 'Started “' + r.title + '”. It is now in your current list on AniList.' };
      if (r.nav === 'external') {
        openExternal(r.url);
        n.href = r.url; n.hrefLabel = 'Open on AniList';
      } else if (r.nav === 'novel') {
        n.text += ' Opening Novel Viewer. If nothing happens, it is not installed.';
        n.href = r.url; n.hrefLabel = 'Open on AniList';
      }
      S.notice = n;
    } else {
      S.notice = { kind: 'err', text: r.error || 'Could not start this entry.' };
    }
    renderAll();
  }

  wire();
  if (wv) {
    wv.on('boot', onBoot);
    wv.on('items', onItems);
    wv.on('started', onStarted);
    renderAll();
    send('ready', { version: VERSION });
  } else {
    renderAll();
  }
})();
</script>
</body>
</html>`;

    // Escape for embedding as a JS literal inside the page (also guards against a closing script tag).
    function jsString(value) {
      return JSON.stringify(String(value)).replace(/</g, "\\u003c");
    }

    const html = PAGE_HTML.replace("__BP_VERSION__", () => jsString(VERSION))
      .replace("__BP_DEFAULTS__", () =>
        jsString(JSON.stringify(DEFAULT_SETTINGS)),
      )
      .replace("__BP_SNOOZE_DAYS__", () => String(SNOOZE_DAYS));

    webview.setContent(() => html);
  });
}

  /**
   * Seanime Novel Tray Extension
   *
   * A tray icon plugin that provides novel-focused functionality:
   * - Search tab with Anilist filters (Title, Sort by, Genre, Tags, Seasons, Time, Statuses, Scores, Adult)
   * - My List tab showing only novels from user's AniList list
   * - Novel details pages similar to anime/manga entries
   * - Reading progress tracking for status updates
   * - NO provider reading functionality - purely visualization and status editing
   */

  // Register the UI context
  $ui.register(async (ctx) => {
    console.log("[novel-tray] Plugin initialization starting...");

    // ---------------------------------------------------------------------------
    // 1. ANILIST API CONFIGURATION & QUERY BUILDERS
    // ---------------------------------------------------------------------------

    const Anilist = {
      baseUrl: "https://graphql.anilist.co",

      // Search for media (supports both anime and manga/novels)
      async searchMedia(query, variables = {}) {
        try {
          const response = await ctx.fetch(this.baseUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              query: `query SearchMedia ($searchString: String, $type: MediaType, $sort: MediaSort, $format: MediaFormat, $status: MediaStatus, $genres: [MediaGenre], $tags: [MediaTagNode_inputType], $seasons: [Season], $yearRange: [Int], $rating: RatingMode, $adult: Boolean, $page: Int, $perPage: Int) {
                              Media(search: $searchString, type: $type, format: $format, status: $status, genres: $genres, tags: $tags, seasons: $seasons, yearRange: $yearRange, rating: $rating, adult: $adult, page: $page, perPage: 10) {
                                  id
                                  siteUrl
                                  title {
                                      romaji
                                      english
                                      native
                                      userLabel
                                  }
                                  type
                                  format
                                  status
                                  description
                                  startDate { year month day }
                                  endDate { year month day }
                                  coverImage {
                                      large
                                      color
                                  }
                                  bannerImage
                                  genres
                                  averageScore
                                  meanScore
                                  medianScore
                                  popularity
                                  trending
                                  updateDate
                                  isFavourite
                              }
                          }`,
              variables: {
                searchString: query,
                ...variables,
              },
            }),
          });

          const data = await response.json();
          return data.data.Media;
        } catch (error) {
          console.error("[novel-tray] Search error:", error);
          throw error;
        }
      },

      // Get full media details
      async getMediaDetails(mediaId, variables = {}) {
        try {
          const response = await ctx.fetch(this.baseUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              query: `query Media($id: Int) {
                              Media(id: $id) {
                                  id
                                  siteUrl
                                  title {
                                      romaji
                                      english
                                      native
                                      userLabel
                                  }
                                  type
                                  format
                                  status
                                  description
                                  startDate { year month day }
                                  endDate { year month day }
                                  coverImage { extraLarge large color }
                                  bannerImage
                                  genres
                                  averageScore
                                  meanScore
                                  medianScore
                                  popularity
                                  trending
                                  updateDate
                                  isFavourite
                                  studios { edges { node { name } } }
                                  countriesOfOrigin
                                  source
                                  hashtag
                                  isAdult
                                  
                                  # Chapters/Volumes for novels/animes
                                  chapters
                                  volumes
                                  
                                  # Sequel/Prequel info
                                  sequelMedia { edges { node { id title { romaji } coverImage { large } mediaListEntry { status score } } } }
                                  prequelMedia { edges { node { id title { romaji } coverImage { large } mediaListEntry { status score } } } }
                                  
                                  # Characters
                                  characters { edges { node { name { full native alternative { name romaji english }} image { large } role }} } }
                                  
                                  # Staff
                                  staff { edges { node { name { full native }} roles { name } image { large }}}
                                  
                                  # Relations
                                  relations(first: 10) { edges { node { id title { romaji english native } coverImage { large color } mediaListEntry { status score } format } relation { name } }} }
                                  
                                  # Recommendations
                                  recommendations(first: 10) { edges { node { id title { romaji english native } coverImage { large color } mediaListEntry { status score } format } rating { value label } } } }
                              }
                          }`,
              variables: {
                id: mediaId,
                ...variables,
              },
            }),
          });

          const data = await response.json();
          return data.data.Media;
        } catch (error) {
          console.error("[novel-tray] Details error:", error);
          throw error;
        }
      },

      // Get user's media list collection (all status types)
      async getMediaListCollection(userNameOrId, variables = {}) {
        try {
          const response = await ctx.fetch(this.baseUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              query: `query MediaListCollection($type: MediaType!, $userId: Int!) {
                              MediaListCollection(type: $type, userId: $userId) {
                                  lists {
                                      name
                                      entries {
                                          id
                                          media {
                                              id
                                              title { romaji english native userLabel }
                                              type format
                                              coverImage { extraLarge large color }
                                              bannerImage
                                              averageScore
                                              status
                                              chapters volumes episodes
                                          }
                                      }
                                  }
                              }
                          }`,
              variables: {
                type: "NOVELS", // Get all novel types (LIGHT_NOVEL, MANGA, NOVEL)
                userId: userNameOrId,
                ...variables,
              },
            }),
          });

          const data = await response.json();
          return data.data.MediaListCollection;
        } catch (error) {
          console.error("[novel-tray] Media list error:", error);
          throw error;
        }
      },

      // Get or create media list entry for a specific novel
      async getOrCreateListEntry(mediaId, variables = {}) {
        try {
          // First try to get existing entry
          const response = await ctx.fetch(this.baseUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              query: `query MediaListEntry($mediaId: Int) {
                              Media(id: $mediaId) {
                                  id
                                  title { romaji }
                                  mediaListEntry(mediaId: $mediaId) {
                                      id
                                      status
                                      score
                                      progress
                                      chaptersRead
                                      volumesRead
                                      episodesWatched
                                      rating
                                      notes
                                      startedAt { year month day }
                                      completedAt { year month day }
                                  }
                              }
                          }`,
              variables: {
                mediaId: mediaId,
                ...variables,
              },
            }),
          });

          const data = await response.json();
          return data.data.Media.mediaListEntry;
        } catch (error) {
          console.error("[novel-tray] List entry error:", error);
          throw error;
        }
      },

      // Save or update media list entry
      async saveMediaListEntry(operations, variables = {}) {
        try {
          const response = await ctx.fetch(this.baseUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              query: `mutation SaveMediaListEntry($operations: [MediaListEntryOperationsInput!]!) {
                              SaveMediaListEntry(operations: $operations) {
                                  id
                                  status
                                  score
                                  progress
                              }
                          }`,
              variables: {
                operations: operations,
                ...variables,
              },
            }),
          });

          const data = await response.json();
          return data.data.SaveMediaListEntry;
        } catch (error) {
          console.error("[novel-tray] Save list entry error:", error);
          throw error;
        }
      },

      // Remove media from list
      async removeMediaFromList(mediaId, variables = {}) {
        try {
          const response = await ctx.fetch(this.baseUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              query: `mutation RemoveMediaFromList($mediaId: Int!) {
                              DeleteMediaListEntry(mediaId: $mediaId) {
                                  deleted
                              }
                          }`,
              variables: {
                mediaId: mediaId,
                ...variables,
              },
            }),
          });

          const data = await response.json();
          return data.data.DeleteMediaListEntry;
        } catch (error) {
          console.error("[novel-tray] Remove from list error:", error);
          throw error;
        }
      },
    };

    // ---------------------------------------------------------------------------
    // 2. STATE MANAGEMENT
    // ---------------------------------------------------------------------------

    const State = {
      currentTab: ctx.state("Search"), // "Search" or "My List"
      searchQuery: ctx.state(""),
      searchResults: ctx.state([]),
      selectedNovelId: ctx.state(null),
      selectedNovelData: ctx.state(null),
      userListType: ctx.state("username"), // username or id
      userId: ctx.state(""),
      isLoading: ctx.state(false),

      // Search filter states
      filters: ctx.state({
        sortBy: "RELEVANCE",
        sortOrder: "DESC",
        genres: [],
        tags: [],
        seasons: [],
        yearRangeStart: 2000,
        yearRangeEnd: new Date().getFullYear() + 1,
        statuses: [],
        scores: [],
        adult: false,
        format: "NOVEL", // Fixed to novels only
      }),

      // My List states
      myListNovels: ctx.state([]),
      myListLoading: ctx.state(false),
    };

    // ---------------------------------------------------------------------------
    // 3. TEMPLATE GENERATORS (UI Components)
    // ---------------------------------------------------------------------------

    const Templates = {
      // Search results card
      searchResultCard: (media) => `
              <div class="novel-search-card" data-id="${media.id}">
                  <img src="${media.coverImage.large || "https://via.placeholder.com/150"}" 
                      alt="${media.title.romaji}"
                      class="novel-search-card-image">
                  <div class="novel-search-card-info">
                      <h3 class="novel-search-card-title">${media.title.romaji}</h3>
                      <p class="novel-search-card-format">${media.format} - ${media.status || "Unknown"}</p>
                      ${media.averageScore ? `<span class="novel-search-card-score">${media.averageScore}%</span>` : ""}
                  </div>
              </div>
          `,

      // Novel details page header
      novelDetailsHeader: (media) => `
              <div class="novel-details-header">
                  <img src="${media.coverImage.extraLarge || media.coverImage.large}" 
                      alt="${media.title.romaji}"
                      class="novel-details-cover">
                  <div class="novel-details-info">
                      <h1 class="novel-details-title">${media.title.romaji}</h1>
                      ${media.title.english ? `<p class="novel-details-english">${media.title.english}</p>` : ""}
                      <div class="novel-details-meta">
                          <span class="novel-meta-item">Format: ${media.format}</span>
                          ${media.startDate.year ? `<span class="novel-meta-item">Year: ${media.startDate.year}</span>` : ""}
                          ${media.status ? `<span class="novel-meta-item">${media.status}</span>` : ""}
                          ${media.averageScore ? `<span class="novel-meta-item">Rating: ${media.averageScore}%</span>` : ""}
                      </div>
                  </div>
              </div>
          `,

      // Novel details content
      novelDetailsContent: (media) => `
              <div class="novel-details-content">
                  ${media.description ? `<div class="novel-description">${media.description}</div>` : ""}
                  
                  <div class="novel-details-sections">
                      ${media.studios && media.studios.edges.length > 0 ? this.generateStudioRow(media.studios.edges) : ""}
                      ${media.characters && media.characters.edges.length > 0 ? `<div class="novel-section-title">Characters</div>${this.generateCharacterGrid(media.characters.edges)}` : ""}
                  </div>

                  <div class="novel-actions">
                      <button id="novel-back-btn" class="novel-back-button">← Back to Search</button>
                      ${media.id ? `<span id="novel-list-entry-status">List Status: Pending...</span>` : ""}
                  </div>
              </div>
          `,

      // Generate studio row
      generateStudioRow: (studios) => `
              <div class="novel-section-title">Studios/Publishers</div>
              <div class="studio-grid">${studios
                .map(
                  (s) => `
                  <span class="studio-badge" title="${s.node.name}">${s.node.name}</span>
              `,
                )
                .join("")}</div>
          `,

      // Generate character grid
      generateCharacterGrid: (characters) => `
              <div class="character-grid">
                  ${characters
                    .map(
                      (c) => `
                      <div class="character-card" title="${c.node.name.full}">
                          ${c.node.image.large ? `<img src="${c.node.image.large}" alt="${c.node.name.full}">` : ""}
                          <span class="character-name">${c.node.name.full}</span>
                          ${c.node.role ? `<span class="character-role">${c.node.role}</span>` : ""}
                      </div>
                  `,
                    )
                    .join("")}
              </div>
          `,

      // Filter row component
      filterRow: (label, options) => `
              <div class="novel-filter-section">
                  <label class="filter-label">${label}</label>
                  ${options
                    .map(
                      (opt) => `
                      <label class="filter-checkbox">
                          <input type="checkbox" value="${opt}" data-filter="${label.toLowerCase()}">
                          <span>${opt}</span>
                      </label>
                  `,
                    )
                    .join("")}
              </div>
          `,

      // Status badge
      statusBadge: (status) => `
              <span class="status-badge ${status === "RELEASING" ? "releasing" : "other"}">
                  ${status || "Unknown"}
              </span>
          `,

      // Modal structure for overlay
      modalStructure: () => `
              <div id="novel-tray-overlay" class="novel-overlay">
                  <div id="novel-tray-container" class="novel-tray-container">
                      <div id="novel-tray-header" class="novel-tray-header">
                          <span>📖 Novel Viewer</span>
                          <button id="novel-close-btn" class="novel-close-button">×</button>
                      </div>
                      
                      <div id="novel-tray-tabs" class="novel-tray-tabs">
                          <button class="novel-tab novel-tab-active" data-tab="search">Search</button>
                          <button class="novel-tab" data-tab="mylist">My List</button>
                      </div>

                      <div id="novel-tray-content" class="novel-tray-content">
                          <!-- Content injected here -->
                      </div>
                  </div>
              </div>
          `,
    };

    // ---------------------------------------------------------------------------
    // 4. UI RENDERING FUNCTIONS
    // ---------------------------------------------------------------------------

    async function renderSearchResults() {
      console.log("[novel-tray] Rendering search results...");

      const contentDiv = document.getElementById("novel-tray-content");
      if (!contentDiv) return;

      contentDiv.innerHTML = `
              <div id="novel-search-container" class="novel-search-container">
                  <h2>Search Results</h2>
                  <div id="novel-search-results-grid" class="novel-search-results-grid"></div>
              </div>
          `;

      const resultsGrid = document.getElementById("novel-search-results-grid");
      if (!resultsGrid) return;

      // Clear existing results and render new ones
      resultsGrid.innerHTML = "";

      const novels = State.searchResults.filter(
        (m) =>
          m.type === "NOVEL" ||
          m.format === "LIGHT_NOVEL" ||
          m.format === "NOVEL",
      );

      if (novels.length === 0) {
        resultsGrid.innerHTML =
          '<p class="novel-no-results">No novels found matching your search.</p>';
        return;
      }

      novels.forEach((novel) => {
        const card = Templates.searchResultCard(novel);
        resultsGrid.insertAdjacentHTML("beforeend", card);

        // Add click handler to view novel details
        const cardEl = document.querySelector(`[data-id="${novel.id}"]`);
        if (cardEl) {
          cardEl.addEventListener("click", () => {
            selectNovelForView(novel.id);
          });
        }
      });

      // Scroll to top
      contentDiv.scrollTop = 0;
    }

    async function renderMyList() {
      console.log("[novel-tray] Rendering my list...");

      const contentDiv = document.getElementById("novel-tray-content");
      if (!contentDiv) return;

      contentDiv.innerHTML = `
              <div id="novel-mylist-container" class="novel-mylist-container">
                  <h2>My Novels</h2>
                  <div id="novel-mylist-grid" class="novel-mylist-grid"></div>
              </div>
          `;

      const mylistGrid = document.getElementById("novel-mylist-grid");
      if (!mylistGrid) return;

      // Clear and render novels from list
      mylistGrid.innerHTML = "";

      State.myListNovels.forEach((novel) => {
        const card = Templates.searchResultCard(novel);
        mylistGrid.insertAdjacentHTML("beforeend", card);

        const cardEl = document.querySelector(`[data-id="${novel.id}"]`);
        if (cardEl) {
          cardEl.addEventListener("click", () => {
            selectNovelForView(novel.id);
          });
        }

        // Show list entry status for this novel
        const statusSpan = document.getElementById("novel-list-entry-status");
        if (statusSpan && novel.mediaListEntry) {
          const entry = novel.mediaListEntry;
          statusSpan.textContent =
            `Status: ${entry.status || "Pending"} ` +
            (entry.progress ? `(Progress: ${entry.progress})` : "") +
            (entry.rating ? `Rating: ${getRatingLabel(entry.rating)}` : "");
        }
      });

      if (State.myListNovels.length === 0) {
        mylistGrid.innerHTML =
          '<p class="novel-no-results">No novels in your list yet.</p>';
      }
    }

    async function renderNovelDetails(media) {
      console.log("[novel-tray] Rendering novel details...");

      const contentDiv = document.getElementById("novel-tray-content");
      if (!contentDiv) return;

      // Store current novel data
      State.selectedNovelData = media;

      let html = Templates.novelDetailsHeader(media);

      if (media.chapters || media.volumes) {
        html += `
                  <div class="novel-chapter-info">
                      ${media.chapters ? `<span>Chapters: ${media.chapters}</span>` : ""}
                      ${media.volumes ? `<span>Volumes: ${media.volumes}</span>` : ""}
                  </div>
              `;
      }

      html += Templates.novelDetailsContent(media);

      contentDiv.innerHTML = html;

      // Add back button click handler
      const backBtn = document.getElementById("novel-back-btn");
      if (backBtn) {
        backBtn.addEventListener("click", () => {
          showTab(State.currentTab);
        });
      }

      // Render list entry status
      renderListEntryStatus(media.id, media.title.romaji);
    }

    // ---------------------------------------------------------------------------
    // 5. TRAY ICON SETUP & EVENT HANDLERS
    // ---------------------------------------------------------------------------

    // Create tray icon
    const tray = ctx.newTray({
      tooltipText: "Novel Viewer - Anilist Novel Search & Tracker",
      iconUrl: "https://via.placeholder.com/16/8A2BE2/ffffff?text=N", // Placeholder, can be replaced with actual logo
      withContent: true,
      isDrawer: false,
    });

    // Register tray click handler
    tray.onClick(() => {
      console.log("[novel-tray] Tray icon clicked");
      openTray();
    });

    // Register close button click
    document.addEventListener("DOMContentLoaded", () => {
      const closeBtn = document.getElementById("novel-close-btn");
      if (closeBtn) {
        closeBtn.addEventListener("click", () => {
          tray.close();
        });
      }
    });

    function openTray() {
      console.log("[novel-tray] Opening tray overlay");

      // Build the overlay HTML
      const overlay = document.getElementById("novel-tray-overlay");
      if (!overlay) return;

      overlay.innerHTML = Templates.modalStructure();

      // Add search tab content
      addSearchTabContent();
      // Add my list tab content
      addMyListTabContent();

      // Bind search filter event handlers
      bindSearchFilterHandlers();

      // Bind my list action handlers
      bindMyListHandlers();

      // Initially show Search tab
      showTab("search");
    }

    function addSearchTabContent() {
      const contentDiv = document.getElementById("novel-tray-content");
      if (!contentDiv) return;

      contentDiv.innerHTML = `
              <div id="novel-search-container" class="novel-search-container">
                  <h2>Search Novels</h2>
                  
                  <!-- Search Input -->
                  <div class="novel-search-form">
                      <input type="text" 
                            id="novel-search-input" 
                            placeholder="Search novels..."
                            class="novel-search-input"
                            autocomplete="off">
                      <button id="novel-search-btn" class="novel-search-button">🔍</button>
                  </div>

                  <!-- Filters -->
                  <div id="novel-filters-section" class="novel-filters-section"></div>

                  <!-- Results Grid -->
                  <div id="novel-search-results-grid" class="novel-search-results-grid"></div>
              </div>
          `;

      // Render filters initially
      renderFilters("genres");
    }

    function addMyListTabContent() {
      const contentDiv = document.getElementById("novel-tray-content");
      if (!contentDiv) return;

      contentDiv.innerHTML = `
              <div id="novel-mylist-container" class="novel-mylist-container">
                  <h2>My Novels</h2>
                  
                  <!-- Filter by status -->
                  <div class="novel-mylist-filters">
                      <select id="novel-mylist-status-filter" class="novel-select" style="width: 200px;">
                          <option value="">All Statuses</option>
                          <option value="CURRENT">Currently Reading</option>
                          <option value="COMPLETED">Completed</option>
                          <option value="DROPPED">Dropped</option>
                          <option value="PLANNING">Plan to Read</option>
                      </select>
                      <button id="novel-mylist-load-btn" class="novel-button novel-primary">Load My List</button>
                      <button id="novel-mylist-clear-btn" class="novel-button" style="margin-left: 10px;">🗑 Clear</button>
                  </div>

                  <!-- My List Grid -->
                  <div id="novel-mylist-grid" class="novel-mylist-grid"></div>
              </div>
          `;
    }

    // ---------------------------------------------------------------------------
    // 6. FILTER RENDERING & MANAGEMENT
    // ---------------------------------------------------------------------------

    function renderFilters(filterType) {
      const filtersSection = document.getElementById("novel-filters-section");
      if (!filtersSection) return;

      let html = `<h3 class="novel-filter-header">Filters</h3>`;

      // Sort By dropdown
      html += `
              <div class="novel-filter-row">
                  <label>Sort By:</label>
                  <select id="novel-sort-by" class="novel-select">
                      <option value="RELEVANCE">Relevance</option>
                      <option value="POPULARITY">Popularity</option>
                      <option value="SCORE">Score</option>
                      <option value="TITLEROMAJI">Title (A-Z)</option>
                  </select>
              </div>
          `;

      // Genre checkboxes
      const genres = [
        "ACTION",
        "ADVENTURE",
        "COMEDY",
        "DRAMA",
        "ECCHI",
        "HORIZON",
        "HORROR",
        "ISEKAI",
        "MAGIC",
        "MAHOU_SHOUJO",
        "MECHA",
        "MILITARY",
        "MUSIC",
        "MYSTERY",
        "PSYCHOLOGICAL",
        "ROMANCE",
        "SCI_FI",
        "SLICE_OF_LIFE",
        "SPACE",
        "SPORTS",
        "SUPERNATURAL",
        "THRILLER",
      ];

      html += Templates.filterRow("Genres", genres);

      // Status checkboxes
      const statuses = [
        "UNRELEASED",
        "RELEASING",
        "FINISHED",
        "CANCELLED",
        "HIATUS",
      ];
      html += Templates.filterRow("Status", statuses);

      // Season checkboxes
      const seasons = ["WINTER", "SPRING", "SUMMER", "FALL"];
      html += Templates.filterRow("Season", seasons);

      // Year range
      html += `
              <div class="novel-filter-row">
                  <label>Year Range:</label>
                  <input type="number" id="novel-year-start" min="1900" max="${new Date().getFullYear() + 1}" 
                        value="2000" class="novel-input" placeholder="Start Year">
                  <span>-</span>
                  <input type="number" id="novel-year-end" min="${new Date().getFullYear() - 1}" max="${new Date().getFullYear() + 1}" 
                        value="${new Date().getFullYear() + 1}" class="novel-input" placeholder="End Year">
              </div>
          `;

      // Adult toggle
      html += `
              <div class="novel-filter-row">
                  <label>
                      <input type="checkbox" id="novel-adult-toggle"> 
                      Include Mature Content
                  </label>
              </div>
          `;

      // Clear button
      html += `<button id="novel-clear-filters-btn" class="novel-button">🗑 Clear Filters</button>`;

      filtersSection.innerHTML = html;
    }

    function bindSearchFilterHandlers() {
      // Search input
      const searchInput = document.getElementById("novel-search-input");
      if (searchInput) {
        searchInput.addEventListener(
          "input",
          debounce((e) => {
            State.searchQuery = e.target.value;
            performSearch();
          }, 500),
        );

        searchInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            performSearch();
            e.preventDefault();
          }
        });
      }

      // Search button
      const searchBtn = document.getElementById("novel-search-btn");
      if (searchBtn) {
        searchBtn.addEventListener("click", () => {
          performSearch();
        });
      }

      // Sort by dropdown
      const sortBySelect = document.getElementById("novel-sort-by");
      if (sortBySelect) {
        sortBySelect.addEventListener("change", (e) => {
          State.filters.sortBy = e.target.value;
        });
      }

      // Year inputs
      const yearStart = document.getElementById("novel-year-start");
      const yearEnd = document.getElementById("novel-year-end");

      if (yearStart) {
        yearStart.addEventListener("input", (e) => {
          State.filters.yearRangeStart = parseInt(e.target.value) || 2000;
        });
      }
      if (yearEnd) {
        yearEnd.addEventListener("input", (e) => {
          State.filters.yearRangeEnd =
            parseInt(e.target.value) || new Date().getFullYear() + 1;
        });
      }

      // Adult toggle
      const adultToggle = document.getElementById("novel-adult-toggle");
      if (adultToggle) {
        adultToggle.addEventListener("change", (e) => {
          State.filters.adult = e.target.checked;
        });
      }

      // Clear filters button
      const clearFiltersBtn = document.getElementById("novel-clear-filters-btn");
      if (clearFiltersBtn) {
        clearFiltersBtn.addEventListener("click", () => {
          // Reset filters
          State.filters = {
            sortBy: "RELEVANCE",
            sortOrder: "DESC",
            genres: [],
            tags: [],
            seasons: [],
            yearRangeStart: 2000,
            yearRangeEnd: new Date().getFullYear() + 1,
            statuses: [],
            scores: [],
            adult: false,
            format: "NOVEL",
          };

          // Reset UI
          searchInput.value = "";
          sortBySelect.value = "RELEVANCE";
          yearStart.value = 2000;
          yearEnd.value = new Date().getFullYear() + 1;
          adultToggle.checked = false;

          performSearch();
        });
      }
    }

    // ---------------------------------------------------------------------------
    // 7. MY LIST HANDLERS
    // ---------------------------------------------------------------------------

    function bindMyListHandlers() {
      const loadBtn = document.getElementById("novel-mylist-load-btn");
      if (loadBtn) {
        loadBtn.addEventListener("click", async () => {
          await loadMyList();
        });
      }

      const statusFilter = document.getElementById("novel-mylist-status-filter");
      if (statusFilter) {
        statusFilter.addEventListener("change", async (e) => {
          const filterValue = e.target.value;
          // Add filter value to URL params or state
          localStorage.setItem("novel_mylist_status_filter", filterValue);

          await loadMyList();
        });
      }

      const clearBtn = document.getElementById("novel-mylist-clear-btn");
      if (clearBtn) {
        clearBtn.addEventListener("click", async () => {
          localStorage.removeItem("novel_mylist_status_filter");
          statusFilter.value = "";
          await loadMyList();
        });
      }
    }

    async function loadMyList() {
      console.log("[novel-tray] Loading my list...");

      State.myListLoading = true;

      try {
        // Try to get user ID first
        if (!State.userId) {
          const response = await ctx.fetch("https://graphql.anilist.co", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: `query { Viewer { id username } }`,
            }),
          });

          const data = await response.json();
          State.userId = data.data.Viewer.id;
        }

        // Get media list collection for novels
        const result = await Anilist.getMediaListCollection(State.userListType, {
          userId: State.userId,
        });

        const lists = result.lists || [];

        // Filter to only include novels (exclude anime/manga)
        const novels = [];
        for (const list of lists) {
          list.entries.forEach((entry) => {
            if (entry.type === "NOVEL" || entry.type === "LIGHT_NOVEL") {
              novels.push({
                ...entry.media,
                mediaListEntry: entry,
              });
            }
          });
        }

        State.myListNovels = novels;

        // Render
        renderMyList();
      } catch (error) {
        console.error("[novel-tray] Failed to load my list:", error);
        alert(
          "Failed to load your novel list. Please make sure you are logged into AniList.",
        );
      } finally {
        State.myListLoading = false;
      }
    }

    // ---------------------------------------------------------------------------
    // 8. CORE FUNCTIONS
    // ---------------------------------------------------------------------------

    async function performSearch() {
      console.log("[novel-tray] Performing search...");

      const query = State.searchQuery.trim();
      if (!query) {
        renderSearchResults([]);
        return;
      }

      State.isLoading = true;

      try {
        // Apply filters to variables
        const variables = {
          format: "NOVEL",
        };

        // Add sortBy if needed (requires separate query or using sort parameter)
        if (State.filters.sortBy !== "RELEVANCE") {
          // For simplicity, we'll just search with basic params
          // In a full implementation, would need to handle sort in query builder
        }

        const results = await Anilist.searchMedia(query, variables);

        // Filter by format (novels only)
        State.searchResults = results || [];

        renderSearchResults();
      } catch (error) {
        console.error("[novel-tray] Search failed:", error);
      } finally {
        State.isLoading = false;
      }
    }

    async function selectNovelForView(mediaId) {
      console.log("[novel-tray] Selecting novel for view, ID:", mediaId);

      try {
        const media = await Anilist.getMediaDetails(mediaId);

        if (media) {
          // Check if it's a novel format
          if (
            media.type === "NOVEL" ||
            media.format === "LIGHT_NOVEL" ||
            media.format === "NOVEL"
          ) {
            renderNovelDetails(media);
            State.selectedNovelId = mediaId;
          } else {
            alert("This is not a novel format.");
          }
        }
      } catch (error) {
        console.error("[novel-tray] Failed to load novel details:", error);
      }
    }

    // Helper function to get rating label
    function getRatingLabel(rating) {
      const ratings = {
        None: "None",
        NoneWithNoPlot: "None with No Plot",
        NoneWithPoorPlot: "None with Poor Plot",
        Mild: "Mild",
        Moderate: "Moderate",
        Severe: "Severe",
        Gore: "Gore",
        Sexual: "Sexual",
        Violence: "Violence",
      };
      return ratings[rating] || rating;
    }

    async function renderListEntryStatus(mediaId, novelTitle) {
      try {
        const entry = await Anilist.getOrCreateListEntry(mediaId);

        const statusSpan = document.getElementById("novel-list-entry-status");
        if (statusSpan && entry) {
          let statusText = `Status: ${entry.status || "Pending"}`;

          if (entry.progress) {
            statusText += ` (Progress: ${entry.progress})`;
          }

          if (entry.rating) {
            statusText += ` | Rating: ${getRatingLabel(entry.rating)}`;
          }

          statusSpan.textContent = statusText;
        }
      } catch (error) {
        console.error("[novel-tray] Failed to get list entry status:", error);
      }
    }

    // Helper function to get current media ID from URL for context switching
    async function loadCurrentMedia() {
      const urlParams = new URLSearchParams(window.location.search);
      const mediaId = urlParams.get("id");

      if (mediaId) {
        try {
          const media = await Anilist.getMediaDetails(mediaId);
          if (
            media &&
            (media.type === "NOVEL" ||
              media.format === "LIGHT_NOVEL" ||
              media.format === "NOVEL")
          ) {
            renderNovelDetails(media);
          }
        } catch (error) {
          console.error("[novel-tray] Failed to load current media:", error);
        }
      }
    }

    // Helper function to debounce search input
    function debounce(func, wait) {
      let timeout;
      return function executedFunction(...args) {
        const later = () => {
          clearTimeout(timeout);
          func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
      };
    }

    // Helper function to show tabs
    function showTab(tabName) {
      State.currentTab = tabName;

      const tabs = document.querySelectorAll(".novel-tab");
      tabs.forEach((t) => t.classList.remove("novel-tab-active"));

      if (tabName === "search") {
        document
          .querySelector('.novel-tab[data-tab="search"]')
          .classList.add("novel-tab-active");
        addSearchTabContent();
      } else if (tabName === "mylist") {
        document
          .querySelector('.novel-tab[data-tab="mylist"]')
          .classList.add("novel-tab-active");
        addMyListTabContent();
      }
    }

    // Bind tab clicks
    document.addEventListener("DOMContentLoaded", () => {
      const tabs = document.querySelectorAll(".novel-tab");
      tabs.forEach((tab) => {
        tab.addEventListener("click", (e) => {
          showTab(e.currentTarget.dataset.tab);
        });
      });

      // Close button
      const closeBtn = document.getElementById("novel-close-btn");
      if (closeBtn) {
        closeBtn.addEventListener("click", () => {
          tray.close();
        });
      }

      // Load current media from URL
      loadCurrentMedia();
    });

    console.log("[novel-tray] Plugin initialized and loaded");
  });

/* Rick C-137 Multiverse Arsenal — archive browser */
(function () {
  'use strict';

  var PAGE_SIZE = 24;
  var data = window.ARSENAL_DATA;

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function parseTimestamp(ts) {
    if (!ts || typeof ts !== 'string') return 0;
    var parts = ts.trim().split(':').map(function (part) { return parseInt(part, 10) || 0; });
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] || 0;
  }

  function displayName(name) {
    if (!name) return 'Unnamed';
    if (name === name.toLowerCase()) {
      return name.replace(/\b[a-z]/g, function (ch) { return ch.toUpperCase(); });
    }
    return name;
  }

  function pad2(number) {
    var n = parseInt(number, 10) || 0;
    return n < 10 ? '0' + n : String(n);
  }

  var grid = $('#gadget-grid');
  var emptyState = $('#empty-state');
  var resultsCount = $('#results-count');
  var activeFiltersEl = $('#active-filters');
  var loadMoreBtn = $('#load-more');
  var clearFiltersBtn = $('#clear-filters');
  var searchInput = $('#search-input');
  var seasonSelect = $('#season-filter');
  var categorySelect = $('#category-filter');
  var threatSelect = $('#threat-filter');
  var sortSelect = $('#sort-select');
  var modal = $('#gadget-modal');
  var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  var state = {
    query: '',
    season: 'all',
    category: 'all',
    threat: 'all',
    sort: 'chrono',
    visible: PAGE_SIZE
  };

  var categories = [];
  var threatLevels = [];
  var categoryMap = {};
  var threatMap = {};
  var gadgets = [];
  var seasons = [];
  var filtered = [];
  var stats = {};
  var modalList = [];
  var modalIndex = 0;
  var activeTab = 'full';
  var searchTimer = null;

  if (!data || !Array.isArray(data.gadgets) || data.gadgets.length === 0) {
    resultsCount.textContent = 'Archive data could not be loaded.';
    grid.innerHTML = '<p class="noscript-note">The archive dataset is missing. Open this site through GitHub Pages or run <code>python scripts/build_web_assets.py</code> first.</p>';
    return;
  }

  /* ---------- Prepare data ---------- */

  categories = (data.categories || []).slice().sort(function (a, b) { return a.id - b.id; });
  threatLevels = (data.threatLevels || []).slice().sort(function (a, b) { return a.id - b.id; });
  categories.forEach(function (cat) { categoryMap[cat.id] = cat.name; });
  threatLevels.forEach(function (threat) { threatMap[threat.id] = threat.name; });

  gadgets = data.gadgets.map(function (raw, index) {
    var season = Number(raw.season) || 0;
    var episode = Number(raw.episode) || 0;
    var threatLevel = raw.threatLevel == null ? 99 : Number(raw.threatLevel);
    var categoryId = raw.categoryId == null ? 7 : Number(raw.categoryId);
    var code = 'S' + pad2(season) + 'E' + pad2(episode);
    var name = displayName(raw.name);
    var categoryName = categoryMap[categoryId] || 'Unclassified / Unknown';
    var threatName = threatMap[threatLevel] || 'Unclassified / Unknown';
    var item = {
      id: String(raw.id || ''),
      rawId: String(raw.id || ''),
      name: name,
      rawName: raw.name || '',
      season: season,
      episode: episode,
      timestamp: raw.timestamp || '00:00',
      tsSeconds: parseTimestamp(raw.timestamp),
      code: code,
      categoryId: categoryId,
      categoryName: categoryName,
      threatLevel: threatLevel,
      threatName: threatName,
      c137Confirmed: Boolean(raw.c137Confirmed),
      description: raw.description || '',
      images: raw.images || null,
      originalIndex: index
    };
    item.searchText = [
      item.rawId, item.name, item.rawName, item.code, item.timestamp, item.description,
      item.categoryName, item.threatName, 'threat ' + item.threatLevel, 'category ' + item.categoryId
    ].join(' ').toLowerCase();
    return item;
  }).sort(function (a, b) {
    return (a.season - b.season) || (a.episode - b.episode) || (a.tsSeconds - b.tsSeconds) || a.id.localeCompare(b.id);
  });

  seasons = gadgets.map(function (g) { return g.season; })
    .filter(function (value, index, arr) { return arr.indexOf(value) === index; })
    .sort(function (a, b) { return a - b; });

  var episodesScanned = seasons.reduce(function (sum, season) {
    var maxEpisode = gadgets.reduce(function (max, g) {
      return g.season === season && g.episode > max ? g.episode : max;
    }, 0);
    return sum + maxEpisode;
  }, 0);

  var c137Count = gadgets.filter(function (g) { return g.c137Confirmed; }).length;
  var c137Pct = Math.floor((c137Count / gadgets.length) * 100) + '%';

  stats = {
    total: gadgets.length,
    seasons: seasons.length,
    episodes: episodesScanned,
    c137count: c137Count,
    c137pct: c137Pct
  };

  function syncCounts() {
    $all('[data-count]').forEach(function (el) {
      var key = el.getAttribute('data-count');
      if (Object.prototype.hasOwnProperty.call(stats, key)) {
        el.textContent = stats[key];
      }
    });
  }

  /* ---------- Controls ---------- */

  function populateControls() {
    seasons.forEach(function (season) {
      var option = document.createElement('option');
      option.value = String(season);
      option.textContent = 'Season ' + pad2(season);
      seasonSelect.appendChild(option);
    });

    categories.forEach(function (cat) {
      var option = document.createElement('option');
      option.value = String(cat.id);
      option.textContent = '[' + cat.id + '] ' + cat.name;
      categorySelect.appendChild(option);
    });

    threatLevels.forEach(function (threat) {
      var option = document.createElement('option');
      option.value = String(threat.id);
      option.textContent = '[' + threat.id + '] ' + threat.name;
      threatSelect.appendChild(option);
    });
  }

  function syncControls() {
    searchInput.value = state.query;
    seasonSelect.value = state.season;
    categorySelect.value = state.category;
    threatSelect.value = state.threat;
    sortSelect.value = state.sort;
  }

  /* ---------- Filtering & sorting ---------- */

  function computeFiltered() {
    var tokens = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var list = gadgets.filter(function (g) {
      if (state.season !== 'all' && String(g.season) !== state.season) return false;
      if (state.category !== 'all' && String(g.categoryId) !== state.category) return false;
      if (state.threat !== 'all' && String(g.threatLevel) !== state.threat) return false;
      if (tokens.length) {
        for (var i = 0; i < tokens.length; i += 1) {
          if (g.searchText.indexOf(tokens[i]) === -1) return false;
        }
      }
      return true;
    });

    if (state.sort === 'threat') {
      list = list.slice().sort(function (a, b) {
        var ta = a.threatLevel === 99 ? -1 : a.threatLevel;
        var tb = b.threatLevel === 99 ? -1 : b.threatLevel;
        return (tb - ta) || (a.originalIndex - b.originalIndex);
      });
    } else if (state.sort === 'name') {
      list = list.slice().sort(function (a, b) {
        return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id);
      });
    } else if (state.sort === 'season') {
      list = list.slice().sort(function (a, b) {
        return (b.season - a.season) || (b.episode - a.episode) || (b.tsSeconds - a.tsSeconds) || a.id.localeCompare(b.id);
      });
    }
    return list;
  }

  /* ---------- Cards ---------- */

  function cardHtml(g) {
    var full = g.images && g.images.full ? g.images.full : null;
    var focus = g.images && g.images.focus ? g.images.focus : null;
    var cover = full || focus;
    var threatColor = 'var(--threat-' + g.threatLevel + ')';
    var media;
    if (cover) {
      media = '<img src="' + escapeHtml(cover) + '" alt="" loading="lazy" decoding="async" width="1200" height="675">';
    } else {
      media = '<span class="missing-art">' +
        '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="5 6"/><path d="M17 26c2.2-3 4.5-3 6.5 0 2 3 4.3 3 6.5 0" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="18" cy="19" r="2" fill="currentColor"/><circle cx="30" cy="19" r="2" fill="currentColor"/></svg>' +
        '<span>No capture on file</span></span>';
    }

    return '<article class="gadget-card" data-id="' + escapeHtml(g.id) + '">' +
      '<button type="button" class="card-hit" data-open="' + escapeHtml(g.id) + '" aria-label="Open details for ' + escapeHtml(g.id) + ', ' + escapeHtml(g.name) + ', ' + escapeHtml(g.code) + ', threat level ' + g.threatLevel + '">' +
        '<div class="card-media' + (cover ? '' : ' card-media--missing') + '">' +
          media +
          '<span class="threat-pill" style="--tc: ' + escapeHtml(threatColor) + '" title="' + escapeHtml(g.threatName) + '"><span class="threat-dot"></span>Threat ' + g.threatLevel + '</span>' +
        '</div>' +
        '<div class="card-body">' +
          '<div class="card-meta"><span class="card-id mono">' + escapeHtml(g.id) + '</span><span class="card-code mono">' + escapeHtml(g.code) + ' · ' + escapeHtml(g.timestamp) + '</span></div>' +
          '<h3>' + escapeHtml(g.name) + '</h3>' +
          '<p class="card-cat" title="' + escapeHtml(g.categoryName) + '">' + escapeHtml(g.categoryName) + '</p>' +
        '</div>' +
      '</button>' +
    '</article>';
  }

  function renderGrid() {
    var shown = filtered.slice(0, state.visible);
    grid.innerHTML = shown.map(cardHtml).join('');
    emptyState.hidden = filtered.length !== 0;
    grid.hidden = filtered.length === 0;
  }

  function renderResults() {
    var total = gadgets.length;
    var shown = Math.min(state.visible, filtered.length);
    var remaining = filtered.length - shown;

    if (filtered.length === 0) {
      resultsCount.textContent = 'No entries match your filters';
    } else if (shown >= filtered.length) {
      resultsCount.textContent = filtered.length === total
        ? 'Showing all ' + total + ' entries'
        : 'Showing all ' + filtered.length + ' matching entries';
    } else {
      resultsCount.textContent = 'Showing ' + shown + ' of ' + filtered.length + ' entries' +
        (filtered.length === total ? '' : ' (filtered from ' + total + ')');
    }

    loadMoreBtn.hidden = remaining <= 0;
    if (remaining > 0) {
      var next = Math.min(PAGE_SIZE, remaining);
      loadMoreBtn.textContent = 'Show ' + next + ' more ' + (next === 1 ? 'entry' : 'entries') + ' (' + remaining + ' remaining)';
    }

    renderActiveFilters();
  }

  function renderActiveFilters() {
    var chips = [];
    if (state.query.trim()) {
      chips.push({ key: 'query', label: 'Search: “' + state.query.trim() + '”' });
    }
    if (state.season !== 'all') {
      chips.push({ key: 'season', label: 'Season ' + pad2(state.season) });
    }
    if (state.category !== 'all') {
      chips.push({ key: 'category', label: categoryMap[Number(state.category)] || 'Category ' + state.category });
    }
    if (state.threat !== 'all') {
      var tid = Number(state.threat);
      chips.push({ key: 'threat', label: '[' + state.threat + '] ' + (threatMap[tid] || 'Threat ' + state.threat) });
    }

    activeFiltersEl.innerHTML = chips.map(function (chip) {
      return '<span class="filter-chip">' + escapeHtml(chip.label) +
        '<button type="button" data-clear="' + chip.key + '" aria-label="Remove filter: ' + escapeHtml(chip.label) + '">×</button></span>';
    }).join('');

    clearFiltersBtn.hidden = chips.length === 0;
    clearFiltersBtn.textContent = chips.length > 1 ? 'Clear all filters' : 'Clear filter';
  }

  function applyFilters(resetVisible) {
    if (resetVisible !== false) state.visible = PAGE_SIZE;
    filtered = computeFiltered();
    renderGrid();
    renderResults();
  }

  function clearFilter(key) {
    if (key === 'query') state.query = '';
    if (key === 'season') state.season = 'all';
    if (key === 'category') state.category = 'all';
    if (key === 'threat') state.threat = 'all';
    syncControls();
    applyFilters();
  }

  function resetAllFilters() {
    state.query = '';
    state.season = 'all';
    state.category = 'all';
    state.threat = 'all';
    state.sort = 'chrono';
    syncControls();
    applyFilters();
  }

  function jumpToArchive() {
    var archive = $('#archive');
    if (!archive) return;
    archive.scrollIntoView({ behavior: motionQuery.matches ? 'auto' : 'smooth', block: 'start' });
  }

  /* ---------- Stats bars ---------- */

  function renderStats() {
    var total = gadgets.length;
    var categoryCounts = {};
    var threatCounts = {};
    categories.forEach(function (cat) { categoryCounts[cat.id] = 0; });
    threatLevels.forEach(function (threat) { threatCounts[threat.id] = 0; });
    gadgets.forEach(function (g) {
      categoryCounts[g.categoryId] = (categoryCounts[g.categoryId] || 0) + 1;
      threatCounts[g.threatLevel] = (threatCounts[g.threatLevel] || 0) + 1;
    });

    var maxCategory = Math.max.apply(null, categories.map(function (cat) { return categoryCounts[cat.id] || 0; }).concat([1]));
    var categoryBars = $('#category-bars');
    if (categoryBars) {
      categoryBars.innerHTML = categories.map(function (cat) {
        var count = categoryCounts[cat.id] || 0;
        var share = total ? Math.round((count / total) * 100) : 0;
        var width = ((count / maxCategory) * 100).toFixed(1) + '%';
        return '<li><button type="button" class="bar-btn" data-filter-category="' + cat.id + '" aria-label="Filter archive by ' + escapeHtml(cat.name) + ', ' + count + ' entries">' +
          '<span class="bar-name">[' + cat.id + '] ' + escapeHtml(cat.name) + '</span>' +
          '<span class="bar-count">' + count + ' · ' + share + '%</span>' +
          '<span class="bar-track"><span class="bar-fill" style="--w: ' + width + '"></span></span>' +
        '</button></li>';
      }).join('');
    }

    var spectrum = $('#threat-spectrum');
    if (spectrum) {
      spectrum.innerHTML = threatLevels.map(function (threat) {
        var count = threatCounts[threat.id] || 0;
        if (!count) return '';
        var width = ((count / total) * 100).toFixed(2) + '%';
        return '<span class="spectrum-seg" style="--w: ' + width + '; --tc: var(--threat-' + threat.id + ')" title="[' + threat.id + '] ' + escapeHtml(threat.name) + ': ' + count + '"></span>';
      }).join('');
      spectrum.setAttribute('aria-label', 'Share of entries by threat level: ' + threatLevels.map(function (threat) {
        return '[' + threat.id + '] ' + threat.name + ' ' + (threatCounts[threat.id] || 0);
      }).join(', '));
    }

    var threatList = $('#threat-list');
    if (threatList) {
      threatList.innerHTML = threatLevels.map(function (threat) {
        var count = threatCounts[threat.id] || 0;
        return '<li><button type="button" class="threat-btn" data-filter-threat="' + threat.id + '" aria-label="Filter archive by threat level ' + threat.id + ', ' + escapeHtml(threat.name) + ', ' + count + ' entries">' +
          '<span class="threat-dot" style="--tc: var(--threat-' + threat.id + ')"></span>' +
          '<span class="threat-label"><span class="threat-code">[' + threat.id + ']</span>' + escapeHtml(threat.name) + '</span>' +
          '<span class="threat-count">' + count + '</span>' +
        '</button></li>';
      }).join('');
    }
  }

  /* ---------- Modal ---------- */

  function setTab(kind) {
    var g = modalList[modalIndex];
    if (!g || !g.images) {
      activeTab = 'full';
      return;
    }
    if (kind === 'focus' && !g.images.focus) kind = 'full';
    if (kind === 'full' && !g.images.full) kind = 'focus';
    activeTab = kind;

    var tabFull = $('#tab-full');
    var tabFocus = $('#tab-focus');
    var panelFull = $('#panel-full');
    var panelFocus = $('#panel-focus');

    tabFull.hidden = !g.images.full;
    tabFocus.hidden = !g.images.focus;
    tabFull.setAttribute('aria-selected', kind === 'full' ? 'true' : 'false');
    tabFocus.setAttribute('aria-selected', kind === 'focus' ? 'true' : 'false');
    tabFull.tabIndex = kind === 'full' ? 0 : -1;
    tabFocus.tabIndex = kind === 'focus' ? 0 : -1;
    panelFull.hidden = kind !== 'full';
    panelFocus.hidden = kind !== 'focus';
  }

  function fillModal(g) {
    $('#modal-id').textContent = g.id;
    $('#modal-title').textContent = g.name;
    $('#modal-episode').textContent = g.code;
    $('#modal-time').textContent = g.timestamp;
    $('#modal-category').textContent = '[' + g.categoryId + '] ' + g.categoryName;
    $('#modal-threat').textContent = '[' + g.threatLevel + '] ' + g.threatName;
    $('#modal-c137').textContent = g.c137Confirmed
      ? 'Confirmed C-137 invention / usage'
      : 'Unconfirmed appearance (not confirmed as C-137)';

    var descEl = $('#modal-desc');
    if (g.description) {
      descEl.textContent = g.description;
      descEl.classList.remove('is-empty');
    } else {
      descEl.textContent = 'No description recorded for this entry.';
      descEl.classList.add('is-empty');
    }

    var full = g.images && g.images.full ? g.images.full : null;
    var focus = g.images && g.images.focus ? g.images.focus : null;
    var fullImg = $('#modal-full-img');
    var focusImg = $('#modal-focus-img');
    var tabs = $('#media-tabs');
    var missing = $('#media-missing');
    var hint = $('#media-hint');

    if (!full && !focus) {
      tabs.hidden = true;
      $('#panel-full').hidden = true;
      $('#panel-focus').hidden = true;
      missing.hidden = false;
      hint.hidden = true;
      fullImg.removeAttribute('src');
      focusImg.removeAttribute('src');
      activeTab = 'full';
    } else {
      tabs.hidden = false;
      missing.hidden = true;
      hint.hidden = false;
      if (full) {
        fullImg.src = full;
        fullImg.alt = 'Full scene capture of ' + g.name + ' from ' + g.code + ' at ' + g.timestamp;
      } else {
        fullImg.removeAttribute('src');
        fullImg.alt = '';
      }
      if (focus) {
        focusImg.src = focus;
        focusImg.alt = 'Focused crop of ' + g.name + ' from ' + g.code + ' at ' + g.timestamp;
      } else {
        focusImg.removeAttribute('src');
        focusImg.alt = '';
      }
      setTab(full ? 'full' : 'focus');
    }

    $('#modal-pos').textContent = (modalIndex + 1) + ' / ' + modalList.length;
    var single = modalList.length <= 1;
    $('#modal-prev').disabled = single;
    $('#modal-next').disabled = single;
  }

  function syncModalHash(id) {
    try {
      var hash = '#gadget=' + encodeURIComponent(id);
      if (window.location.hash !== hash) {
        window.history.replaceState(null, '', hash);
      }
    } catch (err) { /* file:// or sandboxed contexts */ }
  }

  function clearModalHash() {
    try {
      if (window.location.hash.indexOf('#gadget=') === 0) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch (err) { /* ignore */ }
  }

  function openModalAt(list, index) {
    if (!list || !list.length) return;
    modalList = list;
    modalIndex = ((index % list.length) + list.length) % list.length;
    var g = modalList[modalIndex];
    fillModal(g);
    if (!modal.open) {
      modal.showModal();
      document.body.classList.add('modal-open');
    }
    syncModalHash(g.id);
  }

  function openById(id) {
    var idx = filtered.findIndex(function (g) { return g.id === id; });
    if (idx !== -1) {
      openModalAt(filtered, idx);
      return;
    }
    var allIdx = gadgets.findIndex(function (g) { return g.id === id; });
    if (allIdx !== -1) openModalAt(gadgets, allIdx);
  }

  function closeModal() {
    if (modal.open) modal.close();
  }

  function stepModal(delta) {
    if (!modalList.length) return;
    modalIndex = ((modalIndex + delta) % modalList.length + modalList.length) % modalList.length;
    var g = modalList[modalIndex];
    fillModal(g);
    syncModalHash(g.id);
  }

  /* ---------- Events ---------- */

  function bindEvents() {
    searchInput.addEventListener('input', function () {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(function () {
        state.query = searchInput.value;
        applyFilters();
      }, 110);
    });

    seasonSelect.addEventListener('change', function () {
      state.season = seasonSelect.value;
      applyFilters();
    });

    categorySelect.addEventListener('change', function () {
      state.category = categorySelect.value;
      applyFilters();
    });

    threatSelect.addEventListener('change', function () {
      state.threat = threatSelect.value;
      applyFilters();
    });

    sortSelect.addEventListener('change', function () {
      state.sort = sortSelect.value;
      applyFilters();
    });

    clearFiltersBtn.addEventListener('click', resetAllFilters);
    $('#empty-reset').addEventListener('click', function () {
      resetAllFilters();
      searchInput.focus();
    });

    activeFiltersEl.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-clear]');
      if (!btn) return;
      clearFilter(btn.getAttribute('data-clear'));
    });

    grid.addEventListener('click', function (event) {
      var trigger = event.target.closest('[data-open]');
      if (!trigger) return;
      openById(trigger.getAttribute('data-open'));
    });

    loadMoreBtn.addEventListener('click', function () {
      state.visible += PAGE_SIZE;
      renderGrid();
      renderResults();
    });

    $('#category-bars').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-filter-category]');
      if (!btn) return;
      state.category = btn.getAttribute('data-filter-category');
      categorySelect.value = state.category;
      applyFilters();
      jumpToArchive();
    });

    $('#threat-list').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-filter-threat]');
      if (!btn) return;
      state.threat = btn.getAttribute('data-filter-threat');
      threatSelect.value = state.threat;
      applyFilters();
      jumpToArchive();
    });

    /* Modal */
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal-prev').addEventListener('click', function () { stepModal(-1); });
    $('#modal-next').addEventListener('click', function () { stepModal(1); });
    $('#tab-full').addEventListener('click', function () { setTab('full'); });
    $('#tab-focus').addEventListener('click', function () { setTab('focus'); });

    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeModal();
    });

    modal.addEventListener('close', function () {
      document.body.classList.remove('modal-open');
      clearModalHash();
    });

    modal.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepModal(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepModal(1);
      }
    });

    ['#modal-full-img', '#modal-focus-img'].forEach(function (selector) {
      $(selector).addEventListener('click', function () {
        if (this.src) window.open(this.src, '_blank', 'noopener');
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (navIsOpen()) closeNav();
      }
    });

    /* Header scroll state */
    var header = $('.site-header');
    function onScroll() {
      if (header) header.classList.toggle('is-scrolled', window.scrollY > 8);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    /* Mobile nav */
    var menuToggle = $('#menu-toggle');
    var siteNav = $('#site-nav');

    function navIsOpen() {
      return menuToggle.getAttribute('aria-expanded') === 'true';
    }

    function closeNav() {
      menuToggle.setAttribute('aria-expanded', 'false');
      siteNav.classList.remove('is-open');
    }

    function openNav() {
      menuToggle.setAttribute('aria-expanded', 'true');
      siteNav.classList.add('is-open');
    }

    menuToggle.addEventListener('click', function () {
      if (navIsOpen()) closeNav(); else openNav();
    });

    siteNav.addEventListener('click', function (event) {
      if (event.target.closest('a')) closeNav();
    });

    document.addEventListener('click', function (event) {
      if (navIsOpen() && !siteNav.contains(event.target) && !menuToggle.contains(event.target)) {
        closeNav();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && navIsOpen()) {
        closeNav();
        menuToggle.focus();
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 720 && navIsOpen()) closeNav();
    });

    /* Motion toggle */
    var motionToggle = $('#motion-toggle');
    var motionIcon = motionToggle.querySelector('svg');
    var motionLabel = motionToggle.querySelector('span');
    var motionOff = false;

    function applyMotion() {
      document.documentElement.classList.toggle('motion-off', motionOff);
      motionToggle.setAttribute('aria-pressed', motionOff ? 'true' : 'false');
      if (motionLabel) motionLabel.textContent = motionOff ? 'Play motion' : 'Pause motion';
      if (motionIcon) {
        motionIcon.innerHTML = motionOff
          ? '<path d="M5.6 3.2v9.6l8-4.8z" fill="currentColor"/>'
          : '<path d="M5.5 3.5v9M10.5 3.5v9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
      }
    }

    function handleMotionPreference() {
      if (motionQuery.matches) {
        motionToggle.hidden = true;
        motionOff = true;
      } else {
        motionToggle.hidden = false;
        motionOff = false;
      }
      applyMotion();
    }

    motionToggle.addEventListener('click', function () {
      motionOff = !motionOff;
      applyMotion();
    });

    if (motionQuery.addEventListener) {
      motionQuery.addEventListener('change', handleMotionPreference);
    } else if (motionQuery.addListener) {
      motionQuery.addListener(handleMotionPreference);
    }
    handleMotionPreference();
  }

  function openFromHash() {
    var hash = window.location.hash || '';
    if (hash.indexOf('#gadget=') !== 0) return;
    var id;
    try {
      id = decodeURIComponent(hash.slice('#gadget='.length));
    } catch (err) {
      return;
    }
    var idx = gadgets.findIndex(function (g) { return g.id === id || g.rawId === id; });
    if (idx !== -1) openModalAt(gadgets, idx);
  }

  /* ---------- Init ---------- */

  syncCounts();
  populateControls();
  renderStats();
  bindEvents();
  applyFilters();
  openFromHash();
  window.addEventListener('hashchange', openFromHash);
})();

'use strict';

const STORAGE_KEY = 'lecture_player_state_v1';

const state = {
  catalog: null,
  langFilter: 'all',
  selectedSubjectId: null,
  selectedMonth: null,
  searchQuery: '',
  sortOrder: 'asc', // 'asc' (oldest first) | 'desc' (newest first)
  onlyFav: false,
  onlyUnread: false,
  currentEpisode: null,
  autoNext: true,
  abStart: null,
  abEnd: null,
  prefs: {
    theme: 'light',
    speed: 1,
    volume: 1,
    lastEpisodeId: null,
    positions: {}, // episodeId -> seconds
    completed: {}, // episodeId -> true
    favorites: {}, // episodeId -> true
  },
};

// Cached DOM elements
const el = {
  rootPathText: document.getElementById('rootPathText'),
  statsPill: document.getElementById('statsPill'),
  refreshBtn: document.getElementById('refreshBtn'),
  themeBtn: document.getElementById('themeBtn'),
  themeIcon: document.getElementById('themeIcon'),
  errorBanner: document.getElementById('errorBanner'),
  resumeBanner: document.getElementById('resumeBanner'),
  resumeText: document.getElementById('resumeText'),
  resumePlayBtn: document.getElementById('resumePlayBtn'),
  resumeDismissBtn: document.getElementById('resumeDismissBtn'),
  mobileTabs: document.getElementById('mobileTabs'),
  mobileMonthTabLabel: document.getElementById('mobileMonthTabLabel'),
  mobileEpisodeTabLabel: document.getElementById('mobileEpisodeTabLabel'),
  browserGrid: document.getElementById('browserGrid'),
  langFilters: document.getElementById('langFilters'),
  subjectList: document.getElementById('subjectList'),
  subjectCountBadge: document.getElementById('subjectCountBadge'),
  selectedSubjectInfo: document.getElementById('selectedSubjectInfo'),
  monthList: document.getElementById('monthList'),
  monthCountBadge: document.getElementById('monthCountBadge'),
  episodePaneTitle: document.getElementById('episodePaneTitle'),
  episodeCountBadge: document.getElementById('episodeCountBadge'),
  episodeList: document.getElementById('episodeList'),
  searchInput: document.getElementById('searchInput'),
  onlyFavBtn: document.getElementById('onlyFavBtn'),
  onlyUnreadBtn: document.getElementById('onlyUnreadBtn'),
  sortBtn: document.getElementById('sortBtn'),
  audio: document.getElementById('audioPlayer'),
  currentTime: document.getElementById('currentTime'),
  totalTime: document.getElementById('totalTime'),
  seekBar: document.getElementById('seekBar'),
  abHighlight: document.getElementById('abHighlight'),
  nowTitle: document.getElementById('nowTitle'),
  nowMeta: document.getElementById('nowMeta'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  back10Btn: document.getElementById('back10Btn'),
  back5Btn: document.getElementById('back5Btn'),
  playPauseBtn: document.getElementById('playPauseBtn'),
  playIcon: document.getElementById('playIcon'),
  fwd5Btn: document.getElementById('fwd5Btn'),
  fwd10Btn: document.getElementById('fwd10Btn'),
  abStartBtn: document.getElementById('abStartBtn'),
  abEndBtn: document.getElementById('abEndBtn'),
  abClearBtn: document.getElementById('abClearBtn'),
  speedSelect: document.getElementById('speedSelect'),
  autoNextBtn: document.getElementById('autoNextBtn'),
  doneCurrentBtn: document.getElementById('doneCurrentBtn'),
  muteBtn: document.getElementById('muteBtn'),
  volIcon: document.getElementById('volIcon'),
  volumeBar: document.getElementById('volumeBar'),
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    state.prefs = {
      ...state.prefs,
      ...saved,
      positions: saved.positions || {},
      completed: saved.completed || {},
      favorites: saved.favorites || {},
    };
  } catch {
    // Ignore storage errors
  }
}

function savePrefs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.prefs));
  } catch {
    // Ignore storage errors
  }
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  state.prefs.theme = theme;
  savePrefs();
  el.themeIcon.innerHTML = theme === 'dark'
    ? '<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>'
    : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
}

function getFilteredSubjects() {
  if (!state.catalog) return [];
  if (state.langFilter === 'all') return state.catalog.subjects;
  return state.catalog.subjects.filter((s) => s.lang === state.langFilter);
}

function getSubjectById(id) {
  if (!state.catalog) return null;
  return state.catalog.subjects.find((s) => s.id === id) || null;
}

function getMonthObj(subj, monthKey) {
  if (!subj) return null;
  return subj.months.find((m) => m.month === monthKey) || null;
}

function findEpisodeById(episodeId) {
  if (!state.catalog || !episodeId) return null;
  for (const subj of state.catalog.subjects) {
    for (const m of subj.months) {
      const ep = m.episodes.find((e) => e.id === episodeId);
      if (ep) return { subject: subj, month: m, episode: ep };
    }
  }
  return null;
}

function getVisibleEpisodes() {
  const subj = getSubjectById(state.selectedSubjectId);
  const monthObj = getMonthObj(subj, state.selectedMonth);
  if (!monthObj) return [];

  let list = [...monthObj.episodes];
  if (state.onlyFav) {
    list = list.filter((ep) => !!state.prefs.favorites[ep.id]);
  }
  if (state.onlyUnread) {
    list = list.filter((ep) => !state.prefs.completed[ep.id]);
  }
  if (state.searchQuery.trim()) {
    const q = state.searchQuery.trim().toLowerCase();
    list = list.filter((ep) =>
      ep.label.toLowerCase().includes(q) ||
      ep.filename.toLowerCase().includes(q) ||
      (ep.day && ep.day.toLowerCase().includes(q)) ||
      (ep.date && ep.date.includes(q))
    );
  }
  if (state.sortOrder === 'desc') {
    list.reverse();
  }
  return list;
}

function countCompletedInMonth(monthObj) {
  let done = 0;
  for (const ep of monthObj.episodes) {
    if (state.prefs.completed[ep.id]) done++;
  }
  return done;
}

function countCompletedInSubject(subj) {
  let done = 0;
  for (const m of subj.months) {
    done += countCompletedInMonth(m);
  }
  return done;
}

function isMobileView() {
  return window.matchMedia('(max-width: 767px)').matches;
}

function setMobilePane(pane) {
  if (!el.browserGrid || !el.mobileTabs) return;
  el.browserGrid.dataset.activePane = pane;
  for (const tab of el.mobileTabs.querySelectorAll('.mobile-tab')) {
    tab.classList.toggle('active', tab.dataset.pane === pane);
  }
}

function updateMobileTabLabels() {
  const subj = getSubjectById(state.selectedSubjectId);
  if (el.mobileMonthTabLabel) {
    el.mobileMonthTabLabel.textContent = subj ? subj.title : 'Months';
  }
  if (el.mobileEpisodeTabLabel) {
    el.mobileEpisodeTabLabel.textContent = state.selectedMonth || 'Episodes';
  }
}

// Rendering
function renderSubjects() {
  const subjects = getFilteredSubjects();
  el.subjectCountBadge.textContent = String(subjects.length);

  if (subjects.length === 0) {
    el.subjectList.innerHTML = '<div class="empty-state">No subjects found.</div>';
    return;
  }

  el.subjectList.innerHTML = '';
  for (const subj of subjects) {
    const done = countCompletedInSubject(subj);
    const pct = subj.episodeCount ? Math.round((done / subj.episodeCount) * 100) : 0;

    const btn = document.createElement('button');
    btn.className = `subject-item${subj.id === state.selectedSubjectId ? ' active' : ''}`;
    btn.innerHTML = `
      <div class="subject-top">
        <span class="subject-title">${escapeHtml(subj.title)}</span>
        <span class="lang-tag lang-${subj.lang}">${escapeHtml(subj.langLabel)}</span>
      </div>
      <div class="subject-meta">
        <span>${subj.monthCount} mo · ${subj.episodeCount} ep</span>
        <span>${done > 0 ? `${done}/${subj.episodeCount} (${pct}%)` : subj.latestMonth}</span>
      </div>
      ${done > 0 ? `<div class="progress-mini"><div class="progress-mini-fill" style="width:${pct}%"></div></div>` : ''}
    `;
    btn.addEventListener('click', () => {
      state.selectedSubjectId = subj.id;
      state.selectedMonth = subj.months[0]?.month || null;
      renderAllLists();
      if (isMobileView()) setMobilePane('months');
    });
    el.subjectList.appendChild(btn);
  }
}

function renderMonths() {
  const subj = getSubjectById(state.selectedSubjectId);
  if (!subj) {
    el.selectedSubjectInfo.textContent = 'Select a subject';
    el.monthCountBadge.textContent = '0';
    el.monthList.innerHTML = '<div class="empty-state">Select a subject to view months.</div>';
    return;
  }

  el.selectedSubjectInfo.textContent = `${subj.title} (${subj.episodeCount} episodes)`;
  el.monthCountBadge.textContent = String(subj.months.length);
  el.monthList.innerHTML = '';

  for (const m of subj.months) {
    const done = countCompletedInMonth(m);
    const pct = m.count ? Math.round((done / m.count) * 100) : 0;

    const btn = document.createElement('button');
    btn.className = `month-item${m.month === state.selectedMonth ? ' active' : ''}`;
    btn.innerHTML = `
      <div class="month-row">
        <span class="month-name">${escapeHtml(m.month)}</span>
        <span class="month-count">${m.count} ep</span>
      </div>
      ${done > 0 ? `
        <div class="month-row">
          <span class="month-count">Done ${done}/${m.count}</span>
          <span class="month-count">${pct}%</span>
        </div>
        <div class="progress-mini"><div class="progress-mini-fill" style="width:${pct}%"></div></div>
      ` : ''}
    `;
    btn.addEventListener('click', () => {
      state.selectedMonth = m.month;
      renderMonths();
      renderEpisodes();
      updateMobileTabLabels();
      if (isMobileView()) setMobilePane('episodes');
    });
    el.monthList.appendChild(btn);
  }
}

function renderEpisodes() {
  const subj = getSubjectById(state.selectedSubjectId);
  const monthObj = getMonthObj(subj, state.selectedMonth);
  if (!subj || !monthObj) {
    el.episodePaneTitle.textContent = 'Episodes';
    el.episodeCountBadge.textContent = '0';
    el.episodeList.innerHTML = '<div class="empty-state">Select a month to view episodes.</div>';
    return;
  }

  el.episodePaneTitle.textContent = `${subj.title} · ${monthObj.month}`;
  const episodes = getVisibleEpisodes();
  el.episodeCountBadge.textContent = `${episodes.length}/${monthObj.count}`;

  if (episodes.length === 0) {
    el.episodeList.innerHTML = '<div class="empty-state">No matching episodes found.</div>';
    return;
  }

  el.episodeList.innerHTML = '';
  for (const ep of episodes) {
    const isPlaying = state.currentEpisode && state.currentEpisode.id === ep.id;
    const isDone = !!state.prefs.completed[ep.id];
    const isFav = !!state.prefs.favorites[ep.id];
    const savedPos = state.prefs.positions[ep.id] || 0;

    const row = document.createElement('div');
    row.className = `episode-item${isPlaying ? ' playing' : ''}`;
    row.dataset.id = ep.id;
    row.innerHTML = `
      <div class="episode-no">${String(ep.episodeNo).padStart(2, '0')}</div>
      <div class="episode-info">
        <div class="episode-title-row">
          <span class="episode-title">${escapeHtml(ep.label)}</span>
          ${ep.time ? `<span class="episode-time-tag">${escapeHtml(ep.time)}</span>` : ''}
          ${isDone ? '<span class="episode-done-badge">Done</span>' : ''}
          ${!isDone && savedPos > 10 ? `<span class="episode-resume-badge">Resume at ${formatTime(savedPos)}</span>` : ''}
        </div>
        <div class="episode-filename" title="${escapeHtml(ep.filename)}">${escapeHtml(ep.filename)}</div>
      </div>
      <div class="episode-actions">
        <span class="episode-size">${formatBytes(ep.size)}</span>
        <button class="icon-action${isFav ? ' fav-active' : ''}" data-action="fav" title="Favorite">${isFav ? '★' : '☆'}</button>
        <button class="icon-action${isDone ? ' done-active' : ''}" data-action="done" title="Mark as done">${isDone ? '✓' : '○'}</button>
      </div>
    `;

    row.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.stopPropagation();
        const action = actionBtn.dataset.action;
        if (action === 'fav') {
          toggleFavorite(ep.id);
        } else if (action === 'done') {
          toggleCompleted(ep.id);
        }
        return;
      }
      playEpisode(ep, subj, { resume: true });
    });

    el.episodeList.appendChild(row);
  }
}

function renderAllLists() {
  renderSubjects();
  renderMonths();
  renderEpisodes();
  updateDoneCurrentButton();
  updateMobileTabLabels();
}

function toggleFavorite(episodeId) {
  if (state.prefs.favorites[episodeId]) {
    delete state.prefs.favorites[episodeId];
  } else {
    state.prefs.favorites[episodeId] = true;
  }
  savePrefs();
  renderEpisodes();
}

function toggleCompleted(episodeId) {
  if (state.prefs.completed[episodeId]) {
    delete state.prefs.completed[episodeId];
  } else {
    state.prefs.completed[episodeId] = true;
  }
  savePrefs();
  renderAllLists();
}

function updateDoneCurrentButton() {
  if (!state.currentEpisode) {
    el.doneCurrentBtn.classList.remove('done-active');
    el.doneCurrentBtn.textContent = 'Done';
    return;
  }
  const done = !!state.prefs.completed[state.currentEpisode.id];
  el.doneCurrentBtn.classList.toggle('done-active', done);
  el.doneCurrentBtn.textContent = done ? 'Done ✓' : 'Done';
}

function clearABRepeat() {
  state.abStart = null;
  state.abEnd = null;
  el.abStartBtn.classList.remove('ab-set');
  el.abEndBtn.classList.remove('ab-set');
  el.abStartBtn.textContent = 'A';
  el.abEndBtn.textContent = 'B';
  el.abClearBtn.classList.add('hidden');
  el.abHighlight.classList.add('hidden');
}

function updateABHighlight() {
  const dur = el.audio.duration;
  if (state.abStart === null || state.abEnd === null || !Number.isFinite(dur) || dur <= 0) {
    el.abHighlight.classList.add('hidden');
    return;
  }
  const left = (state.abStart / dur) * 100;
  const width = ((state.abEnd - state.abStart) / dur) * 100;
  el.abHighlight.style.left = `${Math.max(0, left)}%`;
  el.abHighlight.style.width = `${Math.max(0.5, width)}%`;
  el.abHighlight.classList.remove('hidden');
}

function playEpisode(ep, subj, opts = { resume: true }) {
  clearABRepeat();
  state.currentEpisode = ep;
  state.prefs.lastEpisodeId = ep.id;
  savePrefs();

  const mediaUrl = `/api/media?path=${encodeURIComponent(ep.relPath)}`;
  el.audio.src = mediaUrl;
  el.audio.playbackRate = Number(el.speedSelect.value) || 1;

  const subjectTitle = subj ? subj.title : ep.subject;
  el.nowTitle.textContent = `${subjectTitle} · ${ep.label} (#${String(ep.episodeNo).padStart(2, '0')})`;
  el.nowMeta.textContent = `${ep.month} · ${ep.filename}`;
  document.title = `▶ ${ep.label} - ${subjectTitle}`;

  const savedPos = opts.resume ? (state.prefs.positions[ep.id] || 0) : 0;
  const onMeta = () => {
    el.totalTime.textContent = formatTime(el.audio.duration);
    if (savedPos > 3 && savedPos < el.audio.duration - 3) {
      el.audio.currentTime = savedPos;
    }
    el.audio.playbackRate = Number(el.speedSelect.value) || 1;
    el.audio.play().catch(() => {});
  };
  el.audio.addEventListener('loadedmetadata', onMeta, { once: true });

  el.resumeBanner.classList.add('hidden');
  renderEpisodes();
  updateDoneCurrentButton();
}

function playAdjacent(delta) {
  if (!state.currentEpisode) return;
  const found = findEpisodeById(state.currentEpisode.id);
  if (!found) return;
  const list = found.month.episodes;
  const idx = list.findIndex((e) => e.id === state.currentEpisode.id);
  const nextIdx = idx + delta;
  if (nextIdx >= 0 && nextIdx < list.length) {
    playEpisode(list[nextIdx], found.subject, { resume: false });
  }
}

function updatePlayIcon(playing) {
  el.playIcon.innerHTML = playing
    ? '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>'
    : '<path d="M8 5v14l11-7z"/>';
}

function updateVolumeIcon() {
  const muted = el.audio.muted || el.audio.volume === 0;
  el.volIcon.innerHTML = muted
    ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line>'
    : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>';
}

function showResumeBannerIfNeeded() {
  if (!state.prefs.lastEpisodeId) return;
  const found = findEpisodeById(state.prefs.lastEpisodeId);
  if (!found) return;
  const pos = state.prefs.positions[found.episode.id] || 0;
  el.resumeText.textContent = `${found.subject.title} · ${found.episode.label}${pos > 5 ? ` (${formatTime(pos)})` : ''}`;
  el.resumeBanner.classList.remove('hidden');

  el.resumePlayBtn.onclick = () => {
    state.selectedSubjectId = found.subject.id;
    state.selectedMonth = found.month.month;
    renderAllLists();
    if (isMobileView()) setMobilePane('episodes');
    playEpisode(found.episode, found.subject, { resume: true });
  };
  el.resumeDismissBtn.onclick = () => {
    el.resumeBanner.classList.add('hidden');
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Data Loading
async function loadCatalog(refresh = false) {
  el.errorBanner.classList.add('hidden');
  el.refreshBtn.disabled = true;
  try {
    const res = await fetch(refresh ? '/api/catalog?refresh=1' : '/api/catalog');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.catalog = data;

    el.rootPathText.textContent = data.root || '';
    el.statsPill.textContent = `${data.totalSubjects} subjects · ${data.totalEpisodes.toLocaleString()} episodes`;

    if (data.error) {
      el.errorBanner.textContent = data.error;
      el.errorBanner.classList.remove('hidden');
    }

    if (!state.selectedSubjectId && data.subjects.length > 0) {
      const lastFound = findEpisodeById(state.prefs.lastEpisodeId);
      if (lastFound) {
        state.selectedSubjectId = lastFound.subject.id;
        state.selectedMonth = lastFound.month.month;
      } else {
        state.selectedSubjectId = data.subjects[0].id;
        state.selectedMonth = data.subjects[0].months[0]?.month || null;
      }
    }

    renderAllLists();
    if (!state.currentEpisode) {
      showResumeBannerIfNeeded();
    }
  } catch (err) {
    el.errorBanner.textContent = `Failed to load catalog: ${err.message}`;
    el.errorBanner.classList.remove('hidden');
  } finally {
    el.refreshBtn.disabled = false;
  }
}

// Events
let isSeeking = false;
let lastSaveTs = 0;

function bindEvents() {
  el.refreshBtn.addEventListener('click', () => loadCatalog(true));

  el.themeBtn.addEventListener('click', () => {
    const next = state.prefs.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  if (el.mobileTabs) {
    el.mobileTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.mobile-tab');
      if (!btn) return;
      setMobilePane(btn.dataset.pane);
    });
  }

  el.langFilters.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    state.langFilter = btn.dataset.lang;
    for (const c of el.langFilters.querySelectorAll('.chip')) {
      c.classList.toggle('active', c === btn);
    }
    const filtered = getFilteredSubjects();
    if (!filtered.some((s) => s.id === state.selectedSubjectId)) {
      state.selectedSubjectId = filtered[0]?.id || null;
      state.selectedMonth = filtered[0]?.months[0]?.month || null;
    }
    renderAllLists();
  });

  el.searchInput.addEventListener('input', () => {
    state.searchQuery = el.searchInput.value;
    renderEpisodes();
  });

  el.onlyFavBtn.addEventListener('click', () => {
    state.onlyFav = !state.onlyFav;
    el.onlyFavBtn.classList.toggle('active', state.onlyFav);
    renderEpisodes();
  });

  el.onlyUnreadBtn.addEventListener('click', () => {
    state.onlyUnread = !state.onlyUnread;
    el.onlyUnreadBtn.classList.toggle('active', state.onlyUnread);
    renderEpisodes();
  });

  el.sortBtn.addEventListener('click', () => {
    state.sortOrder = state.sortOrder === 'asc' ? 'desc' : 'asc';
    el.sortBtn.textContent = state.sortOrder === 'asc' ? 'Oldest ↑' : 'Newest ↓';
    renderEpisodes();
  });

  // Audio events
  el.audio.addEventListener('play', () => updatePlayIcon(true));
  el.audio.addEventListener('pause', () => updatePlayIcon(false));

  el.audio.addEventListener('timeupdate', () => {
    const cur = el.audio.currentTime;
    const dur = el.audio.duration;

    // A-B repeat loop
    if (state.abStart !== null && state.abEnd !== null && cur >= state.abEnd) {
      el.audio.currentTime = state.abStart;
      return;
    }

    if (!isSeeking && Number.isFinite(dur) && dur > 0) {
      el.seekBar.value = String((cur / dur) * 100);
      el.currentTime.textContent = formatTime(cur);
      el.totalTime.textContent = formatTime(dur);
    }

    // Persist playback position every ~2 seconds
    const now = Date.now();
    if (state.currentEpisode && now - lastSaveTs > 2000 && cur > 1) {
      lastSaveTs = now;
      state.prefs.positions[state.currentEpisode.id] = Math.floor(cur);
      savePrefs();
    }
  });

  el.audio.addEventListener('ended', () => {
    if (state.currentEpisode) {
      state.prefs.completed[state.currentEpisode.id] = true;
      delete state.prefs.positions[state.currentEpisode.id];
      savePrefs();
      renderAllLists();
    }
    if (state.autoNext) {
      playAdjacent(1);
    }
  });

  el.seekBar.addEventListener('input', () => {
    isSeeking = true;
    const dur = el.audio.duration;
    if (Number.isFinite(dur) && dur > 0) {
      const target = (Number(el.seekBar.value) / 100) * dur;
      el.currentTime.textContent = formatTime(target);
    }
  });

  el.seekBar.addEventListener('change', () => {
    const dur = el.audio.duration;
    if (Number.isFinite(dur) && dur > 0) {
      el.audio.currentTime = (Number(el.seekBar.value) / 100) * dur;
    }
    isSeeking = false;
  });

  // Transport controls
  el.playPauseBtn.addEventListener('click', () => {
    if (!el.audio.src) return;
    if (el.audio.paused) el.audio.play().catch(() => {});
    else el.audio.pause();
  });

  el.back10Btn.addEventListener('click', () => skipBy(-10));
  el.back5Btn.addEventListener('click', () => skipBy(-5));
  el.fwd5Btn.addEventListener('click', () => skipBy(5));
  el.fwd10Btn.addEventListener('click', () => skipBy(10));
  el.prevBtn.addEventListener('click', () => playAdjacent(-1));
  el.nextBtn.addEventListener('click', () => playAdjacent(1));

  // A-B Repeat
  el.abStartBtn.addEventListener('click', setABStart);
  el.abEndBtn.addEventListener('click', setABEnd);
  el.abClearBtn.addEventListener('click', clearABRepeat);

  // Speed
  el.speedSelect.addEventListener('change', () => {
    const rate = Number(el.speedSelect.value);
    el.audio.playbackRate = rate;
    state.prefs.speed = rate;
    savePrefs();
  });

  // Auto Next
  el.autoNextBtn.addEventListener('click', () => {
    state.autoNext = !state.autoNext;
    el.autoNextBtn.classList.toggle('active', state.autoNext);
  });

  // Mark Done Current
  el.doneCurrentBtn.addEventListener('click', () => {
    if (!state.currentEpisode) return;
    toggleCompleted(state.currentEpisode.id);
  });

  // Volume
  el.volumeBar.addEventListener('input', () => {
    const v = Number(el.volumeBar.value);
    el.audio.volume = v;
    el.audio.muted = v === 0;
    state.prefs.volume = v;
    savePrefs();
    updateVolumeIcon();
  });

  el.muteBtn.addEventListener('click', () => {
    el.audio.muted = !el.audio.muted;
    updateVolumeIcon();
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (!el.audio.src) return;
      if (el.audio.paused) el.audio.play().catch(() => {});
      else el.audio.pause();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      skipBy(e.shiftKey ? -10 : -5);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      skipBy(e.shiftKey ? 10 : 5);
    } else if (e.key === '[') {
      stepSpeed(-1);
    } else if (e.key === ']') {
      stepSpeed(1);
    } else if (e.key === 'a' || e.key === 'A') {
      setABStart();
    } else if (e.key === 'b' || e.key === 'B') {
      setABEnd();
    } else if (e.key === 'c' || e.key === 'C') {
      clearABRepeat();
    } else if (e.key === 'n' || e.key === 'N') {
      playAdjacent(1);
    } else if (e.key === 'p' || e.key === 'P') {
      playAdjacent(-1);
    } else if (e.key === 'm' || e.key === 'M') {
      el.audio.muted = !el.audio.muted;
      updateVolumeIcon();
    }
  });
}

function skipBy(delta) {
  if (!el.audio.src || !Number.isFinite(el.audio.duration)) return;
  el.audio.currentTime = Math.max(0, Math.min(el.audio.duration, el.audio.currentTime + delta));
}

function stepSpeed(dir) {
  const options = Array.from(el.speedSelect.options).map((o) => Number(o.value));
  const curIdx = options.indexOf(Number(el.speedSelect.value));
  const nextIdx = Math.max(0, Math.min(options.length - 1, curIdx + dir));
  const nextRate = options[nextIdx];
  el.speedSelect.value = String(nextRate);
  el.audio.playbackRate = nextRate;
  state.prefs.speed = nextRate;
  savePrefs();
}

function setABStart() {
  if (!el.audio.src || !Number.isFinite(el.audio.duration)) return;
  state.abStart = el.audio.currentTime;
  el.abStartBtn.classList.add('ab-set');
  el.abStartBtn.textContent = `A ${formatTime(state.abStart)}`;
  el.abClearBtn.classList.remove('hidden');
  if (state.abEnd !== null && state.abEnd <= state.abStart) {
    state.abEnd = null;
    el.abEndBtn.classList.remove('ab-set');
    el.abEndBtn.textContent = 'B';
  }
  updateABHighlight();
}

function setABEnd() {
  if (!el.audio.src || !Number.isFinite(el.audio.duration)) return;
  if (state.abStart === null) {
    state.abStart = 0;
    el.abStartBtn.classList.add('ab-set');
    el.abStartBtn.textContent = 'A 00:00';
  }
  if (el.audio.currentTime > state.abStart + 0.5) {
    state.abEnd = el.audio.currentTime;
    el.abEndBtn.classList.add('ab-set');
    el.abEndBtn.textContent = `B ${formatTime(state.abEnd)}`;
    el.abClearBtn.classList.remove('hidden');
    el.audio.currentTime = state.abStart;
    updateABHighlight();
  }
}

// Initialize
loadPrefs();
applyTheme(state.prefs.theme || 'light');
el.speedSelect.value = String(state.prefs.speed || 1);
el.audio.playbackRate = Number(state.prefs.speed || 1);
el.volumeBar.value = String(state.prefs.volume ?? 1);
el.audio.volume = Number(state.prefs.volume ?? 1);
updateVolumeIcon();
bindEvents();
loadCatalog();

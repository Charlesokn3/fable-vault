/* ════════════════════════════════════════════
   BOOT
════════════════════════════════════════════ */
async function loadAll() {
  const sp = lsGet('prefs'); if (sp) prefs = { ...prefs, ...sp };
  applyPrefsToUI();
  const ids = lsGet('book-index') || [];
  books = [];
  for (const id of ids) {
    let b = await idbGetBook(id);
    if (!b) {
      // migrate books saved under the old localStorage scheme, if present
      b = lsGet('book:' + id);
      if (b) { await idbSetBook(b); lsDel('book:' + id); }
    }
    if (b) books.push(b);
  }
  renderLibrary();
  checkAutoTheme();
  setInterval(checkAutoTheme, 60000);
  setInterval(tickSession, 30000);
}
function persistIdx() { lsSet('book-index', books.map(b => b.id)) }
async function persistBook(b) {
  const ok = await idbSetBook(b);
  if (!ok) alert('Could not save "' + b.title + '" — your browser storage may be full or unavailable.');
}
function persistPrefs() { lsSet('prefs', prefs) }
function debouncedSave(b) { clearTimeout(saveTimer); saveTimer = setTimeout(() => persistBook(b), 500) }

/* ════════════════════════════════════════════
   PREFS / THEME / ACCENT
════════════════════════════════════════════ */
function applyPrefsToUI() {
  document.body.setAttribute('data-theme', prefs.theme);
  document.querySelectorAll('.theme-swatch').forEach(s => s.classList.toggle('selected', s.dataset.themeVal === prefs.theme));
  document.querySelectorAll('.font-option').forEach(f => f.classList.toggle('selected', f.dataset.fontVal === prefs.font));
  document.getElementById('fontSizeSlider').value = prefs.fontSize;
  document.getElementById('fontSizeVal').textContent = prefs.fontSize;
  document.getElementById('lineHeightSlider').value = Math.round(prefs.lineHeight * 10);
  document.getElementById('lineHeightVal').textContent = prefs.lineHeight.toFixed(1);
  applyReadingStyles();
  readMode = prefs.readMode || 'scroll';
  document.getElementById('scrollModeBtn').classList.toggle('active', readMode === 'scroll');
  document.getElementById('flipModeBtn').classList.toggle('active', readMode === 'paginate');
  setAccentCSS(prefs.accent || '#c97d2a');
  document.querySelectorAll('.color-dot').forEach(d => d.classList.toggle('selected', d.dataset.color === prefs.accent));
  document.querySelectorAll('#pageAnimOptions .font-option').forEach(o => o.classList.toggle('selected', o.dataset.pageanimVal === (prefs.pageAnimation || 'flip')));
}
function setAccentCSS(color) {
  document.documentElement.style.setProperty('--accent', color);
  document.documentElement.style.setProperty('--amber', color);
  document.documentElement.style.setProperty('--amber-l', lightenColor(color, 0.3));
}
function lightenColor(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 0xff) + Math.round(amt * 255));
  const g = Math.min(255, ((n >> 8) & 0xff) + Math.round(amt * 255));
  const b = Math.min(255, (n & 0xff) + Math.round(amt * 255));
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}
function setTheme(t) { prefs.theme = t; applyPrefsToUI(); persistPrefs() }
function setAccent(c) { prefs.accent = c; applyPrefsToUI(); persistPrefs() }
function setFont(f) { prefs.font = f; applyPrefsToUI(); persistPrefs(); if (readMode === 'paginate' && currentBook) paginateChapter() }
function setPageAnimation(v) { prefs.pageAnimation = v; applyPrefsToUI(); persistPrefs() }
function setFontSize(v) { prefs.fontSize = parseInt(v); document.getElementById('fontSizeVal').textContent = v; applyReadingStyles(); persistPrefs(); if (readMode === 'paginate' && currentBook) paginateChapter() }
function setLineHeight(v) { prefs.lineHeight = parseInt(v) / 10; document.getElementById('lineHeightVal').textContent = prefs.lineHeight.toFixed(1); applyReadingStyles(); persistPrefs(); if (readMode === 'paginate' && currentBook) paginateChapter() }
function applyReadingStyles() {
  const ff = FONT_MAP[prefs.font] || FONT_MAP.serif;
  let s = document.getElementById('dynStyle');
  if (!s) { s = document.createElement('style'); s.id = 'dynStyle'; document.head.appendChild(s) }
  const hl = `rgba(${hexToRgb(prefs.accent || '#c97d2a')},0.22)`;
  s.textContent = `.reading-area p,.page-flip-content-inner p,.chapter-title{font-family:${ff}}.reading-area p,.page-flip-content-inner p{font-size:${prefs.fontSize}px;line-height:${prefs.lineHeight}}.reading-area .chapter-title,.page-flip-content-inner .chapter-title{font-size:${Math.round(prefs.fontSize * 1.5)}px}.highlight-sentence{background:${hl}!important}.reading-progress-fill,.goal-bar-fill,.book-stat-bar,.audio-bar-fill{background:var(--accent)}.audio-btn.play-btn{background:var(--accent);border-color:var(--accent)}.nav{border-bottom-color:var(--accent)}.audio-player{border-top-color:var(--accent)}`;
}
function hexToRgb(hex) { const n = parseInt(hex.slice(1), 16); return `${(n >> 16) & 0xff},${(n >> 8) & 0xff},${n & 0xff}` }

function checkAutoTheme() {
  const h = new Date().getHours();
  if (prefs.theme === 'cream' || prefs.theme === 'white' || prefs.theme === 'sepia') {
    if (h >= 20 || h < 7) { setTheme('dark') }
  }
}
function toggleSettings() { document.getElementById('settingsPanel').classList.toggle('open') }
function toggleToc() { document.getElementById('tocSidebar').classList.toggle('hidden') }
function togglePanel(name) {
  const bm = document.getElementById('bookmarksPanel');
  const sp = document.getElementById('searchPanel');
  if (name === 'bookmarks') {
    sp.classList.remove('open');
    bm.classList.toggle('open');
    if (bm.classList.contains('open')) renderBookmarks();
  } else {
    bm.classList.remove('open');
    sp.classList.toggle('open');
    if (sp.classList.contains('open')) document.getElementById('searchInput').focus();
  }
}

/* ════════════════════════════════════════════
   VIEWS
════════════════════════════════════════════ */
function showView(name, btn) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  document.getElementById('view-' + name).classList.add('active');
  if (btn) btn.classList.add('active');
  if (name === 'stats') renderStats();
}

/* ════════════════════════════════════════════
   LIBRARY
════════════════════════════════════════════ */
let currentShelfFilter = 'all';
function setShelf(s, btn) {
  currentShelfFilter = s;
  document.querySelectorAll('.shelf-tab').forEach(t => t.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderLibrary();
}
function filterLibrary(q) { currentLibSearch = q.toLowerCase(); renderLibrary() }
function renderLibrary() {
  const grid = document.getElementById('bookGrid');
  let filtered = books.filter(b => {
    const matchShelf = currentShelfFilter === 'all' || b.shelf === currentShelfFilter || (currentShelfFilter === 'finished' && b.progress === 100);
    const matchSearch = !currentLibSearch || b.title.toLowerCase().includes(currentLibSearch) || b.author.toLowerCase().includes(currentLibSearch);
    return matchShelf && matchSearch;
  });
  if (!filtered.length) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">📚</div><p>No books found.</p></div>';
    return;
  }
  grid.innerHTML = filtered.map(b => `
<div class="book-card" onclick="openBook('${b.id}')">
  <button class="book-remove" onclick="event.stopPropagation();removeBook('${b.id}')" aria-label="Remove">×</button>
  <button class="book-card-menu-btn book-card-menu" onclick="event.stopPropagation();openCoverModal('${b.id}')">✏️</button>
  <div class="book-badge">${b.chapters.length} ch</div>
  <div class="book-cover" style="background:${b.color}22">
    ${b.coverImg ? `<img class="book-cover-img" src="${b.coverImg}">` : ''}
    <span class="book-cover-emoji">${b.coverImg ? '' : b.emoji}</span>
    <div class="book-progress-bar"><div class="book-progress-fill" style="width:${b.progress}%;background:${prefs.accent || b.color}"></div></div>
  </div>
  <div class="book-info">
    <div class="book-title">${escHtml(b.title)}</div>
    <div class="book-author">${escHtml(b.author)}</div>
    <div class="book-pct">${b.progress === 100 ? '✓ Finished' : b.progress + '% read'}</div>
    ${b.shelf ? `<div style="font-size:10px;color:var(--muted2);margin-top:2px">${{ reading: '📖 Reading', want: '📌 Want to Read', finished: '✓ Finished' }[b.shelf] || ''}</div>` : ''}
  </div>
</div>`).join('');
}
function escHtml(s) { const d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML }
async function removeBook(id) {
  books = books.filter(b => b.id !== id);
  renderLibrary(); persistIdx();
  await idbDelBook(id);
  lsDel('book:' + id);
  lsDel('bookmarks:' + id);
}
function openBook(id) {
  currentBook = books.find(b => b.id === id);
  if (!currentBook) return;
  currentChapterIdx = currentBook.currentChapter || 0;
  showView('reader', document.querySelector('.nav-tab:nth-child(2)'));
  renderReader();
  startSession();
}
function goToLibrary() {
  showView('library', document.querySelector('.nav-tab:nth-child(1)'));
  stopAudio(); endSession();
}

/* ════════════════════════════════════════════
   COVER / SHELF MODAL
════════════════════════════════════════════ */
function openCoverModal(id) {
  coverModalBookId = id;
  const b = books.find(x => x.id === id);
  if (b) document.getElementById('coverShelfSelect').value = b.shelf || '';
  document.getElementById('coverModal').classList.add('show');
}
function handleCoverUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const b = books.find(x => x.id === coverModalBookId);
    if (b) { b.coverImg = ev.target.result; persistBook(b); renderLibrary(); }
  };
  reader.readAsDataURL(file);
}
function saveCoverAndShelf() {
  const b = books.find(x => x.id === coverModalBookId);
  if (b) {
    b.shelf = document.getElementById('coverShelfSelect').value;
    persistBook(b); renderLibrary();
  }
  closeModal('coverModal');
}
function closeModal(id) { document.getElementById(id).classList.remove('show') }


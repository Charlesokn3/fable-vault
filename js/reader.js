/* ════════════════════════════════════════════
   READER RENDER
════════════════════════════════════════════ */
function renderReader() {
  if (!currentBook) return;
  document.getElementById('readerTitle').textContent = currentBook.title;
  renderTOC();
  if (readMode === 'paginate') {
    document.getElementById('readingArea').style.display = 'none';
    document.getElementById('pageFlipArea').style.display = 'block';
    document.getElementById('pageFooter').style.display = 'flex';
    paginateChapter();
  } else {
    document.getElementById('readingArea').style.display = 'block';
    document.getElementById('pageFlipArea').style.display = 'none';
    document.getElementById('pageFooter').style.display = 'none';
    renderAllChapters();
  }
  updateAudioTrack();
}
function renderTOC() {
  const list = document.getElementById('tocList');
  list.innerHTML = currentBook.chapters.map((ch, i) => `<div class="toc-item ${i === currentChapterIdx ? 'active' : ''}" onclick="goToChapter(${i})">${escHtml(ch.title)}</div>`).join('');
  setTimeout(() => { const a = list.querySelector('.toc-item.active'); if (a) a.scrollIntoView({ block: 'nearest' }) }, 0);
}
function highlightTOCItem(idx) {
  document.querySelectorAll('.toc-item').forEach((el, i) => el.classList.toggle('active', i === idx));
  const a = document.querySelector('.toc-item.active'); if (a) a.scrollIntoView({ block: 'nearest' });
}

/* ════════════════════════════════════════════
   CONTINUOUS SCROLL
════════════════════════════════════════════ */
function renderAllChapters(scrollTo) {
  const content = document.getElementById('chapterContent');
  content.innerHTML = currentBook.chapters.map((ch, i) =>
    '<div class="chapter-block" data-chapter-idx="' + i + '" id="chapter-block-' + i + '">' +
    '<h1 class="chapter-title">' + escHtml(ch.title) + '</h1>' +
    ch.content + '</div>'
  ).join('');
  applyReadingStyles();
  stopAudio();
  if (chapterObserver) chapterObserver.disconnect();
  const ra = document.getElementById('readingArea');
  chapterObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const idx = parseInt(entry.target.dataset.chapterIdx);
        if (idx !== currentChapterIdx) {
          currentChapterIdx = idx; currentBook.currentChapter = idx;
          updateProgress(); highlightTOCItem(idx); updateAudioTrack();
          debouncedSave(currentBook);
          prepareSentencesFromIdx(idx);
          checkCompletion();
        }
      }
    });
  }, { root: ra, rootMargin: '0px 0px -75% 0px', threshold: 0 });
  content.querySelectorAll('.chapter-block').forEach(el => chapterObserver.observe(el));
  const tgt = scrollTo !== undefined ? scrollTo : (currentBook.currentChapter || 0);
  setTimeout(() => {
    const el = document.getElementById('chapter-block-' + tgt);
    if (el) el.scrollIntoView({ block: 'start' });
  }, 60);
  prepareSentencesFromIdx(tgt);
}

function setReadMode(mode) {
  readMode = mode; prefs.readMode = mode; persistPrefs();
  document.getElementById('scrollModeBtn').classList.toggle('active', mode === 'scroll');
  document.getElementById('flipModeBtn').classList.toggle('active', mode === 'paginate');
  document.getElementById('readingArea').style.display = mode === 'scroll' ? 'block' : 'none';
  document.getElementById('pageFlipArea').style.display = mode === 'paginate' ? 'block' : 'none';
  document.getElementById('pageFooter').style.display = mode === 'paginate' ? 'flex' : 'none';
  if (currentBook) { if (mode === 'paginate') paginateChapter(); else renderAllChapters(); }
}

function goToChapter(idx) {
  currentChapterIdx = idx; currentBook.currentChapter = idx;
  renderTOC();
  if (readMode === 'paginate') { paginateChapter(); }
  else { const el = document.getElementById('chapter-block-' + idx); if (el) el.scrollIntoView({ block: 'start' }); else renderAllChapters(idx); }
  debouncedSave(currentBook);
}

/* ════════════════════════════════════════════
   PAGINATE (FLIP MODE)
════════════════════════════════════════════ */
function paginateChapter(targetPageIdx) {
  const ch = currentBook.chapters[currentChapterIdx];
  const contentInner = document.getElementById('pageFlipContentInner');
  pageAnimBusy = false;
  document.querySelectorAll('.flip-leaf').forEach(el => el.remove());
  contentInner.style.transition = 'none';
  contentInner.style.opacity = '1';
  contentInner.style.transform = 'translateX(0px)';
  contentInner.innerHTML = '<h1 class="chapter-title">' + escHtml(ch.title) + '</h1>' + ch.content;
  applyReadingStyles();
  updateProgress();
  stopAudio();
  prepareSentencesFromIdx(currentChapterIdx);
  measurePages(contentInner, 0, targetPageIdx);
}

function measurePages(contentInner, attempt, targetPageIdx) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const viewport = document.getElementById('pageFlipContent');
    let vw = viewport.clientWidth;
    let vh = viewport.clientHeight;
    if (!vw || vw < 50) vw = window.innerWidth - 80;
    if (!vh || vh < 50) vh = window.innerHeight - 220;
    contentInner.style.width = 'auto';
    contentInner.style.height = vh + 'px';
    contentInner.style.columnWidth = vw + 'px';
    const contentW = contentInner.scrollWidth;
    if ((!contentW || contentW < 10) && attempt < 8) {
      measurePages(contentInner, attempt + 1, targetPageIdx);
      return;
    }
    pageWidth = vw;
    const numPages = Math.max(1, Math.round(contentW / vw));
    pages = Array.from({ length: numPages }, (_, i) => i);
    currentPageIdx = typeof targetPageIdx === 'number'
      ? (targetPageIdx === 999999 ? pages.length - 1 : Math.max(0, Math.min(pages.length - 1, targetPageIdx)))
      : 0;
    contentInner.style.transition = 'none';
    contentInner.style.opacity = '1';
    contentInner.style.transform = `translateX(-${currentPageIdx * pageWidth}px)`;
    void contentInner.offsetWidth;
    contentInner.style.transition = '';
    updatePageFooter();
  }));
}

function flipPage(dir) {
  if (pageAnimBusy) return;
  const next = currentPageIdx + dir;
  if (next < 0) {
    if (currentChapterIdx > 0) {
      currentChapterIdx--;
      currentBook.currentChapter = currentChapterIdx;
      renderTOC();
      paginateChapter(999999);
      debouncedSave(currentBook);
    }
    return;
  }
  if (next >= pages.length) {
    if (currentChapterIdx < currentBook.chapters.length - 1) {
      currentChapterIdx++;
      currentBook.currentChapter = currentChapterIdx;
      renderTOC();
      paginateChapter(0);
      debouncedSave(currentBook);
    }
    return;
  }
  animatePageChange(next, dir);
}

function animatePageChange(next, dir) {
  pageAnimBusy = true;
  const done = () => { pageAnimBusy = false; };
  const anim = prefs.pageAnimation || 'flip';
  if (anim === 'flip') flipPageAnim(next, dir, done);
  else if (anim === 'fade') fadePageAnim(next, done);
  else slidePageAnim(next, done);
  currentPageIdx = next;
  updatePageFooter();
}

function slidePageAnim(next, done) {
  const contentInner = document.getElementById('pageFlipContentInner');
  contentInner.style.opacity = '1';
  contentInner.style.transition = 'transform 0.32s cubic-bezier(.4,0,.2,1)';
  contentInner.style.transform = `translateX(-${next * pageWidth}px)`;
  setTimeout(done, 340);
}

function fadePageAnim(next, done) {
  const contentInner = document.getElementById('pageFlipContentInner');
  contentInner.style.transition = 'opacity 0.16s ease';
  contentInner.style.opacity = '0';
  setTimeout(() => {
    contentInner.style.transition = 'none';
    contentInner.style.transform = `translateX(-${next * pageWidth}px)`;
    void contentInner.offsetWidth;
    contentInner.style.transition = 'opacity 0.22s ease';
    contentInner.style.opacity = '1';
    setTimeout(done, 230);
  }, 170);
}

function flipPageAnim(next, dir, done) {
  const viewport = document.getElementById('pageFlipInner');
  const contentInner = document.getElementById('pageFlipContentInner');

  // Snapshot the current page into a leaf that sits on top and rotates away,
  // while the real content jumps to the target page underneath (hidden by the leaf until it turns).
  const leaf = document.createElement('div');
  leaf.className = 'flip-leaf ' + (dir > 0 ? 'flip-leaf-forward' : 'flip-leaf-back');
  const clone = contentInner.cloneNode(true);
  clone.removeAttribute('id');
  clone.style.transition = 'none';
  leaf.appendChild(clone);
  viewport.appendChild(leaf);

  contentInner.style.transition = 'none';
  contentInner.style.opacity = '1';
  contentInner.style.transform = `translateX(-${next * pageWidth}px)`;

  void leaf.offsetWidth;
  requestAnimationFrame(() => { leaf.classList.add('flip-leaf-animate') });

  let finished = false;
  const finish = () => { if (finished) return; finished = true; leaf.remove(); done() };
  leaf.addEventListener('transitionend', finish, { once: true });
  setTimeout(finish, 500);
}
function updatePageFooter() {
  document.getElementById('pageCounter').textContent = `Page ${currentPageIdx + 1} of ${pages.length} — chapter ${currentChapterIdx + 1} of ${currentBook.chapters.length}`;
}

/* ════════════════════════════════════════════
   PROGRESS
════════════════════════════════════════════ */
function updateProgress() {
  const pct = Math.round(((currentChapterIdx + 1) / currentBook.chapters.length) * 100);
  currentBook.progress = pct; currentBook.currentChapter = currentChapterIdx;
  document.getElementById('readPct').textContent = pct + '%';
  document.getElementById('rpFill').style.width = pct + '%';
  debouncedSave(currentBook);
}
function onReadScroll() {
  const ra = document.getElementById('readingArea');
  const p = (ra.scrollTop / (ra.scrollHeight - ra.clientHeight)) * 100;
  document.getElementById('rpFill').style.width = Math.min(p, 100) + '%';
  document.getElementById('scrollTopBtn').classList.toggle('visible', ra.scrollTop > 300);
}
function scrollToTop() { document.getElementById('readingArea').scrollTo({ top: 0, behavior: 'smooth' }) }
function checkCompletion() {
  if (currentBook && currentBook.progress === 100 && !currentBook.completionShown) {
    currentBook.completionShown = true; persistBook(currentBook);
    const sessions = lsGet('sessions') || [];
    const total = sessions.filter(s => s.bookId === currentBook.id).reduce((a, s) => a + (s.duration || 0), 0);
    document.getElementById('completionTitle').textContent = 'You finished "' + currentBook.title + '"!';
    document.getElementById('completionSub').textContent = 'Total reading time: ' + formatDuration(total) + '. Amazing work!';
    document.getElementById('completionOverlay').classList.add('show');
  }
}

/* ════════════════════════════════════════════
   EPUB PARSING
════════════════════════════════════════════ */
async function handleEpubUpload(e) {
  const files = [...e.target.files]; e.target.value = '';
  for (const f of files) await parseEpub(f);
}
async function parseEpub(file) {
  const grid = document.getElementById('bookGrid');
  grid.insertAdjacentHTML('afterbegin', '<div class="loading-msg" id="parseLoading" style="grid-column:1/-1"><div class="spinner"></div>Parsing ' + escHtml(file.name) + '…</div>');
  try {
    const zip = await JSZip.loadAsync(file);
    const cxml = await zip.file('META-INF/container.xml').async('string');
    const parser = new DOMParser();
    const cdoc = parser.parseFromString(cxml, 'application/xml');
    const rfp = cdoc.querySelector('rootfile').getAttribute('full-path');
    const opf = await zip.file(rfp).async('string');
    const odoc = parser.parseFromString(opf, 'application/xml');
    const opfDir = rfp.includes('/') ? rfp.substring(0, rfp.lastIndexOf('/') + 1) : '';
    const title = (odoc.querySelector('title') || { textContent: file.name.replace('.epub', '') }).textContent;
    const author = (odoc.querySelector('creator') || { textContent: 'Unknown' }).textContent;
    const spineIds = [...odoc.querySelectorAll('spine itemref')].map(i => i.getAttribute('idref'));
    const mmap = {}; odoc.querySelectorAll('manifest item').forEach(it => mmap[it.getAttribute('id')] = it.getAttribute('href'));
    const chapters = [];
    for (const idref of spineIds) {
      const href = mmap[idref]; if (!href) continue;
      const dh = decodeURIComponent(href);
      const cf = zip.file(opfDir + dh) || zip.file(dh) || zip.file(opfDir + href) || zip.file(href);
      if (!cf) continue;
      const html = await cf.async('string');
      let doc; try { doc = parser.parseFromString(html, 'application/xhtml+xml') } catch (e) { doc = parser.parseFromString(html, 'text/html') }
      if (doc.querySelector('parsererror')) doc = parser.parseFromString(html, 'text/html');
      const body = doc.querySelector('body');
      if (!body || body.textContent.trim().length < 30) continue;
      const he = doc.querySelector('h1,h2,h3,h4,title');
      const chTitle = he ? he.textContent.trim().substring(0, 120) : `Section ${chapters.length + 1}`;
      const paras = [...body.querySelectorAll('p,div')].filter(el => el.textContent.trim().length > 15 && !el.querySelector('p,div'));
      const usable = paras.length ? paras : [body];
      const content = usable.map(p => p.textContent.trim()).filter(t => t.length).map(t => '<p>' + escHtml(t) + '</p>').join('');
      if (!content) continue;
      chapters.push({ title: chTitle, content });
    }
    document.getElementById('parseLoading')?.remove();
    if (!chapters.length) { alert('Could not extract chapters from this EPUB.'); return; }
    const emojis = ['📘', '📗', '📕', '📙', '📓', '📔', '📒', '📃'];
    const colors = ['#8b3a2a', '#1a4a6b', '#2d6e45', '#6b3a8b', '#8b6a1a', '#2a4a6b', '#a23b5f'];
    const nb = {
      id: 'book_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      title, author,
      emoji: emojis[Math.floor(Math.random() * emojis.length)],
      color: colors[Math.floor(Math.random() * colors.length)],
      progress: 0, currentChapter: 0, chapters,
      completionShown: false, shelf: 'reading'
    };
    books.push(nb); renderLibrary(); persistBook(nb); persistIdx();
  } catch (err) {
    document.getElementById('parseLoading')?.remove();
    console.error(err); alert('Failed to parse EPUB: ' + err.message);
  }
}
function handleDragOver(e) { e.preventDefault(); document.getElementById('dropZone').classList.add('drag-over') }
function handleDragLeave() { document.getElementById('dropZone').classList.remove('drag-over') }
function handleDrop(e) {
  e.preventDefault(); document.getElementById('dropZone').classList.remove('drag-over');
  [...e.dataTransfer.files].filter(f => f.name.endsWith('.epub')).forEach(parseEpub);
}

/* ════════════════════════════════════════════
   BOOKMARKS
════════════════════════════════════════════ */
function addBookmark() {
  if (!currentBook) return;
  const note = document.getElementById('bmkNoteInput').value.trim();
  const bk = { id: Date.now(), chapterIdx: currentChapterIdx, chapterTitle: currentBook.chapters[currentChapterIdx]?.title || '', note, date: new Date().toLocaleDateString() };
  const key = 'bookmarks:' + currentBook.id;
  const existing = lsGet(key) || [];
  existing.unshift(bk); lsSet(key, existing);
  document.getElementById('bmkNoteInput').value = '';
  renderBookmarks();
}
function renderBookmarks() {
  if (!currentBook) return;
  const bmarks = lsGet('bookmarks:' + currentBook.id) || [];
  const el = document.getElementById('bookmarksList');
  if (!bmarks.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon">🔖</div><p>No bookmarks yet.<br>Click below to save your place.</p></div>'; return; }
  el.innerHTML = bmarks.map(b => `
<div class="bk-item" onclick="goToChapter(${b.chapterIdx})">
  <button class="bk-delete" onclick="event.stopPropagation();deleteBookmark('${b.id}')">✕</button>
  <div class="bk-chapter">${escHtml(b.chapterTitle)}</div>
  <div class="bk-note">${escHtml(b.note || '(no note)')}</div>
  <div class="bk-date">${b.date}</div>
</div>`).join('');
}
function deleteBookmark(id) {
  const key = 'bookmarks:' + currentBook.id;
  const existing = (lsGet(key) || []).filter(b => String(b.id) !== String(id));
  lsSet(key, existing); renderBookmarks();
}

/* ════════════════════════════════════════════
   SEARCH IN BOOK
════════════════════════════════════════════ */
function searchBook(q) {
  const res = document.getElementById('searchResults');
  if (!currentBook || q.length < 2) { res.innerHTML = '<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">Type to search…</div>'; return; }
  const ql = q.toLowerCase(); const results = [];
  currentBook.chapters.forEach((ch, i) => {
    const tmp = document.createElement('div'); tmp.innerHTML = ch.content;
    const text = tmp.textContent;
    let idx = 0;
    while ((idx = text.toLowerCase().indexOf(ql, idx)) !== -1 && results.length < 40) {
      const start = Math.max(0, idx - 60), end = Math.min(text.length, idx + q.length + 60);
      const snippet = text.slice(start, end).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => '<mark>' + escHtml(m) + '</mark>');
      results.push({ chIdx: i, chTitle: ch.title, snippet: '…' + snippet + '…' });
      idx += q.length;
    }
  });
  if (!results.length) { res.innerHTML = '<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">No results found.</div>'; return; }
  res.innerHTML = results.map((r, i) => `
<div class="search-result-item" onclick="goToChapter(${r.chIdx});togglePanel('search')">
  <div class="search-result-chapter">${escHtml(r.chTitle)}</div>
  <div class="search-result-snippet">${r.snippet}</div>
</div>`).join('');
}

/* ════════════════════════════════════════════
   WORD LOOKUP
════════════════════════════════════════════ */
document.addEventListener('mouseup', async e => {
  if (e.target.closest('.word-popup,.audio-player,.reader-topbar,.toc-sidebar,.side-panel')) return;
  const sel = window.getSelection();
  const word = sel ? sel.toString().trim().replace(/[^a-zA-Z'-]/g, '') : '';
  if (!word || word.length < 2 || word.length > 30) { closeWordPopup(); return; }
  const popup = document.getElementById('wordPopup');
  popup.style.left = Math.min(e.pageX, window.innerWidth - 300) + 'px';
  popup.style.top = (e.pageY + 12) + 'px';
  document.getElementById('wpWord').textContent = word;
  document.getElementById('wpPos').textContent = '';
  document.getElementById('wpDef').textContent = 'Looking up…';
  popup.classList.add('show');
  try {
    const r = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word));
    if (!r.ok) throw new Error('not found');
    const data = await r.json();
    const meaning = data[0]?.meanings?.[0];
    document.getElementById('wpPos').textContent = meaning?.partOfSpeech || '';
    document.getElementById('wpDef').textContent = meaning?.definitions?.[0]?.definition || 'No definition found.';
  } catch {
    document.getElementById('wpDef').textContent = 'No definition found for "' + word + '".';
  }
});
function closeWordPopup() { document.getElementById('wordPopup').classList.remove('show') }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeWordPopup() });

/* ════════════════════════════════════════════
   SLEEP TIMER
════════════════════════════════════════════ */
function setSleepTimer(mins) {
  if (sleepTimer) clearInterval(sleepTimer);
  sleepTimer = null; sleepEndsAt = null;
  const ind = document.getElementById('sleepIndicator');
  if (!mins) { ind.style.display = 'none'; return; }
  sleepEndsAt = Date.now() + mins * 60000;
  ind.style.display = 'flex';
  updateSleepDisplay();
  sleepTimer = setInterval(() => {
    if (Date.now() >= sleepEndsAt) { stopAudio(); clearInterval(sleepTimer); sleepTimer = null; ind.style.display = 'none'; }
    else updateSleepDisplay();
  }, 10000);
}
function updateSleepDisplay() {
  if (!sleepEndsAt) return;
  const rem = Math.ceil((sleepEndsAt - Date.now()) / 60000);
  document.getElementById('sleepCountdown').textContent = rem + 'm';
}

/* ════════════════════════════════════════════
   SESSIONS / STATS
════════════════════════════════════════════ */
function startSession() {
  sessionStart = Date.now(); sessionChapter = currentChapterIdx;
}
function endSession() {
  if (!sessionStart || !currentBook) return;
  const dur = Math.round((Date.now() - sessionStart) / 1000);
  if (dur < 10) { sessionStart = null; return; }
  const sessions = lsGet('sessions') || [];
  sessions.unshift({ bookId: currentBook.id, bookTitle: currentBook.title, chapterIdx: currentChapterIdx, duration: dur, date: new Date().toISOString() });
  if (sessions.length > 200) sessions.length = 200;
  lsSet('sessions', sessions);
  sessionStart = null;
  updateGoalProgress(dur);
}
function tickSession() { if (sessionStart && currentBook) endSession(); if (currentBook) startSession(); }

function updateGoalProgress(addedSecs) {
  const today = new Date().toDateString();
  const goal = lsGet('goal') || { mins: 30, todaySecs: 0, date: '', streak: 0 };
  if (goal.date !== today) { goal.todaySecs = 0; goal.date = today; }
  goal.todaySecs = (goal.todaySecs || 0) + addedSecs;
  if (goal.todaySecs >= goal.mins * 60 && !goal.streakUpdated) {
    const yest = new Date(Date.now() - 86400000).toDateString();
    goal.streak = (goal.lastStreakDate === yest || (goal.streak === 0)) ? (goal.streak || 0) + 1 : 1;
    goal.lastStreakDate = today; goal.streakUpdated = true;
  }
  lsSet('goal', goal);
}
function formatDuration(secs) {
  if (!secs) return '0m';
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60);
  return h ? h + 'h ' + m + 'm' : m + 'm';
}

function showGoalModal() {
  const goal = lsGet('goal') || { mins: 30 };
  document.getElementById('goalMinInput').value = goal.mins;
  document.getElementById('goalModal').classList.add('show');
}
function saveGoal() {
  const mins = parseInt(document.getElementById('goalMinInput').value) || 30;
  const goal = lsGet('goal') || {};
  goal.mins = mins; lsSet('goal', goal);
  closeModal('goalModal'); renderStats();
}

function renderStats() {
  const sessions = lsGet('sessions') || [];
  const total = books.length, finished = books.filter(b => b.progress === 100).length;
  const avgPct = total ? Math.round(books.reduce((s, b) => s + b.progress, 0) / total) : 0;
  const totalSecs = sessions.reduce((a, s) => a + (s.duration || 0), 0);
  document.getElementById('statCards').innerHTML = `
<div class="stat-card"><div class="stat-val">${total}</div><div class="stat-label">Books</div></div>
<div class="stat-card"><div class="stat-val">${finished}</div><div class="stat-label">Finished</div></div>
<div class="stat-card"><div class="stat-val">${avgPct}%</div><div class="stat-label">Avg Progress</div></div>
<div class="stat-card"><div class="stat-val">${formatDuration(totalSecs)}</div><div class="stat-label">Total Read</div></div>`;

  // Goal
  const goal = lsGet('goal') || { mins: 30, todaySecs: 0, streak: 0 };
  const today = new Date().toDateString();
  const todaySecs = goal.date === today ? (goal.todaySecs || 0) : 0;
  const goalPct = Math.min(100, Math.round((todaySecs / (goal.mins * 60)) * 100));
  document.getElementById('goalWrap').innerHTML = `
<div style="font-size:13px;color:var(--muted);margin-bottom:6px">Today: ${formatDuration(todaySecs)} of ${goal.mins}m goal</div>
<div class="goal-bar-wrap"><div class="goal-bar-fill" style="width:${goalPct}%"></div></div>
<div class="goal-streak" style="margin-top:6px">🔥 ${goal.streak || 0} day streak</div>`;

  // Heatmap (last 84 days = 12 weeks)
  const sessionByDay = {};
  sessions.forEach(s => { const d = new Date(s.date).toDateString(); sessionByDay[d] = (sessionByDay[d] || 0) + (s.duration || 0); });
  const cells = []; const now = new Date();
  for (let i = 83; i >= 0; i--) {
    const d = new Date(now - i * 86400000); const key = d.toDateString();
    const secs = sessionByDay[key] || 0;
    const lvl = secs === 0 ? 0 : secs < 600 ? 1 : secs < 1800 ? 2 : secs < 3600 ? 3 : 4;
    cells.push(`<div class="heatmap-cell" data-level="${lvl}" title="${key}: ${formatDuration(secs)}"></div>`);
  }
  document.getElementById('heatmapGrid').innerHTML = cells.join('');

  // Recent sessions
  const recent = sessions.slice(0, 10);
  document.getElementById('sessionList').innerHTML = recent.length ? recent.map(s => `
<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border:1px solid var(--border);border-radius:7px;margin-bottom:7px;font-size:12.5px">
  <div><div style="font-weight:500">${escHtml(s.bookTitle)}</div><div style="color:var(--muted);font-size:11px">${new Date(s.date).toLocaleDateString()}</div></div>
  <div style="color:var(--accent);font-weight:500">${formatDuration(s.duration)}</div>
</div>`).join('') : '<div style="color:var(--muted);font-size:13px;padding:12px">No sessions recorded yet.</div>';

  document.getElementById('bookStatList').innerHTML = books.map(b => `
<div class="book-stat-row">
  <div class="book-stat-icon">${b.coverImg ? `<img src="${b.coverImg}" style="width:28px;height:36px;object-fit:cover;border-radius:3px">` : b.emoji}</div>
  <div class="book-stat-info"><div class="book-stat-name">${escHtml(b.title)}</div><div class="book-stat-author">${escHtml(b.author)}</div></div>
  <div class="book-stat-bar-wrap"><div class="book-stat-bar" style="width:${b.progress}%;background:${prefs.accent || b.color}"></div></div>
  <div class="book-stat-pct">${b.progress}%</div>
</div>`).join('');
}


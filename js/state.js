/* ════════════════════════════════════════════
   STATE
════════════════════════════════════════════ */
let books = [], currentBook = null, currentChapterIdx = 0;
let readMode = 'scroll', pages = [], currentPageIdx = 0, pageWidth = 0, pageAnimBusy = false;
let prefs = { theme: 'cream', font: 'serif', fontSize: 17, lineHeight: 1.8, readMode: 'scroll', accent: '#c97d2a', pageAnimation: 'flip' };
let synth = window.speechSynthesis, utterance = null, isPlaying = false;
let playbackSpeed = 1, selectedVoiceName = null, voices = [];
let sentenceIdx = 0, sentences = [], saveTimer = null;
let chapterObserver = null, currentShelf = 'all', currentLibSearch = '';
let sleepTimer = null, sleepEndsAt = null;
let sessionStart = null, sessionChapter = null;
let coverModalBookId = null;

const FONT_MAP = { serif: "'Lora',serif", merriweather: "'Merriweather',serif", sans: "'DM Sans',sans-serif", accessible: "'Atkinson Hyperlegible',sans-serif" };
const P = 'fablevault_';

/* ════════════════════════════════════════════
   LOCALSTORAGE
════════════════════════════════════════════ */
function lsGet(k) { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : null } catch (e) { return null } }
function lsSet(k, v) { try { localStorage.setItem(P + k, JSON.stringify(v)); return true } catch (e) { return false } }
function lsDel(k) { try { localStorage.removeItem(P + k) } catch (e) { } }

/* ════════════════════════════════════════════
   INDEXEDDB (book content — can exceed localStorage's ~5-10MB quota)
════════════════════════════════════════════ */
let dbPromise = null;
function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(P + 'db', 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('books')) req.result.createObjectStore('books', { keyPath: 'id' }) };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function idbSetBook(b) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('books', 'readwrite');
      tx.objectStore('books').put(b);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (e) { console.error('Failed to save book', e); return false }
}
async function idbGetBook(id) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const req = db.transaction('books', 'readonly').objectStore('books').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (e) { console.error('Failed to load book', e); return null }
}
async function idbDelBook(id) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('books', 'readwrite');
      tx.objectStore('books').delete(id);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
  } catch (e) { console.error('Failed to delete book', e) }
}


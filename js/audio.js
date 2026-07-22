/* ════════════════════════════════════════════
   TTS / AUDIO (continuous across chapters)
════════════════════════════════════════════ */
function loadVoices() {
  voices = synth.getVoices().filter(v => v.lang.startsWith('en'));
  const sel = document.getElementById('voiceSelect');
  sel.innerHTML = voices.map(v => `<option value="${escHtml(v.name)}">${escHtml(v.name.substring(0, 18))}</option>`).join('');
  if (!selectedVoiceName && voices.length) selectedVoiceName = voices[0].name;
  if (selectedVoiceName) sel.value = selectedVoiceName;
}
loadVoices();
if (synth.onvoiceschanged !== undefined) synth.onvoiceschanged = loadVoices;

function prepareSentences() { prepareSentencesFromIdx(currentChapterIdx) }
function prepareSentencesFromIdx(idx) {
  if (!currentBook) return;
  const ch = currentBook.chapters[idx] || currentBook.chapters[currentChapterIdx];
  const tmp = document.createElement('div'); tmp.innerHTML = ch.content;
  sentences = tmp.textContent.match(/[^.!?]+[.!?]+/g) || [tmp.textContent];
  sentenceIdx = 0;
  document.getElementById('audioBarFill').style.width = '0%';
}
function updateAudioTrack() {
  if (!currentBook) return;
  const ch = currentBook.chapters[currentChapterIdx];
  document.getElementById('audioTrack').textContent = currentBook.title + (ch ? ' — ' + ch.title : '');
}
function togglePlay() { if (!currentBook) return; isPlaying ? pauseAudio() : startAudio() }
function startAudio() { synth.cancel(); if (sentenceIdx >= sentences.length) sentenceIdx = 0; speakFrom(sentenceIdx) }
function speakFrom(idx) {
  if (idx >= sentences.length) {
    // auto-advance to next chapter
    if (currentChapterIdx < currentBook.chapters.length - 1) {
      currentChapterIdx++; currentBook.currentChapter = currentChapterIdx;
      updateProgress(); highlightTOCItem(currentChapterIdx); updateAudioTrack();
      prepareSentencesFromIdx(currentChapterIdx);
      speakFrom(0); return;
    }
    stopAudio(); checkCompletion(); return;
  }
  sentenceIdx = idx;
  utterance = new SpeechSynthesisUtterance(sentences[idx]);
  utterance.rate = playbackSpeed;
  const v = voices.find(v => v.name === selectedVoiceName); if (v) utterance.voice = v;
  utterance.onend = () => {
    sentenceIdx++;
    document.getElementById('audioBarFill').style.width = Math.round((sentenceIdx / sentences.length) * 100) + '%';
    highlightSentence(sentenceIdx - 1);
    speakFrom(sentenceIdx);
  };
  synth.speak(utterance); isPlaying = true;
  document.getElementById('playBtn').textContent = '⏸';
}
function highlightSentence(idx) {
  const cont = readMode === 'paginate' ? document.getElementById('pageFlipContentInner') : document.getElementById('chapterContent');
  cont.querySelectorAll('p').forEach(p => p.classList.remove('highlight-sentence'));
  const ps = cont.querySelectorAll('p'); let count = 0;
  for (const p of ps) { const ps2 = p.textContent.match(/[^.!?]+[.!?]+/g) || []; if (idx < count + ps2.length) { p.classList.add('highlight-sentence'); break; } count += ps2.length; }
}
function pauseAudio() { synth.pause(); isPlaying = false; document.getElementById('playBtn').textContent = '▶' }
function stopAudio() {
  synth.cancel(); isPlaying = false;
  document.getElementById('playBtn').textContent = '▶';
  document.getElementById('audioBarFill').style.width = '0%';
  document.querySelectorAll('p').forEach(p => p.classList.remove('highlight-sentence'));
}
function skipAudio(sec) {
  const skip = Math.max(1, Math.round(sec / 4));
  synth.cancel(); speakFrom(Math.max(0, Math.min(sentences.length - 1, sentenceIdx + skip)));
}
function seekAudio(e) {
  const bar = document.getElementById('audioBar');
  synth.cancel(); speakFrom(Math.floor((e.offsetX / bar.offsetWidth) * sentences.length));
}
function cycleSpeed() {
  const speeds = [0.75, 1, 1.25, 1.5, 2];
  playbackSpeed = speeds[(speeds.indexOf(playbackSpeed) + 1) % speeds.length];
  document.getElementById('speedBtn').textContent = playbackSpeed + '×';
  if (isPlaying) { synth.cancel(); speakFrom(sentenceIdx); }
}
function changeVoice() {
  selectedVoiceName = document.getElementById('voiceSelect').value;
  if (isPlaying) { synth.cancel(); speakFrom(sentenceIdx); }
}

/* ════════════════════════════════════════════
   KEYBOARD SHORTCUTS
════════════════════════════════════════════ */
document.addEventListener('keydown', e => {
  const tag = document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const view = document.querySelector('.view.active');
  if (!view || view.id !== 'view-reader') return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); flipPage(1) }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); flipPage(-1) }
  else if (e.key === ' ') { e.preventDefault(); togglePlay() }
  else if (e.key === '[') { e.preventDefault(); skipAudio(-10) }
  else if (e.key === ']') { e.preventDefault(); skipAudio(10) }
  else if (e.key === 'Escape') {
    document.getElementById('settingsPanel').classList.remove('open');
    document.getElementById('bookmarksPanel').classList.remove('open');
    document.getElementById('searchPanel').classList.remove('open');
  }
});

loadAll();

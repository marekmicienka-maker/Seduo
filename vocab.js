'use strict';

/* ─── Constants ──────────────────────────────────────────────────────────────── */
const STORAGE_KEY = 'seduo_vocab_v1';
const LANG = { en: 'EN', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', other: '?' };

/* ─── State ──────────────────────────────────────────────────────────────────── */
let words      = [];
let quizQueue  = [];
let quizIndex  = 0;
let quizMode   = 'flashcard';
let quizRight  = 0;
let quizWrong  = 0;
let fcFlipped  = false;

/* ─── Storage ────────────────────────────────────────────────────────────────── */
function loadWords() {
  try { words = JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { words = []; }
}

function saveWords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(words));
}

/* ─── Helpers ────────────────────────────────────────────────────────────────── */
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function uid() {
  return Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

function dueWords() {
  return words.filter(w => w.nextReview <= Date.now());
}

function accuracy(w) {
  return w.total ? Math.round((w.correct / w.total) * 100) : null;
}

function reviewLabel(ts) {
  const d = ts - Date.now();
  if (d <= 0) return 'Dnes';
  const h = Math.floor(d / 3_600_000);
  if (h < 24) return h < 2 ? 'za hodinu' : `za ${h}h`;
  const days = Math.floor(d / 86_400_000);
  return days === 1 ? 'zítra' : `za ${days} dní`;
}

/* ─── SM-2 algorithm ─────────────────────────────────────────────────────────── */
function applyReview(w, quality) {
  const u = { ...w, total: (w.total || 0) + 1 };
  if (quality >= 3) {
    u.correct = (u.correct || 0) + 1;
    if (u.repetitions === 0)      u.interval = 1;
    else if (u.repetitions === 1) u.interval = 6;
    else u.interval = Math.round(u.interval * u.easeFactor);
    u.easeFactor = Math.max(1.3,
      u.easeFactor + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
    u.repetitions++;
  } else {
    u.repetitions = 0;
    u.interval    = 1;
  }
  u.nextReview = Date.now() + u.interval * 86_400_000;
  return u;
}

/* ─── Word creation ──────────────────────────────────────────────────────────── */
function createWord(word, translation, sentence, language) {
  return {
    id: uid(),
    word: word.trim(),
    translation: translation.trim(),
    sentence: sentence.trim(),
    language,
    addedAt:     Date.now(),
    nextReview:  Date.now(),
    interval:    1,
    easeFactor:  2.5,
    repetitions: 0,
    correct:     0,
    total:       0,
  };
}

/* ─── Tab navigation ─────────────────────────────────────────────────────────── */
function switchTab(name) {
  document.querySelectorAll('.vocab-panel').forEach(p => p.classList.add('hidden'));
  document.querySelectorAll('.vocab-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('tab-' + name).classList.remove('hidden');
  document.querySelector(`.vocab-tab[data-tab="${name}"]`).classList.add('active');
  if (name === 'words') renderWords();
  if (name === 'study') renderStudyOverview();
  if (name === 'stats') renderStats();
}

/* ─── Words panel ────────────────────────────────────────────────────────────── */
function renderWords(filter) {
  if (filter === undefined) filter = document.getElementById('search-words').value || '';
  const listEl    = document.getElementById('words-list');
  const emptyEl   = document.getElementById('empty-state');
  const toolbarEl = document.getElementById('words-toolbar');
  const countEl   = document.getElementById('words-count');

  if (words.length === 0) {
    emptyEl.classList.remove('hidden');
    listEl.innerHTML = '';
    toolbarEl.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  toolbarEl.classList.remove('hidden');
  countEl.textContent = words.length + ' slovíček';

  const q = filter.toLowerCase();
  let shown = q
    ? words.filter(w =>
        w.word.toLowerCase().includes(q) ||
        w.translation.toLowerCase().includes(q))
    : [...words];

  const now = Date.now();
  shown.sort((a, b) => {
    const ad = a.nextReview <= now, bd = b.nextReview <= now;
    if (ad !== bd) return ad ? -1 : 1;
    return b.addedAt - a.addedAt;
  });

  if (shown.length === 0) {
    listEl.innerHTML = '<p class="no-results">Žádná slovíčka neodpovídají hledání.</p>';
    return;
  }

  listEl.innerHTML = shown.map(w => {
    const due = w.nextReview <= now;
    const acc = accuracy(w);
    const lang = LANG[w.language] || w.language;
    return `
<div class="word-card${due ? ' due' : ''}">
  <div class="word-card-content">
    <div class="word-card-header">
      <span class="lang-badge">${lang}</span>
      ${due ? '<span class="due-badge">K opakování</span>' : ''}
    </div>
    <div class="word-pair">
      <span class="wc-word">${esc(w.word)}</span>
      <span class="wc-sep">→</span>
      <span class="wc-trans">${esc(w.translation)}</span>
    </div>
    ${w.sentence ? `<div class="wc-sentence">"${esc(w.sentence)}"</div>` : ''}
    <div class="word-meta">
      <span>${acc !== null ? `Úspěšnost: ${acc}%` : 'Nové'}</span>
      <span>Opakování: ${reviewLabel(w.nextReview)}</span>
      ${w.total ? `<span>${w.total}× procvičeno</span>` : ''}
    </div>
  </div>
  <button class="btn-delete" data-id="${esc(w.id)}" title="Smazat">✕</button>
</div>`;
  }).join('');
}

function showAddForm() {
  document.getElementById('add-word-form').classList.remove('hidden');
  document.getElementById('btn-add-word').classList.add('hidden');
  document.getElementById('input-word').focus();
}

function hideAddForm() {
  document.getElementById('add-word-form').classList.add('hidden');
  document.getElementById('btn-add-word').classList.remove('hidden');
  ['input-word', 'input-translation', 'input-sentence'].forEach(id => {
    document.getElementById(id).value = '';
  });
}

function doSaveWord() {
  const word  = document.getElementById('input-word').value.trim();
  const trans = document.getElementById('input-translation').value.trim();
  const sent  = document.getElementById('input-sentence').value.trim();
  const lang  = document.getElementById('input-language').value;

  if (!word)  { document.getElementById('input-word').focus(); return; }
  if (!trans) { document.getElementById('input-translation').focus(); return; }

  words.push(createWord(word, trans, sent, lang));
  saveWords();
  hideAddForm();
  renderWords();
  updateStudyBadge();
}

function deleteWord(id) {
  if (!confirm('Opravdu smazat toto slovíčko?')) return;
  words = words.filter(w => w.id !== id);
  saveWords();
  renderWords();
  updateStudyBadge();
}

/* ─── Study overview ─────────────────────────────────────────────────────────── */
function updateStudyBadge() {
  const n   = dueWords().length;
  const btn = document.querySelector('.vocab-tab[data-tab="study"]');
  btn.textContent = n > 0 ? `Učit se (${n})` : 'Učit se';
}

function renderStudyOverview() {
  const due  = dueWords();
  const allN = words.length;
  document.getElementById('due-count').textContent = due.length;
  document.getElementById('all-count').textContent = allN;

  let msg = '';
  if (allN === 0)
    msg = 'Nejprve přidejte slovíčka na záložce „Moje slovíčka".';
  else if (due.length === 0)
    msg = 'Výborně! Dnes máte vše zopakované. Chcete procvičit všechna slovíčka?';
  else
    msg = `Máte ${due.length} slovíček k opakování.`;
  document.getElementById('due-summary').textContent = msg;

  document.getElementById('btn-start-study').disabled = allN === 0;

  // Disable choice mode when not enough words
  const choiceCard = document.querySelector('.mode-card[data-mode="choice"]');
  const tooFew = allN < 4;
  choiceCard.classList.toggle('mode-disabled', tooFew);
  if (tooFew && quizMode === 'choice') {
    quizMode = 'flashcard';
    document.querySelectorAll('.mode-card').forEach(c => c.classList.remove('selected'));
    document.querySelector('.mode-card[data-mode="flashcard"]').classList.add('selected');
  }
}

/* ─── Quiz flow ──────────────────────────────────────────────────────────────── */
function startQuiz() {
  const scope = document.querySelector('input[name="scope"]:checked').value;
  const pool  = scope === 'due' ? dueWords() : [...words];
  if (pool.length === 0) return;

  quizQueue = [...pool].sort(() => Math.random() - 0.5);
  quizIndex = 0;
  quizRight = 0;
  quizWrong = 0;

  document.getElementById('study-overview').classList.add('hidden');
  document.getElementById('quiz-area').classList.remove('hidden');
  document.getElementById('quiz-done').classList.add('hidden');
  showCurrentCard();
}

function showCurrentCard() {
  if (quizIndex >= quizQueue.length) {
    finishQuiz();
    return;
  }
  updateProgress();
  const w = quizQueue[quizIndex];
  document.querySelectorAll('.quiz-mode').forEach(m => m.classList.add('hidden'));
  if (quizMode === 'flashcard') setupFlashcard(w);
  else if (quizMode === 'choice') setupChoice(w);
  else setupTyping(w);
}

function updateProgress() {
  const total = quizQueue.length;
  const pct   = Math.round((quizIndex / total) * 100);
  document.getElementById('quiz-progress-fill').style.width = pct + '%';
  document.getElementById('quiz-counter').textContent = `${quizIndex + 1} / ${total}`;
}

function advance(quality) {
  const w       = quizQueue[quizIndex];
  const updated = applyReview(w, quality);
  const i       = words.findIndex(x => x.id === w.id);
  if (i >= 0) words[i] = updated;
  saveWords();
  updateStudyBadge();
  if (quality >= 3) quizRight++; else quizWrong++;
  quizIndex++;
  showCurrentCard();
}

/* ── Flashcard ───────────────────────────────────────────────────────────────── */
function setupFlashcard(w) {
  fcFlipped = false;
  document.getElementById('mode-flashcard').classList.remove('hidden');
  document.getElementById('fc-lang').textContent        = LANG[w.language] || w.language;
  document.getElementById('fc-word').textContent        = w.word;
  document.getElementById('fc-translation').textContent = w.translation;

  const sentEl = document.getElementById('fc-sentence');
  if (w.sentence) {
    sentEl.textContent = `"${w.sentence}"`;
    sentEl.classList.remove('hidden');
  } else {
    sentEl.classList.add('hidden');
  }

  document.getElementById('fc-front').classList.remove('hidden');
  document.getElementById('fc-back').classList.add('hidden');
  document.getElementById('fc-ratings').classList.add('hidden');
}

function flipCard() {
  if (fcFlipped) return;
  fcFlipped = true;
  document.getElementById('fc-front').classList.add('hidden');
  document.getElementById('fc-back').classList.remove('hidden');
  document.getElementById('fc-ratings').classList.remove('hidden');
}

/* ── Multiple choice ─────────────────────────────────────────────────────────── */
function setupChoice(w) {
  document.getElementById('mode-choice').classList.remove('hidden');
  document.getElementById('ch-lang').textContent = LANG[w.language] || w.language;
  document.getElementById('ch-word').textContent = w.word;

  const sentEl = document.getElementById('ch-sentence');
  if (w.sentence) {
    // highlight the word in the sentence
    const hi = esc(w.sentence).replace(
      new RegExp(esc(w.word), 'gi'),
      m => `<strong>${m}</strong>`
    );
    sentEl.innerHTML = `"${hi}"`;
    sentEl.classList.remove('hidden');
  } else {
    sentEl.classList.add('hidden');
  }

  const distractors = words
    .filter(x => x.id !== w.id)
    .sort(() => Math.random() - 0.5)
    .slice(0, 3)
    .map(x => x.translation);

  const options = [w.translation, ...distractors].sort(() => Math.random() - 0.5);

  document.getElementById('choice-options').innerHTML = options.map(opt => `
    <button class="choice-btn" data-ans="${esc(opt)}">${esc(opt)}</button>
  `).join('');
}

function handleChoiceClick(btn) {
  const w         = quizQueue[quizIndex];
  const isCorrect = btn.dataset.ans === w.translation;

  document.querySelectorAll('.choice-btn').forEach(b => {
    b.disabled = true;
    if (b.dataset.ans === w.translation) b.classList.add('choice-correct');
    else if (b === btn && !isCorrect)    b.classList.add('choice-wrong');
  });

  setTimeout(() => advance(isCorrect ? 5 : 0), 1000);
}

/* ── Typing ──────────────────────────────────────────────────────────────────── */
function setupTyping(w) {
  document.getElementById('mode-typing').classList.remove('hidden');
  document.getElementById('ty-lang').textContent = LANG[w.language] || w.language;
  document.getElementById('ty-word').textContent = w.word;

  const sentEl = document.getElementById('ty-sentence');
  if (w.sentence) {
    sentEl.textContent = `"${w.sentence}"`;
    sentEl.classList.remove('hidden');
  } else {
    sentEl.classList.add('hidden');
  }

  const input = document.getElementById('ty-input');
  input.value    = '';
  input.disabled = false;
  document.getElementById('ty-result').classList.add('hidden');
  document.getElementById('ty-submit').style.display = '';
  setTimeout(() => input.focus(), 50);
}

function checkTyping() {
  const w      = quizQueue[quizIndex];
  const input  = document.getElementById('ty-input');
  const answer = input.value.trim().toLowerCase();

  // Accept any slash/comma-separated alternative
  const correctAlts = w.translation.toLowerCase().split(/[,;/]/).map(s => s.trim());
  const answerAlts  = answer.split(/[,;/]/).map(s => s.trim());
  const isCorrect   = answerAlts.some(a => correctAlts.includes(a));

  input.disabled = true;
  document.getElementById('ty-submit').style.display = 'none';

  const resultEl = document.getElementById('ty-result');
  resultEl.classList.remove('hidden');

  const msgEl = resultEl.querySelector('.ty-msg');
  msgEl.textContent = isCorrect ? '✓ Správně!' : '✗ Špatně';
  msgEl.className   = 'ty-msg ' + (isCorrect ? 'good' : 'bad');

  const corrEl = resultEl.querySelector('.ty-correct');
  corrEl.textContent = isCorrect ? '' : `Správná odpověď: ${w.translation}`;

  resultEl.querySelectorAll('.ty-rate-btn').forEach(btn => {
    btn.onclick = () => advance(parseInt(btn.dataset.quality));
  });
}

/* ── Finish ──────────────────────────────────────────────────────────────────── */
function finishQuiz() {
  document.querySelectorAll('.quiz-mode').forEach(m => m.classList.add('hidden'));
  const doneEl = document.getElementById('quiz-done');
  doneEl.classList.remove('hidden');

  const total = quizRight + quizWrong;
  const pct   = total ? Math.round((quizRight / total) * 100) : 0;
  document.getElementById('done-summary').textContent =
    `Prošel jsi ${total} slovíček — ${pct}% správně.`;
  document.getElementById('done-correct').textContent = quizRight;
  document.getElementById('done-wrong').textContent   = quizWrong;
  document.getElementById('quiz-progress-fill').style.width = '100%';
}

function endQuiz() {
  document.getElementById('quiz-area').classList.add('hidden');
  document.getElementById('study-overview').classList.remove('hidden');
  document.getElementById('quiz-done').classList.add('hidden');
  renderStudyOverview();
}

/* ─── Stats panel ────────────────────────────────────────────────────────────── */
function renderStats() {
  const el = document.getElementById('stats-content');
  if (words.length === 0) {
    el.innerHTML = '<p class="empty-msg">Zatím žádná data. Přidejte slovíčka a začněte se učit!</p>';
    return;
  }

  const now      = Date.now();
  const due      = words.filter(w => w.nextReview <= now).length;
  const learned  = words.filter(w => w.repetitions >= 3).length;
  const totalAns = words.reduce((s, w) => s + (w.total  || 0), 0);
  const totalCor = words.reduce((s, w) => s + (w.correct || 0), 0);
  const overall  = totalAns ? Math.round((totalCor / totalAns) * 100) : 0;

  const hardest = [...words]
    .filter(w => w.total >= 2)
    .sort((a, b) => (a.correct / a.total) - (b.correct / b.total))
    .slice(0, 5);

  const byLang = {};
  words.forEach(w => { byLang[w.language] = (byLang[w.language] || 0) + 1; });

  el.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><div class="stat-big">${words.length}</div><div class="stat-lbl">Celkem slovíček</div></div>
      <div class="stat-card"><div class="stat-big">${learned}</div><div class="stat-lbl">Naučených</div></div>
      <div class="stat-card"><div class="stat-big">${due}</div><div class="stat-lbl">K opakování dnes</div></div>
      <div class="stat-card"><div class="stat-big">${overall}%</div><div class="stat-lbl">Celková úspěšnost</div></div>
    </div>

    ${hardest.length ? `
    <div class="stats-section">
      <h3>Nejtěžší slovíčka</h3>
      ${hardest.map(w => {
        const acc = accuracy(w);
        return `<div class="progress-row">
          <div class="pr-info">
            <span class="lang-badge">${LANG[w.language] || w.language}</span>
            <strong>${esc(w.word)}</strong> → ${esc(w.translation)}
          </div>
          <div class="pr-bar"><div class="pr-fill" style="width:${acc}%;background:#ef4444"></div></div>
          <span class="pr-pct">${acc}%</span>
        </div>`;
      }).join('')}
    </div>` : ''}

    <div class="stats-section">
      <h3>Přehled všech slovíček</h3>
      ${[...words]
        .sort((a, b) => (b.correct / (b.total || 1)) - (a.correct / (a.total || 1)))
        .map(w => {
          const acc = accuracy(w);
          return `<div class="progress-row">
            <div class="pr-info">
              <strong>${esc(w.word)}</strong>
              <span style="color:var(--text-light)"> → ${esc(w.translation)}</span>
            </div>
            <div class="pr-bar">
              <div class="pr-fill" style="width:${acc ?? 0}%"></div>
            </div>
            <span class="pr-pct">${acc !== null ? acc + '%' : '–'}</span>
          </div>`;
        }).join('')}
    </div>

    <div class="stats-section">
      <h3>Podle jazyka</h3>
      <div class="lang-grid">
        ${Object.entries(byLang).map(([lang, n]) => `
          <div class="lang-item">
            <span class="lang-badge">${LANG[lang] || lang}</span>
            ${n} slovíček
          </div>`).join('')}
      </div>
    </div>
  `;
}

/* ─── Event wiring ───────────────────────────────────────────────────────────── */
function init() {
  loadWords();

  // Tabs
  document.querySelectorAll('.vocab-tab').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Words panel
  document.getElementById('btn-add-word').addEventListener('click', showAddForm);
  document.getElementById('btn-add-first').addEventListener('click', showAddForm);
  document.getElementById('btn-cancel-add').addEventListener('click', hideAddForm);
  document.getElementById('btn-save-word').addEventListener('click', doSaveWord);

  ['input-word', 'input-translation', 'input-sentence'].forEach(id => {
    document.getElementById(id).addEventListener('keydown', e => {
      if (e.key === 'Enter') doSaveWord();
    });
  });

  document.getElementById('search-words').addEventListener('input', e => {
    renderWords(e.target.value);
  });

  // Delete via event delegation
  document.getElementById('words-list').addEventListener('click', e => {
    const btn = e.target.closest('.btn-delete');
    if (btn) deleteWord(btn.dataset.id);
  });

  // Mode cards
  document.querySelectorAll('.mode-card').forEach(card => {
    card.addEventListener('click', () => {
      if (card.classList.contains('mode-disabled')) return;
      document.querySelectorAll('.mode-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      quizMode = card.dataset.mode;
    });
  });

  // Start / end quiz
  document.getElementById('btn-start-study').addEventListener('click', startQuiz);
  document.getElementById('btn-end-quiz').addEventListener('click', endQuiz);
  document.getElementById('btn-done').addEventListener('click', endQuiz);

  // Flashcard
  document.getElementById('fc-card').addEventListener('click', flipCard);
  document.getElementById('fc-ratings').addEventListener('click', e => {
    const btn = e.target.closest('[data-quality]');
    if (btn) advance(parseInt(btn.dataset.quality));
  });

  // Choice (event delegation)
  document.getElementById('choice-options').addEventListener('click', e => {
    const btn = e.target.closest('.choice-btn');
    if (btn && !btn.disabled) handleChoiceClick(btn);
  });

  // Typing
  document.getElementById('ty-submit').addEventListener('click', checkTyping);
  document.getElementById('ty-input').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (document.getElementById('ty-result').classList.contains('hidden')) checkTyping();
  });

  // Initial render
  renderWords();
  renderStudyOverview();
  updateStudyBadge();
}

init();

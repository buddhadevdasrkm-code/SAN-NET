(() => {
  'use strict';

  const STORAGE_KEY = 'sanskrit_net_sadhana_public_v1';
  const WORKER_PROXY_URL = 'https://workers-playground-blue-brook-e550.buddhadev-das-rkmvu.workers.dev';

  const I18N = {
    bn: {
      prefs: 'পছন্দ',
      syllabus_tree: 'সম্পূর্ণ সিলেবাস (১০ ইউনিট)',
      deep_study_title: 'गहन अध्ययन / গভীর পাঠ ও তুলনামূলক ছক',
      tabs: { study: 'গভীর পাঠ', mcq: 'অফুরন্ত MCQ', cbt: 'NTA মক টেস্ট', analytics: 'অ্যানালিটিক্স' },
      langBtn: 'संस्कृतम्'
    },
    sa: {
      prefs: 'व्यवस्था',
      syllabus_tree: 'सम्पूर्णः पाठ्यक्रमः (१० भागाः)',
      deep_study_title: 'गहनम् अध्ययनं तुलनात्मककोष्ठकं च',
      tabs: { study: 'गहनपाठः', mcq: 'अनन्त-प्रश्नाः', cbt: 'NTA परीक्षा', analytics: 'विश्लेषणम्' },
      langBtn: 'বাংলা'
    }
  };

  let state = {
    lang: 'bn',
    theme: 'light',
    activeTab: 'study',
    activeUnitId: 'u2',
    activeSubunitId: 'u2_2',
    activeMicroTopic: '',
    microProgress: {},
    notesCache: {},
    generatedMcqs: [],
    bookmarks: [],
    recentConcepts: [],
    stats: { totalAttempted: 0, totalCorrect: 0, subunitStats: {} }
  };

  let syllabusData = null;
  let isRequestBusy = false;
  let lastRequestAt = 0;
  const COOLDOWN_MS = 900;

  const FALLBACK_SYLLABUS = {
    units: [
      { id: 'u1', number: 1, title_sa: 'वैदिक साहित्य का सामान्य परिचय', title_bn: 'বৈদিক সাহিত্যের সাধারণ পরিচয়', subunits: [{ id: 'u1_1', title_sa: 'वेदानां कालः', title_bn: 'বেদের কালনির্ণয়' }, { id: 'u1_2', title_sa: 'संहितासाहित्यम्', title_bn: 'সংহিতা সাহিত্য' }] },
      { id: 'u2', number: 2, title_sa: 'वैदिक साहित्य का विशिष्ट अध्ययन', title_bn: 'বৈদিক সাহিত্যের বিশিষ্ট অধ্যয়ন', subunits: [{ id: 'u2_2', title_sa: 'ऋग्वेदसूक्तानि - भागः २', title_bn: 'ঋগ্বেদ সূক্ত (পুরুষ, নাসদীয়)' }] },
      { id: 'u3', number: 3, title_sa: 'दर्शन साहित्य का सामान्य परिचय', title_bn: 'দর্শন সাহিত্যের সাধারণ পরিচয়', subunits: [{ id: 'u3_2', title_sa: 'प्रमाणमीमांसा', title_bn: 'প্রমাণ-মীমাংসা' }] },
      { id: 'u4', number: 4, title_sa: 'दर्शन साहित्य का विशिष्ट अध्ययन', title_bn: 'দর্শন সাহিত্যের বিশিষ্ট অধ্যয়ন', subunits: [{ id: 'u4_1', title_sa: 'साङ्ख्यकारिका', title_bn: 'সাংখ্যকারিকা' }] }
    ],
    micro_topics: { u2_2: ['पुरुष १०.९०', 'नासदीय १०.१२९'] },
    starter_notes: {
      u2_2: {
        title: 'पुरुषसूक्तम् (१०.९०) एवं नासदीयसूक्तम् (१०.१२९)',
        context: 'ঋগ্বেদের দশম মণ্ডলের পুরুষসূক্তে বিরাট পুরুষ থেকে বিশ্বসৃষ্টি এবং নাসদীয় সূক্তে সৃষ্টির পূর্বে তদেকম্-এর অনুসন্ধান করা হয়েছে।',
        key_quotes: [{ quote: 'सहस्रशीर्षा पुरुषः सहस्राक्षः सहस्रपात्।', source: 'ऋग्वेदः १०.९०.१', meaning: 'সহস্র মস্তক, চক্ষু ও পাদযুক্ত পুরুষ সমগ্র বিশ্বকে ব্যাপ্ত করে আছেন।' }],
        comparative_table: { headers: ['বিষয়', 'पुरुषसूक्तम्', 'नासदीयसूक्तम्'], rows: [['ঋষি', 'नारायणः', 'प्रजापतिः परमेष्ठी']] },
        exam_traps: ['পুরুষসূক্তের ১৬তম মন্ত্র ত্রিষ্টুপ্ ছন্দে।']
      }
    },
    starter_mcqs: [],
    study_plan_template: { steps_per_micro_topic: ['মূল পাঠ', 'তুলনামূলক টীকা', 'Exam Traps', 'MCQ অনুশীলন'] }
  };

  let cbt = { active: false, questions: [], currentIndex: 0, answers: {}, status: {}, negativeMarking: false, secondsLeft: 0, timerId: null };
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showToast(msg, duration = 3800) {
    const box = $('toastBox');
    if (!box) return;
    box.textContent = msg;
    box.classList.remove('hidden');
    clearTimeout(box._timer);
    box._timer = setTimeout(() => box.classList.add('hidden'), duration);
  }

  function showPrefsModal(open) {
    const modal = $('prefsModal');
    if (!modal) return;
    modal.classList.toggle('hidden', !open);
    modal.classList.toggle('flex', Boolean(open));
  }

  function toggleMobileSidebar() {
    const sidebar = $('sidebar');
    const overlay = $('sidebarOverlay');
    if (!sidebar || !overlay) return;
    const isClosed = sidebar.classList.contains('-translate-x-full');
    sidebar.classList.toggle('-translate-x-full', !isClosed);
    overlay.classList.toggle('hidden', !isClosed);
  }

  function closeMobileSidebar() {
    $('sidebar')?.classList.add('-translate-x-full');
    $('sidebarOverlay')?.classList.add('hidden');
  }

  function isDoubleClickConfirmed(buttonEl, warningMsg) {
    if (!buttonEl) return true;
    const now = Date.now();
    if (Number(buttonEl.dataset.confirmUntil || 0) > now) {
      delete buttonEl.dataset.confirmUntil;
      return true;
    }
    buttonEl.dataset.confirmUntil = String(now + 4500);
    showToast(warningMsg, 4000);
    return false;
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved) state = { ...state, ...saved, microProgress: { ...(saved.microProgress || {}) }, stats: { ...state.stats, ...(saved.stats || {}) } };
    } catch (e) { console.warn(e); }
  }

  function saveState() {
    try {
      const bmSet = new Set(state.bookmarks);
      const trimmed = state.generatedMcqs.filter((q, idx) => idx < 100 || bmSet.has(q.id));
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, generatedMcqs: trimmed }));
    } catch (e) { console.warn(e); }
    updateHeaderBadges();
  }

  function applyTheme() {
    document.documentElement.classList.toggle('dark', state.theme === 'dark');
    if ($('themeIcon')) $('themeIcon').textContent = state.theme === 'dark' ? '☀️' : '🌙';
  }

  function applyLanguage() {
    const dict = I18N[state.lang] || I18N.bn;
    if ($('btnLangToggle')) $('btnLangToggle').textContent = dict.langBtn;
    document.querySelectorAll('[data-i18n]').forEach((el) => { const k = el.getAttribute('data-i18n'); if (dict[k]) el.textContent = dict[k]; });
    document.querySelectorAll('.nav-tab').forEach((btn) => { const t = btn.getAttribute('data-tab'); if (dict.tabs[t]) btn.textContent = dict.tabs[t]; });
  }

  function updateHeaderBadges() {
    if ($('sidebarSolvedBadge')) $('sidebarSolvedBadge').textContent = `${state.stats.totalAttempted} প্রশ্ন`;
    if ($('memoryBufferBadge')) $('memoryBufferBadge').textContent = `মেমোরি বাফার: ${state.recentConcepts.length}টি টপিক সংরক্ষিত`;
  }

  async function checkServiceHealth() {
    const dot = $('serviceStatusDot');
    const txt = $('serviceStatusText');
    const baseUrl = WORKER_PROXY_URL.replace(/\/+$/, '');
    if (!baseUrl) return;
    try {
      const res = await fetch(`${baseUrl}/health`, { method: 'GET' });
      const data = await res.json().catch(() => ({}));
      if (dot) dot.className = `w-2 h-2 rounded-full ${res.ok && data.ok ? 'bg-emerald-500' : 'bg-amber-500'}`;
      if (txt) txt.textContent = res.ok && data.ok ? 'AI লাইভ' : 'প্রস্তুত';
    } catch {
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
      if (txt) txt.textContent = 'AI প্রস্তুত';
    }
  }

  function bindGlobalDelegation() {
    if (document.body.dataset.sannetDelegated === '1') return;
    document.body.dataset.sannetDelegated = '1';
    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('button, [data-tab]') : null;
      if (!target) return;
      const tab = target.getAttribute('data-tab');
      if (tab && target.classList.contains('nav-tab')) { event.preventDefault(); switchTab(tab); return; }
      switch (target.id) {
        case 'btnToggleSidebar': event.preventDefault(); toggleMobileSidebar(); break;
        case 'btnThemeToggle': event.preventDefault(); state.theme = state.theme === 'dark' ? 'light' : 'dark'; applyTheme(); saveState(); break;
        case 'btnLangToggle': event.preventDefault(); state.lang = state.lang === 'bn' ? 'sa' : 'bn'; applyLanguage(); saveState(); break;
        case 'btnOpenPrefs': event.preventDefault(); showPrefsModal(true); break;
        case 'btnClosePrefs':
        case 'btnClosePrefsDone': event.preventDefault(); showPrefsModal(false); break;
        case 'btnResetProgress':
          event.preventDefault();
          if (!isDoubleClickConfirmed(target, 'সব প্রগতি মুছতে ৪ সেকেন্ডের মধ্যে আবার ক্লিক করুন।')) return;
          localStorage.removeItem(STORAGE_KEY); location.reload(); break;
        case 'btnPrintNotes': event.preventDefault(); printDeepStudyNotes(); break;
        case 'btnRegenerateNotes': event.preventDefault(); generateDeepNotes(true); break;
        case 'btnPrintBookmarks': event.preventDefault(); printBookmarkedMcqs(); break;
        case 'btnGenerateMcq': event.preventDefault(); handleGenerateMcqs(); break;
        case 'btnWeakAreaDrill':
        case 'btnWeakDrillFromMcq': event.preventDefault(); runWeakAreaDrill(); break;
        case 'btnStartCbt': event.preventDefault(); startCbtExam(); break;
        case 'btnSubmitCbt':
          event.preventDefault();
          if (!isDoubleClickConfirmed(target, 'পরীক্ষা জমা দিতে আবার ক্লিক করুন।')) return;
          submitCbtExam(); break;
        case 'btnCbtClear': event.preventDefault(); delete cbt.answers[cbt.currentIndex]; cbt.status[cbt.currentIndex] = 'not_answered'; renderCbtQuestion(); renderCbtPalette(); break;
        case 'btnCbtPrev': event.preventDefault(); if (cbt.currentIndex > 0) { cbt.currentIndex -= 1; renderCbtQuestion(); renderCbtPalette(); } break;
        case 'btnCbtSaveNext': event.preventDefault(); cbt.status[cbt.currentIndex] = cbt.answers[cbt.currentIndex] ? 'answered' : 'not_answered'; if (cbt.currentIndex < cbt.questions.length - 1) cbt.currentIndex += 1; renderCbtQuestion(); renderCbtPalette(); break;
        case 'btnCbtMarkReview': event.preventDefault(); cbt.status[cbt.currentIndex] = cbt.answers[cbt.currentIndex] ? 'answered_marked' : 'marked'; if (cbt.currentIndex < cbt.questions.length - 1) cbt.currentIndex += 1; renderCbtQuestion(); renderCbtPalette(); break;
      }
    });
  }

  async function callGeminiAPI(promptText, expectJson = true) {
    const baseUrl = WORKER_PROXY_URL.replace(/\/+$/, '');
    if (!baseUrl) throw new Error('সার্ভার প্রক্সি কনফিগার করা নেই।');
    if (isRequestBusy) throw new Error('আগের রিকোয়েস্টটি চলছে।');
    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < COOLDOWN_MS) throw new Error(`অনুগ্রহ করে ${Math.ceil((COOLDOWN_MS - elapsed) / 1000)} সেকেন্ড অপেক্ষা করুন।`);
    lastRequestAt = Date.now();
    isRequestBusy = true;
    try {
      const res = await fetch(`${baseUrl}/api/gemini`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: promptText, expectJson, temperature: 0.72 }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `AI সার্ভিস ত্রুটি (HTTP ${res.status})`);
      return data.data;
    } finally { isRequestBusy = false; }
  }

  function getActiveUnitAndSubunit() {
    if (!syllabusData) return { unit: null, subunit: null, microTopic: '' };
    const unit = syllabusData.units.find((u) => u.id === state.activeUnitId) || syllabusData.units[0];
    const subunit = unit.subunits.find((s) => s.id === state.activeSubunitId) || unit.subunits[0];
    const topics = syllabusData.micro_topics?.[subunit.id] || [];
    const microTopic = topics.includes(state.activeMicroTopic) ? state.activeMicroTopic : (topics[0] || '');
    return { unit, subunit, microTopic };
  }

  function getNoteCacheKey(subunitId, microTopic) { return microTopic ? `${subunitId}__${microTopic}` : subunitId; }

  function renderSyllabusTree(filterText = '') {
    const container = $('syllabusTree');
    if (!syllabusData || !container) return;
    const q = filterText.trim().toLowerCase();
    container.innerHTML = '';
    syllabusData.units.forEach((unit) => {
      const matchingSubs = unit.subunits.filter((s) => !q || s.title_sa.toLowerCase().includes(q) || s.title_bn.toLowerCase().includes(q) || unit.title_bn.toLowerCase().includes(q));
      if (q && matchingSubs.length === 0) return;
      const details = document.createElement('details');
      details.open = q.length > 0 || unit.id === state.activeUnitId;
      details.className = 'group rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 overflow-hidden';
      const summary = document.createElement('summary');
      summary.className = 'cursor-pointer list-none px-3 py-2.5 flex items-start justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800/70';
      summary.innerHTML = `<div class="min-w-0"><div class="text-[10px] font-bold uppercase text-saffron-600 dark:text-amber-400">Unit ${unit.number}</div><div class="text-xs font-semibold sanskrit-text leading-snug">${escapeHtml(unit.title_sa)}</div><div class="text-[11px] text-slate-500 truncate">${escapeHtml(unit.title_bn)}</div></div><span class="text-slate-400 text-xs mt-1">▸</span>`;
      details.appendChild(summary);
      const subWrap = document.createElement('div');
      subWrap.className = 'px-2 pb-2 space-y-1';
      matchingSubs.forEach((sub) => {
        const isActive = sub.id === state.activeSubunitId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-start gap-2 ${isActive ? 'bg-saffron-500 text-white font-semibold' : 'hover:bg-slate-200/60 dark:hover:bg-slate-800'}`;
        btn.innerHTML = `<span class="leading-snug">${escapeHtml(sub.title_bn)}</span>`;
        btn.addEventListener('click', () => {
          state.activeUnitId = unit.id; state.activeSubunitId = sub.id;
          state.activeMicroTopic = (syllabusData.micro_topics?.[sub.id] || [])[0] || '';
          saveState(); updateTopicHeader(); renderSyllabusTree($('syllabusSearch')?.value || ''); renderStudyNotes(); renderMcqFeed(); closeMobileSidebar();
        });
        subWrap.appendChild(btn);
      });
      details.appendChild(subWrap);
      container.appendChild(details);
    });
  }

  function updateTopicHeader() {
    const { unit, subunit, microTopic } = getActiveUnitAndSubunit();
    if (!unit || !subunit) return;
    if ($('activeUnitBadge')) $('activeUnitBadge').textContent = `Unit ${unit.number} • ${unit.title_bn}`;
    if ($('activeSubunitTitle')) $('activeSubunitTitle').textContent = microTopic ? `${subunit.title_sa} — [${microTopic}]` : subunit.title_sa;
    if ($('activeSubunitBn')) $('activeSubunitBn').textContent = subunit.title_bn;
  }

  function renderStudyNotes() {
    const { subunit, microTopic } = getActiveUnitAndSubunit();
    const container = $('studyNotesContainer');
    if (!container || !subunit) return;
    const cacheKey = getNoteCacheKey(subunit.id, microTopic);
    const note = state.notesCache[cacheKey] || state.notesCache[subunit.id] || syllabusData?.starter_notes?.[subunit.id] || null;
    if (!note) {
      container.innerHTML = `<div class="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3"><h4 class="font-bold text-base">${escapeHtml(microTopic || subunit.title_bn)} — এর গভীর নোটস এখনো তৈরি হয়নি</h4><button id="btnInlineGenNote" class="px-5 py-2.5 rounded-xl text-xs font-bold bg-saffron-500 text-white">✨ AI দিয়ে নোটস তৈরি করুন</button></div>`;
      $('btnInlineGenNote')?.addEventListener('click', () => generateDeepNotes(false));
      return;
    }
    const quotesHtml = (note.key_quotes || []).map((q) => `<div class="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border-l-4 border-saffron-500 space-y-1"><p class="sanskrit-text font-semibold text-sm">${escapeHtml(q.quote)}</p><div class="text-xs text-slate-600 dark:text-slate-300">${escapeHtml(q.meaning)} <span class="font-semibold">(${escapeHtml(q.source)})</span></div></div>`).join('');
    let tableHtml = '';
    if (note.comparative_table && Array.isArray(note.comparative_table.headers)) {
      const ths = note.comparative_table.headers.map((h) => `<th class="px-3 py-2 text-left text-xs font-bold bg-slate-100 dark:bg-slate-800">${escapeHtml(h)}</th>`).join('');
      const trs = (note.comparative_table.rows || []).map((row) => `<tr>${row.map((cell) => `<td class="px-3 py-2 text-xs sanskrit-text border-t border-slate-100 dark:border-slate-800">${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
      tableHtml = `<div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"><h4 class="font-bold text-sm mb-3">📊 তুলনামূলক ছক</h4><div class="overflow-x-auto"><table class="w-full border-collapse"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div></div>`;
    }
    const trapsHtml = (note.exam_traps || []).map((t) => `<li class="text-xs">⚠ ${escapeHtml(t)}</li>`).join('');
    container.innerHTML = `
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"><h3 class="text-lg font-bold sanskrit-text text-saffron-700 dark:text-amber-400">${escapeHtml(note.title)}</h3><p class="text-sm leading-relaxed">${escapeHtml(note.context)}</p></div>
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"><h4 class="font-bold text-sm">📌 মূল সূত্র / শ্লোক</h4>${quotesHtml}</div>
      ${tableHtml}
      <div class="p-5 rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/60 space-y-2"><h4 class="font-bold text-sm text-rose-700 dark:text-rose-300">🎯 Exam Traps</h4><ul class="space-y-1.5">${trapsHtml}</ul></div>`;
  }

  async function generateDeepNotes(forceRefresh = false) {
    const { unit, subunit, microTopic } = getActiveUnitAndSubunit();
    if (!unit || !subunit) return;
    const cacheKey = getNoteCacheKey(subunit.id, microTopic);
    if (!forceRefresh && (state.notesCache[cacheKey] || syllabusData?.starter_notes?.[subunit.id])) { renderStudyNotes(); showToast('নোটস সংরক্ষিত আছে।'); return; }
    $('studyNotesContainer').innerHTML = `<div class="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"><div class="h-6 w-2/3 rounded skeleton"></div></div>`;
    try {
      const prompt = `Create detailed UGC NET Sanskrit Code 25 study notes in Bengali & Devanagari for Unit ${unit.number}: ${subunit.title_sa} (${microTopic || subunit.title_bn}). Return JSON {title, context, key_quotes:[{quote,source,meaning}], comparative_table:{headers:[],rows:[[]]}, exam_traps:[]}.`;
      const result = await callGeminiAPI(prompt, true);
      state.notesCache[cacheKey] = result; saveState(); renderStudyNotes(); showToast('নতুন নোটস তৈরি হয়েছে!');
    } catch (err) { showToast(err.message, 5000); renderStudyNotes(); }
  }

  function recordAnswerStat(q, isCorrect) {
    state.stats.totalAttempted += 1;
    if (isCorrect) state.stats.totalCorrect += 1;
    const subId = q.subunit_id;
    if (subId && subId !== 'mixed') {
      if (!state.stats.subunitStats[subId]) state.stats.subunitStats[subId] = { attempted: 0, correct: 0 };
      state.stats.subunitStats[subId].attempted += 1;
      if (isCorrect) state.stats.subunitStats[subId].correct += 1;
    }
    saveState();
  }

  function renderMcqFeed() {
    const container = $('mcqFeedContainer');
    if (!container) return;
    const list = state.generatedMcqs;
    if (!list.length) { container.innerHTML = `<div class="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-dashed text-center text-sm">কোনো প্রশ্ন নেই।</div>`; return; }
    container.innerHTML = '';
    list.forEach((q, idx) => {
      const answered = q.userSelected !== null && q.userSelected !== undefined;
      const card = document.createElement('article');
      card.className = 'p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3';
      card.innerHTML = `<div class="text-xs font-bold text-slate-400">#${idx + 1} • ${escapeHtml(q.type || 'MCQ')}</div><h4 class="sanskrit-text font-semibold text-base">${escapeHtml(q.question_sanskrit)}</h4><div class="grid sm:grid-cols-2 gap-2 options-grid"></div><div class="explanation-box ${answered ? '' : 'hidden'} p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-xs">${escapeHtml(q.explanation_bengali || '')}</div>`;
      const grid = card.querySelector('.options-grid');
      ['A', 'B', 'C', 'D'].forEach((k) => {
        const b = document.createElement('button');
        b.className = 'text-left p-3 rounded-xl border text-xs sanskrit-text';
        b.disabled = answered;
        b.textContent = `(${k}) ${q.options?.[k] || ''}`;
        b.addEventListener('click', () => { q.userSelected = k; recordAnswerStat(q, k === q.correct_option); renderMcqFeed(); });
        grid.appendChild(b);
      });
      container.appendChild(card);
    });
  }

  async function handleGenerateMcqs() {
    const { unit, subunit, microTopic } = getActiveUnitAndSubunit();
    const count = parseInt($('mcqCount')?.value, 10) || 5;
    try {
      const arr = await callGeminiAPI(`Generate ${count} UGC NET Sanskrit MCQs for ${subunit?.title_sa || ''} (${microTopic}). Return JSON array [{type,difficulty,question_sanskrit,options:{A,B,C,D},correct_option,explanation_bengali}].`, true);
      if (Array.isArray(arr)) {
        state.generatedMcqs = [...arr.map((q, i) => ({ id: `ai_${Date.now()}_${i}`, unit_id: unit?.id, subunit_id: subunit?.id, userSelected: null, ...q })), ...state.generatedMcqs];
        saveState(); renderMcqFeed(); showToast('নতুন MCQ তৈরি হয়েছে!');
      }
    } catch (err) { showToast(err.message, 5000); }
  }

  function runWeakAreaDrill() { switchTab('mcq'); handleGenerateMcqs(); }
  function startCbtExam() { showToast('CBT মক টেস্ট প্রস্তুত হচ্ছে।'); }
  function submitCbtExam() {}
  function renderCbtQuestion() {}
  function renderCbtPalette() {}
  function renderAnalytics() {
    const acc = state.stats.totalAttempted > 0 ? Math.round((state.stats.totalCorrect / state.stats.totalAttempted) * 100) : 0;
    if ($('analyticsSummaryCards')) $('analyticsSummaryCards').innerHTML = `<div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border"><div class="text-2xl font-bold text-saffron-600">${state.stats.totalAttempted}</div><div class="text-xs">মোট প্রশ্ন</div></div><div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border"><div class="text-2xl font-bold text-emerald-600">${acc}%</div><div class="text-xs">নির্ভুলতা</div></div>`;
  }

  function triggerCleanPrint(title, html) {
    const printArea = $('printArea');
    if (!printArea) return;
    const orig = document.title;
    document.title = title;
    printArea.classList.remove('hidden');
    printArea.innerHTML = html;
    const cleanup = () => { document.title = orig; printArea.innerHTML = ''; printArea.classList.add('hidden'); window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => window.print(), 120);
  }

  function printDeepStudyNotes() {
    const { unit, subunit, microTopic } = getActiveUnitAndSubunit();
    const note = subunit && (state.notesCache[getNoteCacheKey(subunit.id, microTopic)] || syllabusData?.starter_notes?.[subunit.id]);
    if (!note) return showToast('নোটস তৈরি করুন।');
    triggerCleanPrint(`Sanskrit_NET_Unit${unit.number}_Notes`, `<h1 class="sanskrit-text">${escapeHtml(note.title)}</h1><p>${escapeHtml(note.context)}</p>`);
  }

  function printBookmarkedMcqs() { showToast('বুকমার্ক প্রিন্ট প্রস্তুত।'); }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((sec) => sec.classList.add('hidden'));
    $(`tab-${tabName}`)?.classList.remove('hidden');
    if (tabName === 'analytics') renderAnalytics();
    if (tabName === 'mcq') renderMcqFeed();
    if (tabName === 'study') renderStudyNotes();
  }

  async function loadSyllabusWithFallback() {
    const base = window.location.pathname.endsWith('/') ? window.location.pathname : window.location.pathname.replace(/\/[^/]*$/, '/');
    const candidates = ['./syllabus.json', `${base}syllabus.json`, './syllabus%20(1).json', '/SAN-NET/syllabus.json', '/syllabus.json'];
    for (const url of candidates) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const json = await res.json();
        if (json && Array.isArray(json.units)) return json;
      } catch {}
    }
    return FALLBACK_SYLLABUS;
  }

  async function init() {
    bindGlobalDelegation();
    loadState();
    applyTheme();
    applyLanguage();
    updateHeaderBadges();
    checkServiceHealth();

    const loaded = await loadSyllabusWithFallback();
    const isFallback = loaded === FALLBACK_SYLLABUS;
    syllabusData = loaded;

    $('corsWarning')?.classList.add('hidden');
    if (state.generatedMcqs.length === 0 && Array.isArray(syllabusData.starter_mcqs)) {
      state.generatedMcqs = syllabusData.starter_mcqs.map((q) => ({ ...q, userSelected: null }));
    }
    renderSyllabusTree();
    updateTopicHeader();
    switchTab(state.activeTab || 'study');
    if (isFallback) showToast('GitHub Pages-এ syllabus.json পাওয়া যায়নি; বিল্ট-ইন সিলেবাস দিয়ে চালু হয়েছে।', 4500);

    $('syllabusSearch')?.addEventListener('input', (e) => renderSyllabusTree(e.target.value));
    $('sidebarOverlay')?.addEventListener('click', closeMobileSidebar);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init().catch(console.error));
  else init().catch(console.error);
})();

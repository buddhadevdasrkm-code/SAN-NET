(() => {
  'use strict';

  const STORAGE_KEY = 'sanskrit_net_sadhana_public_v1';

  /**
   * Cloudflare Worker Proxy URL for automatic AI study notes, primary text,
   * MCQs, and CBT mock tests without exposing API keys in the browser.
   */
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

  const DEFAULT_STEPS = [
    'मूल ग्रन्थ/सूक्त/सूत्र/अभिलेख का पाठ एवं शब्दार्थ',
    'तुलनात्मक टिप्पणी व आचार्यों के मतभेद',
    'परीक्षा-उन्मुख भ्रम-निवारण (Exam Traps)',
    'कम से कम ५ NTA-स्तरीय MCQ अभ्यास'
  ];

  let state = {
    lang: 'bn',
    theme: 'light',
    activeTab: 'study',
    activeUnitId: 'u2',
    activeSubunitId: 'u2_2',
    activeMicroTopic: '',
    activeNanoTopic: '',
    microProgress: {},
    notesCache: {},
    sourceTextCache: {},
    generatedMcqs: [],
    bookmarks: [],
    recentConcepts: [],
    stats: {
      totalAttempted: 0,
      totalCorrect: 0,
      subunitStats: {}
    }
  };

  let syllabusData = null;
  let isRequestBusy = false;
  let lastRequestAt = 0;
  const COOLDOWN_MS = 900;

  let cbt = {
    active: false,
    questions: [],
    currentIndex: 0,
    answers: {},
    status: {},
    negativeMarking: false,
    secondsLeft: 0,
    timerId: null
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
      if (saved && typeof saved === 'object') {
        state = {
          ...state,
          ...saved,
          microProgress: { ...(saved.microProgress || {}) },
          notesCache: { ...(saved.notesCache || {}) },
          sourceTextCache: { ...(saved.sourceTextCache || {}) },
          stats: {
            ...state.stats,
            ...(saved.stats || {}),
            subunitStats: { ...((saved.stats && saved.stats.subunitStats) || {}) }
          }
        };
      }
    } catch (e) {
      console.warn('State restore skipped:', e);
    }
  }

  function saveState() {
    try {
      const bmSet = new Set(state.bookmarks || []);
      const trimmedMcqs = (state.generatedMcqs || []).filter((q, idx) => idx < 120 || bmSet.has(q.id));
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, generatedMcqs: trimmedMcqs }));
    } catch (e) {
      console.warn('Storage quota warning:', e);
    }
    updateHeaderBadges();
  }
    if (baseUrl) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(`${baseUrl}/health`, { method: 'GET', signal: controller.signal });
        clearTimeout(timer);
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
          if (txt) txt.textContent = 'AI লাইভ';
          return;
        }
      } catch {
        // Fallback below
      }
    }
    if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    if (txt) txt.textContent = 'AI প্রস্তুত';
  }

  function applyLanguage() {
    const dict = I18N[state.lang] || I18N.bn;
    if ($('btnLangToggle')) $('btnLangToggle').textContent = dict.langBtn;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) el.textContent = dict[key];
    });
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const tab = btn.getAttribute('data-tab');
      if (dict.tabs[tab]) btn.textContent = dict.tabs[tab];
    });
  }

  function updateHeaderBadges() {
    if ($('sidebarSolvedBadge')) $('sidebarSolvedBadge').textContent = `${state.stats.totalAttempted || 0} প্রশ্ন`;
    if ($('memoryBufferBadge')) {
      $('memoryBufferBadge').textContent = `মেমোরি বাফার: ${(state.recentConcepts || []).length}টি টপিক সংরক্ষিত`;
    }
  }

  async function checkServiceHealth() {
    const dot = $('serviceStatusDot');
    const txt = $('serviceStatusText');
    const baseUrl = WORKER_PROXY_URL.replace(/\/+$/, '');
    if (!baseUrl) {
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-amber-500';
      if (txt) txt.textContent = 'অফলাইন মোড';
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${baseUrl}/health`, { method: 'GET', signal: controller.signal });
      clearTimeout(timer);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
        if (txt) txt.textContent = 'AI লাইভ';
      } else {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-amber-500';
        if (txt) txt.textContent = 'প্রস্তুত';
      }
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
      if (tab && target.classList.contains('nav-tab')) {
        event.preventDefault();
        switchTab(tab);
        return;
      }

      switch (target.id) {
        case 'btnToggleSidebar':
          event.preventDefault();
          toggleMobileSidebar();
          break;
        case 'btnThemeToggle':
          event.preventDefault();
          state.theme = state.theme === 'dark' ? 'light' : 'dark';
          applyTheme();
          saveState();
          break;
        case 'btnLangToggle':
          event.preventDefault();
          state.lang = state.lang === 'bn' ? 'sa' : 'bn';
          applyLanguage();
          saveState();
          break;
        case 'btnOpenPrefs':
          event.preventDefault();
          showPrefsModal(true);
          break;
        case 'btnClosePrefs':
        case 'btnClosePrefsDone':
          event.preventDefault();
          showPrefsModal(false);
          break;
        case 'btnResetProgress':
          event.preventDefault();
          if (!isDoubleClickConfirmed(target, 'সব প্রগতি মুছতে ৪ সেকেন্ডের মধ্যে আবার ক্লিক করুন।')) return;
          localStorage.removeItem(STORAGE_KEY);
          location.reload();
          break;
        case 'btnPrintNotes':
          event.preventDefault();
          printDeepStudyNotes();
          break;
        case 'btnRegenerateNotes':
          event.preventDefault();
          generateDeepNotes(true);
          break;
        case 'btnPrintBookmarks':
          event.preventDefault();
          printBookmarkedMcqs();
          break;
        case 'btnGenerateMcq':
          event.preventDefault();
          handleGenerateMcqs();
          break;
        case 'btnWeakAreaDrill':
        case 'btnWeakDrillFromMcq':
          event.preventDefault();
          runWeakAreaDrill();
          break;
        case 'btnStartCbt':
          event.preventDefault();
          startCbtExam();
          break;
        case 'btnSubmitCbt':
          event.preventDefault();
          if (!isDoubleClickConfirmed(target, 'পরীক্ষা জমা দিতে আবার ক্লিক করুন।')) return;
          submitCbtExam();
          break;
        case 'btnCbtClear':
          event.preventDefault();
          delete cbt.answers[cbt.currentIndex];
          cbt.status[cbt.currentIndex] = 'not_answered';
          renderCbtQuestion();
          renderCbtPalette();
          break;
        case 'btnCbtPrev':
          event.preventDefault();
          if (cbt.currentIndex > 0) {
            cbt.currentIndex -= 1;
            renderCbtQuestion();
            renderCbtPalette();
          }
          break;
        case 'btnCbtSaveNext':
          event.preventDefault();
          cbt.status[cbt.currentIndex] = cbt.answers[cbt.currentIndex] ? 'answered' : 'not_answered';
          if (cbt.currentIndex < cbt.questions.length - 1) cbt.currentIndex += 1;
          renderCbtQuestion();
          renderCbtPalette();
          break;
        case 'btnCbtMarkReview':
          event.preventDefault();
          cbt.status[cbt.currentIndex] = cbt.answers[cbt.currentIndex] ? 'answered_marked' : 'marked';
          if (cbt.currentIndex < cbt.questions.length - 1) cbt.currentIndex += 1;
          renderCbtQuestion();
          renderCbtPalette();
          break;
        default:
          break;
      }
    });
  }

  // ==================== GEMINI PROXY ====================
  async function callGeminiAPI(promptText, expectJson = true) {
    const baseUrl = WORKER_PROXY_URL.replace(/\/+$/, '');
    if (!baseUrl) {
      throw new Error('সার্ভার প্রক্সি কনফিগার করা নেই। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।');
    }
    if (isRequestBusy) {
      throw new Error('আগের রিকোয়েস্টটি চলছে। অনুগ্রহ করে কয়েক সেকেন্ড অপেক্ষা করুন।');
    }
    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < COOLDOWN_MS) {
      throw new Error(`অনুগ্রহ করে ${Math.ceil((COOLDOWN_MS - elapsed) / 1000)} সেকেন্ড অপেক্ষা করুন।`);
    }

    lastRequestAt = Date.now();
    isRequestBusy = true;

    try {
      const res = await fetch(`${baseUrl}/api/gemini`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptText,
          expectJson,
          temperature: 0.72
        })
      });

      const rawBody = await res.text();
      let data = {};
      try {
        data = JSON.parse(rawBody);
      } catch {
        throw new Error(`সার্ভার থেকে অপ্রত্যাশিত উত্তর এসেছে (HTTP ${res.status})।`);
      }

      if (!res.ok || !data.ok) {
        if (res.status === 429) {
          throw new Error(data.error || 'এই মুহূর্তে সার্ভারে চাপ বেশি। কিছুক্ষণ পর আবার চেষ্টা করুন।');
        }
        throw new Error(data.error || `AI সার্ভিস ত্রুটি (HTTP ${res.status})।`);
      }
      return data.data;
    } finally {
      isRequestBusy = false;
    }
  }

  // ==================== HIERARCHICAL TOPIC HELPERS ====================
  function getNanoTopicsFor(subunitId, microTopic) {
    const customMap = syllabusData?.nano_topics?.[subunitId];
    if (customMap && microTopic && Array.isArray(customMap[microTopic]) && customMap[microTopic].length) {
      return customMap[microTopic];
    }
    const baseLabel = microTopic || subunitId;
    return [
      `${baseLabel} — মূল পরিচিতি ও পটভূমি`,
      `${baseLabel} — মূল পাঠ, সূত্র ও শব্দার্থ`,
      `${baseLabel} — আচার্যমত ও তুলনা`,
      `${baseLabel} — পরীক্ষাভিত্তিক বিশ্লেষণ`
    ];
  }

  function getActiveUnitAndSubunit() {
    if (!syllabusData || !Array.isArray(syllabusData.units) || syllabusData.units.length === 0) {
      return { unit: null, subunit: null, microTopic: '', nanoTopic: '' };
    }
    const unit = syllabusData.units.find((u) => u.id === state.activeUnitId) || syllabusData.units[0];
    const subunits = Array.isArray(unit.subunits) ? unit.subunits : [];
    const subunit = subunits.find((s) => s.id === state.activeSubunitId) || subunits[0] || null;
    if (!subunit) return { unit, subunit: null, microTopic: '', nanoTopic: '' };
    const topics = syllabusData.micro_topics?.[subunit.id] || [];
    const microTopic = topics.includes(state.activeMicroTopic) ? state.activeMicroTopic : (topics[0] || '');
    const nanoTopics = getNanoTopicsFor(subunit.id, microTopic);
    const nanoTopic = nanoTopics.includes(state.activeNanoTopic) ? state.activeNanoTopic : (nanoTopics[0] || '');
    return { unit, subunit, microTopic, nanoTopic };
  }

  function getActiveStudyTopicLabel(subunit, microTopic, nanoTopic) {
    if (nanoTopic) return nanoTopic;
    if (microTopic) return microTopic;
    return subunit?.title_sa || '';
  }

  function getNoteCacheKey(subunitId, microTopic = '', nanoTopic = '') {
    const parts = [subunitId];
    if (microTopic) parts.push(microTopic);
    if (nanoTopic) parts.push(nanoTopic);
    return parts.join('__');
  }

  function getSourceCacheKey(subunitId, microTopic = '', nanoTopic = '') {
    const parts = ['src', subunitId];
    if (microTopic) parts.push(microTopic);
    if (nanoTopic) parts.push(nanoTopic);
    return parts.join('__');
  }

  // ==================== SYLLABUS TREE ====================
  function renderSyllabusTree(filterText = '') {
    const container = $('syllabusTree');
    if (!container || !syllabusData) return;
    const q = filterText.trim().toLowerCase();
    container.innerHTML = '';

    syllabusData.units.forEach((unit) => {
      const matchingSubs = (unit.subunits || []).filter((s) => {
        if (!q) return true;
        const microMatch = (syllabusData.micro_topics?.[s.id] || []).some((m) => m.toLowerCase().includes(q));
        return (
          s.title_sa.toLowerCase().includes(q) ||
          s.title_bn.toLowerCase().includes(q) ||
          unit.title_sa.toLowerCase().includes(q) ||
          unit.title_bn.toLowerCase().includes(q) ||
          microMatch
        );
      });
      if (q && matchingSubs.length === 0) return;

      const details = document.createElement('details');
      details.open = q.length > 0 || unit.id === state.activeUnitId;
      details.className = 'group rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 overflow-hidden';

      const summary = document.createElement('summary');
      summary.className = 'cursor-pointer list-none px-3 py-2.5 flex items-start justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition';
      summary.innerHTML = `
        <div class="min-w-0">
          <div class="text-[10px] font-bold uppercase text-saffron-600 dark:text-amber-400">Unit ${unit.number}</div>
          <div class="text-xs font-semibold sanskrit-text leading-snug text-slate-800 dark:text-slate-100">${escapeHtml(unit.title_sa)}</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeHtml(unit.title_bn)}</div>
        </div>
        <span class="text-slate-400 text-xs mt-1 transition-transform group-open:rotate-90">▸</span>
      `;
      details.appendChild(summary);

      const subWrap = document.createElement('div');
      subWrap.className = 'px-2 pb-2 space-y-1';

      matchingSubs.forEach((sub) => {
        const isActive = sub.id === state.activeSubunitId;
        const st = state.stats.subunitStats?.[sub.id];
        let dotColor = 'bg-slate-300 dark:bg-slate-700';
        if (st && st.attempted > 0) {
          const pct = (st.correct / st.attempted) * 100;
          dotColor = pct >= 70 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-rose-500';
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-start gap-2 transition ${
          isActive
            ? 'bg-saffron-500 text-white font-semibold shadow-sm'
            : 'hover:bg-slate-200/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
        }`;
        btn.innerHTML = `<span class="w-2 h-2 rounded-full mt-1.5 shrink-0 ${isActive ? 'bg-white' : dotColor}"></span><span class="leading-snug">${escapeHtml(sub.title_bn)}</span>`;
        btn.addEventListener('click', () => {
          state.activeUnitId = unit.id;
          state.activeSubunitId = sub.id;
          const topics = syllabusData.micro_topics?.[sub.id] || [];
          state.activeMicroTopic = topics[0] || '';
          const nanos = getNanoTopicsFor(sub.id, state.activeMicroTopic);
          state.activeNanoTopic = nanos[0] || '';
          saveState();
          updateTopicHeader();
          renderSyllabusTree($('syllabusSearch')?.value || '');
          renderStudyNotes();
          renderMcqFeed();
          closeMobileSidebar();
        });
        subWrap.appendChild(btn);
      });

      details.appendChild(subWrap);
      container.appendChild(details);
    });
  }

  function updateTopicHeader() {
    const { unit, subunit, microTopic, nanoTopic } = getActiveUnitAndSubunit();
    if (!unit || !subunit) return;
    if ($('activeUnitBadge')) $('activeUnitBadge').textContent = `Unit ${unit.number} • ${unit.title_bn}`;
    if ($('activeSubunitTitle')) {
      const trail = [subunit.title_sa, microTopic, nanoTopic].filter(Boolean).join(' — ');
      $('activeSubunitTitle').textContent = trail;
    }
    if ($('activeSubunitBn')) $('activeSubunitBn').textContent = subunit.title_bn;
  }

  // ==================== PRIMARY TEXT (মূল পাঠ্যবই) MODAL ====================
  function ensureSourceModal() {
    let modal = $('sourceTextModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'sourceTextModal';
    modal.className = 'fixed inset-0 z-50 hidden items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-5';
    modal.innerHTML = `
      <div class="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="text-[11px] font-bold uppercase text-saffron-600 dark:text-amber-400">📖 মূল পাঠ্যবই (Primary Sanskrit Text)</div>
            <h3 id="sourceModalTitle" class="font-bold text-sm sm:text-base sanskrit-text truncate"></h3>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button id="btnRegenSourceText" type="button" class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">🔄 নতুন করে আনুন</button>
            <button id="btnCloseSourceModal" type="button" class="px-2.5 py-1.5 rounded-lg text-sm font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">✕</button>
          </div>
        </div>
        <div id="sourceModalBody" class="p-5 overflow-y-auto custom-scroll space-y-4 text-sm"></div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeSourceTextModal();
    });
    $('btnCloseSourceModal')?.addEventListener('click', closeSourceTextModal);
    $('btnRegenSourceText')?.addEventListener('click', () => {
      const currentMicro = modal.dataset.currentMicro || '';
      const currentNano = modal.dataset.currentNano || '';
      openSourceTextModal(currentMicro, true, currentNano);
    });
    return modal;
  }

  function closeSourceTextModal() {
    const modal = $('sourceTextModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function renderSourceTextContent(data, topicLabel) {
    const body = $('sourceModalBody');
    if (!body) return;
    const passages = Array.isArray(data?.passages) ? data.passages : [];
    const passagesHtml = passages.map((p, idx) => `
      <div class="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-900/60 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="font-bold text-saffron-700 dark:text-amber-300">অংশ #${idx + 1}</span>
          <span class="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 font-semibold">${escapeHtml(p?.reference || topicLabel)}</span>
        </div>
        <p class="sanskrit-text text-base font-semibold text-slate-900 dark:text-amber-100 whitespace-pre-line">${escapeHtml(p?.sanskrit_text || '')}</p>
        ${p?.padaccheda ? `<p class="text-xs text-slate-600 dark:text-slate-300"><strong class="text-slate-800 dark:text-slate-100">পদচ্ছেদ:</strong> <span class="sanskrit-text">${escapeHtml(p.padaccheda)}</span></p>` : ''}
        ${p?.meaning_bn ? `<p class="text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-200"><strong class="text-emerald-700 dark:text-emerald-300">বঙ্গানুবাদ:</strong> ${escapeHtml(p.meaning_bn)}</p>` : ''}
      </div>`).join('');

    body.innerHTML = `
      <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
        <strong>গ্রন্থ/সূত্র:</strong> ${escapeHtml(data?.source_book || topicLabel)}
        ${data?.overview_bn ? `<p class="mt-1.5 leading-relaxed">${escapeHtml(data.overview_bn)}</p>` : ''}
      </div>
      <div class="space-y-3">${passagesHtml || '<p class="text-xs text-slate-500">মূল পাঠ্য পাওয়া যায়নি।</p>'}</div>`;
  }

  async function openSourceTextModal(microTopic = '', forceRefresh = false, nanoTopic = '') {
    const active = getActiveUnitAndSubunit();
    const { unit, subunit } = active;
    if (!unit || !subunit) return;
    const resolvedMicro = microTopic || active.microTopic;
    const resolvedNano = nanoTopic || active.nanoTopic;
    const topicLabel = getActiveStudyTopicLabel(subunit, resolvedMicro, resolvedNano);
    const modal = ensureSourceModal();
    modal.dataset.currentMicro = resolvedMicro;
    modal.dataset.currentNano = resolvedNano;
    if ($('sourceModalTitle')) $('sourceModalTitle').textContent = topicLabel;
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    const cacheKey = getSourceCacheKey(subunit.id, resolvedMicro, resolvedNano);
    if (!forceRefresh && state.sourceTextCache[cacheKey]) {
      renderSourceTextContent(state.sourceTextCache[cacheKey], topicLabel);
      return;
    }

    if ($('sourceModalBody')) {
      $('sourceModalBody').innerHTML = `
        <div class="space-y-3">
          <div class="h-5 w-1/2 rounded skeleton"></div>
          <div class="h-28 w-full rounded-xl skeleton"></div>
          <div class="h-28 w-full rounded-xl skeleton"></div>
        </div>`;
    }

    const prompt = `
You are an authentic Sanskrit scholar for NTA UGC NET-JRF (Code 25).
Provide the primary Sanskrit source text (मूल पाठ्य) for:
Unit ${unit.number}: ${unit.title_sa}
Sub-unit: ${subunit.title_sa} (${subunit.title_bn})
Micro-topic: ${resolvedMicro || subunit.title_sa}
Sub-division (উপবিভাগের উপবিভাগ): ${resolvedNano || topicLabel}

Return ONLY a valid JSON object:
{
  "source_book": "Exact name of primary text / Samhita / Sutra / Karika / Inscription",
  "overview_bn": "Short 2-3 line context in Bengali",
  "passages": [
    {
      "reference": "Chapter/Verse/Sutra number",
      "sanskrit_text": "Authentic Devanagari Sanskrit text",
      "padaccheda": "Word split in Devanagari",
      "meaning_bn": "Accurate Bengali translation"
    }
  ]
}`;

    try {
      const data = await callGeminiAPI(prompt, true);
      state.sourceTextCache[cacheKey] = data;
      saveState();
      renderSourceTextContent(data, topicLabel);
    } catch (err) {
      if ($('sourceModalBody')) {
        $('sourceModalBody').innerHTML = `<div class="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">${escapeHtml(err.message)}</div>`;
      }
    }
  }

  // ==================== DEEP STUDY ====================
  function renderStudySkeleton() {
    if (!$('studyNotesContainer')) return;
    $('studyNotesContainer').innerHTML = `
      <div class="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div class="h-6 w-2/3 rounded skeleton"></div>
        <div class="h-4 w-full rounded skeleton"></div>
        <div class="h-28 w-full rounded-xl skeleton"></div>
      </div>`;
  }

  function bindMicroStudyEvents(container, progressKey) {
    container.querySelectorAll('.micro-topic-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMicro = btn.getAttribute('data-micro') || '';
        state.activeMicroTopic = nextMicro;
        const { subunit } = getActiveUnitAndSubunit();
        const nanos = subunit ? getNanoTopicsFor(subunit.id, nextMicro) : [];
        state.activeNanoTopic = nanos[0] || '';
        saveState();
        updateTopicHeader();
        renderStudyNotes();
        renderMcqFeed();
      });
    });

    container.querySelectorAll('.nano-topic-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeNanoTopic = btn.getAttribute('data-nano') || '';
        saveState();
        updateTopicHeader();
        renderStudyNotes();
        renderMcqFeed();
      });
    });

    container.querySelectorAll('.micro-step-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const stepIdx = parseInt(chk.getAttribute('data-step-idx'), 10);
        const current = new Set(state.microProgress[progressKey] || []);
        if (chk.checked) current.add(stepIdx);
        else current.delete(stepIdx);
        state.microProgress[progressKey] = Array.from(current);
        saveState();
        renderStudyNotes();
      });
    });

    container.querySelectorAll('.btn-open-source-text').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetMicro = btn.getAttribute('data-micro') || '';
        const targetNano = btn.getAttribute('data-nano') || '';
        if (targetMicro) state.activeMicroTopic = targetMicro;
        if (targetNano) state.activeNanoTopic = targetNano;
        saveState();
        updateTopicHeader();
        const active = getActiveUnitAndSubunit();
        openSourceTextModal(targetMicro || active.microTopic, false, targetNano || active.nanoTopic);
      });
    });
  }

  function renderStudyNotes() {
    const { subunit, microTopic, nanoTopic } = getActiveUnitAndSubunit();
    const container = $('studyNotesContainer');
    if (!subunit || !container) return;

    const cacheKey = getNoteCacheKey(subunit.id, microTopic, nanoTopic);
    const note =
      state.notesCache[cacheKey] ||
      state.notesCache[getNoteCacheKey(subunit.id, microTopic)] ||
      state.notesCache[subunit.id] ||
      (!microTopic && !nanoTopic ? syllabusData?.starter_notes?.[subunit.id] : null);

    const topics = syllabusData?.micro_topics?.[subunit.id] || [];
    const nanoTopics = getNanoTopicsFor(subunit.id, microTopic);
    const steps = syllabusData?.study_plan_template?.steps_per_micro_topic || DEFAULT_STEPS;

    const sourceBtnHtml = `<button type="button" data-micro="${escapeHtml(microTopic)}" data-nano="${escapeHtml(nanoTopic)}" class="btn-open-source-text px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition">📖 মূল পাঠ্যবই পড়ুন</button>`;

    const microBarHtml = topics.length ? `
      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold text-slate-700 dark:text-slate-200">🧩 উপবিষয়সমূহ (আলাদা অধ্যয়ন):</span>
          <div class="flex items-center gap-2">
            ${sourceBtnHtml}
            <span class="text-[11px] text-slate-500">${topics.length}টি সূক্ষ্ম বিষয়</span>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${topics.map((t) => {
            const active = t === microTopic;
            return `<button type="button" data-micro="${escapeHtml(t)}" class="micro-topic-btn px-3 py-1.5 rounded-xl text-xs sanskrit-text border transition ${
              active
                ? 'bg-saffron-500 text-white border-saffron-500 font-semibold shadow-sm'
                : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-saffron-500'
            }">${escapeHtml(t)}</button>`;
          }).join('')}
        </div>
      </div>` : `
      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-bold text-slate-700 dark:text-slate-200">📚 ${escapeHtml(subunit.title_bn)}</span>
        ${sourceBtnHtml}
      </div>`;

    const nanoBarHtml = nanoTopics.length ? `
      <div class="p-4 rounded-2xl bg-amber-50/40 dark:bg-slate-900/90 border border-amber-200/80 dark:border-slate-800 shadow-sm space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold text-amber-900 dark:text-amber-300">🔬 উপবিভাগের উপবিভাগ (সম্পূর্ণ অংশের বিভাজন):</span>
          <span class="text-[11px] text-slate-500">${nanoTopics.length}টি ধাপ-উপবিষয়</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${nanoTopics.map((nt) => {
            const active = nt === nanoTopic;
            return `<button type="button" data-nano="${escapeHtml(nt)}" class="nano-topic-btn px-2.5 py-1 rounded-lg text-[11px] sanskrit-text border transition ${
              active
                ? 'bg-indigo-600 text-white border-indigo-600 font-semibold shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-500'
            }">${escapeHtml(nt)}</button>`;
          }).join('')}
        </div>
      </div>` : '';

    const doneSteps = state.microProgress[cacheKey] || [];
    const checklistHtml = steps.length ? `
      <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2">
        <h4 class="text-xs font-bold text-slate-700 dark:text-slate-200">✅ এই উপবিষয়ের অধ্যয়ন ধাপ (${doneSteps.length}/${steps.length})</h4>
        <div class="grid sm:grid-cols-2 gap-2">
          ${steps.map((step, idx) => {
            const checked = doneSteps.includes(idx);
            return `<label class="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs cursor-pointer">
              <input type="checkbox" data-step-idx="${idx}" class="micro-step-chk rounded accent-emerald-600" ${checked ? 'checked' : ''} />
              <span class="${checked ? 'line-through text-slate-400' : ''}">${escapeHtml(step)}</span>
            </label>`;
          }).join('')}
        </div>
      </div>` : '';

    const headingLabel = getActiveStudyTopicLabel(subunit, microTopic, nanoTopic);

    if (!note) {
      container.innerHTML = `
        ${microBarHtml}
        ${nanoBarHtml}
        ${checklistHtml}
        <div class="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
          <div class="text-3xl">📜</div>
          <h4 class="font-bold text-base">${escapeHtml(headingLabel)} — এর গভীর নোটস এখনো তৈরি হয়নি</h4>
          <div class="flex flex-wrap items-center justify-center gap-2">
            <button id="btnInlineGenNote" type="button" class="px-5 py-2.5 rounded-xl text-xs font-bold bg-saffron-500 hover:bg-saffron-600 text-white shadow">✨ AI দিয়ে এই উপবিষয়ের নোটস তৈরি করুন</button>
            <button type="button" data-micro="${escapeHtml(microTopic)}" data-nano="${escapeHtml(nanoTopic)}" class="btn-open-source-text px-5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow">📖 মূল পাঠ্যবই পড়ুন</button>
          </div>
        </div>`;
      bindMicroStudyEvents(container, cacheKey);
      $('btnInlineGenNote')?.addEventListener('click', () => generateDeepNotes(false));
      return;
    }

    const quotesHtml = (note.key_quotes || []).map((q) => `
      <div class="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border-l-4 border-saffron-500 space-y-1">
        <p class="sanskrit-text font-semibold text-sm text-slate-900 dark:text-amber-100">${escapeHtml(q.quote)}</p>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="text-slate-600 dark:text-slate-300">${escapeHtml(q.meaning)}</span>
          <span class="px-2 py-0.5 rounded bg-white dark:bg-slate-800 text-[11px] font-semibold text-saffron-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">${escapeHtml(q.source)}</span>
        </div>
      </div>`).join('');

    let tableHtml = '';
    if (note.comparative_table && Array.isArray(note.comparative_table.headers)) {
      const ths = note.comparative_table.headers.map((h) => `<th class="px-3 py-2 text-left text-xs font-bold bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">${escapeHtml(h)}</th>`).join('');
      const trs = (note.comparative_table.rows || []).map((row) =>
        `<tr class="border-b border-slate-100 dark:border-slate-800">${row.map((cell) => `<td class="px-3 py-2 text-xs sanskrit-text">${escapeHtml(cell)}</td>`).join('')}</tr>`
      ).join('');
      tableHtml = `
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h4 class="font-bold text-sm">📊 তুলনামূলক ছক (Comparative Matrix)</h4>
          <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table class="w-full border-collapse"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>
          </div>
        </div>`;
    }

    const trapsHtml = (note.exam_traps || []).map((t) =>
      `<li class="flex items-start gap-2 text-xs leading-relaxed"><span class="text-rose-500 font-bold mt-0.5">⚠</span><span>${escapeHtml(t)}</span></li>`
    ).join('');

    container.innerHTML = `
      ${microBarHtml}
      ${nanoBarHtml}
      ${checklistHtml}
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <h3 class="text-lg font-bold sanskrit-text text-saffron-700 dark:text-amber-400">${escapeHtml(note.title || headingLabel)}</h3>
        <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-200">${escapeHtml(note.context || '')}</p>
      </div>
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <h4 class="font-bold text-sm">📌 গুরুত্বপূর্ণ মূল সূত্র / শ্লোক / মন্ত্র ও উৎস</h4>
        <div class="space-y-2.5">${quotesHtml}</div>
      </div>
      ${tableHtml}
      <div class="p-5 rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/60 space-y-2.5">
        <h4 class="font-bold text-sm text-rose-700 dark:text-rose-300">🎯 NTA NET-JRF High-Yield Exam Traps</h4>
        <ul class="space-y-2">${trapsHtml}</ul>
      </div>`;
    bindMicroStudyEvents(container, cacheKey);
  }

  async function generateDeepNotes(forceRefresh = false) {
    const { unit, subunit, microTopic, nanoTopic } = getActiveUnitAndSubunit();
    if (!unit || !subunit) return;
    const cacheKey = getNoteCacheKey(subunit.id, microTopic, nanoTopic);
    if (!forceRefresh && (state.notesCache[cacheKey] || (!microTopic && !nanoTopic && syllabusData?.starter_notes?.[subunit.id]))) {
      renderStudyNotes();
      showToast('এই উপবিষয়ের নোটস আগে থেকেই সংরক্ষিত আছে।');
      return;
    }

    renderStudySkeleton();
    const prompt = `
You are an acclaimed Professor of Sanskrit and Chief Examiner for NTA UGC NET-JRF & WB SET (Code 25).
Create deeply researched study notes strictly isolated to this sub-division:
Unit ${unit.number}: ${unit.title_sa}
Sub-unit: ${subunit.title_sa} (${subunit.title_bn})
Target Micro-topic: ${microTopic || subunit.title_sa}
Sub-division (উপবিভাগের উপবিভাগ): ${nanoTopic || microTopic || subunit.title_sa}

Return ONLY a valid JSON object:
{
  "title": "Concise Sanskrit + Bengali title",
  "context": "Rich academic summary in Bengali (120-180 words).",
  "key_quotes": [{ "quote": "...", "source": "...", "meaning": "..." }],
  "comparative_table": { "headers": ["...", "...", "...", "..."], "rows": [["...", "...", "...", "..."]] },
  "exam_traps": ["..."]
}`;

    try {
      const result = await callGeminiAPI(prompt, true);
      state.notesCache[cacheKey] = result;
      saveState();
      renderStudyNotes();
      showToast('উপবিভাগের উপবিভাগের গভীর পাঠ সফলভাবে তৈরি হয়েছে!');
    } catch (err) {
      showToast(err.message, 5500);
      renderStudyNotes();
    }
  }

  // ==================== MCQ ENGINE ====================
  function normalizeMcqItem(item, fallbackMeta) {
    const rawOpts = item?.options && typeof item.options === 'object' ? item.options : {};
    const options = {
      A: String(rawOpts.A ?? rawOpts.a ?? '').trim(),
      B: String(rawOpts.B ?? rawOpts.b ?? '').trim(),
      C: String(rawOpts.C ?? rawOpts.c ?? '').trim(),
      D: String(rawOpts.D ?? rawOpts.d ?? '').trim()
    };
    const hasAllOptions = ['A', 'B', 'C', 'D'].every((k) => options[k].length > 0);
    if (!hasAllOptions) return null;

    let question = String(item?.question_sanskrit || item?.question || '').trim();
    const statements = Array.isArray(item?.list_or_statements)
      ? item.list_or_statements.map((s) => String(s || '').trim()).filter(Boolean)
      : [];

    if (!question) {
      const topicContext = fallbackMeta.nanoTopic || fallbackMeta.microTopic || fallbackMeta.subunitTitle || 'संस्कृत-नेट (Code 25)';
      question = statements.length
        ? `${topicContext} — अधोलिखितकथनानि समीक्ष्य समुचितं विकल्पं चिनुत:`
        : `${topicContext} — इति विषयम् अधिकृत्य समीचीनम् उत्तरं चिनुत।`;
    }

    const correctRaw = String(item?.correct_option || 'A').trim().toUpperCase().charAt(0);
    const correctOption = ['A', 'B', 'C', 'D'].includes(correctRaw) ? correctRaw : 'A';

    return {
      id: fallbackMeta.id,
      unit_id: fallbackMeta.unitId,
      subunit_id: fallbackMeta.subunitId,
      micro_topic: fallbackMeta.microTopic,
      nano_topic: fallbackMeta.nanoTopic,
      type: String(item?.type || 'NTA JRF MCQ').trim(),
      difficulty: String(item?.difficulty || fallbackMeta.difficulty || 'JRF').trim(),
      question_sanskrit: question,
      list_or_statements: statements,
      options,
      correct_option: correctOption,
      source_reference: String(item?.source_reference || 'प्रामाणिक ग्रन्थ').trim(),
      explanation_bengali: String(item?.explanation_bengali || 'সংশ্লিষ্ট প্রামাণিক গ্রন্থ অনুসারে সঠিক বিকল্প নির্ধারিত হয়েছে।').trim(),
      concept_tag: String(item?.concept_tag || fallbackMeta.conceptTag).trim(),
      userSelected: null
    };
  }

  async function fetchFreshMcqs({ unit, subunit, microTopic = '', nanoTopic = '', count = 5, difficulty = 'JRF', pattern = 'MIXED', customFocus = '' }) {
    const avoidList = (state.recentConcepts || []).slice(-20).join(', ') || 'None';
    const focusLabel = microTopic ? ` | Micro-topic: ${microTopic}` : '';
    const nanoLabel = nanoTopic ? ` | Sub-division: ${nanoTopic}` : '';
    const scopeText = customFocus || `Unit ${unit.number}: ${unit.title_sa} | Sub-unit: ${subunit.title_sa}${focusLabel}${nanoLabel}`;

    const prompt = `
You are an NTA UGC NET-JRF Sanskrit (Code 25) Chief Paper Setter.
Generate ${count} brand-new, challenging MCQs strictly from: ${scopeText}
Difficulty: ${difficulty} | Pattern: ${pattern}
Avoid repeating: [${avoidList}]
CRITICAL: Every item MUST contain a non-empty, clear "question_sanskrit" stating what is being asked, plus non-empty options A, B, C, and D.
Return ONLY a valid JSON array of ${count} objects with keys:
type, difficulty, question_sanskrit, list_or_statements, options ({A,B,C,D}), correct_option, source_reference, explanation_bengali, concept_tag.
`;
    const arr = await callGeminiAPI(prompt, true);
    if (!Array.isArray(arr)) throw new Error('অপ্রত্যাশিত JSON ফরম্যাট।');

    const ts = Date.now();
    const normalized = [];
    arr.forEach((item, idx) => {
      const tag = item?.concept_tag || `concept_${ts}_${idx}`;
      if (!state.recentConcepts.includes(tag)) {
        state.recentConcepts.push(tag);
        if (state.recentConcepts.length > 40) state.recentConcepts.shift();
      }
      const q = normalizeMcqItem(item, {
        id: `ai_${ts}_${idx}`,
        unitId: unit ? unit.id : 'mixed',
        subunitId: subunit ? subunit.id : 'mixed',
        microTopic: microTopic || '',
        nanoTopic: nanoTopic || '',
        subunitTitle: subunit?.title_sa || '',
        difficulty,
        conceptTag: tag
      });
      if (q) normalized.push(q);
    });

    if (!normalized.length) throw new Error('বৈধ প্রশ্ন ও বিকল্প পাওয়া যায়নি। আবার চেষ্টা করুন।');
    return normalized;
  }

  function renderMcqSkeleton() {
    if (!$('mcqFeedContainer')) return;
    $('mcqFeedContainer').innerHTML = [1, 2].map(() => `
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div class="h-4 w-1/3 rounded skeleton"></div>
        <div class="h-5 w-full rounded skeleton"></div>
        <div class="h-20 w-full rounded-xl skeleton"></div>
      </div>`).join('');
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
    renderSyllabusTree($('syllabusSearch')?.value || '');
  }

  function renderMcqFeed() {
    const container = $('mcqFeedContainer');
    if (!container) return;
    const bookmarkedOnly = Boolean($('chkBookmarkedOnly')?.checked);
    const { subunit, microTopic, nanoTopic } = getActiveUnitAndSubunit();

    let list = state.generatedMcqs || [];
    if (bookmarkedOnly) {
      const bmSet = new Set(state.bookmarks || []);
      list = list.filter((q) => bmSet.has(q.id));
    } else if (subunit) {
      const nanoSpecific = (microTopic && nanoTopic)
        ? list.filter((q) => q.subunit_id === subunit.id && q.micro_topic === microTopic && q.nano_topic === nanoTopic)
        : [];
      const microSpecific = microTopic ? list.filter((q) => q.subunit_id === subunit.id && q.micro_topic === microTopic) : [];
      const subSpecific = list.filter((q) => q.subunit_id === subunit.id);
      if (nanoSpecific.length > 0) list = nanoSpecific;
      else if (microSpecific.length > 0) list = microSpecific;
      else if (subSpecific.length > 0) list = subSpecific;
    }

    if (list.length === 0) {
      container.innerHTML = `<div class="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-center"><p class="font-bold text-sm">কোনো প্রশ্ন পাওয়া যায়নি</p></div>`;
      return;
    }

    container.innerHTML = '';
    list.forEach((q, idx) => {
      const isBookmarked = state.bookmarks.includes(q.id);
      const answered = q.userSelected !== null && q.userSelected !== undefined;
      const card = document.createElement('article');
      card.className = 'p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3.5';

      const statementsHtml = (q.list_or_statements && q.list_or_statements.length)
        ? `<div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 space-y-1.5 sanskrit-text text-sm">${q.list_or_statements.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}</div>`
        : '';

      card.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-xs font-bold text-slate-400">#${idx + 1}</span>
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 sanskrit-text">${escapeHtml(q.type)}</span>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">${escapeHtml(q.difficulty)}</span>
          </div>
          <button type="button" class="btn-bookmark text-xs px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700">${isBookmarked ? '★ বুকমার্কড' : '☆ বুকমার্ক'}</button>
        </div>
        <h4 class="sanskrit-text font-semibold text-[15px] text-slate-900 dark:text-white">${escapeHtml(q.question_sanskrit)}</h4>
        ${statementsHtml}
        <div class="grid sm:grid-cols-2 gap-2.5 options-grid"></div>
        <div class="explanation-box ${answered ? '' : 'hidden'} p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-1.5 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-bold text-emerald-800 dark:text-emerald-300">সঠিক উত্তর: (${escapeHtml(q.correct_option)})</span>
            <span class="px-2 py-0.5 rounded bg-white dark:bg-slate-900 font-semibold text-saffron-700 dark:text-amber-300 border border-emerald-200 dark:border-emerald-800 sanskrit-text">📚 ${escapeHtml(q.source_reference)}</span>
          </div>
          <p class="leading-relaxed text-slate-700 dark:text-slate-200">${escapeHtml(q.explanation_bengali)}</p>
        </div>`;

      const optionsGrid = card.querySelector('.options-grid');
      ['A', 'B', 'C', 'D'].forEach((key) => {
        const optBtn = document.createElement('button');
        optBtn.type = 'button';
        let style = 'border-slate-200 dark:border-slate-700 hover:border-saffron-500 bg-white dark:bg-slate-900';
        if (answered) {
          if (key === q.correct_option) style = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-semibold';
          else if (key === q.userSelected) style = 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200';
          else style = 'border-slate-200 dark:border-slate-800 opacity-60';
        }
        optBtn.className = `text-left p-3 rounded-xl border text-xs sm:text-sm sanskrit-text flex items-start gap-2 transition ${style}`;
        optBtn.disabled = answered;
        optBtn.innerHTML = `<span class="font-bold shrink-0">(${key})</span><span>${escapeHtml(q.options?.[key] || '')}</span>`;
        optBtn.addEventListener('click', () => {
          q.userSelected = key;
          recordAnswerStat(q, key === q.correct_option);
          renderMcqFeed();
        });
        optionsGrid.appendChild(optBtn);
      });

      card.querySelector('.btn-bookmark').addEventListener('click', () => {
        const pos = state.bookmarks.indexOf(q.id);
        if (pos === -1) state.bookmarks.push(q.id);
        else state.bookmarks.splice(pos, 1);
        saveState();
        renderMcqFeed();
      });

      container.appendChild(card);
    });
  }

  async function handleGenerateMcqs() {
    const { unit, subunit, microTopic, nanoTopic } = getActiveUnitAndSubunit();
    const count = parseInt($('mcqCount')?.value, 10) || 5;
    const difficulty = $('mcqDifficulty')?.value || 'JRF';
    const pattern = $('mcqPattern')?.value || 'MIXED';

    renderMcqSkeleton();
    try {
      const fresh = await fetchFreshMcqs({ unit, subunit, microTopic, nanoTopic, count, difficulty, pattern });
      state.generatedMcqs = [...fresh, ...state.generatedMcqs];
      saveState();
      if ($('chkBookmarkedOnly')) $('chkBookmarkedOnly').checked = false;
      renderMcqFeed();
      showToast(`${fresh.length}টি নতুন প্রশ্ন তৈরি হয়েছে!`);
    } catch (err) {
      showToast(err.message, 5500);
      renderMcqFeed();
    }
  }

  async function runWeakAreaDrill() {
    if (!syllabusData) return;
    const weakSubunits = [];
    syllabusData.units.forEach((u) => {
      (u.subunits || []).forEach((s) => {
        const st = state.stats.subunitStats?.[s.id];
        if (st && st.attempted > 0 && (st.correct / st.attempted) * 100 < 60) {
          weakSubunits.push({ unit: u, subunit: s, pct: Math.round((st.correct / st.attempted) * 100) });
        }
      });
    });
    switchTab('mcq');
    if (weakSubunits.length > 0) {
      const weakest = weakSubunits.sort((a, b) => a.pct - b.pct)[0];
      state.activeUnitId = weakest.unit.id;
      state.activeSubunitId = weakest.subunit.id;
      const topics = syllabusData.micro_topics?.[weakest.subunit.id] || [];
      state.activeMicroTopic = topics[0] || '';
      const nanos = getNanoTopicsFor(weakest.subunit.id, state.activeMicroTopic);
      state.activeNanoTopic = nanos[0] || '';
      updateTopicHeader();
      renderSyllabusTree($('syllabusSearch')?.value || '');
    }
    if ($('mcqDifficulty')) $('mcqDifficulty').value = 'Extreme';
    await handleGenerateMcqs();
  }

  // ==================== CBT MOCK TEST ====================
  function buildOfflineCbtPool(scope, unit, count) {
    const seen = new Set();
    const combined = [...(state.generatedMcqs || []), ...(syllabusData?.starter_mcqs || [])].filter((q) => {
      if (!q || !q.id || seen.has(q.id)) return false;
      seen.add(q.id);
      return true;
    });
    const scoped = (scope === 'current_unit' && unit) ? combined.filter((q) => q.unit_id === unit.id) : combined;
    return (scoped.length > 0 ? scoped : combined).slice(0, count).map((q) => ({ ...q, userSelected: null }));
  }

  async function startCbtExam() {
    const scope = $('cbtScope')?.value || 'current_unit';
    const count = parseInt($('cbtLength')?.value, 10) || 10;
    const negative = Boolean($('cbtNegativeMarking')?.checked);
    const { unit } = getActiveUnitAndSubunit();
    const btn = $('btnStartCbt');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ প্রশ্নপত্র তৈরি হচ্ছে...';
    }

    let examQuestions = [];
    try {
      const customFocus = scope === 'full_syllabus'
        ? 'Full NTA UGC NET Sanskrit Code 25 Syllabus across Units 1-10'
        : `Unit ${unit.number}: ${unit.title_sa}`;
      examQuestions = await fetchFreshMcqs({
        unit: scope === 'full_syllabus' ? null : unit,
        subunit: null,
        count,
        difficulty: 'JRF',
        pattern: 'MIXED',
        customFocus
      });
    } catch {
      examQuestions = buildOfflineCbtPool(scope, unit, count);
      showToast('অফলাইন প্রশ্নপত্র দিয়ে মক টেস্ট চালু হয়েছে।', 4000);
    }

    if (btn) {
      btn.disabled = false;
      btn.textContent = '🚀 NTA মক টেস্ট শুরু করুন';
    }
    if (!examQuestions.length) return;

    cbt = {
      active: true,
      questions: examQuestions,
      currentIndex: 0,
      answers: {},
      status: {},
      negativeMarking: negative,
      secondsLeft: Math.max(examQuestions.length * 120, 300),
      timerId: null
    };
    examQuestions.forEach((_, i) => {
      cbt.status[i] = i === 0 ? 'not_answered' : 'not_visited';
    });
    $('cbtSetupPanel')?.classList.add('hidden');
    $('cbtResultPanel')?.classList.add('hidden');
    $('cbtActivePanel')?.classList.remove('hidden');
    renderCbtQuestion();
    renderCbtPalette();
    startCbtTimer();
  }

  function startCbtTimer() {
    clearInterval(cbt.timerId);
    const updateClock = () => {
      const m = String(Math.floor(cbt.secondsLeft / 60)).padStart(2, '0');
      const s = String(cbt.secondsLeft % 60).padStart(2, '0');
      if ($('cbtTimerDisplay')) $('cbtTimerDisplay').textContent = `${m}:${s}`;
    };
    updateClock();
    cbt.timerId = setInterval(() => {
      cbt.secondsLeft -= 1;
      updateClock();
      if (cbt.secondsLeft <= 0) {
        clearInterval(cbt.timerId);
        submitCbtExam();
      }
    }, 1000);
  }

  function renderCbtQuestion() {
    const i = cbt.currentIndex;
    const q = cbt.questions[i];
    if (!q || !$('cbtQuestionBody')) return;
    if (cbt.status[i] === 'not_visited') cbt.status[i] = 'not_answered';
    if ($('cbtProgressText')) $('cbtProgressText').textContent = `Q ${i + 1} / ${cbt.questions.length}`;
    const stHtml = (q.list_or_statements && q.list_or_statements.length)
      ? `<div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 sanskrit-text text-sm">${q.list_or_statements.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}</div>`
      : '';
    const selected = cbt.answers[i];
    const optsHtml = ['A', 'B', 'C', 'D'].map((key) => `
      <label class="flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer sanskrit-text text-sm ${selected === key ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 font-semibold' : 'border-slate-200 dark:border-slate-700'}">
        <input type="radio" name="cbt_opt" value="${key}" ${selected === key ? 'checked' : ''} class="mt-1 accent-indigo-600" />
        <span><strong>(${key})</strong> ${escapeHtml(q.options?.[key] || '')}</span>
      </label>`).join('');
    $('cbtQuestionBody').innerHTML = `
      <div class="flex items-center justify-between text-xs"><span class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold sanskrit-text">${escapeHtml(q.type)}</span><span class="text-slate-400 font-semibold">Marks: +2</span></div>
      <h4 class="sanskrit-text font-semibold text-base">${escapeHtml(q.question_sanskrit)}</h4>${stHtml}<div class="space-y-2.5">${optsHtml}</div>`;
    $('cbtQuestionBody').querySelectorAll('input[name="cbt_opt"]').forEach((r) => {
      r.addEventListener('change', (e) => {
        cbt.answers[i] = e.target.value;
        renderCbtQuestion();
      });
    });
  }

  function renderCbtPalette() {
    const grid = $('cbtPaletteGrid');
    if (!grid) return;
    grid.innerHTML = '';
    cbt.questions.forEach((_, idx) => {
      const st = cbt.status[idx];
      let cls = 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100';
      if (st === 'answered') cls = 'bg-emerald-500 text-white';
      else if (st === 'not_answered') cls = 'bg-rose-500 text-white';
      else if (st === 'marked' || st === 'answered_marked') cls = 'bg-purple-600 text-white';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `h-9 rounded-lg text-xs font-bold ${cls}`;
      b.textContent = String(idx + 1);
      b.addEventListener('click', () => {
        cbt.currentIndex = idx;
        renderCbtQuestion();
        renderCbtPalette();
      });
      grid.appendChild(b);
    });
  }

  function submitCbtExam() {
    clearInterval(cbt.timerId);
    cbt.active = false;
    $('cbtActivePanel')?.classList.add('hidden');
    const panel = $('cbtResultPanel');
    if (!panel) return;
    panel.classList.remove('hidden');
    let correct = 0;
    let wrong = 0;
    cbt.questions.forEach((q, idx) => {
      const ans = cbt.answers[idx];
      if (!ans) return;
      if (ans === q.correct_option) {
        correct += 1;
        recordAnswerStat(q, true);
      } else {
        wrong += 1;
        recordAnswerStat(q, false);
      }
    });
    const score = (correct * 2) - (cbt.negativeMarking ? wrong * 0.5 : 0);
    panel.innerHTML = `
      <div class="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
        <h3 class="text-xl font-bold">📊 মক টেস্ট ফলাফল: ${score} / ${cbt.questions.length * 2}</h3>
        <p class="text-xs text-slate-500">সঠিক: ${correct} | ভুল: ${wrong}</p>
        <button id="btnNewCbt" type="button" class="px-5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 text-white">নতুন মক টেস্ট দিন</button>
      </div>`;
    $('btnNewCbt')?.addEventListener('click', () => {
      panel.classList.add('hidden');
      $('cbtSetupPanel')?.classList.remove('hidden');
    });
  }

  // ==================== ANALYTICS ====================
  function renderAnalytics() {
    const acc = state.stats.totalAttempted > 0
      ? Math.round((state.stats.totalCorrect / state.stats.totalAttempted) * 100)
      : 0;
    if ($('analyticsSummaryCards')) {
      $('analyticsSummaryCards').innerHTML = `
        <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"><div class="text-2xl font-bold text-saffron-600">${state.stats.totalAttempted}</div><div class="text-xs text-slate-500">মোট অভ্যাসকৃত প্রশ্ন</div></div>
        <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"><div class="text-2xl font-bold text-emerald-600">${acc}%</div><div class="text-xs text-slate-500">সামগ্রিক নির্ভুলতা</div></div>
        <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"><div class="text-2xl font-bold text-indigo-600">${Object.keys(state.notesCache || {}).length}</div><div class="text-xs text-slate-500">সংরক্ষিত গভীর নোটস</div></div>
        <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"><div class="text-2xl font-bold text-amber-500">${(state.bookmarks || []).length}</div><div class="text-xs text-slate-500">বুকমার্ককৃত প্রশ্ন</div></div>`;
    }
    const bars = $('unitMasteryBars');
    if (!bars || !syllabusData) return;
    bars.innerHTML = '';
    syllabusData.units.forEach((unit) => {
      let att = 0;
      let cor = 0;
      (unit.subunits || []).forEach((s) => {
        const st = state.stats.subunitStats?.[s.id];
        if (st) {
          att += st.attempted;
          cor += st.correct;
        }
      });
      const pct = att > 0 ? Math.round((cor / att) * 100) : 0;
      bars.innerHTML += `<div class="space-y-1"><div class="flex justify-between text-xs"><span class="font-semibold">Unit ${unit.number}: ${escapeHtml(unit.title_bn)}</span><span class="text-slate-500">${att > 0 ? `${pct}% (${cor}/${att})` : 'অভ্যাস হয়নি'}</span></div><div class="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div class="h-full rounded-full bg-emerald-500" style="width:${att > 0 ? Math.max(pct, 6) : 0}%"></div></div></div>`;
    });
  }

  // ==================== PRINTING ====================
  function triggerCleanPrint(title, html) {
    const printArea = $('printArea');
    if (!printArea) return;
    const orig = document.title;
    document.title = title;
    printArea.innerHTML = html;
    const cleanup = () => {
      document.title = orig;
      printArea.innerHTML = '';
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => window.print(), 120);
  }

  function printDeepStudyNotes() {
    const { unit, subunit, microTopic, nanoTopic } = getActiveUnitAndSubunit();
    const cacheKey = getNoteCacheKey(subunit?.id || '', microTopic, nanoTopic);
    const note = subunit && (state.notesCache[cacheKey] || state.notesCache[subunit.id] || syllabusData?.starter_notes?.[subunit.id]);
    if (!note) return showToast('প্রিন্ট করার আগে নোটস তৈরি করুন।');
    triggerCleanPrint(`Sanskrit_NET_Unit${unit.number}_Notes`, `<h1 class="sanskrit-text">${escapeHtml(note.title)}</h1><p>${escapeHtml(note.context)}</p>`);
  }

  function printBookmarkedMcqs() {
    const bmSet = new Set(state.bookmarks || []);
    const list = (state.generatedMcqs || []).filter((q) => bmSet.has(q.id));
    if (!list.length) return showToast('কোনো প্রশ্ন বুকমার্ক করা নেই।');
    triggerCleanPrint('Bookmarked_MCQs', list.map((q, i) => `<div style="margin-bottom:10px;"><strong>Q${i + 1}.</strong> <span class="sanskrit-text">${escapeHtml(q.question_sanskrit)}</span></div>`).join(''));
  }

  // ==================== NAVIGATION & INIT ====================
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((sec) => sec.classList.add('hidden'));
    $(`tab-${tabName}`)?.classList.remove('hidden');
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const active = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('bg-white', active);
      btn.classList.toggle('dark:bg-slate-900', active);
      btn.classList.toggle('text-saffron-600', active);
      btn.classList.toggle('dark:text-amber-400', active);
      btn.classList.toggle('shadow-sm', active);
    });
    if (tabName === 'analytics') renderAnalytics();
    if (tabName === 'mcq') renderMcqFeed();
    if (tabName === 'study') renderStudyNotes();
  }

  if (typeof window !== 'undefined') {
    window.switchTab = switchTab;
  }

  async function loadSyllabusJson() {
    const candidates = ['./syllabus.json', 'syllabus.json', './syllabus (1).json', 'syllabus (1).json'];
    for (const path of candidates) {
      try {
        const res = await fetch(path, { cache: 'no-store' });
        if (res.ok) {
          const parsed = await res.json();
          if (parsed && Array.isArray(parsed.units) && parsed.units.length > 0) return parsed;
        }
      } catch {
        // Try next candidate path
      }
    }
    return null;
  }

  async function init() {
    bindGlobalDelegation();
    loadState();
    applyTheme();
    applyLanguage();
    updateHeaderBadges();
    checkServiceHealth();

    syllabusData = await loadSyllabusJson();
    if (syllabusData) {
      if ((state.generatedMcqs || []).length === 0 && Array.isArray(syllabusData.starter_mcqs)) {
        state.generatedMcqs = syllabusData.starter_mcqs.map((q) => ({ ...q, userSelected: null }));
      }
      renderSyllabusTree();
      updateTopicHeader();
      $('corsWarning')?.classList.add('hidden');
    } else {
      $('corsWarning')?.classList.remove('hidden');
    }

    switchTab(state.activeTab || 'study');

    $('syllabusSearch')?.addEventListener('input', (e) => renderSyllabusTree(e.target.value));
    $('sidebarOverlay')?.addEventListener('click', closeMobileSidebar);
    $('chkBookmarkedOnly')?.addEventListener('change', renderMcqFeed);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      init().catch((err) => {
        console.error('Init failed:', err);
        showToast('অ্যাপ চালু করতে সমস্যা হয়েছে। পেজ রিফ্রেশ করুন।', 5000);
      });
    });
  } else {
    init().catch((err) => {
      console.error('Init failed:', err);
      showToast('অ্যাপ চালু করতে সমস্যা হয়েছে। পেজ রিফ্রেশ করুন।', 5000);
    });
  }
})();

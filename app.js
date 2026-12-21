// ... existing code ...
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
// ... existing code ...
  /**
   * Returns active unit, subunit, isolated micro-topic, and nano sub-topic.
   */
  function getActiveUnitAndSubunit() {
    if (!syllabusData) return { unit: null, subunit: null, microTopic: '', nanoTopic: '' };
    const unit = syllabusData.units.find((u) => u.id === state.activeUnitId) || syllabusData.units[0];
    const subunit = unit.subunits.find((s) => s.id === state.activeSubunitId) || unit.subunits[0];
    const topics = syllabusData.micro_topics?.[subunit.id] || [];
    const microTopic = topics.includes(state.activeMicroTopic) ? state.activeMicroTopic : (topics[0] || '');
    const nanoTopics = getNanoTopicsFor(subunit.id, microTopic);
    const nanoTopic = nanoTopics.includes(state.activeNanoTopic) ? state.activeNanoTopic : (nanoTopics[0] || '');
    return { unit, subunit, microTopic, nanoTopic };
  }

  /**
   * Builds deterministic sub-divisions (উপবিভাগের উপবিভাগ) for every micro-topic
   * without mutating or removing any existing syllabus data.
   */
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

  function getActiveStudyTopicLabel(subunit, microTopic, nanoTopic) {
    if (nanoTopic) return nanoTopic;
    if (microTopic) return microTopic;
    return subunit?.title_sa || '';
  }

  function getNoteCacheKey(subunitId, microTopic, nanoTopic = '') {
    const parts = [subunitId];
    if (microTopic) parts.push(microTopic);
    if (nanoTopic) parts.push(nanoTopic);
    return parts.join('__');
  }

  function getSourceCacheKey(subunitId, microTopic, nanoTopic = '') {
    const parts = ['src', subunitId];
    if (microTopic) parts.push(microTopic);
    if (nanoTopic) parts.push(nanoTopic);
    return parts.join('__');
  }
// ... existing code ...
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
// ... existing code ...
  async function openSourceTextModal(microTopic = '', forceRefresh = false, nanoTopic = '') {
    const { unit, subunit } = getActiveUnitAndSubunit();
    if (!unit || !subunit) return;
    const resolvedMicro = microTopic || getActiveUnitAndSubunit().microTopic;
    const resolvedNano = nanoTopic || getActiveUnitAndSubunit().nanoTopic;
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
// ... existing code ...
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
    if (!subunit) return;
    const cacheKey = getNoteCacheKey(subunit.id, microTopic, nanoTopic);
    const note =
      state.notesCache[cacheKey] ||
      state.notesCache[getNoteCacheKey(subunit.id, microTopic)] ||
      state.notesCache[subunit.id] ||
      (!microTopic && !nanoTopic ? syllabusData?.starter_notes?.[subunit.id] : null);
    const container = $('studyNotesContainer');
    const topics = syllabusData?.micro_topics?.[subunit.id] || [];
    const nanoTopics = getNanoTopicsFor(subunit.id, microTopic);
    const steps = syllabusData?.study_plan_template?.steps_per_micro_topic || [];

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
// ... existing code ...
    container.innerHTML = `
      ${microBarHtml}
      ${nanoBarHtml}
      ${checklistHtml}
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
// ... existing code ...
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
// ... existing code ...
  async function fetchFreshMcqs({ unit, subunit, microTopic = '', nanoTopic = '', count = 5, difficulty = 'JRF', pattern = 'MIXED', customFocus = '' }) {
    const avoidList = state.recentConcepts.slice(-20).join(', ') || 'None';
    const focusLabel = microTopic ? ` | Micro-topic: ${microTopic}` : '';
    const nanoLabel = nanoTopic ? ` | Sub-division: ${nanoTopic}` : '';
    const scopeText = customFocus || `Unit ${unit.number}: ${unit.title_sa} | Sub-unit: ${subunit.title_sa}${focusLabel}${nanoLabel}`;
// ... existing code ...
      return {
        id: `ai_${ts}_${idx}`,
        unit_id: unit ? unit.id : 'mixed',
        subunit_id: subunit ? subunit.id : 'mixed',
        micro_topic: microTopic || '',
        nano_topic: nanoTopic || '',
        type: item?.type || 'NTA JRF MCQ',
// ... existing code ...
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
// ... existing code ...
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
// ... existing code ...

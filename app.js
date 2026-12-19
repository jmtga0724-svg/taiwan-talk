// 台湾で話す: page logic.
//
// Two ways to reach an AI:
//  - an OpenRouter key typed into this device: voice and text (the strong path)
//  - the Claude page capability "sample": text only, no key needed
// Reading aloud uses the Claude "tts" capability when present, otherwise the
// browser's own Mandarin voice. The ready-made phrases need none of these.
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const HAN = /\p{Script=Han}/u;
  const hanOnly = (text) => Array.from(String(text || '')).filter((c) => HAN.test(c)).join('');
  const SCENES = TWPrompts.SCENES;

  // Everything in `state` may be handed to the page host to survive a reload.
  // The key is deliberately not in it.
  const state = {
    me: '', them: '', scene: 'chat', tone: 'polite', auto: true,
    tab: 'talk', cat: 'basic', history: [],
    out: { voice: null, me: null, them: null, next: null },
  };
  const lastRun = { me: '', them: '' };
  const running = { voice: null, me: null, them: null, next: null };
  let choice = TWEngine.MODELS[0]; // [provider, model id, name, note]
  let key = '';                    // the key for the chosen provider
  let sample = null;
  let sampleState = 'pending'; // pending | ready | none
  let granted = false;         // true once a request has gone through
  let tts = null;
  let micState = 'idle';       // idle | listening | thinking

  // ---------- saved settings ----------
  const hot = window.claude && window.claude.hot;
  // A Claude page blocks the microphone and requests to other sites, so voice and the key are for the stand-alone page only.
  const hosted = !!(window.claude && typeof window.claude.use === 'function');
  function savePrefs() {
    try {
      localStorage.setItem('tw-talk-prefs', JSON.stringify({ scene: state.scene, tone: state.tone, auto: state.auto, cat: state.cat }));
    } catch (e) { /* storage may be unavailable */ }
  }
  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem('tw-talk-prefs') || '{}');
      if (SCENES.some((s) => s[0] === saved.scene)) state.scene = saved.scene;
      if (saved.tone === 'polite' || saved.tone === 'friend') state.tone = saved.tone;
      if (typeof saved.auto === 'boolean') state.auto = saved.auto;
      if (TW_PHRASES.some((g) => g.id === saved.cat)) state.cat = saved.cat;
      const savedModel = localStorage.getItem('tw-talk-model');
      choice = TWEngine.MODELS.find((m) => m[1] === savedModel) || TWEngine.MODELS[0];
      key = hosted ? '' : readKey();
    } catch (e) { /* ignore */ }
  }
  // Each service keeps its own key, so switching AI does not send a key to the wrong place.
  const keyName = () => 'tw-talk-key-' + choice[0];
  function readKey() {
    try { return String(localStorage.getItem(keyName()) || ''); } catch (e) { return ''; }
  }
  function storeKey(value) {
    key = String(value || '').trim();
    try {
      if (key) localStorage.setItem(keyName(), key);
      else localStorage.removeItem(keyName());
    } catch (e) { /* the key then lasts until the page closes */ }
  }

  // ---------- which AI is available ----------
  function use(name) {
    try {
      if (window.claude && typeof window.claude.use === 'function') return window.claude.use(name);
    } catch (e) { /* fall through */ }
    return Promise.resolve(null);
  }
  function connect() {
    use('sample').then((value) => { sample = value || null; }, () => { sample = null; })
      .then(() => { sampleState = sample ? 'ready' : 'none'; renderStatus(); });
    use('tts').then((value) => { tts = value || null; }, () => { tts = null; }).then(renderVoice);
  }
  const canAsk = () => !!key || !!sample;
  function renderStatus() {
    const box = $('status');
    let text = '';
    let tone = 'ready';
    if (key) text = '';
    else if (sample) text = granted ? '' : '文字で翻訳できます。最初の1回だけ、Claude に聞く許可を求められます。';
    else if (sampleState === 'pending') { text = '準備中です。定番フレーズはすぐ使えます。'; tone = 'pending'; }
    else if (hosted) { text = 'このページでは翻訳が動いていません。Claude にログインした状態で開き直してください。定番フレーズは使えます。'; tone = 'none'; }
    else { text = '声と翻訳を使うには、下の「設定と使い方」に鍵を入れてください。定番フレーズはすぐ使えます。'; tone = 'none'; }
    box.className = 'status ' + tone;
    box.textContent = text;
    box.hidden = !text;
    for (const kind of ['me', 'them', 'next']) $(kind + '-go').disabled = !canAsk() || !!running[kind];
    $('key-state').textContent = key ? '鍵は、この端末に保存してあります。' : '鍵は、まだ入っていません。';
    $('key-clear').hidden = !key;
    renderMic();
  }
  function renderVoice() {
    document.body.classList.toggle('novoice', !tts && !('speechSynthesis' in window));
  }

  // ---------- speaking and showing ----------
  let noteTimer = 0;
  function flash(message) {
    const box = $('flash');
    box.textContent = message;
    box.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { box.hidden = true; }, 3600);
  }
  async function speak(text) {
    if (tts) {
      try {
        await tts.speak(text, { language: 'zh-TW', rate: 0.9 });
        return;
      } catch (error) {
        const code = error && error.code;
        if (code === 'busy' || code === 'rate_limited') { flash('少し待ってから、もう一度押してください。'); return; }
        if (code === 'not_granted') { tts = null; renderVoice(); }
        else if (code) return; // stopped by the viewer, or replaced by a newer line
      }
    }
    if ('speechSynthesis' in window) {
      try {
        const line = new SpeechSynthesisUtterance(text);
        line.lang = 'zh-TW';
        line.rate = 0.85;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(line);
        return;
      } catch (e) { /* fall through */ }
    }
    flash('このページでは音声を再生できません。文字を相手に見せてください。');
  }
  function openShow(item) {
    $('show-zh').textContent = item.zh;
    $('show-ja').textContent = item.ja || '';
    $('show').hidden = false;
    $('show-close').focus();
  }
  function closeShow() { $('show').hidden = true; }

  function remember(who, zh, ja) {
    const text = String(zh || '').trim();
    if (!text) return;
    const last = state.history[state.history.length - 1];
    if (last && last.who === who && last.zh === text) return;
    state.history.push({ who, zh: text, ja: String(ja || '') });
    if (state.history.length > 8) state.history.splice(0, state.history.length - 8);
    renderHistory();
  }

  // ---------- phrase card ----------
  function readingOf(item) {
    const chunks = Array.isArray(item.chunks) ? item.chunks : [];
    const withHan = chunks.filter((c) => !c.literal && HAN.test(c.zh || ''));
    const read = TWKana.read(withHan, item.zh);
    const box = el('div', 'reading');
    let index = 0;
    let incomplete = false;
    for (const chunk of chunks) {
      const isHan = !chunk.literal && HAN.test(chunk.zh || '');
      if (!isHan) {
        if (/[A-Za-z0-9]/.test(chunk.zh || '')) box.append(el('span', 'word literal', chunk.zh));
        continue;
      }
      const result = read[index++];
      const word = el('span', 'word');
      if (result && result.ok) {
        for (const sound of result.sounds) {
          const syl = el('span', 'syl');
          const mark = el('i', 'tone t' + sound.said, TWKana.MARK[sound.said]);
          mark.title = TWKana.TONE_NAME[sound.said];
          const han = el('span', 'han', sound.han);
          han.lang = 'zh-Hant-TW';
          syl.append(mark, el('b', null, sound.kana), han);
          word.append(syl);
        }
      } else {
        incomplete = true;
        for (const char of Array.from(chunk.zh || '')) {
          if (!HAN.test(char)) continue;
          const syl = el('span', 'syl unknown');
          const han = el('span', 'han', char);
          han.lang = 'zh-Hant-TW';
          syl.append(el('i', 'tone', ' '), el('b', null, '？'), han);
          word.append(syl);
        }
      }
      box.append(word);
    }
    if (hanOnly(item.zh) !== hanOnly(withHan.map((c) => c.zh).join(''))) incomplete = true;
    return { box, incomplete };
  }
  function readingText(item) {
    const chunks = (item.chunks || []).filter((c) => !c.literal && HAN.test(c.zh || ''));
    return TWKana.read(chunks, item.zh).map((c) => c.ok ? c.sounds.map((s) => s.kana + TWKana.MARK[s.said]).join('') : '？').join(' ');
  }
  function phraseCard(item, options) {
    const opts = options || {};
    const card = el('article', 'phrase' + (opts.example ? ' example' : ''));
    if (opts.label) card.append(el('span', 'tag', opts.label));
    if (item.ja) card.append(el('p', 'ja', item.ja));
    const reading = readingOf(item);
    card.append(reading.box);
    const zh = el('p', 'zh', item.zh);
    zh.lang = 'zh-Hant-TW';
    card.append(zh);
    if (reading.incomplete) card.append(el('p', 'warn', '読みを出せない部分があります。音を聞くか、文字を相手に見せてください。'));
    const row = el('div', 'row');
    const listen = el('button', 'ghost voice', '音を聞く');
    listen.type = 'button';
    listen.addEventListener('click', () => { remember('me', item.zh, item.ja); speak(item.zh); });
    const show = el('button', 'ghost', '相手に見せる');
    show.type = 'button';
    show.addEventListener('click', () => { remember('me', item.zh, item.ja); openShow(item); });
    row.append(listen, show);
    card.append(row);
    return card;
  }

  // ---------- asking the AI ----------
  // The wording of each request and the checks on the answer live in prompts.js.
  async function ask(kind, input, audio, signal) {
    const prompt = TWPrompts.build(kind, input, { tone: state.tone, scene: state.scene, history: state.history });
    let text;
    if (key) text = await TWEngine.chat({ provider: choice[0], key, model: choice[1], prompt, audio, signal });
    else {
      const answer = await sample(prompt, { modelTier: 'default', signal });
      text = answer && answer.text;
    }
    return TWPrompts.clean(kind, TWPrompts.parse(text));
  }
  function errorText(error) {
    const code = error && error.code;
    if (code === 'bad_key') return '鍵が正しくないようです。「設定と使い方」で入れ直してください。';
    if (code === 'no_credit') return 'OpenRouter の残高が足りません。残高を足してから、もう一度押してください。';
    if (code === 'rate_limited' && choice[0] === 'google') return '無料で使える回数の上限に当たりました。少し待つか、「設定と使い方」で別の AI を選んでください。';
    if (code === 'model_refused') return 'この AI は今は使えませんでした。「設定と使い方」で別の AI を選んでください。';
    if (code === 'not_granted') return 'Claude に聞く許可がありません。ページを開き直して、許可を選んでください。';
    if (code === 'rate_limited') return '混み合っています。少し待ってから、もう一度押してください。';
    if (code === 'bad_output') return 'うまく読み取れませんでした。もう一度押してください。';
    return '通信できませんでした。電波を確かめて、もう一度押してください。';
  }
  function setBusy(kind, busy) {
    const out = $(kind + '-out');
    out.classList.toggle('waiting', busy);
    if (busy && !out.firstChild) out.append(el('p', 'thinking', '考えています…'));
    if (kind !== 'voice') {
      const button = $(kind + '-go');
      button.disabled = busy || !canAsk();
      button.classList.toggle('busy', busy);
    }
  }
  async function run(kind) {
    if (!canAsk()) { renderStatus(); return; }
    const input = kind === 'next' ? '' : String(state[kind] || '').trim();
    if (kind !== 'next' && !input) { flash(kind === 'me' ? '言いたいことを日本語で入れてください。' : '相手の言葉を入れてください。'); return; }
    if (running[kind]) running[kind].abort();
    const control = new AbortController();
    running[kind] = control;
    setBusy(kind, true);
    try {
      const result = await ask(kind, input, null, control.signal);
      granted = true;
      if (kind !== 'next') lastRun[kind] = input;
      state.out[kind] = result;
      if (kind === 'them') remember('them', result.heard || input, result.ja);
      renderOut(kind);
      renderStatus();
    } catch (error) {
      if (control.signal.aborted) return;
      $(kind + '-out').replaceChildren(el('p', 'warn', errorText(error)));
    } finally {
      if (running[kind] === control) {
        running[kind] = null;
        setBusy(kind, false);
      }
    }
  }

  // ---------- voice ----------
  function renderMic() {
    const button = $('mic');
    const usable = TWListen.supported;
    button.disabled = !usable || micState === 'thinking';
    button.dataset.state = micState;
    $('mic-label').textContent = micState === 'listening' ? '聞いています'
      : micState === 'thinking' ? '考えています…' : '押して話す';
    $('mic-sub').textContent = !usable ? 'このブラウザではマイクを使えません。'
      : micState === 'listening' ? '話し終わると自動で止まります。もう一度押しても止まります。'
        : micState === 'thinking' ? '少しお待ちください。'
          : key ? '日本語でも中国語でも。話した人を自動で見分けます。' : '使うには、下の「設定と使い方」に鍵を入れます。';
    $('mic-live').hidden = micState !== 'listening';
    if (micState !== 'listening') $('mic-level').style.width = '0%';
  }
  function setMic(next) { micState = next; renderMic(); }
  async function micTap() {
    if (micState === 'thinking') return;
    if (TWListen.isLive()) { finishVoice('manual'); return; }
    if (!key) {
      flash('声で使うには、先に鍵を入れてください。');
      $('settings').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    try {
      await TWListen.start({
        onLevel: (level) => { $('mic-level').style.width = Math.min(100, Math.round(level * 500)) + '%'; },
        onAuto: (verdict) => { finishVoice(verdict); },
      });
      setMic('listening');
    } catch (error) {
      setMic('idle');
      flash('マイクを使えませんでした。Safari でこのページのマイクを許可してください。');
    }
  }
  async function finishVoice(verdict) {
    const take = await TWListen.stop();
    if (!take) return;
    if (verdict === 'empty' || take.seconds < 0.4) {
      setMic('idle');
      flash('声が入りませんでした。もう一度押して話してください。');
      return;
    }
    setMic('thinking');
    const control = new AbortController();
    running.voice = control;
    const timeout = setTimeout(() => control.abort(), 30000);
    setBusy('voice', true);
    try {
      const result = await ask('voice', '', take.base64, control.signal);
      granted = true;
      if (result.speaker === 'none') {
        flash('聞き取れませんでした。もう一度お願いします。');
      } else {
        state.out.voice = result;
        if (result.speaker === 'me') remember('me', result.main.zh, result.main.ja);
        else remember('them', result.heard, result.ja);
        renderOut('voice');
      }
    } catch (error) {
      const message = control.signal.aborted ? '時間がかかりすぎました。もう一度押してください。' : errorText(error);
      $('voice-out').replaceChildren(el('p', 'warn', message));
    } finally {
      clearTimeout(timeout);
      running.voice = null;
      setBusy('voice', false);
      setMic('idle');
    }
  }

  // ---------- rendering ----------
  const EXAMPLE = { ja: 'もう一度、ゆっくりお願いします', line: '請=qing3/再說=zai4 shuo1/一次=yi2 ci4/，/慢一點=man4 yi4 dian3/。' };
  function drawMine(out, data, said) {
    if (said) {
      const box = el('div', 'meaning mine');
      box.append(el('span', 'tag', '自分の言葉'), el('p', 'heard', said));
      out.append(box);
    }
    out.append(phraseCard(data.main));
    if (data.alt) out.append(phraseCard(data.alt, { label: '短い言い方' }));
  }
  function drawTheirs(out, data) {
    const meaning = el('div', 'meaning');
    meaning.append(el('span', 'tag', '相手の意味'));
    meaning.append(el('p', 'big', data.ja || '（意味を出せませんでした）'));
    if (data.heard) {
      const heard = el('p', 'heard', data.heard);
      heard.lang = 'zh-Hant-TW';
      meaning.append(heard);
    }
    if (data.unsure) meaning.append(el('p', 'warn', '聞き取りがあやしいです。もう一度言ってもらうか、書いてもらってください。'));
    out.append(meaning, el('h3', null, '返事の候補'));
    for (const reply of data.replies) out.append(phraseCard(reply, { label: reply.label || '候補' }));
  }
  function renderOut(kind) {
    const out = $(kind + '-out');
    const data = state.out[kind];
    out.replaceChildren();
    if (!data) {
      if (kind === 'me') {
        const parsed = TWKana.parseLine(EXAMPLE.line);
        out.append(phraseCard({ ja: EXAMPLE.ja, zh: parsed.zh, chunks: parsed.chunks }, { label: '例', example: true }));
      }
      return;
    }
    if (kind === 'voice') {
      if (data.speaker === 'me' && data.main) drawMine(out, data, data.said);
      else if (data.speaker === 'them' && data.replies) drawTheirs(out, data);
      return;
    }
    if (kind === 'me') { drawMine(out, data, ''); return; }
    if (kind === 'them') { drawTheirs(out, data); return; }
    for (const reply of data.replies) out.append(phraseCard(reply, { label: reply.label || '候補' }));
  }
  function renderHistory() {
    const box = $('history');
    box.replaceChildren();
    $('history-wrap').hidden = !state.history.length;
    for (const turn of state.history) {
      const item = el('li', turn.who);
      item.append(el('span', 'who', turn.who === 'me' ? '自分' : '相手'));
      const zh = el('span', 'said', turn.zh);
      zh.lang = 'zh-Hant-TW';
      item.append(zh);
      if (turn.ja) item.append(el('span', 'gloss', turn.ja));
      box.append(item);
    }
  }
  function chips(boxId, items, current, pick) {
    const box = $(boxId);
    box.replaceChildren();
    for (const [id, name] of items) {
      const button = el('button', 'chip', name);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(current === id));
      button.addEventListener('click', () => pick(id));
      box.append(button);
    }
  }
  function renderScene() {
    chips('scene', SCENES, state.scene, (id) => { state.scene = id; savePrefs(); renderScene(); });
  }
  function renderBook() {
    chips('book-cats', TW_PHRASES.map((g) => [g.id, g.name]), state.cat, (id) => { state.cat = id; savePrefs(); renderBook(); });
    const list = $('book-list');
    list.replaceChildren();
    const group = TW_PHRASES.find((g) => g.id === state.cat) || TW_PHRASES[0];
    for (const [ja, line] of group.items) {
      const parsed = TWKana.parseLine(line);
      list.append(phraseCard({ ja, zh: parsed.zh, chunks: parsed.chunks }));
    }
  }
  function renderTab() {
    for (const name of ['talk', 'book']) {
      $('view-' + name).hidden = state.tab !== name;
      $('tab-' + name).setAttribute('aria-selected', String(state.tab === name));
    }
  }
  function renderControls() {
    $('me-text').value = state.me;
    $('them-text').value = state.them;
    $('auto').checked = state.auto;
    $('tone-polite').checked = state.tone !== 'friend';
    $('tone-friend').checked = state.tone === 'friend';
    const select = $('or-model');
    select.replaceChildren();
    for (const entry of TWEngine.MODELS) {
      const option = el('option', null, entry[2]);
      option.value = entry[1];
      select.append(option);
    }
    select.value = choice[1];
    $('or-model-note').textContent = choice[3];
    $('key-label').textContent = choice[0] === 'google' ? 'Google の鍵（無料で作れます）' : 'OpenRouter の鍵（有料）';
    $('or-key').placeholder = choice[0] === 'google' ? 'Google AI Studio で作った鍵' : 'sk-or-...';
  }

  // ---------- wiring ----------
  function watch(kind) {
    const area = $(kind + '-text');
    let timer = 0;
    let composing = false;
    const schedule = () => {
      clearTimeout(timer);
      if (!state.auto || composing || !(granted || key)) return;
      timer = setTimeout(() => {
        const text = area.value.trim();
        if (text.length >= 2 && text !== lastRun[kind] && canAsk() && !running[kind]) run(kind);
      }, 1600);
    };
    area.addEventListener('compositionstart', () => { composing = true; });
    area.addEventListener('compositionend', () => { composing = false; schedule(); });
    area.addEventListener('input', () => { state[kind] = area.value; schedule(); });
    // After a result, the next thing typed replaces the old text instead of being added to it.
    area.addEventListener('focus', () => {
      if (area.value.trim() && area.value.trim() === lastRun[kind]) area.select();
    });
    $(kind + '-go').addEventListener('click', () => { clearTimeout(timer); state[kind] = area.value; run(kind); });
    $(kind + '-clear').addEventListener('click', () => {
      clearTimeout(timer);
      area.value = '';
      state[kind] = '';
      area.focus();
    });
  }

  function start(saved) {
    loadPrefs();
    if (saved && typeof saved === 'object') {
      for (const name of ['me', 'them']) if (typeof saved[name] === 'string') state[name] = saved[name];
      if (saved.tab === 'talk' || saved.tab === 'book') state.tab = saved.tab;
      if (Array.isArray(saved.history)) state.history = saved.history.filter((h) => h && typeof h.zh === 'string').slice(-8);
      if (saved.out && typeof saved.out === 'object') {
        for (const name of ['voice', 'me', 'them', 'next']) if (saved.out[name]) state.out[name] = saved.out[name];
      }
    }
    if (hot && typeof hot.snapshot === 'function') hot.snapshot(() => state);
    document.body.classList.toggle('hosted', hosted);

    renderControls();
    renderScene();
    renderBook();
    renderTab();
    renderHistory();
    for (const kind of ['voice', 'me', 'them', 'next']) renderOut(kind);
    renderStatus();
    renderVoice();

    watch('me');
    watch('them');
    $('mic').addEventListener('click', micTap);
    $('next-go').addEventListener('click', () => run('next'));
    $('auto').addEventListener('change', (event) => { state.auto = event.target.checked; savePrefs(); });
    for (const id of ['tone-polite', 'tone-friend']) {
      $(id).addEventListener('change', (event) => { if (event.target.checked) { state.tone = event.target.value; savePrefs(); } });
    }
    $('key-save').addEventListener('click', () => {
      const value = $('or-key').value.trim();
      if (!value) { flash('鍵を入れてから押してください。'); return; }
      storeKey(value);
      $('or-key').value = '';
      renderStatus();
      flash('鍵を保存しました。上の「押して話す」を試してください。');
    });
    $('key-clear').addEventListener('click', () => { storeKey(''); renderStatus(); flash('鍵を消しました。'); });
    $('or-model').addEventListener('change', (event) => {
      choice = TWEngine.MODELS.find((m) => m[1] === event.target.value) || TWEngine.MODELS[0];
      try { localStorage.setItem('tw-talk-model', choice[1]); } catch (e) { /* ignore */ }
      key = readKey();
      renderControls();
      renderStatus();
    });
    $('reset').addEventListener('click', () => {
      state.history = [];
      state.out = { voice: null, me: null, them: null, next: null };
      state.me = '';
      state.them = '';
      lastRun.me = '';
      lastRun.them = '';
      renderControls();
      renderHistory();
      for (const kind of ['voice', 'me', 'them', 'next']) renderOut(kind);
      flash('会話の流れを消しました。');
    });
    for (const name of ['talk', 'book']) {
      $('tab-' + name).addEventListener('click', () => { state.tab = name; renderTab(); window.scrollTo(0, 0); });
    }
    $('show').addEventListener('click', closeShow);
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeShow(); });
    // Leaving the page lets go of the microphone at once.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && TWListen.isLive()) TWListen.stop().then(() => setMic('idle'));
    });

    addEventListener('claude:export', (event) => {
      try {
        event.detail.setRows('#book-list', TW_PHRASES.flatMap((group) => group.items.map(([ja, line]) => {
          const parsed = TWKana.parseLine(line);
          return { '分類': group.name, '日本語': ja, '台湾華語': parsed.zh, '読み': readingText(parsed) };
        })));
      } catch (e) { /* export is optional */ }
    });

    connect();
  }

  if (hot && typeof hot.ready === 'function') hot.ready(start);
  else start((hot && hot.data) || {});
})();

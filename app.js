// Reply Lab on the web: page logic.
//
// Two ways to reach an AI:
//  - a key typed into this device: voice and text (the strong path); the answer
//    is drawn as it arrives, so the meaning and the first reply show up early
//  - the Claude page capability "sample": text only, no key needed
// Reading aloud uses the Claude "tts" capability when present, otherwise the
// browser's own voice. The ready-made phrases need none of these.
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
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const SCENES = TWPrompts.SCENES;
  const LANGS = TWPrompts.LANGS;
  const entryOf = (code) => TWPrompts.lang(code) || LANGS[0];
  const PAUSES = [600, 850, 1300];

  // Language tags for the page (fonts, screen readers), where they differ from the code.
  const TAGS = { 'zh-TW': 'zh-Hant-TW', 'zh-CN': 'zh-Hans-CN', yue: 'yue-Hant-HK' };
  const tagOf = (code) => TAGS[code] || code || 'zh-Hant-TW';

  // Shown to the other person before they speak, in their language.
  const NOTICE = {
    'zh-TW': '按下按鈕後，請對著手機說話。聲音會傳送到 AI 服務進行翻譯。',
    'zh-CN': '按下按钮后，请对着手机说话。声音会发送到 AI 服务进行翻译。',
    yue: '撳掣之後，請對住電話講嘢。把聲會傳送去 AI 服務做翻譯。',
    en: 'After the button is pressed, please speak toward the phone. Your voice is sent to an AI service for translation.',
    ko: '버튼을 누른 뒤 휴대폰을 향해 말씀해 주세요. 음성은 번역을 위해 AI 서비스로 전송됩니다.',
    th: 'หลังจากกดปุ่มแล้ว กรุณาพูดใส่โทรศัพท์ เสียงของคุณจะถูกส่งไปยังบริการ AI เพื่อแปลภาษา',
    vi: 'Sau khi nhấn nút, xin hãy nói vào điện thoại. Giọng nói của bạn sẽ được gửi đến dịch vụ AI để dịch.',
    id: 'Setelah tombol ditekan, silakan bicara ke arah ponsel. Suara Anda dikirim ke layanan AI untuk diterjemahkan.',
    ms: 'Selepas butang ditekan, sila bercakap ke arah telefon. Suara anda dihantar ke perkhidmatan AI untuk diterjemahkan.',
    tl: 'Pagkapindot ng button, pakisalita po nang nakaharap sa telepono. Ipinapadala ang boses ninyo sa isang AI service para isalin.',
    hi: 'बटन दबाने के बाद कृपया फ़ोन की ओर बोलें। आपकी आवाज़ अनुवाद के लिए एक AI सेवा को भेजी जाती है।',
    es: 'Después de pulsar el botón, hable hacia el teléfono. Su voz se envía a un servicio de IA para traducirla.',
    fr: 'Après avoir appuyé sur le bouton, parlez vers le téléphone. Votre voix est envoyée à un service d’IA pour être traduite.',
    de: 'Bitte sprechen Sie nach dem Drücken der Taste in Richtung des Telefons. Ihre Stimme wird zur Übersetzung an einen KI-Dienst gesendet.',
    it: 'Dopo aver premuto il pulsante, parli verso il telefono. La sua voce viene inviata a un servizio di IA per la traduzione.',
    pt: 'Depois de pressionar o botão, fale em direção ao telefone. Sua voz é enviada a um serviço de IA para tradução.',
    ru: 'После нажатия кнопки говорите, пожалуйста, в сторону телефона. Ваш голос отправляется в ИИ-сервис для перевода.',
    ar: 'بعد الضغط على الزر، يُرجى التحدث باتجاه الهاتف. يُرسَل صوتك إلى خدمة ذكاء اصطناعي للترجمة.',
    tr: 'Düğmeye basıldıktan sonra lütfen telefona doğru konuşun. Sesiniz çeviri için bir yapay zekâ hizmetine gönderilir.',
  };

  // A line the speaker can say at once, in their own voice, while the answer is on its way.
  const WAIT_JA = 'ちょっと待ってください';
  const FILLER = {
    'zh-TW': { line: '請=qing3/等我=deng3 wo3/一下=yi2 xia4/。' },
    'zh-CN': { line: '请=qing3/等我=deng3 wo3/一下=yi2 xia4/。' },
    en: {
      zh: 'Just a moment, please.',
      chunks: [
        { zh: 'Just', syl: [{ k: 'ジャスト', m: '強' }] },
        { zh: 'a', syl: [{ k: 'ア', m: '' }] },
        { zh: 'moment', syl: [{ k: 'モウ', m: '強' }, { k: 'メント', m: '' }] },
        { zh: 'please', syl: [{ k: 'プリーズ', m: '強' }] },
      ],
    },
    ko: {
      zh: '잠시만요.',
      chunks: [{ zh: '잠시만요', syl: [{ k: 'チャム', m: '' }, { k: 'シ', m: '' }, { k: 'マン', m: '' }, { k: 'ニョ', m: '' }] }],
    },
  };

  // Everything in `state` may be handed to the page host to survive a reload.
  // The key is deliberately not in it.
  const state = {
    me: '', them: '', scene: 'chat', tone: 'polite', auto: true, lang: 'zh-TW', pause: 850, field: true,
    tab: 'talk', cat: 'basic', history: [],
    out: { voice: null, me: null, them: null, next: null },
  };
  const lastRun = { me: '', them: '' };
  const running = { voice: null, me: null, them: null, next: null };
  const timings = { voice: null, me: null, them: null, next: null };
  // When each finished answer appeared, and how the user rated it afterwards.
  const shown = { voice: null, me: null, them: null, next: null };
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
      localStorage.setItem('tw-talk-prefs', JSON.stringify({
        scene: state.scene, tone: state.tone, auto: state.auto, cat: state.cat, lang: state.lang, pause: state.pause, field: state.field,
      }));
    } catch (e) { /* storage may be unavailable */ }
  }
  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem('tw-talk-prefs') || '{}');
      if (SCENES.some((s) => s[0] === saved.scene)) state.scene = saved.scene;
      if (saved.tone === 'polite' || saved.tone === 'friend') state.tone = saved.tone;
      if (typeof saved.auto === 'boolean') state.auto = saved.auto;
      if (TW_PHRASES.some((g) => g.id === saved.cat)) state.cat = saved.cat;
      if (TWPrompts.lang(saved.lang)) state.lang = saved.lang;
      if (PAUSES.includes(saved.pause)) state.pause = saved.pause;
      if (typeof saved.field === 'boolean') state.field = saved.field;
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
  async function speak(text, code) {
    const voice = entryOf(code)[3];
    if (tts) {
      try {
        await tts.speak(text, { language: voice, rate: 0.9 });
        return;
      } catch (error) {
        const failed = error && error.code;
        if (failed === 'busy' || failed === 'rate_limited') { flash('少し待ってから、もう一度押してください。'); return; }
        if (failed === 'not_granted') { tts = null; renderVoice(); }
        else if (failed) return; // stopped by the viewer, or replaced by a newer line
      }
    }
    if ('speechSynthesis' in window) {
      try {
        const line = new SpeechSynthesisUtterance(text);
        line.lang = voice;
        line.rate = 0.85;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(line);
        return;
      } catch (e) { /* fall through */ }
    }
    flash('このページでは音声を再生できません。文字を相手に見せてください。');
  }
  function openShow(item) {
    const big = $('show-zh');
    big.textContent = item.zh;
    big.lang = tagOf(item.lang);
    big.dir = 'auto';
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
  // Mandarin: the katakana comes from this page's own table (kana.js).
  function readingOf(item) {
    const chunks = Array.isArray(item.chunks) ? item.chunks : [];
    const withHan = chunks.filter((c) => !c.literal && HAN.test(c.zh || ''));
    const read = TWKana.read(withHan, item.zh);
    const tag = tagOf(item.lang);
    const box = el('div', 'reading');
    const rest = restsOf(item, chunks);
    let index = 0;
    let incomplete = false;
    for (let n = 0; n < chunks.length; n++) {
      const chunk = chunks[n];
      const isHan = !chunk.literal && HAN.test(chunk.zh || '');
      if (!isHan) {
        if (/[A-Za-z0-9]/.test(chunk.zh || '')) { box.append(el('span', 'word literal', chunk.zh)); if (rest[n]) box.append(pauseMark()); }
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
          han.lang = tag;
          syl.append(mark, el('b', null, sound.kana), han);
          word.append(syl);
        }
      } else {
        incomplete = true;
        for (const char of Array.from(chunk.zh || '')) {
          if (!HAN.test(char)) continue;
          const syl = el('span', 'syl unknown');
          const han = el('span', 'han', char);
          han.lang = tag;
          syl.append(el('i', 'tone', ' '), el('b', null, '？'), han);
          word.append(syl);
        }
      }
      box.append(word);
      if (rest[n]) box.append(pauseMark());
    }
    if (hanOnly(item.zh) !== hanOnly(withHan.map((c) => c.zh).join(''))) incomplete = true;
    return { box, incomplete };
  }
  // A thin bar where the reader can take a breath: wherever the sentence itself has a comma.
  const restsOf = (item, chunks) => TWPrompts.breaks(item.zh, chunks.map((c) => c.zh));
  function pauseMark() {
    const bar = el('span', 'pause');
    bar.title = 'ここで一息';
    bar.setAttribute('aria-hidden', 'true');
    return bar;
  }
  // Every other language: the katakana and the marks come from the AI, word by word.
  function readingWorld(item) {
    const chunks = Array.isArray(item.chunks) ? item.chunks : [];
    const tag = tagOf(item.lang);
    const box = el('div', 'reading');
    let incomplete = !chunks.length;
    const rest = restsOf(item, chunks);
    for (let n = 0; n < chunks.length; n++) {
      const chunk = chunks[n];
      const word = el('span', 'word stack');
      const row = el('span', 'syls');
      if (chunk.syl && chunk.syl.length) {
        for (const sound of chunk.syl) {
          const syl = el('span', 'syl');
          const strong = sound.m === '強';
          const mark = el('i', 'tone', strong ? '●' : (sound.m || ' '));
          if (strong) mark.title = '強く言う';
          syl.append(mark, el('b', strong ? 'strong' : null, sound.k));
          row.append(syl);
        }
      } else {
        incomplete = true;
        const syl = el('span', 'syl unknown');
        syl.append(el('i', 'tone', ' '), el('b', null, '？'));
        row.append(syl);
      }
      const written = el('span', 'han', chunk.zh);
      written.lang = tag;
      written.dir = 'auto';
      word.append(row, written);
      box.append(word);
      if (rest[n]) box.append(pauseMark());
    }
    return { box, incomplete };
  }
  const isKana = (item) => !!item && item.mode === 'kana';
  function readingText(item) {
    const chunks = (item.chunks || []).filter((c) => !c.literal && HAN.test(c.zh || ''));
    return TWKana.read(chunks, item.zh).map((c) => c.ok ? c.sounds.map((s) => s.kana + TWKana.MARK[s.said]).join('') : '？').join(' ');
  }
  function phraseCard(item, options) {
    const opts = options || {};
    const card = el('article', 'phrase' + (opts.example ? ' example' : ''));
    if (opts.label) card.append(el('span', 'tag', opts.label));
    if (item.ja) card.append(el('p', 'ja', item.ja));
    const reading = isKana(item) ? readingWorld(item) : readingOf(item);
    card.append(reading.box);
    const zh = el('p', 'zh', item.zh);
    zh.lang = tagOf(item.lang);
    zh.dir = 'auto';
    card.append(zh);
    if (reading.incomplete && !opts.partial) card.append(el('p', 'warn', '読みを出せない部分があります。音を聞くか、文字を相手に見せてください。'));
    const row = el('div', 'row');
    const listen = el('button', 'ghost voice', '音を聞く');
    listen.type = 'button';
    listen.addEventListener('click', () => { if (!opts.quiet) remember('me', item.zh, item.ja); speak(item.zh, item.lang); });
    const show = el('button', 'ghost', '相手に見せる');
    show.type = 'button';
    show.addEventListener('click', () => { if (!opts.quiet) remember('me', item.zh, item.ja); openShow(item); });
    row.append(listen, show);
    card.append(row);
    return card;
  }
  function fillerCard() {
    const entry = FILLER[state.lang];
    if (!entry) return null;
    const item = entry.line
      ? Object.assign(TWKana.parseLine(entry.line), { ja: WAIT_JA, lang: state.lang, mode: 'pinyin' })
      : { zh: entry.zh, chunks: entry.chunks, ja: WAIT_JA, lang: state.lang, mode: 'kana' };
    return phraseCard(item, { label: '待つあいだの一言', quiet: true });
  }

  // ---------- timing ----------
  // From the end of speech (voice) or from the tap (text) to each thing appearing.
  function newTiming(from, label, waitMs) {
    return { from, label, wait: waitMs || 0, meaning: 0, first: 0, done: 0, kind: '' };
  }
  function whole(sentence) {
    if (!sentence || !sentence.chunks || !sentence.chunks.length) return false;
    if (isKana(sentence)) return false; // only known to be whole when the answer ends
    return hanOnly(sentence.zh) === hanOnly(sentence.chunks.map((c) => c.zh).join(''));
  }
  function noteTiming(timing, view) {
    if (!timing || !view) return;
    const stamp = now();
    if (!timing.meaning && (view.ja || (view.main && view.main.zh))) timing.meaning = stamp;
    if (!timing.first && ((view.replies && view.replies.length) || whole(view.main))) timing.first = stamp;
  }
  function closeTiming(timing, kind) {
    if (!timing) return null;
    timing.done = now();
    timing.kind = kind;
    if (!timing.meaning) timing.meaning = timing.done;
    if (!timing.first) timing.first = timing.done;
    return timing;
  }
  const secs = (ms) => (Math.max(0, ms) / 1000).toFixed(1) + '秒';
  function timingText(timing) {
    const at = (stamp) => secs(stamp - timing.from);
    const steps = timing.kind === 'me'
      ? '訳 ' + at(timing.meaning) + ' → 読み ' + at(timing.first) + ' → 全部 ' + at(timing.done)
      : timing.kind === 'next'
        ? '最初の候補 ' + at(timing.first) + ' → 全部 ' + at(timing.done)
        : '意味 ' + at(timing.meaning) + ' → 最初の返事 ' + at(timing.first) + ' → 全部 ' + at(timing.done);
    return timing.label + '：' + steps + (timing.wait ? '（うち無音待ち ' + secs(timing.wait) + '）' : '');
  }
  function readTimes() {
    try {
      const list = JSON.parse(localStorage.getItem('tw-talk-times') || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function logTiming(timing, voice) {
    shown[voice ? 'voice' : timing.kind] = { at: now(), kind: timing.kind, voice, rated: '', id: '' };
    const list = readTimes();
    list.push({
      k: timing.kind, v: voice ? 1 : 0, w: Math.round(timing.wait),
      m: Math.round(timing.meaning - timing.from), f: Math.round(timing.first - timing.from), d: Math.round(timing.done - timing.from),
      ai: key ? choice[1] : 'claude', lang: state.lang, at: Date.now(),
    });
    try { localStorage.setItem('tw-talk-times', JSON.stringify(list.slice(-60))); } catch (e) { /* not kept */ }
    renderTimes();
  }
  // ---------- field record: only the outcome and the seconds, never what was said ----------
  const OUTCOMES = [['ok', '通じた'], ['again', '聞き返された'], ['no', '通じなかった'], ['quit', '使うのをやめた']];
  function readField() {
    try {
      const list = JSON.parse(localStorage.getItem('tw-talk-field') || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function writeField(list) {
    try { localStorage.setItem('tw-talk-field', JSON.stringify(list.slice(-400))); } catch (e) { /* not kept */ }
    renderField();
  }
  function rateBar(slot) {
    const mark = shown[slot];
    const box = el('div', 'rate');
    if (!state.field || !mark) return box;
    if (mark.rated) {
      box.append(el('p', 'hint', '記録しました：' + OUTCOMES.find((item) => item[0] === mark.rated)[1]));
      const undo = el('button', 'ghost', '取り消す');
      undo.type = 'button';
      undo.addEventListener('click', () => {
        writeField(readField().filter((row) => row.id !== mark.id));
        mark.rated = '';
        renderOut(slot);
      });
      box.append(undo);
      return box;
    }
    box.append(el('p', 'hint', '言ってみて、どうでしたか（任意）'));
    for (const [code, label] of OUTCOMES) {
      const button = el('button', 'ghost', label);
      button.type = 'button';
      button.addEventListener('click', () => {
        mark.rated = code;
        mark.id = Date.now() + '-' + Math.round(now());
        const list = readField();
        list.push({ id: mark.id, o: code, s: Math.round((now() - mark.at) / 100) / 10, k: mark.kind, v: mark.voice ? 1 : 0, lang: state.lang, ai: key ? choice[1] : 'claude', at: Date.now() });
        writeField(list);
        renderOut(slot);
      });
      box.append(button);
    }
    return box;
  }
  function renderField() {
    const list = readField();
    const count = (code) => list.filter((row) => row.o === code).length;
    const said = list.length - count('quit');
    const sorted = list.map((row) => row.s).sort((x, y) => x - y);
    $('field-summary').textContent = list.length
      ? OUTCOMES.map(([code, label]) => label + ' ' + count(code)).join('　／　') + '　｜　言った ' + said + ' 回のうち通じた ' + count('ok') + ' 回'
        + (said ? '（' + Math.round(100 * count('ok') / said) + '%）' : '') + '　｜　答えが出てから記録までの中央値 ' + sorted[Math.floor((sorted.length - 1) / 2)] + ' 秒'
      : 'まだ記録がありません。';
    $('field-copy').hidden = !list.length;
    $('field-clear').hidden = !list.length;
  }
  function renderTimes() {
    const list = readTimes();
    const lines = [];
    const average = (rows, field) => secs(rows.reduce((sum, row) => sum + (row[field] || 0), 0) / rows.length);
    const theirs = list.filter((row) => row.v && row.k === 'them').slice(-20);
    const mine = list.filter((row) => row.v && row.k === 'me').slice(-20);
    if (theirs.length) lines.push('声・相手の言葉（直近' + theirs.length + '回の平均）：意味 ' + average(theirs, 'm') + ' → 最初の返事 ' + average(theirs, 'f') + ' → 全部 ' + average(theirs, 'd'));
    if (mine.length) lines.push('声・自分の言葉（直近' + mine.length + '回の平均）：訳 ' + average(mine, 'm') + ' → 読み ' + average(mine, 'f') + ' → 全部 ' + average(mine, 'd'));
    $('times-summary').textContent = lines.length ? lines.join('　／　') : 'まだ計測がありません。声で使うと、話し終わりから画面に出るまでの秒数がここにたまります。';
    $('times-clear').hidden = !list.length;
  }

  // ---------- asking the AI ----------
  // The wording of each request and the checks on the answer live in prompts.js.
  // onView is called with whatever part of the answer is ready, as it arrives.
  async function ask(kind, input, audio, signal, onView) {
    const code = state.lang;
    const prompt = TWPrompts.build(kind, input, { tone: state.tone, scene: state.scene, history: state.history, lang: code });
    let text;
    if (key) {
      let seen = '';
      const onText = onView ? (soFar) => {
        const view = TWPrompts.glimpse(kind, soFar, code);
        if (!view) return;
        const mark = JSON.stringify(view);
        if (mark === seen) return;
        seen = mark;
        onView(view);
      } : null;
      text = await TWEngine.chat({ provider: choice[0], key, model: choice[1], prompt, audio, signal, onText });
    } else {
      const answer = await sample(prompt, { modelTier: 'default', signal });
      text = answer && answer.text;
    }
    return TWPrompts.clean(kind, TWPrompts.parse(text), code);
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
  // Draws a part of an answer that is still arriving.
  function showPart(kind, view, timing) {
    noteTiming(timing, view);
    const out = $(kind + '-out');
    out.classList.remove('waiting');
    drawInto(out, kind, view, true);
  }
  async function run(kind) {
    if (!canAsk()) { renderStatus(); return; }
    const input = kind === 'next' ? '' : String(state[kind] || '').trim();
    if (kind !== 'next' && !input) { flash(kind === 'me' ? '言いたいことを日本語で入れてください。' : '相手の言葉を入れてください。'); return; }
    if (running[kind]) running[kind].abort();
    const control = new AbortController();
    running[kind] = control;
    const timing = newTiming(now(), '押してから', 0);
    setBusy(kind, true);
    try {
      const result = await ask(kind, input, null, control.signal, (view) => showPart(kind, view, timing));
      granted = true;
      if (kind !== 'next') lastRun[kind] = input;
      state.out[kind] = result;
      timings[kind] = closeTiming(timing, kind);
      logTiming(timings[kind], false);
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
  // Opens the connection to the AI service while the person is still talking,
  // so the request does not wait for it afterwards. Nothing is sent by this.
  function warm() {
    if (!key) return;
    try {
      const old = document.getElementById('warm');
      if (old) old.remove();
      const link = document.createElement('link');
      link.id = 'warm';
      link.rel = 'preconnect';
      link.href = choice[0] === 'google' ? 'https://generativelanguage.googleapis.com' : 'https://openrouter.ai';
      link.crossOrigin = 'anonymous';
      document.head.append(link);
    } catch (e) { /* only a speed-up */ }
  }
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
          : key ? '日本語でも相手の言葉でも。話した人を自動で見分けます。' : '使うには、下の「設定と使い方」に鍵を入れます。';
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
      }, { silenceMs: state.pause });
      warm();
      setMic('listening');
    } catch (error) {
      setMic('idle');
      flash('マイクを使えませんでした。Safari でこのページのマイクを許可してください。');
    }
  }
  async function finishVoice(verdict) {
    const stoppedAt = now();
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
    // Time is counted from when the speaker stopped, not from when the recording ended.
    const wait = take.tailMs || 0;
    const timing = newTiming(stoppedAt - wait, '話し終わりから', wait);
    const out = $('voice-out');
    const filler = fillerCard();
    out.replaceChildren();
    if (filler) out.append(filler);
    out.append(el('p', 'thinking', '考えています…'));
    try {
      let result = await ask('voice', '', take.base64, control.signal, (view) => showPart('voice', view, timing));
      granted = true;
      if (result.speaker === 'none') {
        out.replaceChildren();
        flash('聞き取れませんでした。もう一度お願いします。');
      } else {
        if (result.speaker === 'them' && result.other) {
          // The other person spoke a different language: switch to it and ask for replies in it.
          const heard = result;
          setLanguage(result.other, { quiet: true });
          flash('相手の言葉が' + entryOf(result.other)[1] + 'のようなので、切り替えました。');
          if (heard.heard) {
            try {
              const again = await ask('them', heard.heard, null, control.signal, (view) => showPart('voice', Object.assign({ speaker: 'them' }, view), timing));
              result = Object.assign({ speaker: 'them', other: '' }, again);
            } catch (error) { result = heard; }
          }
        }
        state.out.voice = result;
        timings.voice = closeTiming(timing, result.speaker === 'me' ? 'me' : 'them');
        logTiming(timings.voice, true);
        if (result.speaker === 'me') remember('me', result.main.zh, result.main.ja);
        else remember('them', result.heard, result.ja);
        renderOut('voice');
      }
    } catch (error) {
      const message = control.signal.aborted ? '時間がかかりすぎました。もう一度押してください。' : errorText(error);
      out.replaceChildren(el('p', 'warn', message));
    } finally {
      clearTimeout(timeout);
      running.voice = null;
      setBusy('voice', false);
      setMic('idle');
    }
  }

  // ---------- rendering ----------
  const EXAMPLE = { ja: 'もう一度、ゆっくりお願いします', line: '請=qing3/再說=zai4 shuo1/一次=yi2 ci4/，/慢一點=man4 yi4 dian3/。' };
  const KANA_NOTE = 'このカタカナは AI が付けた目安で、照合していません。「音を聞く」でも確かめてください。';
  function drawMine(out, data, said, partial) {
    if (said) {
      const box = el('div', 'meaning mine');
      box.append(el('span', 'tag', '自分の言葉'), el('p', 'heard', said));
      out.append(box);
    }
    if (data.main) out.append(phraseCard(data.main, { partial }));
    if (data.alt) out.append(phraseCard(data.alt, { label: '短い言い方', partial }));
    if (partial) out.append(el('p', 'thinking', data.main ? '続きを書いています…' : '訳しています…'));
    else if (isKana(data.main)) out.append(el('p', 'hint', KANA_NOTE));
  }
  function drawTheirs(out, data, partial) {
    if (data.ja || data.heard || !partial) {
      const meaning = el('div', 'meaning');
      meaning.append(el('span', 'tag', '相手の意味'));
      meaning.append(el('p', 'big', data.ja || (partial ? '…' : '（意味を出せませんでした）')));
      if (data.heard) {
        const heard = el('p', 'heard', data.heard);
        heard.lang = tagOf(data.other || state.lang);
        heard.dir = 'auto';
        meaning.append(heard);
      }
      if (data.unsure) meaning.append(el('p', 'warn', '聞き取りがあやしいです。もう一度言ってもらうか、書いてもらってください。'));
      out.append(meaning);
    }
    const replies = data.replies || [];
    if (replies.length) out.append(el('h3', null, '返事の候補'));
    for (const reply of replies) out.append(phraseCard(reply, { label: reply.label || '候補', partial }));
    if (partial) out.append(el('p', 'thinking', replies.length ? '続きを書いています…' : '返事の候補を書いています…'));
    else if (!replies.length) out.append(el('p', 'warn', '返事の候補を出せませんでした。もう一度押してください。'));
    else if (isKana(replies[0])) out.append(el('p', 'hint', KANA_NOTE));
  }
  function drawInto(out, kind, data, partial) {
    out.replaceChildren();
    if (kind === 'voice') {
      if (data.speaker === 'me') drawMine(out, data, data.said, partial);
      else if (data.speaker === 'them') drawTheirs(out, data, partial);
      return;
    }
    if (kind === 'me') { drawMine(out, data, '', partial); return; }
    if (kind === 'them') { drawTheirs(out, data, partial); return; }
    const replies = data.replies || [];
    for (const reply of replies) out.append(phraseCard(reply, { label: reply.label || '候補', partial }));
    if (partial) out.append(el('p', 'thinking', '続きを書いています…'));
    else if (isKana(replies[0])) out.append(el('p', 'hint', KANA_NOTE));
  }
  function renderOut(kind) {
    const out = $(kind + '-out');
    const data = state.out[kind];
    out.replaceChildren();
    if (!data) {
      if (kind === 'me' && state.lang === 'zh-TW') {
        const parsed = TWKana.parseLine(EXAMPLE.line);
        out.append(phraseCard({ ja: EXAMPLE.ja, zh: parsed.zh, chunks: parsed.chunks }, { label: '例', example: true }));
      }
      return;
    }
    drawInto(out, kind, data, false);
    if (timings[kind]) out.append(el('p', 'hint timing', timingText(timings[kind])));
    out.append(rateBar(kind));
  }
  function renderHistory() {
    const box = $('history');
    box.replaceChildren();
    $('history-wrap').hidden = !state.history.length;
    for (const turn of state.history) {
      const item = el('li', turn.who);
      item.append(el('span', 'who', turn.who === 'me' ? '自分' : '相手'));
      const zh = el('span', 'said', turn.zh);
      zh.lang = tagOf(state.lang);
      zh.dir = 'auto';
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
      list.append(phraseCard({ ja, zh: parsed.zh, chunks: parsed.chunks, lang: 'zh-TW' }));
    }
  }
  function renderTab() {
    for (const name of ['talk', 'book']) {
      $('view-' + name).hidden = state.tab !== name;
      $('tab-' + name).setAttribute('aria-selected', String(state.tab === name));
    }
  }

  // ---------- the other person's language ----------
  function renderLanguage() {
    const entry = entryOf(state.lang);
    const name = entry[1];
    const mandarin = entry[4] === 'pinyin';
    $('lang').value = entry[0];
    $('route-name').textContent = name + 'で話す';
    $('hero-body').textContent = '日本語で話すと、' + name + 'とカタカナの読みに。相手に話してもらうと、日本語の意味と返事の候補が3つ出ます。';
    const notice = $('notice');
    notice.textContent = NOTICE[entry[0]] || NOTICE.en;
    notice.lang = NOTICE[entry[0]] ? tagOf(entry[0]) : 'en';
    notice.dir = 'auto';
    $('me-go').textContent = name + 'にする';
    const prompter = $('them-ask');
    prompter.textContent = entry[0] === 'zh-TW' ? '請對著手機說話' : entry[0] === 'zh-CN' ? '请对着手机说话' : '';
    prompter.lang = tagOf(entry[0]);
    const area = $('them-text');
    area.placeholder = entry[0] === 'zh-TW' ? '請說話，或在這裡輸入' : entry[0] === 'zh-CN' ? '请说话，或在这里输入' : name + 'で入力';
    area.lang = tagOf(entry[0]);
    area.dir = 'auto';
    $('them-hint').textContent = 'キーボードを' + (entry[0] === 'zh-TW' ? '中国語（繁体字）' : name) + 'に切り替えて、マイクのキーで相手に話してもらいます。';
    $('lang-note').textContent = mandarin
      ? '読みは、このページの変換表で付けます。'
      : '読みは AI が付ける目安です。台湾華語と中国語以外は、まだ照合の仕組みがありません。';
  }
  // Changing language starts a new conversation: the old lines are in another language.
  function setLanguage(code, options) {
    const entry = TWPrompts.lang(code);
    if (!entry || entry[0] === state.lang) return;
    state.lang = entry[0];
    state.history = [];
    state.out = { voice: null, me: null, them: null, next: null };
    for (const kind of ['voice', 'me', 'them', 'next']) timings[kind] = null;
    state.them = '';
    lastRun.me = '';
    lastRun.them = '';
    savePrefs();
    renderLanguage();
    renderHistory();
    $('them-text').value = '';
    for (const kind of ['me', 'them', 'next']) renderOut(kind);
    if (!(options && options.quiet)) renderOut('voice');
  }

  function renderControls() {
    $('me-text').value = state.me;
    $('them-text').value = state.them;
    $('auto').checked = state.auto;
    $('tone-polite').checked = state.tone !== 'friend';
    $('tone-friend').checked = state.tone === 'friend';
    $('pause').value = String(state.pause);
    $('field').checked = state.field;
    renderField();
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
    const langs = $('lang');
    if (!langs.options.length) {
      for (const entry of LANGS) {
        const option = el('option', null, entry[1]);
        option.value = entry[0];
        langs.append(option);
      }
    }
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
      warm();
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
      if (TWPrompts.lang(saved.lang)) state.lang = saved.lang;
      if (Array.isArray(saved.history)) state.history = saved.history.filter((h) => h && typeof h.zh === 'string').slice(-8);
      if (saved.out && typeof saved.out === 'object') {
        for (const name of ['voice', 'me', 'them', 'next']) if (saved.out[name]) state.out[name] = saved.out[name];
      }
    }
    if (hot && typeof hot.snapshot === 'function') hot.snapshot(() => state);
    document.body.classList.toggle('hosted', hosted);

    renderControls();
    renderLanguage();
    renderScene();
    renderBook();
    renderTab();
    renderHistory();
    for (const kind of ['voice', 'me', 'them', 'next']) renderOut(kind);
    renderStatus();
    renderVoice();
    renderTimes();

    watch('me');
    watch('them');
    $('mic').addEventListener('click', micTap);
    $('next-go').addEventListener('click', () => run('next'));
    $('lang').addEventListener('change', (event) => setLanguage(event.target.value));
    $('auto').addEventListener('change', (event) => { state.auto = event.target.checked; savePrefs(); });
    $('pause').addEventListener('change', (event) => {
      const value = Number(event.target.value);
      if (PAUSES.includes(value)) { state.pause = value; savePrefs(); }
    });
    $('field').addEventListener('change', (event) => {
      state.field = event.target.checked;
      savePrefs();
      for (const slot of ['voice', 'me', 'them', 'next']) renderOut(slot);
    });
    $('field-clear').addEventListener('click', () => {
      try { localStorage.removeItem('tw-talk-field'); } catch (e) { /* ignore */ }
      for (const slot of ['voice', 'me', 'them', 'next']) { if (shown[slot]) shown[slot].rated = ''; renderOut(slot); }
      renderField();
      flash('記録を消しました。');
    });
    $('field-copy').addEventListener('click', () => {
      const lines = ['日時,結果,秒,種類,声,言語,AI'].concat(readField().map((row) => [new Date(row.at).toISOString(), row.o, row.s, row.k, row.v, row.lang, row.ai].join(',')));
      (navigator.clipboard ? navigator.clipboard.writeText(lines.join('\n')) : Promise.reject(new Error('no clipboard')))
        .then(() => flash('記録をコピーしました。'), () => flash('コピーできませんでした。'));
    });
    $('times-clear').addEventListener('click', () => {
      try { localStorage.removeItem('tw-talk-times'); } catch (e) { /* ignore */ }
      renderTimes();
      flash('計測を消しました。');
    });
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
      for (const kind of ['voice', 'me', 'them', 'next']) timings[kind] = null;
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

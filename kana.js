// Pinyin with a tone digit -> katakana reading guide for Taiwan Mandarin.
// Follows the reading style already used on the Taiwan pointing cards:
// unaspirated initials are written voiced (b=バ, d=ダ, g=ガ, zh/j=ジ),
// -n and -ng both end in ン, and a neutral tone is written short.
const TWKana = (() => {
  // Each row: the initial combined with a, i, u, e, o.
  const ROWS = {
    b: ['バ', 'ビ', 'ブ', 'ベ', 'ボ'], p: ['パ', 'ピ', 'プ', 'ペ', 'ポ'],
    m: ['マ', 'ミ', 'ム', 'メ', 'モ'], f: ['ファ', 'フィ', 'フ', 'フェ', 'フォ'],
    d: ['ダ', 'ディ', 'ドゥ', 'デ', 'ド'], t: ['タ', 'ティ', 'トゥ', 'テ', 'ト'],
    n: ['ナ', 'ニ', 'ヌ', 'ネ', 'ノ'], l: ['ラ', 'リ', 'ル', 'レ', 'ロ'],
    g: ['ガ', 'ギ', 'グ', 'ゲ', 'ゴ'], k: ['カ', 'キ', 'ク', 'ケ', 'コ'],
    h: ['ハ', 'ヒ', 'フ', 'ヘ', 'ホ'],
    zh: ['ジャ', 'ジ', 'ジュ', 'ジェ', 'ジョ'], ch: ['チャ', 'チ', 'チュ', 'チェ', 'チョ'],
    sh: ['シャ', 'シ', 'シュ', 'シェ', 'ショ'], r: ['ラ', 'リ', 'ル', 'レ', 'ロ'],
    z: ['ザ', 'ズィ', 'ズ', 'ゼ', 'ゾ'], c: ['ツァ', 'ツィ', 'ツ', 'ツェ', 'ツォ'],
    s: ['サ', 'スィ', 'ス', 'セ', 'ソ'],
    j: ['ジャ', 'ジ', 'ジュ', 'ジェ', 'ジョ'], q: ['チャ', 'チ', 'チュ', 'チェ', 'チョ'],
    x: ['シャ', 'シ', 'シュ', 'シェ', 'ショ'],
  };

  // Syllables with no initial, or written with y / w.
  const WHOLE = {
    a: 'アー', ai: 'アイ', an: 'アン', ang: 'アン', ao: 'アオ', e: 'アー', ei: 'エイ',
    en: 'エン', eng: 'オン', er: 'アル', o: 'オー', ou: 'オウ',
    ya: 'ヤー', yao: 'ヤオ', yan: 'イエン', yang: 'ヤン', ye: 'イエ', yi: 'イー',
    yin: 'イン', ying: 'イン', yo: 'ヨー', yong: 'ヨン', you: 'ヨウ', yu: 'ユイ',
    yuan: 'ユエン', yue: 'ユエ', yun: 'ユン',
    wa: 'ワー', wai: 'ワイ', wan: 'ワン', wang: 'ワン', wei: 'ウェイ', wen: 'ウェン',
    weng: 'ウォン', wo: 'ウォ', wu: 'ウー',
  };

  function build(initial, final) {
    const row = ROWS[initial];
    if (!row) return null;
    const [A, I, U, E, O] = row;
    const jqx = initial === 'j' || initial === 'q' || initial === 'x';
    const zcs = initial === 'z' || initial === 'c' || initial === 's';
    const h = initial === 'h';
    switch (final) {
      case 'a': return A + 'ー';
      case 'o': return O + 'ー';
      case 'e': return initial === 'k' ? 'クー' : initial === 'r' ? 'ルー' : A + 'ー';
      case 'ai': return A + 'イ';
      case 'ei': return E + 'イ';
      case 'ao': return A + 'オ';
      case 'ou': return O + 'ウ';
      case 'an': case 'ang': return A + 'ン';
      case 'en': return E + 'ン';
      case 'eng': case 'ong': return O + 'ン';
      case 'i': return (zcs ? U : I) + 'ー';
      case 'u': return U + 'ー';
      case 'v': return initial === 'n' ? 'ニュイ' : initial === 'l' ? 'リュイ' : U + 'イ';
      case 'ia': return initial === 'j' ? 'ジャー' : initial === 'q' ? 'チャー' : I + 'ア';
      case 'ie': return I + 'エ';
      case 'iao': return jqx ? A + 'オ' : (initial === 'd' || initial === 't') ? I + 'アオ' : I + 'ャオ';
      case 'iu': return I + 'ウ';
      case 'ian': return I + 'エン';
      case 'in': case 'ing': return I + 'ン';
      case 'iang': return jqx ? A + 'ン' : I + 'ャン';
      case 'iong': return O + 'ン';
      case 'ua': return h ? 'ホア' : U + 'ア';
      case 'uo': return U + 'オ';
      case 'uai': return h ? 'ホアイ' : U + 'アイ';
      case 'ui': return U + 'イ';
      case 'uan': case 'uang': return h ? 'ホアン' : U + 'アン';
      case 'un': return U + 'ン';
      case 've': return initial === 'n' ? 'ニュエ' : initial === 'l' ? 'リュエ' : U + 'エ';
      case 'van': return U + 'エン';
      case 'vn': return U + 'ン';
      default: return null;
    }
  }

  // "zhe4" -> { kana: "ジャー", tone: 4 }, or null when the syllable is not valid pinyin.
  function syllable(raw) {
    const text = String(raw).trim().toLowerCase()
      .replace(/u:|ü/g, 'v').replace(/[^a-z1-5]/g, '');
    const match = /^([a-z]+)([1-5])?$/.exec(text);
    if (!match) return null;
    const body = match[1];
    const tone = match[2] ? Number(match[2]) : 5;
    let kana = WHOLE[body] || null;
    if (!kana) {
      const initial = /^(zh|ch|sh)/.test(body) ? body.slice(0, 2) : body.slice(0, 1);
      let final = body.slice(initial.length);
      if (initial === 'j' || initial === 'q' || initial === 'x') {
        if (final === 'u') final = 'v';
        else if (final === 'ue') final = 've';
        else if (final === 'uan') final = 'van';
        else if (final === 'un') final = 'vn';
      } else if ((initial === 'n' || initial === 'l') && final === 'ue') {
        final = 've';
      }
      kana = build(initial, final);
    }
    if (!kana) return null;
    if (tone === 5) kana = kana.replace(/ー$/, '');
    return { kana, tone };
  }

  const HAN = /\p{Script=Han}/u;

  // chunks: [{ zh: "請問", py: ["qing3", "wen4"] }, ...]
  // Returns [{ zh, ok, sounds: [{ han, kana, tone, said }] }] where `said` is the
  // tone to pronounce after tone changes. A chunk whose syllables do not line
  // up with its characters comes back with ok = false and no sounds.
  // `sentence` is the full text with punctuation; tone changes do not cross a comma or full stop.
  function read(chunks, sentence) {
    const out = (chunks || []).map((chunk) => {
      const zh = String(chunk && chunk.zh || '');
      const hans = Array.from(zh).filter((c) => HAN.test(c));
      const py = Array.isArray(chunk && chunk.py) ? chunk.py : String(chunk && chunk.py || '').split(/\s+/).filter(Boolean);
      const sounds = py.map(syllable);
      if (!hans.length || hans.length !== sounds.length || sounds.some((s) => !s)) {
        return { zh, ok: false, sounds: [] };
      }
      return { zh, ok: true, sounds: sounds.map((s, i) => ({ han: hans[i], kana: s.kana, tone: s.tone, said: s.tone })) };
    });
    // Tone changes run across neighbouring words, and stop at a chunk that could not be read.
    let run = [];
    const flush = () => {
      for (let i = 0; i < run.length - 1; i++) {
        const now = run[i], next = run[i + 1];
        if (now.tone === 3 && next.tone === 3) now.said = 2;
        if (now.han === '不' && now.tone === 4 && next.tone === 4) now.said = 2;
      }
      run = [];
    };
    const pauses = new Set(); // number of Han characters read when a pause falls
    let seen = 0;
    for (const char of Array.from(String(sentence || ''))) {
      if (HAN.test(char)) seen++;
      else if (seen && /[，。！？、；：,.!?;:…]/.test(char)) pauses.add(seen);
    }
    let count = 0;
    for (const chunk of out) {
      if (!chunk.ok) {
        flush();
        count += Array.from(chunk.zh).filter((c) => HAN.test(c)).length;
        continue;
      }
      for (const sound of chunk.sounds) {
        run.push(sound);
        count++;
        if (pauses.has(count)) flush();
      }
    }
    flush();
    return out;
  }

  const MARK = { 1: '→', 2: '↗', 3: '低', 4: '↘', 5: '軽' };
  const TONE_NAME = { 1: '高く平らに', 2: '上げる', 3: '低く抑える', 4: '下げる', 5: '軽く短く' };

  // "請問=qing3 wen4/洗手間=xi3 shou3 jian1/在=zai4/哪裡=na3 li3/？"
  // -> { zh: "請問洗手間在哪裡？", chunks: [...] }   (pieces without "=" are shown as written)
  function parseLine(line) {
    const chunks = [];
    let zh = '';
    for (const piece of String(line).split('/')) {
      const at = piece.indexOf('=');
      if (at < 0) {
        zh += piece;
        chunks.push({ zh: piece, py: [], literal: true });
      } else {
        const word = piece.slice(0, at);
        zh += word;
        chunks.push({ zh: word, py: piece.slice(at + 1).trim().split(/\s+/) });
      }
    }
    return { zh, chunks };
  }

  return { syllable, read, parseLine, MARK, TONE_NAME };
})();

if (typeof module !== 'undefined') module.exports = TWKana;

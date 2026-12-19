// Talks to the AI service the user chose, with the key they typed into this device.
// A key is sent only to the service it belongs to.
//
// Answers are read as they arrive (streaming) when the caller gives onText, so the
// page can show the meaning and the first reply before the whole answer is written.
const TWEngine = (() => {
  // provider, model id, name on the page, note shown under the choice
  const MODELS = [
    ['google', 'gemini-helium', '無料（Google Gemini Helium）', '無料で使えます。送った声と文字は、Google が製品の改善に使います。使える回数には上限があります。'],
    ['google', 'gemini-3.5-flash-lite', '無料・最速（Gemini 3.5 Flash-Lite）', 'Google がいちばん速いとしている無料の AI です。賢さは Helium より一段下がります。送った声と文字は、Google が製品の改善に使います。'],
    ['openrouter', 'google/gemini-4-argon', '有料・最高性能（Gemini 4 Argon）', 'いちばん賢い AI です。1回数円が目安で、少し待つことがあります。'],
    ['openrouter', 'openai/gpt-6.3-astra', '有料・最高性能の別系統（GPT-6.3 Astra）', 'Argon で聞き取りが合わないときに試します。'],
    ['openrouter', 'google/gemini-4-neon', '有料・速さ優先（Gemini 4 Neon）', '返事が速い AI です。賢さは一段下がります。'],
  ];

  function fail(code, detail) {
    return Object.assign(new Error(detail || code), { code });
  }

  async function send(url, headers, body, signal) {
    try {
      return await fetch(url, {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
        body: JSON.stringify(body),
        signal,
        cache: 'no-store',
      });
    } catch (error) {
      if (signal && signal.aborted) throw fail('aborted');
      throw fail('network');
    }
  }
  async function post(url, headers, body, signal) {
    const response = await send(url, headers, body, signal);
    let data = null;
    try { data = await response.json(); } catch (e) { /* not JSON */ }
    return { response, data };
  }

  // Reads a "data: ..." event stream and hands each event's text to onData.
  async function events(response, onData, signal) {
    if (!response.body || !response.body.getReader) throw fail('no_stream');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const line = (text) => {
      const clean = text.replace(/\r$/, '');
      if (clean.startsWith('data:')) onData(clean.slice(5).trim());
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = buffer.indexOf('\n')) >= 0) {
          line(buffer.slice(0, cut));
          buffer = buffer.slice(cut + 1);
        }
      }
    } catch (error) {
      if (signal && signal.aborted) throw fail('aborted');
      throw fail('network');
    }
    if (buffer.trim()) line(buffer);
  }

  function byStatus(status, detail) {
    if (status === 401 || status === 403) return fail('bad_key', detail);
    if (status === 402) return fail('no_credit', detail);
    if (status === 429) return fail('rate_limited', detail);
    if (status === 404) return fail('model_refused', detail);
    return fail('server', detail || String(status));
  }

  // ---------- OpenRouter ----------
  function openrouterBody(options, stream) {
    const content = options.audio
      ? [{ type: 'text', text: options.prompt }, { type: 'input_audio', input_audio: { data: options.audio, format: 'wav' } }]
      : options.prompt;
    return {
      model: options.model,
      messages: [{ role: 'user', content }],
      max_tokens: 2500,
      // "low" is the least that every model offered here accepts.
      reasoning: { effort: 'low' },
      provider: { data_collection: 'deny' },
      stream,
    };
  }
  function openrouterError(response, data) {
    const detail = data && data.error ? String(data.error.message || data.error.code || '').slice(0, 200) : '';
    const status = response.ok ? Number(data && data.error && data.error.code) || 0 : response.status;
    return status === 400 ? fail('model_refused', detail) : byStatus(status, detail);
  }
  async function openrouter(options) {
    const headers = { Authorization: 'Bearer ' + options.key, 'X-Title': 'Reply Lab' };
    const url = 'https://openrouter.ai/api/v1/chat/completions';
    if (options.onText) {
      const response = await send(url, headers, openrouterBody(options, true), options.signal);
      if (!response.ok) {
        let data = null;
        try { data = await response.json(); } catch (e) { /* not JSON */ }
        throw openrouterError(response, data);
      }
      let text = '';
      let broken = null;
      await events(response, (payload) => {
        if (!payload || payload === '[DONE]') return;
        let data;
        try { data = JSON.parse(payload); } catch (e) { return; }
        if (data.error) { broken = openrouterError({ ok: true }, data); return; }
        const delta = data.choices && data.choices[0] && data.choices[0].delta;
        const piece = delta && typeof delta.content === 'string' ? delta.content : '';
        if (piece) { text += piece; options.onText(text); }
      }, options.signal);
      if (broken) throw broken;
      if (!text) throw fail('bad_output');
      return text;
    }
    const { response, data } = await post(url, headers, openrouterBody(options, false), options.signal);
    if (!response.ok || (data && data.error)) throw openrouterError(response, data);
    const message = data && data.choices && data.choices[0] && data.choices[0].message;
    let text = message && message.content;
    if (Array.isArray(text)) text = text.map((part) => (part && part.text) || '').join('');
    if (!text) throw fail('bad_output');
    return String(text);
  }

  // ---------- Google ----------
  // Models that turned down the "answer without thinking first" setting in this visit.
  const plain = {};
  function googleBody(options) {
    const parts = [{ text: options.prompt }];
    if (options.audio) parts.push({ inlineData: { mimeType: 'audio/wav', data: options.audio } });
    const generationConfig = { maxOutputTokens: 4000, responseMimeType: 'application/json' };
    // Left alone, these models think at length before a short reply (Helium's default is "high"),
    // and that thinking also uses up the output allowance. Ask for the least each model offers.
    if (!plain[options.model]) generationConfig.thinkingConfig = { thinkingLevel: LEAST[options.model] || 'low' };
    return { contents: [{ role: 'user', parts }], generationConfig };
  }
  const LEAST = { 'gemini-helium': 'minimal', 'gemini-3.5-flash-lite': 'minimal', 'gemini-3.6-flash': 'minimal', 'gemini-3.1-flash-lite': 'minimal' };
  function googleError(response, data) {
    const error = (data && data.error) || {};
    const detail = String(error.message || error.status || '').slice(0, 200);
    const status = Number(error.code) || response.status;
    // Google answers 400 both for a key it does not accept and for a request it cannot use.
    if (status === 400) return fail(/api[ _-]?key/i.test(detail) ? 'bad_key' : 'model_refused', detail);
    return byStatus(status, detail);
  }
  const partsText = (data) => {
    const candidate = data && data.candidates && data.candidates[0];
    return candidate && candidate.content && Array.isArray(candidate.content.parts)
      ? candidate.content.parts.map((part) => (part && !part.thought && part.text) || '').join('')
      : '';
  };
  // A 400 that is about the thinking setting, not about the key or the audio.
  const aboutThinking = (error) => error && error.code === 'model_refused' && /think/i.test(error.message || '');

  async function google(options) {
    const base = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(options.model);
    const headers = { 'x-goog-api-key': options.key };
    try {
      if (options.onText && !options.whole) {
        const response = await send(base + ':streamGenerateContent?alt=sse', headers, googleBody(options), options.signal);
        if (!response.ok) {
          let data = null;
          try { data = await response.json(); } catch (e) { /* not JSON */ }
          // If streaming is not offered for this model, ask for the whole answer at once.
          if (response.status === 404) return google(Object.assign({}, options, { whole: true }));
          throw googleError(response, data);
        }
        let text = '';
        let broken = null;
        await events(response, (payload) => {
          let data;
          try { data = JSON.parse(payload); } catch (e) { return; }
          if (data.error) { broken = googleError({ status: 500 }, data); return; }
          const piece = partsText(data);
          if (piece) { text += piece; options.onText(text); }
        }, options.signal);
        if (broken) throw broken;
        if (!text) throw fail('bad_output');
        return text;
      }
      const { response, data } = await post(base + ':generateContent', headers, googleBody(options), options.signal);
      if (!response.ok || (data && data.error)) {
        const status = Number(data && data.error && data.error.code) || response.status;
        // Google now treats this endpoint as its older one. If the model is not
        // offered here, ask through the newer endpoint before giving up.
        if (status === 404 && !options.retried) return googleNewer(Object.assign({}, options, { retried: true }));
        throw googleError(response, data);
      }
      const text = partsText(data);
      if (!text) throw fail('bad_output');
      return text;
    } catch (error) {
      if (error && error.code === 'no_stream' && !options.whole) return google(Object.assign({}, options, { whole: true }));
      if (aboutThinking(error) && !plain[options.model]) {
        plain[options.model] = true;
        return google(options);
      }
      throw error;
    }
  }

  async function googleNewer(options) {
    const input = [{ type: 'text', text: options.prompt }];
    if (options.audio) input.push({ type: 'audio', data: options.audio, mime_type: 'audio/wav' });
    const { response, data } = await post('https://generativelanguage.googleapis.com/v1beta/interactions',
      { 'x-goog-api-key': options.key }, { model: options.model, input }, options.signal);
    if (!response.ok || (data && data.error)) throw googleError(response, data);
    let text = data && typeof data.output_text === 'string' ? data.output_text : '';
    if (!text && data && Array.isArray(data.outputs)) {
      text = data.outputs.map((part) => (part && typeof part.text === 'string' ? part.text : '')).join('');
    }
    if (!text) throw fail('bad_output');
    return text;
  }

  // options: { provider, key, model, prompt, audio (base64 WAV, optional), signal,
  //            onText(textSoFar) optional: called as the answer arrives }
  // Resolves with the model's whole text.
  async function chat(options) {
    const run = options.provider === 'google' ? google : openrouter;
    try {
      return await run(options);
    } catch (error) {
      // A browser that cannot read the answer piece by piece still gets the whole answer.
      if (error && error.code === 'no_stream' && options.onText) return run(Object.assign({}, options, { onText: null }));
      throw error;
    }
  }

  return { MODELS, chat };
})();

if (typeof module !== 'undefined') module.exports = TWEngine;

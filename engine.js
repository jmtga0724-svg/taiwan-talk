// Talks to the AI service the user chose, with the key they typed into this device.
// A key is sent only to the service it belongs to.
const TWEngine = (() => {
  // provider, model id, name on the page, note shown under the choice
  const MODELS = [
    ['google', 'gemini-helium', '無料（Google Gemini Helium）', '無料で使えます。送った声と文字は、Google が製品の改善に使います。使える回数には上限があります。'],
    ['openrouter', 'google/gemini-4-argon', '有料・最高性能（Gemini 4 Argon）', 'いちばん賢い AI です。1回数円が目安で、少し待つことがあります。'],
    ['openrouter', 'openai/gpt-6.3-astra', '有料・最高性能の別系統（GPT-6.3 Astra）', 'Argon で聞き取りが合わないときに試します。'],
    ['openrouter', 'google/gemini-4-neon', '有料・速さ優先（Gemini 4 Neon）', '返事が速い AI です。賢さは一段下がります。'],
  ];

  function fail(code, detail) {
    return Object.assign(new Error(detail || code), { code });
  }

  async function post(url, headers, body, signal) {
    let response;
    try {
      response = await fetch(url, {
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
    let data = null;
    try { data = await response.json(); } catch (e) { /* not JSON */ }
    return { response, data };
  }

  function byStatus(status, detail) {
    if (status === 401 || status === 403) return fail('bad_key', detail);
    if (status === 402) return fail('no_credit', detail);
    if (status === 429) return fail('rate_limited', detail);
    if (status === 404) return fail('model_refused', detail);
    return fail('server', detail || String(status));
  }

  async function openrouter(options) {
    const content = options.audio
      ? [{ type: 'text', text: options.prompt }, { type: 'input_audio', input_audio: { data: options.audio, format: 'wav' } }]
      : options.prompt;
    const { response, data } = await post('https://openrouter.ai/api/v1/chat/completions',
      { Authorization: 'Bearer ' + options.key, 'X-Title': 'Taiwan talk' },
      {
        model: options.model,
        messages: [{ role: 'user', content }],
        max_tokens: 2500,
        reasoning: { effort: 'low' },
        provider: { data_collection: 'deny' },
        stream: false,
      }, options.signal);
    const detail = data && data.error ? String(data.error.message || data.error.code || '').slice(0, 200) : '';
    if (!response.ok || (data && data.error)) {
      const status = response.ok ? Number(data.error.code) || 0 : response.status;
      throw status === 400 ? fail('model_refused', detail) : byStatus(status, detail);
    }
    const message = data && data.choices && data.choices[0] && data.choices[0].message;
    let text = message && message.content;
    if (Array.isArray(text)) text = text.map((part) => (part && part.text) || '').join('');
    if (!text) throw fail('bad_output');
    return String(text);
  }

  async function google(options) {
    const parts = [{ text: options.prompt }];
    if (options.audio) parts.push({ inlineData: { mimeType: 'audio/wav', data: options.audio } });
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(options.model) + ':generateContent';
    const { response, data } = await post(url, { 'x-goog-api-key': options.key },
      {
        contents: [{ role: 'user', parts }],
        generationConfig: { maxOutputTokens: 2500, responseMimeType: 'application/json' },
      }, options.signal);
    if (!response.ok || (data && data.error)) {
      const error = (data && data.error) || {};
      const detail = String(error.message || error.status || '').slice(0, 200);
      const status = Number(error.code) || response.status;
      // Google now treats this endpoint as its older one. If the model is not
      // offered here, ask through the newer endpoint before giving up.
      if (status === 404 && !options.retried) return googleNewer(Object.assign({}, options, { retried: true }));
      // Google answers 400 both for a key it does not accept and for a request it cannot use.
      if (status === 400) throw fail(/api[ _-]?key/i.test(detail) ? 'bad_key' : 'model_refused', detail);
      throw byStatus(status, detail);
    }
    const candidate = data && data.candidates && data.candidates[0];
    const text = candidate && candidate.content && Array.isArray(candidate.content.parts)
      ? candidate.content.parts.map((part) => (part && !part.thought && part.text) || '').join('')
      : '';
    if (!text) throw fail('bad_output');
    return text;
  }

  async function googleNewer(options) {
    const input = [{ type: 'text', text: options.prompt }];
    if (options.audio) input.push({ type: 'audio', data: options.audio, mime_type: 'audio/wav' });
    const { response, data } = await post('https://generativelanguage.googleapis.com/v1beta/interactions',
      { 'x-goog-api-key': options.key }, { model: options.model, input }, options.signal);
    if (!response.ok || (data && data.error)) {
      const error = (data && data.error) || {};
      const detail = String(error.message || error.status || '').slice(0, 200);
      const status = Number(error.code) || response.status;
      if (status === 400) throw fail(/api[ _-]?key/i.test(detail) ? 'bad_key' : 'model_refused', detail);
      throw byStatus(status, detail);
    }
    let text = data && typeof data.output_text === 'string' ? data.output_text : '';
    if (!text && data && Array.isArray(data.outputs)) {
      text = data.outputs.map((part) => (part && typeof part.text === 'string' ? part.text : '')).join('');
    }
    if (!text) throw fail('bad_output');
    return text;
  }

  // options: { provider, key, model, prompt, audio (base64 WAV, optional), signal }
  // Resolves with the model's text.
  function chat(options) {
    return options.provider === 'google' ? google(options) : openrouter(options);
  }

  return { MODELS, chat };
})();

if (typeof module !== 'undefined') module.exports = TWEngine;

// Talks to OpenRouter with the key the user typed into this device.
// The key goes to openrouter.ai only, in the Authorization header.
const TWEngine = (() => {
  const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

  // id, name on the page, note
  const MODELS = [
    ['google/gemini-4-argon', '最高性能（Gemini 4 Argon）', 'いちばん賢い。少し待つことがあります。'],
    ['openai/gpt-6.3-astra', '最高性能・別系統（GPT-6.3 Astra）', 'Argon で聞き取りが合わないときに。'],
    ['google/gemini-4-neon', '速さ優先（Gemini 4 Neon）', '返事が速い。賢さは一段下。'],
  ];

  function fail(code, detail) {
    return Object.assign(new Error(detail || code), { code });
  }

  // options: { key, model, prompt, audio (base64 WAV, optional), signal }
  // Resolves with the model's text.
  async function chat(options) {
    const content = options.audio
      ? [{ type: 'text', text: options.prompt }, { type: 'input_audio', input_audio: { data: options.audio, format: 'wav' } }]
      : options.prompt;
    const body = {
      model: options.model,
      messages: [{ role: 'user', content }],
      max_tokens: 2500,
      reasoning: { effort: 'low' },
      provider: { data_collection: 'deny' },
      stream: false,
    };
    let response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + options.key, 'X-Title': 'Taiwan talk' },
        body: JSON.stringify(body),
        signal: options.signal,
        cache: 'no-store',
      });
    } catch (error) {
      if (options.signal && options.signal.aborted) throw fail('aborted');
      throw fail('network');
    }
    let data = null;
    try { data = await response.json(); } catch (e) { /* not JSON */ }
    const detail = data && data.error && (data.error.message || data.error.code) ? String(data.error.message || data.error.code).slice(0, 200) : '';
    if (!response.ok || (data && data.error)) {
      const status = response.ok ? Number(data.error.code) || 0 : response.status;
      if (status === 401) throw fail('bad_key', detail);
      if (status === 402) throw fail('no_credit', detail);
      if (status === 429) throw fail('rate_limited', detail);
      if (status === 404 || status === 400) throw fail('model_refused', detail);
      throw fail('server', detail || String(status));
    }
    const message = data && data.choices && data.choices[0] && data.choices[0].message;
    let text = message && message.content;
    if (Array.isArray(text)) text = text.map((part) => (part && part.text) || '').join('');
    if (!text) throw fail('bad_output');
    return String(text);
  }

  return { MODELS, chat };
})();

if (typeof module !== 'undefined') module.exports = TWEngine;

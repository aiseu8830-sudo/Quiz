const ALLOWED_ORIGINS = new Set([
  "https://aiseu8830-sudo.github.io",
  "https://quiz-aiseu8830-3896s-projects.vercel.app",
]);

// 모델 이름 접두사로 제공자를 고른다.
// "gemini/..." -> Google AI Studio(무료 티어), "groq/..." -> Groq, 그 외 -> OpenRouter.
// 예: "gemini/gemini-3.5-flash-lite" -> Google의 "gemini-3.5-flash-lite"
const GEMINI_PREFIX = "gemini/";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GROQ_PREFIX = "groq/";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "groq/openai/gpt-oss-120b";

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://aiseu8830-sudo.github.io";
  res.setHeader("Access-Control-Allow-Origin", allowOrigin);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return res.status(403).json({ error: "Origin not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const requested = String(body.model || DEFAULT_MODEL);
    const useGemini = requested.startsWith(GEMINI_PREFIX);
    const useGroq = !useGemini && requested.startsWith(GROQ_PREFIX);
    const model = useGemini
      ? requested.slice(GEMINI_PREFIX.length)
      : (useGroq ? requested.slice(GROQ_PREFIX.length) : requested);
    const maxTokens = Math.min(Number(body.max_tokens) || 6000, 8192);

    const messages = Array.isArray(body.messages) ? body.messages.slice(0, 6) : [];

    let url;
    let headers;
    const payload = { model, messages, temperature: 0.3 };

    if (useGemini) {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY is not configured" });
      }
      url = GEMINI_URL;
      headers = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      };
      payload.max_tokens = maxTokens;
    } else if (useGroq) {
      const apiKey = process.env.GROQ_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "GROQ_API_KEY is not configured" });
      }
      url = GROQ_URL;
      headers = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      };
      payload.max_completion_tokens = maxTokens;
    } else {
      const apiKey = process.env.OPENROUTER_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "OPENROUTER_API_KEY is not configured" });
      }
      url = OPENROUTER_URL;
      headers = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        "HTTP-Referer": allowOrigin,
        "X-Title": "Study Quiz App",
      };
      payload.max_tokens = maxTokens;
    }

    if (body.json_mode) {
      payload.response_format = { type: "json_object" };
    }

    const upstream = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const text = await upstream.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = { error: { message: text.slice(0, 300) || `Upstream error (${upstream.status})` } };
    }
    if (!upstream.ok && data && !data.error) {
      data = { error: { message: `Upstream error (${upstream.status})` } };
    }
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || "Proxy error" });
  }
}

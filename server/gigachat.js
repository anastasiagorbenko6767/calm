import { randomUUID } from "node:crypto";

export function createGigaChat({ key, scope = "GIGACHAT_API_PERS", model = "GigaChat-2", fetchImpl = fetch }) {
  let token;
  let refreshing;

  async function refresh() {
    const response = await fetchImpl("https://ngw.devices.sberbank.ru:9443/api/v2/oauth", {
      method: "POST",
      headers: {
        Authorization: `Basic ${key}`,
        RqUID: randomUUID(),
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ scope }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`OAuth GigaChat: HTTP ${response.status}`);
    const { access_token, expires_at } = await response.json();
    const expiry = Number(expires_at);
    const expiresAt = expiry < 1e12 ? expiry * 1000 : expiry;
    if (!access_token || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      throw new Error("OAuth GigaChat вернул недействительный токен.");
    }
    token = { value: access_token, expiresAt };
    return token.value;
  }

  async function accessToken() {
    if (token && token.expiresAt > Date.now() + 60_000) return token.value;
    refreshing ??= refresh().finally(() => { refreshing = undefined; });
    return refreshing;
  }

  async function complete(messages, access) {
    return fetchImpl("https://api.giga.chat/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, max_tokens: 380, temperature: 0.35, top_p: 0.85 }),
      signal: AbortSignal.timeout(25_000),
    });
  }

  return async function ask(messages) {
    const access = await accessToken();
    let response = await complete(messages, access);
    if (response.status === 401) {
      if (token?.value === access) token = undefined;
      response = await complete(messages, await accessToken());
    }
    if (!response.ok) throw new Error(`GigaChat: HTTP ${response.status}`);
    const data = await response.json();
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error("GigaChat вернул пустой ответ.");
    return reply;
  };
}

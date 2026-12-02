export const TOPICS = new Set(["delivery", "pricing", "other"]);
export const MODEL_TIMEOUT_MS = 300;

export const MANUAL_REVIEW = Object.freeze({ status: "manual_review", topic: null, draft: null });
export const INVALID_INPUT = Object.freeze({ status: "invalid_input" });

/**
 * Достаёт текст заявки из сырого тела запроса.
 * Возвращает строку или null, если ввод невалиден: битый JSON,
 * не объект, нет поля text, text не строка или пустой после trim.
 */
export function parseRequestText(rawBody) {
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return null;
  const { text } = payload;
  if (typeof text !== "string" || text.trim() === "") return null;
  return text;
}

/**
 * Проверяет ответ модели. Это единственное место, где решается,
 * можно ли показывать результат AI менеджеру.
 * Возвращает { topic, draft } или null, если ответ не подходит.
 */
export function parseModelOutput(raw) {
  if (typeof raw !== "string") return null;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) return null;
  const { topic, draft } = data;
  if (typeof topic !== "string" || !TOPICS.has(topic)) return null;
  if (typeof draft !== "string" || draft.trim() === "") return null;
  return { topic, draft: draft.trim() };
}

/**
 * Вызывает модель не дольше timeoutMs. По истечении времени
 * отменяет запрос через AbortSignal и бросает ошибку.
 */
export async function callModelWithTimeout(classify, text, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("model timeout"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([classify(text, { signal: controller.signal }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Полная обработка POST /api/triage без привязки к HTTP.
 * Возвращает { httpStatus, body }.
 */
export async function triage(rawBody, { classify, timeoutMs = MODEL_TIMEOUT_MS }) {
  const text = parseRequestText(rawBody);
  if (text === null) return { httpStatus: 400, body: INVALID_INPUT };

  let raw;
  try {
    raw = await callModelWithTimeout(classify, text, timeoutMs);
  } catch {
    return { httpStatus: 200, body: MANUAL_REVIEW };
  }

  const result = parseModelOutput(raw);
  if (result === null) return { httpStatus: 200, body: MANUAL_REVIEW };
  return { httpStatus: 200, body: { status: "ready", ...result } };
}

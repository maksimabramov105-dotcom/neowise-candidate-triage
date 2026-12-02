export const TOPIC_LABELS = {
  delivery: "Доставка",
  pricing: "Цены и стоимость",
  other: "Другое",
};

export const MESSAGES = {
  loading: "Разбираем заявку…",
  manualReview:
    "AI не смог надёжно разобрать эту заявку. Прочитайте её и ответьте клиенту вручную.",
  invalidInput: "Введите текст заявки.",
  serverError: "Сервис временно недоступен. Разберите заявку вручную или попробуйте позже.",
};

/**
 * Рисует состояние страницы. view — объект с элементами:
 * status (сообщение), topic, draft, result (блок с результатом).
 * Любое состояние, кроме ready, очищает тему и черновик,
 * чтобы менеджер не отправил клиенту ответ на прошлую заявку.
 */
export function render(view, state) {
  const clear = () => {
    view.topic.textContent = "";
    view.draft.value = "";
    view.result.hidden = true;
  };

  if (state.kind === "ready") {
    view.status.textContent = "";
    view.topic.textContent = TOPIC_LABELS[state.topic] ?? state.topic;
    view.draft.value = state.draft;
    view.result.hidden = false;
    return;
  }

  clear();
  view.status.textContent =
    {
      loading: MESSAGES.loading,
      manual_review: MESSAGES.manualReview,
      invalid_input: MESSAGES.invalidInput,
    }[state.kind] ?? MESSAGES.serverError;
}

/** Переводит HTTP-ответ API в состояние для render. */
export function toState(httpStatus, body) {
  if (httpStatus === 200 && body?.status === "ready") {
    return { kind: "ready", topic: body.topic, draft: body.draft };
  }
  if (httpStatus === 200 && body?.status === "manual_review") return { kind: "manual_review" };
  if (httpStatus === 400) return { kind: "invalid_input" };
  return { kind: "error" };
}

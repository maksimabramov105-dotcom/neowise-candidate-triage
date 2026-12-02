import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "../server.mjs";
import { render, toState, MESSAGES } from "../ui.mjs";

const MANUAL = { status: "manual_review", topic: null, draft: null };

async function withServer(run, options) {
  const server = createServer(options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const post = async (body) => {
    const reply = await fetch(`http://127.0.0.1:${port}/api/triage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    return { status: reply.status, body: await reply.json() };
  };
  try {
    await run(post);
  } finally {
    server.close();
  }
}

test("корректная заявка: тема и черновик", async () => {
  await withServer(async (post) => {
    const res = await post(JSON.stringify({ text: "Когда будет доставка?" }));
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ready");
    assert.equal(res.body.topic, "delivery");
    assert.ok(res.body.draft.length > 0);
  });
});

test("невалидный ввод → 400 invalid_input", async () => {
  const cases = ["", "{", "null", "[]", "{}", '{"text":42}', '{"text":""}', '{"text":"   "}'];
  await withServer(async (post) => {
    for (const body of cases) {
      const res = await post(body);
      assert.equal(res.status, 400, `тело: ${body}`);
      assert.deepEqual(res.body, { status: "invalid_input" }, `тело: ${body}`);
    }
  });
});

test("сбои модели → 200 manual_review", async () => {
  const marks = ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"];
  await withServer(async (post) => {
    for (const mark of marks) {
      const res = await post(JSON.stringify({ text: `Где мой заказ ${mark}` }));
      assert.equal(res.status, 200, mark);
      assert.deepEqual(res.body, MANUAL, mark);
    }
  });
});

test("таймаут срабатывает примерно через 300 мс, а не через 1,2 с", async () => {
  await withServer(async (post) => {
    const started = performance.now();
    const res = await post(JSON.stringify({ text: "Срочно [timeout]" }));
    const elapsed = performance.now() - started;
    assert.deepEqual(res.body, MANUAL);
    assert.ok(elapsed >= 280 && elapsed < 800, `заняло ${Math.round(elapsed)} мс`);
  });
});

test("модель вернула не строку или null-поля → manual_review", async () => {
  const outputs = [null, 42, "null", '{"topic":"pricing"}', '{"topic":null,"draft":"x"}'];
  for (const output of outputs) {
    await withServer(
      async (post) => {
        const res = await post(JSON.stringify({ text: "Сколько стоит?" }));
        assert.deepEqual(res.body, MANUAL, String(output));
      },
      { classify: async () => output },
    );
  }
});

test("страница: manual_review стирает прошлый черновик и показывает сообщение", () => {
  const view = {
    status: { textContent: "" },
    topic: { textContent: "" },
    draft: { value: "" },
    result: { hidden: true },
  };

  render(view, toState(200, { status: "ready", topic: "pricing", draft: "Старый ответ" }));
  assert.equal(view.draft.value, "Старый ответ");
  assert.equal(view.result.hidden, false);

  render(view, toState(200, MANUAL));
  assert.equal(view.draft.value, "");
  assert.equal(view.topic.textContent, "");
  assert.equal(view.result.hidden, true);
  assert.equal(view.status.textContent, MESSAGES.manualReview);
});

test("страница: ошибка сервера и 400 тоже очищают черновик", () => {
  for (const [status, body, message] of [
    [500, { status: "server_error" }, MESSAGES.serverError],
    [400, { status: "invalid_input" }, MESSAGES.invalidInput],
  ]) {
    const view = {
      status: { textContent: "" },
      topic: { textContent: "Доставка" },
      draft: { value: "Старый ответ" },
      result: { hidden: false },
    };
    render(view, toState(status, body));
    assert.equal(view.draft.value, "");
    assert.equal(view.result.hidden, true);
    assert.equal(view.status.textContent, message);
  }
});

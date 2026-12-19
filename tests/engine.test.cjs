const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { createQuestion, Session, formatTime } = require("../engine.js");

test("the standalone script works without a module loader", () => {
  const context = {};
  runInNewContext(readFileSync(require.resolve("../engine.js"), "utf8"), context);
  const session = new context.AbacusEngine.Session({ count: 1 });
  assert.equal(session.submit(session.current.answer).status, "correct");
  assert.equal(session.done, true);
});

for (const [level, start, steps, amount] of [
  [1, [1, 9], [2, 2], [1, 5]],
  [2, [10, 59], [3, 4], [1, 9]],
  [3, [10, 99], [4, 5], [10, 49]]
]) {
  test(`level ${level} uses the right ranges and stays positive at every step`, () => {
    for (let i = 0; i < 1000; i++) {
      const { terms, answer } = createQuestion(level);
      let sum = terms[0];
      assert.ok(Number.isInteger(sum) && sum >= start[0] && sum <= start[1]);
      assert.ok(terms.length - 1 >= steps[0] && terms.length - 1 <= steps[1]);
      for (const term of terms.slice(1)) {
        assert.ok(Number.isInteger(term));
        assert.ok(Math.abs(term) >= amount[0] && Math.abs(term) <= amount[1]);
        sum += term;
        assert.ok(sum > 0);
      }
      assert.equal(sum, answer);
    }
  });
}

test("fixed rounds score skips, reset question time, and stop at the requested length", () => {
  const s = new Session({ count: 3 }, 1000);
  assert.equal(s.total, 3);
  assert.equal(s.remainingMs(1500), null);
  const first = s.current;
  assert.deepEqual(s.submit(first.answer, 2300), {
    ...first, response: first.answer, status: "correct", durationMs: 1300
  });
  assert.equal(s.submit(null, 2500).status, "skipped");
  assert.equal(s.records[1].durationMs, 200);
  assert.equal(s.submit(0, 4000).status, "incorrect");
  assert.equal(s.records[2].durationMs, 1500);
  assert.equal(s.done, true);
  assert.equal(s.current, null);
  assert.equal(s.submit(null, 5000), null);
  assert.equal(s.elapsedMs(8100), 3000);
  assert.deepEqual(s.stats(), { correct: 1, skipped: 1, incorrect: 1, answered: 2, accuracy: 33 });
});

test("timed rounds reject an answer exactly at the deadline, even without an interval", () => {
  const s = new Session({ mode: "timer", seconds: 10 }, 2000);
  assert.equal(s.total, null);
  assert.equal(s.submit(null, 3000).status, "skipped");
  assert.equal(s.submit(s.current.answer, 11999).status, "correct");
  assert.equal(s.remainingMs(11999), 1);
  assert.equal(s.submit(s.current.answer, 12000), null);
  assert.equal(s.done, true);
  assert.equal(s.current, null);
  assert.equal(s.records.length, 2);
  assert.equal(s.stats().accuracy, 50);
});

test("a late tick caps elapsed time and leaves an unfinished question unscored", () => {
  const s = new Session({ mode: "timer", seconds: 1 }, 500);
  assert.equal(s.tick(1499), false);
  assert.equal(s.tick(9500), true);
  assert.equal(s.remainingMs(9900), 0);
  assert.equal(s.elapsedMs(9900), 1000);
  assert.equal(s.submit(1, 9900), null);
  assert.deepEqual(s.stats(), { correct: 0, skipped: 0, incorrect: 0, answered: 0, accuracy: 0 });
});

test("retry rounds reuse the sums in order and start fresh", () => {
  const original = new Session({ mode: "timer", seconds: 10 }, 0);
  original.submit(0, 1000);
  original.submit(null, 1500);
  const retry = new Session({ mode: "timer", questions: original.records }, 5000);
  assert.equal(retry.mode, "questions");
  assert.equal(retry.total, 2);
  for (const { terms, answer } of original.records) {
    assert.deepEqual(retry.current, { terms, answer });
    retry.submit(answer, 18000 + retry.records.length * 1000);
  }
  assert.equal(retry.done, true);
  assert.equal(retry.stats().accuracy, 100);
  assert.equal(original.stats().accuracy, 0);
});

test("invalid settings or non-integer answers cannot corrupt a round", () => {
  for (const count of [0, 51, NaN, 1.5]) assert.throws(() => new Session({ count }), RangeError);
  for (const seconds of [0, 601, NaN, 1.5]) {
    assert.throws(() => new Session({ mode: "timer", seconds }), RangeError);
  }
  assert.throws(() => createQuestion(4), RangeError);
  assert.throws(() => new Session({ mode: "unknown" }), RangeError);
  assert.throws(() => new Session({ questions: [] }), RangeError);
  const s = new Session();
  for (const response of ["1", "", NaN, 1.5]) {
    assert.throws(() => s.submit(response), TypeError);
  }
  assert.equal(s.records.length, 0);
  assert.equal(s.total, 10);
});

test("time display uses m:ss", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(59), "0:59");
  assert.equal(formatTime(65), "1:05");
  assert.equal(formatTime(600), "10:00");
});

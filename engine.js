(() => {
  "use strict";

  const levels = {
    1: { start: [1, 9], steps: [2, 2], amount: [1, 5] },
    2: { start: [10, 59], steps: [3, 4], amount: [1, 9] },
    3: { start: [10, 99], steps: [4, 5], amount: [10, 49] }
  };

  function randomInt(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  function requireRange(value, min, max, label) {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RangeError(`${label} must be an integer from ${min} to ${max}.`);
    }
  }

  function createQuestion(level = 2) {
    requireRange(level, 1, 3, "Level");
    const rule = levels[level];
    const [min, max] = rule.amount;
    const steps = randomInt(...rule.steps);
    let answer = randomInt(...rule.start);
    const terms = [answer];
    for (let i = 0; i < steps; i++) {
      // Only subtract amounts that leave a positive running total.
      const subtract = answer > min && Math.random() < 0.5;
      const term = subtract ? -randomInt(min, Math.min(max, answer - 1)) : randomInt(min, max);
      terms.push(term);
      answer += term;
    }
    return { terms, answer };
  }

  function formatTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    return `${minutes}:${String(totalSeconds % 60).padStart(2, "0")}`;
  }

  class Session {
    constructor({ mode = "questions", level = 2, count = 10, seconds = 60, questions } = {}, nowMs = Date.now()) {
      requireRange(level, 1, 3, "Level");
      if (mode !== "questions" && mode !== "timer") {
        throw new RangeError("Unknown practice mode.");
      }

      // A retry round reuses the exact sums, without the original responses or time limit.
      if (questions != null) {
        if (!Array.isArray(questions) || !questions.length) {
          throw new RangeError("Choose at least one question to retry.");
        }
        mode = "questions";
        count = questions.length;
        this.retries = questions.map(({ terms, answer }) => ({ terms: [...terms], answer }));
      } else if (mode === "questions") {
        requireRange(count, 1, 50, "Question count");
      } else {
        requireRange(seconds, 1, 600, "Time in seconds");
      }

      this.mode = mode;
      this.level = level;
      this.total = mode === "questions" ? count : null;
      this.limitMs = mode === "timer" ? seconds * 1000 : null;
      this.startedAt = nowMs;
      this.questionStartedAt = nowMs;
      this.finishedAt = null;
      this.records = [];
      this.current = this.retries ? this.retries[0] : createQuestion(level);
    }

    get done() {
      return this.finishedAt !== null;
    }

    elapsedMs(nowMs = Date.now()) {
      const elapsed = Math.max(0, (this.finishedAt ?? nowMs) - this.startedAt);
      return this.limitMs === null ? elapsed : Math.min(elapsed, this.limitMs);
    }

    remainingMs(nowMs = Date.now()) {
      return this.limitMs === null ? null : this.limitMs - this.elapsedMs(nowMs);
    }

    tick(nowMs = Date.now()) {
      // Intervals can be throttled in background tabs. Always check the actual deadline.
      if (!this.done && this.remainingMs(nowMs) === 0) {
        this.finishedAt = this.startedAt + this.limitMs;
        this.current = null;
      }
      return this.done;
    }

    submit(response, nowMs = Date.now()) {
      if (this.tick(nowMs)) return null;
      if (response !== null && !Number.isSafeInteger(response)) {
        throw new TypeError("Enter a whole number or skip the question.");
      }

      const { terms, answer } = this.current;
      const status = response === null ? "skipped" : response === answer ? "correct" : "incorrect";
      const record = {
        terms, answer, response, status,
        durationMs: Math.max(0, nowMs - this.questionStartedAt)
      };
      this.records.push(record);

      if (this.records.length === this.total) {
        this.current = null;
        this.finishedAt = nowMs;
      } else {
        this.questionStartedAt = nowMs;
        this.current = this.retries ? this.retries[this.records.length] : createQuestion(this.level);
      }
      return record;
    }

    stats() {
      const counts = { correct: 0, incorrect: 0, skipped: 0 };
      for (const record of this.records) counts[record.status]++;
      const total = this.records.length;
      return {
        ...counts,
        answered: counts.correct + counts.incorrect,
        accuracy: total ? Math.round(100 * counts.correct / total) : 0
      };
    }
  }

  globalThis.AbacusEngine = { createQuestion, Session, formatTime };
  if (typeof module !== "undefined" && module.exports) module.exports = globalThis.AbacusEngine;
})();

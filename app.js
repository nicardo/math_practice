(() => {
  "use strict";

  const { Session, formatTime } = window.AbacusEngine;
  const $ = id => document.getElementById(id);
  const settings = $("settings");
  const dialog = $("infoDialog");
  const historyKey = "abacus.history.v1";
  const soundKey = "abacus.sound.v1";
  const statuses = { correct: "Correct", incorrect: "Incorrect", skipped: "Skipped" };

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function show(section) {
    for (const id of ["setup", "practice", "results"]) $(id).hidden = id !== section;
    const practicing = section === "practice";
    $("clockBox").hidden = $("openPause").hidden = !practicing;
    $("openHistory").hidden = $("openHelp").hidden = practicing;
    $("headerLevel").textContent = "Level " + (section === "setup" ? settings.elements.level.value : session.level);
    window.scrollTo(0, 0);
    if (section === "setup") $("welcome").focus({ preventScroll: true });
    if (section === "results") $("resultHeading").focus({ preventScroll: true });
  }

  // A session still works if the browser has disabled local storage.
  let persistent = true;
  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      persistent = false;
    }
  }

  let history = read(historyKey, []);
  if (!Array.isArray(history)) history = [];
  let sound = read(soundKey, true);
  let audio;
  function updateSoundButton() {
    $("toggleSound").setAttribute("aria-pressed", String(sound));
    $("toggleSound").title = sound ? "Mute sounds" : "Enable sounds";
    $("toggleSound").querySelector("use").setAttribute("href", sound ? "#sound" : "#silent");
  }

  function chime(notes) {
    if (!sound || !window.AudioContext) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === "suspended") audio.resume().catch(() => {});
      notes.forEach((pitch, i) => {
        const start = audio.currentTime + i * 0.095;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.frequency.value = pitch;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.065, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.25);
      });
    } catch {
      // Silent playback is fine on devices that block Web Audio.
    }
  }
  $("toggleSound").onclick = () => {
    sound = !sound;
    save(soundKey, sound);
    updateSoundButton();
    chime([523, 659]);
  };

  function whole(input) {
    const text = input.value.trim();
    return /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : NaN;
  }

  function timeLimit() {
    const minutes = whole($("minutes"));
    const seconds = whole($("seconds"));
    return seconds < 60 ? minutes * 60 + seconds : NaN;
  }

  function refreshSettings() {
    const timed = settings.elements.mode.value === "timer";
    $("headerLevel").textContent = "Level " + settings.elements.level.value;
    $("setupTitle").textContent = timed ? "Timer Mode Setup" : "Question Mode Setup";
    for (const radio of settings.elements.mode) {
      radio.closest("label").querySelector(".select-mode span").textContent = radio.checked ? "Selected" : "Select Mode";
    }
    $("timerOptions").hidden = !timed;
    $("questionOptions").hidden = timed;
    $("settingsError").textContent = "";
    const value = timed ? timeLimit() : whole($("count"));
    const group = timed ? $("timerOptions") : $("questionOptions");
    const [minus, plus] = group.querySelectorAll("button");
    minus.disabled = value === 1;
    plus.disabled = value === (timed ? 600 : 50);
  }

  settings.oninput = refreshSettings;
  for (const input of settings.querySelectorAll("input[type=text]")) {
    input.onfocus = () => input.select();
  }
  for (const button of settings.querySelectorAll("[data-step]")) {
    button.onclick = () => {
      const step = Number(button.dataset.step);
      if (Math.abs(step) === 1) {
        $("count").value = Math.min(50, Math.max(1, (whole($("count")) || 0) + step));
      } else {
        const value = Math.min(600, Math.max(1, (timeLimit() || 0) + step));
        [$("minutes").value, $("seconds").value] = formatTime(value).split(":");
      }
      refreshSettings();
    };
  }

  settings.onsubmit = event => {
    event.preventDefault();
    const mode = settings.elements.mode.value;
    const level = Number(settings.elements.level.value);
    const count = whole($("count"));
    const seconds = timeLimit();
    if (mode === "questions" && !(count >= 1 && count <= 50)) {
      $("settingsError").textContent = "Enter a whole number from 1 to 50.";
      $("count").focus();
    } else if (mode === "timer" && !(seconds >= 1 && seconds <= 600)) {
      $("settingsError").textContent = "Set 0:01 to 10:00, using 0–59 for seconds.";
      $("minutes").focus();
    } else {
      start({ mode, level, count, seconds });
    }
  };

  let session;
  let options;
  let timer;
  let pausedAt = null;
  let pauseLength = 0;
  let lastSubmission = -Infinity;

  // Keep time advancing in background tabs, but exclude deliberate pauses.
  const now = () => (pausedAt ?? Date.now()) - pauseLength;
  const isPlaying = () => session && !session.done && pausedAt === null;

  function start(config) {
    clearInterval(timer);
    pausedAt = null;
    pauseLength = 0;
    lastSubmission = -Infinity;
    options = config;
    session = new Session(config, now());
    $("terms").style.setProperty("--lines", [0, 3, 5, 6][session.level]);
    $("feedback").textContent = "";
    $("progress").replaceChildren();
    $("clockBox").title = session.total ? "Time elapsed" : "Time remaining";
    show("practice");
    renderQuestion();
    updateClock();
    timer = setInterval(updateClock, 100);
    chime([523, 659]);
  }

  function updateClock() {
    if (!isPlaying()) return;
    const time = now();
    if (session.tick(time)) {
      finish();
      return;
    }
    const left = session.remainingMs(time);
    const seconds = left === null ? Math.floor(session.elapsedMs(time) / 1000) : Math.ceil(left / 1000);
    $("time").textContent = formatTime(seconds);
    $("clockBox").classList.toggle("urgent", left !== null && left <= 10000);
  }
  document.addEventListener("visibilitychange", updateClock);
  window.addEventListener("pageshow", updateClock);

  function updateProgress() {
    const { records, total } = session;
    const progress = $("progress");
    const count = total ?? records.length + 1;
    progress.classList.toggle("compact", count > 10);
    while (progress.childElementCount < count) {
      const mark = element("span", progress.childElementCount + 1);
      mark.setAttribute("role", "listitem");
      progress.append(mark);
    }
    const index = records.length;
    if (index) {
      const previous = progress.children[index - 1];
      const { status } = records[index - 1];
      previous.className = status;
      previous.removeAttribute("aria-current");
      previous.setAttribute("aria-label", "Question " + index + ", " + statuses[status]);
      previous.title = statuses[status];
    }
    const current = progress.children[index];
    current.className = "current";
    current.setAttribute("aria-current", "step");
    current.title = "Current question";
    revealCurrentNumber();
  }

  function revealCurrentNumber() {
    if (!isPlaying()) return;
    const progress = $("progress");
    const current = progress.querySelector(".current");
    if (!current) return;
    // Keep the active number visible without moving the answer field.
    const mark = current.getBoundingClientRect();
    const panel = progress.getBoundingClientRect();
    if (mark.top < panel.top) progress.scrollTop += mark.top - panel.top;
    if (mark.bottom > panel.bottom) progress.scrollTop += mark.bottom - panel.bottom;
    if (mark.left < panel.left) progress.scrollLeft += mark.left - panel.left;
    if (mark.right > panel.right) progress.scrollLeft += mark.right - panel.right;
  }
  window.addEventListener("resize", revealCurrentNumber);

  function renderQuestion() {
    const { records, total, current } = session;
    const index = records.length;
    $("questionTitle").textContent = "Question " + (index + 1) + (total ? " of " + total : "");
    $("nextButton").querySelector("span").textContent = index + 1 === total ? "Finish" : "Next";
    $("score").textContent = session.stats().correct + " correct";
    updateProgress();
    $("terms").replaceChildren(...current.terms.map((term, i) => {
      const line = element("div");
      if (i) line.append(element("span", term > 0 ? "+" : "−", term < 0 ? "negative" : ""));
      line.append(String(Math.abs(term)));
      return line;
    }));
    $("answerError").textContent = "";
    $("answer").value = "";
    $("answer").focus();
  }

  function submit(skip) {
    if (!isPlaying()) return;
    const time = now();
    if (session.tick(time)) return finish();
    if (time - lastSubmission < 250) return;
    const response = skip ? null : whole($("answer"));
    if (!skip && !Number.isSafeInteger(response)) {
      $("answerError").textContent = "Enter a whole number or choose Skip.";
      $("answer").focus();
      return;
    }
    lastSubmission = time;
    const record = session.submit(response, time);
    if (session.done) return finish();
    $("feedback").textContent = record.status === "correct"
      ? "Correct!" : statuses[record.status] + " · Answer " + record.answer;
    $("feedback").className = record.status;
    if (!skip) chime(record.status === "correct" ? [659, 880] : [294, 247]);
    renderQuestion();
  }

  $("answerForm").onsubmit = event => {
    event.preventDefault();
    submit(false);
  };
  $("answer").onkeydown = event => {
    if (event.key === "Enter" && event.repeat) event.preventDefault();
  };
  $("answer").oninput = () => { $("answerError").textContent = ""; };
  $("skipButton").onclick = () => submit(true);
  $("homeButton").onclick = () => openDialog("pauseBody", "Return home?");

  function review(record, index) {
    const row = element("li");
    const sum = record.terms.map((term, i) => {
      const sign = !i ? "" : term < 0 ? " − " : " + ";
      return sign + Math.abs(term);
    }).join("");
    const response = record.response === null ? "Skipped" : "You entered " + record.response;
    row.append(
      element("strong", sum + " = " + record.answer),
      element("span", statuses[record.status], record.status),
      element("small", "Q" + (index + 1) + " · " + response),
      element("small", (record.durationMs / 1000).toFixed(1) + " s")
    );
    return row;
  }

  const misses = () => session.records.filter(item => item.status !== "correct");
  function finish() {
    clearInterval(timer);
    const stats = session.stats();
    const total = session.records.length;
    const duration = formatTime(Math.round(session.elapsedMs() / 1000));
    const perfect = total && stats.correct === total;
    $("resultHeading").textContent = perfect ? "Perfect Round!" : session.total ? "Practice Complete!" : "Time’s up!";
    $("resultSummary").textContent = total
      ? stats.answered + " answered · " + stats.incorrect + " incorrect · Level " + session.level
      : "No answers yet. Try again or choose a longer timer.";
    $("accuracy").textContent = total ? stats.accuracy + "%" : "–";
    $("correct").textContent = stats.correct;
    $("skipped").textContent = stats.skipped;
    $("duration").textContent = duration;
    $("retry").hidden = total === stats.correct;
    $("retry").textContent = "Retry Missed Questions (" + (total - stats.correct) + ")";
    $("reviewList").replaceChildren(...session.records.map(review));
    $("reviewList").parentElement.hidden = !total;
    show("results");
    chime(perfect ? [523, 659, 784, 1047] : [523, 659, 784]);
    if (total) {
      const mode = options.questions ? "Retry" : session.total ? "Questions" : "Timer";
      history.unshift({
        mode, date: Date.now(), level: session.level, duration, total,
        correct: stats.correct, accuracy: stats.accuracy
      });
      history = history.slice(0, 20);
      save(historyKey, history);
    }
  }
  $("retry").onclick = () => start({ questions: misses(), level: session.level });
  $("again").onclick = () => start(options);
  $("change").onclick = () => show("setup");

  function displayHistory() {
    $("clearHistory").hidden = !history.length;
    $("clearHistory").textContent = "Clear history";
    $("storageNote").textContent = persistent
      ? "Your last 20 rounds are saved only in this browser."
      : "Storage is unavailable. History will reset when you reload.";
    $("sessions").replaceChildren(...history.map(entry => {
      const row = element("article");
      const date = new Date(entry.date).toLocaleString(undefined, {
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
      });
      row.append(
        element("strong", entry.mode + " · Level " + entry.level),
        element("strong", entry.correct + "/" + entry.total + " · " + entry.accuracy + "%"),
        element("small", date),
        element("small", entry.duration)
      );
      return row;
    }));
    if (!history.length) $("sessions").append(element("p", "Complete your first round to see your results here."));
  }
  $("clearHistory").onclick = () => {
    if ($("clearHistory").textContent === "Clear history") {
      $("clearHistory").textContent = "Confirm clear history";
      return;
    }
    history = [];
    save(historyKey, history);
    displayHistory();
  };

  function openDialog(section, title) {
    if (isPlaying()) {
      updateClock();
      if (session.done) return;
      pausedAt = Date.now();
    }
    for (const id of ["historyBody", "instructions", "levelGuide", "pauseBody"]) {
      $(id).hidden = id !== section;
    }
    $("dialogTitle").textContent = title;
    dialog.showModal();
  }
  dialog.onclose = () => {
    if (pausedAt !== null) {
      pauseLength += Date.now() - pausedAt;
      pausedAt = null;
      $("answer").focus();
      updateClock();
    }
  };
  $("openHistory").onclick = () => {
    displayHistory();
    openDialog("historyBody", "Practice history");
  };
  $("openPause").onclick = () => openDialog("pauseBody", "Practice paused");
  $("openHelp").onclick = () => openDialog("instructions", "How to play");
  $("levelInfo").onclick = () => openDialog("levelGuide", "Difficulty levels");
  $("dismiss").onclick = $("resume").onclick = () => dialog.close();
  $("quit").onclick = () => {
    clearInterval(timer);
    pausedAt = null;
    session = null;
    dialog.close();
    show("setup");
  };
  $("brand").onclick = event => {
    event.preventDefault();
    if (isPlaying()) $("openPause").click();
    else show("setup");
  };

  updateSoundButton();
  refreshSettings();
})();

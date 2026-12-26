// Shared by every course. Course settings are in site.js and questions in data.js.
const LESSONS = 14,
  EXAM = 14, // days[14] is the mock exam question bank
  PAPERS = 10,
  SIZE = 36;
const $ = (s) => document.querySelector(s);

/* ---------- Saved progress ---------- */
let stored = null, // the text this tab last read or wrote
  cannotSave = false;
function load() {
  let old = {};
  try {
    stored = localStorage.getItem(site.key);
    old = JSON.parse(stored) || {};
  } catch {}
  if (old.v !== 2 && site.migrate) old = site.migrate(old, days);
  if (typeof old.done === "number")
    old.done = Object.fromEntries(
      Array.from({ length: Math.min(old.done, LESSONS) }, (_, i) => [i, true]),
    );
  if (!old.history) old.history = old.last ? [tally(old.last)] : [];
  if (old.last) old.recent = { ...old.last };
  delete old.last;
  delete old.papers;
  const s = { done: {}, steps: {}, runs: {}, miss: [], exams: {}, ok: {}, later: {}, cards: {}, days: {}, ruby: true, en: true, examEn: false, ...old, v: 2 };
  for (const e of Object.values(s.exams)) e.at ||= Date.now();
  // Lessons can grow: extend unfinished ones without changing saved answers.
  for (let d = 0; d < LESSONS; d++) {
    const r = s.runs[d];
    for (let i = 0; r && i < days[d].q.length; i++)
      if (!r.ids.includes(d + "-" + i)) {
        r.ids.push(d + "-" + i);
        r.orders.push(shuffle([1, 2, 3]));
      }
  }
  return s;
}
function save() {
  const text = JSON.stringify(state);
  if (text === stored) {
    cannotSave = false;
    return;
  }
  try {
    localStorage.setItem(site.key, text);
    stored = text;
    cannotSave = false;
  } catch {
    cannotSave = true;
  }
}
// Another tab changed the progress: use the newer copy instead of overwriting it.
function sync() {
  try {
    if (cannotSave || localStorage.getItem(site.key) === stored) return;
  } catch {
    return;
  }
  state = load();
  render();
}

/* ---------- Questions and exams ---------- */
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const question = (id) => {
  const [d, i] = id.split("-");
  return days[d].q[i];
};
const rules = (paper) => (paper === "full" ? site.full : site.exam);
const total = (paper) => rules(paper).sections.reduce((n, s) => n + s.n, 0);
// Ten fixed exams. Questions that share answer choices always land in different exams.
function paperIds(paper) {
  if (paper === "full") return days[15].q.map((_, i) => "15-" + i);
  return Array.from(
    { length: SIZE },
    (_, q) => EXAM + "-" + (((paper - (q % 3) + PAPERS) % PAPERS) * SIZE + q),
  );
}
function tally(r) {
  let start = 0;
  return rules(r.paper).sections.map((s) => {
    const n = r.ids.slice(start, start + s.n).filter((_, i) => r.answers[start + i] === 1).length;
    start += s.n;
    return n;
  });
}
const passed = (scores, paper) => rules(paper).sections.every((s, i) => scores[i] >= s.pass);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const examName = (paper) =>
  paper === "full" ? "Full-length exam" : paper == null ? "Earlier mock exam" : "Mock exam " + (paper + 1);

let state = load();
let deck = null,
  shown = false,
  onlyWrong = true,
  before = "";

const nextDay = () => {
  for (let d = 0; d < LESSONS; d++) if (!state.done[d]) return d;
  return -1;
};
const doneCount = () => Object.keys(state.done).length;

// Three questions can share the same choices. Keep them apart, or the last answer is free.
function spread(d) {
  const seen = {},
    turns = [],
    words = [];
  days[d].q.forEach((q, i) => {
    const id = d + "-" + i;
    if (i >= days[d].terms) return words.push(id);
    const group = q.slice(1, 4).map((o) => o[0]).sort().join("|");
    seen[group] = (seen[group] ?? -1) + 1;
    (turns[seen[group]] ||= []).push(id);
  });
  return [...turns.flat(), ...words];
}
function start(key, paper) {
  let ids;
  if (key === "review") ids = shuffle(state.miss);
  else if (key === "today") ids = todayIds();
  else if (key === EXAM) {
    ids = paperIds(paper);
    let from = 0;
    ids = rules(paper).sections.flatMap((s) => shuffle(ids.slice(from, (from += s.n))));
  } else ids = spread(key);
  const r = { ids, pos: 0, answers: {}, orders: ids.map(() => shuffle([1, 2, 3])) };
  if (key === EXAM) {
    r.paper = paper;
    r.flags = {};
    r.until = Date.now() + rules(paper).minutes * 60000;
  }
  state.runs[key] = r;
  state.at = key;
}
/* ---------- Review: mistakes and words come back later so students do not forget ---------- */
const inDays = (n) => new Date().setHours(0, 0, 0, 0) + n * 864e5;
// A fixed mistake returns after 1 day and again after 4 days: state.later[id] = [times right, day to return].
function mark(id, answer) {
  const was = state.miss.includes(id),
    times = (state.later[id]?.[0] || 0) + 1;
  state.miss = state.miss.filter((x) => x !== id);
  state.ok[id] = answer === 1 ? 1 : 0;
  if (answer !== 1) {
    state.miss.push(id);
    delete state.later[id];
  } else if (was) {
    if (times < 3) state.later[id] = [times, inDays(times === 1 ? 1 : 4)];
    else delete state.later[id];
  }
}
function wake() {
  for (const [id, x] of Object.entries(state.later))
    if (x[1] && x[1] <= Date.now()) {
      x[1] = 0;
      if (!state.miss.includes(id)) state.miss.push(id);
    }
}
// Words marked in flashcards: state.cards["day-word"] = [times known, day to return].
const dueWords = () => Object.keys(state.cards).filter((id) => state.cards[id][1] <= Date.now());
const sourceDay = (id) => {
  const [d, i] = id.split("-").map(Number);
  return d < LESSONS ? d : days[d].source[i];
};
// How many of the latest answers are right, for each day. A mistake counts as wrong until it
// has also been answered correctly on the later days, not only right after seeing the answer.
function levels() {
  const all = Array.from({ length: LESSONS }, (_, d) => ({ d, right: 0, n: 0 }));
  for (const [id, ok] of Object.entries(state.ok)) {
    const x = all[sourceDay(id)];
    if (x) {
      x.n++;
      x.right += ok && !state.later[id] && !state.miss.includes(id) ? 1 : 0;
    }
  }
  return all.filter((x) => x.n >= 5).sort((a, b) => a.right / a.n - b.right / b.n);
}
// Ten questions: mistakes first, then new or weak ones from finished days. Exam questions stay unseen.
function todayIds() {
  const weak = Object.fromEntries(levels().map((x) => [x.d, x.right / x.n])),
    rank = (id) => (state.ok[id] == null ? 0.6 : state.ok[id]) + (weak[sourceDay(id)] ?? 1) + Math.random() * 0.5,
    rest = Object.keys(state.done)
      .flatMap((d) => days[d].q.map((_, i) => d + "-" + i))
      .filter((id) => !state.miss.includes(id) && !state.later[id])
      .map((id) => [rank(id), id])
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1]);
  return shuffle([...shuffle(state.miss), ...rest].slice(0, 10));
}
// Exams passed in a row that show real ability: new to the student, and without English.
function streak() {
  const seen = new Set();
  for (const h of [...state.history].reverse()) {
    if (!h.fresh || h.en) continue;
    if (!passed(h.s, h.paper)) break;
    seen.add(h.paper);
  }
  return seen.size;
}

/* ---------- Daily goal: answers and flashcards of each day, state.days = { "2026-1-31": 12 } ---------- */
const GOAL = 10;
const dayKey = (move = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + move);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
};
const studied = (move = 0) => state.days[dayKey(move)] || 0;
function count() {
  state.days[dayKey()] = studied() + 1;
  // Only this week is shown, so older days are not needed.
  for (const old of Object.keys(state.days).filter((k) => k !== dayKey()).slice(0, -14)) delete state.days[old];
}

/* ---------- Listening: the browser reads Japanese aloud ---------- */
let voice = null,
  talk = 0;
const vocabHtml = [...new Set(days.flatMap((d) => d.v.map((w) => w[0])))]
  .filter((w) => w.includes("<ruby>"))
  .sort((a, b) => b.length - a.length);
const kana = (h) => h.replace(/<ruby>.*?<rt>(.*?)<\/rt><\/ruby>/g, "$1");
// Course words are read exactly like their furigana. The rest keeps its kanji, which sounds more natural.
function spoken(html) {
  for (const w of vocabHtml) html = html.replaceAll(w, kana(w));
  return html
    .replace(/<rt>.*?<\/rt>|<[^>]+>/g, "")
    .replace(/(^|[^\d０-９庫）])−(?=[\d０-９])/g, "$1マイナス")
    .replace(/−/g, "引く")
    .replace(/＋(?=\d+℃|[０-９]+℃)/g, "プラス")
    .replace(/＋/g, "足す")
    .replace(/÷/g, "割る")
    .replace(/×/g, "かける")
    .replace(/＝/g, "は")
    .replace(/㎡/g, "平方メートル")
    .replace(/㎥/g, "立方メートル");
}
function findVoice() {
  const all = (window.speechSynthesis?.getVoices() || []).filter((v) => /^ja/i.test(v.lang));
  voice = all.find((v) => /natural|google|kyoko|o-ren/i.test(v.name)) || all[0] || null;
  document.body.classList.toggle("novoice", !voice);
}
function hush() {
  talk++;
  window.speechSynthesis?.cancel();
  for (const el of document.querySelectorAll(".talking")) el.classList.remove("talking");
}
function say(box) {
  const playing = box.classList.contains("talking");
  hush();
  if (playing || !voice) return;
  const mine = talk;
  // Short sentences: some browsers stop in the middle of a long text.
  const parts = [...box.querySelectorAll("[lang=ja]:not(button)")].flatMap((el) =>
    (spoken(el.innerHTML).match(/[^。？]+[。？]?/g) || []).map((text) => [el, text]),
  );
  box.classList.add("talking");
  const next = () => {
    if (mine !== talk) return;
    for (const el of box.querySelectorAll("[lang=ja].talking")) el.classList.remove("talking");
    if (!parts.length) return hush();
    const [el, text] = parts.shift(),
      u = new SpeechSynthesisUtterance(text);
    if (el !== box) el.classList.add("talking");
    Object.assign(u, { voice, lang: "ja-JP", rate: state.slow ? 0.65 : 0.9, onend: next, onerror: next });
    speechSynthesis.speak(u);
  };
  next();
}
function finish(key) {
  const r = state.runs[key];
  delete state.runs[key];
  r.key = key;
  state.recent = r;
  onlyWrong = true;
  if (key === EXAM) {
    const s = tally(r);
    // Questions without an answer say nothing about the student.
    r.ids.forEach((id, i) => r.answers[i] && mark(id, r.answers[i]));
    const begun = Object.keys(r.answers).length > 0;
    if (begun) {
      const last = state.exams[r.paper]?.at || 0;
      state.history.push({ paper: r.paper, s, en: !!r.en, fresh: r.paper != null && Date.now() - last > 14 * 864e5 });
    }
    if (begun && r.paper != null) {
      const old = state.exams[r.paper];
      const better =
        !old ||
        passed(s, r.paper) > passed(old.s, r.paper) ||
        (passed(s, r.paper) === passed(old.s, r.paper) && sum(s) > sum(old.s));
      state.exams[r.paper] = { s: better ? s : old.s, tries: (old?.tries || 0) + 1, at: Date.now() };
    }
  } else if (key in days) state.done[key] = true;
  else if (key === "today") state.reviewed = inDays(0);
}

/* ---------- Small pieces of the page ---------- */
const paths = {
  plan: "M6 3v18M6 5h12l-3 4 3 4H6",
  exams: "M7 4h10v17H7zM10 2h4v4h-4zM10 13l2 2 3-4",
  words: "M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zv14",
  mistakes: "M4 11a8 8 0 1 1 2 7M4 5v6h6",
  go: "M4 12h15m-6-6 6 6-6 6",
  back: "M20 12H5m6 6-6-6 6-6",
  tick: "M4 12.5 9.5 18 20 6.5",
  cross: "M6 6l12 12M18 6 6 18",
  flag: "M6 21V4h12l-3 4 3 4H6",
  sound: "M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
};
const icon = (n) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
const pair = ([ja, en]) =>
  ja ? `<span lang="ja">${ja}</span><span class="en">${en}</span>` : `<span>${en}</span>`;
const link = (to, label, cls = "btn") => `<a class="${cls}" href="#${to}">${label}</a>`;
const act = (name, label, cls = "btn", more = "") =>
  `<button type="button" class="${cls}" data-act="${name}" ${more}>${label}</button>`;
// Reads every Japanese text in the nearest [data-talk] box.
const listen = (label = "") =>
  act("say", icon("sound") + (label ? `<span>${label}</span>` : '<span class="sr">Listen</span>'), "say");
const slow = () => `<button type="button" class="say" data-set="slow" aria-pressed="${!!state.slow}">Slow</button>`;
const badge = (d) => `<span class="badge"><i>${site.letter}</i><b>${String(d + 1).padStart(2, "0")}</b></span>`;
const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const sectionName = (s) => `<span lang="ja"><ruby>${s.ja}<rt>${s.ruby}</rt></ruby></span> ${s.en}`;

function sign(d) {
  const side = (n, cls) => {
    if (n < 0 || n >= LESSONS) return `<span class="${cls}"></span>`;
    const body = `<b>${site.letter}${String(n + 1).padStart(2, "0")}</b><span>${pair(days[n].title)}</span>`;
    return link("day-" + (n + 1), body, cls);
  };
  return `<div class="sign">
    <div class="name">${badge(d)}<h1>${pair(days[d].title)}</h1></div>
    <div class="band">${side(d - 1, "prev")}<i></i>${side(d + 1, "next")}</div>
  </div>`;
}
// Lessons use one short row, so the text starts higher on a phone.
function head(d) {
  const side = (n, name) =>
    n < 0 || n >= LESSONS
      ? "<span></span>"
      : link("day-" + (n + 1), `${icon(name)}<span class="sr">Day ${n + 1}: ${days[n].title[1]}</span>`, "side");
  return `<div class="head">${side(d - 1, "back")}<div>${badge(d)}<h1>${pair(days[d].title)}</h1></div>${side(d + 1, "go")}</div>`;
}
function ticket(paper) {
  const e = state.exams[paper],
    going = state.runs[EXAM]?.paper === paper,
    ok = e && passed(e.s, paper);
  const status = going
    ? "Continue"
    : e
      ? `${ok ? '<span lang="ja" class="stamp">合格</span><span class="sr">Passed, best score </span>' : ""}${sum(e.s)}/${total(paper)}`
      : paper === "full" ? total(paper) + " questions" : "Start";
  return `<a class="ticket ${paper === "full" ? "full" : ""} ${ok ? "ok" : ""}" href="#exam-${paper === "full" ? "full" : paper + 1}">
    <span class="sr">Mock exam </span><b>${paper === "full" ? "Full length" : paper + 1}</b><small>${status}</small></a>`;
}
const tickets = () =>
  `<div class="tickets">${Array.from({ length: PAPERS }, (_, n) => ticket(n)).join("")}${site.full ? ticket("full") : ""}</div>`;

/* ---------- Pages ---------- */
function plan() {
  const now = nextDay(),
    d = now < 0 ? LESSONS - 1 : now,
    lesson = days[d],
    n = doneCount(),
    running = state.runs[d] || state.steps[d];
  const hero =
    now < 0
      ? `<div class="sign"><div class="name"><h1><span lang="ja"><ruby>全部<rt>ぜんぶ</rt></ruby><ruby>終<rt>お</rt></ruby>わりました</span><span class="en always">You finished all 14 lessons</span></h1></div><div class="band"><span class="prev"></span><i></i><span class="next"></span></div></div>
         <p class="under">Keep your score high with mock exams and mistake practice. ${link("exams", "Choose a mock exam " + icon("go"))}</p>`
      : `${sign(d)}<p class="under"><span>${n ? "Your next lesson" : "Your first lesson"}: a short reading, ${plural(lesson.v.length, "word")} and ${plural(lesson.q.length, "question")}.</span>
         ${link("day-" + (d + 1), (running ? "Continue lesson" : "Start lesson") + icon("go"))}</p>`;
  return `<section class="hero"><img src="art.svg" alt="" width="680" height="320">${hero}</section>
    <section class="daily" aria-label="Your day">${goal()}${n || state.miss.length || dueWords().length ? today() : ""}</section>
    <section class="exit small" aria-labelledby="exit-title">
      <div><h2 id="exit-title"><span lang="ja"><ruby>模擬<rt>もぎ</rt></ruby><ruby>試験<rt>しけん</rt></ruby></span> Mock exams</h2>
      <p>36 questions in 60 minutes. Take any exam now, even before you finish the lessons.</p></div>
      ${state.runs[EXAM] ? act("resume", "Continue exam" + icon("go"), "btn plain") : link("exams", "Choose an exam" + icon("go"), "btn plain")}
    </section>
    <section class="route" aria-labelledby="route-title">
      <div class="row-head"><h2 id="route-title">14-day study plan</h2><p>${n} of ${LESSONS} days finished</p></div>
      <p class="method">Every day has the same three steps: <b>read</b> to understand the work, learn the <b>words</b>, then <b>practice</b>. Open the days in any order.</p>
      <ol>${days
        .slice(0, LESSONS)
        .map((x, i) => {
          const cls = state.done[i] ? "done" : i === now ? "now" : "",
            begun = state.runs[i] || state.steps[i],
            tail = state.done[i]
              ? icon("tick") + '<span class="sr">Finished</span>'
              : begun
                ? "Continue"
                : i === now
                  ? "Next"
                  : "",
            body = `${badge(i)}<span class="stop">${pair(x.title)}</span><span class="tail">${tail}</span>`;
          return `<li class="${cls}">${link("day-" + (i + 1), body, "")}</li>`;
        })
        .join("")}</ol>
    </section>`;
}
const WEEK = [["月", "Monday"], ["火", "Tuesday"], ["水", "Wednesday"], ["木", "Thursday"], ["金", "Friday"], ["土", "Saturday"], ["日", "Sunday"]];
// Shows what was done. An empty day is only empty: nothing is lost by taking a rest.
function goal() {
  const n = studied(),
    now = (new Date().getDay() + 6) % 7,
    done = n >= GOAL,
    active = WEEK.filter((_, i) => i <= now && studied(i - now)).length;
  return `<div class="goal"><div class="ring ${done ? "full" : ""}" style="--part:${Math.min(1, n / GOAL)}" aria-hidden="true"><span>${done ? icon("tick") : `<b>${n}</b>/${GOAL}`}</span></div>
    <div><h2>${done ? "Today’s goal is done" : "Today’s goal"}</h2><p>${done ? `${plural(n, "answer")} today. Everything more is extra.` : n ? `${plural(GOAL - n, "more answer")} to go.` : `Answer ${GOAL} questions or flashcards.`}</p></div>
    <div class="week"><ol>${WEEK.map(([ja, en], i) => {
      const k = i > now ? 0 : studied(i - now);
      return `<li class="${k >= GOAL ? "full" : k ? "some" : ""} ${i === now ? "now" : ""}"><span class="sr">${en}: ${i > now ? "not yet" : k >= GOAL ? "goal done" : k ? "studied" : "no study"}</span><i aria-hidden="true">${k >= GOAL ? icon("tick") : ""}</i><span lang="ja" aria-hidden="true">${ja}</span></li>`;
    }).join("")}</ol>${active ? `<p>${plural(active, "study day")} this week</p>` : ""}</div></div>`;
}
function today() {
  const words = dueWords().length,
    size = todayIds().length,
    ready = state.reviewed === inDays(0) && !state.runs.today;
  return `<section class="today" aria-labelledby="today-title"><div><h2 id="today-title">${ready ? icon("tick") + "Today’s review is done" : "Today’s review"}</h2>
    <p>${ready ? "Well done. Come back tomorrow, or do a few more now." : "Your mistakes first, then your weak points."}</p></div>
    <div class="onward">${size ? act("today", (state.runs.today ? "Continue" : ready ? size + " more" : plural(size, "question")) + icon("go"), ready ? "btn plain" : "btn") : ""}
    ${words ? link("cards-due", plural(words, "word") + icon("go"), "btn plain") : ""}</div></section>`;
}
const vocab = (d) =>
  `<div class="words">${days[d].v.map((w) => `<div data-talk><p>${pair(w)}</p>${listen()}</div>`).join("")}</div>`;

// Every day in every course has the same three steps.
const STEPS = [
  ["read", "読む", "よむ", "Read"],
  ["words", "ことば", "", "Words"],
  ["practice", "練習", "れんしゅう", "Practice"],
];
const stepDone = (d, step) => (step === "practice" ? state.done[d] : state.steps[d]?.[step]);
const stepNow = (d) =>
  (state.runs[d] && "practice") || STEPS.map((s) => s[0]).find((s) => !stepDone(d, s)) || "read";
// Long readings are split into parts, so students can stop and come back.
function parts(notes) {
  const count = notes.length > 9 ? Math.ceil(notes.length / 6) : 1,
    size = Math.ceil(notes.length / count);
  return Array.from({ length: count }, (_, p) => {
    const some = notes.slice(p * size, (p + 1) * size);
    return `${count > 1 ? `<h3 class="part">Part ${p + 1} of ${count}</h3>${p ? "" : '<p class="quiet">You do not have to read everything at once. Take a break after each part.</p>'}` : ""}<ol class="notes" start="${p * size + 1}">${some
      .map(([a, b, c, e], i) => `<li value="${p * size + i + 1}" data-talk><div class="row-head"><h3>${pair([a, b])}</h3>${listen()}</div><p>${pair([c, e])}</p></li>`)
      .join("")}</ol>`;
  }).join("");
}
function lesson(d, step = stepNow(d)) {
  const x = days[d],
    r = state.runs[d],
    n = d + 1;
  const bar = STEPS.map(
    ([id, ja, kana, en], i) =>
      `<li class="${stepDone(d, id) ? "done" : ""}"><a href="#${id}-${n}" ${id === step ? 'aria-current="step"' : ""}><i>${stepDone(d, id) ? icon("tick") : i + 1}</i><span><span lang="ja">${kana ? `<ruby>${ja}<rt>${kana}</rt></ruby>` : ja}</span> ${en}${stepDone(d, id) ? '<span class="sr">, finished</span>' : ""}</span></a></li>`,
  ).join("");
  const body = {
    read: () => `<section class="story" data-talk><div class="row-head"><h2>A day at work</h2><div class="sounds">${listen("Listen")}${slow()}</div></div>${x.story.map((s) => `<p>${pair(s)}</p>`).join("")}</section>
      <h2>What you need to know</h2>
      ${parts(x.notes)}
      ${site.extra?.[d]?.() || ""}
      <p class="quiet needvoice">To listen, add a Japanese voice in the text-to-speech settings of your phone or computer.</p>
      <p class="onward">${act("step", "I read it. Go to words" + icon("go"), "btn", `data-n="${d}" data-step="read"`)}</p>`,
    words: () => `<h2>${plural(x.v.length, "word")} for this day</h2><p>Read the list, then test yourself with flashcards.</p>${vocab(d)}
      <p class="onward">${link("cards-" + n, "Flashcards", "btn plain")} ${act("step", "Go to practice" + icon("go"), "btn", `data-n="${d}" data-step="words"`)}</p>`,
    practice: () => `<h2>${plural(x.q.length, "question")}</h2>
      <p>First ${plural(x.terms, "work question")}, then ${plural(x.q.length - x.terms, "word question")}. You see the answer and the reason after each one.</p>
      <p class="onward">${act("begin", (r ? "Continue at question " + (r.pos + 1) : state.done[d] ? "Practice again" : "Start practice") + icon("go"), "btn", `data-n="${d}"`)} ${link("exams", "Mock exams", "btn plain")}</p>`,
  }[step]();
  return `${head(d)}<ol class="steps" aria-label="Steps of this day">${bar}</ol><div class="lesson">${body}<p class="quiet">Textbook pages: ${x.p}</p></div>`;
}
function cards(d) {
  const due = d === "due";
  if (deck?.d !== d) {
    const list = due ? shuffle(dueWords()) : days[d].v.map((_, i) => d + "-" + i);
    deck = { d, list, size: list.length };
  }
  const size = deck.size,
    left = deck.list.length;
  if (!left)
    return due
      ? `<section class="narrow center"><h1>${size ? "Finished: " + plural(size, "word") : "No words to review today"}</h1><p>Words you know come back later, each time after a longer break.</p>
      ${link("", "Study plan" + icon("go"))}</section>`
      : `<section class="narrow center"><h1>You know all ${size} words</h1><p>They come back in “Today’s review” so you do not forget them.</p>
      ${act("step", "Go to practice" + icon("go"), "btn", `data-n="${d}" data-step="words"`)} ${act("deck", "Cards again", "btn plain")}</section>`;
  const [from, i] = deck.list[0].split("-"),
    w = days[from].v[i];
  return `<section class="narrow"><div class="row-head"><h1>${due ? "Words to review" : "Flashcards"}</h1><p>${left} left of ${size}</p></div>
    <div class="flash ${shown ? "open" : ""}" data-talk><p lang="ja">${w[0]}</p>${listen()}${shown ? `<p class="meaning">${w[1]}</p>` : ""}</div>
    <div class="pairbtns">${shown ? act("again", "Again", "btn plain") + act("known", "I know it") : act("show", "Show meaning")}</div>
    <p>${due ? link("mistakes", "Back to Review", "text") : link("words-" + (d + 1), "Back to the word list", "text")}</p></section>`;
}
const past = () =>
  state.history.length
    ? `<h2>Your results</h2><ol class="past" reversed>${[...state.history]
        .reverse()
        .map((h) => {
          const s = Array.isArray(h) ? h : h.s,
            p = Array.isArray(h) ? null : h.paper,
            ok = passed(s, p);
          return `<li><b>${examName(p)}${h.en ? " (with English)" : ""}</b><span>${rules(p)
            .sections.map((x, i) => `${x.en} ${s[i]}/${x.n}`)
            .join(", ")}</span><em class="${ok ? "ok" : ""}">${ok ? "Passed" : "Not yet"}</em></li>`;
        })
        .join("")}</ol>`
    : "";
function ready() {
  const n = Math.min(3, streak());
  return `<section class="ready"><div class="lamps" aria-hidden="true">${[0, 1, 2].map((i) => `<i class="${i < n ? "on" : ""}">${i < n ? icon("tick") : ""}</i>`).join("")}</div>
    <div><h2>${n === 3 ? "You are in good shape for the test" : "Are you ready for the test?"}</h2>
    <p>${n === 3 ? "You passed 3 new exams in a row without English. The real questions are different, so keep reading and reviewing." : `Pass 3 exams in a row without English. An exam counts if it is new to you or your last try was more than 14 days ago. You have ${n} of 3.`}</p></div></section>`;
}
function exams() {
  const r = state.runs[EXAM];
  return `<div class="row-head"><h1><span lang="ja"><ruby>模擬<rt>もぎ</rt></ruby><ruby>試験<rt>しけん</rt></ruby></span> Mock exams</h1></div>
    ${r ? `<p class="alert"><span>${examName(r.paper)} is still running. <b data-clock></b> left.</span> <span class="onward">${act("stop", "Stop this exam", "btn plain")} ${act("resume", "Continue exam" + icon("go"))}</span></p>` : ""}
    <section class="exit"><p>10 exams with 36 questions each. No question appears in two exams, so save some for your last week.</p>${tickets()}</section>
    ${ready()}
    <p class="measure">${site.exam.note}</p>${past()}`;
}
function exam(paper) {
  const x = rules(paper),
    r = state.runs[EXAM],
    e = state.exams[paper],
    same = r && r.paper === paper;
  return `<section class="narrow">
    <h1><span lang="ja"><ruby>模擬<rt>もぎ</rt></ruby><ruby>試験<rt>しけん</rt></ruby>${paper === "full" ? "" : " " + (paper + 1)}</span><span class="en always">${examName(paper)}</span></h1>
    <table class="facts"><tbody>${x.sections
      .map((s) => `<tr><th scope="row">${sectionName(s)}</th><td>${s.n} questions</td><td>${s.pass} to pass</td></tr>`)
      .join("")}<tr><th scope="row">Time</th><td colspan="2">${x.minutes} minutes</td></tr>${
      e ? `<tr><th scope="row">Your best</th><td colspan="2">${sum(e.s)}/${total(paper)}${passed(e.s, paper) ? ", passed" : ""}</td></tr>` : ""
    }</tbody></table>
    <ul class="plainlist"><li>The clock keeps running if you leave the page.</li><li>You can change answers until you submit.</li><li>Answers and explanations come at the end.</li></ul>
    <label class="check"><input type="checkbox" data-help ${state.examEn ? "checked" : ""}> Show English help. The real test has no English.</label>
    ${
      same
        ? act("resume", "Continue exam" + icon("go"))
        : r
          ? `<p class="alert"><span>${examName(r.paper)} is still running. Starting this one deletes those answers.</span></p>${act("resume", "Continue " + examName(r.paper).toLowerCase())} ${act("exam", "Delete it and start this one", "btn plain", `data-n="${paper}"`)}`
          : act("exam", (e ? "Take it again" : "Start exam") + icon("go"), "btn", `data-n="${paper}"`)
    }</section>`;
}
function words() {
  return `<div class="row-head"><h1>Words</h1><p>${days.slice(0, LESSONS).reduce((n, d) => n + d.v.length, 0)} words from 14 lessons</p></div>
    <input type="search" id="find" placeholder="漢字, かな or English" aria-label="Search words" autocomplete="off">
    <p id="none" hidden>No word matches. Try a shorter search.</p>
    <div id="list">${days
      .slice(0, LESSONS)
      .map((d, i) => `<section><h2>${badge(i)}<span>${pair(d.title)}</span></h2>${vocab(i)}</section>`)
      .join("")}</div>`;
}
function mistakes() {
  const n = state.miss.length,
    later = Object.values(state.later).filter((x) => x[1]).length,
    list = levels();
  return `<div class="row-head"><h1>Review</h1></div>
    ${n || doneCount() || dueWords().length ? today() : ""}
    ${
      list.length
        ? `<h2>Your days, weakest first</h2><p class="measure">A mistake counts as wrong until you also get it right on later days. Read a day again if it is under 80%.</p>
         <ul class="levels">${list
           .map(({ d, right, n }) => {
             const p = Math.round((right / n) * 100);
             return `<li class="${p >= 80 ? "ok" : ""}"><a href="#read-${d + 1}">${badge(d)}<span>${pair(days[d].title)}</span><b>${p}%</b><i class="bar"><i style="width:${p}%"></i></i></a></li>`;
           })
           .join("")}</ul>`
        : ""
    }
    <h2>Mistakes</h2>${
      n
        ? `<p class="measure">Answer correctly and the question leaves this list. It comes back after 1 day and again after 4 days, so you do not forget.</p>
         ${act("review", (state.runs.review ? "Continue practice" : "Practice " + plural(n, "mistake")) + icon("go"))}
         <ol class="missed">${state.miss.map((id) => `<li>${pair(question(id)[0])}</li>`).join("")}</ol>`
        : `<p class="measure">No mistakes to practice now. Questions you get wrong in lessons and exams are kept here so you can try them again.</p>${doneCount() ? "" : link("", "Go to the study plan")}`
    }
    ${later ? `<p class="measure">${plural(later, "fixed mistake")} will come back on another day.</p>` : ""}`;
}
function explain(id, answer, sheet) {
  const from = sourceDay(id);
  return `<div class="explain ${answer === 1 ? "good" : "bad"}"><h2 tabindex="-1">${icon(answer === 1 ? "tick" : "cross")}${
    answer === 1
      ? '<span lang="ja">正解</span> Correct'
      : answer
        ? '<span lang="ja">不正解</span> Not correct'
        : "No answer"
  }</h2>${sheet && answer !== 1 ? `<p class="answer">${icon("tick")}<span>${pair(question(id)[1])}</span></p>` : ""}<div data-talk class="why"><p>${pair(question(id)[4])}</p>${listen()}</div>${
    answer !== 1 && from != null ? `<p>${link("read-" + (from + 1), `Read Day ${from + 1} again: ${days[from].title[1]}`, "text")}</p>` : ""
  }</div>`;
}
function quiz() {
  const key = state.at,
    r = state.runs[key];
  if (!r) return null;
  const i = r.pos,
    id = r.ids[i],
    q = question(id),
    a = r.answers[i],
    isExam = key === EXAM,
    reveal = !isExam && a,
    last = i === r.ids.length - 1;
  let where = key === "today" ? "Today’s review" : "Mistakes";
  if (isExam) {
    const [first, second] = rules(r.paper).sections;
    where = sectionName(i < first.n ? first : second);
  } else if (key in days) where = "Day " + (key + 1);
  return `<section class="quiz">
    <div class="quiz-top">${link(isExam ? "exams" : key in days ? "practice-" + (key + 1) : "mistakes", icon("cross") + '<span class="sr">Leave</span>', "leave")}
      <p>${where}</p><p class="count"><b>${i + 1}</b> / ${r.ids.length}</p>${isExam ? '<p class="clock" data-clock></p>' : ""}
      <progress max="${r.ids.length}" value="${isExam ? Object.keys(r.answers).length : i + (a ? 1 : 0)}" aria-label="Questions answered"></progress></div>
    <div class="ask"><div data-talk><div class="aids">${isExam ? "" : `<div class="sounds">${listen("Listen")}${slow()}</div>`}<div class="switches">${[...document.querySelectorAll(".tools [data-set]")].map((b) => b.outerHTML).join("")}</div></div><h1 tabindex="-1">${pair(q[0])}</h1>
    <div class="choices">${r.orders[i]
      .map((v, n) => {
        const cls = reveal ? (v === 1 ? "yes" : v === a ? "no" : "dim") : a === v ? "chosen" : "";
        return `<button type="button" class="${cls}" data-act="pick" data-n="${v}" ${reveal ? "disabled" : isExam ? `aria-pressed="${a === v}"` : ""}><b>${n + 1}</b><span>${pair(q[v])}</span>${reveal && v === 1 ? icon("tick") : reveal && v === a ? icon("cross") : ""}</button>`;
      })
      .join("")}</div></div>
    </div>
    <div class="quiz-foot ${reveal ? (a === 1 ? "good" : "bad") : ""}">${reveal ? explain(id, a, true) : ""}<div class="foot-row">${
      isExam
        ? act("prev", icon("back") + '<span class="sr">Previous question</span>', "btn plain square", i ? "" : "disabled") +
          act("flag", icon("flag") + "<span>Check later</span>", "btn plain " + (r.flags?.[i] ? "on" : ""), `aria-pressed="${!!r.flags?.[i]}"`) +
          act("next", (last ? "Check answers" : "Next") + icon("go"))
        : act("next", (last ? "See result" : "Next") + icon("go"), "btn", a ? "" : "disabled")
    }</div></div></section>`;
}
function check() {
  const r = state.runs[EXAM];
  if (!r) return null;
  let from = 0;
  const left = r.ids.length - Object.keys(r.answers).length;
  return `<section class="narrow"><div class="row-head"><h1>Check your answers</h1><p class="clock" data-clock></p></div>
    <p>${left ? plural(left, "question") + " without an answer." : "Every question has an answer."} Press a number to go back to it.</p>
    ${rules(r.paper)
      .sections.map((s) => {
        const begin = from;
        from += s.n;
        return `<h2>${sectionName(s)}</h2><div class="jump">${r.ids
          .slice(begin, from)
          .map((_, k) => {
            const i = begin + k,
              f = r.flags?.[i];
            return act("jump", i + 1 + (f ? icon("flag") : ""), (r.answers[i] ? "full" : "") + (f ? " flagged" : ""), `data-n="${i}" aria-label="Question ${i + 1}, ${r.answers[i] ? "answered" : "no answer"}${f ? ", check later" : ""}"`);
          })
          .join("")}</div>`;
      })
      .join("")}
    ${act("submit", "Submit exam")} ${link("quiz", "Back to questions", "btn plain")}</section>`;
}
// The train moves from the finished lesson to the next one.
const arrive = (d) =>
  `<div class="arrive" aria-hidden="true">${badge(d)}<span><i></i></span>${d + 1 < LESSONS ? badge(d + 1) : `<span class="badge">${icon("tick")}</span>`}</div>`;
function result() {
  const r = state.recent;
  if (!r) return null;
  const n = r.ids.length,
    right = r.ids.filter((_, i) => r.answers[i] === 1).length,
    isExam = r.key === EXAM || !!r.until;
  if (!isExam) {
    const lesson = r.key in days,
      next = lesson ? nextDay() : -1;
    return `<section class="narrow"><h1><span lang="ja">${right === n ? "よくできました" : "お<ruby>疲<rt>つか</rt></ruby>れさまでした"}</span><span class="en always">${lesson ? "Day " + (r.key + 1) + " finished" : r.key === "today" ? "Today’s review finished" : "Mistake practice finished"}</span></h1>
      ${lesson ? arrive(r.key) : ""}<p class="score"><b>${right}</b> / ${n} correct</p>
      <section class="daily" aria-label="Your day">${goal()}</section>
      ${right < n ? `<p>Wrong answers are saved in Review.</p>` : ""}
      ${next >= 0 ? link("day-" + (next + 1), "Go to Day " + (next + 1) + icon("go")) : link("exams", "Choose a mock exam" + icon("go"))}
      ${state.miss.length ? link("mistakes", "Practice mistakes", "btn plain") : link("", "Study plan", "btn plain")}</section>`;
  }
  const s = tally(r),
    ok = passed(s, r.paper),
    weak = {};
  r.ids.forEach((id, i) => {
    const [d, k] = id.split("-");
    const from = days[d].source?.[k];
    if (r.answers[i] !== 1 && from != null) weak[from] = (weak[from] || 0) + 1;
  });
  const worst = Object.entries(weak).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const nextPaper = Array.from({ length: PAPERS }, (_, k) => k).find((k) => !state.exams[k]);
  return `<section class="narrow"><h1>${
    ok
      ? '<span lang="ja" class="seal"><ruby>合格<rt>ごうかく</rt></ruby></span><span class="en always">You passed ' + examName(r.paper).toLowerCase() + "</span>"
      : '<span lang="ja">もう<ruby>少<rt>すこ</rt></ruby>しです</span><span class="en always">Not passed yet: ' + examName(r.paper).toLowerCase() + "</span>"
  }</h1>
    <div class="bars">${rules(r.paper)
      .sections.map(
        (x, i) => `<div class="${s[i] >= x.pass ? "ok" : ""}"><p><span>${sectionName(x)}</span><b>${s[i]} / ${x.n}</b></p>
          <div class="bar"><i style="width:${(s[i] / x.n) * 100}%"></i><u style="left:${(x.pass / x.n) * 100}%"></u></div><p class="quiet">${x.pass} needed to pass</p></div>`,
      )
      .join("")}</div>
    ${worst.length ? `<h2>Read these days again</h2><ul class="weak">${worst.map(([d, k]) => `<li>${link("read-" + (+d + 1), badge(+d) + `<span>${pair(days[d].title)}</span>`, "")}<small>${k} wrong</small></li>`).join("")}</ul>` : ""}
    ${nextPaper != null ? link("exam-" + (nextPaper + 1), "Go to exam " + (nextPaper + 1) + icon("go")) : link("exams", "All mock exams" + icon("go"))}
    ${state.miss.length ? link("mistakes", "Practice mistakes", "btn plain") : ""}
    <div class="row-head"><h2>All answers</h2><label class="check"><input type="checkbox" data-wrong ${onlyWrong ? "checked" : ""}> Only wrong ones</label></div>
    <ol class="review">${r.ids
      .map((id, i) => {
        const q = question(id),
          a = r.answers[i];
        return `<li value="${i + 1}" ${onlyWrong && a === 1 ? "hidden" : ""}><h3>${pair(q[0])}</h3>${
          a && a !== 1 ? `<p class="yours">Your answer: ${pair(q[a])}</p>` : ""
        }<p class="right">Correct answer: ${pair(q[1])}</p>${explain(id, a)}</li>`;
      })
      .join("")}</ol></section>`;
}

/* ---------- Moving between pages ---------- */
function page() {
  const [, name, n] = location.hash.match(/^#([a-z]*)-?(\w*)$/) || [],
    d = n ? n - 1 : -1;
  if (name === "cards" && n === "due") return ["mistakes", cards("due")];
  if (d >= 0 && d < LESSONS) {
    if (name === "day") return ["plan", lesson(d)];
    if (["read", "words", "practice"].includes(name)) return ["plan", lesson(d, name)];
    if (name === "cards") return ["plan", cards(d)];
  }
  if (name === "exam" && (n === "full" ? site.full : d >= 0 && d < PAPERS)) return ["exams", exam(n === "full" ? n : d)];
  if (name === "exams") return ["exams", exams()];
  if (name === "words") return ["words", words()];
  if (name === "mistakes") return ["mistakes", mistakes()];
  if (name === "quiz" && quiz()) return ["quiz", quiz()];
  if (name === "check" && check()) return ["exams", check()];
  if (name === "result" && result()) return [state.recent.until ? "exams" : "plan", result()];
  return ["plan", plan()];
}
function draw() {
  const [tab, html] = page(),
    moved = before !== location.hash;
  before = location.hash;
  hush();
  wake();
  if (moved) {
    deck = null;
    shown = false;
  }
  settings();
  save();
  document.body.classList.toggle("focus", tab === "quiz");
  $("nav").innerHTML = [
    ["plan", "", "Study plan"],
    ["exams", "exams", "Mock exams"],
    ["words", "words", "Words"],
    ["mistakes", "mistakes", "Review"],
  ]
    .map(
      ([id, to, label]) =>
        `<a href="#${to}" ${tab === id ? 'aria-current="page"' : ""}>${icon(id)}<span>${label}</span>${id === "mistakes" && state.miss.length ? `<em>${state.miss.length}<span class="sr"> mistakes</span></em>` : ""}</a>`,
    )
    .join("");
  // The page is drawn again after every answer: put the keyboard back where it was.
  const { act: name, n } = document.activeElement?.dataset || {};
  if (state.expired && location.hash === "#result") delete state.expired;
  const old = moved ? null : $(".quiz progress")?.value;
  $("#main").innerHTML = (tab === "quiz" ? "" : notices()) + html;
  settings();
  clock();
  // Pages move once when they open, not each time something on them changes.
  document.body.classList.toggle("opened", moved);
  document.body.classList.remove("down");
  const line = $(".quiz progress");
  if (line && old != null && old !== line.value) {
    const value = line.value;
    line.value = old;
    line.getBoundingClientRect();
    line.value = value;
  }
  if (moved) {
    scrollTo(0, 0);
    $("#main").focus({ preventScroll: true });
  } else if (name) focusOn(`[data-act="${name}"]` + (n == null ? "" : `[data-n="${n}"]`));
}
function focusOn(what) {
  $(`#main ${what}`)?.focus({ preventScroll: true });
}
function notices() {
  return (
    (cannotSave ? '<p class="alert" role="alert">This browser is not saving your progress. Check that it is not in private mode and that the device has free space.</p>' : "") +
    (state.expired && location.hash !== "#result"
      ? `<p class="alert"><span>Time ran out on your mock exam.</span> ${state.recent?.until ? link("result", "See the result" + icon("go")) : act("hide", "OK")}</p>`
      : "")
  );
}
function render() {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (before !== location.hash && document.startViewTransition && !calm && !document.hidden)
    // A quick second tap skips the animation. That is fine.
    document.startViewTransition(draw).ready.catch(() => {});
  else draw();
}
function go(to) {
  if (location.hash.slice(1) !== to) history.pushState(null, "", to ? "#" + to : location.pathname + location.search);
  render();
}
// Exams have their own English switch. It starts off, like the real test.
const examOpen = () => !!state.runs[EXAM] && ((location.hash === "#quiz" && state.at === EXAM) || location.hash === "#check");
const english = () => (examOpen() ? "examEn" : "en");
function settings() {
  const en = state[english()];
  if (examOpen() && en) state.runs[EXAM].en = true;
  document.body.classList.toggle("noen", !en);
  document.body.classList.toggle("noruby", !state.ruby);
  for (const b of document.querySelectorAll("[data-set]")) b.setAttribute("aria-pressed", !!state[b.dataset.set === "en" ? english() : b.dataset.set]);
}
// Follows the device until the student chooses. All sites on this address share the choice.
const dark = matchMedia("(prefers-color-scheme: dark)");
const theme = () => document.documentElement.dataset.theme;
function paint() {
  let own = null;
  try {
    own = localStorage.getItem("machi-theme");
  } catch {}
  document.documentElement.dataset.theme = own || (dark.matches ? "dark" : "light");
  showTheme();
}
function showTheme() {
  $("#theme").setAttribute("aria-pressed", theme() === "dark");
  $("meta[name=theme-color]").content = theme() === "dark" ? "#1a2127" : "#ffffff";
}
dark.addEventListener("change", paint);
addEventListener("storage", paint);
addEventListener("pageshow", paint);
$("#theme").onclick = () => {
  const want = theme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = want;
  try {
    if ((want === "dark") === dark.matches) localStorage.removeItem("machi-theme");
    else localStorage.setItem("machi-theme", want);
  } catch {}
  showTheme();
};
// On phones the top bar leaves while reading down and returns when scrolling up.
let lastY = 0;
addEventListener(
  "scroll",
  () => {
    const y = Math.max(0, scrollY);
    if (Math.abs(y - lastY) < 8) return;
    document.body.classList.toggle("down", y > lastY && y > 120);
    lastY = y;
  },
  { passive: true },
);
function clock() {
  const r = state.runs[EXAM];
  if (!r) return;
  const t = Math.ceil((r.until - Date.now()) / 1000);
  if (t <= 0) {
    sync();
    if (!state.runs[EXAM] || state.runs[EXAM].until > Date.now()) return;
    finish(EXAM);
    state.expired = true;
    save();
    // Do not interrupt a lesson: only leave the page when the exam is on screen.
    if (/^#(quiz|check)$/.test(location.hash) && state.at === EXAM) go("result");
    else render();
    return;
  }
  for (const el of document.querySelectorAll("[data-clock]")) {
    el.textContent = Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
    el.classList.toggle("late", t <= 300);
  }
}

const actions = {
  step(d, el) {
    (state.steps[d] ||= {})[el.dataset.step] = true;
    go((el.dataset.step === "read" ? "words-" : "practice-") + (d + 1));
  },
  begin(n) {
    if (!state.runs[n]) start(n);
    state.at = n;
    go("quiz");
  },
  review() {
    // Forget saved questions that were answered elsewhere.
    if (!state.runs.review) start("review");
    state.at = "review";
    go("quiz");
  },
  today() {
    if (!state.runs.today) start("today");
    state.at = "today";
    go("quiz");
  },
  say(_, el) {
    say(el.closest("[data-talk]"));
  },
  exam(n, el) {
    start(EXAM, el.dataset.n === "full" ? "full" : n);
    go("quiz");
  },
  stop() {
    if (!confirm("Stop this exam? Its answers are deleted and it does not count.")) return;
    delete state.runs[EXAM];
    render();
  },
  resume() {
    state.at = EXAM;
    go("quiz");
  },
  pick(v) {
    const key = state.at,
      r = state.runs[key];
    if (key !== EXAM && r.answers[r.pos]) return;
    if (!r.answers[r.pos]) count();
    r.answers[r.pos] = v;
    if (key !== EXAM) mark(r.ids[r.pos], v);
    render();
    // Moving to the heading also makes a screen reader say if the answer was right.
    if (key !== EXAM) {
      $(".quiz")?.classList.add("answered");
      scrollTo(0, 0);
      // The panel names the right answer only when it covers that choice.
      const sheet = $(".quiz-foot");
      sheet.classList.add("seen");
      if ($(".choices .yes").getBoundingClientRect().bottom > innerHeight - sheet.offsetHeight) sheet.classList.remove("seen");
      focusOn(".explain h2");
    }
  },
  next() {
    const key = state.at,
      r = state.runs[key];
    if (key !== EXAM && !r.answers[r.pos]) return;
    if (r.pos < r.ids.length - 1) {
      r.pos++;
      render();
      $(".quiz")?.classList.add("next");
      scrollTo(0, 0);
      focusOn(".ask h1");
    } else if (key === EXAM) go("check");
    else {
      finish(key);
      history.replaceState(null, "", "#result");
      render();
    }
  },
  prev() {
    state.runs[state.at].pos--;
    render();
    $(".quiz")?.classList.add("previous");
    focusOn(".ask h1");
  },
  flag() {
    const r = state.runs[EXAM];
    r.flags ||= {};
    r.flags[r.pos] = !r.flags[r.pos];
    render();
  },
  jump(n) {
    state.at = EXAM;
    state.runs[EXAM].pos = n;
    go("quiz");
  },
  submit() {
    finish(EXAM);
    history.replaceState(null, "", "#result");
    render();
  },
  hide() {
    delete state.expired;
    render();
  },
  show() {
    shown = true;
    render();
    focusOn("[data-act=known]");
  },
  known() {
    const id = deck.list.shift(),
      times = (state.cards[id]?.[0] || 0) + 1;
    count();
    state.cards[id] = [times, inDays([1, 3, 7, 21][times - 1] || 60)];
    shown = false;
    render();
    focusOn(deck?.list.length ? "[data-act=show]" : "h1");
  },
  again() {
    const id = deck.list.shift();
    count();
    state.cards[id] = [0, Date.now()];
    deck.list.push(id);
    shown = false;
    render();
    focusOn(deck?.list.length ? "[data-act=show]" : "h1");
  },
  deck() {
    deck = null;
    render();
  },
};
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (a && !a.classList.contains("skip")) {
    e.preventDefault();
    go(a.getAttribute("href").slice(1));
    return;
  }
  const b = e.target.closest("button");
  if (b?.dataset.act) actions[b.dataset.act](Number(b.dataset.n), b);
  else if (b?.dataset.set) {
    const name = b.dataset.set === "en" ? english() : b.dataset.set;
    state[name] = !state[name];
    settings();
    save();
  }
});
document.addEventListener("change", (e) => {
  if ("help" in e.target.dataset) {
    state.examEn = e.target.checked;
    save();
  }
  if ("wrong" in e.target.dataset) {
    onlyWrong = e.target.checked;
    render();
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "find") return;
  const want = e.target.value.trim().toLowerCase();
  let any = false;
  for (const box of document.querySelectorAll("#list section")) {
    let some = false;
    for (const w of box.querySelectorAll(".words>div")) {
      const ja = w.querySelector("[lang=ja]"),
        kanji = ja.cloneNode(true),
        kana = ja.cloneNode(true);
      kanji.querySelectorAll("rt").forEach((x) => x.remove());
      kana.querySelectorAll("ruby").forEach((x) => x.replaceWith(x.querySelector("rt").textContent));
      w.hidden = ![kanji, kana, w.querySelector(".en")].some((x) => x.textContent.toLowerCase().includes(want));
      some ||= !w.hidden;
    }
    box.hidden = !some;
    any ||= some;
  }
  $("#none").hidden = any;
});
document.addEventListener("keydown", (e) => {
  if (location.hash !== "#quiz" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (/^[123]$/.test(e.key)) document.querySelectorAll(".choices button")[e.key - 1]?.click();
  if (e.key === "Enter" && (!e.target.closest("button,a") || e.target.closest(".chosen"))) {
    e.preventDefault();
    $("[data-act=next]:not([disabled])")?.click();
  }
});
addEventListener("popstate", render);
addEventListener("storage", sync);
addEventListener("pageshow", sync);
document.addEventListener("visibilitychange", () => document.hidden || sync());
addEventListener("pagehide", hush);
window.speechSynthesis?.addEventListener?.("voiceschanged", findVoice);
findVoice();
paint();
setInterval(clock, 500);
draw();
// Keeps the course working without internet after the first visit.
if (location.protocol.startsWith("http")) navigator.serviceWorker?.register("sw.js");

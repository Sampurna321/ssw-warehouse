// Shared by every course. Course settings are in site.js and questions in data.js.
const LESSONS = 14,
  EXAM = 14, // days[14] is the mock exam question bank
  PAPERS = 10,
  SIZE = 36;
const $ = (s) => document.querySelector(s);

/* ---------- Saved progress ---------- */
function load() {
  let old = {};
  try {
    old = JSON.parse(localStorage.getItem(site.key)) || {};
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
  const s = { done: {}, steps: {}, runs: {}, miss: [], exams: {}, ruby: true, en: true, ...old, v: 2 };
  // Lessons can grow: extend unfinished ones without changing saved answers.
  for (let d = 0; d < LESSONS; d++) {
    const r = s.runs[d];
    for (let i = r?.ids.length; i < days[d].q.length; i++) {
      r.ids.push(d + "-" + i);
      r.orders.push(shuffle([1, 2, 3]));
    }
  }
  return s;
}
const save = () => {
  try {
    localStorage.setItem(site.key, JSON.stringify(state));
  } catch {}
};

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

function start(key, paper) {
  let ids;
  if (key === "review") ids = shuffle(state.miss);
  else if (key === EXAM) {
    ids = paperIds(paper);
    let from = 0;
    ids = rules(paper).sections.flatMap((s) => shuffle(ids.slice(from, (from += s.n))));
  } else ids = days[key].q.map((_, i) => key + "-" + i);
  const r = { ids, pos: 0, answers: {}, orders: ids.map(() => shuffle([1, 2, 3])) };
  if (key === EXAM) {
    r.paper = paper;
    r.flags = {};
    r.until = Date.now() + rules(paper).minutes * 60000;
  }
  state.runs[key] = r;
  state.at = key;
}
function mark(id, answer) {
  state.miss = state.miss.filter((x) => x !== id);
  if (answer !== 1) state.miss.push(id);
}
function finish(key) {
  const r = state.runs[key];
  delete state.runs[key];
  r.key = key;
  state.recent = r;
  onlyWrong = true;
  if (key === EXAM) {
    const s = tally(r);
    r.ids.forEach((id, i) => mark(id, r.answers[i]));
    state.history.push({ paper: r.paper, s });
    if (r.paper != null) {
      const old = state.exams[r.paper];
      const better =
        !old ||
        passed(s, r.paper) > passed(old.s, r.paper) ||
        (passed(s, r.paper) === passed(old.s, r.paper) && sum(s) > sum(old.s));
      state.exams[r.paper] = { s: better ? s : old.s, tries: (old?.tries || 0) + 1 };
    }
  } else if (key !== "review") state.done[key] = true;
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
};
const icon = (n) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
const pair = ([ja, en]) =>
  ja ? `<span lang="ja">${ja}</span><span class="en">${en}</span>` : `<span>${en}</span>`;
const link = (to, label, cls = "btn") => `<a class="${cls}" href="#${to}">${label}</a>`;
const act = (name, label, cls = "btn", more = "") =>
  `<button type="button" class="${cls}" data-act="${name}" ${more}>${label}</button>`;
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
    <section class="exit" aria-labelledby="exit-title">
      <div class="exit-head"><h2 id="exit-title"><span lang="ja"><ruby>模擬<rt>もぎ</rt></ruby><ruby>試験<rt>しけん</rt></ruby></span> Mock exams</h2>
      <p>36 questions in 60 minutes. Take any exam now, even before you finish the lessons.</p></div>
      ${tickets()}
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
const vocab = (d) => `<div class="words">${days[d].v.map((w) => `<div>${pair(w)}</div>`).join("")}</div>`;

// Every day in every course has the same three steps.
const STEPS = [
  ["read", "読む", "よむ", "Read"],
  ["words", "ことば", "", "Words"],
  ["practice", "練習", "れんしゅう", "Practice"],
];
const stepDone = (d, step) => (step === "practice" ? state.done[d] : state.steps[d]?.[step]);
const stepNow = (d) =>
  (state.runs[d] && "practice") || STEPS.map((s) => s[0]).find((s) => !stepDone(d, s)) || "read";
function lesson(d, step = stepNow(d)) {
  const x = days[d],
    r = state.runs[d],
    n = d + 1;
  const bar = STEPS.map(
    ([id, ja, kana, en], i) =>
      `<li class="${stepDone(d, id) ? "done" : ""}"><a href="#${id}-${n}" ${id === step ? 'aria-current="step"' : ""}><i>${stepDone(d, id) ? icon("tick") : i + 1}</i><span><span lang="ja">${kana ? `<ruby>${ja}<rt>${kana}</rt></ruby>` : ja}</span> ${en}${stepDone(d, id) ? '<span class="sr">, finished</span>' : ""}</span></a></li>`,
  ).join("");
  const body = {
    read: () => `<section class="story"><h2>A day at work</h2>${x.story.map((s) => `<p>${pair(s)}</p>`).join("")}</section>
      <h2>What you need to know</h2>
      <ol class="notes">${x.notes.map(([a, b, c, e]) => `<li><h3>${pair([a, b])}</h3><p>${pair([c, e])}</p></li>`).join("")}</ol>
      ${site.extra?.[d]?.() || ""}
      <p class="onward">${act("step", "I read it. Go to words" + icon("go"), "btn", `data-n="${d}" data-step="read"`)}</p>`,
    words: () => `<h2>${plural(x.v.length, "word")} for this day</h2><p>Read the list, then test yourself with flashcards.</p>${vocab(d)}
      <p class="onward">${link("cards-" + n, "Flashcards", "btn plain")} ${act("step", "Go to practice" + icon("go"), "btn", `data-n="${d}" data-step="words"`)}</p>`,
    practice: () => `<h2>${plural(x.q.length, "question")}</h2>
      <p>First ${plural(x.terms, "work question")}, then ${plural(x.q.length - x.terms, "word question")}. You see the answer and the reason after each one.</p>
      <p class="onward">${act("begin", (r ? "Continue at question " + (r.pos + 1) : state.done[d] ? "Practice again" : "Start practice") + icon("go"), "btn", `data-n="${d}"`)} ${link("exams", "Mock exams", "btn plain")}</p>`,
  }[step]();
  return `${sign(d)}<ol class="steps" aria-label="Steps of this day">${bar}</ol><div class="lesson">${body}<p class="quiet">Textbook pages: ${x.p}</p></div>`;
}
function cards(d) {
  if (deck?.d !== d) deck = { d, list: days[d].v.map((_, i) => i), size: days[d].v.length };
  const size = deck.size,
    left = deck.list.length;
  if (!left)
    return `<section class="narrow center"><h1>You know all ${size} words</h1><p>Now try them in questions.</p>
      ${act("step", "Go to practice" + icon("go"), "btn", `data-n="${d}" data-step="words"`)} ${act("deck", "Cards again", "btn plain")}</section>`;
  const w = days[d].v[deck.list[0]];
  return `<section class="narrow"><div class="row-head"><h1>Flashcards</h1><p>${left} left of ${size}</p></div>
    <div class="flash ${shown ? "open" : ""}"><p lang="ja">${w[0]}</p>${shown ? `<p class="meaning">${w[1]}</p>` : ""}</div>
    <div class="pairbtns">${shown ? act("again", "Again", "btn plain") + act("known", "I know it") : act("show", "Show meaning")}</div>
    <p>${link("words-" + (d + 1), "Back to the word list", "text")}</p></section>`;
}
const past = () =>
  state.history.length
    ? `<h2>Your results</h2><ol class="past" reversed>${[...state.history]
        .reverse()
        .map((h) => {
          const s = Array.isArray(h) ? h : h.s,
            p = Array.isArray(h) ? null : h.paper,
            ok = passed(s, p);
          return `<li><b>${examName(p)}</b><span>${rules(p)
            .sections.map((x, i) => `${x.en} ${s[i]}/${x.n}`)
            .join(", ")}</span><em class="${ok ? "ok" : ""}">${ok ? "Passed" : "Not yet"}</em></li>`;
        })
        .join("")}</ol>`
    : "";
function exams() {
  const r = state.runs[EXAM];
  return `<div class="row-head"><h1><span lang="ja"><ruby>模擬<rt>もぎ</rt></ruby><ruby>試験<rt>しけん</rt></ruby></span> Mock exams</h1></div>
    ${r ? `<p class="alert"><span>${examName(r.paper)} is still running. <b data-clock></b> left.</span> ${act("resume", "Continue exam" + icon("go"))}</p>` : ""}
    <section class="exit"><p>10 exams with 36 questions each. No question appears in two exams, so save some for your last week.</p>${tickets()}</section>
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
    <label class="check"><input type="checkbox" data-hide ${state.en ? "" : "checked"}> Hide English, like the real exam</label>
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
  const n = state.miss.length;
  return `<div class="row-head"><h1>Mistakes</h1><p>${n ? plural(n, "question") + " to fix" : ""}</p></div>${
    n
      ? `<p class="measure">Answer a question correctly to remove it from this list.</p>
         ${act("review", (state.runs.review ? "Continue practice" : "Practice mistakes") + icon("go"))}
         <ol class="missed">${state.miss.map((id) => `<li>${pair(question(id)[0])}</li>`).join("")}</ol>`
      : `<p class="measure">No mistakes saved. Questions you get wrong in lessons and exams are kept here so you can try them again.</p>${link("", "Go to the study plan")}`
  }`;
}
function explain(id, answer) {
  const [d, i] = id.split("-").map(Number),
    from = d < LESSONS ? d : days[d].source[i];
  return `<div class="explain ${answer === 1 ? "good" : "bad"}"><h2>${icon(answer === 1 ? "tick" : "cross")}${
    answer === 1
      ? '<span lang="ja">正解</span> Correct'
      : answer
        ? '<span lang="ja">不正解</span> Not correct'
        : "No answer"
  }</h2><p>${pair(question(id)[4])}</p>${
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
  let where = "Mistakes";
  if (isExam) {
    const [first, second] = rules(r.paper).sections;
    where = sectionName(i < first.n ? first : second);
  } else if (key !== "review") where = "Day " + (key + 1);
  return `<section class="quiz">
    <div class="quiz-top">${link(isExam ? "exams" : key === "review" ? "mistakes" : "practice-" + (key + 1), icon("cross") + '<span class="sr">Leave</span>', "leave")}
      <p>${where}</p><p class="count"><b>${i + 1}</b> / ${r.ids.length}</p>${isExam ? '<p class="clock" data-clock></p>' : ""}
      <progress max="${r.ids.length}" value="${isExam ? Object.keys(r.answers).length : i + (a ? 1 : 0)}" aria-label="Questions answered"></progress></div>
    <div class="ask"><div class="switches">${$(".tools").innerHTML}</div><h1>${pair(q[0])}</h1>
    <div class="choices">${r.orders[i]
      .map((v, n) => {
        const cls = reveal ? (v === 1 ? "yes" : v === a ? "no" : "dim") : a === v ? "chosen" : "";
        return `<button type="button" class="${cls}" data-act="pick" data-n="${v}" ${reveal ? "disabled" : isExam ? `aria-pressed="${a === v}"` : ""}><b>${n + 1}</b><span>${pair(q[v])}</span>${reveal && v === 1 ? icon("tick") : reveal && v === a ? icon("cross") : ""}</button>`;
      })
      .join("")}</div>
    <div role="status">${reveal ? explain(id, a) : ""}</div></div>
    <div class="quiz-foot">${
      isExam
        ? act("prev", icon("back") + '<span class="sr">Previous question</span>', "btn plain square", i ? "" : "disabled") +
          act("flag", icon("flag") + "<span>Check later</span>", "btn plain " + (r.flags?.[i] ? "on" : ""), `aria-pressed="${!!r.flags?.[i]}"`) +
          act("next", (last ? "Check answers" : "Next") + icon("go"))
        : act("next", (last ? "See result" : "Next") + icon("go"), "btn", a ? "" : "disabled")
    }</div></section>`;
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
function result() {
  const r = state.recent;
  if (!r) return null;
  const n = r.ids.length,
    right = r.ids.filter((_, i) => r.answers[i] === 1).length,
    isExam = r.key === EXAM || !!r.until;
  if (!isExam) {
    const next = r.key === "review" ? -1 : nextDay();
    return `<section class="narrow"><h1><span lang="ja">${right === n ? "よくできました" : "お<ruby>疲<rt>つか</rt></ruby>れさまでした"}</span><span class="en always">${r.key === "review" ? "Mistake practice finished" : "Day " + (r.key + 1) + " finished"}</span></h1>
      <p class="score"><b>${right}</b> / ${n} correct</p>
      ${right < n ? `<p>Wrong answers are saved in Mistakes.</p>` : ""}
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
      ? '<span lang="ja"><ruby>合格<rt>ごうかく</rt></ruby></span><span class="en always">You passed ' + examName(r.paper).toLowerCase() + "</span>"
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
  save();
  settings();
  document.body.classList.toggle("focus", tab === "quiz");
  $("nav").innerHTML = [
    ["plan", "", "Study plan"],
    ["exams", "exams", "Mock exams"],
    ["words", "words", "Words"],
    ["mistakes", "mistakes", "Mistakes"],
  ]
    .map(
      ([id, to, label]) =>
        `<a href="#${to}" ${tab === id ? 'aria-current="page"' : ""}>${icon(id)}<span>${label}</span>${id === "mistakes" && state.miss.length ? `<em>${state.miss.length}</em>` : ""}</a>`,
    )
    .join("");
  $("#main").innerHTML = html;
  clock();
  if (moved) {
    scrollTo(0, 0);
    $("#main").focus({ preventScroll: true });
  }
}
function render() {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (before !== location.hash && document.startViewTransition && !calm && !document.hidden)
    document.startViewTransition(draw);
  else draw();
}
function go(to) {
  if (location.hash.slice(1) !== to) history.pushState(null, "", to ? "#" + to : location.pathname + location.search);
  render();
}
function settings() {
  document.body.classList.toggle("noen", !state.en);
  document.body.classList.toggle("noruby", !state.ruby);
  for (const b of document.querySelectorAll("[data-set]")) b.setAttribute("aria-pressed", state[b.dataset.set]);
}
function clock() {
  const r = state.runs[EXAM];
  if (!r) return;
  const t = Math.ceil((r.until - Date.now()) / 1000);
  if (t <= 0) {
    finish(EXAM);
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
  exam(n, el) {
    start(EXAM, el.dataset.n === "full" ? "full" : n);
    go("quiz");
  },
  resume() {
    state.at = EXAM;
    go("quiz");
  },
  pick(v) {
    const key = state.at,
      r = state.runs[key];
    if (key !== EXAM && r.answers[r.pos]) return;
    r.answers[r.pos] = v;
    if (key !== EXAM) mark(r.ids[r.pos], v);
    render();
    if (key !== EXAM) $(".explain")?.scrollIntoView({ block: "nearest" });
  },
  next() {
    const key = state.at,
      r = state.runs[key];
    if (key !== EXAM && !r.answers[r.pos]) return;
    if (r.pos < r.ids.length - 1) {
      r.pos++;
      render();
      scrollTo(0, 0);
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
  show() {
    shown = true;
    render();
  },
  known() {
    deck.list.shift();
    shown = false;
    render();
  },
  again() {
    deck.list.push(deck.list.shift());
    shown = false;
    render();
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
    state[b.dataset.set] = !state[b.dataset.set];
    settings();
    save();
  }
});
document.addEventListener("change", (e) => {
  if ("hide" in e.target.dataset) {
    state.en = !e.target.checked;
    settings();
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
  if (e.key === "Enter" && !e.target.closest("button,a")) $("[data-act=next]:not([disabled])")?.click();
});
addEventListener("popstate", render);
setInterval(clock, 500);
draw();

// Checks every question. Run: node test.js. The same file is used in every course.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const get = (files, what) =>
  vm.runInNewContext(files.map((f) => fs.readFileSync(f, "utf8")).join("\n") + ";" + what);
const days = get(["data.js"], "days"),
  site = get(["site.js"], "site");
const plain = (s) => s.replace(/<rt>.*?<\/rt>|<[^>]+>/g, "");
const kanji = (s) => /[一-龯々]/.test(s.replace(/<ruby>.*?<\/ruby>/g, ""));

const seen = new Map();
days.forEach((d, i) => {
  if (i < 14) assert(d.q.length >= 20 && d.terms < d.q.length && d.v.length >= 8, "day " + (i + 1));
  if (i < 14) {
    assert(d.story.length === 2 && d.notes.length >= 7, "reading of day " + (i + 1));
    for (const [a, b, c, e] of [...d.story.map((s) => [...s, ...s]), ...d.notes])
      assert(a && b && c && e && !kanji(a) && !kanji(c), a);
  }
  for (const [ja, en] of [d.title, ...d.v]) assert(ja && en && !kanji(ja), ja);
  d.q.forEach((q, j) => {
    const at = i + "-" + j;
    assert.equal(q.length, 5, at);
    for (const k of [0, 1]) assert.equal(new Set(q.slice(1, 4).map((o) => plain(o[k]).toLowerCase())).size, 3, at);
    q.forEach(([ja, en], k) => {
      assert(en && (ja || (k === 4 && i === 15)), at);
      assert(!kanji(ja) && !ja.includes("<rt></rt>"), at + ja);
    });
    const text = plain(q[0][0]);
    assert(!seen.has(text), `${at} repeats ${seen.get(text)}: ${text}`);
    seen.set(text, at);
  });
});

// The length of a choice must not give the answer away.
days.forEach((d, i) => {
  for (const pick of [Math.max, Math.min]) {
    let right = 0;
    for (const q of d.q) {
      const size = q.slice(1, 4).map((o) => plain(o[0]).length),
        best = size.filter((n) => n === pick(...size)).length;
      if (size[0] === pick(...size)) right += 1 / best;
    }
    assert(right / d.q.length <= 0.45, `day ${i + 1}: ${Math.round((right / d.q.length) * 100)}% can be guessed from the length`);
  }
});
// Names asked in exams must be taught in the lessons. Descriptions such as 場所と利用時間 may stay.
const taught = days.slice(0, 14).map((d) => [...d.story, ...d.notes.map((n) => [n[0] + n[2]]), ...d.v, ...d.q.flat()].map((x) => plain(x[0])).join()).join();
const unknown = days[14].q.map((q) => plain(q[1][0])).filter((a) => a.length <= 12 && !/[うくぐすつぬぶむるい]$|\d/.test(a) && !taught.includes(a));
assert(unknown.length <= 45, "not in any lesson: " + unknown.join("、"));

assert.equal(days[14].q.length, 360);
for (const d of days.slice(14)) assert(d.source.length === d.q.length && d.source.every((n) => n >= 0 && n < 14));

// The ten exams: 36 questions each and no question in two exams.
const app = fs.readFileSync("app.js", "utf8");
const paperIds = vm.runInNewContext(
  "const EXAM=14,PAPERS=10,SIZE=36;" + app.match(/function paperIds[\s\S]*?\n}\n/)[0] + ";paperIds",
);
const used = new Set();
for (let n = 0; n < 10; n++) {
  const ids = [...paperIds(n)];
  assert.equal(new Set(ids).size, 36);
  assert.equal(new Set(ids.map((id) => plain(days[14].q[id.slice(3)][0][1]))).size, 36);
  const choices = ids.map((id) => days[14].q[id.slice(3)].slice(1, 4).map((o) => plain(o[0])).sort().join("|"));
  assert(new Set(choices).size >= 35, "exam " + (n + 1) + " repeats choices");
  ids.forEach((id) => used.add(id));
}
assert.equal(used.size, 360);
assert.equal(site.exam.sections.reduce((n, s) => n + s.n, 0), 36);
if (site.full) assert.equal(site.full.sections.reduce((n, s) => n + s.n, 0), days[15].q.length);
console.log(seen.size, "different questions,", days.reduce((n, d) => n + d.v.length, 0), "words, 10 exams of 36 without repeats");

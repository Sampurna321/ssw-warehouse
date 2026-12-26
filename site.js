// Settings for this course. app.js and style.css are the same file in every course.
const site = {
  key: "soko-warehouse-v1",
  letter: "S",
  exam: {
    minutes: 60,
    sections: [
      { ja: "学科", ruby: "がっか", en: "Theory", n: 24, pass: 15 },
      { ja: "実技", ruby: "じつぎ", en: "Practical", n: 12, pass: 8 },
    ],
    note: "The real test is longer: 30 theory and 20 practical questions, 40 minutes each, and 60% to pass each part. Exams 1 to 10 are shorter with the same 60% goal. The full-length exam has the real number of questions.",
  },
  full: {
    minutes: 80,
    sections: [
      { ja: "学科", ruby: "がっか", en: "Theory", n: 30, pass: 18 },
      { ja: "実技", ruby: "じつぎ", en: "Practical", n: 20, pass: 12 },
    ],
  },
  extra: { 4: stacking, 5: marks, 8: hazards },
  migrate,
};

// Two layers of a pallet seen from above, one drawing per stacking pattern.
function stacking() {
  const half = (y) => [[0, y, 30, 15], [30, y, 30, 15]];
  const same = [0, 15, 30, 45].flatMap(half);
  const pin = [[0, 0, 40, 20], [40, 0, 20, 40], [20, 40, 40, 20], [0, 20, 20, 40]];
  const brick = [[0, 0, 20, 40], [20, 0, 20, 40], [40, 0, 20, 40], [0, 40, 30, 20], [30, 40, 30, 20]];
  return (
    "<h3>Look at two layers from above</h3><div class='drawings'>" +
    [
      ["Column: every layer the same", same, 0],
      ["Alternate: turn each layer 90°", same, 90],
      ["Pinwheel: a gap in the centre", pin, 90],
      ["Brick: mixed directions", brick, 180],
    ]
      .map(
        ([name, boxes, turn]) =>
          "<figure><svg viewBox='0 0 140 64' aria-hidden='true'>" +
          [0, 1]
            .map(
              (layer) =>
                `<g transform="translate(${layer * 76 + 1} 2) rotate(${turn * layer} 30 30)" class="layer${layer}">` +
                boxes.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`).join("") +
                "</g>",
            )
            .join("") +
          `</svg><figcaption>${name}</figcaption></figure>`,
      )
      .join("") +
    "</div>"
  );
}
const cues = (list, pages) =>
  "<h3>Remember the symbols</h3><ul class='cues'>" +
  list.map(([s, t]) => `<li><span aria-hidden="true">${s}</span>${t}</li>`).join("") +
  `</ul><p class="quiet">These are only memory cues. Check the printed symbols on textbook pages ${pages}.</p>`;
function marks() {
  return cues([["☂", "Keep dry"], ["↑↑", "This way up"], ["🍷", "Fragile"], ["🚫🔥", "No flames"], ["⑥", "Stack six layers at most"]], "87–89");
}
function hazards() {
  return cues([["💥", "Explosive"], ["🔥", "Flammable"], ["🔥○", "Oxidizer"], ["☠", "Acute toxicity"], ["❗", "Irritant"], ["🌳🐟", "Harms the environment"]], "109–113");
}

// Moves progress saved by the first Sōko website into the shared format.
function migrate(old, days) {
  const next = { done: {}, miss: [], ruby: old.f !== false, en: old.e !== false };
  for (let i = 0; i < 12; i++) if (old.done?.[i]) next.done[i] = true;
  for (const key of old.miss || []) {
    const [type, a, b] = String(key).split(":");
    let id;
    if (type === "p" && days[a]?.q[b]) id = a + "-" + b;
    if (type === "m" && days[15].q[a]) id = "15-" + a;
    if (type === "v" && days[a]?.v[b]) {
      const n = days[a].q.findIndex((q, i) => i >= days[a].terms && q[1][0] === days[a].v[b][0]);
      if (n >= 0) id = a + "-" + n;
    }
    if (id && !next.miss.includes(id)) next.miss.push(id);
  }
  // Old days 13 and 14 were the two halves of the 50-question exam, saved as percentages.
  const [theory, practical] = [old.best?.[12], old.best?.[13]];
  if (theory != null && practical != null)
    next.exams = { full: { s: [Math.round(theory * 0.3), Math.round(practical * 0.2)], tries: 1 } };
  return next;
}

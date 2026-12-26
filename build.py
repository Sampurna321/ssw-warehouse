"""Builds data.js from the files in content/. Run: python build.py"""
import json, re
from pathlib import Path
from furigana import groups, pair, question, read_stories, report, ruby

here = Path(__file__).resolve().parent / "content"
old = json.loads((here / "original.json").read_text(encoding="utf8"))
D, V, P, T = (old[k] for k in "DVPT")


def marked(s):
    s = re.sub(r"(\d)\{分\}\[ぶん\]", r"\1{分}[ふん]", s).replace("{札}[さつ]", "{札}[ふだ]")
    s = re.sub(r"\{米\}\[(まい|べい)\]", "{米}[こめ]", s).replace("{箱}[ばこ]", "{箱}[はこ]").replace("しさこしょう", "ゆびさしこしょう")
    s = s.replace("{予定}[よてい]{日}[ひ]", "{予定}[よてい]{日}[び]").replace("{入庫}[にゅうこ]{時}[とき]", "{入庫}[にゅうこ]{時}[じ]")
    s = re.sub(r"((?:1|１)[1-35-9１-３５-９]|(?:2|２)[1-35-9１-３５-９]|30)\{日\}\[か\]", r"\1{日}[にち]", s).replace("{品番}[しなばん]", "{品番}[ひんばん]")
    s = re.sub(r"\{何\}\[なん\](?=[をもがに])", "{何}[なに]", s)
    return re.sub(r"\{([^}]+)\}\[([^\]]+)\]", r"<ruby>\1<rt>\2</rt></ruby>", s)


def plain(s):
    return re.sub(r"\{([^}]+)\}\[[^\]]+\]", r"\1", re.sub("<rt>.*?</rt>|<[^>]+>", "", s))


days = []
for i in range(12):
    q = []
    for ja, en, options, note in P[i]:
        why = D[i][note]
        q.append([[marked(ja), en], *[[marked(a), b] for a, b in options], [marked(why[2]), plain(why[3])]])
    days.append(dict(title=[marked(T[i][0]), T[i][1]], p=T[i][2], v=[[marked(a), b] for a, b in V[i]], q=q))
for line in (here / "extra-days.txt").read_text(encoding="utf8").splitlines():
    title, pages, words = line.split("|")
    v = [pair(w.replace("_", " ")) for w in words.split(" ")]
    days.append(dict(title=pair(title), p=pages, v=v, q=[]))

# The story and notes of every day. D in original.json now only explains the first practice questions.
for day, extra in zip(days, read_stories(here / "reading.txt")):
    day.update(extra)

# Daily practice: situations first, then "which word means…" questions.
lines = (here / "practice.txt").read_text(encoding="utf8").splitlines()
i = 0
terms = {}
while i < len(lines):
    if lines[i][0] == "#":
        day = days[int(lines[i][1:]) - 1]
        i += 1
    elif lines[i][0] == "@":
        options = lines[i].split("|")[1:]
        day["q"] += [question(options, k, l) for k, l in enumerate(lines[i + 1:i + 4])]
        i += 4
    else:
        terms.setdefault(id(day), []).append(lines[i][1:].split("|"))
        i += 1
for n, day in enumerate(days):
    day["terms"] = len(day["q"])
    words = {plain(w[0]): w for w in day["v"]}
    items = terms[id(day)]
    for term, _ in items:
        if term not in words:
            title = next((x for x in D[n] if plain(x[0]) == term), None) if n < 12 else None
            assert title, (n + 1, term)
            words[term] = [marked(title[0]), title[1]]
            day["v"].append(words[term])
    for k, (term, meaning) in enumerate(items):
        ja, en = meaning.split("/", 1)
        options = [words[items[(k + j) % len(items)][0]] for j in (0, 1, 3)]
        day["q"].append([[ruby(f"「{ja}」を表す言葉はどれですか。"), f"Which term means “{en}”?"], *options,
                         [options[0][0] + ruby(f"は「{ja}」という意味です。"), f"{options[0][1]}: {en}."]])

# Extra words for the list and flashcards. They have no "which term" question.
for line in (here / "words.txt").read_text(encoding="utf8").splitlines():
    d, *w = line.split("|")
    days[int(d) - 1]["v"] += map(pair, w)

# Mock exams: ten blocks of 36. Each block takes one group from every topic file.
topics = [groups(f) for f in sorted((here / "exams").glob("t*.txt"))]
topics += [groups(f) for f in sorted((here / "exams").glob("p*.txt"))]
assert len(topics) == 12 and all(len(t) == 10 for t in topics)
bank = [(int(day) - 1, q) for block in range(10) for t in topics for day, qs in [t[block]] for q in qs]
days.append(dict(title=pair("模擬試験/Mock exams"), v=[], q=[q for _, q in bank], source=[d for d, _ in bank]))

# The full-length exam: "day|question|right|wrong|wrong|reason" on each line of full.txt.
full = [line.split("|") for line in (here / "full.txt").read_text(encoding="utf8").splitlines()]
days.append(dict(title=pair("本番と同じ長さの試験/Full-length exam"), v=[], q=[[pair(x) for x in q] for _, *q in full],
                 source=[int(d) - 1 for d, *_ in full]))

Path(__file__).with_name("data.js").write_text(
    "const days=" + json.dumps(days, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf8", newline="\n")
print([(len(d["v"]), len(d["q"])) for d in days])
report()

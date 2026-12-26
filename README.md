# Sōko · 物流倉庫1号

Japanese and English practice for the SSW 1 warehouse logistics exam: https://sampurna321.github.io/ssw-warehouse/

- 14 lessons with the same three steps: Read (a work story and key ideas), Words, Practice. 338 questions in total
- 10 mock exams with 36 different questions each (24 theory, 12 practical, 60 minutes)
- One full-length exam with 50 questions, like the real test (30 theory, 20 practical)
- Exams and lessons can be opened in any order. Progress stays in the browser.

## Learning tools

- Listen: the browser's own Japanese voice reads stories, notes, words, questions and explanations, normal or slow. Course words are read like their furigana. No audio files. Without a Japanese voice the buttons are hidden. There is no Listen button on exam questions.
- Today's review: ten questions, mistakes first, then weak points from finished days. After one round it says it is done for today.
- Fixed mistakes come back after 1 day and again after 4 days. Flashcard words come back after 1, 3, 7, 21 and 60 days.
- Review shows each day's score. A mistake counts as wrong until it was also answered correctly on later days.
- Exams start without English. The readiness goal is 3 passes in a row. Only exams without English count, and only if the exam is new or the last try was more than 14 days ago.
- Unanswered exam questions are not saved as mistakes. A running exam can be stopped. Several open tabs share the same progress.
- `test.js` fails if answers can be guessed from the length of the choices, or if too many exam answers are missing from the lessons.
- `sw.js` saves the course for use without internet. `manifest.json` lets students add it to the home screen.

## Files

| File | Use |
| --- | --- |
| `content/practice.txt` | Work and word questions for each day |
| `content/exams/` | Mock exam questions, one file per topic. Group n of every file goes in block n |
| `content/reading.txt` | A story and the notes for each day |
| `content/extra-days.txt` | Titles and words of days 13 and 14 |
| `content/words.txt` | Extra words for the word lists and flashcards |
| `content/full.txt` | The full-length exam: `day, question, right, wrong, wrong, reason` separated by a vertical bar |
| `content/original.json` | Words, questions and explanations from the first version (its notes are no longer used) |
| `readings.txt`, `furigana.py` | Furigana. Add a line `漢字:かんじ` to correct a reading |
| `build.py` | Makes `data.js` from the files above |
| `site.js` | Settings of this course and the update of old saved progress |
| `app.js`, `style.css`, `furigana.py`, `readings.txt`, `sw.js`, `test.js`, `verify.py` | The same files as in `宿泊/1号`. Copy every change to both |

A question group is one line `@day|choice 1|choice 2|choice 3` and three lines `question|explanation`. Question 1 has answer 1, and so on. Japanese and English are separated by `/`.

## Build and test

```
python -m pip install fugashi unidic-lite jaconv playwright
python build.py
node test.js
python verify.py
```

Set `PYTHONIOENCODING=utf-8` on Windows. Add new questions at the end: saved mistakes use question positions.

## Design rules

- Colours are variables at the top of `style.css`, with a dark set under `[data-theme="dark"]`. Use `--mark` for coloured text and borders, and `--line` only behind white text. `verify.py` checks the contrast in both modes.
- Dark mode follows the device. The moon button saves a choice in `machi-theme`, shared with the home page and the other courses.
- Daily goal: 10 answers or flashcards. The week shows study days. Missing a day has no penalty.
- After an answer the page stays at the question, and the result opens in a panel at the bottom.
- Movement is short, plays once, and is off for people who prefer less motion.

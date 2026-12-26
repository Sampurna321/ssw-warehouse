# Sōko · 物流倉庫1号

Japanese and English practice for the SSW 1 warehouse logistics exam: https://sampurna321.github.io/ssw-warehouse/

- 14 lessons with the same three steps: Read (a work story and key ideas), Words, Practice. 338 questions in total
- 10 mock exams with 36 different questions each (24 theory, 12 practical, 60 minutes)
- One full-length exam with 50 questions, like the real test (30 theory, 20 practical)
- Exams and lessons can be opened in any order. Progress stays in the browser.

## Files

| File | Use |
| --- | --- |
| `content/practice.txt` | Work and word questions for each day |
| `content/exams/` | Mock exam questions, one file per topic. Group n of every file goes in block n |
| `content/reading.txt` | A story for each day, and the notes of days 13 and 14 |
| `content/extra-days.txt` | Titles and words of days 13 and 14 |
| `content/original.json` | Notes, words and questions from the first version |
| `readings.txt`, `furigana.py` | Furigana. Add a line `漢字:かんじ` to correct a reading |
| `build.py` | Makes `data.js` from the files above |
| `site.js` | Settings of this course and the update of old saved progress |
| `app.js`, `style.css`, `furigana.py`, `test.js`, `verify.py` | The same files as in `宿泊/1号`. Copy every change to both |

A question group is one line `@day|choice 1|choice 2|choice 3` and three lines `question|explanation`. Question 1 has answer 1, and so on. Japanese and English are separated by `/`.

## Build and test

```
python -m pip install fugashi unidic-lite jaconv playwright
python build.py
node test.js
python verify.py
```

Set `PYTHONIOENCODING=utf-8` on Windows. Add new questions at the end: saved mistakes use question positions.

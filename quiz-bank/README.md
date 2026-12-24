# Weekly quiz bank

The Worker loads one reviewed JSON file for the current Monday–Saturday story week:

`quiz-bank/YYYY-MM-DD.json`

The date is the Monday (IST) of the quiz week. For example, the week beginning 7 December 2026 uses `quiz-bank/2026-12-07.json`.

## Required format

```json
{
  "week_start": "2026-12-07",
  "title": "Weekly Quiz — Stories from 7 to 12 December 2026",
  "questions": [
    {
      "en": "English question",
      "te": "తెలుగు ప్రశ్న",
      "options": [
        { "en": "English option A", "te": "తెలుగు ఎంపిక A" },
        { "en": "English option B", "te": "తెలుగు ఎంపిక B" },
        { "en": "English option C", "te": "తెలుగు ఎంపిక C" },
        { "en": "English option D", "te": "తెలుగు ఎంపిక D" }
      ],
      "answer": 0
    }
  ]
}
```

The `questions` array must contain exactly 25 questions. `source_stories` should list the exact published Story titles used; the Worker does not require six daily Story posts. Every question and all four options must have non-empty English and Telugu text. `answer` is a zero-based integer from 0 to 3.

## Preparation and publishing

1. Prepare questions using only the Stories actually published during that week. Do not assume a Story exists for every calendar day; record the exact source Story titles in `source_stories`.
2. Review factual accuracy, Telugu/English meaning alignment, age suitability (8–15), and duplicate questions.
3. Add the dated JSON file to this folder before Sunday 4:00 PM IST.
4. At 4:00 PM IST, the Worker loads the bank and saves it as an Admin-reviewable D1 draft. The Admin's **Generate / Retry Draft** action reads the file again after 4:00 PM.
5. Review the 25 questions in Admin. The scheduled job publishes the draft by itself at 8:00 PM IST, with retries until 8:10 PM. **Publish Prepared Quiz** stays available if the job fails.
6. To correct a question after 4:00 PM, edit the dated JSON file on `main`, wait 5 minutes (GitHub caches the file), then press **Generate / Retry Draft**. The saved draft is replaced with the corrected file. If the file cannot be read or is invalid, the saved draft stays. A published quiz is never replaced.

The quiz preparation path does not call Workers AI and does not consume Workers AI neurons.

## When there is no file for the week

If `quiz-bank/YYYY-MM-DD.json` does not exist, the Worker makes the draft from `quiz-bank/story-questions.json`. It uses only the stories published from Monday to Saturday of that week and shares the 25 places evenly between them. A file for the week always wins.

```json
{ "stories": [ { "title_en": "Exact English title of the story", "questions": [ { "en": "...", "te": "...", "hi": "...", "options": [ { "en": "...", "te": "...", "hi": "..." } ], "answer": 0 } ] } ] }
```

- Each question has the same format as above. `hi` is optional; with it, the Hindi quiz needs no AI translation on Sunday night.
- Write at least 5 questions for each story, so that five stories are enough for a full quiz.
- If the week's stories have fewer than 25 questions, no draft is made and Admin names the stories without questions.

## Keeping answers private

This repository is public, so a file in this folder can be read on GitHub before Sunday's quiz. To keep answers private:

1. Create a private repository (for example `mad7289/Neti-Bharatam-quiz`) with the same `quiz-bank/YYYY-MM-DD.json` layout.
2. Make sure the Worker's `GITHUB_TOKEN` secret can read that repository (fine-grained token, Contents: read).
3. Add a Worker variable `QUIZ_BANK_REPO` with the value `mad7289/Neti-Bharatam-quiz`.

The Sunday 4 PM IST draft load and the Admin "Generate / Retry Draft" button then read from the private repository. Nothing else changes. The website itself never serves this folder.

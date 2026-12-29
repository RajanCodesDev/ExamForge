# Daily Quiz: upload API, JSON format, and generator prompt

Daily Quiz gives each profile a fresh paper every day with **+1 for a correct answer**
and **−0.25 for a wrong answer**. The number of questions is flexible: a paper can use
any combination of the four sections (**General Knowledge**, **English**, **General
Agriculture**, **Quantitative Aptitude**) with **1–100 questions per section** and up to
**200 questions total**. Legacy 15 GK + 15 English (30-question) and four-section
60-question papers are just common examples. Total marks equal the total number of
questions. Papers are generated outside the app by a scheduled chatbot/automation that
keeps memory of previously asked questions, and are uploaded through the token-protected
Supabase Edge Function documented below.

## How the app uses a Daily Quiz

1. After sign-in or profile creation, onboarding asks which exam paper the learner is
   preparing for. Choices come from the **Exam Library** sections (`exam_sections`), so
   **ASRB Prelims**, **ASRB Mains**, **NET English**, and any admin-created type such as
   **NET** are selectable. The choice can be changed at any time in
   **Settings → Target paper**.
2. The **Daily Quiz** tab has a separate section (tab) for each exam type. Selecting a
   section loads today's published paper for that type from the public `daily_quizzes`
   table (local calendar date, `YYYY-MM-DD`). A newly published exam library type is
   added automatically without a code change.
3. Inside each exam-type section, **Previous quizzes** lists every earlier published
   paper for that paper name in compact rows. Any listed paper can be started, resumed,
   retaken, and reviewed. The upload endpoint accepts the same payload for every type;
   for example, an upload with `"paper": "NET"` creates the **NET** Daily Quiz section
   and paper source IDs such as `daily-quiz-YYYY-MM-DD-net`.
4. The payload is strictly validated in the renderer, converted into a normal immutable
   test definition, and stored in Supabase Postgres as a standalone test/version. It is
   intentionally **not** inserted into `test_imports`, so a Daily Quiz never appears in
   or gets deleted from the personal Test Library while attempts and results remain
   first-class history.
5. If the server is unreachable, the app shows the cached copy for today, or the latest
   downloaded copy for that paper with a clear notice. Starting, pausing, resuming,
   expiry submission, scoring, review, and history use the same exam engine.
6. Each date/paper has a deterministic source ID:
   `daily-quiz-YYYY-MM-DD-<paper-slug>` (for example
   `daily-quiz-2026-12-22-asrb-prelims` or `daily-quiz-2026-12-22-ssc-cgl`).
   Uploading changed content for the same date/paper creates a new immutable version
   (the server increments `revision`); an identical retry is a no-op.

The authoritative payload schema is
[`src/domain/dailyQuiz/schema.ts`](../src/domain/dailyQuiz/schema.ts). The Edge Function
has a mirrored validator in
[`supabase/functions/upload-daily-quiz/validation.ts`](../supabase/functions/upload-daily-quiz/validation.ts);
keep both in sync.

## Supabase setup

The project files are:

- [`supabase/migrations/20261222_create_daily_quizzes.sql`](../supabase/migrations/20261222_create_daily_quizzes.sql)
  — table, constraints, indexes, RLS public-read policy, and grants.
- [`supabase/migrations/20261230_daily_quiz_papers.sql`](../supabase/migrations/20261230_daily_quiz_papers.sql)
  — allows arbitrary paper names and adds `app_daily_quiz_list` for the Previous
  quizzes archive.
- [`supabase/migrations/20261231_exam_type_targets.sql`](../supabase/migrations/20261231_exam_type_targets.sql)
  — lets `profiles.target_paper` store any exam library type (for example `NET` or
  `NET English`) and keeps exam library names aligned with Daily Quiz paper names.
- [`supabase/migrations/20261232_admin_delete_exam_section.sql`](../supabase/migrations/20261232_admin_delete_exam_section.sql)
  — lets an admin delete an exam library category and clean its catalog entries, test
  labels, and student target-paper selections.
- [`supabase/functions/upload-daily-quiz/index.ts`](../supabase/functions/upload-daily-quiz/index.ts)
  — upload endpoint (Deno Edge Function).
- [`supabase/functions/upload-daily-quiz/validation.ts`](../supabase/functions/upload-daily-quiz/validation.ts)
  — strict Zod payload validation and canonical SHA-256 hashing.

Apply the migration and deploy the function (one-time, from the repository root with the
Supabase CLI linked to the project):

```bash
supabase db push
supabase secrets set DAILY_QUIZ_UPLOAD_TOKEN="<long-random-secret>"
supabase functions deploy upload-daily-quiz --no-verify-jwt
```

`--no-verify-jwt` disables Supabase's platform JWT check so the function can authenticate
automations with its own `x-upload-token` header. The function still checks the token in
constant time before reading or writing anything. Never put `DAILY_QUIZ_UPLOAD_TOKEN` in
the app bundle, repository, or chatbot prompt; store it only in the automation's secret
store and Supabase function secrets. Rotate it with
`supabase secrets set DAILY_QUIZ_UPLOAD_TOKEN="<new-secret>"` if it leaks.

The table is publicly readable only for `published = true` rows via the project's
publishable/anon key. Writes require the service-role key, which exists only inside the
Edge Function runtime. Do not add anon/authenticated write policies.

## Upload endpoint

**Method and URL**

```text
POST https://vjshfyjpmglkprqvzccl.supabase.co/functions/v1/upload-daily-quiz
```

This is the embedded project URL from [`src/config/cloud.ts`](../src/config/cloud.ts); if
you deploy to a different Supabase project, replace the host with that project's URL (or
read `SUPABASE_URL` from your environment variables). The anon/publishable key is also in
`src/config/cloud.ts`; automations should read both from environment variables.

> **Deployment status:** the repository supplies the SQL migration and Edge Function, but
> the embedded Supabase project must have them applied/deployed (and
> `DAILY_QUIZ_UPLOAD_TOKEN` set) before this endpoint accepts uploads. Until then requests
> return `404` and the app shows the not-published or offline-cache state.

**Headers**

```text
Content-Type: application/json
apikey: <SUPABASE_ANON_KEY>
x-upload-token: <DAILY_QUIZ_UPLOAD_TOKEN>
```

**Example request**

```bash
curl -X POST "$SUPABASE_URL/functions/v1/upload-daily-quiz" \
  -H "Content-Type: application/json" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "x-upload-token: $DAILY_QUIZ_UPLOAD_TOKEN" \
  --data-binary @public/samples/sample-daily-quiz.json
```

A complete valid payload is in
[`public/samples/sample-daily-quiz.json`](../public/samples/sample-daily-quiz.json).

**Responses**

| Status | Meaning |
|---|---|
| `201` | Created the first published paper for that date + paper. |
| `200` | Updated changed content (`status: "updated"`, revision +1) or identical retry (`status: "unchanged"`, revision unchanged). |
| `400` | Body was not valid JSON. |
| `401` | Missing or wrong `x-upload-token`. |
| `405` | Method other than `POST`/`OPTIONS`. |
| `422` | Payload failed schema validation; `details` lists `{ path, message }` issues. |
| `500` / `502` | Server secret missing or Supabase read/write failed; safe to retry with backoff. |

Example success body:

```json
{
  "ok": true,
  "status": "created",
  "date": "2026-12-22",
  "paper": "ASRB Prelims",
  "revision": 1
}
```

Uploading the same content again returns `status: "unchanged"` and keeps the revision.
The app compares the payload content hash with its cached version, so no extra version
is created locally on retries either.

## JSON payload format

Every object is strict: unknown keys are rejected. A paper can contain **1–20 subjects**
and **1–100 questions per subject**, with at most **200 questions total**.

Two section formats are accepted (use one, never both):

1. **Structured `sections` array (recommended, supports any subject names):**

```json
{
  "schemaVersion": "1.0",
  "date": "2026-12-29",
  "paper": "NET",
  "title": "NET Daily Quiz - 2026-12-29",
  "durationSeconds": 900,
  "sections": [
    {
      "title": "English Literature",
      "questions": [
        {
          "prompt": "Who wrote 'Pride and Prejudice'?",
          "options": ["Jane Austen", "Charlotte Bronte", "Virginia Woolf", "George Eliot"],
          "correctOptionIndex": 0,
          "explanation": "Jane Austen published Pride and Prejudice in 1813.",
          "topic": "English Literature",
          "difficulty": "easy"
        }
      ]
    },
    {
      "title": "Language Aptitude",
      "questions": [
        {
          "prompt": "Choose the synonym of 'concise'.",
          "options": ["Brief", "Lengthy", "Obscure", "Complex"],
          "correctOptionIndex": 0,
          "explanation": "Concise means giving a lot of information clearly in few words.",
          "topic": "Vocabulary",
          "difficulty": "medium"
        }
      ]
    }
  ]
}
```

Each entry in `sections` must contain exactly `title` and `questions`. Subject titles
must be 2–80 characters and unique (case-insensitive). Question prompts must be unique
across the whole paper.

2. **Legacy flat section keys (`gk`, `english`, `generalAgriculture`,
   `quantitativeAptitude`)** remain supported for existing papers and automations:
   all four keys are optional, at least one is required, and each present array accepts
   1–100 questions. Structured `sections` and legacy keys cannot be mixed in one payload.

The database stores the payload as JSONB, so custom subject names need no migration.
The Edge Function validation (and the renderer validator) must be redeployed/updated to
accept the new `sections` format.

```json
{
  "schemaVersion": "1.0",
  "date": "2026-12-22",
  "paper": "ASRB Prelims",
  "title": "ASRB Prelims Daily Quiz - 22 Dec 2026",
  "durationSeconds": 1800,
  "gk": [
    {
      "prompt": "Which house of the Indian Parliament is known as the Council of States?",
      "options": ["Lok Sabha", "Rajya Sabha", "Legislative Assembly", "Vidhan Parishad"],
      "correctOptionIndex": 1,
      "explanation": "The Rajya Sabha is the upper house and represents the states and union territories.",
      "topic": "Indian Polity",
      "difficulty": "medium"
    }
  ],
  "english": [
    {
      "prompt": "Choose the word closest in meaning to 'diligent'.",
      "options": ["Careless", "Hardworking", "Quick-tempered", "Uninterested"],
      "correctOptionIndex": 1,
      "explanation": "Diligent means showing steady and careful effort; hardworking is the closest synonym.",
      "topic": "Vocabulary",
      "difficulty": "easy"
    }
  ]
}
```

The abbreviated snippet above is illustrative; include only the sections you want and
give each included section 1–100 unique questions. See the shipped sample for a complete
30-question shape.

### Top-level fields

| Field | Type | Rules |
|---|---|---|
| `schemaVersion` | string | Must be `"1.0"`. |
| `date` | string | `YYYY-MM-DD`, a real Gregorian calendar date. Use the quiz's local date. |
| `paper` | string | Any paper name from 2 to 80 characters, such as `"ASRB Prelims"`, `"ASRB Mains"`, or `"SSC CGL"`. Whitespace is trimmed/collapsed and control characters are rejected. The paper name automatically becomes its Daily Quiz section. |
| `title` | string (optional) | 2–200 characters. Defaults to `<paper> Daily Quiz - <date>`. |
| `durationSeconds` | integer (optional) | 300–7200; defaults to `1800` (30 minutes). Set a longer duration when desired (for example `2160` for a 60-question paper). |
| `sections` | array (optional) | Structured subject list: 1–20 objects with unique `title` and `questions` (1–100 each). Replaces the legacy keys below. |
| `gk` | array (optional) | Legacy: 1–100 question objects. |
| `english` | array (optional) | Legacy: 1–100 question objects. |
| `generalAgriculture` | array (optional) | Legacy: 1–100 question objects. |
| `quantitativeAptitude` | array (optional) | Legacy: 1–100 question objects. |

### Question fields

| Field | Type | Rules |
|---|---|---|
| `prompt` | string | 1–5000 characters; must be unique across every question in the paper after trimming, lowercasing, and collapsing whitespace. |
| `options` | string[] | Exactly 4 non-empty options (each 1–1000 chars), unique within the question (case-insensitive). |
| `correctOptionIndex` | integer | `0`, `1`, `2`, or `3` matching the option array position. |
| `explanation` | string (optional) | 1–5000 characters. Shown in result review. |
| `topic` | string (optional) | 1–80 characters; also used as the question's analytics tag. |
| `difficulty` | string (optional) | `"easy"`, `"medium"`, or `"hard"`; defaults to `"medium"`. The generator prompt below prefers medium/hard but may include a few easy questions. |

The app converts each question to a single-choice MCQ with `marks: 1` and
`negativeMarks: 0.25`. Structured `sections` use their exact `title` values as test
sections; legacy features map to **General Knowledge**, **English**, **General
Agriculture**, and **Quantitative Aptitude**. Prompt uniqueness is checked across every
subject/section. Total questions and total marks are computed from the uploaded payload,
so variable-length multi-subject papers work without code changes.

## ASRB source briefs used for generation

### ASRB Prelims — General Knowledge

- **Scope:** General awareness of environment and society; current events; everyday
  observation and experience in a scientific aspect; India and neighbouring countries —
  History, Culture, Geography, Economic Science, General Policy, and Scientific Research.
- **Official pattern:** 25 objective MCQs · 25 marks · +1 per correct answer / −0.25 per
  wrong answer · available in English and Hindi.
- **Daily Quiz use:** GK questions are written in clear English for the app's
  single-prompt schema. Avoid questions whose answer depends on a language-specific
  wordplay or translation nuance.

### ASRB Prelims — General English

- **Scope:** Correct English understanding, basic comprehension, and writing ability.
- **Official pattern:** 25 objective MCQs · 25 marks · +1 per correct answer / −0.25 per
  wrong answer · English only.
- **Daily Quiz use:** English questions cover vocabulary, grammar, spelling, idioms,
  sentence correction, and short reading comprehension.

## Chatbot system prompt (Gemini scheduler or any automation)

**Admin prompt builder:** Admins can open **Admin → Daily Quiz AI prompt**, choose an exam
library category, date, duration, and then add or remove subjects and set a question count
for each subject. The generated prompt and starter JSON schema update automatically to
match the chosen subjects; the layout is remembered per exam paper in that browser. This
works for any exam type and any valid subject/question count (1–20 subjects, 1–100
questions each, 200 total).

Use the prompt below in the scheduled generation job. The automation must keep its own
persistent memory of previously generated questions and fill `{{DATE}}`, `{{PAPER}}`, and
`{{PREVIOUS_QUESTIONS}}` before calling the model. Leave `{{UPLOAD_TOKEN}}` as a placeholder
in the prompt; substitute the real token only in the HTTP request sent by the automation.

```text
You are an expert ASRB (Assam Public Service Commission / Agricultural Scientists Recruitment Board combined competitive examination) content setter. You generate one Daily Quiz paper per calendar date for the ExamForge app.

TASK
Create a fresh Daily Quiz for DATE = {{DATE}} and PAPER = {{PAPER}} (for example "ASRB Prelims", "ASRB Mains", or another paper name).
This runs once every calendar day. Return ONLY one valid JSON object matching the schema below. No markdown fences, no commentary, no trailing text.

DELIVERY API (used by the automation after you return the JSON)
- Method: POST
- URL: https://vjshfyjpmglkprqvzccl.supabase.co/functions/v1/upload-daily-quiz
- Headers:
  Content-Type: application/json
  apikey: sb_publishable_YLMSL75L-NJitH08aXyisw_VBT3M5dE
  x-upload-token: {{UPLOAD_TOKEN}}
- Body: the exact JSON object you return, with no wrapper or markdown.
- The automation injects {{UPLOAD_TOKEN}} from its secret store. Never print, repeat, or include the upload token in your response.
- Expected responses: HTTP 201/200 success; HTTP 422 validation details (fix and retry once); HTTP 5xx/network errors (retry with backoff).

OUTPUT SCHEMA (strict — unknown keys are rejected)
{
  "schemaVersion": "1.0",
  "date": "{{DATE}}",
  "paper": "{{PAPER}}",
  "title": "<PAPER> Daily Quiz - <human-readable date>",
  "durationSeconds": 1800,
  "gk": [ question objects, optional ],
  "english": [ question objects, optional ],
  "generalAgriculture": [ question objects, optional ],
  "quantitativeAptitude": [ question objects, optional ]
}
Each question object must be:
{
  "prompt": "question text",
  "options": ["option A", "option B", "option C", "option D"],
  "correctOptionIndex": 0 | 1 | 2 | 3,
  "explanation": "short factual explanation",
  "topic": "short topic label",
  "difficulty": "easy" | "medium" | "hard"
}

HARD VALIDATION RULES
1. Include any combination of the four section keys. Each included section must contain 1–100 questions, at least one section is required, and the total must not exceed 200 questions. Unless the automation specifies exact counts, default to 15 questions per included section (30 for GK + English, 60 when all four sections are used).
2. Every question must have exactly 4 distinct, non-empty options. correctOptionIndex must be an integer 0–3 and must point to the single correct option.
3. Prompts must all be unique across every section, even after ignoring case and extra spaces. NEVER repeat, paraphrase, or reuse any question from PREVIOUSLY ASKED QUESTIONS below — treat that list as permanently banned.
4. Use only the allowed keys. Every prompt, explanation, topic, and option must be a non-empty string. Keep explanations under 300 characters, topics under 80 characters, and prompts under 500 characters. Each included section must have 1–100 questions and the total must not exceed 200.
5. Do not use markdown, LaTeX delimiters, HTML, or numbering inside option text.
6. Verify every fact, calculation, and grammar answer before finalising. Only one answer must be defensible under standard exam conventions. Do not write "all of the above" or "none of the above".
7. Use current affairs only up to your reliable knowledge for {{DATE}}; prefer stable, verifiable facts when recent events are uncertain.

ASRB PRELIMS — GENERAL KNOWLEDGE BRIEF
General awareness of environment and society; current events; everyday observation and experience in a scientific aspect; India and neighbouring countries — History, Culture, Geography, Economic Science, General Policy, and Scientific Research.
Official ASRB Prelims pattern for reference: 25 objective MCQs · 25 marks · +1 per correct answer, −0.25 per wrong answer; the official paper is bilingual (English and Hindi). In this app's Daily Quiz schema, write the GK questions in clear English and avoid translation-dependent wordplay.

ASRB PRELIMS — GENERAL ENGLISH BRIEF
Correct English understanding, basic comprehension, and writing ability.
Official ASRB Prelims pattern for reference: 25 objective MCQs · 25 marks · +1 per correct answer, −0.25 per wrong answer; English only.
Across the English questions, mix vocabulary (synonyms, antonyms, one-word substitution, idioms), grammar and sentence correction, spelling, and at least one short comprehension-based item or sentence-completion item.

OPTIONAL FULL-PAPER SECTIONS
Include "generalAgriculture" (general agriculture and allied sciences) and "quantitativeAptitude" (numerical/quantitative) when requested; 15 questions each with "durationSeconds": 2160 is the standard full paper. Omit sections not requested by the automation.

ASRB MAINS NOTE
For PAPER = "ASRB Mains", keep the same format with a slightly deeper analytical/current-affairs emphasis appropriate for Mains preparation while staying strictly within objective single-choice MCQs.

DIFFICULTY, TRAPS, AND RANDOMISATION
- Prefer medium to high difficulty: aim for roughly 5–6 medium, 7–8 hard, and at most 1–2 easy questions per section.
- Include 2–3 trap-style questions per section that test careful reading, common misconceptions, or close distractors. Every trap must still have exactly one factually correct, defensible answer under standard exam conventions.
- Randomise question order within each section, topic order, and the position of the correct answer across 0–3 so A/B/C/D are used roughly evenly with no visible pattern.
- Do not repeat the same question template or swap only a name/number from a previously asked question.

DISTRIBUTION
- GK: spread the questions across geography, history/culture, polity/general policy, economy, environment/science, and current events. For ASRB Prelims, touch India and neighbouring countries where relevant.
- English: spread the questions across vocabulary, grammar/usage, spelling/idioms, and comprehension/writing-skills style MCQs.
- Vary topics from the previous day and avoid clustering too many questions from one topic.

PREVIOUSLY ASKED QUESTIONS (never repeat or closely paraphrase these):
{{PREVIOUS_QUESTIONS}}

If the previous-questions list is empty, generate fresh questions normally. If a topic is crowded in the memory list, choose a different topic or angle.
```

### Memory and scheduling instructions for the automation

1. Store a rolling JSON/CSV list of every previously uploaded question prompt per paper
   (including date, section, and topic). Keep at least the last 180 days or 2,700 GK +
   2,700 English prompts for that paper, whichever is larger.
2. Before each generation, replace `{{PREVIOUS_QUESTIONS}}` with a compact list of prior
   prompts (or the most relevant recent subset plus topic counts) and set `{{DATE}}` to
   the local calendar date in `YYYY-MM-DD` and `{{PAPER}}` to the target paper.
3. Run the generation for the target paper, parse the response, and verify locally that
   each included section has 1–100 items, at least one section is present, and the total
   is at most 200 items before uploading.
4. POST the JSON to the upload endpoint shown in the prompt with the `apikey` and
   `x-upload-token` headers; substitute the real upload token only in the HTTP request.
   Only append the questions to memory after a `200`/`201` response. On `422`, send the
   validation `details` back to the model for one corrected retry; on network/5xx errors,
   retry with exponential backoff (the endpoint is idempotent for identical content).
5. Never put the upload token in the prompt sent to the model or in the generated paper.
   Keep the token in the scheduler's secret store.

## Offline and security notes

- The app never needs the upload token. It reads only public `published = true` rows and
  treats the payload as untrusted input: strict schema validation runs before conversion
  or storage, and the existing test definition schema validates the final object again.
- A malformed published row is not cached and shows a clear "could not be read" state.
- Daily Quiz tests are standalone immutable versions; deleting a library test cannot
  delete them, and they are not included in profile shared-test discovery.
- `daily_quiz_cache` stores only `(quiz_date, paper) → test_id/test_version_id` and fetch
  metadata in Supabase Postgres. `app_daily_quiz_list` never returns draft
  (`published = false`) papers.

# Test Import Format (schemaVersion 1.0)

ExamForge imports a test from a single UTF-8 JSON file. The file is validated in full
before anything is written: one invalid field rejects the whole file, and nothing is
stored. Two complete examples ship with the app:

- [`public/samples/sample-general-knowledge.json`](../public/samples/sample-general-knowledge.json)
- [`public/samples/sample-technical.json`](../public/samples/sample-technical.json)

The authoritative schema is [`src/domain/test/schema.ts`](../src/domain/test/schema.ts).
This document explains the format and the rules the schema enforces.

## Top-level object

Every object in the file is strict: an unknown key is a validation error, not a warning.
The top level must look like this:

```json
{
  "schemaVersion": "1.0",
  "id": "my-test",
  "version": 1,
  "title": "My Test",
  "description": "Optional summary shown in the library.",
  "category": "Practice",
  "subject": "General Knowledge",
  "difficulty": "easy",
  "durationSeconds": 900,
  "passingMarks": 8,
  "totalMarks": 16,
  "negativeMarking": { "enabled": false, "marks": 0 },
  "shuffleQuestions": false,
  "shuffleOptions": false,
  "scoring": { "mode": "all_or_nothing", "wrongOptionPenalty": 0 },
  "language": "en",
  "tags": ["sample", "general-knowledge"],
  "instructions": "Answer all questions. The attempt autosaves.",
  "sections": []
}
```

| Field | Required | Rules |
|---|---|---|
| `schemaVersion` | yes | Must be exactly `"1.0"`. |
| `id` | yes | Stable test ID, 2–80 characters: letters, digits, `.`, `_`, `-`; starts with a letter or digit. Keep it unchanged across versions. |
| `version` | yes | Integer 1–100000. A changed file must use a higher version; see [Versioning](#versioning-and-re-imports). |
| `title` | yes | 2–200 characters after trimming. |
| `description` | no | Up to 5,000 characters; defaults to an empty string. |
| `category` | yes | 1–200 characters, e.g. `Practice`, `Mock Exam`. |
| `subject` | yes | 1–200 characters, e.g. `General Knowledge`. |
| `difficulty` | yes | `easy`, `medium`, or `hard`. |
| `durationSeconds` | yes | Integer 10–86400 (24 hours). |
| `passingMarks` | yes | Number 0–100000 and no greater than the computed total. `0` uses the default 40% pass rule. |
| `totalMarks` | no | If present, must equal the sum of all question marks (within 0.001). Omit it to let the app compute and store the total. |
| `negativeMarking` | no | `{ "enabled": boolean, "marks": number }`; `marks` is 0–1000. Defaults to disabled/0. Enabling with `marks: 0` is an error. |
| `shuffleQuestions` | no | Boolean, default `false`. |
| `shuffleOptions` | no | Boolean, default `false`. Assertion–reason options are never shuffled. |
| `scoring` | no | Test-wide default: `mode` is `all_or_nothing` or `partial`; `wrongOptionPenalty` is 0–1. Defaults to all-or-nothing. |
| `language` | no | `en`, `hi`, or `bilingual`; default `en`. This is metadata only — any Unicode content is accepted. |
| `tags` | no | Up to 50 non-empty strings, 1–50 characters each. |
| `instructions` | no | Up to 10,000 characters. |
| `sections` | yes | At least one section. |

## Sections

```json
{
  "id": "section-everyday",
  "title": "Everyday knowledge",
  "description": "Optional section description.",
  "questions": []
}
```

- `id` (required) must be unique within the test.
- `title` (required) is 1–200 characters.
- `description` is optional, up to 2,000 characters.
- `questions` needs at least one question.

Question IDs must be unique across the **whole test**, not just within a section.
Section IDs must also be unique.

## Common question fields

All six question types share these fields:

| Field | Required | Rules |
|---|---|---|
| `id` | yes | Unique in the test. 1–80 characters: letters, digits, `.`, `_`, `:`, `-`; starts with a letter or digit. |
| `type` | yes | One of the six types below. |
| `prompt` | yes | 1–20,000 characters. Markdown, GFM tables, KaTeX, and code fences are supported. |
| `explanation` | no | Up to 20,000 characters; shown during review. |
| `marks` | yes | Positive number, at most 1,000. |
| `negativeMarks` | no | 0–1,000 and no greater than `marks`; overrides the test-level penalty for this question. |
| `difficulty` | no | `easy`, `medium`, or `hard`. |
| `tags` | no | Up to 30 strings, each 1–50 characters. Tags drive topic analytics. |
| `scoring` | no | Per-question override: `{ "mode": "all_or_nothing" }` or `{ "mode": "partial", "wrongOptionPenalty": 0–1 }`. |

Partial scoring is only valid for `multiple_choice`, `match_the_following`, and
`ordering`. A partial rule on a single-answer type is rejected.

## Question types

### `single_choice`

```json
{
  "id": "q1",
  "type": "single_choice",
  "prompt": "Which planet is known as the **Red Planet**?",
  "marks": 2,
  "options": [
    { "id": "a", "text": "Venus" },
    { "id": "b", "text": "Mars" }
  ],
  "correctOptionId": "b"
}
```

- 2–26 options; option IDs must be unique and option text must not repeat within the
  question (case-insensitive).
- `correctOptionId` must reference one of the options.

### `multiple_choice`

```json
{
  "id": "q2",
  "type": "multiple_choice",
  "prompt": "Select every prime number.",
  "marks": 4,
  "scoring": { "mode": "partial", "wrongOptionPenalty": 0.25 },
  "options": [
    { "id": "two", "text": "2" },
    { "id": "three", "text": "3" },
    { "id": "four", "text": "4" }
  ],
  "correctOptionIds": ["two", "three"]
}
```

- 2–26 options, same option rules as above.
- `correctOptionIds` needs at least one unique ID, and every ID must exist.
- With all-or-nothing scoring, the selection must match the correct set exactly.
- With partial scoring, the award is
  `marks / totalOptions × (correctSelected − wrongSelected × wrongOptionPenalty)`,
  clamped to 0–`marks`.

### `true_false`

```json
{
  "id": "q3",
  "type": "true_false",
  "prompt": "Binary search runs in O(log n) time on a sorted array.",
  "marks": 1,
  "correctAnswer": true
}
```

`correctAnswer` is a boolean. No options are stored.

### `assertion_reason`

```json
{
  "id": "q4",
  "type": "assertion_reason",
  "prompt": "Select the option that best describes both statements.",
  "assertion": "An index can make a SELECT faster.",
  "reason": "An index can reduce the number of rows scanned.",
  "marks": 3,
  "options": [
    { "id": "both", "text": "Both are true, and the reason explains the assertion." },
    { "id": "both-not", "text": "Both are true, but the reason does not explain it." }
  ],
  "correctOptionId": "both"
}
```

- `assertion` and `reason` are required strings with the same 20,000-character limit as
  `prompt`.
- 2–26 options; `correctOptionId` must exist.
- Options are semantic, so `shuffleOptions` is ignored for these questions.

### `match_the_following`

```json
{
  "id": "q5",
  "type": "match_the_following",
  "prompt": "Match each status code with its meaning.",
  "marks": 4,
  "scoring": { "mode": "partial", "wrongOptionPenalty": 0.25 },
  "leftItems": [
    { "id": "s200", "text": "200" },
    { "id": "s404", "text": "404" }
  ],
  "rightItems": [
    { "id": "ok", "text": "OK" },
    { "id": "missing", "text": "Not Found" }
  ],
  "correctPairs": [
    { "leftId": "s200", "rightId": "ok" },
    { "leftId": "s404", "rightId": "missing" }
  ]
}
```

- 2–20 left items and 2–20 right items, with unique IDs on each side.
- Every left item must appear exactly once in `correctPairs`.
- Each `leftId` and `rightId` must reference an existing item. Right-side items may be
  left unused as distractors.
- Partial scoring awards per correctly matched pair, minus the wrong-pair penalty.

### `ordering`

```json
{
  "id": "q6",
  "type": "ordering",
  "prompt": "Order the request lifecycle.",
  "marks": 3,
  "scoring": { "mode": "partial", "wrongOptionPenalty": 0.25 },
  "items": [
    { "id": "request", "text": "Browser requests the document" },
    { "id": "render", "text": "Browser renders the page" },
    { "id": "interact", "text": "User interacts" }
  ],
  "correctOrder": ["request", "render", "interact"]
}
```

- 2–30 items with unique IDs.
- `correctOrder` must contain every item exactly once and reference only existing IDs.

## Negative marking and partial credit

- A question is **unanswered** when its response is empty; it scores 0 and does not
  trigger a penalty.
- An incorrect all-or-nothing answer deducts the question's `negativeMarks`, or the
  test-level `negativeMarking.marks` when the question does not override it. Disabled
  test-level negative marking means no deduction.
- Question-level `negativeMarks` above the question's own `marks` is a hard error.
  A test-level penalty above a question's marks only produces a warning, so fixed
  penalties that intentionally exceed low-value questions remain possible.
- Partial credit never goes below 0 or above the question's `marks`.
- The attempt score is the sum of question awards and may be negative if penalties
  exceed awards. Percentages are computed against the maximum marks.

## Validation rules

The import is rejected if any of these fail:

- JSON syntax or UTF-8 decoding.
- The strict field shapes above; unknown fields are errors.
- Duplicate section IDs, question IDs, option/item IDs, correct-option IDs, or
  ordering IDs.
- Duplicate option text inside one question.
- An answer reference to a nonexistent option, item, or pair endpoint.
- A match question that does not cover every left item exactly once.
- An ordering question whose `correctOrder` does not contain every item exactly once.
- `passingMarks` greater than the computed total.
- A declared `totalMarks` that differs from the computed sum.
- Negative marking enabled with a zero penalty.
- Partial scoring on `single_choice`, `true_false`, or `assertion_reason`.
- A question's `negativeMarks` greater than its `marks`.

Validation is all-or-nothing. The import runs in one SQLite transaction; if any insert
fails, no test, version, section, question, or import-history row is left behind.

## Warnings (do not block import)

- `totalMarks` omitted; the computed total is used.
- Duration under one minute.
- A test-level negative penalty larger than some questions' marks.
- Option shuffling requested for an assertion–reason question (ignored).
- Questions without explanations.
- A test with no tags.
- Duplicate question prompts.
- Remote Markdown images (`http://` or `https://`). Prefer data URLs so the test is
  fully available offline.

## Versioning and re-imports

A test has a stable `id`. Each import stores an immutable version snapshot, and
attempts keep their own question snapshots, so importing a new version never changes
history.

1. **New `id`** → creates a new test at the supplied version.
2. **Same `id`, same version, same content hash** → safe no-op; no duplicate rows.
3. **Same `id`, same version, different content** → rejected. Increase `version`.
4. **Same `id`, higher version, content already imported** → rejected; the content
   hash is version-independent, so bumping the number alone cannot create a new
   version.
5. **Same `id`, higher version, new content** → imports a new immutable version.
6. **Same `id`, version lower than the latest imported version** → rejected.

Versions are per test, compare by number, and are never deleted by the app. To correct
a paper after students have attempted it, import the corrected content as the next
higher version; the old version remains readable and old attempts still reference it.

## Content rendering

- Markdown and GFM tables are rendered with `react-markdown` + `remark-gfm`.
- Inline math uses `$...$` and display math uses `$$...$$` (KaTeX).
- Code fences are syntax-highlighted.
- Images use Markdown syntax: `![alt](url)`. Remote images require a network connection
  unless they are already cached; embedded data URLs are the reliable offline option.
- Hindi/Devanagari and any other Unicode text can be stored directly as UTF-8. Use
  `language` for metadata and filtering, not to restrict the content.

Exam sections (`ASRB Prelims`, `ASRB Mains`, `NET English`) are library metadata stored on
the database `tests` row, not fields in the import JSON. Assigning or clearing an exam section
from the library does not change the test definition, its version number, or its content hash.

## Importing

1. Sign in to any profile.
2. Open **Import a test**.
3. Choose a `.json` file or paste its contents.
4. Select **Validate and preview**. Check the computed questions, marks, sections,
   duration, type distribution, warnings, and SHA-256 content hash.
5. Select **Import test**. The result reports the version written or that no changes
   were needed.
6. Open the test from the library to see its version history and start an attempt.

Only `.json` files are accepted by the file picker, and the import screen rejects
non-JSON content before writing anything.

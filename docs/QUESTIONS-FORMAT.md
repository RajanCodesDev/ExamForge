# Questions Format

ExamForge supports six question types, each with a strict JSON schema validated on import. All questions share common fields and have type-specific requirements.

## Common Fields (all types)

| Field | Required | Rules |
|---|---|---|
| `id` | yes | Unique in the test. 1-80 chars: letters, digits, `.`, `_`, `:`, `-`; starts with letter/digit |
| `type` | yes | One of: `single_choice`, `multiple_choice`, `true_false`, `assertion_reason`, `match_the_following`, `ordering` |
| `prompt` | yes | 1-20,000 chars. Markdown, GFM tables, KaTeX, and code fences supported |
| `explanation` | no | Up to 20,000 chars; shown during review |
| `marks` | yes | Positive number, at most 1,000 |
| `negativeMarks` | no | 0-1,000 and no greater than `marks`; overrides test-level penalty |
| `difficulty` | no | `easy`, `medium`, or `hard` |
| `tags` | no | Up to 30 strings, each 1-50 chars. Drive topic analytics |
| `scoring` | no | Per-question override: `{ "mode": "all_or_nothing" }` or `{ "mode": "partial", "wrongOptionPenalty": 0-1 }` |

## Question Types

### `single_choice`

- 2-26 options; option IDs must be unique; option text must not repeat (case-insensitive)
- `correctOptionId` must reference one of the options

### `multiple_choice`

- 2-26 options; `correctOptionIds` needs at least one ID; every ID must exist
- All-or-nothing: selection must match exact set
- Partial: `marks / totalOptions * (correct - wrong * penalty)`, clamped 0-marks

### `true_false`

- `correctAnswer` is boolean; no options stored

### `assertion_reason`

- `assertion` and `reason` are required strings (20,000-char limit same as prompt)
- 2-26 options; `correctOptionId` must exist
- `shuffleOptions` is ignored (options are semantic)

### `match_the_following`

- 2-20 left items and 2-20 right items; unique IDs on each side
- Every left item must appear exactly once in `correctPairs`
- Partial scoring: per correctly matched pair minus wrong-pair penalty

### `ordering`

- 2-30 items with unique IDs
- `correctOrder` must contain every item exactly once, referencing only existing IDs

## Validation Rules (import rejected if any fail)

- JSON syntax/UTF-8 decoding
- Strict field shapes; unknown fields are errors
- Duplicate section IDs, question IDs, option/item IDs, correct-option IDs, ordering IDs
- Duplicate option text inside one question
- Answer reference to nonexistent option/item/pair endpoint
- Match question not covering every left item exactly once
- Ordering question whose `correctOrder` does not contain every item exactly once
- `passingMarks` greater than computed total
- Declared `totalMarks` differing from computed sum
- Negative marking enabled with zero penalty
- Partial scoring on `single_choice`, `true_false`, or `assertion_reason`
- A question's `negativeMarks` greater than its `marks`

## Versioning

- Test has stable `id`; each import stores immutable version snapshot
- Attempts keep their own question snapshots
- Importing new version never changes history (see `docs/IMPORT-FORMAT.md` for full rules)

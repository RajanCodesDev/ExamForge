# UI Improvements Plan (mobile + library)

Status: `[ ]` pending · `[~]` in progress · `[x]` done

## 1. Android/Xiaomi edge-to-edge navbar safe area
- [x] Add safe-area inset handling for mobile header/drawer/main (top/bottom/inline) so status bar/cutout does not crowd the navbar on full-screen phones.
- [x] Audit sticky exam header for the same issue.
- [x] Verify desktop layout unchanged; run typecheck/lint.

## 2. Help page mobile responsiveness
- [x] Make "On this page" TOC collapsible on small screens; keep sticky desktop nav.
- [x] Improve small-screen readability for dense tables/code blocks (wrapping/spacing/horizontal scroll affordance).
- [x] Add scroll-margin/safe anchor offset for section headings.
- [x] Verify on narrow viewport logic via responsive classes; run typecheck/lint.

## 3. Test library sections (superseded)

- [x] Original split: "Your Tests" = tests imported by the current profile (from `test_imports`); "Global Library" = all tests on the device. That split was later superseded: Global Library was removed as redundant under cloud sync, leaving only the current profile's tests organized by exam sections, with username search + import-all and per-card delete/long-press bulk delete.
- [x] Expose ownership flag in test summary query/repo/service (`importedByCurrentUser`) using existing import/version records (no migration).
- [x] Update Tests page UI into two sections with counts and per-section empty states; keep existing filters/archive/resume behavior.
- [x] Add/update tests for ownership classification and UI behavior.
- [x] Run typecheck/lint/tests.

## Release / verification
- [x] Run standard gates (typecheck, lint, targeted tests). 
- [x] Build Android debug APK and report path.

## 4. Mobile overflow follow-up (Help + Results)
- [x] Remove the global table `min-w` so tables can shrink; add safe wrapping (`min-w-0`, `break-words`) to dense cells.
- [x] Help: shorten the copy action to an icon + "Copy", wrap the JSON code block, and render the field/question reference tables as stacked cards below `sm`.
- [x] Results: wrap section title/score rows, render topic performance as stacked cards below `sm`, and let review titles wrap instead of truncating.
- [x] Guard page-level horizontal scroll with `body { overflow-x: hidden }` while keeping inner table scrolling.
- [x] Verified at a 390 px viewport with a Playwright overflow probe on Dashboard, Library, Help, Results, History, Analytics, Leaderboard, Profile, and Settings: zero page-level overflow.
- [x] Rebuilt the debug APK.

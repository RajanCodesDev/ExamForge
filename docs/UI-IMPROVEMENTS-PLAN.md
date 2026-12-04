# UI Improvements Plan (mobile + library)

Status: `[ ]` pending · `[~]` in progress · `[x]` done

## 1. Android/Xiaomi edge-to-edge navbar safe area
- [ ] Add safe-area inset handling for mobile header/drawer/main (top/bottom/inline) so status bar/cutout does not crowd the navbar on full-screen phones.
- [ ] Audit sticky exam header for the same issue.
- [ ] Verify desktop layout unchanged; run typecheck/tests.

## 2. Help page mobile responsiveness
- [ ] Make "On this page" TOC collapsible on small screens; keep sticky desktop nav.
- [ ] Improve small-screen readability for dense tables/code blocks (wrapping/spacing/horizontal scroll affordance).
- [ ] Add scroll-margin/safe anchor offset for section headings.
- [ ] Verify on narrow viewport; run typecheck/tests.

## 3. Test library sections (Global Library / Your Tests)
- [ ] Define split: "Your Tests" = tests imported by the current profile (any version/import by this user). "Global Library" = all tests available on this device (shared library). A test imported by you may appear in both sections for quick access.
- [ ] Expose ownership flag in test summary query/repo/service (`importedByCurrentUser`) using existing import/version records (no migration).
- [ ] Update Tests page UI into two sections with counts and per-section empty states; keep existing filters/archive/resume behavior.
- [ ] Add/update tests for ownership classification and UI behavior.
- [ ] Run typecheck/lint/tests.

## Release / verification
- [ ] Run standard gates (typecheck, lint, test, build:web). 
- [ ] Build Android debug APK and report path.

# Architecture Decision Records (ADRs)

This directory captures significant architectural, security, vendor, and data-model decisions for **Spill The Beans (`Caf-Finance`)** so future contributors—and anyone onboarding to the codebase—understand *why* things were built the way they are.

## Should we backfill old ADRs?

No bulk backfill is required. Keep ADRs focused and practical:
- Add a new ADR going forward whenever a choice introduces an external dependency, changes security boundaries, alters core financial formulas, or trades off an obvious alternative.
- If an older choice later becomes controversial or needs revisiting, document the new decision (and reference the existing blueprint/specs in `docs/`).

## Naming Convention

`NNNN-short-kebab-title.md` (e.g., `0001-gemini-vision-zread-scanner.md`).

## Index

| ADR | Title | Status | Date |
| :--- | :--- | :--- | :--- |
| [0001](0001-gemini-vision-zread-scanner.md) | Gemini Vision Z-Read Scanner with Line-by-Line Verification | Accepted | 2026-12-13 |

## Template

```markdown
# NNNN: Short Decision Title

**Date:** YYYY-MM-DD
**Status:** Proposed | Accepted | Superseded by [NNNN](...)

## Context
What problem are we solving, and what constraints matter?

## Decision
What did we choose to build or adopt?

## Consequences
What becomes easier, what becomes harder, and what operational/security rules apply?

## Alternatives Considered
What other options were evaluated and why were they not chosen?
```

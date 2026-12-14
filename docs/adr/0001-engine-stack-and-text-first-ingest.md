# ADR 0001: Engine stack and text-first ingest

- Status: Accepted
- Date: 2026-11-11
- Amended: 2026-12-14

## Context

CSV and Excel files often contain values that look like numbers or dates but must remain identifiers or text. Examples include postal codes with leading zeros, mixed date formats, and strings such as N/A in a numeric column.

Converting values too early can lose information. The engine must preserve the source representation and make type changes through explicit, auditable rules.

## Decision

- Read source values as text during ingest.
- Use Polars for data transformations, profiling, and scoring.
- Use openpyxl in read-only mode to read Excel files and to build XLSX outputs.
- Use explicit rules to parse and standardize values after ingest.
- Keep the engine as a reusable Python package with no web or network code.
- Keep browser-specific behavior in browser/adapter.py and the Web Worker integration.
- Keep API and job orchestration in backend/. The backend calls the engine pipeline rather than implementing cleaning rules.
- Record applied changes in the change log.

## Consequences

- Leading zeros and other source formatting are preserved until an explicit rule changes them.
- Type conversions are visible and can be reviewed.
- The engine can be used by the browser adapter and the local FastAPI backend.
- Rule behavior requires tests because the engine performs its own parsing and confidence decisions.
- The design keeps cleaning logic separate from the UI, browser runtime, and API layer.

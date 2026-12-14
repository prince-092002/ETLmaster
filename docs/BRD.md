# Business Requirements Document

**Product:** ETLmaster  
**Status:** Current MVP scope  
**Last updated:** 2026-12-14

## 1. Business need

Business, finance, and operations teams often receive CSV and Excel files that are not ready for reporting or analysis. Common issues include inconsistent dates, mixed category names, blank rows, duplicate records, malformed numeric values, and unclear values.

Users often correct these issues by hand. This work takes time. It can also produce inconsistent results and make it hard to explain what changed.

ETLmaster provides a repeatable file-cleaning workflow. It profiles source data, identifies common issues, applies safe transformations, asks users to review uncertain changes, and provides a record of the changes.

## 2. Business objective

Help users prepare spreadsheet data for downstream reporting and analysis while preserving the source file and maintaining a clear audit trail.

The MVP must:
- Make common data-quality issues visible before cleaning.
- Apply deterministic and explainable cleaning rules.
- Keep judgment-based changes under user control.
- Show the effect of cleaning through before-and-after quality measures.
- Produce reusable and inspectable output files.

## 3. Target users

| User | Need |
|---|---|
| Business or data analyst | Prepare source files for analysis and reporting. |
| Finance analyst | Standardize financial exports before reconciliation and reporting. |
| Operations analyst | Clean sales, inventory, purchasing, and service records. |
| Small-business operator | Improve spreadsheet quality without writing code. |

These are intended user groups. They are not claims about measured customer adoption.

## 4. Scope

### In scope
- Upload CSV and XLSX files.
- Select a worksheet and header row when needed.
- Profile rows, columns, value patterns, and data-quality dimensions.
- Apply the ten cleaning rules defined in the technical contract.
- Use automatic, suggestion, and flag action modes.
- Allow users to approve, reject, or adjust supported suggestions.
- Show processing status and cleaning results.
- Provide before-and-after quality scores and a filterable change log.
- Export the cleaned file, HTML report, YAML recipe, and change log.
- Run the public application in the browser and retain a local FastAPI server mode for development and testing.

### Out of scope
- User accounts, authentication, and team workspaces.
- Long-term cloud storage of uploaded files.
- Direct database, ERP, or SaaS connectors.
- Domain-specific enrichment from external sources.
- AI-generated cleaning decisions.
- A guarantee that every data issue can be corrected automatically.

## 5. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | The user can upload a supported CSV or XLSX file. The application validates the file before processing. | Must |
| FR-02 | The user can select the worksheet and header row when the file format requires it. | Must |
| FR-03 | The application profiles the dataset and displays quality information before cleaning. | Must |
| FR-04 | The engine checks for the ten documented categories of data-quality issues. | Must |
| FR-05 | The application applies safe automatic fixes and presents uncertain changes for user review. | Must |
| FR-06 | The application can flag outliers without changing the original numeric value. | Must |
| FR-07 | The application shows processing progress and a clear error when a job cannot finish. | Must |
| FR-08 | The application shows before-and-after scores and a filterable change log. | Must |
| FR-09 | The user can download clean CSV and XLSX files, an HTML report, a YAML recipe, and a change log. | Must |
| FR-10 | Every output is derived from a cleaned copy. The uploaded source file remains unchanged. | Must |

## 6. Business rules

1. The original upload is never overwritten.
2. The engine reads source values as text first. It applies type changes through explicit rules.
3. A safe and sufficiently clear change may be applied automatically.
4. An uncertain or judgment-based change is presented for approval.
5. A flag adds information. It does not silently replace the source value.
6. The change log records the rule, row, column, old value, new value, action, and timestamp for each applied change.
7. Values that cannot be corrected safely remain unchanged and may be listed as issues.

The exact thresholds and schemas are maintained in the technical contract. That document is the source of truth for engine and API behavior.

## 7. Data and operating assumptions

- Supported source formats are CSV and XLSX.
- The hosted browser application accepts files up to 20 MB.
- The local FastAPI server mode accepts files up to 50 MB by default.
- The live application runs the cleaning engine in a Web Worker through Pyodide. File contents are processed in the browser and are not sent to the ETLmaster API in this mode.
- The browser application keeps the active dataset and results in the open tab. A refresh or closed tab clears the run.
- The repository includes synthetic files with known injected errors and a public Chicago Food Inspections sample.
- The public dataset has no ground-truth labels. Its before-and-after quality scores are not accuracy measures.

## 8. Non-functional requirements

| Area | Requirement |
|---|---|
| Data integrity | Do not overwrite the source file. Do not change values unless a documented rule supports the change. |
| Traceability | Record applied changes and provide a downloadable change log. |
| Explainability | Show the reason and examples for proposed changes where available. |
| Privacy | In live browser mode, process file contents in the browser rather than uploading them to the application API. |
| Usability | Provide clear progress, validation errors, and review controls. |
| Accessibility | Support keyboard use, visible focus, readable contrast, and mobile layouts. |
| Performance | Enforce published upload limits and avoid files beyond the supported runtime capacity. |

## 9. Measures of success

The project uses the following measures on synthetic files with known injected errors:

- **Detection recall:** share of injected errors that the engine fixes, changes, flags, lists as left alone, or identifies at the column level.
- **Cell-level detection recall:** share of injected errors identified at the exact cell.
- **Fix recall:** share of injected errors that end in the expected correct form.
- **Precision:** share of applied changes that are correct.
- **Damaged cells:** cells without injected errors that changed incorrectly.

The current held-out evaluation reports 96.7% detection recall, 80.9% cell-level detection recall, 69.1% fix recall, 100% precision, and zero damaged cells across 7,281 compared cells. The test set contains 3,474 injected errors. See the evaluation results for definitions and detail.

## 10. Known risks and limits

- Missing values can be detected, but the original value cannot be reconstructed.
- Ambiguous dates require the user to select the intended day/month order.
- Some category abbreviations and typos are too ambiguous to merge safely.
- The public Chicago dataset has no ground truth, so its score improvement does not prove every change is correct.
- The live browser session does not persist through a page refresh.

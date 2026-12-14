# User Stories and Acceptance Criteria

**Product:** ETLmaster  
**Last updated:** 2026-12-14

These stories describe the current MVP workflow. Detailed field schemas and rule behavior are defined in the technical contract.

## Epic 1: Upload and inspect a file

### US-01 — Upload a source file

**As a** business or data analyst,  
**I want** to upload a CSV or Excel file,  
**so that** I can check and clean the data without editing the source manually.

**Acceptance criteria**
- The application accepts supported CSV and XLSX files.
- The application rejects unsupported or oversized files with a clear message.
- The original upload is not overwritten.
- The application provides a sample file that lets a user try the workflow.

### US-02 — Select the source layout

**As a** user working with an Excel workbook or a file with a title row,  
**I want** to select the worksheet and header row,  
**so that** the engine profiles the intended table.

**Acceptance criteria**
- The user can select a supported worksheet for an XLSX file.
- The user can specify the header row when needed.
- The profile uses the selected worksheet and header row.

### US-03 — Review the data profile

**As a** data analyst,  
**I want** to see row counts, column details, detected patterns, and data-quality scores,  
**so that** I can understand the source file before cleaning it.

**Acceptance criteria**
- The profile shows dataset and column-level information.
- The quality score is shown before cleaning.
- The profile identifies cleaning proposals and values that the engine leaves unchanged.
- The user can move to the review stage after profiling completes.

## Epic 2: Review and clean data

### US-04 — Review proposed changes

**As a** user responsible for data accuracy,  
**I want** to inspect proposed fixes and sample before-and-after values,  
**so that** I can decide which uncertain changes are suitable.

**Acceptance criteria**
- Each proposal identifies the rule and affected column or table.
- The user can inspect available examples and explanations.
- Suggestions that require judgment are not applied until approved.
- The user can reject a suggestion and keep the source values.

### US-05 — Apply safe fixes and preserve exceptions

**As a** data analyst,  
**I want** the engine to apply safe, documented fixes and leave uncertain values unchanged,  
**so that** the cleaning process does not invent or silently discard information.

**Acceptance criteria**
- The engine applies the documented automatic rules.
- The engine leaves values unchanged when it cannot make a safe correction.
- Outlier detection adds a flag and does not overwrite the numeric value.
- The original uploaded file remains unchanged.

### US-06 — Track cleaning progress

**As a** user cleaning a large file,  
**I want** to see the current processing step and progress,  
**so that** I know whether the cleaning run is still active.

**Acceptance criteria**
- The application shows progress while profiling and cleaning.
- A completed job moves to the results stage.
- A failed job shows a plain-language error message.

## Epic 3: Validate and export the result

### US-07 — Review the cleaning outcome

**As a** finance or operations analyst,  
**I want** to compare before-and-after quality scores and inspect the change log,  
**so that** I can review the impact before using the output in reporting.

**Acceptance criteria**
- The results view shows before-and-after quality information.
- The user can filter and inspect change records.
- A change record identifies the relevant rule, row, column, old value, and new value where applicable.
- The user can see issues that the engine detected but left unchanged.

### US-08 — Export reusable outputs

**As a** business analyst,  
**I want** to download the cleaned file, report, recipe, and change log,  
**so that** I can use the result and repeat or review the cleaning process later.

**Acceptance criteria**
- The application provides clean CSV and XLSX outputs.
- The application provides an HTML report.
- The application provides a YAML recipe.
- The application provides a CSV change log.
- The outputs belong to the same cleaning run.

## Epic 4: Understand data handling

### US-09 — Know where my file is processed

**As a** user handling business data,  
**I want** to know how the live application processes my file and what happens to my results,  
**so that** I can decide whether the application fits my data-handling needs.

**Acceptance criteria**
- The live application explains that file processing takes place in the browser.
- The application states the current 20 MB upload limit.
- The application explains that the active run is cleared when the page is refreshed or closed.
- The application does not claim that the browser session provides long-term file storage.

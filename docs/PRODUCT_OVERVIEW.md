# ETLmaster — Product Overview

**Category:** Data preparation and quality assurance  
**Product type:** Browser-based CSV and Excel cleaning application  
**Status:** Working portfolio product

[Launch ETLmaster](https://etlmaster.vercel.app) · [View source code](https://github.com/prince-092002/ETLmaster)

## Product summary

ETLmaster helps analysts turn messy CSV and Excel files into cleaner, reviewable datasets. It combines data profiling, rule-based cleaning, human review, quality comparison, and exportable audit records in one workflow.

## The need

Data preparation takes time away from analysis. Alteryx's 2025 survey of 1,400 data professionals reports that analysts spend an average of 10–11 hours per week collecting and preparing data. It also reports that 46% identify data quality as a preparation challenge and 76% still use spreadsheets for cleaning.

ETLmaster addresses a focused part of this work: repetitive spreadsheet cleanup and quality checks. It does not claim to replace the analyst's judgment or solve every data-preparation task.

Research:
- [Alteryx, 2025 State of Data Analysts in the Age of AI](https://media.bitpipe.com/io_32x/io_326741/item_2884688/2025-state-of-data-analysts-in-the-age-of-ai-en.pdf)
- [Fernandes et al., 2023, Data Preparation: A Technological Perspective and Review](https://link.springer.com/article/10.1007/s42979-023-01828-8)

## Who it is for

- Data and business analysts preparing spreadsheets for reporting.
- Finance analysts standardizing exports before reconciliation.
- Operations analysts cleaning sales, inventory, and service records.
- Small teams that need repeatable file cleanup without writing code.

## Core product experience

1. Upload a CSV or XLSX file.
2. Review its structure and baseline quality.
3. Inspect cleaning proposals.
4. Approve or reject uncertain suggestions.
5. Run the cleaning process.
6. Compare quality measures and inspect the change log.
7. Download the cleaned file and supporting artifacts.

## Product capabilities

- Data profiling and column-level quality information.
- Ten rule groups for common spreadsheet quality issues.
- Three action modes: automatic, suggestion, and flag.
- User approval for uncertain transformations.
- Before-and-after quality measures.
- Filterable change log.
- Clean CSV/XLSX, HTML report, YAML recipe, and CSV change-log exports.

## Quality evidence

The held-out synthetic evaluation contains 3,474 injected errors and reports:
- Detection recall: 96.7%.
- Cell-level detection recall: 80.9%.
- Fix recall: 69.1%.
- Precision: 100%.
- Zero damaged cells across 7,281 compared cells.

Detection recall includes issues found at the column level. The figures are controlled test results, not measured customer outcomes. The public Chicago Food Inspections dataset has no ground-truth labels, so its quality-score increase from 95.7 to 99.4 is not an accuracy measure.

## Architecture

The live site uses React and TypeScript. A Web Worker runs the Python cleaning engine through Pyodide in the browser. The engine uses Polars and openpyxl. The repository also includes a FastAPI server mode for local development and API testing.

## Privacy and product limits

The live browser application processes file contents in the browser and does not send them to the ETLmaster API. The current hosted file limit is 20 MB. Results stay in the active browser session and are lost when the user refreshes or closes the tab.

## Technology

Python, Polars, openpyxl, Pyodide, Web Workers, React, TypeScript, Vite, Tailwind CSS, FastAPI, pytest, Vitest, GitHub Actions, and Vercel.

## Next product improvements

These are potential future enhancements, not current capabilities:
- Persist cleaning recipes across sessions.
- Add larger-file processing with clear resource controls.
- Add additional file validation and data-quality rules.
- Add optional connectors to common business data sources.
- Add repeatable batch processing for recurring spreadsheet workflows.

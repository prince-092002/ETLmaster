# Mendsheet

<p align="center">
  <img src="assets/screenshots/desktop-1-upload.jpg" alt="Mendsheet upload screen" width="760" />
</p>

<h1 align="center">Mendsheet</h1>

<p align="center">
  <strong>Clean your data. Understand every change. Get analysis-ready files.</strong>
</p>

<p align="center">
  A browser-based data cleaning and quality auditing product for CSV and Excel files.
</p>

<p align="center">
  <a href="https://mendsheet.vercel.app"><strong>Launch Mendsheet</strong></a>
  ·
  <a href="#how-it-works">How it works</a>
  ·
  <a href="#quality-and-evaluation">Quality and evaluation</a>
  ·
  <a href="#run-locally">Run locally</a>
</p>

---

## Prepare better data, without starting from a blank spreadsheet

Mendsheet turns a messy CSV or Excel file into a cleaner, reviewable dataset. It profiles the file, detects common quality issues, applies safe transformations, and gives you control over changes that need a human decision.

**Upload → Profile → Review → Clean → Export**

<sub>Built for analysts and teams who need dependable spreadsheet data before reporting, reconciliation, or analysis.</sub>


Data preparation can take a meaningful share of an analyst's week. In Alteryx's 2025 *State of Data Analysts in the Age of AI* survey of 1,400 respondents, analysts reported spending an average of 10–11 hours per week collecting and preparing data. The report also found that 46% cited data quality issues as a preparation challenge, while 76% still used spreadsheets to clean and prepare data.

A 2023 peer-reviewed review in *SN Computer Science* describes data preparation as a labor-intensive step and reviews the profiling, matching, mapping, format transformation, and repair capabilities used by data-preparation systems.

Mendsheet focuses on one practical part of that workflow: cleaning and quality-checking individual CSV and Excel files. It aims to reduce repetitive manual cleanup while keeping the user in control. It does not claim to eliminate all preparation work or guarantee a specific time saving.

**Research notes:** The Alteryx survey is vendor-published research. The 80% figure sometimes cited in data-preparation discussions comes from earlier survey evidence referenced by the 2023 review; it is not a universal or current estimate for every analyst.

- [Alteryx — 2025 State of Data Analysts in the Age of AI (PDF)](https://media.bitpipe.com/io_32x/io_326741/item_2884688/2025-state-of-data-analysts-in-the-age-of-ai-en.pdf)
- [Fernandes et al. (2023) — Data Preparation: A Technological Perspective and Review](https://link.springer.com/article/10.1007/s42979-023-01828-8)

## Product capabilities

| Capability | What you can do |
|---|---|
| **Data profiling** | Inspect row counts, column details, detected patterns, and baseline quality before changing the file. |
| **Guided cleaning** | Apply documented rules for text, nulls, numbers, dates, booleans, duplicates, headers, and categories. |
| **Human review** | Approve or reject uncertain suggestions instead of allowing the engine to guess. |
| **Outlier flagging** | Identify unusual numeric values without silently replacing the original values. |
| **Quality comparison** | Compare before-and-after quality measures after a cleaning run. |
| **Change history** | Inspect a filterable log of the changes made by the engine. |
| **Exportable results** | Download the cleaned file, HTML report, YAML recipe, and CSV change log. |

## How it works

### 1. Upload your file
Choose a CSV or XLSX file. Select a worksheet or header row when required.

### 2. Profile the data
Review the file structure, column details, detected patterns, and starting quality score.

### 3. Review proposed changes
Mendsheet separates actions into three modes:

- **Automatic:** apply a supported, deterministic correction.
- **Suggestion:** show an uncertain change for user approval.
- **Flag:** identify an issue without changing the source value.

### 4. Clean and validate
Run the cleaning rules. Review the resulting quality measures and the change log.

### 5. Export your outputs
Download the cleaned CSV or XLSX, HTML report, YAML recipe, and change log.

## Cleaning rules

Mendsheet currently includes ten rule groups:

1. **Header normalization** — standardize column names and resolve empty or duplicate headers.
2. **Empty row and column removal** — remove rows or columns with no usable values.
3. **Text normalization** — trim whitespace and remove common hidden or formatting characters.
4. **Null-token standardization** — normalize configured tokens such as N/A, null, and TBD.
5. **Numeric conversion** — handle currency symbols, thousands separators, percentages, and negative values in parentheses.
6. **Date parsing** — standardize recognizable dates and request a decision when date order is ambiguous.
7. **Boolean standardization** — normalize supported yes/no and true/false values. A column holding only 0 and 1 is a suggestion, never automatic.
8. **Exact duplicate removal** — keep the first occurrence of an identical row.
9. **Category standardization** — group clear spelling variants and ask for review when a match is uncertain.
10. **Outlier flagging** — flag statistical outliers without changing the original numeric value.

See the [engine contract](docs/CONTRACT.md) for rule behavior and implementation details.

## Quality and evaluation

The engine was evaluated with synthetic files that contain known, injected errors. The held-out test batch used a different random seed and included store-region abbreviations that were not used during tuning.

| Held-out test measure | Result |
|---|---:|
| Injected errors | 3,474 |
| Detection recall | **96.7%** |
| Cell-level detection recall | **80.9%** |
| Fix recall | **69.1%** |
| Precision | **100%** |
| Damaged cells across 7,281 compared cells | **0** |

**Interpretation matters:** Detection recall includes issues identified at either cell or column level. Fix recall is lower because missing values cannot be reconstructed, ambiguous dates need a user decision, and uncertain values are left unchanged. These are controlled test results. They are not a guarantee of performance on every external dataset.

A separate run on the public Chicago Food Inspections dataset increased the overall quality score from 95.7 to 99.4. That dataset has no ground-truth labels. This is a before-and-after score comparison, not an accuracy result.

See [evaluation methodology and results](evaluation/RESULTS.md).

## Product screenshots

| Choose file | Data profile |
|---|---|
| ![Choose file screen](assets/screenshots/desktop-1-upload.jpg) | ![Profile screen](assets/screenshots/desktop-2-profile.jpg) |

| Suggested fixes | Cleaning results |
|---|---|
| ![Suggested fixes screen](assets/screenshots/desktop-3-fixes.jpg) | ![Results screen](assets/screenshots/desktop-5-results.jpg) |

| Landing page | Mobile experience |
|---|---|
| ![Landing page](assets/screenshots/desktop-0-landing.jpg) | ![Mobile screen](assets/screenshots/mobile-1-upload.jpg) |

## Privacy and deployment

The live application is a static Vercel site. React and TypeScript provide the interface. A Web Worker runs the Python cleaning engine in the browser through Pyodide.

- Uploaded file contents are processed in the browser. They are not sent to the Mendsheet API in the live browser mode.
- The hosted application supports files up to **20 MB**, with at most 16,384 columns and a cap on total cells. A file with column names but no data rows is rejected.
- You can cancel while the file is being profiled or cleaned.
- The site serves the Pyodide core itself. Python packages are downloaded from jsDelivr and PyPI. See the [privacy page](https://mendsheet.vercel.app/privacy.html).
- The active dataset and results stay in the current browser session.
- Refreshing or closing the tab clears the current run.
- The repository also retains a FastAPI server mode for local development and API tests. Its default upload limit is 50 MB.

Do not use the hosted browser version for files that your organization's policy does not permit you to process in a browser session.

## Technology

| Layer | Stack |
|---|---|
| Cleaning engine | Python 3.12, Polars, openpyxl, Pydantic, PyYAML |
| Browser runtime | Pyodide, Web Workers, WebAssembly |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Local API mode | FastAPI, SQLModel |
| Testing | pytest, Vitest, React Testing Library |
| Deployment and CI | Vercel, GitHub Actions |

## Run locally

**Requirements:** Python 3.12 and Node.js 24.

Create and activate a virtual environment:

~~~bash
python -m venv .venv

# Windows PowerShell
.venv\Scripts\Activate.ps1

# macOS or Linux
source .venv/bin/activate
~~~

Install the Python project and test dependencies:

~~~bash
python -m pip install -e ".[backend,dev]"
~~~

Start the local API:

~~~bash
uvicorn backend.main:app --reload --port 8000
~~~

In a second terminal, start the frontend:

~~~bash
cd frontend
npm ci
npm run dev
~~~

To build and preview the browser-based version:

~~~bash
cd frontend
npm ci
npm run build:browser
npm run preview
~~~

## Project quality checks

Run the Python tests from the repository root:

~~~bash
pytest -q
~~~

Run the frontend tests and production build:

~~~bash
cd frontend
npm run lint
npm test
npm run build
~~~

GitHub Actions runs the Python test suite and frontend lint, tests, build and browser build on pushes and pull requests.

## Repository structure

```text
Mendsheet/
├── assets/
│   └── screenshots/       # Product UI screenshots for the README
├── backend/               # Optional FastAPI server mode
├── browser/               # Browser adapter and Pyodide compatibility shims
├── docs/                  # Product, requirements, architecture, and workflow docs
│   └── adr/               # Architecture decision records
├── engine/                # Reusable Python data-cleaning engine
│   └── rules/              # Individual cleaning rules
├── evaluation/             # Evaluation scripts, results, and measurements
├── frontend/               # React + TypeScript application
│   ├── public/             # Static assets and demo input files
│   └── src/                # UI, screens, state, and browser worker
├── sample_data/            # Synthetic and public datasets
├── tests/                  # Engine, browser, API, and frontend tests
├── .github/workflows/      # CI workflows
├── pyproject.toml
└── README.md
```

## Project documentation

- [Product requirements](docs/BRD.md)
- [User stories and acceptance criteria](docs/USER_STORIES.md)
- [Product workflows](docs/PROCESS_MAPS.md)
- [Engine and API contract](docs/CONTRACT.md)
- [Hosting architecture decision](docs/ADR-hosting-vercel.md)
- [Evaluation results](evaluation/RESULTS.md)
- [Timing and memory measurements](evaluation/TIMING.md)
- [Sample data notes](sample_data/DATASETS.md)

---

<p align="center">
  <strong>Mendsheet — from raw spreadsheets to reviewable, analysis-ready data.</strong>
</p>

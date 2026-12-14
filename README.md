# ETLmaster

**A browser-based data cleaning and quality auditing application for CSV and Excel files.**

[Open the live application](https://etlmaster.vercel.app) · [View the source code](https://github.com/prince-092002/ETLmaster)

ETLmaster helps analysts and operations teams prepare spreadsheet data for reporting and analysis. It profiles a file, identifies common quality issues, applies safe fixes, asks the user to review uncertain changes, and produces traceable outputs.

## The business problem

Teams often receive spreadsheets with inconsistent dates, mixed category names, blank rows, duplicate records, malformed numbers, and unclear values. Manual cleanup takes time. It is also hard to repeat and audit.

ETLmaster provides a repeatable workflow. It keeps the original upload unchanged and records the changes made to the cleaned copy.

## User workflow

1. **Upload** a CSV or XLSX file.
2. **Profile** the data. Review column details and the baseline quality score.
3. **Review fixes.** Accept or reject suggestions that need a decision.
4. **Clean** the file. Follow the processing status.
5. **Review results.** Compare quality scores and inspect the change log.
6. **Download** the cleaned file, HTML report, YAML recipe, and change log.

## Cleaning capabilities

The engine applies ten rules:

| Rule | What it does |
|---|---|
| Header normalization | Standardizes column names and resolves duplicate or empty headers. |
| Empty row and column removal | Removes rows or columns that contain no usable values. |
| Text normalization | Trims whitespace and removes common hidden or formatting characters. |
| Null-token standardization | Converts configured values such as N/A, null, and TBD to missing values. |
| Numeric conversion | Standardizes numeric values, including currency symbols, thousands separators, percentages, and negative amounts in parentheses. |
| Date parsing | Converts recognizable dates to a consistent format and asks for a decision when the date order is ambiguous. |
| Boolean standardization | Converts supported yes/no and true/false variants to true or false. |
| Exact duplicate removal | Keeps the first occurrence of an identical row. |
| Category standardization | Groups clear spelling variants and proposes uncertain abbreviation or typo matches for review. |
| Outlier flagging | Adds a flag for statistical outliers. It does not change the original numeric value. |

The engine uses three action modes: automatic fixes, user-approved suggestions, and flags. The rules and their decision logic are defined in the [technical contract](docs/CONTRACT.md).

## Evaluation

The evaluation uses generated files with known injected errors. The held-out batch uses a different random seed and includes a store dataset with region abbreviations that were not used during tuning.

| Held-out synthetic test | Result |
|---|---:|
| Injected errors | 3,474 |
| Detection recall | 96.7% |
| Cell-level detection recall | 80.9% |
| Fix recall | 69.1% |
| Precision | 100% |
| Damaged cells across 7,281 checked cells | 0 |

**How to read these results:** Detection recall includes errors found at either the cell or column level. Fix recall is lower because the engine cannot recreate deleted values, cannot safely guess ambiguous dates, and leaves uncertain values unchanged. These are measured results from the test set, not a claim that every real-world data issue will be fixed.

A separate run on the public Chicago Food Inspections dataset increased the overall quality score from 95.7 to 99.4. That dataset has no ground-truth labels, so this is a before-and-after score comparison, not an accuracy measurement. See the [evaluation results](evaluation/RESULTS.md).

## Architecture

### Current live deployment

The live site is a static Vercel application. React and TypeScript provide the interface. A Web Worker runs the Python cleaning engine in the browser through Pyodide. The uploaded file contents are passed to that worker and are not sent to the ETLmaster API.

The current live upload limit is **20 MB**. Files and results remain in the active browser session. Refreshing or closing the tab clears the current run.

### Local server mode

The repository also retains a FastAPI backend. It supports local server-mode development and API tests. In this mode, the frontend calls the API, and the backend calls the same Python engine through its pipeline interface.

~~~text
Live browser mode
React + TypeScript
        |
        v
Web Worker + Pyodide
        |
        v
Browser adapter
        |
        v
Python cleaning engine

Local server mode
React + TypeScript
        |
        v
FastAPI backend
        |
        v
Python cleaning engine
~~~

## Technology

| Area | Tools |
|---|---|
| Cleaning engine | Python 3.12, Polars, openpyxl, Pydantic, PyYAML |
| Browser runtime | Pyodide, Web Workers, WebAssembly |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Local API | FastAPI, SQLModel, SQLite or PostgreSQL configuration |
| Testing | pytest, Vitest, React Testing Library |
| Deployment | Vercel static hosting, GitHub Actions |

## Screenshots

| Upload and file check | Data profile |
|---|---|
| ![Upload screen](docs/screenshots/desktop-1-upload.jpg) | ![Profile screen](docs/screenshots/desktop-2-profile.jpg) |

| Suggested fixes | Cleaning results |
|---|---|
| ![Suggested fixes screen](docs/screenshots/desktop-3-fixes.jpg) | ![Results screen](docs/screenshots/desktop-5-results.jpg) |

| Downloads | Mobile upload |
|---|---|
| ![Downloads screen](docs/screenshots/desktop-6-downloads.jpg) | ![Mobile screen](docs/screenshots/mobile-1-upload.jpg) |

## Run locally

Requirements: Python 3.12 and Node.js 24.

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

Open the local Vite address shown in the terminal. The development frontend proxies API calls to the local FastAPI service.

To build and preview the browser-based version:

~~~bash
cd frontend
npm ci
npm run build:browser
npm run preview
~~~

The local server mode accepts files up to 50 MB by default. The hosted browser version has a 20 MB limit.

## Tests and continuous integration

Run the Python tests from the repository root:

~~~bash
pytest -q
~~~

Run the frontend tests and production build:

~~~bash
cd frontend
npm test
npm run build
~~~

GitHub Actions runs the Python test suite and the frontend tests and build on pushes and pull requests.

## Repository structure

| Path | Purpose |
|---|---|
| backend/ | FastAPI routes, jobs, storage, and local server-mode services. |
| browser/ | Adapter and compatibility shims used by the browser runtime. |
| engine/ | Reusable Python cleaning engine, profiling, rules, reports, and pipeline. |
| frontend/ | React application, screens, state, API clients, and Web Worker. |
| tests/ | Python engine, browser adapter, API, and frontend tests. |
| sample_data/ | Synthetic test files, ground truth, demo files, and a public dataset. |
| evaluation/ | Evaluation scripts, results, hand-check notes, and performance measurements. |
| docs/ | Business requirements, user stories, process maps, technical contract, and architecture decisions. |
| .github/workflows/ | Automated test and build workflow. |

## Current limitations

- The hosted application supports files up to 20 MB. Local server mode supports up to 50 MB by default.
- The browser version keeps the active dataset and results in memory. A page refresh or closed tab loses the current run.
- The browser loads the Pyodide runtime and required packages when it starts. An internet connection is required for this load.
- Ambiguous dates and uncertain category matches require user review. Missing source values cannot be reconstructed.
- The product does not include user accounts, shared workspaces, external database connectors, or AI-generated cleaning decisions.

## Project documentation

- [Business requirements](docs/BRD.md)
- [User stories and acceptance criteria](docs/USER_STORIES.md)
- [Process maps](docs/PROCESS_MAPS.md)
- [Engine and API contract](docs/CONTRACT.md)
- [Hosting architecture decision](docs/ADR-hosting-vercel.md)
- [Evaluation results](evaluation/RESULTS.md)
- [Timing and memory measurements](evaluation/TIMING.md)
- [Public sample dataset notes](sample_data/DATASETS.md)

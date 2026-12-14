# Process Maps

**Product:** ETLmaster  
**Last updated:** 2026-12-14

These maps describe the current user workflow and the engine decision path. The live deployment uses browser processing through Pyodide. The repository also retains a FastAPI server mode for local development and testing.

## 1. End-to-end user workflow

~~~mermaid
flowchart TD
    A[Choose CSV or XLSX file] --> B{Supported type and size?}
    B -->|No| C[Show validation error]
    C --> A
    B -->|Yes| D[Read source file in browser]
    D --> E[Select worksheet or header row if needed]
    E --> F[Profile dataset and calculate baseline quality]
    F --> G[Show column details and cleaning proposals]
    G --> H[User reviews suggestions]
    H --> I[Start cleaning]
    I --> J[Run documented cleaning rules]
    J --> K[Calculate after-cleaning quality]
    K --> L[Build report, recipe, and change log]
    L --> M[Show results and filters]
    M --> N[Download outputs]
~~~

## 2. Cleaning decision flow

~~~mermaid
flowchart TD
    A[Profile identifies a rule candidate] --> B{Resolved action mode}
    B -->|Auto| C[Apply supported automatic fix]
    B -->|Suggest| D[Show proposal and examples]
    D --> E{User approves?}
    E -->|Yes| F[Apply approved fix]
    E -->|No| G[Keep source value]
    B -->|Flag| H[Add a flag without changing source value]
    C --> I[Record applied changes]
    F --> I
    G --> J[Retain source value]
    H --> I
    I --> K[Recalculate quality measures]
    J --> K
    K --> L[Prepare report and downloadable outputs]
~~~

## 3. Exception paths

| Condition | Application response |
|---|---|
| Unsupported file type or file exceeds the upload limit | Reject the upload and show a validation message. |
| File cannot be read or parsed | Stop the operation and show an error. Do not overwrite the source. |
| Date values are ambiguous | Present a suggestion that requires the user's day/month decision. |
| A value cannot be corrected safely | Leave the value unchanged and identify the issue where supported. |
| User rejects a suggestion | Do not apply that suggested change. |
| Processing fails | Show the job error and do not present the run as successful. |
| User refreshes or closes the live browser tab | The in-memory dataset and results are lost. The user must start again. |

## 4. Data flow by execution mode

### Current live browser mode

1. The browser downloads the web application and the Pyodide runtime.
2. The selected file is read by the browser.
3. The file bytes are passed to a Web Worker.
4. The worker runs the Python adapter and cleaning engine.
5. Results remain in the active browser session.
6. The user downloads the generated outputs.

The uploaded file contents are not sent to the ETLmaster API in this mode.

### Local server mode

1. The React frontend sends requests to the FastAPI backend.
2. The backend validates the upload and manages the job.
3. The backend calls the same Python cleaning engine.
4. The frontend retrieves job status, profile, and results through the API.
5. The user downloads the generated outputs.

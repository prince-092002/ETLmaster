"""Ingest: encoding, delimiter, header row, Excel sheets; reads every cell as text.

The original file is opened read-only and never modified. See docs/CONTRACT.md section 1.
"""

from __future__ import annotations

import csv
import datetime as _dt
import io
import math
import re
from dataclasses import dataclass
from pathlib import Path

import polars as pl

from engine.errors import IngestError
from engine.models import FileInspection, SheetInspection, SourceInfo
from engine.parsing import parse_date, parse_number, unique_column_names

# The default limit (131,072) rejects real long text cells. Largest value a 32-bit C long holds.
csv.field_size_limit(2**31 - 1)

ROW_ID = "_row_id"
PREVIEW_ROWS = 10
HEADER_SCAN_ROWS = 20
_ENCODING_SAMPLE_BYTES = 200_000
_DIALECT_SAMPLE_CHARS = 8_000
MAX_CELLS = 50 * 1024 * 1024      # one cell per byte of a 50 MB file; rows x widest row: the table after short rows are padded
MAX_COLUMNS = 16_384        # Excel's own limit

Row = list[str | None]


@dataclass
class IngestResult:
    df: pl.DataFrame                 # every data column is Utf8, plus _row_id (Int64)
    source: SourceInfo
    source_names: dict[str, str]     # dataframe column -> header text exactly as uploaded


# --------------------------------------------------------------------------- file type

def file_type_of(path: Path) -> str:
    ext = path.suffix.lower()
    if ext == ".csv":
        return "csv"
    if ext == ".xlsx":
        return "xlsx"
    raise IngestError("Only .csv and .xlsx files are supported.")


# --------------------------------------------------------------------------- size cap

def check_size(rows: int, width: int, max_cells: int) -> None:
    """Called as rows arrive, so a file that would pad into a huge table is refused first."""
    if width > MAX_COLUMNS:
        raise IngestError(f"This file has more than {MAX_COLUMNS:,} columns.")
    if rows * width > max_cells:
        limit = f"{max_cells // 1_000_000} million" if max_cells >= 1_000_000 else f"{max_cells:,}"
        raise IngestError(
            f"This file has too many cells to clean here (more than {limit} once every row is filled "
            "out to the widest row). Check for a stray very long row, or split the file."
        )


# --------------------------------------------------------------------------- CSV

_WESTERN_GUESSES = {
    "latin-1", "iso8859-1", "iso-8859-1", "cp1250", "cp1252", "iso8859-15", "ascii",
    "iso8859-2", "iso8859-4", "iso8859-9", "iso8859-10", "iso8859-13", "iso8859-14",
    "iso8859-16", "cp1254", "cp1257",
}


def detect_encoding(data: bytes) -> str:
    """UTF-8 (with or without BOM) if the bytes are valid UTF-8, else charset-normalizer's guess."""
    if data.startswith(b"\xef\xbb\xbf"):
        return "utf-8-sig"
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return "utf-16"
    try:
        data.decode("utf-8")
        return "utf-8"
    except UnicodeDecodeError:
        pass
    from charset_normalizer import from_bytes

    best = from_bytes(data[:_ENCODING_SAMPLE_BYTES]).best()
    guess = (best.encoding if best else "cp1252").lower().replace("_", "-")
    # Western European single-byte guesses are near-identical; prefer the common superset.
    # Other Latin-script single-byte guesses (Latin-2/4/5/6/7/8 variants) are common mistakes for
    # accented Western text, so they get the same treatment. Cyrillic, Greek and Arabic do not.
    if guess in _WESTERN_GUESSES:
        try:
            data.decode("cp1252")
            return "windows-1252"
        except UnicodeDecodeError:
            return "latin-1"
    return guess


def detect_delimiter(text: str) -> str:
    sample = text[:_DIALECT_SAMPLE_CHARS]
    # Cut at the last full line so a half line does not confuse the sniffer.
    if len(text) > _DIALECT_SAMPLE_CHARS and "\n" in sample:
        sample = sample[: sample.rindex("\n")]
    candidates = [",", ";", "\t", "|"]
    try:
        import clevercsv

        dialect = clevercsv.Sniffer().sniff(sample, delimiters=candidates)
        if dialect and dialect.delimiter in candidates:
            return dialect.delimiter
    except Exception:
        pass
    try:
        return csv.Sniffer().sniff(sample, delimiters="".join(candidates)).delimiter
    except csv.Error:
        first = sample.splitlines()[0] if sample else ""
        return max(candidates, key=first.count)


# A properly closed quoted field; possessive so a "" pair is never split to fake a close.
_QUOTED = re.compile(r'"[^"]*+(?:""[^"]*+)*+"')


_NEWLINE = re.compile(r"\r\n?|\n")


def _literal_stray_quotes(text: str, delimiter: str) -> tuple[str, list[int]]:
    """Make csv read unmatched opening quotes as plain text, so they cannot swallow rows.

    A quoted field is stray if it never closes, or runs over a line break and then "closes"
    in the middle of another field. Returns the repaired text and the affected line numbers.
    """
    ends = re.escape(delimiter) + r"\r\n"
    opening = re.compile(rf'(?<![^{ends}])"')     # a quote where a field starts
    field_end = re.compile(rf"[{ends}]|\Z")
    closed = re.compile(rf"[ \t]*(?:[{ends}]|\Z)")   # csv keeps spaces after a closing quote
    parts: list[str] = []
    lines: list[int] = []
    pos = copied = counted = 0
    line = 1
    while m := opening.search(text, pos):
        start = m.start()
        body = _QUOTED.match(text, start)
        if body and (closed.match(text, body.end()) or not re.search(r"[\r\n]", body[0])):
            pos = body.end()
            continue
        pos = field_end.search(text, start).start()
        parts += [text[copied:start], '"', text[start:pos].replace('"', '""'), '"']
        copied = pos
        line += len(_NEWLINE.findall(text, counted, start))     # incremental, not from 0 each time
        counted = start
        lines.append(line)
    parts.append(text[copied:])
    return "".join(parts), lines


def _read_csv(path: Path, max_rows: int | None = None, max_cells: int = MAX_CELLS) -> tuple[list[Row], str, str, list[str]]:
    data = path.read_bytes()
    if not data.strip():
        raise IngestError("The file is empty.")
    encoding = detect_encoding(data)
    text = data.decode(encoding, errors="replace")
    delimiter = detect_delimiter(text)
    text, stray = _literal_stray_quotes(text, delimiter)
    warnings = []
    if stray:
        warnings.append(
            f"An unmatched quotation mark was read as plain text ({len(stray)} found, "
            f"first on line {stray[0]}). Please check those rows."
        )
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    rows: list[Row] = []
    width = 0
    try:
        for raw in reader:
            width = max(width, len(raw))
            check_size(len(rows) + 1, width, max_cells)
            rows.append([cell if cell != "" else None for cell in raw])
            if max_rows is not None and len(rows) >= max_rows:
                break
    except csv.Error as exc:
        raise IngestError("This CSV file could not be read.") from exc
    return rows, encoding, delimiter, warnings


# --------------------------------------------------------------------------- Excel

def _excel_cell(value: object) -> str | None:
    """Turn one Excel cell into text without inventing precision (1.0 -> '1')."""
    if value is None:
        return None
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, float):
        if math.isnan(value):
            return None
        return str(int(value)) if value.is_integer() and abs(value) < 1e15 else repr(value)
    if isinstance(value, _dt.datetime):
        if value.time() == _dt.time(0, 0):
            return value.date().isoformat()
        return value.replace(microsecond=0).isoformat()
    if isinstance(value, (_dt.date, _dt.time)):
        return value.isoformat()
    text = str(value)
    return text if text != "" else None


# Strings pandas read_excel turned into empty cells (its default NA list); kept so output is unchanged.
_EXCEL_NA = frozenset({
    "", "#N/A", "#N/A N/A", "#NA", "-1.#IND", "-1.#QNAN", "-NaN", "-nan", "1.#IND", "1.#QNAN",
    "<NA>", "N/A", "NA", "NULL", "NaN", "None", "n/a", "nan", "null",
})


def _excel_file(path: Path):
    from openpyxl import load_workbook

    try:
        return load_workbook(path, read_only=True, data_only=True)
    except Exception as exc:  # corrupt or not really an xlsx
        raise IngestError("This Excel file could not be opened.") from exc


def _excel_raw(cell) -> object:
    """Cell value as pandas' openpyxl reader gave it: errors and NA strings are empty, whole floats are ints."""
    value = cell.value
    if cell.data_type == "e":
        return None
    if isinstance(value, str):
        return None if value in _EXCEL_NA else value
    if isinstance(value, float) and not isinstance(value, bool) and math.isfinite(value) and int(value) == value:
        return int(value)
    return value


def _read_excel_sheet(xl, sheet: str, max_rows: int | None = None, max_cells: int = MAX_CELLS) -> list[Row]:
    rows: list[Row] = []
    width = 0
    try:
        ws = xl[sheet]
        ws.reset_dimensions()  # some exporters write a wrong <dimension>; read what is really there
        for raw in ws.iter_rows(max_row=max_rows):
            # trailing blank cells are not part of the sheet (the reader pandas used trimmed them too)
            end = len(raw)
            while end and (raw[end - 1].value is None or raw[end - 1].value == ""):
                end -= 1
            if end:     # blank rows count only once a filled row follows them
                width = max(width, end)
                check_size(len(rows) + 1, width, max_cells)
            rows.append([_excel_cell(_excel_raw(c)) for c in raw[:end]])
    except IngestError:
        raise
    except Exception as exc:  # the zip is fine but the sheet XML is not
        raise IngestError("This Excel file could not be opened.") from exc
    while rows and not rows[-1]:
        rows.pop()
    return rows


# --------------------------------------------------------------------------- header row

def _filled(row: Row) -> list[str]:
    return [c for c in row if c is not None and c.strip() != ""]


_YEAR = re.compile(r"(?:19|20)\d\d")


def detect_header_row(rows: list[Row]) -> int:
    """First row that is well filled and contains only label-like cells (no numbers or dates).

    Years and dates are labels too (pivot headers), but only on a full-width row, so a
    "Report date" line above the header is still skipped.
    """
    sample = rows[:HEADER_SCAN_ROWS]
    counts = sorted(len(_filled(r)) for r in sample if _filled(r))
    if not counts:
        return 0
    typical = counts[len(counts) // 2]
    need = max(1, math.ceil(0.6 * typical))
    for i, row in enumerate(sample):
        cells = _filled(row)
        if len(cells) < need:
            continue
        dated = [c for c in cells if _YEAR.fullmatch(c.strip()) or parse_date(c)]
        if any(parse_number(c) for c in cells if c not in dated):
            continue
        # a blank first cell is the usual pivot-table corner, so it counts towards the width
        if dated and len(cells) + (not (row[0] or "").strip()) < typical:
            continue
        if dated:
            # a dated line directly above a full row of plain labels is a title, not the header
            below = next((_filled(r) for r in sample[i + 1:] if _filled(r)), [])
            if len(below) >= need and not any(parse_number(c) or parse_date(c) for c in below):
                continue
        return i
    return 0


# --------------------------------------------------------------------------- public

def inspect(path: Path, max_cells: int = MAX_CELLS) -> FileInspection:
    """Cheap look at an upload: sheets, detected header row, first raw rows of each sheet."""
    path = Path(path)
    ftype = file_type_of(path)
    sheets: list[SheetInspection] = []
    if ftype == "csv":
        rows, _, _, _ = _read_csv(path, max_rows=HEADER_SCAN_ROWS, max_cells=max_cells)
        with path.open("rb") as fh:
            line_count = sum(chunk.count(b"\n") for chunk in iter(lambda: fh.read(1 << 20), b""))
        sheets.append(_sheet_inspection(None, rows, max(line_count, len(rows))))
    else:
        xl = _excel_file(path)
        try:
            for name in (ws.title for ws in xl.worksheets):  # chart sheets hold no cells
                declared = getattr(xl[name], "max_row", None) or 0  # read before the reader resets it
                rows = _read_excel_sheet(xl, name, max_rows=HEADER_SCAN_ROWS, max_cells=max_cells)
                estimate = max(declared, len(rows))
                sheets.append(_sheet_inspection(name, rows, estimate))
        finally:
            xl.close()
        if not sheets:
            raise IngestError("This Excel file has no sheets.")
    return FileInspection(
        filename=path.name, file_type=ftype, size_bytes=path.stat().st_size, sheets=sheets
    )


def _sheet_inspection(name: str | None, rows: list[Row], estimate: int) -> SheetInspection:
    width = max((len(r) for r in rows), default=0)
    preview = [[c or "" for c in r] + [""] * (width - len(r)) for r in rows[:PREVIEW_ROWS]]
    return SheetInspection(
        name=name,
        row_count_estimate=estimate,
        detected_header_row=detect_header_row(rows),
        preview=preview,
    )


def ingest(
    path: Path,
    sheet: str | None = None,
    header_row: int | None = None,
    display_name: str | None = None,
    max_cells: int = MAX_CELLS,
) -> IngestResult:
    """Read a CSV or Excel sheet into an all-text dataframe with a stable _row_id.

    display_name is the file name shown to the user (reports, recipes) when the file is
    stored under a different name on disk.
    """
    path = Path(path)
    ftype = file_type_of(path)
    encoding = delimiter = None
    warnings: list[str] = []
    if ftype == "csv":
        rows, encoding, delimiter, warnings = _read_csv(path, max_cells=max_cells)
        sheet = None
    else:
        xl = _excel_file(path)
        try:
            names = [ws.title for ws in xl.worksheets]
            if not names:
                raise IngestError("This Excel file has no sheets.")
            if sheet is None:
                sheet = names[0]
            elif sheet not in names:
                raise IngestError(f'Sheet "{sheet}" was not found in this file.')
            rows = _read_excel_sheet(xl, sheet, max_cells=max_cells)
        finally:
            xl.close()

    if not any(_filled(r) for r in rows):
        raise IngestError("The file has no data.")
    if header_row is None:
        header_row = detect_header_row(rows)
    if not 0 <= header_row < len(rows):
        raise IngestError("The header row is outside the file.")

    data_rows = rows[header_row + 1 :]
    if not any(_filled(r) for r in data_rows):
        raise IngestError(
            "This file has column names but no data rows. "
            "If the column names are on a different row, choose the file again and pick that row."
        )
    width = max(len(r) for r in rows[header_row:])
    headers = [(c or "") for c in rows[header_row]] + [""] * (width - len(rows[header_row]))
    columns = unique_column_names(headers, reserved={ROW_ID})

    data: dict[str, list] = {ROW_ID: list(range(1, len(data_rows) + 1))}
    for j, col in enumerate(columns):
        data[col] = [r[j] if j < len(r) else None for r in data_rows]
    schema = {ROW_ID: pl.Int64, **{c: pl.Utf8 for c in columns}}
    df = pl.DataFrame(data, schema=schema)

    return IngestResult(
        df=df,
        source=SourceInfo(
            filename=display_name or path.name, file_type=ftype, encoding=encoding, delimiter=delimiter,
            sheet=sheet, header_row=header_row, warnings=warnings,
        ),
        source_names=dict(zip(columns, headers)),
    )

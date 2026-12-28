"""Uploaded text must never become a formula in clean.xlsx; clean.csv stays faithful but warns."""

import csv

import openpyxl
import polars as pl

from engine import pipeline
from engine.models import Decisions

HEADER = ["=SUM(A1:A9)", "amount", "name"]
HOSTILE = [
    "=1+1",
    '=HYPERLINK("http://evil.example","x")',
    "=cmd|' /C calc'!A0",
    "+1+1",
    "-2+3",
    "@SUM(A1)",
    "#REF!",                                                 # openpyxl would store an error cell
]


def _clean(tmp_path, header, rows):
    src = tmp_path / "in.csv"
    with src.open("w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows([header, *rows])
    prof = pipeline.profile(src)
    # Keep the uploaded header, so the hostile header reaches the outputs.
    keep = [p.id for p in prof.proposals if p.rule_id == "normalize_headers"]
    plan = pipeline.build_plan(prof, Decisions(rejected=keep))
    out = tmp_path / "out"
    return out, pipeline.clean(src, plan, out, "run1")


def _hostile(tmp_path):
    rows = [[v, str(-5 - i), f"row {i}"] for i, v in enumerate(HOSTILE)]
    return _clean(tmp_path, HEADER, rows)


def test_xlsx_has_no_formula_cells_and_keeps_the_text(tmp_path):
    out, _ = _hostile(tmp_path)
    ws = openpyxl.load_workbook(pipeline.build_xlsx(out))["clean"]
    assert [c for row in ws.iter_rows() for c in row if c.data_type in ("f", "e")] == []
    assert [c.value for c in ws[1]] == HEADER
    assert [c.value for c in ws["A"][1:]] == HOSTILE
    assert [c.value for c in ws["B"][1:]] == [-5 - i for i in range(len(HOSTILE))]   # real numbers


def test_csv_is_unaltered_and_warns_once(tmp_path):
    out, result = _hostile(tmp_path)
    table = pl.read_csv(out / "clean.csv", infer_schema=False)
    assert table.columns == HEADER
    assert table[HEADER[0]].to_list() == HOSTILE
    # 6 hostile values plus the header; "#REF!" and the negative numbers do not count.
    assert result.warnings == [
        "7 cells start with =, +, - or @. A spreadsheet program may treat them as formulas "
        "when it opens clean.csv; clean.xlsx stores them as plain text."
    ]
    assert "7 cells start with" in (out / "report.html").read_text(encoding="utf-8")


def test_no_warning_without_formula_like_cells(tmp_path):
    _, result = _clean(tmp_path, ["amount", "name"], [["-5", "a"], ["-6.5", "b"], ["7", "c"]])
    assert result.warnings == []

"""Silent data corruption: decimal commas read x1000, and dropped offsets/fractions deduping rows."""

import csv

import openpyxl
import pytest

from engine import parsing as P
from engine import pipeline
from engine.models import Decisions


def _run(tmp_path, text):
    path = tmp_path / "in.csv"
    path.write_text(text, encoding="utf-8")
    profile = pipeline.profile(path)
    plan = pipeline.build_plan(profile, Decisions())          # auto fixes only
    result = pipeline.clean(path, plan, tmp_path / "out", "run1")
    with open(tmp_path / "out" / "clean.csv", encoding="utf-8-sig", newline="") as fh:
        return profile, result, list(csv.DictReader(fh))


def _everything(tmp_path, profile):
    """Approve every proposal and return the clean rows."""
    plan = pipeline.build_plan(profile, Decisions(approved=[p.id for p in profile.proposals]))
    pipeline.clean(tmp_path / "in.csv", plan, tmp_path / "all", "run2")
    with open(tmp_path / "all" / "clean.csv", encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


# --------------------------------------------------------------------------- decimal commas

@pytest.mark.parametrize("raw", ["0,125", "00,125", "01,500", "-0,750", "$0,125", "(0,125)", "0,125%"])
def test_leading_zero_comma_is_not_thousands(raw):
    assert P.parse_number(raw) is None


@pytest.mark.parametrize("raw,canonical", [
    ("1,200", "1200"), ("12,500", "12500"), ("1,234,567", "1234567"), ("$1,200.50", "1200.50"),
])
def test_thousands_numbers_unchanged(raw, canonical):
    assert P.parse_number(raw).canonical == canonical


def test_decimal_comma_column_is_kept_as_written(tmp_path):
    raw = ["0,125", "1,500", "12,250", "0,750"]
    profile, _, rows = _run(tmp_path, "Artikel;Gewicht\n" + "".join(f"{a};{v}\n" for a, v in zip("ABCD", raw)))
    assert [r["gewicht"] for r in rows] == raw
    col = next(c for c in profile.columns if c.name == "gewicht")
    assert col.inferred_type not in ("integer", "decimal")
    assert not any(p.rule_id == "coerce_numeric" and p.column == "gewicht" for p in profile.proposals)
    assert [r["gewicht"] for r in _everything(tmp_path, profile)] == raw


def test_mixed_column_keeps_comma_values_and_says_why(tmp_path):
    values = [f"${n}" for n in range(1, 19)] + ["0,125", "1,500"]
    profile, _, _ = _run(tmp_path, "amount\n" + "".join(f'"{v}"\n' for v in values))
    prop = next(p for p in profile.proposals if p.rule_id == "coerce_numeric")
    reasons = {x.value: x.reason for x in prop.left_alone}
    assert set(reasons) == {"0,125", "1,500"}
    assert all("decimal comma" in r for r in reasons.values())
    assert [r["amount"] for r in _everything(tmp_path, profile)][-2:] == ["0,125", "1,500"]


def test_ordinary_thousands_column_still_converts(tmp_path):
    values = ["1,200", "12,500", "1,234,567", "$1,200.50"]
    _, _, rows = _run(tmp_path, "amount\n" + "".join(f'"{v}"\n' for v in values))
    assert [r["amount"] for r in rows] == ["1200.00", "12500.00", "1234567.00", "1200.50"]


# --------------------------------------------------------------------------- offsets and fractions

@pytest.mark.parametrize("raw,iso", [
    ("2024-01-13T23:00:00+05:30", "2024-01-13T23:00:00+05:30"),
    ("2024-01-13T23:00:00+0530", "2024-01-13T23:00:00+05:30"),
    ("2024-01-13 23:00:00 -08:00", "2024-01-13T23:00:00-08:00"),
    ("2024-01-13T23:00:00.100Z", "2024-01-13T23:00:00.100Z"),
    ("13 Jan 2024 11:00:00.5 PM", "2024-01-13T23:00:00.5"),
    ("2024-01-13", "2024-01-13"),                              # unchanged behaviour
    ("2024/01/13 23:00", "2024-01-13T23:00:00"),
    ("2024-01-13T23:00:00", "2024-01-13T23:00:00"),
])
def test_to_iso_keeps_offset_and_fraction(raw, iso):
    assert P.parse_date(raw).to_iso() == iso


def test_offsets_and_fractions_are_not_merged_as_duplicates(tmp_path):
    stamps = ["2024-01-13T23:00:00+05:30", "2024-01-13T23:00:00-08:00", "2024-01-13T23:00:00.100Z"]
    profile, result, rows = _run(tmp_path, "event,ts\n" + "".join(f"login,{s}\n" for s in stamps))
    assert [r["ts"] for r in rows] == stamps
    assert result.summary.rows_removed == 0
    col = next(c for c in profile.columns if c.name == "ts")
    assert col.quality.conformity == 100.0
    book = openpyxl.load_workbook(pipeline.build_xlsx(tmp_path / "out"), read_only=True)
    assert [r[1] for r in book.active.iter_rows(min_row=2, values_only=True)] == stamps
    book.close()


# --- judge review, round 2 ---------------------------------------------------------------

def test_outlier_flags_do_not_read_a_blocked_comma_as_thousands():
    import polars as pl
    from engine.rules.outliers import FlagOutliers

    values = [str(n) for n in range(1, 26)] + ["0,125", "1,500", "900"]
    df = pl.DataFrame({"_row_id": list(range(1, len(values) + 1)), "w": values})
    out, _ = FlagOutliers().apply(df, "w", {"k": 1.5})
    flags = dict(zip(out["w"].to_list(), out["w_outlier_flag"].to_list()))
    assert flags["900"] == "true"
    assert flags["1,500"] is None


# --- PR review ---------------------------------------------------------------------------

def test_out_of_range_utc_offset_is_not_a_date():
    from engine import parsing as P

    for bad in ("2024-01-13T23:00:00+99:99", "2024-01-13T23:00:00+05:60", "2024-01-13T23:00:00+15:00",
                "2024-01-13T23:00:00+14:30", "2024-01-13T23:00:00-13:00", "2024-01-13T23:00:00-12:30"):
        assert P.parse_date(bad) is None, bad
    for good in ("2024-01-13T23:00:00+14:00", "2024-01-13T23:00:00-12:00", "2024-01-13T23:00:00+05:30"):
        assert P.parse_date(good).to_iso() == good

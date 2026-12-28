"""Regressions: stray quotes, long cells, year/date headers, chart sheets, corrupt sheets."""

import csv
import re
import zipfile

import pytest
from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference

from engine import ingest
from engine.errors import IngestError


def _write(tmp_path, name, text):
    path = tmp_path / name
    path.write_bytes(text.encode("utf-8"))
    return path


def _stray(rows):
    return "id,desc\n" + "".join(
        f'{i},"6 inch\n' if i == 100 else f"{i},item {i}\n" for i in range(1, rows + 1))


@pytest.mark.parametrize("rows", [1000, 9000])
def test_stray_quote_loses_no_rows_and_warns(tmp_path, rows):
    result = ingest.ingest(_write(tmp_path, "q.csv", _stray(rows)))
    assert result.df.height == rows
    assert result.df["desc"][99] == '"6 inch'
    assert result.df["desc"][100] == "item 101"
    assert "unmatched quotation mark" in result.source.warnings[0]
    assert "line 101" in result.source.warnings[0]


def test_stray_quote_before_a_later_quoted_cell(tmp_path):
    text = 'id,desc,n\n1,"6 inch,x\n2,"a, b",y\n3,c,z\n'
    result = ingest.ingest(_write(tmp_path, "q.csv", text))
    assert result.df["desc"].to_list() == ['"6 inch', "a, b", "c"]
    assert result.df["n"].to_list() == ["x", "y", "z"]
    assert result.source.warnings


def test_real_quoted_cells_parse_as_before(tmp_path):
    text = 'id,desc,n\n1,"a, b",x\n2,"line one\nline two",y\n3,"say ""hi""\n",z\n4,"",w\n'
    result = ingest.ingest(_write(tmp_path, "q.csv", text))
    assert result.df["desc"].to_list() == ["a, b", "line one\nline two", 'say "hi"\n', None]
    assert result.source.warnings == []


def test_long_cell_is_read(tmp_path):
    long = "x" * 200_000
    result = ingest.ingest(_write(tmp_path, "l.csv", f"id,desc\n1,{long}\n2,b\n"))
    assert result.df["desc"].to_list() == [long, "b"]


def test_csv_error_becomes_ingest_error(tmp_path):
    path = _write(tmp_path, "l.csv", "id,desc\n1,abcdefghijklmnop\n")
    old = csv.field_size_limit(5)
    try:
        with pytest.raises(IngestError, match="could not be read"):
            ingest.ingest(path)
    finally:
        csv.field_size_limit(old)


@pytest.mark.parametrize("text", [
    "Country,2022,2023\n" + "DE,1,2\n" * 5 + "Total,see note,see note\nES,15,25\n",
    "Store,2024-01-01,2024-01-02\n" + "A,1,2\n" * 5 + "B,closed,closed\n",
    ",2022,2023\n" + "DE,1,2\n" * 5 + "Total,see note,see note\n",
])
def test_year_or_date_header_is_row_0(tmp_path, text):
    assert ingest.ingest(_write(tmp_path, "h.csv", text)).source.header_row == 0


def test_short_dated_line_above_the_header_is_still_skipped():
    rows = [["Report date", "2024-01-01", None], ["id", "name", "qty"], ["1", "a", "2"], ["2", "b", "3"]]
    assert ingest.detect_header_row(rows) == 1


def _book(tmp_path):
    wb = Workbook()
    wb.active.title = "Data"
    for row in (["id", "name"], [1, "a"], [2, "b"]):
        wb.active.append(row)
    path = tmp_path / "b.xlsx"
    return wb, path


def test_chart_sheet_is_ignored(tmp_path):
    wb, path = _book(tmp_path)
    chart = BarChart()
    chart.add_data(Reference(wb.active, min_col=1, min_row=2, max_row=3))
    wb.create_chartsheet("Chart", 0).add_chart(chart)
    wb.save(path)
    assert [s.name for s in ingest.inspect(path).sheets] == ["Data"]
    result = ingest.ingest(path)
    assert result.source.sheet == "Data" and result.df.height == 2
    with pytest.raises(IngestError, match="was not found"):
        ingest.ingest(path, sheet="Chart")


def test_corrupt_sheet_xml_is_an_ingest_error(tmp_path):
    wb, good = _book(tmp_path)
    wb.save(good)
    bad = tmp_path / "bad.xlsx"
    with zipfile.ZipFile(good) as zin, zipfile.ZipFile(bad, "w") as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == "xl/worksheets/sheet1.xml":
                data = data[: re.search(rb"<sheetData>", data).end() + 20]
            zout.writestr(item, data)
    for read in (ingest.inspect, ingest.ingest):
        with pytest.raises(IngestError, match="could not be opened"):
            read(bad)


def test_stray_quote_warning_reaches_clean_result(tmp_path):
    from engine import pipeline
    from engine.models import Decisions

    src = tmp_path / "quote.csv"
    lines = ["id,desc"] + [f'{i},"6 inch' if i == 100 else f"{i},item {i}" for i in range(1, 1001)]
    src.write_text("\n".join(lines) + "\n", encoding="utf-8")
    prof = pipeline.profile(src)
    result = pipeline.clean(src, pipeline.build_plan(prof, Decisions()), tmp_path / "out", "run-1")
    assert result.summary.rows_before == 1000
    assert any("quot" in w.lower() for w in result.warnings)


# --- judge review, round 2 ---------------------------------------------------------------

def test_closed_multiline_quote_followed_by_a_space_stays_one_row(tmp_path):
    from engine import ingest

    src = tmp_path / "space.csv"
    src.write_text('id,note,x\n1,"line one\nline two" ,x\n2,b,y\n', encoding="utf-8")
    loaded = ingest.ingest(src)
    assert loaded.df.height == 2
    assert loaded.source.warnings == []


import pytest


@pytest.mark.parametrize("rows, expected", [
    ([["Report date", "2024-01-01"], ["id", "name"], ["1", "a"], ["2", "b"], ["3", "c"]], 1),
    ([["Year", "2024"], ["product", "units"], ["x", "1"], ["y", "2"], ["z", "3"]], 1),
    ([["Report", "2024-01-01", "2024-01-31"], ["id", "name", "qty"], ["1", "a", "5"], ["2", "b", "6"]], 1),
    ([["Country", "2022", "2023"], ["US", "10", "20"], ["FR", "11", "21"], ["Total", "see note", "see note"]], 0),
])
def test_dated_title_row_above_a_label_row_is_not_the_header(rows, expected):
    from engine import ingest

    assert ingest.detect_header_row(rows) == expected


def test_reading_warnings_stay_out_of_recipe_and_plan(tmp_path):
    from engine import pipeline
    from engine.models import Decisions

    src = tmp_path / "quote.csv"
    lines = ["id,desc"] + [f'{i},"6 inch' if i == 5 else f"{i},item {i}" for i in range(1, 31)]
    src.write_text("\n".join(lines) + "\n", encoding="utf-8")
    prof = pipeline.profile(src)
    assert prof.source.warnings
    plan = pipeline.build_plan(prof, Decisions())
    assert plan.source.warnings == []
    pipeline.clean(src, plan, tmp_path / "out", "run-1")
    assert "warnings" not in (tmp_path / "out" / "recipe.yaml").read_text(encoding="utf-8")

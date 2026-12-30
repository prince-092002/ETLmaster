"""Cell and column caps: refused while rows are still arriving, so padding never happens."""

import tracemalloc
import uuid

import pytest
from openpyxl import Workbook

from engine import ingest, pipeline
from engine.errors import IngestError
from engine.models import Decisions


def _csv(tmp_path, text):
    path = tmp_path / "f.csv"
    path.write_text(text, encoding="utf-8")
    return path


def _xlsx(tmp_path, rows, extra=()):
    wb = Workbook()
    for row in rows:
        wb.active.append(row)
    for ref, value in extra:
        wb.active[ref] = value
    path = tmp_path / "f.xlsx"
    wb.save(path)
    return path


def test_padded_short_rows_are_refused_cheaply(tmp_path):
    path = _csv(tmp_path, "a\n" + "1\n" * 5_000 + ",".join("x" * 1_000) + "\n")   # 5M cells padded
    tracemalloc.start()
    try:
        with pytest.raises(IngestError, match="too many cells"):
            pipeline.profile(path, max_cells=1_000)
        peak = tracemalloc.get_traced_memory()[1]
    finally:
        tracemalloc.stop()
    assert peak < 10_000_000


def test_wide_row_first_is_refused(tmp_path):
    path = _csv(tmp_path, ",".join(["h"] * 100) + "\n" + "1\n" * 20)
    for call in (pipeline.inspect, pipeline.profile):
        with pytest.raises(IngestError, match="too many cells"):
            call(path, max_cells=1_000)


@pytest.mark.parametrize("make", [
    lambda p: _csv(p, "a,b\n" + "1,2\n" * 9),
    lambda p: _xlsx(p, [["a", "b"]] + [["x", "y"]] * 9),
])
def test_exactly_at_the_cap_passes_and_one_less_fails(tmp_path, make):
    path = make(tmp_path)
    assert ingest.ingest(path, max_cells=20).df.height == 9
    with pytest.raises(IngestError, match="too many cells"):
        ingest.ingest(path, max_cells=19)


def test_excel_blank_rows_and_declared_size_do_not_count(tmp_path):
    # an empty string far down and right gives a huge declared dimension but no data
    path = _xlsx(tmp_path, [["a", "b"], ["x", "y"]], extra=[("Z5000", "")])
    pipeline.inspect(path, max_cells=4)
    assert ingest.ingest(path, max_cells=4).df.height == 1


def test_column_cap(tmp_path):
    n = ingest.MAX_COLUMNS
    assert n == 16_384
    assert ingest.ingest(_csv(tmp_path, ",".join(["h"] * n) + "\n" + "1\n")).df.width == n + 1
    path = _csv(tmp_path, ",".join(["h"] * (n + 1)) + "\n1\n")
    for call in (pipeline.inspect, pipeline.profile):
        with pytest.raises(IngestError, match="more than 16,384 columns"):
            call(path)


def test_message_names_the_limit(tmp_path):
    with pytest.raises(IngestError, match="more than 20 million once"):
        ingest.check_size(20_000_001, 1, 20_000_000)


def test_cache_does_not_bypass_a_smaller_cap(tmp_path):
    path = _csv(tmp_path, "a,b\n" + "1,2\n" * 9)
    cache = tmp_path / "cache"
    plan = pipeline.build_plan(pipeline.profile(path, cache_dir=cache), Decisions())
    with pytest.raises(IngestError):
        pipeline.clean(path, plan, tmp_path / "out", str(uuid.uuid4()), cache_dir=cache, max_cells=19)

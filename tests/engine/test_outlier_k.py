"""A bad outlier sensitivity k is refused with a plain message, never a crash."""

import polars as pl
import pytest

from engine import pipeline
from engine.errors import PlanError
from engine.models import Decisions, EditedProposal
from engine.rules.base import ROW_ID
from engine.rules.outliers import FlagOutliers

MESSAGE = "Outlier sensitivity must be a number greater than 0."
BAD = ["", None, "abc", 0, -1, float("nan"), float("inf"), "nan", True, [2], 10**400]


@pytest.fixture(scope="module")
def outlier_file(tmp_path_factory):
    path = tmp_path_factory.mktemp("k") / "in.csv"
    path.write_text("amount\n" + "\n".join(str(v) for v in [*range(10, 40), 999]) + "\n", encoding="utf-8")
    profile = pipeline.profile(path)
    prop = next(p for p in profile.proposals if p.rule_id == "flag_outliers")
    return path, profile, prop


def _plan(profile, prop, k):
    return pipeline.build_plan(profile, Decisions(edited=[EditedProposal(id=prop.id, params={"k": k})]))


@pytest.mark.parametrize("k", BAD)
def test_build_plan_refuses_a_bad_k(outlier_file, k):
    _, profile, prop = outlier_file
    with pytest.raises(PlanError) as err:
        _plan(profile, prop, k)
    assert err.value.message == MESSAGE


@pytest.mark.parametrize("k", [1.5, 3, "2"])
def test_a_good_k_cleans(outlier_file, tmp_path, k):
    path, profile, prop = outlier_file
    result = pipeline.clean(path, _plan(profile, prop, k), tmp_path, "run1")
    assert result.summary.columns_added == 1


@pytest.mark.parametrize("k", ["", None, -1])
def test_a_replayed_bad_k_is_the_same_error(k):
    df = pl.DataFrame({ROW_ID: list(range(30)), "n": [str(i) for i in range(30)]})
    with pytest.raises(PlanError, match=MESSAGE):
        FlagOutliers().apply(df, "n", {"k": k})

from fastapi.testclient import TestClient

from backend.config import Settings
from backend.main import create_app


def test_backend_passes_a_cap_from_the_upload_limit(tmp_path, monkeypatch):
    assert Settings(storage_dir=tmp_path).max_cells == 50 * 1024 * 1024
    monkeypatch.setenv("DC_MAX_UPLOAD_MB", "0.001")
    settings = Settings(storage_dir=tmp_path)
    assert settings.max_cells == settings.max_upload_bytes < 2_100
    data = ",".join(["h"] * 100) + "\n" + "1\n" * 20   # under 1 kB, 2,100 cells
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/datasets", files={"file": ("f.csv", data, "text/csv")})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "unreadable_file"
    assert "too many cells" in response.json()["error"]["message"]

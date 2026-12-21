from fastapi.testclient import TestClient


def test_version_returns_version_and_sha(client: TestClient) -> None:
    response = client.get("/api/version")
    assert response.status_code == 200
    assert response.json() == {"version": "dev", "gitSha": "unknown"}

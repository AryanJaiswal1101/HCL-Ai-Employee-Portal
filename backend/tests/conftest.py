import os
import tempfile

# Must be set BEFORE the app is imported.
_tmp = tempfile.mkdtemp()
os.environ["DATA_DIR"] = _tmp
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
for k in ("GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "OPENAI_API_KEY", "LLM_API_KEY", "ADMIN_PASSWORD"):
    os.environ.pop(k, None)
os.environ["LLM_PROVIDER"] = "auto"

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


def login(client, email, password):
    r = client.post("/api/auth/login", data={"username": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def admin(client):
    return login(client, "admin@hclcapital.local", "Admin@123")


@pytest.fixture(scope="session")
def employee(client):
    return login(client, "aarav.sharma@example.com", "Welcome@123")


@pytest.fixture(scope="session")
def hr(client):
    return login(client, "riya.mehta@example.com", "Welcome@123")

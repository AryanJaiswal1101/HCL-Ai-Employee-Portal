import app.llm as llm
from app.rag import chunk_document, retrieve


def test_health_and_seed(client, admin):
    h = client.get("/api/health").json()
    assert h["status"] == "ok" and h["ai_configured"] is False and h["demo_mode"] is True
    emps = client.get("/api/employees", headers=admin).json()
    assert len(emps) == 9  # admin + 8 CSV employees
    assert any(e["role"] == "hr" for e in emps)


def test_login_rules(client):
    assert client.post("/api/auth/login", data={"username": "admin@hclcapital.local", "password": "bad"}).status_code == 401
    # email is case-insensitive
    assert client.post("/api/auth/login", data={"username": "ADMIN@HCLCAPITAL.LOCAL", "password": "Admin@123"}).status_code == 200
    assert client.get("/api/employees").status_code == 401


def test_rbac(client, admin, employee, hr):
    body = {"name": "T One", "email": "t.one@hclcapital.local", "password": "Passw0rd!x", "department": "Ops"}
    assert client.post("/api/employees", json=body, headers=employee).status_code == 403
    r = client.post("/api/employees", json=body, headers=hr)
    assert r.status_code == 201, r.text  # '.local' email domain accepted (original rejected it)
    uid = r.json()["id"]
    assert client.post("/api/employees", json=body, headers=hr).status_code == 409
    assert client.post("/api/employees", json={**body, "email": "x@y.com", "role": "admin"}, headers=hr).status_code == 403
    # partial update without password works (original required a password)
    r = client.put(f"/api/employees/{uid}", json={"department": "Finance"}, headers=hr)
    assert r.status_code == 200 and r.json()["department"] == "Finance"
    assert client.delete(f"/api/employees/{uid}", headers=hr).status_code == 403
    assert client.delete(f"/api/employees/{uid}", headers=admin).status_code == 200
    names = [e["email"] for e in client.get("/api/employees", headers=employee).json()]
    assert "t.one@hclcapital.local" not in names


def test_admin_cannot_lock_self_out(client, admin):
    me = client.get("/api/auth/me", headers=admin).json()
    assert client.delete(f"/api/employees/{me['id']}", headers=admin).status_code == 400
    assert client.put(f"/api/employees/{me['id']}", json={"role": "employee"}, headers=admin).status_code == 400


def test_policies_versioning_and_ack(client, admin, employee):
    pols = client.get("/api/policies", headers=employee).json()
    assert len(pols) == 1 and pols[0]["acknowledged"] is False
    pid = pols[0]["id"]
    assert client.post(f"/api/policies/{pid}/acknowledge", headers=employee).status_code == 200
    assert client.post(f"/api/policies/{pid}/acknowledge", headers=employee).status_code == 200  # idempotent
    assert client.get("/api/policies", headers=employee).json()[0]["acknowledged"] is True

    txt = b"## Travel\nEmployees must book travel through the approved portal and keep receipts for claims."
    up = lambda: client.post("/api/policies/upload", files={"file": ("Travel_Policy.txt", txt)}, headers=admin)
    assert up().json()["version"] == 1
    assert up().json()["version"] == 2
    titles = [p["title"] for p in client.get("/api/policies", headers=employee).json()]
    assert titles.count("Travel Policy") == 1  # only latest version listed
    assert client.post("/api/policies/upload", files={"file": ("x.exe", b"hi")}, headers=admin).status_code == 400
    assert client.post("/api/policies/upload", files={"file": ("a.txt", txt)}, headers=employee).status_code == 403
    assert client.post("/api/policies/upload", files={"file": ("e.txt", b"hi")}, headers=admin).status_code == 422


def test_pdf_upload(client, admin):
    from pypdf import PdfWriter  # blank PDF has no text -> friendly 422, not a crash
    import io
    w = PdfWriter(); w.add_blank_page(100, 100); buf = io.BytesIO(); w.write(buf)
    r = client.post("/api/policies/upload", files={"file": ("scan.pdf", buf.getvalue())}, headers=admin)
    assert r.status_code == 422


def test_retrieval_quality():
    text = open("seed_data/handbook.txt").read()
    chunks = chunk_document("Handbook", 1, text)
    assert len(chunks) >= 10
    top = lambda q: retrieve(q, chunks)[0].heading
    assert top("What are the working hours?") == "Working Hours"
    assert top("how do I apply for leave") == "Leave Policy"
    assert top("can I wfh on fridays") == "Work From Home and Hybrid Work"
    assert top("my laptop is broken") == "IT Support"
    assert top("when do I get my salary") == "Payroll"
    assert retrieve("zzzz qqqq", chunks) == []


def test_assistant_without_key_falls_back(client, employee):
    r = client.post("/api/assistant/chat", json={"question": "What are the working hours?"}, headers=employee).json()
    assert r["fallback"] is True and "9:30" in r["answer"] and r["sources"]


def test_assistant_with_mock_llm(client, employee, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    seen = {}

    def fake(cfg, system, messages, timeout=45.0):
        seen.update(cfg=cfg, messages=messages)
        return "Working hours are 9:30 to 6:30."

    monkeypatch.setattr(llm, "complete", fake)
    r = client.post("/api/assistant/chat", json={"question": "working hours?", "history": [
        {"role": "user", "text": "hi"}, {"role": "assistant", "text": "hello"}]}, headers=employee).json()
    assert r["provider"] == "groq" and r["fallback"] is False and "9:30" in r["answer"]
    assert "HANDBOOK EXCERPTS" in seen["messages"][-1]["content"] and len(seen["messages"]) == 3

    def boom(*a, **k):
        raise llm.LLMError("groq error 401: bad key")

    monkeypatch.setattr(llm, "complete", boom)
    r = client.post("/api/assistant/chat", json={"question": "leave policy"}, headers=employee).json()
    assert r["fallback"] is True and "bad key" in r["answer"] and "Leave" in r["answer"]


def test_llm_provider_selection(monkeypatch):
    for k in ("GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "OPENAI_API_KEY", "LLM_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    assert llm.get_config() is None
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    assert llm.get_config().provider == "openai"
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    assert llm.get_config().provider == "gemini"  # free tier preferred by auto-detect
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    assert llm.get_config().provider == "openai"
    monkeypatch.setenv("LLM_MODEL", "gpt-x")
    assert llm.get_config().model == "gpt-x"


def test_dashboard_audit_password(client, admin, employee):
    d = client.get("/api/dashboard", headers=employee).json()
    assert d["employees"] >= 8 and d["documents"] >= 1 and d["departments"]
    assert client.get("/api/audit-logs", headers=employee).status_code == 403
    logs = client.get("/api/audit-logs", headers=admin).json()
    assert logs and logs[0]["user"]
    r = client.post("/api/auth/change-password", json={"current_password": "wrong", "new_password": "NewPass#123"}, headers=employee)
    assert r.status_code == 400

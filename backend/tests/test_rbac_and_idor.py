from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.enums import UserRole
from tests.conftest import create_user_in_db, login_and_get_headers, make_valid_wav


def test_customer_cannot_access_another_customers_complaint(client: TestClient, db_session: Session):
    create_user_in_db(db_session, "cust1@example.com", role=UserRole.CUSTOMER, name="Cust 1")
    create_user_in_db(db_session, "cust2@example.com", role=UserRole.CUSTOMER, name="Cust 2")

    h1 = login_and_get_headers(client, "cust1@example.com")
    h2 = login_and_get_headers(client, "cust2@example.com")

    upload = client.post(
        "/api/v1/complaints",
        headers=h1,
        files={"file": ("issue.wav", make_valid_wav(), "audio/wav")},
    )
    assert upload.status_code == 201
    cid = upload.json()["id"]

    # Customer 2 cannot view detail, audio, analysis, history, or retry Customer 1's complaint
    assert client.get(f"/api/v1/complaints/{cid}", headers=h2).status_code == 403
    assert client.get(f"/api/v1/complaints/{cid}/audio", headers=h2).status_code == 403
    assert client.get(f"/api/v1/complaints/{cid}/analysis", headers=h2).status_code == 403
    assert client.get(f"/api/v1/complaints/{cid}/history", headers=h2).status_code == 403
    assert client.post(f"/api/v1/complaints/{cid}/retry", headers=h2).status_code == 403

    # Customer 2 list returns 0 complaints
    list_c2 = client.get("/api/v1/complaints", headers=h2)
    assert list_c2.status_code == 200
    assert list_c2.json()["total"] == 0


def test_role_based_access_control_and_agent_assignment_scope(
    client: TestClient, db_session: Session
):
    create_user_in_db(db_session, "cust@example.com", role=UserRole.CUSTOMER, name="Cust")
    agent1 = create_user_in_db(db_session, "agent1@example.com", role=UserRole.SUPPORT_AGENT, name="Agent 1")
    create_user_in_db(db_session, "agent2@example.com", role=UserRole.SUPPORT_AGENT, name="Agent 2")
    create_user_in_db(db_session, "admin@example.com", role=UserRole.ADMIN, name="Admin")

    h_cust = login_and_get_headers(client, "cust@example.com")
    h_agent1 = login_and_get_headers(client, "agent1@example.com")
    h_agent2 = login_and_get_headers(client, "agent2@example.com")
    h_admin = login_and_get_headers(client, "admin@example.com")

    # Customer uploads complaint
    upload = client.post(
        "/api/v1/complaints",
        headers=h_cust,
        files={"file": ("voice.wav", make_valid_wav(), "audio/wav")},
    )
    assert upload.status_code == 201
    cid = upload.json()["id"]
    assert upload.json()["internal_notes"] is None

    # Customer cannot update status, add notes, assign, view users, or view dashboard
    assert (
        client.patch(
            f"/api/v1/complaints/{cid}/status",
            headers=h_cust,
            json={"status": "In Progress"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/complaints/{cid}/notes",
            headers=h_cust,
            json={"content": "Should fail"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/complaints/{cid}/assign",
            headers=h_cust,
            json={"assigned_agent_id": str(agent1.id)},
        ).status_code
        == 403
    )
    assert client.get("/api/v1/users", headers=h_cust).status_code == 403
    assert client.get("/api/v1/dashboard/stats", headers=h_cust).status_code == 403

    # Unassigned agent cannot access complaint
    assert client.get(f"/api/v1/complaints/{cid}", headers=h_agent1).status_code == 403

    # Support agent cannot assign complaints or list all users
    assert (
        client.patch(
            f"/api/v1/complaints/{cid}/assign",
            headers=h_agent1,
            json={"assigned_agent_id": str(agent1.id)},
        ).status_code
        == 403
    )
    assert client.get("/api/v1/users", headers=h_agent1).status_code == 403

    # Admin assigns to Agent 1
    assign_resp = client.patch(
        f"/api/v1/complaints/{cid}/assign",
        headers=h_admin,
        json={"assigned_agent_id": str(agent1.id)},
    )
    assert assign_resp.status_code == 200
    assert assign_resp.json()["assigned_agent_id"] == str(agent1.id)

    # Agent 1 now sees and can update; Agent 2 still gets 403
    assert client.get(f"/api/v1/complaints/{cid}", headers=h_agent1).status_code == 200
    assert client.get(f"/api/v1/complaints/{cid}", headers=h_agent2).status_code == 403

    # Internal notes hidden from Customer even after Agent 1 adds one
    note_resp = client.post(
        f"/api/v1/complaints/{cid}/notes",
        headers=h_agent1,
        json={"content": "Internal escalation note"},
    )
    assert note_resp.status_code == 201
    cust_detail = client.get(f"/api/v1/complaints/{cid}", headers=h_cust).json()
    assert cust_detail["internal_notes"] is None

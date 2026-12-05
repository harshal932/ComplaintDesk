import io
from datetime import datetime, timedelta, timezone

from app.core.config import get_settings
from app.models.complaint import AuditLog, Complaint, Notification, SystemSettings
from app.models.enums import ComplaintPriority, ComplaintSentiment, ProcessingState, UserRole
from tests.conftest import FakeLLMProvider, create_user_in_db, login_and_get_headers, make_valid_wav


def test_admin_portal_rbac_separation_for_customer_and_support_agent(client, db_session):
    create_user_in_db(db_session, "admin@example.com", role=UserRole.ADMIN, name="Admin One")
    create_user_in_db(db_session, "agent@example.com", role=UserRole.SUPPORT_AGENT, name="Agent One")
    create_user_in_db(db_session, "cust@example.com", role=UserRole.CUSTOMER, name="Cust One")

    cust_headers = login_and_get_headers(client, "cust@example.com")
    agent_headers = login_and_get_headers(client, "agent@example.com")

    # Customers cannot access any admin operations endpoints
    assert client.get("/api/v1/dashboard/stats", headers=cust_headers).status_code == 403
    assert client.get("/api/v1/dashboard/audit-logs", headers=cust_headers).status_code == 403
    assert client.get("/api/v1/dashboard/settings", headers=cust_headers).status_code == 403
    assert client.get("/api/v1/users", headers=cust_headers).status_code == 403
    assert client.get("/api/v1/users/agents/workload", headers=cust_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/users/agents",
            headers=cust_headers,
            json={"name": "Fake Agent", "email": "fake@example.com", "password": "Password123!"},
        ).status_code
        == 403
    )

    # Support agents cannot access admin-only user management, audit logs, or system settings
    assert client.get("/api/v1/dashboard/stats", headers=agent_headers).status_code == 200
    assert client.get("/api/v1/dashboard/audit-logs", headers=agent_headers).status_code == 403
    assert client.get("/api/v1/dashboard/settings", headers=agent_headers).status_code == 403
    assert client.get("/api/v1/users", headers=agent_headers).status_code == 403
    assert client.get("/api/v1/users/agents/workload", headers=agent_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/users/agents",
            headers=agent_headers,
            json={"name": "Fake Agent", "email": "fake2@example.com", "password": "Password123!"},
        ).status_code
        == 403
    )


def test_admin_user_management_create_agent_workload_history_and_last_admin_guard(client, db_session):
    admin = create_user_in_db(db_session, "admin@example.com", role=UserRole.ADMIN, name="Primary Admin")
    admin2 = create_user_in_db(db_session, "admin2@example.com", role=UserRole.ADMIN, name="Secondary Admin")
    cust = create_user_in_db(db_session, "alice@example.com", role=UserRole.CUSTOMER, name="Alice Customer")

    admin_headers = login_and_get_headers(client, "admin@example.com")
    cust_headers = login_and_get_headers(client, "alice@example.com")

    # Admin can deactivate another admin when >1 active admin exists, but cannot leave 0 active admins
    ok_disable_second = client.patch(
        f"/api/v1/users/{admin2.id}/role",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert ok_disable_second.status_code == 200

    # Last active admin cannot demote or disable themselves, guaranteeing >= 1 active admin remains
    demote_resp = client.patch(
        f"/api/v1/users/{admin.id}/role",
        headers=admin_headers,
        json={"role": "customer"},
    )
    assert demote_resp.status_code == 400
    assert "own admin account" in demote_resp.json()["detail"].lower()

    disable_resp = client.patch(
        f"/api/v1/users/{admin.id}/role",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert disable_resp.status_code == 400

    # Create a new support agent directly via admin endpoint
    create_resp = client.post(
        "/api/v1/users/agents",
        headers=admin_headers,
        json={
            "name": "Jordan Agent",
            "email": "jordan@example.com",
            "password": "AgentPassword123!",
        },
    )
    assert create_resp.status_code == 201
    agent_data = create_resp.json()
    assert agent_data["role"] == "support_agent"
    assert agent_data["is_active"] is True

    # Duplicate email returns 409
    dup_resp = client.post(
        "/api/v1/users/agents",
        headers=admin_headers,
        json={
            "name": "Jordan Duplicate",
            "email": "jordan@example.com",
            "password": "AgentPassword123!",
        },
    )
    assert dup_resp.status_code == 409

    # Customer submits a complaint and admin assigns to new agent
    upload_resp = client.post(
        "/api/v1/complaints",
        headers=cust_headers,
        files={"file": ("order.wav", io.BytesIO(make_valid_wav()), "audio/wav")},
    )
    assert upload_resp.status_code == 201
    complaint_id = upload_resp.json()["id"]

    assign_resp = client.patch(
        f"/api/v1/complaints/{complaint_id}/assign",
        headers=admin_headers,
        json={"assigned_agent_id": agent_data["id"], "note": "Assigned to Jordan"},
    )
    assert assign_resp.status_code == 200

    # User list filtering & counts
    filtered_users = client.get("/api/v1/users?q=alice&role=customer", headers=admin_headers)
    assert filtered_users.status_code == 200
    rows = filtered_users.json()
    assert len(rows) == 1
    assert rows[0]["email"] == "alice@example.com"
    assert rows[0]["complaint_count"] == 1

    # User complaint history
    cust_history = client.get(f"/api/v1/users/{cust.id}/complaints", headers=admin_headers)
    assert cust_history.status_code == 200
    assert len(cust_history.json()) == 1
    assert cust_history.json()[0]["id"] == complaint_id

    # Agent workload summary
    workload_resp = client.get("/api/v1/users/agents/workload", headers=admin_headers)
    assert workload_resp.status_code == 200
    workload_map = {item["email"]: item for item in workload_resp.json()}
    assert workload_map["jordan@example.com"]["assigned_count"] == 1
    assert workload_map["jordan@example.com"]["pending_count"] == 1


def test_admin_review_preserves_original_ai_snapshot_and_edits_sentiment_language(client, db_session):
    create_user_in_db(db_session, "admin@example.com", role=UserRole.ADMIN, name="Admin Reviewer")
    create_user_in_db(db_session, "bob@example.com", role=UserRole.CUSTOMER, name="Bob Buyer")

    cust_headers = login_and_get_headers(client, "bob@example.com")
    admin_headers = login_and_get_headers(client, "admin@example.com")

    upload_resp = client.post(
        "/api/v1/complaints",
        headers=cust_headers,
        files={"file": ("headset.wav", io.BytesIO(make_valid_wav()), "audio/wav")},
    )
    assert upload_resp.status_code == 201
    complaint_id = upload_resp.json()["id"]

    # Staff corrects fields including sentiment and language, escalating to Urgent
    review_resp = client.patch(
        f"/api/v1/complaints/{complaint_id}/review",
        headers=admin_headers,
        json={
            "product": "AeroMax Studio Pro",
            "category": "Technical Issue",
            "summary": "Verified battery swelling on AeroMax Studio Pro headset.",
            "priority": "Urgent",
            "sentiment": "Neutral",
            "language": "Spanish",
            "needs_human_review": False,
            "note": "Escalated after audio verification",
        },
    )
    assert review_resp.status_code == 200
    detail = review_resp.json()
    assert detail["product"] == "AeroMax Studio Pro"
    assert detail["priority"] == "Urgent"
    assert detail["sentiment"] == "Neutral"
    assert detail["language"] == "Spanish"
    assert detail["reviewed_by_name"] == "Admin Reviewer"

    # Immutable AI snapshot preserved original FakeLLMProvider fields
    snapshot = detail["original_ai_analysis"]
    assert snapshot is not None
    assert snapshot["product"] == "AeroMax headphones"
    assert snapshot["priority"] == "High"
    assert snapshot["sentiment"] == "Negative"
    assert snapshot["language"] == "English"

    # Audit logs record review event
    audit_actions = [log["action"] for log in detail["audit_logs"]]
    assert "complaint.ai_reviewed" in audit_actions

    # Customer search on customer dashboard filters by q
    search_resp = client.get("/api/v1/dashboard/customer?q=Studio%20Pro", headers=cust_headers)
    assert search_resp.status_code == 200
    assert len(search_resp.json()["recent_complaints"]) == 1

    miss_resp = client.get("/api/v1/dashboard/customer?q=NonexistentProductXYZ", headers=cust_headers)
    assert miss_resp.status_code == 200
    assert len(miss_resp.json()["recent_complaints"]) == 0


def test_admin_settings_persistence_enforcement_and_secret_safety(client, db_session, ai_providers):
    create_user_in_db(db_session, "admin@example.com", role=UserRole.ADMIN, name="Admin Config")
    create_user_in_db(db_session, "carol@example.com", role=UserRole.CUSTOMER, name="Carol User")

    admin_headers = login_and_get_headers(client, "admin@example.com")
    cust_headers = login_and_get_headers(client, "carol@example.com")

    get_resp = client.get("/api/v1/dashboard/settings", headers=admin_headers)
    assert get_resp.status_code == 200
    body_text = get_resp.text.lower()
    assert "gemini_api_key" not in body_text
    assert "client_secret" not in body_text
    assert "jwt_secret" not in body_text

    update_resp = client.put(
        "/api/v1/dashboard/settings",
        headers=admin_headers,
        json={
            "categories": ["Delivery", "Warranty", "Other"],
            "urgent_keywords": ["explosion", "recall"],
            "sla_urgent_hours": 2,
            "sla_high_hours": 12,
            "sla_medium_hours": 48,
            "sla_low_hours": 96,
            "max_audio_size_bytes": 1_048_576,
            "human_review_confidence_threshold": 0.8,
            "notify_on_new_complaint": True,
            "notify_on_urgent": True,
            "notify_on_ai_failure": True,
            "notify_on_human_review": True,
            "notify_on_sla_breach": True,
        },
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["categories"] == ["Delivery", "Warranty", "Other"]
    assert update_resp.json()["sla_urgent_hours"] == 2

    # Persisted in DB and allows custom category ("Warranty") + escalates custom urgent keyword ("explosion")
    ai_providers["stt"].text = "There was an explosion in the power adapter during charging."
    ai_providers["llm"].schema.category = "Warranty"
    ai_providers["llm"].schema.priority = ComplaintPriority.LOW

    upload_resp = client.post(
        "/api/v1/complaints",
        headers=cust_headers,
        files={"file": ("recall.wav", io.BytesIO(make_valid_wav()), "audio/wav")},
    )
    assert upload_resp.status_code == 201
    created = client.get(f"/api/v1/complaints/{upload_resp.json()['id']}", headers=admin_headers).json()
    assert created["priority"] == "Urgent"
    assert created["category"] == "Warranty"
    assert created["needs_human_review"] is True

    # Dashboard stats reflect new_complaints_today, by_status, and audit logs include settings update
    stats_resp = client.get("/api/v1/dashboard/stats", headers=admin_headers)
    assert stats_resp.status_code == 200
    stats_json = stats_resp.json()
    assert stats_json["new_complaints_today"] >= 1
    assert any(item["status"] == "Pending" for item in stats_json["by_status"])

    logs_resp = client.get("/api/v1/dashboard/audit-logs?action=settings.updated", headers=admin_headers)
    assert logs_resp.status_code == 200
    assert len(logs_resp.json()) >= 1


def test_overdue_sla_notifications_emitted_once_without_duplicates(client, db_session):
    create_user_in_db(db_session, "admin@example.com", role=UserRole.ADMIN, name="Admin Ops")
    cust = create_user_in_db(db_session, "dan@example.com", role=UserRole.CUSTOMER, name="Dan Late")
    admin_headers = login_and_get_headers(client, "admin@example.com")

    overdue_complaint = Complaint(
        customer_id=cust.id,
        audio_storage_key="dummy/overdue.wav",
        original_filename="overdue.wav",
        audio_mime_type="audio/wav",
        audio_size_bytes=512,
        processing_state=ProcessingState.COMPLETED.value,
        priority=ComplaintPriority.URGENT.value,
        created_at=datetime.now(timezone.utc) - timedelta(hours=10),
        updated_at=datetime.now(timezone.utc) - timedelta(hours=10),
    )
    db_session.add(overdue_complaint)
    db_session.commit()

    # Poll notifications twice; SLA overdue notification must appear only once
    n1 = client.get("/api/v1/notifications", headers=admin_headers).json()
    n2 = client.get("/api/v1/notifications", headers=admin_headers).json()
    sla_items_1 = [item for item in n1["items"] if item["title"] == "SLA overdue"]
    sla_items_2 = [item for item in n2["items"] if item["title"] == "SLA overdue"]
    assert len(sla_items_1) == 1
    assert len(sla_items_2) == 1

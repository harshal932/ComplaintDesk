from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.enums import ComplaintPriority, ComplaintSentiment, UserRole
from app.schemas.ai import ComplaintAnalysisSchema
from tests.conftest import FakeLLMProvider, create_user_in_db, login_and_get_headers, make_valid_wav


def test_status_updates_history_filtering_sorting_pagination_and_dashboard(
    client: TestClient, db_session: Session, ai_providers: dict[str, object]
):
    create_user_in_db(db_session, "c@example.com", role=UserRole.CUSTOMER, name="Customer C")
    agent = create_user_in_db(
        db_session, "agent@example.com", role=UserRole.SUPPORT_AGENT, name="Agent A"
    )
    create_user_in_db(db_session, "admin@example.com", role=UserRole.ADMIN, name="Admin M")

    h_cust = login_and_get_headers(client, "c@example.com")
    h_agent = login_and_get_headers(client, "agent@example.com")
    h_admin = login_and_get_headers(client, "admin@example.com")

    # Submit 3 complaints with different AI outputs
    specs = [
        ("AlphaPhone", "Technical Issue", ComplaintPriority.LOW),
        ("BetaRouter", "Delivery", ComplaintPriority.URGENT),
        ("GammaPad", "Refund", ComplaintPriority.HIGH),
    ]
    created_ids: list[str] = []
    for prod, cat, prio in specs:
        ai_providers["llm"] = FakeLLMProvider(
            ComplaintAnalysisSchema(
                product=prod,
                category=cat,
                summary=f"Issue with {prod}",
                priority=prio,
                sentiment=ComplaintSentiment.NEGATIVE,
                language="English",
                confidence=0.9,
                needs_human_review=(prio == ComplaintPriority.URGENT),
            )
        )
        res = client.post(
            "/api/v1/complaints",
            headers=h_cust,
            files={"file": (f"{prod}.wav", make_valid_wav(), "audio/wav")},
        )
        assert res.status_code == 201
        created_ids.append(res.json()["id"])

    # Assign complaint 0 to agent and update status Pending -> In Progress -> Resolved
    cid0 = created_ids[0]
    assert (
        client.patch(
            f"/api/v1/complaints/{cid0}/assign",
            headers=h_admin,
            json={"assigned_agent_id": str(agent.id)},
        ).status_code
        == 200
    )

    s1 = client.patch(
        f"/api/v1/complaints/{cid0}/status",
        headers=h_agent,
        json={"status": "In Progress", "note": "Investigating logs"},
    )
    assert s1.status_code == 200
    assert s1.json()["complaint_status"] == "In Progress"

    s2 = client.patch(
        f"/api/v1/complaints/{cid0}/status",
        headers=h_agent,
        json={"status": "Resolved", "note": "Replacement shipped"},
    )
    assert s2.status_code == 200
    assert s2.json()["complaint_status"] == "Resolved"

    history_resp = client.get(f"/api/v1/complaints/{cid0}/history", headers=h_admin)
    assert history_resp.status_code == 200
    history = history_resp.json()
    assert len(history) == 3
    assert [h["new_status"] for h in history] == ["Pending", "In Progress", "Resolved"]
    assert history[1]["previous_status"] == "Pending"
    assert history[2]["note"] == "Replacement shipped"

    # Filtering by category & search
    filtered = client.get("/api/v1/complaints?category=Delivery&q=Beta", headers=h_admin)
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["product"] == "BetaRouter"

    # Sorting by priority descending puts Urgent first
    sorted_resp = client.get(
        "/api/v1/complaints?sort_by=priority&sort_dir=desc&page=1&page_size=2",
        headers=h_admin,
    )
    assert sorted_resp.status_code == 200
    page1 = sorted_resp.json()
    assert page1["total"] == 3
    assert page1["total_pages"] == 2
    assert len(page1["items"]) == 2
    assert page1["items"][0]["priority"] == "Urgent"
    assert page1["items"][1]["priority"] == "High"

    # Dashboard analytics reflects real DB counts
    stats_resp = client.get("/api/v1/dashboard/stats", headers=h_admin)
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    assert stats["total_complaints"] == 3
    assert stats["pending_complaints"] == 2
    assert stats["in_progress_complaints"] == 0
    assert stats["resolved_complaints"] == 1
    assert stats["urgent_and_high_complaints"] == 2
    assert stats["needs_human_review_complaints"] == 1

    # Customer dashboard returns only customer's own complaints & counts
    cust_dash = client.get("/api/v1/dashboard/customer", headers=h_cust)
    assert cust_dash.status_code == 200
    c_body = cust_dash.json()
    assert c_body["total_complaints"] == 3
    assert c_body["resolved_complaints"] == 1
    assert len(c_body["recent_complaints"]) == 3

    # Processing status endpoint returns real backend state
    proc = client.get(f"/api/v1/complaints/{cid0}/processing-status", headers=h_cust)
    assert proc.status_code == 200
    assert proc.json()["processing_state"] == "Completed"
    assert proc.json()["complaint_status"] == "Resolved"


def test_human_review_edit_cancel_csv_export_and_notifications(
    client: TestClient, db_session: Session, ai_providers: dict[str, object]
):
    create_user_in_db(db_session, "cust_ext@example.com", role=UserRole.CUSTOMER, name="Cust Ext")
    agent = create_user_in_db(
        db_session, "agent_ext@example.com", role=UserRole.SUPPORT_AGENT, name="Agent Ext"
    )
    create_user_in_db(db_session, "admin_ext@example.com", role=UserRole.ADMIN, name="Admin Ext")

    h_cust = login_and_get_headers(client, "cust_ext@example.com")
    h_agent = login_and_get_headers(client, "agent_ext@example.com")
    h_admin = login_and_get_headers(client, "admin_ext@example.com")

    # Test CSV formula neutralization when product starts with '='
    ai_providers["llm"] = FakeLLMProvider(
        ComplaintAnalysisSchema(
            product="=HYPERLINK(\"http://bad\")",
            category="Product Quality",
            summary="Formula product test.",
            priority=ComplaintPriority.MEDIUM,
            sentiment=ComplaintSentiment.NEGATIVE,
            language="English",
            confidence=0.60,
            needs_human_review=True,
        )
    )
    up = client.post(
        "/api/v1/complaints",
        headers=h_cust,
        data={"customer_note": "Initial context"},
        files={"file": ("clip.wav", make_valid_wav(), "audio/wav")},
    )
    assert up.status_code == 201
    cid = up.json()["id"]

    # Customer receives notification for AI completion
    notif_list = client.get("/api/v1/notifications", headers=h_cust).json()
    assert notif_list["unread_count"] >= 1
    nid = notif_list["items"][0]["id"]
    assert client.patch(f"/api/v1/notifications/{nid}/read", headers=h_cust).status_code == 200

    # Customer cannot export CSV
    assert client.get("/api/v1/complaints/export", headers=h_cust).status_code == 403

    # Admin exports CSV and formula prefix is neutralized
    csv_resp = client.get("/api/v1/complaints/export", headers=h_admin)
    assert csv_resp.status_code == 200
    assert "'=HYPERLINK" in csv_resp.text

    # Customer can edit customer_note while Pending
    edit_resp = client.patch(
        f"/api/v1/complaints/{cid}",
        headers=h_cust,
        json={"customer_note": "Updated order #991"},
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["customer_note"] == "Updated order #991"

    # Admin assigns to agent -> customer can no longer cancel
    assert (
        client.patch(
            f"/api/v1/complaints/{cid}/assign",
            headers=h_admin,
            json={"assigned_agent_id": str(agent.id)},
        ).status_code
        == 200
    )
    assert client.delete(f"/api/v1/complaints/{cid}", headers=h_cust).status_code == 409

    # Staff reviews & corrects AI extraction
    review = client.patch(
        f"/api/v1/complaints/{cid}/review",
        headers=h_agent,
        json={
            "product": "AeroCharge 65W",
            "category": "Product Quality",
            "summary": "Verified hardware defect report.",
            "priority": "High",
            "needs_human_review": False,
            "note": "Confirmed model from serial",
        },
    )
    assert review.status_code == 200
    body = review.json()
    assert body["product"] == "AeroCharge 65W"
    assert body["priority"] == "High"
    assert body["needs_human_review"] is False
    assert body["reviewed_by_name"] == "Agent Ext"
    assert len(body["audit_logs"]) >= 3

    # Second upload by customer (Pending & unassigned) can be cancelled cleanly
    up2 = client.post(
        "/api/v1/complaints",
        headers=h_cust,
        files={"file": ("cancel.wav", make_valid_wav(), "audio/wav")},
    )
    cid2 = up2.json()["id"]
    assert client.delete(f"/api/v1/complaints/{cid2}", headers=h_cust).status_code == 200
    assert client.get(f"/api/v1/complaints/{cid2}", headers=h_cust).status_code == 404

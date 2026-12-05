"""Development-only database seed script.

Creates realistic demo users (Admin, Support Agents, Customers) and sample
complaints across categories, priorities, statuses, processing states, and
dates in the configured database. Never run in production.
"""

import json
import math
import os
import struct
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.complaint import (
    AuditLog,
    Complaint,
    ComplaintNote,
    ComplaintStatusHistory,
    Notification,
)
from app.models.enums import (
    ComplaintPriority,
    ComplaintSentiment,
    ComplaintStatus,
    ProcessingState,
    UserRole,
)
from app.models.user import User
from app.services.storage import get_audio_storage


def _generate_tone_wav(duration_seconds: float = 1.0, freq_hz: float = 440.0) -> bytes:
    sample_rate = 8000
    num_samples = int(sample_rate * duration_seconds)
    samples = bytearray()
    for i in range(num_samples):
        val = int(8000 * math.sin(2.0 * math.pi * freq_hz * i / sample_rate))
        samples.extend(struct.pack("<h", val))
    data_size = len(samples)
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        sample_rate,
        sample_rate * 2,
        2,
        16,
        b"data",
        data_size,
    )
    return header + bytes(samples)


def _get_or_create_user(
    db,
    *,
    name: str,
    email: str,
    password: str,
    role: UserRole,
) -> User:
    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        return existing
    user = User(
        name=name,
        email=email,
        password_hash=hash_password(password),
        role=role.value,
        is_active=True,
        email_verified=True,
        theme_preference="system",
    )
    db.add(user)
    db.flush()
    return user


def seed_development_data() -> None:
    settings = get_settings()
    if (
        settings.ENVIRONMENT.lower() == "production"
        or os.getenv("ALLOW_DEV_SEED", "true").lower() != "true"
    ):
        raise RuntimeError("Seeding is disabled in production environments.")

    db = SessionLocal()
    storage = get_audio_storage()
    try:
        admin = _get_or_create_user(
            db,
            name="Maya Patel (Admin)",
            email="admin@example.com",
            password="AdminPass123!",
            role=UserRole.ADMIN,
        )
        agent_liam = _get_or_create_user(
            db,
            name="Liam Carter (Support)",
            email="agent@example.com",
            password="AgentPass123!",
            role=UserRole.SUPPORT_AGENT,
        )
        agent_priya = _get_or_create_user(
            db,
            name="Priya Nair (Support)",
            email="priya.agent@example.com",
            password="AgentPass123!",
            role=UserRole.SUPPORT_AGENT,
        )
        agent_marcus = _get_or_create_user(
            db,
            name="Marcus Reed (Support)",
            email="marcus.agent@example.com",
            password="AgentPass123!",
            role=UserRole.SUPPORT_AGENT,
        )

        cust_aria = _get_or_create_user(
            db,
            name="Aria Chen (Customer)",
            email="customer@example.com",
            password="CustomerPass123!",
            role=UserRole.CUSTOMER,
        )
        cust_jordan = _get_or_create_user(
            db,
            name="Jordan Alvarez (Customer)",
            email="jordan.cust@example.com",
            password="CustomerPass123!",
            role=UserRole.CUSTOMER,
        )
        cust_elena = _get_or_create_user(
            db,
            name="Elena Kovacs (Customer)",
            email="elena.cust@example.com",
            password="CustomerPass123!",
            role=UserRole.CUSTOMER,
        )

        existing_filenames = set(db.scalars(select(Complaint.original_filename)).all())

        now = datetime.now(UTC)
        samples = [
            {
                "filename": "demo-complaint-1.wav",
                "customer": cust_aria,
                "agent": agent_liam,
                "product": "AeroCharge Pro 65W",
                "category": "Product Quality",
                "summary": "Customer reports the charger overheated and emitted smoke after 10 minutes of use.",
                "priority": ComplaintPriority.URGENT.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.94,
                "needs_human_review": True,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.IN_PROGRESS.value,
                "transcript": "Hi, my AeroCharge Pro 65W charger got extremely hot and started smoking after ten minutes. I unplugged it right away because it felt unsafe.",
                "days_ago": 2,
                "freq": 440.0,
                "note": "Escalated hardware safety case to product QA.",
            },
            {
                "filename": "demo-complaint-2.wav",
                "customer": cust_aria,
                "agent": agent_liam,
                "product": "CloudSync Desktop",
                "category": "Technical Issue",
                "summary": "Desktop client crashes immediately after login on Windows 11 since yesterday's update.",
                "priority": ComplaintPriority.HIGH.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.89,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.PENDING.value,
                "transcript": "Ever since yesterday's update, CloudSync Desktop crashes right after I sign in on Windows 11.",
                "days_ago": 1,
                "freq": 523.25,
                "note": "Requested client crash log bundle from customer.",
            },
            {
                "filename": "demo-complaint-3.wav",
                "customer": cust_aria,
                "agent": agent_liam,
                "product": "Order #84920",
                "category": "Delivery",
                "summary": "Parcel marked delivered two days ago, but customer has not received the shipment.",
                "priority": ComplaintPriority.MEDIUM.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.62,
                "needs_human_review": True,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.RESOLVED.value,
                "transcript": "Tracking says order 84920 was delivered Tuesday afternoon, but nothing arrived at my door.",
                "days_ago": 4,
                "freq": 392.0,
                "note": "Carrier confirmed misdelivery; replacement order shipped and delivered.",
            },
            {
                "filename": "demo-complaint-4.wav",
                "customer": cust_jordan,
                "agent": agent_priya,
                "product": "ProPlan Annual Subscription",
                "category": "Payment",
                "summary": "Customer was billed twice for annual renewal on the same day.",
                "priority": ComplaintPriority.HIGH.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.91,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.IN_PROGRESS.value,
                "transcript": "I checked my card statement and saw two charges of 199 dollars for ProPlan Annual Subscription on December 1st.",
                "days_ago": 3,
                "freq": 349.23,
                "note": "Verified duplicate gateway capture ID #tx_99381.",
            },
            {
                "filename": "demo-complaint-5.wav",
                "customer": cust_elena,
                "agent": agent_priya,
                "product": "Lumina Desk Lamp",
                "category": "Refund",
                "summary": "Returned unopened desk lamp 14 days ago; refund has not appeared on credit card.",
                "priority": ComplaintPriority.MEDIUM.value,
                "sentiment": ComplaintSentiment.NEUTRAL.value,
                "language": "English",
                "confidence": 0.87,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.PENDING.value,
                "transcript": "I mailed back the Lumina Desk Lamp two weeks ago and tracking shows you received it, so I am calling to check when my refund will post.",
                "days_ago": 5,
                "freq": 493.88,
                "note": "Awaiting warehouse return inspection confirmation.",
            },
            {
                "filename": "demo-complaint-6.wav",
                "customer": cust_jordan,
                "agent": agent_marcus,
                "product": "TeamPortal SSO",
                "category": "Account",
                "summary": "Admin account locked out after rotating two-factor authenticator device.",
                "priority": ComplaintPriority.URGENT.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.93,
                "needs_human_review": True,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.RESOLVED.value,
                "transcript": "Our entire team cannot access TeamPortal SSO after I switched phones and lost my 2FA codes. This is blocking payroll today.",
                "days_ago": 6,
                "freq": 587.33,
                "note": "Identity verified via backup domain verification; 2FA reset completed.",
            },
            {
                "filename": "demo-complaint-7.wav",
                "customer": cust_elena,
                "agent": agent_marcus,
                "product": "AcousticPods Mini",
                "category": "Product Quality",
                "summary": "Left earbud produces static noise at volumes above 60 percent.",
                "priority": ComplaintPriority.LOW.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.84,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.RESOLVED.value,
                "transcript": "My AcousticPods Mini left earbud has a faint crackling static whenever I turn volume above sixty percent.",
                "days_ago": 8,
                "freq": 329.63,
                "note": "Warranty replacement unit dispatched.",
            },
            {
                "filename": "demo-complaint-8.wav",
                "customer": cust_jordan,
                "agent": None,
                "product": "Unknown",
                "category": "Other",
                "summary": "Customer called regarding invoice formatting for tax compliance; product name not stated.",
                "priority": ComplaintPriority.LOW.value,
                "sentiment": ComplaintSentiment.NEUTRAL.value,
                "language": "English",
                "confidence": 0.58,
                "needs_human_review": True,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.PENDING.value,
                "transcript": "Hello, could you update our company VAT number on last month's invoice PDF?",
                "days_ago": 0,
                "freq": 293.66,
                "note": None,
            },
            {
                "filename": "demo-complaint-9.wav",
                "customer": cust_aria,
                "agent": agent_priya,
                "product": "SmartHub V2",
                "category": "Technical Issue",
                "summary": "Device disconnects from 5GHz Wi-Fi every two hours requiring power cycle.",
                "priority": ComplaintPriority.MEDIUM.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.88,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.IN_PROGRESS.value,
                "transcript": "My SmartHub V2 drops off Wi-Fi every couple of hours and only reconnects when I unplug it.",
                "days_ago": 7,
                "freq": 466.16,
                "note": "Testing beta firmware 2.4.1 with customer MAC address.",
            },
            {
                "filename": "demo-complaint-10.wav",
                "customer": cust_elena,
                "agent": None,
                "product": None,
                "category": None,
                "summary": None,
                "priority": None,
                "sentiment": None,
                "language": None,
                "confidence": None,
                "needs_human_review": True,
                "processing_state": ProcessingState.FAILED.value,
                "processing_error": "Speech-to-text service timed out. Please retry.",
                "complaint_status": ComplaintStatus.PENDING.value,
                "transcript": None,
                "days_ago": 0,
                "freq": 415.30,
                "note": "Queued for manual retry or review.",
            },
            {
                "filename": "demo-complaint-11.wav",
                "customer": cust_jordan,
                "agent": agent_liam,
                "product": "Express Courier Upgrade",
                "category": "Delivery",
                "summary": "Paid extra for next-day air shipping but package arrived four days late.",
                "priority": ComplaintPriority.MEDIUM.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.90,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.RESOLVED.value,
                "transcript": "I paid twenty-five dollars extra for Express Courier Upgrade next-day delivery and it took five days.",
                "days_ago": 10,
                "freq": 369.99,
                "note": "Shipping fee refunded to original payment method.",
            },
            {
                "filename": "demo-complaint-12.wav",
                "customer": cust_aria,
                "agent": None,
                "product": "VoltBank PowerStation",
                "category": "Product Quality",
                "summary": "Customer reports burning plastic odor and spark from AC outlet port.",
                "priority": ComplaintPriority.URGENT.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "language": "English",
                "confidence": 0.96,
                "needs_human_review": True,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.PENDING.value,
                "transcript": "When I plugged my monitor into the VoltBank PowerStation, there was a spark and a strong burning smell from the outlet.",
                "days_ago": 0,
                "freq": 554.37,
                "note": None,
            },
            {
                "filename": "demo-complaint-13.wav",
                "customer": cust_aria,
                "agent": agent_priya,
                "product": "AeroPay Wallet",
                "category": "Payment",
                "summary": "Customer experienced a duplicate charge on AeroPay Wallet and requested a refund.",
                "priority": ComplaintPriority.HIGH.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "sentiment_score": -0.84,
                "priority_reason": "Duplicate financial deduction impacting customer funds.",
                "evidence_quote": "My AeroPay payment was deducted twice.",
                "language": "Hindi",
                "confidence": 0.91,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.WAITING_FOR_CUSTOMER.value,
                "transcript": "मेरा AeroPay पेमेंट दो बार कट गया है। कृपया जल्दी रिफंड करें।",
                "english_translation": "My AeroPay payment was deducted twice. Please issue a refund soon.",
                "customer_note": "Transaction TXN-77412",
                "days_ago": 1,
                "freq": 523.25,
                "note": "Requested bank UTR reference from customer.",
            },
            {
                "filename": "demo-complaint-14.wav",
                "customer": cust_jordan,
                "agent": None,
                "product": "Order #84925",
                "category": "Delivery",
                "summary": "Shipment marked delivered in app, but customer reports non-receipt.",
                "priority": ComplaintPriority.MEDIUM.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "sentiment_score": -0.71,
                "priority_reason": "Delivery discrepancy without safety or outage risk.",
                "evidence_quote": "order has still not arrived",
                "language": "Marathi",
                "confidence": 0.88,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.NEW.value,
                "transcript": "माझी ऑर्डर अजूनही पोहोचलेली नाही, पण अ‍ॅपमध्ये डिलिव्हर झाल्याचे दाखवत आहे.",
                "english_translation": "My order has still not arrived, even though the app shows it as delivered.",
                "customer_note": "Parcel missing at doorstep",
                "days_ago": 0,
                "freq": 392.0,
                "note": None,
            },
            {
                "filename": "demo-complaint-15.wav",
                "customer": cust_elena,
                "agent": agent_marcus,
                "product": "SoundWave Mini",
                "category": "Product Quality",
                "summary": "Bluetooth connection drops every 5 minutes on SoundWave Mini speaker.",
                "priority": ComplaintPriority.MEDIUM.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "sentiment_score": -0.65,
                "priority_reason": "Recurring connectivity defect affecting normal playback.",
                "evidence_quote": "disconnects from Bluetooth every 5 minutes",
                "language": "Hinglish",
                "confidence": 0.86,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.IN_PROGRESS.value,
                "transcript": "Bhai mera SoundWave Mini speaker har 5 minute mein Bluetooth se disconnect ho jata hai.",
                "english_translation": "My SoundWave Mini speaker disconnects from Bluetooth every 5 minutes.",
                "customer_note": "Firmware v1.4",
                "days_ago": 3,
                "freq": 440.0,
                "note": "Sent Bluetooth reset instructions and pairing diagnostics.",
            },
            {
                "filename": "demo-complaint-16.wav",
                "customer": cust_jordan,
                "agent": agent_liam,
                "product": "ProPlan Annual Subscription",
                "category": "Refund",
                "summary": "Customer reports pending annual subscription charge five days after cancellation.",
                "priority": ComplaintPriority.MEDIUM.value,
                "sentiment": ComplaintSentiment.NEGATIVE.value,
                "sentiment_score": -0.42,
                "priority_reason": "Billing cancellation discrepancy.",
                "evidence_quote": "still see the charge pending",
                "language": "Spanish",
                "confidence": 0.85,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.PENDING.value,
                "transcript": "Solicité la cancelación de mi suscripción anual hace cinco días pero todavía veo el cargo pendiente.",
                "english_translation": "I requested cancellation of my annual subscription five days ago, but I still see the charge pending.",
                "customer_note": "Cancel #SUB-2091",
                "days_ago": 2,
                "freq": 349.23,
                "note": "Checked Stripe authorization hold; releasing pending charge.",
            },
            {
                "filename": "demo-complaint-17.wav",
                "customer": cust_elena,
                "agent": None,
                "product": "SmartHub V2",
                "category": "Technical Issue",
                "summary": "Customer asks about blinking blue indicator light on SmartHub V2 after update.",
                "priority": ComplaintPriority.LOW.value,
                "sentiment": ComplaintSentiment.NEUTRAL.value,
                "sentiment_score": -0.10,
                "priority_reason": "Non-urgent device status inquiry.",
                "evidence_quote": "blinking blue since this morning's update",
                "language": "French",
                "confidence": 0.83,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.NEW.value,
                "transcript": "Le voyant de mon SmartHub V2 clignote en bleu depuis la mise à jour de ce matin.",
                "english_translation": "The indicator light on my SmartHub V2 has been blinking blue since this morning's update.",
                "customer_note": "LED status check",
                "days_ago": 0,
                "freq": 493.88,
                "note": None,
            },
            {
                "filename": "demo-complaint-18.wav",
                "customer": cust_aria,
                "agent": agent_liam,
                "product": "Express Courier Upgrade",
                "category": "Other",
                "summary": "Customer confirmed receipt of shipping fee refund and expressed appreciation.",
                "priority": ComplaintPriority.LOW.value,
                "sentiment": ComplaintSentiment.POSITIVE.value,
                "sentiment_score": 0.78,
                "priority_reason": "Positive confirmation follow-up.",
                "evidence_quote": "shipping refund arrived on my card today",
                "language": "English",
                "confidence": 0.95,
                "needs_human_review": False,
                "processing_state": ProcessingState.COMPLETED.value,
                "processing_error": None,
                "complaint_status": ComplaintStatus.CLOSED.value,
                "resolution_notes": "Customer confirmed refund posted to card.",
                "resolution_outcome": "Refund Confirmed & Closed",
                "transcript": "Just calling to confirm that the shipping refund arrived on my card today. Thanks for sorting it out quickly.",
                "customer_note": "Follow-up thank you",
                "days_ago": 5,
                "freq": 587.33,
                "note": "Closed ticket after customer confirmation.",
            },
        ]

        added_count = 0
        for item in samples:
            if item["filename"] in existing_filenames:
                continue

            cid = uuid.uuid4()
            key = f"complaints/{cid.hex}.wav"
            wav_bytes = _generate_tone_wav(duration_seconds=1.2, freq_hz=item["freq"])
            storage.save(key, wav_bytes, "audio/wav")

            created_ts = now - timedelta(days=item["days_ago"], hours=added_count % 5)
            agent = item["agent"]
            customer = item["customer"]

            transcript_text = item["transcript"]
            segments_json = (
                json.dumps([{"id": 0, "start": 0.0, "end": 1.2, "text": transcript_text}])
                if transcript_text
                else None
            )
            complaint = Complaint(
                id=cid,
                customer_id=customer.id,
                assigned_agent_id=agent.id if agent else None,
                audio_storage_key=key,
                original_filename=item["filename"],
                audio_mime_type="audio/wav",
                audio_size_bytes=len(wav_bytes),
                customer_note=item.get("customer_note"),
                transcript=transcript_text,
                original_transcript=transcript_text,
                english_translation=item.get("english_translation"),
                transcript_segments_json=segments_json,
                product=item["product"],
                category=item["category"],
                summary=item["summary"],
                priority=item["priority"],
                sentiment=item["sentiment"],
                sentiment_score=item.get("sentiment_score"),
                priority_reason=item.get("priority_reason"),
                evidence_quote=item.get("evidence_quote"),
                language=item["language"],
                confidence=item["confidence"],
                needs_human_review=item["needs_human_review"],
                resolution_notes=item.get("resolution_notes"),
                resolution_outcome=item.get("resolution_outcome"),
                processing_state=item["processing_state"],
                processing_error=item["processing_error"],
                complaint_status=item["complaint_status"],
                ai_analyzed_at=(
                    created_ts + timedelta(minutes=1)
                    if item["processing_state"] == ProcessingState.COMPLETED.value
                    else None
                ),
                created_at=created_ts,
                updated_at=created_ts,
            )
            db.add(complaint)
            db.flush()

            db.add(
                ComplaintStatusHistory(
                    complaint_id=complaint.id,
                    changed_by_user_id=customer.id,
                    previous_status=None,
                    new_status=ComplaintStatus.PENDING.value,
                    note="Complaint audio submitted.",
                    created_at=created_ts,
                )
            )

            actor = agent or admin
            if item["complaint_status"] == ComplaintStatus.IN_PROGRESS.value:
                db.add(
                    ComplaintStatusHistory(
                        complaint_id=complaint.id,
                        changed_by_user_id=actor.id,
                        previous_status=ComplaintStatus.PENDING.value,
                        new_status=ComplaintStatus.IN_PROGRESS.value,
                        note="Assigned and under active investigation.",
                        created_at=created_ts + timedelta(hours=2),
                    )
                )
            elif item["complaint_status"] in {
                ComplaintStatus.RESOLVED.value,
                ComplaintStatus.CLOSED.value,
            }:
                db.add(
                    ComplaintStatusHistory(
                        complaint_id=complaint.id,
                        changed_by_user_id=actor.id,
                        previous_status=ComplaintStatus.PENDING.value,
                        new_status=ComplaintStatus.IN_PROGRESS.value,
                        note="Started review of recording and account history.",
                        created_at=created_ts + timedelta(hours=2),
                    )
                )
                db.add(
                    ComplaintStatusHistory(
                        complaint_id=complaint.id,
                        changed_by_user_id=actor.id,
                        previous_status=ComplaintStatus.IN_PROGRESS.value,
                        new_status=item["complaint_status"],
                        note="Issue resolved and customer notified.",
                        created_at=created_ts + timedelta(hours=6),
                    )
                )

            if item["note"]:
                db.add(
                    ComplaintNote(
                        complaint_id=complaint.id,
                        author_id=actor.id,
                        content=item["note"],
                        created_at=created_ts + timedelta(hours=1),
                    )
                )

            db.add(
                AuditLog(
                    actor_user_id=customer.id,
                    complaint_id=complaint.id,
                    action="complaint.submitted",
                    details=f"Audio uploaded ({item['filename']}).",
                    created_at=created_ts,
                )
            )
            if item["processing_state"] == ProcessingState.FAILED.value:
                db.add(
                    Notification(
                        user_id=customer.id,
                        complaint_id=complaint.id,
                        title="Audio processing failed",
                        message=f"Processing failed for complaint {str(complaint.id)[:8]}. Retry when ready.",
                        kind="error",
                        created_at=created_ts + timedelta(minutes=2),
                    )
                )

            added_count += 1

        db.commit()
        print(f"Development demo seed completed: {added_count} new complaint(s) added.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_development_data()

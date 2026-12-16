import hashlib
import os
from datetime import date
from pathlib import Path

from fastapi import Body, Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_roles
from app.config import settings
from app.database import Base, SessionLocal, engine, get_db
from app.models import (
    AuditLog, Customer, Document, DocumentStatus, FieldExtraction,
    Role, ScrutinyRecord, ScrutinyStatus, User,
)
from app.ocr import get_ocr_provider
from app.schemas import (
    CustomerCreate, CustomerOut, DocumentOut, LoginRequest, OCRRequest,
    CustomerUpdate, ScrutinyCreate, ScrutinyUpdate, Token, UserOut,
)
from app.security import create_access_token, hash_password, verify_password
from app.storage import storage
from app.validation import ValidationEngine, calculate_age

app = FastAPI(title="Solar Document Scrutiny API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[x.strip() for x in settings.cors_origins.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if not db.query(User).filter_by(email="reviewer@example.com").first():
            db.add(User(
                name="Demo Reviewer",
                email="reviewer@example.com",
                password_hash=hash_password("reviewer123"),
                role=Role.reviewer,
            ))
            db.add(User(
                name="Demo Admin",
                email="admin@example.com",
                password_hash=hash_password("admin123"),
                role=Role.admin,
            ))
        if db.query(Customer).count() == 0:
            for i in range(1, 7):
                dob = date(1960 + i, 2, 15)
                db.add(Customer(
                    customer_reference=f"SOLAR-{1000 + i}",
                    customer_name=f"Synthetic Customer {i}",
                    address="Fictional street, Synthetic Village",
                    district="Demo District",
                    pin_code=f"5000{i}",
                    date_of_birth=dob,
                    age=calculate_age(dob),
                    latitude=17.3850,
                    longitude=78.4867,
                    status=ScrutinyStatus.review_required if i % 2 else ScrutinyStatus.new_upload,
                ))
        db.commit()
    finally:
        db.close()


@app.post("/api/auth/login", response_model=Token)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(email=payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return Token(access_token=create_access_token(user.id, user.role.value), token_type="bearer")


@app.get("/api/auth/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@app.post("/api/customers", response_model=CustomerOut)
def create_customer(payload: CustomerCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if db.query(Customer).filter_by(customer_reference=payload.customer_reference).first():
        raise HTTPException(status_code=409, detail="A customer with this reference already exists")
    age = calculate_age(payload.date_of_birth)
    customer = Customer(**payload.model_dump(), age=age)
    db.add(customer)
    db.commit()
    db.refresh(customer)
    db.add(AuditLog(user_id=user.id, customer_id=customer.id, action="customer.created"))
    db.commit()
    return customer


@app.get("/api/customers")
def list_customers(search: str = "", district: str = "", status: str = "", page: int = 1, limit: int = 20,
                   db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = db.query(Customer)
    if search:
        like = f"%{search}%"
        query = query.filter(or_(Customer.customer_reference.ilike(like), Customer.customer_name.ilike(like)))
    if district:
        query = query.filter(Customer.district == district)
    if status:
        query = query.filter(Customer.status == status)
    total = query.count()
    items = query.order_by(Customer.updated_at.desc()).offset((page - 1) * limit).limit(limit).all()
    serialized_items = []
    for customer in items:
        result = CustomerOut.model_validate(customer).model_dump(mode="json")
        latest_record = max(customer.scrutiny_records, key=lambda record: record.updated_at, default=None)
        result["associate_name"] = (latest_record.form_values or {}).get("associate_name") if latest_record else None
        serialized_items.append(result)
    return {"items": serialized_items, "total": total, "page": page}


@app.get("/api/customers/{customer_id}", response_model=CustomerOut)
def get_customer(customer_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    return customer


@app.get("/api/customers/{customer_id}/documents", response_model=list[DocumentOut])
def list_customer_documents(
    customer_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not db.get(Customer, customer_id):
        raise HTTPException(status_code=404, detail="Customer not found")
    return db.query(Document).filter_by(customer_id=customer_id).order_by(Document.uploaded_at.desc()).all()


@app.get("/api/customers/{customer_id}/scrutiny")
def get_customer_scrutiny(
    customer_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    record = max(customer.scrutiny_records, key=lambda item: item.updated_at, default=None)
    return get_scrutiny(record.id, db, user) if record else None


@app.patch("/api/customers/{customer_id}", response_model=CustomerOut)
def update_customer(
    customer_id: str,
    payload: CustomerUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    changes = payload.model_dump(exclude_unset=True)
    for required in ("customer_reference", "customer_name"):
        if required in changes:
            value = changes[required]
            if not isinstance(value, str) or not value.strip():
                raise HTTPException(status_code=422, detail=f"{required.replace('_', ' ').capitalize()} cannot be empty")
            changes[required] = value.strip()
    if "customer_reference" in changes:
        duplicate = db.query(Customer).filter(
            func.lower(Customer.customer_reference) == changes["customer_reference"].lower(),
            Customer.id != customer_id,
        ).first()
        if duplicate:
            raise HTTPException(status_code=409, detail="A customer with this reference already exists")
    for key, value in changes.items():
        setattr(customer, key, value)
    customer.age = calculate_age(customer.date_of_birth)
    db.add(customer)
    db.commit()
    db.refresh(customer)
    return customer


@app.delete("/api/customers/{customer_id}")
def delete_customer(customer_id: str, db: Session = Depends(get_db),
                    user: User = Depends(require_roles(Role.admin))):
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    db.delete(customer)
    db.add(AuditLog(user_id=user.id, action="customer.deleted", changed_field="customer", previous_value=customer_id))
    db.commit()
    return {"ok": True}


ALLOWED_TYPES = {
    ".jpg": ("image/jpeg", b"\xff\xd8\xff"),
    ".jpeg": ("image/jpeg", b"\xff\xd8\xff"),
    ".png": ("image/png", b"\x89PNG\r\n\x1a\n"),
    ".pdf": ("application/pdf", b"%PDF-"),
}


def validate_upload(upload: UploadFile, content: bytes):
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="File exceeds upload size limit")
    extension = Path(upload.filename or "").suffix.lower()
    file_type = ALLOWED_TYPES.get(extension)
    if not file_type:
        raise HTTPException(status_code=415, detail="Unsupported file type")
    mime_type, signature = file_type
    if not content.startswith(signature):
        raise HTTPException(status_code=415, detail="File contents do not match the selected image or PDF type")
    return mime_type


@app.post("/api/documents/upload")
async def upload_document(
    customer_id: str,
    document_type: str = "unknown",
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not db.get(Customer, customer_id):
        raise HTTPException(status_code=404, detail="Customer not found")
    content = await file.read(settings.max_upload_bytes + 1)
    mime_type = validate_upload(file, content)
    path, digest = storage.save(customer_id, Path(file.filename or "document").name, content)
    existing = db.query(Document).filter_by(customer_id=customer_id, file_hash=digest).first()
    if existing:
        raise HTTPException(status_code=409, detail="This document was already uploaded")
    document = Document(
        customer_id=customer_id,
        document_type=document_type,
        file_path=path,
        file_name=file.filename or "document",
        mime_type=mime_type,
        file_size=len(content),
        file_hash=digest,
        ocr_status=DocumentStatus.queued,
    )
    db.add(document)
    db.commit()
    db.refresh(document)
    db.add(AuditLog(user_id=user.id, customer_id=customer_id, action="document.uploaded", changed_field="document", new_value=document.id))
    db.commit()
    return DocumentOut.model_validate(document)


@app.get("/api/documents/{document_id}")
def get_document(document_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    document = db.get(Document, document_id)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    return DocumentOut.model_validate(document)


@app.get("/api/documents/{document_id}/download")
def download_document(document_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    document = db.get(Document, document_id)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    try:
        return FileResponse(document.file_path, media_type=document.mime_type, filename=document.file_name)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Stored file not found")


@app.post("/api/documents/{document_id}/ocr")
def run_ocr(
    document_id: str,
    payload: OCRRequest = Body(default=OCRRequest()),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    document = db.get(Document, document_id)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    document.ocr_status = DocumentStatus.processing
    db.commit()
    try:
        result = get_ocr_provider().extract(
            document.file_path,
            document.mime_type,
            payload.document_type,
        )
        document.extracted_data = result
        document.document_type = result.get("document_type", "unknown")
        document.ocr_status = DocumentStatus.failed if result.get("extraction_error") else DocumentStatus.completed
        db.commit()
        db.refresh(document)
        return DocumentOut.model_validate(document)
    except RuntimeError as exc:
        document.ocr_status = DocumentStatus.failed
        document.extracted_data = {"extraction_error": str(exc)}
        db.commit()
        status_code = 503 if "not installed or not on PATH" in str(exc) else 502
        raise HTTPException(status_code=status_code, detail=str(exc)) from exc
    except (OSError, ValueError) as exc:
        document.ocr_status = DocumentStatus.failed
        document.extracted_data = {"extraction_error": str(exc)}
        db.commit()
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/scrutiny/validate")
def validate_scrutiny(payload: dict, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer = db.get(Customer, payload["customer_id"])
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    aadhaar_name = payload.get("aadhaar_name")
    fields = payload.get("fields", {})
    notes, co_applicant = ValidationEngine().validate(
        customer, aadhaar_name, fields,
        payload.get("electricity_category"),
        payload.get("consumer_number"),
    )
    return {"notes": notes, "co_applicant_required": co_applicant, "age": calculate_age(customer.date_of_birth)}


@app.post("/api/scrutiny")
def create_scrutiny(payload: ScrutinyCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer = db.get(Customer, payload.customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    source_fields = (payload.form_values or {}).get("_ocr_sources", {})
    if not isinstance(source_fields, dict):
        raise HTTPException(status_code=422, detail="OCR source metadata must be an object")
    source_documents = {}
    for field_name, source in source_fields.items():
        if not isinstance(source, dict):
            raise HTTPException(status_code=422, detail=f"Invalid OCR source metadata for {field_name}")
        source_id = source.get("source_document_id")
        if not source_id:
            continue
        source_document = db.get(Document, str(source_id))
        if not source_document or source_document.customer_id != payload.customer_id:
            raise HTTPException(status_code=422, detail=f"OCR source document for {field_name} does not belong to this customer")
        source_documents[field_name] = (source, source_document)
    record = ScrutinyRecord(
        customer_id=payload.customer_id,
        electricity_category=payload.electricity_category,
        consumer_number=payload.consumer_number,
        co_applicant_required=payload.co_applicant_required if payload.co_applicant_required is not None else False,
        form_values=payload.form_values,
        notes=payload.notes or [],
        reviewer_id=user.id,
    )
    db.add(record)
    db.flush()
    for field_name, (source, source_document) in source_documents.items():
        try:
            confidence = float(source.get("confidence")) if source.get("confidence") is not None else None
        except (TypeError, ValueError):
            confidence = None
        if confidence is not None:
            confidence = min(max(confidence, 0.0), 1.0)
        db.add(FieldExtraction(
            scrutiny_record_id=record.id,
            field_name=field_name,
            source_document_id=source_document.id,
            extracted_value=str(source.get("raw_value") or source.get("value") or ""),
            approved_value=str(source.get("approved_value") or source.get("value") or ""),
            confidence=confidence,
            validation_status="approved",
        ))
    db.commit()
    db.refresh(record)
    db.add(AuditLog(user_id=user.id, customer_id=payload.customer_id, action="scrutiny.created"))
    db.commit()
    return record


@app.get("/api/scrutiny")
def list_scrutiny(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    records = db.query(ScrutinyRecord).order_by(ScrutinyRecord.updated_at.desc()).all()
    return [{"id": x.id, "customer_id": x.customer_id, "scrutiny_status": x.scrutiny_status.value, "notes": x.notes,
             "co_applicant_required": x.co_applicant_required, "form_values": x.form_values, "updated_at": x.updated_at} for x in records]


@app.get("/api/scrutiny/{record_id}")
def get_scrutiny(record_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    record = db.get(ScrutinyRecord, record_id)
    if not record:
        raise HTTPException(status_code=404, detail="Scrutiny record not found")
    fields = [{
        "id": x.id, "field_name": x.field_name, "source_document_id": x.source_document_id,
        "extracted_value": x.extracted_value, "approved_value": x.approved_value,
        "confidence": x.confidence, "validation_status": x.validation_status,
        "reviewer_comment": x.reviewer_comment,
    } for x in record.field_extractions]
    return {"id": record.id, "customer_id": record.customer_id, "scrutiny_status": record.scrutiny_status.value,
            "electricity_category": record.electricity_category, "consumer_number": record.consumer_number,
            "co_applicant_required": record.co_applicant_required, "notes": record.notes, "form_values": record.form_values,
            "created_at": record.created_at, "updated_at": record.updated_at, "field_extractions": fields}


@app.patch("/api/scrutiny/{record_id}")
def update_scrutiny(record_id: str, payload: ScrutinyUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    record = db.get(ScrutinyRecord, record_id)
    if not record:
        raise HTTPException(status_code=404, detail="Scrutiny record not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(record, key, value)
    db.commit()
    db.refresh(record)
    return get_scrutiny(record_id, db, user)


@app.post("/api/scrutiny/{record_id}/approve")
def approve_scrutiny(record_id: str, db: Session = Depends(get_db), user: User = Depends(require_roles(Role.admin, Role.reviewer))):
    record = db.get(ScrutinyRecord, record_id)
    if not record:
        raise HTTPException(status_code=404, detail="Scrutiny record not found")
    record.scrutiny_status = ScrutinyStatus.approved
    record.reviewer_id = user.id
    record.review_date = __import__("datetime").datetime.utcnow()
    customer = db.get(Customer, record.customer_id)
    customer.status = ScrutinyStatus.approved
    db.add(AuditLog(user_id=user.id, customer_id=customer.id, action="scrutiny.approved"))
    db.commit()
    return get_scrutiny(record_id, db, user)


@app.post("/api/scrutiny/{record_id}/reprocess")
def reprocess_scrutiny(record_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    record = db.get(ScrutinyRecord, record_id)
    if not record:
        raise HTTPException(status_code=404, detail="Scrutiny record not found")
    record.scrutiny_status = ScrutinyStatus.ocr_processing
    for document in db.query(Document).filter_by(customer_id=record.customer_id).all():
        document.ocr_status = DocumentStatus.queued
    db.commit()
    return {"ok": True}


@app.get("/api/dashboard/summary")
def dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customers = db.query(Customer).all()
    records = db.query(ScrutinyRecord).all()
    return {
        "total_records": len(customers),
        "pending_scrutiny": sum(1 for x in customers if x.status != ScrutinyStatus.approved),
        "completed_scrutiny": sum(1 for x in customers if x.status == ScrutinyStatus.approved),
        "mismatches": sum(1 for x in records if x.scrutiny_status == ScrutinyStatus.mismatch_detected),
        "co_applicant_required": sum(1 for x in records if x.co_applicant_required),
        "ocr_failures": db.query(Document).filter_by(ocr_status=DocumentStatus.failed).count(),
        "status_distribution": [
            {"name": status.value, "value": sum(1 for x in customers if x.status == status)}
            for status in ScrutinyStatus
        ],
    }


@app.get("/api/board")
def board(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customers = db.query(Customer).order_by(Customer.updated_at.desc()).all()
    cards = []
    for customer in customers:
        latest_record = max(customer.scrutiny_records, key=lambda record: record.updated_at, default=None)
        cards.append({
            "id": customer.id,
            "customer_id": customer.id,
            "record_id": latest_record.id if latest_record else None,
            "customer_reference": customer.customer_reference,
            "customer_name": customer.customer_name,
            "district": customer.district,
            "status": customer.status.value,
            "updated_at": customer.updated_at,
            "form_values": latest_record.form_values if latest_record else None,
            "notes": latest_record.notes if latest_record else [],
            "documents": [{
                "id": document.id,
                "document_type": document.document_type,
                "file_name": document.file_name,
                "mime_type": document.mime_type,
            } for document in customer.documents],
        })
    return cards


@app.patch("/api/board/{customer_id}/status")
def board_status(customer_id: str, payload: dict, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    try:
        new_status = ScrutinyStatus(payload["status"])
    except (KeyError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid status")
    previous = customer.status.value
    customer.status = new_status
    db.add(AuditLog(user_id=user.id, customer_id=customer_id, action="board.status_changed",
                    changed_field="status", previous_value=previous, new_value=new_status.value))
    db.commit()
    return {"id": customer.id, "status": customer.status.value}


@app.get("/api/audit")
def audit_logs(db: Session = Depends(get_db), user: User = Depends(require_roles(Role.admin))):
    logs = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(200).all()
    return [{"id": x.id, "action": x.action, "changed_field": x.changed_field, "timestamp": x.timestamp,
             "previous_value": x.previous_value, "new_value": x.new_value} for x in logs]

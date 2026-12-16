import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, Date, DateTime, Enum, Float, ForeignKey, Index, Integer, String, Text, JSON
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def uid():
    return str(uuid.uuid4())


class Role(str, enum.Enum):
    admin = "admin"
    reviewer = "reviewer"
    uploader = "uploader"


class ScrutinyStatus(str, enum.Enum):
    new_upload = "New Upload"
    ocr_processing = "OCR Processing"
    review_required = "Review Required"
    documents_incomplete = "Documents Incomplete"
    mismatch_detected = "Mismatch Detected"
    ready_for_approval = "Ready for Approval"
    approved = "Approved"
    rejected = "Rejected / Re-upload Required"


class DocumentStatus(str, enum.Enum):
    queued = "queued"
    processing = "processing"
    completed = "completed"
    failed = "failed"


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(150))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(Enum(Role), default=Role.reviewer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Customer(Base):
    __tablename__ = "customers"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    customer_reference: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    customer_name: Mapped[str] = mapped_column(String(255))
    address: Mapped[str | None] = mapped_column(Text)
    district: Mapped[str | None] = mapped_column(String(100), index=True)
    pin_code: Mapped[str | None] = mapped_column(String(20))
    date_of_birth: Mapped[datetime | None] = mapped_column(Date)
    age: Mapped[int | None] = mapped_column(Integer)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    status: Mapped[ScrutinyStatus] = mapped_column(Enum(ScrutinyStatus), default=ScrutinyStatus.new_upload)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    documents: Mapped[list["Document"]] = relationship(back_populates="customer", cascade="all, delete-orphan")
    scrutiny_records: Mapped[list["ScrutinyRecord"]] = relationship(back_populates="customer", cascade="all, delete-orphan")

    __table_args__ = (Index("ix_customers_name_district", "customer_name", "district"),)


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    customer_id: Mapped[str] = mapped_column(String(36), ForeignKey("customers.id", ondelete="CASCADE"), index=True)
    document_type: Mapped[str] = mapped_column(String(100), default="unknown")
    file_path: Mapped[str] = mapped_column(Text)
    file_name: Mapped[str] = mapped_column(String(255))
    mime_type: Mapped[str] = mapped_column(String(100))
    file_size: Mapped[int] = mapped_column(Integer)
    file_hash: Mapped[str] = mapped_column(String(64), index=True)
    ocr_status: Mapped[DocumentStatus] = mapped_column(Enum(DocumentStatus), default=DocumentStatus.queued)
    extracted_data: Mapped[dict | None] = mapped_column(JSON)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    customer: Mapped["Customer"] = relationship(back_populates="documents")


class ScrutinyRecord(Base):
    __tablename__ = "scrutiny_records"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    customer_id: Mapped[str] = mapped_column(String(36), ForeignKey("customers.id", ondelete="CASCADE"), index=True)
    scrutiny_status: Mapped[ScrutinyStatus] = mapped_column(Enum(ScrutinyStatus), default=ScrutinyStatus.review_required)
    electricity_category: Mapped[str | None] = mapped_column(String(100))
    consumer_number: Mapped[str | None] = mapped_column(String(100))
    co_applicant_required: Mapped[bool] = mapped_column(Boolean, default=False)
    form_values: Mapped[dict | None] = mapped_column(JSON)
    reviewer_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"))
    review_date: Mapped[datetime | None] = mapped_column(DateTime)
    notes: Mapped[list | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    customer: Mapped["Customer"] = relationship(back_populates="scrutiny_records")
    field_extractions: Mapped[list["FieldExtraction"]] = relationship(back_populates="scrutiny_record", cascade="all, delete-orphan")


class FieldExtraction(Base):
    __tablename__ = "field_extractions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    scrutiny_record_id: Mapped[str] = mapped_column(String(36), ForeignKey("scrutiny_records.id", ondelete="CASCADE"), index=True)
    field_name: Mapped[str] = mapped_column(String(150), index=True)
    source_document_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("documents.id"))
    extracted_value: Mapped[str | None] = mapped_column(Text)
    approved_value: Mapped[str | None] = mapped_column(Text)
    confidence: Mapped[float | None] = mapped_column(Float)
    validation_status: Mapped[str] = mapped_column(String(30), default="gray")
    reviewer_comment: Mapped[str | None] = mapped_column(Text)
    scrutiny_record: Mapped["ScrutinyRecord"] = relationship(back_populates="field_extractions")


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"))
    customer_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("customers.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(100))
    changed_field: Mapped[str | None] = mapped_column(String(150))
    previous_value: Mapped[str | None] = mapped_column(Text)
    new_value: Mapped[str | None] = mapped_column(Text)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

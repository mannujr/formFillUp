from datetime import date, datetime
from typing import Any, Literal
from pydantic import BaseModel, EmailStr, Field


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: str
    name: str
    email: str
    role: str

    model_config = {"from_attributes": True}


class CustomerCreate(BaseModel):
    customer_reference: str
    customer_name: str
    address: str | None = None
    district: str | None = None
    pin_code: str | None = None
    date_of_birth: date | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    status: str | None = None


class CustomerUpdate(BaseModel):
    customer_reference: str | None = None
    customer_name: str | None = None
    address: str | None = None
    district: str | None = None
    pin_code: str | None = None
    date_of_birth: date | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class CustomerOut(CustomerCreate):
    id: str
    age: int | None = None
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DocumentOut(BaseModel):
    id: str
    document_type: str
    file_name: str
    mime_type: str
    file_size: int
    ocr_status: str
    extracted_data: dict[str, Any] | None = None
    uploaded_at: datetime

    model_config = {"from_attributes": True}


class OCRRequest(BaseModel):
    document_type: Literal[
        "aadhaar",
        "pan",
        "electricity_bill",
        "bank_passbook",
        "land_record",
        "unknown",
    ] | None = None


class FieldExtractionUpdate(BaseModel):
    approved_value: str | None = None
    reviewer_comment: str | None = None
    validation_status: str | None = None


class ScrutinyCreate(BaseModel):
    customer_id: str
    electricity_category: str | None = None
    consumer_number: str | None = None
    co_applicant_required: bool | None = None
    notes: list[str] | None = None
    form_values: dict[str, Any] | None = None


class ScrutinyUpdate(BaseModel):
    scrutiny_status: str | None = None
    electricity_category: str | None = None
    consumer_number: str | None = None
    co_applicant_required: bool | None = None
    notes: list[str] | None = None
    form_values: dict[str, Any] | None = None


class ScrutinyOut(BaseModel):
    id: str
    customer_id: str
    scrutiny_status: str
    electricity_category: str | None
    consumer_number: str | None
    co_applicant_required: bool
    notes: list[str] | None
    form_values: dict[str, Any] | None = None
    created_at: datetime
    updated_at: datetime
    field_extractions: list[dict[str, Any]] = []

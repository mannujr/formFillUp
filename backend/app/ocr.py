from __future__ import annotations

from typing import Any

from app.config import settings
from app.document_classifier import classify_document
from app.field_extractor import extract_fields
from app.ocr_engine import TesseractOCREngine


class TesseractOCRProvider:
    def __init__(self) -> None:
        self.engine = TesseractOCREngine()

    def extract(
        self,
        file_path: str,
        mime_type: str,
        document_type_override: str | None = None,
    ) -> dict[str, Any]:
        ocr_result = self.engine.extract(file_path, mime_type)
        pages = ocr_result["pages"]
        raw_text = "\n\n".join(page["text"] for page in pages if page["text"]).strip()
        classification = classify_document(
            raw_text,
            manual_override=document_type_override,
            land_record_state=settings.land_record_state,
            electricity_provider_names=[
                value.strip() for value in settings.electricity_provider_names.split(",") if value.strip()
            ],
        )
        document_type = classification["document_type"]
        fields, missing_fields = extract_fields(
            document_type,
            pages,
            classification["confidence"],
        )
        return {
            "engine": "Tesseract OCR with deterministic text rules",
            "document_type": document_type,
            "classification": classification,
            "fields": fields,
            "raw_text": raw_text,
            "pages": pages,
            "page_count": ocr_result["page_count"],
            "missing_fields": missing_fields,
            "uncertain_fields": [
                name for name, value in fields.items() if value.get("review_required")
            ],
        }


def get_ocr_provider() -> TesseractOCRProvider:
    return TesseractOCRProvider()

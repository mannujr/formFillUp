from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from app.document_classifier import normalize_ocr_text
from app.field_mapping import map_form_fields
from app.regex_patterns import (
    ACCOUNT_NUMBER,
    AADHAAR_NUMBER,
    AMOUNT,
    DATE,
    IFSC_CODE,
    PAN_NUMBER,
    PIN_CODE,
    YEAR,
    normalize_ifsc,
    normalize_pan,
    repair_numeric_ocr,
)


FIELD_LABELS = {
    "aadhaar": {
        "aadhaar_name": ["AADHAAR NAME", "NAME"],
        "aadhaar_number": [],
        "date_of_birth": ["DATE OF BIRTH", "DOB"],
        "year_of_birth": ["YEAR OF BIRTH", "YOB"],
        "address": ["ADDRESS"],
        "pin_code": ["PIN CODE", "PIN", "POSTAL CODE"],
    },
    "pan": {
        "pan_name": ["NAME", "APPLICANT NAME"],
        "pan_number": [],
        "father_name": ["FATHER'S NAME", "FATHER NAME"],
        "date_of_birth": ["DATE OF BIRTH", "DOB"],
    },
    "bank_passbook": {
        "account_holder_name": ["ACCOUNT HOLDER NAME", "ACCOUNT HOLDER", "CUSTOMER NAME", "NAME"],
        "bank_name": ["BANK NAME"],
        "ifsc_code": ["IFSC CODE", "IFSC"],
        "branch": ["BRANCH NAME", "BRANCH"],
        "account_number": ["ACCOUNT NUMBER", "ACCOUNT NO", "A/C NO", "AC NO"],
    },
    "electricity_bill": {
        "consumer_name": ["CONSUMER NAME", "NAME OF CONSUMER", "CUSTOMER NAME"],
        "consumer_number": ["CONSUMER NUMBER", "CONSUMER NO", "CONSUMER ID", "SERVICE CONNECTION NUMBER", "SERVICE NO"],
        "category": ["TARIFF CATEGORY", "ELECTRICITY CATEGORY", "CATEGORY"],
        "address": ["SERVICE ADDRESS", "CONSUMER ADDRESS", "ADDRESS"],
        "meter_number": ["METER NUMBER", "METER NO", "METER ID"],
        "bill_number": ["BILL NUMBER", "BILL NO", "BILL ID"],
        "billing_period": ["BILLING PERIOD", "BILL PERIOD", "BILLING MONTH"],
        "amount_due": ["AMOUNT DUE", "TOTAL DUE", "NET PAYABLE"],
        "mobile_number": ["MOBILE NUMBER", "MOBILE NO", "PHONE NUMBER"],
    },
    "land_record": {
        "owner_name": ["OWNER NAME", "NAME OF OWNER", "LAND HOLDER", "RAIYAT NAME"],
        "plot_number": ["PLOT NUMBER", "PLOT NO", "PLOT"],
        "survey_number": ["SURVEY NUMBER", "SURVEY NO", "KHESRA NUMBER", "KHESRA NO"],
        "khata_number": ["KHATA NUMBER", "KHATA NO", "KHATIAN NUMBER", "KHATIAN NO"],
        "land_record_number": ["RECORD NUMBER", "LAND RECORD NUMBER", "JAMABANDI NUMBER"],
        "village": ["VILLAGE", "MAUZA"],
        "district": ["DISTRICT"],
    },
}


REQUIRED_FIELDS = {
    "aadhaar": {"aadhaar_name", "aadhaar_number"},
    "pan": {"pan_name", "pan_number"},
    "bank_passbook": {"account_holder_name", "account_number", "ifsc_code"},
    "electricity_bill": {"consumer_name", "consumer_number"},
    "land_record": {"owner_name", "plot_number", "village"},
}


def _line_list(pages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    lines = []
    for page in pages:
        for line in page.get("lines", []):
            text = str(line.get("text", "")).strip()
            if text:
                lines.append({
                    **line,
                    "text": text,
                    "page_number": page.get("page_number"),
                    "source": page.get("source", "tesseract"),
                })
    return lines


def _label_candidates(
    lines: list[dict[str, Any]],
    labels: list[str],
    value_pattern: re.Pattern[str] | None = None,
) -> list[dict[str, Any]]:
    candidates = []
    alternatives = "|".join(re.escape(label) for label in sorted(labels, key=len, reverse=True))
    label_re = re.compile(rf"(?<![A-Z0-9])(?:{alternatives})(?![A-Z0-9])\s*(?:[:#=-]\s*)?(.*)$", re.IGNORECASE)
    for index, line in enumerate(lines):
        match = label_re.search(line["text"])
        if not match:
            continue
        value = match.group(1).strip(" \t:;#=-")
        source_line = line
        if value_pattern:
            value_match = value_pattern.search(value)
            if not value_match and index + 1 < len(lines):
                next_line = lines[index + 1]
                if next_line["page_number"] == line["page_number"]:
                    value_match = value_pattern.search(next_line["text"])
                    if value_match:
                        value = value_match.group(0)
                        source_line = next_line
            if value_match:
                value = value_match.group(0)
        elif not value and index + 1 < len(lines):
            next_line = lines[index + 1]
            if next_line["page_number"] == line["page_number"]:
                value = next_line["text"].strip()
                source_line = next_line
        if value:
            candidates.append({
                "raw_value": value,
                "value": value,
                "confidence": source_line.get("confidence"),
                "page_number": source_line.get("page_number"),
                "bbox": source_line.get("bbox"),
                "label_match": True,
                "position_match": True,
                "source": source_line.get("source"),
            })
    return candidates


def _pattern_candidates(
    pages: list[dict[str, Any]],
    pattern: re.Pattern[str],
    normalizer=None,
) -> list[dict[str, Any]]:
    candidates = []
    for page in pages:
        for match in pattern.finditer(str(page.get("text", ""))):
            raw_value = match.group(0).strip()
            value = normalizer(raw_value) if normalizer else raw_value
            containing_line = next(
                (line for line in page.get("lines", []) if raw_value in str(line.get("text", ""))),
                None,
            )
            candidates.append({
                "raw_value": raw_value,
                "value": value,
                "confidence": containing_line.get("confidence") if containing_line else page.get("confidence"),
                "page_number": page.get("page_number"),
                "bbox": containing_line.get("bbox") if containing_line else None,
                "label_match": False,
                "source": page.get("source", "tesseract"),
            })
    return candidates


def _date_candidates(lines: list[dict[str, Any]], labels: list[str]) -> list[dict[str, Any]]:
    candidates = _label_candidates(lines, labels, DATE)
    for candidate in candidates:
        raw_value = candidate["value"]
        normalized = raw_value.replace("/", "-")
        for date_format in ("%d-%m-%Y", "%Y-%m-%d", "%d-%m-%y"):
            try:
                candidate["value"] = datetime.strptime(normalized, date_format).date().isoformat()
                break
            except ValueError:
                continue
    return candidates


def _year_candidates(lines: list[dict[str, Any]], labels: list[str]) -> list[dict[str, Any]]:
    return _label_candidates(lines, labels, YEAR)


def _address_candidates(lines: list[dict[str, Any]], labels: list[str]) -> list[dict[str, Any]]:
    candidates = []
    alternatives = "|".join(re.escape(label) for label in sorted(labels, key=len, reverse=True))
    label_re = re.compile(rf"(?<![A-Z0-9])(?:{alternatives})(?![A-Z0-9])\s*(?:[:#=-]\s*)?(.*)$", re.IGNORECASE)
    stop_re = re.compile(r"\b(?:UIDAI|AADHAAR|VID|DOB|DATE OF BIRTH|MOBILE|PIN CODE)\b", re.IGNORECASE)
    for index, line in enumerate(lines):
        match = label_re.search(line["text"])
        if not match:
            continue
        parts = [match.group(1).strip(" \t:;#=-")] if match.group(1).strip(" \t:;#=-") else []
        source_line = line
        for next_line in lines[index + 1:index + 4]:
            if next_line["page_number"] != line["page_number"] or stop_re.search(next_line["text"]):
                break
            if re.search(r"\b(?:NAME|DOB|DATE OF BIRTH|GENDER|PIN)\b", next_line["text"], re.IGNORECASE):
                break
            parts.append(next_line["text"])
            source_line = next_line
        value = " ".join(parts).strip(" ,;")
        if value:
            candidates.append({
                "raw_value": value,
                "value": value,
                "confidence": source_line.get("confidence"),
                "page_number": source_line.get("page_number"),
                "bbox": source_line.get("bbox"),
                "label_match": True,
                "source": source_line.get("source"),
            })
    for candidate in candidates:
        candidate["value"] = re.sub(r"\s+", " ", candidate["value"]).strip(" ,;")
    return candidates


def _positional_name_candidates(
    document_type: str,
    lines: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    headers = {
        "AADHAAR",
        "AADHAR",
        "UIDAI",
        "GOVERNMENT OF INDIA",
        "UNIQUE IDENTIFICATION AUTHORITY OF INDIA",
        "INCOME TAX DEPARTMENT",
        "PERMANENT ACCOUNT NUMBER",
        "FATHER NAME",
        "FATHER'S NAME",
        "MALE",
        "FEMALE",
        "ADDRESS",
        "DOB",
        "DATE OF BIRTH",
    }
    candidates = []
    for line in lines:
        text = normalize_ocr_text(line["text"])
        words = text.split()
        if (
            not 2 <= len(words) <= 5
            or any(character.isdigit() for character in text)
            or text in headers
            or any(header in text for header in headers if len(header) > 5)
        ):
            continue
        if document_type == "aadhaar" and not any(
            word.isalpha() for word in words
        ):
            continue
        candidates.append({
            "raw_value": line["text"],
            "value": line["text"],
            "confidence": line.get("confidence"),
            "page_number": line.get("page_number"),
            "bbox": line.get("bbox"),
            "label_match": False,
            "source": line.get("source"),
        })
    return candidates[:1]


def _unique_candidates(candidates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    unique: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        normalized = normalize_ocr_text(str(candidate["value"]))
        if not normalized:
            continue
        current = unique.get(normalized)
        confidence = candidate.get("confidence")
        if current is None or (
            confidence is not None
            and (current.get("confidence") is None or confidence > current["confidence"])
        ):
            unique[normalized] = candidate
    return list(unique.values())


def _package_field(
    field_name: str,
    candidates: list[dict[str, Any]],
    document_type: str,
    classification_confidence: float,
    pattern_valid: bool | None = None,
) -> dict[str, Any] | None:
    candidates = _unique_candidates(candidates)
    if not candidates:
        return None
    chosen = candidates[0] if len(candidates) == 1 else None
    candidate_values = [candidate["value"] for candidate in candidates]
    chosen_value = chosen["value"] if chosen else None
    ocr_confidence = chosen.get("confidence") if chosen else None
    label_match = bool(chosen and chosen.get("label_match"))
    pattern_score = 1.0 if pattern_valid is True else 0.0 if pattern_valid is False else None
    components = [
        (float(ocr_confidence) / 100, 0.4) if ocr_confidence is not None else None,
        (1.0 if label_match else 0.65, 0.2),
        (pattern_score, 0.2) if pattern_score is not None else None,
        (classification_confidence, 0.15),
        (1.0 if chosen.get("position_match") else 0.0, 0.05)
        if chosen and "position_match" in chosen else None,
    ]
    available = [component for component in components if component is not None]
    confidence = sum(value * weight for value, weight in available) / sum(weight for _, weight in available)
    sensitive = field_name in {"aadhaar_number", "pan_number", "account_number", "ifsc_code"}
    return {
        "value": chosen_value,
        "raw_value": chosen.get("raw_value") if chosen else None,
        "candidates": candidate_values,
        "ocr_confidence": ocr_confidence,
        "classification_confidence": classification_confidence,
        "confidence": round(confidence, 3),
        "pattern_valid": pattern_valid,
        "label_match": label_match,
        "position_match": bool(chosen and chosen.get("position_match")),
        "source_page": chosen.get("page_number") if chosen else None,
        "bbox": chosen.get("bbox") if chosen else None,
        "source": chosen.get("source") if chosen else None,
        "form_fields": list(map_form_fields(document_type, field_name)),
        "review_required": len(candidates) > 1 or sensitive or confidence < 0.92,
    }


def _get_field_candidates(document_type: str, field_name: str, pages: list[dict[str, Any]], lines: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], bool | None]:
    labels = FIELD_LABELS[document_type].get(field_name, [])
    if field_name == "address":
        return _address_candidates(lines, labels), None
    if field_name in {"aadhaar_name", "pan_name"}:
        candidates = _label_candidates(lines, labels)
        return (candidates or _positional_name_candidates(document_type, lines)), None
    if field_name in {"account_holder_name", "consumer_name", "consumer_number", "owner_name", "bank_name", "branch", "category", "billing_period", "bill_number", "meter_number", "mobile_number", "village", "district", "father_name", "land_record_number", "plot_number", "survey_number", "khata_number"}:
        candidates = _label_candidates(lines, labels)
        return candidates, None
    if field_name == "date_of_birth":
        return _date_candidates(lines, labels), None
    if field_name == "year_of_birth":
        return _year_candidates(lines, labels), None
    if field_name == "aadhaar_number":
        pattern_candidates = _pattern_candidates(pages, AADHAAR_NUMBER, repair_numeric_ocr)
        valid = all(re.fullmatch(r"\d{12}", item["value"]) for item in pattern_candidates)
        return pattern_candidates, valid if pattern_candidates else None
    if field_name == "pan_number":
        candidates = _pattern_candidates(pages, PAN_NUMBER, normalize_pan)
        return candidates, bool(candidates and all(PAN_NUMBER.fullmatch(item["value"]) for item in candidates))
    if field_name == "ifsc_code":
        candidates = _pattern_candidates(pages, IFSC_CODE, normalize_ifsc)
        return candidates, bool(candidates and all(IFSC_CODE.fullmatch(item["value"]) for item in candidates))
    if field_name == "account_number":
        return _label_candidates(lines, labels, ACCOUNT_NUMBER), None
    if field_name == "pin_code":
        return _label_candidates(lines, labels, PIN_CODE), None
    if field_name == "amount_due":
        return _label_candidates(lines, labels, AMOUNT), None
    return [], None


def extract_fields(
    document_type: str,
    pages: list[dict[str, Any]],
    classification_confidence: float,
) -> tuple[dict[str, Any], list[str]]:
    if document_type not in FIELD_LABELS:
        return {}, []
    lines = _line_list(pages)
    fields = {}
    for field_name in FIELD_LABELS[document_type]:
        candidates, pattern_valid = _get_field_candidates(document_type, field_name, pages, lines)
        packaged = _package_field(
            field_name,
            candidates,
            document_type,
            classification_confidence,
            pattern_valid,
        )
        if packaged:
            fields[field_name] = packaged
    missing_fields = sorted(REQUIRED_FIELDS[document_type] - {
        name for name, value in fields.items() if value.get("value") is not None
    })
    return fields, missing_fields

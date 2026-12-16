import re


AADHAAR_NUMBER = re.compile(r"(?<![A-Z0-9])(?:[0-9OIL]{4}[\s-]?){2}[0-9OIL]{4}(?![A-Z0-9])", re.IGNORECASE)
PAN_NUMBER = re.compile(r"(?<![A-Z0-9])[A-Z]{5}[0-9]{4}[A-Z](?![A-Z0-9])", re.IGNORECASE)
IFSC_CODE = re.compile(r"(?<![A-Z0-9])[A-Z]{4}0[A-Z0-9]{6}(?![A-Z0-9])", re.IGNORECASE)
PIN_CODE = re.compile(r"(?<!\d)[1-9]\d{5}(?!\d)")
DATE = re.compile(r"(?<!\d)(?:\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2})(?!\d)")
YEAR = re.compile(r"(?<!\d)(?:19|20)\d{2}(?!\d)")
ACCOUNT_NUMBER = re.compile(r"(?<!\d)\d{8,18}(?!\d)")
AMOUNT = re.compile(r"(?<!\w)(?:₹|INR)?\s*[\d,]+(?:\.\d{1,2})?(?!\w)", re.IGNORECASE)


def repair_numeric_ocr(value: str) -> str:
    """Correct common letter substitutions only in a value already matched as an ID."""
    repaired = value.upper().translate(str.maketrans({"O": "0", "I": "1", "L": "1"}))
    return re.sub(r"\D", "", repaired)


def normalize_pan(value: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", value.upper())


def normalize_ifsc(value: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", value.upper())

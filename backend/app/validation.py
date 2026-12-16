import re
import unicodedata
from datetime import date


def normalize_name(value: str | None) -> str:
    if not value:
        return ""
    value = unicodedata.normalize("NFKC", value).upper()
    value = re.sub(r"[^A-Z0-9 ]", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def names_match(a: str | None, b: str | None) -> bool:
    if not a or not b:
        return False
    return normalize_name(a) == normalize_name(b)


def calculate_age(dob: date | None) -> int | None:
    if not dob:
        return None
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


class ValidationEngine:
    ACCEPTED_ELECTRICITY_CATEGORIES = {"LT-DOM", "LT-COM", "HT", "AGRICULTURE"}

    def validate(
        self,
        customer,
        aadhaar_name: str | None,
        fields: dict,
        electricity_category: str | None,
        consumer_number: str | None,
    ) -> tuple[list[str], bool]:
        notes: list[str] = []
        co_applicant_required = False

        comparisons = {
            "PAN": ["pan", "pan_name", "name"],
            "electricity bill": ["consumer_name", "electricity_name"],
            "bank passbook": ["account_holder_name", "bank_holder_name"],
            "land record": ["owner_name", "land_owner_name"],
        }
        aadhaar_reference = aadhaar_name
        for label, candidates in comparisons.items():
            for candidate in candidates:
                value = fields.get(candidate)
                if isinstance(value, dict):
                    value = value.get("value")
                if value:
                    if aadhaar_reference and not names_match(aadhaar_reference, str(value)):
                        notes.append(f"Name mismatch on {label}.")
                        notes.append("Possible ownership change — manual verification required.")
                    break

        if consumer_number is None or not str(consumer_number).strip():
            notes.append("Consumer number missing on submitted electricity bill.")

        if not electricity_category:
            notes.append("Electricity category missing.")
        elif electricity_category.upper() not in self.ACCEPTED_ELECTRICITY_CATEGORIES:
            notes.append("Electricity category requires verification.")

        age = calculate_age(customer.date_of_birth)
        if age is not None and age > 60:
            co_applicant_required = True
            notes.append("Customer age exceeds 60; co-applicant documents required.")

        if customer.latitude is not None and not (-90 <= customer.latitude <= 90):
            notes.append("Invalid latitude.")
        if customer.longitude is not None and not (-180 <= customer.longitude <= 180):
            notes.append("Invalid longitude.")

        unique = []
        for note in notes:
            if note not in unique:
                unique.append(note)
        return unique, co_applicant_required

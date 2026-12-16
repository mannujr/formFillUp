from __future__ import annotations


FORM_FIELD_MAPPING: dict[str, dict[str, tuple[str, ...]]] = {
    "aadhaar": {
        "aadhaar_name": ("aadhaar_name",),
        "aadhaar_number": ("aadhaar_number",),
        "date_of_birth": ("date_of_birth",),
        "year_of_birth": (),
        "address": ("address_at",),
        "pin_code": ("pin_code",),
    },
    "pan": {
        "pan_name": ("pan_name",),
        "pan_number": ("pan_number",),
        "date_of_birth": ("date_of_birth",),
        "father_name": (),
    },
    "bank_passbook": {
        "account_holder_name": ("passbook_name", "bank_account_holder"),
        "bank_name": ("bank_name",),
        "ifsc_code": ("ifsc_code",),
        "branch": ("bank_branch",),
        "account_number": ("bank_account_number",),
    },
    "electricity_bill": {
        "consumer_name": ("electricity_bill_name",),
        "consumer_number": ("consumer_number",),
        "category": ("electricity_category",),
        "address": ("address_at",),
        "meter_number": (),
        "bill_number": (),
        "billing_period": (),
        "amount_due": (),
        "mobile_number": ("electricity_mobile_number",),
    },
    "land_record": {
        "owner_name": ("land_owner_name",),
        "plot_number": ("plot_number",),
        "survey_number": ("plot_number",),
        "khata_number": ("khata_number",),
        "land_record_number": ("land_record_number",),
        "village": ("village",),
        "district": ("district",),
    },
}


def map_form_fields(document_type: str, extracted_field: str) -> tuple[str, ...]:
    return FORM_FIELD_MAPPING.get(document_type, {}).get(extracted_field, ())

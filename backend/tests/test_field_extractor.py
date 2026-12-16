from app.field_extractor import extract_fields


def make_page(text: str, confidence: float = 91.0) -> list[dict]:
    lines = []
    for index, value in enumerate(text.splitlines()):
        lines.append({
            "text": value,
            "confidence": confidence,
            "page_number": 1,
            "bbox": {"x": 10, "y": index * 30, "width": 300, "height": 20},
            "source": "tesseract",
        })
    return [{"page_number": 1, "source": "tesseract", "text": text, "confidence": confidence, "lines": lines}]


def test_extracts_aadhaar_fields_and_repairs_only_id_ocr_substitutions():
    pages = make_page(
        "AADHAAR\nNAME: SAMPLE APPLICANT\nDOB: 01/02/1980\n"
        "AADHAAR NUMBER: 12O4 5678 9012\nADDRESS: TEST VILLAGE"
    )

    fields, missing = extract_fields("aadhaar", pages, 0.9)

    assert fields["aadhaar_name"]["value"] == "SAMPLE APPLICANT"
    assert fields["aadhaar_number"]["value"] == "120456789012"
    assert fields["aadhaar_number"]["raw_value"] == "12O4 5678 9012"
    assert fields["date_of_birth"]["value"] == "1980-02-01"
    assert fields["address"]["value"] == "TEST VILLAGE"
    assert fields["aadhaar_number"]["review_required"] is True
    assert "aadhaar_name" not in missing


def test_multiple_identifiers_remain_candidates_for_review():
    pages = make_page("AADHAAR 1234 5678 9012\nAADHAAR 4321 8765 2109")

    fields, _ = extract_fields("aadhaar", pages, 0.9)

    assert fields["aadhaar_number"]["value"] is None
    assert len(fields["aadhaar_number"]["candidates"]) == 2
    assert fields["aadhaar_number"]["review_required"] is True


def test_extracts_and_validates_pan_number():
    pages = make_page("INCOME TAX DEPARTMENT\nPAN: AAAAA0000A\nNAME: SAMPLE TAXPAYER")

    fields, _ = extract_fields("pan", pages, 0.95)

    assert fields["pan_number"]["value"] == "AAAAA0000A"
    assert fields["pan_number"]["pattern_valid"] is True
    assert fields["pan_name"]["value"] == "SAMPLE TAXPAYER"


def test_extracts_bank_and_electricity_fields_with_form_mappings():
    bank_pages = make_page(
        "PASSBOOK\nACCOUNT HOLDER NAME: SAMPLE HOLDER\nACCOUNT NUMBER: 000000000000\n"
        "IFSC CODE: TEST0000000"
    )
    bill_pages = make_page(
        "ELECTRICITY BILL\nCONSUMER NAME: SAMPLE CUSTOMER\n"
        "CONSUMER NUMBER: SAMPLE-0001\nMETER NUMBER: MTR-0001"
    )

    bank_fields, _ = extract_fields("bank_passbook", bank_pages, 0.9)
    bill_fields, _ = extract_fields("electricity_bill", bill_pages, 0.9)

    assert bank_fields["ifsc_code"]["pattern_valid"] is True
    assert bank_fields["account_holder_name"]["form_fields"] == ["passbook_name", "bank_account_holder"]
    assert bank_fields["account_holder_name"]["position_match"] is True
    assert bill_fields["consumer_number"]["value"] == "SAMPLE-0001"
    assert bill_fields["consumer_number"]["form_fields"] == ["consumer_number"]


def test_invalid_pan_is_not_returned_as_a_candidate():
    pages = make_page("PAN: ABC1234XYZ")

    fields, _ = extract_fields("pan", pages, 0.9)

    assert "pan_number" not in fields

from pathlib import Path

from app.document_classifier import classify_document


FIXTURES = Path(__file__).parent / "fixtures"


def fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def test_classifies_aadhaar_using_multiple_signals():
    result = classify_document(fixture("aadhaar_ocr.txt"))

    assert result["document_type"] == "aadhaar"
    assert result["status"] == "classified"
    assert {"AADHAAR_KEYWORD", "UIDAI_KEYWORD", "AADHAAR_NUMBER_PATTERN"} <= set(result["matched_rules"])


def test_twelve_digits_alone_do_not_classify_as_aadhaar():
    result = classify_document("GOVERNMENT OF INDIA\nREFERENCE NUMBER 123456789012")

    assert result["document_type"] == "unknown"
    assert result["status"] == "unknown"


def test_pan_shape_alone_does_not_classify_as_pan():
    result = classify_document("REFERENCE CODE AAAAA1234A")

    assert result["document_type"] == "unknown"


def test_classifies_pan_from_tax_document_signals():
    result = classify_document(fixture("pan_ocr.txt"))

    assert result["document_type"] == "pan"
    assert result["status"] == "classified"


def test_ifsc_alone_does_not_classify_as_passbook():
    result = classify_document("IFSC CODE TEST0000000")

    assert result["document_type"] == "unknown"


def test_classifies_bank_passbook_from_multiple_banking_signals():
    result = classify_document(fixture("bank_passbook_ocr.txt"))

    assert result["document_type"] == "bank_passbook"
    assert result["status"] == "classified"


def test_classifies_electricity_bill_using_multiple_utility_signals():
    result = classify_document(fixture("electricity_bill_ocr.txt"))

    assert result["document_type"] == "electricity_bill"
    assert result["status"] == "classified"


def test_classifies_land_record_with_configured_state_terms():
    result = classify_document(
        fixture("land_record_ocr.txt"),
        land_record_state="jharkhand",
    )

    assert result["document_type"] == "land_record"
    assert result["status"] == "classified"


def test_similar_qualified_scores_are_ambiguous():
    text = """
    BANK PASSBOOK
    BANK
    ACCOUNT NUMBER 000000000000
    IFSC CODE TEST0000000
    ACCOUNT HOLDER SAMPLE
    ELECTRICITY BILL
    CONSUMER NUMBER SAMPLE-0001
    METER NUMBER MTR-0001
    BILLING PERIOD JANUARY
    ENERGY CHARGES
    AMOUNT DUE
    TARIFF CATEGORY LT-DOM
    """

    result = classify_document(text)

    assert result["document_type"] == "unknown"
    assert result["status"] == "ambiguous"
    assert {candidate["document_type"] for candidate in result["candidates"][:2]} == {
        "bank_passbook",
        "electricity_bill",
    }


def test_manual_document_type_override_is_explicit():
    result = classify_document("unrecognized text", manual_override="pan")

    assert result["document_type"] == "pan"
    assert result["status"] == "manual"
    assert result["manual_override"] is True

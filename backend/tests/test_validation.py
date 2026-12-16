from datetime import date
from app.validation import ValidationEngine, calculate_age, normalize_name, names_match
from app.schemas import ScrutinyCreate


class Customer:
    date_of_birth = date(1960, 1, 1)
    latitude = 17.385
    longitude = 78.486


def test_normalized_name_comparison():
    assert names_match("  Kumar,  RAVI ", "Kumar Ravi")
    assert normalize_name("Kumar, Ravi") == "KUMAR RAVI"


def test_validation_generates_missing_consumer_note():
    notes, co_applicant = ValidationEngine().validate(
        Customer(), "Ravi Kumar", {"consumer_name": {"value": "Different Name"}},
        None, None,
    )
    assert "Consumer number missing on submitted electricity bill." in notes
    assert co_applicant is True


def test_age_is_calculated():
    assert calculate_age(date.today().replace(year=date.today().year - 30)) >= 29


def test_scrutiny_create_keeps_form_values_and_co_applicant_status():
    payload = ScrutinyCreate(
        customer_id="customer-1",
        co_applicant_required=True,
        form_values={"associate_name": "Ranjit Patel", "age": "70"},
    )

    assert payload.co_applicant_required is True
    assert payload.form_values == {"associate_name": "Ranjit Patel", "age": "70"}

from datetime import date

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.main import update_customer
from app.models import Customer
from app.schemas import CustomerUpdate


def test_customer_update_parses_dob_and_updates_reference():
    engine = create_engine("sqlite:///:memory:")
    Customer.__table__.create(engine)
    with Session(engine) as db:
        customer = Customer(customer_reference="OLD-1", customer_name="Sample")
        db.add(customer)
        db.commit()
        db.refresh(customer)

        updated = update_customer(
            customer.id,
            CustomerUpdate(
                customer_reference="NEW-1",
                customer_name="Updated Name",
                date_of_birth="1985-01-02",
            ),
            db,
            user=None,
        )

        assert updated.customer_reference == "NEW-1"
        assert updated.customer_name == "Updated Name"
        assert updated.date_of_birth == date(1985, 1, 2)
        assert updated.age is not None
    engine.dispose()


def test_customer_update_rejects_duplicate_reference():
    engine = create_engine("sqlite:///:memory:")
    Customer.__table__.create(engine)
    with Session(engine) as db:
        db.add_all([
            Customer(customer_reference="REF-1", customer_name="First"),
            Customer(customer_reference="REF-2", customer_name="Second"),
        ])
        db.commit()
        second = db.query(Customer).filter_by(customer_reference="REF-2").one()

        with pytest.raises(HTTPException) as error:
            update_customer(
                second.id,
                CustomerUpdate(customer_reference="ref-1"),
                db,
                user=None,
            )

        assert error.value.status_code == 409
    engine.dispose()

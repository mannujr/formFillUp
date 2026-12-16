from datetime import datetime

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.main import delete_customer, get_customer_scrutiny, list_customer_documents, list_customers
from app.models import Customer, Document, Role, ScrutinyRecord, User


def test_customer_board_form_data_and_delete():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        customer = Customer(customer_reference="REF-1", customer_name="Sample")
        older_record = ScrutinyRecord(
            customer=customer,
            form_values={"associate_name": "Old Associate"},
            updated_at=datetime(2024, 1, 1),
        )
        latest_record = ScrutinyRecord(
            customer=customer,
            form_values={"associate_name": "Current Associate"},
            updated_at=datetime(2025, 1, 1),
        )
        document = Document(
            customer=customer,
            file_path="documents/sample.pdf",
            file_name="sample.pdf",
            mime_type="application/pdf",
            file_size=10,
            file_hash="sample-hash",
        )
        user = User(name="Admin", email="admin@example.com", password_hash="test", role=Role.admin)
        db.add_all([customer, older_record, latest_record, document, user])
        db.commit()
        db.refresh(customer)

        latest = get_customer_scrutiny(customer.id, db, user=None)
        documents = list_customer_documents(customer.id, db, user=None)
        customer_list = list_customers(db=db, user=user)

        assert latest["form_values"]["associate_name"] == "Current Associate"
        assert customer_list["items"][0]["associate_name"] == "Current Associate"
        assert len(documents) == 1
        assert documents[0].id == document.id

        delete_customer(customer.id, db, user=user)

        assert db.get(Customer, customer.id) is None
        assert db.query(ScrutinyRecord).filter_by(customer_id=customer.id).count() == 0
        assert db.query(Document).filter_by(customer_id=customer.id).count() == 0
    engine.dispose()

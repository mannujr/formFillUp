"""Persist complete scrutiny form values.

Revision ID: 0002_scrutiny_form_values
Revises: 0001_initial
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_scrutiny_form_values"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade():
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("scrutiny_records")}
    if "form_values" not in columns:
        op.add_column("scrutiny_records", sa.Column("form_values", sa.JSON(), nullable=True))


def downgrade():
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("scrutiny_records")}
    if "form_values" in columns:
        op.drop_column("scrutiny_records", "form_values")

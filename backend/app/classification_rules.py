from __future__ import annotations

from copy import deepcopy


DOCUMENT_RULES = {
    "aadhaar": {
        "threshold": 8,
        "minimum_signals": 2,
        "signals": [
            {"id": "AADHAAR_KEYWORD", "weight": 5, "keywords": ["AADHAAR", "AADHAR"]},
            {"id": "UIDAI_KEYWORD", "weight": 5, "keywords": ["UIDAI", "UNIQUE IDENTIFICATION AUTHORITY OF INDIA"]},
            {"id": "ENROLMENT_LABEL", "weight": 3, "keywords": ["ENROLMENT NO", "ENROLLMENT NO", "ENROLMENT NUMBER", "ENROLLMENT NUMBER"]},
            {"id": "AADHAAR_NUMBER_PATTERN", "weight": 3, "patterns": [r"(?<![A-Z0-9])(?:\d{4}[\s-]?){2}\d{4}(?![A-Z0-9])"]},
            {"id": "GOVERNMENT_OF_INDIA", "weight": 2, "keywords": ["GOVERNMENT OF INDIA"]},
            {"id": "AADHAAR_LABEL", "weight": 2, "keywords": ["YOUR AADHAAR NO", "AADHAAR NUMBER"]},
        ],
        "exclusions": [
            {"id": "OTHER_GOVERNMENT_ID", "keywords": ["DRIVING LICENCE", "DRIVING LICENSE", "VOTER ID", "ELECTION COMMISSION", "PASSPORT"], "hard": True},
            {"id": "NON_AADHAAR_CARD", "keywords": ["ELECTRICITY BILL", "BANK PASSBOOK", "INCOME TAX DEPARTMENT"], "penalty": 8},
        ],
    },
    "pan": {
        "threshold": 8,
        "minimum_signals": 2,
        "signals": [
            {"id": "INCOME_TAX_DEPARTMENT", "weight": 5, "keywords": ["INCOME TAX DEPARTMENT"]},
            {"id": "PERMANENT_ACCOUNT_NUMBER", "weight": 5, "keywords": ["PERMANENT ACCOUNT NUMBER"]},
            {"id": "PAN_LABEL", "weight": 3, "keywords": ["PAN", "PAN NO", "PAN NUMBER"]},
            {"id": "PAN_PATTERN", "weight": 4, "patterns": [r"(?<![A-Z0-9])[A-Z]{5}[0-9]{4}[A-Z](?![A-Z0-9])"]},
            {"id": "FATHER_NAME_LABEL", "weight": 1, "keywords": ["FATHER'S NAME", "FATHER NAME"]},
            {"id": "DATE_OF_BIRTH_LABEL", "weight": 1, "keywords": ["DATE OF BIRTH", "DOB"]},
            {"id": "GOVERNMENT_OF_INDIA", "weight": 1, "keywords": ["GOVERNMENT OF INDIA"]},
        ],
        "exclusions": [],
    },
    "bank_passbook": {
        "threshold": 8,
        "minimum_signals": 2,
        "signals": [
            {"id": "PASSBOOK_KEYWORD", "weight": 5, "keywords": ["PASSBOOK", "PASS BOOK"]},
            {"id": "BANKING_KEYWORD", "weight": 2, "keywords": ["BANK", "BANKING"]},
            {"id": "ACCOUNT_NUMBER_LABEL", "weight": 3, "keywords": ["ACCOUNT NUMBER", "A/C NO", "AC NO", "ACCOUNT NO"]},
            {"id": "IFSC_PATTERN", "weight": 4, "patterns": [r"(?<![A-Z0-9])[A-Z]{4}0[A-Z0-9]{6}(?![A-Z0-9])"]},
            {"id": "IFSC_LABEL", "weight": 2, "keywords": ["IFSC"]},
            {"id": "ACCOUNT_HOLDER_LABEL", "weight": 2, "keywords": ["ACCOUNT HOLDER", "CUSTOMER NAME"]},
            {"id": "SAVINGS_ACCOUNT", "weight": 3, "keywords": ["SAVINGS ACCOUNT", "SAVING ACCOUNT"]},
            {"id": "BRANCH_LABEL", "weight": 1, "keywords": ["BRANCH"]},
        ],
        "exclusions": [],
    },
    "electricity_bill": {
        "threshold": 8,
        "minimum_signals": 3,
        "signals": [
            {"id": "ELECTRICITY_KEYWORD", "weight": 3, "keywords": ["ELECTRICITY", "ELECTRICITY BILL", "POWER SUPPLY"]},
            {"id": "CONSUMER_NUMBER_LABEL", "weight": 4, "keywords": ["CONSUMER NUMBER", "CONSUMER NO", "CONSUMER ID"]},
            {"id": "SERVICE_CONNECTION", "weight": 4, "keywords": ["SERVICE CONNECTION", "SERVICE NO", "CONNECTION NUMBER"]},
            {"id": "METER_NUMBER_LABEL", "weight": 2, "keywords": ["METER NUMBER", "METER NO", "METER ID"]},
            {"id": "BILLING_PERIOD", "weight": 2, "keywords": ["BILLING PERIOD", "BILL PERIOD", "BILLING MONTH"]},
            {"id": "ENERGY_CHARGES", "weight": 2, "keywords": ["ENERGY CHARGES", "UNITS CONSUMED", "KWH"]},
            {"id": "AMOUNT_DUE", "weight": 2, "keywords": ["AMOUNT DUE", "TOTAL DUE", "PAYABLE BY"]},
            {"id": "ELECTRICITY_CATEGORY", "weight": 2, "keywords": ["TARIFF CATEGORY", "ELECTRICITY CATEGORY", "LT-DOM", "LT-COM"]},
        ],
        "exclusions": [],
    },
    "land_record": {
        "threshold": 7,
        "minimum_signals": 2,
        "signals": [
            {"id": "LAND_RECORD_KEYWORD", "weight": 3, "keywords": ["LAND RECORD", "RECORD OF RIGHTS", "ROR", "JAMABANDI"]},
            {"id": "KHATA_KEYWORD", "weight": 3, "keywords": ["KHATA", "KHATIAN", "KHATIYAN", "REGISTER II"]},
            {"id": "PLOT_SURVEY_NUMBER", "weight": 3, "keywords": ["PLOT NUMBER", "PLOT NO", "SURVEY NUMBER", "SURVEY NO"]},
            {"id": "OWNER_LABEL", "weight": 2, "keywords": ["OWNER", "LAND HOLDER", "RAIYAT"]},
            {"id": "MUTATION_KEYWORD", "weight": 2, "keywords": ["MUTATION", "JAMABANDI REGISTER"]},
        ],
        "exclusions": [],
    },
}


LAND_RECORD_FORMATS = {
    "default": {
        "keywords": [],
        "patterns": [],
    },
    "jharkhand": {
        "keywords": ["JHARKHAND", "KHATIYAN", "REGISTER II", "JAMABANDI REGISTER", "HALKA NUMBER"],
        "patterns": [],
    },
}


ELECTRICITY_PROVIDER_NAMES = [
    "JBVNL",
    "JSEB",
    "BESCOM",
    "MESCOM",
    "HESCOM",
    "APSPDCL",
    "APCPDCL",
    "TSSPDCL",
    "TSNPDCL",
    "MSEDCL",
    "UPPCL",
]


def get_document_rules(
    land_record_state: str = "",
    electricity_provider_names: list[str] | None = None,
) -> dict:
    rules = deepcopy(DOCUMENT_RULES)
    state_rules = LAND_RECORD_FORMATS.get(land_record_state.strip().lower(), LAND_RECORD_FORMATS["default"])
    land_rules = rules["land_record"]
    if state_rules["keywords"]:
        land_rules["signals"].append({
            "id": f"STATE_FORMAT_{land_record_state.strip().upper()}",
            "weight": 3,
            "keywords": state_rules["keywords"],
        })
    for index, pattern in enumerate(state_rules["patterns"], start=1):
        land_rules["signals"].append({
            "id": f"STATE_PATTERN_{index}",
            "weight": 3,
            "patterns": [pattern],
        })

    providers = [
        name.strip().upper()
        for name in [*ELECTRICITY_PROVIDER_NAMES, *(electricity_provider_names or [])]
        if name.strip()
    ]
    if providers:
        rules["electricity_bill"]["signals"].append({
            "id": "CONFIGURED_ELECTRICITY_PROVIDER",
            "weight": 4,
            "keywords": providers,
        })
    return rules

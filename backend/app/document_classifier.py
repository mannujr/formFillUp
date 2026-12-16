from __future__ import annotations

import re
import unicodedata
from typing import Any

from app.classification_rules import get_document_rules


SUPPORTED_DOCUMENT_TYPES = tuple(get_document_rules().keys())


def normalize_ocr_text(value: str) -> str:
    text = unicodedata.normalize("NFKC", value or "").upper()
    text = re.sub(r"[^\w\s/.-]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _keyword_matches(text: str, keyword: str) -> bool:
    normalized_keyword = normalize_ocr_text(keyword)
    if not normalized_keyword:
        return False
    pattern = re.escape(normalized_keyword).replace(r"\ ", r"\s+")
    return bool(re.search(rf"(?<![A-Z0-9]){pattern}(?![A-Z0-9])", text))


def _rule_matches(text: str, rule: dict[str, Any]) -> bool:
    if any(_keyword_matches(text, keyword) for keyword in rule.get("keywords", [])):
        return True
    return any(re.search(pattern, text, re.IGNORECASE) for pattern in rule.get("patterns", []))


def classify_document(
    text: str,
    manual_override: str | None = None,
    land_record_state: str = "",
    electricity_provider_names: list[str] | None = None,
) -> dict[str, Any]:
    rules = get_document_rules(land_record_state, electricity_provider_names)
    if manual_override:
        if manual_override not in rules and manual_override != "unknown":
            raise ValueError(f"Unsupported manual document type: {manual_override}")
        return {
            "document_type": manual_override,
            "status": "manual" if manual_override != "unknown" else "unknown",
            "confidence": 1.0 if manual_override != "unknown" else 0.0,
            "score": None,
            "threshold": rules.get(manual_override, {}).get("threshold"),
            "matched_rules": ["MANUAL_REVIEWER_SELECTION"] if manual_override != "unknown" else [],
            "candidates": [],
            "manual_override": True,
        }

    normalized_text = normalize_ocr_text(text)
    results: list[dict[str, Any]] = []
    for document_type, config in rules.items():
        matched_rules = [
            signal["id"] for signal in config["signals"] if _rule_matches(normalized_text, signal)
        ]
        score = sum(
            signal["weight"] for signal in config["signals"] if signal["id"] in matched_rules
        )
        exclusions = [item for item in config.get("exclusions", []) if _rule_matches(normalized_text, item)]
        score -= sum(item.get("penalty", 0) for item in exclusions)
        blocked = any(item.get("hard", False) for item in exclusions)
        qualified = (
            not blocked
            and score >= config["threshold"]
            and len(matched_rules) >= config["minimum_signals"]
        )
        confidence = min(0.99, score / max(config["threshold"] + 2, 1)) if score > 0 else 0.0
        results.append({
            "document_type": document_type,
            "score": max(score, 0),
            "threshold": config["threshold"],
            "confidence": round(confidence, 3),
            "matched_rules": matched_rules,
            "exclusions": [item["id"] for item in exclusions],
            "qualified": qualified,
        })

    results.sort(key=lambda result: (result["score"], result["confidence"]), reverse=True)
    qualified = [result for result in results if result["qualified"]]
    top = qualified[0] if qualified else None
    ambiguous = bool(
        len(qualified) > 1
        and top
        and top["score"] - qualified[1]["score"] <= 2
    )
    if not top:
        status = "unknown"
        document_type = "unknown"
        confidence = 0.0
    elif ambiguous:
        status = "ambiguous"
        document_type = "unknown"
        confidence = top["confidence"]
    else:
        status = "classified"
        document_type = top["document_type"]
        confidence = top["confidence"]

    return {
        "document_type": document_type,
        "status": status,
        "confidence": confidence,
        "score": top["score"] if top else 0,
        "threshold": top["threshold"] if top else None,
        "matched_rules": top["matched_rules"] if top else [],
        "candidates": [
            {
                "document_type": result["document_type"],
                "score": result["score"],
                "threshold": result["threshold"],
                "confidence": result["confidence"],
                "matched_rules": result["matched_rules"],
            }
            for result in results[:3]
        ],
        "manual_override": False,
    }

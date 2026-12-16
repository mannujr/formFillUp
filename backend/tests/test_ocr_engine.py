from pathlib import Path

import cv2
import fitz
import numpy as np
import pytest

from app.ocr_engine import TesseractOCREngine, _configure_tesseract
from app.ocr import TesseractOCRProvider


def _require_tesseract() -> None:
    try:
        _configure_tesseract()
    except RuntimeError as error:
        pytest.skip(str(error))


def _document_image() -> np.ndarray:
    image = np.full((900, 1800, 3), 255, dtype=np.uint8)
    lines = (
        "GOVERNMENT OF INDIA",
        "AADHAAR",
        "NAME: SAMPLE APPLICANT",
        "DOB: 01/01/1980",
        "AADHAAR NUMBER: 0000 0000 0000",
        "ADDRESS: SYNTHETIC VILLAGE",
    )
    for index, line in enumerate(lines):
        cv2.putText(
            image,
            line,
            (80, 120 + index * 120),
            cv2.FONT_HERSHEY_SIMPLEX,
            1.8,
            (0, 0, 0),
            4,
            cv2.LINE_AA,
        )
    return image


def test_real_tesseract_recognizes_blurry_and_rotated_images(tmp_path: Path):
    _require_tesseract()
    image = _document_image()
    blurry = cv2.GaussianBlur(image, (5, 5), 1.2)
    cases = (
        ("clear.png", image, 0),
        ("blurry.png", blurry, 0),
        ("sideways.png", cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE), 270),
        ("upside_down.png", cv2.rotate(image, cv2.ROTATE_180), 180),
    )
    engine = TesseractOCREngine()

    for filename, candidate, expected_rotation in cases:
        path = tmp_path / filename
        assert cv2.imwrite(str(path), candidate)
        page = engine.extract(str(path), "image/png")["pages"][0]

        assert "AADHAAR" in page["text"].upper()
        assert page["confidence"] > 70
        assert page["orientation_degrees"] == expected_rotation

    result = TesseractOCRProvider().extract(str(tmp_path / "clear.png"), "image/png")

    assert result["document_type"] == "aadhaar"
    assert result["fields"]["aadhaar_name"]["value"] == "SAMPLE APPLICANT"
    assert result["fields"]["aadhaar_number"]["value"] == "000000000000"


def test_real_tesseract_processes_multipage_embedded_and_scanned_pdf(tmp_path: Path):
    _require_tesseract()
    image = _document_image()
    success, encoded_image = cv2.imencode(".png", image)
    assert success

    document = fitz.open()
    text_page = document.new_page()
    text_page.insert_text((72, 72), "ELECTRICITY BILL CONSUMER NUMBER SAMPLE12345")
    scanned_page = document.new_page(width=600, height=300)
    scanned_page.insert_image(scanned_page.rect, stream=encoded_image.tobytes())
    path = tmp_path / "multipage.pdf"
    document.save(path)
    document.close()

    result = TesseractOCREngine().extract(str(path), "application/pdf")

    assert result["page_count"] == 2
    assert result["pages"][0]["source"] == "pdf_text"
    assert "CONSUMER NUMBER" in result["pages"][0]["text"].upper()
    assert result["pages"][1]["source"] == "tesseract"
    assert "AADHAAR" in result["pages"][1]["text"].upper()


def test_oversized_scanned_pdf_page_is_rejected_before_rendering(tmp_path: Path):
    _require_tesseract()
    document = fitz.open()
    document.new_page(width=3000, height=3000)
    path = tmp_path / "oversized.pdf"
    document.save(path)
    document.close()

    with pytest.raises(ValueError, match="too large to safely OCR"):
        TesseractOCREngine().extract(str(path), "application/pdf")

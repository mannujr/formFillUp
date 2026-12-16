from __future__ import annotations

import os
from collections import defaultdict
from pathlib import Path
from statistics import mean
from typing import Any

import fitz
import cv2
import pytesseract
from pytesseract import Output
from pytesseract.pytesseract import TesseractNotFoundError

from app.config import settings
from app.image_preprocessing import decode_image, preprocess_image


def _configure_tesseract() -> None:
    if settings.tesseract_cmd:
        pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd
    elif os.name == "nt":
        default_paths = (
            Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
            Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
        )
        executable = next((path for path in default_paths if path.is_file()), None)
        if executable:
            pytesseract.pytesseract.tesseract_cmd = str(executable)
    try:
        pytesseract.get_tesseract_version()
    except TesseractNotFoundError as error:
        raise RuntimeError(
            "Tesseract is not installed or not on PATH. Install Tesseract OCR, then restart the backend."
        ) from error


def _recognize_image(image, page_number: int, source: str = "tesseract") -> dict[str, Any]:
    def recognize(candidate_image, detect_orientation: bool = True):
        processed, info = preprocess_image(candidate_image, detect_orientation)
        try:
            result = pytesseract.image_to_data(
                processed,
                lang=settings.tesseract_languages,
                config="--oem 1 --psm 6",
                output_type=Output.DICT,
            )
        except pytesseract.TesseractError as error:
            raise RuntimeError(f"Tesseract OCR failed on page {page_number}: {error}") from error
        confidences = []
        for raw_confidence, raw_word in zip(result["conf"], result["text"]):
            try:
                confidence = float(raw_confidence)
            except (TypeError, ValueError):
                continue
            if str(raw_word).strip() and confidence >= 0:
                confidences.append(confidence)
        return result, info, mean(confidences) if confidences else 0.0

    data, image_info, initial_confidence = recognize(image)
    if image_info["orientation_confidence"] < 5 and initial_confidence < 65:
        rotations = (
            (90, cv2.ROTATE_90_CLOCKWISE),
            (180, cv2.ROTATE_180),
            (270, cv2.ROTATE_90_COUNTERCLOCKWISE),
        )
        best_confidence = initial_confidence
        for degrees, rotation_code in rotations:
            candidate = cv2.rotate(image, rotation_code)
            candidate_data, candidate_info, candidate_confidence = recognize(candidate, False)
            if candidate_confidence > best_confidence:
                best_confidence = candidate_confidence
                data = candidate_data
                image_info = {**candidate_info, "orientation_degrees": degrees}

    groups: dict[tuple[int, int, int], dict[str, Any]] = defaultdict(
        lambda: {"words": [], "confidences": [], "boxes": []}
    )
    for index, raw_word in enumerate(data["text"]):
        word = str(raw_word).strip()
        try:
            confidence = float(data["conf"][index])
        except (TypeError, ValueError):
            confidence = -1
        if not word or confidence < 0:
            continue
        key = (int(data["block_num"][index]), int(data["par_num"][index]), int(data["line_num"][index]))
        group = groups[key]
        group["words"].append(word)
        group["confidences"].append(confidence)
        group["boxes"].append((
            int(data["left"][index]),
            int(data["top"][index]),
            int(data["width"][index]),
            int(data["height"][index]),
        ))

    lines = []
    for group in groups.values():
        x_values = [box[0] for box in group["boxes"]]
        y_values = [box[1] for box in group["boxes"]]
        right_values = [box[0] + box[2] for box in group["boxes"]]
        bottom_values = [box[1] + box[3] for box in group["boxes"]]
        lines.append({
            "text": " ".join(group["words"]),
            "confidence": round(mean(group["confidences"]), 2),
            "bbox": {
                "x": min(x_values),
                "y": min(y_values),
                "width": max(right_values) - min(x_values),
                "height": max(bottom_values) - min(y_values),
            },
        })
    lines.sort(key=lambda line: (line["bbox"]["y"], line["bbox"]["x"]))
    page_text = "\n".join(line["text"] for line in lines)
    confidences = [line["confidence"] for line in lines]
    return {
        "page_number": page_number,
        "source": source,
        "text": page_text,
        "confidence": round(mean(confidences), 2) if confidences else None,
        "lines": lines,
        **image_info,
    }


def _embedded_pdf_page(page, page_number: int) -> dict[str, Any]:
    words = page.get_text("words")
    grouped: dict[tuple[int, int], list[tuple]] = defaultdict(list)
    for word in words:
        if len(word) >= 8 and str(word[4]).strip():
            grouped[(int(word[5]), int(word[6]))].append(word)

    lines = []
    for line_words in grouped.values():
        line_words.sort(key=lambda word: (word[0], word[1]))
        lines.append({
            "text": " ".join(str(word[4]) for word in line_words),
            "confidence": None,
            "bbox": {
                "x": round(min(word[0] for word in line_words), 2),
                "y": round(min(word[1] for word in line_words), 2),
                "width": round(max(word[2] for word in line_words) - min(word[0] for word in line_words), 2),
                "height": round(max(word[3] for word in line_words) - min(word[1] for word in line_words), 2),
            },
        })
    lines.sort(key=lambda line: (line["bbox"]["y"], line["bbox"]["x"]))
    text = "\n".join(line["text"] for line in lines) or page.get_text("text").strip()
    return {
        "page_number": page_number,
        "source": "pdf_text",
        "text": text,
        "confidence": None,
        "lines": lines or [{"text": line, "confidence": None, "bbox": None} for line in text.splitlines() if line.strip()],
        "orientation_degrees": 0,
        "deskew_degrees": 0.0,
    }


class TesseractOCREngine:
    def extract(self, file_path: str, mime_type: str) -> dict[str, Any]:
        _configure_tesseract()
        extension = Path(file_path).suffix.lower()
        if mime_type == "application/pdf" or extension == ".pdf":
            return self._extract_pdf(file_path)
        return self._extract_image(file_path)

    def _extract_image(self, file_path: str) -> dict[str, Any]:
        image = decode_image(Path(file_path).read_bytes())
        page = _recognize_image(image, 1)
        return {"engine": "tesseract", "pages": [page], "page_count": 1}

    def _extract_pdf(self, file_path: str) -> dict[str, Any]:
        pages = []
        with fitz.open(file_path) as document:
            if document.page_count > settings.ocr_max_pdf_pages:
                raise ValueError(
                    f"PDF contains {document.page_count} pages; the configured limit is {settings.ocr_max_pdf_pages}."
                )
            for page_index, page in enumerate(document, start=1):
                embedded = _embedded_pdf_page(page, page_index)
                readable_text = len("".join(embedded["text"].split())) >= settings.ocr_pdf_text_min_chars
                if readable_text:
                    pages.append(embedded)
                    continue
                scale = 3
                if page.rect.width * page.rect.height * scale * scale > 40_000_000:
                    raise ValueError(f"PDF page {page_index} is too large to safely OCR.")
                pixmap = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
                image = decode_image(pixmap.tobytes("png"))
                pages.append(_recognize_image(image, page_index))
        return {"engine": "tesseract", "pages": pages, "page_count": len(pages)}

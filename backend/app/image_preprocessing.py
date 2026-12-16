from __future__ import annotations

import cv2
import numpy as np
import pytesseract
from pytesseract import Output
from pytesseract.pytesseract import TesseractError


def decode_image(content: bytes) -> np.ndarray:
    image = cv2.imdecode(np.frombuffer(content, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("The uploaded image could not be decoded.")
    return image


def _rotate(image: np.ndarray, degrees: int) -> np.ndarray:
    normalized = degrees % 360
    if normalized == 90:
        return cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE)
    if normalized == 180:
        return cv2.rotate(image, cv2.ROTATE_180)
    if normalized == 270:
        return cv2.rotate(image, cv2.ROTATE_90_COUNTERCLOCKWISE)
    return image


def _orientation(image: np.ndarray) -> tuple[np.ndarray, int, float]:
    try:
        result = pytesseract.image_to_osd(image, output_type=Output.DICT)
    except TesseractError:
        return image, 0, 0.0
    try:
        orientation_confidence = float(result.get("orientation_conf", 0) or 0)
    except (TypeError, ValueError):
        orientation_confidence = 0.0
    if orientation_confidence < 5:
        return image, 0, orientation_confidence
    degrees = int(result.get("rotate", 0) or 0) % 360
    return _rotate(image, degrees), degrees, orientation_confidence


def _deskew(binary: np.ndarray) -> tuple[np.ndarray, float]:
    foreground = cv2.findNonZero(cv2.bitwise_not(binary))
    if foreground is None or len(foreground) < 20:
        return binary, 0.0
    angle = cv2.minAreaRect(foreground)[-1]
    angle = -(90 + angle) if angle < -45 else -angle
    if abs(angle) < 0.5 or abs(angle) > 15:
        return binary, 0.0

    height, width = binary.shape[:2]
    matrix = cv2.getRotationMatrix2D((width / 2, height / 2), angle, 1.0)
    corrected = cv2.warpAffine(
        binary,
        matrix,
        (width, height),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=255,
    )
    return corrected, float(angle)


def preprocess_image(
    image: np.ndarray,
    detect_orientation: bool = True,
) -> tuple[np.ndarray, dict[str, float | int]]:
    if detect_orientation:
        image, orientation_degrees, orientation_confidence = _orientation(image)
    else:
        orientation_degrees = 0
        orientation_confidence = 0.0
    height, width = image.shape[:2]
    if width and width < 1600:
        scale = min(2.5, 1600 / width)
        image = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    gray = cv2.GaussianBlur(gray, (3, 3), 0)
    binary = cv2.adaptiveThreshold(
        gray,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        31,
        11,
    )
    binary, skew_degrees = _deskew(binary)
    return binary, {
        "orientation_degrees": orientation_degrees,
        "orientation_confidence": orientation_confidence,
        "deskew_degrees": round(skew_degrees, 2),
    }

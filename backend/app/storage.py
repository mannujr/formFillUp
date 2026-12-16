import hashlib
from pathlib import Path

from app.config import settings


class LocalStorage:
    def __init__(self, root: str | None = None):
        self.root = Path(root or settings.storage_root)
        self.root.mkdir(parents=True, exist_ok=True)

    def save(self, customer_id: str, filename: str, content: bytes) -> tuple[str, str]:
        digest = hashlib.sha256(content).hexdigest()
        directory = self.root / customer_id
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"{digest}_{filename}"
        path.write_bytes(content)
        return str(path), digest

    def read(self, path: str) -> bytes:
        file = Path(path)
        if not file.exists():
            raise FileNotFoundError(path)
        return file.read_bytes()


storage = LocalStorage()

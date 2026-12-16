from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://solar:solar@localhost:5432/solar_scrutiny"
    secret_key: str = "change-me-in-production"
    access_token_expire_minutes: int = 480
    storage_root: str = "./storage"
    cors_origins: str = "http://localhost:3000"
    max_upload_bytes: int = 20 * 1024 * 1024
    tesseract_cmd: str = ""
    tesseract_languages: str = "eng"
    ocr_max_pdf_pages: int = 30
    ocr_pdf_text_min_chars: int = 24
    land_record_state: str = ""
    electricity_provider_names: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()

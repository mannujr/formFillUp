# Solar Document Scrutiny

Solar consumer document review application built with Next.js, FastAPI, PostgreSQL/SQLite, SQLAlchemy, and deterministic Tesseract OCR.

## Safety and data mode

- OCR runs locally through Tesseract; document classification and field extraction use explicit Python rules. No AI or hosted OCR service is used.
- OCR output is unverified evidence, not identity verification or authenticated government data. Review every field before applying it.
- Uploaded documents, OCR text, and extracted fields are stored by the local backend and database. Protect the Windows account and storage directory; do not use a shared machine profile for real identity documents.
- Form edits are automatically kept as a browser-local draft until the record is saved or the draft is discarded. Customer records and dashboard totals use the backend database; restarting the app does not clear them. Associates are stored in the browser profile. Browser-local data is specific to that browser/profile, and removing browser site data will erase it.

## Project structure

```text
frontend/       Next.js JavaScript dashboard
backend/app/    FastAPI application and modular OCR/classification services
backend/alembic Database migrations
backend/tests   Unit tests
storage/        Private local uploads
```

## Windows 11 setup

Install prerequisites: Node.js 20+, Python 3.12+, and Tesseract OCR. PostgreSQL/Docker is optional; the local backend can use SQLite.

Install Tesseract OCR on Windows 11:

```powershell
winget install --exact --id UB-Mannheim.TesseractOCR --accept-source-agreements --accept-package-agreements
tesseract --version
```

If `tesseract` is not recognized after installation, add `C:\Program Files\Tesseract-OCR` to your Windows `PATH`, open a new PowerShell window, and verify again. Alternatively set `TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe` in `backend\.env`. The OCR backend also checks the standard Windows installation paths.

### Option A: Docker Compose

```powershell
cd "C:\Users\Acer\Desktop\5sEnergy filup"
copy backend\.env.example backend\.env
docker compose up --build
```

Open `http://localhost:3000`. Demo login:

- Reviewer: `reviewer@example.com` / `reviewer123`
- Admin: `admin@example.com` / `admin123`

The API is available at `http://localhost:8000`, with Swagger at `http://localhost:8000/docs`.

### Frontend-only offline preview

You can run the interface without Docker or the backend:

```powershell
cd "C:\Users\Acer\Desktop\5sEnergy filup\frontend"
npm install
npm exec -- puppeteer browsers install chrome
npm run dev
```

Open `http://localhost:3000`, switch to **Offline mode**, then select **Open offline preview**. The mode is saved in this browser. Offline customers, form drafts, scrutiny records, and workflow status are stored in browser local storage. Uploaded files are kept in the browser's IndexedDB so they can be previewed alongside the form; no backend or Docker is used. OCR and server synchronization require Online mode and the backend.

Offline data stays in that browser profile and is not automatically backed up or synced to another device. Do not use a shared browser profile for sensitive documents. The scrutiny workspace includes the 5S Energy applicant, electricity, bank, land record, location, co-applicant, quotation, notes, and uploaded signature fields, plus verification chips based on the scrutiny rules. Automatic checks flag document-name mismatches (including completely different names), missing or unsupported electricity categories, absent or invalid GPS coordinates, and missing or incomplete consumer mobile numbers. Automatic and manual review flags are included in saved records, clipboard JSON, and the printable form/PDF. The document pane and form pane scroll independently; the document preview is 90vh and identifies the selected file. Saved offline records show their full form values on the scrutiny board. Use **Preview / Download PDF** to generate an A4 portrait PDF with Puppeteer; text remains selectable and searchable, while signature images are embedded. The Customers screen supports viewing and editing customer details; the Associates screen supports viewing, editing, and updating saved contacts. Associate mobile numbers remain in their own form field and are not shown in the name-selection list. Form values and selected flags can be copied as JSON from the scrutiny workspace for manual use in another portal.

In Offline mode, files remain in IndexedDB and can be previewed, but the Python OCR backend is not called. To OCR without Docker or external services, run the backend locally with SQLite and Tesseract as described below, then switch to Online mode in the app; the browser talks to the local API and OCR remains on your computer.

The optional IFSC lookup sends only the IFSC code to Razorpay's public IFSC directory. The optional PIN lookup sends only the six-digit PIN to India's public postal directory. For coordinate-based lookup, generate a **Village Reverse Geocoding** access token from the [Bhuvan API portal](https://bhuvan-app1.nrsc.gov.in/api/) and set `BHUVAN_VRG_API_URL` in `frontend/.env.local` using the endpoint template in `.env.local.example`, replacing `YOUR_BHUVAN_TOKEN` with your token. Restart Next.js after changing it. The token is used only by the server-side route and expires daily; only entered GPS coordinates are sent to Bhuvan. Bhuvan documents this reverse-geocoding dataset for Andhra Pradesh and Karnataka and returns village-level information; PO, Gram Panchayat, Block, and PIN may not be provided and should be verified or entered manually. These lookups require internet access, including while using Offline mode.

When upgrading an existing backend database, apply the schema update with `alembic upgrade head` from the backend folder so online scrutiny records can store the complete form values.

### Option B: local services

Start PostgreSQL:

```powershell
docker compose up -d postgres
```

Backend without Docker (SQLite):

```powershell
cd "C:\Users\Acer\Desktop\5sEnergy filup\backend"
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
copy .env.example .env
```

In `backend\.env`, set:

```text
DATABASE_URL=sqlite:///./solar_scrutiny.db
```

Then install dependencies and start the API:

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

OCR configuration is optional when Tesseract is on PATH. If needed, add to `backend\.env`:

```text
TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
TESSERACT_LANGUAGES=eng
OCR_MAX_PDF_PAGES=30
```

Frontend in another PowerShell window:

```powershell
cd "C:\Users\Acer\Desktop\5sEnergy filup\frontend"
npm install
copy .env.local.example .env.local
npm run dev
```

Open `http://localhost:3000`.

## Tests

```powershell
cd backend
pytest -q
```

Classifier and extractor fixtures use synthetic document text. OCR integration tests generate synthetic image/PDF files and invoke the installed Tesseract binary; they do not mock OCR or return fixed OCR data.

Frontend compile:

```powershell
cd frontend
npm run build
```

## Security operations

- Uploaded files are stored outside public web paths.
- JWT authentication is required for application APIs.
- Admin-only actions include record deletion and audit log access.
- Configure `SECRET_KEY` to a cryptographically random value.
- Enable HTTPS and cloud secret storage before production use.
- Implement organization malware scanning and envelope encryption at the storage provider for production.

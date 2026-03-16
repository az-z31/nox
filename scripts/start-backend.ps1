$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..\backend")

if (-Not (Test-Path ".venv\Scripts\python.exe")) {
    python -m venv .venv
}

if (-Not (Test-Path ".env")) {
    Copy-Item .env.example .env -Force
}

.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

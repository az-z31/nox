$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..\backend")

function Get-PythonCommand {
    if (Test-Path ".venv\Scripts\python.exe") {
        return ".\.venv\Scripts\python.exe"
    }

    if (Get-Command python -ErrorAction SilentlyContinue) {
        return "python"
    }

    if (Get-Command py -ErrorAction SilentlyContinue) {
        return "py"
    }

    throw "Python is not available. Install Python or add it to PATH."
}

if (-Not (Test-Path ".venv\Scripts\python.exe")) {
    $pythonForVenv = Get-PythonCommand
    & $pythonForVenv -m venv .venv
}

if (-Not (Test-Path ".env")) {
    Copy-Item .env.example .env -Force
}

$python = Get-PythonCommand
& $python -m pip install -r requirements.txt
& $python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

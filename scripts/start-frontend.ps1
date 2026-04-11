$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "..\frontend")

$backendVenvPython = Join-Path $PSScriptRoot "..\backend\.venv\Scripts\python.exe"

if (Test-Path $backendVenvPython) {
	& $backendVenvPython -m http.server 8080
} elseif (Get-Command python -ErrorAction SilentlyContinue) {
	python -m http.server 8080
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
	py -m http.server 8080
} else {
	throw "Python is not available. Create backend/.venv first or install Python."
}

$ErrorActionPreference = "Stop"

$base = "http://localhost:8000/api/v1"

Write-Host "Checking backend health..."
Invoke-RestMethod "http://localhost:8000/health" | Out-Null

$email = "smoke.$([int](Get-Date -UFormat %s))@example.com"
$authBody = @{ email = $email; password = "Password123" } | ConvertTo-Json
$reg = Invoke-RestMethod -Method Post -Uri "$base/auth/register" -ContentType "application/json" -Body $authBody
$token = $reg.access_token
$headers = @{ Authorization = "Bearer $token" }

$homeData = Invoke-RestMethod -Method Get -Uri "$base/books/home"
$search = Invoke-RestMethod -Method Get -Uri "$base/search?q=psychology"
$first = $search.results[0].book_key

$detail = Invoke-RestMethod -Method Get -Uri ("$base/books/" + $first) -Headers $headers

$progressBody = @{ book_key = $first; progress_percent = 45; chapter_ref = "ch-2"; locator = "p=45" } | ConvertTo-Json
$save = Invoke-RestMethod -Method Post -Uri "$base/reader/progress" -Headers $headers -ContentType "application/json" -Body $progressBody
$read = Invoke-RestMethod -Method Get -Uri ("$base/reader/progress/" + $first) -Headers $headers

$result = [pscustomobject]@{
    health = "ok"
    homeRails = @($homeData.PSObject.Properties.Name).Count
    searchResults = $search.total
    selectedBook = $first
    sourceCount = $detail.sources.Count
    savedProgress = $save.progress_percent
    fetchedProgress = $read.progress_percent
}

$result | Format-List

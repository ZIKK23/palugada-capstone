<#
Memasang job Cloud Scheduler yang memanggil GET /api/maintenance/expire-orders
tiap jam (menit ke-0, WIB). Job yang sudah ada diperbarui, bukan dibuat ganda.

Tanpa -Apply hanya menampilkan rencana. Jalankan setelah aplikasi prod dirilis:
endpoint harus sudah menjawab 401 untuk permintaan tanpa token.

Butuh: gcloud yang sudah login ke project tujuan, billing (Blaze) aktif.
CRON_SECRET harus sama dengan nilai di Doppler prod. Skrip membacanya dari
env CRON_SECRET atau menanyakannya, dan tidak pernah mencetaknya.

Contoh:
  .\scripts\setup-expire-scheduler.ps1
  .\scripts\setup-expire-scheduler.ps1 -Apply
#>
param(
  [string]$Project = 'ecommerce-banjarsari',
  [string]$Origin = 'https://palugada.banjarsarigarut.id',
  [string]$Location = 'asia-southeast2',
  [string]$Schedule = '0 * * * *',
  [string]$JobName = 'expire-orders',
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
$uri = $Origin.TrimEnd('/') + '/api/maintenance/expire-orders'

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  throw 'gcloud belum terpasang. Pasang Google Cloud CLI lalu jalankan gcloud auth login.'
}

# Endpoint harus sudah dirilis: tanpa token wajib 401.
try {
  Invoke-WebRequest -Uri $uri -Method Get -UseBasicParsing -TimeoutSec 20 | Out-Null
  throw "Endpoint $uri menerima permintaan tanpa token. Periksa rilis sebelum memasang job."
} catch [System.Net.WebException] {
  $code = [int]$_.Exception.Response.StatusCode
  if ($code -ne 401) { throw "Endpoint $uri menjawab $code, bukan 401. Aplikasi belum dirilis di alamat ini?" }
}

$exists = $false
& gcloud scheduler jobs describe $JobName --project=$Project --location=$Location --format='value(name)' 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { $exists = $true }

Write-Host "Project : $Project"
Write-Host "Lokasi  : $Location"
Write-Host "Job     : $JobName ($(if ($exists) { 'diperbarui' } else { 'dibuat baru' }))"
Write-Host "Jadwal  : $Schedule (Asia/Jakarta)"
Write-Host "URL     : $uri"

if (-not $Apply) {
  Write-Host "`nRencana saja. Tambahkan -Apply untuk memasang."
  exit 0
}

$secret = $env:CRON_SECRET
if (-not $secret) {
  $secure = Read-Host 'CRON_SECRET (sama dengan Doppler prod)' -AsSecureString
  $secret = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}
if (-not $secret) { throw 'CRON_SECRET kosong.' }

$common = @(
  "--project=$Project", "--location=$Location", "--schedule=$Schedule",
  '--time-zone=Asia/Jakarta', "--uri=$uri", '--http-method=GET', '--attempt-deadline=60s'
)
if ($exists) {
  & gcloud scheduler jobs update http $JobName @common "--update-headers=Authorization=Bearer $secret"
} else {
  & gcloud scheduler jobs create http $JobName @common "--headers=Authorization=Bearer $secret"
}
if ($LASTEXITCODE -ne 0) { throw 'gcloud gagal memasang job.' }

# Jalankan sekali untuk membuktikan token cocok; hasilnya terlihat di log job.
& gcloud scheduler jobs run $JobName --project=$Project --location=$Location
Write-Host "`nJob terpasang. Cek status panggilan terakhir:"
Write-Host "  gcloud scheduler jobs describe $JobName --project=$Project --location=$Location --format='value(status,lastAttemptTime)'"

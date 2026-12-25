Set-Location "C:\Users\jacqu\kart-connect"

$log = "C:\Users\jacqu\kart-connect\scripts\update-kart-tracks.log"
"$(Get-Date) — Starting kart track update" | Out-File $log -Append

node scripts/update-kart-tracks.mjs 2>&1 | Tee-Object -FilePath $log -Append
if ($LASTEXITCODE -ne 0) {
    "$(Get-Date) — Overpass fetch failed, aborting." | Out-File $log -Append
    exit 1
}

npm run build 2>&1 | Tee-Object -FilePath $log -Append
if ($LASTEXITCODE -ne 0) {
    "$(Get-Date) — Build failed, aborting." | Out-File $log -Append
    exit 1
}

netlify deploy --prod --dir=dist 2>&1 | Tee-Object -FilePath $log -Append
"$(Get-Date) — Done." | Out-File $log -Append

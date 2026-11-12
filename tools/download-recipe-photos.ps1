$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$catalog = Get-Content -LiteralPath (Join-Path $root '.toolchain/recipe-catalog.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$selection = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'recipe-selection.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$cache = Join-Path $root '.toolchain/recipe-downloads'
New-Item -ItemType Directory -Path $cache -Force | Out-Null
$count = 0
foreach ($photo in $catalog.photos.PSObject.Properties) {
    $prepared = Join-Path $root ('app/src/main/assets/' + $photo.Value)
    $target = Join-Path $cache ((Split-Path -Leaf $photo.Value) + '.source')
    if ((Test-Path -LiteralPath $prepared) -or (Test-Path -LiteralPath $target)) { continue }
    $encoded = ($photo.Name.Split('/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
    $url = 'https://raw.githubusercontent.com/Anduin2017/HowToCook/' + $selection.commit + '/' + $encoded
    for ($attempt = 0; $attempt -lt 3; $attempt++) {
        try {
            Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile ($target + '.part') -TimeoutSec 25
            Move-Item -LiteralPath ($target + '.part') -Destination $target -Force
            break
        } catch {
            if ($attempt -eq 2) { throw }
        }
    }
    $count++
    if ($count % 10 -eq 0) { Write-Host "Downloaded $count cookbook photos." }
}
Write-Host 'Cookbook photo downloads ready.'

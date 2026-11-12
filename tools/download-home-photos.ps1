$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$plan = Get-Content -LiteralPath (Join-Path $root '.toolchain/home-photo-plan.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$metaPath = Join-Path $root '.toolchain/home-photo-metadata.json'
$metadata = @{}
if (Test-Path -LiteralPath $metaPath) {
    $cached = Get-Content -LiteralPath $metaPath -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($entry in $cached.PSObject.Properties) { $metadata[$entry.Name] = $entry.Value }
}
foreach ($photo in $plan) {
    if ($photo.commons -and -not $metadata.ContainsKey($photo.key)) {
        $url = 'https://commons.wikimedia.org/w/api.php?action=query&titles=' + [Uri]::EscapeDataString($photo.commons) + '&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=960&format=json'
        $reply = Invoke-RestMethod -Uri $url -TimeoutSec 25 -Headers @{'User-Agent'='MiaoheibaiRecipeBuilder/1.10 (https://github.com/ytcjjp/miaoheibai)'}
        $info = @($reply.query.pages.PSObject.Properties.Value)[0].imageinfo[0]
        if (-not $info -or $info.extmetadata.LicenseShortName.value -notmatch 'CC BY|CC0|Public domain') { throw ('No reusable photo metadata: '+$photo.commons) }
        $metadata[$photo.key] = $info
        $metadata | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $metaPath -Encoding UTF8
    }
    if (Test-Path -LiteralPath $photo.target) { continue }
    $source = $photo.url
    if ($photo.commons) { $source = $metadata[$photo.key].url }
    for ($attempt = 0; $attempt -lt 3; $attempt++) {
        try {
            Invoke-WebRequest -UseBasicParsing -Uri $source -OutFile ($photo.target + '.part') -TimeoutSec 35 -Headers @{'User-Agent'='MiaoheibaiRecipeBuilder/1.10 (https://github.com/ytcjjp/miaoheibai)'}
            Move-Item -LiteralPath ($photo.target + '.part') -Destination $photo.target -Force
            break
        } catch { if ($attempt -eq 2) { throw } }
    }
    Write-Host ('Prepared source photo: '+$photo.key)
}

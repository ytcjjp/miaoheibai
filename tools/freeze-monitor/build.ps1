param([string]$OutputName = '画面卡顿监控器')

$ErrorActionPreference = 'Stop'
if ($OutputName -notmatch '^[\p{L}\p{N}._-]+$') { throw 'Invalid EXE output name.' }
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$venv = Join-Path $root '.toolchain\freeze-monitor-venv'
$python = Join-Path $venv 'Scripts\python.exe'
$work = Join-Path $root '.toolchain\freeze-monitor-build'

if (-not (Test-Path -LiteralPath $python)) {
    & py -3.13 -m venv $venv
    if ($LASTEXITCODE -ne 0) { throw 'Python virtual environment creation failed.' }
}
& $python -m pip install --disable-pip-version-check -r (Join-Path $PSScriptRoot 'requirements-build.txt')
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }

$env:PYTHONDONTWRITEBYTECODE = '1'
& $python -m unittest discover -s (Join-Path $root 'tests') -p 'test_freeze_monitor*.py' -v
if ($LASTEXITCODE -ne 0) { throw 'Monitor tests failed.' }

& $python -m PyInstaller --noconfirm --clean --onefile --windowed `
    --name $OutputName --distpath $root --workpath $work --specpath $work `
    (Join-Path $PSScriptRoot 'app.py')
if ($LASTEXITCODE -ne 0) { throw 'EXE build failed.' }
Write-Host "EXE: $(Join-Path $root "$OutputName.exe")"

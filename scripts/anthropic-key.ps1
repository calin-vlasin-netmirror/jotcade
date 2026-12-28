$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    if (-not $env:JOTCADE_PROFILE) { $env:JOTCADE_PROFILE = 'jotcade' }
    $key = Read-Host 'Anthropic API key for Jotcade staging (input is hidden)' -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
    try {
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) | node scripts/anthropic-key.mjs
        if ($LASTEXITCODE -ne 0) { throw 'The key was not installed.' }
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $key.Dispose()
    }
} finally {
    Pop-Location
}

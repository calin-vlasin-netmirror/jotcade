# Connects a Stripe sandbox for coins to staging. The key is never shown or saved on this computer.
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    if (-not $env:JOTCADE_PROFILE) { $env:JOTCADE_PROFILE = 'jotcade' }
    $key = Read-Host 'Secret key of the coins sandbox (sk_test_ only)' -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
    try {
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) | node --experimental-strip-types scripts/stripe-coins.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Stopped. The message above says why.' }
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $key.Dispose()
    }
} finally {
    Pop-Location
}

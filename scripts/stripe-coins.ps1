# Connects a Stripe sandbox for coins to staging. The key is never shown or saved on this computer.
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    if (-not $env:JOTCADE_PROFILE) { $env:JOTCADE_PROFILE = 'jotcade' }
    $key = Read-Host 'Secret key of the coins sandbox (sk_test_ only)' -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
    try {
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) | node --experimental-strip-types scripts/stripe-coins.mjs
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $key.Dispose()
    }
} catch {
    Write-Host ('Stopped: ' + $_.Exception.Message)
} finally {
    Pop-Location
    # A window opened only for this script would close before the message is read.
    [void](Read-Host 'Press Enter to close')
}

param([switch]$TestRenewal)
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $key = Read-Host 'Jotcade Staging sandbox secret (sk_test_ only)' -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
    try {
        $entry = if ($TestRenewal) { 'scripts/stripe-checkout-qa.mjs' } else { 'scripts/stripe-staging.mjs' }
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) | node --experimental-strip-types $entry
        if ($LASTEXITCODE -ne 0) { throw 'Check the sandbox result before retrying.' }
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $key.Dispose()
    }
} finally {
    Pop-Location
}

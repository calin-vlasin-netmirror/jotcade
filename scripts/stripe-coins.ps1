# Connects a Stripe sandbox for coins to staging. The key is never shown or saved on this computer.
# -Account acct_... refuses the key of any other sandbox.
param([ValidatePattern('^(acct_[A-Za-z0-9]+)?$')][string]$Account = '')
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    if (-not $env:JOTCADE_PROFILE) { $env:JOTCADE_PROFILE = 'jotcade' }
    $env:JOTCADE_COINS_ACCOUNT = $Account
    for ($try = 1; $try -le 5; $try++) {
        $key = Read-Host 'Secret key of the coins sandbox (sk_test_ only)' -AsSecureString
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
        try {
            [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) | node --no-warnings --experimental-strip-types scripts/stripe-coins.mjs
        } finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
            $key.Dispose()
        }
        # 2 means that this was the wrong key, so the next one can be pasted here.
        if ($LASTEXITCODE -ne 2) { break }
        Write-Host ''
    }
} catch {
    Write-Host ('Stopped: ' + $_.Exception.Message)
} finally {
    Pop-Location
    # A window opened only for this script would close before the message is read.
    [void](Read-Host 'Press Enter to close')
}

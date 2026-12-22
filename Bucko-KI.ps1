# Optional local session. The key stays in this process and its server child.
$ErrorActionPreference = 'Stop'
$existing = $env:OPENAI_API_KEY
try {
    if (-not $existing) {
        $secure = Read-Host 'OpenAI API-Key (nur fuer diese Sitzung)' -AsSecureString
        $env:OPENAI_API_KEY = [System.Net.NetworkCredential]::new('', $secure).Password
        $secure.Dispose()
    }
    if (-not $env:OPENAI_API_KEY) { throw 'Kein API-Key eingegeben.' }
    node (Join-Path $PSScriptRoot 'assistant-server.mjs')
} finally {
    $env:OPENAI_API_KEY = $existing
}

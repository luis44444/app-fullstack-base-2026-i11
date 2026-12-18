param([Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9_-]{1,32}$')][string]$Serial)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    @{accion='revocar';serial=$Serial} | ConvertTo-Json -Compress | docker compose exec -T node-backend node src/admin-iot.js
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo deshabilitar la identidad.' }
    # La autenticación de EMQX ocurre al conectar. Cierra también la sesión existente.
    $respuesta = docker compose exec -T mqtt-broker emqx ctl clients kick $Serial
    if ($LASTEXITCODE -ne 0 -and ($respuesta -join ' ') -notmatch 'not.found') { throw 'Registro deshabilitado; reintenta la expulsión de la sesión en EMQX.' }
    Write-Host "Equipo deshabilitado: $Serial"
} finally { Pop-Location }

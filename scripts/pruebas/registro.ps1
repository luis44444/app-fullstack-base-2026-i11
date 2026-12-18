$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '../..')
try {
    $c=@('compose','--env-file','.env.example','-p','prueba-registro','-f','docker-compose.yml','-f','scripts/pruebas/compose.yml')
    & docker @c --profile simulador up -d --build mysql-server node-backend mqtt-broker simulador
    if ($LASTEXITCODE) {throw 'No arrancó Compose de pruebas.'}
    $listo=$false
    for ($i=0;$i -lt 45;$i++) {
        & docker @c exec -T node-backend node -e "fetch('http://localhost:3000/iot').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
        if (!$LASTEXITCODE) {$listo=$true;break}
        Start-Sleep -Seconds 2
    }
    if (!$listo) {throw 'El catálogo de prueba no está disponible.'}
    $js=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot 'registro.js')
    $js | docker @c exec -T node-backend node -
    if ($LASTEXITCODE) {throw 'Fallaron las pruebas del registro.'}
    docker @c restart mysql-server node-backend
    if ($LASTEXITCODE) {throw 'Falló el reinicio.'}
    $js | docker @c exec -T -e PRUEBA_REINICIO=1 node-backend node -
    if ($LASTEXITCODE) {throw 'Falló la persistencia.'}
} finally {
    & docker @c --profile simulador stop
    Pop-Location
}

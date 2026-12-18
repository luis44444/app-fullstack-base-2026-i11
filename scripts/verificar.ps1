param([string]$Base = 'http://localhost:8000')
$ErrorActionPreference = 'Stop'
# Esta prueba modifica solamente el PWM del simulador y restaura su valor inicial.
function Leer-Simulador {
    $listado = Invoke-RestMethod "$Base/iot"
    return $listado | Where-Object device -eq 'sim-led'
}
function Probar-Pwm([int]$Valor) {
    $envio = Invoke-RestMethod "$Base/iot/sim-led/pwm" -Method Post -ContentType 'application/json' -Body (@{pwm=$Valor} | ConvertTo-Json)
    for ($n = 0; $n -lt 24; $n++) {
        $equipo = Leer-Simulador
        if ($equipo.acknowledged -eq $envio.seq -and $equipo.orden -eq 'confirmada' -and
            $equipo.desired -eq $Valor -and $equipo.reported -eq $Valor) {
            Write-Host "Orden $($envio.seq) confirmada: $Valor %"
            return
        }
        Start-Sleep -Milliseconds 500
    }
    throw "Sin acuse para $Valor %."
}
$portal = Invoke-WebRequest -UseBasicParsing "$Base/"
if ($portal.Content -notmatch 'id="panelLed"') { throw 'Falta el panel LED en el tablero.' }
$null = Invoke-RestMethod "$Base/devices/"
$equipo = Leer-Simulador
if (!$equipo.online) { throw 'Inicia con -Simulador y espera hasta que aparezca conectado.' }
$inicial = [int]$equipo.reported
foreach ($valor in 65,33,67,100,0) { Probar-Pwm $valor }
if ($inicial -ne 0) { Probar-Pwm $inicial }

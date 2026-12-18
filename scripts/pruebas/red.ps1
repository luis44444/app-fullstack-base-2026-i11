# Pruebas locales. No leen redes, perfiles reales, Docker ni puertos COM.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../red-esp32.ps1')
function Comprobar($Resultado, $Caso) {
    if (!$Resultado) { throw "Fallo: $Caso" }
    Write-Host "[OK] $Caso"
}
function Read-Host($Prompt, [switch]$AsSecureString) {
    if (!$script:respuestas.Count) { throw "Pregunta inesperada: $Prompt" }
    $valor = $script:respuestas.Dequeue()
    if ($AsSecureString) { return ConvertTo-SecureString $valor -AsPlainText -Force }
    return $valor
}
$respuestas = New-Object System.Collections.Queue
$id = '01234567-abcd-1234-5678-abcdef012345'
$wifi = @{id=$id;ipv4=@('192.168.1.45')}
$lineas = @(' GUID : 99999999-0000-0000-0000-000000000000',' SSID : Otra',
            " GUID : {$id}",' AP BSSID : 00:00:00:00:00:00',' SSID : Red de casa')
$red = Seleccionar-RedEsp32 $wifi $lineas
Comprobar ($red.ssid -ceq 'Red de casa' -and $red.broker -eq '192.168.1.45') 'SSID e IP corresponden al mismo GUID'
$parcial = Seleccionar-RedEsp32 $wifi @()
Comprobar (!$parcial.ssid -and $parcial.broker -eq $red.broker) 'Sin permiso para leer SSID'
$varias = Seleccionar-RedEsp32 @($wifi,$wifi) $lineas
Comprobar (!$varias.ssid -and !$varias.broker) 'Dos adaptadores activos no se eligen al azar'
$dosIps = Seleccionar-RedEsp32 @{id=$id;ipv4=@('10.1.1.2','10.1.2.2')} $lineas
Comprobar (!$dosIps.broker -and $dosIps.ssid -eq $red.ssid) 'Dos IP requieren elegir manualmente'

$respuestas.Enqueue('')
$respuestas.Enqueue('clave-de-prueba')
$perfil = Elegir-RedEsp32 $red $null
Validar-RedEsp32 $perfil
Comprobar ($perfil.gpio -eq 2 -and $perfil.port -eq 1883 -and !$respuestas.Count) 'Alta con valores sugeridos'
$reuso = Elegir-RedEsp32 $red $perfil
Comprobar ([object]::ReferenceEquals($perfil,$reuso)) 'Segunda placa sin preguntas de red'
$red.broker = '192.168.1.46'
$respuestas.Enqueue('d')
$nueva = Elegir-RedEsp32 $red $perfil
Comprobar ($nueva.broker -eq $red.broker -and $perfil.broker -ne $nueva.broker -and
    $nueva.pass -eq $perfil.pass) 'IP nueva conserva la clave sin cambiar el perfil anterior'
$red.ssid = 'Red de CASA'
$respuestas.Enqueue('D')
$respuestas.Enqueue('otra-clave-de-prueba')
$cambio = Elegir-RedEsp32 $red $perfil
Comprobar ($cambio.ssid -ceq $red.ssid -and $cambio.pass -ne $perfil.pass -and !$respuestas.Count) 'SSID distinto pide clave nueva'
$respuestas.Enqueue('G')
$conservar = Elegir-RedEsp32 $parcial $perfil
Comprobar ($conservar -eq $perfil) 'Conservar perfil ante detección incompleta'
$respuestas.Enqueue('C')
$cancelado = $false
try { $null = Elegir-RedEsp32 $red $perfil } catch { $cancelado = $_.Exception.Message -like 'Cancelado*' }
Comprobar $cancelado 'Cancelar sin grabar'
foreach ($dato in 'Laboratorio','clave-de-prueba','pc.local','1884','18') { $respuestas.Enqueue($dato) }
$manual = Elegir-RedEsp32 $red $perfil -Manual
Validar-RedEsp32 $manual
Comprobar ($manual.broker -eq 'pc.local' -and $manual.gpio -eq 18 -and $manual.port -eq 1884) 'Configuración manual'
foreach ($direccion in 'localhost','127.0.0.1','999.999.0.1','169.254.1.1','') {
    $manual.broker = $direccion
    $rechazo = $false
    try { Validar-RedEsp32 $manual } catch { $rechazo = $_.Exception.Message -like 'Indica*' }
    Comprobar $rechazo "Rechazar dirección no válida [$direccion]"
}

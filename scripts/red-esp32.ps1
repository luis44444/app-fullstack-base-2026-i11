# Windows PowerShell 5.1. No se consultan las claves almacenadas por Windows.
function Seleccionar-RedEsp32($Adaptadores, $LineasWlan) {
    # El GUID relaciona la salida de netsh con la IPv4 de la misma interfaz.
    # Evita mezclar la red de una tarjeta con la dirección de otra.
    $red = @{ssid=''; broker=''}
    $activos = @($Adaptadores | Where-Object { $_.ipv4.Count -gt 0 })
    if ($activos.Count -ne 1) { return $red }
    $wifi = $activos[0]
    if ($wifi.ipv4.Count -eq 1) { $red.broker = $wifi.ipv4[0] }
    $id = ''
    foreach ($linea in $LineasWlan) {
        if ($linea -match '^\s*GUID\s*:\s*\{?([0-9a-f-]{36})\}?\s*$') {
            $id = $Matches[1]
        } elseif ($id -eq $wifi.id -and $linea -match '^\s*SSID\s*:\s?(.*)$') {
            $red.ssid = $Matches[1]
            break
        }
    }
    return $red
}

function Obtener-RedEsp32 {
    $wlan = @()
    try {
        $salida = & netsh.exe wlan show interfaces 2>$null
        if ($LASTEXITCODE -eq 0) { $wlan = $salida }
    } catch { } # Windows puede restringir el acceso al SSID.
    try {
        $adaptadores = foreach ($adaptador in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
            if ($adaptador.OperationalStatus -ne 'Up' -or $adaptador.NetworkInterfaceType -ne 'Wireless80211') { continue }
            $ips = foreach ($item in $adaptador.GetIPProperties().UnicastAddresses) {
                if ($item.Address.AddressFamily -eq 'InterNetwork' -and
                    $item.Address.IPAddressToString -notmatch '^(169\.254\.|127\.|0\.)') {
                    $item.Address.IPAddressToString
                }
            }
            @{id=$adaptador.Id.Trim('{}'); ipv4=@($ips)}
        }
        return Seleccionar-RedEsp32 $adaptadores $wlan
    } catch {
        Write-Warning 'No se pudo consultar el adaptador Wi-Fi. Usa los datos manuales.'
        return @{ssid=''; broker=''}
    }
}

function Mostrar-RedEsp32($Red) {
    $nombre = if ($Red.ssid) { $Red.ssid } else { 'sin detectar' }
    $ip = if ($Red.broker) { $Red.broker } else { 'sin determinar' }
    Write-Host "Wi-Fi del PC: $nombre | IPv4 del PC para MQTT: $ip"
    Write-Host 'Comprueba que la red admita 2,4 GHz y permita la comunicación entre equipos.'
}

function Comparar-RedEsp32($Detectada, $Guardada) {
    Write-Host "Perfil guardado: $($Guardada.ssid) | MQTT $($Guardada.broker):$($Guardada.port) | GPIO $($Guardada.gpio)"
    if (!$Detectada.ssid -or !$Detectada.broker) {
        Write-Warning 'Detección incompleta. Comprueba la red y el servidor MQTT manualmente.'
    } elseif ($Guardada.ssid -cne $Detectada.ssid) {
        Write-Warning 'El nombre del Wi-Fi cambió. Comprueba la red antes de programar.'
    } elseif ($Guardada.broker -ne $Detectada.broker) {
        Write-Warning 'El servidor MQTT guardado difiere de la IPv4 Wi-Fi. Si usas un nombre o una IP personalizada, verifica que siga siendo válido.'
    } else {
        Write-Host 'El Wi-Fi y la IPv4 coinciden con el perfil guardado.'
        return $true
    }
    return $false
}

function Leer-DatoRed($Pregunta, $Predeterminado) {
    if ("$Predeterminado" -ne '') { $Pregunta += " [$Predeterminado]" }
    $respuesta = Read-Host $Pregunta
    if ($respuesta -eq '') { return $Predeterminado }
    return $respuesta
}

function Elegir-RedEsp32($Detectada, $Guardada, [switch]$Manual) {
    Mostrar-RedEsp32 $Detectada
    $completa = $Detectada.ssid -and $Detectada.broker
    $mismoSsid = $Guardada -and $Guardada.ssid -ceq $Detectada.ssid
    $puerto = 1883
    $gpio = 2
    if ($Guardada) {
        $puerto = $Guardada.port
        $gpio = $Guardada.gpio
        $coincide = Comparar-RedEsp32 $Detectada $Guardada
        if (!$Manual -and $coincide) { return $Guardada }
    }
    if (!$Manual -and ($completa -or $Guardada)) {
        $opciones = @('M','C')
        $pregunta = 'M = manual, C = cancelar'
        if ($Guardada) {
            $opciones += 'G'
            $pregunta += ', G = conservar perfil guardado'
        }
        if ($completa) {
            $opciones += 'D'
            $pregunta += ", D = usar red detectada (MQTT $puerto, GPIO $gpio)"
            if (!$Guardada) { $pregunta += ' [Enter = D]' }
        }
        do {
            $opcion = (Read-Host $pregunta).Trim()
            if (!$opcion -and !$Guardada) { $opcion = 'D' }
        } until ($opcion -in $opciones)
        if ($opcion -eq 'C') { throw 'Cancelado antes de registrar o grabar la placa.' }
        if ($opcion -eq 'G') { return $Guardada }
        if ($opcion -eq 'D') {
            $clave = if ($mismoSsid) { $Guardada.pass } else { Read-Host 'Clave Wi-Fi (Enter para red abierta)' -AsSecureString }
            return @{ssid=$Detectada.ssid; broker=$Detectada.broker; pass=$clave; port=$puerto; gpio=$gpio}
        }
    }
    Write-Host 'Configuración manual. Enter acepta el valor entre corchetes.'
    $ssid = Leer-DatoRed 'SSID Wi-Fi de 2,4 GHz' $Detectada.ssid
    $clave = Read-Host 'Clave Wi-Fi (Enter para red abierta)' -AsSecureString
    $broker = Leer-DatoRed 'IPv4 LAN o nombre del PC accesible desde la placa' $Detectada.broker
    $puerto = Leer-DatoRed 'Puerto MQTT' $puerto
    $gpio = Leer-DatoRed 'GPIO PWM' $gpio
    return @{ssid=$ssid; pass=$clave; broker=("$broker").Trim(); port=$puerto; gpio=$gpio}
}

function Validar-RedEsp32($Red) {
    if (!$Red.ssid -or $Red.ssid -match '[\x00-\x1F\x7F]' -or
        [Text.Encoding]::UTF8.GetByteCount($Red.ssid) -gt 32) { throw 'Revisa el SSID (entre 1 y 32 bytes).' }
    if ($Red.pass -isnot [Security.SecureString] -or
        [Text.Encoding]::UTF8.GetByteCount([Net.NetworkCredential]::new('', $Red.pass).Password) -gt 63) {
        throw 'Revisa la clave Wi-Fi (hasta 63 bytes).'
    }
    if (!$Red.broker -or $Red.broker -notmatch '^[A-Za-z0-9.-]+$' -or
        $Red.broker -match '^(localhost$|mqtt-broker$|127\.|0\.|169\.254\.)' -or
        [Uri]::CheckHostName($Red.broker) -notin @('Dns','IPv4') -or
        ($Red.broker -match '^[0-9.]+$' -and [Uri]::CheckHostName($Red.broker) -ne 'IPv4')) {
        throw 'Indica una dirección LAN o un nombre del PC accesible desde el ESP32.'
    }
    if ($Red.port -notmatch '^\d{1,5}$' -or [int]$Red.port -notin (1..65535)) { throw 'Puerto MQTT inválido.' }
    if ($Red.gpio -notmatch '^\d{1,2}$' -or [int]$Red.gpio -notin @(0,1,2,3,4,5,12,13,14,15,16,17,18,19,21,22,23,25,26,27,32,33)) {
        throw 'GPIO de salida inválido para el ESP32 clásico.'
    }
    $Red.port = [int]$Red.port
    $Red.gpio = [int]$Red.gpio
}

param([string]$Port, [string]$SerialExistente, [switch]$ConfigurarRed, [switch]$VerRed)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts/red-esp32.ps1')
$redFile = Join-Path $PSScriptRoot '.iot-local/red.xml'
if ($VerRed) {
    $detectada = Obtener-RedEsp32
    Mostrar-RedEsp32 $detectada
    if (Test-Path -LiteralPath $redFile) {
        try {
            $null = Comparar-RedEsp32 $detectada (Import-Clixml -LiteralPath $redFile)
        } catch { Write-Warning 'No se pudo leer el perfil de red del usuario de Windows.' }
    } else { Write-Host 'Todavía no hay un perfil de red guardado para el aprovisionamiento.' }
    Write-Host 'Solo lectura. Esta consulta no verifica la conexión del ESP32.'
    return
}
. (Join-Path $PSScriptRoot 'scripts/usb.ps1')
Push-Location $PSScriptRoot
$lock = $null
function Admin($datos, [switch]$PermitirError) {
    $json = $datos | ConvertTo-Json -Compress
    $salida = $json | docker compose exec -T node-backend node src/admin-iot.js
    $codigo = $LASTEXITCODE
    $r = $null
    try { $r = ($salida | Select-Object -Last 1) | ConvertFrom-Json } catch { }
    if ($PermitirError -and $r -and $r.error) { return $r }
    if ($codigo -ne 0 -or !$r -or $r.error) {
        $motivo = if ($r -and $r.error) { $r.error } else { 'el backend no respondió. Comprueba que la plataforma esté iniciada.' }
        throw "No se pudo completar el registro: $motivo"
    }
    return $r
}
function Comprobar-Plataforma {
    # Comprueba Docker y la plataforma antes de tocar la placa, con mensajes que indiquen qué hacer.
    $ErrorActionPreference = 'Continue'
    if (!(Get-Command docker -ErrorAction SilentlyContinue)) { throw 'No se encontró Docker. Instala Docker Desktop, ábrelo y repite el comando.' }
    $null = docker info 2>&1
    if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop no está abierto. Ábrelo, espera a que indique que está en ejecución y repite el comando.' }
    $servicios = @(docker compose ps --status running --services 2>&1 | ForEach-Object { "$_".Trim() })
    if ($LASTEXITCODE -ne 0 -or $servicios -notcontains 'node-backend' -or $servicios -notcontains 'mqtt-broker') {
        throw 'La plataforma no está iniciada. Ejecuta docker-compose up -d en esta carpeta, espera un minuto y repite el comando.'
    }
}
function Texto($seguro) { return [Net.NetworkCredential]::new('', $seguro).Password }
function Valor-Kconfig([string]$valor) {
    if ($valor -match '[\x00-\x1F\x7F]') { throw 'La configuración contiene caracteres de control.' }
    return '"' + $valor.Replace('\','\\').Replace('"','\"') + '"'
}
function Guardar-Local($datos, $ruta) {
    # Escribe primero en el mismo directorio: una interrupción conserva el perfil anterior.
    $tmp = "$ruta.$([guid]::NewGuid()).tmp"
    $datos | Export-Clixml -LiteralPath $tmp
    if ([IO.File]::Exists($ruta)) {
        $respaldo = "$tmp.bak"
        [IO.File]::Replace($tmp,$ruta,$respaldo)
        [IO.File]::Delete($respaldo)
    }
    else { [IO.File]::Move($tmp,$ruta) }
}
try {
    Comprobar-Plataforma
    # 1. Identifica el chip por USB antes de reservar una identidad en MySQL.
    $puerto = Obtener-Puerto $Port
    $python = Obtener-PythonFlash $PSScriptRoot
    $lectura = & $python -m esptool --chip esp32 --port $puerto read_mac
    if ($LASTEXITCODE -ne 0 -or ($lectura -join "`n") -notmatch '(?im)^MAC:\s*(([a-f0-9]{2}:){5}[a-f0-9]{2})') {
        throw 'No se pudo leer un ESP32 clásico en el COM elegido. Revisa cable, controlador y monitor serie.'
    }
    $mac = $Matches[1].ToLowerInvariant()
    $raiz = Join-Path $PSScriptRoot '.iot-local'
    $dir = Join-Path $raiz $mac.Replace(':','')
    [void][IO.Directory]::CreateDirectory($dir)
    $lock = [IO.File]::Open((Join-Path $dir 'provision.lock'),'OpenOrCreate','ReadWrite','None')
    $null = Admin @{accion='sesion';serial=''}
    # 2. Wi-Fi común al laboratorio. DPAPI protege las claves guardadas por este usuario de Windows.
    $guardada = if (Test-Path -LiteralPath $redFile) { Import-Clixml -LiteralPath $redFile }
    $red = Elegir-RedEsp32 (Obtener-RedEsp32) $guardada -Manual:$ConfigurarRed
    Validar-RedEsp32 $red
    $perfilFile = Join-Path $dir 'equipo.xml'
    if (!(Test-Path $perfilFile)) {
        if (!$SerialExistente -and (Test-Path '.env') -and (Select-String -Quiet -LiteralPath '.env' -Pattern '^MQTT_DEVICE_PASSWORD=.+')) {
            $SerialExistente = Read-Host 'Para conservar la placa heredada escribe su serie (ej. esp32-led). Para una placa nueva pulsa Enter'
        }
        if ($SerialExistente) {
            $entrada = Get-Content -LiteralPath '.env' | Where-Object { $_ -match '^MQTT_DEVICE_PASSWORD=.+' } | Select-Object -First 1
            if (!$entrada) { throw 'Falta la contraseña heredada en .env.' }
            $clave = $entrada.Substring($entrada.IndexOf('=')+1)
        } else {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
            $clave = [Convert]::ToBase64String($bytes)
        }
        Guardar-Local @{adoptar=$SerialExistente;clave=(ConvertTo-SecureString $clave -AsPlainText -Force)} $perfilFile
    }
    $perfil = Import-Clixml -LiteralPath $perfilFile
    if ($SerialExistente -and $perfil.adoptar -ne $SerialExistente) { throw 'La serie indicada difiere del perfil guardado.' }
    $clave = Texto $perfil.clave
    $equipo = Admin @{accion='registrar';mac=$mac;clave=$clave;adoptar=$perfil.adoptar} -PermitirError
    if ($equipo.error) {
        if ($equipo.error -notmatch '^PLACA_SIN_PERFIL') { throw "No se pudo registrar la placa: $($equipo.error)" }
        # La plataforma conoce la MAC, pero esta carpeta no tiene la clave con la que se registró.
        Write-Warning ($equipo.error -replace '^PLACA_SIN_PERFIL:\s*', '')
        Write-Host 'Ocurre si se borró la carpeta .iot-local o si la placa se programó desde otra copia del proyecto.'
        $respuesta = Read-Host 'S = registrarla de nuevo con otra serie (la anterior queda dada de baja y hay que volver a vincularla a su tarjeta), N = cancelar'
        if ("$respuesta".Trim() -notin @('S','s')) { throw 'Cancelado. La placa y la plataforma no se modificaron.' }
        $equipo = Admin @{accion='registrar';mac=$mac;clave=$clave;reemplazar=$true}
    }
    if ($perfil.adoptar -and $equipo.serial -ne $perfil.adoptar) {
        Guardar-Local @{adoptar='';clave=$perfil.clave} $perfilFile
    }
    if ($equipo.nueva -and $equipo.retirada) {
        Write-Host "Placa registrada con una serie nueva: $($equipo.serial) (la serie $($equipo.retirada) quedó dada de baja). Vincúlala de nuevo a su tarjeta." -ForegroundColor Yellow
    } elseif ($equipo.nueva) {
        Write-Host "Placa nueva registrada como $($equipo.serial) en $puerto." -ForegroundColor Green
    } else {
        Write-Host "Placa ya registrada: $($equipo.serial). Se conservan su serie y su tarjeta vinculada." -ForegroundColor Green
    }
    # 3. SDK y compilación en Docker. Cada placa tiene su propio sdkconfig y build.
    $config = @(
        ('CONFIG_LED_WIFI_SSID=' + (Valor-Kconfig $red.ssid)),
        ('CONFIG_LED_WIFI_PASS=' + (Valor-Kconfig (Texto $red.pass))),
        ('CONFIG_LED_BROKER=' + (Valor-Kconfig $red.broker)), ('CONFIG_LED_PORT=' + $red.port),
        ('CONFIG_LED_DEVICE_ID=' + (Valor-Kconfig $equipo.serial)),
        ('CONFIG_LED_MQTT_PASS=' + (Valor-Kconfig $clave)), ('CONFIG_LED_OUTPUT_GPIO=' + $red.gpio)
    ) -join "`n"
    $individual = Join-Path $dir 'individual.defaults'
    $contenido = $config + "`n"
    $sdk = Join-Path $dir 'sdkconfig'
    if (!(Test-Path $individual) -or [IO.File]::ReadAllText($individual) -cne $contenido) {
        if (Test-Path $sdk) { Remove-Item -LiteralPath $sdk }
        [IO.File]::WriteAllText($individual, $contenido, [Text.UTF8Encoding]::new($false))
    }
    docker compose run --rm -T -v "${dir}:/individual" esp32-builder idf.py -B /individual/build -D SDKCONFIG=/individual/sdkconfig -D 'SDKCONFIG_DEFAULTS=/project/sdkconfig.defaults;/individual/individual.defaults' build
    if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación. La serie queda reservada para el reintento.' }
    $generado = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $dir 'build/config/sdkconfig.json') | ConvertFrom-Json
    if ($generado.IDF_TARGET -cne 'esp32' -or $generado.LED_DEVICE_ID -cne $equipo.serial -or
        $generado.LED_MQTT_PASS -cne $clave -or $generado.LED_BROKER -cne $red.broker -or
        $generado.LED_WIFI_SSID -cne $red.ssid -or $generado.LED_WIFI_PASS -cne (Texto $red.pass) -or
        $generado.LED_PORT -ne $red.port -or $generado.LED_OUTPUT_GPIO -ne $red.gpio) {
        throw 'La configuración compilada difiere del perfil. Se detuvo la programación USB.'
    }
    $antes = (Admin @{accion='sesion';serial=$equipo.serial}).sesion
    Escribir-Firmware $python $puerto (Join-Path $dir 'build')
    # 4. Telemetría de una NUEVA sesión acredita conectividad Wi-Fi y MQTT tras reiniciar.
    for ($i=0; $i -lt 25; $i++) {
        Start-Sleep -Seconds 2
        $ahora = (Admin @{accion='sesion';serial=$equipo.serial}).sesion
        if ($ahora -and $ahora -ne $antes) {
            # No reemplazar un perfil que funcionaba hasta confirmar la nueva conexión.
            if (![object]::ReferenceEquals($red, $guardada)) { Guardar-Local $red $redFile }
            Write-Host "Validado: $($equipo.serial) conectado. Selecciónalo en http://localhost:8000/ al editar la tarjeta."
            return
        }
    }
    throw "La placa $($equipo.serial) se grabó, pero no llegó a conectarse. Revisa que el Wi-Fi sea de 2,4 GHz, la clave, la IP del PC y que la red de Windows sea Privada. Si tu red no lo permite, comparte Internet desde tu celular (2,4 GHz), conecta el PC a esa red y repite con -ConfigurarRed."
} catch {
    $fallo = $_.Exception.Message
} finally {
    if ($lock) { $lock.Dispose() }
    Pop-Location
}
if ($fallo) {
    Write-Host ''
    Write-Host "ERROR: $fallo" -ForegroundColor Red
    exit 1
}

function Obtener-PythonFlash([string]$Raiz) {
    $exe = Join-Path $Raiz '.venv-flash/Scripts/python.exe'
    if (!(Test-Path $exe)) {
        if (!(Get-Command py -ErrorAction SilentlyContinue)) {
            throw 'Falta Python 3. Instálalo desde https://www.python.org/downloads/ (con la opción "py launcher"), abre una terminal nueva y repite el comando.'
        }
        py -3 -m venv (Join-Path $Raiz '.venv-flash')
        if ($LASTEXITCODE -ne 0) { throw 'Instala Python 3 con el lanzador py para Windows.' }
    }
    & $exe -c "import importlib.util as u,importlib.metadata as m,sys;sys.exit(not u.find_spec('esptool') or m.version('esptool')!='4.8.1')"
    if ($LASTEXITCODE -ne 0) {
        & $exe -m pip install --disable-pip-version-check 'esptool==4.8.1' | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo instalar esptool.' }
    }
    return $exe
}

function Obtener-PuertosSerie {
    # Nombre de Windows de cada COM, para distinguir la placa USB de los puertos Bluetooth.
    try {
        return @(Get-CimInstance Win32_PnPEntity -Filter "Name LIKE '%(COM%'" -ErrorAction Stop | ForEach-Object {
            if ($_.Name -match '\((COM\d+)\)') {
                [pscustomobject]@{ Puerto = $Matches[1]; Nombre = $_.Name
                    Usb = ($_.PNPDeviceID -match '^(USB|FTDIBUS)\\') -and $_.ConfigManagerErrorCode -eq 0 }
            }
        })
    } catch {
        return @([IO.Ports.SerialPort]::GetPortNames() | ForEach-Object { [pscustomobject]@{ Puerto = $_; Nombre = $_; Usb = $true } })
    }
}

function Obtener-Puerto([string]$Puerto) {
    $todos = @(Obtener-PuertosSerie)
    if ($Puerto) {
        $Puerto = $Puerto.ToUpperInvariant()
        if ($Puerto -notmatch '^COM[1-9][0-9]*$') { throw 'Puerto COM inválido. Ejemplo: -Port COM5' }
        if ($todos.Count -and !($todos | Where-Object { $_.Puerto -eq $Puerto })) {
            throw "No existe $Puerto. Puertos disponibles: " + $(if ($todos.Count) { ($todos | ForEach-Object { $_.Nombre }) -join '; ' } else { 'ninguno' })
        }
        return $Puerto
    }
    $usb = @($todos | Where-Object { $_.Usb })
    if ($usb.Count -eq 1) {
        Write-Host "Placa detectada: $($usb[0].Nombre)"
        return $usb[0].Puerto
    }
    if (!$usb.Count) {
        # Placa enchufada pero sin controlador: Windows la ve con error y sin puerto COM.
        $sinControlador = @(Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode <> 0' -ErrorAction SilentlyContinue |
            Where-Object { $_.PNPDeviceID -match 'VID_(10C4|1A86|0403)' -or $_.Name -match 'CP210|CH34|UART|USB.?Serial' })
        if ($sinControlador.Count) {
            throw "Windows detecta la placa ($($sinControlador[0].Name)), pero le falta el controlador. Instala el controlador CP210x o CH340, desconecta y vuelve a conectar la placa."
        }
        throw 'No se detecta ninguna placa por USB. Conéctala con un cable USB de datos (algunos cables solo cargan) y revisa el controlador CP210x o CH340.'
    }
    Write-Host 'Hay varios puertos USB:'
    $usb | ForEach-Object { Write-Host "  $($_.Puerto): $($_.Nombre)" }
    do { $Puerto = ("" + (Read-Host 'Escribe el COM de la placa (por ejemplo COM5)')).Trim().ToUpperInvariant() }
    until ($usb | Where-Object { $_.Puerto -eq $Puerto })
    return $Puerto
}

function Escribir-Firmware([string]$Python, [string]$Puerto, [string]$Build) {
    $manifest = Join-Path $Build 'flasher_args.json'
    $cfg = Get-Content -Raw -LiteralPath $manifest | ConvertFrom-Json
    $flashArgs = @('--chip', $cfg.extra_esptool_args.chip, '--port', $Puerto, 'write_flash') + @($cfg.write_flash_args)
    foreach ($part in $cfg.flash_files.PSObject.Properties) {
        $bin = Join-Path $Build $part.Value
        if (!(Test-Path -LiteralPath $bin)) { throw "Falta el binario $bin" }
        $flashArgs += @($part.Name, $bin)
    }
    & $Python -m esptool @flashArgs
    if ($LASTEXITCODE -ne 0) { throw 'Falló la escritura USB. Cierra el monitor serie y reintenta con el mismo perfil.' }
}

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

function Obtener-Puerto([string]$Puerto) {
    if (!$Puerto) {
        $ports = @([IO.Ports.SerialPort]::GetPortNames())
        if (!$ports.Count) { throw 'Conecta la placa con un cable USB de datos y revisa el controlador del puerto COM.' }
        if ($ports.Count -eq 1) { $Puerto = $ports[0] }
        else { $Puerto = Read-Host ("Selecciona el COM de la placa: " + ($ports -join ', ')) }
    }
    if ($Puerto -notmatch '^COM[1-9][0-9]*$') { throw 'Puerto COM inválido.' }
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

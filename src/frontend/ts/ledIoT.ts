interface ReporteLed {
    device: string; desired: number | null; reported: number | null; online: boolean;
    orden: string; lastSeen: string | null; uptime: number | null; rssi: number | null; simulated: boolean;
    enabled: number; linkedCard: number | null; linkedName: string | null;
}

window.addEventListener("load", () => {
    const porId = (id: string) => document.getElementById(id);
    const equipo = porId("equipoLed") as HTMLSelectElement;
    const modo = porId("modoLed") as HTMLSelectElement;
    const slider = porId("dimmerLed") as HTMLInputElement;
    const controles = porId("controlesLed") as HTMLFieldSetElement;
    let reportes: ReporteLed[] = [];
    let enviando = false;
    let consultando = false;
    // Código HTTP de la última consulta: distingue «no hay placas» de «el backend no responde».
    let respuesta = -1;
    function sinEquipo(): string {
        if (respuesta === -1) return "Consultando el equipo…";
        if (respuesta === 200) return "No hay placas conectadas. Para conectar un ESP32, ver README-ESP32.md.";
        if (respuesta === 503) return "Iniciando el servicio de placas…";
        return "Sin conexión con el backend.";
    }
    function mostrar(): void {
        const r = reportes.find(row => row.device === equipo.value);
        controles.disabled = enviando || !r || !r.online || r.orden === "pendiente";
        const orden = r && r.orden !== "sin orden" ? "Última orden " + r.orden : "Sin órdenes";
        porId("conexionLed").textContent = r ? (r.online ? "Conectado" : "Desconectado") + " · " + orden : sinEquipo();
        const porcentaje = (n: number | null) => n === null ? "—" : n + " %";
        porId("valoresLed").textContent = r ? "Deseado: " + porcentaje(r.desired) + " · Reportado: " + porcentaje(r.reported) : "";
        porId("telemetriaLed").textContent = r && r.lastSeen ? "Última comunicación: " + new Date(r.lastSeen).toLocaleTimeString() +
            " · Tiempo activo: " + r.uptime + " s" + (r.rssi === null ? "" : " · Wi-Fi: " + r.rssi + " dBm") : "";
    }
    function consultar(): void {
        if (consultando) return;
        consultando = true;
        const req = new XMLHttpRequest();
        req.open("GET", "/iot");
        req.timeout = 5000;
        req.responseType = "json";
        req.onloadend = () => {
            consultando = false;
            respuesta = req.status;
            reportes = req.status === 200 && Array.isArray(req.response) ? req.response : [];
            actualizarEquiposLed(reportes);
            if (req.status === 200) {
                for (const option of Array.from(equipo.options)) {
                    if (!reportes.some(r => r.device === option.value)) option.remove();
                }
            }
            for (const r of reportes) {
                if (!Array.from(equipo.options).some(o => o.value === r.device)) {
                    equipo.add(new Option(r.simulated ? "Simulador" : "ESP32 · " + r.device, r.device));
                }
            }
            mostrar();
        };
        req.send();
    }
    function enviar(pwm: number): void {
        if (controles.disabled) return;
        enviando = true;
        mostrar();
        const req = new XMLHttpRequest();
        req.open("POST", "/iot/" + encodeURIComponent(equipo.value) + "/pwm");
        req.setRequestHeader("Content-Type", "application/json");
        req.responseType = "json";
        req.timeout = 5000;
        req.onloadend = () => {
            enviando = false;
            porId("resultadoLed").textContent = req.status === 202 ? "Orden enviada al equipo." :
                (req.response && req.response.mensaje) || "No se pudo confirmar el envío.";
            consultar();
        };
        req.send(JSON.stringify({ pwm }));
    }
    function mostrarModo(): void {
        const dimmer = modo.value === "dimmer";
        porId("controlDimmer").hidden = !dimmer;
        const opciones = porId("opcionesLed");
        opciones.textContent = "";
        if (dimmer) return;
        const niveles = modo.value === "niveles";
        const valores = niveles ? [0, 33, 67, 100] : [0, 100];
        valores.forEach((valor, i) => {
            const boton = document.createElement("button");
            boton.type = "button";
            boton.className = "btn boton-primario";
            boton.textContent = niveles ? "Nivel " + i : (i ? "Encender" : "Apagar");
            boton.onclick = () => enviar(valor);
            opciones.appendChild(boton);
        });
    }
    equipo.onchange = () => { porId("resultadoLed").textContent = ""; mostrar(); };
    modo.onchange = mostrarModo;
    slider.oninput = () => porId("valorLed").textContent = slider.value + " %";
    porId("aplicarLed").onclick = () => enviar(Number(slider.value));
    mostrarModo();
    refrescarEquipos = consultar;
    consultar();
    window.setInterval(consultar, 2000);
});

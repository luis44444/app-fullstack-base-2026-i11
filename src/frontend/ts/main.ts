let abrirFormulario: (dispositivo?: Dispositivo) => void;
let ultimoListado: DatosDispositivo[] = [];
let equiposLed: ReporteLed[] = [];
// Reportes con los que se pintaron las tarjetas. Se separa de equiposLed para no perder
// los cambios que llegan mientras el tablero está bloqueado.
let equiposDibujados: ReporteLed[] = [];
let tableroBloqueado = false;
let reintentoListado = 0;
const ESPERA_MS = 10000;
// ledIoT.ts la reemplaza por su consulta, para ver enseguida la orden recién enviada.
let refrescarEquipos: () => void = () => undefined;

function tarjetaDeFila(fila: DatosDispositivo): HTMLElement {
    const reporte = equiposLed.find(r => r.device === fila.iotDevice);
    let estado = fila.state;
    // Mientras la placa no confirma, se muestra el valor pedido para que el control no vuelva atrás.
    const valor = reporte && reporte.orden === "pendiente" && reporte.desired !== null ? reporte.desired : reporte && reporte.reported;
    if (reporte && valor !== null) {
        estado = fila.type === 0 ? Number(valor > 0) : valor;
    }
    const d = new Dispositivo(fila.id, fila.name, fila.description, fila.type, estado, fila.iotDevice);
    return crearTarjeta(d, cambiarEstado, abrirFormulario, eliminarDispositivo, reporte);
}

function actualizarEquiposLed(nuevos: ReporteLed[]): void {
    equiposLed = nuevos;
    if (tableroBloqueado) return;
    const anteriores = equiposDibujados;
    equiposDibujados = nuevos;
    for (const fila of ultimoListado) {
        if (!fila.iotDevice) continue;
        const antes = anteriores.find(r => r.device === fila.iotDevice);
        const ahora = nuevos.find(r => r.device === fila.iotDevice);
        if (antes?.reported === ahora?.reported && antes?.online === ahora?.online && antes?.orden === ahora?.orden) continue;
        const tarjeta = document.querySelector('#listaDispositivos article[data-id="' + fila.id + '"]');
        if (tarjeta) tarjeta.parentElement.replaceWith(tarjetaDeFila(fila));
    }
}

function dibujarListado(): void {
    const lista = document.getElementById("listaDispositivos");
    lista.textContent = "";
    equiposDibujados = equiposLed;
    for (const fila of ultimoListado) {
        lista.appendChild(tarjetaDeFila(fila));
    }
}

function bloquearTablero(bloqueado: boolean): void {
    tableroBloqueado = bloqueado;
    const controles = document.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        "#abrirAlta, #listaDispositivos input, #listaDispositivos button"
    );
    for (let i = 0; i < controles.length; i++) controles[i].disabled = bloqueado;
    // Repinta las tarjetas cuyos equipos cambiaron durante el bloqueo.
    if (!bloqueado) actualizarEquiposLed(equiposLed);
}

function cargarDispositivos(): void {
    const mensaje = document.getElementById("mensajeDispositivos");
    window.clearTimeout(reintentoListado);
    bloquearTablero(true);
    const peticion = new XMLHttpRequest();
    let fallo = false;
    peticion.open("GET", "/devices/");
    peticion.responseType = "json";
    peticion.onload = () => {
        if (peticion.status !== 200 || !Array.isArray(peticion.response)) {
            fallo = true;
            return;
        }
        ultimoListado = peticion.response;
        dibujarListado();
        const n = ultimoListado.length;
        mensaje.textContent = n === 0 ? "Todavía no hay dispositivos cargados."
            : n === 1 ? "1 dispositivo registrado" : n + " dispositivos registrados";
    };
    peticion.timeout = ESPERA_MS;
    peticion.ontimeout = () => fallo = true;
    peticion.onerror = () => fallo = true;
    peticion.onloadend = () => {
        bloquearTablero(false);
        // Al primer arranque la base tarda en estar lista: se reintenta sin que haga falta recargar.
        if (fallo) {
            mensaje.textContent = "Esperando al servidor… La base de datos puede tardar un poco en iniciar. Se reintenta automáticamente.";
            reintentoListado = window.setTimeout(cargarDispositivos, 3000);
        }
    };
    peticion.send();
}

function enviarCambio(metodo: string, ruta: string, datos: object | null, alTerminar: (error: string) => void): void {
    bloquearTablero(true);
    const peticion = new XMLHttpRequest();
    peticion.open(metodo, ruta);
    peticion.responseType = "json";
    if (datos) peticion.setRequestHeader("Content-Type", "application/json");
    function terminar(error: string): void {
        if (error) {
            dibujarListado();
            bloquearTablero(false);
        }
        alTerminar(error);
        if (!error) {
            cargarDispositivos();
            refrescarEquipos();
        }
    }
    peticion.onload = () => terminar(peticion.status >= 200 && peticion.status < 300
        ? "" : (peticion.response && peticion.response.mensaje) || "No se pudo guardar el cambio.");
    peticion.timeout = ESPERA_MS;
    peticion.ontimeout = () => terminar("El servidor no respondió a tiempo. Recarga para consultar el estado.");
    peticion.onerror = () => terminar("No se pudo confirmar el cambio. Recarga para consultar el estado.");
    peticion.send(datos ? JSON.stringify(datos) : null);
}

function mostrarErrorTablero(error: string): void {
    if (error) document.getElementById("mensajeDispositivos").textContent = error;
}

function cambiarEstado(d: Dispositivo, state: number): void {
    enviarCambio("POST", "/devices/" + d.id + "/state", { state }, mostrarErrorTablero);
}

function eliminarDispositivo(d: Dispositivo): void {
    if (window.confirm("¿Eliminar «" + d.name + "» del tablero?")) {
        enviarCambio("DELETE", "/devices/" + d.id, null, mostrarErrorTablero);
    }
}

window.addEventListener("load", () => {
    abrirFormulario = prepararFormulario((datos, id, alTerminar) => {
        enviarCambio(id ? "PUT" : "POST", id ? "/devices/" + id : "/devices/", datos, alTerminar);
    });
    cargarDispositivos();
});

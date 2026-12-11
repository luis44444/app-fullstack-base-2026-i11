let abrirFormulario: (dispositivo?: Dispositivo) => void;
let ultimoListado: DatosDispositivo[] = [];

function dibujarListado(): void {
    const lista = document.getElementById("listaDispositivos");
    lista.textContent = "";
    for (const fila of ultimoListado) {
        const dispositivo = new Dispositivo(fila.id, fila.name, fila.description, fila.type, fila.state);
        lista.appendChild(crearTarjeta(dispositivo, cambiarEstado, abrirFormulario, eliminarDispositivo));
    }
}

function bloquearTablero(bloqueado: boolean): void {
    const controles = document.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        "#abrirAlta, #listaDispositivos input, #listaDispositivos button"
    );
    for (let i = 0; i < controles.length; i++) controles[i].disabled = bloqueado;
}

function cargarDispositivos(): void {
    const mensaje = document.getElementById("mensajeDispositivos");
    bloquearTablero(true);
    const peticion = new XMLHttpRequest();
    peticion.open("GET", "/devices/");
    peticion.responseType = "json";
    peticion.onload = () => {
        if (peticion.status !== 200 || !Array.isArray(peticion.response)) {
            mensaje.textContent = "No se pudo actualizar el listado. Recarga para volver a consultar.";
            return;
        }
        ultimoListado = peticion.response;
        dibujarListado();
        const n = ultimoListado.length;
        mensaje.textContent = n === 0 ? "Todavía no hay dispositivos cargados."
            : n === 1 ? "1 dispositivo registrado" : n + " dispositivos registrados";
    };
    peticion.onerror = () => mensaje.textContent = "No se pudo conectar con el servidor.";
    peticion.onloadend = () => bloquearTablero(false);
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
        if (!error) cargarDispositivos();
    }
    peticion.onload = () => terminar(peticion.status >= 200 && peticion.status < 300
        ? "" : (peticion.response && peticion.response.mensaje) || "No se pudo guardar el cambio.");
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

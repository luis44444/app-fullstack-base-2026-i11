const tiposControl = [
    { icono: "lightbulb_outline", opciones: ["Apagada", "Encendida"], nombre: "Luz del baño", descripcion: "Techo, junto al espejo", ayuda: "Cómo quedará la luz al agregarla." },
    { icono: "wb_sunny", opciones: [], nombre: "Luz de sala", descripcion: "Lámpara principal de la sala", ayuda: "Elige la intensidad de la luz o la apertura de la persiana." },
    { icono: "toys", opciones: ["Apagado", "1", "2", "3"], nombre: "Ventilador de la habitación", descripcion: "Techo del dormitorio principal", ayuda: "Elige la velocidad inicial del ventilador." },
    { icono: "wb_incandescent", opciones: ["Cálida", "Neutra", "Fría"], nombre: "Luz de lectura", descripcion: "Lámpara de pie junto al sillón", ayuda: "Elige el tono inicial de la luz." }
];

function textoEstado(tipo: number, valor: number): string {
    if (tipo === 0) return valor ? "Encendida" : "Apagada";
    if (tipo === 1) return "Nivel: " + valor + " %";
    if (tipo === 2) return valor ? "Velocidad " + valor : "Apagado";
    if (tipo === 3 && tiposControl[3].opciones[valor]) return "Luz " + tiposControl[3].opciones[valor].toLowerCase();
    return "Estado: " + valor;
}

// En la tarjeta el cambio se guarda. En el formulario solo selecciona el valor inicial.
function crearControl(tipo: number, valor: number, nombre: string, alCambiar: (valor: number) => void, enTarjeta: boolean): HTMLElement {
    const grupo = document.createElement("div");
    grupo.setAttribute("role", "group");
    grupo.setAttribute("aria-label", nombre);
    if (tipo === 0 && enTarjeta) {
        grupo.className = "switch";
        grupo.innerHTML = '<label><input type="checkbox"><span class="lever"></span></label>';
        const input = grupo.querySelector("input");
        input.checked = valor === 1;
        input.setAttribute("aria-label", "Encender o apagar " + nombre);
        input.onchange = () => alCambiar(input.checked ? 1 : 0);
    } else if (tipo === 1) {
        grupo.className = "intensidad";
        grupo.innerHTML = '<input type="range" min="0" max="100"><output></output>';
        const rango = grupo.querySelector("input");
        const salida = grupo.querySelector("output");
        rango.value = String(valor);
        rango.setAttribute("aria-label", nombre + ": porcentaje");
        salida.textContent = valor + " %";
        rango.oninput = () => salida.textContent = rango.value + " %";
        rango.onchange = () => alCambiar(Number(rango.value));
    } else if (tiposControl[tipo]) {
        grupo.className = "opciones";
        tiposControl[tipo].opciones.forEach((texto, indice) => {
            const boton = document.createElement("button");
            boton.type = "button";
            boton.className = "btn-flat";
            boton.textContent = texto;
            boton.setAttribute("aria-pressed", String(indice === valor));
            boton.onclick = () => {
                for (let i = 0; i < grupo.children.length; i++) {
                    grupo.children[i].setAttribute("aria-pressed", String(i === indice));
                }
                alCambiar(indice);
            };
            grupo.appendChild(boton);
        });
    }
    return grupo;
}

function crearTarjeta(dispositivo: Dispositivo, alCambiar: (d: Dispositivo, estado: number) => void,
    alEditar: (d: Dispositivo) => void, alEliminar: (d: Dispositivo) => void, reporte?: ReporteLed): HTMLElement {
    const columna = document.createElement("div");
    columna.className = "col s12 m6 l4";
    columna.innerHTML = `<article class="card tarjeta">
        <div class="card-content">
          <div class="cabecera-luz"><i class="material-icons icono-luz" aria-hidden="true"></i>
            <div><h2 class="card-title"></h2><p class="descripcion"></p></div></div>
          <div class="control-luz"><div><span class="etiqueta-estado">Estado</span><p class="estado"></p></div></div>
        </div>
        <div class="card-action"><button type="button" class="btn-flat editar"><i class="material-icons left" aria-hidden="true">edit</i>Editar</button>
          <button type="button" class="btn-flat eliminar"><i class="material-icons left" aria-hidden="true">delete_outline</i>Eliminar</button></div>
      </article>`;
    const tipo = dispositivo.type;
    const valor = dispositivo.obtenerEstado();
    const tarjeta = columna.querySelector("article");
    tarjeta.dataset.id = String(dispositivo.id);
    tarjeta.classList.toggle("encendida", tipo === 3 || (tipo < 2 && valor > 0));
    tarjeta.classList.toggle("ventilando", tipo === 2 && valor > 0);
    tarjeta.querySelector(".icono-luz").textContent = tiposControl[tipo] ? tiposControl[tipo].icono : "devices";
    tarjeta.querySelector(".card-title").textContent = dispositivo.name;
    tarjeta.querySelector(".descripcion").textContent = dispositivo.description;
    tarjeta.querySelector(".estado").textContent = textoEstado(tipo, valor);
    const destino = tarjeta.querySelector(tipo === 0 ? ".control-luz" : ".card-content");
    const control = crearControl(tipo, valor, dispositivo.name, nuevo => alCambiar(dispositivo, nuevo), true);
    if (dispositivo.iotDevice) {
        const campo = document.createElement("fieldset");
        campo.className = "control-equipo";
        campo.setAttribute("aria-label", "Control de " + dispositivo.iotDevice);
        campo.disabled = !reporte || !reporte.online || reporte.orden === "pendiente";
        // Sin placa en línea no se puede accionar: se explica para que no parezca trabado.
        if (!reporte || !reporte.online) campo.title = "La placa está desconectada. Se podrá usar cuando vuelva a conectarse.";
        else if (reporte.orden === "pendiente") campo.title = "Esperando que la placa confirme la orden.";
        campo.appendChild(control);
        destino.appendChild(campo);
        const info = document.createElement("p");
        info.className = "descripcion";
        const conexion = reporte ? (reporte.online ? "Conectado" : "Desconectado") : "Sin comunicación";
        info.textContent = dispositivo.iotDevice + " · " + conexion;
        if (reporte && reporte.orden !== "sin orden") info.textContent += " · Orden " + reporte.orden;
        if (!reporte || !reporte.online) info.textContent += ". Conecta la placa para controlarla.";
        if (!reporte || reporte.reported === null) tarjeta.querySelector(".estado").textContent = "Sin reporte";
        tarjeta.querySelector(".card-content").appendChild(info);
    } else {
        destino.appendChild(control);
    }
    tarjeta.querySelector<HTMLButtonElement>(".editar").onclick = () => alEditar(dispositivo);
    tarjeta.querySelector<HTMLButtonElement>(".eliminar").onclick = () => alEliminar(dispositivo);
    return columna;
}

declare const M: {
    Modal: { init(elemento: HTMLElement, opciones: object): { open(): void; close(): void } };
    updateTextFields(): void;
};

function prepararFormulario(
    alGuardar: (datos: NuevoDispositivo, id: number, alTerminar: (error: string) => void) => void
): (d?: Dispositivo) => void {
    const formulario = document.querySelector<HTMLFormElement>("#formAlta");
    const abrir = document.getElementById("abrirAlta");
    const nombre = formulario.querySelector<HTMLInputElement>("#nombreAlta");
    const descripcion = formulario.querySelector<HTMLInputElement>("#descripcionAlta");
    const tipo = formulario.querySelector<HTMLSelectElement>("#tipoAlta");
    const vinculo = formulario.querySelector<HTMLSelectElement>("#vinculoLed");
    const guardar = formulario.querySelector<HTMLButtonElement>("#guardarAlta");
    const cancelar = formulario.querySelector<HTMLButtonElement>("#cancelarAlta");
    const cerrar = formulario.querySelector<HTMLButtonElement>("#cerrarAlta");
    const aviso = document.getElementById("errorAlta");
    const modal = M.Modal.init(document.getElementById("modalAlta"), {
        dismissible: false, onOpenEnd: () => nombre.focus(), onCloseEnd: () => abrir.focus()
    });
    let id: number;
    let estado: number;
    let catalogo: ReporteLed[] = [];
    let apertura = 0;
    // Equipo elegido por el usuario. Se conserva si el tipo pasa un momento a ventilador o tono.
    let elegido = "";
    function mostrarVinculo(): void {
        const vinculado = Boolean(vinculo.value);
        document.getElementById("rotuloEstadoAlta").hidden = vinculado;
        document.getElementById("campoEstadoAlta").hidden = vinculado;
        document.getElementById("ayudaEstado").textContent = vinculado ?
            "La tarjeta mostrará el estado reportado. Usa su control después de guardar para accionar el LED." :
            (id ? "Elige el estado que se guardará." : tiposControl[Number(tipo.value)].ayuda);
    }
    function opcionesDeEquipo(actual: string): void {
        vinculo.textContent = "";
        vinculo.add(new Option("Virtual (sin vincular)", ""));
        vinculo.disabled = Number(tipo.value) > 1;
        if (!vinculo.disabled) {
            const ids = catalogo.map(r => r.device);
            if (actual && ids.indexOf(actual) === -1) ids.push(actual);
            for (const equipo of ids) {
                const ficha = catalogo.find(r => r.device === equipo);
                const ocupado = ficha && ficha.linkedCard !== null && ficha.linkedCard !== id;
                const etiqueta = (ficha && ficha.simulated ? "Simulador" : "ESP32") + " · " + equipo;
                const opcion = new Option(etiqueta + (ocupado ? " (en " + ficha.linkedName + ")" : ""), equipo);
                opcion.disabled = Boolean(ocupado || (ficha && !ficha.enabled));
                vinculo.add(opcion);
            }
            vinculo.value = actual || "";
        }
        mostrarVinculo();
    }
    function mostrarEstado(valor: number): void {
        estado = valor;
        const codigo = Number(tipo.value);
        const config = tiposControl[codigo];
        nombre.placeholder = "Ej.: " + config.nombre;
        descripcion.placeholder = "Ej.: " + config.descripcion;
        const campo = document.getElementById("campoEstadoAlta");
        campo.textContent = "";
        campo.appendChild(crearControl(codigo, valor, "Estado inicial", nuevo => estado = nuevo, false));
        document.getElementById("ayudaEstado").textContent = id ? "Elige el estado que se guardará." : config.ayuda;
    }
    function abrirFormulario(d?: Dispositivo): void {
        formulario.reset();
        id = d ? d.id : 0;
        nombre.value = d ? d.name : "";
        descripcion.value = d ? d.description : "";
        tipo.value = String(d ? d.type : 0);
        document.getElementById("tituloAlta").textContent = d ? "Editar dispositivo" : "Agregar dispositivo";
        guardar.textContent = d ? "Guardar cambios" : "Agregar";
        mostrarEstado(d ? d.obtenerEstado() : 0);
        catalogo = equiposLed;
        elegido = (d && d.iotDevice) || "";
        opcionesDeEquipo(elegido);
        aviso.textContent = "";
        const turno = ++apertura;
        const req = new XMLHttpRequest();
        req.open("GET", "/iot/devices");
        req.responseType = "json";
        req.onload = () => {
            if (turno !== apertura || req.status !== 200 || !Array.isArray(req.response)) return;
            catalogo = req.response;
            opcionesDeEquipo(elegido);
        };
        req.send();
        M.updateTextFields();
        modal.open();
    }
    abrir.onclick = () => abrirFormulario();
    tipo.onchange = () => {
        mostrarEstado(0);
        opcionesDeEquipo(elegido);
    };
    vinculo.onchange = () => {
        elegido = vinculo.value;
        mostrarVinculo();
    };
    formulario.onsubmit = evento => {
        evento.preventDefault();
        if (guardar.disabled) return;
        guardar.disabled = cancelar.disabled = cerrar.disabled = true;
        aviso.textContent = "";
        alGuardar({ name: nombre.value.trim(), description: descripcion.value.trim(), type: Number(tipo.value), state: estado,
            iotDevice: vinculo.value || null }, id, error => {
            guardar.disabled = cancelar.disabled = cerrar.disabled = false;
            if (error) aviso.textContent = error;
            else modal.close();
        });
    };
    return abrirFormulario;
}

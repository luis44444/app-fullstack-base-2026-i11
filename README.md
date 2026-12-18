Mi casa · Tablero de domótica
=============================

**Trabajo final de Desarrollo de Aplicaciones Web · CEIoT, FIUBA · 12.ª cohorte, 2026**

«Mi casa» es una aplicación web fullstack para controlar los dispositivos de un hogar inteligente: luces, persianas, ventiladores y lámparas con distintos tonos. Desde el navegador se pueden **ver, agregar, editar y eliminar dispositivos** y **cambiar su estado** sin recargar la página. Cada cambio se guarda en una base de datos MySQL a través de una API REST en Node.js.

El proyecto parte de la plantilla [Web App Full Stack Base](https://github.com/gotoiot/app-fullstack-base) de Goto IoT y la completa con las propuestas de frontend y backend del trabajo final.

![Ejemplo de cliente web](doc/webapp-example-1.png)

> **Funcionalidad adicional (opcional).** Además de lo pedido, la plataforma puede controlar un LED real conectado a un ESP32 por Wi-Fi y MQTT. Esta parte **no es necesaria para evaluar el trabajo**: el tablero funciona completo sin ninguna placa. El paso a paso está en **[README-ESP32.md](README-ESP32.md)**.

## Comenzando 🚀

### Instalar las dependencias

Solo se necesita **Docker** con **Docker Compose**. No hace falta instalar Node.js, TypeScript ni MySQL en la computadora: todo corre dentro de contenedores.

- Windows y macOS: instalar [Docker Desktop](https://docs.docker.com/get-docker/) y abrirlo antes de continuar.
- Linux: seguir la documentación oficial de [Docker](https://docs.docker.com/engine/install/) y de [Docker Compose](https://docs.docker.com/compose/install/).

Los puertos **8000**, **8001** y **1883** de la computadora deben estar libres.

### Descargar el código

```sh
git clone https://github.com/luis44444/app-fullstack-base-2026-i11.git
cd app-fullstack-base-2026-i11
```

### Ejecutar la aplicación

Desde la raíz del proyecto, ejecutar **un único comando**:

```sh
docker-compose up
```

La primera vez Docker descarga las imágenes, construye el backend, crea la base de datos con datos de ejemplo y compila el TypeScript. Puede tardar algunos minutos. Cuando en la terminal aparezca `NodeJS API running correctly` y el compilador indique `Found 0 errors`, abrir:

| Dirección | Qué se ve |
|---|---|
| [http://localhost:8000/](http://localhost:8000/) | **El tablero «Mi casa»** con diez dispositivos de ejemplo. |
| [http://localhost:8001/](http://localhost:8001/) | phpMyAdmin, para inspeccionar la base de datos. |

> Si en el primer arranque la página dice «No se pudo actualizar el listado» o se queda en «Cargando dispositivos…», MySQL o el compilador todavía se están inicializando. Esperar unos segundos y recargar.

Para detener la aplicación, pulsar `Ctrl+C` en la terminal. Los datos quedan guardados para el próximo `docker-compose up`.

## Uso del tablero 🏠

1. Al abrir la página se cargan automáticamente los dispositivos. El encabezado indica cuántos hay registrados.
2. **Cambiar el estado:** usar el control de cada tarjeta. Se guarda en el momento, sin recargar la página.
3. **Agregar:** pulsar **Agregar dispositivo**, completar nombre, descripción (opcional), tipo de control y estado inicial, y pulsar **Agregar**.
4. **Editar:** pulsar **Editar** en una tarjeta, cambiar nombre, descripción, tipo o estado y pulsar **Guardar cambios**.
5. **Eliminar:** pulsar **Eliminar** en una tarjeta y confirmar.

Cada dispositivo tiene un **tipo de control** que define qué valores de estado puede asumir:

| Tipo | Control en la tarjeta | Valores de `state` |
|---|---|---|
| 0 · Interruptor | Switch de Materialize | `0` apagado, `1` encendido |
| 1 · Porcentaje (dimmer o persiana) | Barra deslizante (range) | `0` a `100` (%) |
| 2 · Velocidad del ventilador | Botones | `0` apagado, `1` a `3` velocidades |
| 3 · Modo de luz | Botones | `0` cálida, `1` neutra, `2` fría |

> El enunciado sugiere representar la intensidad con un número real entre 0 y 1. Aquí se guarda como **porcentaje entero de 0 a 100** (50 equivale a 0,5) para mantener la columna entera `state` de la base original y evitar errores de redondeo con decimales.

## Funcionalidades implementadas ✅

| Propuesta del trabajo final | Implementación |
|---|---|
| **Frontend** · Edición de dispositivos (nombre, descripción, tipo) | Modal de Materialize que se reutiliza para editar, con los datos precargados. |
| **Frontend** · Agregar o quitar dispositivos | Botón **Agregar dispositivo** y botón **Eliminar** con confirmación, sin recargar la página (SPA). |
| **Frontend** · Estados distintos de 0 y 1 | Dimmer con barra deslizante, velocidades de ventilador y tonos de luz. |
| **Backend** · Actualizar cualquier valor, no solo el estado | `PUT /devices/:id` |
| **Backend** · Borrar un dispositivo | `DELETE /devices/:id` |
| **Backend** · Agregar un dispositivo | `POST /devices/` |

## Configuraciones de funcionamiento 🔩

### Configuración de la DB

Para entrar a phpMyAdmin ([localhost:8001](http://localhost:8001/)) el servidor es `mysql-server`, el usuario es `root` y la contraseña es la variable `MYSQL_ROOT_PASSWORD` de `docker-compose.yml`. Los datos de acceso del backend están en `src/backend/mysql-connector.js`. Si se cambia la contraseña, hay que actualizarla en ambos lugares.

> Es una configuración de laboratorio para correr en una red de confianza. No exponer la aplicación a Internet.

### Estructura de la DB

La primera vez que arranca MySQL con el directorio `db/data` vacío, importa `db/dumps/smart_home.sql`, que crea la base `smart_home` con la tabla `Devices` y diez dispositivos de ejemplo:

| Columna | Tipo | Descripción |
|---|---|---|
| `id` | entero, autoincremental | Identificador del dispositivo |
| `name` | varchar(64) | Nombre visible |
| `description` | varchar(128) | Descripción (puede estar vacía) |
| `state` | entero | Estado actual según el tipo |
| `type` | entero | Tipo de control (0 a 3) |
| `iotDevice` | varchar(32), opcional | Placa ESP32 vinculada. La agrega el backend al iniciar y solo la usa la funcionalidad adicional. |

Para volver a los datos iniciales, detener la aplicación y borrar el directorio `db/data` (en Linux puede requerir `sudo rm -r db/data`; en Windows, `Remove-Item -Recurse -Force db\data`). Al próximo arranque se recrea desde el SQL.

## Detalles principales 🔍

### Arquitectura de la aplicación

```mermaid
flowchart LR
  N["Navegador<br/>SPA · TypeScript + Materialize"] -->|"HTTP + JSON · puerto 8000"| B["Backend<br/>Node.js + Express"]
  T["Compilador TypeScript"] -->|"genera src/frontend/js"| B
  B -->|"SQL"| D[("MySQL 5.7<br/>smart_home")]
  P["phpMyAdmin · puerto 8001"] --> D
  B -.->|"MQTT (opcional)"| M["Broker EMQX"] -.-> E["ESP32"]
```

Cada pieza corre en su propio contenedor, definido en `docker-compose.yml`:

| Servicio | Función |
|---|---|
| `ts-compiler` | Observa `src/frontend/ts` y compila automáticamente a `src/frontend/js`. |
| `node-backend` | API REST con Express. También sirve el HTML, CSS y JS del cliente. |
| `mysql-server` | Base de datos MySQL 5.7. |
| `mysql-admin` | phpMyAdmin para administrar la base. |
| `mqtt-broker` | Broker MQTT para la funcionalidad adicional con ESP32. Arranca siempre, pero el tablero no depende de él. |

### El cliente web

Es una **Single Page Application**: la página se carga una sola vez y las tarjetas se generan con TypeScript a partir de los datos que devuelve la API. Usa componentes de **Materialize** (grilla responsiva, tarjetas, switch, modal y range) y se comunica con el backend mediante **`XMLHttpRequest`** enviando y recibiendo **JSON**.

| Archivo | Responsabilidad |
|---|---|
| `src/frontend/index.html` | Estructura fija: barra superior, contenedor de tarjetas y modal del formulario. |
| `src/frontend/ts/device.ts` | Interfaces `NuevoDispositivo` y `DatosDispositivo` y clase `Dispositivo`. |
| `src/frontend/ts/vistaDispositivos.ts` | Vista: crea las tarjetas, los controles según el tipo y el formulario de alta y edición. |
| `src/frontend/ts/main.ts` | Lógica: carga el listado, envía los cambios por AJAX y vuelve a dibujar el tablero. |
| `src/frontend/ts/ledIoT.ts` | Panel «LED del laboratorio» de la funcionalidad adicional. |
| `src/frontend/static/css/styles.css` | Estilos propios (tema oscuro) sobre Materialize. |

Mientras se espera la respuesta de una petición, los controles quedan deshabilitados para evitar cambios dobles. Si la petición falla o no responde en 10 segundos, se muestra el error y el tablero vuelve al último estado conocido.

### El servicio web

El backend en **Node.js con Express** (`src/backend/index.js`) recibe las peticiones HTTP, **valida los datos** (nombre obligatorio de hasta 64 caracteres, tipo entre 0 y 3, estado dentro del rango del tipo), ejecuta consultas SQL parametrizadas y responde en JSON con el código HTTP correspondiente. También sirve los archivos del cliente web.

### Interacción entre frontend y backend

```mermaid
sequenceDiagram
    participant U as Usuario
    participant F as Frontend (main.ts)
    participant B as Backend (Express)
    participant D as MySQL
    U->>F: Mueve el dimmer al 65 %
    F->>B: POST /devices/8/state {"state":65}
    B->>D: UPDATE Devices SET state=65 WHERE id=8
    B-->>F: 200 {"id":8,"state":65}
    F->>B: GET /devices/
    B-->>F: 200 [ ...dispositivos actualizados... ]
    F-->>U: Redibuja las tarjetas
```

### Organización del proyecto

```sh
├── db
│   ├── data                     # datos de MySQL (se genera al ejecutar, ignorado por Git)
│   └── dumps/smart_home.sql     # estructura y datos iniciales de la base
├── doc                          # material de clase, imágenes e informe técnico del ESP32
├── src
│   ├── backend
│   │   ├── index.js             # API REST de dispositivos
│   │   ├── mysql-connector.js   # conexión a MySQL
│   │   ├── iot.js, registro-iot.js, admin-iot.js, simulador.js   # funcionalidad adicional (MQTT)
│   │   ├── Dockerfile           # imagen del backend
│   │   └── package.json
│   └── frontend
│       ├── index.html           # página principal
│       ├── ts                   # código TypeScript (fuente)
│       ├── js                   # JavaScript compilado (generado automáticamente)
│       └── static               # Materialize y estilos propios
├── mqtt                         # configuración del broker (funcionalidad adicional)
├── firmware/esp32               # programa del ESP32 (funcionalidad adicional)
├── scripts, aprovisionar-esp32.ps1   # herramientas para programar placas (funcionalidad adicional)
├── docker-compose.yml           # definición de todos los servicios
├── README.md                    # este archivo
└── README-ESP32.md              # guía de la funcionalidad adicional con ESP32
```

## Detalles de implementación 💻

### API de dispositivos

La API se sirve en `http://localhost:8000`. Los cuerpos se envían con el header `Content-Type: application/json`. Ante un error, la respuesta incluye un campo `mensaje` con la explicación.

<details><summary><b>1) Listar los dispositivos · <code>GET /devices/</code></b></summary><br>

```json
{
    "method": "GET",
    "url": "/devices/",
    "request_body": "",
    "response_code": 200,
    "response_body": [
        { "id": 1, "name": "Lampara 1", "description": "Luz living", "type": 0, "state": 1, "iotDevice": null },
        { "id": 8, "name": "Luz de sala", "description": "Lámpara principal de la sala", "type": 1, "state": 65, "iotDevice": null }
    ]
}
```

</details>

<details><summary><b>2) Agregar un dispositivo · <code>POST /devices/</code></b></summary><br>

```json
{
    "method": "POST",
    "url": "/devices/",
    "request_headers": { "Content-Type": "application/json" },
    "request_body": { "name": "Luz de lectura", "description": "Junto al sofá", "type": 1, "state": 65 },
    "response_code": 201,
    "response_body": { "id": 11, "name": "Luz de lectura", "description": "Junto al sofá", "type": 1, "state": 65 }
}
```

Respuesta `400` si los datos no son válidos.

</details>

<details><summary><b>3) Editar un dispositivo · <code>PUT /devices/:id</code></b></summary><br>

Actualiza nombre, descripción, tipo y estado, no solo el estado.

```json
{
    "method": "PUT",
    "url": "/devices/11",
    "request_headers": { "Content-Type": "application/json" },
    "request_body": { "name": "Luz del escritorio", "description": "Oficina", "type": 0, "state": 1 },
    "response_code": 200,
    "response_body": { "id": 11, "name": "Luz del escritorio", "description": "Oficina", "type": 0, "state": 1 }
}
```

Respuestas `400` si los datos no son válidos y `404` si el dispositivo no existe.

</details>

<details><summary><b>4) Cambiar solo el estado · <code>POST /devices/:id/state</code></b></summary><br>

Es la petición que envía cada control de las tarjetas.

```json
{
    "method": "POST",
    "url": "/devices/8/state",
    "request_headers": { "Content-Type": "application/json" },
    "request_body": { "state": 65 },
    "response_code": 200,
    "response_body": { "id": 8, "state": 65 }
}
```

Respuestas `400` si el estado está fuera del rango del tipo y `404` si el dispositivo no existe. Si el dispositivo está vinculado a un ESP32 (funcionalidad adicional), la respuesta es `202` y la orden se envía a la placa.

</details>

<details><summary><b>5) Eliminar un dispositivo · <code>DELETE /devices/:id</code></b></summary><br>

```json
{
    "method": "DELETE",
    "url": "/devices/11",
    "request_body": "",
    "response_code": 204,
    "response_body": ""
}
```

Respuesta `404` si el dispositivo no existe.

</details>

Los endpoints `/iot/...` pertenecen a la funcionalidad adicional y se describen en [README-ESP32.md](README-ESP32.md).

## Tecnologías utilizadas 🛠️

* [Docker](https://www.docker.com/) y [Docker Compose](https://docs.docker.com/compose/): ejecución de todos los servicios con un solo comando.
* [Node.js](https://nodejs.org/es/) y [Express](https://expressjs.com/): backend y API REST.
* [MySQL 5.7](https://www.mysql.com/): base de datos.
* [phpMyAdmin](https://www.phpmyadmin.net/): administrador web de la base de datos.
* [TypeScript](https://www.typescriptlang.org/): lógica del cliente web, compilada a JavaScript.
* [Materialize](https://materializecss.com/): componentes y grilla basados en Material Design.
* Funcionalidad adicional: [EMQX](https://www.emqx.io/) (broker MQTT), [ESP-IDF](https://docs.espressif.com/projects/esp-idf/) y ESP32.

## Autores 👥

* **Trabajo final:** *Nombre y apellido del alumno*.
* **Plantilla base** [Web App Full Stack Base](https://github.com/gotoiot/app-fullstack-base) de Goto IoT: [Agustin Bassi](https://github.com/agustinBassi), [Ernesto Giggliotti](https://github.com/ernesto-g) y [Brian Ducca](https://github.com/brianducca).

## Licencia 📄

Este proyecto está bajo Licencia [MIT](https://choosealicense.com/licenses/mit/). Ver el archivo [LICENSE](LICENSE) para más detalles.

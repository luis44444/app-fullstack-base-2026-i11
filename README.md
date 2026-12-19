Mi casa · Tablero de domótica
=============================

**Trabajo final de Desarrollo de Aplicaciones Web · CEIoT, FIUBA · 12.ª cohorte, 2026**

«Mi casa» es una aplicación web para controlar los dispositivos de un hogar inteligente (luces, persianas, ventiladores y lámparas). Desde el navegador se pueden **agregar, editar, eliminar y cambiar el estado** de los dispositivos sin recargar la página. Los cambios se guardan en MySQL a través de una API REST en Node.js.

Parte de la plantilla [Web App Full Stack Base](https://github.com/gotoiot/app-fullstack-base) de Goto IoT.

![Tablero «Mi casa» con una lámpara controlada por un ESP32](doc/tablero-mi-casa.png)

## 1. Cómo iniciar la plataforma 🚀

Solo se necesita **[Docker Desktop](https://docs.docker.com/get-docker/)** (en Linux, Docker y Docker Compose). No hace falta instalar Node.js, TypeScript ni MySQL.

1. **Abrir Docker Desktop** y esperar a que indique que está en ejecución. Para comprobarlo, `docker ps` en una terminal no debe mostrar errores.
2. **Abrir una terminal**: PowerShell en Windows, Terminal en macOS o Linux.
3. **Descargar el proyecto e iniciarlo** con estos comandos:

   ```sh
   git clone https://github.com/luis44444/app-fullstack-base-2026-i11.git
   cd app-fullstack-base-2026-i11
   docker-compose up
   ```

4. **Esperar** a que la terminal muestre `Base de datos lista. Abre el tablero en http://localhost:8000/`. La primera vez tarda unos minutos, porque descarga las imágenes, crea la base con datos de ejemplo y compila el TypeScript.
5. **Abrir en el navegador [http://localhost:8000/](http://localhost:8000/)**. Aparece el tablero con 10 dispositivos de ejemplo. Si se abre antes de tiempo, la página espera sola a que el servidor esté listo.

Para detener la plataforma: `Ctrl+C` en la terminal. Los datos se conservan para el próximo `docker-compose up`.

> La base de datos también se puede ver en phpMyAdmin: [http://localhost:8001/](http://localhost:8001/) (servidor `mysql-server`, usuario `root`, contraseña `userpass`).

### Si algo falla

| Síntoma | Solución |
|---|---|
| `error during connect` o `Cannot connect to the Docker daemon` | Docker Desktop no está abierto. Abrirlo, esperar y repetir el paso 3. |
| `port is already allocated` | Otro programa usa el puerto 8000, 8001 o 1883. Cerrarlo y repetir `docker-compose up`. |
| `docker-compose: command not found` | Usar `docker compose up` (con espacio), propio de las versiones nuevas de Docker. |
| La página dice «Esperando al servidor…» o «La aplicación todavía se está compilando» | Es normal en el primer arranque. La página se actualiza sola en cuanto el servidor está listo. |

## 2. Cómo usar el tablero 🏠

Cada dispositivo es una tarjeta con su nombre, su descripción y un control para cambiar su estado.

- **Agregar:** el botón **Agregar dispositivo** abre un formulario. Se escribe el **nombre** (por ejemplo «Lámpara del escritorio»), una **descripción** opcional y se elige el **tipo de control**:
  - **Interruptor:** encender y apagar.
  - **Porcentaje:** dimmer de luz o apertura de persiana, de 0 a 100 %.
  - **Velocidad del ventilador:** apagado, 1, 2 o 3.
  - **Modo de luz:** cálida, neutra o fría.

  Luego se elige el estado inicial y se pulsa **Agregar**. La tarjeta aparece al instante.
- **Cambiar el estado:** usar el control de la tarjeta (switch, barra o botones). Se guarda en el momento, sin recargar la página.
- **Editar:** el botón **Editar** de cada tarjeta abre el mismo formulario con los datos cargados. Se puede cambiar el nombre, la descripción, el tipo y el estado, y se confirma con **Guardar cambios**.
- **Eliminar:** el botón **Eliminar** de cada tarjeta pide confirmación y la quita del tablero.

> La intensidad se guarda como porcentaje entero (0 a 100) en lugar de un número real entre 0 y 1, para conservar la columna entera `state` de la base original. El nombre y la descripción admiten tildes y ñ, pero no emojis.

## 3. Funcionalidades implementadas

| Propuesta del enunciado | Cómo se resolvió |
|---|---|
| **Frontend** · Editar dispositivos | Modal de Materialize con los datos precargados. |
| **Frontend** · Agregar y quitar dispositivos | Botón **Agregar** y botón **Eliminar** con confirmación, sin recargar (SPA). |
| **Frontend** · Estados distintos de 0 y 1 | Dimmer con barra deslizante, velocidades de ventilador y tonos de luz. |
| **Backend** · Actualizar cualquier valor | `PUT /devices/:id` |
| **Backend** · Borrar un dispositivo | `DELETE /devices/:id` |
| **Backend** · Agregar un dispositivo | `POST /devices/` |

## 4. Cómo funciona 🔍

```mermaid
flowchart LR
  N["Navegador<br/>TypeScript + Materialize"] -->|"HTTP + JSON"| B["Backend<br/>Node.js + Express"]
  B -->|"SQL"| D[("MySQL")]
```

- **Frontend:** es una *Single Page Application*. La página se carga una vez y las tarjetas se generan con **TypeScript** (`src/frontend/ts`) usando componentes de **Materialize**. Se comunica con el backend mediante **`XMLHttpRequest`** y **JSON**.
- **Backend:** **Node.js con Express** (`src/backend/index.js`). Valida los datos, consulta **MySQL** con consultas parametrizadas y responde en JSON con el código HTTP adecuado.
- **Docker Compose** levanta todo con un solo comando: el compilador de TypeScript, el backend, MySQL, phpMyAdmin y el broker MQTT de la funcionalidad adicional.

### API

| Método | Ruta | Cuerpo de ejemplo | Respuesta |
|---|---|---|---|
| `GET` | `/devices/` | — | `200` con la lista |
| `POST` | `/devices/` | `{"name":"Luz","description":"Sala","type":1,"state":65}` | `201` con el dispositivo creado |
| `PUT` | `/devices/:id` | `{"name":"Luz","description":"Oficina","type":0,"state":1}` | `200` · `404` si no existe |
| `POST` | `/devices/:id/state` | `{"state":65}` | `200` · `404` si no existe |
| `DELETE` | `/devices/:id` | — | `204` · `404` si no existe |

Si los datos no son válidos (por ejemplo, un estado fuera de rango), la respuesta es `400` con un campo `mensaje` que explica el error.

## 5. Funcionalidad adicional: ESP32 💡

Además de lo pedido, el tablero puede encender y regular un **LED real conectado a un ESP32** por Wi-Fi (MQTT). **Es opcional:** no hace falta ninguna placa para evaluar el trabajo. La guía paso a paso está en **[README-ESP32.md](README-ESP32.md)**.

## Tecnologías 🛠️

[Docker](https://www.docker.com/) · [Node.js](https://nodejs.org/es/) + [Express](https://expressjs.com/) · [MySQL 5.7](https://www.mysql.com/) · [phpMyAdmin](https://www.phpmyadmin.net/) · [TypeScript](https://www.typescriptlang.org/) · [Materialize](https://materializecss.com/) · Extra: [EMQX](https://www.emqx.io/), [ESP-IDF](https://docs.espressif.com/projects/esp-idf/) y ESP32.

## Autores 👥

* **Trabajo final:** Nino Luis García Salazar.
* **Plantilla base** de Goto IoT: [Agustin Bassi](https://github.com/agustinBassi), [Ernesto Giggliotti](https://github.com/ernesto-g) y [Brian Ducca](https://github.com/brianducca).

## Licencia 📄

[MIT](https://choosealicense.com/licenses/mit/). Ver el archivo [LICENSE](LICENSE).

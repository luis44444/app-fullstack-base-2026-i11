Funcionalidad adicional: control de un LED real con ESP32
=========================================================

Esta guía explica, paso a paso, cómo conectar una placa **ESP32** al tablero «Mi casa» para que una tarjeta del navegador encienda, apague o regule el brillo de un **LED real**.

> **Es opcional.** No forma parte de lo pedido en el trabajo final y no hace falta para evaluarlo. El tablero funciona completo sin placas con `docker-compose up` (ver [README.md](README.md)). Si no tienes una placa, puedes probar el mismo recorrido con el [simulador](#4-probar-sin-placa-simulador).

## ¿Cómo funciona?

```mermaid
flowchart LR
  N["Navegador<br/>tarjeta vinculada"] -->|"HTTP"| B["Backend<br/>Node.js"]
  B -->|"orden MQTT"| M["Broker EMQX<br/>puerto 1883"]
  M -->|"Wi-Fi"| E["ESP32"]
  E -->|"PWM"| L["LED"]
  E -->|"confirmación y telemetría"| M --> B
```

1. El usuario acciona una tarjeta **vinculada** a una placa.
2. El backend traduce el estado a un porcentaje de brillo (0 a 100 %) y publica una orden por **MQTT** en el tema `home/<serie>/set`.
3. El ESP32, conectado por Wi-Fi al broker, aplica el brillo al LED mediante **PWM** y responde con una confirmación.
4. Cada 4 segundos la placa informa su estado. El tablero muestra si está **Conectado** y si la última orden fue **confirmada**.

Una tarjeta no vinculada sigue funcionando como siempre: guarda su estado solo en MySQL.

## 1. Qué se necesita

**Hardware**

| Elemento | Detalle |
|---|---|
| Placa **ESP32 clásica** | Por ejemplo, DOIT ESP32 DevKit V1 (flash de 4 MB). **No** sirve este firmware para ESP32-C3, C6 ni S3. |
| Cable **USB de datos** | Algunos cables solo cargan. Si Windows no detecta la placa, probar otro cable. |
| LED | El LED azul integrado del DevKit V1 (GPIO 2) alcanza para la demostración. Para un LED externo: GPIO → resistencia de 220 a 330 Ω → LED → GND. |

**Software (en una PC con Windows 10 u 11)**

| Elemento | Para qué |
|---|---|
| Docker Desktop | Ejecuta la plataforma y compila el firmware sin instalar el SDK de Espressif. |
| Python 3 con el lanzador `py` ([python.org](https://www.python.org/downloads/)) | El script instala solo `esptool` para grabar la placa. |
| Controlador USB-serie de la placa | Suele ser **CP210x** o **CH340**, según el modelo. |
| PowerShell | Viene incluido en Windows. |

**Red**

- Una red **Wi-Fi de 2,4 GHz**. El ESP32 no se conecta a redes de 5 GHz.
- La **PC y el ESP32 en la misma red**, y que esa red permita la comunicación entre equipos. Algunas redes públicas, institucionales o de hotspot aíslan a los clientes.
- En Windows, la red marcada como **Privada**. Si el firewall bloquea la conexión, permitir el puerto TCP **1883** en redes privadas. No hace falta desactivar el firewall.

## 2. Paso a paso para registrar una placa

Todos los comandos se ejecutan en **PowerShell**, desde la carpeta raíz del proyecto.

### Paso 1: levantar la plataforma

```powershell
docker-compose up -d
docker compose ps
```

Esperar a que `node-backend` figure como `healthy`. El tablero debe abrir en [http://localhost:8000](http://localhost:8000).

### Paso 2: conectar la placa por USB

Conectar el ESP32 con el cable de datos y comprobar en qué puerto COM aparece:

```powershell
[System.IO.Ports.SerialPort]::GetPortNames()
```

Debe aparecer algo como `COM5`. Cerrar cualquier programa que esté usando ese puerto (monitor serie, Arduino IDE, etc.).

### Paso 3: revisar la red detectada (opcional, no cambia nada)

```powershell
.\aprovisionar-esp32.ps1 -VerRed
```

Muestra la red Wi-Fi de la PC y la **IP de la PC** que usará la placa para conectarse al broker:

```text
Wi-Fi del PC: MiCasa | IPv4 del PC para MQTT: 192.168.1.34
```

Esa IP es la de **la PC**, no la del router ni la del ESP32.

### Paso 4: registrar y programar la placa

```powershell
.\aprovisionar-esp32.ps1
```

Si hay más de un puerto COM, indicar el de la placa con `-Port COM5`. Si Windows bloquea la ejecución de scripts, usar esta variante, que solo aplica a esa ejecución:

```powershell
powershell -NoProfile -ExecutionPolicy RemoteSigned -File .\aprovisionar-esp32.ps1 -Port COM5
```

El script hace preguntas. Qué responder en cada una:

| El script pregunta… | Qué responder |
|---|---|
| `M = manual, C = cancelar, D = usar red detectada (MQTT 1883, GPIO 2) [Enter = D]` | **Enter** para usar la red y la IP detectadas. **M** para escribirlas a mano. |
| `Clave Wi-Fi (Enter para red abierta)` | La contraseña del Wi-Fi. No se muestra al escribir. |
| *(solo en modo manual)* `SSID Wi-Fi de 2,4 GHz` | El nombre de la red. |
| *(solo en modo manual)* `IPv4 LAN o nombre del PC accesible desde la placa` | La IP de la PC del paso 3, por ejemplo `192.168.1.34`. |
| *(solo en modo manual)* `Puerto MQTT` | Enter (1883). |
| *(solo en modo manual)* `GPIO PWM` | Enter (2, LED integrado) o el pin del LED externo. |
| `Para conservar la placa heredada escribe su serie…` *(solo si existe un `.env` antiguo)* | **Enter** para una placa nueva. |

Después, el script trabaja solo:

1. Lee la **MAC** de la placa por USB y la registra en la plataforma. Muestra la **serie** asignada, por ejemplo `Equipo ESP32-A1B2C3D4E5F6 registrado para COM5.` Conviene rotular la placa con esa serie.
2. **Compila el firmware** en Docker con los datos de la red. La primera vez descarga la imagen de ESP-IDF (varios GB) y tarda bastante.
3. **Graba la placa** por USB. No desconectar el cable. La grabación terminó bien cuando aparece `Hash of data verified`.
4. Espera hasta unos 50 segundos a que la placa se conecte por Wi-Fi y MQTT.

El proceso terminó bien cuando aparece:

```text
Validado: ESP32-A1B2C3D4E5F6 conectado. Selecciónalo en http://localhost:8000/ al editar la tarjeta.
```

### Paso 5: vincular la placa a una tarjeta

1. En el tablero, el panel **LED del laboratorio** debe mostrar la serie como **Conectado**.
2. En una tarjeta, pulsar **Editar** (o **Agregar dispositivo** para una nueva).
3. Elegir el tipo **Interruptor** o **Porcentaje**. Los tipos ventilador y tono no admiten placa.
4. En **Equipo vinculado**, seleccionar `ESP32 · <serie>` y pulsar **Guardar**.
5. Accionar la tarjeta. El LED debe cambiar y la tarjeta debe mostrar **Orden confirmada**.

Para desvincular, editar la tarjeta, elegir **Virtual (sin vincular)** y guardar.

## 3. Uso diario

- **Misma PC, misma red:** ejecutar `docker-compose up` y alimentar la placa. **No hace falta volver a programarla.**
- **Cambió el Wi-Fi, la contraseña o la IP de la PC:** el firmware tiene esos datos grabados. Volver a programar la placa con:

  ```powershell
  .\aprovisionar-esp32.ps1 -Port COM5 -ConfigurarRed
  ```

- **Segunda placa:** conectarla y repetir el paso 4. Recibe su propia serie y su propia clave.
- **Control directo:** el panel **LED del laboratorio** permite probar una placa sin vincularla a una tarjeta: interruptor, intensidad o niveles 0, 33, 67 y 100 %.

> Al reiniciar, la placa arranca con el LED apagado. No recupera el último brillo.

## 4. Probar sin placa (simulador)

El simulador es un cliente MQTT que imita a una placa y permite probar todo el recorrido sin hardware:

```powershell
docker compose --profile simulador up -d --build
```

En el panel **LED del laboratorio** aparece **Simulador**, y al editar una tarjeta se puede vincular como **Simulador · sim-led**. Para una prueba automática de órdenes y confirmaciones:

```powershell
.\scripts\verificar.ps1
```

Para detenerlo: `docker compose --profile simulador stop simulador`.

## 5. Problemas frecuentes

| Síntoma | Qué revisar |
|---|---|
| No aparece ningún puerto COM | Cable de datos, controlador CP210x o CH340, otro puerto USB. |
| `No se pudo leer un ESP32 clásico en el COM elegido` | Monitor serie abierto, placa de otro modelo (C3, C6, S3). En algunas placas hay que mantener pulsado **BOOT** al iniciar la grabación. |
| `USB completado. Falta telemetría nueva…` | La placa se grabó pero no llega al broker. Revisar que el Wi-Fi sea de 2,4 GHz, la contraseña, la IP de la PC (`-VerRed`), que la red sea Privada y que no aísle a los clientes. Repetir con `-ConfigurarRed`. |
| La tarjeta dice **Desconectado** después de cambiar de red | La IP de la PC cambió. Volver a programar con `-ConfigurarRed`. |
| **Conectado** pero el LED no responde | Revisar el GPIO elegido, la polaridad del LED y la resistencia. |
| La placa aparece en gris al vincular | Ya está vinculada a otra tarjeta: primero desvincularla allí. |

Para ver la salida serie de la placa (a 115200 baudios):

```powershell
.\.venv-flash\Scripts\python.exe -m serial.tools.miniterm COM5 115200
```

Salir con `Ctrl+]`.

## 6. Referencia técnica

### Endpoints adicionales

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /iot/devices` | — | `200` con la lista de placas: serie, conexión, brillo deseado y reportado, estado de la última orden. Sin contraseñas ni MAC. |
| `POST /iot/<serie>/pwm` | `{"pwm": 65}` | `202 {"seq": 7, "pwm": 65}` si la orden se envió. `503` si la placa está desconectada, `409` si hay una orden pendiente. |
| `POST /devices/:id/state` en una tarjeta vinculada | `{"state": 1}` | `202`. El interruptor envía 0 o 100 % y el porcentaje envía su valor. |

### Temas MQTT

| Tema | Sentido | Contenido |
|---|---|---|
| `home/<serie>/set` | Backend → placa | Orden con número de secuencia y brillo. |
| `home/<serie>/state` | Placa → backend | Confirmación de la orden aplicada. |
| `home/<serie>/telemetry` | Placa → backend | Brillo, tiempo encendida e intensidad de señal Wi-Fi, cada 4 s. |
| `home/<serie>/status` | Placa o broker → backend | `{"online": true/false}`. |

Cada placa se autentica en el broker con su serie y una clave propia. Las reglas de `mqtt/acl.conf` solo le permiten leer y escribir en sus propios temas.

### Archivos

| Archivo | Contenido |
|---|---|
| `firmware/esp32/main/led.c` | Programa del ESP32: Wi-Fi, MQTT y PWM del LED. |
| `aprovisionar-esp32.ps1`, `scripts/` | Registro, compilación y grabación por USB, y pruebas. |
| `src/backend/iot.js`, `registro-iot.js`, `admin-iot.js` | Cliente MQTT del backend, autenticación y registro de placas. |
| `src/backend/simulador.js` | Simulador de placa. |
| `mqtt/emqx.conf`, `mqtt/acl.conf` | Configuración y permisos del broker. |
| [doc/registro-esp32.md](doc/registro-esp32.md) | Informe técnico de diseño y pruebas del registro de placas. |

### Seguridad

- La carpeta `.iot-local/` guarda la configuración de cada placa, **incluidas las contraseñas del Wi-Fi y de MQTT**. Está excluida de Git: no compartirla ni subirla.
- Lo mismo aplica a `.env`, si existe.
- La comunicación usa HTTP y MQTT sin cifrar. Es una demostración para una red de confianza, no para Internet.

Funcionalidad adicional: control de un LED real con ESP32
=========================================================

Esta guía explica cómo conectar una placa **ESP32** al tablero «Mi casa» para que una tarjeta del navegador encienda, apague o regule el brillo de un **LED real**.

> **Es opcional.** No forma parte de lo pedido en el trabajo final. El tablero funciona completo sin placas (ver [README.md](README.md)). Sin placa también se puede probar con el [simulador](#8-probar-sin-placa-simulador).

## Resumen rápido ⚡

Con la plataforma ya iniciada (`docker-compose up -d`) y la placa conectada por USB, **un solo comando** registra, configura, programa y valida la placa. Se ejecuta en PowerShell, desde la carpeta del proyecto:

```powershell
powershell -ExecutionPolicy Bypass -File .\aprovisionar-esp32.ps1
```

El script pide solo la **clave del Wi-Fi**: el resto lo detecta solo. Al final debe aparecer `Validado: ESP32-… conectado`. El detalle de cada paso está a continuación.

## 1. Qué se necesita

| Elemento | Detalle |
|---|---|
| Placa **ESP32 clásica** | Por ejemplo, ESP32 DevKit V1. **No** sirve para ESP32-C3, C6 ni S3. |
| Cable **USB de datos** | Algunos cables solo cargan. Si Windows no detecta la placa, probar otro. |
| **LED** y resistencia de **220 a 330 Ω** | Ver el paso 2. |
| PC con **Windows 10 u 11** | El script de programación usa PowerShell. |
| **Docker Desktop** | Ejecuta la plataforma y compila el firmware. No hace falta instalar el SDK de Espressif. |
| **Python 3** ([python.org](https://www.python.org/downloads/)) | El script lo usa para grabar la placa. Instalarlo con la opción «py launcher». |
| Controlador USB de la placa | **CP210x** o **CH340**, según el modelo. Si no aparece ningún puerto COM, instalarlo. |
| Una red **Wi-Fi de 2,4 GHz** | El ESP32 no funciona con redes de 5 GHz. **La PC y la placa deben estar en la misma red.** Si la red de casa o de la universidad no funciona, usar el Wi-Fi del celular ([paso 5](#5-si-el-wi-fi-no-funciona-usar-el-celular)). |

## 2. Conectar el LED

El firmware controla el pin **GPIO 2**, rotulado **D2** en la placa. Muchas placas no traen LED propio en ese pin, así que conviene conectar uno externo:

```text
D2 ──[ resistencia 220 a 330 Ω ]──► pata LARGA del LED (+)
GND ◄──────────────────────────────── pata CORTA del LED (−, lado plano)
```

Hacer la conexión con la placa **desconectada** del USB. La resistencia es obligatoria para no dañar el LED ni el pin.

## 3. Programar la placa

Todos los comandos se ejecutan en **PowerShell** desde la carpeta del proyecto. En VS Code sirve la terminal integrada (``Ctrl+` ``).

**Paso 1: iniciar la plataforma** (si no está iniciada):

```powershell
docker-compose up -d
```

**Paso 2: conectar la placa por USB.** Cerrar cualquier programa que use el puerto (monitor serie, Arduino IDE, etc.).

**Paso 3: ejecutar el comando:**

```powershell
powershell -ExecutionPolicy Bypass -File .\aprovisionar-esp32.ps1
```

> `-ExecutionPolicy Bypass` permite ejecutar el script solo esta vez, sin cambiar la configuración de Windows. Si hay más de una placa conectada, se puede indicar el puerto al final: `-Port COM5`.

**Paso 4: responder las preguntas.** Enter acepta el valor que aparece entre corchetes.

El script primero muestra la red que detectó, por ejemplo:

```text
Wi-Fi del PC: MiCasa | IPv4 del PC para MQTT: 192.168.1.34
```

| El script pregunta… | Qué responder |
|---|---|
| `Escribe el COM de la placa` *(solo si hay varias placas USB conectadas; el script muestra el nombre de cada una)* | El puerto de la placa, por ejemplo `COM5`. |
| `M = manual, C = cancelar, D = usar red detectada … [Enter = D]` | **Enter**: usa el Wi-Fi y la IP que detectó. |
| `Clave Wi-Fi (Enter para red abierta)` | **La contraseña del Wi-Fi** al que está conectada la PC. No se ve mientras se escribe. |

Si se elige **M** (manual), el script pregunta además:

| Pregunta | Qué responder |
|---|---|
| `SSID Wi-Fi de 2,4 GHz` | El **nombre del Wi-Fi**, por ejemplo `MiCasa`. |
| `IPv4 LAN o nombre del PC accesible desde la placa` | La **IP de la PC** que mostró el script, por ejemplo `192.168.1.34`. No es la IP del router ni la de la placa. |
| `Puerto MQTT` | Enter (1883). |
| `GPIO PWM` | Enter (2), o el pin donde se conectó el LED. |

**Paso 5: esperar.** El script trabaja solo:

1. Detecta la placa en el puerto USB (por ejemplo `Placa detectada: Silicon Labs CP210x USB to UART Bridge (COM5)`), la reconoce por su MAC y la registra. Indica si es **nueva** o si **ya estaba registrada**.
2. Compila el firmware con los datos del Wi-Fi. **La primera vez descarga la imagen de ESP-IDF (varios GB) y puede tardar 10 minutos o más.** Las siguientes veces es mucho más rápido.
3. Graba la placa por USB. No desconectar el cable.
4. Espera hasta unos 50 segundos a que la placa se conecte por Wi-Fi.

Terminó bien cuando aparece:

```text
Validado: ESP32-A1B2C3D4E5F6 conectado. Selecciónalo en http://localhost:8000/ al editar la tarjeta.
```

## 4. Qué hace el script en cada situación

El mismo comando sirve para todos los casos:

| Situación | Qué hace el script |
|---|---|
| **Placa nueva** | La registra con una serie propia (por ejemplo `ESP32-A1B2C3D4E5F6`) y una clave propia. |
| **Placa ya registrada en esta PC** (por ejemplo, para volver a grabarla) | La reconoce por su MAC: **conserva su serie y su tarjeta vinculada**. No crea un duplicado. |
| **Cambió el Wi-Fi o la IP de la PC** | Avisa que la red cambió y ofrece usar la nueva (**D**) y pide la clave. |
| **Placa dada de baja** con `scripts\revocar-equipo.ps1` | La registra de nuevo con **otra serie**. Hay que volver a vincularla a su tarjeta. |
| **Placa registrada, pero se borró la carpeta `.iot-local`** | Avisa y pregunta. Con **S**, la registra con otra serie y da de baja la anterior. Con **N**, no cambia nada. |
| **Docker cerrado, plataforma sin iniciar o falta Python** | Se detiene antes de tocar la placa y dice qué hacer. |
| **Varias placas** | Se programa una por vez, con el mismo comando. Cada una recibe su propia serie. |

## 5. Si el Wi-Fi no funciona: usar el celular

Las redes de universidades, oficinas y algunos routers de casa **impiden que los equipos se comuniquen entre sí**, o solo emiten en 5 GHz. En ese caso la placa se graba, pero no se conecta. La solución más simple es crear una red con el celular:

1. **Activar la zona Wi-Fi (hotspot) del celular** en **2,4 GHz**:
   - **Android:** *Ajustes → Zona Wi-Fi / Anclaje a red → Banda de AP → 2,4 GHz*.
   - **iPhone:** *Ajustes → Compartir Internet*, activar **Maximizar compatibilidad**.

   Anotar el **nombre** y la **contraseña** de esa red.
2. **Conectar la PC a esa red Wi-Fi.** Si Windows pregunta, marcarla como red **privada** (ver más abajo).
3. **Repetir el comando** del paso 3. El script detecta la red nueva: elegir **D** y escribir **la contraseña del hotspot del celular**.

La placa queda grabada con esa red: cada vez que se use, el celular debe tener la zona Wi-Fi activada y la PC debe estar conectada a ella.

**Red privada en Windows:** *Configuración → Red e Internet → Wi-Fi → (nombre de la red) → Tipo de perfil de red → **Privada***. En una red **pública**, el firewall de Windows puede bloquear la conexión de la placa.

## 6. Vincular la placa a una tarjeta y probar

1. Abrir [http://localhost:8000/](http://localhost:8000/). En el panel **LED del laboratorio** debe aparecer la serie como **Conectado**.
2. En una tarjeta, pulsar **Editar** (o **Agregar dispositivo** para una nueva).
3. Elegir el tipo **Interruptor** o **Porcentaje**. Los tipos ventilador y modo de luz no admiten placa.
4. En **Equipo vinculado**, elegir `ESP32 · <serie>` y pulsar **Guardar cambios**.
5. Accionar la tarjeta: **el LED debe encenderse** y la tarjeta debe mostrar **Orden confirmada**.

Para desvincular la placa, editar la tarjeta, elegir **Virtual (sin vincular)** y guardar.

**Comprobar el estado de todas las placas** (en PowerShell):

```powershell
Invoke-RestMethod 'http://localhost:8000/iot/devices' | Format-Table device, linkedName, online, orden, desired, reported -AutoSize
```

| Columna | Está bien si… |
|---|---|
| `online` | dice **True**: la placa está conectada. |
| `orden` | dice **confirmada**: la placa aplicó la última orden. |
| `desired` y `reported` | tienen el **mismo número**: el brillo pedido es el que tiene el LED. |

> Si la tabla muestra `confirmada` y el mismo número en `desired` y `reported`, pero el LED no enciende, el problema está en el cableado: revisar que el LED esté en **D2** y su polaridad.

## 7. Uso diario

- **Misma PC y misma red:** ejecutar `docker-compose up -d` y alimentar la placa. **No hace falta volver a programarla.**
- **Cambió el Wi-Fi, la clave o la IP de la PC:** la placa tiene esos datos grabados. Conectarla por USB y repetir el comando del paso 3. Para escribir todos los datos a mano, agregar `-ConfigurarRed` al final.
- **Al reiniciarse o reconectarse, la placa recupera el último brillo pedido:** la plataforma se lo reenvía en cuanto vuelve a conectarse.
- El panel **LED del laboratorio** permite probar una placa sin vincularla a una tarjeta.

## 8. Probar sin placa (simulador)

El simulador es un programa que imita a una placa y permite probar todo el recorrido sin hardware:

```powershell
docker compose --profile simulador up -d --build
```

En el panel **LED del laboratorio** aparece **Simulador**, y al editar una tarjeta se puede vincular como **Simulador · sim-led**. Para una prueba automática:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verificar.ps1
```

Para detenerlo: `docker compose --profile simulador stop simulador`.

## 9. Problemas frecuentes

| Síntoma | Qué hacer |
|---|---|
| `la ejecución de scripts está deshabilitada en este sistema` | Usar el comando completo del paso 3, que empieza con `powershell -ExecutionPolicy Bypass`. |
| `Docker Desktop no está abierto` o `La plataforma no está iniciada` | Abrir Docker Desktop y ejecutar `docker-compose up -d`. Esperar un minuto y repetir. |
| `No se detecta ninguna placa por USB` | Probar otro cable (algunos solo cargan) u otro puerto USB. Los puertos Bluetooth se ignoran. |
| `Windows detecta la placa (…), pero le falta el controlador` | Instalar el controlador **CP210x** o **CH340**, según indique el nombre, y volver a conectar la placa. |
| `No se pudo leer un ESP32 clásico en el COM elegido` | Cerrar el monitor serie o Arduino IDE. Si persiste, mantener pulsado el botón **BOOT** de la placa al iniciar el comando. Comprobar que la placa sea un ESP32 clásico. |
| `La placa … se grabó, pero no llegó a conectarse` | Comprobar que el Wi-Fi sea de 2,4 GHz, la contraseña y que la red de Windows sea **Privada**. Si sigue sin conectarse, usar el celular ([paso 5](#5-si-el-wi-fi-no-funciona-usar-el-celular)). |
| La tarjeta dice **Desconectado** después de cambiar de red | La IP de la PC cambió. Repetir el comando del paso 3. |
| **Conectado** y **Orden confirmada**, pero el LED no enciende | Cableado: el LED debe estar en **D2**, con la pata larga hacia la resistencia. |
| La placa aparece en gris al vincular | Ya está vinculada a otra tarjeta: primero desvincularla allí. |

Para ver lo que informa la placa por USB (a 115200 baudios), cambiando `COM5` por su puerto:

```powershell
.\.venv-flash\Scripts\python.exe -m serial.tools.miniterm COM5 115200
```

Salir con `Ctrl+]`.

## 10. Referencia técnica

### Cómo funciona

```mermaid
flowchart LR
  N["Navegador<br/>tarjeta vinculada"] -->|"HTTP"| B["Backend<br/>Node.js"]
  B -->|"orden MQTT"| M["Broker EMQX<br/>puerto 1883"]
  M -->|"Wi-Fi"| E["ESP32"]
  E -->|"PWM"| L["LED"]
  E -->|"confirmación y telemetría"| M --> B
```

1. El usuario acciona una tarjeta **vinculada** a una placa.
2. El backend traduce el estado a un brillo de 0 a 100 % y publica una orden por **MQTT** en el tema `home/<serie>/set`.
3. El ESP32 aplica el brillo al LED mediante **PWM** y responde con una confirmación.
4. Cada 4 segundos la placa informa su estado. El tablero muestra si está **Conectado** y si la última orden fue **confirmada**.

Una tarjeta no vinculada funciona como siempre: guarda su estado solo en MySQL.

### Endpoints adicionales

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /iot/devices` | — | `200` con la lista de placas: serie, conexión, brillo deseado y reportado, y estado de la última orden. Sin contraseñas ni MAC. |
| `POST /iot/<serie>/pwm` | `{"pwm": 65}` | `202 {"seq": 7, "pwm": 65}` si la orden se envió. `503` si la placa está desconectada, `409` si hay una orden pendiente. |
| `POST /devices/:id/state` en una tarjeta vinculada | `{"state": 1}` | `202`. El interruptor envía 0 o 100 % y el porcentaje envía su valor. |

### Temas MQTT

| Tema | Sentido | Contenido |
|---|---|---|
| `home/<serie>/set` | Backend → placa | Orden con número de secuencia y brillo. |
| `home/<serie>/state` | Placa → backend | Confirmación de la orden aplicada. |
| `home/<serie>/telemetry` | Placa → backend | Brillo, tiempo encendida e intensidad de la señal Wi-Fi, cada 4 s. |
| `home/<serie>/status` | Placa o broker → backend | `{"online": true/false}`. |

Cada placa se autentica en el broker con su serie y una clave propia. Las reglas de `mqtt/acl.conf` solo le permiten leer y escribir en sus propios temas.

### Archivos

| Archivo | Contenido |
|---|---|
| `aprovisionar-esp32.ps1` | Comando único: registro, compilación, grabación y validación de la placa. |
| `scripts/revocar-equipo.ps1` | Da de baja una placa: `powershell -ExecutionPolicy Bypass -File .\scripts\revocar-equipo.ps1 -Serial <serie>`. |
| `firmware/esp32/main/led.c` | Programa del ESP32: Wi-Fi, MQTT y PWM del LED. |
| `src/backend/iot.js`, `registro-iot.js`, `admin-iot.js` | Cliente MQTT del backend, autenticación y registro de placas. |
| `src/backend/simulador.js` | Simulador de placa. |
| `mqtt/emqx.conf`, `mqtt/acl.conf` | Configuración y permisos del broker. |
| `scripts/pruebas/registro.ps1` | Prueba automática del registro de placas, en un entorno Docker aislado. |
| [doc/registro-esp32.md](doc/registro-esp32.md) | Informe técnico de diseño y pruebas del registro de placas. |

### Seguridad

- La carpeta `.iot-local/` guarda la configuración de cada placa, **incluidas las contraseñas del Wi-Fi y de MQTT**. Está excluida de Git: no compartirla ni subirla. Si se cambia de PC, copiarla junto con el proyecto para conservar las series de las placas.
- Lo mismo aplica a `.env`, si existe.
- La comunicación usa HTTP y MQTT sin cifrar. Es una demostración para una red de confianza, no para Internet.

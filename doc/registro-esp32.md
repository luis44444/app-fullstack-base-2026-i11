# Informe técnico para revisión docente: registro y aprovisionamiento de placas

## Resultado y alcance

Una tarjeta representa una función de la vivienda; un registro de hardware representa una placa. Una serie puede recibir telemetría antes de vincularse a una tarjeta. La instalación admite una cantidad variable de equipos en MySQL. La demostración conserva una salida PWM por ESP32 clásico. La ejecución del tablero está en el [README principal](../README.md) y el paso a paso para registrar placas en [README-ESP32.md](../README-ESP32.md).

## Diagnóstico y decisiones

| Pregunta | Hallazgo y decisión |
| --- | --- |
| ¿Qué había? | CRUD HTTP, frontend TypeScript/Materialize, tarjetas virtuales, relación única opcional con hardware, selector, MySQL, MQTT con EMQX y ACL, PWM, confirmaciones, reconexión, simulador y herramientas de compilación y flash. |
| ¿Por qué aparecía una sola placa? | El selector leía los reportes del servidor. En `iot.js` había un arreglo con un único ID de placa leído del entorno y el ID fijo del simulador. Ese mismo arreglo filtraba reportes, comandos y vínculos. El broker ya aceptaba tópicos parametrizados. |
| ¿Cómo se autenticaba? | El backend comparaba contra un mapa de tres secretos de entorno. Aplicaba SHA-256 para la comparación de tiempo constante, pero los valores de referencia permanecían en claro en el entorno. No existía un inventario con estado de baja por placa. |
| ¿Qué cambia para N placas? | La parte MQTT y el firmware ya aceptaban identidad por configuración. Los cambios importantes son el catálogo, la validación en el servidor, la provisión por USB y la gestión de fallos al reintentar. Se conservan los tópicos y el protocolo del firmware. |
| ¿Otra tabla? | Se añade `IoTDevices` para identidad, credencial y baja. `LedIoT` sigue describiendo la última comunicación y orden. Separarlas evita mezclar material de autenticación con las consultas del dashboard. |
| ¿Quién crea cada valor? | MySQL asigna el ID numérico. Node genera una serie pública aleatoria con prefijo ESP32 y restricción única. PowerShell crea 32 bytes aleatorios de contraseña y los conserva antes de registrar la MAC. Así un corte entre registro y respuesta permite repetir la solicitud con el mismo secreto. MySQL guarda una sal de 16 bytes y un verificador scrypt de 32 bytes. |
| ¿Qué autentica? | El identificador de cliente y el usuario MQTT deben coincidir exactamente con la serie. El secreto individual acredita el acceso. La MAC permite recuperar el mismo registro durante la provisión local. La lectura o copia de una MAC por sí sola no autoriza una conexión ni una reprogramación reconocida por el backend. |
| ¿Compilación individual o NVS? | Se eligió la alternativa A. Los parámetros ya existen en Kconfig y la compilación individual los inyecta sin editar C. Cada MAC tiene su propio directorio de compilación. Una partición individual con firmware común reduciría tiempo y disco con muchas placas, pero exigiría acordar un formato, su actualización y compatibilidad con las placas existentes. |
| ¿Cómo se limita el alta? | PowerShell llama a una CLI dentro de `node-backend` mediante `docker compose exec -T`. La CLI entrega JSON por stdin a un servicio que escucha exclusivamente en el loopback de ese contenedor. Tener acceso administrativo a Docker delimita esta operación. El navegador solo accede al catálogo y los controles del laboratorio. |
| ¿Son viables dos comandos? | Sí, con Docker Desktop y Python 3 con `py`. El primero levanta la aplicación. El segundo propone el SSID y la IPv4 del adaptador Wi-Fi, solicita la clave en el primer uso, registra, compila en Docker, graba desde Windows y espera una nueva sesión MQTT. Se puede configurar manualmente si falta algún dato. |
| ¿Cómo se detectan cambios de red? | `scripts/red-esp32.ps1` cruza el GUID de la interfaz de `netsh wlan show interfaces` con la IPv4 del mismo adaptador. `-VerRed` consulta el PC sin acceder al USB. La selección explícita protege frente a cambios de IP, de SSID o datos ambiguos. `scripts/pruebas/red.ps1` comprueba esas decisiones sin hardware. |
| ¿Qué se aplaza? | Certificados individuales, TLS, QR, NVS de fábrica, múltiples canales y recuperación/rotación de credenciales. El botón «Identificar» implicaría cambiar el firmware desplegado y coordinar parpadeo, reportes y órdenes concurrentes; para esta etapa se puede rotular la placa con la serie que imprime el script. No se introducen cuentas humanas ni WebSockets. |

Las marcas de clase y minuto usadas como motivación provienen del texto de la consulta. El esquema, los scripts y los resultados de pruebas se contrastaron con el repositorio; el informe no verifica las grabaciones de los cursos.

## Datos y migración

- `Devices` conserva el ID interno y los datos de cada tarjeta. `iotDevice` mantiene la serie o NULL, con restricción única. Cambiar nombre o equipo conserva el ID. La vinculación valida en una transacción que el equipo está habilitado.
- `IoTDevices` contiene `id`, `serial` única con comparación sensible a mayúsculas, `macAddress` única opcional, `model`, `simulated`, `passwordHash`, `enabled`, `createdAt` y `revokedAt`. La última comunicación permanece en `LedIoT.lastSeen`.
- La inicialización se puede repetir. Importa la identidad configurada en el entorno antiguo con su credencial original, preserva el simulador, crea el registro de estado de las altas nuevas y conserva el historial existente. Una identidad histórica sin credencial disponible queda deshabilitada. Si se restaura el entorno heredado, puede importarse su verificador; una revocación explícita sigue vigente.
- Revocar deshabilita y libera la tarjeta en la misma transacción. El comando administrativo expulsa también al cliente del broker. Si EMQX está caído o el comando se interrumpe después de la transacción, la baja queda guardada; repetir el comando completa la expulsión. El backend filtra equipos deshabilitados tanto para enviar como para admitir reportes.
- El reemplazo solo cambia la serie asociada a la tarjeta. Una confirmación retrasada de la placa anterior corresponde únicamente a su propio registro. El nivel de brillo de la nueva tarjeta se obtiene del reporte del nuevo equipo. Si se desea retirar definitivamente la anterior, hay que revocarla.

## Interfaces y archivos

| Área | Archivos y cambios |
| --- | --- |
| Registro y API | Nuevos `src/backend/registro-iot.js` y `admin-iot.js`. Modificados `iot.js` e `index.js`. `GET /iot/devices` y el compatible `GET /iot` devuelven serie, ID, disponibilidad, vínculo y reportes públicos. Las rutas existentes de tarjetas siguen funcionando. El registro, la baja y la consulta de sesión se tramitan por `POST /admin` en el puerto privado 3002, sin publicación al host. |
| MQTT | La autenticación HTTP interna de EMQX consulta MySQL a través de Express. Las reglas existentes de `mqtt/acl.conf` restringen cada equipo a su serie. Siguen `home/{serie}/set`, `state`, `telemetry` y `status`. Se conservan QoS 1 en órdenes y confirmaciones, vencimiento, comprobación de sesión, secuencia, Last Will y comandos sin retención. |
| Simulador y Compose | `docker-compose.yml`, `src/backend/simulador.js`, nuevo `secreto-simulador.js`. El simulador puede ejecutarse con otra identidad registrada para las pruebas. En un clon limpio el backend y el simulador comparten únicamente la clave de servicio del simulador mediante un volumen; el montaje del simulador es de solo lectura. El backend espera a MySQL, el simulador espera la comprobación de salud del backend y phpMyAdmin se publica en loopback. |
| Interfaz | `src/frontend/ts/vistaDispositivos.ts` y `ledIoT.ts`. Consulta al cargar y periódicamente por AJAX, nueva consulta al abrir el formulario y lectura de vínculos desde el servidor. La opción seleccionada se conserva durante la actualización. Se bloquean equipos ocupados por otra tarjeta. |
| USB y configuración | Nuevo `aprovisionar-esp32.ps1`, utilidades `scripts/usb.ps1`, baja `scripts/revocar-equipo.ps1`. Se reutiliza la escritura del manifiesto de ESP-IDF desde `scripts/programar.ps1`. `scripts/iniciar.ps1` conserva su parámetro de simulación. `.env.example` documenta la compatibilidad anterior y `.gitignore` excluye perfiles y artefactos individuales. |
| Entrega y pruebas | README.md, README-ESP32.md, este informe y `scripts/pruebas/{registro.ps1,registro.js,compose.yml}`. |

## Pruebas de aceptación

La batería reutilizable se ejecuta desde la raíz con `powershell -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\pruebas\registro.ps1`. Utiliza un proyecto Docker separado, una base propia y credenciales de prueba generadas en memoria. Detiene sus servicios al finalizar y conserva el volumen aislado para repetir la prueba de persistencia.

| Pruebas de la propuesta | Verificación |
| --- | --- |
| 1–3. Instalación, actualización y CRUD | Arranque con MySQL de prueba limpio, EMQX, backend y simulador. Comprobación del CRUD virtual. Actualización de la instalación existente sin borrar datos: diez tarjetas con los mismos IDs; la tarjeta 2, «Lampara 2», conservó el vínculo con `esp32-led` y sus valores de secuencia/reporte. El autenticador siguió aceptando la credencial heredada. |
| 4–7, 14. Primera placa, segunda, simultaneidad, claves y reintento | **Simulado.** Dos MAC y dos secretos distintos, dos series, sesiones concurrentes y telemetría de ambos. Reintentar con la misma MAC y el mismo secreto recuperó el ID; una clave distinta fue rechazada. Esto verifica el registro, no dos conexiones USB físicas. |
| 8–13, 18. Selector, vínculos, independencia y reemplazo | Pruebas de API con dos tarjetas. Orden al equipo A confirmada al 65 % sin cambiar secuencia ni reporte de B. Duplicado rechazado con 409, desvinculación y eliminación liberando equipo, reemplazo conservando tarjeta. En Chrome se verificó la consulta al abrir el formulario, serie libre, serie ocupada bloqueada, simulador y selección actual al editar. |
| 15–17. Autenticación, ACL y baja | Rechazo MQTT de contraseña incorrecta. El cliente A no recibió telemetría de B aunque solicitó ese tópico; sí pudo usar sus propios tópicos. Comprobación adicional de baja en un simulador conectado mediante el script PowerShell: sesión presente antes, ausente después de la expulsión y del intento de reconexión. |
| 19–20. Persistencia y acuses | Reinicio del backend y MySQL del entorno de pruebas. Persistieron tarjetas, vínculo y secuencia. Se comprobó correlación entre orden aceptada, PWM reportado y secuencia confirmada. |
| Firmware y anfitrión | Compilación con ESP-IDF 5.4.2 y directorio individual: manifiesto, bootloader, tabla de particiones y aplicación generados. Se cotejaron serie de prueba, SSID y GPIO efectivos del SDK. Probada la escritura, sustitución y recuperación de un perfil DPAPI con un secreto ficticio bajo el usuario de Windows. |
| Hardware pendiente | El control físico del LED y la grabación manual por USB habían funcionado en la etapa anterior. En esta revisión no se grabaron dos placas reales ni se ejecutó sobre hardware el recorrido íntegro del nuevo script. Falta comprobar COM, grabación, nueva telemetría y brillo en dos ESP32 clásicos. Una placa C6 requiere otro objetivo y, según la placa, otro controlador de LED. |

## Límites y próxima revisión

Los binarios individuales y los archivos de configuración contienen secretos. La protección DPAPI de los perfiles no cifra los binarios ni protege un PC ya comprometido. El servicio corre con HTTP y MQTT/TCP en una LAN privada. La API del tablero permite controlar y vincular dispositivos a quienes tengan acceso al dashboard; la administración del registro depende del acceso local a Docker. Se mantiene la configuración MySQL de laboratorio del proyecto base. Por estos motivos no se recomienda publicar esta instalación directamente en internet.

La siguiente prueba de mayor valor es incorporar un segundo ESP32 clásico, cortar el USB entre registro y escritura, repetir la operación y verificar la misma serie. Después conviene probar recuperación desde otro PC, copia/restauración de volúmenes y rotación explícita de secretos. Con más placas y actualizaciones frecuentes convendrá medir el tiempo de compilación antes de decidir si se migra a firmware común y NVS.

Referencias técnicas: [configuración de compilación en ESP-IDF](https://docs.espressif.com/projects/esp-idf/en/v5.4.2/esp32/api-guides/build-system.html), [esptool 4 para ESP32](https://docs.espressif.com/projects/esptool/en/release-v4/esp32/esptool/basic-commands.html), [USB/IP en Docker Desktop](https://docs.docker.com/desktop/features/usbip/) y [CLI de EMQX](https://docs.emqx.com/en/emqx/latest/admin/cli.html).

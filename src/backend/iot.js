const mqtt = require('mqtt');
const express = require('express');
const crypto = require('crypto');

module.exports = function iniciarIoT(app, db) {
    const id = process.env.IOT_DEVICE_ID || 'esp32-led';
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(id) || ['sim-led', 'tablero'].includes(id)) {
        throw new Error('IOT_DEVICE_ID inválido');
    }
    const registro = require('./registro-iot')(db);
    const { consulta } = registro;
    const claveBackend = process.env.MQTT_BACKEND_PASSWORD || crypto.randomBytes(32).toString('hex');
    const claveSim = require('./secreto-simulador')(true);
    // Puerto privado de Compose. EMQX consulta aquí durante CONNECT.
    const auth = express();
    auth.use(express.json({ limit: '2kb' }));
    auth.post('/auth', async (req, res) => {
        const { username, clientid, password } = req.body || {};
        let valido = false;
        try {
            if (clientid === username && typeof password === 'string') {
                if (username === 'tablero') {
                    const hash = valor => crypto.createHash('sha256').update(valor).digest();
                    valido = crypto.timingSafeEqual(hash(claveBackend), hash(password));
                } else if (listo && registro.serialValido(username)) {
                    const [row] = await consulta('SELECT passwordHash FROM IoTDevices WHERE serial=? AND enabled=1', [username]);
                    valido = !!row && await registro.coincide(password, row.passwordHash);
                }
            }
        } catch (e) { console.error('Autenticación MQTT:', e.code || e.name); }
        res.json({ result: valido ? 'allow' : 'deny', is_superuser: false });
    });
    auth.listen(3001);
    const vivos = new Map();
    const cliente = mqtt.connect('mqtt://mqtt-broker:1883', {
        username: 'tablero', password: claveBackend, clientId: 'tablero',
        clean: true, queueQoSZero: false, reconnectPeriod: 3000, reconnectOnConnackError: true
    });
    let listo = false;
    cliente.on('error', e => console.warn('MQTT:', e.message));
    cliente.on('close', () => vivos.clear());
    // Al arrancar todo junto, EMQX puede aceptar la conexión antes de cargar acl.conf y
    // rechazar la suscripción (código 128). Sin reintento, el backend nunca recibiría reportes.
    function suscribir() {
        cliente.subscribe(['home/+/telemetry', 'home/+/state', 'home/+/status'], { qos: 1 }, (error, concedidas) => {
            if (!error && concedidas && concedidas.every(c => c.qos <= 2)) return;
            console.warn('MQTT: suscripción rechazada, se reintenta en 3 s.');
            setTimeout(() => { if (cliente.connected) suscribir(); }, 3000);
        });
    }
    cliente.on('connect', suscribir);
    function disponible(device) {
        const vivo = vivos.get(device);
        return cliente.connected && vivo && Date.now() - vivo.recibido < 15000 ? vivo : null;
    }
    async function preparar() {
        try {
            await consulta(`CREATE TABLE IF NOT EXISTS LedIoT (
                device VARCHAR(32) PRIMARY KEY, desired TINYINT UNSIGNED NULL,
                reported TINYINT UNSIGNED NULL, seq INT UNSIGNED NOT NULL DEFAULT 0,
                acknowledged INT UNSIGNED NOT NULL DEFAULT 0, requested DATETIME(3),
                lastSeen DATETIME(3), uptime INT UNSIGNED, rssi SMALLINT
            ) ENGINE=InnoDB`);
            const columnas = await consulta("SHOW COLUMNS FROM Devices LIKE 'iotDevice'");
            if (!columnas.length) {
                await consulta('ALTER TABLE Devices ADD iotDevice VARCHAR(32) DEFAULT NULL UNIQUE');
            }
            await registro.migrar(id, process.env.MQTT_DEVICE_PASSWORD, claveSim);
            listo = true;
            console.log('Base de datos lista. Abre el tablero en http://localhost:8000/');
        } catch (error) {
            console.warn('Preparando LedIoT:', error.message);
            setTimeout(preparar, 3000);
        }
    }
    preparar();
    function entero(n, max) { return Number.isInteger(n) && n >= 0 && n <= max; }
    async function recibir(topic, buf, packet) {
        if (!listo || buf.length > 512 || packet.retain) return;
        const [, device, tipo] = topic.split('/');
        if (!registro.serialValido(device)) return;
        const [equipo] = await consulta('SELECT id FROM IoTDevices WHERE serial=? AND enabled=1', [device]);
        if (!equipo) return;
        let m;
        try { m = JSON.parse(buf); } catch (_) { return; }
        if (!m || typeof m !== 'object') return;
        if (tipo === 'status' && m.online === false) { vivos.delete(device); return; }
        if (typeof m.session !== 'string' || !/^[a-f0-9]{16}$/.test(m.session) ||
            !entero(m.pwm, 100) || !entero(m.uptime, 4294967295)) return;
        let escritura;
        if (tipo === 'telemetry') {
            if (m.rssi !== null && (!Number.isInteger(m.rssi) || m.rssi < -127 || m.rssi > 0)) return;
            const previo = vivos.get(device);
            vivos.set(device, { session: m.session, uptime: m.uptime, recibido: Date.now() });
            escritura = consulta('UPDATE LedIoT SET reported=?, uptime=?, rssi=?, lastSeen=UTC_TIMESTAMP(3) WHERE device=?',
                [m.pwm, m.uptime, m.rssi, device]);
            // Sesión nueva (la placa se reinició o se reconectó): se le reenvía el último brillo pedido.
            if (!previo || previo.session !== m.session) escritura = escritura.then(() => restaurar(device, m.pwm));
        } else if (tipo === 'state' && disponible(device)?.session === m.session && entero(m.seq, 4294967295)) {
            escritura = consulta(`UPDATE LedIoT SET reported=?, acknowledged=seq, lastSeen=UTC_TIMESTAMP(3)
                WHERE device=? AND seq=? AND desired=?`, [m.pwm, device, m.seq, m.pwm]);
        }
        if (escritura) escritura.catch(e => console.error('Guardar reporte MQTT:', e.message));
    }
    cliente.on('message', (...args) => recibir(...args).catch(e => console.error('Recepción MQTT:', e.code || e.name)));
    const sinRespuesta = { status() { return this; }, json() { return this; } };
    async function restaurar(device, actual) {
        const [fila] = await consulta('SELECT desired FROM LedIoT WHERE device=?', [device]);
        if (fila && fila.desired !== null && fila.desired !== actual) await enviarPwm(device, fila.desired, sinRespuesta);
    }
    const ruta = fn => async (req, res) => {
        if (!listo) return res.status(503).json({ mensaje: 'Inicializando la base IoT.' });
        try { await fn(req, res); }
        catch (e) {
            if (e.status) return res.status(e.status).json({ mensaje: e.message });
            console.error('Operación IoT:', e.code || e.name);
            res.status(503).json({ mensaje: 'No se pudo completar la operación IoT.' });
        }
    };
    app.get(['/iot','/iot/devices'], ruta(async (req, res) => {
        const rows = await consulta(`SELECT i.id,i.serial,i.model,i.enabled,i.simulated,d.id AS linkedCard,
            d.name AS linkedName, l.device, desired, reported, seq, acknowledged, uptime, rssi,
            DATE_FORMAT(lastSeen,'%Y-%m-%dT%H:%i:%s.%fZ') AS lastSeen,
            CASE WHEN seq=0 THEN 'sin orden' WHEN seq=acknowledged THEN 'confirmada'
                 WHEN requested > UTC_TIMESTAMP(3) - INTERVAL 12 SECOND THEN 'pendiente'
                 ELSE 'sin confirmar' END AS orden FROM LedIoT l JOIN IoTDevices i ON i.serial=l.device
            LEFT JOIN Devices d ON d.iotDevice=l.device
            WHERE (i.enabled=1 AND (i.simulated=0 OR l.lastSeen IS NOT NULL)) OR d.id IS NOT NULL ORDER BY i.id`);
        res.set('Cache-Control', 'no-store').json(rows.map(row => ({
            ...row, online: Boolean(row.enabled && disponible(row.device)), simulated: Boolean(row.simulated),
            linked: row.linkedCard !== null
        })));
    }));
    async function enviarPwm(device, pwm, res, tarjeta) {
        if (!registro.serialValido(device) || !entero(pwm, 100)) return res.status(400).json({ mensaje: 'PWM o equipo inválido.' });
        const vivo = disponible(device);
        if (!vivo) return res.status(503).json({ mensaje: 'Equipo desconectado.' });
        const filtro = tarjeta ? ' AND EXISTS (SELECT 1 FROM Devices WHERE id=? AND type=? AND iotDevice=LedIoT.device)' : '';
        const parametros = tarjeta ? [pwm, device, tarjeta.id, tarjeta.type] : [pwm, device];
        const cambio = await consulta(`UPDATE LedIoT SET seq=LAST_INSERT_ID(seq+1), desired=?, requested=UTC_TIMESTAMP(3)
            WHERE device=? AND EXISTS (SELECT 1 FROM IoTDevices WHERE serial=LedIoT.device AND enabled=1)
            AND (seq=acknowledged OR requested <= UTC_TIMESTAMP(3) - INTERVAL 12 SECOND)` + filtro, parametros);
        if (!cambio.affectedRows) return res.status(409).json({ mensaje: 'Hay una orden pendiente o cambió la vinculación. Actualiza el tablero.' });
        const seq = cambio.insertId;
        if (disponible(device)?.session !== vivo.session) {
            // La orden no se publicó: se marca como vencida para no bloquear la siguiente durante 12 s.
            await consulta(`UPDATE LedIoT SET requested=UTC_TIMESTAMP(3) - INTERVAL 13 SECOND
                WHERE device=? AND seq=? AND seq<>acknowledged`, [device, seq]);
            return res.status(503).json({ mensaje: 'La sesión MQTT cambió.' });
        }
        const until = vivo.uptime + Math.floor((Date.now() - vivo.recibido) / 1000) + 10;
        cliente.publish('home/' + device + '/set', JSON.stringify({ seq, pwm, session: vivo.session, until }),
            { qos: 1, retain: false }, e => { if (e) console.error('Publicar orden:', e.message); });
        res.status(202).json({ seq, pwm });
    }
    app.post('/iot/:device/pwm', ruta((req, res) => enviarPwm(req.params.device, req.body?.pwm, res)));
    const admin = express();
    admin.use(express.json({ limit: '2kb' }));
    admin.post('/admin', ruta(async (req, res) => {
        const { accion, serial } = req.body;
        if (accion === 'registrar') {
            const equipo = await registro.registrar(req.body);
            if (equipo.retirada) vivos.delete(equipo.retirada);
            return res.json(equipo);
        }
        if (accion === 'revocar') {
            await registro.revocar(serial);
            vivos.delete(serial);
            return res.json({ serial, enabled: false });
        }
        if (accion === 'sesion') {
            const actual = disponible(serial);
            return res.json({ sesion: actual ? crypto.createHash('sha256').update(actual.session).digest('hex') : null });
        }
        return res.status(400).json({ mensaje: 'Operación administrativa desconocida.' });
    }));
    admin.listen(3002, '127.0.0.1');
    return { registro, enviarPwm, consulta, ruta };
};

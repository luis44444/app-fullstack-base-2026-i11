const mqtt = require('mqtt');
const { randomBytes } = require('crypto');
const serial = process.env.SIM_SERIAL || 'sim-led';
const base = 'home/' + serial + '/';
let pwm = 0, seq = 0, session;
const uptime = () => Math.floor(process.uptime());
const client = mqtt.connect('mqtt://mqtt-broker:1883', {
    clientId: serial, username: serial, password: require('./secreto-simulador')(false),
    clean: true, reconnectPeriod: 3000, reconnectOnConnackError: true,
    will: { topic: base + 'status', payload: '{"online":false}', qos: 1, retain: true }
});
function enviar(tipo, datos, qos = 0, retain = false) {
    client.publish(base + tipo, JSON.stringify(datos), { qos, retain });
}
function telemetria() {
    if (client.connected) enviar('telemetry', { session, pwm, uptime: uptime(), rssi: null });
}
client.on('error', e => console.warn(e.message));
// Reintenta si el broker rechaza la suscripción mientras termina de cargar sus permisos.
function suscribir() {
    client.subscribe(base + 'set', { qos: 1 }, (err, concedidas) => {
        if (err || !concedidas || concedidas.some(c => c.qos > 2)) {
            setTimeout(() => { if (client.connected) suscribir(); }, 3000);
            return;
        }
        enviar('status', { online: true }, 1, true);
        telemetria();
    });
}
client.on('connect', () => {
    session = randomBytes(8).toString('hex');
    seq = 0;
    suscribir();
});
client.on('message', (topic, buf, packet) => {
    let m;
    try { m = JSON.parse(buf); } catch (_) { return; }
    if (!m || packet.retain || m.session !== session || !Number.isInteger(m.until) || m.until < uptime() ||
        !Number.isSafeInteger(m.seq) || m.seq < 1 || m.seq < seq || !Number.isInteger(m.pwm) || m.pwm < 0 || m.pwm > 100) return;
    if (m.seq > seq) { seq = m.seq; pwm = m.pwm; }
    enviar('state', { session, seq, pwm, uptime: uptime() }, 1);
});
setInterval(telemetria, 4000);

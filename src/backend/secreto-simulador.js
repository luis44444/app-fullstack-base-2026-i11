const fs = require('fs');
const crypto = require('crypto');
const archivo = '/run/iot-sim/password';

module.exports = function claveSim(crear) {
    if (process.env.MQTT_SIM_PASSWORD) return process.env.MQTT_SIM_PASSWORD;
    if (crear && !fs.existsSync(archivo)) {
        const temporal = archivo + '.' + crypto.randomUUID();
        fs.writeFileSync(temporal, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
        try { fs.linkSync(temporal, archivo); }
        catch (e) { if (e.code !== 'EEXIST') throw e; }
        finally { fs.unlinkSync(temporal); }
    }
    return fs.readFileSync(archivo, 'utf8').trim();
};

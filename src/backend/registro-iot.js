const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const serialValido = valor => typeof valor === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(valor) && valor !== 'tablero';

function fallo(status, message) {
    return Object.assign(new Error(message), { status });
}

async function verificador(clave, salt = crypto.randomBytes(16).toString('hex')) {
    return salt + ':' + (await scrypt(clave, salt, 32)).toString('hex');
}

async function coincide(clave, guardado) {
    if (!guardado || typeof clave !== 'string' || !clave.length || clave.length > 256) return false;
    const [salt] = guardado.split(':');
    return crypto.timingSafeEqual(Buffer.from(await verificador(clave, salt)), Buffer.from(guardado));
}

function query(conexion, sql, args = []) {
    return new Promise((resolve, reject) => conexion.query(sql, args, (err, r) => err ? reject(err) : resolve(r)));
}

module.exports = function registro(pool) {
    const consulta = (sql, args) => query(pool, sql, args);
    async function transaccion(fn) {
        const c = await new Promise((resolve, reject) => pool.getConnection((e, conn) => e ? reject(e) : resolve(conn)));
        let rota = false;
        try {
            await query(c, 'START TRANSACTION');
            const resultado = await fn((sql, args) => query(c, sql, args));
            await query(c, 'COMMIT');
            return resultado;
        } catch (e) {
            // Si el ROLLBACK falla se conserva el error original y no se devuelve
            // al pool una conexión en estado dudoso (el pool tiene una sola conexión).
            try { await query(c, 'ROLLBACK'); } catch (_) { rota = true; }
            throw e;
        } finally { rota ? c.destroy() : c.release(); }
    }

    async function migrar(legado, claveLegado, claveSim) {
        await consulta(`CREATE TABLE IF NOT EXISTS IoTDevices (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            serial VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
            macAddress CHAR(17) CHARACTER SET ascii UNIQUE,
            model VARCHAR(48) NOT NULL, simulated BOOLEAN NOT NULL DEFAULT 0,
            passwordHash VARCHAR(100) CHARACTER SET ascii NULL, enabled BOOLEAN NOT NULL DEFAULT 1,
            createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, revokedAt DATETIME NULL
        ) ENGINE=InnoDB`);
        async function importar(serial, clave, simulated) {
            if (!serialValido(serial) || !clave) return;
            const [existente] = await consulta('SELECT id,passwordHash,revokedAt FROM IoTDevices WHERE serial=?', [serial]);
            if (!existente) await consulta(
                'INSERT IGNORE INTO IoTDevices (serial,model,simulated,passwordHash) VALUES (?,?,?,?)',
                [serial, simulated ? 'Simulador' : 'ESP32', simulated, await verificador(clave)]);
            else if (!existente.passwordHash && !existente.revokedAt) {
                // Permite restaurar un .env heredado omitido al migrar, respetando bajas expresas.
                await consulta('UPDATE IoTDevices SET passwordHash=?,enabled=1,simulated=? WHERE id=? AND passwordHash IS NULL AND revokedAt IS NULL',
                    [await verificador(clave), simulated, existente.id]);
            }
            await consulta('INSERT IGNORE INTO LedIoT (device) VALUES (?)', [serial]);
        }
        await importar(legado, claveLegado, false);
        await importar('sim-led', claveSim, true);
        // Mantiene visibles registros históricos sin inventar credenciales.
        await consulta(`INSERT IGNORE INTO IoTDevices (serial, model, enabled)
            SELECT device,'ESP32',0 FROM LedIoT`);
    }

    // reemplazar: solo desde el canal administrativo local, con la placa conectada por USB.
    async function registrar({ mac, clave, adoptar, reemplazar }) {
        if (typeof mac !== 'string' || !/^([a-f0-9]{2}:){5}[a-f0-9]{2}$/i.test(mac) ||
            typeof clave !== 'string' || clave.length < 32 || clave.length > 256 ||
            (adoptar && (!serialValido(adoptar) || adoptar === 'sim-led'))) {
            throw fallo(400, 'MAC, credencial o serie inválida.');
        }
        mac = mac.toLowerCase();
        // El cliente administrativo conserva la clave en DPAPI antes del primer envío.
        return transaccion(async ejecutar => {
            const [anterior] = await ejecutar('SELECT * FROM IoTDevices WHERE macAddress=? FOR UPDATE', [mac]);
            let retirada = null;
            if (anterior) {
                const valida = anterior.enabled && (!adoptar || adoptar === anterior.serial) && await coincide(clave, anterior.passwordHash);
                if (valida) return { serial: anterior.serial, id: anterior.id, nueva: false };
                // Una placa dada de baja vuelve con una serie nueva. Una activa sin su perfil local, solo si se confirma.
                if (anterior.enabled && !reemplazar)
                    throw fallo(409, 'PLACA_SIN_PERFIL: La placa ya está registrada como ' + anterior.serial + ', pero esta PC no tiene su perfil.');
                await ejecutar(`UPDATE IoTDevices SET enabled=0, macAddress=NULL,
                    revokedAt=COALESCE(revokedAt,UTC_TIMESTAMP()) WHERE id=?`, [anterior.id]);
                await ejecutar('UPDATE Devices SET iotDevice=NULL WHERE iotDevice=?', [anterior.serial]);
                retirada = anterior.serial;
            }
            if (adoptar && !retirada) {
                const [legacy] = await ejecutar('SELECT * FROM IoTDevices WHERE serial=? FOR UPDATE', [adoptar]);
                if (!legacy || !legacy.enabled || legacy.macAddress || !await coincide(clave, legacy.passwordHash))
                    throw fallo(409, 'Comprueba la serie heredada y su credencial original.');
                await ejecutar('UPDATE IoTDevices SET macAddress=? WHERE id=?', [mac, legacy.id]);
                return { serial: legacy.serial, id: legacy.id, nueva: false };
            }
            const serial = 'ESP32-' + crypto.randomBytes(6).toString('hex').toUpperCase();
            const r = await ejecutar('INSERT INTO IoTDevices (serial, model, macAddress, passwordHash) VALUES (?,?,?,?)',
                [serial, 'ESP32', mac, await verificador(clave)]);
            await ejecutar('INSERT INTO LedIoT (device) VALUES (?)', [serial]);
            return { serial, id: r.insertId, nueva: true, retirada };
        });
    }

    async function revocar(serial) {
        if (!serialValido(serial)) throw fallo(400, 'Serie inválida.');
        await transaccion(async ejecutar => {
            const [equipo] = await ejecutar('SELECT id FROM IoTDevices WHERE serial=? FOR UPDATE', [serial]);
            if (!equipo) throw fallo(404, 'Serie desconocida.');
            await ejecutar('UPDATE IoTDevices SET enabled=0,revokedAt=COALESCE(revokedAt,UTC_TIMESTAMP()) WHERE id=?', [equipo.id]);
            await ejecutar('UPDATE Devices SET iotDevice=NULL WHERE iotDevice=?', [serial]);
        });
    }
    return { consulta, transaccion, registrar, migrar, revocar, coincide, serialValido, fallo };
};

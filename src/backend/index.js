//=======[ Settings, Imports & Data ]==========================================

var PORT    = 3000;

var express = require('express');
var app     = express();
var utils   = require('./mysql-connector');

// to parse application/json
app.use(express.json()); 
// to serve static files
app.use(express.static('/home/node/app/static/'));
const iot = require('./iot')(app, utils);

app.get('/devices/', function (req, res) {
    const sql = `SELECT d.id, d.name, d.description, d.type, d.iotDevice,
        CASE WHEN l.reported IS NULL THEN d.state
             WHEN d.type=0 THEN (l.reported > 0)
             ELSE l.reported END AS state
        FROM Devices d LEFT JOIN LedIoT l ON l.device=d.iotDevice ORDER BY d.id`;

    utils.query(sql, function (error, dispositivos) {
        if (error) {
            console.error('Error al consultar los dispositivos:', error.message);
            return res.status(500).json({
                mensaje: 'No se pudieron cargar los dispositivos.'
            });
        }

        return res.json(dispositivos);
    });
});

const maximos = [1, 100, 3, 2];
// La tabla Devices es latin1 (cp1252 en MySQL): admite tildes, ñ y €, pero no emojis.
const textoAdmitido = /^[\u0000-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;

async function guardarDispositivo(req, res) {
    const { name, description = '', type, state } = req.body || {};
    if ((typeof name === 'string' && !textoAdmitido.test(name)) ||
        (typeof description === 'string' && !textoAdmitido.test(description))) {
        return res.status(400).json({ mensaje: 'El nombre y la descripción no admiten emojis ni símbolos especiales.' });
    }
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 64 ||
        typeof description !== 'string' || description.trim().length > 128 ||
        !Number.isInteger(type) || type < 0 || type >= maximos.length ||
        !Number.isInteger(state) || state < 0 || state > maximos[type]) {
        return res.status(400).json({ mensaje: 'Revisa el nombre, la descripción y el estado del control.' });
    }
    const datos = { name: name.trim(), description: description.trim(), type, state };
    const equipo = req.body.iotDevice;
    if (equipo !== undefined) {
        if (equipo !== null && (!iot.registro.serialValido(equipo) || type > 1)) {
            return res.status(400).json({ mensaje: 'El LED admite interruptor o porcentaje.' });
        }
        datos.iotDevice = equipo;
    }
    const editar = req.params.id !== undefined;
    const preservarVinculo = equipo === undefined && type > 1;
    const sql = editar ? 'UPDATE Devices SET ? WHERE id = ?' + (preservarVinculo ? ' AND iotDevice IS NULL' : '') : 'INSERT INTO Devices SET ?';
    try {
        const resultado = await iot.registro.transaccion(async ejecutar => {
            if (equipo) {
                const [fila] = await ejecutar('SELECT id FROM IoTDevices WHERE serial=? AND enabled=1 FOR UPDATE', [equipo]);
                if (!fila) throw iot.registro.fallo(400, 'Equipo desconocido o deshabilitado.');
            }
            return ejecutar(sql, editar ? [datos, req.params.id] : [datos]);
        });
        if (editar && preservarVinculo && !resultado.affectedRows) return res.status(409).json({ mensaje: 'Comprueba que la tarjeta existe y desvincula el LED antes de cambiar a este control.' });
        if (editar && !resultado.affectedRows) return res.status(404).json({ mensaje: 'El dispositivo ya no existe.' });
        return res.status(editar ? 200 : 201).json({ id: editar ? Number(req.params.id) : resultado.insertId, ...datos });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ese LED ya está vinculado a otra tarjeta. Desvincúlalo primero.' });
        throw error;
    }
}

app.param('id', function (req, res, next, id) {
    // Solo dígitos: rechaza "1e3", "0x10" o "1.0", que Number() aceptaría pero MySQL interpreta distinto.
    if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id))) {
        return res.status(400).json({ mensaje: 'ID de dispositivo inválido.' });
    }
    next();
});

app.post('/devices/', iot.ruta(guardarDispositivo));
app.put('/devices/:id', iot.ruta(guardarDispositivo));

app.post('/devices/:id/state', iot.ruta(async function (req, res) {
    const id = Number(req.params.id);
    const state = req.body && req.body.state;
    if (!Number.isInteger(state) || state < 0 || state > 100) {
        return res.status(400).json({ mensaje: 'Estado inválido.' });
    }
    const [tarjeta] = await iot.consulta('SELECT id, type, iotDevice FROM Devices WHERE id=?', [id]);
    if (!tarjeta) return res.status(404).json({ mensaje: 'El dispositivo ya no existe.' });
    if (state > maximos[tarjeta.type]) return res.status(400).json({ mensaje: 'Estado fuera de rango.' });
    if (tarjeta.iotDevice) {
        const pwm = tarjeta.type === 0 ? state * 100 : state;
        return iot.enviarPwm(tarjeta.iotDevice, pwm, res, tarjeta);
    }
    const tipos = [0, 1, 2, 3].filter(tipo => state <= maximos[tipo]);
    utils.query('UPDATE Devices SET state = ? WHERE id = ? AND type IN (?) AND iotDevice IS NULL', [state, id, tipos], function (error, resultado) {
        if (error) return res.status(500).json({ mensaje: 'No se pudo guardar el estado.' });
        if (!resultado.affectedRows) return res.status(400).json({ mensaje: 'El dispositivo no existe o no admite ese estado.' });
        return res.json({ id, state });
    });
}));

app.delete('/devices/:id', function (req, res) {
    utils.query('DELETE FROM Devices WHERE id = ?', [req.params.id], function (error, resultado) {
        if (error) return res.status(500).json({ mensaje: 'No se pudo eliminar el dispositivo.' });
        if (!resultado.affectedRows) return res.status(404).json({ mensaje: 'El dispositivo ya no existe.' });
        return res.status(204).end();
    });
});

app.listen(PORT, function(req, res) {
    console.log("NodeJS API running correctly");
});

//=======[ End of file ]=======================================================

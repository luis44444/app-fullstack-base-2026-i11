//=======[ Settings, Imports & Data ]==========================================

var PORT    = 3000;

var express = require('express');
var app     = express();
var utils   = require('./mysql-connector');

// to parse application/json
app.use(express.json()); 
// to serve static files
app.use(express.static('/home/node/app/static/'));

app.get('/devices/', function (req, res) {
    const sql = 'SELECT id, name, description, type, state FROM Devices ORDER BY id';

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

function guardarDispositivo(req, res) {
    const { name, description = '', type, state } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 64 ||
        typeof description !== 'string' || description.trim().length > 128 ||
        !Number.isInteger(type) || type < 0 || type >= maximos.length ||
        !Number.isInteger(state) || state < 0 || state > maximos[type]) {
        return res.status(400).json({ mensaje: 'Revisa el nombre, la descripción y el estado del control.' });
    }
    const datos = { name: name.trim(), description: description.trim(), type, state };
    const editar = req.params.id !== undefined;
    const sql = editar ? 'UPDATE Devices SET ? WHERE id = ?' : 'INSERT INTO Devices SET ?';
    utils.query(sql, editar ? [datos, req.params.id] : [datos], function (error, resultado) {
        if (error) return res.status(500).json({ mensaje: 'No se pudo guardar el dispositivo.' });
        if (editar && !resultado.affectedRows) return res.status(404).json({ mensaje: 'El dispositivo ya no existe.' });
        return res.status(editar ? 200 : 201).json({ id: editar ? Number(req.params.id) : resultado.insertId, ...datos });
    });
}

app.param('id', function (req, res, next, id) {
    if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) {
        return res.status(400).json({ mensaje: 'ID de dispositivo inválido.' });
    }
    next();
});

app.post('/devices/', guardarDispositivo);
app.put('/devices/:id', guardarDispositivo);

app.post('/devices/:id/state', function (req, res) {
    const id = Number(req.params.id);
    const state = req.body && req.body.state;
    if (!Number.isInteger(state) || state < 0 || state > 100) {
        return res.status(400).json({ mensaje: 'Estado inválido.' });
    }
    // Comprueba el rango según el tipo almacenado, en la misma actualización.
    const tipos = [0, 1, 2, 3].filter(tipo => state <= maximos[tipo]);
    utils.query('UPDATE Devices SET state = ? WHERE id = ? AND type IN (?)', [state, id, tipos], function (error, resultado) {
        if (error) return res.status(500).json({ mensaje: 'No se pudo guardar el estado.' });
        if (!resultado.affectedRows) return res.status(400).json({ mensaje: 'El dispositivo no existe o no admite ese estado.' });
        return res.json({ id, state });
    });
});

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

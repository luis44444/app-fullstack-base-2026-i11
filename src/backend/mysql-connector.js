//=======[ Settings, Imports & Data ]==========================================

var mysql = require('mysql');

var connection = mysql.createPool({
    connectionLimit: 1,
    host     : 'mysql-server',
    port     : '3306',
    user     : 'root',
    password : 'userpass',
    database : 'smart_home'
});

//=======[ Main module code ]==================================================

module.exports = connection;

//=======[ End of file ]=======================================================

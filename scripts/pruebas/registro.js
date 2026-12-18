// Ejecutar mediante registro.ps1 dentro del backend del proyecto de pruebas aislado.
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {fork} = require('node:child_process');
const fs = require('node:fs');
const mqtt = require('mqtt');
const esperar = ms => new Promise(r => setTimeout(r, ms));
async function hasta(fn) {
    for (let i=0; i<60; i++) { const dato = await fn(); if (dato) return dato; await esperar(350); }
    throw Error('Venció el plazo de verificación');
}
async function http(path, method='GET', body, status=200) {
    const admin = path === '/admin';
    const r = await fetch('http://127.0.0.1:' + (admin ? 3002 : 3000) + path, {
        method, headers:{'Content-Type':'application/json'}, body:body ? JSON.stringify(body) : undefined
    });
    assert.equal(r.status,status,method + ' ' + path);
    return status === 204 ? null : r.json();
}
const admin = (data,status=200) => http('/admin','POST',data,status);
const equipos = () => http('/iot/devices');
const ficha = async s => (await equipos()).find(x => x.serial===s);
const archivo = '/tmp/aceptacion-registro.json';
const procesos = [];
const tarjeta = (name,iotDevice=null) => ({name,type:1,state:0,iotDevice});

async function mqttPrueba(serial, clave, aceptar) {
    const c = mqtt.connect('mqtt://mqtt-broker:1883', {
        username:serial, clientId:serial, password:clave, reconnectPeriod:0, connectTimeout:5000
    });
    return new Promise((resolve,reject) => {
        c.once('error',e=>{c.end(true); if (!aceptar && [4,5,134,135].includes(e.code)) resolve(); else reject(e);});
        c.once('connect',()=>{if (aceptar) resolve(c); else {c.end(true);reject(Error('Se aceptó una credencial inválida'));}});
    });
}
async function pruebas() {
    const origen=await http('/devices/');
    const virtual=await http('/devices/','POST',tarjeta('Virtual de prueba'),201);
    await http('/devices/'+virtual.id+'/state','POST',{state:17});
    assert.equal((await http('/devices/')).find(x=>x.id===virtual.id).state,17);
    await http('/devices/'+virtual.id,'DELETE',null,204);
    console.log('CRUD virtual verificado.');
    function datos() {
        return {accion:'registrar',mac:randomBytes(6).toString('hex').match(/../g).join(':'),clave:randomBytes(32).toString('hex')};
    }
    const a=datos(), b=datos();
    Object.assign(a,await admin(a)); Object.assign(b,await admin(b));
    assert.notEqual(a.serial,b.serial); assert.notEqual(a.clave,b.clave);
    assert.equal(a.nueva,true);
    const repetido=await admin(a);
    assert.equal(repetido.id,a.id); assert.equal(repetido.nueva,false);
    const sinPerfil=await admin({...a,clave:randomBytes(32).toString('hex')},409);
    assert.match(sinPerfil.mensaje,/^PLACA_SIN_PERFIL/);
    // Perfil local perdido: con confirmación, la placa vuelve con otra serie y la anterior queda retirada.
    const c=datos(); Object.assign(c,await admin(c));
    const tc=await http('/devices/','POST',tarjeta('Luz C',c.serial),201);
    const c2=await admin({...c,clave:randomBytes(32).toString('hex'),reemplazar:true});
    assert.notEqual(c2.serial,c.serial); assert.equal(c2.nueva,true); assert.equal(c2.retirada,c.serial);
    assert(!(await ficha(c.serial))); assert.equal((await http('/devices/')).find(x=>x.id===tc.id).iotDevice,null);
    await http('/devices/'+tc.id,'DELETE',null,204);
    console.log('Placa nueva, placa conocida y placa sin perfil local verificadas.');
    await mqttPrueba(a.serial,'credencial-de-prueba-incorrecta',false);
    const cliente=await mqttPrueba(a.serial,a.clave,true);
    // En MQTT 3, EMQX puede rechazar SUBSCRIBE o filtrar las entregas.
    await new Promise((resolve,reject)=>cliente.subscribe('home/'+b.serial+'/telemetry',{qos:1},err=>{
        if(err && !/subscribe|grant|denied/i.test(err.message)) reject(err); else resolve();
    }));
    let cruzado=false; cliente.on('message',()=>{cruzado=true;});
    function sim(d) {
        const p=fork('src/simulador.js',[],{stdio:['ignore','ignore','ignore','ipc'],env:{...process.env,SIM_SERIAL:d.serial,MQTT_SIM_PASSWORD:d.clave}});
        procesos.push(p);
    }
    sim(b);
    await hasta(async()=> (await ficha(b.serial)).online);
    await esperar(4300);
    assert.equal(cruzado,false);
    await cliente.endAsync(true); sim(a);
    await hasta(async()=> (await ficha(a.serial)).online && (await ficha(b.serial)).online);
    const fa=await ficha(a.serial);
    assert.equal(fa.linked,false);assert(!('passwordHash' in fa));assert(!('clave' in fa));
    console.log('Dos equipos independientes conectados, seriales distintos, reintento idempotente, autenticación y ACL verificadas.');
    const ca=await http('/devices/','POST',tarjeta('Luz A',a.serial),201);
    const cb=await http('/devices/','POST',tarjeta('Luz B',b.serial),201);
    assert.equal((await ficha(a.serial)).seq,fa.seq);
    await http('/devices/','POST',tarjeta('Ocupado',a.serial),409);
    const prevB=await ficha(b.serial);
    const cmd=await http('/devices/'+ca.id+'/state','POST',{state:65},202);
    await hasta(async()=>{const f=await ficha(a.serial);return f.acknowledged===cmd.seq && f.reported===65 && f.orden==='confirmada';});
    assert.equal((await ficha(b.serial)).seq,prevB.seq);assert.equal((await ficha(b.serial)).reported,prevB.reported);
    await http('/devices/'+ca.id,'PUT',tarjeta('Luz A'));
    assert.equal((await ficha(a.serial)).linked,false);
    await http('/devices/'+cb.id,'DELETE',null,204);
    assert.equal((await ficha(b.serial)).linked,false);
    await http('/devices/'+ca.id,'PUT',tarjeta('Luz A',b.serial));
    const reemplazo=(await http('/devices/')).find(x=>x.id===ca.id);
    assert.equal(reemplazo.iotDevice,b.serial);assert.equal(reemplazo.state,prevB.reported);
    await admin({accion:'revocar',serial:a.serial});
    assert(!(await ficha(a.serial)));
    await http('/iot/'+a.serial+'/pwm','POST',{pwm:88},503);
    await http('/devices/','POST',tarjeta('Revocado',a.serial),400);
    for(const p of procesos) p.kill();
    await mqttPrueba(a.serial,a.clave,false);
    // Una placa dada de baja puede volver a programarse: recibe una serie nueva.
    const vuelta=await admin({accion:'registrar',mac:a.mac,clave:a.clave});
    assert.notEqual(vuelta.serial,a.serial); assert.equal(vuelta.nueva,true);
    assert.equal((await admin({accion:'registrar',mac:a.mac,clave:a.clave})).serial,vuelta.serial);
    console.log('Placa dada de baja registrada de nuevo con otra serie.');
    fs.writeFileSync(archivo,JSON.stringify({serial:b.serial,card:ca.id,original:origen.map(x=>x.id),seq:prevB.seq}));
    console.log('Acuse, aislamiento, unicidad, liberación, reemplazo y revocación verificados.');
}
async function persistencia() {
    const antes=JSON.parse(fs.readFileSync(archivo,'utf8'));
    await hasta(async()=>{try{return await ficha(antes.serial);}catch{return false;}});
    const f=await ficha(antes.serial);
    assert.equal(f.linkedCard,antes.card);assert.equal(f.seq,antes.seq);
    const ds=await http('/devices/');assert(antes.original.every(id=>ds.some(x=>x.id===id)));
    console.log('Vínculo, secuencia y tarjetas originales conservados tras reiniciar.');
}
(process.env.PRUEBA_REINICIO ? persistencia() : pruebas()).catch(e=>{
    console.error(e.message);process.exitCode=1;
}).finally(()=>{for(const p of procesos)p.kill();});

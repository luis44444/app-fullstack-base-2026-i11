// Se ejecuta con docker compose exec -T. El secreto viaja por stdin.
(async () => {
    let body = '';
    for await (const chunk of process.stdin) body += chunk;
    const r = await fetch('http://127.0.0.1:3002/admin', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body
    });
    const result = await r.json();
    // El error también va por stdout para que el script decida qué hacer (por ejemplo, PLACA_SIN_PERFIL).
    if (!r.ok) {
        console.log(JSON.stringify({ error: result.mensaje, status: r.status }));
        process.exitCode = 1;
        return;
    }
    console.log(JSON.stringify(result));
})().catch(e => { console.log(JSON.stringify({ error: e.message })); process.exitCode = 1; });

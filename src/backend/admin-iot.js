// Se ejecuta con docker compose exec -T. El secreto viaja por stdin.
(async () => {
    let body = '';
    for await (const chunk of process.stdin) body += chunk;
    const r = await fetch('http://127.0.0.1:3002/admin', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body
    });
    const result = await r.json();
    if (!r.ok) throw new Error(result.mensaje);
    console.log(JSON.stringify(result));
})().catch(e => { console.error(e.message); process.exitCode = 1; });

import fs from 'node:fs';

const urls = JSON.parse(fs.readFileSync('kl-image-urls.json', 'utf8'));
const CONC = 40;
const TIMEOUT = 15000;
let i = 0;
const results = {};
const t0 = Date.now();

async function probe(u) {
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
    try {
      let r = await fetch(u, { method: 'HEAD', signal: ctrl.signal, redirect: 'follow' });
      if (r.status === 405 || r.status === 403 || r.status === 501) {
        r = await fetch(u, { method: 'GET', headers: { Range: 'bytes=0-1023' }, signal: ctrl.signal, redirect: 'follow' });
        await r.arrayBuffer().catch(() => {});
      }
      clearTimeout(timer);
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      const cl = r.headers.get('content-length') || '';
      const ok = r.ok && (ct.startsWith('image/') || ct === 'application/octet-stream') && (!cl || Number(cl) > 500);
      return { ok, status: r.status, ct, cl, url: r.url };
    } catch (e) {
      clearTimeout(timer);
      last = String(e && e.message || e);
    }
    await new Promise(res => setTimeout(res, 500 * (attempt + 1)));
  }
  return { ok: false, status: 0, error: last };
}

async function worker() {
  while (i < urls.length) {
    const u = urls[i++];
    results[u] = await probe(u);
    if (Object.keys(results).length % 500 === 0) console.log('checked', Object.keys(results).length, '/', urls.length);
  }
}
await Promise.all(Array.from({ length: CONC }, worker));
fs.writeFileSync('kl-image-audit-result.json', JSON.stringify({ total: urls.length, seconds: (Date.now() - t0) / 1000, results }, null, 1));
console.log('DONE', urls.length, 'seconds', ((Date.now() - t0) / 1000).toFixed(1));

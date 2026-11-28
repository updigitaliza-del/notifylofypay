import express from 'express';
import * as push from 'web-push';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import { hosted, read, update } from './store.js';
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '5kb' }));
app.use(express.static(path.resolve('public')));
app.get('/api/key', async (_, res) => res.json({ key: (await read()).keys.publicKey }));
app.post('/api/devices', async (req, res) => {
  const { endpoint, keys } = req.body || {};
  let url;
  try { url = new URL(endpoint); } catch { return res.sendStatus(400); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/^(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/.test(url.hostname) ||
      !/^[\w-]{87}$/.test(keys?.p256dh) || !/^[\w-]{22}$/.test(keys?.auth)) return res.sendStatus(400);
  await update(state => {
    const old = state.devices.find(d => d.endpoint === endpoint);
    if (old) old.keys = keys;
    else state.devices.push({ endpoint, keys });
  });
  res.sendStatus(204);
});
function ownerId(endpoint) {
  return createHash('sha256').update(endpoint).digest('hex');
}
app.post('/api/device/schedule', async (req, res) => {
  const { endpoint, auth, cents, interval, stop } = req.body || {};
  if (typeof endpoint !== 'string' || typeof auth !== 'string') return res.sendStatus(400);
  if (!stop && (!Number.isSafeInteger(cents) || cents < 1 || cents > 999999999 ||
      !Number.isInteger(interval) || interval < 1 || interval > 10080)) return res.sendStatus(400);
  const allowed = await update(state => {
    if (!state.devices.some(d => d.endpoint === endpoint && d.keys.auth === auth)) return false;
    const owner = ownerId(endpoint);
    state.jobs = state.jobs.filter(j => j.owner !== owner);
    if (!stop) state.jobs.push({ id: randomUUID(), owner, min: cents, max: cents, interval, at: Date.now() + interval * 60000 });
    return true;
  });
  res.sendStatus(allowed ? 204 : 403);
});
app.use('/api/admin', async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const secret = hosted ? process.env.ADMIN_SECRET : (await read()).admin;
  if (!secret || req.headers.authorization !== 'Bearer ' + secret) return res.sendStatus(403);
  next();
});
app.get('/api/admin', async (_, res) => {
  const { devices, jobs, last } = await read();
  res.json({ devices: devices.length, jobs, last });
});
app.post('/api/admin/jobs', async (req, res) => {
  const { min, max, at, interval } = req.body || {};
  if (![min, max, at, interval].every(Number.isSafeInteger) || min < 1 || max < min || max > 999999999 ||
      at < Date.now() - 60000 || at > 8640000000000000 || interval < 0 || interval > 525600)
    return res.status(400).send('Confira os valores, a data e o intervalo. Limite de 100 agendamentos.');
  const added = await update(state => {
    if (state.jobs.length >= 100) return false;
    state.jobs.push({ id: randomUUID(), min, max, at, interval });
    return true;
  });
  if (!added) return res.sendStatus(409);
  if (hosted && at <= Date.now()) await tick();
  res.sendStatus(201);
});
app.delete('/api/admin/jobs/:id', async (req, res) => {
  await update(state => { state.jobs = state.jobs.filter(job => job.id !== req.params.id); });
  res.sendStatus(204);
});
async function tick() {
  const current = await read();
  const due = current.jobs.filter(job => job.at <= Date.now());
  for (const job of due) {
    const claimed = await update(state => {
      const entry = state.jobs.find(j => j.id === job.id && j.at === job.at);
      if (!entry) return false;
      if (entry.interval) {
        const delay = entry.interval * 60000;
        entry.at += (Math.floor((Date.now() - entry.at) / delay) + 1) * delay;
      } else state.jobs = state.jobs.filter(j => j.id !== job.id);
      return true;
    });
    if (!claimed) continue;
    const cents = randomInt(job.min, job.max + 1);
    const payload = JSON.stringify({ cents, id: randomUUID() });
    let sent = 0;
    const expired = new Set();
    const options = { TTL: 300, timeout: 10000, urgency: 'high', vapidDetails: {
      ...current.keys, subject: process.env.VAPID_SUBJECT || 'mailto:notify@example.com'
    } };
    const targets = job.owner ? current.devices.filter(d => ownerId(d.endpoint) === job.owner) : current.devices;
    for (let i = 0; i < targets.length; i += 20) {
      await Promise.all(targets.slice(i, i + 20).map(async device => {
        try { await push.sendNotification(device, payload, options); sent++; }
        catch (err) { if ([404, 410].includes(err.statusCode)) expired.add(device.endpoint); }
      }));
    }
    await update(state => {
      state.devices = state.devices.filter(d => !expired.has(d.endpoint));
      const expiredOwners = new Set([...expired].map(ownerId));
      state.jobs = state.jobs.filter(j => !expiredOwners.has(j.owner));
      state.last = { at: Date.now(), cents, sent, total: targets.length };
    });
  }
}
app.get('/api/cron', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!process.env.CRON_SECRET || req.headers.authorization !== 'Bearer ' + process.env.CRON_SECRET) return res.sendStatus(403);
  await tick();
  res.sendStatus(200);
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error('Falha na API', req.path, err.name);
  const status = err.status || 503;
  res.status(status).json({ error: status === 503 ? 'Serviço de push indisponível. Verifique a conexão do Blob privado na Vercel.' : 'Confira os dados enviados.' });
});
if (!hosted) {
  const state = await read();
  setInterval(() => tick().catch(console.error), 1000);
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`Painel privado: http://localhost:${port}/#admin=${state.admin}\nLink para receber: http://localhost:${port}/`));
}
export default app;

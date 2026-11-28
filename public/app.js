const el = id => document.getElementById(id);
const token = new URLSearchParams(location.hash.slice(1)).get('admin');
if (token) {
  sessionStorage.setItem('admin', token);
  history.replaceState(null, '', location.pathname);
}
const admin = sessionStorage.getItem('admin');
const money = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
let timer;
function message(text) {
  el('feedback').textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => el('feedback').textContent = '', 6500);
}
async function api(url, method = 'GET', body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json',
    ...(url.startsWith('/api/admin') ? { Authorization: 'Bearer ' + admin } : {}) }, body: JSON.stringify(body) });
  if (!res.ok && res.status === 503) throw Error((await res.json()).error);
  if (!res.ok) throw Error(res.status === 400 ? 'Confira os dados informados.' : 'Falha na solicitação (' + res.status + ').');
  return res;
}
el('share').onclick = async () => {
  const url = location.origin + '/';
  try {
    if (navigator.share) await navigator.share({ title: 'LofyPay · Alertas simulados', url });
    else { await navigator.clipboard.writeText(url); message('Link copiado.'); }
  } catch (e) { if (e.name !== 'AbortError') prompt('Copie o link do app', url); }
};
let audio;
function chime() {
  if (audio?.state !== 'running') return;
  [880, 1318.5].forEach((hz, i) => {
    const osc = audio.createOscillator(), gain = audio.createGain();
    const start = audio.currentTime + i * 0.13;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.15, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
    osc.connect(gain).connect(audio.destination);
    osc.start(start); osc.stop(start + 0.42);
  });
}
el('sound').onclick = async () => {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (el('sound').ariaPressed === 'true') {
      await audio.suspend(); el('sound').ariaPressed = 'false'; el('sound').textContent = 'Ativar som de venda ♪';
    } else {
      await audio.resume(); chime(); el('sound').ariaPressed = 'true'; el('sound').textContent = 'Desativar som ♪';
    }
  } catch { message('O navegador não conseguiu reproduzir o som.'); }
};
const button = el('subscribe');
button.disabled = true;
function active() {
  button.textContent = 'Notificações ativadas'; button.disabled = true;
  el('hint').textContent = 'Este aparelho está inscrito para receber os envios programados.';
}
async function initPush() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches)) {
    el('hint').textContent = 'No iOS 16.4 ou superior, toque em Compartilhar no Safari, escolha Adicionar à Tela de Início e abra o app pelo ícone.';
    return;
  }
  if (!isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    el('hint').textContent = 'Abra o link por HTTPS em um navegador compatível com Web Push.'; return;
  }
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'sale') chime(); });
  button.disabled = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      if (await Notification.requestPermission() !== 'granted') throw Error('Permita notifica��es nos ajustes deste app ou navegador.');
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const { key } = await (await api('/api/key')).json();
        const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
      }
      await api('/api/devices', 'POST', sub);
      active();
    } catch (e) {
      button.disabled = false;
      el('hint').textContent = e.message + ' Voc� pode testar uma venda ou programar alertas com o app aberto abaixo.';
    }
  };
  const sub = await reg.pushManager.getSubscription();
  if (sub) { await api('/api/devices', 'POST', sub); active(); }
}
initPush().catch(e => {
  el('hint').textContent = e.message + ' Os alertas com o app aberto est�o dispon�veis abaixo.';
  button.disabled = false;
  if (!button.onclick) button.onclick = () => location.reload();
});
function amount(id) { return Math.round(Number(el(id).value) * 100); }
function preview() {
  const range = el('mode').value === 'range';
  el('upper').hidden = !range; el('max').disabled = !range; el('max').required = range;
  el('minLabel').textContent = range ? 'Mínimo (R$)' : 'Valor (R$)';
  el('preview').textContent = money(amount('min')) + (range ? ' a ' + money(amount('max')) : '');
}
el('schedule').oninput = preview;
async function refresh() {
  const data = await (await api('/api/admin')).json();
  el('admin').hidden = false;
  el('count').textContent = data.devices + ' aparelho(s) inscrito(s) · ' + data.jobs.length + ' agendamento(s)';
  el('jobs').replaceChildren(...data.jobs.map(j => {
    const li = document.createElement('li'), remove = document.createElement('button');
    li.textContent = money(j.min) + (j.max !== j.min ? ' a ' + money(j.max) : '') + ' · ' +
      new Date(j.at).toLocaleString('pt-BR') + (j.interval ? ' · a cada ' + j.interval + ' min' : '');
    remove.textContent = 'Cancelar';
    remove.onclick = async () => {
      try { await api('/api/admin/jobs/' + j.id, 'DELETE'); await refresh(); } catch (e) { message(e.message); }
    };
    li.append(remove); return li;
  }));
  if (data.last) el('last').textContent = 'Último envio · ' + money(data.last.cents) + ' · ' +
    new Date(data.last.at).toLocaleString('pt-BR') + ' · aceito pelo serviço push para ' + data.last.sent + ' de ' + data.last.total + ' aparelho(s).';
}
el('schedule').onsubmit = async e => {
  e.preventDefault();
  const submit = e.submitter;
  submit.disabled = true;
  try {
    const min = amount('min'), max = el('mode').value === 'range' ? amount('max') : min;
    if (max < min) throw Error('O máximo precisa ser igual ou maior que o mínimo.');
    await api('/api/admin/jobs', 'POST', { min, max, interval: Number(el('interval').value),
      at: el('at').value ? new Date(el('at').value).getTime() : Date.now() });
    message('Envio programado.'); await refresh();
  } catch (err) { message(err.message); } finally { submit.disabled = false; }
};
if (admin) {
  preview();
  refresh().then(() => setInterval(() => refresh().catch(() => {}), 5000)).catch(e => message(e.message));
}

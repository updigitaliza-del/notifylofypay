const storageKey = 'lofypay.personal.v1';
const form = el('personal');
let localTimer;
function saved() {
  try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
}
function status(text) { el('personalStatus').textContent = text; }
async function enableSaleSound() {
  if (el('sound').ariaPressed === 'true' && audio?.state === 'running') return;
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  await audio.resume();
  el('sound').ariaPressed = 'true';
  el('sound').textContent = 'Desativar som ♪';
}
async function sale(cents) {
  const body = money(cents) + ' · Checkout LofyPay';
  const title = 'PIX recebido';
  message(title + ' · ' + body);
  status(title + ' · ' + body + ' · ' + new Date().toLocaleTimeString('pt-BR'));
  chime();
  if (window.Notification?.permission === 'granted' && navigator.serviceWorker) {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg?.active) {
      try { await reg.showNotification(title, { body, icon: '/icon.png' }); }
      catch { status(title + ' · ' + body + ' · Alerta exibido no app.'); }
    }
  }
}
function arm() {
  clearTimeout(localTimer);
  const setting = saved();
  el('stopSale').hidden = !setting;
  if (!setting || setting.delivery !== 'local' || document.hidden) return;
  localTimer = setTimeout(async () => {
    async function fire() {
      const current = saved();
      if (!document.hidden && current?.delivery === 'local' && current.next <= Date.now()) {
        current.next = Date.now() + current.minutes * 60000;
        localStorage.setItem(storageKey, JSON.stringify(current));
        await sale(current.cents);
      }
    }
    try {
      if (navigator.locks) await navigator.locks.request(storageKey, fire);
      else await fire();
    } finally { arm(); }
  }, Math.max(0, setting.next - Date.now()));
}
async function pushSetting(data) {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) throw Error('Ative as notificações neste aparelho primeiro.');
  await api('/api/device/schedule', 'POST', { endpoint: sub.endpoint, auth: sub.toJSON().keys.auth, ...data });
}
function displaySetting() {
  const setting = saved();
  if (setting) {
    el('price').value = (setting.cents / 100).toFixed(2);
    el('minutes').value = setting.minutes;
    el('delivery').value = setting.delivery;
    el('preview').textContent = money(setting.cents);
    status(money(setting.cents) + ' a cada ' + setting.minutes + ' min. ' +
      (setting.delivery === 'local' ? 'Mantenha o app aberto e visível.' : 'Agendado para este aparelho pelo servidor.'));
  } else status('Teste agora ou salve um intervalo para iniciar a repetição.');
  arm();
}
form.oninput = () => { el('preview').textContent = money(amount('price')); };
form.onsubmit = async event => {
  event.preventDefault();
  const submit = event.submitter;
  submit.disabled = true;
  try {
    const cents = amount('price'), minutes = Number(el('minutes').value), delivery = el('delivery').value;
    if (delivery === 'push') await pushSetting({ cents, interval: minutes });
    else {
      await enableSaleSound();
      if (saved()?.delivery === 'push') await pushSetting({ stop: true });
    }
    localStorage.setItem(storageKey, JSON.stringify({ cents, minutes, delivery, next: Date.now() + minutes * 60000 }));
    displaySetting();
  } catch (err) { status(err.message); } finally { submit.disabled = false; }
};
el('testSale').onclick = async () => {
  if (!el('price').reportValidity()) return;
  try { await enableSaleSound(); await sale(amount('price')); }
  catch (err) { status(err.message); }
};
el('stopSale').onclick = async () => {
  try {
    if (saved()?.delivery === 'push') await pushSetting({ stop: true });
    localStorage.removeItem(storageKey);
    arm(); status('Repetição encerrada.');
  } catch (err) { status(err.message); }
};
document.addEventListener('visibilitychange', arm);
window.addEventListener('storage', event => { if (event.key === storageKey) displaySetting(); });
displaySetting();

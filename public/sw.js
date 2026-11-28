self.addEventListener('push', event => {
  const { cents, id } = event.data.json();
  const value = (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  event.waitUntil((async () => {
    await self.registration.showNotification('PIX recebido', { body: value + ' · Checkout LofyPay', icon: '/icon.png', tag: id });
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.find(w => w.visibilityState === 'visible')?.postMessage('sale');
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [window] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (window) return window.focus();
    return self.clients.openWindow('/');
  })());
});

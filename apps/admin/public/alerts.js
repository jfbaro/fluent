// This worker receives alerts only. Admin always reads the network.
self.addEventListener('push', (event) => {
  const { message, kind } = event.data.json();
  event.waitUntil(
    self.registration.showNotification('Fluent', { body: message, tag: kind, icon: '/admin/icon-192.png' })
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/admin/#health'));
});

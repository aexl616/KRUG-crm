self.addEventListener('push',event=>{
  const data=event.data?.json()||{};
  event.waitUntil(self.registration.showNotification('КРУГ · CRM',{
    body:data.body||'В студии есть обновления',tag:data.id,icon:'/phone.svg'
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const crm=tabs.find(tab=>new URL(tab.url).pathname==='/');
    return crm?crm.focus():self.clients.openWindow('/');
  })());
});

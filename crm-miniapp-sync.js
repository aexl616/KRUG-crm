(() => {
  'use strict';

  const TOKEN_KEY = 'krug-app-admin-token';
  const API_URL = '/api/app-admin';
  const POLL_MS = 12000;
  let syncing = false;
  let lastFingerprint = '';

  const statusMap = {
    request: 'заявка',
    confirmed: 'подтверждено',
    in_progress: 'в процессе',
    completed: 'завершено',
    cancelled: 'отменено'
  };

  function categoryForService(serviceId) {
    const id = String(serviceId || '');
    if (id.startsWith('recording')) return 'recording';
    if (id.startsWith('rental')) return 'rent';
    if (id.startsWith('studio-')) return 'studioProduction';
    return 'custom';
  }

  function durationLabel(hours) {
    const value = Number(hours || 0);
    if (!Number.isFinite(value) || value <= 0) return '1 час';
    if (!Number.isInteger(value)) return `${value} ч`;
    const mod10 = value % 10;
    const mod100 = value % 100;
    const suffix = mod10 === 1 && mod100 !== 11 ? 'час' : mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14) ? 'часа' : 'часов';
    return `${value} ${suffix}`;
  }

  async function request(action) {
    const token = (typeof studioManagementToken==='function' && studioManagementToken()) || sessionStorage.getItem(TOKEN_KEY) || '';
    if (!token) return null;
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ action })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.message || 'Mini App sync failed');
    return result.data;
  }

  function localClientId(remoteId) {
    return `miniapp-client-${remoteId}`;
  }

  function localBookingId(remoteId) {
    return `miniapp-booking-${remoteId}`;
  }

  function localPaymentId(remoteId) {
    return `miniapp-payment-${remoteId}`;
  }

  function cleanMiniAppClients(rows) {
    const seen = new Set();
    return (Array.isArray(rows) ? rows : []).filter(client => {
      if (!client || client.source !== 'miniapp') return true;
      const key = String(client.miniAppClientId || client.id || '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function cleanMiniAppBookings(rows) {
    const seen = new Set();
    return (Array.isArray(rows) ? rows : []).filter(booking => {
      if (!booking || booking.source !== 'miniapp') return true;
      const key = String(booking.miniAppBookingId || booking.id || '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function cleanMiniAppPayments(rows) {
    const seen = new Set();
    return (Array.isArray(rows) ? rows : []).filter(payment => {
      if (!payment || payment.source !== 'miniapp') return true;
      const key = String(payment.miniAppBookingId || payment.id || '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function mergeClients(remoteClients) {
    const remoteIds = new Set(remoteClients.filter(Boolean).map(row => String(row.id || '')).filter(Boolean));
    const original = Array.isArray(state.clients) ? state.clients : [];
    const current = cleanMiniAppClients(original).filter(client => client?.source !== 'miniapp' || remoteIds.has(String(client.miniAppClientId || '').trim()) || (state.bookings||[]).some(b=>b.clientId===client.id) || (state.payments||[]).some(p=>p.clientId===client.id));
    const byMiniAppId = new Map(current.filter(Boolean).filter(client => client.miniAppClientId).map(client => [String(client.miniAppClientId), client]));
    const result = [...current];
    let changed = JSON.stringify(original) !== JSON.stringify(current);

    for (const remote of remoteClients) {
      if (!remote?.id || !String(remote.name || '').trim()) continue;
      const remoteId = String(remote.id);
      const existing = result.find(client => remote.legacyCrmId && client.id === remote.legacyCrmId) || byMiniAppId.get(remoteId) || result.find(client => client.id === localClientId(remoteId)) || result.find(client=>KrugClientPicker.nick(remote.telegram)&&KrugClientPicker.nick(client.telegram)===KrugClientPicker.nick(remote.telegram)&&(!client.telegramUserId||!remote.telegramUserId||String(client.telegramUserId)===String(remote.telegramUserId)));
      const next = {
        ...(existing || {}),
        id: existing?.id || localClientId(remoteId),
        miniAppClientId: remoteId,
        source: existing?.source || (remote.legacyCrmId ? 'crm' : 'miniapp'),
        name: String(existing?.name || remote.name || 'Клиент'),
        phone: String(remote.phone || existing?.phone || ''),
        telegram: existing?.crmTelegramEdited ? existing.telegram : String(remote.telegram || existing?.telegram || ''),
        telegramUserId: remote.telegramUserId == null ? null : Number(remote.telegramUserId),
        registeredInApp: remote.registeredInApp === true,
        miniAppCategory: String(remote.category || ''),
        firstStudioVisitAt: remote.firstStudioVisitAt || '',
        appRegisteredAt: remote.appRegisteredAt || '',
        bannedInMiniApp: remote.banned === true,
        loyaltyBalance: Number(remote.loyaltyBalance || 0),
        tags: Array.isArray(existing?.tags) ? existing.tags : [],
        status: existing?.status || 'Новый',
        notes: existing?.notes || existing?.comment || '',
        notesUpdatedAt: existing?.notesUpdatedAt || '',
        comment: existing?.comment || ''
      };

      if (existing) {
        const index = result.findIndex(client => client.id === existing.id);
        if (index >= 0 && JSON.stringify(result[index]) !== JSON.stringify(next)) {
          result[index] = next;
          changed = true;
        }
      } else {
        result.push(next);
        byMiniAppId.set(remoteId, next);
        changed = true;
      }
    }

    if (changed) state.clients = result;
    return { changed, clients: result };
  }

  function mergeBookings(remoteBookings, clients) {
    const remoteIds = new Set(remoteBookings.filter(Boolean).map(row => String(row.id || '')).filter(Boolean));
    const original = Array.isArray(state.bookings) ? state.bookings : [];
    const current = cleanMiniAppBookings(original).filter(booking => booking?.source !== 'miniapp' || remoteIds.has(String(booking.miniAppBookingId || '').trim()));
    const result = [...current];
    let changed = JSON.stringify(original) !== JSON.stringify(current);

    for (const remote of remoteBookings) {
      if (!remote?.id || !remote?.date || !remote?.startTime) continue;
      const remoteId = String(remote.id);
      const existing = current.find(booking => String(booking.miniAppBookingId || '') === remoteId || booking.id === localBookingId(remoteId));
      const client = clients.find(item => String(item.miniAppClientId || '') === String(remote.clientId || ''));
      const next = {
        ...(existing || {}),
        id: existing?.id || localBookingId(remoteId),
        miniAppBookingId: remoteId,
        miniAppRequestId: remote.requestId || '',
        source: 'miniapp',
        clientId: client?.id || existing?.clientId || '',
        clientName: String(remote.clientName || client?.name || ''),
        client: String(remote.clientName || client?.name || ''),
        phone: String(remote.phone || client?.phone || ''),
        telegram: String(remote.telegram || client?.telegram || ''),
        date: String(remote.date),
        time: String(remote.startTime),
        endTime: String(remote.endTime || ''),
        duration: durationLabel(remote.durationHours),
        durationHours: Number(remote.durationHours || 0),
        serviceCategoryId: categoryForService(remote.serviceId),
        serviceId: String(remote.serviceId || ''),
        employeeId: remote.staffId || '',
        employee: remote.staffName || '',
        employeeName: remote.staffName || '',
        serviceName: String(remote.serviceName || 'Услуга Mini App'),
        service: String(remote.serviceName || 'Услуга Mini App'),
        amount: Number(remote.price || 0),
        autoReason:remote.autoReason||null,
        status: statusMap[remote.status] || 'заявка',
        comment: String(remote.comment || ''),
        paymentStatus: String(remote.paymentStatus || 'unpaid'),
        paidAt: remote.paidAt || existing?.paidAt || '',
        paidAmount: Number(remote.paidAmount || 0),
        paymentMethod: String(remote.paymentMethod || ''),
        bonusReserved: Number(remote.bonusReserved || 0),
        bonusSpent: Number(remote.bonusSpent || 0),
        amountDue: Number(remote.amountDue || remote.price || 0),
        createdAt: remote.createdAt || existing?.createdAt || ''
      };

      if (existing) {
        const index = result.findIndex(booking => booking.id === existing.id);
        if (index >= 0 && JSON.stringify(result[index]) !== JSON.stringify(next)) {
          result[index] = next;
          changed = true;
        }
      } else {
        result.push(next);
        changed = true;
      }
    }

    if (changed) state.bookings = result;
    return { changed, bookings: result };
  }

  function mergePayments(remoteBookings, clients, bookings) {
    const original = Array.isArray(state.payments) ? state.payments : [];
    const result = cleanMiniAppPayments(original);
    let changed = JSON.stringify(original) !== JSON.stringify(result);

    for (const remote of remoteBookings) {
      if (!remote?.id || remote.paymentStatus !== 'paid' || remote.paidAmount == null) continue;
      const remoteId = String(remote.id);
      const localBooking = bookings.find(row => String(row.miniAppBookingId || '') === remoteId);
      if (!localBooking) continue;
      const client = clients.find(row => String(row.miniAppClientId || '') === String(remote.clientId || ''));
      const existing = result.find(payment => payment.source === 'miniapp' && String(payment.miniAppBookingId || '') === remoteId)
        || result.find(payment => payment.id === localPaymentId(remoteId));
      const paidDate = String(remote.paidAt || remote.date || '').slice(0, 10) || String(remote.date || '');
      const next = {
        ...(existing || {}),
        id: existing?.id || localPaymentId(remoteId),
        source: 'miniapp',
        miniAppBookingId: remoteId,
        bookingId: localBooking.id,
        date: paidDate,
        client: String(remote.clientName || client?.name || localBooking.client || ''),
        service: String(remote.serviceName || localBooking.serviceName || localBooking.service || 'Услуга Mini App'),
        amount: Number(remote.paidAmount || 0),
        method: String(remote.paymentMethod || 'На студии'),
        comment: 'Оплата записи из Mini App',
        employee: existing?.employee || localBooking.employee || '',
        soundEngineer: existing?.soundEngineer || '',
        performer: existing?.performer || ''
      };

      if (existing) {
        const index = result.findIndex(payment => payment.id === existing.id);
        if (index >= 0 && JSON.stringify(result[index]) !== JSON.stringify(next)) {
          result[index] = next;
          changed = true;
        }
      } else {
        result.push(next);
        changed = true;
      }
    }

    if (changed) state.payments = result;
    return changed;
  }

  function canRenderSafely() {
    const tag = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return false;
    if (document.querySelector('dialog[open], .modal-backdrop, .app-mgmt-modal-backdrop')) return false;
    return true;
  }

  async function syncNow() {
    if (window.KrugCloudState?.enabled()&&(!window.KrugCloudState.ready()||window.KrugCloudState.hasPending()))return;
    if (!currentUser() || syncing || (!(typeof studioManagementToken==='function' && studioManagementToken()) && !sessionStorage.getItem(TOKEN_KEY))) return;
    if (typeof state === 'undefined' || typeof saveState !== 'function') return;
    syncing = true;
    try {
      const [overview, bookings] = await Promise.all([request('overview'), request('bookingsOverview')]);
      if (!overview || !bookings || (window.KrugCloudState?.enabled()&&window.KrugCloudState.hasPending())) return;
      const fingerprint = JSON.stringify({
        clients: (overview.clients || []).map(row => [row.id,row.updatedAt,row.category,row.banned,row.loyaltyBalance,row.telegram,row.legacyCrmId]),
        bookings: (bookings || []).map(row => [row.id,row.status,row.autoReason,row.date,row.startTime,row.endTime,row.paymentStatus,row.paidAt,row.paidAmount,row.paymentMethod,row.bonusReserved,row.amountDue,row.staffId,row.staffName])
      });
      if (fingerprint === lastFingerprint) return;

      const remoteBookings = Array.isArray(bookings) ? bookings : [];
      const clientResult = mergeClients(Array.isArray(overview.clients) ? overview.clients : []);
      const bookingResult = mergeBookings(remoteBookings, clientResult.clients);
      const paymentChanged = mergePayments(remoteBookings, clientResult.clients, bookingResult.bookings);
      lastFingerprint = fingerprint;

      if (clientResult.changed || bookingResult.changed || paymentChanged) {
        saveState();
        if(window.KrugCloudState)window.KrugCloudState.renderWhenIdle();
        else if (canRenderSafely() && typeof render === 'function') render();
        document.dispatchEvent(new CustomEvent('krug:miniapp-synced', {
          detail: { clients: (overview.clients || []).length, bookings: remoteBookings.length }
        }));
      }
    } catch (error) {
      console.warn('[KRUG CRM] Mini App sync failed', error?.message || error);
    } finally {
      syncing = false;
    }
  }

  setTimeout(syncNow, 600);
  setInterval(()=>{if(!document.hidden)syncNow()}, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  document.addEventListener('krug:miniapp-refresh', syncNow);
})();

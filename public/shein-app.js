// منطق برنامج مدير طلبات شي إن (منقول كما هو من الملف الأصلي)
  const STORAGE_KEY = 'shein_orders_lyan_v11';
  const THEME_KEY = 'shein_theme_lyan_v1';

  let state = {
    fxRate: 412,
    usdRate: 3.83,
    displayCurrency: 'SAR',
    notificationsEnabled: false,
    orders: [],
    shipments: [],
    activityLogs: []
  };

  let draftImages = [];
  let draftShipmentImages = [];
  let viewerContext = null;
  let viewerZoom = 1;
  let viewerRotate = 0;

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    document.getElementById('themeIconSun').style.display = isDark ? 'block' : 'none';
    document.getElementById('themeIconMoon').style.display = isDark ? 'none' : 'block';
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    showToast(next === 'dark' ? 'تم تفعيل الوضع الليلي' : 'تم تفعيل الوضع المشرق');
  }

  function applyLoadedState(parsed) {
    parsed = parsed || {};
    state.fxRate = Number(parsed.fxRate) > 0 ? Number(parsed.fxRate) : 412;
    state.usdRate = Number(parsed.usdRate) > 0 ? Number(parsed.usdRate) : 3.83;
    state.displayCurrency = normalizeCurrency(parsed.displayCurrency);
    state.notificationsEnabled = Boolean(parsed.notificationsEnabled);
    state.orders = Array.isArray(parsed.orders) ? parsed.orders : [];
    state.shipments = Array.isArray(parsed.shipments) ? parsed.shipments : [];
    state.activityLogs = Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [];
    document.getElementById('fxRateInput').value = state.fxRate;
    document.getElementById('usdRateInput').value = state.usdRate;
    updateCurrencyButtons();
  }

  // البيانات تأتي من حساب التاجرة (وليس من الجهاز)، والوضع الليلي فقط يُحفظ على الجهاز
  function loadState(initial) {
    const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(savedTheme);
    applyLoadedState(initial);
  }

  // يحفظ التغييرات في حساب التاجرة لتظهر على كل أجهزتها
  function saveState() {
    if (window.sheinCloud) window.sheinCloud.save(state);
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function triggerActionNotification(message) {
    const nowTime = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    state.activityLogs.unshift({
      id: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      text: `${message} (${nowTime})`
    });
    if (state.activityLogs.length > 25) {
      state.activityLogs = state.activityLogs.slice(0, 25);
    }
    saveState();
    renderNotifications();
    showToast(message);

    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('مدير طلبات شي إن', { body: message });
      } catch (e) {}
    }
  }

  function clearActivityLogs() {
    state.activityLogs = [];
    saveState();
    renderNotifications();
    renderNotificationsModalContent();
    showToast('تم مسح سجل الإشعارات');
  }

  function onFxRateInput(e) {
    const val = parseFloat(e.target.value);
    if (val > 0) {
      state.fxRate = val;
      saveState();
      renderAll();
    }
  }

  function onUsdRateInput(e) {
    const val = parseFloat(e.target.value);
    if (val > 0) {
      state.usdRate = val;
      saveState();
      renderAll();
    }
  }

  // العملات المتاحة: ريال سعودي، ريال يمني، دولار أمريكي
  function normalizeCurrency(curr) {
    return curr === 'YER' || curr === 'USD' ? curr : 'SAR';
  }

  function setDisplayCurrency(curr) {
    state.displayCurrency = curr;
    saveState();
    updateCurrencyButtons();
    renderAll();
  }

  function updateCurrencyButtons() {
    document.getElementById('viewSAR').classList.toggle('active', state.displayCurrency === 'SAR');
    document.getElementById('viewYER').classList.toggle('active', state.displayCurrency === 'YER');
    document.getElementById('viewUSD').classList.toggle('active', state.displayCurrency === 'USD');
  }

  function convertAmount(amount, fromCurr, toCurr) {
    const num = parseFloat(amount) || 0;
    const rate = state.fxRate > 0 ? state.fxRate : 412;
    const usdRate = state.usdRate > 0 ? state.usdRate : 3.83;
    if (fromCurr === toCurr) return num;
    // التحويل يمر عبر الريال السعودي: 1 ر.س = rate ر.ي ، 1 $ = usdRate ر.س
    let inSar = num;
    if (fromCurr === 'YER') inSar = num / rate;
    else if (fromCurr === 'USD') inSar = num * usdRate;
    if (toCurr === 'YER') return inSar * rate;
    if (toCurr === 'USD') return inSar / usdRate;
    return inSar;
  }

  function formatMoney(amount, curr = state.displayCurrency) {
    const rounded = Math.round((parseFloat(amount) || 0) * 100) / 100;
    const formatted = rounded.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
      maximumFractionDigits: 2
    });
    const label = curr === 'USD' ? '$' : curr === 'SAR' ? 'ر.س' : 'ر.ي';
    return `${formatted} ${label}`;
  }

  function getTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function addDaysStr(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getShipmentStatusBadge(status) {
    const st = status || 'قيد التجهيز';
    if (st === 'وصلت') return `<span class="badge b-paid">✓ ${escapeHtml(st)}</span>`;
    if (st === 'تم الشحن' || st === 'في الطريق') return `<span class="badge b-sky">🚚 ${escapeHtml(st)}</span>`;
    if (st === 'متأخرة') return `<span class="badge b-unpaid">⚠ ${escapeHtml(st)}</span>`;
    return `<span class="badge b-partial">⏳ ${escapeHtml(st)}</span>`;
  }

  function getScheduleAlerts() {
    const today = getTodayStr();
    const tomorrow = addDaysStr(1);
    const alerts = [];

    state.orders.forEach(order => {
      if (!order.expectedDate) return;
      const name = order.customerName || 'زبونة بدون اسم';
      if (order.expectedDate < today) {
        alerts.push(`طلب "${name}" تأخر عن موعد الوصول المتوقع (${order.expectedDate})`);
      } else if (order.expectedDate === today) {
        alerts.push(`اليوم موعد الوصول المتوقع لطلب "${name}" (${order.expectedDate})`);
      } else if (order.expectedDate === tomorrow) {
        alerts.push(`غداً موعد الوصول المتوقع لطلب "${name}" (${order.expectedDate})`);
      }
    });

    state.shipments.forEach(sh => {
      if (!sh.expectedDate || sh.status === 'وصلت') return;
      const label = sh.tracking || sh.description || 'شحنة';
      if (sh.expectedDate < today) {
        alerts.push(`شحنة "${label}" تأخرت عن موعد الوصول المتوقع (${sh.expectedDate})`);
      } else if (sh.expectedDate === today) {
        alerts.push(`اليوم موعد الوصول المتوقع لشحنة "${label}" (${sh.expectedDate})`);
      } else if (sh.expectedDate === tomorrow) {
        alerts.push(`غداً موعد الوصول المتوقع لشحنة "${label}" (${sh.expectedDate})`);
      }
    });

    return alerts;
  }

  function getAllNotifications() {
    const scheduleAlerts = getScheduleAlerts();
    const logItems = state.activityLogs.map(l => l.text);
    return [...logItems, ...scheduleAlerts];
  }

  function renderNotifications() {
    const combined = getAllNotifications();
    const badge = document.getElementById('notifBadge');
    if (combined.length > 0) {
      badge.style.display = 'grid';
      badge.textContent = combined.length;
    } else {
      badge.style.display = 'none';
    }
  }

  function renderNotificationsModalContent() {
    const combined = getAllNotifications();
    const box = document.getElementById('notifModalContent');
    if (!combined.length) {
      box.innerHTML = `<div class="notif-empty-box">لا توجد إشعارات مسجلة حالياً. ستظهر هنا كل عمليات الإضافة والحذف وتنبيهات مواعيد الوصول.</div>`;
      return;
    }
    box.innerHTML = `<ul class="notif-modal-list">${combined.map(msg => `<li class="notif-item-card">${escapeHtml(msg)}</li>`).join('')}</ul>`;
  }

  function openNotificationsModal() {
    renderNotificationsModalContent();
    document.getElementById('notificationsModal').classList.add('open');
  }

  function closeNotificationsModal() {
    document.getElementById('notificationsModal').classList.remove('open');
  }

  function enableBrowserNotifications() {
    state.notificationsEnabled = true;
    saveState();

    if (!('Notification' in window)) {
      showToast('تم تفعيل التنبيهات داخل الصفحة');
      return;
    }

    if (Notification.permission === 'granted') {
      showToast('إشعارات الجهاز مفعلة');
      new Notification('مدير طلبات شي إن', { body: 'إشعارات الإضافة والحذف والتنبيهات مفعلة!' });
    } else if (Notification.permission !== 'denied') {
      Notification.requestPermission().then(perm => {
        if (perm === 'granted') {
          showToast('تم تفعيل إشعارات المتصفح بنجاح');
          new Notification('مدير طلبات شي إن', { body: 'تم تفعيل الإشعارات بنجاح!' });
        } else {
          showToast('تم تفعيل التنبيهات داخل الصفحة');
        }
      });
    } else {
      showToast('إشعارات المتصفح محظورة من الإعدادات، التنبيهات داخل الصفحة مفعلة');
    }
  }

  function syncModalTotal() {
    const paid = parseFloat(document.getElementById('bundlePaid').value) || 0;
    const rem = parseFloat(document.getElementById('bundleRemaining').value) || 0;
    const total = Math.round((paid + rem) * 100) / 100;
    document.getElementById('bundleTotalPreview').value = total;
  }

  function calcOrderMetrics(order, targetCurr = state.displayCurrency) {
    const b = order.bundle || {};
    const curr = normalizeCurrency(b.currency);
    const qty = Math.max(1, parseInt(b.qty, 10) || 1);

    const paidAmount = convertAmount(b.paid, curr, targetCurr);
    const remainingAmount = convertAmount(b.remaining, curr, targetCurr);
    const totalAmount = paidAmount + remainingAmount;
    const shippingCost = convertAmount(b.shipping, curr, targetCurr);

    let paymentState = 'unpaid';
    if (totalAmount > 0 && remainingAmount <= 0) {
      paymentState = 'paid';
    } else if (paidAmount > 0 && remainingAmount > 0) {
      paymentState = 'partial';
    }

    return {
      qty,
      paidAmount,
      remainingAmount,
      totalAmount,
      shippingCost,
      paymentState
    };
  }

  function renderStats() {
    const curr = state.displayCurrency;
    const otherCurr = curr === 'SAR' ? 'YER' : 'SAR';

    let totalSales = 0;
    let totalPaid = 0;
    let totalRemaining = 0;
    let totalShipping = 0;
    let totalPieces = 0;

    state.orders.forEach(o => {
      const m = calcOrderMetrics(o, curr);
      totalSales += m.totalAmount;
      totalPaid += m.paidAmount;
      totalRemaining += m.remainingAmount;
      totalShipping += m.shippingCost;
      totalPieces += m.qty;
    });

    const equivSales = convertAmount(totalSales, curr, otherCurr);

    document.getElementById('statsGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">إجمالي الطلبات</span>
          <span class="stat-icon ic-orders">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          </span>
        </div>
        <div class="stat-value">${state.orders.length}</div>
        <div class="stat-sub">${totalPieces} قطعة إجمالاً</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">المدفوع والباقي</span>
          <span class="stat-icon ic-sales">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
          </span>
        </div>
        <div class="stat-value">${formatMoney(totalPaid, curr)}</div>
        <div class="stat-sub due-line">الباقي من الدفع: ${formatMoney(totalRemaining, curr)}</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">شحن القطع (الزبائن)</span>
          <span class="stat-icon ic-cost">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
          </span>
        </div>
        <div class="stat-value">${formatMoney(totalShipping, curr)}</div>
        <div class="stat-sub">تكلفة شحن خاصة بالزبائن</div>
      </div>

      <div class="stat-card profit-card">
        <div class="stat-top">
          <span class="stat-label">إجمالي المبالغ</span>
          <span class="stat-icon ic-profit">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M12 6v12"/><path d="M15 9.5a3 3 0 0 0-3-2.5c-1.7 0-3 1.1-3 2.5s1.3 2.2 3 2.5 3 1.1 3 2.5-1.3 2.5-3 2.5a3 3 0 0 1-3-2.5"/></svg>
          </span>
        </div>
        <div class="stat-value">${formatMoney(totalSales, curr)}</div>
        <div class="stat-sub">ما يعادل: ${formatMoney(equivSales, otherCurr)}</div>
      </div>
    `;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // طيّ قائمة الطلبات وقائمة الشحنات حتى لا تطول الصفحة: مطويتان في البداية وتفتحان بالسهم
  const foldOpen = { orders: false, shipments: false };

  // القائمة الفارغة تبقى ظاهرة دائماً لأن فيها أزرار البداية
  function applyFold(kind, count, total) {
    const toggle = document.getElementById(kind + 'Toggle');
    const list = document.getElementById(kind + 'List');
    const countEl = document.getElementById(kind + 'Count');
    if (!toggle || !list) return;
    const hasAny = total > 0;
    const open = !hasAny || foldOpen[kind];
    toggle.hidden = !hasAny;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.classList.toggle('open', open);
    list.hidden = !open;
    if (countEl) countEl.textContent = count;
  }

  function toggleFold(kind) {
    foldOpen[kind] = !foldOpen[kind];
    if (kind === 'orders') renderOrders(); else renderShipmentsSidebar();
  }

  // البحث أو التصفية يفتحان قائمة الطلبات لتظهر النتائج
  function onOrdersFilterChange() {
    foldOpen.orders = true;
    renderOrders();
  }

  function renderShipmentsSidebar() {
    const container = document.getElementById('shipmentsList');
    applyFold('shipments', state.shipments.length, state.shipments.length);
    if (!state.shipments.length) {
      container.innerHTML = `
        <div class="side-empty">
          لا توجد شحنات في <strong>شحناتي</strong> بعد.<br/>
          أضيفي رمز التتبع وعدد القطع والحالة وموعد الوصول والوصف والصور لتسهيل متابعتها.
        </div>
      `;
      return;
    }

    container.innerHTML = state.shipments.map(sh => {
      const imgs = Array.isArray(sh.images) ? sh.images : [];
      const qty = Math.max(1, parseInt(sh.qty, 10) || 1);
      const statusBadge = getShipmentStatusBadge(sh.status);
      const expectedLine = sh.expectedDate
        ? `<div class="shipment-meta-line">📅 الوصول المتوقع: ${escapeHtml(sh.expectedDate)}</div>`
        : '';

      const thumbsHtml = imgs.length
        ? `<div class="shipment-thumbs">${imgs.map((src, idx) => `
            <button type="button" class="shipment-thumb-btn" title="فتح وتكبير الصورة ${idx + 1}" onclick="openViewer({ type: 'shipment', id: '${sh.id}', idx: ${idx} })">
              <img src="${escapeHtml(src)}" alt="صورة الشحنة ${idx + 1}" />
            </button>
          `).join('')}</div>`
        : '';

      return `
        <div class="shipment-card">
          <div class="shipment-top">
            <span class="shipment-code">🔖 ${escapeHtml(sh.tracking || 'بدون رمز تتبع')}</span>
          </div>
          <div class="shipment-badges">
            ${statusBadge}
            <span class="badge b-sky">عدد القطع: ${qty}</span>
            <span class="badge b-neutral">${imgs.length} صورة</span>
          </div>
          ${expectedLine}
          <div class="shipment-desc">${escapeHtml(sh.description || 'بدون وصف للقطع')}</div>
          ${thumbsHtml}
          <div class="shipment-actions">
            ${imgs.length ? `<button type="button" class="btn btn-sm btn-sky" onclick="openViewer({ type: 'shipment', id: '${sh.id}', idx: 0 })">فتح وتكبير الصور 🔍</button>` : ''}
            <button type="button" class="btn btn-sm" onclick="openShipmentModal('${sh.id}')">تعديل</button>
            <button type="button" class="btn btn-sm btn-rose" onclick="deleteShipment('${sh.id}')">حذف</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function openShipmentModal(shipmentId = null) {
    if (shipmentId) {
      const sh = state.shipments.find(s => s.id === shipmentId);
      if (!sh) return;
      document.getElementById('shipmentModalTitle').textContent = 'تعديل شحنة في "شحناتي"';
      document.getElementById('editShipmentId').value = sh.id;
      document.getElementById('shipmentTracking').value = sh.tracking || '';
      document.getElementById('shipmentQty').value = sh.qty || 1;
      document.getElementById('shipmentStatus').value = sh.status || 'قيد التجهيز';
      document.getElementById('shipmentExpectedDate').value = sh.expectedDate || '';
      document.getElementById('shipmentDesc').value = sh.description || '';
      draftShipmentImages = Array.isArray(sh.images) ? [...sh.images] : [];
    } else {
      document.getElementById('shipmentModalTitle').textContent = 'إضافة شحنة إلى "شحناتي"';
      document.getElementById('editShipmentId').value = '';
      document.getElementById('shipmentTracking').value = '';
      document.getElementById('shipmentQty').value = 1;
      document.getElementById('shipmentStatus').value = 'قيد التجهيز';
      document.getElementById('shipmentExpectedDate').value = '';
      document.getElementById('shipmentDesc').value = '';
      draftShipmentImages = [];
    }
    renderDraftShipmentImages();
    document.getElementById('shipmentModal').classList.add('open');
  }

  function closeShipmentModal() {
    document.getElementById('shipmentModal').classList.remove('open');
  }

  function renderDraftShipmentImages() {
    const grid = document.getElementById('shipmentImagesPreview');
    grid.innerHTML = draftShipmentImages.map((src, idx) => `
      <div class="thumb-card">
        <img src="${escapeHtml(src)}" alt="صورة ${idx + 1}" onclick="openViewer({ type: 'draftShipment', id: null, idx: ${idx} })" />
        <button type="button" class="thumb-remove" title="حذف الصورة" onclick="removeDraftShipmentImage(${idx})">×</button>
      </div>
    `).join('');
  }

  function removeDraftShipmentImage(idx) {
    draftShipmentImages.splice(idx, 1);
    renderDraftShipmentImages();
    showToast('تم حذف الصورة');
  }

  async function handleShipmentImages(input) {
    const files = Array.from(input.files || []);
    if (!files.length) return;
    for (const file of files) {
      const compressed = await compressImageFile(file);
      draftShipmentImages.push(compressed);
    }
    renderDraftShipmentImages();
    showToast(`تمت إضافة ${files.length} صورة للشحنة`);
    input.value = '';
  }

  function saveShipment() {
    const editId = document.getElementById('editShipmentId').value;
    const tracking = document.getElementById('shipmentTracking').value.trim();
    const qty = Math.max(1, parseInt(document.getElementById('shipmentQty').value, 10) || 1);
    const status = document.getElementById('shipmentStatus').value || 'قيد التجهيز';
    const expectedDate = document.getElementById('shipmentExpectedDate').value;
    const description = document.getElementById('shipmentDesc').value.trim();
    const label = tracking || description || 'شحنة جديدة';

    if (editId) {
      const idx = state.shipments.findIndex(s => s.id === editId);
      if (idx !== -1) {
        state.shipments[idx] = {
          ...state.shipments[idx],
          tracking,
          qty,
          status,
          expectedDate,
          description,
          images: [...draftShipmentImages]
        };
      }
      saveState();
      closeShipmentModal();
      renderAll();
      triggerActionNotification(`تم تعديل الشحنة "${label}" (${status}) في شحناتي`);
    } else {
      state.shipments.unshift({
        id: 'sh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        createdAt: new Date().toISOString(),
        tracking,
        qty,
        status,
        expectedDate,
        description,
        images: [...draftShipmentImages]
      });
      saveState();
      closeShipmentModal();
      renderAll();
      triggerActionNotification(`تمت إضافة الشحنة "${label}" (${status}) إلى شحناتي`);
    }
  }

  function deleteShipment(shipmentId) {
    const target = state.shipments.find(s => s.id === shipmentId);
    const label = target?.tracking || target?.description || 'هذه الشحنة';
    if (!confirm(`هل أنتِ متأكدة من حذف "${label}" من شحناتي؟`)) return;
    state.shipments = state.shipments.filter(s => s.id !== shipmentId);
    saveState();
    renderAll();
    triggerActionNotification(`تم حذف "${label}" من شحناتي`);
  }

  function loadDemoData() {
    state.orders = [
      {
        id: 'demo_1',
        createdAt: new Date().toISOString(),
        orderDate: getTodayStr(),
        expectedDate: addDaysStr(2),
        customerName: 'أم خالد',
        customerPhone: '771234567',
        notes: 'تفضل التواصل عبر واتساب عند وصول الشحنة',
        bundle: {
          code: 'SKU-884120 / SKU-552109',
          tracking: 'TRK-77889911',
          qty: 2,
          description: 'فستان ميدي مقاس M أسود + حقيبة كتف بنية',
          currency: 'SAR',
          paid: 80,
          remaining: 60,
          shipping: 15
        },
        images: []
      }
    ];
    state.shipments = [
      {
        id: 'sh_demo_1',
        createdAt: new Date().toISOString(),
        tracking: 'TRK-77889911',
        qty: 3,
        status: 'في الطريق',
        expectedDate: addDaysStr(2),
        description: 'قطع مشتركة: فستان الزبونة الأولى + شنطة وحذاء الزبونة الثانية',
        images: []
      }
    ];
    saveState();
    renderAll();
    triggerActionNotification('تم تحميل بيانات تجريبية بنجاح');
  }

  function renderOrders() {
    const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
    const payFilter = document.getElementById('paymentFilter').value;
    const curr = state.displayCurrency;
    const today = getTodayStr();

    const filtered = state.orders.filter(order => {
      const b = order.bundle || {};
      const m = calcOrderMetrics(order, curr);
      if (payFilter !== 'all' && m.paymentState !== payFilter) return false;
      if (q) {
        const hay = [
          order.customerName,
          order.customerPhone,
          order.notes,
          order.orderDate,
          order.expectedDate,
          b.code,
          b.tracking,
          b.description
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const listEl = document.getElementById('ordersList');
    applyFold('orders', filtered.length, state.orders.length);
    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon-wrap">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/>
              <path d="M3 6h18"/>
              <path d="M16 10a4 4 0 0 1-8 0"/>
            </svg>
          </div>
          <p style="font-size:17px; font-weight:800; color:var(--ink); margin:0 0 6px;">لا توجد طلبات مسجلة حالياً</p>
          <p style="font-size:13px; margin:0;">ابدئي بإضافة أول طلب لزبونة مع إدخال القطع دفعة واحدة ورفع عدة صور بحجم واضح وقابل للفتح والتكبير.</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary" onclick="openOrderModal()">+ إضافة طلب زبونة جديد</button>
            <button type="button" class="btn" onclick="loadDemoData()">تحميل بيانات تجريبية للتجربة</button>
          </div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.map(order => {
      const b = order.bundle || {};
      const m = calcOrderMetrics(order, curr);
      const payBadge =
        m.paymentState === 'paid'
          ? '<span class="badge b-paid">مدفوع بالكامل</span>'
          : m.paymentState === 'partial'
          ? `<span class="badge b-partial">متبقي: ${formatMoney(m.remainingAmount, curr)}</span>`
          : '<span class="badge b-unpaid">غير مدفوع</span>';

      let expectedBadge = '';
      if (order.expectedDate) {
        const isDue = order.expectedDate <= today;
        expectedBadge = `<span class="badge ${isDue ? 'b-partial' : 'b-purple'}">🚚 الوصول المتوقع: ${escapeHtml(order.expectedDate)}</span>`;
      }

      const imgs = Array.isArray(order.images) ? order.images : [];
      const galleryHtml = imgs.length
        ? `<div class="gallery-strip">${imgs.map((src, idx) => `
            <button type="button" class="gallery-btn" onclick="openViewer({ type: 'order', id: '${order.id}', idx: ${idx} })">
              <img class="gallery-img" src="${escapeHtml(src)}" alt="صورة ${idx + 1}" />
              <span>فتح وتكبير ${idx + 1} 🔍</span>
            </button>
          `).join('')}</div>`
        : '';

      return `
        <article class="order-card">
          <div class="order-top">
            <div>
              <h3 class="customer-name">${escapeHtml(order.customerName || 'زبونة بدون اسم')}</h3>
              <div class="customer-meta">
                ${order.customerPhone ? `<span>📞 ${escapeHtml(order.customerPhone)}</span>` : ''}
                ${payBadge}
                <span class="badge b-sky">عدد القطع: ${m.qty}</span>
                ${order.orderDate ? `<span class="badge b-neutral">📅 تاريخ الطلب: ${escapeHtml(order.orderDate)}</span>` : ''}
                ${expectedBadge}
              </div>
            </div>
            <div class="order-actions">
              <button type="button" class="btn btn-sm btn-emerald" onclick="openInvoiceModal('${order.id}')">فاتورة واتساب</button>
              <button type="button" class="btn btn-sm" onclick="openOrderModal('${order.id}')">تعديل</button>
              <button type="button" class="btn btn-sm btn-rose" onclick="deleteOrder('${order.id}')">حذف</button>
            </div>
          </div>

          ${order.notes ? `<div class="order-note">ملاحظة: ${escapeHtml(order.notes)}</div>` : ''}

          <div class="bundle-box">
            <div class="bundle-header">
              <p class="bundle-title">${escapeHtml(b.description || 'وصف القطع غير محدد')}</p>
              <span class="badge b-sky">${m.qty} قطعة</span>
            </div>
            <div class="bundle-details">
              ${b.code ? `<div class="bundle-row"><span>كود القطع:</span><strong>${escapeHtml(b.code)}</strong></div>` : ''}
              ${b.tracking ? `<div class="bundle-row"><span>كود التتبع:</span><strong>${escapeHtml(b.tracking)}</strong></div>` : ''}
              <div class="bundle-row"><span>عدد القطع:</span><strong>${m.qty}</strong></div>
              <div class="bundle-row"><span>المدفوع:</span><strong>${formatMoney(m.paidAmount, curr)}</strong></div>
              <div class="bundle-row"><span>الباقي من الدفع:</span><strong class="due-line">${formatMoney(m.remainingAmount, curr)}</strong></div>
              <div class="bundle-row"><span>تكلفة شحن القطع (خاصة بالزبونة):</span><strong>${formatMoney(m.shippingCost, curr)}</strong></div>
              <div class="bundle-row"><span>إجمالي المبلغ (المدفوع + الباقي):</span><strong class="highlight-total">${formatMoney(m.totalAmount, curr)}</strong></div>
            </div>
            ${galleryHtml}
          </div>

          <div class="order-summary-bar">
            <div class="sum-box">
              <div class="k">المدفوع</div>
              <div class="v">${formatMoney(m.paidAmount, curr)}</div>
            </div>
            <div class="sum-box">
              <div class="k">الباقي من الدفع</div>
              <div class="v due-line">${formatMoney(m.remainingAmount, curr)}</div>
            </div>
            <div class="sum-box">
              <div class="k">تكلفة شحن القطع</div>
              <div class="v">${formatMoney(m.shippingCost, curr)}</div>
            </div>
            <div class="sum-box">
              <div class="k">إجمالي المبلغ</div>
              <div class="v highlight-total">${formatMoney(m.totalAmount, curr)}</div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderAll() {
    renderStats();
    renderOrders();
    renderShipmentsSidebar();
    renderNotifications();
  }

  function openViewer(ctx) {
    viewerContext = { ...ctx };
    viewerZoom = 1;
    viewerRotate = 0;
    renderViewerContent();
    document.getElementById('imageViewerModal').classList.add('open');
  }

  function adjustViewerZoom(delta) {
    viewerZoom = Math.min(4, Math.max(0.75, Math.round((viewerZoom + delta) * 100) / 100));
    applyViewerTransform();
  }

  function toggleQuickZoom() {
    viewerZoom = viewerZoom > 1 ? 1 : 2;
    applyViewerTransform();
  }

  function resetViewerTransform() {
    viewerZoom = 1;
    viewerRotate = 0;
    applyViewerTransform();
  }

  function rotateViewerImage() {
    viewerRotate = (viewerRotate + 90) % 360;
    applyViewerTransform();
  }

  function applyViewerTransform() {
    const img = document.getElementById('activeZoomImg');
    const lbl = document.getElementById('zoomPctLabel');
    if (img) {
      img.style.transform = `scale(${viewerZoom}) rotate(${viewerRotate}deg)`;
      img.classList.toggle('zoomed', viewerZoom > 1);
    }
    if (lbl) {
      lbl.textContent = `${Math.round(viewerZoom * 100)}%`;
    }
  }

  function renderViewerContent() {
    if (!viewerContext) return;
    let imgs = [];
    let metaHtml = '';

    if (viewerContext.type === 'shipment') {
      const sh = state.shipments.find(s => s.id === viewerContext.id);
      if (!sh) return;
      imgs = sh.images || [];
      const qty = Math.max(1, parseInt(sh.qty, 10) || 1);
      metaHtml = `
        <div><strong>القسم:</strong> شحناتي</div>
        <div><strong>رمز التتبع:</strong> ${escapeHtml(sh.tracking || '—')}</div>
        <div><strong>عدد القطع:</strong> ${qty}</div>
        <div><strong>حالة الشحنة:</strong> ${escapeHtml(sh.status || 'قيد التجهيز')}</div>
        <div><strong>موعد الوصول المتوقع:</strong> ${escapeHtml(sh.expectedDate || '—')}</div>
        <div><strong>وصف القطع:</strong> ${escapeHtml(sh.description || '—')}</div>
      `;
    } else if (viewerContext.type === 'draftShipment') {
      imgs = draftShipmentImages;
      const trk = document.getElementById('shipmentTracking').value.trim() || '—';
      const qty = Math.max(1, parseInt(document.getElementById('shipmentQty').value, 10) || 1);
      const st = document.getElementById('shipmentStatus').value || 'قيد التجهيز';
      const exp = document.getElementById('shipmentExpectedDate').value || '—';
      const desc = document.getElementById('shipmentDesc').value.trim() || '—';
      metaHtml = `
        <div><strong>القسم:</strong> معاينة شحنة جديدة</div>
        <div><strong>رمز التتبع:</strong> ${escapeHtml(trk)}</div>
        <div><strong>عدد القطع:</strong> ${qty}</div>
        <div><strong>حالة الشحنة:</strong> ${escapeHtml(st)}</div>
        <div><strong>موعد الوصول المتوقع:</strong> ${escapeHtml(exp)}</div>
        <div><strong>وصف القطع:</strong> ${escapeHtml(desc)}</div>
      `;
    } else if (viewerContext.type === 'order') {
      const order = state.orders.find(o => o.id === viewerContext.id);
      if (!order) return;
      const b = order.bundle || {};
      const curr = state.displayCurrency;
      const m = calcOrderMetrics(order, curr);
      imgs = order.images || [];
      metaHtml = `
        <div><strong>الزبونة:</strong> ${escapeHtml(order.customerName || 'زبونة بدون اسم')}</div>
        <div><strong>كود القطع:</strong> ${escapeHtml(b.code || '—')}</div>
        <div><strong>كود التتبع:</strong> ${escapeHtml(b.tracking || '—')}</div>
        <div><strong>عدد القطع:</strong> ${m.qty}</div>
        <div><strong>وصف القطع:</strong> ${escapeHtml(b.description || '—')}</div>
        <div><strong>إجمالي المبلغ:</strong> <span class="highlight-total">${formatMoney(m.totalAmount, curr)}</span></div>
      `;
    } else if (viewerContext.type === 'draftOrder') {
      imgs = draftImages;
      const desc = document.getElementById('bundleDesc').value.trim() || 'لم يُدخل وصف بعد';
      const code = document.getElementById('bundleCode').value.trim() || '—';
      const tracking = document.getElementById('bundleTracking').value.trim() || '—';
      const qty = document.getElementById('bundleQty').value || '1';
      metaHtml = `
        <div><strong>كود القطع:</strong> ${escapeHtml(code)}</div>
        <div><strong>كود التتبع:</strong> ${escapeHtml(tracking)}</div>
        <div><strong>عدد القطع:</strong> ${escapeHtml(String(qty))}</div>
        <div><strong>وصف القطع:</strong> ${escapeHtml(desc)}</div>
      `;
    }

    if (!imgs.length) return;
    const idx = Math.max(0, Math.min(viewerContext.idx || 0, imgs.length - 1));
    viewerContext.idx = idx;

    const thumbsHtml = imgs.length > 1
      ? `<div class="lightbox-thumbs">${imgs.map((s, i) => `
          <img src="${escapeHtml(s)}" class="${i === idx ? 'active' : ''}" onclick="viewerContext.idx=${i}; viewerZoom=1; viewerRotate=0; renderViewerContent();" alt="مصغرة ${i + 1}" />
        `).join('')}</div>`
      : '';

    document.getElementById('imageViewerBody').innerHTML = `
      <div class="lightbox-layout">
        <div class="zoom-toolbar">
          <button type="button" class="btn btn-sm" onclick="adjustViewerZoom(0.35)">تكبير +</button>
          <span id="zoomPctLabel" style="font-size:12px; font-weight:800; min-width:46px; text-align:center;">${Math.round(viewerZoom * 100)}%</span>
          <button type="button" class="btn btn-sm" onclick="adjustViewerZoom(-0.35)">تصغير -</button>
          <button type="button" class="btn btn-sm" onclick="rotateViewerImage()">تدوير ↻</button>
          <button type="button" class="btn btn-sm" onclick="resetViewerTransform()">إعادة الضبط</button>
        </div>
        <div class="zoom-stage">
          <img id="activeZoomImg" class="lightbox-img ${viewerZoom > 1 ? 'zoomed' : ''}" src="${escapeHtml(imgs[idx])}" alt="معاينة الصورة" onclick="toggleQuickZoom()" style="transform: scale(${viewerZoom}) rotate(${viewerRotate}deg);" />
        </div>
        ${thumbsHtml}
        <div class="lightbox-meta">${metaHtml}</div>
      </div>
    `;
  }

  function closeImageViewerModal() {
    document.getElementById('imageViewerModal').classList.remove('open');
  }

  function renderDraftImages() {
    const grid = document.getElementById('modalImagesPreview');
    grid.innerHTML = draftImages.map((src, idx) => `
      <div class="thumb-card">
        <img src="${escapeHtml(src)}" alt="صورة ${idx + 1}" onclick="openViewer({ type: 'draftOrder', id: null, idx: ${idx} })" />
        <button type="button" class="thumb-remove" title="حذف الصورة" onclick="removeDraftImage(${idx})">×</button>
      </div>
    `).join('');
  }

  function removeDraftImage(idx) {
    draftImages.splice(idx, 1);
    renderDraftImages();
    triggerActionNotification('تم حذف صورة من الطلب');
  }

  function compressImageFile(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const maxW = 900;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleMultiImages(input) {
    const files = Array.from(input.files || []);
    if (!files.length) return;
    for (const file of files) {
      const compressed = await compressImageFile(file);
      draftImages.push(compressed);
    }
    renderDraftImages();
    triggerActionNotification(`تمت إضافة ${files.length} صورة للطلب`);
    input.value = '';
  }

  function openOrderModal(orderId = null) {
    if (orderId) {
      const order = state.orders.find(o => o.id === orderId);
      if (!order) return;
      const b = order.bundle || {};
      document.getElementById('orderModalTitle').textContent = 'تعديل طلب الزبونة';
      document.getElementById('editOrderId').value = order.id;
      document.getElementById('custName').value = order.customerName || '';
      document.getElementById('custPhone').value = order.customerPhone || '';
      document.getElementById('orderDate').value = order.orderDate || '';
      document.getElementById('expectedDate').value = order.expectedDate || '';
      document.getElementById('orderNotes').value = order.notes || '';

      document.getElementById('bundleCode').value = b.code || '';
      document.getElementById('bundleTracking').value = b.tracking || '';
      document.getElementById('bundleQty').value = b.qty || 1;
      document.getElementById('bundleCurrency').value = b.currency || state.displayCurrency;
      document.getElementById('bundlePaid').value = b.paid ?? '';
      document.getElementById('bundleRemaining').value = b.remaining ?? '';
      document.getElementById('bundleShipping').value = b.shipping ?? '';
      document.getElementById('bundleDesc').value = b.description || '';

      draftImages = Array.isArray(order.images) ? [...order.images] : [];
    } else {
      document.getElementById('orderModalTitle').textContent = 'إضافة طلب جديد';
      document.getElementById('editOrderId').value = '';
      document.getElementById('custName').value = '';
      document.getElementById('custPhone').value = '';
      document.getElementById('orderDate').value = getTodayStr();
      document.getElementById('expectedDate').value = '';
      document.getElementById('orderNotes').value = '';

      document.getElementById('bundleCode').value = '';
      document.getElementById('bundleTracking').value = '';
      document.getElementById('bundleQty').value = 1;
      document.getElementById('bundleCurrency').value = state.displayCurrency;
      document.getElementById('bundlePaid').value = '';
      document.getElementById('bundleRemaining').value = '';
      document.getElementById('bundleShipping').value = '';
      document.getElementById('bundleDesc').value = '';

      draftImages = [];
    }

    syncModalTotal();
    renderDraftImages();
    document.getElementById('orderModal').classList.add('open');
  }

  function closeOrderModal() {
    document.getElementById('orderModal').classList.remove('open');
  }

  function saveOrder() {
    const editId = document.getElementById('editOrderId').value;
    const customerName = document.getElementById('custName').value.trim();
    const customerPhone = document.getElementById('custPhone').value.trim();
    const orderDate = document.getElementById('orderDate').value;
    const expectedDate = document.getElementById('expectedDate').value;
    const notes = document.getElementById('orderNotes').value.trim();

    const bundle = {
      code: document.getElementById('bundleCode').value.trim(),
      tracking: document.getElementById('bundleTracking').value.trim(),
      qty: Math.max(1, parseInt(document.getElementById('bundleQty').value, 10) || 1),
      currency: document.getElementById('bundleCurrency').value,
      paid: parseFloat(document.getElementById('bundlePaid').value) || 0,
      remaining: parseFloat(document.getElementById('bundleRemaining').value) || 0,
      shipping: parseFloat(document.getElementById('bundleShipping').value) || 0,
      description: document.getElementById('bundleDesc').value.trim()
    };

    const displayLabel = customerName || 'زبونة بدون اسم';

    if (editId) {
      const idx = state.orders.findIndex(o => o.id === editId);
      if (idx !== -1) {
        state.orders[idx] = {
          ...state.orders[idx],
          customerName,
          customerPhone,
          orderDate,
          expectedDate,
          notes,
          bundle,
          images: [...draftImages]
        };
      }
      saveState();
      closeOrderModal();
      renderAll();
      triggerActionNotification(`تم تعديل وحفظ طلب "${displayLabel}"`);
    } else {
      state.orders.unshift({
        id: 'ord_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        createdAt: new Date().toISOString(),
        customerName,
        customerPhone,
        orderDate,
        expectedDate,
        notes,
        bundle,
        images: [...draftImages]
      });
      saveState();
      closeOrderModal();
      renderAll();
      triggerActionNotification(`تمت إضافة طلب جديد باسم "${displayLabel}"`);
    }
  }

  function deleteOrder(orderId) {
    const target = state.orders.find(o => o.id === orderId);
    const label = target?.customerName || 'زبونة بدون اسم';
    if (!confirm(`هل أنتِ متأكدة من حذف طلب "${label}"؟`)) return;
    state.orders = state.orders.filter(o => o.id !== orderId);
    saveState();
    renderAll();
    triggerActionNotification(`تم حذف طلب "${label}"`);
  }

  function openInvoiceModal(orderId) {
    const order = state.orders.find(o => o.id === orderId);
    if (!order) return;
    const b = order.bundle || {};
    const curr = state.displayCurrency;
    const m = calcOrderMetrics(order, curr);

    const lines = [];
    lines.push(`مرحباً ${order.customerName || 'عزيزتي'} ✨`);
    lines.push(`تفاصيل طلبكِ من شي إن:`);
    lines.push(`------------------------`);
    if (b.code) lines.push(`كود القطع: ${b.code}`);
    if (b.tracking) lines.push(`كود التتبع: ${b.tracking}`);
    lines.push(`عدد القطع: ${m.qty}`);
    if (b.description) lines.push(`وصف القطع: ${b.description}`);
    lines.push(`------------------------`);
    lines.push(`المدفوع: ${formatMoney(m.paidAmount, curr)}`);
    lines.push(`الباقي من الدفع: ${formatMoney(m.remainingAmount, curr)}`);
    lines.push(`تكلفة شحن القطع: ${formatMoney(m.shippingCost, curr)}`);
    lines.push(`إجمالي المبلغ: ${formatMoney(m.totalAmount, curr)}`);
    if (order.notes) {
      lines.push(`ملاحظة: ${order.notes}`);
    }

    document.getElementById('invoiceText').textContent = lines.join('\n');
    document.getElementById('invoiceModal').classList.add('open');
  }

  function closeInvoiceModal() {
    document.getElementById('invoiceModal').classList.remove('open');
  }

  function copyInvoiceText() {
    const text = document.getElementById('invoiceText').textContent;
    navigator.clipboard?.writeText(text).then(() => {
      showToast('تم نسخ الفاتورة للواتساب');
    }).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('تم نسخ الفاتورة للواتساب');
    });
  }

  async function exportBackup() {
    let source = state;
    if (window.sheinCloud) {
      showToast('جاري تجهيز النسخة الاحتياطية...');
      try {
        source = await window.sheinCloud.inlineImages(state);
      } catch (e) {
        console.error(e);
        showToast('تعذر تجهيز الصور للنسخة الاحتياطية، حاولي مرة أخرى');
        return;
      }
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      designer: 'ENG. Mohammed Alhakeemi 00967-783490183',
      fxRate: source.fxRate,
      usdRate: source.usdRate,
      displayCurrency: source.displayCurrency,
      orders: source.orders,
      shipments: source.shipments,
      activityLogs: source.activityLogs
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `shein-orders-backup-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم تصدير البيانات إلى ملف JSON بنجاح');
  }

  function importBackup(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const imported = JSON.parse(e.target.result);
        if (!Array.isArray(imported.orders)) throw new Error('Invalid format');
        state.orders = imported.orders;
        if (Array.isArray(imported.shipments)) state.shipments = imported.shipments;
        if (Array.isArray(imported.activityLogs)) state.activityLogs = imported.activityLogs;
        if (Number(imported.fxRate) > 0) state.fxRate = Number(imported.fxRate);
        if (Number(imported.usdRate) > 0) state.usdRate = Number(imported.usdRate);
        if (imported.displayCurrency === 'SAR' || imported.displayCurrency === 'YER' || imported.displayCurrency === 'USD') {
          state.displayCurrency = imported.displayCurrency;
        }
        document.getElementById('fxRateInput').value = state.fxRate;
        document.getElementById('usdRateInput').value = state.usdRate;
        updateCurrencyButtons();
        saveState();
        renderAll();
        triggerActionNotification('تم استيراد النسخة الاحتياطية بنجاح');
      } catch (err) {
        alert('تعذر قراءة ملف النسخة الاحتياطية، تأكدي من اختيار ملف JSON صحيح.');
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }


  // يُستدعى من الصفحة بعد تحميل بيانات الحساب
  function initSheinApp(initial) {
    document.getElementById('fxRateInput').addEventListener('input', onFxRateInput);
    document.getElementById('usdRateInput').addEventListener('input', onUsdRateInput);
    loadState(initial);
    renderAll();
  }

  // يُستدعى عند وصول تغييرات من جهاز آخر لنفس الحساب
  function sheinApplyRemote(remote) {
    applyLoadedState(remote);
    renderAll();
  }

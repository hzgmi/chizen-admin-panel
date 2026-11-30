/* payments-v2.js — تأكيد الدفع (يستخدم verifyPayment/rejectPayment من dashboard) */
(function() {
  'use strict';
  const state = { orders: [], filter: 'pending', db: null, loaded: false };

  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

  function init() {
    state.db = window.db || (window.firebase && firebase.firestore());
    if (!state.db) { setTimeout(init, 500); return; }
    window.PaymentsV2 = { renderSection, verify, reject, refresh, _setFilter: (f) => { state.filter = f; renderSection(); } };
  }

  async function refresh(force = false) {
    if (!state.db) return;
    startLive();
    if (state.loaded && !force) {
      renderSection();
      _fetchAndUpdate();
      return;
    }
    const c = document.getElementById('content');
    if (c && !state.loaded) c.innerHTML = '<div style="text-align:center;padding:40px;">⏳ جاري التحميل...</div>';
    await _fetchAndUpdate();
  }

  function sortOrders(list) {
    return list.sort(function(a, b) {
      function ms(v) { try { return v && v.toDate ? v.toDate().getTime() : new Date(v).getTime(); } catch(e) { return 0; } }
      return ms(b.createdAt) - ms(a.createdAt);
    });
  }

  function updateBadge(pendingCount) {
    const badges = document.querySelectorAll('[data-tab="payments"] .nav-badge, #paymentsBadge');
    badges.forEach(b => {
      b.textContent = pendingCount;
      b.style.display = pendingCount > 0 ? 'block' : 'none';
    });
  }

  let liveUnsub = null;
  function startLive() {
    if (liveUnsub || !state.db) return;
    try {
      liveUnsub = state.db.collection('orders').limit(500).onSnapshot(function(snap) {
        const arr = [];
        snap.forEach(d => { const o = d.data(); o.id = d.id; arr.push(o); });
        state.orders = sortOrders(arr);
        state.loaded = true;
        const pendingCount = state.orders.filter(o =>
          (o.payment && (o.payment.status === 'pending' || o.payment.status === 'cod')) || o.workflowStatus === 'awaiting_verification'
        ).length;
        updateBadge(pendingCount);
        if (window.state && window.state.activeTab === 'payments') renderSection();
      }, function(err) {
        console.warn('[PaymentsV2] live listener:', err && err.message);
        liveUnsub = null;
      });
    } catch(e) { console.warn('[PaymentsV2] live start failed:', e && e.message); }
  }

  async function _fetchAndUpdate() {
    try {
      const snap = await state.db.collection('orders').limit(500).get();
      const arr = [];
      snap.forEach(d => { const o = d.data(); o.id = d.id; arr.push(o); });
      state.orders = sortOrders(arr);
      state.loaded = true;

      const pendingCount = state.orders.filter(o =>
        (o.payment && (o.payment.status === 'pending' || o.payment.status === 'cod')) || o.workflowStatus === 'awaiting_verification'
      ).length;

      updateBadge(pendingCount);
      renderSection();
    } catch(e) {
      console.error('[PaymentsV2] fetch failed:', e);
    }
  }

  function getReceiptUrl(o) {
    return (o.payment && o.payment.receiptUrl) || o.receiptUrl || o.sanadUrl || '';
  }

  function fmtDate(ts) {
    try {
      var d = ts && ts.toDate ? ts.toDate() : new Date(ts);
      return d.toLocaleDateString('ar-YE', {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'});
    } catch(e) { return ''; }
  }

  function renderSection() {
    const c = document.getElementById('content');
    if (!c) return;

    const pending = state.orders.filter(o =>
      (o.payment && (o.payment.status === 'pending' || o.payment.status === 'cod')) || o.workflowStatus === 'awaiting_verification'
    );
    const verified = state.orders.filter(o =>
      (o.payment && o.payment.status === 'verified') || o.workflowStatus === 'awaiting_categories' || o.workflowStatus === 'payment_confirmed'
    );
    const rejected = state.orders.filter(o =>
      (o.payment && o.payment.status === 'rejected') || o.workflowStatus === 'payment_rejected'
    );

    let html = '<div style="padding:15px; max-width:800px; margin:0 auto;">';

    html += '<div style="display:flex; gap:10px; margin-bottom:20px;">';
    html += '<button onclick="PaymentsV2._setFilter(\'pending\')" style="flex:1; padding:10px; border-radius:8px; border:none; background:' + (state.filter==='pending'?'#FF3D9A':'#333') + '; color:white; font-weight:bold;">⏳ معلقة (' + pending.length + ')</button>';
    html += '<button onclick="PaymentsV2._setFilter(\'verified\')" style="flex:1; padding:10px; border-radius:8px; border:none; background:' + (state.filter==='verified'?'#10b981':'#333') + '; color:white; font-weight:bold;">✅ مؤكدة (' + verified.length + ')</button>';
    html += '<button onclick="PaymentsV2._setFilter(\'rejected\')" style="flex:1; padding:10px; border-radius:8px; border:none; background:' + (state.filter==='rejected'?'#ef4444':'#333') + '; color:white; font-weight:bold;">❌ مرفوضة (' + rejected.length + ')</button>';
    html += '</div>';

    let list = state.filter === 'pending' ? pending : (state.filter === 'verified' ? verified : rejected);

    if (!list.length) {
      html += '<div style="text-align:center; padding:40px; color:#9ca3af;">لا توجد طلبات في هذا القسم</div>';
    } else {
      list.forEach(o => {
        const receiptUrl = getReceiptUrl(o);
        const custName = o.customerName || o.userName || o.name || 'عميل';
        const phone = o.phone || o.customerPhone || '';
        const total = o.total || o.amount || o.price || 0;
        const bank = (o.payment && (o.payment.bankName || o.payment.method)) || '—';
        const date = fmtDate(o.createdAt);

        html += '<div style="background:#1f2937; border-radius:12px; padding:15px; margin-bottom:15px; color:white; border:1px solid #374151;">';
        html += '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">';
        html += '<div style="font-weight:bold; font-size:16px;">طلب #' + esc(String(o.id||'').slice(-6)) + '</div>';
        html += '<div style="font-size:12px; color:#9ca3af;">' + esc(date) + '</div>';
        html += '</div>';

        html += '<div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:14px; margin-bottom:12px;">';
        html += '<div>👤 <strong>' + esc(custName) + '</strong></div>';
        html += '<div>📱 ' + esc(phone || '—') + '</div>';
        html += '<div>💰 ' + (Number(total)||0) + ' ريال</div>';
        html += '<div>🏦 ' + esc(bank) + '</div>';
        if (o.payment && o.payment.status === 'cod') {
          html += '<div style="grid-column:1/-1; color:#fbbf24; font-weight:900; font-size:13px;">💵 دفع عند الاستلام (COD)</div>';
        }
        html += '</div>';

        if (receiptUrl) {
          html += '<div style="margin-bottom:12px;">';
          html += '<a href="' + esc(receiptUrl) + '" target="_blank" style="display:inline-block; background:#374151; color:#FF3D9A; padding:8px 12px; border-radius:6px; text-decoration:none; font-size:13px; border:1px solid #FF3D9A;">📸 عرض السند</a>';
          html += '</div>';
        } else {
          html += '<div style="margin-bottom:12px; color:#ef4444; font-size:13px;">⚠️ لا يوجد سند</div>';
        }

        if (state.filter === 'pending') {
          html += '<div style="display:flex; gap:8px;">';
          html += '<button onclick="PaymentsV2.verify(\'' + o.id.replace(/'/g,"\\'") + '\')" style="flex:1; background:#10b981; color:white; border:none; padding:10px; border-radius:6px; font-weight:bold;">✅ تأكيد</button>';
          html += '<button onclick="PaymentsV2.reject(\'' + o.id.replace(/'/g,"\\'") + '\')" style="flex:1; background:#ef4444; color:white; border:none; padding:10px; border-radius:6px; font-weight:bold;">❌ رفض</button>';
          html += '</div>';
        }

        if (state.filter === 'rejected' && o.payment && o.payment.rejectedReason) {
          html += '<div style="margin-top:10px; padding:8px; background:#7f1d1d; border-radius:6px; font-size:13px;">سبب الرفض: ' + esc(o.payment.rejectedReason) + '</div>';
        }

        html += '</div>';
      });
    }
    html += '</div>';
    c.innerHTML = html;
  }

  async function verify(orderId) {
    if (typeof window.verifyPayment === 'function') {
      await window.verifyPayment(orderId);
      await _fetchAndUpdate();
      return;
    }
    if (!confirm('تأكيد الدفع لهذا الطلب؟')) return;
    try {
      await state.db.collection('orders').doc(orderId).update({
        workflowStatus: 'awaiting_categories',
        status: 'confirmed',
        'payment.status': 'verified',
        fulfillmentStage: 'preparing',
        'payment.verifiedAt': firebase.firestore.FieldValue.serverTimestamp()
      });
      if (window.toast) toast('✅ تم تأكيد الدفع', 'success');
      await _fetchAndUpdate();
    } catch(e) {
      if (window.toast) toast('❌ فشل التأكيد: ' + e.message, 'error');
    }
  }

  async function reject(orderId) {
    if (typeof window.rejectPayment === 'function') {
      const reason = prompt('أدخل سبب الرفض:');
      if (!reason) return;
      await window.rejectPayment(orderId, reason);
      await _fetchAndUpdate();
      return;
    }
    const reason = prompt('أدخل سبب الرفض:');
    if (!reason) return;
    try {
      await state.db.collection('orders').doc(orderId).update({
        workflowStatus: 'payment_rejected',
        status: 'rejected',
        fulfillmentStage: 'payment_rejected',
        'payment.status': 'rejected',
        'payment.rejectedReason': reason,
        'payment.rejectedAt': firebase.firestore.FieldValue.serverTimestamp()
      });
      if (window.toast) toast('✅ تم رفض الدفع', 'success');
      await _fetchAndUpdate();
    } catch(e) {
      if (window.toast) toast('❌ فشل الرفض: ' + e.message, 'error');
    }
  }

  window.PaymentsV2 = { renderSection, verify, reject, refresh, _setFilter: (f) => { state.filter = f; renderSection(); } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

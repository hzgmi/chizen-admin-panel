/* CHIZEN | push-bridge.js
 * جسر الإشعار الخارجي (FCM / Web Push).
 * المشكلة التي يحلها: بعض صفحات الإدارة كانت تكتب إشعاراً داخلياً فقط
 * (collection notifications) فلا يصل شيء إلى هاتف العميل.
 * window.chzPush يكتب نسخة في push_queue، والمرسل الفوري يلتقطها في أقل من ثانية.
 */
(function () {
  'use strict';
  if (typeof window.chzPush === 'function') return;

  function fsDb() {
    try {
      if (window.firebase && firebase.firestore) return firebase.firestore();
    } catch (e) { /* firebase not ready */ }
    return null;
  }

  /**
   * chzPush(userId, { title, body, type, event, important, deepLink, orderId, bookingId })
   * important افتراضياً true: إشعارات الإدارة تُعتبر مهمة (تتجاوز كتم المستخدم + أولوية FCM عالية).
   */
  window.chzPush = function (userId, payload) {
    if (!userId) return Promise.resolve(null);
    var db = fsDb();
    if (!db) return Promise.resolve(null);
    var p = payload || {};
    var type = p.type || 'info';
    var event = p.event || 'update';
    var data = { event: event, type: type };
    if (p.deepLink) data.deepLink = p.deepLink;
    if (p.orderId) data.orderId = p.orderId;
    if (p.bookingId) data.bookingId = p.bookingId;

    return db.collection('push_queue').add({
      userId: userId,
      title: p.title || 'CHIZEN',
      body: p.body || '',
      type: type,
      event: event,
      important: p.important !== false,
      data: data,
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(function (e) {
      console.warn('[chzPush]', e && e.message);
      return null;
    });
  };

  /**
   * chzPushRole('delivery_mgr', payload) — إرسال لكل من يحمل هذا الدور.
   */
  window.chzPushRole = function (role, payload) {
    var db = fsDb();
    if (!db || !role) return Promise.resolve([]);
    return db.collection('users').where('role', '==', role).get().then(function (snap) {
      var jobs = [];
      snap.forEach(function (d) { jobs.push(window.chzPush(d.id, payload)); });
      return Promise.all(jobs);
    }).catch(function (e) {
      console.warn('[chzPushRole]', e && e.message);
      return [];
    });
  };
})();

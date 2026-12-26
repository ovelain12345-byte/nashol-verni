/* «нашёл — верни» — уведомления в кабинете и на главной:
   новые входящие сообщения (kapelka_soft.wav) и смена статуса вещей (status.wav).
   Звук и всплывающие карточки можно отключить в профиле (тумблеры
   «О новых сообщениях» / «Об изменении статуса вещей»). Модуль самодостаточный:
   подключается и к страницам кабинета (app.js), и к лендингу (landing.js). */
(() => {
  'use strict';

  if (window.location.protocol === 'file:') return;

  const POLL_MS = 4000;
  const STATUS_KEY = 'nv:notifyState';
  const SOUNDS = {
    messages: 'assets/sounds/kapelka_soft.wav',
    status: 'assets/sounds/status.wav',
  };
  const MAX_TOASTS = 4;

  const ICONS = {
    messages: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5h16v11H9.5L4.5 20V5.5Z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/></svg>',
    status: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.35-5.65"/><path d="M20 4v4h-4"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  };

  let baseline = null;
  let busy = false;
  let polling = false;
  let stack = null;

  /* ------------------------------------------------------------------ */
  /* Настройки из профиля (localStorage: nv:notifyMessages / nv:notifyStatus) */
  /* ------------------------------------------------------------------ */
  function prefEnabled(kind) {
    const key = 'nv:' + (kind === 'status' ? 'notifyStatus' : 'notifyMessages');
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return true;
      try {
        return JSON.parse(raw) !== false;
      } catch (e) {
        return raw !== 'false' && raw !== '0';
      }
    } catch (e) {
      return true;
    }
  }

  function readBaseline() {
    try {
      const raw = window.localStorage.getItem(STATUS_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : null;
    } catch (e) {
      return null;
    }
  }

  function writeBaseline(next) {
    try { window.localStorage.setItem(STATUS_KEY, JSON.stringify(next)); } catch (e) { /* приватный режим */ }
  }

  /* ------------------------------------------------------------------ */
  /* Звуки: короткая очередь, чтобы два сигнала не накладывались друг на друга */
  /* ------------------------------------------------------------------ */
  const audio = {};
  Object.keys(SOUNDS).forEach((kind) => {
    try {
      const el = new Audio(SOUNDS[kind]);
      el.preload = 'auto';
      el.volume = 0.8;
      audio[kind] = el;
    } catch (e) { /* аудио недоступно */ }
  });

  let audioUnlocked = false;
  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    Object.keys(audio).forEach((kind) => {
      const el = audio[kind];
      if (!el) return;
      try {
        el.muted = true;
        const attempt = el.play();
        if (attempt && attempt.then) {
          attempt.then(() => {
            el.pause();
            el.currentTime = 0;
            el.muted = false;
          }).catch(() => { el.muted = false; });
        } else {
          el.pause();
          el.currentTime = 0;
          el.muted = false;
        }
      } catch (e) {
        try { el.muted = false; } catch (err) { /* ignore */ }
      }
    });
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => {
    window.addEventListener(eventName, unlockAudio, { capture: true, passive: true, once: true });
  });

  const soundQueue = [];
  let soundPlaying = false;
  function enqueueSound(kind) {
    if (!prefEnabled(kind)) return;
    soundQueue.push(kind);
    drainSounds();
  }
  function drainSounds() {
    if (soundPlaying) return;
    const kind = soundQueue.shift();
    if (!kind) return;
    soundPlaying = true;
    const el = audio[kind];
    if (el) {
      try {
        el.currentTime = 0;
        const attempt = el.play();
        if (attempt && attempt.catch) attempt.catch(() => {});
      } catch (e) { /* автозапуск может быть запрещён до первого клика */ }
    }
    window.setTimeout(() => {
      soundPlaying = false;
      drainSounds();
    }, 720);
  }

  /* ------------------------------------------------------------------ */
  /* Всплывающие карточки с иконкой                                       */
  /* ------------------------------------------------------------------ */
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
  }

  function truncate(text, limit) {
    const value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    return value.length > limit ? value.slice(0, limit - 1) + '…' : value;
  }

  function ensureStack() {
    if (stack && document.body.contains(stack)) return stack;
    stack = document.createElement('div');
    stack.className = 'nv-notify-stack';
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
    return stack;
  }

  function removeToast(el) {
    if (!el || !el.parentNode) return;
    el.classList.add('is-leaving');
    window.setTimeout(() => { if (el.parentNode) el.remove(); }, 230);
  }

  function showToast({ kind, title, text, href }) {
    const box = ensureStack();
    const el = document.createElement('div');
    el.className = 'nv-notify nv-notify--' + (kind === 'status' ? 'status' : 'message');
    el.setAttribute('role', 'status');
    el.innerHTML = '<a class="nv-notify__main" href="' + escapeHtml(href) + '">'
      + '<span class="nv-notify__icon">' + (ICONS[kind] || ICONS.messages) + '</span>'
      + '<span class="nv-notify__content">'
      + '<span class="nv-notify__title">' + escapeHtml(title) + '</span>'
      + '<span class="nv-notify__text">' + escapeHtml(text) + '</span>'
      + '</span></a>'
      + '<button class="nv-notify__close" type="button" aria-label="Закрыть уведомление">' + ICONS.close + '</button>';
    box.appendChild(el);
    while (box.children.length > MAX_TOASTS) removeToast(box.firstElementChild);

    let timer = window.setTimeout(() => removeToast(el), 7500);
    el.addEventListener('mouseenter', () => window.clearTimeout(timer));
    el.addEventListener('mouseleave', () => { timer = window.setTimeout(() => removeToast(el), 4000); });
    const closeBtn = el.querySelector('.nv-notify__close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        window.clearTimeout(timer);
        removeToast(el);
      });
    }
    const main = el.querySelector('.nv-notify__main');
    if (main) main.addEventListener('click', () => { window.clearTimeout(timer); removeToast(el); });
    return el;
  }

  /* ------------------------------------------------------------------ */
  /* Тексты уведомлений                                                   */
  /* ------------------------------------------------------------------ */
  function notifyMessage(message) {
    if (!prefEnabled('messages')) return false;
    const itemName = message.item_name || 'Вещь';
    let title;
    let text;
    if (message.role === 'owner') {
      title = 'Новое сообщение от ' + (message.sender_name || 'нашедшего');
      text = '«' + itemName + '»: ' + (message.text || '');
    } else {
      title = 'Новое сообщение по вещи «' + itemName + '»';
      text = (message.sender_name || 'Владелец вещи') + ': ' + (message.text || '');
    }
    showToast({
      kind: 'messages',
      title,
      text: truncate(text, 170),
      href: 'chats.html?c=' + encodeURIComponent(message.chat_id),
    });
    return true;
  }

  function notifyChatStatus(chat) {
    if (!prefEnabled('status')) return false;
    const itemName = (chat.item && chat.item.name) || 'Вещь';
    const label = chat.status_label || chat.status || '';
    const isReturned = chat.status === 'returned';
    showToast({
      kind: 'status',
      title: isReturned ? 'Вещь возвращена' : 'Статус вещи изменён',
      text: '«' + itemName + '»: ' + label,
      href: 'chats.html?c=' + encodeURIComponent(chat.id),
    });
    return true;
  }

  function notifyItemStatus(item) {
    if (!prefEnabled('status')) return false;
    const active = item.status === 'active';
    showToast({
      kind: 'status',
      title: 'Статус вещи изменён',
      text: '«' + (item.name || 'Вещь') + '»: QR-код ' + (active ? 'включён' : 'отключён'),
      href: 'item-view.html?id=' + encodeURIComponent(item.id),
    });
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Опрос /api/notifications/                                           */
  /* ------------------------------------------------------------------ */
  async function fetchNotifications(after) {
    const url = '/api/notifications/' + (after === null || after === undefined ? '' : '?after=' + encodeURIComponent(after));
    try {
      const response = await fetch(url, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (response.status === 401) return { unauthorized: true };
      const type = response.headers.get('content-type') || '';
      if (!type.includes('application/json')) return null;
      const data = await response.json();
      if (!response.ok || !data || !data.ok) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function snapshot(data) {
    const next = {
      userId: data.user_id,
      lastMessageId: Number(data.last_message_id) || 0,
      chats: {},
      items: {},
      savedAt: Date.now(),
    };
    (data.chats || []).forEach((chat) => { next.chats[chat.id] = chat.status; });
    (data.items || []).forEach((item) => { next.items[item.id] = item.status; });
    return next;
  }

  function remember(data) {
    baseline = snapshot(data);
    writeBaseline(baseline);
  }

  function handleEvents(data) {
    const userId = Number(data.user_id);
    const previousChats = (baseline && baseline.chats) || {};
    const previousItems = (baseline && baseline.items) || {};
    let messagesShown = false;
    let statusesShown = false;

    // 1. Новые входящие сообщения (бэкенд уже исключил собственные)
    (data.messages || []).forEach((message) => {
      if (notifyMessage(message)) messagesShown = true;
    });

    // 2. Смена статуса чата/вещи (Новая → В работе → Возвращена).
    //    Если статус сменил сам пользователь (например, отметил возврат),
    //    уведомление ему не показываем — бэкенд передал status_changed_by.
    (data.chats || []).forEach((chat) => {
      const prev = previousChats[chat.id];
      if (!prev || prev === chat.status) return;
      if (Number(chat.status_changed_by) === userId) return;
      if (notifyChatStatus(chat)) statusesShown = true;
    });

    // 3. Статус QR-кода вещи (Активен / Отключён) — для владельца.
    (data.items || []).forEach((item) => {
      const prev = previousItems[item.id];
      if (!prev || prev === item.status) return;
      if (notifyItemStatus(item)) statusesShown = true;
    });

    remember(data);
    if (messagesShown) enqueueSound('messages');
    if (statusesShown) enqueueSound('status');
  }

  /* Возвращает true, если опрос можно продолжать; false — гость (401). */
  async function pollOnce() {
    if (busy || document.hidden) return true;
    busy = true;
    try {
      const hasBaseline = !!baseline && baseline.userId != null && baseline.lastMessageId != null;
      const after = hasBaseline ? baseline.lastMessageId : null;
      const data = await fetchNotifications(after);
      if (!data) return true;
      if (data.unauthorized) return false;
      if (!hasBaseline || Number(data.user_id) !== Number(baseline.userId)) {
        // Первый запуск или сменился пользователь — запоминаем состояние тихо,
        // без уведомлений о старых сообщениях и статусах.
        remember(data);
        return true;
      }
      handleEvents(data);
      return true;
    } finally {
      busy = false;
    }
  }

  async function init() {
    if (polling) return;
    polling = true;
    baseline = readBaseline();
    const authed = await pollOnce();
    if (authed === false) {
      // Гость: не опрашиваем сервер. После входа страница перезагрузится/перейдёт
      // в кабинет, и модуль запустится заново.
      polling = false;
      return;
    }
    window.setInterval(async () => {
      const keepGoing = await pollOnce();
      if (keepGoing === false) polling = false;
    }, POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) pollOnce();
    });
    window.addEventListener('focus', () => { pollOnce(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();

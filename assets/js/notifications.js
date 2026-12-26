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
    sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.2 6.5a8 8 0 0 1 0 11"/></svg>',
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

  /* Открытая переписка, которую пользователь видит прямо сейчас.
     app.js выставляет data-nv-visible-chat на страницах чатов: на ПК это
     активный чат, на телефоне — только открытый чат (не список). Для такого
     чата карточки и звук не показываем: сообщения и так видны в окне. */
  function isChatVisible(chatId) {
    if (document.hidden || !document.body || !document.body.dataset) return false;
    const visibleId = Number(document.body.dataset.nvVisibleChat || 0);
    return visibleId > 0 && Number(chatId) === visibleId;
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

  const soundQueue = [];
  let soundPlaying = false;
  let audioUnlocked = false;
  let unlocking = false;
  let pendingConfirm = false;
  let pendingSounds = [];
  let soundPrompt = null;
  let promptDismissed = false;

  /* ------------------------------------------------------------------ */
  /* Если браузер заблокировал автозапуск звука (свежая страница без     */
  /* клика/касания), показываем карточку «Включить» и не теряем сигнал:  */
  /* после первого же жеста звук включается, а пропущенный звук играет.  */
  /* ------------------------------------------------------------------ */
  function hideSoundPrompt() {
    if (soundPrompt && soundPrompt.parentNode) soundPrompt.remove();
    soundPrompt = null;
  }

  function showSoundPrompt() {
    if (promptDismissed) return;
    if (!prefEnabled('messages') && !prefEnabled('status')) return;
    if (soundPrompt && document.body.contains(soundPrompt)) return;
    const box = ensureStack();
    soundPrompt = document.createElement('div');
    soundPrompt.className = 'nv-sound-prompt';
    soundPrompt.setAttribute('role', 'status');
    soundPrompt.innerHTML = '<span class="nv-sound-prompt__icon">' + ICONS.sound + '</span>'
      + '<div class="nv-sound-prompt__body">'
      + '<div class="nv-sound-prompt__title">Звук уведомлений заглушён</div>'
      + '<div class="nv-sound-prompt__text">Нажмите «Включить», чтобы слышать уведомления.</div>'
      + '</div>'
      + '<button class="nv-sound-prompt__btn" type="button" data-sound-enable>Включить</button>'
      + '<button class="nv-sound-prompt__close" type="button" aria-label="Закрыть">' + ICONS.close + '</button>';
    box.prepend(soundPrompt);
    const enableBtn = soundPrompt.querySelector('[data-sound-enable]');
    if (enableBtn) {
      enableBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        promptDismissed = false;
        pendingConfirm = false;
        // Пробуем проиграть пропущенный сигнал сразу в обработчике клика —
        // так звук гарантированно разрешён и в Chrome, и в Safari на iPhone.
        if (!flushPendingNow()) unlockAudio(true);
      });
    }
    const closeBtn = soundPrompt.querySelector('.nv-sound-prompt__close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        promptDismissed = true;
        hideSoundPrompt();
      });
    }
  }

  function replayPending() {
    const kinds = pendingSounds.splice(0, pendingSounds.length);
    kinds.forEach((kind) => {
      if (prefEnabled(kind)) soundQueue.push(kind);
    });
    if (!soundQueue.length && pendingConfirm) soundQueue.push('messages');
    pendingConfirm = false;
    if (soundQueue.length) drainSounds();
  }

  // Прямое воспроизведение пропущенного сигнала внутри жеста пользователя.
  // Возвращает true, если звук поставлен в очередь (и, значит, уже играет
  // или пытается заиграть без «muted»-разблокировки).
  function flushPendingNow() {
    if (audioUnlocked || soundPlaying) return false;
    const kinds = pendingSounds.splice(0, pendingSounds.length);
    soundQueue.length = 0;
    kinds.forEach((kind) => {
      if (prefEnabled(kind) || pendingConfirm) soundQueue.push(kind);
    });
    if (!soundQueue.length && pendingConfirm) soundQueue.push('messages');
    pendingConfirm = false;
    if (!soundQueue.length) return false;
    drainSounds();
    return true;
  }

  function unlockAudio(confirm = false) {
    if (confirm) pendingConfirm = true;
    if (audioUnlocked) {
      hideSoundPrompt();
      replayPending();
      return;
    }
    if (unlocking) return;
    if (soundPlaying) return; // текущий сигнал сам разблокирует звук по завершении
    const els = Object.keys(audio).map((kind) => audio[kind]).filter(Boolean);
    if (!els.length) {
      audioUnlocked = true;
      hideSoundPrompt();
      replayPending();
      return;
    }
    unlocking = true;
    let anyOk = false;
    const attempts = els.map((el) => new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        if (ok) anyOk = true;
        resolve();
      };
      try {
        el.muted = true;
        const attempt = el.play();
        if (attempt && attempt.then) {
          attempt.then(() => {
            try { el.pause(); el.currentTime = 0; el.muted = false; } catch (e) { /* ignore */ }
            finish(true);
          }).catch(() => {
            try { el.muted = false; } catch (e) { /* ignore */ }
            finish(false);
          });
        } else {
          try { el.pause(); el.currentTime = 0; el.muted = false; } catch (e) { /* ignore */ }
          finish(true);
        }
      } catch (e) {
        try { el.muted = false; } catch (err) { /* ignore */ }
        finish(false);
      }
    }));
    Promise.all(attempts).then(() => {
      unlocking = false;
      if (anyOk) {
        audioUnlocked = true;
        hideSoundPrompt();
        replayPending();
      }
    });
  }

  // Любой жест пользователя (клик, тап, клавиша, прокрутка) снимает блокировку.
  // Если звук уже был заглушён и ждёт разрешения — проигрываем его прямо в жесте.
  function onFirstGesture() {
    if (audioUnlocked || soundPlaying) return;
    if (flushPendingNow()) return;
    unlockAudio(false);
  }
  ['keydown', 'click', 'wheel', 'scroll'].forEach((eventName) => {
    window.addEventListener(eventName, onFirstGesture, { passive: true });
  });

  function enqueueSound(kind, force = false) {
    if (!force && !prefEnabled(kind)) return;
    if (!audio[kind] && !force) return;
    soundQueue.push(kind);
    drainSounds();
  }

  function drainSounds() {
    if (soundPlaying) return;
    const kind = soundQueue.shift();
    if (!kind) return;
    const el = audio[kind];
    if (!el) { drainSounds(); return; }
    soundPlaying = true;
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      soundPlaying = false;
      if (ok) {
        audioUnlocked = true;
        hideSoundPrompt();
        window.setTimeout(drainSounds, 720);
      } else {
        if (!pendingSounds.includes(kind)) pendingSounds.push(kind);
        soundQueue.splice(0, soundQueue.length).forEach((rest) => {
          if (!pendingSounds.includes(rest)) pendingSounds.push(rest);
        });
        showSoundPrompt();
        window.setTimeout(drainSounds, 200);
      }
    };
    try {
      el.currentTime = 0;
      const attempt = el.play();
      if (attempt && attempt.then) {
        attempt.then(() => finish(true)).catch((err) => {
          if (err && err.name === 'NotAllowedError') finish(false);
          else finish(true); // AbortError и т.п. — просто пропускаем сигнал
        });
      } else {
        finish(true);
      }
    } catch (e) {
      finish(false);
    }
  }

  // Кнопка «Проверить звук» в профиле: включает звук и проигрывает сигнал.
  document.addEventListener('click', (event) => {
    const btn = event.target && event.target.closest ? event.target.closest('[data-sound-test]') : null;
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    promptDismissed = false;
    if (audioUnlocked) {
      hideSoundPrompt();
      enqueueSound('messages', true);
      return;
    }
    if (soundPlaying) {
      pendingConfirm = false;
      hideSoundPrompt();
      enqueueSound('messages', true);
      return;
    }
    pendingConfirm = true;
    if (!flushPendingNow()) unlockAudio(true);
    window.setTimeout(() => { if (!audioUnlocked) showSoundPrompt(); }, 450);
  });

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
    while (box.querySelectorAll('.nv-notify').length > MAX_TOASTS) {
      const firstToast = box.querySelector('.nv-notify');
      if (!firstToast) break;
      removeToast(firstToast);
    }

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
    if (isChatVisible(message.chat_id)) return false;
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
    if (isChatVisible(chat.id)) return false;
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

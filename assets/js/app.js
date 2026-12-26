/* «нашёл — верни» — интерактив статического прототипа.
   Всё работает на стороне клиента: данные-демо хранятся в localStorage. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const page = document.body.dataset.page || '';
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------------------
     Уведомления
     --------------------------------------------------------------------- */
  const toastBox = $('[data-toast-box]');
  let toastTimer = null;
  function toast(message) {
    if (!toastBox) return;
    toastBox.textContent = message;
    toastBox.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastBox.classList.remove('is-visible'), 2800);
  }

  /* ---------------------------------------------------------------------
     Хранилище (localStorage с безопасным fallback)
     --------------------------------------------------------------------- */
  const store = {
    get(key, fallback) {
      try {
        const raw = window.localStorage.getItem('nv:' + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { window.localStorage.setItem('nv:' + key, JSON.stringify(value)); } catch (e) { /* приватный режим */ }
    },
  };

  /* ---------------------------------------------------------------------
     Тема оформления: light / dark / system
     --------------------------------------------------------------------- */
  function resolveTheme(value) {
    if (value === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return value === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(value) {
    const resolved = resolveTheme(value);
    if (resolved === 'dark') document.documentElement.dataset.theme = 'dark';
    else document.documentElement.removeAttribute('data-theme');
  }

  const systemDarkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function syncSystemTheme() {
    if ((store.get('theme', 'system') || 'system') === 'system') applyTheme('system');
  }
  if (systemDarkQuery) {
    if (systemDarkQuery.addEventListener) systemDarkQuery.addEventListener('change', syncSystemTheme);
    else if (systemDarkQuery.addListener) systemDarkQuery.addListener(syncSystemTheme);
  }

  /* ---------------------------------------------------------------------
     Работа с Django API (сессии + CSRF). Если сайт открыт как статика
     (file:// или простой http-сервер без бэкенда), запросы вернут
     { available: false } — тогда интерфейс работает в демо-режиме.
     --------------------------------------------------------------------- */
  function getCookie(name) {
    const escaped = name.replace(/([.*+?^${}()|[\]\\])/g, '\\$1');
    const match = document.cookie.match(new RegExp('(?:^|; )' + escaped + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : '';
  }

  async function apiRequest(path, { method = 'GET', body = null } = {}) {
    if (window.location.protocol === 'file:') return { available: false };

    const send = async (token) => {
      const headers = { Accept: 'application/json' };
      if (body !== null) headers['Content-Type'] = 'application/json';
      if (method !== 'GET' && token) headers['X-CSRFToken'] = token;
      const response = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers,
        body: body === null ? undefined : JSON.stringify(body),
      });
      const type = response.headers.get('content-type') || '';
      if (!type.includes('application/json')) return { available: false, response };
      let data = null;
      try { data = await response.json(); } catch (e) { data = null; }
      return { available: true, ok: response.ok, status: response.status, data };
    };

    try {
      let token = getCookie('csrftoken');
      if (method !== 'GET' && !token) {
        await fetch('/api/auth/csrf/', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
        token = getCookie('csrftoken');
      }
      let result = await send(token);
      if (result.available && result.status === 403 && method !== 'GET') {
        // Истёк или отсутствует CSRF-токен — получаем заново и повторяем один раз
        await fetch('/api/auth/csrf/', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
        token = getCookie('csrftoken');
        result = await send(token);
      }
      return result;
    } catch (e) {
      return { available: false };
    }
  }

  async function initAuthState() {
    const defaultFeatures = { two_factor: false, appearance: false };
    if (window.location.protocol === 'file:') {
      authState = { available: false, authenticated: false, user: null, features: defaultFeatures };
      return authState;
    }
    const result = await apiRequest('/api/auth/me/');
    if (!result.available || !result.ok || !result.data) {
      authState = { available: false, authenticated: false, user: null, features: defaultFeatures };
      return authState;
    }

    document.body.classList.add('is-server-mode');
    const features = result.data.features || defaultFeatures;
    if (result.data.authenticated && result.data.user) {
      const serverUser = result.data.user;
      const localUser = getUser();
      setUser({
        name: serverUser.name || localUser.name,
        email: serverUser.email || localUser.email,
        phone: serverUser.phone || localUser.phone,
        photo: typeof serverUser.photo === 'string' ? serverUser.photo : localUser.photo,
      });
      authState = { available: true, authenticated: true, user: serverUser, features };
      applyUser();
      document.body.classList.add('is-authenticated');
      document.body.classList.remove('is-guest');
      document.dispatchEvent(new CustomEvent('nv:auth-user', { detail: serverUser }));
    } else {
      authState = { available: true, authenticated: false, user: null, features };
      document.body.classList.add('is-guest');
      document.body.classList.remove('is-authenticated');
    }
    return authState;
  }

  /* ---------------------------------------------------------------------
     Переходы между страницами
     --------------------------------------------------------------------- */
  function go(url) {
    if (reduceMotion) { window.location.href = url; return; }
    document.body.classList.add('is-leaving');
    window.setTimeout(() => { window.location.href = url; }, 170);
  }

  const AUTH_LINK_RE = /^(?:\/)?(login|register)\.html(?:\?(.*))?$/;

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link) return;
    if (link.hasAttribute('download') || link.target === '_blank') return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
    if (href.startsWith('assets/')) return;

    const authMatch = href.match(AUTH_LINK_RE);
    if (authMatch) {
      event.preventDefault();
      // Уже авторизован — вместо формы входа/регистрации ведём в кабинет
      if (authState.authenticated) { go('dashboard.html'); return; }
      let next = '';
      if (authMatch[2]) next = new URLSearchParams(authMatch[2]).get('next') || '';
      openAuthDrawer(authMatch[1], { next });
      return;
    }

    event.preventDefault();
    go(href);
  });
  window.addEventListener('pageshow', () => document.body.classList.remove('is-leaving'));

  /* ---------------------------------------------------------------------
     Появление блоков при прокрутке
     --------------------------------------------------------------------- */
  const revealEls = $$('[data-reveal]');
  if (revealEls.length) {
    if (!('IntersectionObserver' in window) || reduceMotion) {
      revealEls.forEach((el) => el.classList.add('is-visible'));
    } else {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.1, rootMargin: '0px 0px -36px 0px' });
      revealEls.forEach((el) => io.observe(el));
      window.requestAnimationFrame(() => {
        revealEls.forEach((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.top < window.innerHeight * 0.92) el.classList.add('is-visible');
        });
      });
    }
  }

  /* ---------------------------------------------------------------------
     Иконки для JS-разметки
     --------------------------------------------------------------------- */
  const ICONS = {
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c.6-3.6 3.6-5.7 7.5-5.7s6.9 2.1 7.5 5.7"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3 10.5 13.5"/><path d="M21 3 14.5 21l-4-7.5L3 9.5 21 3Z"/></svg>',
    shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5.5 5.8v5.4c0 4.1 2.7 7.2 6.5 8.8 3.8-1.6 6.5-4.7 6.5-8.8V5.8L12 3Z"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.3 4.3L19 7"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H5"/><path d="m11 6-6 6 6 6"/></svg>',
  };

  /* ---------------------------------------------------------------------
     Состояние авторизации и общие помощники
     --------------------------------------------------------------------- */
  let authState = { available: false, authenticated: false, user: null, features: { two_factor: false, appearance: false } };

  const STATUS_LABEL = { new: 'Новая', inwork: 'В работе', returned: 'Возвращена' };
  const STATUS_BADGE = { new: 'badge--dark', inwork: 'badge--muted', returned: '' };

  function formatDate(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function formatTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  function formatChatTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const sameDay = date.toDateString() === now.toDateString();
    return sameDay ? formatTime(iso) : formatDate(iso);
  }

  function getUser() {
    return Object.assign({ name: '', email: '', phone: '', photo: '' }, store.get('user', {}));
  }
  function setUser(patch) {
    const next = Object.assign(getUser(), patch);
    store.set('user', next);
    return next;
  }

  function applyUser() {
    const localUser = getUser();
    const serverUser = authState.authenticated && authState.user ? authState.user : null;
    // Фото профиля может быть большим и не поместиться в localStorage —
    // в режиме сервера берём его из authState, а локальные данные — как fallback.
    const photo = serverUser && typeof serverUser.photo === 'string' ? serverUser.photo : localUser.photo;
    const user = {
      name: (serverUser && serverUser.name) || localUser.name || '',
      email: (serverUser && serverUser.email) || localUser.email || '',
      phone: (serverUser && serverUser.phone) || localUser.phone || '',
      photo: photo || '',
    };
    const displayName = user.name || 'Гость';
    $$('[data-user-name]').forEach((el) => { el.textContent = displayName; });
    $$('[data-user-initial]').forEach((el) => {
      el.textContent = displayName.trim().charAt(0).toUpperCase();
      if (user.photo) {
        el.style.backgroundImage = `url("${user.photo}")`;
        el.style.backgroundSize = 'cover';
        el.style.backgroundPosition = 'center';
        el.style.color = 'transparent';
        el.classList.add('avatar--photo');
      } else {
        el.style.backgroundImage = '';
        el.style.color = '';
        el.classList.remove('avatar--photo');
      }
    });
    $$('[data-greeting]').forEach((el) => { el.textContent = user.name ? 'Добрый день, ' + user.name : 'Добрый день!'; });
    $$('[data-email]').forEach((el) => { el.textContent = user.email || el.dataset.emailDefault || ''; });
    $$('[data-email-prefill]').forEach((el) => { if (!el.value) el.value = user.email || ''; });
  }

  function safeBackUrl(value, fallback = 'dashboard.html') {
    if (!value) return fallback;
    const match = String(value).match(/^\/?([A-Za-z0-9_-]+\.html)(\?[^#]*)?$/);
    return match ? match[1] + (match[2] || '') : fallback;
  }

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));

  /* ---------------------------------------------------------------------
     Фото: браузер сам уменьшает и сжимает большие снимки, чтобы они
     помещались в увеличенный лимит бэкенда (6 МБ на data URL).
     --------------------------------------------------------------------- */
  const PHOTO_PRESETS = {
    item: { maxFileBytes: 25 * 1024 * 1024, maxSide: 1920, maxChars: 5_200_000, fileLabel: '25 МБ' },
    profile: { maxFileBytes: 20 * 1024 * 1024, maxSide: 1280, maxChars: 2_600_000, fileLabel: '20 МБ' },
  };
  let photoMime = '';

  function getPhotoMime() {
    if (photoMime) return photoMime;
    try {
      const probe = document.createElement('canvas');
      probe.width = 1;
      probe.height = 1;
      photoMime = probe.toDataURL('image/webp', 0.8).indexOf('data:image/webp') === 0 ? 'image/webp' : 'image/jpeg';
    } catch (e) { photoMime = 'image/jpeg'; }
    return photoMime;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Не удалось прочитать файл.'));
      reader.readAsDataURL(file);
    });
  }

  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Не удалось открыть изображение. Попробуйте JPG, PNG или WebP.'));
      img.src = src;
    });
  }

  async function preparePhoto(file, kind = 'item') {
    const preset = PHOTO_PRESETS[kind] || PHOTO_PRESETS.item;
    if (!file || !file.type || !file.type.startsWith('image/')) {
      throw new Error('Выберите изображение (JPG, PNG или WebP).');
    }
    if (file.size > preset.maxFileBytes) {
      throw new Error('Файл слишком большой: максимум ' + preset.fileLabel + '.');
    }
    const src = await readFileAsDataUrl(file);
    const img = await loadImageElement(src);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) throw new Error('Не удалось прочитать изображение.');

    const scale = Math.min(1, preset.maxSide / Math.max(naturalW, naturalH));
    let width = Math.max(1, Math.round(naturalW * scale));
    let height = Math.max(1, Math.round(naturalH * scale));
    const mime = getPhotoMime();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Браузер не поддерживает обработку фото.');
    let quality = 0.9;
    let dataUrl = '';
    for (let attempt = 0; attempt < 9; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);
      try { dataUrl = canvas.toDataURL(mime, quality); } catch (e) { dataUrl = ''; }
      if (!dataUrl || dataUrl.indexOf('data:image/') !== 0) throw new Error('Не удалось обработать фото.');
      if (dataUrl.length <= preset.maxChars) return dataUrl;
      quality = Math.max(0.55, quality - 0.07);
      if (attempt >= 2) {
        width = Math.max(480, Math.round(width * 0.82));
        height = Math.max(360, Math.round(height * 0.82));
      }
    }
    throw new Error('Фото слишком большое даже после сжатия — выберите другое.');
  }

  /* ---------------------------------------------------------------------
     «Назад» на предыдущую страницу (а не всегда в обзор).
     Если пришли с другого сайта/открыли напрямую — работает обычный href.
     --------------------------------------------------------------------- */
  function initHistoryBack() {
    $$('[data-history-back]').forEach((link) => {
      link.addEventListener('click', (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        let internalReferrer = false;
        try {
          if (document.referrer) internalReferrer = new URL(document.referrer).origin === window.location.origin;
        } catch (e) { internalReferrer = false; }
        const canGoBack = internalReferrer || (!document.referrer && window.history.length > 1);
        if (!canGoBack) return;
        event.preventDefault();
        if (window.history.length > 1) window.history.back();
        else window.location.href = link.getAttribute('href') || 'dashboard.html';
      });
    });
  }

  /* ---------------------------------------------------------------------
     Формы
     --------------------------------------------------------------------- */
  function markInvalid(control, invalid) {
    const wrap = control.closest('.field') || control.closest('.check');
    if (wrap) wrap.classList.toggle('is-invalid', !!invalid);
  }

  function validateForm(form) {
    const controls = $$('input, select, textarea', form)
      .filter((c) => !['hidden', 'file', 'submit', 'button'].includes(c.type));
    let firstInvalid = null;
    controls.forEach((control) => {
      if (control.disabled) return;
      const valid = control.checkValidity();
      markInvalid(control, !valid);
      if (!valid && !firstInvalid) firstInvalid = control;
    });
    if (firstInvalid) {
      firstInvalid.focus();
      toast('Проверьте выделенные поля');
      return false;
    }
    return true;
  }

  const FORM_ROUTES = {
    login: 'dashboard.html',
    register: 'verify-email.html',
    forgot: 'email-sent.html',
    'new-password': 'password-changed.html',
    'finder-register': 'finder-verify-email.html',
    'finder-login': 'finder-chat.html',
    'finder-forgot': 'finder-email-sent.html',
    'finder-new-password': 'finder-password-changed.html',
    /* Новые экраны настроек профиля и безопасности */
    'change-password': 'profile-settings.html',
    'account-forgot': 'account-email-sent.html',
    'account-reset-password': 'login.html',
    'delete-account': 'index.html',
  };

  /* Формы, которые обрабатываются собственными функциями ниже */
  const CUSTOM_FORMS = new Set(['item', 'checkout', 'payment-card', 'profile', 'authenticator']);

  function clearUserData() {
    try {
      const keys = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('nv:')) keys.push(key);
      }
      keys.forEach((key) => window.localStorage.removeItem(key));
    } catch (e) { /* хранилище недоступно */ }
  }

  async function handleAuthSubmit(kind, form) {
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return true;

    const data = new FormData(form);
    const email = String(data.get('email') || '').trim();
    const password = String(data.get('password') || '');
    let payload;
    if (kind === 'login') {
      payload = { email, password };
    } else {
      const terms = form.querySelector('[name="terms"]');
      const privacy = form.querySelector('[name="privacy"]');
      payload = {
        name: String(data.get('name') || '').trim(),
        email,
        password,
        password_repeat: String(data.get('repeat') || ''),
        terms: !!(terms && terms.checked),
        privacy: !!(privacy && privacy.checked),
      };
    }

    if (submitBtn) {
      submitBtn.dataset.originalLabel = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = kind === 'login' ? 'Входим…' : 'Регистрируемся…';
    }
    const restore = () => {
      if (submitBtn) {
        submitBtn.disabled = false;
        if (submitBtn.dataset.originalLabel) submitBtn.textContent = submitBtn.dataset.originalLabel;
      }
    };

    const result = await apiRequest(kind === 'login' ? '/api/auth/login/' : '/api/auth/register/', {
      method: 'POST',
      body: payload,
    });
    if (!result.available) { restore(); return false; }

    if (result.ok && result.data && result.data.ok) {
      const user = result.data.user || {};
      setUser({
        name: user.name || payload.name || getUser().name,
        email: user.email || email,
        phone: user.phone || getUser().phone,
      });
      applyUser();
      const params = new URLSearchParams(window.location.search);
      const next = params.get('next');
      let target = 'dashboard.html';
      if (next) {
        const match = next.match(/^\/?([A-Za-z0-9_-]+\.html)(\?[^#]*)?$/);
        if (match) target = match[1] + (match[2] || '');
      }
      toast(kind === 'login' ? 'Вы вошли в аккаунт' : 'Аккаунт создан');
      window.setTimeout(() => go(target), 250);
      return true;
    }

    const errorData = result.data || {};
    let firstFieldMessage = '';
    if (errorData.errors && typeof errorData.errors === 'object') {
      Object.keys(errorData.errors).forEach((field) => {
        const mapped = field === 'password_repeat' ? 'repeat' : field;
        const control = form.querySelector(`[name="${mapped}"]`);
        const fieldErrors = errorData.errors[field];
        if (!firstFieldMessage && fieldErrors) {
          firstFieldMessage = Array.isArray(fieldErrors) ? String(fieldErrors[0]) : String(fieldErrors);
        }
        if (!control) return;
        if (control.type === 'checkbox') {
          const wrap = control.closest('.check');
          if (wrap) wrap.classList.add('is-invalid');
        } else {
          markInvalid(control, true);
        }
      });
    } else if (kind === 'login') {
      const emailEl = form.querySelector('[name="email"]');
      const passEl = form.querySelector('[name="password"]');
      if (emailEl) markInvalid(emailEl, true);
      if (passEl) markInvalid(passEl, true);
    }
    toast(firstFieldMessage || errorData.message || 'Не удалось выполнить запрос. Попробуйте ещё раз.');
    restore();
    return true;
  }

  async function handlePasswordChange(form) {
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return true;

    const data = new FormData(form);
    const payload = {
      current_password: String(data.get('current') || ''),
      password: String(data.get('password') || ''),
      password_repeat: String(data.get('repeat') || ''),
    };
    if (submitBtn) {
      submitBtn.dataset.originalLabel = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Сохраняем…';
    }
    const restore = () => {
      if (submitBtn) {
        submitBtn.disabled = false;
        if (submitBtn.dataset.originalLabel) submitBtn.textContent = submitBtn.dataset.originalLabel;
      }
    };

    const result = await apiRequest('/api/auth/password/change/', { method: 'POST', body: payload });
    if (!result.available) { restore(); return false; }

    if (result.ok && result.data && result.data.ok) {
      toast('Пароль изменён');
      window.setTimeout(() => go('profile-settings.html'), 400);
      return true;
    }

    const errorData = result.data || {};
    let firstFieldMessage = '';
    if (errorData.errors && typeof errorData.errors === 'object') {
      const map = { current_password: 'current', password_repeat: 'repeat' };
      Object.keys(errorData.errors).forEach((field) => {
        const control = form.querySelector(`[name="${map[field] || field}"]`);
        if (control) markInvalid(control, true);
        const fieldErrors = errorData.errors[field];
        if (!firstFieldMessage && fieldErrors) {
          firstFieldMessage = Array.isArray(fieldErrors) ? String(fieldErrors[0]) : String(fieldErrors);
        }
      });
    }
    toast(firstFieldMessage || errorData.message || 'Не удалось изменить пароль');
    restore();
    return true;
  }

  function setupForms() {
    $$('form[data-form]').forEach((form) => {
      const kind = form.dataset.form;
      if (CUSTOM_FORMS.has(kind)) return;

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!validateForm(form)) return;

        const password = form.querySelector('[name="password"]');
        const repeat = form.querySelector('[data-match]');
        if (password && repeat && password.value !== repeat.value) {
          markInvalid(repeat, true);
          repeat.focus();
          toast('Пароли не совпадают');
          return;
        }

        // Основные вход и регистрация работают через Django API,
        // если сайт открыт с бэкенда; иначе — статический демо-режим.
        if (kind === 'login' || kind === 'register') {
          const handled = await handleAuthSubmit(kind, form);
          if (handled) return;
        }

        if (kind === 'change-password') {
          const handled = await handlePasswordChange(form);
          if (handled) return;
        }

        const emailInput = form.querySelector('[name="email"]');
        const nameInput = form.querySelector('[name="name"]');

        if (kind === 'register' || kind === 'finder-register') {
          setUser({
            name: nameInput ? nameInput.value.trim() : '',
            email: emailInput ? emailInput.value.trim() : '',
          });
        } else if (kind === 'login' || kind === 'finder-login' || kind === 'forgot' || kind === 'finder-forgot' || kind === 'account-forgot') {
          if (emailInput && emailInput.value.trim()) setUser({ email: emailInput.value.trim() });
          if (kind === 'login') setUser({ name: nameInput ? nameInput.value.trim() : getUser().name });
        }

        if (kind === 'change-password' || kind === 'account-reset-password') {
          toast('Пароль изменён');
        }

        if (kind === 'delete-account') {
          const confirm = form.querySelector('[name="confirm"]');
          const passwordInput = form.querySelector('[name="password"]');
          if (!confirm || confirm.value.trim() !== 'УДАЛИТЬ') {
            markInvalid(confirm, true);
            if (confirm) confirm.focus();
            toast('Для подтверждения введите слово УДАЛИТЬ');
            return;
          }
          const submitBtn = form.querySelector('button[type="submit"]');
          if (submitBtn && submitBtn.disabled) return;
          const restore = () => {
            if (!submitBtn) return;
            submitBtn.disabled = false;
            if (submitBtn.dataset.originalLabel) submitBtn.textContent = submitBtn.dataset.originalLabel;
          };
          if (submitBtn) {
            submitBtn.dataset.originalLabel = submitBtn.textContent;
            submitBtn.disabled = true;
            submitBtn.textContent = 'Удаляем…';
          }

          const result = await apiRequest('/api/auth/delete/', {
            method: 'POST',
            body: {
              confirm: confirm.value.trim(),
              password: passwordInput ? passwordInput.value : '',
            },
          });

          if (result.available) {
            if (result.ok && result.data && result.data.ok) {
              clearUserData();
              try { window.localStorage.removeItem('nv:user'); } catch (e) { /* ничего */ }
              authState = { available: true, authenticated: false, user: null };
              toast('Аккаунт удалён');
              window.setTimeout(() => { window.location.href = 'index.html'; }, 300);
              return;
            }
            const errorData = result.data || {};
            let firstFieldMessage = '';
            if (errorData.errors && typeof errorData.errors === 'object') {
              Object.keys(errorData.errors).forEach((field) => {
                const control = form.querySelector(`[name="${field}"]`);
                if (control) markInvalid(control, true);
                const fieldErrors = errorData.errors[field];
                if (!firstFieldMessage && fieldErrors) {
                  firstFieldMessage = Array.isArray(fieldErrors) ? String(fieldErrors[0]) : String(fieldErrors);
                }
              });
            }
            toast(firstFieldMessage || errorData.message || 'Не удалось удалить аккаунт');
            restore();
            return;
          }

          // Демо-режим без сервера
          clearUserData();
          toast('Аккаунт удалён');
          go('index.html');
          return;
        }

        const target = FORM_ROUTES[kind];
        if (target) {
          if (kind === 'change-password' || kind === 'account-reset-password') {
            /* Дадим уведомлению показаться перед переходом */
            window.setTimeout(() => go(target), 450);
          } else {
            go(target);
          }
        }
      });

      form.addEventListener('input', (event) => markInvalid(event.target, false));
      form.addEventListener('change', (event) => markInvalid(event.target, false));
    });
  }

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-toast]');
    if (trigger) toast(trigger.dataset.toast);
  });

  /* Копирование в буфер обмена с запасным вариантом для file:// */
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        toast('Скопировано');
        return;
      }
    } catch (e) { /* пробуем запасной способ */ }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      toast('Скопировано');
    } catch (e) {
      toast('Не удалось скопировать');
    }
  }
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-copy]');
    if (trigger) copyText(String(trigger.dataset.copy || ''));
  });

  /* Выход из аккаунта (кнопка в настройках профиля) */
  document.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-logout]');
    if (!trigger) return;
    event.preventDefault();
    if (trigger.disabled) return;
    trigger.disabled = true;
    const result = await apiRequest('/api/auth/logout/', { method: 'POST', body: {} });
    if (!result.available || (result.ok && result.data && result.data.ok)) {
      try { window.localStorage.removeItem('nv:user'); } catch (e) { /* ничего */ }
      window.location.href = 'index.html';
    } else {
      trigger.disabled = false;
      toast('Не удалось выйти. Попробуйте ещё раз.');
    }
  });

  /* ---------------------------------------------------------------------
     Личный кабинет: обзор
     --------------------------------------------------------------------- */
  async function initDashboard() {
    const dash = $('[data-greeting]');
    if (!dash) return;
    if (!isAuthed()) return;

    const [itemsResult, chatsResult] = await Promise.all([
      apiRequest('/api/items/'),
      apiRequest('/api/chats/?role=owner'),
    ]);
    const items = (itemsResult.available && itemsResult.ok && itemsResult.data && itemsResult.data.items) || [];
    const chats = (chatsResult.available && chatsResult.ok && chatsResult.data && chatsResult.data.chats) || [];

    const setStat = (key, value) => {
      const el = $(`[data-stat="${key}"]`);
      if (el) el.textContent = String(value).padStart(2, '0');
    };
    setStat('total', items.length);
    setStat('active', items.filter((i) => i.status === 'active').length);
    setStat('new', chats.filter((c) => c.status === 'new').length);
    setStat('returned', chats.filter((c) => c.status === 'returned').length);

    const recentItems = $('[data-recent-items]');
    if (recentItems) {
      recentItems.innerHTML = items.slice(0, 3).map((item) => `
        <a class="list-row list-row--link" href="qr-code.html?id=${encodeURIComponent(item.id)}">
          <div>
            <div class="list-row__title">${esc(item.name)}</div>
            <div class="list-row__sub">${esc(item.category)} · ${esc(formatDate(item.created_at))}</div>
          </div>
          <span class="badge${item.status === 'active' ? '' : ' badge--muted'}">${item.status === 'active' ? 'Активен' : 'Отключён'}</span>
        </a>`).join('') || '<div class="empty-state">Вещей пока нет. Добавьте первую — QR-код появится сразу.</div>';
    }

    const recentChats = $('[data-recent-chats]');
    if (recentChats) {
      recentChats.innerHTML = chats.slice(0, 3).map((chat) => `
        <a class="list-row list-row--link" href="chats.html?c=${encodeURIComponent(chat.id)}">
          <div>
            <div class="list-row__title">${esc(chat.name)}</div>
            <div class="list-row__sub">${esc(chat.item.name)} · ${esc(formatDate(chat.updated_at))}</div>
          </div>
          <span class="badge ${STATUS_BADGE[chat.status] || ''}">${esc(chat.status_label || STATUS_LABEL[chat.status] || '')}</span>
        </a>`).join('') || '<div class="empty-state">Обращений пока нет. Они появятся, когда кто-то найдёт вашу вещь.</div>';
    }
  }

  /* ---------------------------------------------------------------------
     Личный кабинет: мои вещи
     --------------------------------------------------------------------- */
  async function initItems() {
    const table = $('[data-items-table]');
    if (!table) return;

    const state = { query: '', category: '', status: '' };
    const search = $('[data-items-search]');
    const allBtn = $('[data-filter-all]');
    let items = [];

    function itemRow(item) {
      const active = item.status === 'active';
      return `<div class="table-row table-row--item" data-item-row
          data-name="${esc((item.name || '').toLowerCase())}"
          data-category="${esc(item.category)}"
          data-status="${esc(item.status)}">
        <span class="table-name">${esc(item.name)}</span>
        <span class="table-cell">${esc(item.category)}</span>
        <span class="table-cell">${esc(formatDate(item.created_at))}</span>
        <span><span class="badge${active ? '' : ' badge--muted'}">${active ? 'Активен' : 'Отключён'}</span></span>
        <span class="table-actions">
          <a href="item-view.html?id=${encodeURIComponent(item.id)}">Открыть</a>
          <a href="edit-item.html?id=${encodeURIComponent(item.id)}">Изменить</a>
          <a href="qr-code.html?id=${encodeURIComponent(item.id)}">QR-код</a>
        </span>
      </div>`;
    }

    function render() {
      const q = state.query.trim().toLowerCase();
      const filtered = items.filter((item) => {
        const hay = (item.name || '').toLowerCase();
        return (!q || hay.includes(q))
          && (!state.category || item.category === state.category)
          && (!state.status || item.status === state.status);
      });
      table.innerHTML = filtered.length
        ? filtered.map(itemRow).join('')
        : `<div class="empty-state">${items.length ? 'Ничего не найдено. Измените запрос или сбросьте фильтры.' : 'У вас пока нет вещей. Нажмите «Добавить вещь», чтобы создать первую.'}</div>`;
      if (allBtn) allBtn.classList.toggle('is-active', !state.query.trim() && !state.category && !state.status);
    }

    function closeAll() {
      $$('[data-filter-dropdown]').forEach((dd) => {
        dd.classList.remove('is-open');
        const toggle = $('[data-filter-toggle]', dd);
        if (toggle) toggle.setAttribute('aria-expanded', 'false');
      });
    }

    if (search) {
      search.addEventListener('input', () => { state.query = search.value; render(); });
    }
    if (allBtn) {
      allBtn.addEventListener('click', () => {
        state.query = ''; state.category = ''; state.status = '';
        if (search) search.value = '';
        $$('[data-filter-dropdown]').forEach((dd) => {
          const toggle = $('[data-filter-toggle]', dd);
          if (toggle) toggle.classList.remove('is-active');
          $$('.filter__option', dd).forEach((option, index) => option.classList.toggle('is-selected', index === 0));
        });
        render();
      });
    }

    $$('[data-filter-dropdown]').forEach((dd) => {
      const kind = dd.dataset.filterDropdown;
      const toggle = $('[data-filter-toggle]', dd);
      if (!toggle) return;
      toggle.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = !dd.classList.contains('is-open');
        closeAll();
        if (willOpen) {
          dd.classList.add('is-open');
          toggle.setAttribute('aria-expanded', 'true');
        }
      });
      $$('.filter__option', dd).forEach((option) => {
        option.addEventListener('click', () => {
          if (kind === 'category') state.category = option.dataset.category || '';
          else state.status = option.dataset.status || '';
          $$('.filter__option', dd).forEach((o) => o.classList.toggle('is-selected', o === option));
          toggle.classList.toggle('is-active', kind === 'category' ? !!state.category : !!state.status);
          dd.classList.remove('is-open');
          toggle.setAttribute('aria-expanded', 'false');
          render();
        });
      });
    });

    document.addEventListener('click', (event) => {
      if (!event.target.closest('[data-filter-dropdown]')) closeAll();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeAll();
    });

    if (!isAuthed()) return;
    const result = await apiRequest('/api/items/');
    if (!result.available) {
      table.innerHTML = '<div class="empty-state">Сервер недоступен. Запустите Django-сервер.</div>';
      return;
    }
    if (!result.ok || !result.data) {
      table.innerHTML = '<div class="empty-state">Не удалось загрузить вещи. Обновите страницу.</div>';
      return;
    }
    items = result.data.items || [];
    render();
  }

  /* ---------------------------------------------------------------------
     Добавление / редактирование вещи
     --------------------------------------------------------------------- */
  async function initAddItem() {
    const form = $('form[data-form="item"]');
    if (!form) return;

    const params = new URLSearchParams(window.location.search);
    const editId = params.get('id');
    let editing = null;

    if (editId && isAuthed()) {
      const result = await apiRequest(`/api/items/${encodeURIComponent(editId)}/`);
      if (result.available && result.ok && result.data && result.data.item) {
        editing = result.data.item;
        const nameInput = form.querySelector('[name="name"]');
        const categorySelect = form.querySelector('[name="category"]');
        const descriptionInput = form.querySelector('[name="description"]');
        if (nameInput) nameInput.value = editing.name || '';
        if (categorySelect && editing.category) categorySelect.value = editing.category;
        if (descriptionInput) descriptionInput.value = editing.description || '';
        const title = $('[data-add-title]');
        if (title) title.textContent = 'Редактировать вещь';
      } else {
        toast('Вещь не найдена');
      }
    }

    if (!editing && !editId) {
      // Название можно передать с главной из предпросмотра бирки:
      // add-item.html?name=... — подставляем в поле, остальное пользователь
      // заполняет в обычной форме.
      const prefillName = (params.get('name') || '').trim().slice(0, 120);
      const nameInput = form.querySelector('[name="name"]');
      if (prefillName && nameInput) nameInput.value = prefillName;
    }

    let photoData = editing && editing.photo ? editing.photo : '';
    const photoInput = $('[data-photo-input]');
    const drop = $('[data-photo-drop]');
    const photoLabel = $('[data-photo-label]');

    function showPhotoPreview(src) {
      if (!drop) return;
      let preview = drop.querySelector('.photo-drop__preview');
      if (!preview) {
        preview = document.createElement('img');
        preview.className = 'photo-drop__preview';
        preview.alt = 'Фотография вещи';
        drop.appendChild(preview);
      }
      preview.src = src;
      drop.classList.add('has-image');
      if (photoLabel) photoLabel.textContent = 'Фото добавлено — нажмите, чтобы заменить';
    }
    if (photoData) showPhotoPreview(photoData);

    if (photoInput) {
      photoInput.addEventListener('change', async () => {
        const file = photoInput.files && photoInput.files[0];
        photoInput.value = '';
        if (!file) return;
        try {
          toast('Обрабатываем фото…');
          photoData = await preparePhoto(file, 'item');
          showPhotoPreview(photoData);
        } catch (error) {
          toast((error && error.message) || 'Не удалось обработать фото');
        }
      });
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!validateForm(form)) return;
      const data = new FormData(form);
      const payload = {
        name: String(data.get('name') || '').trim(),
        category: String(data.get('category') || ''),
        description: String(data.get('description') || '').trim(),
        photo: photoData || '',
      };
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn && submitBtn.disabled) return;
      if (submitBtn) {
        submitBtn.dataset.originalLabel = submitBtn.textContent;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Сохраняем…';
      }
      const restore = () => {
        if (submitBtn) {
          submitBtn.disabled = false;
          if (submitBtn.dataset.originalLabel) submitBtn.textContent = submitBtn.dataset.originalLabel;
        }
      };

      const result = await apiRequest(
        editing ? `/api/items/${encodeURIComponent(editing.id)}/` : '/api/items/',
        { method: 'POST', body: payload }
      );
      if (!result.available) {
        restore();
        toast('Сервер недоступен. Запустите Django-сервер.');
        return;
      }
      if (result.ok && result.data && result.data.ok) {
        const saved = result.data.item;
        go('qr-code.html?id=' + encodeURIComponent(saved.id) + '&saved=1');
        return;
      }
      const errorData = result.data || {};
      let firstFieldMessage = '';
      if (errorData.errors && typeof errorData.errors === 'object') {
        Object.keys(errorData.errors).forEach((field) => {
          const control = form.querySelector(`[name="${field}"]`);
          if (control) markInvalid(control, true);
          const fieldErrors = errorData.errors[field];
          if (!firstFieldMessage && fieldErrors) {
            firstFieldMessage = Array.isArray(fieldErrors) ? String(fieldErrors[0]) : String(fieldErrors);
          }
        });
      }
      toast(firstFieldMessage || errorData.message || 'Не удалось сохранить вещь');
      restore();
    });
  }

  /* ---------------------------------------------------------------------
     QR-код вещи
     --------------------------------------------------------------------- */
  async function initQr() {
    if (!$('.qr-stage')) return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const nameEl = $('[data-item-name]');
    const badge = $('[data-item-status]');
    const orderLink = $('[data-order-link]');
    const qrImg = $('[data-qr-image]');
    const downloadLink = $('[data-qr-download]');
    const caption = $('[data-qr-caption]');

    if (!isAuthed()) return;
    if (!id) { go('items.html'); return; }
    const result = await apiRequest(`/api/items/${encodeURIComponent(id)}/`);
    if (!result.available || !result.ok || !result.data || !result.data.item) {
      toast('Вещь не найдена');
      window.setTimeout(() => go('items.html'), 400);
      return;
    }
    const item = result.data.item;
    if (nameEl) nameEl.textContent = item.name;
    if (badge) {
      const active = item.status === 'active';
      badge.textContent = active ? 'Активен' : 'Отключён';
      badge.className = 'badge' + (active ? '' : ' badge--muted');
    }
    if (qrImg) {
      qrImg.src = `/api/items/${encodeURIComponent(item.id)}/qr/`;
      qrImg.hidden = false;
    }
    if (caption) caption.textContent = 'Наведите камеру телефона на QR-код';
    if (downloadLink) downloadLink.href = `/api/items/${encodeURIComponent(item.id)}/qr/?download=1`;
    if (orderLink) orderLink.href = 'order-tag.html?id=' + encodeURIComponent(item.id);
    document.title = item.name + ' — QR-код — нашёл — верни';
    if (params.get('saved')) toast('Вещь сохранена');
  }

  /* ---------------------------------------------------------------------
     Карточка вещи в кабинете
     --------------------------------------------------------------------- */
  async function initItemView() {
    if (page !== 'item-view') return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const nameEl = $('[data-view-name]');
    const photoEl = $('[data-view-photo]');
    const statusEl = $('[data-view-status]');
    const descEl = $('[data-view-desc]');
    const categoryEl = $('[data-view-category]');
    const dateEl = $('[data-view-date]');
    const qrStatusEl = $('[data-view-qr-status]');
    const countEl = $('[data-view-new-count]');
    const editLink = $('[data-view-edit]');
    const qrLink = $('[data-view-qr]');
    const chatsLink = $('[data-view-chats]');
    const photoWrap = $('[data-view-photo-wrap]');
    const photoInput = $('[data-view-photo-input]');
    const photoRemove = $('[data-view-photo-remove]');
    const fallbackPhoto = 'assets/img/item-illustration-flat.png';

    if (!isAuthed()) return;
    if (!id) { go('items.html'); return; }

    const result = await apiRequest(`/api/items/${encodeURIComponent(id)}/`);
    if (!result.available) { toast('Сервер недоступен'); return; }
    if (!result.ok || !result.data || !result.data.item) {
      toast('Вещь не найдена');
      window.setTimeout(() => go('items.html'), 400);
      return;
    }

    const item = result.data.item;
    const active = item.status === 'active';

    if (nameEl) nameEl.textContent = item.name || 'Название вещи';
    let currentPhoto = item.photo || '';
    const renderViewPhoto = (src) => {
      const value = src || '';
      if (photoEl) photoEl.src = value || fallbackPhoto;
      if (photoEl) photoEl.alt = item.name ? 'Фотография вещи «' + item.name + '»' : 'Фотография вещи';
      if (photoRemove) photoRemove.hidden = !value;
    };
    renderViewPhoto(currentPhoto);
    if (statusEl) {
      statusEl.textContent = active ? 'Активен' : 'Отключён';
      statusEl.className = 'badge' + (active ? '' : ' badge--muted');
    }
    if (descEl) descEl.textContent = item.description || 'Описание не добавлено';
    if (categoryEl) categoryEl.textContent = item.category || '—';
    if (dateEl) dateEl.textContent = formatDate(item.created_at) || '—';
    if (qrStatusEl) qrStatusEl.textContent = active ? 'Активен' : 'Отключён';
    if (editLink) editLink.href = 'edit-item.html?id=' + encodeURIComponent(item.id);
    if (qrLink) qrLink.href = 'qr-code.html?id=' + encodeURIComponent(item.id);

    let newCount = 0;
    let firstChatId = null;
    const chatsResult = await apiRequest('/api/chats/');
    if (chatsResult.available && chatsResult.ok && chatsResult.data && Array.isArray(chatsResult.data.chats)) {
      const itemChats = chatsResult.data.chats.filter((chat) => chat.item && chat.item.id === item.id);
      newCount = itemChats.filter((chat) => chat.status === 'new').length;
      if (itemChats.length) firstChatId = itemChats[0].id;
    }
    if (countEl) countEl.textContent = String(newCount).padStart(2, '0');
    if (chatsLink) chatsLink.href = firstChatId ? 'chats.html?c=' + encodeURIComponent(firstChatId) : 'chats.html';

    /* Фото можно заменить/удалить прямо на карточке вещи (без перехода в редактирование) */
    if (photoInput) {
      photoInput.addEventListener('change', async () => {
        const file = photoInput.files && photoInput.files[0];
        photoInput.value = '';
        if (!file) return;
        const previous = currentPhoto;
        try {
          if (photoWrap) photoWrap.classList.add('is-busy');
          toast('Обрабатываем фото…');
          const data = await preparePhoto(file, 'item');
          currentPhoto = data;
          renderViewPhoto(data);
          const saveResult = await apiRequest(`/api/items/${encodeURIComponent(item.id)}/`, {
            method: 'PATCH',
            body: { photo: data },
          });
          if (!saveResult.available || !saveResult.ok || !saveResult.data || !saveResult.data.ok) {
            throw new Error((saveResult.data && saveResult.data.message) || 'Не удалось сохранить фото');
          }
          currentPhoto = (saveResult.data.item && saveResult.data.item.photo) || data;
          renderViewPhoto(currentPhoto);
          toast('Фото обновлено');
        } catch (error) {
          currentPhoto = previous;
          renderViewPhoto(previous);
          toast((error && error.message) || 'Не удалось сохранить фото');
        } finally {
          if (photoWrap) photoWrap.classList.remove('is-busy');
        }
      });
    }

    if (photoRemove) {
      photoRemove.addEventListener('click', async () => {
        if (!currentPhoto) return;
        const previous = currentPhoto;
        try {
          if (photoWrap) photoWrap.classList.add('is-busy');
          const saveResult = await apiRequest(`/api/items/${encodeURIComponent(item.id)}/`, {
            method: 'PATCH',
            body: { photo: '' },
          });
          if (!saveResult.available || !saveResult.ok || !saveResult.data || !saveResult.data.ok) {
            throw new Error((saveResult.data && saveResult.data.message) || 'Не удалось удалить фото');
          }
          currentPhoto = '';
          renderViewPhoto('');
          toast('Фото удалено');
        } catch (error) {
          currentPhoto = previous;
          renderViewPhoto(previous);
          toast((error && error.message) || 'Не удалось удалить фото');
        } finally {
          if (photoWrap) photoWrap.classList.remove('is-busy');
        }
      });
    }

    document.title = (item.name || 'Вещь') + ' — нашёл — верни';
  }

  /* ---------------------------------------------------------------------
     Редактирование вещи
     --------------------------------------------------------------------- */
  async function initEditItem() {
    const form = $('form[data-form="edit-item"]');
    if (!form) return;

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (!isAuthed()) return;
    if (!id) { go('items.html'); return; }

    const result = await apiRequest(`/api/items/${encodeURIComponent(id)}/`);
    if (!result.available) { toast('Сервер недоступен'); return; }
    if (!result.ok || !result.data || !result.data.item) {
      toast('Вещь не найдена');
      window.setTimeout(() => go('items.html'), 400);
      return;
    }

    const item = result.data.item;
    const nameInput = form.querySelector('[name="name"]');
    const categorySelect = form.querySelector('[name="category"]');
    const descriptionInput = form.querySelector('[name="description"]');
    const photoInput = $('[data-edit-photo-input]');
    const photoEl = $('[data-edit-photo]');
    const photoRemove = $('[data-edit-photo-remove]');
    const backLink = $('[data-edit-back]');
    const cancelLink = $('[data-edit-cancel]');
    const fallbackPhoto = 'assets/img/item-illustration-flat.png';

    if (nameInput) nameInput.value = item.name || '';
    if (categorySelect) categorySelect.value = item.category || '';
    if (descriptionInput) descriptionInput.value = item.description || '';
    if (backLink) backLink.href = 'items.html';
    if (cancelLink) cancelLink.href = 'item-view.html?id=' + encodeURIComponent(item.id);

    let photoData = item.photo || '';

    function showPhoto(src) {
      if (!photoEl) return;
      photoEl.src = src || fallbackPhoto;
      photoEl.alt = item.name ? 'Фотография вещи «' + item.name + '»' : 'Фотография вещи';
    }
    showPhoto(photoData);

    if (photoInput) {
      photoInput.addEventListener('change', async () => {
        const file = photoInput.files && photoInput.files[0];
        photoInput.value = '';
        if (!file) return;
        try {
          toast('Обрабатываем фото…');
          photoData = await preparePhoto(file, 'item');
          showPhoto(photoData);
        } catch (error) {
          toast((error && error.message) || 'Не удалось обработать фото');
        }
      });
    }

    if (photoRemove) {
      photoRemove.addEventListener('click', () => {
        photoData = '';
        if (photoInput) photoInput.value = '';
        showPhoto('');
        toast('Фото удалено');
      });
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!validateForm(form)) return;

      const data = new FormData(form);
      const payload = {
        name: String(data.get('name') || '').trim(),
        category: String(data.get('category') || ''),
        description: String(data.get('description') || '').trim(),
        photo: photoData || '',
      };
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn && submitBtn.disabled) return;
      if (submitBtn) {
        submitBtn.dataset.originalLabel = submitBtn.textContent;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Сохраняем…';
      }
      const restore = () => {
        if (submitBtn) {
          submitBtn.disabled = false;
          if (submitBtn.dataset.originalLabel) submitBtn.textContent = submitBtn.dataset.originalLabel;
        }
      };

      const saveResult = await apiRequest(`/api/items/${encodeURIComponent(item.id)}/`, {
        method: 'PATCH',
        body: payload,
      });
      if (!saveResult.available) {
        restore();
        toast('Сервер недоступен. Запустите Django-сервер.');
        return;
      }
      if (saveResult.ok && saveResult.data && saveResult.data.ok) {
        toast('Изменения сохранены');
        go('item-view.html?id=' + encodeURIComponent(item.id));
        return;
      }

      restore();
      const errorData = saveResult.data || {};
      if (errorData.errors && typeof errorData.errors === 'object') {
        Object.keys(errorData.errors).forEach((field) => {
          const control = form.querySelector(`[name="${field}"]`);
          if (control) markInvalid(control, true);
        });
      }
      toast(errorData.message || 'Не удалось сохранить изменения');
    });

    document.title = 'Редактирование — нашёл — верни';
  }

  /* ---------------------------------------------------------------------
     Заказ бирки
     --------------------------------------------------------------------- */
  async function initOrder() {
    const grid = $('[data-order-grid]');
    if (!grid) return;
    const cards = $$('[data-order-card]', grid);
    const selectedLabel = $('[data-order-selected]');
    const continueBtn = $('[data-order-continue]');
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    let item = null;
    if (isAuthed()) {
      if (id) {
        const result = await apiRequest(`/api/items/${encodeURIComponent(id)}/`);
        if (result.available && result.ok && result.data && result.data.item) item = result.data.item;
      } else {
        const result = await apiRequest('/api/items/');
        if (result.available && result.ok && result.data && Array.isArray(result.data.items) && result.data.items.length) {
          item = result.data.items[0];
        }
      }
    }

    const itemLabel = $('[data-order-item]');
    if (itemLabel) itemLabel.textContent = item ? item.name : '—';
    const backLink = $('[data-order-back]');
    if (backLink) backLink.href = item ? 'qr-code.html?id=' + encodeURIComponent(item.id) : 'items.html';

    let selectedCard = cards[0] || null;

    function select(card) {
      selectedCard = card;
      cards.forEach((c) => {
        const on = c === card;
        c.classList.toggle('is-selected', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
        const pick = $('[data-order-pick]', c);
        if (pick) pick.textContent = on ? 'Выбрано' : 'Выбрать';
      });
      if (selectedLabel) selectedLabel.textContent = 'Выбрано: ' + card.dataset.orderName;
    }

    cards.forEach((card) => {
      card.setAttribute('tabindex', '0');
      card.setAttribute('role', 'button');
      card.setAttribute('aria-pressed', 'false');
      card.addEventListener('click', () => select(card));
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(card); }
      });
    });
    if (cards[0]) select(cards[0]);
    if (continueBtn) {
      continueBtn.addEventListener('click', () => {
        // Пока заказ бирок отключён, кнопка в разметке disabled; проверка
        // защищает и от снятия атрибута через инструменты разработчика.
        if (continueBtn.disabled) return;
        const card = selectedCard || cards[0];
        if (!card) return;
        const order = getOrder();
        order.productId = card.dataset.orderId || 'metal';
        order.itemId = item ? item.id : null;
        order.itemName = item ? item.name : '';
        order.paid = false;
        order.number = '000124';
        // Пропуск в оформление: без него checkout/payment/order-success
        // вернут на страницу выбора бирки.
        order.checkoutAllowed = true;
        saveOrder(order);
        go('checkout-courier.html');
      });
    }
  }

  /* ---------------------------------------------------------------------
     Оформление заказа, оплата и успешный заказ
     --------------------------------------------------------------------- */
  const PRODUCTS = {
    metal: { short: 'Металлическая бирка', price: 1490, acc: 'металлическую бирку', visual: 'metal' },
    plastic: { short: 'Пластиковая бирка', price: 990, acc: 'пластиковую бирку', visual: 'plastic' },
    textile: { short: 'Текстильная бирка', price: 790, acc: 'текстильную бирку', visual: 'textile' },
    sticker: { short: 'Наклейка', price: 390, acc: 'наклейку', visual: 'sticker' },
    bt: { short: 'Hit / Bluetooth-трекер', price: 2490, acc: 'Hit / Bluetooth-трекер', visual: 'bt' },
    gps: { short: 'GPS-трекер', price: 3490, acc: 'GPS-трекер', visual: 'gps' },
  };
  const DELIVERY = {
    courier: { label: 'Курьерская доставка', price: 199 },
    pickup: { label: 'Доставка в пункт выдачи', price: 99 },
  };
  const PICKUP_POINTS = [
    { name: 'ПВЗ на ул. Центральной, 12', hours: 'Ежедневно, 10:00–21:00', priceLabel: '99 ₽ · 1–3 дня' },
    { name: 'ПВЗ на ул. Лесной, 7', hours: 'Ежедневно, 09:00–20:00', priceLabel: '99 ₽ · 1–3 дня' },
    { name: 'Постамат «У дома», ул. Садовая, 3', hours: 'Круглосуточно', priceLabel: '99 ₽ · 1–3 дня' },
  ];
  const LOGO_MARK_HTML = '<svg class="logo__mark" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M6.5 15V10.8c0-2.1 1.7-3.8 3.8-3.8h6.7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M25.5 17v4.2c0 2.1-1.7 3.8-3.8 3.8h-6.7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M16 9.6l2 4.4 4.4 2-4.4 2-2 4.4-2-4.4-4.4-2 4.4-2z" fill="currentColor"/></svg>';

  const formatPrice = (value) => new Intl.NumberFormat('ru-RU').format(Number(value) || 0) + ' ₽';

  function getOrder() {
    return Object.assign({
      productId: 'metal', itemId: null, itemName: '',
      name: '', phone: '', email: '', city: 'Москва', street: '', apartment: '', comment: '',
      delivery: 'courier', pickupIndex: 0, pickupPoint: null, payment: 'card', paid: false, number: '000124',
    }, store.get('order', {}));
  }
  function saveOrder(order) { store.set('order', order); }

  /* Оформление доступно только после нажатия «Продолжить» на order-tag.
     Пока кнопка «Продолжить» отключена, прямые адреса checkout-*,
     payment-* и order-success возвращают на выбор бирки — купить нельзя. */
  function orderAccessBlocked(requirePaid) {
    const order = getOrder();
    if (order.checkoutAllowed && (!requirePaid || order.paid)) return false;
    go('order-tag.html' + (order.itemId ? '?id=' + encodeURIComponent(order.itemId) : ''));
    return true;
  }

  function productVisual(id) {
    const product = PRODUCTS[id] || PRODUCTS.metal;
    if (product.visual === 'bt') return `<span class="device-visual">${LOGO_MARK_HTML}</span>`;
    if (product.visual === 'gps') return `<span class="device-visual device-visual--gps">${LOGO_MARK_HTML}</span>`;
    return `<span class="tag-visual tag-visual--${product.visual}"><img src="assets/img/qr-sample.png" alt=""></span>`;
  }

  function renderOrderSummary() {
    const order = getOrder();
    const product = PRODUCTS[order.productId] || PRODUCTS.metal;
    const delivery = DELIVERY[order.delivery] || DELIVERY.courier;
    const total = product.price + delivery.price;
    $$('[data-summary-product]').forEach((el) => { el.textContent = product.short; });
    $$('[data-summary-item]').forEach((el) => { el.textContent = order.itemName || '—'; });
    $$('[data-summary-visual]').forEach((el) => { el.innerHTML = productVisual(order.productId); });
    $$('[data-summary-delivery-label]').forEach((el) => { el.textContent = delivery.label; });
    $$('[data-summary-product-price]').forEach((el) => { el.textContent = formatPrice(product.price); });
    $$('[data-summary-delivery-price]').forEach((el) => { el.textContent = formatPrice(delivery.price); });
    $$('[data-summary-total]').forEach((el) => { el.textContent = formatPrice(total); });
    $$('[data-pay-template]').forEach((el) => { el.textContent = el.dataset.payTemplate.replace('{sum}', formatPrice(total)); });
    return { order, product, delivery, total };
  }

  function initCheckout() {
    const modeEl = $('[data-checkout-mode]');
    if (!modeEl) return;
    const mode = modeEl.dataset.checkoutMode === 'pickup' ? 'pickup' : 'courier';
    const form = $('form[data-form="checkout"]');
    if (!form) return;
    if (orderAccessBlocked(false)) return;
    const user = getUser();
    let order = getOrder();
    order.delivery = mode;
    if (mode === 'pickup') {
      if (!Number.isInteger(order.pickupIndex) || !PICKUP_POINTS[order.pickupIndex]) order.pickupIndex = 0;
      order.pickupPoint = PICKUP_POINTS[order.pickupIndex];
    }
    if (!order.name) order.name = user.name || '';
    if (!order.phone) order.phone = user.phone || '';
    if (!order.email) order.email = user.email || 'user@example.com';
    saveOrder(order);
    renderOrderSummary();

    const setVal = (name, value) => {
      const el = form.querySelector(`[name="${name}"]`);
      if (el && value != null) el.value = value;
    };
    setVal('name', order.name);
    setVal('phone', order.phone);
    if (mode === 'courier') {
      setVal('city', order.city || 'Москва');
      setVal('street', order.street || '');
      setVal('apartment', order.apartment || '');
      setVal('comment', order.comment || '');
    }

    /* Блок подтверждения почты */
    const box = $('[data-email-box]', form);
    const valueEl = $('[data-email-value]', box);
    const emailInput = $('[data-email-input]', box);
    const editBtn = $('[data-email-edit]', box);
    const confirmBtn = $('[data-email-confirm]', box);
    let currentEmail = order.email;
    if (valueEl) valueEl.textContent = currentEmail;
    if (emailInput) emailInput.value = currentEmail;
    const saveEmail = () => {
      const value = emailInput.value.trim();
      if (!emailInput.checkValidity() || !value) {
        box.classList.add('is-invalid');
        emailInput.focus();
        toast('Введите корректный e-mail');
        return false;
      }
      box.classList.remove('is-invalid');
      currentEmail = value;
      if (valueEl) valueEl.textContent = value;
      box.classList.remove('is-editing');
      editBtn.textContent = 'Изменить';
      const nextOrder = getOrder();
      nextOrder.email = value;
      saveOrder(nextOrder);
      setUser({ email: value });
      return true;
    };
    if (editBtn) {
      editBtn.addEventListener('click', () => {
        if (box.classList.contains('is-editing')) {
          if (saveEmail()) toast('Почта сохранена');
        } else {
          box.classList.add('is-editing');
          emailInput.value = currentEmail;
          emailInput.focus();
          editBtn.textContent = 'Готово';
        }
      });
    }
    if (emailInput) emailInput.addEventListener('input', () => box.classList.remove('is-invalid'));
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        if (box.classList.contains('is-editing') && !saveEmail()) return;
        box.classList.remove('is-editing');
        editBtn.textContent = 'Изменить';
        toast('Почта подтверждена');
      });
    }

    /* Пункт выдачи */
    const pickupNext = $('[data-pickup-next]', form);
    if (pickupNext) {
      pickupNext.addEventListener('click', () => {
        const nextOrder = getOrder();
        nextOrder.pickupIndex = ((Number(nextOrder.pickupIndex) || 0) + 1) % PICKUP_POINTS.length;
        nextOrder.pickupPoint = PICKUP_POINTS[nextOrder.pickupIndex];
        saveOrder(nextOrder);
        const nameEl = $('[data-pickup-name]', form);
        const hoursEl = $('[data-pickup-hours]', form);
        const priceEl = $('[data-pickup-price]', form);
        if (nameEl) nameEl.textContent = nextOrder.pickupPoint.name;
        if (hoursEl) hoursEl.textContent = nextOrder.pickupPoint.hours;
        if (priceEl) priceEl.textContent = nextOrder.pickupPoint.priceLabel;
        toast('Выбран другой пункт выдачи');
      });
    }

    /* Способ оплаты */
    const choiceWrap = $('[data-payment-choices]', form);
    const paymentButtons = choiceWrap ? $$('[data-payment]', choiceWrap) : [];
    let payment = order.payment === 'sbp' ? 'sbp' : 'card';
    const setPayment = (value) => {
      payment = value === 'sbp' ? 'sbp' : 'card';
      const nextOrder = getOrder();
      nextOrder.payment = payment;
      saveOrder(nextOrder);
      paymentButtons.forEach((el) => {
        const on = el.dataset.payment === payment;
        el.classList.toggle('is-selected', on);
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };
    paymentButtons.forEach((el) => el.addEventListener('click', () => setPayment(el.dataset.payment)));
    setPayment(payment);

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (box.classList.contains('is-editing') && !saveEmail()) return;
      if (!validateForm(form)) return;
      const data = new FormData(form);
      const phone = String(data.get('phone') || '').trim();
      if (phone.replace(/\D/g, '').length < 10) {
        const phoneEl = form.querySelector('[name="phone"]');
        markInvalid(phoneEl, true);
        phoneEl.focus();
        toast('Введите телефон полностью');
        return;
      }
      const nextOrder = getOrder();
      nextOrder.name = String(data.get('name') || '').trim();
      nextOrder.phone = phone;
      nextOrder.email = currentEmail;
      nextOrder.delivery = mode;
      nextOrder.payment = payment;
      nextOrder.paid = false;
      if (mode === 'courier') {
        nextOrder.city = String(data.get('city') || '').trim();
        nextOrder.street = String(data.get('street') || '').trim();
        nextOrder.apartment = String(data.get('apartment') || '').trim();
        nextOrder.comment = String(data.get('comment') || '').trim();
      } else {
        nextOrder.pickupPoint = PICKUP_POINTS[nextOrder.pickupIndex] || PICKUP_POINTS[0];
      }
      saveOrder(nextOrder);
      setUser({ name: nextOrder.name, phone: nextOrder.phone, email: nextOrder.email });
      go(payment === 'sbp' ? 'payment-sbp.html' : 'payment-card.html');
    });
  }

  function initPayment() {
    const rootEl = $('[data-payment-page]');
    if (!rootEl) return;
    if (orderAccessBlocked(false)) return;
    const kind = rootEl.dataset.paymentPage;
    const summary = renderOrderSummary();
    const order = summary.order;
    const back = $('.flow-head__back');
    if (back) back.href = order.delivery === 'pickup' ? 'checkout-pickup.html' : 'checkout-courier.html';

    if (kind === 'card') {
      const form = $('form[data-form="payment-card"]');
      if (!form) return;
      const numberEl = form.querySelector('[name="cardNumber"]');
      const expiryEl = form.querySelector('[name="expiry"]');
      const cvcEl = form.querySelector('[name="cvc"]');
      const payBtn = $('.order-summary__btn[type="submit"]', form);
      numberEl.addEventListener('input', () => {
        const digits = numberEl.value.replace(/\D/g, '').slice(0, 16);
        numberEl.value = digits.replace(/(.{4})/g, '$1 ').trim();
        markInvalid(numberEl, false);
      });
      expiryEl.addEventListener('input', () => {
        const digits = expiryEl.value.replace(/\D/g, '').slice(0, 4);
        expiryEl.value = digits.length > 2 ? digits.slice(0, 2) + ' / ' + digits.slice(2) : digits;
        markInvalid(expiryEl, false);
      });
      cvcEl.addEventListener('input', () => {
        cvcEl.value = cvcEl.value.replace(/\D/g, '').slice(0, 3);
        markInvalid(cvcEl, false);
      });
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const digits = numberEl.value.replace(/\D/g, '');
        const exp = expiryEl.value.replace(/\D/g, '');
        const cvc = cvcEl.value.replace(/\D/g, '');
        const month = Number(exp.slice(0, 2));
        const year = Number(exp.slice(2, 4));
        const now = new Date();
        const currentYear = now.getFullYear() % 100;
        const currentMonth = now.getMonth() + 1;
        let ok = true;
        if (digits.length !== 16) { markInvalid(numberEl, true); ok = false; }
        if (exp.length !== 4 || month < 1 || month > 12 || year < currentYear || (year === currentYear && month < currentMonth)) {
          markInvalid(expiryEl, true); ok = false;
        }
        if (cvc.length !== 3) { markInvalid(cvcEl, true); ok = false; }
        if (!ok) { toast('Проверьте данные карты'); return; }
        order.payment = 'card';
        order.paid = true;
        order.number = order.number || '000124';
        saveOrder(order);
        if (payBtn) {
          payBtn.disabled = true;
          payBtn.classList.add('is-loading');
          payBtn.textContent = 'Оплачиваем…';
        }
        window.setTimeout(() => go('order-success.html'), 850);
      });
    }

    if (kind === 'sbp') {
      const statusEl = $('[data-sbp-status]');
      const statusText = $('[data-sbp-status-text]');
      const timerEl = $('[data-sbp-timer]');
      order.payment = 'sbp';
      saveOrder(order);
      const started = Date.now();
      let finished = false;
      const renderTimer = () => {
        const left = Math.max(0, 600 - Math.floor((Date.now() - started) / 1000));
        const mm = String(Math.floor(left / 60)).padStart(2, '0');
        const ss = String(left % 60).padStart(2, '0');
        if (timerEl) timerEl.textContent = 'Код действует ' + mm + ':' + ss;
      };
      renderTimer();
      const tick = window.setInterval(renderTimer, 1000);
      /* В статическом прототипе оплата по СБП «подтверждается» автоматически */
      window.setTimeout(() => {
        if (finished || document.body.classList.contains('is-leaving')) return;
        finished = true;
        window.clearInterval(tick);
        if (statusEl) statusEl.classList.add('is-paid');
        if (statusText) statusText.textContent = 'Оплата подтверждена';
        if (timerEl) timerEl.textContent = 'Спасибо за оплату';
        const nextOrder = getOrder();
        nextOrder.payment = 'sbp';
        nextOrder.paid = true;
        nextOrder.number = nextOrder.number || '000124';
        saveOrder(nextOrder);
        window.setTimeout(() => go('order-success.html'), 900);
      }, 8000);
    }
  }

  function initOrderSuccess() {
    const rootEl = $('[data-order-success]');
    if (!rootEl) return;
    if (orderAccessBlocked(true)) return;
    const { order, product } = renderOrderSummary();
    const numberEl = $('[data-success-number]', rootEl);
    const emailEl = $('[data-success-email]', rootEl);
    const accEl = $('[data-success-product-acc]', rootEl);
    const delEl = $('[data-success-delivery]', rootEl);
    if (numberEl) numberEl.textContent = order.number || '000124';
    if (emailEl) emailEl.textContent = order.email || getUser().email || 'user@example.com';
    if (accEl) accEl.textContent = product.acc;
    if (delEl) {
      if (order.delivery === 'pickup') {
        const point = order.pickupPoint || PICKUP_POINTS[0];
        delEl.textContent = 'Пункт выдачи · ' + point.name;
      } else {
        const parts = [order.city, order.street, order.apartment].filter(Boolean);
        delEl.textContent = 'Курьером · ' + (parts.length ? parts.join(', ') : 'адрес из заказа');
      }
    }
  }

  /* ---------------------------------------------------------------------
     Настройки профиля, смена пароля, 2FA
     --------------------------------------------------------------------- */
  function initProfileSettings() {
    const rootEl = $('[data-profile-settings]');
    if (!rootEl) return;
    const user = getUser();
    const form = $('form[data-form="profile"]', rootEl);
    const nameInput = form.querySelector('[name="name"]');
    const emailInput = form.querySelector('[name="email"]');
    const phoneInput = form.querySelector('[name="phone"]');
    nameInput.value = user.name || '';
    emailInput.value = user.email || '';
    phoneInput.value = user.phone || '';
    const initialEl = $('[data-profile-initial]', rootEl);
    const avatarEl = $('[data-profile-avatar]', rootEl);
    const previewEl = $('[data-profile-photo-preview]', rootEl);
    const photoInput = $('[data-profile-photo]', rootEl);
    const photoRemove = $('[data-profile-photo-remove]', rootEl);
    const setInitial = (name) => {
      if (initialEl) initialEl.textContent = ((name || 'И').trim().charAt(0) || 'И').toUpperCase();
    };
    setInitial(user.name || 'И');

    const renderProfilePhoto = (photo) => {
      const value = photo || '';
      if (previewEl) previewEl.style.backgroundImage = value ? `url("${value}")` : '';
      if (avatarEl) avatarEl.classList.toggle('has-photo', !!value);
      if (photoRemove) photoRemove.hidden = !value;
    };
    const initialPhoto = (authState.user && typeof authState.user.photo === 'string') ? authState.user.photo : user.photo;
    renderProfilePhoto(initialPhoto || '');

    async function saveProfilePhoto(photo) {
      const previous = (authState.user && typeof authState.user.photo === 'string')
        ? authState.user.photo
        : (getUser().photo || '');
      renderProfilePhoto(photo);
      if (authState.user) authState.user.photo = photo;
      setUser({ photo });
      applyUser();
      const result = await apiRequest('/api/auth/photo/', { method: 'POST', body: { photo } });
      if (!result.available) {
        // Демо-режим без бэкенда — фото остаётся в localStorage
        toast(photo ? 'Фото обновлено' : 'Фото удалено');
        return true;
      }
      if (result.ok && result.data && result.data.ok) {
        const saved = (result.data.user && result.data.user.photo) || photo;
        renderProfilePhoto(saved);
        if (authState.user) authState.user.photo = saved;
        setUser({ photo: saved });
        applyUser();
        toast(photo ? 'Фото обновлено' : 'Фото удалено');
        return true;
      }
      renderProfilePhoto(previous);
      if (authState.user) authState.user.photo = previous;
      setUser({ photo: previous });
      applyUser();
      toast((result.data && result.data.message) || 'Не удалось сохранить фото');
      return false;
    }

    nameInput.addEventListener('input', () => { setInitial(nameInput.value); markInvalid(nameInput, false); });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!validateForm(form)) return;
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn && submitBtn.disabled) return;
      const restore = () => {
        if (!submitBtn) return;
        submitBtn.disabled = false;
        if (submitBtn.dataset.originalLabel) submitBtn.textContent = submitBtn.dataset.originalLabel;
      };
      const payload = {
        name: nameInput.value.trim(),
        email: emailInput.value.trim(),
        phone: phoneInput.value.trim(),
      };
      if (submitBtn) {
        submitBtn.dataset.originalLabel = submitBtn.textContent;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Сохраняем…';
      }

      const result = await apiRequest('/api/auth/profile/', { method: 'POST', body: payload });
      if (result.available) {
        restore();
        if (result.ok && result.data && result.data.ok) {
          const updated = result.data.user || payload;
          setUser({
            name: updated.name || payload.name,
            email: updated.email || payload.email,
            phone: updated.phone || payload.phone,
          });
          applyUser();
          setInitial(nameInput.value);
          if (updated.email) emailInput.value = updated.email;
          toast('Изменения сохранены');
          return;
        }
        const errorData = result.data || {};
        let firstFieldMessage = '';
        if (errorData.errors && typeof errorData.errors === 'object') {
          Object.keys(errorData.errors).forEach((field) => {
            const control = form.querySelector(`[name="${field}"]`);
            if (control) markInvalid(control, true);
            const fieldErrors = errorData.errors[field];
            if (!firstFieldMessage && fieldErrors) {
              firstFieldMessage = Array.isArray(fieldErrors) ? String(fieldErrors[0]) : String(fieldErrors);
            }
          });
        }
        toast(firstFieldMessage || errorData.message || 'Не удалось сохранить изменения');
        return;
      }

      // Демо-режим без бэкенда
      setUser(payload);
      applyUser();
      setInitial(nameInput.value);
      toast('Изменения сохранены');
      restore();
    });
    form.addEventListener('input', (event) => markInvalid(event.target, false));

    /* Когда сессия Django подгрузилась, обновляем поля профиля данными с сервера */
    document.addEventListener('nv:auth-user', (event) => {
      const serverUser = event.detail || {};
      if (serverUser.name && document.activeElement !== nameInput) nameInput.value = serverUser.name;
      if (serverUser.email && document.activeElement !== emailInput) emailInput.value = serverUser.email;
      if (serverUser.phone && document.activeElement !== phoneInput) phoneInput.value = serverUser.phone;
      if (typeof serverUser.photo === 'string') {
        renderProfilePhoto(serverUser.photo);
        if (authState.user) authState.user.photo = serverUser.photo;
        setUser({ photo: serverUser.photo });
        applyUser();
      }
    });

    if (photoInput) {
      photoInput.addEventListener('change', async () => {
        const file = photoInput.files && photoInput.files[0];
        photoInput.value = '';
        if (!file) return;
        try {
          toast('Обрабатываем фото…');
          const data = await preparePhoto(file, 'profile');
          await saveProfilePhoto(data);
        } catch (error) {
          toast((error && error.message) || 'Не удалось обработать фото');
        }
      });
    }

    if (photoRemove) {
      photoRemove.addEventListener('click', async () => {
        if (!getUser().photo) return;
        await saveProfilePhoto('');
      });
    }

    /* Внешний вид: светлая / тёмная / системная тема */
    const themeBtns = $$('[data-theme-choice]', rootEl);
    let theme = store.get('theme', 'system') || 'system';
    const setTheme = (value) => {
      theme = value;
      store.set('theme', theme);
      applyTheme(theme);
      themeBtns.forEach((btn) => {
        const on = btn.dataset.themeChoice === theme;
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };
    themeBtns.forEach((btn) => btn.addEventListener('click', () => {
      if (!(authState.features && authState.features.appearance)) {
        toast('Раздел «Внешний вид» пока недоступен');
        return;
      }
      setTheme(btn.dataset.themeChoice);
      toast('Тема сохранена');
    }));
    setTheme(theme);

    /* Уведомления */
    $$('[data-notify]', rootEl).forEach((btn) => {
      const key = btn.dataset.notify === 'status' ? 'notifyStatus' : 'notifyMessages';
      let on = store.get(key, true) !== false;
      const render = () => btn.setAttribute('aria-checked', on ? 'true' : 'false');
      render();
      btn.addEventListener('click', () => {
        on = !on;
        store.set(key, on);
        render();
        toast(on ? 'Уведомления включены' : 'Уведомления отключены');
      });
    });

    /* Двухфакторная аутентификация */
    const twofa = $('[data-twofa-toggle]', rootEl);
    let twofaOn = !!store.get('2fa', false);
    const renderTwofa = () => { if (twofa) twofa.setAttribute('aria-checked', twofaOn ? 'true' : 'false'); };
    renderTwofa();
    if (twofa) {
      twofa.addEventListener('click', () => {
        if (!(authState.features && authState.features.two_factor)) {
          toast('Двухфакторная аутентификация пока недоступна');
          return;
        }
        if (!twofaOn) { go('authenticator-setup.html'); return; }
        twofaOn = false;
        store.set('2fa', false);
        renderTwofa();
        toast('Двухфакторная защита отключена');
      });
    }
  }

  function initAuthenticator() {
    const form = $('form[data-form="authenticator"]');
    if (!form) return;
    if (!(authState.features && authState.features.two_factor)) return;
    const cells = $$('[data-code-cell]', form);
    const wrapEl = $('[data-code-inputs]', form);
    if (!cells.length) return;
    cells.forEach((cell, index) => {
      cell.addEventListener('input', () => {
        cell.value = cell.value.replace(/\D/g, '').slice(0, 1);
        if (wrapEl) wrapEl.classList.remove('is-invalid');
        if (cell.value && index < cells.length - 1) cells[index + 1].focus();
      });
      cell.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' && !cell.value && index > 0) {
          event.preventDefault();
          cells[index - 1].focus();
          cells[index - 1].value = '';
        } else if (event.key === 'ArrowLeft' && index > 0) {
          cells[index - 1].focus();
        } else if (event.key === 'ArrowRight' && index < cells.length - 1) {
          cells[index + 1].focus();
        }
      });
      cell.addEventListener('paste', (event) => {
        const raw = (event.clipboardData || window.clipboardData).getData('text') || '';
        const digits = raw.replace(/\D/g, '').slice(0, cells.length);
        if (!digits) return;
        event.preventDefault();
        cells.forEach((c, i) => { c.value = digits[i] || ''; });
        cells[Math.min(digits.length, cells.length - 1)].focus();
      });
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const code = cells.map((cell) => cell.value).join('');
      if (code.length < cells.length) {
        if (wrapEl) wrapEl.classList.add('is-invalid');
        const empty = cells.find((cell) => !cell.value);
        if (empty) empty.focus();
        toast('Введите 6-значный код из приложения');
        return;
      }
      store.set('2fa', true);
      toast('Двухфакторная защита включена');
      window.setTimeout(() => go('backup-codes.html'), 350);
    });
  }

  function initBackupCodes() {
    const codesEl = $('[data-backup-codes]');
    if (!codesEl) return;
    const downloadBtn = $('[data-download-codes]');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', () => {
        const codes = codesEl.textContent.trim().split(/\s+/);
        const text = 'Резервные коды «нашёл — верни»\n\n' + codes.join('\n')
          + '\n\nКаждый код можно использовать только один раз.\nХраните их в безопасном месте и не передавайте другим.\n';
        try {
          const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'nashol-verni-backup-codes.txt';
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast('Файл с кодами скачан');
        } catch (e) {
          toast('Не удалось скачать файл');
        }
      });
    }
  }

  /* ---------------------------------------------------------------------
     Публичная страница вещи (для нашедшего)
     --------------------------------------------------------------------- */
  async function initPublicItem() {
    if (page !== 'item') return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('t') || params.get('token') || params.get('qr');
    const nameEl = $('[data-item-name]');
    const descEl = $('[data-item-desc]');
    const photoEl = $('[data-item-photo]');
    const contactBtn = $('[data-contact-owner]');
    const loginBtn = $('[data-contact-login]');
    let pendingContact = false;
    let itemLoaded = false;

    function setError(message) {
      if (nameEl) nameEl.textContent = message;
      if (descEl) descEl.textContent = '';
      if (contactBtn) contactBtn.disabled = true;
      if (loginBtn) loginBtn.hidden = true;
    }

    if (!token) { setError('Ссылка на вещь неполная'); return; }
    const result = await apiRequest(`/api/public/items/${encodeURIComponent(token)}/`);
    if (!result.available) { setError('Сервер недоступен'); return; }
    if (!result.ok || !result.data || !result.data.item) {
      setError((result.data && result.data.message) || 'Вещь не найдена');
      return;
    }
    const item = result.data.item;
    itemLoaded = true;
    if (nameEl) nameEl.textContent = item.name;
    if (descEl) descEl.textContent = item.description || item.category || '';
    if (item.photo && photoEl) { photoEl.src = item.photo; photoEl.alt = item.name; }
    document.title = item.name + ' — нашёл — верни';

    async function contactOwner() {
      if (!itemLoaded) return;
      const res = await apiRequest(`/api/public/items/${encodeURIComponent(token)}/contact/`, {
        method: 'POST',
        body: {},
      });
      if (!res.available) { toast('Сервер недоступен'); return; }
      if (res.ok && res.data && res.data.ok) {
        go('finder-chat.html?c=' + encodeURIComponent(res.data.conversation_id));
        return;
      }
      if (res.status === 401) {
        pendingContact = true;
        openAuthDrawer('login');
        return;
      }
      toast((res.data && res.data.message) || 'Не удалось открыть чат');
    }

    if (contactBtn) {
      contactBtn.addEventListener('click', () => {
        if (!itemLoaded) return;
        if (authState.available && !authState.authenticated) {
          pendingContact = true;
          // Нашедший проходит полную регистрацию/вход, затем автоматически открывается чат
          openAuthDrawer('register');
          return;
        }
        contactOwner();
      });
    }
    if (loginBtn) {
      loginBtn.addEventListener('click', () => {
        if (!itemLoaded) return;
        if (authState.available && !authState.authenticated) {
          pendingContact = true;
          openAuthDrawer('login');
          return;
        }
        contactOwner();
      });
    }

    document.addEventListener('nv:auth-success', () => {
      if (!pendingContact) return;
      pendingContact = false;
      window.__nvAuthHandled = true;
      contactOwner();
    });
  }

  /* ---------------------------------------------------------------------
     Чаты (кабинет владельца и чат нашедшего) — данные из Django API
     --------------------------------------------------------------------- */
  async function initChats() {
    const modeEl = $('[data-chat-mode]');
    const listEl = $('[data-chat-list]');
    const windowEl = $('[data-chat-window]');
    const tabsEl = $('[data-chat-tabs]');
    const layoutEl = $('.chats-layout');
    if (!modeEl || !listEl || !windowEl || !tabsEl) return;

    /* На узких экранах показываем либо список чатов, либо открытый чат
       (как в мессенджере): выбор чата открывает переписку, «Назад» возвращает список. */
    const mobileChatQuery = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
    function setChatOpen(open) {
      if (!layoutEl) return;
      layoutEl.classList.toggle('is-chat-open', !!open);
      syncVisibleChat();
    }
    function scrollToChats() {
      if (!layoutEl) return;
      const top = layoutEl.getBoundingClientRect().top + window.scrollY - 12;
      window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' });
    }

    const chatMode = modeEl.dataset.chatMode || 'all';
    const isFinder = chatMode === 'finder';
    const isAll = chatMode === 'all';
    const roleQuery = isFinder ? 'finder' : (chatMode === 'owner' ? 'owner' : 'all');
    const DETAIL_POLL_MS = 1500;
    const LIST_POLL_MS = 4000;
    let chats = [];
    let activeTab = tabsEl.querySelector('.chat-tab.is-active')?.dataset.tab || 'new';
    let activeId = null;
    let activeDetail = null;
    let lastMessageId = 0;
    let detailBusy = false;
    let listBusy = false;

    /* Сообщаем модулю уведомлений, переписку какого чата пользователь
       реально видит прямо сейчас: на ПК это активный чат, на телефоне —
       только открытый чат (в списке чатов переписки не видно). Для такого
       чата всплывающие карточки и звук не показываем — человек и так видит
       сообщения в открытом окне. */
    function syncVisibleChat() {
      if (!document.body) return;
      const isMobile = !!(mobileChatQuery && mobileChatQuery.matches);
      const windowOpen = !isMobile || !!(layoutEl && layoutEl.classList.contains('is-chat-open'));
      const detailMatches = !!activeId && (!activeDetail || activeDetail.id === activeId);
      if (windowOpen && detailMatches) {
        document.body.dataset.nvVisibleChat = String(activeId);
      } else {
        delete document.body.dataset.nvVisibleChat;
      }
    }

    const setWindowMessage = (html) => { windowEl.innerHTML = `<div class="chat-empty">${html}</div>`; };

    if (!authState.available) {
      setWindowMessage('Сервер недоступен. Запустите Django-сервер.');
      return;
    }
    if (!authState.authenticated) return;

    const params = new URLSearchParams(window.location.search);
    const requestedId = Number(params.get('c')) || null;

    function visibleChats() { return chats.filter((chat) => chat.status === activeTab); }

    function setActiveTab(tab) {
      activeTab = tab;
      $$('.chat-tab', tabsEl).forEach((t) => t.classList.toggle('is-active', t.dataset.tab === tab));
    }

    function ensureActive() {
      const visible = visibleChats();
      if (!visible.some((chat) => chat.id === activeId)) activeId = visible[0] ? visible[0].id : null;
    }

    function renderList() {
      const visible = visibleChats();
      if (!visible.length) {
        const emptyText = chats.length
          ? (activeTab === 'new' ? 'Новых обращений нет' : activeTab === 'inwork' ? 'Нет чатов в работе' : 'Нет возвращённых вещей')
          : (isFinder ? 'Вы ещё не писали владельцам вещей' : isAll ? 'У вас пока нет чатов' : 'Обращений пока нет');
        listEl.innerHTML = `<div class="chat-list__empty">${emptyText}</div>`;
        return;
      }
      listEl.innerHTML = visible.map((chat) => {
        const initial = esc((chat.name || 'Н').trim().charAt(0).toUpperCase());
        return `<button class="chat-item${chat.id === activeId ? ' is-active' : ''}" type="button" data-chat-id="${chat.id}">
          <span class="chat-item__avatar">${initial}</span>
          <span class="chat-item__body">
            <span class="chat-item__name">${esc(chat.name)}</span>
            <span class="chat-item__item">${esc(chat.item.name)}</span>
            <span class="chat-item__preview">${esc(chat.last_message || 'Сообщений пока нет')}</span>
          </span>
          <span class="chat-item__meta">
            <span class="chat-item__time">${esc(formatChatTime(chat.last_message_at || chat.updated_at))}</span>
          </span>
        </button>`;
      }).join('');
    }

    function scrollToBottom() {
      window.requestAnimationFrame(() => {
        const body = $('[data-chat-body]', windowEl);
        if (body) body.scrollTop = body.scrollHeight;
      });
    }

    function messageHtml(message) {
      return `<div class="msg ${message.from_me ? 'msg--out' : 'msg--in'}">
          <div class="msg__bubble">${esc(message.text)}</div>
          <div class="msg__time">${esc(formatTime(message.created_at))}</div>
        </div>`;
    }

    function appendMessages(messages) {
      const body = $('[data-chat-body]', windowEl);
      if (!body) return;
      const empty = body.querySelector('.chat-body__empty');
      if (empty) empty.remove();
      body.insertAdjacentHTML('beforeend', messages.map(messageHtml).join(''));
      scrollToBottom();
    }

    function renderWindow() {
      if (!activeDetail) {
        syncVisibleChat();
        const emptyText = chats.length
          ? 'Выберите чат слева, чтобы открыть переписку.'
          : (isFinder
            ? 'У вас пока нет чатов. Откройте страницу найденной вещи по QR-коду и напишите владельцу.'
            : isAll
              ? 'Здесь появятся ваши чаты — и как владельца вещи, и как нашедшего.'
              : 'Здесь появятся сообщения, когда кто-то найдёт вашу вещь и напишет вам.');
        setWindowMessage(emptyText);
        return;
      }
      const chat = activeDetail;
      const item = chat.item || {};
      const isOwner = chat.role === 'owner';
      const isClosed = chat.status === 'returned';

      let header;
      if (!isOwner) {
        const thumb = item.photo
          ? `<span class="chat-finder-item"><img src="${esc(item.photo)}" alt=""></span>`
          : '<span class="chat-finder-item"><img src="assets/img/item-illustration.png" alt=""></span>';
        header = `<header class="chat-head">
          <button class="chat-back" type="button" data-chat-back aria-label="К списку чатов">${ICONS.back}</button>
          ${thumb}
          <div class="chat-head__body">
            <div class="chat-head__name">${esc(item.name || 'Вещь')}</div>
            <div class="chat-head__item">Чат с владельцем</div>
          </div>
          <div class="chat-head__actions">
            ${isClosed ? '<span class="badge">Возвращена</span>' : ''}
            <span class="badge badge--no-dot">${ICONS.shield} Номер владельца скрыт</span>
          </div>
        </header>`;
      } else {
        const initial = esc((chat.finder_name || chat.name || 'Н').trim().charAt(0).toUpperCase());
        header = `<header class="chat-head">
          <button class="chat-back" type="button" data-chat-back aria-label="К списку чатов">${ICONS.back}</button>
          <span class="chat-head__avatar">${initial}</span>
          <div class="chat-head__body">
            <div class="chat-head__name">${esc(chat.finder_name || chat.name)}</div>
            <div class="chat-head__item">${esc(item.name || 'Вещь')}</div>
          </div>
          <div class="chat-head__actions">
            <span class="badge ${STATUS_BADGE[chat.status] || ''}">${esc(chat.status_label || STATUS_LABEL[chat.status] || '')}</span>
            ${!isClosed ? `<button class="btn btn--light" type="button" data-return-item>${ICONS.check} Вещь возвращена</button>` : ''}
          </div>
        </header>`;
      }

      const messagesHtml = (chat.messages || []).map(messageHtml).join('');
      const footer = isClosed
        ? `<div class="chat-closed">${ICONS.check}<span>Вещь возвращена — чат закрыт. История переписки сохранена.</span></div>`
        : `<form class="chat-composer" data-chat-form>
          <input class="chat-composer__field" type="text" placeholder="Напишите сообщение" autocomplete="off" maxlength="2000" aria-label="Написать сообщение" data-chat-input>
          <button class="chat-composer__send" type="submit" aria-label="Отправить сообщение">${ICONS.send}</button>
        </form>`;

      windowEl.innerHTML = `${header}
        ${isOwner ? '<div class="chat-info">Контакты скрыты, общение через сервис</div>' : ''}
        <div class="chat-body" data-chat-body>${messagesHtml || '<div class="chat-body__empty">Сообщений пока нет — напишите первым.</div>'}</div>
        ${footer}`;
      scrollToBottom();
      lastMessageId = (chat.messages || []).reduce((max, m) => Math.max(max, m.id || 0), 0);
      syncVisibleChat();
    }

    async function loadList() {
      const result = await apiRequest(`/api/chats/?role=${roleQuery}`);
      if (!result.available) {
        chats = [];
        setWindowMessage('Сервер недоступен. Запустите Django-сервер.');
        return false;
      }
      chats = (result.ok && result.data && result.data.chats) || [];
      return true;
    }

    async function loadDetail(id) {
      if (!id) { activeDetail = null; renderWindow(); return; }
      const result = await apiRequest(`/api/chats/${encodeURIComponent(id)}/`);
      if (result.available && result.ok && result.data && result.data.chat) {
        activeDetail = result.data.chat;
      } else {
        activeDetail = null;
      }
      renderWindow();
    }

    /* Живое обновление открытого чата: опрашиваем только сообщения после последнего id */
    async function pollActive() {
      if (detailBusy || document.hidden || !activeId || !activeDetail) return;
      if (activeDetail.id !== activeId || activeDetail.status === 'returned') return;
      detailBusy = true;
      try {
        const result = await apiRequest(`/api/chats/${encodeURIComponent(activeId)}/messages/?after=${lastMessageId}`);
        if (!result.available || !result.ok || !result.data || !result.data.ok) return;
        if (!activeDetail || activeDetail.id !== activeId) return;

        const fresh = result.data.messages || [];
        const statusChanged = result.data.status && result.data.status !== activeDetail.status;

        if (fresh.length) {
          activeDetail.messages = (activeDetail.messages || []).concat(fresh);
          lastMessageId = Math.max(lastMessageId, ...fresh.map((m) => m.id));
          const listChat = chats.find((c) => c.id === activeId);
          if (listChat) {
            const last = fresh[fresh.length - 1];
            listChat.last_message = last.text;
            listChat.last_message_at = last.created_at;
          }
          appendMessages(fresh);
        }

        if (statusChanged) {
          const inputBefore = $('[data-chat-input]', windowEl);
          const draft = inputBefore ? inputBefore.value : '';
          const hadFocus = inputBefore && document.activeElement === inputBefore;
          activeDetail.status = result.data.status;
          activeDetail.status_label = result.data.status_label;
          activeDetail.is_closed = !!result.data.is_closed;
          const listChat = chats.find((c) => c.id === activeId);
          if (listChat) {
            listChat.status = result.data.status;
            listChat.status_label = result.data.status_label;
          }
          setActiveTab(result.data.status);
          await loadList();
          renderList();
          renderWindow();
          const inputAfter = $('[data-chat-input]', windowEl);
          if (inputAfter && draft) {
            inputAfter.value = draft;
            if (hadFocus) inputAfter.focus();
          }
          return;
        }

        if (fresh.length) renderList();
      } finally {
        detailBusy = false;
      }
    }

    /* Живое обновление списка чатов: новые обращения появляются без перезагрузки */
    async function pollList() {
      if (listBusy || document.hidden) return;
      listBusy = true;
      try {
        const result = await apiRequest(`/api/chats/?role=${roleQuery}`);
        if (!result.available || !result.ok || !result.data) return;
        const freshChats = result.data.chats || [];
        const activeStill = !!activeId && freshChats.some((c) => c.id === activeId);
        const signature = (list) => JSON.stringify(list.map((c) => [c.id, c.status, c.last_message, c.last_message_at, c.item && c.item.name]));
        const changed = signature(freshChats) !== signature(chats);
        chats = freshChats;
        if (!activeStill) {
          ensureActive();
          renderList();
          await loadDetail(activeId);
          return;
        }
        if (changed) renderList();
      } finally {
        listBusy = false;
      }
    }

    /* Подтверждение возврата вещи: защита от случайного нажатия */
    let returnConfirmEl = null;
    let returnConfirmResolve = null;
    let returnConfirmPreviousFocus = null;

    function setupReturnConfirm() {
      if (returnConfirmEl) return returnConfirmEl;
      const overlay = document.createElement('div');
      overlay.className = 'confirm-overlay';
      overlay.hidden = true;
      overlay.innerHTML = `
        <div class="confirm" role="dialog" aria-modal="true" aria-labelledby="return-confirm-title" aria-describedby="return-confirm-text">
          <h2 class="confirm__title" id="return-confirm-title">Отметить вещь возвращённой?</h2>
          <p class="confirm__text" id="return-confirm-text">Чат с нашедшим закроется для новых сообщений. История переписки сохранится у вас и у нашедшего.</p>
          <div class="confirm__actions">
            <button class="btn btn--light" type="button" data-return-cancel>Отмена</button>
            <button class="btn btn--dark" type="button" data-return-confirm>Да, вещь возвращена</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      returnConfirmEl = overlay;
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay || event.target.closest('[data-return-cancel]')) {
          closeReturnConfirm(false);
        } else if (event.target.closest('[data-return-confirm]')) {
          closeReturnConfirm(true);
        }
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && returnConfirmEl && !returnConfirmEl.hidden) closeReturnConfirm(false);
      });
      return overlay;
    }

    function closeReturnConfirm(confirmed) {
      if (!returnConfirmEl || returnConfirmEl.hidden) return;
      returnConfirmEl.hidden = true;
      document.body.classList.remove('confirm-open');
      const resolve = returnConfirmResolve;
      returnConfirmResolve = null;
      if (resolve) resolve(confirmed);
      if (returnConfirmPreviousFocus && document.contains(returnConfirmPreviousFocus)) {
        returnConfirmPreviousFocus.focus({ preventScroll: true });
      }
      returnConfirmPreviousFocus = null;
    }

    function askReturnConfirm() {
      return new Promise((resolve) => {
        const overlay = setupReturnConfirm();
        returnConfirmResolve = resolve;
        returnConfirmPreviousFocus = document.activeElement;
        overlay.hidden = false;
        document.body.classList.add('confirm-open');
        const cancelBtn = overlay.querySelector('[data-return-cancel]');
        if (cancelBtn) cancelBtn.focus({ preventScroll: true });
      });
    }

    listEl.addEventListener('click', async (event) => {
      const item = event.target.closest('[data-chat-id]');
      if (!item) return;
      activeId = Number(item.dataset.chatId);
      setChatOpen(true);
      renderList();
      await loadDetail(activeId);
      if (mobileChatQuery && mobileChatQuery.matches) scrollToChats();
    });

    tabsEl.addEventListener('click', async (event) => {
      const tab = event.target.closest('[data-tab]');
      if (!tab) return;
      setActiveTab(tab.dataset.tab);
      ensureActive();
      syncVisibleChat();
      renderList();
      await loadDetail(activeId);
    });

    windowEl.addEventListener('click', async (event) => {
      if (event.target.closest('[data-chat-back]')) {
        event.preventDefault();
        setChatOpen(false);
        renderList();
        if (mobileChatQuery && mobileChatQuery.matches) scrollToChats();
        return;
      }
      const returnBtn = event.target.closest('[data-return-item]');
      if (!returnBtn || !activeId) return;
      event.preventDefault();

      const targetId = activeId;
      const confirmed = await askReturnConfirm();
      if (!confirmed) return;
      if (activeDetail && activeDetail.id === targetId && activeDetail.status === 'returned') return;

      returnBtn.disabled = true;
      const result = await apiRequest(`/api/chats/${encodeURIComponent(targetId)}/return/`, { method: 'POST', body: {} });
      if (!result.available || !result.ok || !result.data || !result.data.ok) {
        returnBtn.disabled = false;
        toast((result.data && result.data.message) || 'Не удалось отметить возврат');
        return;
      }
      const chat = chats.find((c) => c.id === targetId);
      if (chat) chat.status = 'returned';
      if (activeId === targetId) {
        setActiveTab('returned');
        await loadList();
        ensureActive();
        renderList();
        await loadDetail(activeId);
      }
      toast('Вещь отмечена как возвращённая');
    });

    windowEl.addEventListener('submit', async (event) => {
      const form = event.target.closest('[data-chat-form]');
      if (!form || !activeId) return;
      event.preventDefault();
      const input = $('[data-chat-input]', form);
      const text = input ? input.value.trim() : '';
      if (!text) return;
      const sendBtn = form.querySelector('button[type="submit"]');
      if (sendBtn) sendBtn.disabled = true;
      const result = await apiRequest(`/api/chats/${encodeURIComponent(activeId)}/messages/`, {
        method: 'POST',
        body: { text },
      });
      if (!result.available || !result.ok || !result.data || !result.data.ok) {
        if (sendBtn) sendBtn.disabled = false;
        const errorData = result.data || {};
        toast((errorData.errors && errorData.errors.text && errorData.errors.text[0]) || errorData.message || 'Не удалось отправить сообщение');
        if (result.status === 409) await loadDetail(activeId);
        return;
      }
      await loadList();
      // Статус чата меняет сервер: сообщение владельца переводит «Новая» → «В работе»,
      // сообщение нашедшего статус не меняет. Переключаем вкладку по ответу API.
      const newStatus = result.data.status;
      if (newStatus) setActiveTab(newStatus);
      ensureActive();
      renderList();
      await loadDetail(activeId);
      const nextInput = $('[data-chat-input]', windowEl);
      if (nextInput) nextInput.focus();
    });

    await loadList();
    const hasRequestedChat = !!(requestedId && chats.some((chat) => chat.id === requestedId));
    if (hasRequestedChat) {
      const requested = chats.find((chat) => chat.id === requestedId);
      setActiveTab(requested.status);
      activeId = requestedId;
    } else {
      // Если в текущей вкладке пусто, показываем самый свежий чат, чтобы
      // возвращённые и старые переписки не «терялись» при открытии страницы.
      if (!visibleChats().length && chats.length) {
        setActiveTab(chats[0].status);
      }
      ensureActive();
    }
    renderList();
    await loadDetail(activeId);
    // На телефоне чат открывается сразу только по прямой ссылке ?c=…
    // (например, из уведомления); иначе сначала показываем список чатов.
    setChatOpen(hasRequestedChat);

    window.setInterval(pollActive, DETAIL_POLL_MS);
    window.setInterval(pollList, LIST_POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { syncVisibleChat(); pollActive(); pollList(); }
    });
    if (mobileChatQuery && mobileChatQuery.addEventListener) {
      mobileChatQuery.addEventListener('change', syncVisibleChat);
    }
  }

  /* ---------------------------------------------------------------------
     Выдвижная панель входа и регистрации (на любой странице)
     --------------------------------------------------------------------- */
  function isAuthed() {
    return authState.available && authState.authenticated;
  }

  /* Функции, доступность которых управляется из админки (core.SiteSettings) */
  function lockFeaturePage() {
    const main = document.querySelector('.account-main');
    if (!main || main.querySelector('.feature-unavailable')) return;
    const card = main.querySelector('.auth-setup-card, .backup-panel');
    if (card) card.hidden = true;
    const notice = document.createElement('section');
    notice.className = 'feature-unavailable';
    notice.innerHTML = '<h2>Двухфакторная аутентификация временно недоступна</h2>'
      + '<p>Функция отключена администратором сервиса. Приложение-аутентификатор можно будет подключить позже.</p>'
      + '<a class="btn btn--dark" href="profile-settings.html">Вернуться в профиль</a>';
    const head = main.querySelector('.account-head');
    if (head) head.insertAdjacentElement('afterend', notice); else main.prepend(notice);
  }

  function applyFeatureFlags() {
    const features = authState.features || {};

    const twofa = document.querySelector('[data-feature="two_factor"]');
    if (twofa) {
      const enabled = !!features.two_factor;
      twofa.classList.toggle('is-unavailable', !enabled);
      const link = twofa.querySelector('[data-twofa-link]');
      const toggle = twofa.querySelector('[data-twofa-toggle]');
      const badge = twofa.querySelector('[data-feature-badge]');
      if (link) link.hidden = !enabled;
      if (toggle) {
        toggle.disabled = !enabled;
        if (!enabled) toggle.setAttribute('aria-checked', 'false');
      }
      if (badge) badge.hidden = enabled;
    }

    const appearance = document.querySelector('[data-feature="appearance"]');
    if (appearance) {
      const enabled = !!features.appearance;
      appearance.classList.toggle('is-unavailable', !enabled);
      const badge = appearance.querySelector('[data-feature-badge]');
      if (badge) badge.hidden = enabled;
      appearance.querySelectorAll('[data-theme-choice]').forEach((btn) => { btn.disabled = !enabled; });
    }

    if (!features.two_factor && (page === 'authenticator-setup' || page === 'backup-codes')) {
      lockFeaturePage();
    }
  }

  let authDrawerEl = null;
  let authDrawerNext = '';


  function injectAuthDrawer() {
    if (authDrawerEl) return authDrawerEl;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
<div class="auth-drawer" data-auth-drawer aria-hidden="true">
  <div class="auth-drawer__backdrop" data-auth-close></div>
  <aside class="auth-drawer__panel" role="dialog" aria-modal="true" aria-label="Вход и регистрация">
    <button class="auth-drawer__close" type="button" data-auth-close aria-label="Закрыть окно">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
    </button>
    <div class="logo logo--modal auth-drawer__logo">${LOGO_MARK_HTML}<span class="logo__text">нашёл — верни</span></div>
    <p class="auth-drawer__notice" data-auth-notice hidden></p>
    <div class="auth-view" data-auth-view="login">
      <h2 class="auth-drawer__title">Вход</h2>
      <p class="auth-drawer__sub">Добро пожаловать обратно</p>
      <form class="form auth-drawer__form" data-drawer-form="login" novalidate>
        <label class="field"><span class="field__label">Электронная почта</span><input class="field__control" type="email" name="email" placeholder="name@mail.ru" autocomplete="email" required></label>
        <label class="field"><span class="field__label">Пароль</span><input class="field__control" type="password" name="password" placeholder="••••••••" autocomplete="current-password" required></label>
        <div class="form__row--right"><button class="auth-drawer__forgot" type="button" data-auth-forgot>Забыли пароль?</button></div>
        <button class="btn btn--dark btn--block" type="submit">Войти</button>
      </form>
      <p class="auth-drawer__switch">Нет аккаунта? <button type="button" data-auth-switch="register">Создать аккаунт</button></p>
    </div>
    <div class="auth-view" data-auth-view="register" hidden>
      <h2 class="auth-drawer__title">Регистрация</h2>
      <form class="form auth-drawer__form" data-drawer-form="register" novalidate>
        <label class="field"><span class="field__label">Имя</span><input class="field__control" type="text" name="name" placeholder="Ваше имя" autocomplete="name" required maxlength="40"></label>
        <label class="field"><span class="field__label">Электронная почта</span><input class="field__control" type="email" name="email" placeholder="name@mail.ru" autocomplete="email" required></label>
        <label class="field"><span class="field__label">Пароль</span><input class="field__control" type="password" name="password" placeholder="Минимум 8 символов" autocomplete="new-password" minlength="8" required></label>
        <label class="field"><span class="field__label">Повтор пароля</span><input class="field__control" type="password" name="repeat" placeholder="Повторите пароль" autocomplete="new-password" minlength="8" data-match="password" required></label>
        <label class="check"><input type="checkbox" name="terms" required><span class="check__box">${ICONS.check}</span><span>Согласен с условиями использования</span></label>
        <label class="check"><input type="checkbox" name="privacy" required><span class="check__box">${ICONS.check}</span><span>Согласие на обработку персональных данных</span></label>
        <p class="auth-drawer__legal">Нажимая «Зарегистрироваться», вы принимаете <a href="offer.html" target="_blank" rel="noopener">условия оферты</a> и <a href="privacy.html" target="_blank" rel="noopener">политику конфиденциальности</a>.</p>
        <button class="btn btn--dark btn--block" type="submit">Зарегистрироваться</button>
      </form>
      <p class="auth-drawer__switch">Уже есть аккаунт? <button type="button" data-auth-switch="login">Войти</button></p>
    </div>
    <div class="auth-view" data-auth-view="forgot" hidden>
      <h2 class="auth-drawer__title">Восстановление пароля</h2>
      <p class="auth-drawer__sub">Сброс пароля по почте пока не подключён. Напишите администратору сервиса, и он поможет восстановить доступ.</p>
      <button class="btn btn--dark btn--block auth-drawer__back-btn" type="button" data-auth-switch="login">Вернуться ко входу</button>
    </div>
  </aside>
</div>`;
    authDrawerEl = wrapper.firstElementChild;
    document.body.appendChild(authDrawerEl);

    authDrawerEl.addEventListener('click', (event) => {
      if (event.target.closest('[data-auth-close]')) { closeAuthDrawer(); return; }
      const switcher = event.target.closest('[data-auth-switch]');
      if (switcher) { showAuthView(switcher.dataset.authSwitch); return; }
      if (event.target.closest('[data-auth-forgot]')) { showAuthView('forgot'); }
    });
    authDrawerEl.addEventListener('submit', async (event) => {
      const form = event.target.closest('[data-drawer-form]');
      if (!form) return;
      event.preventDefault();
      await submitDrawerAuth(form.dataset.drawerForm, form);
    });
    authDrawerEl.addEventListener('input', (event) => markInvalid(event.target, false));
    authDrawerEl.addEventListener('change', (event) => markInvalid(event.target, false));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && authDrawerEl && authDrawerEl.classList.contains('is-open')) closeAuthDrawer();
    });
    return authDrawerEl;
  }

  function showAuthView(view) {
    if (!authDrawerEl) return;
    const target = ['login', 'register', 'forgot'].includes(view) ? view : 'login';
    authDrawerEl.querySelectorAll('[data-auth-view]').forEach((el) => {
      el.hidden = el.dataset.authView !== target;
    });
    window.requestAnimationFrame(() => {
      const input = authDrawerEl.querySelector(`[data-auth-view="${target}"] input`);
      if (input) input.focus({ preventScroll: true });
    });
  }

  function openAuthDrawer(view = 'login', { next = '', reason = '' } = {}) {
    injectAuthDrawer();
    authDrawerNext = next || '';
    const notice = authDrawerEl.querySelector('[data-auth-notice]');
    if (notice) {
      notice.hidden = reason !== 'required';
      notice.textContent = 'Войдите или зарегистрируйтесь, чтобы продолжить.';
    }
    authDrawerEl.classList.add('is-open');
    authDrawerEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('auth-drawer-open');
    showAuthView(view);
  }

  function closeAuthDrawer() {
    if (!authDrawerEl) return;
    authDrawerEl.classList.remove('is-open');
    authDrawerEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('auth-drawer-open');
  }

  function handleAuthSuccess(user, kind, features) {
    const prev = getUser();
    setUser({
      name: user.name || prev.name,
      email: user.email || prev.email,
      phone: user.phone || prev.phone,
      photo: typeof user.photo === 'string' ? user.photo : prev.photo,
    });
    authState = {
      available: true,
      authenticated: true,
      user: user || null,
      features: features || authState.features || { two_factor: false, appearance: false },
    };
    applyUser();
    applyPublicHeaderAuth();
    document.body.classList.add('is-authenticated');
    document.body.classList.remove('is-guest');
    const next = authDrawerNext;
    authDrawerNext = '';
    closeAuthDrawer();
    toast(kind === 'register' ? 'Аккаунт создан' : 'Вы вошли в аккаунт');
    window.__nvAuthHandled = false;
    document.dispatchEvent(new CustomEvent('nv:auth-success', { detail: { user: user || null } }));
    window.setTimeout(() => {
      if (window.__nvAuthHandled) return;
      if (next) { go(next); return; }
      if (document.body.hasAttribute('data-auth-required')) window.location.reload();
      // После входа/регистрации с публичной страницы ведём в личный кабинет
      go('dashboard.html');
    }, 60);
  }

  async function submitDrawerAuth(kind, form) {
    if (!validateForm(form)) return;
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim();
    const password = String(data.get('password') || '');
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return;

    let payload;
    if (kind === 'login') {
      payload = { email, password };
    } else {
      if (password !== String(data.get('repeat') || '')) {
        markInvalid(form.querySelector('[name="repeat"]'), true);
        toast('Пароли не совпадают');
        return;
      }
      payload = {
        name: String(data.get('name') || '').trim(),
        email,
        password,
        password_repeat: String(data.get('repeat') || ''),
        terms: !!(form.querySelector('[name="terms"]') && form.querySelector('[name="terms"]').checked),
        privacy: !!(form.querySelector('[name="privacy"]') && form.querySelector('[name="privacy"]').checked),
      };
    }

    if (submitBtn) {
      submitBtn.dataset.originalLabel = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = kind === 'login' ? 'Входим…' : 'Регистрируемся…';
    }
    const restore = () => {
      if (submitBtn) {
        submitBtn.disabled = false;
        if (submitBtn.dataset.originalLabel) submitBtn.textContent = submitBtn.dataset.originalLabel;
      }
    };

    const result = await apiRequest(kind === 'login' ? '/api/auth/login/' : '/api/auth/register/', {
      method: 'POST',
      body: payload,
    });
    if (!result.available) {
      restore();
      toast('Сервер недоступен. Запустите Django-сервер.');
      return;
    }
    if (result.ok && result.data && result.data.ok) {
      restore();
      handleAuthSuccess(result.data.user || {}, kind, result.data.features);
      return;
    }

    const errorData = result.data || {};
    let firstFieldMessage = '';
    if (errorData.errors && typeof errorData.errors === 'object') {
      Object.keys(errorData.errors).forEach((field) => {
        const mapped = field === 'password_repeat' ? 'repeat' : field;
        const control = form.querySelector(`[name="${mapped}"]`);
        const fieldErrors = errorData.errors[field];
        if (!firstFieldMessage && fieldErrors) {
          firstFieldMessage = Array.isArray(fieldErrors) ? String(fieldErrors[0]) : String(fieldErrors);
        }
        if (!control) return;
        if (control.type === 'checkbox') {
          const wrap = control.closest('.check');
          if (wrap) wrap.classList.add('is-invalid');
        } else {
          markInvalid(control, true);
        }
      });
    } else if (kind === 'login') {
      const emailEl = form.querySelector('[name="email"]');
      const passEl = form.querySelector('[name="password"]');
      if (emailEl) markInvalid(emailEl, true);
      if (passEl) markInvalid(passEl, true);
    }
    toast(firstFieldMessage || errorData.message || 'Не удалось выполнить запрос.');
    restore();
  }

  /* Шапка публичных страниц: для вошедшего — имя и переход в кабинет
     вместо «Войти» / «Начать бесплатно» */
  function applyPublicHeaderAuth() {
    const actions = document.querySelector('.site-header__actions');
    if (!actions) return;
    const login = actions.querySelector('[data-public-login]');
    const register = actions.querySelector('[data-public-register]');
    const authed = authState.available && authState.authenticated;
    let account = actions.querySelector('[data-public-account]');

    if (authed) {
      const name = (authState.user && authState.user.name) || getUser().name || 'Личный кабинет';
      if (!account) {
        account = document.createElement('a');
        account.href = 'dashboard.html';
        account.className = 'btn btn--dark site-header__account';
        account.setAttribute('data-public-account', '');
        account.innerHTML = '<span class="site-header__account-name" data-public-account-name></span><span class="avatar" data-public-account-initial aria-hidden="true"></span>';
        actions.appendChild(account);
      }
      const nameEl = account.querySelector('[data-public-account-name]');
      const initEl = account.querySelector('[data-public-account-initial]');
      if (nameEl) nameEl.textContent = name;
      if (initEl) initEl.textContent = (name.trim().charAt(0) || 'К').toUpperCase();
      account.hidden = false;
      if (login) login.hidden = true;
      if (register) register.hidden = true;
    } else {
      if (account) account.hidden = true;
      if (login) login.hidden = false;
      if (register) register.hidden = false;
    }

    const cta = document.querySelector('[data-public-cta]');
    if (cta) {
      if (authed) {
        if (!cta.dataset.originalHref) {
          cta.dataset.originalHref = cta.getAttribute('href') || '';
          cta.dataset.originalHtml = cta.innerHTML;
        }
        cta.setAttribute('href', 'dashboard.html');
        cta.textContent = 'Перейти в личный кабинет';
      } else if (cta.dataset.originalHref) {
        cta.setAttribute('href', cta.dataset.originalHref);
        if (cta.dataset.originalHtml) cta.innerHTML = cta.dataset.originalHtml;
      }
    }
  }

  /* ---------------------------------------------------------------------
     Запуск
     --------------------------------------------------------------------- */
  async function boot() {
    applyTheme(store.get('theme', 'system') || 'system');
    injectAuthDrawer();
    const state = await initAuthState();
    applyUser();
    applyPublicHeaderAuth();

    // Старые отдельные страницы входа/регистрации при работе с Django
    // превращаются в лендинг с открытой выдвижной панелью.
    if (state.available && (page === 'login' || page === 'register')) {
      const next = new URLSearchParams(window.location.search).get('next') || '';
      window.location.replace('index.html?auth=' + page + (next ? '&next=' + encodeURIComponent(next) : ''));
      return;
    }

    initHistoryBack();
    setupForms();
    initDashboard();
    initItems();
    initAddItem();
    initQr();
    initItemView();
    initEditItem();
    initOrder();
    initPublicItem();
    initChats();
    initCheckout();
    initPayment();
    initOrderSuccess();
    initProfileSettings();
    initAuthenticator();
    initBackupCodes();
    applyFeatureFlags();

    const authRequired = document.body.hasAttribute('data-auth-required');
    if (state.available && !state.authenticated && authRequired) {
      openAuthDrawer('login', { reason: 'required' });
      return;
    }

    if (state.available && !state.authenticated) {
      const urlParams = new URLSearchParams(window.location.search);
      const authParam = urlParams.get('auth');
      if (authParam === 'login' || authParam === 'register') {
        const next = urlParams.get('next') || '';
        openAuthDrawer(authParam, { next });
        urlParams.delete('auth');
        urlParams.delete('next');
        const qs = urlParams.toString();
        window.history.replaceState({}, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
      }
    }
  }

  boot();
})();

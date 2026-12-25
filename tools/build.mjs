/* Сборка статических HTML-страниц прототипа «нашёл — верни».
   Запуск: node tools/build.mjs (файлы перезаписываются в корне проекта). */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Метка версии для CSS/JS: при изменении файлов ссылки получают новый ?v=,
// чтобы браузер не держал старые стили и скрипты после обновления.
const assetVersion = Math.floor(Math.max(
  statSync(join(root, 'assets/css/style.css')).mtimeMs,
  statSync(join(root, 'assets/js/app.js')).mtimeMs,
)).toString(36);

/* ---------- иконки и общие куски ---------- */
const I = {
  arrow: '<svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15"/><path d="m13 6 6 6-6 6"/></svg>',
  arrowLeft: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H5"/><path d="m11 6-6 6 6 6"/></svg>',
  arrowRightLg: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15"/><path d="m13 6 6 6-6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.3 4.3L19 7"/></svg>',
  checkCircle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16 9.5"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7.5 8 5.5 8-5.5"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5.5 5.8v5.4c0 4.1 2.7 7.2 6.5 8.8 3.8-1.6 6.5-4.7 6.5-8.8V5.8L12 3Z"/></svg>',
  backpack: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 9V7a5 5 0 0 1 10 0v2"/><rect x="5" y="9" width="14" height="12" rx="3.5"/><path d="M9 14h6"/><path d="M9 21v-4h6v4"/></svg>',
  keys: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5"/><path d="m15.5 7.5 2.5 2.5"/><path d="m18 5 2.5 2.5"/></svg>',
  headphones: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4.5" height="7" rx="2"/><rect x="16.5" y="14" width="4.5" height="7" rx="2"/></svg>',
  doc: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h5M10 16h5"/></svg>',
  jacket: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 5 6.5 3.5 12l3.5 1.5V21h10v-7.5L20.5 12 19 6.5 15 4"/><path d="M9 4c.3 1.6 1.3 2.5 3 2.5S14.7 5.6 15 4"/><path d="M12 7v14"/></svg>',
};

/* Иконки для новых экранов (оформление заказа, оплата, профиль, безопасность) */
const IN = {
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.5"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/><path d="M12 14v2.5"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3"/></svg>',
  palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2.2-.9 2.2-1.9 0-.6-.2-1.1-.5-1.5-.3-.4-.4-.8-.4-1.2 0-1 .8-1.7 1.9-1.7H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z"/><circle cx="7.8" cy="11" r="1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1" fill="currentColor"/><circle cx="15" cy="7.5" r="1" fill="currentColor"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14"/><path d="M9 7V5h6v2"/><path d="M7 7l1 12h8l1-12"/><path d="M10 11v5M14 11v5"/></svg>',
  userSquare: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="10" r="2.4"/><path d="M7.5 17c.7-2 2.4-3 4.5-3s3.8 1 4.5 3"/></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 3 20h18L12 4Z"/><path d="M12 10v4"/><circle cx="12" cy="17" r=".7" fill="currentColor"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/></svg>',
  copy: '<svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  download: '<svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m8 11 4 4 4-4"/><path d="M5 20h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10Z"/><circle cx="12" cy="11" r="2.2"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/></svg>',
  card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18"/><path d="M7 15h4"/></svg>',
  sbp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3v4l5 7-5 7v2"/><path d="M19 3v18"/><path d="M5 11h12"/></svg>',
};

const fmtPriceBuild = (value) => value.toLocaleString('ru-RU').replace(/\u00A0/g, ' ').replace(/\s/g, ' ') + ' ₽';

const PRODUCTS_BUILD = [
  { id: 'metal', name: 'Металлическая', short: 'Металлическая бирка', desc: 'Нержавеющая сталь, гравировка QR', price: 1490 },
  { id: 'plastic', name: 'Пластиковая', short: 'Пластиковая бирка', desc: 'Лёгкая и прочная, для ключей и сумок', price: 990 },
  { id: 'textile', name: 'Текстильная', short: 'Текстильная бирка', desc: 'Пришивается к одежде и рюкзакам', price: 790 },
  { id: 'sticker', name: 'Наклейка', short: 'Наклейка', desc: 'Клеится на ноутбук, телефон и документы', price: 390 },
  { id: 'bt', name: 'Hit / Bluetooth-трекер', short: 'Hit / Bluetooth-трекер', desc: 'Поиск вещи рядом по Bluetooth', price: 2490 },
  { id: 'gps', name: 'GPS-трекер', short: 'GPS-трекер', desc: 'Отслеживание местоположения на карте', price: 3490 },
];

const logoSvg = '<svg class="logo__mark" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M6.5 15V10.8c0-2.1 1.7-3.8 3.8-3.8h6.7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M25.5 17v4.2c0 2.1-1.7 3.8-3.8 3.8h-6.7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M16 9.6l2 4.4 4.4 2-4.4 2-2 4.4-2-4.4-4.4-2 4.4-2z" fill="currentColor"/></svg>';
const logo = (href = 'index.html', cls = '') =>
  `<a class="logo ${cls}" href="${href}" aria-label="нашёл — верни — на главную">${logoSvg}<span class="logo__text">нашёл — верни</span></a>`;

const head = (title, desc = '') => `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${desc}">
  <link rel="icon" type="image/svg+xml" href="assets/img/favicon.svg">
  <script>document.documentElement.classList.add('js');</script>
  <script>(function(){try{var raw=localStorage.getItem('nv:theme');var t='system';if(raw){try{t=JSON.parse(raw);}catch(e){t=raw;}}if(t==='dark'||(t==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.dataset.theme='dark';}}catch(e){}})();</script>
  <link rel="stylesheet" href="assets/css/style.css?v=${assetVersion}">
</head>`;

const page = ({ title, bodyClass = '', page = '', content, desc = '', auth = false }) => `${head(title, desc)}
<body class="page ${bodyClass}" data-page="${page}"${auth ? ' data-auth-required="1"' : ''}>
${content}
<div class="toast" data-toast-box role="status" aria-live="polite"></div>
<script src="assets/js/app.js?v=${assetVersion}"></script>
</body>
</html>
`;

/* ---------- шапка кабинета ---------- */
function appHeader(active) {
  const nav = [
    ['dashboard.html', 'Обзор', 'dashboard'],
    ['items.html', 'Мои вещи', 'items'],
    ['chats.html', 'Чаты', 'chats'],
  ].map(([href, label, key]) =>
    `<a href="${href}"${key === active ? ' class="is-active" aria-current="page"' : ''}>${label}</a>`).join('');
  return `<header class="app-header">
    <div class="container-app app-header__inner">
      ${logo('dashboard.html')}
      <nav class="app-nav" aria-label="Навигация кабинета">${nav}</nav>
      <a class="app-user" href="profile-settings.html" aria-label="Настройки профиля">
        <span class="app-user__name" data-user-name>Гость</span>
        <span class="avatar" data-user-initial aria-hidden="true">Г</span>
      </a>
    </div>
  </header>`;
}

/* Шапка нового образца (68px, контейнер 1240) для настроек профиля и безопасности */
function appHeaderWide(active = 'dashboard') {
  const nav = [
    ['dashboard.html', 'Обзор', 'dashboard'],
    ['items.html', 'Мои вещи', 'items'],
    ['chats.html', 'Чаты', 'chats'],
  ].map(([href, label, key]) =>
    `<a href="${href}"${key === active ? ' class="is-active" aria-current="page"' : ''}>${label}</a>`).join('');
  return `<header class="app-header app-header--wide">
    <div class="container-wide app-header__inner">
      ${logo('dashboard.html')}
      <nav class="app-nav" aria-label="Навигация кабинета">${nav}</nav>
      <a class="app-user" href="profile-settings.html" aria-label="Настройки профиля">
        <span class="app-user__name" data-user-name>Гость</span>
        <span class="avatar" data-user-initial aria-hidden="true">Г</span>
      </a>
    </div>
  </header>`;
}

/* ---------- публичная шапка и футер для юридических страниц ---------- */
function publicHeader() {
  return `<header class="site-header">
    <div class="container-landing site-header__inner">
      ${logo('index.html')}
      <div class="site-header__actions">
        <a class="link-login" href="login.html" data-public-login>Войти</a>
        <a class="btn btn--dark" href="register.html" data-public-register>Начать бесплатно</a>
      </div>
    </div>
  </header>`;
}

function legalFooter() {
  return `<footer class="site-footer">
  <div class="container-landing site-footer__inner">
    ${logo('index.html')}
    <div class="site-footer__links">
      <a href="offer.html">Публичная оферта</a>
      <a href="privacy.html">Политика конфиденциальности</a>
    </div>
    <span>© 2026 · нашёл — верни</span>
  </div>
</footer>`;
}

/* ---------- блок «Ваш заказ» для оформления, оплаты и успеха ---------- */
function orderSummary({ buttonHtml, note = 'Заказ можно проверить перед оплатой', totalLabel = 'Итого' }) {
  return `
<aside class="order-summary" data-reveal>
  <h2 class="order-summary__title">Ваш заказ</h2>
  <div class="order-summary__product">
    <div class="order-summary__visual" data-summary-visual><span class="tag-visual tag-visual--metal"><img src="assets/img/qr-sample.png" alt=""></span></div>
    <div>
      <div class="order-summary__name" data-summary-product>Металлическая бирка</div>
      <div class="order-summary__sub">Для вещи «<span data-summary-item>—</span>»</div>
      <div class="order-summary__sub">Количество: 1 шт.</div>
    </div>
  </div>
  <div class="order-summary__divider"></div>
  <div class="order-summary__row"><span>Товар</span><span data-summary-product-price>1 490 ₽</span></div>
  <div class="order-summary__row"><span data-summary-delivery-label>Курьерская доставка</span><span data-summary-delivery-price>199 ₽</span></div>
  <div class="order-summary__divider"></div>
  <div class="order-summary__total"><span>${totalLabel}</span><b data-summary-total>1 689 ₽</b></div>
  ${buttonHtml}
  <p class="order-summary__note">${note}</p>
</aside>`;
}

/* ==========================================================================
   ЛЕНДИНГ
   ========================================================================== */
const landingContent = `
<header class="site-header">
  <div class="container-landing site-header__inner">
    ${logo('index.html')}
    <nav class="site-nav" aria-label="Основная навигация">
      <a href="#how">Как это работает</a>
      <a href="#features">Возможности</a>
      <a href="#faq">Частые вопросы</a>
    </nav>
    <div class="site-header__actions">
      <a class="link-login" href="login.html" data-public-login>Войти</a>
      <a class="btn btn--dark" href="register.html" data-public-register>Начать бесплатно</a>
    </div>
  </div>
</header>

<main>
  <section class="hero">
    <div class="hero__content">
      <span class="eyebrow" data-reveal>Сервис возврата вещей</span>
      <h1 class="hero__title" data-reveal style="--reveal-delay:.06s">Потерялось?<br>Вернётся.</h1>
      <p class="hero__lead" data-reveal style="--reveal-delay:.12s">Создай QR-метку для своей вещи — и если её найдут, человек сможет связаться с тобой через безопасную страницу. Без приложения и без раскрытия личного номера.</p>
      <div class="hero__facts" data-reveal style="--reveal-delay:.18s">
        <div class="hero__fact"><div class="hero__fact-title">Бесплатно</div><div class="hero__fact-text">Базовые QR-метки</div></div>
        <div class="hero__fact"><div class="hero__fact-title">Приватно</div><div class="hero__fact-text">Телефон не виден</div></div>
        <div class="hero__fact"><div class="hero__fact-title">Просто</div><div class="hero__fact-text">Работает через камеру</div></div>
      </div>
    </div>
    <div class="hero__media" data-reveal>
      <img src="assets/img/hero.jpg" alt="Чёрный рюкзак с металлической QR-биркой на молнии" width="1536" height="1024">
    </div>
  </section>

  <section class="idea" id="about">
    <div class="container-landing idea__grid">
      <div class="idea__content">
        <span class="section-label" data-reveal>01 / Идея сервиса</span>
        <h2 class="section-title idea__title" data-reveal style="--reveal-delay:.05s">У каждой вещи<br>должен быть путь домой.</h2>
        <p class="idea__text" data-reveal style="--reveal-delay:.1s">«Нашёл — верни» помогает вернуть потерянную вещь без поиска владельца в соцсетях и публикации личного номера телефона.</p>
        <a class="btn btn--outline idea__btn" href="#features" data-reveal style="--reveal-delay:.15s">Узнать о проекте ${I.arrow}</a>
      </div>
      <div class="idea__media" data-reveal>
        <img src="assets/img/tags.jpg" alt="Металлические и пластиковые QR-бирки на камне" width="1448" height="1086" loading="lazy">
      </div>
    </div>
  </section>

  <section class="features" id="features">
    <div class="container-landing">
      <span class="section-label" data-reveal>02 / Решения</span>
      <h2 class="section-title" data-reveal style="--reveal-delay:.05s">Защита начинается с простой метки.</h2>
      <p class="features__lead" data-reveal style="--reveal-delay:.1s">Выбери формат под свои вещи и привычки.</p>
      <div class="features__grid">
        <div class="features__photo" data-reveal>
          <img src="assets/img/tags.jpg" alt="QR-бирки: металлическая, пластиковая и текстильная" width="1448" height="1086" loading="lazy">
        </div>
        <article class="card-qr" data-reveal style="--reveal-delay:.08s">
          <span class="card-qr__label">QR-бирки</span>
          <h3 class="card-qr__title">Для вещей,<br>которые всегда<br>с тобой.</h3>
          <p class="card-qr__text">Металл или пластик.<br>Уникальный QR-код<br>для связи с владельцем.</p>
          <a class="card-qr__link" href="order-tag.html">Подробнее о бирках</a>
        </article>
        <div class="features__side" data-reveal style="--reveal-delay:.16s">
          <div class="features__side-photo">
            <img src="assets/img/tracker.jpg" alt="Белый Bluetooth-трекер с логотипом" width="225" height="265" loading="lazy">
          </div>
          <article class="card-tracker">
            <span class="card-tracker__label">Хит-трекеры</span>
            <h3 class="card-tracker__title">Поиск вещи<br>рядом с тобой.</h3>
            <p class="card-tracker__text">Bluetooth · уведомления</p>
          </article>
        </div>
      </div>
      <div class="features__note" data-reveal>
        <b>QR-метки — бесплатно в базовом формате.</b>
        <span>Платные физические бирки и трекеры — дополнительные способы защитить то, что важно.</span>
      </div>
    </div>
  </section>

  <section class="process" id="how">
    <div class="container-landing">
      <div class="process__head">
        <div>
          <span class="section-label" data-reveal>03 / Процесс</span>
          <h2 class="section-title" data-reveal style="--reveal-delay:.05s">Всего три шага.</h2>
        </div>
        <p class="process__note" data-reveal style="--reveal-delay:.1s">Никаких сложных настроек и отдельного приложения.</p>
      </div>
      <div class="process__grid">
        <div class="step" data-reveal>
          <span class="step__num">01</span>
          <h3 class="step__title">Добавь вещь</h3>
          <p class="step__text">Назови её, выбери категорию и сохрани в личном кабинете.</p>
          <span class="step__arrow">${I.arrowRightLg}</span>
        </div>
        <div class="step" data-reveal style="--reveal-delay:.08s">
          <span class="step__num">02</span>
          <h3 class="step__title">Получи QR-код</h3>
          <p class="step__text">Сервис создаст уникальный код, который можно скачать и распечатать.</p>
          <span class="step__arrow">${I.arrowRightLg}</span>
        </div>
        <div class="step" data-reveal style="--reveal-delay:.16s">
          <span class="step__num">03</span>
          <h3 class="step__title">Верни вещь домой</h3>
          <p class="step__text">Нашедший сканирует код и оставляет сообщение владельцу.</p>
        </div>
      </div>
    </div>
  </section>

  <section class="privacy" id="privacy">
    <div class="container-landing privacy__grid">
      <div>
        <span class="section-label" data-reveal>04 / Приватность</span>
        <h2 class="privacy__title" data-reveal style="--reveal-delay:.05s">Нашедший связывается с тобой — не получает твой номер.</h2>
        <p class="privacy__text" data-reveal style="--reveal-delay:.1s">После сканирования QR открывается страница вещи. Человек оставляет сообщение, а ты видишь обращение в личном кабинете и сам решаешь, как ответить.</p>
        <p class="privacy__strong" data-reveal style="--reveal-delay:.15s">Твой личный номер остаётся скрытым.</p>
      </div>
      <div class="privacy__card" data-reveal>
        <div class="logo">${logoSvg}<span class="logo__text">нашёл — верни</span></div>
        <span class="privacy__pill">Страница по QR-коду</span>
        <h3>Вещь найдена</h3>
        <p class="privacy__item">Чёрный рюкзак</p>
        <p class="privacy__desc">Если ты нашёл эту вещь, оставь сообщение владельцу. Контактные данные останутся скрытыми.</p>
        <textarea class="privacy__field" rows="2" placeholder="Напиши, где ты нашёл вещь…" aria-label="Сообщение владельцу"></textarea>
        <a class="btn btn--dark" href="item.html">Отправить сообщение</a>
      </div>
    </div>
  </section>

  <section class="cabinet" id="cabinet">
    <div class="container-landing cabinet__grid">
      <div>
        <span class="section-label" data-reveal>05 / Личный кабинет</span>
        <h2 class="section-title cabinet__title" data-reveal style="--reveal-delay:.05s">Всё нужное —<br>в одном месте.</h2>
        <p class="cabinet__text" data-reveal style="--reveal-delay:.1s">Добавляй вещи, смотри активные QR-коды и получай обращения. Без лишних разделов.</p>
        <a class="btn btn--dark cabinet__btn" href="dashboard.html" data-reveal style="--reveal-delay:.15s">Посмотреть кабинет</a>
      </div>
      <div class="cabinet__mock" data-reveal>
        <div class="mock-head">
          <div class="logo">${logoSvg}<span class="logo__text">нашёл — верни</span></div>
          <span class="mock-head__name">Кирилл</span>
          <span class="mock-head__spacer"></span>
        </div>
        <div class="mock-divider"></div>
        <div class="mock-title-row">
          <div>
            <h3>Мои вещи</h3>
            <p>Твои зарегистрированные предметы</p>
          </div>
          <a class="btn btn--dark" href="add-item.html">Добавить вещь</a>
        </div>
        <div class="mock-rows">
          <div class="mock-row">
            <span class="mock-row__icon">${I.backpack}</span>
            <div class="mock-row__body"><div class="mock-row__name">Рюкзак</div><div class="mock-row__sub">QR активен · добавлен сегодня</div></div>
            <span class="badge badge--soft-green">Активен</span>
          </div>
          <div class="mock-row">
            <span class="mock-row__icon">${I.keys}</span>
            <div class="mock-row__body"><div class="mock-row__name">Ключи</div><div class="mock-row__sub">QR активен · 12 декабря</div></div>
            <span class="badge badge--soft-green">Активен</span>
          </div>
          <div class="mock-row">
            <span class="mock-row__icon">${I.headphones}</span>
            <div class="mock-row__body"><div class="mock-row__name">Наушники</div><div class="mock-row__sub">QR активен · 10 декабря</div></div>
            <span class="badge badge--soft-green">Активен</span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="faq" id="faq">
    <div class="container-landing">
      <span class="section-label" data-reveal>Вопросы</span>
      <h2 class="faq__title" data-reveal style="--reveal-delay:.05s">Часто спрашивают</h2>
      <div class="faq__list">
        <div class="faq__row" data-reveal>
          <div class="faq__q">QR-код бесплатный?</div>
          <div class="faq__a">Да, базовую QR-метку можно создать бесплатно.</div>
        </div>
        <div class="faq__row" data-reveal style="--reveal-delay:.05s">
          <div class="faq__q">Нужно ли приложение?</div>
          <div class="faq__a">Нет. Нашедшему достаточно камеры смартфона.</div>
        </div>
        <div class="faq__row" data-reveal style="--reveal-delay:.1s">
          <div class="faq__q">Увидит ли нашедший мой номер?</div>
          <div class="faq__a">Нет, личный номер не показывается на странице вещи.</div>
        </div>
      </div>
    </div>
  </section>
</main>

<div class="cta-wrap">
  <div class="container-landing">
    <section class="cta" id="start">
      <div>
        <h2 data-reveal>Сделай свои вещи<br>возвращаемыми.</h2>
        <p data-reveal style="--reveal-delay:.07s">Создай первую QR-метку бесплатно.</p>
      </div>
      <a class="btn" href="register.html" data-public-cta data-reveal style="--reveal-delay:.12s">Создать аккаунт ${I.arrow}</a>
    </section>
    <footer class="site-footer">
      <div class="site-footer__inner">
        ${logo('index.html')}
        <div class="site-footer__links">
          <a href="offer.html">Публичная оферта</a>
          <a href="privacy.html">Политика конфиденциальности</a>
        </div>
        <span>© 2026 · нашёл — верни</span>
      </div>
    </footer>
  </div>
</div>
`;

writeFileSync(join(root, 'index.html'), page({
  title: 'нашёл — верни — сервис возврата вещей по QR-меткам',
  desc: 'Создай QR-метку для своей вещи — и если её найдут, человек сможет связаться с тобой через безопасную страницу без раскрытия личного номера.',
  bodyClass: 'page--landing',
  page: 'landing',
  content: landingContent,
}));

/* ==========================================================================
   МОДАЛЬНЫЕ ЭКРАНЫ
   ========================================================================== */
const modalClose = (href = 'index.html') =>
  `<a class="modal__close" href="${href}" aria-label="Закрыть окно">${I.close}</a>`;
const mLogo = logo('index.html', 'logo--modal');
const fieldHtml = (label, attrs) =>
  `<label class="field"><span class="field__label">${label}</span><input class="field__control" ${attrs}></label>`;
const checkHtml = (text, name) =>
  `<label class="check"><input type="checkbox" name="${name}" required><span class="check__box">${I.check}</span><span>${text}</span></label>`;

const modalPages = [
  {
    file: 'login.html', page: 'login', bg: 'auth', title: 'Вход',
    modal: `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose()}
      ${mLogo}
      <h1 class="modal__title" id="mt">Вход</h1>
      <p class="modal__subtitle">Добро пожаловать обратно</p>
      <form class="modal__form form" data-form="login" novalidate>
        ${fieldHtml('Электронная почта', 'type="email" name="email" placeholder="name@mail.ru" autocomplete="email" required')}
        ${fieldHtml('Пароль', 'type="password" name="password" placeholder="••••••••" autocomplete="current-password" required')}
        <div class="form__row--right"><a class="modal__link" href="forgot-password.html">Забыли пароль?</a></div>
        <button class="btn btn--dark btn--block" type="submit">Войти</button>
      </form>
      <a class="modal__bottom" href="register.html">Создать аккаунт</a>
    </div>`,
  },
  {
    file: 'register.html', page: 'register', bg: 'auth', title: 'Регистрация',
    modal: `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose()}
      ${mLogo}
      <h1 class="modal__title modal__title--tight" id="mt">Регистрация</h1>
      <form class="modal__form form" data-form="register" novalidate>
        ${fieldHtml('Имя', 'type="text" name="name" placeholder="Ваше имя" autocomplete="name" required maxlength="40"')}
        ${fieldHtml('Электронная почта', 'type="email" name="email" placeholder="name@mail.ru" autocomplete="email" required')}
        ${fieldHtml('Пароль', 'type="password" name="password" placeholder="Минимум 8 символов" autocomplete="new-password" minlength="8" required')}
        ${fieldHtml('Повтор пароля', 'type="password" name="repeat" placeholder="Повторите пароль" autocomplete="new-password" minlength="8" data-match="password" required')}
        ${checkHtml('Согласен с условиями использования', 'terms')}
        ${checkHtml('Согласие на обработку персональных данных', 'privacy')}
        <p class="form-legal">Нажимая «Зарегистрироваться», вы принимаете <a href="offer.html" target="_blank" rel="noopener">условия оферты</a> и <a href="privacy.html" target="_blank" rel="noopener">политику конфиденциальности</a>.</p>
        <button class="btn btn--dark btn--block" type="submit">Зарегистрироваться</button>
      </form>
      <a class="modal__bottom" href="login.html">Войти</a>
    </div>`,
  },
  {
    file: 'forgot-password.html', page: 'forgot-password', bg: 'auth', title: 'Восстановление пароля',
    modal: `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose()}
      ${mLogo}
      <h1 class="modal__title" id="mt">Восстановление пароля</h1>
      <p class="modal__subtitle">Отправим ссылку для сброса на вашу почту</p>
      <form class="modal__form form" data-form="forgot" novalidate>
        ${fieldHtml('Электронная почта', 'type="email" name="email" placeholder="name@mail.ru" autocomplete="email" required')}
        <button class="btn btn--dark btn--block" type="submit">Отправить ссылку</button>
      </form>
      <a class="modal__bottom" href="login.html">Вернуться ко входу</a>
    </div>`,
  },
  {
    file: 'verify-email.html', page: 'verify-email', bg: 'auth', title: 'Подтвердите электронную почту',
    modal: `<div class="modal modal--center" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose()}
      <div class="modal__icon">${I.mail}</div>
      <h1 class="modal__title modal__title--wide" id="mt">Подтвердите электронную почту</h1>
      <p class="modal__text">Мы отправили письмо на адрес</p>
      <p class="modal__text modal__email" data-email data-email-default="Gosha@mail.ru">Gosha@mail.ru</p>
      <p class="modal__text modal__text--tight">Перейдите по ссылке из письма</p>
      <a class="btn btn--dark btn--block" href="email-confirmed.html">Открыть почту</a>
      <button class="modal__resend" type="button" data-toast="Письмо отправлено повторно">Отправить письмо повторно</button>
    </div>`,
  },
  {
    file: 'email-confirmed.html', page: 'email-confirmed', bg: 'auth', title: 'Почта подтверждена',
    modal: `<div class="modal modal--center" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose()}
      <div class="modal__icon">${I.checkCircle}</div>
      <h1 class="modal__title" id="mt">Почта подтверждена</h1>
      <p class="modal__text">Аккаунт активирован</p>
      <a class="btn btn--dark btn--block" href="dashboard.html">Перейти в личный кабинет</a>
    </div>`,
  },
  {
    file: 'email-sent.html', page: 'email-sent', bg: 'auth', title: 'Письмо отправлено',
    modal: `<div class="modal modal--center" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose()}
      <div class="modal__icon">${I.mail}</div>
      <h1 class="modal__title" id="mt">Письмо отправлено</h1>
      <p class="modal__text">Проверьте почту <span class="modal__email" data-email data-email-default="Gosha@mail.ru">Gosha@mail.ru</span></p>
      <p class="modal__text modal__text--tight">Ссылка действует ограниченное время</p>
      <a class="btn btn--dark btn--block" href="new-password.html">Открыть почту</a>
      <button class="modal__resend" type="button" data-toast="Письмо отправлено повторно">Отправить повторно</button>
    </div>`,
  },
  {
    file: 'new-password.html', page: 'new-password', bg: 'auth', title: 'Новый пароль',
    modal: `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose()}
      ${mLogo}
      <h1 class="modal__title" id="mt">Новый пароль</h1>
      <p class="modal__subtitle">Придумайте новый пароль</p>
      <form class="modal__form form" data-form="new-password" novalidate>
        ${fieldHtml('Новый пароль', 'type="password" name="password" placeholder="Минимум 8 символов" autocomplete="new-password" minlength="8" required')}
        ${fieldHtml('Повтор пароля', 'type="password" name="repeat" placeholder="Повторите пароль" autocomplete="new-password" minlength="8" data-match="password" required')}
        <button class="btn btn--dark btn--block" type="submit">Сохранить пароль</button>
      </form>
    </div>`,
  },
  {
    file: 'password-changed.html', page: 'password-changed', bg: 'auth', title: 'Пароль изменён',
    modal: `<div class="modal modal--center" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose()}
      <div class="modal__icon">${I.checkCircle}</div>
      <h1 class="modal__title" id="mt">Пароль изменён</h1>
      <p class="modal__text">Теперь можно войти с новым паролем</p>
      <a class="btn btn--dark btn--block" href="login.html">Войти</a>
    </div>`,
  },

  /* --- сценарий нашедшего --- */
  {
    file: 'finder-register.html', page: 'finder-register', bg: 'finder', title: 'Регистрация — написать владельцу', close: 'item.html',
    modal: `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose('item.html')}
      ${mLogo}
      <h1 class="modal__title modal__title--tight" id="mt">Регистрация</h1>
      <form class="modal__form form" data-form="finder-register" novalidate>
        ${fieldHtml('Имя', 'type="text" name="name" placeholder="Ваше имя" autocomplete="name" required maxlength="40"')}
        ${fieldHtml('Электронная почта', 'type="email" name="email" placeholder="name@mail.ru" autocomplete="email" required')}
        ${fieldHtml('Пароль', 'type="password" name="password" placeholder="Минимум 8 символов" autocomplete="new-password" minlength="8" required')}
        ${fieldHtml('Повтор пароля', 'type="password" name="repeat" placeholder="Повторите пароль" autocomplete="new-password" minlength="8" data-match="password" required')}
        ${checkHtml('Согласен с условиями использования', 'terms')}
        ${checkHtml('Согласие на обработку персональных данных', 'privacy')}
        <p class="form-legal">Нажимая «Зарегистрироваться», вы принимаете <a href="offer.html" target="_blank" rel="noopener">условия оферты</a> и <a href="privacy.html" target="_blank" rel="noopener">политику конфиденциальности</a>.</p>
        <button class="btn btn--dark btn--block" type="submit">Зарегистрироваться</button>
      </form>
      <a class="modal__bottom" href="finder-login.html">Войти</a>
    </div>`,
  },
  {
    file: 'finder-login.html', page: 'finder-login', bg: 'finder', title: 'Вход — написать владельцу',
    modal: `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose('item.html')}
      ${mLogo}
      <h1 class="modal__title" id="mt">Вход</h1>
      <p class="modal__subtitle">Добро пожаловать обратно</p>
      <form class="modal__form form" data-form="finder-login" novalidate>
        ${fieldHtml('Электронная почта', 'type="email" name="email" placeholder="name@mail.ru" autocomplete="email" required')}
        ${fieldHtml('Пароль', 'type="password" name="password" placeholder="••••••••" autocomplete="current-password" required')}
        <div class="form__row--right"><a class="modal__link" href="finder-forgot-password.html">Забыли пароль?</a></div>
        <button class="btn btn--dark btn--block" type="submit">Войти</button>
      </form>
      <a class="modal__bottom" href="finder-register.html">Создать аккаунт</a>
    </div>`,
  },
  {
    file: 'finder-forgot-password.html', page: 'finder-forgot-password', bg: 'finder', title: 'Восстановление пароля — написать владельцу',
    modal: `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose('item.html')}
      ${mLogo}
      <h1 class="modal__title" id="mt">Восстановление пароля</h1>
      <p class="modal__subtitle">Отправим ссылку для сброса на вашу почту</p>
      <form class="modal__form form" data-form="finder-forgot" novalidate>
        ${fieldHtml('Электронная почта', 'type="email" name="email" placeholder="name@mail.ru" autocomplete="email" required')}
        <button class="btn btn--dark btn--block" type="submit">Отправить ссылку</button>
      </form>
      <a class="modal__bottom" href="finder-login.html">Вернуться ко входу</a>
    </div>`,
  },
  {
    file: 'finder-email-sent.html', page: 'finder-email-sent', bg: 'finder', title: 'Письмо отправлено — написать владельцу',
    modal: `<div class="modal modal--center" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose('item.html')}
      <div class="modal__icon">${I.mail}</div>
      <h1 class="modal__title" id="mt">Письмо отправлено</h1>
      <p class="modal__text">Проверьте почту <span class="modal__email" data-email data-email-default="Gosha@mail.ru">Gosha@mail.ru</span></p>
      <p class="modal__text modal__text--tight">Ссылка действует ограниченное время</p>
      <a class="btn btn--dark btn--block" href="finder-new-password.html">Открыть почту</a>
      <button class="modal__resend" type="button" data-toast="Письмо отправлено повторно">Отправить повторно</button>
    </div>`,
  },
  {
    file: 'finder-new-password.html', page: 'finder-new-password', bg: 'finder', title: 'Новый пароль — написать владельцу',
    modal: `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose('item.html')}
      ${mLogo}
      <h1 class="modal__title" id="mt">Новый пароль</h1>
      <p class="modal__subtitle">Придумайте новый пароль</p>
      <form class="modal__form form" data-form="finder-new-password" novalidate>
        ${fieldHtml('Новый пароль', 'type="password" name="password" placeholder="Минимум 8 символов" autocomplete="new-password" minlength="8" required')}
        ${fieldHtml('Повтор пароля', 'type="password" name="repeat" placeholder="Повторите пароль" autocomplete="new-password" minlength="8" data-match="password" required')}
        <button class="btn btn--dark btn--block" type="submit">Сохранить пароль</button>
      </form>
    </div>`,
  },
  {
    file: 'finder-password-changed.html', page: 'finder-password-changed', bg: 'finder', title: 'Пароль изменён — написать владельцу',
    modal: `<div class="modal modal--center" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose('item.html')}
      <div class="modal__icon">${I.checkCircle}</div>
      <h1 class="modal__title" id="mt">Пароль изменён</h1>
      <p class="modal__text">Теперь можно войти с новым паролем</p>
      <a class="btn btn--dark btn--block" href="finder-login.html">Войти</a>
    </div>`,
  },
  {
    file: 'finder-verify-email.html', page: 'finder-verify-email', bg: 'finder', title: 'Подтвердите почту — написать владельцу',
    modal: `<div class="modal modal--center" role="dialog" aria-modal="true" aria-labelledby="mt">
      ${modalClose('item.html')}
      <div class="modal__icon">${I.mail}</div>
      <h1 class="modal__title" id="mt">Подтвердите почту</h1>
      <p class="modal__text">Мы отправили письмо на <span class="modal__email" data-email data-email-default="name@mail.ru">name@mail.ru</span></p>
      <p class="modal__text modal__text--tight">После подтверждения откроется чат</p>
      <a class="btn btn--dark btn--block" href="finder-chat.html">Открыть почту</a>
      <button class="modal__resend" type="button" data-toast="Письмо отправлено повторно">Отправить письмо повторно</button>
    </div>`,
  },
];

for (const p of modalPages) {
  writeFileSync(join(root, p.file), page({
    title: `${p.title} — нашёл — верни`,
    bodyClass: 'page--modal',
    page: p.page,
    content: `<div class="modal-stage modal-stage--${p.bg}">${p.modal}</div>`,
  }));
}

/* ==========================================================================
   КАБИНЕТ
   ========================================================================== */
writeFileSync(join(root, 'dashboard.html'), page({
  title: 'Личный кабинет — нашёл — верни',
  bodyClass: 'page--app',
  page: 'dashboard',
  auth: true,
  content: `${appHeader('dashboard')}
<main class="app-main">
  <div class="container-app">
    <div class="page-head">
      <h1 data-greeting>Добрый день!</h1>
      <a class="btn btn--dark" href="add-item.html">Добавить вещь</a>
    </div>
    <section class="stats" data-reveal aria-label="Сводка">
      <div class="stat"><div class="stat__label">Всего вещей</div><div class="stat__value" data-stat="total">00</div></div>
      <div class="stat"><div class="stat__label">Активные QR-коды</div><div class="stat__value" data-stat="active">00</div></div>
      <div class="stat"><div class="stat__label">Новые обращения</div><div class="stat__value" data-stat="new">00</div></div>
      <div class="stat"><div class="stat__label">Возвращённые вещи</div><div class="stat__value" data-stat="returned">00</div></div>
    </section>
    <div class="dash-grid">
      <section class="panel" data-reveal>
        <h2 class="panel__title">Последние вещи</h2>
        <div class="panel__list" data-recent-items><div class="empty-state">Загрузка…</div></div>
      </section>
      <section class="panel" data-reveal style="--reveal-delay:.08s">
        <h2 class="panel__title">Последние чаты</h2>
        <div class="panel__list" data-recent-chats><div class="empty-state">Загрузка…</div></div>
      </section>
    </div>
  </div>
</main>`,
}));

writeFileSync(join(root, 'items.html'), page({
  title: 'Мои вещи — нашёл — верни',
  bodyClass: 'page--app',
  page: 'items',
  auth: true,
  content: `${appHeader('items')}
<main class="app-main">
  <div class="container-app">
    <div class="page-head">
      <h1>Мои вещи</h1>
      <a class="btn btn--dark" href="add-item.html">Добавить вещь</a>
    </div>
    <div class="toolbar" data-reveal>
      <input class="search" type="search" placeholder="Поиск по названию" aria-label="Поиск по названию" data-items-search>
      <button class="pill is-active" type="button" data-filter-all>Все</button>
      <div class="filter" data-filter-dropdown="category">
        <button class="pill" type="button" data-filter-toggle aria-haspopup="true" aria-expanded="false">Категория</button>
        <div class="filter__menu" role="menu">
          <button class="filter__option is-selected" type="button" role="menuitem" data-category="">Все категории</button>
          <button class="filter__option" type="button" role="menuitem" data-category="Аксессуары">Аксессуары</button>
          <button class="filter__option" type="button" role="menuitem" data-category="Электроника">Электроника</button>
          <button class="filter__option" type="button" role="menuitem" data-category="Документы">Документы</button>
          <button class="filter__option" type="button" role="menuitem" data-category="Одежда">Одежда</button>
          <button class="filter__option" type="button" role="menuitem" data-category="Другое">Другое</button>
        </div>
      </div>
      <div class="filter" data-filter-dropdown="status">
        <button class="pill" type="button" data-filter-toggle aria-haspopup="true" aria-expanded="false">Статус QR</button>
        <div class="filter__menu" role="menu">
          <button class="filter__option is-selected" type="button" role="menuitem" data-status="">Любой статус</button>
          <button class="filter__option" type="button" role="menuitem" data-status="active">Активен</button>
          <button class="filter__option" type="button" role="menuitem" data-status="off">Отключён</button>
        </div>
      </div>
    </div>
    <div class="table-card" data-reveal>
      <div class="table-row table-row--head">
        <span>Название</span><span>Категория</span><span>Дата добавления</span><span>Статус QR</span><span>Действия</span>
      </div>
      <div data-items-table><div class="empty-state">Загрузка…</div></div>
    </div>
  </div>
</main>`,
}));

writeFileSync(join(root, 'add-item.html'), page({
  title: 'Добавить вещь — нашёл — верни',
  bodyClass: 'page--app',
  page: 'add-item',
  auth: true,
  content: `${appHeader('items')}
<main class="app-main app-main--tight">
  <div class="container-app">
    <div class="page-head page-head--compact">
      <h1 data-add-title>Добавить вещь</h1>
    </div>
    <div class="add-grid">
      <section class="form-card" data-reveal>
        <form class="form" data-form="item" novalidate>
          ${fieldHtml('Название', 'type="text" name="name" placeholder="Название вещи" maxlength="60" autocomplete="off" required')}
          <label class="field">
            <span class="field__label">Категория</span>
            <select class="field__control" name="category" required>
              <option value="" selected disabled>Выберите категорию</option>
              <option>Аксессуары</option>
              <option>Электроника</option>
              <option>Документы</option>
              <option>Одежда</option>
              <option>Другое</option>
            </select>
          </label>
          <label class="field">
            <span class="field__label">Описание</span>
            <textarea class="field__control field__control--area" name="description" placeholder="Краткое описание вещи" maxlength="200"></textarea>
          </label>
          <div class="field">
            <span class="field__label">Фотография (необязательно)</span>
            <label class="photo-drop" data-photo-drop>
              <input type="file" accept="image/*" data-photo-input aria-label="Загрузить фотографию">
              <span class="photo-drop__corner"></span>
              <span class="photo-drop__label" data-photo-label>Место для фотографии</span>
            </label>
          </div>
          <button class="btn btn--dark btn--block" type="submit">Сохранить</button>
        </form>
      </section>
      <aside class="preview-card" data-reveal style="--reveal-delay:.08s">
        <h2>Предпросмотр QR-кода</h2>
        <div class="preview-card__qr">
          <div class="preview-card__qr-inner">
            <img src="assets/img/qr-sample.png" alt="Предпросмотр QR-кода" width="246" height="246">
            <span class="preview-card__caption">Так будет выглядеть QR-код</span>
          </div>
        </div>
        <p class="preview-card__note">Код создаётся автоматически после сохранения</p>
      </aside>
    </div>
  </div>
</main>`,
}));

writeFileSync(join(root, 'qr-code.html'), page({
  title: 'QR-код вещи — нашёл — верни',
  bodyClass: 'page--app',
  page: 'qr-code',
  auth: true,
  content: `${appHeader('items')}
<main class="app-main app-main--tight">
  <div class="container-app">
    <div class="qr-stage">
      <div class="qr-top">
        <a class="qr-top__back" href="items.html">${I.arrowLeft} Мои вещи</a>
        <h1 data-item-name>…</h1>
        <span class="badge" data-item-status>…</span>
      </div>
      <div class="qr-card" data-reveal>
        <div class="qr-card__area">
          <img data-qr-image alt="QR-код вещи" width="246" height="246" hidden>
          <span class="qr-card__caption" data-qr-caption>QR-код вещи</span>
        </div>
        <p class="qr-card__note">Ссылка ведёт на страницу этой вещи</p>
      </div>
      <div class="qr-actions" data-reveal style="--reveal-delay:.08s">
        <a class="btn btn--dark" href="#" data-qr-download download>Скачать QR-код</a>
        <a class="btn btn--dark" href="order-tag.html" data-order-link>Заказать QR-код</a>
      </div>
    </div>
  </div>
</main>`,
}));

const orderVisual = (id) => {
  if (id === 'bt') return `<span class="device-visual">${logoSvg}</span>`;
  if (id === 'gps') return `<span class="device-visual device-visual--gps">${logoSvg}</span>`;
  return `<span class="tag-visual tag-visual--${id}"><img src="assets/img/qr-sample.png" alt="${id === 'sticker' ? 'Наклейка' : 'Бирка'} с QR-кодом"></span>`;
};
const orderCards = PRODUCTS_BUILD.map((p) => `
  <article class="order-card" data-order-card="${p.id}" data-order-id="${p.id}" data-order-name="${p.name}" data-order-short="${p.short}" data-order-price="${p.price}">
    <span class="order-card__check">${I.check}</span>
    <div class="order-card__visual">${orderVisual(p.id)}</div>
    <h3 class="order-card__title">${p.name}</h3>
    <p class="order-card__desc">${p.desc}</p>
    <div class="order-card__foot">
      <div class="order-card__price">${fmtPriceBuild(p.price)}</div>
      <button class="order-card__pick" type="button" data-order-pick>Выбрать</button>
    </div>
  </article>`).join('');

writeFileSync(join(root, 'order-tag.html'), page({
  title: 'Заказать бирку — нашёл — верни',
  bodyClass: 'page--app',
  page: 'order-tag',
  auth: true,
  content: `${appHeader('items')}
<main class="app-main app-main--tight app-main--order">
  <div class="container-app">
    <div class="order-top">
      <a class="order-back" href="qr-code.html" data-order-back>${I.arrowLeft} Назад к QR-коду</a>
      <h1>Заказать бирку</h1>
    </div>
    <div class="order-grid" data-order-grid data-reveal>${orderCards}</div>
    <div class="order-panel" data-reveal>
      <div>
        <div class="order-panel__title" data-order-selected>Выбрано: Металлическая</div>
        <div class="order-panel__sub">Для вещи «<span data-order-item>…</span>»</div>
      </div>
      <button class="btn btn--dark" type="button" data-order-continue>Продолжить</button>
    </div>
  </div>
</main>`,
}));

const chatShell = `
  <div class="container-app">
    <div class="chats-layout">
      <aside class="chat-list-card" data-reveal>
        <h1 class="chat-list-title">Чаты</h1>
        <div class="chat-tabs" data-chat-tabs>
          <button class="chat-tab is-active" type="button" data-tab="new">Новые</button>
          <button class="chat-tab" type="button" data-tab="inwork">В работе</button>
          <button class="chat-tab" type="button" data-tab="returned">Возвращённые</button>
        </div>
        <div class="chat-list" data-chat-list></div>
      </aside>
      <section class="chat-window" data-chat-window data-reveal style="--reveal-delay:.08s" aria-live="polite"></section>
    </div>
  </div>`;

writeFileSync(join(root, 'chats.html'), page({
  title: 'Чаты — нашёл — верни',
  bodyClass: 'page--app',
  page: 'chats',
  auth: true,
  content: `${appHeader('chats')}
<main class="app-main app-main--tight" data-chat-mode="all">
${chatShell}
</main>`,
}));

writeFileSync(join(root, 'finder-chat.html'), page({
  title: 'Чат с владельцем — нашёл — верни',
  bodyClass: 'page--app',
  page: 'finder-chat',
  auth: true,
  content: `${appHeader('chats')}
<main class="app-main app-main--tight" data-chat-mode="finder">
${chatShell}
</main>`,
}));

/* ==========================================================================
   ПУБЛИЧНАЯ СТРАНИЦА ВЕЩИ + сценарий нашедшего
   ========================================================================== */
writeFileSync(join(root, 'item.html'), page({
  title: 'Вещь найдена — нашёл — верни',
  bodyClass: 'page--public',
  page: 'item',
  content: `<header class="public-header">
  ${logo('index.html')}
</header>
<main class="public-main">
  <article class="item-card">
    <div class="item-card__photo" data-reveal>
      <img src="assets/img/item-illustration.png" alt="Иллюстрация вещи" width="512" height="220" data-item-photo>
    </div>
    <h1 class="item-card__title" data-item-name data-reveal style="--reveal-delay:.05s">Загрузка…</h1>
    <p class="item-card__desc" data-item-desc data-reveal style="--reveal-delay:.08s"></p>
    <span class="trust-pill" data-reveal style="--reveal-delay:.1s">${I.shield} Ваши данные под защитой</span>
    <div class="item-steps" data-reveal style="--reveal-delay:.13s">
      <div class="item-step"><span class="item-step__num">1</span>Регистрация</div>
      <div class="item-step"><span class="item-step__num">2</span>Чат с владельцем</div>
    </div>
    <button class="btn btn--dark item-card__btn" type="button" data-contact-owner data-reveal style="--reveal-delay:.16s">Написать владельцу</button>
    <button class="item-card__login" type="button" data-contact-login>Войти</button>
  </article>
</main>`,
}));

/* ==========================================================================
   НОВЫЕ ЭКРАНЫ: ОФОРМЛЕНИЕ ЗАКАЗА, ОПЛАТА, УСПЕШНЫЙ ЗАКАЗ
   ========================================================================== */
const emailConfirmHtml = (courier) => `
<div class="email-confirm" data-email-box>
  <div class="email-confirm__main">
    <div class="email-confirm__label">${courier ? 'Это ваша почта? Сюда придут чек и данные о доставке' : 'Сюда придут чек и данные о доставке'}</div>
    <div class="email-confirm__value" data-email-value data-email-default="user@example.com">user@example.com</div>
    <input class="field__control email-confirm__input" type="email" data-email-input aria-label="Электронная почта" autocomplete="email">
  </div>
  <div class="email-confirm__actions">
    ${courier
      ? '<button class="text-btn text-btn--line" type="button" data-email-edit>Изменить</button><button class="text-btn" type="button" data-email-confirm>Да, верно</button>'
      : `<span class="email-confirm__confirmed">${I.check} Почта подтверждена</span><button class="text-btn text-btn--line" type="button" data-email-edit>Изменить</button>`}
  </div>
</div>`;

const pickupMapHtml = `
<div class="pickup-map" aria-label="Карта пунктов выдачи">
  <div class="map-search">${IN.search} Поиск адреса</div>
  <span class="map-block" style="left:16%;top:52%;width:104px;height:30px"></span>
  <span class="map-block" style="left:47%;top:18%;width:86px;height:26px"></span>
  <span class="map-block" style="left:64%;top:64%;width:74px;height:32px"></span>
  <span class="map-label" style="left:55%;top:22%">Парк</span>
  <span class="map-label" style="left:39%;top:75%">Сквер</span>
  <span class="map-pin" style="left:15%;top:38%">${IN.pin}</span>
  <span class="map-pin" style="left:53%;top:30%">${IN.pin}</span>
  <span class="map-pin" style="left:83%;top:61%">${IN.pin}</span>
</div>`;

function checkoutPage(mode) {
  const courier = mode === 'courier';
  const file = courier ? 'checkout-courier.html' : 'checkout-pickup.html';
  const content = `<header class="public-header">${logo('index.html')}</header>
<main class="flow-main" data-checkout-mode="${mode}">
  <div class="container-app">
    <div class="flow-head">
      <a class="flow-head__back" href="order-tag.html">${I.arrowLeft} Назад к выбору</a>
      <h1>Оформление заказа</h1>
    </div>
    <form class="flow-grid" data-form="checkout" novalidate>
      <div class="flow-col">
        <section class="checkout-card" data-reveal>
          <div class="step-head"><span class="step-num">1</span><h2>Контактные данные</h2></div>
          <div class="form-grid">
            <label class="field"><span class="field__label">Имя и фамилия</span><input class="field__control" type="text" name="name" placeholder="Имя Фамилия" autocomplete="name" required maxlength="80"></label>
            <label class="field"><span class="field__label">Телефон</span><input class="field__control" type="tel" name="phone" placeholder="+7 (___) ___-__-__" autocomplete="tel" required></label>
          </div>
          ${emailConfirmHtml(courier)}
        </section>
        <section class="checkout-card" data-reveal style="--reveal-delay:.05s">
          <div class="step-head"><span class="step-num">2</span><h2>Способ получения</h2></div>
          <div class="choice-row">
            <a class="choice${courier ? ' is-selected' : ''}" href="checkout-courier.html"${courier ? ' aria-current="true"' : ''}>
              <span class="choice__radio">${I.check}</span><span class="choice__icon">${IN.home}</span>
              <span class="choice__text"><span class="choice__title">Курьером</span><span class="choice__sub">К двери · от 199 ₽ · 1–3 дня</span></span>
            </a>
            <a class="choice${courier ? '' : ' is-selected'}" href="checkout-pickup.html"${courier ? '' : ' aria-current="true"'}>
              <span class="choice__radio">${I.check}</span><span class="choice__icon">${IN.pin}</span>
              <span class="choice__text"><span class="choice__title">Пункт выдачи</span><span class="choice__sub">На карте · от 99 ₽ · 1–3 дня</span></span>
            </a>
          </div>
          ${courier ? `
          <div class="form-grid checkout-fields">
            <label class="field"><span class="field__label">Город</span><input class="field__control" type="text" name="city" value="Москва" required></label>
            <label class="field"><span class="field__label">Улица и дом</span><input class="field__control" type="text" name="street" placeholder="Улица, номер дома" required></label>
            <label class="field"><span class="field__label">Квартира или офис</span><input class="field__control" type="text" name="apartment" placeholder="Номер"></label>
            <label class="field"><span class="field__label">Комментарий курьеру</span><input class="field__control" type="text" name="comment" placeholder="Подъезд, этаж, код домофона"></label>
          </div>` : `
          <div class="pickup-grid">
            ${pickupMapHtml}
            <div class="pickup-point">
              <span class="pickup-point__label">Выбранный пункт</span>
              <span class="pickup-point__name" data-pickup-name>ПВЗ на ул. Центральной, 12</span>
              <span class="pickup-point__hours" data-pickup-hours>Ежедневно, 10:00–21:00</span>
              <span class="pickup-point__divider"></span>
              <div class="pickup-point__foot"><span data-pickup-price>99 ₽ · 1–3 дня</span><button class="text-btn" type="button" data-pickup-next>Другой пункт</button></div>
            </div>
          </div>`}
        </section>
        <section class="checkout-card" data-reveal style="--reveal-delay:.1s">
          <div class="step-head"><span class="step-num">3</span><h2>Способ оплаты</h2></div>
          <div class="choice-row" data-payment-choices>
            <button class="choice is-selected" type="button" data-payment="card" aria-pressed="true">
              <span class="choice__radio">${I.check}</span><span class="choice__icon">${IN.card}</span>
              <span class="choice__text"><span class="choice__title">Банковская карта</span><span class="choice__sub">Mastercard, Мир</span></span>
            </button>
            <button class="choice" type="button" data-payment="sbp" aria-pressed="false">
              <span class="choice__radio">${I.check}</span><span class="choice__icon">${IN.sbp}</span>
              <span class="choice__text"><span class="choice__title">СБП</span><span class="choice__sub">Оплата через приложение банка</span></span>
            </button>
          </div>
        </section>
      </div>
      ${orderSummary({
        buttonHtml: '<button class="btn btn--dark order-summary__btn" type="submit" data-pay-template="Перейти к оплате · {sum}">Перейти к оплате · 1 689 ₽</button>',
        note: 'Заказ можно проверить перед оплатой',
      })}
    </form>
  </div>
</main>`;
  return { file, content };
}

for (const mode of ['courier', 'pickup']) {
  const { file, content } = checkoutPage(mode);
  writeFileSync(join(root, file), page({
    title: 'Оформление заказа — нашёл — верни',
    bodyClass: 'page--app',
    page: 'checkout',
    auth: true,
    content,
  }));
}

writeFileSync(join(root, 'payment-card.html'), page({
  title: 'Оплата банковской картой — нашёл — верни',
  bodyClass: 'page--app',
  page: 'payment-card',
  auth: true,
  content: `<header class="public-header">${logo('index.html')}</header>
<main class="flow-main" data-payment-page="card">
  <div class="container-app">
    <div class="flow-head">
      <a class="flow-head__back" href="checkout-courier.html">${I.arrowLeft} Назад к оформлению</a>
      <h1>Оплата банковской картой</h1>
    </div>
    <form class="flow-grid" data-form="payment-card" novalidate>
      <div class="flow-col">
        <section class="pay-card" data-reveal>
          <div class="pay-card__head">
            <h2>Данные карты</h2>
            <span class="secure-note">${IN.lock} Защищённое соединение</span>
          </div>
          <label class="field"><span class="field__label">Номер карты</span><input class="field__control" type="text" name="cardNumber" placeholder="0000 0000 0000 0000" inputmode="numeric" autocomplete="cc-number" maxlength="19" required></label>
          <div class="form-grid checkout-fields">
            <label class="field"><span class="field__label">Срок действия</span><input class="field__control" type="text" name="expiry" placeholder="ММ / ГГ" inputmode="numeric" autocomplete="cc-exp" maxlength="7" required></label>
            <label class="field"><span class="field__label">CVC / CVV</span><input class="field__control" type="text" name="cvc" placeholder="•••" inputmode="numeric" autocomplete="cc-csc" maxlength="3" required></label>
          </div>
          <div class="pay-info">
            <b>Данные карты обрабатывает платёжный сервис</b>
            <span>Сайт «Нашёл — верни» не хранит данные банковской карты.</span>
          </div>
        </section>
        <p class="pay-caption">После подтверждения оплаты вы вернётесь на сайт.</p>
      </div>
      ${orderSummary({
        buttonHtml: '<button class="btn btn--dark order-summary__btn" type="submit" data-pay-template="Оплатить {sum}">Оплатить 1 689 ₽</button>',
        note: 'Защищённое соединение',
      })}
    </form>
  </div>
</main>`,
}));

writeFileSync(join(root, 'payment-sbp.html'), page({
  title: 'Оплата через СБП — нашёл — верни',
  bodyClass: 'page--app',
  page: 'payment-sbp',
  auth: true,
  content: `<header class="public-header">${logo('index.html')}</header>
<main class="flow-main" data-payment-page="sbp">
  <div class="container-app">
    <div class="flow-head">
      <a class="flow-head__back" href="checkout-courier.html">${I.arrowLeft} Назад к оформлению</a>
      <h1>Оплата через СБП</h1>
    </div>
    <div class="flow-grid">
      <div class="flow-col">
        <section class="pay-card" data-reveal>
          <h2 class="sbp-block__title">Оплата по QR-коду</h2>
          <div class="sbp-grid">
            <div>
              <div class="sbp-qr"><img src="assets/img/qr-sample.png" alt="Демонстрационный QR-код для оплаты через СБП" width="224" height="224"></div>
              <div class="sbp-qr-caption">Демонстрационный QR-код</div>
            </div>
            <div class="sbp-steps">
              <div class="sbp-step"><span class="sbp-step__num">1</span><div><div class="sbp-step__title">Откройте приложение банка</div><div class="sbp-step__sub">Любого банка, который поддерживает СБП</div></div></div>
              <div class="sbp-step"><span class="sbp-step__num">2</span><div><div class="sbp-step__title">Выберите оплату по QR-коду</div><div class="sbp-step__sub">Обычно это пункт «Оплата по QR» или «Сканер»</div></div></div>
              <div class="sbp-step"><span class="sbp-step__num">3</span><div><div class="sbp-step__title">Наведите камеру на код</div><div class="sbp-step__sub">Проверьте сумму и подтвердите платёж</div></div></div>
            </div>
          </div>
          <div class="sbp-status" data-sbp-status>
            <span class="sbp-status__left"><span class="sbp-spinner"></span><span data-sbp-status-text>Ожидаем подтверждение платежа</span></span>
            <span class="sbp-status__timer" data-sbp-timer>Код действует 10:00</span>
          </div>
        </section>
      </div>
      ${orderSummary({
        buttonHtml: '<a class="btn btn--outline-soft order-summary__btn" href="payment-card.html">Выбрать другой способ оплаты</a>',
        note: 'Оплата подтвердится автоматически',
      })}
    </div>
  </div>
</main>`,
}));

writeFileSync(join(root, 'order-success.html'), page({
  title: 'Заказ оформлен — нашёл — верни',
  bodyClass: 'page--app',
  page: 'order-success',
  auth: true,
  content: `<header class="public-header">${logo('index.html')}</header>
<main class="flow-main" data-order-success>
  <div class="container-app">
    <div class="flow-head">
      <a class="flow-head__back" href="dashboard.html">${I.arrowLeft} Назад</a>
      <h1>Заказ оформлен</h1>
    </div>
    <div class="flow-grid">
      <div class="flow-col">
        <section class="pay-card success-card" data-reveal>
          <div class="success-head">
            <span class="success-badge">${I.check}</span>
            <div>
              <div class="success-head__title">Оплата прошла успешно</div>
              <div class="success-head__sub">Заказ № <span data-success-number>000124</span> · подтверждение отправлено на <span data-success-email>user@example.com</span></div>
            </div>
          </div>
          <div class="success-divider"></div>
          <div class="success-next">
            <h3>Что будет дальше</h3>
            <div class="success-steps">
              <div class="success-step"><span class="success-step__num">1</span><span>Мы подготовим <span data-success-product-acc>металлическую бирку</span> к отправке.</span></div>
              <div class="success-step"><span class="success-step__num">2</span><span>Отправим информацию о доставке на вашу почту.</span></div>
              <div class="success-step"><span class="success-step__num">3</span><span>Статус заказа можно будет посмотреть в личном кабинете.</span></div>
            </div>
          </div>
          <div class="success-delivery">
            <div class="success-delivery__label">Способ получения</div>
            <div class="success-delivery__value" data-success-delivery>Курьером · адрес из заказа</div>
          </div>
        </section>
      </div>
      ${orderSummary({
        totalLabel: 'Оплачено',
        buttonHtml: '<a class="btn btn--dark order-summary__btn" href="dashboard.html">Вернуться в личный кабинет</a>',
        note: 'Чек придёт на электронную почту',
      })}
    </div>
  </div>
</main>`,
}));

/* ==========================================================================
   НОВЫЕ ЭКРАНЫ: НАСТРОЙКИ ПРОФИЛЯ И БЕЗОПАСНОСТЬ
   ========================================================================== */
writeFileSync(join(root, 'profile-settings.html'), page({
  title: 'Настройки профиля — нашёл — верни',
  bodyClass: 'page--app',
  page: 'profile-settings',
  auth: true,
  content: `${appHeaderWide('dashboard')}
<main class="account-main" data-profile-settings>
  <div class="container-wide">
    <div class="account-head">
      <a class="account-head__back" href="dashboard.html">${I.arrowLeft} Назад к обзору</a>
      <h1>Настройки профиля</h1>
      <p class="account-head__sub">Управляйте данными аккаунта и настройками сервиса</p>
    </div>
    <div class="settings-grid">
      <section class="settings-card settings-card--profile" data-reveal>
        <h2 class="settings-title">${IN.userSquare} Профиль</h2>
        <div class="profile-body">
          <div class="profile-avatar-wrap">
            <div class="profile-avatar" data-profile-avatar>
              <span data-profile-initial aria-hidden="true">И</span>
              <span class="profile-avatar__img" data-profile-photo-preview></span>
              <span class="profile-avatar__cam">${IN.camera}<input id="profile-photo-input" type="file" accept="image/*" data-profile-photo aria-label="Изменить фото"></span>
            </div>
            <label class="profile-avatar__hint" for="profile-photo-input">Изменить фото</label>
          </div>
          <form class="profile-fields" data-form="profile" novalidate>
            <label class="field"><span class="field__label">Имя</span><input class="field__control" type="text" name="name" placeholder="Имя" autocomplete="name" required maxlength="40"></label>
            <label class="field"><span class="field__label">Электронная почта</span><input class="field__control" type="email" name="email" placeholder="email@example.com" autocomplete="email" required></label>
            <label class="field"><span class="field__label">Телефон</span><input class="field__control" type="tel" name="phone" placeholder="+7 (999) 123-45-67" autocomplete="tel"></label>
            <button class="btn btn--dark btn--block" type="submit">Сохранить изменения</button>
          </form>
        </div>
        <h2 class="settings-title">${IN.lock} Безопасность</h2>
        <a class="settings-row" href="change-password.html">
          <span class="settings-row__title">Изменить пароль</span>
          <span class="settings-row__chev" aria-hidden="true">›</span>
        </a>
        <div class="settings-divider"></div>
        <div class="settings-row" data-feature="two_factor">
          <div>
            <div class="settings-row__title">Двухфакторная аутентификация <span class="feature-badge" data-feature-badge hidden>Недоступно</span></div>
            <div class="settings-row__sub">Приложение-аутентификатор</div>
            <a class="settings-row__link" href="authenticator-setup.html" data-twofa-link>Настроить</a>
          </div>
          <button class="switch" type="button" role="switch" aria-checked="false" aria-label="Двухфакторная аутентификация" data-twofa-toggle></button>
        </div>
      </section>
      <div class="settings-col">
        <section class="settings-card settings-card--right" data-feature="appearance" data-reveal style="--reveal-delay:.06s">
          <h2 class="settings-title">${IN.palette} Внешний вид <span class="feature-badge" data-feature-badge hidden>Недоступно</span></h2>
          <div class="theme-grid">
            <button class="theme-tile theme-tile--light" type="button" data-theme-choice="light" aria-pressed="true">
              <span class="theme-tile__preview"></span><span class="theme-tile__label">Светлая</span><span class="theme-tile__check">${I.check}</span>
            </button>
            <button class="theme-tile theme-tile--dark" type="button" data-theme-choice="dark" aria-pressed="false">
              <span class="theme-tile__preview"></span><span class="theme-tile__label">Тёмная</span><span class="theme-tile__check">${I.check}</span>
            </button>
            <button class="theme-tile theme-tile--system" type="button" data-theme-choice="system" aria-pressed="false">
              <span class="theme-tile__preview"></span><span class="theme-tile__label">Системная</span><span class="theme-tile__check">${I.check}</span>
            </button>
          </div>
        </section>
        <section class="settings-card settings-card--right" data-reveal style="--reveal-delay:.12s">
          <h2 class="settings-title">${IN.bell} Уведомления</h2>
          <div class="notify-list">
            <div class="notify-row"><span>О новых сообщениях</span><button class="switch" type="button" role="switch" aria-checked="true" aria-label="Уведомления о новых сообщениях" data-notify="messages"></button></div>
            <div class="notify-row"><span>Об изменении статуса вещей</span><button class="switch" type="button" role="switch" aria-checked="true" aria-label="Уведомления об изменении статуса вещей" data-notify="status"></button></div>
          </div>
        </section>
        <section class="settings-card settings-card--right settings-card--account" data-reveal style="--reveal-delay:.18s">
          <h2 class="settings-title">${IN.trash} Аккаунт</h2>
          <a class="settings-link-row" href="delete-account.html"><span>Удалить аккаунт</span><span>Перейти ›</span></a>
          <button class="settings-link-row settings-link-row--button" type="button" data-logout><span>Выйти из аккаунта</span><span>Выход</span></button>
        </section>
      </div>
    </div>
    <p class="account-legal">
      <a href="offer.html">Публичная оферта</a>
      <span aria-hidden="true">·</span>
      <a href="privacy.html">Политика конфиденциальности</a>
    </p>
  </div>
</main>`,
}));

writeFileSync(join(root, 'change-password.html'), page({
  title: 'Изменение пароля — нашёл — верни',
  bodyClass: 'page--app',
  page: 'change-password',
  auth: true,
  content: `${appHeaderWide('dashboard')}
<main class="account-main">
  <div class="container-wide">
    <div class="account-head">
      <a class="account-head__back" href="dashboard.html">${I.arrowLeft} Назад к обзору</a>
      <h1>Изменение пароля</h1>
      <p class="account-head__sub">Укажите текущий пароль и придумайте новый</p>
    </div>
    <section class="account-panel">
      <div class="panel-head-icon">${IN.lock}<h2>Изменение пароля</h2></div>
      <form class="form account-form" data-form="change-password" novalidate>
        <label class="field"><span class="field__label">Текущий пароль</span><input class="field__control" type="password" name="current" placeholder="Введите текущий пароль" autocomplete="current-password" required></label>
        <label class="field"><span class="field__label">Новый пароль</span><input class="field__control" type="password" name="password" placeholder="Введите новый пароль" autocomplete="new-password" minlength="8" required></label>
        <label class="field"><span class="field__label">Повторите новый пароль</span><input class="field__control" type="password" name="repeat" placeholder="Введите новый пароль ещё раз" autocomplete="new-password" minlength="8" data-match="password" required></label>
        <div class="account-link-row"><span>Забыли текущий пароль?</span><a href="account-forgot-password.html">Восстановить через почту</a></div>
        <div class="account-form__divider"></div>
        <p class="account-form__note">После смены пароля может потребоваться войти в аккаунт заново.</p>
        <div class="account-form__actions">
          <button class="btn btn--dark" type="submit">Сохранить пароль</button>
          <a class="btn btn--light btn--outline-soft" href="profile-settings.html">Отмена</a>
        </div>
      </form>
    </section>
  </div>
</main>`,
}));

writeFileSync(join(root, 'account-forgot-password.html'), page({
  title: 'Восстановление пароля — нашёл — верни',
  bodyClass: 'page--app',
  page: 'account-forgot-password',
  auth: true,
  content: `${appHeaderWide('dashboard')}
<main class="account-main">
  <div class="container-wide">
    <div class="account-head">
      <a class="account-head__back" href="login.html">${I.arrowLeft} Назад ко входу</a>
      <h1>Восстановление пароля</h1>
      <p class="account-head__sub">Укажите почту, связанную с вашим аккаунтом</p>
    </div>
    <section class="account-panel account-panel--center">
      <div class="account-panel__icon">${I.mail}</div>
      <h2 class="account-panel__title">Не помните пароль?</h2>
      <p class="account-panel__text">Мы отправим письмо со ссылкой для создания нового пароля.</p>
      <form class="form panel-form" data-form="account-forgot" novalidate>
        <label class="field"><span class="field__label">Электронная почта</span><input class="field__control" type="email" name="email" placeholder="name@example.com" autocomplete="email" data-email-prefill required></label>
        <button class="btn btn--dark btn--block" type="submit">Отправить ссылку для сброса</button>
      </form>
      <p class="panel-hint">Если аккаунт с такой почтой существует, письмо будет отправлено.<br>Проверьте также папку «Спам».</p>
    </section>
  </div>
</main>`,
}));

writeFileSync(join(root, 'account-email-sent.html'), page({
  title: 'Проверьте электронную почту — нашёл — верни',
  bodyClass: 'page--app',
  page: 'account-email-sent',
  content: `${appHeaderWide('dashboard')}
<main class="account-main">
  <div class="container-wide">
    <div class="account-head">
      <a class="account-head__back" href="login.html">${I.arrowLeft} Вернуться ко входу</a>
      <h1>Проверьте электронную почту</h1>
      <p class="account-head__sub">Следуйте инструкции в письме, чтобы создать новый пароль</p>
    </div>
    <section class="account-panel account-panel--center">
      <div class="account-panel__icon">${I.mail}</div>
      <h2 class="account-panel__title">Письмо отправлено</h2>
      <p class="account-panel__text">Если адрес связан с аккаунтом, вы получите письмо<br>со ссылкой для сброса пароля.</p>
      <a class="mail-card" href="account-reset-password.html" title="Открыть письмо со ссылкой (демо)">
        <span class="mail-card__email" data-email data-email-default="name@example.com">name@example.com</span>
        <span class="mail-card__hint">Проверьте входящие и папку «Спам».</span>
      </a>
      <button class="btn btn--dark btn--block panel-btn" type="button" data-toast="Письмо отправлено ещё раз">Отправить письмо ещё раз</button>
      <p class="panel-hint">Ссылка действует ограниченное время и может быть использована один раз.</p>
    </section>
  </div>
</main>`,
}));

writeFileSync(join(root, 'account-reset-password.html'), page({
  title: 'Создание нового пароля — нашёл — верни',
  bodyClass: 'page--app',
  page: 'account-reset-password',
  content: `${appHeaderWide('dashboard')}
<main class="account-main">
  <div class="container-wide">
    <div class="account-head">
      <a class="account-head__back" href="login.html">${I.arrowLeft} Ко входу</a>
      <h1>Создание нового пароля</h1>
      <p class="account-head__sub">Введите новый пароль для вашего аккаунта</p>
    </div>
    <section class="account-panel">
      <div class="panel-head-icon">${IN.lock}<h2>Новый пароль</h2></div>
      <p class="account-panel__text">Ссылка подтверждена. Теперь задайте новый пароль.</p>
      <form class="form panel-form panel-form--left" data-form="account-reset-password" novalidate>
        <label class="field"><span class="field__label">Новый пароль</span><input class="field__control" type="password" name="password" placeholder="Введите новый пароль" autocomplete="new-password" minlength="8" required></label>
        <label class="field"><span class="field__label">Повторите новый пароль</span><input class="field__control" type="password" name="repeat" placeholder="Введите его ещё раз" autocomplete="new-password" minlength="8" data-match="password" required></label>
        <div class="panel-hint-box"><span>Пароль должен быть не короче 8 символов.</span><span>Не используйте пароль, который применяли раньше.</span></div>
        <button class="btn btn--dark btn--block" type="submit">Сохранить новый пароль</button>
      </form>
    </section>
  </div>
</main>`,
}));

writeFileSync(join(root, 'delete-account.html'), page({
  title: 'Удаление аккаунта — нашёл — верни',
  bodyClass: 'page--app',
  page: 'delete-account',
  auth: true,
  content: `${appHeaderWide('dashboard')}
<main class="account-main">
  <div class="container-wide">
    <div class="account-head">
      <a class="account-head__back" href="dashboard.html">${I.arrowLeft} Назад к обзору</a>
      <h1>Удаление аккаунта</h1>
      <p class="account-head__sub">Перед удалением убедитесь, что хотите закрыть аккаунт</p>
    </div>
    <section class="account-panel account-panel--wide">
      <div class="danger-callout">
        <span class="danger-callout__icon">${IN.warning}</span>
        <div>
          <div class="danger-callout__title">Это действие нельзя будет отменить</div>
          <div class="danger-callout__text">После удаления вы потеряете доступ к профилю.</div>
        </div>
      </div>
      <h3 class="danger-subtitle">Что произойдёт после удаления?</h3>
      <ul class="danger-list">
        <li>Профиль и личные настройки станут недоступны.</li>
        <li>Список вещей и переписки больше не будут доступны.</li>
        <li>Перед удалением завершите все вопросы по возврату вещей.</li>
      </ul>
      <div class="account-form__divider"></div>
      <form class="form danger-form" data-form="delete-account" novalidate>
        <div class="form-grid">
          <label class="field"><span class="field__label">Для подтверждения введите слово УДАЛИТЬ</span><input class="field__control" type="text" name="confirm" placeholder="УДАЛИТЬ" autocomplete="off" required></label>
          <label class="field"><span class="field__label">Введите пароль</span><input class="field__control" type="password" name="password" placeholder="Ваш текущий пароль" autocomplete="current-password" required></label>
        </div>
        <div class="danger-actions">
          <button class="btn btn--danger" type="submit">Удалить аккаунт</button>
          <a class="btn btn--light btn--outline-soft" href="profile-settings.html">Отмена</a>
        </div>
        <p class="danger-hint">Если вы передумали, просто вернитесь к настройкам.</p>
      </form>
    </section>
  </div>
</main>`,
}));

writeFileSync(join(root, 'authenticator-setup.html'), page({
  title: 'Подключение аутентификатора — нашёл — верни',
  bodyClass: 'page--app',
  page: 'authenticator-setup',
  auth: true,
  content: `${appHeaderWide('dashboard')}
<main class="account-main">
  <div class="container-wide">
    <div class="account-head">
      <a class="account-head__back" href="profile-settings.html">${I.arrowLeft} Назад к настройкам</a>
      <h1>Подключение приложения-аутентификатора</h1>
      <p class="account-head__sub">Отсканируйте QR-код, затем подтвердите подключение кодом из приложения</p>
    </div>
    <section class="auth-setup-card">
      <div class="auth-setup-grid">
        <div class="auth-setup-col">
          <h3 class="setup-title">1. Установите приложение</h3>
          <p class="setup-text">Подойдёт Google Authenticator или Microsoft Authenticator.</p>
          <div class="setup-callout">${IN.phone}<div><b>Откройте приложение на телефоне</b><span>Нажмите «+» и добавьте аккаунт.</span></div></div>
          <h3 class="setup-title setup-title--gap">2. Отсканируйте QR-код</h3>
          <p class="setup-text">В приложении выберите сканирование QR-кода.</p>
          <div class="setup-qr">
            <div class="setup-qr__box"><img src="assets/img/qr-sample.png" alt="QR-код для привязки аккаунта" width="220" height="220"></div>
            <span class="setup-qr__caption">QR-код привязки аккаунта</span>
          </div>
          <p class="setup-text setup-text--small">Не сканируется? Введите ключ вручную:</p>
          <div class="secret-box"><span class="secret-box__key">ABCD EFGH IJKL MNOP</span><button class="secret-box__copy" type="button" data-copy="ABCD EFGH IJKL MNOP">Скопировать</button></div>
        </div>
        <span class="auth-setup-divider" aria-hidden="true"></span>
        <div class="auth-setup-col">
          <h3 class="setup-title">3. Подтвердите подключение</h3>
          <p class="setup-text">Введите текущий 6-значный код из приложения.</p>
          <div class="setup-callout setup-callout--important">${IN.warning}<div><b>Важно</b><span>Код автоматически обновляется примерно каждые 30 секунд.</span></div></div>
          <form class="form auth-setup-form" data-form="authenticator" novalidate>
            <div class="field field--code">
              <span class="field__label">Код из приложения</span>
              <div class="code-inputs" data-code-inputs>
                ${[1, 2, 3, 4, 5, 6].map((n) => `<input class="code-cell" type="text" inputmode="numeric" maxlength="1" placeholder="•" autocomplete="one-time-code" aria-label="Цифра ${n}" data-code-cell>`).join('')}
              </div>
            </div>
            <p class="setup-text setup-text--small">Защита включится только после проверки кода.</p>
            <button class="btn btn--dark btn--block setup-submit" type="submit">Подтвердить и включить защиту</button>
            <p class="setup-text setup-text--small setup-text--center">После подключения сохраните резервные коды для восстановления доступа.</p>
          </form>
          <a class="btn btn--light btn--block setup-cancel" href="profile-settings.html">Отмена</a>
        </div>
      </div>
    </section>
  </div>
</main>`,
}));

writeFileSync(join(root, 'backup-codes.html'), page({
  title: 'Резервные коды — нашёл — верни',
  bodyClass: 'page--app',
  page: 'backup-codes',
  auth: true,
  content: `${appHeaderWide('dashboard')}
<main class="account-main">
  <div class="container-wide">
    <div class="account-head">
      <a class="account-head__back" href="profile-settings.html">${I.arrowLeft} К настройкам профиля</a>
      <h1>Двухфакторная защита включена</h1>
      <p class="account-head__sub">При входе теперь понадобится код из приложения-аутентификатора</p>
    </div>
    <section class="account-panel account-panel--wide backup-panel">
      <div class="backup-badge">${I.check}</div>
      <h2 class="backup-title">Приложение подключено</h2>
      <p class="backup-text">Сохраните резервные коды на случай потери телефона.</p>
      <div class="backup-box">
        <div class="backup-box__label">Резервные коды</div>
        <div class="backup-codes" data-backup-codes>AB7K-29LM QP4D-83RT MN6X-51ZA</div>
        <div class="backup-box__hint">Каждый код можно использовать только один раз.</div>
        <div class="backup-box__hint">Храните их в безопасном месте и не передавайте другим.</div>
      </div>
      <div class="backup-actions">
        <button class="btn btn--light btn--outline-soft" type="button" data-download-codes>${IN.download} Скачать коды</button>
        <button class="btn btn--light btn--outline-soft" type="button" data-copy="AB7K-29LM QP4D-83RT MN6X-51ZA">${IN.copy} Скопировать</button>
        <a class="btn btn--dark" href="profile-settings.html">Готово</a>
      </div>
      <p class="backup-note">Резервные коды показываются только при подключении.</p>
    </section>
  </div>
</main>`,
}));

/* ==========================================================================
   ЮРИДИЧЕСКИЕ СТРАНИЦЫ
   Фрагменты лежат в tools/legal/*.html (конвертация из PDF).
   ========================================================================== */
const legalOffer = readFileSync(join(root, 'tools', 'legal', 'offer.html'), 'utf8');
const legalPrivacy = readFileSync(join(root, 'tools', 'legal', 'privacy.html'), 'utf8');

writeFileSync(join(root, 'offer.html'), page({
  title: 'Публичная оферта — нашёл — верни',
  desc: 'Публичная оферта и правила использования сервиса «нашёл — верни». Редакция от 25 декабря 2026 года.',
  bodyClass: 'page--legal',
  page: 'offer',
  content: `${publicHeader()}
<main class="legal-page">
${legalOffer}
</main>
${legalFooter()}`,
}));

writeFileSync(join(root, 'privacy.html'), page({
  title: 'Политика конфиденциальности — нашёл — верни',
  desc: 'Политика конфиденциальности и обработки персональных данных сервиса «нашёл — верни». Редакция от 26 декабря 2026 года.',
  bodyClass: 'page--legal',
  page: 'privacy',
  content: `${publicHeader()}
<main class="legal-page">
${legalPrivacy}
</main>
${legalFooter()}`,
}));

console.log('Готово: HTML-страницы собраны в', root);

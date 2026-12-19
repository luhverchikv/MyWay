(() => {
  'use strict';

  const WEBSITE_ID = '097f5f2c-fc93-42af-ae47-64c47e6e78e5';
  const TRACKER_URL = 'https://cloud.umami.is/script.js';
  const STORAGE_KEY = 'myway_privacy_choice';
  const CONSENT_MONTHS = 6;

  const PAGE_INFO = {
    '/': { title: 'Путь к себе — колесо жизненного баланса' },
    '/guide.html': { title: 'Как пользоваться колесом жизненного баланса — Путь к себе' },
    '/about.html': { title: 'О проекте и политика конфиденциальности — Путь к себе' }
  };

  const ALLOWED_EVENTS = new Set([
    'sphere_select',
    'sphere_deselect',
    'rating_complete',
    'plan_interaction',
    'export_png',
    'print_result'
  ]);

  const banner = document.getElementById('privacy-banner');
  const settingsLinks = document.querySelectorAll('[data-open-privacy-settings]');
  let currentChoice = null;
  let trackerScript = null;
  let pageViewSent = false;

  function getPagePath() {
    const path = window.location.pathname;
    if (path === '/' || path.endsWith('/index.html')) return '/';
    if (path.endsWith('/guide.html')) return '/guide.html';
    if (path.endsWith('/about.html')) return '/about.html';
    return null;
  }

  function getPageInfo() {
    const path = getPagePath();
    return path ? { path, ...PAGE_INFO[path] } : null;
  }

  function addSixMonths(date) {
    const result = new Date(date.getTime());
    const day = result.getDate();
    result.setDate(1);
    result.setMonth(result.getMonth() + CONSENT_MONTHS);
    const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
    result.setDate(Math.min(day, lastDay));
    return result.getTime();
  }

  function readStoredChoice() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;

      const saved = JSON.parse(raw);
      const validChoice = saved && (saved.choice === 'accepted' || saved.choice === 'rejected');
      const validExpiry = saved && Number.isFinite(saved.expiresAt) && saved.expiresAt > Date.now();

      if (!validChoice || !validExpiry) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }

      return saved.choice;
    } catch (error) {
      // Если localStorage недоступен, аналитика остаётся выключенной до явного выбора.
      return null;
    }
  }

  function saveChoice(choice) {
    currentChoice = choice;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        choice,
        expiresAt: addSixMonths(new Date())
      }));
    } catch (error) {
      // Выбор действует до закрытия страницы, даже если браузер запрещает localStorage.
    }
  }

  function hasConsent() {
    return currentChoice === 'accepted';
  }

  function beforeSend(type, payload) {
    if (!hasConsent() || !payload || payload.website !== WEBSITE_ID) return false;

    const page = getPageInfo();
    if (!page) return false;

    // Разрешаем только статический адрес страницы, статический заголовок и имя события.
    // URL-параметры, referrer, IP-поля, язык, экран, браузер и event data не пропускаются.
    const cleanPayload = {
      website: WEBSITE_ID,
      url: page.path,
      title: page.title
    };

    if (payload.name !== undefined) {
      if (typeof payload.name !== 'string' || !ALLOWED_EVENTS.has(payload.name)) return false;
      cleanPayload.name = payload.name;
    }

    return cleanPayload;
  }

  // Umami вызывает этот обработчик непосредственно перед отправкой каждого события.
  window.mywayBeforeSend = beforeSend;

  function sendPageView() {
    if (pageViewSent || !hasConsent() || !window.umami || typeof window.umami.track !== 'function') return;

    const page = getPageInfo();
    if (!page) return;

    pageViewSent = true;
    window.umami.track({
      website: WEBSITE_ID,
      url: page.path,
      title: page.title
    });
  }

  function loadAnalytics() {
    if (!hasConsent() || trackerScript || (window.umami && typeof window.umami.track === 'function')) {
      sendPageView();
      return;
    }

    const script = document.createElement('script');
    script.src = TRACKER_URL;
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.dataset.websiteId = WEBSITE_ID;
    script.dataset.autoTrack = 'false';
    script.dataset.domains = 'myway.guru';
    script.dataset.beforeSend = 'mywayBeforeSend';
    script.dataset.excludeSearch = 'true';
    script.dataset.excludeHash = 'true';
    script.dataset.doNotTrack = 'true';
    script.dataset.fetchCredentials = 'omit';

    script.onload = () => {
      if (hasConsent()) sendPageView();
      else stopAnalytics();
    };

    script.onerror = () => {
      script.remove();
      if (trackerScript === script) trackerScript = null;
    };

    trackerScript = script;
    document.head.appendChild(script);
  }

  function stopAnalytics() {
    if (trackerScript) {
      trackerScript.remove();
      trackerScript = null;
    }

    // При data-auto-track=false трекер не регистрирует автоматические события.
    // Удаляем публичный API и дополнительно блокируем отправку в beforeSend.
    try {
      delete window.umami;
    } catch (error) {
      window.umami = undefined;
    }
  }

  function choose(choice) {
    saveChoice(choice);

    if (choice === 'accepted') loadAnalytics();
    else stopAnalytics();

    if (banner) banner.hidden = true;
  }

  function openSettings(event) {
    if (event) event.preventDefault();
    if (!banner) return;
    banner.hidden = false;
    const firstButton = banner.querySelector('button');
    if (firstButton) firstButton.focus();
  }

  if (banner) {
    banner.querySelectorAll('[data-consent]').forEach(button => {
      button.addEventListener('click', () => {
        const choice = button.dataset.consent;
        if (choice === 'accepted' || choice === 'rejected') choose(choice);
      });
    });
  }

  settingsLinks.forEach(link => link.addEventListener('click', openSettings));

  currentChoice = readStoredChoice();

  if (currentChoice === 'accepted') {
    loadAnalytics();
  } else if (banner) {
    banner.hidden = false;
  }

  // Единственная публичная функция для разрешённых событий проекта.
  window.mywayAnalytics = {
    track(eventName) {
      if (!hasConsent() || !ALLOWED_EVENTS.has(eventName)) return;
      if (!window.umami || typeof window.umami.track !== 'function') return;

      const page = getPageInfo();
      if (!page) return;

      window.umami.track({
        website: WEBSITE_ID,
        url: page.path,
        title: page.title,
        name: eventName
      });
    }
  };
})();

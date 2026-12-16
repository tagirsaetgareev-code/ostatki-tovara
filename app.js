(() => {
  'use strict';

  const STORAGE_KEY = 'ostatki_tovara_v1';

  const DEFAULT_SETTINGS = {
    targetDays: 30,
    urgentDays: 14,
  };

  // Выдуманные тестовые товары для проверки дашборда и расчётов
  const DEMO_PRODUCTS = [
    {
      id: 'demo-1',
      name: 'Увлажнитель воздуха ультразвуковой 4 л (белый)',
      barcode: '4680123450011',
      ozonSku: 'OZ-HUM-400W',
      wbSku: 'WB-18492011',
      ffStock: 145,
      warehouses: [
        { id: 'w-101', platform: 'ozon', name: 'Хоругвино (Москва)', inSale: 28, inTransit: 0, inAcceptance: 15, toClient: 18, fromClient: 2, dailySales: 6.2 },
        { id: 'w-102', platform: 'ozon', name: 'Санкт-Петербург РФЦ', inSale: 42, inTransit: 20, inAcceptance: 0, toClient: 9, fromClient: 1, dailySales: 3.0 },
        { id: 'w-103', platform: 'wb', name: 'Коледино (Москва)', inSale: 34, inTransit: 0, inAcceptance: 0, toClient: 14, fromClient: 3, dailySales: 5.5 },
        { id: 'w-104', platform: 'wb', name: 'Казань', inSale: 51, inTransit: 0, inAcceptance: 0, toClient: 6, fromClient: 0, dailySales: 2.1 },
      ],
    },
    {
      id: 'demo-2',
      name: 'Повербанк 20 000 мАч с быстрой зарядкой 22.5 Вт',
      barcode: '4680123450028',
      ozonSku: 'OZ-PB-20K',
      wbSku: 'WB-18492044',
      ffStock: 60,
      warehouses: [
        { id: 'w-201', platform: 'ozon', name: 'Пушкино-2 (Москва)', inSale: 19, inTransit: 0, inAcceptance: 10, toClient: 15, fromClient: 1, dailySales: 5.0 },
        { id: 'w-202', platform: 'ozon', name: 'Ростов-на-Дону', inSale: 12, inTransit: 0, inAcceptance: 0, toClient: 7, fromClient: 0, dailySales: 2.4 },
        { id: 'w-203', platform: 'wb', name: 'Электросталь', inSale: 25, inTransit: 30, inAcceptance: 0, toClient: 21, fromClient: 4, dailySales: 6.8 },
      ],
    },
    {
      id: 'demo-3',
      name: 'Сетевой фильтр с 4 розетками и USB-C (2 м)',
      barcode: '4680123450035',
      ozonSku: 'OZ-PWR-4USB',
      wbSku: 'WB-18492089',
      ffStock: 310,
      warehouses: [
        { id: 'w-301', platform: 'ozon', name: 'Хоругвино (Москва)', inSale: 120, inTransit: 0, inAcceptance: 0, toClient: 12, fromClient: 1, dailySales: 4.1 },
        { id: 'w-302', platform: 'wb', name: 'Коледино (Москва)', inSale: 95, inTransit: 40, inAcceptance: 0, toClient: 13, fromClient: 2, dailySales: 4.5 },
        { id: 'w-303', platform: 'wb', name: 'Екатеринбург', inSale: 22, inTransit: 0, inAcceptance: 0, toClient: 8, fromClient: 1, dailySales: 3.2 },
      ],
    },
    {
      id: 'demo-4',
      name: 'Настольная LED-лампа складная с беспроводной зарядкой',
      barcode: '4680123450042',
      ozonSku: 'OZ-LAMP-QI',
      wbSku: '',
      ffStock: 90,
      warehouses: [
        { id: 'w-401', platform: 'ozon', name: 'Хоругвино (Москва)', inSale: 64, inTransit: 0, inAcceptance: 25, toClient: 9, fromClient: 1, dailySales: 2.8 },
        { id: 'w-402', platform: 'ozon', name: 'Екатеринбург РФЦ', inSale: 14, inTransit: 0, inAcceptance: 0, toClient: 5, fromClient: 0, dailySales: 1.9 },
      ],
    },
    {
      id: 'demo-5',
      name: 'Ручной отпариватель дорожный 1500 Вт',
      barcode: '4680123450059',
      ozonSku: 'OZ-STM-1500',
      wbSku: 'WB-18492150',
      ffStock: 25,
      warehouses: [
        { id: 'w-501', platform: 'ozon', name: 'Санкт-Петербург РФЦ', inSale: 16, inTransit: 0, inAcceptance: 12, toClient: 11, fromClient: 2, dailySales: 3.6 },
        { id: 'w-502', platform: 'wb', name: 'Краснодар', inSale: 18, inTransit: 0, inAcceptance: 0, toClient: 10, fromClient: 2, dailySales: 3.0 },
      ],
    },
    {
      id: 'demo-6',
      name: 'Кухонные электронные весы до 10 кг (нержавеющая сталь)',
      barcode: '4680123450066',
      ozonSku: 'OZ-SCL-10KG',
      wbSku: 'WB-18492203',
      ffStock: 240,
      warehouses: [
        { id: 'w-601', platform: 'ozon', name: 'Хоругвино (Москва)', inSale: 110, inTransit: 0, inAcceptance: 0, toClient: 8, fromClient: 1, dailySales: 3.0 },
        { id: 'w-602', platform: 'wb', name: 'Коледино (Москва)', inSale: 140, inTransit: 0, inAcceptance: 0, toClient: 11, fromClient: 1, dailySales: 3.5 },
      ],
    },
  ];

  const state = {
    products: [],
    settings: { ...DEFAULT_SETTINGS },
    updatedAt: null,
    isDemo: true,
    sourceLabel: 'Тестовые данные',
    ui: {
      dispatchPlatform: 'all',
      statusFilter: 'all',
      onlyReplenish: false,
      search: '',
      activeDetailId: null,
    },
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInt(num) {
    return Math.round(Number(num) || 0).toLocaleString('ru-RU');
  }

  function formatDecimal(num) {
    const val = Number(num) || 0;
    return val.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function uid(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  let toastTimer = null;
  function showToast(message) {
    const el = $('toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  // Persistence
  function saveState() {
    const payload = {
      version: 1,
      updatedAt: state.updatedAt,
      isDemo: state.isDemo,
      sourceLabel: state.sourceLabel,
      settings: state.settings,
      products: state.products,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      showToast('Не удалось сохранить в браузер: проверьте свободное место');
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.products)) {
          state.products = parsed.products.map(normalizeProduct);
          state.settings = {
            targetDays: clampInt(parsed.settings?.targetDays, 7, 120, DEFAULT_SETTINGS.targetDays),
            urgentDays: clampInt(parsed.settings?.urgentDays, 1, 60, DEFAULT_SETTINGS.urgentDays),
          };
          state.updatedAt = parsed.updatedAt || new Date().toISOString();
          state.isDemo = Boolean(parsed.isDemo);
          state.sourceLabel = parsed.sourceLabel || (state.isDemo ? 'Тестовые данные' : 'Ваши данные (в браузере)');
          return;
        }
      }
    } catch (_) {
      // ignore corrupted storage and fall back to demo
    }

    // Первый запуск: загружаем выдуманный тестовый набор
    state.products = DEMO_PRODUCTS.map((p) => normalizeProduct(JSON.parse(JSON.stringify(p))));
    state.settings = { ...DEFAULT_SETTINGS };
    state.updatedAt = new Date().toISOString();
    state.isDemo = true;
    state.sourceLabel = 'Тестовые данные';
    saveState();
  }

  async function syncFromFeed(force = false) {
    const banner = $('syncBanner');
    try {
      const res = await fetch('./data.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const feed = await res.json();
      if (!feed || !Array.isArray(feed.products) || feed.products.length === 0) {
        throw new Error('Пустой data.json');
      }

      if (banner) banner.hidden = true;

      // Обновляем автоматически, если не было ручных правок в браузере, или если пользователь нажал «Обновить из data.json»
      if (force || state.isDemo) {
        state.products = feed.products.map(normalizeProduct);
        state.updatedAt = feed.updatedAt || new Date().toISOString();
        state.isDemo = true;
        state.sourceLabel = feed.source || 'Google Таблица (автообновление)';
        saveState();
        render();
        if (force) showToast('Данные обновлены из Google Таблицы');
      }
    } catch (_) {
      if (banner) {
        banner.textContent = 'Не удалось загрузить свежий data.json — показываем сохранённые в браузере данные.';
        banner.hidden = false;
      }
      if (force) showToast('Не удалось загрузить data.json — оставили текущие данные');
    }
  }

  function clampInt(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  function normalizeWarehouse(w) {
    return {
      id: String(w.id || uid('w')),
      platform: w.platform === 'wb' ? 'wb' : 'ozon',
      name: String(w.name || 'Склад').trim(),
      inSale: Math.max(0, Math.round(Number(w.inSale) || 0)),
      inTransit: Math.max(0, Math.round(Number(w.inTransit) || 0)),
      inAcceptance: Math.max(0, Math.round(Number(w.inAcceptance) || 0)),
      toClient: Math.max(0, Math.round(Number(w.toClient) || 0)),
      fromClient: Math.max(0, Math.round(Number(w.fromClient) || 0)),
      dailySales: Math.max(0, Number(w.dailySales) || 0),
    };
  }

  function normalizeProduct(p) {
    return {
      id: String(p.id || uid('prod')),
      name: String(p.name || 'Без названия').trim(),
      barcode: String(p.barcode || '').trim(),
      ozonSku: String(p.ozonSku || '').trim(),
      wbSku: String(p.wbSku || '').trim(),
      ffStock: Math.max(0, Math.round(Number(p.ffStock) || 0)),
      warehouses: Array.isArray(p.warehouses) ? p.warehouses.map(normalizeWarehouse) : [],
    };
  }

  // Analytics & calculations
  function analyzeWarehouse(w) {
    const effective = w.inSale + w.inTransit + w.inAcceptance;
    const daysLeft = w.dailySales > 0 ? Math.floor(effective / w.dailySales) : null;
    const targetQty = Math.ceil(w.dailySales * state.settings.targetDays);
    const needToShip = w.dailySales > 0 ? Math.max(0, targetQty - effective) : 0;
    const isUrgent = w.dailySales > 0 && daysLeft !== null && daysLeft < state.settings.urgentDays && needToShip > 0;
    return {
      ...w,
      effective,
      daysLeft,
      targetQty,
      needToShip,
      isUrgent,
    };
  }

  function analyzeProduct(product) {
    const warehouses = product.warehouses.map(analyzeWarehouse);
    let ozonInSale = 0, ozonInTransit = 0, ozonInAcceptance = 0, ozonSales = 0;
    let wbInSale = 0, wbInTransit = 0, wbInAcceptance = 0, wbSales = 0;
    let totalToClient = 0, totalFromClient = 0;

    for (const w of warehouses) {
      totalToClient += w.toClient;
      totalFromClient += w.fromClient;
      if (w.platform === 'ozon') {
        ozonInSale += w.inSale;
        ozonInTransit += w.inTransit;
        ozonInAcceptance += w.inAcceptance;
        ozonSales += w.dailySales;
      } else {
        wbInSale += w.inSale;
        wbInTransit += w.inTransit;
        wbInAcceptance += w.inAcceptance;
        wbSales += w.dailySales;
      }
    }

    const totalTransit = ozonInTransit + wbInTransit;
    const totalAcceptance = ozonInAcceptance + wbInAcceptance;
    const totalInTurnover =
      ozonInSale + wbInSale + totalTransit + totalAcceptance + totalToClient + totalFromClient + product.ffStock;

    const urgentWarehouses = warehouses
      .filter((w) => w.isUrgent)
      .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));

    const totalUrgentNeed = urgentWarehouses.reduce((sum, w) => sum + w.needToShip, 0);
    const ffShortage = Math.max(0, totalUrgentNeed - product.ffStock);

    const salesWarehouses = warehouses.filter((w) => w.daysLeft !== null);
    const minDaysLeft = salesWarehouses.length
      ? Math.min(...salesWarehouses.map((w) => w.daysLeft))
      : null;

    let status = 'ok';
    if (urgentWarehouses.length > 0) {
      status = ffShortage > 0 ? 'low-ff' : 'urgent';
    } else if (product.ffStock === 0 && (ozonSales + wbSales) > 0) {
      status = 'low-ff';
    }

    return {
      product,
      warehouses,
      ozonInSale,
      ozonInTransit,
      ozonInAcceptance,
      ozonSales,
      wbInSale,
      wbInTransit,
      wbInAcceptance,
      wbSales,
      totalTransit,
      totalAcceptance,
      totalToClient,
      totalFromClient,
      totalInTurnover,
      urgentWarehouses,
      totalUrgentNeed,
      ffShortage,
      minDaysLeft,
      status,
    };
  }

  // Rendering
  function render() {
    $('lastUpdatedText').textContent = formatDateTime(state.updatedAt);
    const badge = $('dataSourceBadge');
    badge.textContent = state.sourceLabel || (state.isDemo ? 'Тестовые данные' : 'Ваши данные (в браузере)');

    $('dispatchRuleSummary').textContent =
      `Показываем склады с запасом меньше ${state.settings.urgentDays} дней — считаем догрузку до ${state.settings.targetDays} дней продаж`;

    const analyzed = state.products.map(analyzeProduct);

    // 8 KPI totals
    let sumOzon = 0, sumWb = 0, sumTransit = 0, sumAcceptance = 0;
    let sumToClient = 0, sumFromClient = 0, sumFf = 0, sumTotal = 0;
    for (const a of analyzed) {
      sumOzon += a.ozonInSale;
      sumWb += a.wbInSale;
      sumTransit += a.totalTransit;
      sumAcceptance += a.totalAcceptance;
      sumToClient += a.totalToClient;
      sumFromClient += a.totalFromClient;
      sumFf += a.product.ffStock;
      sumTotal += a.totalInTurnover;
    }

    $('kpiTotal').textContent = formatInt(sumTotal);
    $('kpiTotalSub').textContent = `${analyzed.length} ${pluralize(analyzed.length, 'товар', 'товара', 'товаров')}`;
    $('kpiOzon').textContent = formatInt(sumOzon);
    $('kpiWb').textContent = formatInt(sumWb);
    $('kpiTransit').textContent = formatInt(sumTransit);
    $('kpiAcceptance').textContent = formatInt(sumAcceptance);
    $('kpiToClient').textContent = formatInt(sumToClient);
    $('kpiFromClient').textContent = formatInt(sumFromClient);
    $('kpiFf').textContent = formatInt(sumFf);

    const isEmpty = analyzed.length === 0;
    $('emptyState').hidden = !isEmpty;
    $('dispatchSection').hidden = isEmpty;
    $('productsSection').hidden = isEmpty;

    if (isEmpty) return;

    renderDispatch(analyzed);
    renderProducts(analyzed);
  }

  function pluralize(n, one, few, many) {
    const abs = Math.abs(n) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  function renderDispatch(analyzed) {
    const container = $('dispatchList');
    const platform = state.ui.dispatchPlatform;

    const tasks = [];
    for (const a of analyzed) {
      for (const w of a.urgentWarehouses) {
        if (platform !== 'all' && w.platform !== platform) continue;
        tasks.push({
          productId: a.product.id,
          productName: a.product.name,
          sku: w.platform === 'ozon' ? a.product.ozonSku : a.product.wbSku,
          ffStock: a.product.ffStock,
          totalProductNeed: a.totalUrgentNeed,
          ffShortage: a.ffShortage,
          warehouse: w,
        });
      }
    }

    tasks.sort((a, b) => (a.warehouse.daysLeft ?? 999) - (b.warehouse.daysLeft ?? 999));

    if (tasks.length === 0) {
      container.innerHTML = `
        <div class="dispatch-empty">
          Срочных догрузок по выбранной площадке нет — на всех складах запас от ${state.settings.urgentDays} дней и выше.
        </div>
      `;
      return;
    }

    container.innerHTML = tasks
      .map((t) => {
        const w = t.warehouse;
        const isCritical = w.daysLeft !== null && w.daysLeft <= 7;
        const platformLabel = w.platform === 'ozon' ? 'Ozon' : 'WB';
        const platformClass = w.platform === 'ozon' ? 'platform-ozon' : 'platform-wb';

        let ffText = '';
        let ffClass = 'ff-ok';
        if (t.ffStock >= t.totalProductNeed) {
          ffText = `На ФФ хватает (${formatInt(t.ffStock)} шт)`;
        } else if (t.ffStock > 0) {
          ffClass = 'ff-short';
          ffText = `На ФФ только ${formatInt(t.ffStock)} шт · закупить ${formatInt(t.ffShortage)} шт`;
        } else {
          ffClass = 'ff-short';
          ffText = `На ФФ пусто · закупить ${formatInt(t.ffShortage)} шт`;
        }

        const extraStockNote =
          w.inTransit > 0 || w.inAcceptance > 0
            ? ` (в пути ${w.inTransit}, в приёмке ${w.inAcceptance})`
            : '';

        return `
          <article class="dispatch-item ${isCritical ? 'is-critical' : ''}" data-open-product="${escapeHtml(t.productId)}" tabindex="0" role="button">
            <div class="dispatch-top">
              <span class="platform-badge ${platformClass}">${platformLabel}</span>
              <span class="days-badge ${isCritical ? 'days-urgent' : 'days-warn'}">Хватит на ${w.daysLeft} дн.</span>
            </div>
            <div class="dispatch-product">${escapeHtml(t.productName)}</div>
            <div class="dispatch-warehouse">
              Склад: <strong>${escapeHtml(w.name)}</strong><br>
              В продаже: ${formatInt(w.inSale)} шт${escapeHtml(extraStockNote)} · ${formatDecimal(w.dailySales)} шт/день
            </div>
            <div class="dispatch-action-row">
              <span class="dispatch-qty">Догрузить ${formatInt(w.needToShip)} шт</span>
              <span class="dispatch-ff-note ${ffClass}">${ffText}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function filterProducts(analyzed) {
    const q = state.ui.search.trim().toLowerCase();
    return analyzed.filter((a) => {
      if (state.ui.onlyReplenish && a.totalUrgentNeed === 0) return false;

      if (state.ui.statusFilter === 'urgent' && a.urgentWarehouses.length === 0) return false;
      if (state.ui.statusFilter === 'low-ff' && a.ffShortage === 0 && !(a.product.ffStock === 0 && (a.ozonSales + a.wbSales) > 0)) return false;
      if (state.ui.statusFilter === 'ok' && a.status !== 'ok') return false;

      if (q) {
        const hay = [
          a.product.name,
          a.product.barcode,
          a.product.ozonSku,
          a.product.wbSku,
          ...a.warehouses.map((w) => w.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }

  function renderRecommendationBadge(a) {
    if (a.totalUrgentNeed === 0) {
      return `<span class="rec-badge rec-ok">В норме</span>`;
    }
    const base = `Догрузить ${formatInt(a.totalUrgentNeed)} шт (${a.urgentWarehouses.length} ${pluralize(a.urgentWarehouses.length, 'склад', 'склада', 'складов')})`;
    if (a.ffShortage > 0) {
      return `<span class="rec-badge rec-warn">${base} · докупить ${formatInt(a.ffShortage)} шт</span>`;
    }
    return `<span class="rec-badge rec-urgent">${base}</span>`;
  }

  function renderProducts(analyzed) {
    const filtered = filterProducts(analyzed);
    const tbody = $('productsTableBody');
    const mobileWrap = $('productsMobileCards');
    const noResults = $('noSearchResults');

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      mobileWrap.innerHTML = '';
      noResults.hidden = false;
      return;
    }

    noResults.hidden = true;

    tbody.innerHTML = filtered
      .map((a) => {
        const p = a.product;
        const codes = [];
        if (p.barcode) codes.push(`<span class="code-chip">ШК ${escapeHtml(p.barcode)}</span>`);
        if (p.ozonSku) codes.push(`<span class="code-chip">Ozon: ${escapeHtml(p.ozonSku)}</span>`);
        if (p.wbSku) codes.push(`<span class="code-chip">WB: ${escapeHtml(p.wbSku)}</span>`);

        const ozonTotal = a.ozonInSale + a.ozonInTransit + a.ozonInAcceptance;
        const wbTotal = a.wbInSale + a.wbInTransit + a.wbInAcceptance;

        const ozonCell = ozonTotal > 0 || p.ozonSku
          ? `<div class="stock-main">${formatInt(a.ozonInSale)}</div><div class="stock-sub">${a.ozonInTransit} путь / ${a.ozonInAcceptance} приём</div>`
          : `<div class="stock-sub">—</div>`;

        const wbCell = wbTotal > 0 || p.wbSku
          ? `<div class="stock-main">${formatInt(a.wbInSale)}</div><div class="stock-sub">${a.wbInTransit} путь / ${a.wbInAcceptance} приём</div>`
          : `<div class="stock-sub">—</div>`;

        const minDaysHtml = a.minDaysLeft === null
          ? '—'
          : `<span class="days-badge ${a.minDaysLeft <= 7 ? 'days-urgent' : a.minDaysLeft < state.settings.urgentDays ? 'days-warn' : 'days-ok'}">${a.minDaysLeft} дн.</span>`;

        return `
          <tr data-open-product="${escapeHtml(p.id)}" tabindex="0">
            <td>
              <div class="prod-name">${escapeHtml(p.name)}</div>
              <div class="prod-codes">${codes.join('')}</div>
            </td>
            <td class="num">${ozonCell}</td>
            <td class="num">${wbCell}</td>
            <td class="num">
              <div class="stock-main">${formatInt(a.totalToClient)}</div>
              <div class="stock-sub">от клиента: ${formatInt(a.totalFromClient)}</div>
            </td>
            <td class="num">
              <div class="ff-cell-value ${a.ffShortage > 0 ? 'is-short' : ''}">${formatInt(p.ffStock)} шт</div>
              <div class="stock-sub">общий остаток</div>
            </td>
            <td class="num">
              <div class="stock-main">${formatDecimal(a.ozonSales + a.wbSales)}</div>
              <div class="stock-sub">Ozon ${formatDecimal(a.ozonSales)} / WB ${formatDecimal(a.wbSales)}</div>
            </td>
            <td class="num">${minDaysHtml}</td>
            <td>${renderRecommendationBadge(a)}</td>
          </tr>
        `;
      })
      .join('');

    mobileWrap.innerHTML = filtered
      .map((a) => {
        const p = a.product;
        const codes = [];
        if (p.barcode) codes.push(`<span class="code-chip">ШК ${escapeHtml(p.barcode)}</span>`);
        if (p.ozonSku) codes.push(`<span class="code-chip">Ozon: ${escapeHtml(p.ozonSku)}</span>`);
        if (p.wbSku) codes.push(`<span class="code-chip">WB: ${escapeHtml(p.wbSku)}</span>`);

        const minDaysHtml = a.minDaysLeft === null
          ? ''
          : `<span class="days-badge ${a.minDaysLeft <= 7 ? 'days-urgent' : a.minDaysLeft < state.settings.urgentDays ? 'days-warn' : 'days-ok'}">мин. ${a.minDaysLeft} дн.</span>`;

        return `
          <article class="m-card" data-open-product="${escapeHtml(p.id)}" tabindex="0" role="button">
            <div class="m-card-head">
              <div>
                <div class="prod-name">${escapeHtml(p.name)}</div>
                <div class="prod-codes">${codes.join('')}</div>
              </div>
              ${minDaysHtml}
            </div>
            <div class="m-card-metrics">
              <div>
                <div class="m-metric-label">Ozon</div>
                <div class="m-metric-val">${formatInt(a.ozonInSale)}</div>
                <div class="m-metric-sub">+${a.ozonInTransit} путь / +${a.ozonInAcceptance} приём</div>
              </div>
              <div>
                <div class="m-metric-label">WB</div>
                <div class="m-metric-val">${formatInt(a.wbInSale)}</div>
                <div class="m-metric-sub">+${a.wbInTransit} путь / +${a.wbInAcceptance} приём</div>
              </div>
              <div>
                <div class="m-metric-label">Склад ФФ</div>
                <div class="m-metric-val ff-cell-value ${a.ffShortage > 0 ? 'is-short' : ''}">${formatInt(p.ffStock)} шт</div>
                <div class="m-metric-sub">${formatDecimal(a.ozonSales + a.wbSales)} шт/день</div>
              </div>
            </div>
            <div class="m-card-foot">
              <div class="stock-sub" style="width:100%;margin-bottom:4px">
                К клиенту / ПВЗ: <strong>${formatInt(a.totalToClient)}</strong> шт · От клиента: <strong>${formatInt(a.totalFromClient)}</strong> шт
              </div>
              ${renderRecommendationBadge(a)}
              <span class="stock-sub">Подробнее</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // Detail modal
  function openDetailModal(productId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) return;

    state.ui.activeDetailId = productId;
    const a = analyzeProduct(product);

    $('detailModalTitle').textContent = product.name;
    const codeParts = [];
    if (product.barcode) codeParts.push(`Баркод: ${product.barcode}`);
    if (product.ozonSku) codeParts.push(`Ozon: ${product.ozonSku}`);
    if (product.wbSku) codeParts.push(`WB: ${product.wbSku}`);
    $('detailModalCodes').textContent = codeParts.join('  |  ') || 'Коды не указаны';

    let ffBanner = '';
    if (a.ffShortage > 0) {
      ffBanner = `
        <div class="ff-alert-banner ff-alert-warn">
          На складе ФФ сейчас ${formatInt(product.ffStock)} шт, а на склады Ozon и WB суммарно нужно догрузить ${formatInt(a.totalUrgentNeed)} шт.
          Не хватает <strong>${formatInt(a.ffShortage)} шт</strong> — пора дозаказать у поставщика.
        </div>
      `;
    } else if (a.totalUrgentNeed > 0) {
      ffBanner = `
        <div class="ff-alert-banner ff-alert-ok">
          Общего остатка на складе ФФ (${formatInt(product.ffStock)} шт) хватает на все срочные догрузки (${formatInt(a.totalUrgentNeed)} шт).
        </div>
      `;
    }

    const whRows = a.warehouses.length
      ? a.warehouses
          .map((w) => {
            const platformBadge = w.platform === 'ozon'
              ? '<span class="platform-badge platform-ozon">Ozon</span>'
              : '<span class="platform-badge platform-wb">WB</span>';
            const daysText = w.daysLeft === null
              ? '—'
              : `<span class="days-badge ${w.daysLeft <= 7 ? 'days-urgent' : w.daysLeft < state.settings.urgentDays ? 'days-warn' : 'days-ok'}">${w.daysLeft} дн.</span>`;
            const shipText = w.isUrgent
              ? `<strong>${formatInt(w.needToShip)} шт</strong>`
              : '—';

            return `
              <tr>
                <td>${platformBadge}</td>
                <td><strong>${escapeHtml(w.name)}</strong></td>
                <td class="num">${formatInt(w.inSale)}</td>
                <td class="num">${formatInt(w.inTransit)}</td>
                <td class="num">${formatInt(w.inAcceptance)}</td>
                <td class="num">${formatInt(w.toClient)}</td>
                <td class="num">${formatInt(w.fromClient)}</td>
                <td class="num">${formatDecimal(w.dailySales)}</td>
                <td class="num">${daysText}</td>
                <td class="num">${shipText}</td>
              </tr>
            `;
          })
          .join('')
      : '<tr><td colspan="10" style="text-align:center;color:var(--ink-muted)">Склады пока не добавлены</td></tr>';

    $('detailModalBody').innerHTML = `
      <div class="detail-summary-grid">
        <div class="detail-stat">
          <div class="detail-stat-label">Всего в обороте</div>
          <div class="detail-stat-val">${formatInt(a.totalInTurnover)} шт</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">На складе ФФ (общий)</div>
          <div class="detail-stat-val">${formatInt(product.ffStock)} шт</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">К клиенту / от клиента</div>
          <div class="detail-stat-val">${formatInt(a.totalToClient)} / ${formatInt(a.totalFromClient)}</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Нужно догрузить</div>
          <div class="detail-stat-val">${formatInt(a.totalUrgentNeed)} шт</div>
        </div>
      </div>

      ${ffBanner}

      <div class="table-wrap" style="display:block">
        <table class="detail-table">
          <thead>
            <tr>
              <th>Площадка</th>
              <th>Склад</th>
              <th class="num">В продаже</th>
              <th class="num">В пути</th>
              <th class="num">В приёмке</th>
              <th class="num">К клиенту</th>
              <th class="num">От клиента</th>
              <th class="num">Прод/день</th>
              <th class="num">Запас</th>
              <th class="num">Догрузить</th>
            </tr>
          </thead>
          <tbody>${whRows}</tbody>
        </table>
      </div>
    `;

    $('deleteConfirmBox').hidden = true;
    $('btnDeleteProduct').hidden = false;
    $('detailModal').hidden = false;
  }

  // Add / Edit modal
  function createWarehouseRowEl(w = {}) {
    const row = document.createElement('div');
    row.className = 'wh-row';
    row.innerHTML = `
      <label>
        Площадка
        <select name="whPlatform">
          <option value="ozon" ${w.platform !== 'wb' ? 'selected' : ''}>Ozon</option>
          <option value="wb" ${w.platform === 'wb' ? 'selected' : ''}>WB</option>
        </select>
      </label>
      <label>
        Склад
        <input type="text" name="whName" required placeholder="Хоругвино / Коледино" value="${escapeHtml(w.name || '')}">
      </label>
      <label>
        В продаже
        <input type="number" name="whInSale" min="0" step="1" value="${w.inSale ?? 0}">
      </label>
      <label>
        В пути
        <input type="number" name="whInTransit" min="0" step="1" value="${w.inTransit ?? 0}">
      </label>
      <label>
        В приёмке
        <input type="number" name="whInAcceptance" min="0" step="1" value="${w.inAcceptance ?? 0}">
      </label>
      <label>
        К клиенту
        <input type="number" name="whToClient" min="0" step="1" value="${w.toClient ?? 0}">
      </label>
      <label>
        От клиента
        <input type="number" name="whFromClient" min="0" step="1" value="${w.fromClient ?? 0}">
      </label>
      <label>
        Прод/день
        <input type="number" name="whDailySales" min="0" step="0.1" value="${w.dailySales ?? 0}">
      </label>
      <button type="button" class="wh-remove-btn" title="Удалить склад" aria-label="Удалить склад">✕</button>
    `;
    row.querySelector('.wh-remove-btn').addEventListener('click', () => {
      row.remove();
    });
    return row;
  }

  function openEditModal(product = null) {
    $('editModalTitle').textContent = product ? 'Редактировать товар' : 'Добавить товар';
    $('fieldId').value = product ? product.id : '';
    $('fieldName').value = product ? product.name : '';
    $('fieldBarcode').value = product ? product.barcode : '';
    $('fieldFfStock').value = product ? product.ffStock : 0;
    $('fieldOzonSku').value = product ? product.ozonSku : '';
    $('fieldWbSku').value = product ? product.wbSku : '';

    const rowsWrap = $('warehousesRows');
    rowsWrap.innerHTML = '';
    if (product && product.warehouses.length > 0) {
      for (const w of product.warehouses) {
        rowsWrap.appendChild(createWarehouseRowEl(w));
      }
    } else {
      rowsWrap.appendChild(createWarehouseRowEl({ platform: 'ozon', name: 'Хоругвино (Москва)', inSale: 20, inTransit: 0, inAcceptance: 0, dailySales: 3 }));
    }

    $('editModal').hidden = false;
    $('fieldName').focus();
  }

  function handleProductFormSubmit(e) {
    e.preventDefault();
    const id = $('fieldId').value.trim();
    const whEls = Array.from($('warehousesRows').querySelectorAll('.wh-row'));
    const warehouses = whEls.map((row) =>
      normalizeWarehouse({
        platform: row.querySelector('[name="whPlatform"]').value,
        name: row.querySelector('[name="whName"]').value,
        inSale: row.querySelector('[name="whInSale"]').value,
        inTransit: row.querySelector('[name="whInTransit"]').value,
        inAcceptance: row.querySelector('[name="whInAcceptance"]').value,
        toClient: row.querySelector('[name="whToClient"]').value,
        fromClient: row.querySelector('[name="whFromClient"]').value,
        dailySales: row.querySelector('[name="whDailySales"]').value,
      })
    );

    const productData = normalizeProduct({
      id: id || uid('prod'),
      name: $('fieldName').value,
      barcode: $('fieldBarcode').value,
      ozonSku: $('fieldOzonSku').value,
      wbSku: $('fieldWbSku').value,
      ffStock: $('fieldFfStock').value,
      warehouses,
    });

    if (id) {
      const idx = state.products.findIndex((p) => p.id === id);
      if (idx !== -1) state.products[idx] = productData;
      showToast('Изменения сохранены');
    } else {
      state.products.unshift(productData);
      showToast('Товар добавлен');
    }

    state.updatedAt = new Date().toISOString();
    state.isDemo = false;
    state.sourceLabel = 'Ваши данные (в браузере)';
    saveState();
    $('editModal').hidden = true;
    render();
  }

  // Export & Import JSON backup
  function exportBackup() {
    const payload = {
      version: 1,
      updatedAt: state.updatedAt || new Date().toISOString(),
      settings: state.settings,
      products: state.products,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const datePart = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `ostatki-tovara-backup-${datePart}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Копия данных скачана');
  }

  function importBackupFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || !Array.isArray(parsed.products)) {
          throw new Error('Неверный формат файла');
        }
        state.products = parsed.products.map(normalizeProduct);
        if (parsed.settings) {
          state.settings = {
            targetDays: clampInt(parsed.settings.targetDays, 7, 120, DEFAULT_SETTINGS.targetDays),
            urgentDays: clampInt(parsed.settings.urgentDays, 1, 60, DEFAULT_SETTINGS.urgentDays),
          };
        }
        state.updatedAt = parsed.updatedAt || new Date().toISOString();
        state.isDemo = false;
        saveState();
        render();
        showToast(`Загружено товаров: ${state.products.length}`);
      } catch (err) {
        showToast('Не удалось прочитать файл: выберите корректную копию JSON');
      }
    };
    reader.readAsText(file);
  }

  // Event bindings
  function bindEvents() {
    // Top actions
    $('btnAddProduct').addEventListener('click', () => openEditModal(null));
    $('btnAddProductEmpty').addEventListener('click', () => openEditModal(null));

    $('btnLoadDemoEmpty').addEventListener('click', () => {
      state.products = DEMO_PRODUCTS.map((p) => normalizeProduct(JSON.parse(JSON.stringify(p))));
      state.updatedAt = new Date().toISOString();
      state.isDemo = true;
      saveState();
      render();
      showToast('Загружены 6 тестовых товаров');
    });

    $('btnImportEmpty').addEventListener('click', () => $('inputImportJson').click());

    $('btnExportJson').addEventListener('click', exportBackup);
    $('inputImportJson').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      importBackupFile(file);
      e.target.value = '';
    });

    // Settings modal
    $('btnSettings').addEventListener('click', () => {
      $('settingTargetDays').value = state.settings.targetDays;
      $('settingUrgentDays').value = state.settings.urgentDays;
      $('settingsModal').hidden = false;
    });

    $('settingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.targetDays = clampInt($('settingTargetDays').value, 7, 120, DEFAULT_SETTINGS.targetDays);
      state.settings.urgentDays = clampInt($('settingUrgentDays').value, 1, 60, DEFAULT_SETTINGS.urgentDays);
      saveState();
      $('settingsModal').hidden = true;
      render();
      showToast('Настройки расчёта обновлены');
    });

    $('btnResetSettings').addEventListener('click', () => {
      state.settings = { ...DEFAULT_SETTINGS };
      $('settingTargetDays').value = state.settings.targetDays;
      $('settingUrgentDays').value = state.settings.urgentDays;
      saveState();
      render();
      showToast('Настройки сброшены по умолчанию');
    });

    $('btnSyncFromFeed').addEventListener('click', () => {
      $('settingsModal').hidden = true;
      syncFromFeed(true);
    });

    $('btnRestoreDemo').addEventListener('click', () => {
      state.products = DEMO_PRODUCTS.map((p) => normalizeProduct(JSON.parse(JSON.stringify(p))));
      state.updatedAt = new Date().toISOString();
      state.isDemo = true;
      saveState();
      $('settingsModal').hidden = true;
      render();
      showToast('Тестовые товары восстановлены');
    });

    $('btnClearAllData').addEventListener('click', () => {
      state.products = [];
      state.updatedAt = new Date().toISOString();
      state.isDemo = false;
      saveState();
      $('settingsModal').hidden = true;
      render();
      showToast('Список товаров очищен');
    });

    // Dispatch platform tabs
    document.querySelectorAll('[data-dispatch-platform]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-dispatch-platform]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.ui.dispatchPlatform = btn.dataset.dispatchPlatform;
        render();
      });
    });

    // Search & status filters
    $('searchInput').addEventListener('input', (e) => {
      state.ui.search = e.target.value;
      render();
    });

    $('toggleOnlyReplenish').addEventListener('change', (e) => {
      state.ui.onlyReplenish = e.target.checked;
      render();
    });

    document.querySelectorAll('[data-status-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-status-filter]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.ui.statusFilter = btn.dataset.statusFilter;
        render();
      });
    });

    // Open product detail on click / Enter
    document.addEventListener('click', (e) => {
      const target = e.target.closest('[data-open-product]');
      if (target) {
        openDetailModal(target.dataset.openProduct);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['detailModal', 'editModal', 'settingsModal'].forEach((id) => {
          $(id).hidden = true;
        });
      }
      if (e.key === 'Enter' && e.target.matches('[data-open-product]')) {
        openDetailModal(e.target.dataset.openProduct);
      }
    });

    // Close modal buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $(btn.dataset.closeModal).hidden = true;
      });
    });

    ['detailModal', 'editModal', 'settingsModal'].forEach((id) => {
      $(id).addEventListener('click', (e) => {
        if (e.target === $(id)) $(id).hidden = true;
      });
    });

    // Detail modal actions: Edit & Delete
    $('btnEditProduct').addEventListener('click', () => {
      const product = state.products.find((p) => p.id === state.ui.activeDetailId);
      if (!product) return;
      $('detailModal').hidden = true;
      openEditModal(product);
    });

    $('btnDeleteProduct').addEventListener('click', () => {
      $('btnDeleteProduct').hidden = true;
      $('deleteConfirmBox').hidden = false;
    });

    $('btnCancelDelete').addEventListener('click', () => {
      $('deleteConfirmBox').hidden = true;
      $('btnDeleteProduct').hidden = false;
    });

    $('btnConfirmDelete').addEventListener('click', () => {
      state.products = state.products.filter((p) => p.id !== state.ui.activeDetailId);
      state.updatedAt = new Date().toISOString();
      state.isDemo = false;
      saveState();
      $('detailModal').hidden = true;
      render();
      showToast('Товар удалён');
    });

    // Product form
    $('btnAddWarehouseRow').addEventListener('click', () => {
      $('warehousesRows').appendChild(createWarehouseRowEl({ platform: 'wb', name: '', inSale: 0, inTransit: 0, inAcceptance: 0, dailySales: 1 }));
    });
    $('productForm').addEventListener('submit', handleProductFormSubmit);
  }

  // Init
  loadState();
  bindEvents();
  render();
  syncFromFeed(false);

  // Регистрация Service Worker для работы без интернета (PWA)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    const registerSw = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw);
    }
  }
})();

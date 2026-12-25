(() => {
  'use strict';

  // Публичные настройки подключения к Supabase (безопасны в браузере при включённом RLS:
  // без входа по почте и паролю база отдаёт 401 и 0 строк).
  const SUPABASE_URL = 'https://fjwqnxftrcedbbjoxdov.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_xaF-kHIlVw5YRvQ-O2lEGQ_vUMcg_i7';

  const SESSION_KEY = 'ostatki_sb_session_v1';
  const SETTINGS_KEY = 'ostatki_settings_v2';
  const CACHE_KEY = 'ostatki_last_snapshot_v2';

  const DEFAULT_SETTINGS = {
    targetDays: 10,
  };

  const state = {
    session: null,
    ozonProducts: [],
    wbProducts: [],
    ozonUpdatedAt: null,
    wbUpdatedAt: null,
    plannedSummary: { totalQty: 0, ordersCount: 0, clustersCount: 0 },
    wbFbsSummary: { totalQty: 0, warehouses: [] },
    defectsSummary: { movingToPvz: 0, readyAtPvz: 0, pickedUp: 0, utilized: 0, totalAll: 0, sinceDate: '' },
    defects: [],
    wbDefectsSummary: { pending: 0, approved: 0, rejected: 0, totalAll: 0, sinceDate: '' },
    wbDefects: [],
    settings: { ...DEFAULT_SETTINGS },
    updatedAt: null,
    sourceLabel: 'Supabase · Ozon + WB',
    ui: {
      activeTab: 'ozon',
      defectsMp: 'ozon',
      statusFilter: 'all',
      onlyReplenish: false,
      search: '',
      expandedArticles: {},
    },
  };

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
    return (Number(num) || 0).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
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

  function pluralize(n, one, few, many) {
    const abs = Math.abs(n) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function clampInt(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  // Settings & session storage
  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.targetDays) {
          state.settings.targetDays = clampInt(parsed.targetDays, 3, 90, DEFAULT_SETTINGS.targetDays);
        }
      }
    } catch (_) {}
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (_) {}
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function saveSession(session) {
    state.session = session;
    try {
      if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(CACHE_KEY);
      }
    } catch (_) {}
  }

  function saveCachedData() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        updatedAt: state.updatedAt,
        ozonUpdatedAt: state.ozonUpdatedAt,
        wbUpdatedAt: state.wbUpdatedAt,
        sourceLabel: state.sourceLabel,
        plannedSummary: state.plannedSummary,
        ozonProducts: state.ozonProducts,
        wbProducts: state.wbProducts,
        defectsSummary: state.defectsSummary,
        defects: state.defects,
      }));
    } catch (_) {}
  }

  function loadCachedData() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      state.updatedAt = parsed.updatedAt || null;
      state.ozonUpdatedAt = parsed.ozonUpdatedAt || null;
      state.wbUpdatedAt = parsed.wbUpdatedAt || null;
      state.sourceLabel = parsed.sourceLabel || 'Кэш браузера';
      state.plannedSummary = parsed.plannedSummary || state.plannedSummary;
      state.ozonProducts = Array.isArray(parsed.ozonProducts) ? parsed.ozonProducts : (Array.isArray(parsed.products) ? parsed.products : []);
      state.wbProducts = Array.isArray(parsed.wbProducts) ? parsed.wbProducts : [];
      state.defectsSummary = parsed.defectsSummary || state.defectsSummary;
      state.defects = Array.isArray(parsed.defects) ? parsed.defects : [];
      return state.ozonProducts.length > 0 || state.wbProducts.length > 0;
    } catch (_) {
      return false;
    }
  }

  // Supabase Auth API
  async function sbSignIn(email, password) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.msg || 'Неверная почта или пароль');
    }
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60000,
      email: data.user?.email || email,
    };
    saveSession(session);
    return session;
  }

  async function sbRefreshSession() {
    if (!state.session?.refresh_token) return null;
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: state.session.refresh_token }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      saveSession(null);
      return null;
    }
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || state.session.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60000,
      email: data.user?.email || state.session.email,
    };
    saveSession(session);
    return session;
  }

  async function getValidAccessToken() {
    if (!state.session) return null;
    if (Date.now() < (state.session.expires_at || 0)) {
      return state.session.access_token;
    }
    const refreshed = await sbRefreshSession();
    return refreshed ? refreshed.access_token : null;
  }

  async function sbSelect(table, query) {
    const token = await getValidAccessToken();
    if (!token) throw new Error('AUTH_REQUIRED');
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
    if (res.status === 401 || res.status === 403) {
      const refreshed = await sbRefreshSession();
      if (!refreshed) throw new Error('AUTH_REQUIRED');
      const retry = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${refreshed.access_token}`,
        },
        cache: 'no-store',
      });
      if (!retry.ok) throw new Error(`HTTP ${retry.status}`);
      return retry.json();
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function aggregateDefects(rows) {
    const byOffer = {};
    const totals = { movingToPvz: 0, readyAtPvz: 0, pickedUp: 0, utilized: 0 };
    let earliest = '';

    for (const r of rows) {
      const offer = r.offer_id || r.sku || 'Без артикула';
      const qty = Number(r.qty) || 1;
      const dt = String(r.return_date || '').slice(0, 10);
      if (dt && (!earliest || dt < earliest)) earliest = dt;

      if (!byOffer[offer]) {
        byOffer[offer] = {
          offerId: offer,
          sku: r.sku || '',
          name: r.name || offer,
          pvz: r.pvz || '',
          movingToPvz: 0,
          readyAtPvz: 0,
          pickedUp: 0,
          utilized: 0,
        };
      }
      const rec = byOffer[offer];
      if (r.pvz && !rec.pvz) rec.pvz = r.pvz;

      if (r.status === 'MovingToSeller' || r.status === 'WaitingShipment') {
        rec.movingToPvz += qty;
        totals.movingToPvz += qty;
      } else if (r.status === 'ArrivedAtReturnPlace') {
        rec.readyAtPvz += qty;
        totals.readyAtPvz += qty;
      } else if (r.status === 'ReceivedBySeller') {
        rec.pickedUp += qty;
        totals.pickedUp += qty;
      } else if (r.status === 'Utilized' || r.status === 'WriteOff') {
        rec.utilized += qty;
        totals.utilized += qty;
      }
    }

    const list = Object.values(byOffer).sort(
      (a, b) => (b.readyAtPvz * 100 + b.movingToPvz * 10 + b.pickedUp + b.utilized) -
                (a.readyAtPvz * 100 + a.movingToPvz * 10 + a.pickedUp + a.utilized)
    );

    return {
      summary: {
        ...totals,
        totalAll: totals.movingToPvz + totals.readyAtPvz + totals.pickedUp + totals.utilized,
        sinceDate: earliest,
      },
      list,
    };
  }

  async function loadFromSupabase(showFeedback = false) {
    const banner = $('syncBanner');
    try {
      const [snapshots, defectRows] = await Promise.all([
        sbSelect('app_snapshots', 'id=in.(ozon_main,wb_main,wb_defects)&select=id,updated_at,source,payload'),
        sbSelect('ozon_defects', 'select=return_id,offer_id,sku,name,pvz,status,qty,return_date&limit=5000'),
      ]);

      const snapList = Array.isArray(snapshots) ? snapshots : [];
      const ozonSnap = snapList.find((s) => s.id === 'ozon_main');
      const wbSnap = snapList.find((s) => s.id === 'wb_main');
      const wbDefSnap = snapList.find((s) => s.id === 'wb_defects');

      if (ozonSnap && ozonSnap.payload) {
        state.ozonProducts = Array.isArray(ozonSnap.payload.products) ? ozonSnap.payload.products : [];
        state.plannedSummary = ozonSnap.payload.plannedSummary || { totalQty: 0, ordersCount: 0, clustersCount: 0 };
        state.ozonUpdatedAt = ozonSnap.updated_at || ozonSnap.payload.updatedAt || new Date().toISOString();
      }

      if (wbSnap && wbSnap.payload) {
        state.wbProducts = Array.isArray(wbSnap.payload.products) ? wbSnap.payload.products : [];
        state.wbFbsSummary = wbSnap.payload.fbsSummary || { totalQty: 0, warehouses: [] };
        state.wbUpdatedAt = wbSnap.updated_at || wbSnap.payload.updatedAt || new Date().toISOString();
      }

      if (wbDefSnap && wbDefSnap.payload) {
        state.wbDefectsSummary = wbDefSnap.payload.summary || state.wbDefectsSummary;
        state.wbDefects = Array.isArray(wbDefSnap.payload.defects) ? wbDefSnap.payload.defects : [];
      }

      state.updatedAt = state.ozonUpdatedAt || state.wbUpdatedAt || new Date().toISOString();
      state.sourceLabel = wbSnap ? 'Supabase · Ozon + WB (КГ)' : 'Supabase · Ozon';

      const agg = aggregateDefects(Array.isArray(defectRows) ? defectRows : []);
      state.defectsSummary = agg.summary;
      state.defects = agg.list;

      saveCachedData();
      if (banner) banner.hidden = true;
      render();
      if (showFeedback) showToast('Данные Ozon и WB обновлены из базы');
    } catch (err) {
      if (String(err.message) === 'AUTH_REQUIRED') {
        showAuthScreen();
        return;
      }
      const hasCache = loadCachedData();
      if (banner) {
        banner.textContent = hasCache
          ? 'Нет связи с сервером — показываем последнюю сохранённую копию.'
          : 'Не удалось загрузить данные из Supabase. Проверьте интернет и нажмите «Обновить».';
        banner.hidden = false;
      }
      render();
    }
  }

  function showAuthScreen() {
    $('authScreen').hidden = false;
    $('appShell').hidden = true;
  }

  function showAppShell() {
    $('authScreen').hidden = true;
    $('appShell').hidden = false;
  }

  // Analytics per article
  function analyzeArticle(product) {
    const targetDays = state.settings.targetDays;
    let inSale = 0, inTransit = 0, inAcceptance = 0, toClient = 0, fromClient = 0, totalAds = 0;

    const clusterRows = [];
    for (const w of product.warehouses || []) {
      const isSupplyRow = String(w.id || '').startsWith('sup-') || String(w.name || '').startsWith('Поставки Ozon');
      inSale += Number(w.inSale) || 0;
      inTransit += Number(w.inTransit) || 0;
      inAcceptance += Number(w.inAcceptance) || 0;
      toClient += Number(w.toClient) || 0;
      fromClient += Number(w.fromClient) || 0;

      if (!isSupplyRow) {
        const ads = Number(w.dailySales) || 0;
        const sale = Number(w.inSale) || 0;
        totalAds += ads;
        const daysLeft = ads > 0 ? Math.floor(sale / ads) : null;
        const targetQty = Math.ceil(ads * targetDays);
        const needToShip = ads > 0 ? Math.max(0, targetQty - sale) : 0;

        clusterRows.push({
          name: w.name,
          inSale: sale,
          toClient: Number(w.toClient) || 0,
          fromClient: Number(w.fromClient) || 0,
          dailySales: ads,
          daysLeft,
          needToShip,
        });
      }
    }

    clusterRows.sort((a, b) => b.needToShip - a.needToShip || b.dailySales - a.dailySales || b.inSale - a.inSale);

    const coveredClusters = clusterRows.filter((c) => c.inSale > 0).length;
    const activeClusters = clusterRows.filter((c) => c.inSale > 0 || c.dailySales > 0).length;
    const clustersNeedingShip = clusterRows.filter((c) => c.needToShip > 0);
    const totalNeedToShip = clustersNeedingShip.reduce((s, c) => s + c.needToShip, 0);
    const totalPhysical = inSale + inTransit + inAcceptance + toClient + fromClient;
    const plannedQty = Number(product.plannedQty) || 0;
    const fbsDailySales = Number(product.fbsDailySales) || 0;

    return {
      product,
      article: product.ozonSku || product.name,
      inSale,
      inTransit,
      inAcceptance,
      toClient,
      fromClient,
      totalPhysical,
      plannedQty,
      totalAds: totalAds + fbsDailySales,
      fboAds: totalAds,
      fbsDailySales,
      coveredClusters,
      activeClusters,
      clusterRows,
      clustersNeedingShip,
      totalNeedToShip,
    };
  }

  function render() {
    const isWb = state.ui.activeTab === 'wb';
    const activeProducts = isWb ? state.wbProducts : state.ozonProducts;
    const activeUpdatedAt = isWb ? (state.wbUpdatedAt || state.updatedAt) : (state.ozonUpdatedAt || state.updatedAt);

    $('lastUpdatedText').textContent = formatDateTime(activeUpdatedAt);
    $('dataSourceBadge').textContent = state.sourceLabel;
    if ($('tabOzonCount')) $('tabOzonCount').textContent = formatInt(state.ozonProducts.length);
    if ($('tabWbCount')) $('tabWbCount').textContent = formatInt(state.wbProducts.length);

    if ($('kpiTotalLabel')) {
      $('kpiTotalLabel').textContent = isWb ? 'Всего на WB (КГ)' : 'Всего на Ozon';
    }
    if ($('articlesHeading')) {
      $('articlesHeading').textContent = isWb
        ? 'Артикулы Wildberries (КГ) и догрузка по складам'
        : 'Артикулы Ozon и догрузка по кластерам';
    }
    $('dispatchRuleSummary').textContent = isWb
      ? `Догруз считается по каждому складу WB на ${state.settings.targetDays} дней остатка (по средним заказам за 7 дней)`
      : `Догруз считается по каждому кластеру Ozon на ${state.settings.targetDays} дней остатка: средние заказы в день × ${state.settings.targetDays} − остаток в продаже`;

    const analyzed = activeProducts.map(analyzeArticle);

    let sumSale = 0, sumTransit = 0, sumAccept = 0, sumToClient = 0, sumFromClient = 0, sumPhysical = 0;
    for (const a of analyzed) {
      sumSale += a.inSale;
      sumTransit += a.inTransit;
      sumAccept += a.inAcceptance;
      sumToClient += a.toClient;
      sumFromClient += a.fromClient;
      sumPhysical += a.totalPhysical;
    }

    $('kpiTotal').textContent = formatInt(sumPhysical);
    $('kpiTotalSub').textContent = `${analyzed.length} ${pluralize(analyzed.length, 'артикул', 'артикула', 'артикулов')}`;
    $('kpiOzon').textContent = formatInt(sumSale);
    $('kpiTransit').textContent = formatInt(sumTransit);
    $('kpiAcceptance').textContent = formatInt(sumAccept);
    $('kpiToClient').textContent = formatInt(sumToClient);
    $('kpiFromClient').textContent = formatInt(sumFromClient);

    if (isWb) {
      if ($('kpiPlannedLabel')) $('kpiPlannedLabel').textContent = 'ФБС (выставлено)';
      if ($('thPlannedOrFbs')) $('thPlannedOrFbs').textContent = 'ФБС (выст.)';
      const fbs = state.wbFbsSummary || { totalQty: 0, warehouses: [] };
      $('kpiPlanned').textContent = formatInt(fbs.totalQty);
      $('kpiPlannedSub').textContent = (fbs.warehouses && fbs.warehouses.length)
        ? fbs.warehouses.join(', ')
        : 'выставлено на складах ФБС';
    } else {
      if ($('kpiPlannedLabel')) $('kpiPlannedLabel').textContent = 'Созданы заявки';
      if ($('thPlannedOrFbs')) $('thPlannedOrFbs').textContent = 'Заявки (план)';
      const ps = state.plannedSummary || { totalQty: 0, ordersCount: 0, clustersCount: 0 };
      $('kpiPlanned').textContent = formatInt(ps.totalQty);
      $('kpiPlannedSub').textContent = `${ps.ordersCount} заявки · ${ps.clustersCount} кластеров (план)`;
    }

    renderArticles(analyzed);
    renderDefects();
  }

  function renderThumb(product, article) {
    if (product.image) {
      return `<img class="rnp-thumb" src="${escapeHtml(product.image)}" alt="" loading="lazy">`;
    }
    const initials = escapeHtml((article || '?').slice(0, 2).toUpperCase());
    return `<div class="rnp-thumb-placeholder">${initials}</div>`;
  }

  function renderClusterGrid(a) {
    const fbsWhs = Array.isArray(a.product.fbsWarehouses) ? a.product.fbsWarehouses : [];
    const fbsTiles = fbsWhs
      .map((f) => {
        const fAds = Number(f.dailySales ?? a.fbsDailySales) || 0;
        const fDays = fAds > 0 ? `${Math.floor((Number(f.amount) || 0) / fAds)} дн.` : '—';
        return `
          <div class="rnp-cluster-tile" style="border-color:#C7D2FE;background:#F8FAFF">
            <div>
              <div class="rnp-ct-name">ФБС · ${escapeHtml(f.name)}</div>
              <div class="rnp-ct-meta">Выставлено: <strong>${formatInt(f.amount)}</strong> · ${formatDecimal(fAds)}/дн · ${fDays}</div>
            </div>
            <div class="rnp-ct-right"><span class="rnp-val-plan">ФБС</span></div>
          </div>
        `;
      })
      .join('');

    if (!a.clusterRows.length && !fbsTiles) {
      return '<div class="stock-sub">Нет продаж и остатков по складам</div>';
    }
    return `
      <div class="rnp-cluster-chips">
        ${fbsTiles}
        ${a.clusterRows
          .map((c) => {
            const daysText = c.daysLeft === null ? '—' : `${c.daysLeft} дн.`;
            const rightHtml = c.needToShip > 0
              ? `<span class="ship-qty-pill">+${formatInt(c.needToShip)} шт</span>`
              : `<span class="days-badge days-ok">${daysText}</span>`;
            return `
              <div class="rnp-cluster-tile ${c.needToShip > 0 ? 'tile-urgent' : ''}">
                <div>
                  <div class="rnp-ct-name">${escapeHtml(c.name)}</div>
                  <div class="rnp-ct-meta">В продаже: <strong>${formatInt(c.inSale)}</strong> · ${formatDecimal(c.dailySales)}/дн · ${daysText}</div>
                </div>
                <div class="rnp-ct-right">${rightHtml}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderArticles(analyzed) {
    if ($('thReplenish')) {
      $('thReplenish').textContent = `Догруз (${state.settings.targetDays} дн.)`;
    }

    const q = state.ui.search.trim().toLowerCase();
    const filtered = analyzed.filter((a) => {
      if (state.ui.onlyReplenish && a.totalNeedToShip === 0) return false;
      if (state.ui.statusFilter === 'urgent' && a.totalNeedToShip === 0) return false;
      if (state.ui.statusFilter === 'ok' && a.totalNeedToShip > 0) return false;
      if (q) {
        const hay = [
          a.article,
          a.product.name,
          a.product.barcode,
          ...a.clusterRows.map((c) => c.name),
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const tbody = $('articlesTableBody');
    const mobileWrap = $('articlesList');
    const noResults = $('noSearchResults');
    if (filtered.length === 0) {
      if (tbody) tbody.innerHTML = '';
      if (mobileWrap) mobileWrap.innerHTML = '';
      noResults.hidden = false;
      return;
    }
    noResults.hidden = true;

    if (tbody) {
      tbody.innerHTML = filtered
        .map((a) => {
          const id = a.product.id;
          const isOpen = Boolean(state.ui.expandedArticles[id]);
          const needCount = a.clustersNeedingShip.length;
          const covText = a.activeClusters > 0 ? `${a.coveredClusters}/${a.activeClusters} кл.` : '0 кл.';
          const shipHtml = a.totalNeedToShip > 0
            ? `<span class="ship-qty-pill">+${formatInt(a.totalNeedToShip)} шт (${needCount} кл.)</span>`
            : '<span class="days-badge days-ok">в норме</span>';

          const mainRow = `
            <tr class="rnp-row ${isOpen ? 'is-open' : ''}" data-toggle-article="${escapeHtml(id)}" tabindex="0">
              <td>
                <div class="rnp-article-cell">
                  <span class="rnp-chevron" aria-hidden="true">▸</span>
                  ${renderThumb(a.product, a.article)}
                  <div class="rnp-article-info">
                    <div class="rnp-article-name">${escapeHtml(a.article)}</div>
                    <div class="rnp-article-meta">
                      <span class="rnp-cov-tag">${covText}</span>
                      <span>${escapeHtml(a.product.barcode)}</span>
                    </div>
                  </div>
                </div>
              </td>
              <td class="num"><span class="rnp-val-blue">${formatInt(a.inSale)}</span></td>
              <td class="num"><span class="${a.inTransit > 0 ? 'rnp-val-strong' : 'rnp-val-muted'}">${formatInt(a.inTransit)}</span></td>
              <td class="num"><span class="${a.inAcceptance > 0 ? 'rnp-val-strong' : 'rnp-val-muted'}">${formatInt(a.inAcceptance)}</span></td>
              <td class="num"><span class="rnp-val-strong">${formatInt(a.toClient)}</span></td>
              <td class="num"><span class="${a.fromClient > 0 ? 'rnp-val-strong' : 'rnp-val-muted'}">${formatInt(a.fromClient)}</span></td>
              <td class="num"><span class="rnp-val-strong">${formatDecimal(a.totalAds)}</span></td>
              <td class="num"><span class="${a.plannedQty > 0 ? 'rnp-val-plan' : 'rnp-val-muted'}">${formatInt(a.plannedQty)}</span></td>
              <td class="num">${shipHtml}</td>
            </tr>
          `;

          if (!isOpen) return mainRow;
          return `${mainRow}
            <tr class="rnp-detail-row">
              <td colspan="9">
                <div class="rnp-detail-inner">
                  ${renderClusterGrid(a)}
                </div>
              </td>
            </tr>
          `;
        })
        .join('');
    }

    if (mobileWrap) {
      mobileWrap.innerHTML = filtered
        .map((a) => {
          const id = a.product.id;
          const isOpen = Boolean(state.ui.expandedArticles[id]);
          const needCount = a.clustersNeedingShip.length;
          const covText = a.activeClusters > 0 ? `${a.coveredClusters}/${a.activeClusters} кл.` : '0 кл.';
          const shipHtml = a.totalNeedToShip > 0
            ? `<span class="ship-qty-pill">+${formatInt(a.totalNeedToShip)} шт (${needCount} кл.)</span>`
            : '<span class="days-badge days-ok">в норме</span>';

          return `
            <article class="article-card ${a.totalNeedToShip > 0 ? 'needs-replenish' : ''}">
              <div class="article-head" data-toggle-article="${escapeHtml(id)}" style="cursor:pointer">
                <div class="rnp-article-cell" style="min-width:0;flex:1">
                  ${renderThumb(a.product, a.article)}
                  <div class="rnp-article-info">
                    <div class="rnp-article-name">${escapeHtml(a.article)}</div>
                    <div class="rnp-article-meta">
                      <span class="rnp-cov-tag">${covText}</span>
                      <span>${formatDecimal(a.totalAds)}/дн</span>
                    </div>
                  </div>
                </div>
                ${shipHtml}
              </div>
              <div class="article-stats-strip">
                <div class="a-stat"><span class="a-stat-label">В продаже</span><span class="a-stat-val accent-blue">${formatInt(a.inSale)}</span></div>
                <div class="a-stat"><span class="a-stat-label">Путь / приём</span><span class="a-stat-val">${formatInt(a.inTransit)} / ${formatInt(a.inAcceptance)}</span></div>
                <div class="a-stat"><span class="a-stat-label">К / от клиента</span><span class="a-stat-val">${formatInt(a.toClient)} / ${formatInt(a.fromClient)}</span></div>
                <div class="a-stat"><span class="a-stat-label">Заявки (план)</span><span class="a-stat-val accent-plan">${formatInt(a.plannedQty)}</span></div>
              </div>
              ${isOpen ? `<div class="rnp-detail-inner">${renderClusterGrid(a)}</div>` : ''}
            </article>
          `;
        })
        .join('');
    }
  }

  function renderDefects() {
    const ds = state.defectsSummary || { movingToPvz: 0, readyAtPvz: 0, pickedUp: 0, utilized: 0, totalAll: 0, sinceDate: '' };
    const ws = state.wbDefectsSummary || { pending: 0, approved: 0, rejected: 0, totalAll: 0, sinceDate: '' };

    $('tabDefectsCount').textContent = formatInt(ds.totalAll + ws.totalAll);
    if ($('defOzonTabCnt')) $('defOzonTabCnt').textContent = formatInt(ds.totalAll);
    if ($('defWbTabCnt')) $('defWbTabCnt').textContent = formatInt(ws.totalAll);

    $('defMoving').textContent = formatInt(ds.movingToPvz);
    $('defReady').textContent = formatInt(ds.readyAtPvz);
    $('defPicked').textContent = formatInt(ds.pickedUp);
    $('defUtilized').textContent = formatInt(ds.utilized);
    if (ds.sinceDate) $('defSinceSub').textContent = `накопительно с ${ds.sinceDate}`;
    $('defTotalSub').textContent = `всего за всё время: ${formatInt(ds.totalAll)} шт`;

    const tbody = $('defectsTableBody');
    if (!state.defects.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--ink-muted)">Данных по бракам и ПВЗ Ozon пока нет</td></tr>';
    } else {
      tbody.innerHTML = state.defects
        .map((d) => {
          const total = d.movingToPvz + d.readyAtPvz + d.pickedUp + d.utilized;
          const readyHtml = d.readyAtPvz > 0
            ? `<span class="days-badge days-urgent">${formatInt(d.readyAtPvz)} шт</span>`
            : '0';
          return `
            <tr>
              <td>
                <div class="prod-name">${escapeHtml(d.offerId)}</div>
                <div class="stock-sub">${escapeHtml(d.name)}</div>
              </td>
              <td><span class="code-chip">${escapeHtml(d.pvz || '—')}</span></td>
              <td class="num"><strong>${formatInt(d.movingToPvz)}</strong></td>
              <td class="num">${readyHtml}</td>
              <td class="num">${formatInt(d.pickedUp)}</td>
              <td class="num">${formatInt(d.utilized)}</td>
              <td class="num"><strong>${formatInt(total)}</strong></td>
            </tr>
          `;
        })
        .join('');
    }

    // WB Defects / PVZ returns
    if ($('defWbMoving')) $('defWbMoving').textContent = formatInt(ws.movingToPvz || 0);
    if ($('defWbReady')) $('defWbReady').textContent = formatInt(ws.readyAtPvz || 0);
    if ($('defWbPicked')) $('defWbPicked').textContent = formatInt(ws.pickedUp || 0);
    if ($('defWbExpired')) $('defWbExpired').textContent = formatInt(ws.expired || 0);
    if ($('defWbSinceSub') && ws.sinceDate) $('defWbSinceSub').textContent = `с ${ws.sinceDate} по сегодня`;
    if ($('defWbTotalSub')) $('defWbTotalSub').textContent = `всего за период: ${formatInt(ws.totalAll || 0)} шт`;

    const wbTbody = $('defectsWbTableBody');
    if (wbTbody) {
      if (!state.wbDefects.length) {
        wbTbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--ink-muted)">Возвратов на ПВЗ WB пока нет</td></tr>';
      } else {
        wbTbody.innerHTML = state.wbDefects
          .map((d) => {
            const mv = Number(d.movingToPvz) || 0;
            const rd = Number(d.readyAtPvz) || 0;
            const pk = Number(d.pickedUp) || 0;
            const ex = Number(d.expired) || 0;
            const total = mv + rd + pk + ex;
            const readyHtml = rd > 0
              ? `<span class="days-badge days-urgent">${formatInt(rd)} шт</span>`
              : '0';
            return `
              <tr>
                <td>
                  <div class="prod-name">${escapeHtml(d.offerId)}</div>
                  <div class="stock-sub">WB ${escapeHtml(d.sku)} · ${escapeHtml(d.name)}</div>
                </td>
                <td><span class="code-chip">${escapeHtml(d.pvz || '—')}</span></td>
                <td class="num"><strong>${formatInt(mv)}</strong></td>
                <td class="num">${readyHtml}</td>
                <td class="num">${formatInt(pk)}</td>
                <td class="num">${formatInt(ex)}</td>
                <td class="num"><strong>${formatInt(total)}</strong></td>
              </tr>
            `;
          })
          .join('');
      }
    }
  }

  function bindEvents() {
    // Login form
    $('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('loginError');
      const btn = $('btnLoginSubmit');
      errBox.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Входим...';
      try {
        await sbSignIn($('loginEmail').value.trim(), $('loginPassword').value);
        $('loginPassword').value = '';
        showAppShell();
        await loadFromSupabase(false);
      } catch (err) {
        errBox.textContent = err.message || 'Не удалось войти';
        errBox.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Войти';
      }
    });

    $('btnLogout').addEventListener('click', () => {
      saveSession(null);
      state.ozonProducts = [];
      state.wbProducts = [];
      state.defects = [];
      showAuthScreen();
    });

    $('btnRefreshData').addEventListener('click', () => loadFromSupabase(true));

    // Tabs
    document.querySelectorAll('[data-main-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.mainTab;
        state.ui.activeTab = tab;
        document.querySelectorAll('[data-main-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        $('dashboardContent').hidden = tab === 'defects';
        $('defectsContent').hidden = tab !== 'defects';
        render();
      });
    });

    // Defects marketplace switcher (Ozon / WB)
    document.querySelectorAll('[data-defects-mp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mp = btn.dataset.defectsMp;
        state.ui.defectsMp = mp;
        document.querySelectorAll('[data-defects-mp]').forEach((b) => b.classList.toggle('active', b === btn));
        if ($('defectsOzonBlock')) $('defectsOzonBlock').hidden = mp !== 'ozon';
        if ($('defectsWbBlock')) $('defectsWbBlock').hidden = mp !== 'wb';
      });
    });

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

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-toggle-article]');
      if (btn) {
        const id = btn.dataset.toggleArticle;
        state.ui.expandedArticles[id] = !state.ui.expandedArticles[id];
        render();
      }
    });

    $('btnSettings').addEventListener('click', () => {
      $('settingTargetDays').value = state.settings.targetDays;
      $('settingsModal').hidden = false;
    });

    $('settingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.targetDays = clampInt($('settingTargetDays').value, 3, 90, DEFAULT_SETTINGS.targetDays);
      saveSettings();
      $('settingsModal').hidden = true;
      render();
      showToast(`Догруз пересчитан на ${state.settings.targetDays} дней`);
    });

    $('btnResetSettings').addEventListener('click', () => {
      state.settings.targetDays = DEFAULT_SETTINGS.targetDays;
      $('settingTargetDays').value = state.settings.targetDays;
      saveSettings();
      render();
      showToast('Сброшено на 10 дней');
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => { $(btn.dataset.closeModal).hidden = true; });
    });

    $('settingsModal').addEventListener('click', (e) => {
      if (e.target === $('settingsModal')) $('settingsModal').hidden = true;
    });

    $('btnExportJson').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ updatedAt: state.updatedAt, ozonProducts: state.ozonProducts, wbProducts: state.wbProducts, defects: state.defects }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ostatki-ozon-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Копия данных скачана');
    });
  }

  // Init
  loadSettings();
  bindEvents();
  state.session = loadSession();

  if (state.session) {
    showAppShell();
    if (loadCachedData()) render();
    loadFromSupabase(false);
  } else {
    showAuthScreen();
  }

  // Тихое автообновление каждые 5 минут, пока вкладка открыта и пользователь вошёл
  setInterval(() => {
    if (state.session && !document.hidden) {
      loadFromSupabase(false);
    }
  }, 5 * 60 * 1000);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    const registerSw = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw);
    }
  }
})();

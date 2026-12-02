// Token Radar dashboard — renders window.RADAR, no network, no fetch.
// Views: #/ (board), #/protocol/<slug> (detail), #/model (how the value is
// fitted), #/live (live tokens), #/aside (set aside). Board filters live in
// the hash query: #/?category=Dexs&chain=Ethereum&sort=odds&watch=1

(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) { document.body.textContent = 'No radar data.'; return; }

  var watch = {};
  D.rows.forEach(function (r) { watch[r.slug] = true; });
  var bySlug = {};
  D.rows.forEach(function (r) { bySlug[r.slug] = r; });

  function $(id) { return document.getElementById(id); }

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2).replace(/0$/, '') + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function pct(v, d) {
    if (v === null || v === undefined) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(d === undefined ? 1 : d) + '%';
  }
  function ageText(days) {
    if (days === null || days === undefined) return '—';
    if (days < 365) return days + 'd';
    var y = Math.floor(days / 365), m = Math.floor((days % 365) / 30);
    return y + 'y' + (m > 0 ? ' ' + m + 'm' : '');
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function num(n, d) { return n === null || n === undefined ? '—' : n.toFixed(d === undefined ? 2 : d); }
  function verdictClass(v) {
    return v === 'Farm first' || v === 'Worth farming' ? 'farm' : v === 'Watch list' ? 'watch' : 'low';
  }

  // ---- header, integrity strip, stats, lanes ------------------------------
  $('meta').textContent = 'Snapshot as of ' + D.as_of + ' · ' + D.watchlist_size +
    ' protocols on the watchlist · ' + D.board_size + ' rows ranked · Model ' + D.model_version;
  $('asof').textContent = D.as_of;
  $('asof2').textContent = D.as_of;
  $('modelv').textContent = D.model_version;
  $('modelv2').textContent = D.model_version;
  $('live-n').textContent = D.priced_peers;

  var fit = D.fit;
  var vA = fit.value_splits[0], vB = fit.value_splits[1];
  var oA = fit.odds_splits[0], oB = fit.odds_splits[1];
  $('strip').innerHTML =
    '<span>Source: <b>DefiLlama</b> public protocols, ' + esc(D.as_of) + '</span>' +
    '<span><b>' + D.board_size + '</b> ranked · <b>' + D.watchlist_size + '</b> watchlist · <b>' +
    D.early_size + '</b> early finds</span>' +
    '<span><b>' + D.priced_peers + '</b> priced peers train the fit</span>' +
    '<span>Value held-out R² <b>' + num(vA.r2) + ' / ' + num(vB.r2) + '</b></span>' +
    '<span>Odds held-out AUC <b>' + num(oA.auc) + ' / ' + num(oB.auc) + '</b></span>' +
    '<span class="ok">✓ every value term fitted, tested held-out twice</span>';

  var top = D.rows[0];
  var med = D.rows[Math.floor(D.rows.length / 2)];
  var cats = {};
  D.rows.forEach(function (r) { if (r.category) cats[r.category] = 1; });
  $('stats').innerHTML =
    '<div class="stat"><b>' + D.watchlist_size + '</b><span>on the watchlist</span></div>' +
    '<div class="stat"><b>' + D.board_size + '</b><span>rows ranked</span></div>' +
    '<div class="stat"><b>' + money(D.total_implied_usd) + '</b><span>total implied value</span></div>' +
    '<div class="stat"><b>' + money(top.implied_value_usd) + '</b><span>top implied value</span></div>' +
    '<div class="stat"><b>' + money(med.implied_value_usd) + '</b><span>median implied value</span></div>' +
    '<div class="stat"><b>' + Object.keys(cats).length + '</b><span>categories on the board</span></div>';

  $('lanes').innerHTML = D.groups.map(function (g) {
    return '<button class="lane" data-group="' + esc(g.group) + '"><b>' + esc(g.group) + '</b> · ' + g.rows +
      (g.rows === 1 ? ' row' : ' rows') + ' · median ' + money(g.median_implied_usd) + ' · top: ' + esc(g.top_name) + '</button>';
  }).join('');
  document.querySelectorAll('.lane').forEach(function (b) {
    b.addEventListener('click', function () {
      var g = b.getAttribute('data-group');
      state.cat = '';
      var found = false;
      for (var i = 0; i < catSel.options.length; i++) {
        if (catSel.options[i].value === g) { found = true; break; }
      }
      // Lanes are groups; filter the board to rows of that group.
      state.group = g;
      if (found) { catSel.value = ''; }
      setTab('board');
      renderBoard();
      window.scrollTo(0, 0);
    });
  });

  var catSel = $('cat'), chainSel = $('chain');
  catSel.innerHTML = '<option value="">All categories</option>' +
    Object.keys(cats).sort().map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  var chains = {};
  D.rows.forEach(function (r) { r.chains.forEach(function (c) { chains[c] = 1; }); });
  chainSel.innerHTML = '<option value="">All chains</option>' +
    Object.keys(chains).sort().map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');

  // ---- board --------------------------------------------------------------
  var state = { q: '', cat: '', chain: '', group: '', sort: 'value', watchOnly: false };
  var maxImplied = top.implied_value_usd;

  function groupOf(cat) {
    var c = (cat || '').toLowerCase();
    if (c.indexOf('dex') >= 0) return 'DEX';
    if (c.indexOf('lend') >= 0 || c === 'cdp' || c.indexOf('collateral') >= 0) return 'LEND';
    if (c.indexOf('yield') >= 0) return 'YIELD';
    if (c.indexOf('rwa') >= 0 || c.indexOf('real world') >= 0) return 'RWA';
    if (c.indexOf('deriv') >= 0 || c.indexOf('perpetual') >= 0) return 'DERIV';
    if (c.indexOf('bridge') >= 0) return 'BRIDGE';
    if (c.indexOf('stak') >= 0) return 'STAKE';
    if (c.indexOf('basis') >= 0) return 'BASIS';
    if (c.indexOf('allocat') >= 0 || c.indexOf('curator') >= 0) return 'ALLOC';
    return 'OTHER';
  }

  function filtered() {
    var q = state.q.toLowerCase();
    var list = D.rows.filter(function (r) {
      if (state.cat && r.category !== state.cat) return false;
      if (state.group && groupOf(r.category) !== state.group) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.watchOnly && !watch[r.slug]) return false;
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0)) return false;
      return true;
    });
    var by = {
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d); },
      age: function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days); },
      odds: function (a, b) { return b.token_odds - a.token_odds; },
      launched: function (a, b) { return b.value_if_launched_usd - a.value_if_launched_usd; }
    }[state.sort];
    if (by) list = list.slice().sort(by);
    return list;
  }

  function renderBoard() {
    var list = filtered();
    var html = list.map(function (r) {
      var cls = r.change_7d === null ? '' : (r.change_7d >= 0 ? 'up' : 'down');
      var badge = watch[r.slug] ? '<span class="badge">watchlist</span>' : '';
      var w = Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 100));
      var ow = Math.max(2, Math.round(r.token_odds * 100));
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' + badge + '<br><span class="verdict ' + verdictClass(r.farm.verdict) + '">' + esc(r.farm.verdict) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 2).join(', ') || '—') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num">' + Math.round(r.token_odds * 100) + '%' + '<div class="oddsbar"><i style="width:' + ow + '%"></i></div></td>' +
        '<td class="num">' + money(r.value_if_launched_usd) + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b><div class="bar"><i style="width:' + w + '%"></i></div></td>' +
        '</tr>';
    }).join('');
    $('rows').innerHTML = html;
    $('empty').hidden = list.length > 0;
  }

  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) location.hash = '#/protocol/' + tr.getAttribute('data-slug');
  });

  // ---- detail ---------------------------------------------------------------
  function renderDetail(slug) {
    var r = bySlug[slug];
    var box = $('detail');
    if (!r) { box.hidden = true; return; }
    // Show the terms that move the value; a group term is 0 unless the
    // protocol is in that group, and a term under half a cent of log-value is noise.
    var terms = r.terms.filter(function (t) { return Math.abs(t.contribution) >= 0.005; })
      .sort(function (a, b) { return Math.abs(b.contribution) - Math.abs(a.contribution); });
    var maxTerm = 0;
    terms.forEach(function (t) { maxTerm = Math.max(maxTerm, Math.abs(t.contribution)); });
    var peers = r.peers.map(function (p) {
      var ev = p.held_out_split
        ? 'Held out of split ' + p.held_out_split + ': that fit predicted <b>' + money(p.held_out_prediction_usd) + '</b>, actual <b>' + money(p.mcap_usd) + '</b> (' + pct(p.held_out_ape * 100, 0) + ' off)'
        : 'Priced peer — in the fit\'s training set';
      return '<tr><td><span class="name">' + esc(p.name) + '</span></td>' +
        '<td>' + esc(p.category || '—') + '</td>' +
        '<td class="num">' + money(p.tvl_usd) + '</td>' +
        '<td class="num"><b>' + money(p.mcap_usd) + '</b></td>' +
        '<td>' + ev + '</td></tr>';
    }).join('');
    var f = r.farm;
    var sumLine = terms.map(function (t) { return (t.contribution >= 0 ? '+' : '') + t.contribution.toFixed(2); }).join(' ');
    box.innerHTML =
      '<h2>#' + r.rank + ' — ' + esc(r.name) + '</h2>' +
      '<p class="sub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ') || 'no chain listed') +
      ' · tracked since ' + esc(r.listed_at || 'unknown') + (watch[r.slug] ? ' · <span class="badge">on the watchlist</span>' : '') + '</p>' +
      '<div class="kv">' +
      '<div><b>' + money(r.implied_value_usd) + '</b><span>implied value</span></div>' +
      '<div><b>' + money(r.value_if_launched_usd) + '</b><span>value if launched</span></div>' +
      '<div><b>' + Math.round(r.token_odds * 100) + '%</b><span>token odds (peers\' record)</span></div>' +
      '<div><b>' + money(r.tvl_usd) + '</b><span>TVL</span></div>' +
      '<div><b class="' + (r.change_7d === null ? '' : (r.change_7d >= 0 ? 'up' : 'down')) + '">' + pct(r.change_7d) + '</b><span>TVL change, 7 days</span></div>' +
      '<div><b>' + ageText(r.age_days) + '</b><span>tracked, no token</span></div>' +
      '</div>' +
      '<h3>Costed verdict — <span class="verdict ' + verdictClass(f.verdict) + '">' + esc(f.verdict) + '</span></h3>' +
      '<div class="econ">' +
      '<div><b>$' + f.capital_usd + '</b><span>capital in the position (not spent)</span></div>' +
      '<div><b>~$' + f.gas_usd + '</b><span>gas to farm it, ' + f.hold_days + ' days</span></div>' +
      '<div><b>' + f.hours + 'h</b><span>hands-on time</span></div>' +
      '<div><b>' + money(f.implied_per_hour_usd) + '/h</b><span>implied value per hour</span></div>' +
      '</div>' +
      '<h3>How to farm it</h3>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '<h3>How the fitted model scores it</h3>' +
      '<p class="note">Value if launched = exp(' + sumLine + ') in log dollars. Each term is a fitted coefficient × the protocol\'s own figure; other group terms are 0.00 for this protocol, and terms under 0.01 are omitted.</p>' +
      '<ul class="factors">' + terms.map(function (t) {
        var w = maxTerm > 0 ? Math.round((Math.abs(t.contribution) / maxTerm) * 100) : 0;
        return '<li><b>' + esc(t.name) + ' ' + (t.contribution >= 0 ? '+' : '') + t.contribution.toFixed(2) + '</b> — log-value contribution' +
          '<div class="termbar"><i class="' + (t.contribution < 0 ? 'neg' : '') + '" style="width:' + w + '%"></i></div></li>';
      }).join('') + '</ul>' +
      '<h3>Nearest priced peers — the market\'s own check</h3>' +
      '<p class="note">The closest protocols whose token already trades, by category group then TVL. A peer the fit never saw is shown with what the held-out fit predicted for it.</p>' +
      '<table class="mini"><thead><tr><th>Peer</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th>Held-out check</th></tr></thead><tbody>' + peers + '</tbody></table>' +
      '<p class="note">' + esc(r.name) + ' records no token in DefiLlama\u2019s data as of ' + D.as_of +
      ' — that is not proof it has none. Never pay anyone to claim an airdrop for you.</p>';
    box.hidden = false;
    box.scrollIntoView({ block: 'start' });
  }

  // ---- live view ------------------------------------------------------------
  $('live-rows').innerHTML = D.live.map(function (p) {
    var cls = p.change_7d === null ? '' : (p.change_7d >= 0 ? 'up' : 'down');
    return '<tr><td><span class="name">' + esc(p.name) + '</span></td>' +
      '<td>' + esc(p.category || '—') + '</td>' +
      '<td>' + esc(p.chains.slice(0, 2).join(', ') || '—') + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td>' +
      '<td class="num"><b>' + (p.mcap_usd === null ? '—' : money(p.mcap_usd)) + '</b></td>' +
      '<td class="num ' + cls + '">' + pct(p.change_7d) + '</td></tr>';
  }).join('');

  // ---- model view -----------------------------------------------------------
  function coefTable(coefs, title) {
    return '<h3>' + title + '</h3><table class="mini"><thead><tr><th>Term</th><th class="num">Fitted coefficient</th></tr></thead><tbody>' +
      coefs.map(function (c) { return '<tr><td>' + esc(c.name) + '</td><td class="num">' + num(c.value, 4) + '</td></tr>'; }).join('') +
      '</tbody></table>';
  }
  $('coefs').innerHTML = coefTable(fit.value_coefficients, 'Value model — log(market cap)') +
    coefTable(fit.odds_coefficients, 'Odds model — logit P(records a token)');
  function splitTable(rows, cols) {
    return '<table class="mini"><thead><tr><th>Split</th><th class="num">Test rows</th>' +
      cols.map(function (c) { return '<th class="num">' + c[0] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (s) {
        return '<tr><td>' + esc(s.split) + '</td><td class="num">' + s.test_rows + '</td>' +
          cols.map(function (c) { return '<td class="num">' + num(s[c[1]], 3) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }
  $('heldout').innerHTML =
    '<h3>Value model</h3>' + splitTable(fit.value_splits, [['R² (log mcap)', 'r2'], ['Median error', 'med_ape']]) +
    '<h3>Odds model</h3>' + splitTable(fit.odds_splits, [['AUC', 'auc'], ['Log-loss', 'log_loss']]);
  $('baselines').innerHTML =
    '<h3>Median market-cap/TVL ratio</h3>' + splitTable(fit.value_baseline_ratio, [['R² (log mcap)', 'r2'], ['Median error', 'med_ape']]) +
    '<h3>Hand-set radar-2 formula as a predictor</h3>' + splitTable(fit.value_baseline_handset, [['R² (log mcap)', 'r2'], ['Median error', 'med_ape']]) +
    '<h3>Odds baseline — always the base rate</h3>' + splitTable(fit.odds_baseline_log_loss, [['AUC', 'auc'], ['Log-loss', 'log_loss']]);
  $('stability').innerHTML = '<table class="mini"><thead><tr><th>Split fit</th><th class="num">Spearman ρ vs handed-in board</th><th class="num">Top-10 overlap</th></tr></thead><tbody>' +
    fit.rank_stability.map(function (s) {
      return '<tr><td>' + esc(s.split) + '</td><td class="num">' + num(s.spearman, 3) + '</td><td class="num">' + s.top10_overlap + ' / 10</td></tr>';
    }).join('') + '</tbody></table>';
  $('m-train').textContent = String(fit.value_train_rows);
  $('m-trim').textContent = fit.value_trimmed_out.length + ' (' + fit.value_trimmed_out.join(', ') + ')';

  // ---- set-aside view -------------------------------------------------------
  $('aside-rows').innerHTML = D.set_aside.map(function (s) {
    return '<div class="aside-row"><b>' + s.count + ' protocols</b> — ' + esc(s.reason) +
      '<br><span>e.g. ' + s.examples.map(esc).join(', ') + '</span></div>';
  }).join('');

  // ---- routing --------------------------------------------------------------
  var tabs = document.querySelectorAll('#tabs button');
  function setTab(view) {
    tabs.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-view') === view); });
    $('controls').style.display = view === 'board' ? '' : 'none';
    $('stats').style.display = view === 'board' ? '' : 'none';
    $('lanes').style.display = view === 'board' ? '' : 'none';
    $('board-wrap').hidden = view !== 'board';
    $('live-wrap').hidden = view !== 'live';
    $('model-wrap').hidden = view !== 'model';
    $('aside-wrap').hidden = view !== 'aside';
    if (view !== 'board') $('detail').hidden = true;
  }
  tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      location.hash = '#/' + (b.getAttribute('data-view') === 'board' ? '' : b.getAttribute('data-view'));
    });
  });

  function route() {
    var h = location.hash || '#/';
    var path = h.slice(2);
    if (path.charAt(0) === '/') path = path.slice(1);
    var qi = path.indexOf('?');
    var query = {};
    if (qi >= 0) {
      path.slice(qi + 1).split('&').forEach(function (pair) {
        var kv = pair.split('=');
        if (kv[0]) query[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
      });
      path = path.slice(0, qi);
    }
    if (path.indexOf('protocol/') === 0) {
      setTab('board');
      renderBoard();
      renderDetail(path.slice('protocol/'.length));
      return;
    }
    if (path === 'live') { setTab('live'); return; }
    if (path === 'model') { setTab('model'); return; }
    if (path === 'aside') { setTab('aside'); return; }
    setTab('board');
    $('detail').hidden = true;
    window.scrollTo(0, 0);
    var hasCat = false;
    for (var ci = 0; ci < catSel.options.length; ci++) if (catSel.options[ci].value === query.category) hasCat = true;
    if (query.category && hasCat) {
      state.cat = query.category; catSel.value = query.category;
    }
    if (query.chain) { state.chain = query.chain; chainSel.value = query.chain; }
    if (query.sort) { state.sort = query.sort; $('sort').value = query.sort; }
    if (query.q) { state.q = query.q; $('q').value = query.q; }
    if (query.watch === '1') { state.watchOnly = true; $('watchonly').checked = true; }
    renderBoard();
  }

  $('q').addEventListener('input', function () { state.q = $('q').value; renderBoard(); });
  catSel.addEventListener('change', function () { state.cat = catSel.value; state.group = ''; renderBoard(); });
  chainSel.addEventListener('change', function () { state.chain = chainSel.value; renderBoard(); });
  $('sort').addEventListener('change', function () { state.sort = $('sort').value; renderBoard(); });
  $('watchonly').addEventListener('change', function () { state.watchOnly = $('watchonly').checked; renderBoard(); });
  window.addEventListener('hashchange', route);
  route();
})();

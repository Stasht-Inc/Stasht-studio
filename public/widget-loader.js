// public/widget-loader.js
// Contact Us widget loader. Customers paste:
//   <script src="https://studio.stasht.com/widget-loader.js" data-widget-id="w_xxxxxxxxxx" async></script>
// It injects one floating iframe pointing at the embed page on the same origin the script came from.
(function () {
  'use strict';

  // Front end only (Chris, 2026-10-06): a site whose admin pages share the template the snippet was
  // pasted into must not get the widget there. Checked before anything else: no frame, no request.
  // Which other pages show it (the home page, plus the widget's "Also show on these pages", minus its
  // "Hide on these pages") is checked by the embed, which has the config: it gets this page's path as
  // ?path= below, and every later path on a single-page site (reportPath). The frame stays hidden and
  // zero-sized until the embed says the page shows the widget, so a hidden page never shows any of it.
  // <admin-skip> Copied verbatim from widget-core.js (tests/widget/widget-paths.test.mjs checks they match).
  var ADMIN_PATH_SEGMENTS = ['admin', 'wp-admin', 'administrator', 'wp-login.php'];

  function isAdminPath(pathname) {
    if (typeof pathname !== 'string') return false;
    var first = pathname.split('/')[1] || '';
    try { first = decodeURIComponent(first); } catch (e) { /* malformed escape: compare as is */ }
    return ADMIN_PATH_SEGMENTS.indexOf(first.toLowerCase()) !== -1;
  }
  // </admin-skip>
  if (isAdminPath(window.location.pathname)) return;

  // Studio's Front Desk preview frames the customer's own site and draws its own widget over it (Chris, 12 Dec 2026):
  // the site's live widget stays out of that frame, or the two cards show at once. The frame keeps its name across
  // the site's links. Same string as PREVIEW_FRAME_NAME in components/widgets/preview/FrontDeskHomepagePreview.tsx.
  try { if (window.name === 'stasht-front-desk-preview') return; } catch (e) { /* no window name: carry on */ }

  // currentScript is null for some async/injected loads; fall back to finding our own tag.
  var script = document.currentScript
    || document.querySelector('script[data-widget-id][src*="widget-loader.js"]');
  if (!script) return;
  // An app that injects this tag and removes it again before it runs (e.g. Studio's login page
  // unmounting) means "don't install": otherwise the widget would appear after the page is gone.
  if (script.isConnected === false) return;

  var scriptSrc = script.getAttribute('src');
  if (!scriptSrc) return; // inline script with no src: nothing to derive our origin from

  var widgetId = script.getAttribute('data-widget-id');
  if (!widgetId || !/^w_[a-z0-9]{10}$/.test(widgetId)) return;

  var frameId = 'stasht-widget-' + widgetId;
  if (document.getElementById(frameId)) return; // already installed on this page

  var base;
  try { base = new URL(script.src, window.location.href).origin; } catch (e) { return; }

  // Click-through (wdy2xh1tjc): the embed reports its visible parts ("hit rects") and the iframe is
  // clipped to them, so the transparent rest of its rectangle no longer swallows the host page's
  // clicks. No rects (an older cached embed) or no clip-path path() support: no clip, as before.
  var canClip = false;
  try { canClip = !!(window.CSS && CSS.supports && CSS.supports('clip-path', "path('M0 0H1V1H0Z')")); } catch (e) { /* no clip */ }

  // Ask us… (Chris, 9 Dec 2026): a link with ?stasht_ask=<itemId>&stasht_src=<surface> (a newsletter's product card) opens
  // Front Desk on that product. Read once, passed to the embed, and taken out of the address (keeping every other
  // parameter and the hash) so a reload doesn't ask again. A page without them is untouched.
  // <ask-params> Copied verbatim from widget-core.js (tests/widget/widget-ask.test.mjs checks they match).
  var ASK_PARAM = 'stasht_ask';
  var ASK_SRC_PARAM = 'stasht_src';
  var ASK_SURFACES = ['storeel', 'newsletter', 'site', 'preview'];
  var ASK_NAME_MAX = 200;

  function askSurfaceFrom(value) {
    return typeof value === 'string' && ASK_SURFACES.indexOf(value) !== -1 ? value : null;
  }

  function askProductId(value) {
    var s = typeof value === 'number' ? String(value) : value;
    if (typeof s !== 'string' || !/^[1-9][0-9]{0,15}$/.test(s)) return null;
    return Number(s);
  }

  function askProductFrom(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = askProductId(raw.id);
    if (id === null) return null;
    var name = typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim().slice(0, ASK_NAME_MAX) : '';
    return { id: id, name: name };
  }

  function askFromSearch(search) {
    if (typeof search !== 'string' || search.length < 2) return null;
    var parts = search.replace(/^\?/, '').split('&');
    var id = null, surface = null, rest = [], found = false;
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!part) continue;
      var eq = part.indexOf('=');
      var key = eq === -1 ? part : part.slice(0, eq);
      var value = eq === -1 ? '' : part.slice(eq + 1);
      try { key = decodeURIComponent(key.replace(/\+/g, ' ')); } catch (e) { /* malformed escape: compare as is */ }
      if (key !== ASK_PARAM && key !== ASK_SRC_PARAM) {
        rest.push(part);
        continue;
      }
      found = true;
      try { value = decodeURIComponent(value.replace(/\+/g, ' ')); } catch (e) { value = ''; }
      if (key === ASK_PARAM) id = askProductId(value);
      else surface = askSurfaceFrom(value);
    }
    if (!found) return null;
    return { id: id, surface: surface, search: rest.length ? '?' + rest.join('&') : '' };
  }
  // </ask-params>
  var pageAsk = null;
  try { pageAsk = askFromSearch(window.location.search); } catch (e) { pageAsk = null; }
  if (pageAsk) {
    try {
      window.history.replaceState(window.history.state, '', window.location.pathname + pageAsk.search + (window.location.hash || ''));
    } catch (e) { /* history locked down: the parameters stay, a reload asks again */ }
  }
  // Stasht's own pages (a published campaign, "storeel") say so: the widget shows there whatever its page lists say.
  var pageSurface = askSurfaceFrom(script.getAttribute('data-surface'));

  var src = base + '/widget-embed.html'
    + '?w=' + encodeURIComponent(widgetId)
    + '&host=' + encodeURIComponent(window.location.origin)
    + '&vw=' + encodeURIComponent(window.innerWidth)
    + '&vh=' + encodeURIComponent(window.innerHeight)
    + '&path=' + encodeURIComponent(window.location.pathname)
    // The frame sits at the viewport's corner (Chris's Front Desk design, 9 Dec 2026) and the embed pads itself to
    // its insets: 28 px from the corner, or 12 / 16 px below 620 px. An older embed ignores this and pads as before.
    + '&edge=1'
    // Where the frame can be clipped, this page draws the widget's shadows (drawShade): the frame is then clipped tight
    // to the visible parts, and clicks a few pixels from them reach the page. An older embed ignores this.
    + (canClip ? '&shade=1' : '')
    // Ask us…: an older embed ignores these.
    + (pageSurface ? '&surface=' + encodeURIComponent(pageSurface) : '')
    + (pageAsk && pageAsk.id ? '&ask=' + encodeURIComponent(pageAsk.id) + '&ask_src=' + encodeURIComponent(pageAsk.surface || 'site') : '');

  var frame = document.createElement('iframe');
  frame.id = frameId;
  frame.src = src;
  frame.title = 'Contact us';
  frame.setAttribute('scrolling', 'auto');
  // Hidden and zero-sized until the embed page reports how big it wants to be. Applied with
  // !important so host-page CSS (e.g. `iframe { border: 1px solid }`) can't override the essentials.
  var styles = {
    'position': 'fixed', 'bottom': '0', 'right': '0', 'width': '0', 'height': '0', 'border': '0',
    'background': 'transparent', 'z-index': '2147483000', 'color-scheme': 'normal',
    'max-width': '100vw', 'max-height': '100vh', 'visibility': 'hidden'
  };
  function setStyles(map) {
    for (var k in map) {
      if (Object.prototype.hasOwnProperty.call(map, k)) frame.style.setProperty(k, map[k], 'important');
    }
  }
  setStyles(styles);

  // <hit-area> Copied verbatim from widget-core.js (tests/widget/widget-core.test.mjs checks they match).
  function sanitizeHitRects(raw, frameW, frameH) {
    var MAX = 6;
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX) return null;
    var W = frameW, H = frameH;
    if (typeof W !== 'number' || typeof H !== 'number' || !(W > 0) || !(H > 0) || !isFinite(W) || !isFinite(H)) return null;
    var num = function (n) { return typeof n === 'number' && isFinite(n); };
    var clamp = function (n, max) { return Math.max(0, Math.min(max, n)); };
    var round = function (n) { return Math.round(n * 100) / 100; };
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var r = raw[i];
      if (!r || typeof r !== 'object') return null;
      var rad = r.r === undefined ? 0 : r.r;
      if (!num(r.x) || !num(r.y) || !num(r.w) || !num(r.h) || !num(rad) || r.w < 0 || r.h < 0) return null;
      var x0 = clamp(r.x, W), y0 = clamp(r.y, H), x1 = clamp(r.x + r.w, W), y1 = clamp(r.y + r.h, H);
      if (x1 - x0 < 1 || y1 - y0 < 1) continue; // nothing of it inside the frame
      out.push({
        x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0),
        r: round(Math.max(0, Math.min(rad, (x1 - x0) / 2, (y1 - y0) / 2))),
      });
    }
    return out.length ? out : null;
  }

  function hitClipPath(rects) {
    var f = function (n) { return String(Math.round(n * 100) / 100); };
    var d = [];
    for (var i = 0; i < rects.length; i++) {
      var x = rects[i].x, y = rects[i].y, w = rects[i].w, h = rects[i].h, r = rects[i].r || 0;
      if (r > 0) {
        var a = 'A' + f(r) + ' ' + f(r) + ' 0 0 1 ';
        d.push('M' + f(x + r) + ' ' + f(y) + 'H' + f(x + w - r) + a + f(x + w) + ' ' + f(y + r)
          + 'V' + f(y + h - r) + a + f(x + w - r) + ' ' + f(y + h)
          + 'H' + f(x + r) + a + f(x) + ' ' + f(y + h - r)
          + 'V' + f(y + r) + a + f(x + r) + ' ' + f(y) + 'Z');
      } else {
        d.push('M' + f(x) + ' ' + f(y) + 'H' + f(x + w) + 'V' + f(y + h) + 'H' + f(x) + 'Z');
      }
    }
    return "path('" + d.join(' ') + "')";
  }
  // </hit-area>

  // Shadows on the host page (Chris's Front Desk design, 9 Dec 2026). The panel's, callout's and launcher's soft
  // shadows reach up to ~54 px beyond them; inside the clipped frame that room swallowed the page's clicks. With
  // ?shade=1 the embed sends their rects ("shade", by kind) and this layer under the frame draws them. It never takes a
  // click (pointer-events: none) and only ever draws the fixed shadows below, picked by kind.
  // <host-shade> Copied verbatim from widget-core.js (tests/widget/widget-hit.test.mjs checks they match).
  var SHADE_SHADOWS = {
    panel: '0 22px 51px -12px rgba(20, 17, 14, .34), 0 3px 11px -4px rgba(20, 17, 14, .14)',
    callout: '0 20px 48px -14px rgba(20, 17, 14, .36), 0 2px 9px -4px rgba(20, 17, 14, .12)',
    launcher: '0 13px 29px -8px rgba(20, 17, 14, .45)',
  };

  function sanitizeShadeRects(raw, frameW, frameH) {
    var MAX = 6;
    if (!Array.isArray(raw) || raw.length > MAX) return [];
    var W = frameW, H = frameH;
    if (typeof W !== 'number' || typeof H !== 'number' || !(W > 0) || !(H > 0) || !isFinite(W) || !isFinite(H)) return [];
    var num = function (n) { return typeof n === 'number' && isFinite(n); };
    var clamp = function (n, max) { return Math.max(0, Math.min(max, n)); };
    var round = function (n) { return Math.round(n * 100) / 100; };
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var r = raw[i];
      if (!r || typeof r !== 'object') return [];
      if (!Object.prototype.hasOwnProperty.call(SHADE_SHADOWS, r.k)) return [];
      if (!num(r.x) || !num(r.y) || !num(r.w) || !num(r.h) || !num(r.r) || r.w < 0 || r.h < 0) return [];
      var x0 = clamp(r.x, W), y0 = clamp(r.y, H), x1 = clamp(r.x + r.w, W), y1 = clamp(r.y + r.h, H);
      if (x1 - x0 < 1 || y1 - y0 < 1) continue;
      out.push({
        x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0),
        r: round(Math.max(0, Math.min(r.r, (x1 - x0) / 2, (y1 - y0) / 2))), k: r.k, pop: r.pop === true,
      });
    }
    return out;
  }
  // </host-shade>

  // The Side bookmark (Chris's "Front-end launcher", 11 Dec 2026) sits halfway down the page: the embed sends the
  // distance from the frame's bottom to its centre (anchor.mid). Anything else: the frame stays on the bottom edge.
  // <frame-anchor> Copied verbatim from widget-core.js (tests/widget/widget-launcher.test.mjs checks they match).
  function frameBottom(anchor, frameH) {
    if (!anchor || typeof anchor !== 'object') return '0';
    var mid = anchor.mid, h = frameH;
    if (typeof mid !== 'number' || !isFinite(mid) || typeof h !== 'number' || !isFinite(h) || h <= 0 || mid < 0 || mid > h) return '0';
    var px = function (n) { return String(Math.round(n)) + 'px'; };
    return 'max(0px, min(calc(50% - ' + px(mid) + '), calc(100% - ' + px(h) + ')))';
  }
  // </frame-anchor>

  var shadeLayer = document.createElement('div');
  shadeLayer.id = frameId + '-shade';
  shadeLayer.setAttribute('aria-hidden', 'true');
  function setLayerStyles(map) {
    for (var k in map) {
      if (Object.prototype.hasOwnProperty.call(map, k)) shadeLayer.style.setProperty(k, map[k], 'important');
    }
  }
  setLayerStyles({
    'position': 'fixed', 'bottom': '0', 'right': '0', 'width': '0', 'height': '0', 'margin': '0', 'padding': '0',
    'border': '0', 'background': 'transparent', 'overflow': 'visible', 'pointer-events': 'none',
    'z-index': '2147482999', 'max-width': '100vw', 'max-height': '100vh', 'visibility': 'hidden'
  });
  var shades = {}; // kind -> its element, kept so the launcher's shadow can follow its pill as it grows
  var calmMotion = false;
  try { calmMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { /* motion */ }
  // The launcher's label slides out over 280 ms (widget-embed.html .launch-label): its shadow follows at that pace.
  var LAUNCHER_EASE = '.28s cubic-bezier(.2, .8, .3, 1)';

  function drawShade(list) {
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      seen[s.k] = true;
      var el = shades[s.k];
      var fresh = !el;
      if (fresh) {
        el = document.createElement('div');
        shades[s.k] = el;
        shadeLayer.appendChild(el);
      }
      var css = {
        'position': 'absolute', 'margin': '0', 'padding': '0', 'border': '0', 'background': 'transparent',
        'pointer-events': 'none', 'box-sizing': 'border-box', 'box-shadow': SHADE_SHADOWS[s.k],
        'left': s.x + 'px', 'top': s.y + 'px', 'width': s.w + 'px', 'height': s.h + 'px', 'border-radius': s.r + 'px'
      };
      if (!calmMotion && s.k === 'launcher' && !fresh) {
        css.transition = 'left ' + LAUNCHER_EASE + ', width ' + LAUNCHER_EASE;
      } else if (!calmMotion && s.k === 'callout' && fresh && s.pop) {
        // The callout fades in and lifts over 340 ms (widget-embed.html .callout.pop): its shadow fades in with it.
        css.opacity = '0';
        css.transition = 'opacity .34s ease';
      } else {
        css.transition = 'none';
      }
      for (var k in css) {
        if (Object.prototype.hasOwnProperty.call(css, k)) el.style.setProperty(k, css[k], 'important');
      }
      if (css.opacity === '0') {
        el.getBoundingClientRect(); // start the fade from 0
        el.style.setProperty('opacity', '1', 'important');
      } else {
        el.style.setProperty('opacity', '1', 'important');
      }
    }
    for (var kind in shades) {
      if (Object.prototype.hasOwnProperty.call(shades, kind) && !seen[kind]) {
        shades[kind].remove();
        delete shades[kind];
      }
    }
  }

  function clearShade() {
    drawShade([]);
    setLayerStyles({ 'width': '0', 'height': '0', 'visibility': 'hidden' });
  }

  // Single-page sites (Chris 11 Nov 2026): a page change through history.pushState/replaceState or the
  // back button doesn't reload this script, so tell the embed the new path; it answers with a 'hide'
  // (soft) or a 'resize'. Messages posted before the embed page has loaded would be lost, so nothing
  // is sent until it has said something, and then the path it doesn't know yet is sent at once.
  var embedPath = window.location.pathname;
  var embedReady = false;

  function reportPath() {
    if (!embedReady || !frame.isConnected || !frame.contentWindow) return;
    var path = window.location.pathname;
    if (path === embedPath) return;
    embedPath = path;
    frame.contentWindow.postMessage({ source: 'stasht-widget-host', id: widgetId, type: 'path', path: path }, base);
  }

  // history is wrapped once per page (an app that adds and removes this script, e.g. Studio's Storeel page, would
  // otherwise stack a wrapper per visit); every loader on the page listens through it, until its frame is gone.
  var installed = false; // the frame is on the page (set when it is appended)
  function onNavigate() {
    if (installed && !frame.isConnected) {
      var hub = window.__stashtWidgetNav || [];
      var at = hub.indexOf(onNavigate);
      if (at !== -1) hub.splice(at, 1);
      return;
    }
    setTimeout(reportPath, 0);
  }

  if (!window.__stashtWidgetNav) {
    window.__stashtWidgetNav = [];
    var navAll = function () {
      var list = (window.__stashtWidgetNav || []).slice();
      for (var n = 0; n < list.length; n++) list[n]();
    };
    try {
      ['pushState', 'replaceState'].forEach(function (name) {
        var original = window.history[name];
        if (typeof original !== 'function') return;
        window.history[name] = function () {
          var result = original.apply(this, arguments);
          navAll();
          return result;
        };
      });
    } catch (e) { /* history locked down: pages that reload still get the right answer */ }
    window.addEventListener('popstate', navAll);
  }
  window.__stashtWidgetNav.push(onNavigate);

  // Ask us… on a page's own product cards: window.StashtFrontDesk.ask({ id, name, surface }). Queued until the embed has
  // spoken (it may not be listening yet), then posted to it only. An older embed ignores the message. Defined once per
  // page: with several widgets the first one answers, unless its frame has gone (then the next loader takes over).
  var askQueue = [];

  function flushAsks() {
    if (!embedReady || !frame.isConnected || !frame.contentWindow) return;
    while (askQueue.length) frame.contentWindow.postMessage(askQueue.shift(), base);
  }

  function ask(options) {
    var product = askProductFrom(options);
    if (!product) return false;
    askQueue.push({
      source: 'stasht-widget-host', id: widgetId, type: 'ask', product: product,
      surface: askSurfaceFrom(options.surface) || pageSurface || 'site'
    });
    if (askQueue.length > 5) askQueue.shift(); // a burst of taps before the widget is up: the latest few
    // Focus into the frame now, inside the visitor's tap: browsers only let focus move into an iframe during a user
    // action, and the embed then puts it on the form's first field.
    try { if (frame.isConnected) frame.focus(); } catch (e) { /* focus stays on the page */ }
    flushAsks();
    return true;
  }

  // Website button or link flows (Chris, 31 Dec 2026, Paneless Glass: "Get a Quote"): a link ending #stasht-<handle> on
  // this page, or any element with data-stasht-flow="<handle>", opens Front Desk on that flow. One click catcher on the
  // page (capture phase, so the site's own scroll-to-anchor scripts see it handled); the handle goes to the embed through
  // the Ask us… queue above. Once the embed has said which handles the widget has, every other link and button works as
  // usual. A page opened with #stasht-<handle> (a link from another page) opens it too, and the hash is taken out of
  // the address so a reload doesn't open it again. An older embed ignores the message.
  // <flow-links>
  var FLOW_LINK_HASH = '#stasht-';
  var FLOW_LINK_ATTR = 'data-stasht-flow';
  var FLOW_HANDLE_MAX = 40;
  var FLOW_HANDLES_MAX = 10;

  // A flow's short name as the web API stores it (WidgetContextFlow::LINK_HANDLE_PATTERN): trimmed and lowercased,
  // letters, digits and dashes, no dash at either end, at most 40. Anything else: null.
  function flowHandleFrom(value) {
    if (typeof value !== 'string') return null;
    var handle = value.replace(/^\s+|\s+$/g, '').toLowerCase();
    if (handle.length > FLOW_HANDLE_MAX || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(handle)) return null;
    return handle;
  }

  // "#stasht-quote" (any case, escaped or not) → "quote"; any other hash → null.
  function flowHandleFromHash(hash) {
    if (typeof hash !== 'string' || hash.length <= FLOW_LINK_HASH.length) return null;
    var raw = hash;
    try { raw = decodeURIComponent(hash); } catch (e) { /* malformed escape: as is */ }
    if (raw.slice(0, FLOW_LINK_HASH.length).toLowerCase() !== FLOW_LINK_HASH) return null;
    return flowHandleFrom(raw.slice(FLOW_LINK_HASH.length));
  }

  // A link (its resolved address, a.href) opens a flow here when it is this page's own address with #stasht-<handle>:
  // the handle. A link to another page is followed instead, and that page opens the flow when it loads.
  function flowHandleFromLink(href, here) {
    if (typeof href !== 'string' || typeof here !== 'string') return null;
    var at = href.indexOf('#');
    if (at === -1) return null;
    var handle = flowHandleFromHash(href.slice(at));
    if (!handle) return null;
    var hereAt = here.indexOf('#');
    return href.slice(0, at) === (hereAt === -1 ? here : here.slice(0, hereAt)) ? handle : null;
  }

  // The embed's list of the widget's handles ({ type: 'link-flows', handles }), checked; null when it isn't a list.
  function flowHandlesFrom(raw) {
    if (!Array.isArray(raw)) return null;
    var out = [];
    for (var i = 0; i < raw.length && out.length < FLOW_HANDLES_MAX; i++) {
      var handle = flowHandleFrom(raw[i]);
      if (handle && out.indexOf(handle) === -1) out.push(handle);
    }
    return out;
  }
  // </flow-links>
  var flowHandles = null; // the widget's handles, once the embed has said (null: not known yet, so any is passed on)

  function openFlow(handle) {
    if (!handle || (flowHandles && flowHandles.indexOf(handle) === -1)) return false;
    askQueue.push({ source: 'stasht-widget-host', id: widgetId, type: 'flow', handle: handle });
    if (askQueue.length > 5) askQueue.shift();
    // Focus into the frame inside the visitor's click, as ask() does.
    try { if (frame.isConnected) frame.focus(); } catch (e) { /* focus stays on the page */ }
    flushAsks();
    return true;
  }

  function flowFromHash() {
    if (installed && !frame.isConnected) return;
    var handle = flowHandleFromHash(window.location.hash || '');
    if (!handle || !openFlow(handle)) return;
    try {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    } catch (e) { /* history locked down: the hash stays */ }
  }

  function onFlowClick(event) {
    if (installed && !frame.isConnected) {
      try { document.removeEventListener('click', onFlowClick, true); } catch (e) { /* nothing to remove */ }
      return;
    }
    if (!event || event.defaultPrevented) return; // another widget on the page (or the site) already took it
    var target = event.target;
    if (target && typeof target.closest !== 'function') target = target.parentElement;
    if (!target || typeof target.closest !== 'function') return;
    var handle = null;
    var holder = target.closest('[' + FLOW_LINK_ATTR + ']');
    if (holder) {
      handle = flowHandleFrom(holder.getAttribute(FLOW_LINK_ATTR));
    } else {
      var link = target.closest('a[href]');
      // A new tab or window (a modifier key, the middle button) is the visitor's choice: that page opens the flow.
      if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      handle = flowHandleFromLink(link.href, window.location.href);
    }
    if (handle && openFlow(handle)) event.preventDefault();
  }

  try {
    if (document.addEventListener) document.addEventListener('click', onFlowClick, true);
    window.addEventListener('hashchange', flowFromHash);
    flowFromHash();
  } catch (e) { /* a page that blocks listeners: no website buttons there */ }

  window.addEventListener('message', function onFrameMessage(event) {
    if (installed && !frame.isConnected) { // this frame was taken off the page: stop listening
      if (window.removeEventListener) window.removeEventListener('message', onFrameMessage);
      return;
    }
    // Only accept messages from our own iframe.
    if (event.origin !== base || event.source !== frame.contentWindow) return;
    var msg = event.data;
    if (!msg || msg.source !== 'stasht-widget' || msg.id !== widgetId) return;

    if (!embedReady) {
      embedReady = true;
      onNavigate();
      flushAsks();
    }

    // The widget's website button handles (link flows), from its config: only those are caught from now on.
    if (msg.type === 'link-flows') {
      var handles = flowHandlesFrom(msg.handles);
      if (handles) flowHandles = handles;
      return;
    }

    if (msg.type === 'hide') {
      // Not on this page (soft): keep the frame for a later page of a single-page site. Anything
      // else (paused, unknown widget, an older embed): remove it, as before.
      // Back to the frame's starting state (hidden, zero-sized), which the embed measures from.
      if (msg.soft) {
        setStyles({ 'width': '0', 'height': '0', 'visibility': 'hidden' });
        clearShade();
      } else {
        frame.remove();
        shadeLayer.remove();
      }
      return;
    }

    if (msg.type === 'resize') {
      // FRAME_MAX_W / FRAME_MAX_H in widget-core.js: a phone-wide panel, and the tall thread with room for its shadow.
      var width = Math.max(0, Math.min(Number(msg.width) || 0, 704));
      var height = Math.max(0, Math.min(Number(msg.height) || 0, 880));
      var next = { 'width': width + 'px', 'height': height + 'px', 'visibility': 'visible', 'bottom': frameBottom(msg.anchor, height) };
      if (msg.position === 'bottom-left') {
        next.left = '0';
        next.right = 'auto';
      } else {
        next.right = '0';
        next.left = 'auto';
      }
      var rects = canClip ? sanitizeHitRects(msg.hit, width, height) : null;
      if (rects) next['clip-path'] = hitClipPath(rects);
      else frame.style.removeProperty('clip-path');
      setStyles(next);
      // The shadow layer sits exactly where the frame is. Shadows only with a clip (an unclipped frame draws its own).
      setLayerStyles({ 'width': next.width, 'height': next.height, 'visibility': 'visible', 'left': next.left, 'right': next.right, 'bottom': next.bottom });
      drawShade(rects ? sanitizeShadeRects(msg.shade, width, height) : []);
    }
  });

  (document.body || document.documentElement).appendChild(shadeLayer);
  (document.body || document.documentElement).appendChild(frame);
  installed = true;

  // Every loader on the page registers here; window.StashtFrontDesk.ask (defined once, never over another script's)
  // hands an ask to the widget it names ({ widget: 'w_…' }), else to the first one still on the page.
  try {
    var registry = window.__stashtFrontDesk || (window.__stashtFrontDesk = []);
    registry.push({ widgetId: widgetId, ask: ask, isAlive: function () { return frame.isConnected; } });
    if (!window.StashtFrontDesk || typeof window.StashtFrontDesk.ask !== 'function') {
      window.StashtFrontDesk = {
        ask: function (options) {
          var list = window.__stashtFrontDesk || [];
          var want = options && typeof options.widget === 'string' ? options.widget : null;
          for (var i = 0; i < list.length; i++) {
            if (list[i].isAlive() && (!want || list[i].widgetId === want)) return list[i].ask(options);
          }
          return false;
        }
      };
    }
  } catch (e) { /* a page that froze window: no Ask us… there */ }
})();

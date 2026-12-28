/* =========================================================
   Proper Peptides  |  shared behaviour
   Age gate, mobile nav, cart (localStorage), toast, helpers
   ========================================================= */

// ---------- Store settings (edit these) ----------
const STORE = {
  venmoUser: "theproperpeptides",                 // https://www.venmo.com/u/theproperpeptides
  cashTag: "theproperpeptides",                   // https://cash.app/$theproperpeptides
  ownerEmails: ["properpeptide@gmail.com"],        // display only; orders are emailed by api/order.js
  listPrice: 120,                                 // retail list price per box
  // Retail volume tiers apply to the mixed-SKU box count in the cart
  volumeTiers: [
    { min: 12, price: 102 },
    { min: 6,  price: 108 },
    { min: 1,  price: 120 }
  ],
  freeShipQty: 6,                                 // boxes needed for free FedEx shipping
  cartTtlMs: 14 * 24 * 60 * 60 * 1000,            // keep the cart for 14 days after the last change
  shipping: [
    { id: "ground",    name: "FedEx Ground",    price: 15, eta: "3 to 5 business days" },
    { id: "2day",      name: "FedEx 2Day",      price: 25, eta: "2 business days" },
    { id: "overnight", name: "FedEx Overnight", price: 50, eta: "Next business day" }
  ]
};

// Unit price for a mixed-SKU box count: $120 list, $108 at 6+, $102 at 12+
function unitPriceForBoxes(qty) {
  const n = Number(qty) || 0;
  const tier = STORE.volumeTiers.find(t => n >= t.min);
  return tier ? tier.price : STORE.listPrice;
}

// Shipping cost for a method id and box count (free at STORE.freeShipQty or more)
function shippingFor(methodId, qty) {
  const m = STORE.shipping.find(x => x.id === methodId);
  if (!m) return 0;
  return qty >= STORE.freeShipQty ? 0 : m.price;
}

// Order id like PP7K2Q9X (PP + 6 uppercase chars)
function orderNumber() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = 'PP';
  for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

// Payment deep links with the amount pre filled
function venmoLink(amount, note) {
  return 'https://venmo.com/' + STORE.venmoUser + '?txn=pay&amount=' + Number(amount).toFixed(2) + '&note=' + encodeURIComponent(note);
}
function cashLink(amount) {
  return 'https://cash.app/$' + STORE.cashTag + '/' + Number(amount).toFixed(2);
}

// ---------- Age gate ----------
// The inline script in <head> hides the gate before first paint when pp_age_ok is set;
// this keeps the state in sync and wires the buttons. localStorage persists across pages and visits.
(function ageGate() {
  const gate = document.getElementById('ageGate');
  if (!gate) return;
  let ok = false;
  try { ok = localStorage.getItem('pp_age_ok') === '1'; } catch (e) {}
  if (ok) { gate.hidden = true; document.documentElement.classList.add('age-ok'); return; }
  document.body.style.overflow = 'hidden';
  gate.querySelector('.yes').addEventListener('click', () => {
    try { localStorage.setItem('pp_age_ok', '1'); } catch (e) {}
    gate.hidden = true;
    document.documentElement.classList.add('age-ok');
    document.body.style.overflow = '';
  });
  gate.querySelector('.no').addEventListener('click', () => {
    window.location.href = 'https://www.google.com';
  });
})();

// ---------- Mobile nav ----------
(function nav() {
  const btn = document.getElementById('navToggle');
  const nav = document.getElementById('mainNav');
  if (!btn || !nav) return;
  btn.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    btn.setAttribute('aria-expanded', open);
  });
})();

// ---------- Toast ----------
function toast(msg, ms = 2200) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- Cart ----------
// Items live in localStorage under pp_cart. A companion timestamp (pp_cart_updated)
// is refreshed on every change. Carts older than STORE.cartTtlMs are cleared on the
// next read. There is no short session timer.
const Cart = {
  key: 'pp_cart',
  updatedKey: 'pp_cart_updated',
  legacyTimerKey: 'pp_cart_started',
  ttl: STORE.cartTtlMs,
  readRaw() { try { return JSON.parse(localStorage.getItem(this.key)) || {}; } catch { return {}; } },
  expireIfStale() {
    try { localStorage.removeItem(this.legacyTimerKey); } catch (e) {}
    const raw = this.readRaw();
    if (!Object.keys(raw).length) { localStorage.removeItem(this.updatedKey); return; }
    const updated = Number(localStorage.getItem(this.updatedKey));
    if (!updated) { localStorage.setItem(this.updatedKey, String(Date.now())); return; }
    if (Date.now() - updated > this.ttl) {
      localStorage.removeItem(this.key);
      localStorage.removeItem(this.updatedKey);
    }
  },
  get() { this.expireIfStale(); return this.readRaw(); },
  save(c) {
    localStorage.setItem(this.key, JSON.stringify(c));
    if (Object.keys(c).length) localStorage.setItem(this.updatedKey, String(Date.now()));
    else localStorage.removeItem(this.updatedKey);
    this.badge();
  },
  add(id, qty = 1) { const c = this.get(); c[id] = (c[id] || 0) + qty; this.save(c); },
  set(id, qty) { const c = this.get(); if (qty <= 0) delete c[id]; else c[id] = qty; this.save(c); },
  remove(id) { const c = this.get(); delete c[id]; this.save(c); },
  clear() { localStorage.removeItem(this.key); localStorage.removeItem(this.updatedKey); localStorage.removeItem(this.legacyTimerKey); this.badge(); },
  count() { return Object.values(this.get()).reduce((a, b) => a + b, 0); },
  unitPrice() { return unitPriceForBoxes(this.count()); },
  items() {
    const c = this.get();
    const unit = unitPriceForBoxes(Object.values(c).reduce((a, b) => a + b, 0));
    return Object.keys(c).map(id => {
      const p = PRODUCTS.find(x => x.id === id);
      if (!p) return null;
      return { ...p, qty: c[id], listPrice: p.price, price: unit };
    }).filter(Boolean);
  },
  subtotal() { return this.items().reduce((s, i) => s + i.price * i.qty, 0); },
  badge() {
    document.querySelectorAll('.cart-count').forEach(el => {
      const n = this.count();
      el.textContent = n;
      el.style.display = n ? 'grid' : 'none';
    });
  }
};

function money(n) { return '$' + Number(n).toFixed(2); }

// Buttons anywhere with data-add="productId"
document.addEventListener('click', e => {
  const b = e.target.closest('[data-add]');
  if (!b) return;
  const p = PRODUCTS.find(x => x.id === b.dataset.add);
  if (!p) return;
  if (!p.price) { toast('Price not set yet. Contact us to order.'); return; }
  Cart.add(p.id, 1);
  toast(p.name + ' added to cart');
});

document.addEventListener('DOMContentLoaded', () => { Cart.badge(); });

// ---------- Lightbox (Certificate of Analysis viewer) ----------
// Any element with data-coa="productId" opens that product's certificate.
const Lightbox = {
  el: null, last: null,
  build() {
    if (this.el) return this.el;
    const el = document.createElement('div');
    el.className = 'lightbox'; el.hidden = true; el.tabIndex = -1;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Certificate of Analysis');
    el.innerHTML = '<div class="lb-inner">' +
      '<button type="button" class="lb-close" aria-label="Close certificate viewer">&times;</button>' +
      '<img class="lb-img" alt="">' +
      '<div class="lb-bar"><span class="lb-caption"></span><a class="lb-download" download>Download</a></div>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('.lb-close')) this.close(); });
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
      if (e.key !== 'Tab') return;
      // keep focus inside the dialog
      const f = el.querySelectorAll('button, a[href]'); const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    this.el = el; return el;
  },
  open({ src, alt, caption, download }) {
    const el = this.build(); this.last = document.activeElement;
    const img = el.querySelector('.lb-img'); img.src = src; img.alt = alt || caption || '';
    el.querySelector('.lb-caption').textContent = caption || '';
    const dl = el.querySelector('.lb-download'); const file = download || src;
    dl.href = file; dl.setAttribute('download', file.split('/').pop());
    el.hidden = false; document.body.style.overflow = 'hidden';
    el.querySelector('.lb-close').focus();
  },
  close() {
    if (!this.el || this.el.hidden) return;
    this.el.hidden = true; document.body.style.overflow = '';
    if (this.last && this.last.focus) this.last.focus();
  },
  isOpen() { return !!this.el && !this.el.hidden; }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-coa]');
  if (!b) return;
  const p = PRODUCTS.find(x => x.id === b.dataset.coa);
  if (!p || !p.coa) return;
  e.preventDefault();
  Lightbox.open({ src: p.coa, alt: p.name + ' Certificate of Analysis, lot ' + p.lot, caption: p.name + ' ' + p.subtitle + ' \u00b7 Lot ' + p.lot, download: p.coa });
});

// ---------- Helpers used by pages ----------
function tileHTML(p) {
  return `<a class="tile ${p.color}" href="peptides.html#${p.id}">
    <img src="${p.image}" alt="${p.name} ${p.subtitle}">
    <span>${p.name === 'CJC-1295' ? 'CJC 1295' : p.name.charAt(0) + p.name.slice(1).toLowerCase()}</span>
  </a>`;
}

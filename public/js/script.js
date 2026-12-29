/* =========================================================
   Sufra Home Bakery - client-side JavaScript
   1. Mobile navigation menu (all pages)
   2. Menu page: products loaded from Azure SQL via /api/products, with search and filters
   3. Order page: items loaded from the database, live price total,
      client-side validation and submission to /api/orders
   ========================================================= */

(function () {
  'use strict';

  /* ---------- 1. Mobile navigation ---------- */
  const navToggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('site-nav');

  if (navToggle && nav) {
    navToggle.addEventListener('click', function () {
      const open = navToggle.getAttribute('aria-expanded') === 'true';
      navToggle.setAttribute('aria-expanded', String(!open));
      nav.classList.toggle('is-open', !open);
      navToggle.querySelector('.visually-hidden').textContent = open ? 'Open menu' : 'Close menu';
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) {
        navToggle.click();
        navToggle.focus();
      }
    });
  }

  /* Shared helpers */
  let productsCache = null;
  function loadProducts() {
    if (!productsCache) {
      productsCache = fetch('/api/products').then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      });
    }
    return productsCache;
  }

  function formatLYD(value) {
    return Number(value).toFixed(2) + ' LYD';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent prevents HTML injection
    return node;
  }

  /* ---------- 2. Menu page ---------- */
  const grid = document.getElementById('menu-grid');
  if (grid) {
    const status = document.getElementById('menu-status');
    const search = document.getElementById('search');
    const category = document.getElementById('category');
    const availableOnly = document.getElementById('available-only');
    let products = [];

  // Photo for each menu item, matched by the start of its name (images/products/)
  const PHOTOS = [
    ['date maamoul', 'maamoul'], ['ghraiba', 'ghraiba'], ['maqrouth', 'maqrouth'],
    ['ka', 'kaak'], ['basbousa', 'basbousa'], ['chocolate', 'chocolate-cake'],
    ['date and walnut', 'date-walnut-cake'], ['pistachio', 'pistachio-cheesecake'],
    ['cinnamon', 'cinnamon-rolls'], ['cheese fatayer', 'cheese-fatayer'],
    ['zaatar', 'zaatar-manaeesh'], ['milk bread', 'milk-bread']
  ];
  function photoFor(name) {
    const n = String(name).toLowerCase();
    const hit = PHOTOS.find(function (x) { return n.indexOf(x[0]) === 0; });
    return hit ? 'images/products/' + hit[1] + '.jpg' : null;
  }

    function render() {
      const term = search.value.trim().toLowerCase();
      const cat = category.value;
      const onlyAvailable = availableOnly.checked;

      const rows = products.filter(function (p) {
        return (!term || p.Name.toLowerCase().includes(term) || p.Description.toLowerCase().includes(term)) &&
               (!cat || p.Category === cat) &&
               (!onlyAvailable || p.IsAvailable);
      });

      grid.innerHTML = '';
      rows.forEach(function (p) {
        const li = el('li', 'menu-item' + (p.IsAvailable ? '' : ' is-unavailable'));
        const src = photoFor(p.Name);
        if (src) {
          const img = el('img', 'menu-photo');
          img.src = src;
          img.alt = p.Name;
          img.loading = 'lazy';
          img.width = 520;
          img.height = 520;
          li.appendChild(img);
        }
        li.appendChild(el('span', 'menu-cat', p.Category));
        li.appendChild(el('h3', '', p.Name));
        li.appendChild(el('p', '', p.Description));

        const foot = el('div', 'menu-foot');
        const price = el('span', 'price', formatLYD(p.PriceLYD) + ' ');
        price.appendChild(el('small', '', p.Unit));
        foot.appendChild(price);

        if (p.IsAvailable) {
          const link = el('a', 'btn btn-primary btn-small', 'Order');
          link.href = 'order.html?item=' + encodeURIComponent(p.ProductId);
          link.setAttribute('aria-label', 'Order ' + p.Name);
          foot.appendChild(link);
        } else {
          foot.appendChild(el('span', 'badge badge-out', 'Not available'));
        }
        li.appendChild(foot);
        grid.appendChild(li);
      });

      status.classList.remove('is-error');
      status.textContent = rows.length
        ? 'Showing ' + rows.length + ' of ' + products.length + ' items.'
        : 'No items match your search.';
    }

    loadProducts()
      .then(function (data) {
        products = data;
        Array.from(new Set(data.map(function (p) { return p.Category; }))).sort().forEach(function (c) {
          const opt = el('option', '', c);
          opt.value = c;
          category.appendChild(opt);
        });
        render();
      })
      .catch(function () {
        status.textContent = 'Sorry, the menu could not be loaded. Please try again later.';
        status.classList.add('is-error');
      });

    search.addEventListener('input', render);
    category.addEventListener('change', render);
    availableOnly.addEventListener('change', render);
  }

  /* ---------- 3. Order page ---------- */
  const form = document.getElementById('order-form');
  if (form) {
    const fields = {
      productId: document.getElementById('productId'),
      quantity: document.getElementById('quantity'),
      requestedDate: document.getElementById('requestedDate'),
      area: document.getElementById('area'),
      customerName: document.getElementById('customerName'),
      phone: document.getElementById('phone'),
      email: document.getElementById('email')
    };
    const notes = document.getElementById('notes');
    const areaField = document.getElementById('area-field');
    const totalEl = document.getElementById('order-total');
    const summary = document.getElementById('form-errors');
    const result = document.getElementById('form-result');
    const submitBtn = document.getElementById('submit-btn');
    const charCount = document.getElementById('char-count');
    let products = [];

    /* Date limits: tomorrow to 30 days ahead (local time) */
    function isoDate(d) {
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return d.getFullYear() + '-' + m + '-' + day;
    }
    const minDate = new Date(); minDate.setDate(minDate.getDate() + 1);
    const maxDate = new Date(); maxDate.setDate(maxDate.getDate() + 30);
    fields.requestedDate.min = isoDate(minDate);
    fields.requestedDate.max = isoDate(maxDate);

    function fulfilment() {
      return form.querySelector('input[name="fulfilment"]:checked').value;
    }

    /* Show the area field only for delivery */
    function toggleArea() {
      const show = fulfilment() === 'Delivery';
      areaField.hidden = !show;
      fields.area.required = show;
      if (!show) setError('area', '');
    }
    form.querySelectorAll('input[name="fulfilment"]').forEach(function (r) {
      r.addEventListener('change', toggleArea);
    });
    toggleArea();

    /* Live order total */
    function updateTotal() {
      const p = products.find(function (x) { return String(x.ProductId) === fields.productId.value; });
      const qty = Number.parseInt(fields.quantity.value, 10);
      if (p && qty >= 1 && qty <= 20) {
        totalEl.textContent = 'Estimated total: ' + formatLYD(p.PriceLYD * qty) + ' (' + qty + ' \u00d7 ' + formatLYD(p.PriceLYD) + ' ' + p.Unit + ')';
      } else {
        totalEl.textContent = '';
      }
    }
    fields.productId.addEventListener('change', updateTotal);
    fields.quantity.addEventListener('input', updateTotal);

    /* Fill the item list from the database */
    loadProducts()
      .then(function (data) {
        products = data;
        fields.productId.innerHTML = '';
        fields.productId.appendChild(el('option', '', 'Choose an item'));
        fields.productId.firstChild.value = '';

        const groups = {};
        data.forEach(function (p) {
          if (!groups[p.Category]) {
            groups[p.Category] = document.createElement('optgroup');
            groups[p.Category].label = p.Category;
            fields.productId.appendChild(groups[p.Category]);
          }
          const opt = el('option', '', p.Name + ' \u2013 ' + formatLYD(p.PriceLYD) + ' ' + p.Unit + (p.IsAvailable ? '' : ' (not available)'));
          opt.value = p.ProductId;
          opt.disabled = !p.IsAvailable;
          groups[p.Category].appendChild(opt);
        });

        /* Pre-select an item when coming from the menu page (order.html?item=3) */
        const wanted = new URLSearchParams(window.location.search).get('item');
        if (wanted && data.some(function (p) { return String(p.ProductId) === wanted && p.IsAvailable; })) {
          fields.productId.value = wanted;
        }
        updateTotal();
      })
      .catch(function () {
        fields.productId.innerHTML = '';
        fields.productId.appendChild(el('option', '', 'Menu unavailable'));
        fields.productId.firstChild.value = '';
        result.textContent = 'The menu could not be loaded, so orders cannot be sent right now. Please try again later.';
        result.classList.add('is-error');
      });

    /* Character counter */
    notes.addEventListener('input', function () {
      charCount.textContent = notes.value.length;
    });

    /* Validation rules (the server checks the same rules again) */
    const rules = {
      productId: function (v) { return v ? '' : 'Please choose an item from the menu.'; },
      quantity: function (v) {
        const n = Number(v);
        return Number.isInteger(n) && n >= 1 && n <= 20 ? '' : 'Quantity must be a whole number from 1 to 20.';
      },
      requestedDate: function (v) {
        return v && v >= fields.requestedDate.min && v <= fields.requestedDate.max
          ? '' : 'Please choose a date between tomorrow and 30 days from today.';
      },
      area: function (v) {
        if (fulfilment() !== 'Delivery') return '';
        return v ? '' : 'Please choose your delivery area.';
      },
      customerName: function (v) { return v.trim().length >= 3 ? '' : 'Please enter your full name (at least 3 characters).'; },
      phone: function (v) {
        return /^(\+?218|0)?9[1-5]\d{7}$/.test(v.replace(/[\s-]/g, '')) ? '' : 'Please enter a Libyan mobile number, e.g. 091 234 5678.';
      },
      email: function (v) {
        return !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Please enter a valid email address or leave it empty.';
      }
    };

    function setError(name, msg) {
      const input = fields[name];
      const errorEl = document.getElementById(name + '-error');
      errorEl.textContent = msg;
      input.classList.toggle('is-invalid', Boolean(msg));
      if (msg) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', name + '-error');
      } else {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
    }

    function validateField(name) {
      const msg = rules[name](fields[name].value);
      setError(name, msg);
      return msg;
    }

    Object.keys(fields).forEach(function (name) {
      const evt = fields[name].tagName === 'SELECT' ? 'change' : 'blur';
      fields[name].addEventListener(evt, function () { validateField(name); });
    });

    function showSummary(messages) {
      summary.innerHTML = '';
      if (!messages.length) { summary.hidden = true; return; }
      summary.appendChild(el('p', '', '')).appendChild(el('strong', '', 'Please fix the following:'));
      const ul = el('ul');
      messages.forEach(function (m) { ul.appendChild(el('li', '', m)); });
      summary.appendChild(ul);
      summary.hidden = false;
      summary.focus();
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      result.textContent = '';
      result.className = 'status-message';

      const errors = Object.keys(fields).map(validateField).filter(Boolean);
      if (errors.length) {
        showSummary(errors);
        return;
      }
      showSummary([]);

      const payload = {
        productId: fields.productId.value,
        quantity: fields.quantity.value,
        requestedDate: fields.requestedDate.value,
        fulfilment: fulfilment(),
        area: fields.area.value,
        customerName: fields.customerName.value,
        phone: fields.phone.value,
        email: fields.email.value,
        notes: notes.value
      };

      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending\u2026';

      fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(function (res) {
          return res.json().then(function (body) { return { ok: res.ok, body: body }; });
        })
        .then(function (r) {
          if (!r.ok) {
            showSummary(r.body.errors || ['Something went wrong. Please try again.']);
            return;
          }
          form.reset();
          toggleArea();
          updateTotal();
          charCount.textContent = '0';
          result.textContent = 'Thank you! Order #' + r.body.orderId + ' for ' + r.body.item +
            ' (' + formatLYD(r.body.totalLYD) + ') has been received. We will call you to confirm.';
          result.classList.add('is-success');
        })
        .catch(function () {
          result.textContent = 'We could not reach the server. Please check your connection and try again.';
          result.classList.add('is-error');
        })
        .finally(function () {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Send order';
        });
    });
  }
})();

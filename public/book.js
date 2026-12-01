(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const st = { info: null, pkg: null, qty: 1, guests: [], receipt: null };

  // ---------- lightbox ----------
  const lb = $('#lb');
  document.addEventListener('click', e => {
    const z = e.target.closest('.zoom');
    if (z) { lb.querySelector('img').src = z.src; lb.classList.add('on'); }
  });
  lb.addEventListener('click', () => lb.classList.remove('on'));

  // ---------- load info ----------
  async function load() {
    const r = await fetch('/api/info', { cache: 'no-store' });
    st.info = await r.json();
    const I = st.info;
    $('#evDate').textContent = I.event.dateText;
    $('#evTime').textContent = I.event.timeText;
    $$('.waLink').forEach(a => a.href = `https://wa.me/${I.whatsapp}?text=${encodeURIComponent('Hai, saya ingin bertanya tentang Malam Santai Bersama Bella Astillah.')}`);
    $$('.waDisp').forEach(s => s.textContent = I.whatsappDisplay);
    renderCards();
    renderChoose();
    if (!I.open) { $('#bookForm').classList.add('hidden'); $('#closedBox').classList.remove('hidden'); }
  }
  const pkgLeftText = (k, a) => k === 'VIP' ? `${a.left} daripada ${a.total} meja tinggal` : `${a.left} daripada ${a.total} kerusi tinggal`;

  function renderCards() {
    const I = st.info;
    $('#pkgCards').innerHTML = Object.entries(I.packages).map(([k, p]) => {
      const a = I.availability[k];
      const pct = Math.round(100 * (a.total - a.left) / a.total);
      const low = a.left > 0 && a.left <= (k === 'VIP' ? 1 : 8);
      return `<div class="pkg ${k === 'VIP' ? 'vip' : ''}">
        ${k === 'VIP' ? '<span class="ribbon">TERHAD 4 MEJA</span>' : ''}
        <p class="name">${esc(p.label)}</p>
        <div class="price">RM${p.price} <small>/ ${esc(p.unit)}</small></div>
        <ul>${p.perks.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <div class="spacer"></div>
        <div class="meter"><i style="width:${pct}%"></i></div>
        <div class="left ${low ? 'low' : ''}">${low ? '🔥 ' : ''}${pkgLeftText(k, a)}</div>
        <a href="#tempah" class="btn ${k === 'VIP' ? 'btn-gold' : 'btn-wine'}" data-pick="${k}">Pilih ${esc(p.label)}</a>
        ${a.left <= 0 ? '<div class="soldout">HABIS DITEMPAH</div>' : ''}
      </div>`;
    }).join('');
    $$('[data-pick]').forEach(b => b.addEventListener('click', () => { pick(b.dataset.pick); go(1); }));
  }

  function renderChoose() {
    const I = st.info;
    $('#pkgChoose').innerHTML = Object.entries(I.packages).map(([k, p]) => {
      const a = I.availability[k];
      return `<button type="button" class="opt ${st.pkg === k ? 'sel' : ''}" data-k="${k}" ${a.left <= 0 ? 'disabled' : ''}>
        <strong>${esc(p.label)}</strong><span>RM${p.price} / ${esc(p.unit)}</span>
        <em>${a.left <= 0 ? 'Habis' : pkgLeftText(k, a)}</em></button>`;
    }).join('');
    $$('#pkgChoose .opt').forEach(b => b.addEventListener('click', () => pick(b.dataset.k)));
    updateQty();
  }

  function maxQty() {
    if (!st.pkg) return 1;
    const p = st.info.packages[st.pkg], a = st.info.availability[st.pkg];
    return Math.max(1, Math.min(p.maxPerBooking, a.left));
  }
  function pick(k) {
    if (st.info.availability[k].left <= 0) return;
    st.pkg = k; st.qty = 1;
    $$('#pkgChoose .opt').forEach(b => b.classList.toggle('sel', b.dataset.k === k));
    updateQty();
  }
  function pax() { return !st.pkg ? 0 : st.pkg === 'VIP' ? st.qty * st.info.packages.VIP.paxPerTable : st.qty; }
  function updateQty() {
    const p = st.pkg && st.info.packages[st.pkg];
    if (p && st.qty > maxQty()) st.qty = maxQty();
    $('#qOut').textContent = st.qty;
    $('#qMinus').disabled = !p || st.qty <= 1;
    $('#qPlus').disabled = !p || st.qty >= maxQty();
    $('#qtyLabel').textContent = st.pkg === 'VIP' ? 'Jumlah meja (5 orang setiap meja)' : 'Jumlah orang';
    $('#qtyHint').textContent = !p ? 'Pilih pakej dahulu.' : st.pkg === 'VIP' ? `${pax()} orang • ${st.qty} meja` : `Maksimum ${p.maxPerBooking} orang setiap tempahan. Kumpulan lebih besar? Buat tempahan berasingan.`;
    const amt = p ? p.price * st.qty : 0;
    const line = p ? `${p.label} • RM${p.price} × ${st.qty} ${p.unit === 'meja' ? 'meja' : 'orang'}` : 'Belum pilih pakej';
    ['#sumAmt', '#sumAmt2', '#sumAmt3'].forEach(s => $(s).textContent = 'RM' + amt);
    $('#sumLine').textContent = line; $('#sumLine2').textContent = line;
    $('#to2').disabled = !p;
  }
  $('#qMinus').onclick = () => { if (st.qty > 1) { st.qty--; updateQty(); } };
  $('#qPlus').onclick = () => { if (st.qty < maxQty()) { st.qty++; updateQty(); } };

  // ---------- steps ----------
  function go(n) {
    $$('.step').forEach(s => s.classList.toggle('on', s.dataset.step == n));
    $$('.steps div').forEach(d => { d.classList.toggle('on', d.dataset.s == n); d.classList.toggle('done', d.dataset.s < n); });
    $('#bookForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $$('[data-back]').forEach(b => b.onclick = () => go(+b.dataset.back));
  $('#to2').onclick = () => { if (!st.pkg) return; buildGuests(); go(2); };

  function optList(items, sel) { return items.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join(''); }
  function buildGuests() {
    const n = pax();
    const M = st.info.menu;
    st.guests = Array.from({ length: n }, (_, i) => st.guests[i] || { food: '', drink: '', name: '' });
    const drinkOpts = sel => Object.entries(M.drinks).map(([g, list]) => `<optgroup label="${esc(g)}">${optList(list, sel)}</optgroup>`).join('');
    let html = '';
    st.guests.forEach((g, i) => {
      if (st.pkg === 'VIP' && i % 5 === 0) html += `<div class="table-head">Meja ${i / 5 + 1}</div>`;
      html += `<div class="guest" data-i="${i}">
        <h4>Tetamu ${i + 1}${i === 0 && n > 1 ? '<button type="button" class="copyAll">Salin pilihan ini ke semua tetamu</button>' : ''}</h4>
        <div class="row3">
          <div><label class="label" style="font-size:12px">Nama (tidak wajib)</label><input class="input gName" maxlength="40" value="${esc(g.name)}" placeholder="${i === 0 ? 'Nama tetamu' : ''}"></div>
          <div><label class="label" style="font-size:12px">Makanan</label><select class="input gFood"><option value="">— Pilih makanan —</option>${optList(M.food, g.food)}</select></div>
          <div><label class="label" style="font-size:12px">Minuman</label><select class="input gDrink"><option value="">— Pilih minuman —</option>${drinkOpts(g.drink)}</select></div>
        </div></div>`;
    });
    $('#guestList').innerHTML = html;
    $$('#guestList .guest').forEach(el => {
      const i = +el.dataset.i;
      el.querySelector('.gName').oninput = e => st.guests[i].name = e.target.value;
      el.querySelector('.gFood').onchange = e => st.guests[i].food = e.target.value;
      el.querySelector('.gDrink').onchange = e => st.guests[i].drink = e.target.value;
    });
    const c = $('#guestList .copyAll');
    if (c) c.onclick = () => {
      const f = st.guests[0];
      if (!f.food || !f.drink) { showErr('#err2', 'Pilih makanan dan minuman Tetamu 1 dahulu.'); return; }
      st.guests.forEach(g => { g.food = f.food; g.drink = f.drink; });
      buildGuests(); showErr('#err2', '');
    };
  }
  function showErr(sel, msg) { const e = $(sel); e.textContent = msg; e.classList.toggle('on', !!msg); if (msg) e.scrollIntoView({ behavior: 'smooth', block: 'center' }); }

  $('#to3').onclick = () => {
    const name = $('#fName').value.trim(), phone = $('#fPhone').value.replace(/\D/g, '');
    if (name.length < 2) return showErr('#err2', 'Sila isi nama penuh.');
    if (phone.length < 9 || phone.length > 13) return showErr('#err2', 'Sila isi nombor telefon yang sah.');
    const bad = st.guests.findIndex(g => !g.food || !g.drink);
    if (bad >= 0) return showErr('#err2', `Sila pilih makanan dan minuman untuk Tetamu ${bad + 1}.`);
    showErr('#err2', ''); go(3);
  };

  // ---------- receipt ----------
  const drop = $('#drop');
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('drag')));
  drop.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });
  $('#fReceipt').onchange = e => e.target.files[0] && handleFile(e.target.files[0]);

  const toB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
  async function handleFile(file) {
    showErr('#err3', '');
    $('#recPrev').innerHTML = '<div class="hint">Memproses…</div>';
    try {
      if (file.type === 'application/pdf') {
        if (file.size > 6 * 1024 * 1024) throw new Error('PDF terlalu besar (maksimum 6MB).');
        st.receipt = { mime: 'application/pdf', data: await toB64(file) };
        $('#recPrev').innerHTML = `<div class="hint" style="margin-top:10px">✅ ${esc(file.name)}</div>`;
        return;
      }
      // shrink photos so they upload fast on mobile data
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Format gambar tidak disokong. Sila guna screenshot JPG/PNG.')); i.src = url; });
      const s = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
      st.receipt = { mime: 'image/jpeg', data: await toB64(blob) };
      $('#recPrev').innerHTML = `<img src="${c.toDataURL('image/jpeg', 0.6)}" alt="Resit"><div class="hint" style="margin-top:6px">✅ Resit sedia. Tekan untuk tukar.</div>`;
    } catch (e) {
      st.receipt = null; $('#recPrev').innerHTML = ''; showErr('#err3', e.message);
    }
  }

  // ---------- submit ----------
  $('#bookForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!st.receipt) return showErr('#err3', 'Sila muat naik resit pembayaran.');
    if (!$('#fAgree').checked) return showErr('#err3', 'Sila tandakan kotak pengesahan.');
    const btn = $('#submitBtn'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Menghantar…';
    try {
      const r = await fetch('/api/book', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        pkg: st.pkg, qty: st.qty, name: $('#fName').value, phone: $('#fPhone').value, guests: st.guests,
        note: $('#fNote').value, payRef: $('#fRef').value, receipt: st.receipt, agree: true }) });
      const d = await r.json().catch(() => ({ error: 'Ralat rangkaian. Sila cuba lagi.' }));
      if (!r.ok) {
        showErr('#err3', d.error || 'Tempahan gagal.');
        if (r.status === 409) { const i = await (await fetch('/api/info', { cache: 'no-store' })).json(); st.info = i; renderCards(); renderChoose(); }
        return;
      }
      try { localStorage.setItem('msb_last', JSON.stringify({ id: d.id, k: d.token })); } catch {}
      location.href = `/tiket?id=${encodeURIComponent(d.id)}&k=${encodeURIComponent(d.token)}&baru=1`;
    } catch { showErr('#err3', 'Ralat rangkaian. Sila semak sambungan internet dan cuba lagi.'); }
    finally { btn.disabled = false; btn.textContent = 'Hantar tempahan ✓'; }
  });

  // ---------- lookup ----------
  $('#lookupForm').addEventListener('submit', async e => {
    e.preventDefault();
    const r = await fetch('/api/lookup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: $('#lId').value, phone: $('#lPhone').value }) });
    const d = await r.json();
    if (!r.ok) return showErr('#errL', d.error);
    location.href = `/tiket?id=${encodeURIComponent(d.id)}&k=${encodeURIComponent(d.token)}`;
  });
  try { const last = JSON.parse(localStorage.getItem('msb_last') || 'null'); if (last) $('#lId').value = last.id; } catch {}

  load().catch(() => { $('#pkgCards').innerHTML = '<p>Gagal memuatkan. Sila muat semula halaman.</p>'; });
  setInterval(async () => { // keep seat counts live
    try { const i = await (await fetch('/api/info', { cache: 'no-store' })).json(); st.info.availability = i.availability; renderCards(); $$('#pkgChoose .opt').forEach(b => { const a = i.availability[b.dataset.k]; b.querySelector('em').textContent = a.left <= 0 ? 'Habis' : pkgLeftText(b.dataset.k, a); b.disabled = a.left <= 0; }); updateQty(); } catch {}
  }, 30000);
})();

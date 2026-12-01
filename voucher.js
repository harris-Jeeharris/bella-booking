// Draws the e-voucher for a CONFIRMED booking onto a canvas (1080px wide PNG).
// Used by the ticket page; the customer can save or share the picture.
window.BellaVoucher = (() => {
  const C = { wine: '#7a1424', wine2: '#5c0d1a', gold: '#f2a900', gold2: '#ffcf4a', cream: '#f7eddd', paper: '#fffaf2', ink: '#2b1416', muted: '#7b6460', line: '#e7d6c2', ok: '#1f7a4d' };
  const F = { script: "'Great Vibes', 'Brush Script MT', cursive", serif: "'Playfair Display', Georgia, serif", sans: "'Plus Jakarta Sans', system-ui, Arial, sans-serif", mono: "ui-monospace, Menlo, Consolas, monospace" };
  const W = 1080, PAD = 64;

  const loadImg = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  async function fontsReady() {
    try {
      await Promise.all([`64px ${F.script}`, `800 40px ${F.serif}`, `700 30px ${F.sans}`, `800 30px ${F.sans}`, `400 26px ${F.sans}`].map(f => document.fonts.load(f)));
      await document.fonts.ready;
    } catch {}
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fit(ctx, text, maxW) { // shorten text with … if too wide
    if (ctx.measureText(text).width <= maxW) return text;
    while (text.length > 1 && ctx.measureText(text + '…').width > maxW) text = text.slice(0, -1);
    return text + '…';
  }
  const seatFor = (t, i) => t.pkg === 'VIP' ? `${t.seats[Math.floor(i / 5)] || ''}` : (t.seats[i] || '');

  async function draw(t, opts = {}) {
    await fontsReady();
    const [brand, jh] = await Promise.all([loadImg('/img/brand-logo.png'), loadImg('/img/jeeharris-logo.png')]);
    const vip = t.pkg === 'VIP';
    const rowH = 78;
    const seatChipRows = Math.ceil(t.seats.length / (vip ? 4 : 6));
    const H = 1466 + seatChipRows * 108 + t.guests.length * rowH;

    const cv = document.createElement('canvas');
    const scale = opts.scale || 1;
    cv.width = W * scale; cv.height = H * scale;
    const ctx = cv.getContext('2d'); ctx.scale(scale, scale);
    ctx.textBaseline = 'alphabetic';

    // background
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, C.wine); bg.addColorStop(1, '#2a070d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // card
    const cx = 36, cy = 36, cw = W - 72, ch = H - 72;
    ctx.save(); rr(ctx, cx, cy, cw, ch, 36); ctx.clip();
    ctx.fillStyle = C.paper; ctx.fillRect(cx, cy, cw, ch);

    // header band
    ctx.fillStyle = '#120708'; ctx.fillRect(cx, cy, cw, 150);
    ctx.fillStyle = C.gold; ctx.fillRect(cx, cy + 150, cw, 6);
    if (brand) { const h = 74, w = brand.width * h / brand.height; ctx.drawImage(brand, cx + 40, cy + 38, w, h); }
    if (jh) { const h = 100, w = jh.width * h / jh.height; ctx.drawImage(jh, cx + cw - 40 - w, cy + 25, w, h); }
    let y = cy + 156;

    // title block
    ctx.textAlign = 'center';
    ctx.fillStyle = C.wine; ctx.font = `800 24px ${F.sans}`;
    ctx.fillText('E - B A U C A R   T E M P A H A N', W / 2, y + 66);
    ctx.font = `120px ${F.script}`; ctx.fillStyle = C.wine; ctx.fillText('Malam Santai', W / 2, y + 190);
    ctx.font = `700 22px ${F.sans}`; ctx.fillStyle = C.muted; ctx.fillText('B E R S A M A', W / 2, y + 232);
    ctx.font = `800 54px ${F.serif}`; ctx.fillStyle = C.ink; ctx.fillText('BELLA ASTILLAH', W / 2, y + 292);
    y += 330;

    // event line
    ctx.font = `600 27px ${F.sans}`; ctx.fillStyle = C.ink;
    ctx.fillText('Isnin, 7 Disember 2026  •  Bermula 6 petang', W / 2, y + 10);
    ctx.font = `400 25px ${F.sans}`; ctx.fillStyle = C.muted;
    ctx.fillText('Kopi Saigon X Nasi Kak Wok Jeeharris, Ranau', W / 2, y + 50);
    y += 110;

    // perforation
    ctx.setLineDash([14, 12]); ctx.strokeStyle = C.line; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx + 40, y - 20); ctx.lineTo(cx + cw - 40, y - 20); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
    ctx.fillStyle = '#4a0b15';
    ctx.beginPath(); ctx.arc(cx, y - 20, 26, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + cw, y - 20, 26, 0, Math.PI * 2); ctx.fill();
    ctx.save(); rr(ctx, cx, cy, cw, ch, 36); ctx.clip();

    // ID + status stamp
    const L = cx + PAD - 10, R = cx + cw - PAD + 10;
    ctx.textAlign = 'left';
    ctx.font = `800 20px ${F.sans}`; ctx.fillStyle = C.muted; ctx.fillText('ID TEMPAHAN', L, y + 30);
    ctx.font = `800 64px ${F.mono}`; ctx.fillStyle = C.ink; ctx.fillText(t.id, L, y + 100);
    // stamp
    ctx.save(); ctx.translate(R - 160, y + 62); ctx.rotate(-0.08);
    ctx.strokeStyle = C.ok; ctx.lineWidth = 5; rr(ctx, -150, -46, 300, 92, 16); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = C.ok;
    ctx.font = `800 34px ${F.sans}`; ctx.fillText('DISAHKAN ✓', 0, 4);
    ctx.font = `700 17px ${F.sans}`; ctx.fillText('BAYARAN DITERIMA', 0, 32);
    ctx.restore();

    // details grid
    y += 150;
    const col = (lab, val, x) => { ctx.font = `700 19px ${F.sans}`; ctx.fillStyle = C.muted; ctx.fillText(lab, x, y); ctx.font = `800 31px ${F.sans}`; ctx.fillStyle = C.ink; ctx.fillText(fit(ctx, val, 430), x, y + 42); };
    const mid = W / 2 + 10;
    col('NAMA', t.name, L); col('PAKEJ', vip ? `${t.pkgLabel} × ${t.qty}` : t.pkgLabel, mid);
    y += 96;
    col('JUMLAH TETAMU', `${t.pax} orang`, L); col('JUMLAH DIBAYAR', `RM${t.amount}`, mid);
    y += 54;

    // seats
    y += 40;
    ctx.font = `800 20px ${F.sans}`; ctx.fillStyle = C.muted; ctx.fillText(vip ? 'MEJA ANDA' : 'NOMBOR TEMPAT DUDUK', L, y);
    y += 22;
    const perRow = vip ? 4 : 6, gap = 16, chipW = vip ? 210 : 140, chipH = 88;
    t.seats.forEach((s, i) => {
      const r = Math.floor(i / perRow), c = i % perRow;
      const x = L + c * (chipW + gap), yy = y + r * (chipH + 20);
      if (vip) { const g = ctx.createLinearGradient(x, yy, x + chipW, yy + chipH); g.addColorStop(0, '#b88a00'); g.addColorStop(1, C.gold); ctx.fillStyle = g; }
      else ctx.fillStyle = C.wine;
      rr(ctx, x, yy, chipW, chipH, 18); ctx.fill();
      ctx.fillStyle = vip ? '#1a0a0a' : '#fff'; ctx.textAlign = 'center';
      ctx.font = `800 ${vip ? 40 : 44}px ${F.serif}`; ctx.fillText(vip ? `Meja ${s}` : s, x + chipW / 2, yy + 60);
      ctx.textAlign = 'left';
    });
    y += seatChipRows * (chipH + 20) + 30;

    // coupon list
    ctx.fillStyle = '#fbf1e2'; rr(ctx, L - 10, y, R - L + 20, 100 + t.guests.length * rowH, 22); ctx.fill();
    ctx.strokeStyle = '#e9cf9f'; ctx.lineWidth = 2; ctx.setLineDash([10, 8]); rr(ctx, L - 10, y, R - L + 20, 100 + t.guests.length * rowH, 22); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = `800 22px ${F.sans}`; ctx.fillStyle = C.wine; ctx.fillText('🍽  KUPON MAKANAN & MINUMAN', L + 18, y + 48);
    ctx.font = `600 19px ${F.sans}`; ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.fillText('1 set seorang', R - 18, y + 48); ctx.textAlign = 'left';
    y += 76;
    t.guests.forEach((g, i) => {
      const yy = y + i * rowH;
      if (i) { ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(L + 18, yy); ctx.lineTo(R - 18, yy); ctx.stroke(); }
      // seat tag
      ctx.fillStyle = vip ? C.gold : C.wine; rr(ctx, L + 18, yy + 16, 96, 46, 12); ctx.fill();
      ctx.fillStyle = vip ? '#1a0a0a' : '#fff'; ctx.textAlign = 'center'; ctx.font = `800 24px ${F.sans}`;
      ctx.fillText(seatFor(t, i), L + 66, yy + 48); ctx.textAlign = 'left';
      ctx.fillStyle = C.ink; ctx.font = `700 25px ${F.sans}`;
      ctx.fillText(fit(ctx, (g.name ? g.name + ' — ' : '') + g.food, R - L - 220), L + 134, yy + 38);
      ctx.fillStyle = C.muted; ctx.font = `500 22px ${F.sans}`;
      ctx.fillText(fit(ctx, g.drink, R - L - 220), L + 134, yy + 66);
      // tick box for staff
      ctx.strokeStyle = '#c9ad8a'; ctx.lineWidth = 2.5; rr(ctx, R - 62, yy + 20, 40, 40, 8); ctx.stroke();
    });
    y += t.guests.length * rowH + 72;

    // footer notes
    ctx.font = `600 22px ${F.sans}`; ctx.fillStyle = C.ink;
    const notes = [
      'Tunjukkan baucar ini di kaunter semasa ketibaan.',
      'Sah untuk 7 Disember 2026 sahaja. Tidak boleh ditukar kepada tunai.',
      'Tempat duduk telah ditetapkan oleh sistem dan tidak boleh ditukar sendiri.',
    ];
    notes.forEach((n, i) => { ctx.fillStyle = C.gold; ctx.fillText('•', L, y + i * 36); ctx.fillStyle = C.ink; ctx.fillText(n, L + 24, y + i * 36); });
    y += notes.length * 36 + 30;

    // bottom band
    ctx.fillStyle = C.wine; ctx.fillRect(cx, y, cw, cy + ch - y);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.font = `700 24px ${F.sans}`; ctx.fillText(`Pertanyaan WhatsApp: ${opts.waDisplay || '+60 12-804 9225'}`, W / 2, y + 56);
    ctx.font = `600 18px ${F.sans}`; ctx.fillStyle = '#f2c9cf'; ctx.fillText('JEEHARRIS SDN BHD', W / 2, y + 90);
    ctx.restore();
    return cv;
  }

  async function toBlob(t, opts) { const cv = await draw(t, opts); return new Promise(ok => cv.toBlob(ok, 'image/png')); }
  return { draw, toBlob };
})();

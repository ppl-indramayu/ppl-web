/* PPL - aplikasi laporan harian penyuluh. Tampilan + logika (WebView). */
(function () {
  'use strict';

  /* ================= Native bridge ================= */
  const N = window.PPLNative || window.MockNative;
  const WEB = !!(N && N.isWeb);
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const STANDALONE = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  let reqN = 0;
  const waiting = {};
  function b64json(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder('utf-8').decode(bytes));
  }
  window.__resp = function (id, b64) {
    const cb = waiting[id];
    delete waiting[id];
    if (!cb) return;
    let r;
    try { r = b64json(b64); } catch (e) { r = { ok: false, err: 'Balasan server tidak terbaca', net: true }; }
    cb(r);
  };
  window.__picked = function (id, json) {
    const cb = waiting[id];
    delete waiting[id];
    if (cb) cb(typeof json === 'string' ? JSON.parse(json || '[]') : json || []);
  };
  function nativeCall(fn, wait) {
    return new Promise(function (res) {
      const id = String(++reqN);
      // Jaga-jaga kalau jawaban dari HP tidak pernah datang: jangan sampai antrean macet selamanya
      const t = wait && setTimeout(function () { if (waiting[id]) { delete waiting[id]; res({ ok: false, net: true, server: true, err: 'Server lagi bermasalah (nggak ada jawaban)' }); } }, wait);
      waiting[id] = function (v) { if (t) clearTimeout(t); res(v); };
      fn(id);
    });
  }
  function api(action, params) {
    const body = Object.assign({ action: action, token: S.token }, params || {});
    return nativeCall(function (id) { N.post(id, JSON.stringify(body)); }, 200000).then(handleApi);
  }
  function handleApi(r) {
    if (r && r.net && r.server) { setOnline(true); if (S.srv !== r.err) { S.srv = r.err; render(); } const e = new Error(r.err); e.net = true; e.server = true; throw e; }
    if (r && r.net) { setOnline(false); const e = new Error(r.err || 'offline'); e.net = true; throw e; }
    setOnline(true);
    if (S.srv) { S.srv = ''; render(); }
    if (!r || !r.ok) {
      if (r && r.code === 'AUTH' && S.token) { forceLogout('Sesi habis, masuk lagi ya'); }
      if (r && r.code === 'MUST_CHANGE') { go('mustchange', true); }
      const e = new Error((r && r.err) || 'Gagal, coba lagi');
      e.code = r && r.code;
      throw e;
    }
    return r;
  }

  /* ================= State ================= */
  const LS = window.localStorage;
  const load = (k, d) => { try { const v = LS.getItem('ppl_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const save = (k, v) => { try { LS.setItem('ppl_' + k, JSON.stringify(v)); } catch (e) { /* penuh */ } };

  const S = {
    view: 'boot', hist: [], token: load('token', null) || sessionTokenGet(), me: load('me', null), cfg: load('cfg', null),
    data: Object.assign({ checks: [], eviden: [], angka: [], kunjungan: [], pmaas: [] }, load('data', {})), queue: load('queue', []), ops: load('ops', []),
    dayOff: 0, evForm: null, evSub: null, ltW: 0, dialog: null, toast: '', toastT: null, online: true,
    login: { u: load('lastUser', ''), p: '', show: false, remember: true, err: '', busy: false }, tempPw: '',
    pw: { old: '', n1: '', n2: '', err: '', busy: false, show: false }, pf: null, pfErr: '', pfBusy: false,
    shared: null, shForm: null, shSub: '', shKind: '', shDay: 0, histDate: null, numEdit: {}, syncing: false,
    dark: load('dark', false), order: load('order', []), zips: load('zips', []), reorder: false,
    rk: null, pt: { dayOff: 0, data: null, busy: false, err: '', bpp: '', q: '' }, kunEdit: {}, kunTambah: {}, pmEdit: {}, pmTambah: {}, pmBuka: {}, hm: null, hthumbs: {}, lcsN: load('lcsn', {}), suara: load('suara', true), pd: null, dl: {}, avTmp: null, updLater: false,
    ltt: load('ltt', null), ltEdit: {}, ltBuka: null, ltRBuka: {}, ltRTab: 'jenis', ltA: null, ltTgl: null, ltCal: null, mtPil: null, ltDobel: null, ltKonflik: null,
  };
  // Yang tadinya "Mengirim" waktu app ditutup, balik jadi antre
  S.queue.forEach(function (x) { if (x.status === 'kirim') x.status = 'antre'; });
  function sessionTokenGet() { try { return sessionStorage.getItem('ppl_token'); } catch (e) { return null; } }

  /* ================= Utils ================= */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (n, s) => '<svg width="' + (s || 20) + '" height="' + (s || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[n] || '') + '</svg>';
  const pad = (n) => ('0' + n).slice(-2);
  const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const p = s.split('-').map(Number); return ymd(new Date(p[0], p[1] - 1, p[2] + n)); };
  const parseD = (s) => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const HR = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const longDate = (s) => { const d = parseD(s); return HARI[d.getDay()] + ', ' + d.getDate() + ' ' + BLN[d.getMonth()] + ' ' + d.getFullYear(); };
  const shortDate = (s) => { const d = parseD(s); return d.getDate() + ' ' + BLN[d.getMonth()].slice(0, 3); };
  const dmy = (s) => s.split('-').reverse().join('-');
  const dayLabel = (s) => (s === today() ? 'Hari ini' : s === addDays(today(), -1) ? 'Kemarin' : HARI[parseD(s).getDay()] + ', ' + shortDate(s));
  const code = (s) => String(s).replace(/[^0-9A-Za-z]/g, '');
  const dots = (t) => String(t).replace(':', '.');
  const TC = ['var(--c0)', 'var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'];
  const TT = ['var(--t0)', 'var(--t1)', 'var(--t2)', 'var(--t3)', 'var(--t4)'];
  const FICON = { Subfolder: 'f1', LCS: 'f4', Biasa: 'f0', Foto: 'f3', PMAAS: 'f2' };
  const LCS_KIND = ['Like', 'Comment', 'Share'];
  const KIND_IC = { Like: 'heart', Comment: 'chat', Share: 'shr' };
  const lcsNo = (s) => { const m = String(s || '').match(/^LCS (\d+)$/); return m ? Number(m[1]) : 0; };

  /* ================= Derived data ================= */
  const forms = () => (S.cfg && S.cfg.forms) || [];
  const formIdx = (name) => forms().findIndex((f) => f.name === name);
  const fColor = (name) => TC[Math.max(0, formIdx(name)) % 5];
  const fTint = (name) => TT[Math.max(0, formIdx(name)) % 5];
  const fIcon = (f, i) => (f.name === 'G-form PMAAS' ? 'f2' : FICON[f.type] || ['f1', 'f4', 'f0', 'f2', 'f3'][i % 5]);
  const unitWord = (f) => (f.type === 'Foto' ? 'Foto' : 'Screenshot');
  const isSuper = () => !!(S.me && S.me.peran === 'Super Admin');
  const isAdmin = () => !!(S.me && (S.me.peran === 'Admin BPP' || S.me.peran === 'Super Admin'));
  /** Daftar form sesuai urutan yang diatur di HP ini (tahan kartu form di Laporan). */
  function formsUrut() {
    const fs = forms().slice();
    const o = S.order || [];
    return fs.sort((a, b) => { const ia = o.indexOf(a.name), ib = o.indexOf(b.name); return (ia < 0 ? 99 + formIdx(a.name) : ia) - (ib < 0 ? 99 + formIdx(b.name) : ib); });
  }
  const fmtAngka = (n) => String(Math.round(Number(n || 0) * 100) / 100).replace('.', ',');
  function cmpVer(a, b) {
    const x = String(a || '0').split('.').map(Number), y = String(b || '0').split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
    return 0;
  }
  function appVer() { try { return N.version() || ''; } catch (e) { return ''; } }
  /** Avatar: karakter pilihan, atau inisial nama. */
  function avHtml(m, cls) {
    m = m || {};
    const k = m.avatar && window.AVS && window.AVS[m.avatar];
    return '<div class="av ' + (cls || '') + '"' + (k ? ' style="border-color:var(--glass-b)"' : '') + '>' + (k ? k[1] : esc(initials(m.nama))) + '</div>';
  }


  /**
   * Centang cuma dari eviden (nggak ada centang manual), ngikut kolom "Syarat centang" di tab Form
   * (kosong = minimal 1 eviden, Semua, atau nama sub-folder yang wajib, mis. "LTT"). src = sumber eviden (items / hItems / data pantau).
   */
  function autoCentang(date, f, src) {
    src = src || items;
    const rule = String(f.syarat || '').trim();
    const all = src(date, f.name);
    let ok = all.length > 0, ket = '', wajib = [];
    if (f.type === 'Subfolder') {
      const isi = f.subs.filter((x) => src(date, f.name, x).length);
      wajib = /^semua$/i.test(rule) ? f.subs.slice() : rule.split(',').map((x) => x.trim()).filter((x) => f.subs.indexOf(x) >= 0);
      ok = ok && (wajib.length ? wajib.every((x) => isi.indexOf(x) >= 0) : isi.length > 0);
      ket = isi.length ? isi.join(', ') + ' (' + isi.length + ' dari ' + f.subs.length + ' bagian)' : '';
    } else if (f.type === 'LCS') {
      const u = lcsUnits(date, f, src);
      const n = {}; all.forEach((x) => { const no = lcsNo(x.sub); if (no) n[no] = 1; });
      if (/^semua$/i.test(rule)) ok = ok && u.n >= u.max;
      ket = Object.keys(n).length + ' LCS · ' + u.n + '/' + u.max + ' screenshot';
    } else if (f.type === 'Foto' || f.type === 'PMAAS') {
      const n = {}; all.forEach((x) => { n[x.sub || '1'] = 1; });
      ket = Object.keys(n).length + (f.type === 'PMAAS' ? ' petani' : ' kunjungan') + ' · ' + all.length + ' ' + unitWord(f).toLowerCase();
    } else ket = all.length + ' ' + unitWord(f).toLowerCase();
    return { ok: !!ok, ket: all.length ? ket : '', ada: all.length > 0, wajib: wajib };
  }
  /** Keterangan status satu form di Laporan / detail. */
  function ketStatus(date, f) {
    const a = autoCentang(date, f);
    if (a.ok) return { on: true, auto: true, text: '✓ Sudah · ' + a.ket, color: 'var(--accent)' };
    if (a.ada && a.wajib.length) return { on: false, text: 'Belum · wajib ' + a.wajib.join(', '), color: 'var(--warn)' };
    if (date === today()) { const st = deadlineState(f, false); return { on: false, text: st.text, color: st.color }; }
    return { on: false, text: 'Belum', color: 'var(--muted)' };
  }
  function items(date, form, sub, kind) {
    const ganti = S.queue.filter((x) => x.replace).map((x) => x.replace);
    const srv = S.data.eviden.filter((e) => ganti.indexOf(e.id) < 0 && e.date === date && e.form === form && (sub == null || String(e.sub || '') === sub) && (kind == null || e.kind === kind))
      .map((e) => ({ name: e.name, kb: e.kb, id: e.id, status: 'ok', thumb: thumbFor(e.name), sub: e.sub || '' }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const q = S.queue.filter((x) => x.date === date && x.form === form && (sub == null || (x.sub || '') === sub) && (kind == null || x.kind === kind))
      .map((x) => ({ name: x.name || '', kb: x.kb, status: x.status, err: x.err, thumb: x.thumb, qid: x.qid, sub: x.sub || '' }));
    return srv.concat(q);
  }
  function thumbFor(name) { const t = load('thumbs', {}); return t[name] || ''; }
  function units(date, f) {
    if (f.type === 'Subfolder') return { n: f.subs.filter((s) => items(date, f.name, s).length).length, max: f.subs.length };
    if (f.type === 'LCS') return lcsUnits(date, f, items);
    return { n: items(date, f.name).length ? 1 : 0, max: 1 };
  }
  /** LCS boleh beda jumlahnya tiap hari: lengkap = 3 SS (Like, Comment, Share) tiap LCS yang diisi. */
  function lcsUnits(date, f, src) {
    const nos = {};
    src(date, f.name).forEach((x) => { const no = lcsNo(x.sub); if (no) nos[no] = true; });
    const list = Object.keys(nos);
    let n = 0;
    list.forEach((no) => LCS_KIND.forEach((k) => { if (src(date, f.name, 'LCS ' + no, k).length) n++; }));
    return { n: n, max: Math.max(1, list.length) * 3 };
  }
  /** Kotak LCS yang tampil tanggal itu: bawaan dari admin (biasanya 3), bisa ditambah/dikurangi. */
  function lcsSlots(date, f) {
    let maxPakai = 0;
    items(date, f.name).forEach((x) => { maxPakai = Math.max(maxPakai, lcsNo(x.sub)); });
    const bawaan = Math.max(1, (f.subs && f.subs.length) || 3);
    const atur = S.lcsN[date];
    const n = Math.max(1, maxPakai, atur != null ? atur : bawaan);
    const out = [];
    for (let i = 1; i <= n; i++) out.push('LCS ' + i);
    return { list: out, maxPakai: maxPakai };
  }
  function simpanLcsN(date, n) {
    S.lcsN[date] = n;
    const batas = addDays(today(), -10);
    Object.keys(S.lcsN).forEach((d) => { if (d < batas) delete S.lcsN[d]; });
    save('lcsn', S.lcsN);
  }
  function angka(date, form, desa) {
    const key = date + '|' + form + '|' + (desa || '');
    if (S.numEdit[key]) return S.numEdit[key];
    const op = S.ops.slice().reverse().find((o) => o.action === 'angka' && o.date === date && o.form === form && (o.desa || '') === (desa || ''));
    if (op) return op.values;
    const a = S.data.angka.find((x) => x.date === date && x.form === form && String(x.desa || '') === (desa || ''));
    return a ? a.values : ['', '', '', ''];
  }
  /** Isian kunjungan tanggal itu (yang belum terkirim ikut dihitung). */
  function kunjunganTgl(date) {
    const map = {};
    (S.data.kunjungan || []).filter((k) => k.date === date).forEach((k) => { map[k.no] = Object.assign({}, k); });
    S.ops.forEach(function (o) {
      if (o.date !== date) return;
      if (o.action === 'kunjungan') map[o.no] = { date: date, no: o.no, judul: o.judul, poktan: o.poktan, desa: o.desa, peserta: Number(o.peserta || 0) };
      if (o.action === 'hapusKunjungan') delete map[o.no];
    });
    Object.keys(S.kunEdit).forEach(function (key) { const p = key.split('|'); if (p[0] === date) map[p[1]] = Object.assign({ date: date, no: Number(p[1]) }, map[p[1]] || {}, S.kunEdit[key]); });
    return map;
  }
  /** Nomor-nomor kunjungan yang tampil: yang ada isian, ada foto, atau baru ditambah. */
  function kunNos(date, f) {
    const set = {};
    Object.keys(kunjunganTgl(date)).forEach((n) => { set[n] = true; });
    if (f) items(date, f.name).forEach(function (x) { const m = String(x.sub || '').match(/^Kunjungan (\d+)$/); set[m ? m[1] : 1] = true; });
    const tambah = S.kunTambah[date] || 0;
    let nos = Object.keys(set).map(Number);
    let max = nos.length ? Math.max.apply(null, nos) : 0;
    for (let i = 0; i < tambah; i++) nos.push(++max);
    if (!nos.length) nos = [1];
    return nos.sort((a, b) => a - b);
  }
  function deadlineState(f, done) {
    const dl = f.deadline;
    if (done) return { text: 'Selesai, mantap', color: 'var(--accent)' };
    if (!dl) return { text: 'Hari ini', color: 'var(--muted)' };
    const p = dl.split(':').map(Number);
    const now = new Date(), d = new Date(); d.setHours(p[0], p[1], 0, 0);
    const mins = (d - now) / 60000;
    if (mins < 0) return { text: 'Telat, lewat ' + dots(dl), color: 'var(--pink)' };
    if (mins <= 60) return { text: 'Segera, batas ' + dots(dl), color: 'var(--warn)' };
    return { text: 'Batas ' + dots(dl), color: 'var(--muted)' };
  }

  /* ================= Navigation ================= */
  const TABS = ['today', 'history', 'profile', 'pantau'];
  function go(view, replace) {
    if (!replace && S.view !== view) S.hist.push(S.view);
    if (TABS.indexOf(view) >= 0) S.hist = [];
    S.view = view;
    render(true);
  }
  function back() {
    if (S.viewer) { S.viewer = null; return render(); }
    if (S.dialog === 'update' && S.upd && S.upd.required) return true;
    if (S.dialog) { S.dialog = null; return render(); }
    if (S.reorder) { S.reorder = false; return render(); }
    if (WEB && (S.view === 'landing' || S.view === 'today' || S.view === 'mustchange')) return true;
    if (['landing'].indexOf(S.view) >= 0) { S.dialog = 'exit'; return render(); }
    if (S.view === 'login') return go('landing', true);
    if (S.view === 'mustchange') { S.dialog = 'exit'; return render(); }
    if (S.view === 'today') { S.dialog = 'exit'; return render(); }
    if (S.view === 'share') { S.shared = null; }
    if (S.view === 'pantaultt' && S.ptl && S.ptl.kab) { S.ptl.kab = false; muatPtl(''); return; }
    if (S.view === 'pantau' && S.pt.bpp) { S.pt.bpp = ''; render(true); if (!(S.ptl && S.ptl.bpp === '' && S.ptl.data)) muatPtl(''); return; }
    if (S.view === 'pantau' && isSuper()) { if (WEB) return true; S.dialog = 'exit'; return render(); }
    if (S.hist.length) { S.view = S.hist.pop(); return render(true); }
    if (TABS.indexOf(S.view) >= 0) return go('today');
    go('today');
  }
  window.pplBack = function () { back(); return true; };

  function toast(t, ms) {
    S.toast = t;
    clearTimeout(S.toastT);
    S.toastT = setTimeout(function () { S.toast = ''; render(); }, ms || 3200);
    render();
  }
  function setOnline(v) { if (S.online !== v) { S.online = v; render(); } }

  /* ================= Sync ================= */
  function persist() { save('data', S.data); save('queue', S.queue); save('ops', S.ops); }
  /** Terima paket profil + form + data dari server (dipakai login dan saat app dibuka). */
  function terimaBekal(r) {
    if (r.me) {
      // Ganti MT yang belum kekirim tetap dipakai
      const mtAntre = S.ops.filter((o) => o.action === 'setMt').pop();
      if (mtAntre) r.me.mt = mtAntre.mt;
      S.me = r.me; save('me', r.me);
    }
    if (r.cfg) { S.cfg = r.cfg; save('cfg', r.cfg); }
    if (r.ltt) terimaLtt(r.ltt);
    if (r.data) { S.data = { checks: r.data.checks, eviden: r.data.eviden, angka: r.data.angka, kunjungan: r.data.kunjungan || [], pmaas: r.data.pmaas || [] }; persist(); }
    if (r.zips) { S.zips = r.zips; save('zips', r.zips); }
  }
  function refreshAll() {
    if (!S.token) return Promise.resolve();
    return api('boot').then(function (r) { terimaBekal(r); schedule(); render(); cekUpdate(false); })
      .catch(function (e) { if (!e.net && e.code !== 'MUST_CHANGE') toast(e.message); });
  }
  // Bangunin server duluan pas layar masuk dibuka, biar pas pencet Masuk udah nggak "tidur"
  let dibangunin = false;
  function bangunin() {
    if (dibangunin) return;
    dibangunin = true;
    try { nativeCall(function (id) { N.post(id, JSON.stringify({ action: 'ping' })); }, 60000); } catch (e) { /* */ }
  }
  function refreshData() {
    return api('myData', { from: addDays(today(), -7), to: today() }).then(function (r) {
      S.data = { checks: r.checks, eviden: r.eviden, angka: r.angka, kunjungan: r.kunjungan || [], pmaas: r.pmaas || [] };
      persist();
      render();
      return muatLtt();
    });
  }
  function flush() {
    if (S.syncing || !S.token) return Promise.resolve();
    S.syncing = true;
    const step = function () {
      const op = S.ops[0];
      if (op) {
        const p = Object.assign({}, op); delete p.action; delete p.t;
        // Hapus op yang barusan terkirim aja (bisa jadi udah diganti isian yang lebih baru selama nunggu)
        return api(op.action, p).then(function () { S.ops = S.ops.filter((x) => x !== op); persist(); return step(); }, function (e) {
          if (e.net || e.code === 'AUTH' || e.code === 'MUST_CHANGE') throw e;
          // Ditolak server (mis. desa bukan wilayah binaan): buang biar antrean nggak macet
          S.ops = S.ops.filter((x) => x !== op); persist(); toast(e.message);
          return step();
        });
      }
      const q = S.queue.find((x) => x.status === 'antre' || x.status === 'kirim');
      if (!q) return refreshData();
      try { if (N.keepAwake) N.keepAwake(true); } catch (e) { /* */ }
      q.status = 'kirim'; persist(); render();
      const meta = { action: 'upload', token: S.token, date: q.date, form: q.form, sub: q.sub || '', kind: q.kind || '' };
      if (q.replace) meta.replace = q.replace;
      meta.uid = q.qid;
      return nativeCall(function (id) { N.upload(id, q.file, JSON.stringify(meta)); }, 200000).then(handleApi).then(function (r) {
        const th = load('thumbs', {}); th[r.name] = q.thumb; save('thumbs', th);
        if (q.kind) S.data.eviden = S.data.eviden.filter((e) => !(e.date === q.date && e.form === q.form && e.sub === (q.sub || '') && e.kind === q.kind));
        if (q.replace) S.data.eviden = S.data.eviden.filter((e) => e.id !== q.replace);
        q.err = '';
        S.data.eviden.push({ date: q.date, form: q.form, sub: q.sub || '', kind: q.kind || '', name: r.name, id: r.id, kb: r.kb });
        S.queue = S.queue.filter((x) => x.qid !== q.qid);
        try { N.remove(q.file); } catch (e) { /* abaikan */ }
        persist(); render();
        return step();
      }, function (e) {
        if (e.net) { q.status = 'antre'; q.err = e.server ? e.message : ''; persist(); throw e; }
        q.status = 'gagal'; q.err = e.message; persist(); render();
        return step();
      });
    };
    return step().catch(function () { /* offline, coba lagi nanti */ }).then(function () { S.syncing = false; try { if (N.keepAwake) N.keepAwake(false); } catch (e) { /* */ } render(); schedule(); });
  }
  setInterval(function () { if (S.token && (S.ops.length || S.queue.some((x) => x.status === 'antre'))) flush(); }, 30000);
  setInterval(function () { if (!document.activeElement || document.activeElement.tagName !== 'INPUT') render(); }, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.token) { flush(); refreshAll(); } });

  function schedule() {
    if (!S.cfg) return;
    const t = today();
    const payload = {
      // Super Admin cuma mantau, nggak dapat pengingat centang form
      date: t, forms: isSuper() ? [] : forms().map((f) => ({ name: f.name, deadline: f.deadline })), done: forms().filter((f) => autoCentang(t, f).ok).map((f) => f.name),
      admin: isAdmin(), token: isAdmin() ? S.token : '', zips: (S.zips || []).map((z) => ({ label: z.label, hapus: z.hapus })),
    };
    try { N.reminders(JSON.stringify(payload)); } catch (e) { /* abaikan */ }
  }

  /* ================= Actions ================= */
  function forceLogout(msg) {
    S.token = null; LS.removeItem('ppl_token'); try { sessionStorage.removeItem('ppl_token'); } catch (e) { /* */ }
    S.me = null; S.data = { checks: [], eviden: [], angka: [], kunjungan: [], pmaas: [] }; S.queue = []; S.hm = null; S.ops = []; persist(); save('me', null);
    S.zips = []; save('zips', []); S.pt = { dayOff: 0, data: null, busy: false, err: '' }; S.pd = null; S.rk = null;
    S.ltt = null; save('ltt', null); S.ltEdit = {}; S.ltBuka = null; S.ltA = null; S.ptl = null;
    try { N.reminders(JSON.stringify({ date: today(), forms: [], done: [] })); } catch (e) { /* */ }
    S.hist = []; S.view = 'landing'; S.dialog = null;
    if (msg) S.login.err = msg;
    render(true);
  }
  function doLogin() {
    const L = S.login;
    if (!L.u.trim() || !L.p) { L.err = 'Isi username sama password dulu ya'; return render(); }
    L.busy = true; L.err = ''; render();
    api('login', { username: L.u.trim(), password: L.p }).then(function (r) {
      S.token = r.token; terimaBekal(r);
      save('lastUser', L.u.trim());
      if (L.remember) save('token', r.token); else { LS.removeItem('ppl_token'); try { sessionStorage.setItem('ppl_token', r.token); } catch (e) { /* */ } }
      S.tempPw = L.p; L.p = ''; L.busy = false;
      try { N.askNotif(); } catch (e) { /* */ }
      if (r.mustChange) { S.pw = { old: S.tempPw, n1: '', n2: '', err: '', busy: false, show: false }; go('mustchange', true); return; }
      go('today'); schedule();
      if (!r.cfg) refreshAll();
    }, function (e) {
      L.busy = false; L.err = e.net ? 'Nggak ada internet, coba lagi pas ada sinyal' : e.message; render();
    });
  }
  function doChangePw(forced) {
    const P = S.pw;
    if (!forced && !P.old) { P.err = 'Isi password lama dulu'; return render(); }
    if (P.n1.length < 6) { P.err = 'Password baru minimal 6 karakter'; return render(); }
    if (P.n1 !== P.n2) { P.err = 'Ulangi password belum sama'; return render(); }
    P.busy = true; P.err = ''; render();
    api('changePassword', { old: forced ? S.tempPw : P.old, new: P.n1 }).then(function (r) {
      S.me = r.me; save('me', r.me); S.tempPw = ''; S.pw = { old: '', n1: '', n2: '', err: '', busy: false, show: false };
      toast('Password baru tersimpan');
      if (forced) { go('today', true); refreshAll(); } else back();
    }, function (e) { P.busy = false; P.err = e.net ? 'Nggak ada internet' : e.message; render(); });
  }

  function pickAndQueue(f, sub, kind, multiple, replace, dateFix) {
    const date = dateFix || addDays(today(), -S.dayOff);
    try { if (N.pickMode) N.pickMode(f.type === 'Foto' ? 'foto' : 'ss'); } catch (e) { /* app lama */ }
    nativeCall(function (id) { N.pick(id, !!multiple); }).then(function (files) {
      if (!files || !files.length) return;
      if (replace) files = files.slice(0, 1);
      if (kind) {
        S.queue = S.queue.filter((x) => { if (x.date === date && x.form === f.name && x.sub === sub && x.kind === kind) { try { N.remove(x.file); } catch (e) { /* */ } return false; } return true; });
        files = files.slice(0, 1);
      }
      files.forEach(function (fl) {
        S.queue.push({ qid: Date.now() + '_' + Math.random().toString(36).slice(2, 7), file: fl.file, thumb: fl.thumb, kb: fl.kb, date: date, form: f.name, sub: sub || '', kind: kind || '', replace: replace || '', status: 'antre' });
      });
      persist();
      toast(files.length + ' ' + unitWord(f).toLowerCase() + ' dikompres (' + files.reduce((a, x) => a + x.kb, 0) + ' KB), lagi dikirim');
      flush();
    });
  }
  function saveNum(date, form, desa, k, val) {
    const key = date + '|' + form + '|' + (desa || '');
    const vals = (S.numEdit[key] || angka(date, form, desa)).slice();
    vals[k] = val;
    S.numEdit[key] = vals;
  }
  function commitNum(date, form, desa) {
    const key = date + '|' + form + '|' + (desa || '');
    const vals = S.numEdit[key];
    if (!vals) return;
    delete S.numEdit[key];
    for (let i = 0; i < vals.length; i++) if (vals[i] == null || String(vals[i]).trim() === '') vals[i] = '0';
    const bad = vals.find((v) => !/^\d+([.,]\d+)?$/.test(String(v).trim()));
    if (bad) { toast('Angka "' + bad + '" belum bener, pakai angka aja ya'); return render(); }
    S.ops = S.ops.filter((o) => !(o.action === 'angka' && o.date === date && o.form === form && (o.desa || '') === (desa || '')));
    S.ops.push({ action: 'angka', date: date, form: form, desa: desa || '', values: vals });
    persist(); flush(); render();
  }
  function saveProfile() {
    const P = S.pf;
    if (!P.nama.trim()) { S.pfErr = 'Nama lengkap ga boleh kosong'; return render(); }
    if (P.wil.split(',').map((s) => s.trim()).filter(Boolean).length > 30) { S.pfErr = 'Wilayah binaan maksimal 30 desa'; return render(); }
    S.pfBusy = true; S.pfErr = ''; render();
    api('updateProfile', { nama: P.nama, wil: P.wil, bpp: P.bpp, wa: P.wa, avatar: P.avatar || '', kec: (P.kec || '').trim() }).then(function (r) {
      S.me = r.me; save('me', r.me); S.pfBusy = false; toast('Profil tersimpan'); back();
    }, function (e) { S.pfBusy = false; S.pfErr = e.net ? 'Nggak ada internet' : e.message; render(); });
  }
  function takeShared() {
    let list = [];
    try { list = JSON.parse(N.takeShared() || '[]'); } catch (e) { list = []; }
    if (list.length && S.token) {
      S.shared = list; S.shSmall = false; S.shForm = null; S.shSub = ''; S.shKind = ''; S.shDay = 0;
      go('share');
    }
  }
  window.__sharedReady = takeShared;
  function sendShared() {
    const f = forms().find((x) => x.name === S.shForm);
    if (f && f.type !== 'Foto' && !S.shSmall && N.recompress && S.shared && S.shared.length) {
      // Masuk form screenshot: kecilkan dulu (kiriman Bagikan awalnya disimpan kualitas foto)
      const list = S.shared;
      return nativeCall(function (id) { N.recompress(id, JSON.stringify(list.map((x) => x.file))); }, 120000).then(function (r) {
        (Array.isArray(r) ? r : []).forEach(function (o) { const it = list.find((x) => x.file === o.file); if (it && o.kb > 0) it.kb = o.kb; });
        S.shSmall = true; sendShared();
      });
    }
    if (!f) return toast('Pilih folder dulu');
    if ((f.type === 'Subfolder' || f.type === 'LCS') && !S.shSub) return toast('Pilih ' + (f.type === 'LCS' ? 'LCS' : 'sub-folder') + ' dulu');
    if (f.type === 'Foto' && !S.shSub) return toast('Pilih kunjungan ke berapa dulu');
    if (f.type === 'PMAAS' && !S.shSub) return toast('Pilih petani ke berapa dulu');
    if (f.type === 'LCS' && !S.shKind) return toast('Pilih Like, Comment, atau Share');
    const date = addDays(today(), -S.shDay);
    let files = S.shared;
    if (f.type === 'LCS') {
      S.queue = S.queue.filter((x) => !(x.date === date && x.form === f.name && x.sub === S.shSub && x.kind === S.shKind));
      files.slice(1).forEach((fl) => { try { N.remove(fl.file); } catch (e) { /* */ } });
      files = files.slice(0, 1);
    }
    files.forEach(function (fl) {
      S.queue.push({ qid: Date.now() + '_' + Math.random().toString(36).slice(2, 7), file: fl.file, thumb: fl.thumb, kb: fl.kb, date: date, form: f.name, sub: S.shSub || '', kind: S.shKind || '', status: 'antre' });
    });
    persist();
    S.shared = null; S.shSmall = false;
    S.dayOff = S.shDay; S.evForm = f.name; S.evSub = f.type === 'Biasa' || f.type === 'Foto' || f.type === 'PMAAS' ? null : S.shSub;
    S.hist = [];
    S.view = 'today';
    go(f.type === 'LCS' ? 'evlcs' : f.type === 'Subfolder' ? 'evsub' : 'evform');
    toast(files.length + ' file masuk ke ' + f.name + (S.shSub ? ' / ' + S.shSub : '') + ', lagi dikirim');
    flush();
  }

  /* ================= Views ================= */
  function art(name, cls) {
    const svg = (ART[name] || '').replace('<svg ', '<svg preserveAspectRatio="' + (cls === 'bgfull' ? 'xMidYMax slice' : 'xMidYMax meet') + '" ');
    return '<div class="' + cls + '" aria-hidden="true">' + svg + '</div>';
  }
  function nav() {
    const b = (v, label, icn, on) => '<button data-act="tab" data-arg="' + v + '" class="' + (on ? 'on' : '') + '" aria-current="' + (on ? 'page' : 'false') + '">' + ic(icn, 20) + label + '</button>';
    const v = S.view;
    const onL = ['today', 'eviden', 'evform', 'evsub', 'evlcs'].indexOf(v) >= 0;
    const onR = v === 'history' || v === 'histday';
    const rkBpp = v === 'rekap' && S.rk && S.rk.scope === 'bpp';
    const onP = ['profile', 'editprof', 'chpass', 'storage', 'zips'].indexOf(v) >= 0 || (v === 'rekap' && !rkBpp);
    const onT = v === 'pantau' || v === 'pantaudet' || rkBpp;
    if (isSuper()) return '<nav class="nav">' + b('pantau', 'Pantau', 'team', onT) + b('profile', 'Profil', 'user', onP) + '</nav>';
    return '<nav class="nav">' + b('today', 'Laporan', 'clip', onL) + b('history', 'Riwayat', 'cal', onR) + (isAdmin() ? b('pantau', 'Pantau', 'team', onT) : '') + b('profile', 'Profil', 'user', onP) + '</nav>';
  }
  function backBtn() { return '<button class="back g" data-act="back" aria-label="Kembali">' + ic('back', 20) + '</button>'; }

  function vLanding() {
    return art('dawn', 'bgfull') + '<div class="screen"><div class="auth" style="justify-content:space-between">'
      + '<div class="col rise" style="gap:14px;margin-top:40px"><div class="logo' + (window.PPL_LOGO ? ' img"><span class="lgo">' + window.PPL_LOGO + '</span>' : '">' + ic('leaf', 28)) + '</div>'
      + '<div style="font-size:13px;font-weight:700;letter-spacing:1px;color:var(--a-acc)">PPL <span style="font-weight:600;letter-spacing:0;opacity:.8">· Planga Plongo Laporan</span></div>'
      + '<div style="font-size:32px;line-height:38px;font-weight:700;color:var(--a-h)">Laporan harian, tanpa ngangong ngangong</div>'
      + '<div style="font-size:14px;line-height:20px;color:var(--a-sub);max-width:300px">Gage cah pada laporan, angel pisan diature, masih mending ngatur bebek.</div></div>'
      + '<div class="authcard rise" style="gap:10px;animation-delay:.15s"><button class="pri" style="background:var(--a-btn-bg)" data-act="toLogin">Masuk</button>'
      + '<div class="t12" style="text-align:center;color:var(--a-sub)">Akun dibuat sama admin</div></div>'
      + '</div></div>';
  }
  function vLogin() {
    const L = S.login;
    return art('lilac', 'bgfull') + '<div class="screen"><div class="auth" style="justify-content:flex-end;gap:16px">'
      + '<div class="col" style="gap:4px"><div style="font-size:28px;line-height:34px;font-weight:700;color:var(--a-h)">Masuk</div><div class="t13" style="color:var(--a-sub)">Pakai username dan password dari admin</div></div>'
      + '<form class="authcard" data-form="login" autocomplete="on">'
      + '<label class="lbl" style="color:var(--a-lbl)">Username<input class="ainp" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" data-bind="login.u" value="' + esc(L.u) + '"></label>'
      + '<label class="lbl" style="color:var(--a-lbl)">Password<span class="pwwrap"><input class="ainp" name="password" type="' + (L.show ? 'text' : 'password') + '" autocomplete="current-password" data-bind="login.p" value="' + esc(L.p) + '"><button type="button" class="eye" data-act="eye" aria-label="' + (L.show ? 'Sembunyikan' : 'Tampilkan') + ' password">' + ic(L.show ? 'eyeoff' : 'eye', 20) + '</button></span></label>'
      + '<button type="button" role="checkbox" aria-checked="' + L.remember + '" data-act="remember" style="border:0;background:transparent;padding:0;min-height:44px;display:flex;align-items:center;gap:10px;text-align:left"><span class="check ' + (L.remember ? 'on' : '') + '">' + (L.remember ? ic('check', 14) : '') + '</span><span class="col" style="gap:1px"><span class="t13 b" style="color:var(--a-lbl)">Ingat saya</span><span class="t11" style="color:var(--a-ph)">Nggak perlu ngetik ulang, tetap masuk sampai pencet Keluar</span></span></button>'
      + '<div class="err" role="status">' + esc(L.err) + '</div>'
      + '<button class="pri" style="background:var(--a-btn-bg)" type="submit" ' + (L.busy ? 'disabled' : '') + '>' + (L.busy ? '<span class="spin"></span>' : 'Masuk') + '</button>'
      + '<div class="t12" style="text-align:center;color:var(--a-sub)">Lupa password? Hubungi admin.</div>'
      + '</form></div></div>';
  }
  function pwFields(forced) {
    const P = S.pw;
    const t = P.show ? 'text' : 'password';
    return (forced ? '' : '<label class="lbl">Password lama<input class="inp" type="' + t + '" autocomplete="current-password" data-bind="pw.old" value="' + esc(P.old) + '"></label>')
      + '<label class="lbl">Password baru<input class="inp" type="' + t + '" autocomplete="new-password" data-bind="pw.n1" value="' + esc(P.n1) + '"><span class="hint">Minimal 6 karakter</span></label>'
      + '<label class="lbl">Ulangi password baru<input class="inp" type="' + t + '" autocomplete="new-password" data-bind="pw.n2" value="' + esc(P.n2) + '"></label>'
      + '<button type="button" class="link t13" style="align-self:flex-start" data-act="pwShow">' + (P.show ? 'Sembunyikan password' : 'Tampilkan password') + '</button>'
      + '<div class="err" role="status">' + esc(P.err) + '</div>'
      + '<button class="pri" data-act="' + (forced ? 'pwForced' : 'pwSave') + '" ' + (P.busy ? 'disabled' : '') + '>' + (P.busy ? '<span class="spin"></span>' : 'Simpan password') + '</button>';
  }
  function vMustChange() {
    return art('lilac', 'bgfull') + '<div class="screen"><div class="auth" style="justify-content:flex-end;gap:16px">'
      + '<div class="col" style="gap:4px"><div style="font-size:26px;line-height:32px;font-weight:700;color:var(--a-h)">Bikin password baru</div><div class="t13" style="color:var(--a-sub)">Password dari admin cuma sementara. Ganti dulu ya, biar cuma kamu yang tahu.</div></div>'
      + '<div class="authcard">' + pwFields(true) + '</div></div></div>';
  }

  function vToday() {
    const t = today();
    const date = addDays(t, -S.dayOff);
    const hariIni = date === t;
    const fs = formsUrut();
    const st = fs.map((f) => ketStatus(date, f));
    const done = st.filter((x) => x.on).length;
    const sub = !hariIni ? 'Laporan ' + dayLabel(date).toLowerCase() : done === 0 ? 'Upload eviden = otomatis kecentang' : done === fs.length ? 'Mantap, beres semua!' : done >= fs.length - 1 ? 'Dikit lagi beres' : 'Awal yang bagus';
    let h = '<div class="col" style="gap:2px"><div class="sub">' + esc(longDate(date)) + '</div><h1>Laporan</h1></div>' + dayStrip();
    h += '<div class="g card row" style="border-radius:22px"><div class="icbox" style="background:var(--tint);color:var(--accent)">' + ic('trophy', 24) + '</div><div class="grow col" style="gap:6px"><div class="t18 b">' + done + '/' + fs.length + ' beres</div><div class="t12 muted">' + esc(sub) + '</div><div class="prog">' + fs.map((f, i) => '<span class="' + (i < done ? 'on' : '') + '"></span>').join('') + '</div></div></div>';
    if (!fs.length) h += '<div class="msg">Daftar form belum kebaca. Tarik internet dulu ya.</div>';
    if (S.reorder) h += '<div class="g card row" style="padding:10px 12px"><span style="color:var(--accent);display:flex">' + ic('grip', 20) + '</span><div class="grow t13 sb">Atur urutan form pakai panah. Cuma berlaku di HP ini.</div><button class="btnBuka" data-act="ordDone">Selesai</button></div>';
    fs.forEach(function (f, i) {
      const k = st[i], d = k.on;
      const oi = formIdx(f.name);
      h += '<div class="g fcard ' + (d ? 'done' : '') + (S.reorder ? ' drag' : '') + '" data-hold="1"' + (S.reorder ? '' : ' data-act="evOpen" data-arg="' + esc(f.name) + '" role="button" tabindex="0" aria-label="Buka ' + esc(f.name) + '"') + '><div class="icbox" style="background:' + fTint(f.name) + ';color:' + fColor(f.name) + '">' + ic(fIcon(f, oi), 22) + '</div>'
        + '<div class="grow col" style="gap:2px;min-width:0"><div class="t15 b ell">' + esc(f.name) + '</div><div class="t12 sb" style="color:' + k.color + ';line-height:16px">' + esc(k.text) + '</div></div>'
        + (S.reorder
          ? '<div class="ord"><button data-act="ordUp" data-arg="' + esc(f.name) + '" aria-label="Naikkan ' + esc(f.name) + '" ' + (i === 0 ? 'disabled' : '') + '>' + ic('up', 18) + '</button><button data-act="ordDown" data-arg="' + esc(f.name) + '" aria-label="Turunkan ' + esc(f.name) + '" ' + (i === fs.length - 1 ? 'disabled' : '') + '>' + ic('down', 18) + '</button></div>'
          : '<span class="box ' + (d ? 'on' : '') + '" role="img" aria-label="' + (d ? 'Sudah' : 'Belum') + '"><span>' + (d ? ic('check', 18) : '') + '</span></span><span style="color:var(--muted);display:flex;margin-left:-4px">' + ic('chev', 18) + '</span>')
        + '</div>';
    });
    if (!S.reorder && fs.length > 1) h += '<div class="t11 muted" style="text-align:center;margin-top:-6px">Kecentang sendiri kalau eviden udah diupload · tahan kartu buat atur urutan</div>';
    const pend = S.queue.filter((x) => x.status !== 'ok').length;
    if (pend) h += '<button class="link t13" data-act="storage" style="align-self:center">' + pend + ' file masih antre/gagal · lihat</button>';
    return art('farm', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }


  /* ---------- Riwayat: dari tanggal 1 bulan berjalan sampai hari ini (cuma dilihat) ---------- */
  const awalBulan = () => today().slice(0, 8) + '01';
  const batasLokal = () => addDays(today(), -7);
  function hLama(date) { return date < batasLokal(); }
  function hData() { return (S.hm && S.hm.data) || null; }
  function muatRiwayat(paksa) {
    const from = awalBulan(), to = addDays(batasLokal(), -1);
    if (from > to) return;
    if (!paksa && S.hm && S.hm.from === from && S.hm.to === to && (S.hm.data || S.hm.busy)) return;
    S.hm = { from: from, to: to, data: S.hm && S.hm.from === from && S.hm.to === to ? S.hm.data : null, busy: true, err: '' };
    render();
    api('myData', { from: from, to: to }).then(function (r) {
      if (!S.hm || S.hm.from !== from) return;
      S.hm.data = { checks: r.checks || [], eviden: r.eviden || [], angka: r.angka || [], kunjungan: r.kunjungan || [], pmaas: r.pmaas || [] };
      S.hm.busy = false; render();
    }, function (e) {
      if (!S.hm) return;
      S.hm.busy = false; S.hm.err = e.net ? 'Lagi offline, tanggal yang lebih lama belum bisa dimuat' : (e.message || 'Gagal memuat riwayat');
      render();
    });
  }

  function hDone(date, form) {
    const f = forms().find((x) => x.name === form);
    return !!f && autoCentang(date, f, hItems).ok;
  }
  function hItems(date, form, sub, kind) {
    if (!hLama(date)) return items(date, form, sub, kind);
    const D = hData();
    if (!D) return [];
    return D.eviden.filter((e) => e.date === date && e.form === form && (sub == null || String(e.sub || '') === sub) && (kind == null || e.kind === kind))
      .map((e) => ({ name: e.name, kb: e.kb, id: e.id, status: 'ok', thumb: S.hthumbs[e.id] || thumbFor(e.name), sub: e.sub || '', kind: e.kind || '' }))
      .sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  }
  function hUnits(date, f) {
    if (f.type === 'Subfolder') return { n: f.subs.filter((s) => hItems(date, f.name, s).length).length, max: f.subs.length };
    if (f.type === 'LCS') return lcsUnits(date, f, hItems);
    return { n: hItems(date, f.name).length ? 1 : 0, max: 1 };
  }
  function hStats(date) {
    const fs = forms();
    let un = 0, mx = 0;
    fs.forEach((f) => { const u = hUnits(date, f); un += u.n; mx += u.max; });
    return { done: fs.filter((f) => hDone(date, f.name)).length, total: fs.length, un: un, mx: mx };
  }
  // Gambar kecil riwayat diambil dari Drive 12-12
  let hThumbJalan = false;
  function ambilHThumbs(ids) {
    const perlu = ids.filter((id) => id && !S.hthumbs[id] && !sudahMinta['h' + id]);
    if (!perlu.length || hThumbJalan || !S.online) return;
    const batch = perlu.slice(0, 12);
    batch.forEach((id) => { sudahMinta['h' + id] = true; });
    hThumbJalan = true;
    api('thumbs', { ids: batch }).then(function (r) {
      Object.keys(r.thumbs || {}).forEach((id) => { S.hthumbs[id] = r.thumbs[id]; });
      hThumbJalan = false; render();
      if (perlu.length > 12) ambilHThumbs(perlu.slice(12));
    }, function () { hThumbJalan = false; batch.forEach((id) => { delete sudahMinta['h' + id]; }); });
  }
  function hTiles(list) {
    list = list.map((x) => (x.thumb || !x.id || !S.hthumbs[x.id] ? x : Object.assign({}, x, { thumb: S.hthumbs[x.id] })));
    const kurang = list.filter((x) => x.id && !x.thumb).map((x) => x.id);
    if (kurang.length) setTimeout(function () { ambilHThumbs(kurang); }, 0);
    return '<div class="grid">' + list.map(function (x, k) {
      const img = x.thumb ? '<img src="' + esc(x.thumb) + '" alt="">' : '<div class="ph"><i></i><i></i><i class="blk"></i><i></i><i style="width:60%"></i></div>';
      const lbl = (x.sub ? x.sub + (x.kind ? ' · ' + x.kind : '') : '') || (x.name.match(/_(\d+)\.jpg$/) ? '_' + x.name.match(/_(\d+)\.jpg$/)[1] : '#' + (k + 1));
      return '<div><button class="tile tbtn" data-act="pv" data-arg="' + esc(x.id ? 'h:' + x.id : pvKey(x)) + '" aria-label="Lihat ' + esc(x.name || 'gambar') + '">' + img + (x.status !== 'ok' ? '<span class="bd pend">Antre</span>' : '') + '</button><div class="cap ell">' + esc(lbl) + '</div></div>';
    }).join('') + '</div>';
  }
  function vHistory() {
    const from = awalBulan();
    let h = '<div class="col" style="gap:2px"><h1>Riwayat</h1><div class="sub">Dari tanggal 1 bulan ini. Cuma buat dilihat, upload tetap lewat Laporan (maks. 7 hari ke belakang).</div></div>';
    if (S.hm && S.hm.err) h += '<div class="g card row" style="gap:8px"><span class="grow t12" style="color:var(--pink)">' + esc(S.hm.err) + '</span><button class="link t12" data-act="hmRetry">Coba lagi</button></div>';
    for (let d = today(); d >= from; d = addDays(d, -1)) {
      const lama = hLama(d), siap = !lama || hData();
      const s = siap ? hStats(d) : null;
      const info = s ? 'Laporan ' + s.done + '/' + s.total + ' · Eviden ' + s.un + '/' + s.mx : (S.hm && S.hm.busy ? 'Lagi dimuat…' : 'Belum dimuat');
      h += '<button class="folder g" data-act="histday" data-arg="' + d + '"' + (siap ? '' : ' disabled') + '><div class="icbox" style="background:var(--tint);color:var(--accent)">' + (S.hm && S.hm.busy && !siap ? '<span class="spin" style="border-color:var(--accent);border-right-color:transparent"></span>' : ic('folder', 22)) + '</div><div class="grow col" style="gap:2px"><div class="t15 b">' + esc(dayLabel(d)) + '</div><div class="t12 muted">' + info + '</div></div>' + ic('chev', 18) + '</button>';
    }
    h += '<div class="t11 muted" style="text-align:center">Eviden bulan lalu ada di Profil › Eviden bulanan (ZIP).</div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function vHistDay() {
    const d = S.histDate;
    const D = hLama(d) ? hData() || {} : S.data;
    let h = '<div class="row">' + backBtn() + '<div class="col" style="gap:0"><h1>' + esc(dayLabel(d)) + '</h1><div class="sub">' + esc(longDate(d)) + '</div></div></div>';
    forms().forEach(function (f, i) {
      const dn = hDone(d, f.name);
      const list = hItems(d, f.name);
      h += '<div class="g card col" style="gap:10px;border-radius:20px"><div class="row" style="gap:10px"><div class="icbox" style="width:36px;height:36px;border-radius:12px;background:' + fTint(f.name) + ';color:' + fColor(f.name) + '">' + ic(fIcon(f, i), 18) + '</div><div class="grow col" style="gap:0"><div class="t14 b ell">' + esc(f.name) + '</div><div class="t12 sb" style="color:' + (dn ? 'var(--accent)' : 'var(--pink)') + '">' + (dn ? 'Sudah (ada eviden)' : 'Belum') + ' · <span class="muted" style="font-weight:500">' + list.length + ' ' + unitWord(f).toLowerCase() + '</span></div></div></div>';
      const ang = (D.angka || []).filter((a) => a.date === d && a.form === f.name);
      ang.forEach(function (a) {
        const nm = a.desa && !f.numsPerDesa ? (f.numsDesa || []) : f.nums;
        const isi = nm.map((n, k) => n + (a.desa && !f.numsPerDesa ? ' ' + a.desa : '') + ': ' + (a.values[k] || 0)).join(' · ');
        if (isi) h += '<div class="t12 muted">' + esc((a.desa && f.numsPerDesa ? a.desa + ' — ' : '') + isi) + '</div>';
      });
      if (lttCfg() && lttCfg().form === f.name) {
        const L = lttTgl(d);
        if (L.length) h += '<div class="t12 muted">LTT ' + esc(mtNow()) + ': ' + L.length + ' isian · ' + esc(teks3(L.reduce(tambah3, nol3()))) + ' ha</div>';
      }
      if (f.type === 'Foto') (D.kunjungan || []).filter((k) => k.date === d).forEach((k) => { h += '<div class="t12 muted">' + k.no + '. ' + esc(k.judul || '(tanpa judul)') + (k.poktan ? ' · ' + esc(k.poktan) : '') + (k.desa ? ' · ' + esc(k.desa) : '') + ' · ' + (k.peserta || 0) + ' peserta</div>'; });
      if (f.type === 'PMAAS') (D.pmaas || []).filter((k) => k.date === d).forEach((k) => { h += '<div class="t12 muted">' + k.no + '. ' + esc(k.petani || '(tanpa nama)') + (k.poktan ? ' · ' + esc(k.poktan) : '') + (k.desa ? ' · ' + esc(k.desa) : '') + '</div>'; });
      if (list.length) h += hTiles(list);
      h += '</div>';
    });
    h += '<div class="t11 muted" style="text-align:center">Ketuk gambar buat lihat besar & unduh</div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }

  function dayStrip() {
    let h = '<div class="days g">';
    for (let i = 6; i >= 0; i--) {
      const d = addDays(today(), -i), dd = parseD(d), on = S.dayOff === i;
      h += '<button class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" aria-label="' + esc(longDate(d)) + '" data-act="day" data-arg="' + i + '"><small>' + HR[dd.getDay()] + '</small><b>' + dd.getDate() + '</b></button>';
    }
    return h + '</div>';
  }
  function vEviden() {
    const date = addDays(today(), -S.dayOff);
    let h = '<div class="col" style="gap:2px"><h1>Eviden</h1><div class="sub">Upload bisa sampai 7 hari ke belakang</div></div>' + dayStrip();
    formsUrut().forEach(function (f) {
      const u = units(date, f);
      const n = items(date, f.name).length;
      const prog = f.type === 'Subfolder' || f.type === 'LCS' ? u.n + '/' + u.max : (n ? n + ' ' + unitWord(f) : 'Belum ada');
      h += '<button class="folder g" data-act="evOpen" data-arg="' + esc(f.name) + '"><div class="icbox" style="background:' + fTint(f.name) + ';color:' + fColor(f.name) + '">' + ic('folder', 22) + '</div><div class="grow col" style="gap:2px"><div class="t15 b ell">' + esc(f.name) + '</div><div class="t12 sb" style="color:' + (u.n >= u.max ? 'var(--accent)' : 'var(--muted)') + '">' + prog + '</div></div>' + ic('chev', 18) + '</button>';
    });
    const pend = S.queue.filter((x) => x.status !== 'ok').length;
    if (pend) h += '<button class="link t13" data-act="storage" style="align-self:center">' + pend + ' file masih antre/gagal · lihat</button>';
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  // Gambar kecil yang belum ada di HP ini (misal abis ganti HP) diambil dari Drive
  const perluThumb = {};
  const sudahMinta = {};
  let thumbT = null;
  function antreThumb(id) { if (id && !sudahMinta[id]) perluThumb[id] = true; }
  function ambilThumbs() {
    const ids = Object.keys(perluThumb).slice(0, 12);
    if (!ids.length || !S.token || !S.online) return;
    ids.forEach((id) => { delete perluThumb[id]; sudahMinta[id] = true; });
    api('thumbs', { ids: ids }).then(function (r) {
      const th = load('thumbs', {});
      const nama = Object.keys(th);
      if (nama.length > 300) nama.slice(0, nama.length - 250).forEach((k) => delete th[k]);
      Object.keys(r.thumbs || {}).forEach(function (id) { const e = S.data.eviden.find((x) => x.id === id); if (e) th[e.name] = r.thumbs[id]; });
      save('thumbs', th);
      render();
    }, function () { /* coba lagi lain kali */ ids.forEach((id) => { delete sudahMinta[id]; }); });
  }
  function tiles(list, f) {
    list.forEach((x) => { if (x.id && !x.thumb) antreThumb(x.id); });
    if (!list.length) return '<div class="msg" style="padding:16px 0">Belum ada ' + unitWord(f).toLowerCase() + ' di folder ini</div>';
    return '<div class="grid">' + list.map(function (x, k) {
      const bd = x.status === 'ok' ? '<span class="bd">Terupload</span>' : x.status === 'gagal' ? '<span class="bd err">Gagal</span>' : '<span class="bd pend">' + (x.status === 'kirim' ? 'Mengirim…' : 'Antre') + '</span>';
      const img = x.thumb ? '<img src="' + esc(x.thumb) + '" alt="">' : '<div class="ph"><i></i><i></i><i class="blk"></i><i></i><i style="width:60%"></i></div>';
      const cap = x.name ? (x.name.match(/_(\d+)\.jpg$/) ? '_' + x.name.match(/_(\d+)\.jpg$/)[1] : '') + (x.kb ? ' · ' + x.kb + ' KB' : '') : (x.kb ? x.kb + ' KB' : '');
      return '<div><button class="tile tbtn" data-act="pv" data-arg="' + esc(pvKey(x)) + '" aria-label="Lihat screenshot ' + (k + 1) + '">' + img + bd + '</button><div class="cap">' + esc(cap || '#' + (k + 1)) + '</div></div>';
    }).join('') + '</div>';
  }

  /* ---------- Tanda simpan + tombol Simpan di kartu isian ----------
     spec = jenis~tanggal~form/no~desa1^desa2 ; jenis n=angka, k=kunjungan, p=PMAAS */
  function stSpec(jenis, date, a, desas) { return [jenis, date, a, (desas || ['']).join('^')].join('~'); }
  function stState(spec) {
    const p = spec.split('~'), j = p[0], date = p[1], a = p[2], ds = p[3].split('^');
    let edit, op;
    if (j === 'L') return S.ltA && S.ltA.dirty ? 'edit' : 'ok';
    if (j === 'l') {
      edit = !!S.ltEdit[a];
      op = lttAntre(a);
    } else if (j === 'n') {
      edit = ds.some((d) => S.numEdit[date + '|' + a + '|' + d]);
      op = S.ops.some((o) => o.action === 'angka' && o.date === date && o.form === a && ds.indexOf(o.desa || '') >= 0);
    } else {
      const E = j === 'k' ? S.kunEdit : S.pmEdit, act = j === 'k' ? 'kunjungan' : 'pmaas';
      edit = !!E[date + '|' + a];
      op = S.ops.some((o) => o.action === act && o.date === date && String(o.no) === String(a));
    }
    return edit ? 'edit' : op ? (S.online ? 'kirim' : 'hp') : 'ok';
  }
  function stHtml(spec) {
    const st = stState(spec);
    if (st === 'edit') return '<span class="st st-e">● Belum disimpan</span>';
    if (st === 'kirim') return '<span class="st st-k">Menyimpan…</span>';
    if (st === 'hp') return '<span class="st st-k">Tersimpan di HP · dikirim pas ada sinyal</span>';
    return '<span class="st st-ok">' + ic('check', 14) + ' Tersimpan</span>';
  }
  function barSimpan(spec) {
    return '<div class="row simpanbar"><span class="grow" data-st="' + esc(spec) + '">' + stHtml(spec) + '</span><button type="button" class="btnSimpan" data-act="simpanIsi" data-arg="' + esc(spec) + '">Simpan</button></div>';
  }
  function simpanIsi(spec) {
    const a = document.activeElement;
    if (a && root.contains(a) && a.tagName === 'INPUT') a.blur(); // memicu change -> commit kolom yang lagi diketik
    const p = spec.split('~'), j = p[0], date = p[1], no = p[2];
    if (j === 'l') { if (commitLtt(no, true) && S.ltBuka === no) S.ltBuka = null; }
    else if (j === 'n') p[3].split('^').forEach((d) => commitNum(date, no, d));
    else if (j === 'k') commitKun(date, no);
    else commitPm(date, no);
    const st = stState(spec);
    if (st !== 'edit') toast(st === 'hp' ? 'Tersimpan di HP, nanti dikirim pas ada sinyal' : 'Tersimpan ✓', 1800);
    render();
  }
  /** Tombol Enter di keyboard: pindah ke kolom isian berikutnya; di kolom terakhir = selesai & simpan. */
  function kolomIsian() {
    return Array.prototype.filter.call(root.querySelectorAll('input[data-num],input[data-kun],input[data-pm],input[data-lt]'), (x) => !x.readOnly && x.offsetParent !== null);
  }
  function aturEnter() {
    const L = kolomIsian();
    L.forEach((x, i) => x.setAttribute('enterkeyhint', i === L.length - 1 ? 'done' : 'next'));
  }
  /** Kolom angka yang diisi per desa binaan, mis. Jumlah Anggota WAG [nama desa]. */
  function numDesaCard(f, date) {
    const nd = f.numsDesa || [];
    if (!nd.length) return '';
    const wil = (S.me && S.me.wil) || [];
    let rows = '';
    if (!wil.length) rows = '<div class="t12 muted">Isi wilayah binaan dulu di Profil > Edit profil, nanti kolomnya muncul per desa.</div>';
    wil.forEach(function (w) {
      const vals = angka(date, f.name, w);
      nd.slice(0, 4).forEach(function (n, k) {
        rows += '<label class="numrow"><span>' + esc(n + ' ' + w) + '</span><input class="inp" inputmode="numeric" placeholder="0" data-num="' + esc(date + '|' + f.name + '|' + w + '|' + k) + '" value="' + esc(vals[k] == null || vals[k] === '' ? '0' : vals[k]) + '" aria-label="' + esc(n + ' ' + w) + '"></label>';
      });
    });
    return '<div class="g card col" style="gap:8px"><div class="row" style="gap:8px"><span style="color:' + fColor(f.name) + ';display:flex">' + ic('team', 18) + '</span><span class="grow t14 b">' + esc(nd.length === 1 ? nd[0] : 'Angka per desa') + '</span><span class="t11 muted">Per desa binaan</span></div><div class="col" style="gap:4px">' + rows + '</div>' + (wil.length ? barSimpan(stSpec('n', date, f.name, wil)) : '') + '</div>';
  }
  function numCard(f, date, perDesa) {
    if (!f.nums || !f.nums.length) return '';
    const wil = (S.me && S.me.wil) || [];
    let desa = '';
    let tabs = '';
    if (perDesa && wil.length) {
      S.ltW = Math.min(S.ltW, wil.length - 1);
      desa = wil[S.ltW];
      if (wil.length > 1) tabs = '<div class="tabs" style="flex-wrap:wrap" role="group" aria-label="Pilih desa binaan">' + wil.map((w, i) => { const filled = angka(date, f.name, w).some((v) => String(v).trim() !== ''); return '<button data-act="ltw" data-arg="' + i + '" class="' + (i === S.ltW ? 'on' : '') + '" aria-pressed="' + (i === S.ltW) + '">' + esc(w) + (filled ? ' •' : '') + '</button>'; }).join('') + '</div>';
    }
    const vals = angka(date, f.name, desa);
    const ro = false;
    const four = f.nums.length > 2 && perDesa;
    const fields = f.nums.slice(0, 4).map(function (n, k) {
      const attrs = 'class="inp" inputmode="' + (f.unit ? 'decimal' : 'numeric') + '" placeholder="0" data-num="' + esc(date + '|' + f.name + '|' + desa + '|' + k) + '" value="' + esc(vals[k] == null || vals[k] === '' ? '0' : vals[k]) + '" aria-label="' + esc(n + (f.unit ? ' dalam ' + f.unit : '')) + '"' + (ro ? ' readonly' : '');
      return four ? '<label class="lbl">' + esc(n) + '<input ' + attrs + ' style="height:40px;font-weight:700;font-size:15px"></label>' : '<label class="numrow"><span>' + esc(n) + '</span><input ' + attrs + '></label>';
    }).join('');
    return '<div class="g card col" style="gap:8px"><div class="row" style="gap:8px"><span style="color:' + fColor(f.name) + ';display:flex">' + ic('sheet', 18) + '</span><span class="grow t14 b">Angka ' + esc(f.numsSub || f.name) + '</span><span class="t11 muted">' + (f.unit ? esc(f.unit === 'ha' ? 'Hektar' : f.unit) : 'Angka bulat') + '</span></div>' + tabs
      + '<div class="' + (four ? 'numgrid' : 'col') + '" style="' + (four ? '' : 'gap:4px') + '">' + fields + '</div>' + barSimpan(stSpec('n', date, f.name, [desa])) + '</div>';
  }
  /** Bagian atas detail form: status centang (otomatis/manual) + tombol buka web. */
  function formAtas(f, date) {
    const k = ketStatus(date, f), a = autoCentang(date, f);
    let judul, ket;
    if (k.on) { judul = 'Kecentang otomatis'; ket = a.wajib.length ? 'Bagian wajib (' + a.wajib.join(', ') + ') udah ada. Bagian lain boleh nyusul.' : 'Udah ada eviden: ' + a.ket + '.'; }
    else { judul = 'Belum'; ket = a.wajib.length ? 'Upload eviden bagian ' + a.wajib.join(', ') + ' biar kecentang otomatis.' : 'Upload minimal 1 ' + unitWord(f).toLowerCase() + ' biar kecentang otomatis.'; }
    let h = '<div class="g card row" style="border-radius:20px;gap:12px"><span class="box ' + (k.on ? 'on' : '') + '" role="img" aria-label="' + (k.on ? 'Sudah' : 'Belum') + '"><span>' + (k.on ? ic('check', 18) : '') + '</span></span><div class="grow col" style="gap:2px"><div class="t14 b" style="color:' + (k.on ? 'var(--accent)' : 'var(--text)') + '">' + esc(judul) + '</div><div class="t12 muted">' + esc(ket) + '</div></div></div>';
    if (f.link && f.type !== 'PMAAS') h += '<button class="sec" data-act="open" data-arg="' + esc(f.link) + '" style="display:flex;align-items:center;justify-content:center;gap:8px">' + ic('link', 18) + 'Buka web ' + esc(f.name) + '</button>';
    return h;
  }
  function folderHead(title, sub, color, tint, icn) {
    return '<div>' + backBtn() + '</div><div class="row"><div class="icbox" style="width:52px;height:52px;border-radius:16px;background:' + tint + ';color:' + color + '">' + ic(icn || 'folder', 26) + '</div><div class="grow col" style="gap:0"><h1 class="ell">' + esc(title) + '</h1><div class="sub">' + esc(sub) + '</div></div></div>';
  }
  function vEvForm() {
    const f = forms().find((x) => x.name === S.evForm);
    if (!f) return vEviden();
    const date = addDays(today(), -S.dayOff);
    if (f.type === 'Subfolder' || f.type === 'LCS') {
      let h = folderHead(f.name, dayLabel(date) + (date === today() && f.deadline ? ' · batas ' + dots(f.deadline) : ''), fColor(f.name), fTint(f.name), fIcon(f, formIdx(f.name))) + formAtas(f, date);
      h += '<div class="sub">' + (f.type === 'LCS' ? 'Tiap LCS isinya 3 screenshot: Like, Comment, Share. Jumlah LCS boleh beda tiap hari.' : 'Tiap folder isinya screenshot' + (f.numsSub ? '. ' + esc(f.numsSub) + ' juga ada kolom angka' : '')) + '</div>';
      const L = f.type === 'LCS' ? lcsSlots(date, f) : null;
      (L ? L.list : f.subs).forEach(function (s) {
        let prog;
        if (f.type === 'LCS') { const n = LCS_KIND.filter((k) => items(date, f.name, s, k).length).length; prog = n + '/3 Screenshot'; }
        else if (isLttSub(f, s)) {
          const L = lttTgl(date), n = items(date, f.name, s).length, tt = L.reduce(tambah3, nol3());
          prog = (L.length ? L.length + ' isian · Tanam ' + fmtAngka(tt.tanam) + ' ha' : 'Belum ada isian') + ' · ' + (n ? n + ' screenshot' : 'belum ada screenshot');
        } else { const n = items(date, f.name, s).length; prog = n ? n + ' Screenshot' : 'Belum ada'; }
        const wj = f.type === 'Subfolder' && autoCentang(date, f).wajib.indexOf(s) >= 0;
        h += '<button class="folder g" data-act="evSub" data-arg="' + esc(s) + '"><div class="icbox" style="background:' + fTint(f.name) + ';color:' + fColor(f.name) + '">' + ic('folder', 22) + '</div><div class="grow col" style="gap:2px"><div class="row" style="gap:6px"><div class="t15 b">' + esc(s) + '</div>' + (wj ? '<span class="chip" style="background:var(--chip);color:var(--accent)">Wajib</span>' : '') + '</div><div class="t12 muted">' + prog + '</div></div>' + ic('chev', 18) + '</button>';
      });
      if (L) {
        h += '<div class="row" style="gap:8px"><button class="sec" data-act="lcsTambah" style="flex:1;width:auto;min-width:0;display:flex;align-items:center;justify-content:center;gap:8px">' + ic('plus', 18) + 'Tambah LCS</button>'
          + (L.list.length > 1 && L.list.length > L.maxPakai ? '<button class="sec" data-act="lcsKurang" style="flex:0 0 auto;width:auto;padding:0 16px;color:var(--pink)">Hapus ' + esc(L.list[L.list.length - 1]) + '</button>' : '') + '</div>';
        if (L.list.length > 1 && L.list.length <= L.maxPakai) h += '<div class="t11 muted">LCS yang udah ada screenshot-nya nggak bisa dihapus dari sini. Hapus dulu gambarnya kalau salah.</div>';
      }
      return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
    }
    return vFlat(f, null, date);
  }
  function vKunjungan(f, date) {
    const isi = kunjunganTgl(date);
    const nos = kunNos(date, f);
    const wil = (S.me && S.me.wil) || [];
    const total = items(date, f.name);
    let h = folderHead(f.name, dayLabel(date) + ' · Drive: ' + f.name, fColor(f.name), fTint(f.name), fIcon(f, formIdx(f.name))) + formAtas(f, date);
    h += '<div class="sub">Isi tiap kunjungan, terus upload fotonya di kunjungan itu. Enter = pindah kolom, terus pencet Simpan.</div>';
    h += '<datalist id="poktanList">' + daftarPoktan().map((p) => '<option value="' + esc(p) + '">').join('') + '</datalist>';
    nos.forEach(function (n) {
      const k = isi[n] || {};
      const key = date + '|' + n + '|';
      const sub = 'Kunjungan ' + n;
      const fotos = items(date, f.name).filter((x) => (x.sub || 'Kunjungan 1') === sub);
      h += '<div class="g card col" style="gap:10px"><div class="row" style="gap:8px"><span style="color:' + fColor(f.name) + ';display:flex">' + ic('team', 18) + '</span><span class="grow t14 b">Kunjungan ' + n + '</span>'
        + (nos.length > 1 && !fotos.length ? '<button class="link t12" style="color:var(--pink)" data-act="kunHapus" data-arg="' + n + '">Hapus</button>' : '') + '</div>'
        + '<label class="lbl">Judul kunjungan<input class="inp" data-kun="' + key + 'judul" value="' + esc(k.judul || '') + '" placeholder="mis. Sosialisasi PM AAS" maxlength="150"></label>'
        + '<label class="lbl">Poktan<input class="inp" list="poktanList" data-kun="' + key + 'poktan" value="' + esc(k.poktan || '') + '" placeholder="Nama kelompok tani" maxlength="100" autocapitalize="words"></label>'
        + '<div class="dates"><label class="lbl">Desa<select class="inp" data-kun="' + key + 'desa"><option value="">Pilih desa</option>' + wil.map((w) => '<option ' + (w === k.desa ? 'selected' : '') + '>' + esc(w) + '</option>').join('') + '</select></label>'
        + '<label class="lbl">Jumlah peserta<input class="inp" inputmode="numeric" data-kun="' + key + 'peserta" value="' + esc(k.peserta != null && k.peserta !== '' ? k.peserta : '0') + '" maxlength="6"></label></div>'
        + barSimpan(stSpec('k', date, String(n)))
        + '<button class="up" style="min-height:64px" data-act="pickKun" data-arg="' + n + '">' + ic('addimg', 22) + '<span class="t13 b">Upload foto kunjungan ' + n + '</span></button>'
        + (fotos.length ? tiles(fotos, f) : '') + '</div>';
    });
    h += '<button class="sec" data-act="kunTambah" style="display:flex;align-items:center;justify-content:center;gap:8px">' + ic('plus', 18) + 'Tambah kunjungan</button>';
    h += '<div class="t11 muted">Total ' + total.length + ' foto · nama file: ' + esc(dmy(date) + '_' + code(f.name) + '_Kunjungan1_' + code((S.me && (S.me.nip || S.me.username)) || 'NIP')) + '_01.jpg</div>';
    if (!wil.length) h += '<div class="t11 muted">Pilihan desa muncul kalau wilayah binaan udah diisi di Edit profil.</div>';
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function daftarPoktan() {
    const set = {};
    load('poktan', []).concat((S.data.kunjungan || []).concat(S.data.pmaas || []).map((k) => k.poktan)).forEach((p) => { p = String(p || '').trim(); if (p) set[p.toLowerCase()] = p; });
    return Object.keys(set).sort().map((k) => set[k]).slice(0, 200);
  }
  function editKun(date, no, field, val) {
    const key = date + '|' + no;
    const cur = kunjunganTgl(date)[no] || {};
    S.kunEdit[key] = Object.assign({ judul: cur.judul || '', poktan: cur.poktan || '', desa: cur.desa || '', peserta: cur.peserta != null ? cur.peserta : 0 }, S.kunEdit[key] || {});
    S.kunEdit[key][field] = val;
  }
  function commitKun(date, no) {
    const key = date + '|' + no;
    const v = S.kunEdit[key];
    if (!v) return;
    delete S.kunEdit[key];
    const pes = String(v.peserta == null ? '' : v.peserta).trim();
    if (pes !== '' && !/^\d+$/.test(pes)) { toast('Jumlah peserta pakai angka bulat aja ya'); return render(); }
    if (v.poktan && v.poktan.trim()) { const L = load('poktan', []); if (L.indexOf(v.poktan.trim()) < 0) { L.push(v.poktan.trim()); save('poktan', L.slice(-200)); } }
    S.ops = S.ops.filter((o) => !(o.action === 'kunjungan' && o.date === date && Number(o.no) === Number(no)));
    S.ops.push({ action: 'kunjungan', date: date, no: Number(no), judul: v.judul || '', poktan: (v.poktan || '').trim(), desa: v.desa || '', peserta: pes === '' ? 0 : Number(pes) });
    if (S.kunTambah[date]) S.kunTambah[date] = Math.max(0, S.kunTambah[date] - 1);
    persist(); flush(); render();
  }
  /* ---------- G-form PMAAS: nama petani, poktan, desa tiap entri ---------- */
  const PM_ANGKA = [['prod', 'Produktivitas (ton/ha)'], ['ltanam', 'Luas tanam PM-AAS (ha)'], ['lpanen', 'Luas panen (ha)'], ['olah', 'Olah lahan (ha)'], ['herb', 'Herbisida pratumbuh (ha)'], ['dolo', 'Dolomit (ha)'], ['porg', 'Pupuk organik (ha)'], ['panorg', 'Pupuk anorganik (ha)'], ['psil', 'Pupuk silika (ha)']];
  const PM_UB = [['ub1', 'Ubinan 1'], ['ub2', 'Ubinan 2'], ['ub3', 'Ubinan 3']];
  const PM_YT = [['yorg', 'Penggunaan organik'], ['yrapat', 'Tanam rapat / tambah populasi'], ['ytabela', 'Tabela'], ['ynpk', 'Tambah pupuk NPK'], ['yurea', 'Tambah pupuk urea'], ['ysil', 'Penggunaan silika']];
  const PM_KEYS = ['petani', 'poktan', 'desa', 'kec'].concat(PM_ANGKA.map((x) => x[0]), ['hama', 'peny'], PM_UB.map((x) => x[0]), PM_YT.map((x) => x[0]), ['cat']);
  const PM_OPSI = {
    hama: ['Tikus', 'Wereng Batang Coklat', 'Penggerek Batang', 'Walang Sangit', 'Keong Mas', 'Ulat Grayak', 'Ganjur', 'Kepinding Tanah', 'Burung'],
    peny: ['Blas', 'Hawar Daun Bakteri/Kresek', 'Tungro', 'Bercak Coklat', 'Busuk Pelepah', 'Kredil Rumput', 'Kerdil Hampa'],
  };
  function pmaasTgl(date) {
    const map = {};
    (S.data.pmaas || []).filter((k) => k.date === date).forEach((k) => { map[k.no] = Object.assign({}, k); });
    S.ops.forEach(function (o) {
      if (o.date !== date) return;
      if (o.action === 'pmaas') { const e = { date: date, no: o.no }; PM_KEYS.forEach((k) => { e[k] = o[k] == null ? '' : o[k]; }); map[o.no] = e; }
      if (o.action === 'hapusPmaas') delete map[o.no];
    });
    Object.keys(S.pmEdit).forEach(function (key) { const p = key.split('|'); if (p[0] === date) map[p[1]] = Object.assign({ date: date, no: Number(p[1]) }, map[p[1]] || {}, S.pmEdit[key]); });
    return map;
  }
  function pmNos(date, f) {
    const set = {};
    Object.keys(pmaasTgl(date)).forEach((n) => { set[n] = true; });
    if (f) items(date, f.name).forEach(function (x) { const m = String(x.sub || '').match(/^PMAAS (\d+)$/); set[m ? m[1] : 1] = true; });
    const tambah = S.pmTambah[date] || 0;
    let nos = Object.keys(set).map(Number);
    let max = nos.length ? Math.max.apply(null, nos) : 0;
    for (let i = 0; i < tambah; i++) nos.push(++max);
    if (!nos.length) nos = [1];
    return nos.sort((a, b) => a - b);
  }
  function vPmaas(f, date) {
    const isi = pmaasTgl(date);
    const nos = pmNos(date, f);
    const total = items(date, f.name);
    const buka = nos.length === 1 ? nos[0] : S.pmBuka[date];
    let h = folderHead(f.name, dayLabel(date) + ' · ' + nos.length + ' petani', fColor(f.name), fTint(f.name), fIcon(f, formIdx(f.name))) + formAtas(f, date);
    h += '<div class="sub">Isi data tiap petani di sini, pencet <b>Buka G-form</b> (udah keisi), Kirim, terus upload screenshot-nya di petani itu.</div>';
    h += '<datalist id="poktanList">' + daftarPoktan().map((p) => '<option value="' + esc(p) + '">').join('') + '</datalist>';
    nos.forEach(function (n) {
      const k = isi[n] || {};
      const sub = 'PMAAS ' + n;
      const ss = items(date, f.name).filter((x) => (x.sub || 'PMAAS 1') === sub);
      if (Number(buka) !== Number(n)) {
        h += '<div class="g card row" style="gap:12px;border-radius:20px" data-act="pmBuka" data-arg="' + n + '" role="button" tabindex="0"><div class="icbox" style="background:' + fTint(f.name) + ';color:' + fColor(f.name) + '">' + ic('user', 20) + '</div><div class="grow col" style="gap:2px;min-width:0"><div class="t14 b ell">' + n + '. ' + esc(k.petani || 'Petani ' + n) + '</div><div class="t12 muted ell">' + esc([k.poktan, k.desa].filter(Boolean).join(' · ') || 'Belum diisi') + '</div><div class="t12 sb" style="color:' + (ss.length ? 'var(--accent)' : 'var(--warn)') + '">' + (ss.length ? '✓ ' + ss.length + ' screenshot G-form' : 'Belum ada screenshot G-form') + '</div></div>' + ic('chev', 18) + '</div>';
        return;
      }
      h += pmKartu(f, date, n, k, ss, nos.length);
    });
    h += '<button class="sec" data-act="pmTambah" style="display:flex;align-items:center;justify-content:center;gap:8px">' + ic('plus', 18) + 'Tambah petani</button>';
    h += '<div class="t11 muted">Total ' + total.length + ' screenshot · nama file: ' + esc(dmy(date) + '_' + code(f.name) + '_PMAAS1_' + code((S.me && (S.me.nip || S.me.username)) || 'NIP')) + '_01.jpg</div>';
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  /** Isian lengkap satu petani (sama kayak pertanyaan G-form PM-AAS, kolom tanggal nggak ikut). */
  function pmKartu(f, date, n, k, ss, jml) {
    const wil = (S.me && S.me.wil) || [];
    const key = date + '|' + n + '|';
    const inp = (fld, lbl, attr) => '<label class="lbl">' + lbl + '<input class="inp" data-pm="' + key + fld + '" value="' + esc(k[fld] || '') + '" ' + (attr || '') + '></label>';
    const angka = (fld, lbl) => '<label class="lbl">' + lbl + '<input class="inp" data-pm="' + key + fld + '" value="' + esc(k[fld] || '') + '" inputmode="decimal" placeholder="0" maxlength="12" style="height:40px;font-weight:700;font-size:15px"></label>';
    const chips = (fld, opsi) => { const on = String(k[fld] || '').split(',').map((x) => x.trim()); return '<div class="hm">' + opsi.map((o) => '<button type="button" class="' + (on.indexOf(o) >= 0 ? 'on' : '') + '" aria-pressed="' + (on.indexOf(o) >= 0) + '" data-act="pmPilih" data-arg="' + esc(n + '|' + fld + '|' + o) + '">' + esc(o) + '</button>').join('') + '</div>'; };
    const yt = (fld, lbl) => '<div class="yt"><span>' + lbl + '</span><div class="seg" role="radiogroup" aria-label="' + esc(lbl) + '">' + ['Ya', 'Tidak'].map((v) => '<button type="button" role="radio" aria-checked="' + (k[fld] === v) + '" class="' + (k[fld] === v ? 'on' : '') + '" data-act="pmYT" data-arg="' + esc(n + '|' + fld + '|' + v) + '">' + v + '</button>').join('') + '</div></div>';
    const kab = pmKab();
    let h = '<div class="g card col" style="gap:12px"><div class="row" style="gap:8px"><span style="color:' + fColor(f.name) + ';display:flex">' + ic('user', 18) + '</span><span class="grow t14 b">Petani ' + n + '</span>'
      + (jml > 1 && !ss.length ? '<button class="link t12" style="color:var(--pink)" data-act="pmHapus" data-arg="' + n + '">Hapus</button>' : '') + (jml > 1 ? '<button class="link t12" data-act="pmBuka" data-arg="">Tutup</button>' : '') + '</div>';
    h += '<div class="t13 b">Data petani</div><div class="numgrid"><label class="lbl">Kabupaten/Kota<input class="inp" value="' + esc(kab) + '" readonly style="background:var(--chip);color:var(--muted)"></label>'
      + inp('kec', 'Kecamatan', 'maxlength="60" autocapitalize="words" placeholder="Kecamatan"') + '</div>'
      + '<label class="lbl">Desa<select class="inp" data-pm="' + key + 'desa"><option value="" disabled' + (k.desa ? '' : ' selected') + '>Pilih desa</option>' + wil.map((w) => '<option ' + (w === k.desa ? 'selected' : '') + '>' + esc(w) + '</option>').join('') + '</select></label>'
      + inp('poktan', 'Nama kelompok tani', 'list="poktanList" maxlength="100" autocapitalize="words" placeholder="Nama kelompok tani"')
      + inp('petani', 'Nama petani', 'maxlength="100" autocapitalize="words" placeholder="mis. Pak Darmin"');
    if (!wil.length) h += '<div class="t11 muted">Pilihan desa muncul kalau wilayah binaan udah diisi di Edit profil.</div>';
    h += '<div class="t13 b">Luas & hasil</div><div class="t11 muted" style="margin-top:-8px">Desimal pake koma, contoh 0,5</div><div class="numgrid">' + PM_ANGKA.map((x) => angka(x[0], x[1])).join('') + '</div>';
    h += '<div class="t13 b">Hama dominan</div><div class="t11 muted" style="margin-top:-8px">Boleh pilih lebih dari 1</div>' + chips('hama', pmOpsi('hama'));
    h += '<div class="t13 b">Penyakit dominan</div>' + chips('peny', pmOpsi('peny'));
    h += '<div class="t13 b">Ubinan BPS (ton/ha)</div><div class="numgrid" style="grid-template-columns:repeat(3,minmax(0,1fr))">' + PM_UB.map((x) => angka(x[0], x[1])).join('') + '</div>';
    h += '<div class="t13 b">Penerapan PM-AAS</div><div class="col" style="gap:2px">' + PM_YT.map((x) => yt(x[0], x[1])).join('') + '</div>';
    h += inp('cat', 'Catatan lapang (opsional)', 'maxlength="300"');
    h += barSimpan(stSpec('p', date, String(n)));
    h += '<button class="pri" data-act="pmGform" data-arg="' + n + '" style="display:flex;align-items:center;justify-content:center;gap:8px">' + ic('link', 18) + 'Buka G-form (udah keisi)</button>';
    h += '<div class="t11 muted" style="margin-top:-4px">Kolom tanggal & upload poligon diisi langsung di G-form kalau perlu.</div>';
    h += '<button class="up" style="min-height:64px" data-act="pickPm" data-arg="' + n + '">' + ic('addimg', 22) + '<span class="t13 b">Upload screenshot G-form petani ' + n + '</span></button>' + (ss.length ? tiles(ss, f) : '');
    return h + '</div>';
  }
  function pmKab() { const g = ((S.cfg && S.cfg.gform) || []).find((x) => x.key === 'kab'); return (g && g.isi) || 'Indramayu'; }
  function pmOpsi(key) {
    const g = ((S.cfg && S.cfg.gform) || []).find((x) => x.key === key);
    return g && g.pilihan && g.pilihan.length ? g.pilihan : PM_OPSI[key];
  }
  /** Link G-form PM-AAS yang udah keisi data petani ke-n (pakai kode "entry ID" dari tab Gform PMAAS). */
  function pmGformUrl(f, k) {
    let base = String(f.link || '').split('#')[0].split('?')[0].replace(/\/(edit|formResponse|prefill)$/, '/viewform');
    const G = ((S.cfg && S.cfg.gform) || []).filter((g) => g.entry);
    if (!G.length || !/docs\.google\.com\/forms\//.test(base)) return { url: f.link, isi: 0 };
    const q = ['usp=pp_url'];
    G.forEach(function (g) {
      let v = g.key === 'kab' ? (g.isi || pmKab()) : g.isi || k[g.key] || '';
      if (g.key === 'kec' && !v) v = (S.me && (S.me.kec || S.me.bpp)) || '';
      v = String(v).trim();
      if (!v) return;
      // Kolom angka G-form cuma nerima titik desimal: 0,5 -> 0.5 (yang kesimpan di PPL tetap apa adanya)
      if (PM_ANGKA.concat(PM_UB).some((x) => x[0] === g.key)) v = v.indexOf(',') >= 0 ? v.replace(/\./g, '').replace(',', '.') : v;
      if (g.key === 'hama' || g.key === 'peny') v.split(',').map((x) => x.trim()).filter(String).forEach((x) => q.push('entry.' + g.entry + '=' + encodeURIComponent(x)));
      else q.push('entry.' + g.entry + '=' + encodeURIComponent(v));
    });
    return { url: base + '?' + q.join('&'), isi: q.length - 1 };
  }

  function editPm(date, no, field, val) {
    const key = date + '|' + no;
    const cur = pmaasTgl(date)[no] || {};
    const dasar = {}; PM_KEYS.forEach((x) => { dasar[x] = cur[x] || ''; });
    if (!dasar.kec) dasar.kec = (S.me && (S.me.kec || S.me.bpp)) || '';
    S.pmEdit[key] = Object.assign(dasar, S.pmEdit[key] || {});
    S.pmEdit[key][field] = val;
  }
  function commitPm(date, no, diam) {
    const key = date + '|' + no;
    const v = S.pmEdit[key];
    if (!v) return;
    delete S.pmEdit[key];
    if (v.poktan && v.poktan.trim()) { const L = load('poktan', []); if (L.indexOf(v.poktan.trim()) < 0) { L.push(v.poktan.trim()); save('poktan', L.slice(-200)); } }
    S.ops = S.ops.filter((o) => !(o.action === 'pmaas' && o.date === date && Number(o.no) === Number(no)));
    const op = { action: 'pmaas', date: date, no: Number(no) };
    PM_KEYS.forEach((x) => { op[x] = String(v[x] == null ? '' : v[x]).trim(); });
    S.ops.push(op);
    if (S.pmTambah[date]) S.pmTambah[date] = Math.max(0, S.pmTambah[date] - 1);
    persist(); flush(); if (!diam) render();
  }
  /* ================= LTT per musim tanam =================
     Isian: desa + jenis LTT + metode + olah/tanam/panen (ha). Tersimpan per MT (dipilih penyuluh). */
  const LTT_F = [['olah', 'Olah lahan'], ['tanam', 'Tambah tanam'], ['panen', 'Panen']];
  const lttCfg = () => (S.cfg && S.cfg.ltt) || null;
  const isLttSub = (f, sub) => { const c = lttCfg(); return !!(c && c.form && f && f.name === c.form && sub === c.sub); };
  const mtNow = () => (S.me && S.me.mt) || (lttCfg() && lttCfg().mtAwal) || 'MT I 2026/2027';
  const angkaN = (v) => { const n = Number(String(v == null ? '' : v).trim().replace(',', '.')); return isFinite(n) && n > 0 ? n : 0; };
  const angkaSah = (v) => { const s = String(v == null ? '' : v).trim().replace(',', '.'); return s === '' || (isFinite(Number(s)) && Number(s) >= 0); };
  const nol3 = () => ({ olah: 0, tanam: 0, panen: 0 });
  function tambah3(t, r) { t.olah += angkaN(r.olah); t.tanam += angkaN(r.tanam); t.panen += angkaN(r.panen); return t; }
  const f3 = (t) => fmtAngka(t.olah) + ' · ' + fmtAngka(t.tanam) + ' · ' + fmtAngka(t.panen);
  const teks3 = (t) => 'Olah ' + fmtAngka(t.olah) + ' · Tanam ' + fmtAngka(t.tanam) + ' · Panen ' + fmtAngka(t.panen);
  const tot3 = (t) => '<div class="row" style="gap:8px">' + [['Olah lahan', t.olah], ['Tanam', t.tanam], ['Panen', t.panen]].map((x) => '<div class="stat" style="flex:1"><span class="t11 muted b">' + x[0] + '</span><b>' + fmtAngka(x[1]) + '</b><span class="t11 muted">ha</span></div>').join('') + '</div>';
  function jenisSaya() {
    const c = lttCfg(), bpp = String((S.me && S.me.bpp) || '').toLowerCase();
    const L = ((c && c.jenis) || []).filter((j) => !j.bpp || !j.bpp.length || j.bpp.some((b) => String(b).toLowerCase() === bpp)).map((j) => j.nama);
    return L.length ? L : ['LTT Reguler'];
  }
  const metodeL = () => (lttCfg() && lttCfg().metode) || ['Regular', 'PM AAS'];
  function lttDariOp(o) { return { id: o.id, date: o.date, mt: o.mt, desa: o.desa, jenis: o.jenis, metode: o.metode, olah: angkaN(o.olah), tanam: angkaN(o.tanam), panen: angkaN(o.panen), sumber: o.sumber || 'harian' }; }
  /** Data dari server + isian yang belum kekirim (masih di antrean). */
  function terimaLtt(srv) {
    if (!srv || srv.mt !== mtNow()) return;
    let rows = (srv.rows || []).slice();
    S.ops.forEach(function (o) {
      if (o.action === 'ltt' && o.mt === srv.mt) { rows = rows.filter((r) => r.id !== o.id); rows.push(lttDariOp(o)); }
      if (o.action === 'hapusLtt') rows = rows.filter((r) => r.id !== o.id);
    });
    S.ltt = { mt: srv.mt, rows: rows, sampai: srv.sampai || '' };
    save('ltt', S.ltt);
  }
  const lttRows = () => (S.ltt && S.ltt.mt === mtNow() ? S.ltt.rows : []);
  const lttSampai = () => (S.ltt && S.ltt.mt === mtNow() ? S.ltt.sampai || '' : '');
  const lttTgl = (date) => lttRows().filter((r) => r.sumber !== 'awal' && r.date === date);
  const lttAntre = (id) => S.ops.some((o) => (o.action === 'ltt' || o.action === 'hapusLtt') && o.id === id);
  function muatLtt() {
    if (!lttCfg() || !lttCfg().form || !S.token) return Promise.resolve();
    const mt = mtNow();
    return api('lttData', { mt: mt }).then(function (r) { if (mtNow() === mt) { terimaLtt(r); render(); } }).catch(function () { /* offline */ });
  }
  function lttNilai(id) {
    if (S.ltEdit[id]) return S.ltEdit[id];
    const r = lttRows().find((x) => x.id === id);
    return r ? { id: r.id, date: r.date, desa: r.desa, jenis: r.jenis, metode: r.metode, olah: fmtAngka(r.olah), tanam: fmtAngka(r.tanam), panen: fmtAngka(r.panen) } : null;
  }
  function cariDobel(v) { return lttRows().find((r) => r.sumber !== 'awal' && r.id !== v.id && r.date === v.date && r.desa === v.desa && r.jenis === v.jenis && r.metode === v.metode); }
  function lttBaru(date) {
    const wil = (S.me && S.me.wil) || [];
    const hari = lttTgl(date), last = hari[hari.length - 1];
    const v = { id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: date, desa: last ? last.desa : wil[0] || '', jenis: last ? last.jenis : jenisSaya()[0], metode: metodeL()[0], olah: '0', tanam: '0', panen: '0', baru: true };
    if (cariDobel(v)) v.metode = metodeL().find((m) => !cariDobel(Object.assign({}, v, { metode: m }))) || v.metode;
    S.ltEdit[v.id] = v;
    S.ltBuka = v.id;
  }
  function editLt(mode, id, field, val) {
    if (mode === 'a') { const r = S.ltA && S.ltA.rows.find((x) => x.id === id); if (r) { r[field] = val; S.ltA.dirty = true; } return; }
    const cur = S.ltEdit[id] || Object.assign({}, lttNilai(id));
    if (!cur.id) return;
    cur[field] = val;
    S.ltEdit[id] = cur;
  }
  /** Simpan satu isian (masuk antrean, langsung kehitung di total). false kalau belum bisa (dobel / angka salah). */
  function commitLtt(id, diam) {
    const v = S.ltEdit[id];
    if (!v) return true;
    if (!v.desa) { if (!diam) toast('Pilih desa dulu'); return false; }
    const salah = LTT_F.find((x) => !angkaSah(v[x[0]]));
    if (salah) { toast('Angka ' + salah[1] + ' nggak valid'); return false; }
    const sp = lttSampai();
    if (sp && v.date <= sp) { toast('Tanggal ini udah masuk Data sebelum PPL'); return false; }
    const d = cariDobel(v);
    if (d) { S.ltDobel = { id: id, ke: d.id }; S.dialog = 'lttDobel'; render(); return false; }
    delete S.ltEdit[id];
    const op = { action: 'ltt', id: id, mt: mtNow(), date: v.date, desa: v.desa, jenis: v.jenis, metode: v.metode, sumber: v.date < addDays(today(), -7) ? 'lampau' : 'harian' };
    LTT_F.forEach((x) => { op[x[0]] = String(v[x[0]] == null ? '' : v[x[0]]).trim(); });
    S.ops = S.ops.filter((o) => !(o.action === 'ltt' && o.id === id));
    S.ops.push(op);
    if (!S.ltt || S.ltt.mt !== mtNow()) S.ltt = { mt: mtNow(), rows: [], sampai: '' };
    S.ltt.rows = S.ltt.rows.filter((r) => r.id !== id).concat([lttDariOp(op)]);
    save('ltt', S.ltt); persist(); flush();
    if (!diam) render();
    return true;
  }
  function lttHapus(id) {
    const ada = lttRows().some((r) => r.id === id);
    delete S.ltEdit[id];
    S.ops = S.ops.filter((o) => !(o.action === 'ltt' && o.id === id));
    if (ada) S.ops.push({ action: 'hapusLtt', id: id });
    if (S.ltt) { S.ltt.rows = S.ltt.rows.filter((r) => r.id !== id); save('ltt', S.ltt); }
    if (S.ltBuka === id) S.ltBuka = null;
    persist(); flush(); render();
    if (ada) toast('Isian dihapus');
  }
  /** Form isian (desa, jenis, metode, 3 angka). mode h = harian/lampau, a = data sebelum PPL. */
  function lttEditor(mode, v, judul, angkaJudul, dupe) {
    const key = mode + '|' + v.id + '|';
    const wil = (S.me && S.me.wil) || [];
    const J = jenisSaya();
    const desaL = v.desa && wil.indexOf(v.desa) < 0 ? [v.desa].concat(wil) : wil;
    const jenisL = v.jenis && J.indexOf(v.jenis) < 0 ? [v.jenis].concat(J) : J;
    let h = '<div class="g card col" style="gap:12px"><div class="row" style="gap:8px"><span class="grow t14 b">' + esc(judul) + '</span>'
      + '<button class="link t12" style="color:var(--pink)" data-act="ltHapus" data-arg="' + esc(mode + '|' + v.id) + '">Hapus</button>'
      + '<button class="link t12 muted" style="margin-left:10px" data-act="ltTutup" data-arg="' + esc(mode + '|' + v.id) + '">Tutup</button></div>';
    if (!wil.length) h += '<div class="t12" style="color:var(--warn)">Isi wilayah binaan dulu di Profil > Edit profil.</div>';
    h += '<label class="lbl">Desa<select class="inp" data-lt="' + esc(key) + 'desa">' + (v.desa ? '' : '<option value="" selected disabled>Pilih desa</option>') + desaL.map((w) => '<option' + (w === v.desa ? ' selected' : '') + '>' + esc(w) + '</option>').join('') + '</select></label>';
    if (jenisL.length > 1) h += '<label class="lbl">Jenis LTT<select class="inp" data-lt="' + esc(key) + 'jenis">' + jenisL.map((j) => '<option' + (j === v.jenis ? ' selected' : '') + '>' + esc(j) + '</option>').join('') + '</select></label>';
    h += '<div class="lbl">Metode penanaman<div class="seg" style="width:100%" role="group" aria-label="Metode penanaman">' + metodeL().map((m) => '<button type="button" style="flex:1" class="' + (m === v.metode ? 'on' : '') + '" aria-pressed="' + (m === v.metode) + '" data-act="ltMetode" data-arg="' + esc(mode + '|' + v.id + '|' + m) + '">' + esc(m) + '</button>').join('') + '</div></div>';
    if (dupe) h += '<div class="t12" style="color:var(--warn)">' + esc(dupe) + '</div>';
    h += '<div class="t13 b">' + esc(angkaJudul) + '</div><div class="numgrid" style="grid-template-columns:repeat(3,minmax(0,1fr))">' + LTT_F.map((x) => '<label class="lbl">' + x[1] + '<input class="inp" inputmode="decimal" placeholder="0" maxlength="10" data-lt="' + esc(key + x[0]) + '" value="' + esc(v[x[0]] === '' || v[x[0]] == null ? '0' : v[x[0]]) + '" aria-label="' + esc(x[1] + ' dalam hektar') + '" style="height:40px;font-weight:700;font-size:15px"></label>').join('') + '</div>';
    if (mode === 'h') h += barSimpan(stSpec('l', v.date, v.id));
    return h + '</div>';
  }
  function lttKartu(r, n, act) {
    const pm = r.metode !== metodeL()[0];
    return '<div class="g card row" style="gap:12px;border-radius:20px;padding:12px 14px" data-act="' + act + '" data-arg="' + esc(r.id) + '" role="button" tabindex="0"><div class="icbox" style="background:var(--t0);color:var(--c0);width:40px;height:40px;font-weight:800">' + n + '</div><div class="grow col" style="gap:3px;min-width:0"><div class="t14 b ell">' + esc(r.jenis || 'LTT') + (act === 'ltABuka' ? ' · ' + esc(r.desa || 'Pilih desa') : '') + '</div><div class="row" style="gap:6px"><span class="chip" style="background:' + (pm ? 'var(--t3);color:var(--c3)' : 'var(--chip);color:var(--accent)') + '">' + esc(r.metode) + '</span>' + (act === 'ltBuka' && lttAntre(r.id) ? '<span class="t11 muted">' + (S.online ? 'Menyimpan…' : 'Di HP, dikirim pas ada sinyal') + '</span>' : '') + '</div><div class="t12 muted">Olah ' + fmtAngka(angkaN(r.olah)) + ' · Tanam ' + fmtAngka(angkaN(r.tanam)) + ' · Panen ' + fmtAngka(angkaN(r.panen)) + ' ha</div></div>' + ic('chev', 18) + '</div>';
  }
  /** Daftar isian satu tanggal, dikelompokkan per desa. */
  function lttDaftar(date) {
    const sp = lttSampai();
    if (sp && date <= sp) return '<div class="g card col" style="gap:4px;background:var(--warn-t)"><div class="t14 b">Udah masuk Data sebelum PPL</div><div class="t12 muted">Angka sampai ' + esc(shortDate(sp)) + ' diisi sebagai total di Data sebelum PPL, jadi tanggal ini nggak bisa diisi lagi biar nggak dobel.</div></div>';
    const L = lttTgl(date);
    const baru = Object.keys(S.ltEdit).map((k) => S.ltEdit[k]).filter((e) => e.baru && e.date === date);
    const wil = (S.me && S.me.wil) || [];
    const desas = [];
    L.concat(baru).forEach((r) => { if (desas.indexOf(r.desa) < 0) desas.push(r.desa); });
    desas.sort((a, b) => { const ia = wil.indexOf(a), ib = wil.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
    const t = L.reduce(tambah3, nol3());
    let h = '<div class="row" style="justify-content:space-between;align-items:center;margin-top:4px"><span class="t14 b">Isian ' + esc(date === today() ? 'hari ini' : shortDate(date)) + '</span><span class="t12 muted">' + (L.length ? L.length + ' isian · ' + desas.length + ' desa' : '') + '</span></div>';
    if (L.length) h += '<div class="g card col" style="gap:4px;padding:12px 14px;background:var(--chip)"><div class="t12 b muted">Total ' + esc(date === today() ? 'hari ini' : shortDate(date)) + '</div><div class="t14 b">Olah ' + fmtAngka(t.olah) + ' · Tanam ' + fmtAngka(t.tanam) + ' · Panen ' + fmtAngka(t.panen) + ' ha</div></div>';
    let n = 0;
    desas.forEach(function (d) {
      h += '<div class="t12 b muted" style="margin:2px 0 -4px">' + esc(d || 'Belum pilih desa') + '</div>';
      L.concat(baru).filter((r) => r.desa === d).forEach(function (r) {
        n++;
        if (S.ltBuka === r.id) {
          const v = lttNilai(r.id) || r;
          h += lttEditor('h', v, 'Isian ' + n, 'Realisasi ' + (date === today() ? 'hari ini' : shortDate(date)) + ' (ha)');
        } else h += lttKartu(r.baru ? lttNilai(r.id) : r, n, 'ltBuka');
      });
    });
    if (!L.length && !baru.length) h += '<div class="t12 muted">Belum ada isian. Satu isian = satu desa + jenis + metode. Desa yang sama boleh lebih dari satu isian kalau metode/jenisnya beda.</div>';
    h += '<button class="sec" data-act="ltTambah" data-arg="' + date + '" style="display:flex;align-items:center;justify-content:center;gap:8px">' + ic('plus', 18) + 'Tambah isian LTT</button>';
    return h;
  }
  function lttTotalCard() {
    const R = lttRows(), t = R.reduce(tambah3, nol3()), perM = {};
    R.forEach((r) => { perM[r.metode] = (perM[r.metode] || 0) + angkaN(r.tanam); });
    const sp = lttSampai();
    const muat = !S.ltt || S.ltt.mt !== mtNow();
    return '<div class="g card col" style="gap:10px;border-radius:22px" data-act="ltRinci" role="button" tabindex="0"><div class="row"><span class="grow t14 b">Total ' + esc(mtNow()) + '</span><span class="t12 b" style="color:var(--accent)">Rincian ›</span></div>' + tot3(t)
      + '<div class="t12 sb muted">Tanam: ' + metodeL().map((m) => esc(m) + ' ' + fmtAngka(perM[m] || 0)).join(' · ') + '</div><div class="t11 muted">' + (muat ? 'Memuat data MT…' : 'Semua jenis & desa' + (sp ? ' · termasuk data sebelum PPL (s/d ' + esc(shortDate(sp)) + ')' : '')) + '</div></div>';
  }
  function mtPill() { return '<button class="mtpill" data-act="ltMt" aria-label="Musim tanam ' + esc(mtNow()) + ', ganti">' + ic('cal', 16) + '<b>' + esc(mtNow()) + '</b><span>Ganti</span></button>'; }
  function subRow(act, icn, t, d) { return '<button class="folder g" data-act="' + act + '"><div class="icbox" style="background:var(--t0);color:var(--c0)">' + ic(icn, 22) + '</div><div class="grow col" style="gap:2px"><div class="row" style="gap:6px"><div class="t15 b">' + esc(t) + '</div><span class="chip" style="background:var(--chip);color:var(--muted)">Tanpa eviden</span></div><div class="t12 muted">' + esc(d) + '</div></div>' + ic('chev', 18) + '</button>'; }
  function vLtt(f, sub, date) {
    const list = items(date, f.name, sub);
    const kb = list.reduce((a, x) => a + (x.kb || 0), 0);
    let h = folderHead(sub, dayLabel(date) + ' · ' + f.name + ' / ' + sub, fColor(f.name), fTint(f.name), 'folder');
    h += mtPill() + lttTotalCard() + lttDaftar(date);
    h += '<div class="sub" style="margin-top:6px">Screenshot e-Pusluh · cukup 1, boleh lebih</div>';
    h += '<button class="up" data-act="pick" data-arg="multi" style="min-height:64px">' + ic('addimg', 22) + '<span class="t13 b">Upload screenshot</span><span class="t12 muted">' + list.length + ' screenshot · ' + kb + ' KB</span></button>' + tiles(list, f);
    const sp = lttSampai(), awal = lttRows().filter((r) => r.sumber === 'awal').reduce(tambah3, nol3());
    h += '<div class="sub" style="margin-top:6px">Data ' + esc(mtNow()) + ' yang lampau</div>'
      + subRow('ltLampau', 'clock', 'Isi tanggal lampau', 'Pilih tanggal di kalender, isi kayak harian')
      + subRow('ltAwal', 'sheet', 'Data sebelum PPL', sp ? 'Total s/d ' + shortDate(sp) + ' · Tanam ' + fmtAngka(awal.tanam) + ' ha' : 'Total dari awal MT sampai sebelum pakai PPL');
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  /* ---------- Rincian total MT ---------- */
  function vLttRinci() {
    const R = lttRows(), t = R.reduce(tambah3, nol3());
    const tab = S.ltRTab || 'jenis';
    let h = folderHead('Rincian LTT', mtNow() + ' · sampai hari ini', 'var(--c0)', 'var(--t0)', 'sheet');
    h += '<div class="g card col" style="gap:10px;border-radius:22px;border:2px solid var(--accent)"><div class="row"><span class="grow t14 b">TOTAL SEMUA</span><span class="t11 muted">' + esc(mtNow()) + '</span></div>' + tot3(t) + '</div>';
    h += '<div class="tabs" role="group" aria-label="Kelompokkan">' + [['jenis', 'Per jenis'], ['metode', 'Per metode'], ['desa', 'Per desa']].map((x) => '<button style="flex:1" data-act="ltRTab" data-arg="' + x[0] + '" class="' + (tab === x[0] ? 'on' : '') + '" aria-pressed="' + (tab === x[0]) + '">' + x[1] + '</button>').join('') + '</div>';
    h += '<div class="t11 muted" style="text-align:right;margin:-4px 0">Olah · Tanam · Panen (ha)</div>';
    const kunci = { jenis: (r) => r.jenis, metode: (r) => r.metode, desa: (r) => r.desa }[tab];
    const anak = { jenis: (r) => r.metode, metode: (r) => r.jenis, desa: (r) => r.jenis + ' · ' + r.metode }[tab];
    const G = {}, urut = [];
    R.forEach(function (r) {
      const k = kunci(r) || '-';
      if (!G[k]) { G[k] = { t: nol3(), kids: {}, ku: [] }; urut.push(k); }
      tambah3(G[k].t, r);
      const a = anak(r);
      if (!G[k].kids[a]) { G[k].kids[a] = nol3(); G[k].ku.push(a); }
      tambah3(G[k].kids[a], r);
    });
    if (tab === 'desa') { const wil = (S.me && S.me.wil) || []; urut.sort((a, b) => { const ia = wil.indexOf(a), ib = wil.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); }); }
    else if (tab === 'jenis') { const J = jenisSaya(); urut.sort((a, b) => { const ia = J.indexOf(a), ib = J.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); }); }
    if (!urut.length) h += '<div class="t12 muted">Belum ada isian di ' + esc(mtNow()) + '.</div>';
    urut.forEach(function (k) {
      const g = G[k], id = tab + ':' + k, buka = !!S.ltRBuka[id];
      h += '<div class="g card col" style="gap:8px;padding:12px 14px" data-act="ltRBuka" data-arg="' + esc(id) + '" role="button" tabindex="0" aria-expanded="' + buka + '"><div class="row" style="gap:8px"><span class="grow t14 b">' + esc(k) + '</span><span class="t13 b">' + f3(g.t) + '</span><span style="color:var(--muted);display:flex">' + ic(buka ? 'up' : 'down', 16) + '</span></div>'
        + (buka ? g.ku.map((a) => '<div class="row" style="padding-left:10px"><span class="grow t13 muted">' + esc(a) + '</span><span class="t13">' + f3(g.kids[a]) + '</span></div>').join('') : '') + '</div>';
    });
    const aw = R.filter((r) => r.sumber === 'awal'), isi = R.filter((r) => r.sumber !== 'awal');
    const tgl = isi.map((r) => r.date).sort();
    h += '<div class="g card col" style="gap:4px;padding:12px 14px"><div class="t12 b muted">Asal angka</div>'
      + '<div class="t12 muted">Data sebelum PPL' + (lttSampai() ? ' (s/d ' + esc(shortDate(lttSampai())) + ')' : '') + ': ' + (aw.length ? teks3(aw.reduce(tambah3, nol3())) : 'belum diisi') + '</div>'
      + '<div class="t12 muted">Isian PPL' + (tgl.length ? ' (' + esc(shortDate(tgl[0])) + ' – ' + esc(shortDate(tgl[tgl.length - 1])) + ')' : '') + ': ' + (isi.length ? teks3(isi.reduce(tambah3, nol3())) : 'belum ada') + '</div></div>';
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  /* ---------- Isi tanggal lampau (kalender) ---------- */
  function vLttLampau() {
    const t = today();
    if (!S.ltCal) S.ltCal = (S.ltTgl || t).slice(0, 7);
    const p = S.ltCal.split('-').map(Number);
    const first = new Date(p[0], p[1] - 1, 1), nHari = new Date(p[0], p[1], 0).getDate();
    const sp = lttSampai();
    const ada = {};
    lttRows().forEach((r) => { if (r.sumber !== 'awal') ada[r.date] = 1; });
    let h = folderHead('Isi tanggal lampau', mtNow() + ' · LTT · tanpa eviden', 'var(--c0)', 'var(--t0)', 'clock');
    h += '<div class="g card col" style="gap:10px"><div class="row" style="gap:8px"><button class="back g" data-act="ltCal" data-arg="-1" aria-label="Bulan sebelumnya" style="width:36px;height:36px">' + ic('back', 18) + '</button><span class="grow t14 b" style="text-align:center">' + BLN[p[1] - 1] + ' ' + p[0] + '</span><button class="back g" data-act="ltCal" data-arg="1" aria-label="Bulan berikutnya" style="width:36px;height:36px;transform:scaleX(-1)"' + (S.ltCal >= t.slice(0, 7) ? ' disabled' : '') + '>' + ic('back', 18) + '</button></div><div class="cal">' + ['S', 'S', 'R', 'K', 'J', 'S', 'M'].map((x) => '<span class="dh" aria-hidden="true">' + x + '</span>').join('');
    for (let i = 0; i < (first.getDay() + 6) % 7; i++) h += '<span></span>';
    for (let d = 1; d <= nHari; d++) {
      const ds = S.ltCal + '-' + pad(d);
      const off = ds > t, kc = sp && ds <= sp;
      h += '<button class="dc' + (kc ? ' kc' : ada[ds] ? ' isi' : '') + (ds === S.ltTgl ? ' pil' : '') + (off ? ' off' : '') + '"' + (off ? ' disabled' : '') + ' data-act="ltTgl" data-arg="' + ds + '" aria-label="' + esc(longDate(ds) + (ada[ds] ? ', udah diisi' : '') + (kc ? ', masuk data sebelum PPL' : '')) + '">' + d + '</button>';
    }
    h += '</div><div class="row" style="gap:12px;flex-wrap:wrap"><span class="lg"><i class="isi"></i>Udah diisi</span>' + (sp ? '<span class="lg"><i class="kc"></i>Masuk data sebelum PPL</span>' : '') + '</div></div>';
    if (S.ltTgl) h += '<div class="t14 b">' + esc(longDate(S.ltTgl)) + '</div>' + lttDaftar(S.ltTgl);
    else h += '<div class="t12 muted">Pilih tanggal di kalender buat ngisi angka LTT hari itu. Nggak perlu screenshot.</div>';
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  /* ---------- Data sebelum PPL ---------- */
  function siapLtA() {
    if (S.ltA && S.ltA.mt === mtNow()) return;
    const aw = lttRows().filter((r) => r.sumber === 'awal');
    const isi = lttRows().filter((r) => r.sumber !== 'awal').map((r) => r.date).sort();
    S.ltA = { mt: mtNow(), sampai: lttSampai() || (isi.length ? addDays(isi[0], -1) : addDays(today(), -1)), rows: aw.map((r) => ({ id: r.id, desa: r.desa, jenis: r.jenis, metode: r.metode, olah: fmtAngka(r.olah), tanam: fmtAngka(r.tanam), panen: fmtAngka(r.panen) })), buka: null, dirty: false, busy: false };
    if (!S.ltA.rows.length) ltATambah();
  }
  function ltATambah() {
    const wil = (S.me && S.me.wil) || [];
    const last = S.ltA.rows[S.ltA.rows.length - 1];
    const v = { id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), desa: last ? last.desa : wil[0] || '', jenis: last ? last.jenis : jenisSaya()[0], metode: metodeL()[0], olah: '0', tanam: '0', panen: '0' };
    const sama = (m) => S.ltA.rows.some((r) => r.desa === v.desa && r.jenis === v.jenis && r.metode === m);
    if (sama(v.metode)) v.metode = metodeL().find((m) => !sama(m)) || v.metode;
    S.ltA.rows.push(v); S.ltA.buka = v.id; S.ltA.dirty = true;
  }
  const ltADobel = (r) => S.ltA.rows.find((x) => x !== r && x.desa === r.desa && x.jenis === r.jenis && x.metode === r.metode);
  function vLttAwal() {
    siapLtA();
    const A = S.ltA, sp = lttSampai();
    const isi = lttRows().filter((r) => r.sumber !== 'awal').map((r) => r.date).sort();
    let h = folderHead('Data sebelum PPL', mtNow() + ' · LTT · tanpa eviden', 'var(--c0)', 'var(--t0)', 'sheet');
    h += '<div class="t13 muted">Total angka LTT dari awal ' + esc(mtNow().replace(/ \d.*$/, '')) + ' sampai sebelum pakai PPL. Cukup isi sekali, nggak perlu eviden.</div>';
    h += '<div class="g card col" style="gap:8px"><label class="lbl">Sampai tanggal<input class="inp" type="date" data-ltsampai="1" max="' + today() + '" value="' + esc(A.sampai) + '"></label><div class="t11 muted">Isi per tanggal cuma bisa buat tanggal setelah ini.' + (isi.length ? ' Isian per tanggal pertama: ' + esc(shortDate(isi[0])) + '.' : '') + '</div></div>';
    A.rows.forEach(function (r, i) {
      const d = ltADobel(r);
      if (A.buka === r.id) h += lttEditor('a', r, 'Isian ' + (i + 1), 'Total s/d tanggal di atas (ha)', d ? 'Kombinasi desa, jenis & metode ini udah ada di isian lain. Ganti salah satunya ya.' : '');
      else h += lttKartu(r, i + 1, 'ltABuka');
    });
    h += '<button class="sec" data-act="ltATambah" style="display:flex;align-items:center;justify-content:center;gap:8px">' + ic('plus', 18) + 'Tambah isian</button>';
    const t = A.rows.reduce(tambah3, nol3());
    h += '<div class="g card col" style="gap:8px"><div class="row"><span class="grow t14 b">Total data sebelum PPL</span><span class="t11 muted">' + A.rows.length + ' isian</span></div>' + tot3(t)
      + '<div class="row simpanbar"><span class="grow" data-st="L~~~">' + stHtml('L~~~') + '</span><button type="button" class="btnSimpan" data-act="ltASimpan"' + (A.busy ? ' disabled' : '') + '>' + (A.busy ? 'Menyimpan…' : 'Simpan') + '</button></div>'
      + (sp ? '<div class="t11 muted">Tersimpan di server: s/d ' + esc(shortDate(sp)) + '. Kosongin semua isian terus Simpan = hapus data sebelum PPL.</div>' : '') + '</div>';
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function ltASimpan(ganti) {
    const A = S.ltA;
    if (!A || A.busy) return;
    const a = document.activeElement; if (a && a.blur) a.blur();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(A.sampai || '')) return toast('Isi "Sampai tanggal" dulu');
    if (A.sampai > today()) return toast('"Sampai tanggal" nggak boleh lewat hari ini');
    for (let i = 0; i < A.rows.length; i++) {
      const r = A.rows[i];
      if (!r.desa) { A.buka = r.id; render(); return toast('Isian ' + (i + 1) + ': pilih desa dulu'); }
      const s = LTT_F.find((x) => !angkaSah(r[x[0]]));
      if (s) { A.buka = r.id; render(); return toast('Isian ' + (i + 1) + ': angka ' + s[1] + ' nggak valid'); }
      if (ltADobel(r)) { A.buka = r.id; render(); return toast('Isian ' + (i + 1) + ' sama kayak isian lain'); }
    }
    A.busy = true; render();
    flush().then(function () {
      return api('lttAwal', { mt: A.mt, sampai: A.sampai, ganti: !!ganti, rows: A.rows.map((r) => ({ id: r.id, desa: r.desa, jenis: r.jenis, metode: r.metode, olah: String(r.olah || '').trim(), tanam: String(r.tanam || '').trim(), panen: String(r.panen || '').trim() })) });
    }).then(function (r) {
      A.busy = false;
      if (r.konflik) { S.ltKonflik = r.konflik; S.dialog = 'lttNabrak'; render(); return; }
      A.dirty = false; S.dialog = null;
      toast('Data sebelum PPL tersimpan ✓');
      return muatLtt().then(function () { S.ltA = null; render(); });
    }, function (e) {
      A.busy = false; render();
      toast(e.net ? 'Butuh sinyal buat nyimpen data sebelum PPL' : e.message);
    });
  }
  /* ---------- Pilih musim tanam ---------- */
  function tahunMt() {
    const y = new Date().getFullYear(), L = [];
    for (let k = y - 1; k <= y + 2; k++) { L.push(String(k)); if (k < y + 2) L.push(k + '/' + (k + 1)); }
    const cur = (mtNow().match(/^MT \S+ (.+)$/) || [])[1];
    if (cur && L.indexOf(cur) < 0) L.unshift(cur);
    return L;
  }
  function dlgMt() {
    const P = S.mtPil, baru = P.musim + ' ' + P.tahun, sama = baru === mtNow();
    const ch = (L, on, act) => '<div class="hm" role="radiogroup">' + L.map((x) => '<button role="radio" aria-checked="' + (x === on) + '" class="' + (x === on ? 'on' : '') + '" data-act="' + act + '" data-arg="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>';
    return '<div class="scrim" style="align-items:flex-end;padding:0"><div class="dialog" role="dialog" aria-modal="true" aria-label="Musim tanam" style="border-radius:28px 28px 0 0;width:100%;max-width:none;margin:0;padding:24px 22px 30px;gap:14px"><div class="t18 b">Musim tanam</div><div class="t13 muted">Dipilih sekali pas ganti musim. Isian LTT kesimpan ke musim ini.</div>'
      + '<div class="t13 b">Musim</div>' + ch(['MT I', 'MT II', 'MT III'], P.musim, 'mtMusim') + '<div class="t13 b">Tahun</div>' + ch(tahunMt(), P.tahun, 'mtTahun')
      + (sama ? '' : '<div class="g card row" style="gap:10px;padding:12px 14px;background:var(--warn-t)"><span style="color:var(--warn);display:flex">' + ic('bell', 18) + '</span><div class="t12" style="color:var(--text)">Mulai sekarang isian LTT masuk ke <b>' + esc(baru) + '</b>. Data ' + esc(mtNow()) + ' tetap aman, bisa dilihat lagi dengan pilih musim itu.</div></div>')
      + '<div class="btns"><button class="btn-ghost" data-act="dlgClose">Batal</button><button class="btn-ghost" data-act="mtPakai" style="background:var(--accent);color:var(--ink)"' + (sama ? ' disabled' : '') + '>' + (sama ? 'Udah dipakai' : 'Pakai ' + esc(baru)) + '</button></div></div></div>';
  }
  function dlgLtt() {
    if (S.dialog === 'mt' && S.mtPil) return dlgMt();
    if (S.dialog === 'lttDobel' && S.ltDobel) {
      const r = lttRows().find((x) => x.id === S.ltDobel.ke);
      if (!r) return '';
      return '<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="Isian udah ada" style="gap:12px"><div class="icbox" style="background:var(--warn-t);color:var(--warn)">' + ic('sheet', 22) + '</div><div class="t18 b">Isian ini udah ada</div><div class="t13 muted"><b>' + esc(r.desa + ' · ' + r.jenis + ' · ' + r.metode) + '</b> udah diisi ' + esc(r.date === today() ? 'hari ini' : shortDate(r.date)) + ' (Olah ' + fmtAngka(r.olah) + ' · Tanam ' + fmtAngka(r.tanam) + ' · Panen ' + fmtAngka(r.panen) + '). Biar nggak kehitung dua kali, ubah yang itu aja ya.</div><div class="btns"><button class="btn-ghost" data-act="dlgClose">Batal</button><button class="btn-ghost" data-act="ltBukaDobel" style="background:var(--accent);color:var(--ink)">Buka isian itu</button></div></div></div>';
    }
    if (S.dialog === 'lttNabrak' && S.ltKonflik) {
      const k = S.ltKonflik, mundur = addDays(k.dari, -1);
      const rentang = k.dari === k.sampai ? shortDate(k.dari) : shortDate(k.dari) + ' – ' + shortDate(k.sampai);
      return '<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="Tanggal nabrak" style="gap:12px"><div class="icbox" style="background:var(--warn-t);color:var(--warn)">' + ic('cal', 22) + '</div><div class="t18 b">Tanggalnya nabrak isian per tanggal</div><div class="t13 muted">Kamu udah isi per tanggal <b>' + esc(rentang) + '</b> (' + k.n + ' isian, Tanam ' + fmtAngka(k.tanam) + ' ha). Biar nggak kehitung dobel, pilih salah satu:</div>'
        + '<button class="g card col" data-act="ltMundur" style="gap:2px;text-align:left;border:1.5px solid var(--accent)"><span class="t14 b">Mundurin jadi s/d ' + esc(shortDate(mundur)) + '</span><span class="t12 muted">Data awal cuma buat sebelum ' + esc(shortDate(k.dari)) + '. Isian per tanggal tetap.</span></button>'
        + '<button class="g card col" data-act="ltGanti" style="gap:2px;text-align:left"><span class="t14 b">Ganti pakai data awal</span><span class="t12 muted">Isian per tanggal ' + esc(rentang) + ' dihapus, diganti total data awal.</span></button>'
        + '<button class="btn-ghost" data-act="dlgClose" style="height:46px;border-radius:14px">Batal</button></div></div>';
    }
    return '';
  }
  const ACT_LTT = {
    ltMt: () => { const m = mtNow().match(/^(MT \S+) (.+)$/) || []; S.mtPil = { musim: m[1] || 'MT I', tahun: m[2] || String(new Date().getFullYear()) }; S.dialog = 'mt'; render(); },
    mtMusim: (x) => { S.mtPil.musim = x; render(); },
    mtTahun: (x) => { S.mtPil.tahun = x; render(); },
    mtPakai: () => {
      const baru = S.mtPil.musim + ' ' + S.mtPil.tahun;
      S.dialog = null;
      if (baru === mtNow()) return render();
      S.me.mt = baru; save('me', S.me);
      S.ops = S.ops.filter((o) => o.action !== 'setMt'); S.ops.push({ action: 'setMt', mt: baru });
      S.ltEdit = {}; S.ltBuka = null; S.ltA = null; S.ltTgl = null;
      S.ltt = { mt: baru, rows: [], sampai: '' }; save('ltt', S.ltt);
      persist(); flush(); muatLtt(); render(); toast('Sekarang pakai ' + baru);
    },
    ltRinci: () => { S.ltRBuka = {}; go('lttrinci'); },
    ltRTab: (x) => { S.ltRTab = x; render(); },
    ltRBuka: (k) => { S.ltRBuka[k] = !S.ltRBuka[k]; render(); },
    ltLampau: () => { S.ltTgl = null; S.ltCal = null; go('lttlampau'); },
    ltAwal: () => { if (!(S.ltA && S.ltA.dirty && S.ltA.mt === mtNow())) S.ltA = null; go('lttawal'); },
    ltCal: (n) => { const p = (S.ltCal || today().slice(0, 7)).split('-').map(Number); const d = new Date(p[0], p[1] - 1 + Number(n), 1); const k = d.getFullYear() + '-' + pad(d.getMonth() + 1); if (k <= today().slice(0, 7)) { S.ltCal = k; render(); } },
    ltTgl: (d) => { if (d > today()) return; S.ltTgl = d; S.ltBuka = null; render(); },
    ltTambah: (d) => { const a = document.activeElement; if (a && a.blur) a.blur(); if (S.ltBuka && S.ltEdit[S.ltBuka] && !commitLtt(S.ltBuka, true)) return; lttBaru(d); render(); },
    ltBuka: (id) => { const a = document.activeElement; if (a && a.blur) a.blur(); if (S.ltBuka && S.ltBuka !== id && S.ltEdit[S.ltBuka] && !commitLtt(S.ltBuka, true)) return; S.ltBuka = id; render(); },
    ltTutup: (arg) => {
      const p = arg.split('|');
      const a = document.activeElement; if (a && a.blur) a.blur();
      if (p[0] === 'a') { S.ltA.buka = null; return render(); }
      if (S.ltEdit[p[1]] && !commitLtt(p[1], true)) return;
      S.ltBuka = null; render();
    },
    ltHapus: (arg) => {
      const p = arg.split('|');
      if (p[0] === 'a') { S.ltA.rows = S.ltA.rows.filter((r) => r.id !== p[1]); S.ltA.dirty = true; return render(); }
      lttHapus(p[1]);
    },
    ltMetode: (arg) => {
      const p = arg.split('|');
      editLt(p[0], p[1], 'metode', p[2]);
      if (p[0] === 'h') commitLtt(p[1]); else render();
    },
    ltBukaDobel: () => { const D = S.ltDobel; S.dialog = null; S.ltDobel = null; if (D) { delete S.ltEdit[D.id]; S.ltBuka = D.ke; } render(); },
    ltABuka: (id) => { S.ltA.buka = id; render(); },
    ltATambah: () => { ltATambah(); render(); },
    ltASimpan: () => ltASimpan(false),
    ltMundur: () => { S.dialog = null; S.ltA.sampai = addDays(S.ltKonflik.dari, -1); S.ltA.dirty = true; ltASimpan(false); },
    ltGanti: () => { S.dialog = null; ltASimpan(true); },
  };
  /* ---------- Pantau LTT (total per MT) ---------- */
  function mtPilihan() {
    const L = [];
    tahunMt().forEach((t) => ['MT I', 'MT II', 'MT III'].forEach((m) => L.push(m + ' ' + t)));
    const mt = (S.ptl && S.ptl.mt) || mtNow();
    if (L.indexOf(mt) < 0) L.unshift(mt);
    return L;
  }
  function muatPtl(bpp) {
    if (!lttCfg() || !lttCfg().form) return;
    bpp = bpp || '';
    const mt = (S.ptl && S.ptl.mt) || mtNow();
    const lama = S.ptl && S.ptl.mt === mt && S.ptl.bpp === bpp ? S.ptl.data : null;
    const L = S.ptl = { mt: mt, bpp: bpp, data: lama, busy: true, err: '', kab: S.ptl ? S.ptl.kab : false };
    render();
    api('lttPantau', { mt: mt, bpp: bpp }).then(function (r) { if (S.ptl !== L) return; L.busy = false; L.data = r; render(); },
      function (e) { if (S.ptl !== L) return; L.busy = false; L.err = e.net && !e.server ? 'Butuh internet' : e.message; render(); });
  }
  function ptlCard(bpp) {
    if (!lttCfg() || !lttCfg().form) return '';
    bpp = bpp || '';
    const L = S.ptl && S.ptl.bpp === bpp ? S.ptl : null, D = L && L.data;
    const mt = (S.ptl && S.ptl.mt) || mtNow();
    return '<div class="g card col" style="gap:10px;border-radius:22px" data-act="ptlBuka" data-arg="' + esc(bpp) + '" role="button" tabindex="0"><div class="row"><span class="grow t14 b">LTT · ' + esc(mt) + '</span><span class="t12 b" style="color:var(--accent)">' + (isSuper() && !bpp ? 'Per BPP' : 'Per penyuluh') + ' ›</span></div><div class="t12 muted" style="margin-top:-6px">' + (isSuper() && !bpp ? 'Se-kabupaten' : 'BPP ' + esc(bpp || (S.me && S.me.bpp) || '')) + ' · semua jenis, desa & metode</div>'
      + (D ? tot3(D.total) : '<div class="t12 muted">' + (L && L.err ? esc(L.err) : 'Memuat…') + '</div>') + '</div>';
  }
  function vPantauLtt() {
    const L = S.ptl;
    if (!L) return vPantau();
    const D = L.data;
    const kab = isSuper() && !L.bpp;
    let h = '<div class="row">' + backBtn() + '<div class="grow col" style="gap:0"><h1 class="ell">LTT ' + (kab ? 'se-kabupaten' : 'BPP ' + esc(L.bpp || (S.me && S.me.bpp) || '')) + '</h1><div class="sub">Total per musim tanam · cuma bisa lihat</div></div></div>';
    h += '<label class="lbl">Musim tanam<select class="inp" data-ptmt="1">' + mtPilihan().map((m) => '<option' + (m === L.mt ? ' selected' : '') + '>' + esc(m) + '</option>').join('') + '</select></label>';
    if (D) {
      h += '<div class="g card col" style="gap:10px;border-radius:22px;border:2px solid var(--accent)"><div class="row"><span class="grow t14 b">TOTAL SEMUA</span><span class="t11 muted">' + esc(D.mt) + (L.busy ? ' · memperbarui…' : '') + '</span></div>' + tot3(D.total)
        + '<div class="t12 sb muted">Tanam: ' + metodeL().map((m) => esc(m) + ' ' + fmtAngka((D.metode[m] || {}).tanam || 0)).join(' · ') + '</div></div>';
      if (kab) {
        h += D.bpps.map((b) => '<button class="mrow g" data-act="ptlBpp" data-arg="' + esc(b.bpp) + '"><div class="icbox" style="width:40px;height:40px;background:var(--tint);color:var(--accent)">' + ic('team', 20) + '</div><div class="grow col" style="gap:1px;min-width:0"><div class="t14 b ell">BPP ' + esc(b.bpp) + '</div><div class="t12 ' + (b.tanam || b.olah || b.panen ? '' : 'muted') + '">' + (b.tanam || b.olah || b.panen ? teks3(b) + ' ha' : 'Belum ada isian') + '</div></div>' + ic('chev', 18) + '</button>').join('');
      } else {
        h += D.orang.map((m) => '<div class="mrow g"><div class="grow col" style="gap:1px;min-width:0"><div class="t14 b ell">' + esc(m.nama) + '</div><div class="t12 ' + (m.tanam || m.olah || m.panen ? '' : 'muted') + '">' + (m.tanam || m.olah || m.panen ? teks3(m) + ' ha' : 'Belum ada isian') + '</div></div></div>').join('') || '<div class="msg">Belum ada anggota</div>';
      }
    } else if (L.busy) h += '<div class="msg">Lagi ngambil data LTT…</div>';
    if (L.err) h += '<div class="g card col" style="gap:8px"><div class="err">' + esc(L.err) + '</div><button class="sec" data-act="ptlMuat">Coba lagi</button></div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  Object.assign(ACT_LTT, {
    ptlBuka: (bpp) => { S.ptl = Object.assign(S.ptl || {}, { kab: false }); if (!S.ptl.data || S.ptl.bpp !== (bpp || '')) muatPtl(bpp); go('pantaultt'); },
    ptlBpp: (bpp) => { S.ptl.kab = true; muatPtl(bpp); },
    ptlMuat: () => muatPtl(S.ptl ? S.ptl.bpp : ''),
  });
  function vFlat(f, sub, date) {
    if (sub && isLttSub(f, sub)) return vLtt(f, sub, date);
    if (f.type === 'Foto') return vKunjungan(f, date);
    if (f.type === 'PMAAS') return vPmaas(f, date);
    const list = items(date, f.name, sub == null ? null : sub);
    const kb = list.reduce((a, x) => a + (x.kb || 0), 0);
    const who = (S.me && (S.me.nip || S.me.username)) || 'NIP';
    const nm = dmy(date) + '_' + code(f.name) + (sub ? '_' + code(sub) : '') + '_' + code(who);
    let h = folderHead(sub || f.name, dayLabel(date) + ' · Drive: ' + f.name + (sub ? ' / ' + sub : ''), fColor(f.name), fTint(f.name), sub ? 'folder' : fIcon(f, formIdx(f.name)));
    if (!sub) h += formAtas(f, date);
    h += '<button class="up" data-act="pick" data-arg="multi">' + ic('addimg', 26) + '<span class="t14 b">Upload ' + unitWord(f).toLowerCase() + '</span><span class="t12 muted">Bisa lebih dari 1, otomatis dikompres ke JPG</span></button>';
    const showNums = ((f.nums && f.nums.length) || (f.numsDesa && f.numsDesa.length)) && (f.type === 'Subfolder' ? sub === f.numsSub : true);
    if (showNums) h += numCard(f, date, f.numsPerDesa) + numDesaCard(f, date);
    h += '<div class="row t12 sb muted" style="justify-content:space-between"><span>' + unitWord(f) + '</span><span>' + list.length + ' ' + unitWord(f) + ' · ' + kb + ' KB</span></div><div class="t11 muted">Nama file: ' + esc(nm) + '_01.jpg, _02, dst</div>' + tiles(list, f);
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function vEvSub() {
    const f = forms().find((x) => x.name === S.evForm);
    if (!f) return vEviden();
    return vFlat(f, S.evSub, addDays(today(), -S.dayOff));
  }
  function vEvLcs() {
    const f = forms().find((x) => x.name === S.evForm);
    if (!f) return vEviden();
    const date = addDays(today(), -S.dayOff);
    let h = folderHead(S.evSub, dayLabel(date) + ' · Drive: ' + f.name + ' / ' + dmy(date), fColor(f.name), fTint(f.name));
    h += '<div class="sub">Tap kotak kosong buat pilih screenshot. Tap gambar buat lihat atau ganti.</div><div class="slots">';
    LCS_KIND.forEach(function (k) {
      const it = items(date, f.name, S.evSub, k).slice(-1)[0];
      if (it) {
        const bd = it.status === 'ok' ? '<span class="bd" style="position:absolute;left:6px;right:6px;bottom:6px">Terupload</span>' : '<span class="bd ' + (it.status === 'gagal' ? 'err' : 'pend') + '" style="position:absolute;left:6px;right:6px;bottom:6px">' + (it.status === 'gagal' ? 'Gagal' : it.status === 'kirim' ? 'Mengirim…' : 'Antre') + '</span>';
        if (it.id && !it.thumb) antreThumb(it.id);
        h += '<div class="col" style="gap:4px"><button class="slot filled tile" style="aspect-ratio:auto;min-height:150px" data-act="pv" data-arg="' + esc(pvKey(it) + '|' + k) + '" aria-label="Lihat screenshot ' + k + '">' + (it.thumb ? '<img src="' + esc(it.thumb) + '" alt="">' : '<div class="ph" style="width:100%"><i></i><i></i><i class="blk"></i><i></i></div>') + bd + '</button><div class="cap b" style="color:var(--text)">' + k + '</div></div>';
      } else {
        h += '<div class="col" style="gap:4px"><button class="slot" style="min-height:150px" data-act="pickKind" data-arg="' + k + '"><span style="color:' + fColor(f.name) + '">' + ic(KIND_IC[k], 24) + '</span><span class="t12 b">' + k + '</span><span class="t11 muted">Tap buat pilih</span></button><div class="cap">' + k + '</div></div>';
      }
    });
    h += '</div><div class="t11 muted">Nama file: ' + esc(dmy(date) + '_' + code(S.evSub) + '_Like_' + code((S.me && (S.me.nip || S.me.username)) || 'NIP')) + '.jpg, _Comment_, _Share_</div>';
    return art('hut', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }

  function initials(n) { const w = String(n || '?').trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : String(n || '?').slice(0, 2)).toUpperCase(); }
  function nipFmt(n) { n = String(n || ''); return n.length === 18 ? n.slice(0, 8) + ' ' + n.slice(8, 14) + ' ' + n.slice(14, 15) + ' ' + n.slice(15) : n; }
  function vProfile() {
    const m = S.me || {};
    const pend = S.queue.length;
    const ver = appVer();
    const v = S.cfg && S.cfg.version;
    const adaBaru = !WEB && v && v.latest && ver && cmpVer(v.latest, ver) > 0;
    let h = '<div class="row" style="justify-content:space-between"><h1>Profil</h1><button class="link t12" data-act="cekUpdate" style="display:flex;align-items:center;gap:4px;color:' + (adaBaru ? 'var(--warn)' : 'var(--muted)') + '">Versi ' + esc(ver || '1.0') + ' · ' + (WEB ? 'web' : adaBaru ? 'Ada update' : 'Cek update') + '</button></div>';
    h += '<div class="g card row" style="border-radius:22px">' + avHtml(m) + '<div class="grow col" style="gap:1px"><div class="t15 b ell">' + esc(m.nama || '-') + '</div>' + (m.nip ? '<div class="t12 muted">NIP ' + esc(nipFmt(m.nip)) + '</div>' : '') + '<div class="t12 muted">' + esc(m.bpp ? 'BPP ' + m.bpp : 'BPP belum diisi') + '</div></div></div>';
    const it = (act, icn, label, extra) => '<button data-act="' + act + '"><span class="ico">' + ic(icn, 20) + '</span><span class="grow">' + label + '</span>' + (extra || '') + '<span style="color:var(--dim);display:flex">' + ic('chev', 18) + '</span></button>';
    const zipSegera = (S.zips || []).filter((z) => z.sisa <= 7).length;
    h += '<div class="g card menu col" style="gap:2px;padding:6px;border-radius:22px">' + it('editprof', 'pen', 'Edit profil') + it('chpass', 'lock', 'Ganti password') + it('storage', 'save', 'Upload & penyimpanan', pend ? '<span class="chip" style="background:var(--warn-t);color:var(--warn)">' + pend + ' antre</span>' : '')
      + it('zips', 'zip', 'Eviden bulanan', (S.zips || []).length ? '<span class="chip" style="background:' + (zipSegera ? 'var(--warn-t);color:var(--warn)' : 'var(--chip);color:var(--accent)') + '">' + S.zips.length + ' ZIP</span>' : '')
      + it('rekapSaya', 'sheet', 'Rekap angka (Excel)')
      + '<button data-act="dark" role="switch" aria-checked="' + !!S.dark + '"><span class="ico">' + ic('moon', 20) + '</span><span class="grow">Mode gelap</span><span class="sw2 ' + (S.dark ? 'on' : '') + '"><i></i></span></button>'
      + (WEB ? '' : '<button data-act="suara" role="switch" aria-checked="' + !!S.suara + '"><span class="ico">' + ic('vol', 20) + '</span><span class="grow">Suara pembuka</span><span class="sw2 ' + (S.suara ? 'on' : '') + '"><i></i></span></button>')
      + (WEB ? '' : it('notif', 'bell', 'Tes notifikasi pengingat')) + '</div>';
    if (WEB && IOS && !STANDALONE) {
      const ua = navigator.userAgent;
      const cara = /CriOS/.test(ua) ? 'Di Chrome, pencet tombol Bagikan di sebelah alamat web (kanan atas), terus pilih <b>Tambahkan ke Layar Utama</b>.'
        : /FxiOS|EdgiOS|OPiOS/.test(ua) ? 'Pencet tombol Bagikan di browser ini, terus pilih <b>Tambahkan ke Layar Utama</b>. Kalau nggak ada, buka link PPL di Safari.'
          : 'Di Safari, pencet tombol Bagikan (kotak dengan panah ke atas; di iOS baru ada di menu •••), terus pilih <b>Tambahkan ke Layar Utama</b>.';
      h += '<div class="g card col" style="gap:4px"><div class="t13 b">Pasang PPL di Layar Utama</div><div class="t12 muted">' + cara + ' Biar kebuka kayak app dan antrean foto nggak gampang ilang.</div></div>';
    }
    if (WEB) h += '<div class="t11 muted" style="text-align:center">Versi web nggak punya notif pengingat. Pasang APK kalau pakai Android.</div>';
    h += '<div class="g card menu" style="padding:6px;border-radius:22px"><button data-act="logoutAsk" style="color:var(--pink)"><span class="ico" style="color:var(--pink)">' + ic('out', 20) + '</span><span class="grow">Keluar</span></button></div>';
    h += '<div class="t11 muted" style="text-align:center">PPL · Planga Plongo Laporan · versi ' + esc(ver || '1.0') + '</div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function vEditProf() {
    const m = S.me || {};
    if (!S.pf) S.pf = { nama: m.nama || '', wil: (m.wil || []).join(', '), bpp: m.bpp || '', wa: m.wa || '', avatar: m.avatar || '', kec: m.kec || '' };
    const P = S.pf;
    const bpps = (S.cfg && S.cfg.bpp) || [];
    let h = '<div>' + backBtn() + '</div><h1>Edit profil</h1><div class="g card col" style="gap:12px">';
    h += '<div class="row"><button data-act="avOpen" aria-label="Ganti avatar" style="border:0;background:none;padding:0;position:relative">' + avHtml({ avatar: P.avatar, nama: P.nama || m.nama }) + '<span style="position:absolute;right:-2px;bottom:-2px;width:22px;height:22px;border-radius:50%;background:var(--accent);color:var(--ink);display:flex;align-items:center;justify-content:center">' + ic('pen', 12) + '</span></button><div class="col" style="gap:2px"><div class="t14 b">@' + esc(m.username || '') + '</div><div class="t12 muted">NIP ' + esc(nipFmt(m.nip)) + ' ' + '</div><div class="t11 muted">Username & NIP cuma bisa diganti admin</div></div></div>';
    h += '<label class="lbl">Nama lengkap<input class="inp" autocomplete="name" data-bind="pf.nama" value="' + esc(P.nama) + '"></label>';
    h += '<label class="lbl">Wilayah binaan<input class="inp" data-bind="pf.wil" placeholder="mis. Gunungsari, Cibeber" value="' + esc(P.wil) + '"><span class="hint">Pisahin pakai koma, boleh lebih dari 3 desa</span></label>';
    h += '<label class="lbl">BPP<select class="inp" data-bind="pf.bpp">' + ['<option value="">Pilih BPP</option>'].concat(bpps.map((b) => '<option ' + (b === P.bpp ? 'selected' : '') + '>' + esc(b) + '</option>')).join('') + '</select><span class="hint">Pindah BPP, folder eviden ikut pindah</span></label>';
    h += '<label class="lbl">Kecamatan<input class="inp" data-bind="pf.kec" autocapitalize="words" maxlength="60" placeholder="mis. Sukagumiwang" value="' + esc(P.kec || '') + '"><span class="hint">Dipakai buat isian G-form PMAAS</span></label>';
    h += '<label class="lbl">No. WhatsApp (opsional)<input class="inp" inputmode="tel" autocomplete="tel" data-bind="pf.wa" placeholder="08xxxxxxxxxx" value="' + esc(P.wa) + '"></label>';
    h += '<div class="err" role="status">' + esc(S.pfErr) + '</div><button class="pri" data-act="pfSave" ' + (S.pfBusy ? 'disabled' : '') + '>' + (S.pfBusy ? '<span class="spin"></span>' : 'Simpan') + '</button></div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function vChPass() {
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll"><div>' + backBtn() + '</div><h1>Ganti password</h1><div class="g card col" style="gap:12px">' + pwFields(false) + '</div></main>' + nav() + '</div>';
  }
  function vStorage() {
    const q = S.queue;
    let h = '<div>' + backBtn() + '</div><div class="col" style="gap:2px"><h1>Upload & penyimpanan</h1><div class="sub">' + (!S.online ? 'Nggak ada sinyal, file nunggu sinyal' : S.srv ? esc(S.srv) : 'Online') + '</div></div>';
    h += '<div class="g card col" style="gap:8px"><div class="t14 b">Antrean (' + q.length + ')</div>';
    if (!q.length) h += '<div class="t13 muted">Semua file udah kekirim ke Drive 👍</div>';
    q.forEach(function (x) {
      const st = x.status === 'gagal' ? '<span class="chip" style="background:var(--pink-t);color:var(--pink)">Gagal</span>' : x.status === 'kirim' ? '<span class="chip" style="background:var(--warn-t);color:var(--warn)">Mengirim</span>' : '<span class="chip" style="background:var(--chip);color:var(--accent)">Antre</span>';
      h += '<div class="row" style="gap:10px"><div class="tile" style="width:40px;aspect-ratio:3/4;flex-shrink:0">' + (x.thumb ? '<img src="' + esc(x.thumb) + '" alt="">' : '') + '</div><div class="grow col" style="gap:0"><div class="t13 sb ell">' + esc(x.form + (x.sub ? ' / ' + x.sub : '') + (x.kind ? ' · ' + x.kind : '')) + '</div><div class="t11 muted ell">' + esc(dayLabel(x.date) + ' · ' + x.kb + ' KB' + (x.err ? ' · ' + x.err : '')) + '</div></div>' + st + (x.status === 'gagal' ? '<button class="link t12" data-act="qDel" data-arg="' + x.qid + '">Hapus</button>' : '') + '</div>';
    });
    h += '</div><button class="pri" data-act="retry">' + ic('save', 18) + 'Coba kirim sekarang</button>';
    h += '<div class="t12 muted">File yang antre dikirim otomatis begitu ada internet. Setelah terkirim, file besarnya langsung dihapus dari HP, cuma gambar kecilnya yang disimpan.</div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function vShare() {
    const L = S.shared || [];
    const fs = forms();
    const f = fs.find((x) => x.name === S.shForm);
    let h = '<div>' + backBtn() + '</div><div class="col" style="gap:2px"><h1>Kirim ke PPL</h1><div class="sub">' + L.length + ' gambar dari galeri. Pilih mau masuk folder mana.</div></div>';
    h += '<div class="row" style="gap:8px;overflow-x:auto">' + L.slice(0, 6).map((x) => '<div class="tile" style="width:56px;flex-shrink:0;aspect-ratio:3/4">' + (x.thumb ? '<img src="' + esc(x.thumb) + '" alt="">' : '') + '</div>').join('') + '</div>';
    h += '<div class="t12 sb muted">Tanggal laporan</div>' + '<div class="tabs">' + [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = addDays(today(), -i); return '<button data-act="shDay" data-arg="' + i + '" class="' + (S.shDay === i ? 'on' : '') + '">' + (i === 0 ? 'Hari ini' : HR[parseD(d).getDay()] + ' ' + parseD(d).getDate()) + '</button>'; }).join('') + '</div>';
    h += '<div class="t12 sb muted">Folder</div><div class="col" style="gap:8px">' + fs.map((x, i) => '<button class="folder g" style="padding:10px 12px;' + (x.name === S.shForm ? 'outline:2px solid var(--accent)' : '') + '" data-act="shForm" data-arg="' + esc(x.name) + '"><div class="icbox" style="width:36px;height:36px;border-radius:12px;background:' + TT[i % 5] + ';color:' + TC[i % 5] + '">' + ic('folder', 18) + '</div><div class="grow t14 b">' + esc(x.name) + '</div>' + (x.name === S.shForm ? '<span style="color:var(--accent)">' + ic('check', 18) + '</span>' : '') + '</button>').join('') + '</div>';
    if (f && f.type === 'LCS') {
      const L = lcsSlots(addDays(today(), -S.shDay), f).list;
      const opsi = L.concat(['LCS ' + (L.length + 1)]);
      h += '<div class="t12 sb muted">LCS ke berapa</div><div class="tabs" style="flex-wrap:wrap">' + opsi.map((s, i) => '<button data-act="shSub" data-arg="' + esc(s) + '" class="' + (S.shSub === s ? 'on' : '') + '">' + (i === opsi.length - 1 ? 'LCS baru (' + (i + 1) + ')' : esc(s)) + '</button>').join('') + '</div>';
    }
    if (f && f.type === 'Subfolder') h += '<div class="t12 sb muted">Sub-folder</div><div class="tabs">' + f.subs.map((s) => '<button data-act="shSub" data-arg="' + esc(s) + '" class="' + (S.shSub === s ? 'on' : '') + '">' + esc(s) + '</button>').join('') + '</div>';
    if (f && f.type === 'Foto') {
      const dshare = addDays(today(), -S.shDay);
      const nos = kunNos(dshare, f);
      const opsi = nos.concat([nos[nos.length - 1] + 1]).map((n) => 'Kunjungan ' + n);
      h += '<div class="t12 sb muted">Kunjungan ke berapa</div><div class="tabs" style="flex-wrap:wrap">' + opsi.map((s, i) => '<button data-act="shSub" data-arg="' + esc(s) + '" class="' + (S.shSub === s ? 'on' : '') + '">' + (i === opsi.length - 1 ? s.replace('Kunjungan ', 'Baru (') + ')' : esc(s)) + '</button>').join('') + '</div>';
    }
    if (f && f.type === 'PMAAS') {
      const dshare = addDays(today(), -S.shDay);
      const nos = pmNos(dshare, f);
      const opsi = nos.concat([nos[nos.length - 1] + 1]).map((n) => 'PMAAS ' + n);
      const isiPm = pmaasTgl(dshare);
      h += '<div class="t12 sb muted">Petani ke berapa</div><div class="tabs" style="flex-wrap:wrap">' + opsi.map((s, i) => { const no = Number(s.replace('PMAAS ', '')); const nm = isiPm[no] && isiPm[no].petani; return '<button data-act="shSub" data-arg="' + esc(s) + '" class="' + (S.shSub === s ? 'on' : '') + '">' + (i === opsi.length - 1 ? 'Petani baru (' + no + ')' : esc(nm ? no + '. ' + nm : 'Petani ' + no)) + '</button>'; }).join('') + '</div>';
    }
    if (f && f.type === 'LCS') h += '<div class="t12 sb muted">Jenis (cuma 1 gambar yang dipakai)</div><div class="tabs">' + LCS_KIND.map((k) => '<button data-act="shKind" data-arg="' + k + '" class="' + (S.shKind === k ? 'on' : '') + '">' + k + '</button>').join('') + '</div>';
    h += '<button class="pri" data-act="shSend">' + ic('share', 18) + 'Kirim</button>';
    return '<div class="screen"><main class="scroll nonav">' + h + '</main></div>';
  }


  /* ---------- Rekap angka (Excel) ---------- */
  function rkPeriode(k) {
    const t = today(), d = parseD(t);
    if (k === '7') return [addDays(t, -6), t];
    if (k === 'ini') return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), t];
    const a = new Date(d.getFullYear(), d.getMonth() - 1, 1), b = new Date(d.getFullYear(), d.getMonth(), 0);
    return [ymd(a), ymd(b)];
  }
  function bukaRekap(scope, bpp) {
    const p = rkPeriode('7');
    S.rk = { scope: scope, bpp: bpp || '', from: p[0], to: p[1], quick: '7', data: null, busy: false, err: '', saved: null, saving: false };
    go('rekap');
    muatRekap();
  }
  function muatRekap() {
    const R = S.rk;
    if (!R) return;
    if (!R.from || !R.to) { R.err = 'Isi tanggal Dari dan Sampai dulu'; return render(); }
    if (R.from > R.to) { R.err = 'Tanggal Dari harus sebelum Sampai'; return render(); }
    R.busy = true; R.err = ''; R.data = null; R.saved = null; render();
    const minta = { from: R.from, to: R.to, scope: R.scope };
    if (R.bpp) minta.bpp = R.bpp;
    api('rekap', minta).then(function (r) {
      if (S.rk !== R) return;
      R.busy = false; R.data = r; render();
    }, function (e) {
      if (S.rk !== R) return;
      R.busy = false; R.err = e.net && !e.server ? 'Rekap butuh internet. Coba lagi pas ada sinyal ya' : e.message; render();
    });
  }
  function simpanRekap() {
    const R = S.rk;
    if (!R || !R.data || R.saving) return;
    const info = { nama: (S.me && S.me.nama) || '', nip: (S.me && S.me.nip) || '', username: (S.me && S.me.username) || '' };
    let b64, name;
    try {
      b64 = window.XLSX_MINI.toBase64(window.XLSX_MINI.build(window.REKAP.sheets(R.data, info)));
      name = window.REKAP.fileName(R.data, info);
    } catch (e) { return toast('Gagal bikin file Excel'); }
    if (!N.saveFile) return toast('Unduh Excel cuma bisa di app HP');
    R.saving = true; render();
    nativeCall(function (id) { N.saveFile(id, name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64); }, 60000).then(function (r) {
      R.saving = false;
      if (r && r.ok) { R.saved = { uri: r.uri, name: name, folder: r.folder }; toast('Tersimpan di ' + (r.folder || 'Download')); }
      else toast((r && r.err) || 'Gagal nyimpen file');
      render();
    });
  }
  function vRekap() {
    const R = S.rk || { scope: 'saya' };
    const kab = R.scope === 'semua';
    const bpp = R.scope === 'bpp' || kab;
    const namaBpp = R.bpp || (S.me && S.me.bpp) || '';
    let h = '<div>' + backBtn() + '</div><div class="col" style="gap:2px"><h1>' + (kab ? 'Rekap kabupaten' : bpp ? 'Rekap BPP' : 'Rekap angka') + '</h1><div class="sub">' + (kab ? 'Angka, kunjungan, dan PMAAS semua penyuluh se-kabupaten' : bpp ? 'Angka, kunjungan, dan PMAAS semua anggota BPP ' + esc(namaBpp) : 'Angka, kunjungan, dan PMAAS yang kamu isi') + '. Tanggal yang nggak diisi dihitung 0.</div></div>';
    h += '<div class="g card col" style="gap:10px"><div class="chips" role="group" aria-label="Pilihan cepat">'
      + [['7', '7 hari terakhir'], ['ini', 'Bulan ini'], ['lalu', 'Bulan lalu']].map((q) => '<button data-act="rkQuick" data-arg="' + q[0] + '" class="' + (R.quick === q[0] ? 'on' : '') + '" aria-pressed="' + (R.quick === q[0]) + '">' + q[1] + '</button>').join('') + '</div>'
      + '<div class="dates"><label class="lbl">Dari<input class="inp" type="date" data-bind="rk.from" value="' + esc(R.from || '') + '" max="' + today() + '"></label><label class="lbl">Sampai<input class="inp" type="date" data-bind="rk.to" value="' + esc(R.to || '') + '" max="' + today() + '"></label></div>'
      + '<button class="sec" data-act="rkLoad" ' + (R.busy ? 'disabled' : '') + '>' + (R.busy ? 'Lagi ngambil data…' : 'Tampilkan') + '</button>'
      + (R.err ? '<div class="err" role="status">' + esc(R.err) + '</div>' : '') + '</div>';
    if (R.busy) h += '<div class="msg">Lagi ngambil angka dari Sheet…</div>';
    if (R.data) {
      const sum = window.REKAP.summary(R.data);
      if (bpp) h += '<div class="t12 muted">' + R.data.anggota.length + (kab ? ' penyuluh' : ' anggota') + ' · ' + esc(dmy(R.data.from)) + ' s.d. ' + esc(dmy(R.data.to)) + '</div>';
      sum.forEach(function (f) {
        h += '<div class="g card col" style="gap:10px"><div class="row" style="gap:8px"><span style="color:' + fColor(f.form) + ';display:flex">' + ic('sheet', 18) + '</span><span class="grow t14 b">Angka ' + esc(f.title) + '</span><span class="t11 muted">' + f.hari + ' dari ' + f.totalHari + ' hari terisi</span></div>'
          + '<div class="bar" aria-hidden="true"><i style="width:' + Math.round((f.hari / Math.max(1, f.totalHari)) * 100) + '%"></i></div><div class="sgrid">'
          + f.items.map((it) => '<div class="stat"><span class="t11 muted">' + esc(it.label) + '</span><b>' + fmtAngka(it.value) + (f.unit === 'ha' ? ' <small class="t12">ha</small>' : '') + '</b><span class="t11 muted">' + (it.terakhir ? (bpp ? 'jumlah angka terakhir tiap anggota' : 'angka terakhir diisi') : 'total') + '</span></div>').join('') + '</div></div>';
      });
      const ks = window.REKAP.kunjunganSummary(R.data);
      if (ks) h += '<div class="g card col" style="gap:10px"><div class="row" style="gap:8px"><span style="color:' + fColor(R.data.formFoto) + ';display:flex">' + ic('team', 18) + '</span><span class="grow t14 b">' + esc(R.data.formFoto || 'Kunjungan') + '</span><span class="t11 muted">' + ks.hari + ' dari ' + ks.totalHari + ' hari ada kunjungan</span></div><div class="sgrid">'
        + '<div class="stat"><span class="t11 muted">Jumlah kunjungan</span><b>' + ks.jumlah + '</b></div><div class="stat"><span class="t11 muted">Total peserta</span><b>' + ks.peserta + '</b></div>'
        + '<div class="stat"><span class="t11 muted">Poktan dikunjungi</span><b>' + ks.poktan + '</b></div><div class="stat"><span class="t11 muted">Foto</span><b>' + ks.foto + '</b></div></div></div>';
      const pms = window.REKAP.pmaasSummary ? window.REKAP.pmaasSummary(R.data) : null;
      if (pms) h += '<div class="g card col" style="gap:10px"><div class="row" style="gap:8px"><span style="color:' + fColor(R.data.formPmaas) + ';display:flex">' + ic('user', 18) + '</span><span class="grow t14 b">' + esc(R.data.formPmaas || 'PMAAS') + '</span><span class="t11 muted">' + pms.hari + ' dari ' + pms.totalHari + ' hari ada entri</span></div><div class="sgrid">'
        + '<div class="stat"><span class="t11 muted">Jumlah petani</span><b>' + pms.jumlah + '</b></div><div class="stat"><span class="t11 muted">Poktan</span><b>' + pms.poktan + '</b></div>'
        + '<div class="stat"><span class="t11 muted">Screenshot</span><b>' + pms.ss + '</b></div></div></div>';
      const lts = window.REKAP.lttSummary ? window.REKAP.lttSummary(R.data) : null;
      if (lts) h += '<div class="g card col" style="gap:10px"><div class="row" style="gap:8px"><span style="color:var(--c0);display:flex">' + ic('sheet', 18) + '</span><span class="grow t14 b">LTT</span><span class="t11 muted">' + lts.isian + ' isian di periode ini</span></div>' + tot3(lts.periode)
        + lts.mt.map((m) => '<div class="t12 muted">Total ' + esc(m.mt) + ': ' + esc(teks3(m.t)) + ' ha</div>').join('') + '</div>';
      if (!sum.length && !ks && !pms && !lts) h += '<div class="msg">Belum ada data buat direkap</div>';
      h += '<button class="pri" data-act="rkSave" ' + (R.saving ? 'disabled' : '') + '>' + (R.saving ? '<span class="spin"></span>' : ic('dl', 18) + 'Unduh Excel') + '</button>';
      if (R.saved) h += '<div class="g card row" style="padding:10px 12px"><span style="color:var(--accent);display:flex">' + ic('check', 18) + '</span><div class="grow col" style="gap:0"><div class="t13 sb ell">' + esc(R.saved.name) + '</div><div class="t11 muted">Tersimpan di ' + esc(R.saved.folder || 'Download') + '</div></div>' + (R.saved.uri ? '<button class="btnBuka" data-act="rkOpen">Buka</button>' : '') + '</div>';
      h += '<div class="t11 muted">Isi file: ' + (kab ? 'sama kayak rekap BPP, tapi semua penyuluh se-kabupaten dan ada kolom BPP-nya;' : '') + (bpp ? ' lembar LTT per tanggal, anggota, dan desa; lembar KCD per tanggal, anggota, dan desa (anggota WAG tiap desa); lembar Kunjungan per kunjungan; lembar PMAAS per petani; plus total per anggota dan total BPP.' : 'lembar LTT per tanggal dan desa binaan, plus total per desa; lembar KCD per tanggal, dengan kolom anggota WAG tiap desa binaan; lembar Kunjungan berisi judul, poktan, desa, peserta, dan jumlah foto; lembar PMAAS berisi nama petani, poktan, desa, dan jumlah screenshot.') + ' Bisa dibuka di Excel, Google Sheets, atau WPS.</div>';
    }
    return art(bpp ? 'terraces' : 'terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }

  /* ---------- Pantau (admin BPP) ---------- */
  const ST_LBL = { belum: ['Belum lapor', 'var(--pink-t)', 'var(--pink)'], kurang: ['Kurang', 'var(--warn-t)', 'var(--warn)'], evkurang: ['Eviden kurang', 'var(--t3)', 'var(--c3)'], beres: ['Beres', 'var(--chip)', 'var(--accent)'] };
  function stChip(m) {
    const L = ST_LBL[m.status] || ST_LBL.belum;
    const txt = m.status === 'kurang' ? 'Kurang ' + (m.total - m.done) : L[0];
    return '<span class="chip" style="background:' + L[1] + ';color:' + L[2] + '">' + txt + '</span>';
  }
  function muatPantau() {
    const P = S.pt;
    const date = addDays(today(), -P.dayOff);
    P.busy = true; P.err = ''; render();
    api('pantau', { date: date }).then(function (r) {
      if (addDays(today(), -S.pt.dayOff) !== date) return;
      P.busy = false; P.data = r; render();
    }, function (e) { P.busy = false; P.err = e.net && !e.server ? 'Pantau butuh internet' : e.message; render(); });
    muatPtl(isSuper() ? P.bpp : '');
  }
  /* ---------- Pantau se-kabupaten (Super Admin) ---------- */
  function ptRow(m, pakaiBpp) {
    return '<button class="mrow g" data-act="ptOpen" data-arg="' + esc(m.username) + '">' + avHtml(m, 's40') + '<div class="grow col" style="gap:1px"><div class="t14 b ell">' + esc(m.nama) + (m.admin ? ' <span class="t11 muted">(Admin)</span>' : '') + '</div><div class="t12 muted">' + (pakaiBpp ? 'BPP ' + esc(m.bpp || '-') + ' · ' : '') + 'Laporan ' + m.done + '/' + m.total + ' · Eviden ' + m.ev + '/' + m.evMax + '</div></div>' + stChip(m) + '</button>';
  }
  function ptHasil(D) {
    const q = String(S.pt.q || '').trim().toLowerCase();
    if (q) {
      const cocok = D.list.filter((m) => String(m.nama).toLowerCase().indexOf(q) >= 0 || String(m.nip).replace(/\D/g, '').indexOf(q.replace(/\D/g, '') || '§') >= 0 || String(m.username).toLowerCase() === q);
      return '<div class="t12 muted">' + cocok.length + ' penyuluh cocok dengan "' + esc(S.pt.q.trim()) + '"</div>' + cocok.slice(0, 60).map((m) => ptRow(m, true)).join('') + (cocok.length > 60 ? '<div class="t11 muted">Ketik lebih lengkap biar hasilnya lebih sedikit</div>' : '');
    }
    return '<div class="t12 muted">Per BPP · yang paling banyak belum beres di atas</div>' + D.bpps.map(function (b) {
      const pct = b.total ? Math.round((b.beres / b.total) * 100) : 0;
      const chip = b.belum ? '<span class="chip" style="background:' + (b.beres ? 'var(--warn-t);color:var(--warn)' : 'var(--pink-t);color:var(--pink)') + '">' + b.belum + ' belum</span>' : '<span class="chip" style="background:var(--chip);color:var(--accent)">Beres</span>';
      return '<button class="folder g" data-act="ptBpp" data-arg="' + esc(b.bpp) + '"><div class="icbox" style="background:var(--tint);color:var(--accent)">' + ic('folder', 22) + '</div><div class="grow col" style="gap:4px"><div class="t15 b ell">BPP ' + esc(b.bpp) + '</div><div class="bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div><div class="t12 muted">' + b.beres + ' dari ' + b.total + ' beres</div></div>' + chip + '</button>';
    }).join('');
  }
  function hariRow(P) {
    return '<div class="days g">' + [6, 5, 4, 3, 2, 1, 0].map(function (i) { const d = addDays(today(), -i), dd = parseD(d), on = P.dayOff === i; return '<button class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" aria-label="' + esc(longDate(d)) + '" data-act="ptDay" data-arg="' + i + '"><small>' + HR[dd.getDay()] + '</small><b>' + dd.getDate() + '</b></button>'; }).join('') + '</div>';
  }
  function vPantauKab(P, D, date) {
    let h;
    if (P.bpp) {
      const L = D ? D.list.filter((m) => (m.bpp || '(Tanpa BPP)') === P.bpp) : [];
      const beres = L.filter((m) => m.status === 'beres').length;
      const pct = L.length ? Math.round((beres / L.length) * 100) : 0;
      h = '<div class="row"><button class="back g" data-act="ptBpp" data-arg="" aria-label="Kembali ke semua BPP">' + ic('back', 20) + '</button><div class="grow col" style="gap:0"><h1 class="ell">BPP ' + esc(P.bpp) + '</h1><div class="sub">Dari Pantau kabupaten</div></div></div>' + hariRow(P);
      if (D) {
        const adm = L.find((m) => m.admin);
        h += '<div class="g card row" style="border-radius:22px"><div class="icbox" style="background:var(--tint);color:var(--accent)">' + ic('team', 24) + '</div><div class="grow col" style="gap:6px"><div class="t18 b">' + beres + ' dari ' + L.length + ' anggota beres</div><div class="t12 muted">' + esc(dayLabel(date)) + (adm ? ' · admin BPP: ' + esc(adm.nama) : '') + (P.busy ? ' · memperbarui…' : '') + '</div><div class="bar"><i style="width:' + pct + '%"></i></div></div><button class="back" data-act="ptLoad" aria-label="Muat ulang" style="border:0;background:transparent">' + ic('refresh', 20) + '</button></div>';
        h += '<button class="sec" data-act="rekapBppIni" style="display:flex;align-items:center;justify-content:center;gap:8px">' + ic('sheet', 18) + 'Rekap Excel BPP ini</button>' + ptlCard(P.bpp);
        h += L.map((m) => ptRow(m, false)).join('') || '<div class="msg">Belum ada anggota di BPP ini</div>';
      }
    } else {
      h = '<div class="row" style="justify-content:space-between"><div class="col" style="gap:2px"><h1>Pantau</h1><div class="sub">Se-kabupaten' + (D ? ' · ' + D.bpps.length + ' BPP' : '') + ' · cuma bisa lihat</div></div><button class="btnBuka" data-act="rekapSemua" style="display:flex;align-items:center;gap:6px">' + ic('sheet', 16) + 'Rekap semua</button></div>' + hariRow(P);
      if (D) {
        const pct = D.total ? Math.round((D.beres / D.total) * 100) : 0;
        const bppKurang = D.bpps.filter((b) => b.belum).length;
        h += '<div class="g card row" style="border-radius:22px"><div class="icbox" style="background:var(--tint);color:var(--accent)">' + ic('team', 24) + '</div><div class="grow col" style="gap:6px"><div class="t18 b">' + D.beres + ' dari ' + D.total + ' penyuluh beres</div><div class="t12 muted">' + esc(dayLabel(date)) + (D.total - D.beres ? ' · ' + (D.total - D.beres) + ' belum lengkap di ' + bppKurang + ' BPP' : '') + (P.busy ? ' · memperbarui…' : '') + '</div><div class="bar"><i style="width:' + pct + '%"></i></div></div><button class="back" data-act="ptLoad" aria-label="Muat ulang" style="border:0;background:transparent">' + ic('refresh', 20) + '</button></div>';
        h += ptlCard('');
        h += '<label class="cari g">' + ic('search', 18) + '<input type="search" data-cari="1" value="' + esc(P.q || '') + '" placeholder="Cari nama penyuluh atau NIP…" aria-label="Cari nama penyuluh atau NIP" enterkeyhint="search"></label>';
        h += '<div class="col" id="ptHasil" style="gap:10px">' + ptHasil(D) + '</div>';
      }
    }
    if (!D && P.busy) h += '<div class="msg">Lagi ngambil data se-kabupaten…</div>';
    if (P.err) h += '<div class="g card col" style="gap:8px"><div class="err">' + esc(P.err) + '</div><button class="sec" data-act="ptLoad">Coba lagi</button></div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function vPantau() {
    const P = S.pt;
    const date = addDays(today(), -P.dayOff);
    const D = P.data && P.data.date === date ? P.data : null;
    if (isSuper()) return vPantauKab(P, D && D.super ? D : null, date);
    let h = '<div class="row" style="justify-content:space-between"><div class="col" style="gap:2px"><h1>Pantau</h1><div class="sub">BPP ' + esc((S.me && S.me.bpp) || '') + ' · cuma bisa lihat</div></div><button class="btnBuka" data-act="rekapBpp" style="display:flex;align-items:center;gap:6px">' + ic('sheet', 16) + 'Rekap BPP</button></div>';
    h += '<div class="days g">' + [6, 5, 4, 3, 2, 1, 0].map(function (i) { const d = addDays(today(), -i), dd = parseD(d), on = P.dayOff === i; return '<button class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" aria-label="' + esc(longDate(d)) + '" data-act="ptDay" data-arg="' + i + '"><small>' + HR[dd.getDay()] + '</small><b>' + dd.getDate() + '</b></button>'; }).join('') + '</div>';
    if (D) {
      const pct = D.total ? Math.round((D.beres / D.total) * 100) : 0;
      h += '<div class="g card row" style="border-radius:22px"><div class="icbox" style="background:var(--tint);color:var(--accent)">' + ic('team', 24) + '</div><div class="grow col" style="gap:6px"><div class="t18 b">' + D.beres + ' dari ' + D.total + ' anggota beres</div><div class="t12 muted">' + esc(dayLabel(date)) + (P.busy ? ' · memperbarui…' : '') + '</div><div class="bar"><i style="width:' + pct + '%"></i></div></div><button class="back" data-act="ptLoad" aria-label="Muat ulang" style="border:0;background:transparent">' + ic('refresh', 20) + '</button></div>' + ptlCard('');
      D.list.forEach(function (m) {
        h += '<button class="mrow g" data-act="ptOpen" data-arg="' + esc(m.username) + '">' + avHtml(m, 's40') + '<div class="grow col" style="gap:1px"><div class="t14 b ell">' + esc(m.nama) + (m.admin ? ' <span class="t11 muted">(Admin)</span>' : '') + '</div><div class="t12 muted">Laporan ' + m.done + '/' + m.total + ' · Eviden ' + m.ev + '/' + m.evMax + '</div></div>' + stChip(m) + '</button>';
      });
    } else if (P.busy) h += '<div class="msg">Lagi ngambil data anggota…</div>';
    if (P.err) h += '<div class="g card col" style="gap:8px"><div class="err">' + esc(P.err) + '</div><button class="sec" data-act="ptLoad">Coba lagi</button></div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }
  function bukaAnggota(username) {
    const date = addDays(today(), -S.pt.dayOff);
    const m = S.pt.data && S.pt.data.list.find((x) => x.username === username);
    S.pd = { username: username, date: date, info: m || null, data: null, busy: true, err: '', thumbs: {} };
    go('pantaudet');
    const PD = S.pd;
    api('anggota', { username: username, date: date }).then(function (r) {
      if (S.pd !== PD) return;
      PD.busy = false; PD.data = r; render();
      const ids = r.eviden.map((e) => e.id).filter(Boolean);
      const ambil = function (i) {
        if (i >= ids.length || S.pd !== PD) return;
        api('thumbs', { ids: ids.slice(i, i + 12) }).then(function (t) { Object.assign(PD.thumbs, t.thumbs || {}); if (S.pd === PD) render(); ambil(i + 12); }, function () { /* biarin kosong */ });
      };
      ambil(0);
    }, function (e) { if (S.pd !== PD) return; PD.busy = false; PD.err = e.net && !e.server ? 'Butuh internet' : e.message; render(); });
  }
  function waLink(m, date, D) {
    let no = String(m.wa || '').replace(/[^0-9]/g, '');
    if (!no) return '';
    if (no.indexOf('0') === 0) no = '62' + no.slice(1);
    const kurang = [];
    if (m.belum && m.belum.length) kurang.push('belum dicentang: ' + m.belum.join(', '));
    if (m.evKurang && m.evKurang.length) kurang.push('eviden belum lengkap: ' + m.evKurang.join(', '));
    const teks = 'Halo ' + (m.nama || '') + ', laporan PPL ' + (date === today() ? 'hari ini' : 'tanggal ' + dmy(date)) + (kurang.length ? ' masih ada yang kurang: ' + kurang.join('; ') + '.' : ' dicek lagi ya.') + ' Semangat! 💪';
    return 'https://wa.me/' + no + '?text=' + encodeURIComponent(teks);
  }
  function vPantauDet() {
    const PD = S.pd;
    if (!PD) return vPantau();
    const D = PD.data;
    const m = Object.assign({}, PD.info || {}, D ? { nama: D.me.nama, nip: D.me.nip, wa: D.me.wa, avatar: D.me.avatar, wil: D.me.wil } : {});
    let h = '<div>' + backBtn() + '</div>';
    h += '<div class="g card row" style="border-radius:22px">' + avHtml(m) + '<div class="grow col" style="gap:1px"><div class="t15 b ell">' + esc(m.nama || PD.username) + '</div>' + (m.nip ? '<div class="t12 muted">NIP ' + esc(nipFmt(m.nip)) + '</div>' : '') + '<div class="t12 muted">' + esc(m.wil && m.wil.length ? m.wil.join(', ') : 'Wilayah binaan belum diisi') + '</div><div class="t12 muted">' + esc(longDate(PD.date)) + '</div></div>' + (PD.info ? stChip(PD.info) : '') + '</div>';
    if (PD.busy) h += '<div class="msg">Lagi ngambil laporan…</div>';
    if (PD.err) h += '<div class="err">' + esc(PD.err) + '</div>';
    if (D) {
      h += '<div class="g card col" style="gap:0;padding:6px 14px">';
      const srcD = (dt, form, sub, kind) => D.eviden.filter((x) => x.form === form && (sub == null || String(x.sub || '') === sub) && (kind == null || x.kind === kind)).map((x) => ({ sub: x.sub || '' }));
      forms().forEach(function (f, i) {
        const oto = autoCentang(PD.date, f, srcD).ok;
        const ev = D.eviden.filter((x) => x.form === f.name);
        const ang = D.angka.filter((x) => x.form === f.name && x.values.some((v) => String(v).trim() !== '' && Number(String(v).replace(',', '.')) !== 0));
        h += '<div class="frow"><div class="icbox" style="width:36px;height:36px;border-radius:12px;background:' + fTint(f.name) + ';color:' + fColor(f.name) + '">' + ic(fIcon(f, i), 18) + '</div><div class="grow col" style="gap:1px"><div class="t14 b ell">' + esc(f.name) + '</div><div class="t12 muted">'
          + (oto ? '<span style="color:var(--accent)">Sudah</span>' : '<span style="color:var(--pink)">Belum</span>') + ' · ' + ev.length + ' ' + unitWord(f).toLowerCase()
          + (f.nums && f.nums.length ? ' · angka ' + (ang.length ? 'terisi' : 'kosong') : '')
          + (f.type === 'Foto' && D.kunjungan && D.kunjungan.length ? ' · ' + D.kunjungan.length + ' kunjungan, ' + D.kunjungan.reduce((a, k) => a + (k.peserta || 0), 0) + ' peserta' : '') + '</div>'
          + (f.type === 'PMAAS' && D.pmaas ? D.pmaas.map((k) => '<div class="t11 muted">' + k.no + '. ' + esc(k.petani || '(tanpa nama)') + (k.poktan ? ' · ' + esc(k.poktan) : '') + (k.desa ? ' · ' + esc(k.desa) : '') + '</div>').join('') : '')
          + (f.type === 'Foto' && D.kunjungan ? D.kunjungan.map((k) => '<div class="t11 muted">' + k.no + '. ' + esc(k.judul || '(tanpa judul)') + (k.poktan ? ' · ' + esc(k.poktan) : '') + (k.desa ? ' · ' + esc(k.desa) : '') + ' · ' + (k.peserta || 0) + ' peserta</div>').join('') : '')
          + '</div></div>';
      });
      h += '</div>';
      if (D.eviden.length) {
        h += '<div class="t12 sb muted">Eviden (' + D.eviden.length + ')</div><div class="grid">' + D.eviden.map(function (e) {
          const t = PD.thumbs[e.id];
          return '<div><button class="tile tbtn" data-act="pv" data-arg="a:' + esc(e.id) + '" aria-label="Lihat ' + esc(e.name) + '">' + (t ? '<img src="' + esc(t) + '" alt="">' : '<div class="ph"><i></i><i></i><i class="blk"></i><i></i></div>') + '</button><div class="cap ell">' + esc(e.form + (e.sub ? ' / ' + e.sub : '') + (e.kind ? ' · ' + e.kind : '')) + '</div></div>';
        }).join('') + '</div>';
      } else h += '<div class="msg">Belum ada eviden di tanggal ini</div>';
      const wa = waLink(Object.assign({}, m, PD.info || {}), PD.date, D);
      if (wa) h += '<button class="pri" data-act="open" data-arg="' + esc(wa) + '" style="background:#1f8f4e;color:#fff">' + ic('wa', 18) + 'Ingatkan lewat WA</button>';
      else h += '<div class="t11 muted" style="text-align:center">Tombol WA muncul kalau anggota udah ngisi No. WhatsApp di profil</div>';
    }
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }

  /* ---------- Eviden bulanan (ZIP) ---------- */
  function muatZips() {
    api('zips').then(function (r) { S.zips = r.zips || []; save('zips', S.zips); schedule(); render(); }, function () { /* pakai yang tersimpan */ });
  }
  function unduhZip(id) {
    const z = (S.zips || []).find((x) => x.id === id);
    if (!z || (S.dl[id] && S.dl[id].busy)) return;
    if (!N.downloadZip) return toast('Unduh ZIP cuma bisa di app HP');
    S.dl[id] = { busy: true, part: 0, parts: z.parts || 1 };
    render();
    nativeCall(function (cid) { S.dl[id].cid = cid; N.downloadZip(cid, JSON.stringify({ id: z.id, name: z.name, parts: z.parts || 1, token: S.token })); }, 1800000).then(function (r) {
      if (r && r.ok) { S.dl[id] = { done: true, uri: r.uri, folder: r.folder }; toast('ZIP tersimpan di ' + (r.folder || 'Download')); }
      else { S.dl[id] = { err: (r && r.err) || 'Unduhan gagal' }; }
      render();
    });
  }
  window.__dl = function (cid, part, parts) {
    Object.keys(S.dl).forEach(function (k) { const d = S.dl[k]; if (d && d.cid === cid) { d.part = part; d.parts = parts; } });
    if (S.view === 'zips') render();
  };
  function vZips() {
    const list = S.zips || [];
    let h = '<div>' + backBtn() + '</div><div class="col" style="gap:2px"><h1>Eviden bulanan</h1><div class="sub">Eviden disimpan di Drive 2 bulan. Tiap tanggal 1, ZIP bulan lalu dibikin (diperbarui tanggal 8 buat upload susulan), terus dihapus tanggal 1 bulan berikutnya.</div></div>';
    if (!list.length) h += '<div class="g card col" style="gap:6px;align-items:center;text-align:center;padding:20px"><span style="color:var(--accent);display:flex">' + ic('zip', 28) + '</span><div class="t14 b">Belum ada ZIP</div><div class="t12 muted">ZIP eviden bulan ini dibikin otomatis tanggal 1 bulan depan.</div></div>';
    list.forEach(function (z) {
      const d = S.dl[z.id] || {};
      const segera = z.sisa <= 7;
      h += '<div class="g card col" style="gap:10px"><div class="row"><div class="icbox" style="background:' + (segera ? 'var(--warn-t)' : 'var(--tint)') + ';color:' + (segera ? 'var(--warn)' : 'var(--accent)') + '">' + ic('zip', 22) + '</div><div class="grow col" style="gap:1px"><div class="t15 b ell">' + esc(z.label) + '</div><div class="t12 muted">' + z.count + ' file · ' + (z.kb >= 1024 ? fmtAngka(z.kb / 1024) + ' MB' : z.kb + ' KB') + '</div><div class="t12 sb" style="color:' + (segera ? 'var(--warn)' : 'var(--muted)') + '">Dihapus ' + esc(dmy(z.hapus)) + ' · sisa ' + z.sisa + ' hari</div></div></div>';
      if (d.busy) h += '<div class="col" style="gap:4px"><div class="t12 muted">Lagi ngunduh ' + (d.part || 0) + '/' + (d.parts || 1) + '…</div><div class="bar"><i style="width:' + Math.round(((d.part || 0) / Math.max(1, d.parts || 1)) * 100) + '%"></i></div></div>';
      else if (d.done) h += '<div class="row" style="gap:8px"><span style="color:var(--accent);display:flex">' + ic('check', 18) + '</span><span class="grow t12 sb">Tersimpan di ' + esc(d.folder || 'Download') + '</span>' + (d.uri ? '<button class="btnBuka" data-act="zipOpen" data-arg="' + esc(z.id) + '">Buka</button>' : '') + '</div>';
      else h += (d.err ? '<div class="err">' + esc(d.err) + '</div>' : '') + '<button class="sec" data-act="zipDl" data-arg="' + esc(z.id) + '" style="display:flex;align-items:center;justify-content:center;gap:8px">' + ic('dl', 18) + 'Unduh ZIP</button>';
      h += '</div>';
    });
    h += '<div class="t11 muted">' + (WEB ? 'ZIP masuk ke folder unduhan browser' + (IOS ? ' (aplikasi File → Unduhan)' : '') : 'ZIP masuk ke folder Download/PPL di HP') + '. Ukurannya lumayan, mending pakai Wi-Fi.</div>';
    return art('terraces', 'bgbottom') + '<div class="screen"><main class="scroll">' + h + '</main>' + nav() + '</div>';
  }

  /* ---------- Update app ---------- */
  function cekUpdate(manual) {
    if (WEB) { if (manual) toast('Versi web selalu yang terbaru, cukup muat ulang halaman'); return; }
    const v = S.cfg && S.cfg.version;
    const ver = appVer();
    if (v && v.latest && ver && cmpVer(v.latest, ver) > 0) {
      if (!manual && S.updLater && !v.required) return;
      if (S.dialog && S.dialog !== 'update') return;
      S.upd = v; S.dialog = 'update'; render();
    } else if (manual) toast('Udah versi terbaru (' + (ver || '-') + ')');
  }

  /* ---------- Lihat screenshot ---------- */
  function pvKey(x) { return x.id ? 'i:' + x.id : 'q:' + (x.qid || ''); }
  const FULL = {};
  const FULL_ORDER = [];
  function openViewer(arg) {
    const parts = String(arg || '').split('|');
    const key = parts[0], kind = parts[1] || '';
    let v = null;
    if (key.indexOf('a:') === 0) {
      const id = key.slice(2);
      const e = S.pd && S.pd.data && S.pd.data.eviden.find((x) => x.id === id);
      if (!e) return;
      v = { id: id, name: e.name, kb: e.kb, status: 'ok', src: FULL[id] || (S.pd.thumbs[id] || ''), loading: !FULL[id], date: e.date, form: e.form, sub: e.sub || '', ro: true };
    } else if (key.indexOf('h:') === 0) {
      const id = key.slice(2);
      const e = S.data.eviden.find((x) => x.id === id) || (hData() && hData().eviden.find((x) => x.id === id));
      if (!e) return;
      v = { id: id, name: e.name, kb: e.kb, status: 'ok', src: FULL[id] || S.hthumbs[id] || thumbFor(e.name), loading: !FULL[id], date: e.date, form: e.form, sub: e.sub || '', ro: true };
    } else if (key.indexOf('i:') === 0) {
      const id = key.slice(2);
      const e = S.data.eviden.find((x) => x.id === id);
      if (!e) return;
      v = { id: id, name: e.name, kb: e.kb, status: 'ok', src: FULL[id] || thumbFor(e.name), loading: !FULL[id], date: e.date, form: e.form, sub: e.sub || '' };
    } else {
      const q = S.queue.find((x) => x.qid === key.slice(2));
      if (!q) return;
      v = { qid: q.qid, name: '', kb: q.kb, status: q.status, err: q.err || '', src: q.file ? 'file://' + q.file : q.thumb, loading: false, date: q.date, form: q.form, sub: q.sub || '' };
    }
    v.kind = kind; v.zs = { s: 1, x: 0, y: 0 }; v.anim = true; v.confirm = false; v.busy = false;
    if (!v.qid) v.err = '';
    S.viewer = v; render();
    if (v.loading) {
      api('thumb', { id: v.id, full: true }).then(function (r) {
        const src = 'data:' + (r.mime || 'image/jpeg') + ';base64,' + r.data;
        FULL[v.id] = src; FULL_ORDER.push(v.id);
        while (FULL_ORDER.length > 8) delete FULL[FULL_ORDER.shift()];
        if (S.viewer && S.viewer.id === v.id) { S.viewer.src = src; S.viewer.loading = false; render(); }
      }, function (e) {
        if (S.viewer && S.viewer.id === v.id) { S.viewer.loading = false; S.viewer.err = e.net ? 'Lagi offline, yang tampil gambar kecilnya dulu' : (e.message || 'Gambar penuh gagal dimuat'); render(); }
      });
    }
  }
  /* Zoom gambar: cubit 2 jari, geser 1 jari kalau udah diperbesar, ketuk 2x buat perbesar/balik. */
  function pasangZoom() {
    const box = document.getElementById('vimg');
    const img = box && box.querySelector('img');
    if (!img || !S.viewer) return;
    const z = S.viewer.zs || (S.viewer.zs = { s: 1, x: 0, y: 0 });
    const jari = new Map();
    let awal = null, tapT = 0, tapX = 0, tapY = 0;
    const pas = function () {
      const w = img.offsetWidth * z.s, h = img.offsetHeight * z.s;
      const mx = Math.max(0, (w - box.clientWidth) / 2), my = Math.max(0, (h - box.clientHeight) / 2);
      z.x = Math.max(-mx, Math.min(mx, z.x)); z.y = Math.max(-my, Math.min(my, z.y));
      if (z.s <= 1.01) { z.s = 1; z.x = 0; z.y = 0; }
    };
    const terap = function (halus) {
      img.style.transition = halus ? 'transform .2s ease' : 'none';
      img.style.transform = 'translate(' + z.x + 'px,' + z.y + 'px) scale(' + z.s + ')';
    };
    const tengah = function (e) { const r = box.getBoundingClientRect(); return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }; };
    terap(false);
    box.addEventListener('pointerdown', function (e) {
      try { box.setPointerCapture(e.pointerId); } catch (x) { /* */ }
      jari.set(e.pointerId, tengah(e));
      const p = Array.from(jari.values());
      if (p.length === 2) awal = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, c: { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }, s: z.s, x: z.x, y: z.y };
      else if (p.length === 1) awal = { geser: p[0], x: z.x, y: z.y };
    });
    box.addEventListener('pointermove', function (e) {
      if (!jari.has(e.pointerId)) return;
      jari.set(e.pointerId, tengah(e));
      const p = Array.from(jari.values());
      if (p.length === 2 && awal && awal.d) {
        const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const c = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        const s = Math.max(1, Math.min(5, awal.s * d / awal.d));
        z.x = c.x - (awal.c.x - awal.x) * (s / awal.s); z.y = c.y - (awal.c.y - awal.y) * (s / awal.s); z.s = s;
        terap(false);
      } else if (p.length === 1 && awal && awal.geser && z.s > 1) {
        z.x = awal.x + p[0].x - awal.geser.x; z.y = awal.y + p[0].y - awal.geser.y;
        terap(false);
      }
    });
    const lepas = function (e) {
      if (!jari.has(e.pointerId)) return;
      const t0 = jari.get(e.pointerId);
      jari.delete(e.pointerId);
      if (jari.size === 1) { const q = Array.from(jari.values())[0]; awal = { geser: q, x: z.x, y: z.y }; return; }
      if (jari.size) return;
      const gerak = awal && awal.geser ? Math.hypot(t0.x - awal.geser.x, t0.y - awal.geser.y) : 99;
      awal = null;
      if (e.type === 'pointerup' && gerak < 10) {
        const now = Date.now();
        if (now - tapT < 320 && Math.hypot(t0.x - tapX, t0.y - tapY) < 40) {
          if (z.s > 1) { z.s = 1; z.x = 0; z.y = 0; } else { z.s = 2.5; z.x = -t0.x * 1.5; z.y = -t0.y * 1.5; }
          tapT = 0; pas(); terap(true); return;
        }
        tapT = now; tapX = t0.x; tapY = t0.y;
      }
      pas(); terap(true);
    };
    box.addEventListener('pointerup', lepas);
    box.addEventListener('pointercancel', lepas);
  }
  function viewer() {
    const v = S.viewer;
    if (!v) return '';
    const st = v.status === 'ok' ? 'Terupload' : v.status === 'gagal' ? 'Gagal kirim' : v.status === 'kirim' ? 'Mengirim…' : 'Antre, belum terkirim';
    const cls = v.anim ? 'viewer vin' : 'viewer';
    v.anim = false;
    let h = '<div class="' + cls + '" role="dialog" aria-modal="true" aria-label="Lihat screenshot">';
    h += '<div class="vtop"><button class="vbtn" data-act="pvClose" aria-label="Tutup">' + ic('x', 22) + '</button><div class="grow col" style="gap:1px;min-width:0"><div class="t13 b ell">' + esc(v.name || (v.kind ? v.kind : 'Screenshot')) + '</div><div class="t11" style="opacity:.7">' + esc((v.kb ? v.kb + ' KB · ' : '') + st) + '</div></div></div>';
    h += '<div class="vimg" id="vimg">' + (v.src ? '<img src="' + esc(v.src) + '" alt="Screenshot" draggable="false">' : '<div class="t13" style="color:#fff;opacity:.7">Gambar belum ada di HP ini</div>') + '</div>';
    h += '<div class="vfoot">';
    if (v.loading) h += '<div class="vnote"><span class="spin"></span>Lagi ambil gambar asli dari Drive…</div>';
    else if (v.err) h += '<div class="vnote">' + esc(v.err) + '</div>';
    else h += '<div class="vnote">Cubit buat zoom, ketuk 2x buat perbesar/balik</div>';
    if (v.confirm) {
      h += '<div class="vconfirm"><div class="t14 b">Hapus screenshot ini?</div><div class="t12" style="opacity:.75">' + (v.id ? 'File di Drive ikut dibuang ke Sampah.' : 'Belum terkirim, langsung dihapus dari antrean.') + '</div><div class="row" style="gap:8px"><button class="vghost grow" data-act="pvNo">Batal</button><button class="vdanger grow" data-act="pvDelYes" ' + (v.busy ? 'disabled' : '') + '>' + (v.busy ? '<span class="spin"></span>' : 'Hapus') + '</button></div></div>';
    } else if (v.ro && v.id) {
      h += '<button class="pri" data-act="pvDl" ' + (FULL[v.id] && !v.busy ? '' : 'disabled') + '>' + (v.busy ? '<span class="spin"></span>' : ic('dl', 18) + 'Unduh gambar') + '</button>';
    } else if (v.status !== 'kirim' && !v.ro) {
      h += '<div class="row" style="gap:8px">';
      if (v.id || v.kind) h += '<button class="pri grow" data-act="pvReplace">' + ic('addimg', 18) + 'Ganti' + (v.kind ? ' ' + esc(v.kind) : '') + '</button>';
      h += '<button class="vghost' + (v.id || v.kind ? '' : ' grow') + '" data-act="pvDel">' + ic('trash', 18) + 'Hapus</button></div>';
    }
    h += '</div></div>';
    return h;
  }

  function dialogs() {
    if (S.viewer) return viewer();
    const dLtt = dlgLtt();
    if (dLtt) return dLtt;
    if (S.dialog === 'avatar') {
      const cur = S.avTmp != null ? S.avTmp : (S.pf && S.pf.avatar) || '';
      const nama = (S.pf && S.pf.nama) || (S.me && S.me.nama) || '';
      const keys = Object.keys(window.AVS || {});
      return '<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="Pilih avatar"><div class="t18 b">Pilih avatar</div><div class="avgrid" role="radiogroup">'
        + '<button role="radio" aria-checked="' + (cur === '') + '" aria-label="Inisial nama" class="' + (cur === '' ? 'on' : '') + '" data-act="avPick" data-arg="">' + esc(initials(nama)) + '</button>'
        + keys.map((k) => '<button role="radio" aria-checked="' + (cur === k) + '" aria-label="' + esc(window.AVS[k][0]) + '" class="' + (cur === k ? 'on' : '') + '" data-act="avPick" data-arg="' + k + '">' + window.AVS[k][1] + '</button>').join('')
        + '</div><div class="btns"><button class="btn-ghost" data-act="dlgClose">Batal</button><button class="btn-ok" data-act="avSave">Pakai</button></div></div></div>';
    }
    if (S.dialog === 'update' && S.upd) {
      const U = S.upd;
      return '<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="Ada versi baru PPL"><div class="icbox" style="background:var(--tint);color:var(--accent)">' + ic('dl', 22) + '</div><div class="t18 b">Ada versi baru PPL</div><div class="t13 muted">Versi ' + esc(U.latest) + ' (sekarang ' + esc(appVer()) + ')' + (U.required ? '. Update ini wajib dipasang.' : '') + '</div>'
        + (U.notes && U.notes.length ? '<div class="col" style="gap:4px"><div class="t12 b">Yang baru</div>' + U.notes.map((n) => '<div class="t13" style="display:flex;gap:6px"><span style="color:var(--accent)">•</span><span>' + esc(n) + '</span></div>').join('') + '</div>' : '')
        + '<div class="t11 muted">Pasang di atas app lama aja, data tetap aman.</div><div class="btns">' + (U.required ? '' : '<button class="btn-ghost" data-act="updLater">Nanti</button>') + '<button class="btn-ok" data-act="updGo">Update sekarang</button></div></div></div>';
    }
    if (S.dialog === 'exit') return '<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="Keluar dari PPL"><div class="icbox" style="background:var(--pink-t);color:var(--pink)">' + ic('out', 22) + '</div><div class="t18 b">Keluar dari PPL?</div><div class="t13 muted">Laporan dikit Ang, aja padu keluar-keluar saja!</div><div class="btns"><button class="btn-ghost" data-act="dlgClose">Batal</button><button class="btn-danger" data-act="exitApp">Keluar</button></div></div></div>';
    if (S.dialog === 'pmKurang' && S.pmKurang) return '<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="Isian belum lengkap"><div class="icbox" style="background:var(--warn-t);color:var(--warn)">' + ic('pen', 22) + '</div><div class="t18 b">' + esc(S.pmKurang.list.join(', ')) + ' belum diisi</div><div class="t13 muted">Di G-form kolom ini wajib, jadi nanti harus diisi manual di sana. Tetap buka G-form?</div><div class="btns"><button class="btn-ghost" data-act="dlgClose">Isi dulu</button><button class="btn-ghost" data-act="pmGformTetap" style="background:var(--accent);color:var(--ink)">Tetap buka</button></div></div></div>';
    if (S.dialog === 'logout') return '<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="Keluar dari akun"><div class="t18 b">Keluar dari akun?</div><div class="t13 muted">' + (S.queue.length ? 'Masih ada ' + S.queue.length + ' file yang belum terkirim. Kalau keluar sekarang, file itu ikut kehapus dari HP.' : 'Nanti harus masuk lagi pakai username dan password.') + '</div><div class="btns"><button class="btn-ghost" data-act="dlgClose">Batal</button><button class="btn-danger" data-act="logout">Keluar</button></div></div></div>';
    return '';
  }

  /* ================= Render ================= */
  const root = document.getElementById('app');
  let lastView = null, dlgTerakhir = null;
  /* ---------- Jangan ganti layar pas lagi diketuk / lagi ngetik ----------
     render() bikin ulang seluruh layar. Kalau itu kejadian pas jari lagi ngetuk kolom/centang,
     ketukannya nyasar ke elemen lama (fokus hilang, ketikan kebuang). Jadi render dari "latar"
     (sinkron, toast, thumbnail) ditunda sampai jari lepas & kolom isian ditinggal. */
  let jariTurun = false, jariT = null, tundaRender = false, paksaRender = false, pulihFokus = false, pindahKolom = false;
  function lagiNgetik() {
    const a = document.activeElement;
    return !!(a && a.tagName === 'INPUT' && root.contains(a) && a.dataset && (a.dataset.num || a.dataset.kun || a.dataset.pm || a.dataset.lt));
  }
  function lepasJari() {
    clearTimeout(jariT); jariTurun = false;
    if (tundaRender && !lagiNgetik()) render();
  }
  function patchTunda() {
    // Layar nggak diganti, tapi tanda simpan & toast tetap diperbarui di tempat
    root.querySelectorAll('[data-st]').forEach(function (el) { el.innerHTML = stHtml(el.dataset.st); });
    const app = root.querySelector('.app');
    let t = root.querySelector('.toast');
    if (S.toast) { if (!t && app) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); app.appendChild(t); } if (t) t.textContent = S.toast; } else if (t) t.remove();
  }
  root.addEventListener('pointerdown', function () { jariTurun = true; clearTimeout(jariT); jariT = setTimeout(lepasJari, 2500); }, true);
  root.addEventListener('pointerup', function () { clearTimeout(jariT); jariT = setTimeout(lepasJari, 450); }, true);
  root.addEventListener('pointercancel', function () { setTimeout(lepasJari, 0); }, true);
  root.addEventListener('click', function () { setTimeout(lepasJari, 0); }, true);
  root.addEventListener('focusout', function () { setTimeout(function () { if (tundaRender && !jariTurun && !lagiNgetik()) render(); }, 0); });
  function render(resetScroll) {
    if (isSuper() && S.token && ['today', 'eviden', 'evform', 'evsub', 'evlcs', 'history', 'histday', 'share'].indexOf(S.view) >= 0) {
      // Super Admin cuma mantau: layar laporan pribadi diganti Pantau se-kabupaten
      S.view = 'pantau'; S.hist = [];
      if (!S.pt.busy && !(S.pt.data && S.pt.data.super)) setTimeout(muatPantau, 0);
    }
    if (!paksaRender && lastView === S.view && S.view !== 'boot' && (jariTurun || pindahKolom || lagiNgetik())) { tundaRender = true; patchTunda(); return; }
    tundaRender = false;
    const V = { boot: () => art('dawn', 'bgfull'), landing: vLanding, login: vLogin, mustchange: vMustChange, today: vToday, history: vHistory, histday: vHistDay, eviden: vToday, evform: vEvForm, evsub: vEvSub, evlcs: vEvLcs, profile: vProfile, editprof: vEditProf, chpass: vChPass, storage: vStorage, share: vShare, rekap: vRekap, pantau: vPantau, pantaudet: vPantauDet, zips: vZips, lttrinci: vLttRinci, lttlampau: vLttLampau, lttawal: vLttAwal, pantaultt: vPantauLtt };
    const sc = root.querySelector('.scroll');
    const top = sc && !resetScroll && lastView === S.view ? sc.scrollTop : 0;
    const active = document.activeElement;
    const focusKey = active && active.dataset ? (active.dataset.bind || active.dataset.num || active.dataset.kun || active.dataset.pm || active.dataset.lt) : null;
    const sel = active && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
    const dl = root.querySelector('.dialog'), dlTop = dl ? dl.scrollTop : 0;
    root.innerHTML = '<div class="app' + (S.dark ? ' dark' : '') + '">' + (V[S.view] || vToday)() + dialogs() + (S.toast ? '<div class="toast" role="status">' + esc(S.toast) + '</div>' : '') + (!S.online && S.token ? '<div class="offline">Nggak ada sinyal. Centang & upload disimpan dulu, dikirim pas ada sinyal.</div>' : (S.srv && S.token ? '<div class="offline">' + esc(S.srv) + '. Dicoba kirim lagi otomatis.</div>' : (WEB && S.token && S.queue.some((x) => x.status === 'antre' || x.status === 'kirim') ? '<div class="offline" style="background:#93c5fd;color:#0b2545">Jangan tutup PPL dulu, ' + S.queue.filter((x) => x.status === 'antre' || x.status === 'kirim').length + ' file lagi dikirim…</div>' : ''))) + '</div>';
    const sc2 = root.querySelector('.scroll');
    if (sc2) sc2.scrollTop = top;
    if (S.dialog && S.dialog === dlgTerakhir) {
      // Dialog yang sama digambar ulang: jangan main animasi buka lagi (biar nggak kedip), posisi scroll tetap
      root.querySelectorAll('.scrim,.dialog').forEach(function (e) { e.style.animation = 'none'; });
      const dl2 = root.querySelector('.dialog'); if (dl2) dl2.scrollTop = dlTop;
    }
    dlgTerakhir = S.dialog || null;
    lastView = S.view;
    if (Object.keys(perluThumb).length) { clearTimeout(thumbT); thumbT = setTimeout(ambilThumbs, 400); }
    if (S.viewer) pasangZoom();
    if (focusKey) {
      const el = root.querySelector('[data-bind="' + focusKey + '"],[data-num="' + focusKey + '"],[data-kun="' + focusKey + '"],[data-pm="' + focusKey + '"],[data-lt="' + focusKey + '"]');
      if (el) { pulihFokus = true; el.focus(); pulihFokus = false; if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* select */ } }
    }
    aturEnter();
  }

  /* ================= Events ================= */
  const ACT = {
    back: back,
    tab: (v) => { S.pf = null; S.reorder = false; if (v === 'today') S.dayOff = 0; go(v); if (v === 'pantau') muatPantau(); if (v === 'history') muatRiwayat(false); },
    toLogin: () => { bangunin(); go('login'); },
    eye: () => { S.login.show = !S.login.show; render(); },
    remember: () => { S.login.remember = !S.login.remember; render(); },
    pwShow: () => { S.pw.show = !S.pw.show; render(); },
    pwForced: () => doChangePw(true),
    pwSave: () => doChangePw(false),
    check: () => toast('Centang keisi sendiri kalau eviden-nya udah diupload'),
    simpanIsi: simpanIsi,
    open: (u) => { try { N.open(u); } catch (e) { window.open(u, '_blank'); } },
    history: () => { go('history'); muatRiwayat(false); },
    hmRetry: () => muatRiwayat(true),
    histday: (d) => { S.histDate = d; go('histday'); },
    day: (i) => { S.dayOff = Number(i); render(); },
    evOpen: (n) => { S.evForm = n; S.evSub = null; S.ltW = 0; go('evform'); },
    evSub: (s) => { S.evSub = s; S.ltW = 0; const f = forms().find((x) => x.name === S.evForm); go(f && f.type === 'LCS' ? 'evlcs' : 'evsub'); },
    pick: () => { const f = forms().find((x) => x.name === S.evForm); if (f) pickAndQueue(f, S.view === 'evsub' ? S.evSub : '', '', true); },
    pickKind: (k) => { const f = forms().find((x) => x.name === S.evForm); if (f) pickAndQueue(f, S.evSub, k, false); },
    ltw: (i) => { S.ltW = Number(i); render(); },
    pickKun: (n) => { const f = forms().find((x) => x.name === S.evForm); if (f) pickAndQueue(f, 'Kunjungan ' + n, '', true); },
    kunTambah: () => { const d = addDays(today(), -S.dayOff); S.kunTambah[d] = (S.kunTambah[d] || 0) + 1; render(); },
    kunHapus: (n) => {
      const d = addDays(today(), -S.dayOff);
      const ada = kunjunganTgl(d)[n];
      delete S.kunEdit[d + '|' + n];
      S.ops = S.ops.filter((o) => !(o.action === 'kunjungan' && o.date === d && Number(o.no) === Number(n)));
      if (ada && (S.data.kunjungan || []).some((k) => k.date === d && Number(k.no) === Number(n))) S.ops.push({ action: 'hapusKunjungan', date: d, no: Number(n) });
      else if (S.kunTambah[d]) S.kunTambah[d]--;
      S.data.kunjungan = (S.data.kunjungan || []).filter((k) => !(k.date === d && Number(k.no) === Number(n)));
      persist(); flush(); render(); toast('Kunjungan ' + n + ' dihapus');
    },
    lcsTambah: () => { const d = addDays(today(), -S.dayOff); const f = forms().find((x) => x.name === S.evForm); if (!f) return; simpanLcsN(d, lcsSlots(d, f).list.length + 1); render(); },
    lcsKurang: () => { const d = addDays(today(), -S.dayOff); const f = forms().find((x) => x.name === S.evForm); if (!f) return; const L = lcsSlots(d, f); if (L.list.length > 1 && L.list.length > L.maxPakai) { simpanLcsN(d, L.list.length - 1); render(); } },
    pickPm: (n) => { const f = forms().find((x) => x.name === S.evForm); if (f) pickAndQueue(f, 'PMAAS ' + n, '', true); },
    pmBuka: (n) => { const d = addDays(today(), -S.dayOff); const a = document.activeElement; if (a && a.blur) a.blur(); S.pmBuka[d] = n ? Number(n) : null; render(); },
    pmPilih: (arg, el) => {
      // Ketuk pilihan hama/penyakit: langsung kesimpan, layar nggak digambar ulang
      const p = arg.split('|'), d = addDays(today(), -S.dayOff), n = p[0], fld = p[1], v = p.slice(2).join('|');
      const cur = (pmaasTgl(d)[n] || {})[fld] || '';
      let L = String(cur).split(',').map((x) => x.trim()).filter(String);
      L = L.indexOf(v) >= 0 ? L.filter((x) => x !== v) : L.concat([v]);
      editPm(d, n, fld, L.join(', ')); commitPm(d, n, true);
      if (el) { el.classList.toggle('on'); el.setAttribute('aria-pressed', String(el.classList.contains('on'))); }
      patchTunda();
    },
    pmYT: (arg, el) => {
      const p = arg.split('|'), d = addDays(today(), -S.dayOff);
      editPm(d, p[0], p[1], p[2]); commitPm(d, p[0], true);
      if (el) el.parentNode.querySelectorAll('button').forEach((b) => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
      patchTunda();
    },
    pmGform: (n, el, yakin) => {
      const d = addDays(today(), -S.dayOff), f = forms().find((x) => x.type === 'PMAAS');
      if (!f) return;
      const a = document.activeElement; if (a && root.contains(a) && a.blur) a.blur();
      if (S.pmEdit[d + '|' + n]) commitPm(d, n, true);
      if (!yakin) {
        // Kolom wajib di G-form yang masih kosong: tanya dulu sebelum dibuka
        const k = pmaasTgl(d)[n] || {};
        const kurang = [['kec', 'Kecamatan'], ['desa', 'Desa'], ['poktan', 'Nama kelompok tani'], ['petani', 'Nama petani']]
          .filter((x) => !String(k[x[0]] || (x[0] === 'kec' && S.me && (S.me.kec || S.me.bpp)) || '').trim()).map((x) => x[1]);
        if (kurang.length) { S.pmKurang = { n: n, list: kurang }; S.dialog = 'pmKurang'; render(); return; }
      }
      if (S.dialog === 'pmKurang') S.dialog = null;
      if (!f.link) { toast('Link G-form belum diisi admin di Sheet'); return; }
      const g = pmGformUrl(f, pmaasTgl(d)[n] || {});
      if (!g.isi) toast('Kode G-form belum disiapin admin, jadi form-nya kebuka kosong dulu');
      ACT.open(g.url);
      render();
    },
    pmTambah: () => { const d = addDays(today(), -S.dayOff); const f = forms().find((x) => x.type === 'PMAAS'); S.pmTambah[d] = (S.pmTambah[d] || 0) + 1; const L = pmNos(d, f); S.pmBuka[d] = L[L.length - 1]; render(); },
    pmHapus: (n) => {
      const d = addDays(today(), -S.dayOff);
      const ada = pmaasTgl(d)[n];
      delete S.pmEdit[d + '|' + n];
      S.ops = S.ops.filter((o) => !(o.action === 'pmaas' && o.date === d && Number(o.no) === Number(n)));
      if (ada && (S.data.pmaas || []).some((k) => k.date === d && Number(k.no) === Number(n))) S.ops.push({ action: 'hapusPmaas', date: d, no: Number(n) });
      else if (S.pmTambah[d]) S.pmTambah[d]--;
      S.data.pmaas = (S.data.pmaas || []).filter((k) => !(k.date === d && Number(k.no) === Number(n)));
      persist(); flush(); render(); toast('Petani ' + n + ' dihapus');
    },
    suara: () => { S.suara = !S.suara; save('suara', S.suara); render(); if (S.suara) bunyiPembuka(); },
    editprof: () => { S.pf = null; S.pfErr = ''; go('editprof'); },
    pfSave: saveProfile,
    chpass: () => { S.pw = { old: '', n1: '', n2: '', err: '', busy: false, show: false }; go('chpass'); },
    storage: () => go('storage'),
    notif: () => {
      let r = '';
      try { r = N.testNotif ? N.testNotif() : (N.askNotif(), 'asked'); } catch (e) { r = ''; }
      if (r === 'asked') toast('Pilih \u201cIzinkan\u201d dulu, terus tap Tes notifikasi lagi ya');
      else if (r === 'settings') toast('Notifikasi PPL lagi mati. Nyalain dulu di setelan yang kebuka ya');
      else if (r === 'sent') toast('Notif tes dikirim. Tunggu 1 menit lagi buat tes alarm. Kalau nggak muncul, cek setelan baterai');
      else toast('Tes notifikasi cuma jalan di app HP');
    },
    retry: () => { S.queue.forEach((x) => { if (x.status === 'gagal') { x.status = 'antre'; x.err = ''; } }); persist(); flush(); toast('Lagi dicoba kirim…'); },
    qDel: (id) => { const x = S.queue.find((q) => q.qid === id); if (x) { try { N.remove(x.file); } catch (e) { /* */ } } S.queue = S.queue.filter((q) => q.qid !== id); persist(); render(); },
    logoutAsk: () => { S.dialog = 'logout'; render(); },
    logout: () => { S.queue.forEach((x) => { try { N.remove(x.file); } catch (e) { /* */ } }); api('logout').catch(function () { /* */ }); forceLogout(''); },
    dlgClose: () => { S.dialog = null; render(); },
    pmGformTetap: () => { const n = S.pmKurang && S.pmKurang.n; S.dialog = null; if (n) ACT.pmGform(n, null, true); },
    pv: openViewer,
    pvClose: () => { S.viewer = null; render(); },
    pvDl: () => {
      const v = S.viewer;
      if (!v || !v.id || !FULL[v.id] || v.busy) return;
      if (!N.saveFile) return toast('Unduh cuma bisa di app HP');
      const b64 = FULL[v.id].split(',')[1];
      v.busy = true; render();
      nativeCall(function (id) { N.saveFile(id, v.name || 'eviden.jpg', 'image/jpeg', b64); }, 60000).then(function (r) {
        v.busy = false;
        toast(r && r.ok ? 'Tersimpan di ' + (r.folder || 'Download') : (r && r.err) || 'Gagal nyimpen gambar');
      });
    },

    pvReplace: () => {
      const v = S.viewer; if (!v) return;
      const f = forms().find((x) => x.name === v.form); S.viewer = null; render();
      if (!f) return;
      if (v.kind) pickAndQueue(f, v.sub, v.kind, false, '', v.date);
      else pickAndQueue(f, v.sub, '', false, v.id, v.date);
    },
    pvDel: () => { if (S.viewer) { S.viewer.confirm = true; render(); } },
    pvNo: () => { if (S.viewer) { S.viewer.confirm = false; render(); } },
    pvDelYes: () => {
      const v = S.viewer; if (!v || v.busy) return;
      if (v.qid) { ACT.qDel(v.qid); S.viewer = null; render(); return toast('Dihapus dari antrean'); }
      v.busy = true; render();
      api('hapusEviden', { id: v.id }).then(function () {
        S.data.eviden = S.data.eviden.filter((e) => e.id !== v.id);
        delete FULL[v.id];
        S.viewer = null; render(); toast('Screenshot dihapus');
      }, function (e) {
        v.busy = false; v.confirm = false;
        v.err = e.net && !e.server ? 'Butuh internet buat hapus, coba lagi pas ada sinyal' : e.message;
        render();
      });
    },
    exitApp: () => { S.dialog = null; render(); try { N.exit(); } catch (e) { /* */ } },
    shForm: (n) => { S.shForm = n; S.shSub = ''; S.shKind = ''; render(); },
    shSub: (s) => { S.shSub = s; render(); },
    shKind: (k) => { S.shKind = k; render(); },
    shDay: (i) => { S.shDay = Number(i); render(); },
    shSend: sendShared,
    // atur urutan form
    ordUp: (n) => geserForm(n, -1),
    ordDown: (n) => geserForm(n, 1),
    ordDone: () => { S.reorder = false; render(); toast('Urutan form disimpan di HP ini'); },
    // rekap
    rekapSaya: () => bukaRekap('saya'),
    rekapBpp: () => bukaRekap('bpp'),
    rekapSemua: () => bukaRekap('semua'),
    rekapBppIni: () => bukaRekap('bpp', S.pt.bpp),
    ptBpp: (b) => { S.pt.bpp = b || ''; render(true); if (!(S.ptl && S.ptl.bpp === S.pt.bpp && S.ptl.data)) muatPtl(S.pt.bpp); },
    rkQuick: (k) => { const p = rkPeriode(k); S.rk.from = p[0]; S.rk.to = p[1]; S.rk.quick = k; muatRekap(); },
    rkLoad: () => { S.rk.quick = ''; muatRekap(); },
    rkSave: simpanRekap,
    rkOpen: () => { const r = S.rk && S.rk.saved; if (r && r.uri && !(N.openFile && N.openFile(r.uri, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))) toast('Belum ada aplikasi buat buka Excel. Coba pasang WPS atau Google Sheets'); },
    // pantau
    pantau: () => { go('pantau'); muatPantau(); },
    ptDay: (i) => { S.pt.dayOff = Number(i); muatPantau(); },
    ptLoad: muatPantau,
    ptOpen: bukaAnggota,
    // eviden bulanan
    zips: () => { go('zips'); muatZips(); },
    zipDl: unduhZip,
    zipOpen: (id) => { const d = S.dl[id]; if (d && d.uri && !(N.openFile && N.openFile(d.uri, 'application/zip'))) toast('Buka lewat aplikasi File / Pengelola file, folder Download/PPL'); },
    // tampilan
    dark: () => { S.dark = !S.dark; save('dark', S.dark); try { N.theme(S.dark); } catch (e) { /* */ } render(); },
    avOpen: () => { S.avTmp = (S.pf && S.pf.avatar) || ''; S.dialog = 'avatar'; render(); },
    avPick: (k) => {
      // Cuma pindahin tanda pilihan, nggak gambar ulang layar (biar dialog nggak kedip)
      S.avTmp = k || '';
      root.querySelectorAll('[data-act="avPick"]').forEach(function (b) { const on = (b.dataset.arg || '') === S.avTmp; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    },
    avSave: () => { if (S.pf) S.pf.avatar = S.avTmp || ''; S.dialog = null; render(); toast('Avatar diganti. Pencet Simpan biar tersimpan'); },
    // update
    cekUpdate: () => { toast('Ngecek update…'); refreshAll().then(function () { if (S.dialog !== 'update') cekUpdate(true); }); },
    updLater: () => { S.updLater = true; S.dialog = null; render(); },
    updGo: () => { const u = S.upd && S.upd.url; if (u) ACT.open(u); else toast('Link unduh belum diisi admin'); },
  };
  function geserForm(name, arah) {
    const urut = formsUrut().map((f) => f.name);
    const i = urut.indexOf(name), j = i + arah;
    if (i < 0 || j < 0 || j >= urut.length) return;
    urut.splice(j, 0, urut.splice(i, 1)[0]);
    S.order = urut; save('order', urut); render();
  }
  // Tahan kartu form ±0,6 detik buat masuk mode atur urutan
  let tahanT = null;
  root.addEventListener('pointerdown', function (e) {
    const card = e.target.closest && e.target.closest('[data-hold]');
    if (!card || S.reorder || e.target.closest('button')) return;
    clearTimeout(tahanT);
    tahanT = setTimeout(function () { S.reorder = true; try { navigator.vibrate && navigator.vibrate(30); } catch (x) { /* */ } render(); }, 600);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { root.addEventListener(ev, function () { clearTimeout(tahanT); }); });
  root.addEventListener('scroll', function () { clearTimeout(tahanT); }, true);
  root.addEventListener('click', function (e) {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    e.preventDefault();
    const fn = ACT[el.dataset.act];
    if (fn) { paksaRender = true; try { fn(el.dataset.arg, el); } finally { paksaRender = false; } }
  });
  Object.assign(ACT, ACT_LTT);
  root.addEventListener('submit', function (e) {
    e.preventDefault();
    if (e.target.dataset.form === 'login') doLogin();
  });
  root.addEventListener('input', function (e) {
    const el = e.target;
    el._diketik = true; el._pilih = false; // udah mulai ngetik: jangan diblok-semua lagi
    if (el.dataset.cari) {
      S.pt.q = el.value;
      const box = root.querySelector('#ptHasil');
      if (box && S.pt.data && S.pt.data.super) box.innerHTML = ptHasil(S.pt.data);
      return;
    }
    if (el.dataset.bind) {
      const p = el.dataset.bind.split('.');
      const obj = p[0] === 'login' ? S.login : p[0] === 'pw' ? S.pw : p[0] === 'pf' ? S.pf : p[0] === 'rk' ? S.rk : null;
      if (obj) obj[p[1]] = el.value;
      if (p[0] === 'rk' && S.rk) S.rk.quick = '';
    } else if (el.dataset.num) {
      const p = el.dataset.num.split('|');
      saveNum(p[0], p[1], p[2], Number(p[3]), el.value);
    } else if (el.dataset.kun) {
      const p = el.dataset.kun.split('|');
      editKun(p[0], p[1], p[2], el.value);
    } else if (el.dataset.pm) {
      const p = el.dataset.pm.split('|');
      editPm(p[0], p[1], p[2], el.value);
    } else if (el.dataset.lt) {
      const p = el.dataset.lt.split('|');
      editLt(p[0], p[1], p[2], el.value);
      if (p[0] === 'a') root.querySelectorAll('[data-st^="L~"]').forEach((t) => { t.innerHTML = stHtml(t.dataset.st); });
    } else if (el.dataset.ltsampai) {
      if (S.ltA) { S.ltA.sampai = el.value; S.ltA.dirty = true; }
      root.querySelectorAll('[data-st^="L~"]').forEach((t) => { t.innerHTML = stHtml(t.dataset.st); });
    }
    if (el.dataset.num || el.dataset.kun || el.dataset.pm || el.dataset.lt) { const c = el.closest('.card'); const t = c && c.querySelector('[data-st]'); if (t) t.innerHTML = stHtml(t.dataset.st); }
  });
  root.addEventListener('keydown', function (e) {
    const el = e.target;
    if (e.key !== 'Enter' || el.tagName !== 'INPUT' || !el.dataset || !(el.dataset.num || el.dataset.kun || el.dataset.pm || el.dataset.lt)) return;
    e.preventDefault();
    const L = kolomIsian(), nx = L[L.indexOf(el) + 1];
    if (nx) { pindahKolom = true; try { nx.focus(); } finally { pindahKolom = false; } if (!nx.dataset.num && !nx.dataset.lt && !/\|peserta$/.test(nx.dataset.kun || '')) try { const L2 = nx.value.length; nx.setSelectionRange(L2, L2); } catch (x) { /* */ } try { nx.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (x) { /* */ } }
    else el.blur();
  });
  // Kolom angka isinya 0: pas diketuk, 0-nya hilang biar tinggal ketik. Kalau dibiarkan kosong, nanti tersimpan 0 lagi.
  root.addEventListener('focusin', function (e) {
    const el = e.target;
    if (pulihFokus || !el.dataset || !(el.dataset.num || (el.dataset.lt && el.tagName === 'INPUT') || (el.dataset.kun && /\|peserta$/.test(el.dataset.kun))) || el.readOnly) return;
    el._diketik = false;
    if (el.value === '0') el.value = '';
    else { el._pilih = true; setTimeout(function () { if (!el._diketik) try { el.select(); } catch (x) { /* */ } }, 0); }
  });
  root.addEventListener('click', function (e) {
    const el = e.target;
    if (el && el._pilih) { el._pilih = false; try { el.select(); } catch (x) { /* */ } }
  });
  root.addEventListener('change', function (e) {
    const el = e.target;
    if (el.dataset.bind && el.tagName === 'SELECT') { const p = el.dataset.bind.split('.'); if (p[0] === 'pf') S.pf[p[1]] = el.value; }
    if (el.dataset.ptmt && S.ptl) { S.ptl.mt = el.value; muatPtl(S.ptl.bpp); }
    if (el.dataset.num) { const p = el.dataset.num.split('|'); commitNum(p[0], p[1], p[2]); }
    if (el.dataset.kun) { const p = el.dataset.kun.split('|'); if (el.tagName === 'SELECT') editKun(p[0], p[1], p[2], el.value); commitKun(p[0], p[1]); }
    if (el.dataset.pm) { const p = el.dataset.pm.split('|'); if (el.tagName === 'SELECT') editPm(p[0], p[1], p[2], el.value); commitPm(p[0], p[1]); }
    if (el.dataset.lt) {
      const p = el.dataset.lt.split('|');
      if (el.tagName === 'SELECT') editLt(p[0], p[1], p[2], el.value);
      if (p[0] === 'h') commitLtt(p[1], el.tagName !== 'SELECT'); else if (el.tagName === 'SELECT') render();
    }
  });

  /* ================= Boot ================= */
  if (WEB) window.addEventListener('beforeunload', function (e) { if (S.queue.some((x) => x.status === 'antre' || x.status === 'kirim')) { e.preventDefault(); e.returnValue = ''; } });
  window.__buka = function () {
    let b = '';
    try { b = N.takeBuka ? N.takeBuka() : ''; } catch (e) { b = ''; }
    if (!b || !S.token) return;
    if (b === 'pantau' && isAdmin()) { S.pt.dayOff = 0; S.hist = []; go('pantau'); muatPantau(); }
    else if (b === 'zips') { S.hist = []; S.view = 'profile'; go('zips'); muatZips(); }
  };
  /* ---------- Layar pembuka: logo + PPL + DS . AL, tampil selama data diambil ---------- */
  let splashEl = null, splashT0 = 0;
  function bunyiPembuka() {
    if (WEB) return;
    try { if (N.bunyi) return N.bunyi(); } catch (e) { /* app lama */ }
    try { const a = new Audio('towewew.mp3'); a.volume = 0.8; const pr = a.play(); if (pr && pr.catch) pr.catch(function () { /* diblok */ }); } catch (e) { /* */ }
  }
  function splashMulai() {
    if (!window.PPL_LOGO || !document.body) return;
    splashEl = document.createElement('div');
    splashEl.id = 'splash';
    if (S.dark) splashEl.className = 'dark';
    splashEl.setAttribute('role', 'status');
    splashEl.setAttribute('aria-label', 'Memuat PPL');
    splashEl.innerHTML = '<div class="sic">' + window.PPL_LOGO + '</div><div class="stt"><h1><span>P</span><span>P</span><span>L</span></h1><p>Planga Plongo Laporan</p></div><div class="sdots"><i></i><i></i><i></i></div><div class="scr">DS . AL</div>';
    document.body.appendChild(splashEl);
    splashT0 = Date.now();
    if (S.suara) bunyiPembuka();
  }
  function splashSelesai() {
    if (!splashEl) return;
    const el = splashEl;
    splashEl = null;
    setTimeout(function () {
      const ikon = el.querySelector('.sic');
      const tujuan = root.querySelector('.logo');
      if (ikon) {
        const a = ikon.getBoundingClientRect();
        ikon.style.animation = 'none'; ikon.style.opacity = '1'; ikon.style.transform = 'none';
        void ikon.offsetWidth;
        ikon.style.transition = 'transform .7s cubic-bezier(.65,0,.25,1), border-radius .7s, box-shadow .7s';
        if (tujuan) {
          const b = tujuan.getBoundingClientRect();
          const sc = b.width / a.width;
          ikon.style.transform = 'translate(' + Math.round(b.left + b.width / 2 - (a.left + a.width / 2)) + 'px,' + Math.round(b.top + b.height / 2 - (a.top + a.height / 2)) + 'px) scale(' + sc.toFixed(3) + ')';
          ikon.style.borderRadius = Math.round(18 / sc) + 'px';
        } else {
          ikon.style.transform = 'translateY(-60px) scale(.8)';
        }
      }
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1100);
    }, Math.max(0, 2300 - (Date.now() - splashT0)));
  }
  function boot() {
    try { if (S.dark) N.theme(true); } catch (e) { /* */ }
    splashMulai();
    if (S.token && S.me) {
      S.view = 'today';
      render(true);
      // Layar pembuka nunggu data server, tapi paling lama 8 detik (sinyal jelek tetap bisa kerja pakai data di HP)
      const batas = setTimeout(splashSelesai, 8000);
      refreshAll().then(function () { clearTimeout(batas); splashSelesai(); flush(); });
      takeShared();
      window.__buka();
    } else {
      S.view = 'landing';
      render(true);
      bangunin();
      splashSelesai();
    }
  }
  boot();
})();

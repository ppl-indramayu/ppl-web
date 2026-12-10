/* PPL versi web: pengganti jembatan Android, dipakai di iPhone (Safari), Chrome, dan laptop. */
(function () {
  'use strict';
  if (window.PPLNative) return;

  const API_URL = window.PPL_API || 'https://script.google.com/macros/s/AKfycbwXtCrcNgGfbIeBz05clgwzae67tAiolq3KIpuMhCljKn-4JBYOivvxl5a9of7YgUVH/exec';
  const VERSI = '1.2.2-web';
  const MAX_SIDE = 1280, Q_FOTO = 0.72, Q_SS = 0.65, THUMB = 320;

  const enc = new TextEncoder();
  function b64(str) {
    const u8 = enc.encode(str);
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const balas = (id, obj) => window.__resp(id, b64(typeof obj === 'string' ? obj : JSON.stringify(obj)));

  /* ---------- Penyimpanan file antrean (IndexedDB) ---------- */
  let dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res, rej) {
      const r = indexedDB.open('ppl', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbP;
  }
  function idb(mode, fn) {
    return db().then((d) => new Promise(function (res, rej) {
      const tx = d.transaction('files', mode);
      const st = tx.objectStore('files');
      const req = fn(st);
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
    }));
  }
  const simpanBlob = (k, b) => idb('readwrite', (st) => st.put(b, k));
  const ambilBlob = (k) => idb('readonly', (st) => st.get(k));
  const hapusBlob = (k) => idb('readwrite', (st) => st.delete(k));
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* */ }

  /* ---------- Jaringan ---------- */
  function kirim(body) {
    return fetch(API_URL, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', cache: 'no-store' })
      .then(function (r) {
        return r.text().then(function (t) {
          if (!r.ok || t.trim().charAt(0) !== '{') return JSON.stringify({ ok: false, net: true, server: true, err: 'Server lagi bermasalah (kode ' + r.status + ')' });
          return t;
        });
      }, function () {
        return JSON.stringify({ ok: false, net: true, err: navigator.onLine ? 'Gagal menghubungi server' : 'Nggak ada internet' });
      });
  }
  function kirimUlang(body) {
    // koneksi putus sekali dicoba lagi
    return kirim(body).then(function (t) {
      if (t.indexOf('"net":true') >= 0 && t.indexOf('"server":true') < 0 && navigator.onLine) return new Promise((r) => setTimeout(r, 1500)).then(() => kirim(body));
      return t;
    });
  }
  function keBase64(blob) {
    return new Promise(function (res, rej) {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(',')[1] || '');
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(blob);
    });
  }

  /* ---------- Kompres gambar ---------- */
  function muatGambar(file) {
    return new Promise(function (res, rej) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { res({ img: img, url: url }); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('gambar rusak')); };
      img.src = url;
    });
  }
  function keKanvas(img, maxSide) {
    const w = img.naturalWidth, h = img.naturalHeight;
    const s = Math.min(1, maxSide / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s));
    c.height = Math.max(1, Math.round(h * s));
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  const keBlob = (c, q) => new Promise((res) => c.toBlob(res, 'image/jpeg', q));
  let modeFoto = false;
  function prosesFile(file, foto) {
    return muatGambar(file).then(function (m) {
      const besar = keKanvas(m.img, MAX_SIDE);
      const kecil = keKanvas(m.img, THUMB);
      URL.revokeObjectURL(m.url);
      return keBlob(besar, foto ? Q_FOTO : Q_SS).then(function (blob) {
        const key = 'f' + Date.now() + Math.random().toString(36).slice(2, 8);
        return simpanBlob(key, blob).then(() => ({ file: key, thumb: kecil.toDataURL('image/jpeg', 0.7), kb: Math.max(1, Math.round(blob.size / 1024)) }));
      });
    });
  }

  /* ---------- Unduh file ---------- */
  function unduh(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); }, 1000);
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    return url;
  }
  function dariBase64(s, mime) {
    const bin = atob(s);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: mime });
  }

  /* ---------- Layar tetap nyala selama kirim ---------- */
  let kunciLayar = null;
  function jagaLayar(nyala) {
    try {
      if (nyala && !kunciLayar && navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { kunciLayar = l; l.addEventListener('release', () => { kunciLayar = null; }); }, () => {});
      if (!nyala && kunciLayar) { kunciLayar.release(); kunciLayar = null; }
    } catch (e) { /* tidak didukung */ }
  }

  window.PPLNative = {
    isWeb: true,
    post: (id, body) => { kirimUlang(body).then((t) => balas(id, t)); },
    upload: function (id, file, meta) {
      ambilBlob(file).then(function (blob) {
        if (!blob) return balas(id, { ok: false, net: false, err: 'File di HP tidak ditemukan, pilih ulang ya' });
        return keBase64(blob).then(function (data) {
          const m = JSON.parse(meta);
          m.data = data;
          return kirimUlang(JSON.stringify(m)).then((t) => balas(id, t));
        });
      }).catch(() => balas(id, { ok: false, net: false, err: 'File di HP tidak terbaca, pilih ulang ya' }));
    },
    pickMode: (m) => { modeFoto = m === 'foto'; },
    pick: function (id, multiple) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = !!multiple;
      inp.style.display = 'none';
      document.body.appendChild(inp);
      const foto = modeFoto;
      let selesai = false;
      const kirimBalik = (list) => { if (selesai) return; selesai = true; inp.remove(); window.__picked(id, JSON.stringify(list)); };
      inp.onchange = function () {
        const files = Array.from(inp.files || []).slice(0, 20);
        Promise.all(files.map((f) => prosesFile(f, foto).catch(() => null))).then((l) => kirimBalik(l.filter(Boolean)));
      };
      // dibatalkan: browser baru tahu saat halaman fokus lagi
      window.addEventListener('focus', function cek() { window.removeEventListener('focus', cek); setTimeout(() => { if (!inp.files || !inp.files.length) kirimBalik([]); }, 1500); });
      inp.click();
    },
    recompress: function (id, filesJson) {
      const keys = JSON.parse(filesJson || '[]');
      Promise.all(keys.map(function (k) {
        return ambilBlob(k).then((b) => (b ? muatGambar(b) : null)).then(function (m) {
          if (!m) return { file: k, kb: -1 };
          const c = keKanvas(m.img, MAX_SIDE);
          URL.revokeObjectURL(m.url);
          return keBlob(c, Q_SS).then((nb) => simpanBlob(k, nb).then(() => ({ file: k, kb: Math.max(1, Math.round(nb.size / 1024)) })));
        }).catch(() => ({ file: k, kb: -1 }));
      })).then((out) => balas(id, out));
    },
    remove: (k) => { hapusBlob(k).catch(() => {}); },
    open: (u) => { if (/^https?:\/\//.test(u)) window.open(u, '_blank', 'noopener'); },
    reminders: () => {},
    exit: () => {},
    version: () => VERSI,
    askNotif: () => {},
    testNotif: () => 'web',
    exactOk: () => false,
    takeShared: () => '[]',
    takeBuka: () => '',
    keepAwake: jagaLayar,
    theme: function (dark) {
      const m = document.querySelector('meta[name=theme-color]');
      if (m) m.setAttribute('content', dark ? '#0f0c18' : '#cfe4c0');
    },
    saveFile: function (id, name, mime, data) {
      try {
        const url = unduh(dariBase64(data, mime), name);
        setTimeout(() => balas(id, { ok: true, uri: url, folder: 'folder unduhan browser' }), 300);
      } catch (e) {
        balas(id, { ok: false, err: 'Gagal nyimpen file' });
      }
    },
    openFile: (u) => { try { window.open(u, '_blank'); return true; } catch (e) { return false; } },
    downloadZip: function (id, metaJson) {
      const m = JSON.parse(metaJson);
      const potong = [];
      let parts = Math.max(1, m.parts || 1);
      const langkah = function (part) {
        if (part >= parts) {
          const url = unduh(new Blob(potong, { type: 'application/zip' }), m.name);
          return balas(id, { ok: true, uri: url, folder: 'folder unduhan browser' });
        }
        return kirimUlang(JSON.stringify({ action: 'zipPart', token: m.token, id: m.id, part: part })).then(function (t) {
          const r = JSON.parse(t);
          if (!r.ok) return balas(id, r);
          parts = Math.max(1, r.parts || parts);
          potong.push(dariBase64(r.data, 'application/zip'));
          if (window.__dl) window.__dl(id, part + 1, parts);
          return langkah(part + 1);
        });
      };
      jagaLayar(true);
      langkah(0).catch(() => balas(id, { ok: false, net: true, err: 'Unduhan putus, coba lagi pas sinyal bagus' })).then(() => jagaLayar(false));
    },
  };

  // Tombol kembali browser/HP: diarahkan ke tombol kembali di dalam app
  try {
    history.pushState({ ppl: 1 }, '');
    window.addEventListener('popstate', function () {
      history.pushState({ ppl: 1 }, '');
      if (window.pplBack) window.pplBack();
    });
  } catch (e) { /* */ }

  // App jalan walau sinyal hilang (tampilan disimpan di HP)
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();

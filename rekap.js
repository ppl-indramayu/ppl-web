/* Rekap angka LTT/KCD: ringkasan buat layar + isi file Excel. Tanggal yang kosong dihitung 0. */
(function () {
  'use strict';

  const pad = (n) => ('0' + n).slice(-2);
  const dmy = (s) => s.split('-').reverse().join('-');
  // Rekap se-kabupaten (Super Admin) dapat kolom BPP tambahan
  const kolNama = (data) => (data.kab ? ['Nama', 'NIP', 'BPP'] : ['Nama', 'NIP']);
  const isiNama = (data, ag, user) => { const r = [ag.nama || user || '', ag.nip || '']; if (data.kab) r.push(ag.bpp || ''); return r; };
  const lebarNama = (data) => (data.kab ? [24, 21, 18] : [24, 21]);
  const lblBpp = (data) => (data.kab ? ' · Se-kabupaten' : ' · BPP ' + (data.bpp || ''));
  function tanggal(from, to) {
    const out = [];
    const p = from.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2]);
    for (let i = 0; i < 400; i++) {
      const s = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      if (s > to) break;
      out.push(s);
      d.setDate(d.getDate() + 1);
    }
    return out;
  }
  // Kolom "Jumlah Anggota ..." pakai angka terakhir yang diisi, bukan dijumlah
  const pakaiTerakhir = (nama) => /anggota/i.test(nama);
  const r4 = (n) => Math.round(n * 10000) / 10000;
  const low = (s) => String(s || '').trim().toLowerCase();

  function siapkan(data) {
    const map = {};
    data.angka.forEach(function (a) {
      map[low(a.user) + '|' + a.form + '|' + (a.desa || '') + '|' + a.date] = a.values.map(Number);
    });
    return {
      dates: tanggal(data.from, data.to),
      nilai: (user, form, desa, date) => map[low(user) + '|' + form + '|' + (desa || '') + '|' + date] || [0, 0, 0, 0],
      desaDari: function (ag, form) {
        const list = (ag.wil || []).slice();
        data.angka.forEach(function (a) { if (low(a.user) === low(ag.username) && a.form === form && a.desa && list.indexOf(a.desa) < 0) list.push(a.desa); });
        return list.length ? list : [''];
      },
    };
  }

  /** Total satu anggota untuk satu form: [{label, value, terakhir}] + jumlah hari terisi. */
  function totalAnggota(P, f, ag) {
    const n = f.nums.length;
    const sum = new Array(n).fill(0), last = new Array(n).fill(0);
    let hari = 0;
    const desas = f.numsPerDesa ? P.desaDari(ag, f.name) : [''];
    P.dates.forEach(function (d) {
      let ada = false;
      const harian = new Array(n).fill(0);
      desas.forEach(function (ds) {
        const v = P.nilai(ag.username, f.name, ds, d);
        for (let k = 0; k < n; k++) { harian[k] += v[k] || 0; if (v[k]) ada = true; }
      });
      for (let k = 0; k < n; k++) { sum[k] += harian[k]; if (harian[k]) last[k] = harian[k]; }
      if (ada) hari++;
    });
    return { sum: sum.map(r4), last: last.map(r4), hari: hari };
  }

  /** Form yang sebagian kolomnya diisi per desa binaan (mis. KCD: Jumlah Anggota WAG tiap desa). */
  const perDesaSaja = (f) => !f.numsPerDesa && (f.numsDesa || []).length > 0;
  /** Per desa: nilai terakhir (kolom anggota) atau jumlah; total = dijumlah semua desa. */
  function totalDesa(P, f, ag) {
    const nd = f.numsDesa.length;
    const desas = P.desaDari(ag, f.name).filter(Boolean);
    const perDesa = {};
    const total = new Array(nd).fill(0);
    desas.forEach(function (ds) {
      const sum = new Array(nd).fill(0), last = new Array(nd).fill(0);
      P.dates.forEach(function (d) { const v = P.nilai(ag.username, f.name, ds, d); for (let k = 0; k < nd; k++) { sum[k] += v[k] || 0; if (v[k]) last[k] = v[k]; } });
      perDesa[ds] = f.numsDesa.map((nm, k) => r4(pakaiTerakhir(nm) ? last[k] : sum[k]));
      perDesa[ds].forEach((x, k) => { total[k] += x; });
    });
    return { desas: desas, perDesa: perDesa, total: total.map(r4) };
  }

  /** Lembar form yang ada kolom per desa (KCD). Pribadi: satu kolom per desa. BPP: satu baris per desa. */
  function sheetDesa(P, f, data, info) {
    const bpp = data.scope === 'bpp';
    const title = f.numsSub || f.name;
    const n = f.nums.length, nd = f.numsDesa.length;
    const rows = [];
    rows.push([{ v: 'Rekap Angka ' + title + (bpp ? lblBpp(data) : ''), s: 6 }]);
    rows.push([{ v: bpp ? data.anggota.length + ' anggota' : (info.nama || '') + (info.nip ? ' · NIP ' + info.nip : '') + (data.bpp ? ' · BPP ' + data.bpp : ''), s: 7 }]);
    rows.push([{ v: 'Periode ' + dmy(data.from) + ' s.d. ' + dmy(data.to) + ' · tanggal yang tidak diisi dihitung 0', s: 7 }]);
    rows.push([]);
    let widths;
    const isi = (lbl, lead, vals) => { const r = [T(lbl)]; for (let i = 1; i < lead; i++) r.push(T('')); vals.forEach((x) => r.push(x === '' ? T('') : TN(x))); rows.push(r); };
    if (!bpp) {
      const ag = data.anggota[0];
      const desas = P.desaDari(ag, f.name).filter(Boolean);
      const head = ['Tanggal'].concat(f.nums);
      desas.forEach((ds) => { f.numsDesa.forEach((nm) => head.push(nm + ' ' + ds)); });
      rows.push(head.map(H));
      P.dates.forEach(function (d) {
        const g = P.nilai(ag.username, f.name, '', d);
        const row = [dmy(d)];
        for (let k = 0; k < n; k++) row.push(r4(g[k] || 0));
        desas.forEach((ds) => { const v = P.nilai(ag.username, f.name, ds, d); for (let k = 0; k < nd; k++) row.push(r4(v[k] || 0)); });
        rows.push(row);
      });
      rows.push([]);
      const tg = totalAnggota(P, f, ag), td = totalDesa(P, f, ag);
      const vals = f.nums.map((nm, k) => (pakaiTerakhir(nm) ? tg.last[k] : tg.sum[k]));
      desas.forEach((ds) => { td.perDesa[ds].forEach((x) => vals.push(x)); });
      isi('TOTAL', 1, vals);
      if (desas.length > 1) f.numsDesa.forEach((nm, k) => { rows.push([T(nm + ' semua desa'), TN(td.total[k])]); });
      widths = [13].concat(head.slice(1).map((x) => Math.max(12, Math.min(30, x.length + 2))));
    } else {
      const head = ['Tanggal'].concat(kolNama(data)).concat(['Desa']).concat(f.nums).concat(f.numsDesa);
      rows.push(head.map(H));
      P.dates.forEach(function (d) {
        data.anggota.forEach(function (ag) {
          const desas = P.desaDari(ag, f.name).filter(Boolean);
          const g = P.nilai(ag.username, f.name, '', d);
          (desas.length ? desas : ['']).forEach(function (ds, i) {
            const row = [dmy(d)].concat(isiNama(data, ag)).concat([ds || '-']);
            for (let k = 0; k < n; k++) row.push(i === 0 ? r4(g[k] || 0) : '');
            const v = ds ? P.nilai(ag.username, f.name, ds, d) : [];
            for (let k = 0; k < nd; k++) row.push(ds ? r4(v[k] || 0) : '');
            rows.push(row);
          });
        });
      });
      rows.push([]);
      const totalBpp = new Array(n + nd).fill(0);
      data.anggota.forEach(function (ag) {
        const tg = totalAnggota(P, f, ag), td = totalDesa(P, f, ag);
        const vals = f.nums.map((nm, k) => (pakaiTerakhir(nm) ? tg.last[k] : tg.sum[k])).concat(td.total);
        vals.forEach((x, k) => { totalBpp[k] += x; });
        isi('Total ' + ag.nama, 2 + kolNama(data).length, vals);
      });
      isi((data.kab ? 'TOTAL KABUPATEN' : 'TOTAL BPP'), 2 + kolNama(data).length, totalBpp.map(r4));
      widths = [13].concat(lebarNama(data)).concat([16]).concat(f.nums.concat(f.numsDesa).map((x) => Math.max(12, Math.min(24, x.length + 2))));
    }
    const ket = f.nums.concat(f.numsDesa).filter(pakaiTerakhir);
    if (ket.length) rows.push([{ v: 'Kolom ' + ket.join(', ') + ' di baris total pakai angka terakhir yang diisi tiap desa (bukan dijumlah), lalu dijumlah semua desa.', s: 7 }]);
    return { name: title, rows: rows, widths: widths, freeze: 5 };
  }

  /** Ringkasan buat layar Rekap. */
  function summary(data) {
    const P = siapkan(data);
    return data.forms.map(function (f) {
      const per = data.anggota.map((ag) => totalAnggota(P, f, ag));
      const items = f.nums.map(function (nm, k) {
        const terakhir = pakaiTerakhir(nm);
        const v = per.reduce((a, t) => a + (terakhir ? t.last[k] : t.sum[k]), 0);
        return { label: nm, value: r4(v), terakhir: terakhir };
      });
      if (perDesaSaja(f)) {
        const pd = data.anggota.map((ag) => totalDesa(P, f, ag));
        f.numsDesa.forEach(function (nm, k) {
          items.push({ label: nm + ' (semua desa)', value: r4(pd.reduce((a, t) => a + t.total[k], 0)), terakhir: pakaiTerakhir(nm) });
        });
      }
      const hari = data.anggota.length === 1 ? per[0].hari : P.dates.filter(function (d) {
        return data.anggota.some((ag) => (f.numsPerDesa || perDesaSaja(f) ? [''].concat(P.desaDari(ag, f.name)) : ['']).some((ds) => P.nilai(ag.username, f.name, ds, d).some(Boolean)));
      }).length;
      return { form: f.name, title: f.numsSub || f.name, unit: f.unit, items: items, hari: hari, totalHari: P.dates.length };
    });
  }

  const H = (v) => ({ v: v, s: 1 });
  const T = (v) => ({ v: v, s: 4 });
  const TN = (v) => ({ v: v, s: 5 });

  /** Isi file Excel: satu lembar per form yang punya angka. */
  function sheets(data, info) {
    const P = siapkan(data);
    const bpp = data.scope === 'bpp';
    return data.forms.map(function (f) {
      if (perDesaSaja(f)) return sheetDesa(P, f, data, info);
      const title = f.numsSub || f.name;
      const n = f.nums.length;
      const rows = [];
      rows.push([{ v: 'Rekap Angka ' + title + (bpp ? lblBpp(data) : ''), s: 6 }]);
      rows.push([{ v: bpp ? data.anggota.length + ' anggota' : (info.nama || '') + (info.nip ? ' · NIP ' + info.nip : '') + (data.bpp ? ' · BPP ' + data.bpp : ''), s: 7 }]);
      rows.push([{ v: 'Periode ' + dmy(data.from) + ' s.d. ' + dmy(data.to) + (f.unit ? ' · satuan ' + (f.unit === 'ha' ? 'hektar' : f.unit) : '') + ' · tanggal yang tidak diisi dihitung 0', s: 7 }]);
      rows.push([]);
      const head = ['Tanggal'].concat(bpp ? kolNama(data) : []).concat(f.numsPerDesa ? ['Desa'] : []).concat(f.nums);
      rows.push(head.map(H));
      const lead = head.length - n;
      P.dates.forEach(function (d) {
        data.anggota.forEach(function (ag) {
          const desas = f.numsPerDesa ? P.desaDari(ag, f.name) : [''];
          desas.forEach(function (ds) {
            const v = P.nilai(ag.username, f.name, ds, d);
            const row = [dmy(d)].concat(bpp ? isiNama(data, ag) : []).concat(f.numsPerDesa ? [ds || '-'] : []);
            for (let k = 0; k < n; k++) row.push(r4(v[k] || 0));
            rows.push(row);
          });
        });
      });
      rows.push([]);
      const ket = f.nums.some(pakaiTerakhir);
      const isi = (lbl, vals) => { const r = [T(lbl)]; for (let i = 1; i < lead; i++) r.push(T('')); vals.forEach((x) => r.push(TN(x))); rows.push(r); };
      const pilih = (t) => f.nums.map((nm, k) => (pakaiTerakhir(nm) ? t.last[k] : t.sum[k]));
      if (bpp) {
        const totalBpp = new Array(n).fill(0);
        data.anggota.forEach(function (ag) {
          const t = totalAnggota(P, f, ag);
          const v = pilih(t);
          v.forEach((x, k) => { totalBpp[k] += x; });
          isi('Total ' + ag.nama, v);
        });
        isi((data.kab ? 'TOTAL KABUPATEN' : 'TOTAL BPP'), totalBpp.map(r4));
      } else {
        const ag = data.anggota[0];
        if (f.numsPerDesa) {
          const desas = P.desaDari(ag, f.name);
          if (desas.length > 1) {
            desas.forEach(function (ds) {
              const s = new Array(n).fill(0);
              P.dates.forEach((d) => { const v = P.nilai(ag.username, f.name, ds, d); for (let k = 0; k < n; k++) s[k] += v[k] || 0; });
              isi('Total ' + (ds || '-'), s.map(r4));
            });
          }
        }
        isi(f.numsPerDesa ? 'TOTAL SEMUA' : 'TOTAL', pilih(totalAnggota(P, f, ag)));
      }
      if (ket) rows.push([{ v: 'Kolom ' + f.nums.filter(pakaiTerakhir).join(', ') + ' di baris total pakai angka terakhir yang diisi (bukan dijumlah).', s: 7 }]);
      const widths = [13].concat(bpp ? lebarNama(data) : []).concat(f.numsPerDesa ? [16] : []).concat(f.nums.map((x) => Math.max(12, Math.min(22, x.length + 2))));
      return { name: title, rows: rows, widths: widths, freeze: 5 };
    });
  }

  /** Ringkasan kunjungan buat layar. */
  function kunjunganSummary(data) {
    if (!data.formFoto) return null;
    const K = data.kunjungan || [];
    const hari = {}, pok = {};
    K.forEach(function (k) { hari[k.date] = true; if (k.poktan) pok[low(k.poktan)] = true; });
    return {
      jumlah: K.length, peserta: K.reduce((a, k) => a + (Number(k.peserta) || 0), 0), foto: K.reduce((a, k) => a + (Number(k.foto) || 0), 0),
      poktan: Object.keys(pok).length, hari: Object.keys(hari).length, totalHari: tanggal(data.from, data.to).length,
    };
  }

  /** Lembar Kunjungan: satu baris per kunjungan. */
  function sheetKunjungan(data, info) {
    if (!data.formFoto) return null;
    const bpp = data.scope === 'bpp';
    const K = (data.kunjungan || []).slice();
    const nama = {};
    data.anggota.forEach((a) => { nama[low(a.username)] = a; });
    if (bpp) K.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String((nama[low(a.user)] || {}).nama).localeCompare(String((nama[low(b.user)] || {}).nama)) || a.no - b.no));
    const rows = [];
    rows.push([{ v: 'Rekap ' + data.formFoto + (bpp ? lblBpp(data) : ''), s: 6 }]);
    rows.push([{ v: bpp ? data.anggota.length + ' anggota' : (info.nama || '') + (info.nip ? ' · NIP ' + info.nip : '') + (data.bpp ? ' · BPP ' + data.bpp : ''), s: 7 }]);
    rows.push([{ v: 'Periode ' + dmy(data.from) + ' s.d. ' + dmy(data.to), s: 7 }]);
    rows.push([]);
    const head = ['Tanggal'].concat(bpp ? kolNama(data) : []).concat(['Ke-', 'Judul kunjungan', 'Poktan', 'Desa', 'Jumlah peserta', 'Jumlah foto']);
    rows.push(head.map(H));
    K.forEach(function (k) {
      const ag = nama[low(k.user)] || {};
      rows.push([dmy(k.date)].concat(bpp ? isiNama(data, ag, k.user) : []).concat([k.no, k.judul || '-', k.poktan || '-', k.desa || '-', Number(k.peserta) || 0, Number(k.foto) || 0]));
    });
    if (!K.length) rows.push([{ v: 'Belum ada kunjungan di periode ini', s: 7 }]);
    rows.push([]);
    const lead = head.length - 2;
    const isi = (lbl, jml, pes, foto) => { const r = [T(lbl)]; for (let i = 1; i < lead; i++) r.push(T(i === lead - 1 ? jml + ' kunjungan' : '')); r.push(TN(pes), TN(foto)); rows.push(r); };
    const jumlahDari = (list) => [list.length, list.reduce((a, k) => a + (Number(k.peserta) || 0), 0), list.reduce((a, k) => a + (Number(k.foto) || 0), 0)];
    if (bpp) {
      data.anggota.forEach(function (ag) { const t = jumlahDari(K.filter((k) => low(k.user) === low(ag.username))); isi('Total ' + ag.nama, t[0], t[1], t[2]); });
      const t = jumlahDari(K); isi((data.kab ? 'TOTAL KABUPATEN' : 'TOTAL BPP'), t[0], t[1], t[2]);
    } else {
      const t = jumlahDari(K); isi('TOTAL', t[0], t[1], t[2]);
    }
    const widths = [13].concat(bpp ? lebarNama(data) : []).concat([6, 34, 22, 16, 15, 12]);
    return { name: 'Kunjungan', rows: rows, widths: widths, freeze: 5 };
  }

  /** Ringkasan PMAAS buat layar. */
  function pmaasSummary(data) {
    if (!data.formPmaas) return null;
    const L = data.pmaas || [];
    const hari = {}, pok = {};
    L.forEach(function (k) { hari[k.date] = true; if (k.poktan) pok[low(k.poktan)] = true; });
    return { jumlah: L.length, ss: L.reduce((a, k) => a + (Number(k.ss) || 0), 0), poktan: Object.keys(pok).length, hari: Object.keys(hari).length, totalHari: tanggal(data.from, data.to).length };
  }

  /** Lembar PMAAS: satu baris per petani. */
  function sheetPmaas(data, info) {
    if (!data.formPmaas) return null;
    const bpp = data.scope === 'bpp';
    const L = (data.pmaas || []).slice();
    const nama = {};
    data.anggota.forEach((a) => { nama[low(a.username)] = a; });
    if (bpp) L.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String((nama[low(a.user)] || {}).nama).localeCompare(String((nama[low(b.user)] || {}).nama)) || a.no - b.no));
    const rows = [];
    rows.push([{ v: 'Rekap ' + data.formPmaas + (bpp ? lblBpp(data) : ''), s: 6 }]);
    rows.push([{ v: bpp ? data.anggota.length + ' anggota' : (info.nama || '') + (info.nip ? ' · NIP ' + info.nip : '') + (data.bpp ? ' · BPP ' + data.bpp : ''), s: 7 }]);
    rows.push([{ v: 'Periode ' + dmy(data.from) + ' s.d. ' + dmy(data.to), s: 7 }]);
    rows.push([]);
    // Isian PM-AAS lengkap (sama urutannya kayak di G-form, kolom tanggal nggak ikut)
    const PK = [['kec', 'Kecamatan', 16], ['prod', 'Produktivitas (ton/ha)', 12], ['ltanam', 'Luas tanam (ha)', 11], ['lpanen', 'Luas panen (ha)', 11], ['olah', 'Olah lahan (ha)', 11],
      ['herb', 'Herbisida (ha)', 11], ['dolo', 'Dolomit (ha)', 11], ['porg', 'Pupuk organik (ha)', 11], ['panorg', 'Pupuk anorganik (ha)', 11], ['psil', 'Pupuk silika (ha)', 11],
      ['hama', 'Hama dominan', 24], ['peny', 'Penyakit dominan', 24], ['ub1', 'Ubinan 1 (ton/ha)', 10], ['ub2', 'Ubinan 2 (ton/ha)', 10], ['ub3', 'Ubinan 3 (ton/ha)', 10],
      ['yorg', 'Organik', 9], ['yrapat', 'Tanam rapat', 9], ['ytabela', 'Tabela', 9], ['ynpk', 'Pupuk NPK', 9], ['yurea', 'Pupuk urea', 9], ['ysil', 'Silika', 9], ['cat', 'Catatan lapang', 28]];
    const JUMLAH = ['ltanam', 'lpanen', 'olah', 'herb', 'dolo', 'porg', 'panorg', 'psil'];
    const ang = (v) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return String(v || '').trim() !== '' && isFinite(n) ? n : null; };
    const head = ['Tanggal'].concat(bpp ? kolNama(data) : []).concat(['Ke-', 'Nama petani', 'Nama poktan', 'Desa']).concat(PK.map((x) => x[1])).concat(['Jumlah screenshot']);
    rows.push(head.map(H));
    L.forEach(function (k) {
      const ag = nama[low(k.user)] || {};
      rows.push([dmy(k.date)].concat(bpp ? isiNama(data, ag, k.user) : []).concat([k.no, k.petani || '-', k.poktan || '-', k.desa || '-'])
        .concat(PK.map(function (x) { const v = k[x[0]]; if (x[0] === 'kec' || x[0] === 'hama' || x[0] === 'peny' || x[0] === 'cat' || /^y/.test(x[0])) return v || ''; const n = ang(v); return n == null ? '' : n; }))
        .concat([Number(k.ss) || 0]));
    });
    if (!L.length) rows.push([{ v: 'Belum ada entri PMAAS di periode ini', s: 7 }]);
    rows.push([]);
    const lead = 1 + (bpp ? kolNama(data).length : 0) + 4; // Tanggal, nama..., Ke-, petani, poktan, desa
    const isi = function (lbl, list) {
      const r = [T(lbl)];
      for (let i = 1; i < lead; i++) r.push(T(i === lead - 1 ? list.length + ' petani' : ''));
      PK.forEach(function (x) { if (JUMLAH.indexOf(x[0]) >= 0) { const t = list.reduce((a, k) => a + (ang(k[x[0]]) || 0), 0); r.push(TN(Math.round(t * 1000) / 1000)); } else r.push(T('')); });
      r.push(TN(list.reduce((a, k) => a + (Number(k.ss) || 0), 0)));
      rows.push(r);
    };
    if (bpp) {
      data.anggota.forEach(function (ag) { isi('Total ' + ag.nama, L.filter((k) => low(k.user) === low(ag.username))); });
      isi((data.kab ? 'TOTAL KABUPATEN' : 'TOTAL BPP'), L);
    } else isi('TOTAL', L);
    const widths = [13].concat(bpp ? lebarNama(data) : []).concat([6, 26, 22, 16]).concat(PK.map((x) => x[2])).concat([18]);
    return { name: 'PMAAS', rows: rows, widths: widths, freeze: 5 };
  }

  /* ---------- LTT per musim tanam ---------- */
  const ASAL = { harian: 'Isian harian', lampau: 'Isi tanggal lampau', awal: 'Data sebelum PPL' };
  const n3 = () => ({ olah: 0, tanam: 0, panen: 0 });
  const t3 = (t, r) => { t.olah += Number(r.olah) || 0; t.tanam += Number(r.tanam) || 0; t.panen += Number(r.panen) || 0; return t; };
  const bul = (n) => Math.round(n * 1000) / 1000;
  /** Lembar LTT: satu baris per isian di periode rekap. */
  function sheetLtt(data, info) {
    const all = data.ltt || [];
    if (!all.length) return null;
    const bpp = data.scope === 'bpp';
    const nama = {};
    data.anggota.forEach((a) => { nama[low(a.username)] = a; });
    const L = all.filter((r) => r.date >= data.from && r.date <= data.to);
    L.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String((nama[low(a.user)] || {}).nama || '').localeCompare(String((nama[low(b.user)] || {}).nama || '')) || String(a.desa).localeCompare(String(b.desa))));
    const rows = [];
    rows.push([{ v: 'Rekap LTT (Luas Tambah Tanam)' + (bpp ? lblBpp(data) : ''), s: 6 }]);
    rows.push([{ v: bpp ? data.anggota.length + ' anggota' : (info.nama || '') + (info.nip ? ' · NIP ' + info.nip : '') + (data.bpp ? ' · BPP ' + data.bpp : ''), s: 7 }]);
    rows.push([{ v: 'Periode ' + dmy(data.from) + ' s.d. ' + dmy(data.to) + ' · total per musim tanam ada di lembar MT', s: 7 }]);
    rows.push([]);
    const head = ['Tanggal'].concat(bpp ? kolNama(data) : []).concat(['Musim tanam', 'Desa', 'Jenis LTT', 'Metode', 'Olah lahan (ha)', 'Tanam (ha)', 'Panen (ha)', 'Asal angka']);
    rows.push(head.map(H));
    L.forEach(function (r) {
      const ag = nama[low(r.user)] || {};
      rows.push([dmy(r.date)].concat(bpp ? isiNama(data, ag, r.user) : []).concat([r.mt, r.desa || '-', r.jenis || '-', r.metode || '-', Number(r.olah) || 0, Number(r.tanam) || 0, Number(r.panen) || 0, r.sumber === 'awal' ? 'Data sebelum PPL (total s.d. ' + dmy(r.sampai || r.date) + ')' : ASAL[r.sumber] || r.sumber]));
    });
    if (!L.length) rows.push([{ v: 'Belum ada isian LTT di periode ini', s: 7 }]);
    rows.push([]);
    const lead = head.length - 4;
    const isi = function (lbl, list) {
      const t = list.reduce(t3, n3()), r = [T(lbl)];
      for (let i = 1; i < lead; i++) r.push(T(i === lead - 1 ? list.length + ' isian' : ''));
      r.push(TN(bul(t.olah)), TN(bul(t.tanam)), TN(bul(t.panen)), T(''));
      rows.push(r);
    };
    if (bpp) {
      data.anggota.forEach(function (ag) { isi('Total ' + ag.nama, L.filter((k) => low(k.user) === low(ag.username))); });
      isi(data.kab ? 'TOTAL KABUPATEN' : 'TOTAL BPP', L);
    } else isi('TOTAL', L);
    const widths = [13].concat(bpp ? lebarNama(data) : []).concat([17, 18, 20, 11, 14, 12, 12, 34]);
    return { name: 'LTT', rows: rows, widths: widths, freeze: 5 };
  }
  /** Satu lembar per musim tanam: TOTAL SEMUA, lalu per jenis × metode, per metode, per desa (dan per penyuluh / BPP). */
  function sheetsMt(data, info) {
    const all = data.ltt || [];
    const mts = [];
    all.forEach((r) => { if (mts.indexOf(r.mt) < 0) mts.push(r.mt); });
    const bpp = data.scope === 'bpp';
    const nama = {};
    data.anggota.forEach((a) => { nama[low(a.username)] = a; });
    return mts.map(function (mt) {
      const L = all.filter((r) => r.mt === mt);
      const rows = [];
      rows.push([{ v: 'LTT ' + mt + (bpp ? lblBpp(data) : ''), s: 6 }]);
      rows.push([{ v: bpp ? data.anggota.length + ' anggota' : (info.nama || '') + (info.nip ? ' · NIP ' + info.nip : '') + (data.bpp ? ' · BPP ' + data.bpp : ''), s: 7 }]);
      const sp = L.filter((r) => r.sumber === 'awal').map((r) => r.sampai || r.date).sort();
      const tg = L.filter((r) => r.sumber !== 'awal').map((r) => r.date).sort();
      rows.push([{ v: 'Seluruh isian di musim ini' + (tg.length ? ' · isian per tanggal ' + dmy(tg[0]) + ' s.d. ' + dmy(tg[tg.length - 1]) : '') + (sp.length ? ' · termasuk data sebelum PPL' : ''), s: 7 }]);
      rows.push([]);
      const tabel = function (judul, kolom, kunci, urut) {
        rows.push([{ v: judul, s: 6 }]);
        rows.push(kolom.concat(['Olah lahan (ha)', 'Tanam (ha)', 'Panen (ha)', 'Jumlah isian']).map(H));
        const G = {}, K = [];
        L.forEach(function (r) { const k = kunci(r); const id = k.join('\u0001'); if (!G[id]) { G[id] = { k: k, t: n3(), n: 0 }; K.push(id); } t3(G[id].t, r); G[id].n++; });
        if (urut) K.sort((a, b) => urut(G[a].k, G[b].k));
        K.forEach((id) => { const g = G[id]; rows.push(g.k.concat([bul(g.t.olah), bul(g.t.tanam), bul(g.t.panen), g.n])); });
        const t = L.reduce(t3, n3());
        const r = [T('Total')]; for (let i = 1; i < kolom.length; i++) r.push(T(''));
        rows.push(r.concat([TN(bul(t.olah)), TN(bul(t.tanam)), TN(bul(t.panen)), TN(L.length)]));
        rows.push([]);
      };
      const t = L.reduce(t3, n3());
      rows.push([{ v: 'TOTAL SEMUA', s: 6 }]);
      rows.push(['', 'Olah lahan (ha)', 'Tanam (ha)', 'Panen (ha)', 'Jumlah isian'].map(H));
      rows.push([T('Semua jenis, metode & desa'), TN(bul(t.olah)), TN(bul(t.tanam)), TN(bul(t.panen)), TN(L.length)]);
      rows.push([]);
      const ab = (a, b) => String(a).localeCompare(String(b));
      tabel('Per jenis LTT × metode', ['Jenis LTT', 'Metode'], (r) => [r.jenis || '-', r.metode || '-'], (a, b) => ab(a[0], b[0]) || ab(a[1], b[1]));
      tabel('Per metode', ['Metode'], (r) => [r.metode || '-'], (a, b) => ab(a[0], b[0]));
      if (data.kab) tabel('Per BPP', ['BPP'], (r) => [(nama[low(r.user)] || {}).bpp || '-'], (a, b) => ab(a[0], b[0]));
      if (bpp) tabel('Per penyuluh', ['Nama', 'NIP'], (r) => { const ag = nama[low(r.user)] || {}; return [ag.nama || r.user, ag.nip || '']; }, (a, b) => ab(a[0], b[0]));
      tabel('Per desa', data.kab ? ['BPP', 'Desa'] : ['Desa'], (r) => (data.kab ? [(nama[low(r.user)] || {}).bpp || '-', r.desa || '-'] : [r.desa || '-']), (a, b) => ab(a[0], b[0]) || ab(a[1] || '', b[1] || ''));
      tabel('Asal angka', ['Asal'], (r) => [r.sumber === 'awal' ? ASAL.awal : ASAL[r.sumber] || r.sumber], null);
      return { name: mt.replace(/\//g, '-').slice(0, 31), rows: rows, widths: [28, 22, 14, 12, 12, 12], freeze: 0 };
    });
  }
  function lttSummary(data) {
    const all = data.ltt || [];
    if (!all.length) return null;
    const L = all.filter((r) => r.date >= data.from && r.date <= data.to);
    const mts = [];
    all.forEach((r) => { if (mts.indexOf(r.mt) < 0) mts.push(r.mt); });
    return { isian: L.length, periode: L.reduce(t3, n3()), mt: mts.map((m) => ({ mt: m, t: all.filter((r) => r.mt === m).reduce(t3, n3()) })) };
  }

  function fileName(data, info) {
    const per = dmy(data.from) + ' sd ' + dmy(data.to);
    const bersih = (s) => String(s || '').replace(/[^0-9A-Za-z \-_.]/g, '').trim();
    return data.kab ? 'Rekap Kabupaten ' + per + '.xlsx' : data.scope === 'bpp' ? 'Rekap BPP ' + bersih(data.bpp) + ' ' + per + '.xlsx' : 'Rekap Angka ' + per + ' - ' + bersih(info.nip || info.username) + '.xlsx';
  }

  function semuaSheet(data, info) {
    const list = sheets(data, info);
    const k = sheetKunjungan(data, info);
    if (k) list.push(k);
    const pm = sheetPmaas(data, info);
    if (pm) list.push(pm);
    const lt = sheetLtt(data, info);
    if (lt) list.push(lt);
    sheetsMt(data, info).forEach((x) => list.push(x));
    return list;
  }

  window.REKAP = { summary: summary, sheets: semuaSheet, fileName: fileName, tanggal: tanggal, kunjunganSummary: kunjunganSummary, pmaasSummary: pmaasSummary, lttSummary: lttSummary };
})();

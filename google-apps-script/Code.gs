/**
 * OKIPOS — Google Apps Script 2-Way Sync Engine with Atomic Concurrency Locking
 * Spreadsheet ID: <ISI_ID_SPREADSHEET_ANDA>
 *
 * Cara Deploy (1x saja, 1 menit):
 * 1. Buka Spreadsheet -> menu Extensions (Ekstensi) -> Apps Script
 * 2. Hapus kode lama, paste seluruh isi file ini, lalu klik Save (Ctrl+S)
 * 3. Ganti SYNC_TOKEN di bawah dengan token rahasia toko Anda sendiri
 * 4. Klik Deploy -> New deployment -> Type: Web app
 *    - Description: OKIPOS Sync v1
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Klik Deploy -> Authorize -> Copy Web App URL (https://script.google.com/macros/s/.../exec)
 * 6. Paste URL & Token tersebut ke menu Perangkat di aplikasi OKIPOS (Tab Admin & Tab Kasir)
 */

var SYNC_TOKEN = 'GANTI_DENGAN_TOKEN_RAHASIA_ANDA'; // Harus sama dengan Sync Token di aplikasi OKIPOS

var HEADERS = {
  Master_Produk: [
    'Kode_SKU',
    'Nama_Baju',
    'Kategori',
    'Varian',
    'Stok_Tersedia',
    'Harga_Kulak',
    'Harga_Bakul',
    'Harga_Eceran',
    'Barcode',
    'Swatch',
    'Updated_At',
  ],
  Master_Kategori: ['Nama_Kategori', 'Updated_At'],
  Master_Varian: ['Nama_Varian', 'Updated_At'],
  Master_Supplier: ['Nama_Supplier', 'Updated_At'],
  Master_Bakul: ['Nama_Bakul', 'Updated_At'],
  Kulak_Supplier: [
    'ID_Kulak',
    'Tanggal',
    'Supplier',
    'Kode_SKU',
    'Nama_Baju',
    'Qty_Masuk',
    'Harga_Kulak',
    'Total_Modal',
  ],
  Stok_Opname: [
    'ID_Opname',
    'Tanggal',
    'Petugas',
    'Kode_SKU',
    'Nama_Baju',
    'Varian',
    'Stok_Sistem',
    'Stok_Fisik',
    'Selisih',
    'Nilai_Selisih',
    'Catatan',
  ],
  Transaksi: [
    'No_Nota',
    'Waktu',
    'Kasir',
    'Tipe_Pembeli',
    'Nama_Bakul',
    'Metode_Bayar',
    'Subtotal',
    'Potong_Nota',
    'Total_Akhir',
    'Total_HPP',
    'Laba_Bersih',
    'Cash_Received',
    'Change_Amount',
    'Admin_Override',
    'Items_JSON',
  ],
  Detail_Transaksi: [
    'No_Nota',
    'Kode_SKU',
    'Nama_Baju',
    'Varian',
    'Qty',
    'Harga_Terjadi',
    'Subtotal_Item',
    'HPP_Item',
    'Laba_Item',
  ],
  Konsinyasi_Bakul: [
    'ID_Titipan',
    'No_Nota_Asal',
    'Tanggal_Ambil',
    'Nama_Bakul',
    'DP_Amount',
    'Status',
    'Settled_Method',
    'Settled_At',
    'Items_JSON',
    'Updated_At',
  ],
  _Sync_Ops: ['Op_ID', 'Timestamp', 'Device_ID', 'Type', 'Summary'],
  _App_Config: ['Key', 'Value', 'Updated_At'],
  System_Log: ['Waktu', 'Device_ID', 'Level', 'Kategori', 'Pesan', 'Detail_JSON'],
};

function getSS() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet(name) {
  var ss = getSS();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  var expected = HEADERS[name];
  if (expected && sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, expected.length).setValues([expected]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, expected.length)
      .setFontWeight('bold')
      .setBackground('#1E293B')
      .setFontColor('#FFFFFF');
  }
  return sh;
}

function ensureAllSheets() {
  Object.keys(HEADERS).forEach(function (name) {
    ensureSheet(name);
  });
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function checkToken(token) {
  return !SYNC_TOKEN || token === SYNC_TOKEN;
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!checkToken(params.token)) {
      return jsonOut({ ok: false, error: 'Token sinkronisasi tidak cocok' });
    }
    ensureAllSheets();
    return jsonOut({
      ok: true,
      serverTime: new Date().toISOString(),
      snapshot: readFullSnapshot(),
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getDocumentLock();
  try {
    // Atomic lock prevents race conditions between Tab Bu Oki, Tab Kasir, and retries
    lock.waitLock(20000);

    var raw = (e && e.postData && e.postData.contents) || '{}';
    var body = JSON.parse(raw);

    if (!checkToken(body.token)) {
      return jsonOut({ ok: false, error: 'Token sinkronisasi tidak cocok' });
    }

    ensureAllSheets();

    var action = body.action || 'push';
    var deviceId = String(body.deviceId || 'unknown');
    var appliedOps = [];
    var skippedOps = [];

    if (action === 'log' && Array.isArray(body.logs)) {
      var written = appendSystemLogs(body.logs, deviceId);
      SpreadsheetApp.flush();
      return jsonOut({
        ok: true,
        serverTime: new Date().toISOString(),
        writtenLogs: written,
      });
    }

    if (action === 'bootstrap') {
      bootstrapIfEmpty(body.seed || {});
      appendSystemLogs(
        [{ level: 'INFO', category: 'SYNC', message: 'Bootstrap Sheet Awal dijalankan' }],
        deviceId
      );
    } else if (action === 'push' && Array.isArray(body.ops)) {
      var seenOps = loadProcessedOpIds();
      for (var i = 0; i < body.ops.length; i++) {
        var op = body.ops[i];
        if (!op || !op.opId) continue;
        if (seenOps[op.opId]) {
          skippedOps.push(op.opId);
          continue;
        }
        applySingleOp(op, deviceId);
        recordProcessedOp(op.opId, deviceId, op.type, op.summary || '');
        seenOps[op.opId] = true;
        appliedOps.push(op.opId);
      }
      if (appliedOps.length > 0) {
        appendSystemLogs(
          [
            {
              level: 'INFO',
              category: 'SYNC',
              message: 'Push ' + appliedOps.length + ' operasi sukses',
              detail: { applied: appliedOps.length, skipped: skippedOps.length },
            },
          ],
          deviceId
        );
      }
      SpreadsheetApp.flush();
    }

    return jsonOut({
      ok: true,
      serverTime: new Date().toISOString(),
      appliedOps: appliedOps,
      skippedOps: skippedOps,
      snapshot: readFullSnapshot(),
    });
  } catch (err) {
    try {
      appendSystemLogs(
        [
          {
            level: 'ERROR',
            category: 'SERVER',
            message: 'Apps Script doPost error: ' + String(err),
          },
        ],
        'SERVER'
      );
    } catch (ignoredLogErr) {}
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignored) {}
  }
}

function appendSystemLogs(logs, defaultDeviceId) {
  if (!Array.isArray(logs) || logs.length === 0) return 0;
  var sh = ensureSheet('System_Log');
  var rows = [];
  var nowStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm:ss');
  for (var i = 0; i < logs.length; i++) {
    var item = logs[i];
    if (!item) continue;
    var detailStr = '';
    if (item.detail !== undefined && item.detail !== null && item.detail !== '') {
      detailStr = typeof item.detail === 'string' ? item.detail : JSON.stringify(item.detail);
      if (detailStr.length > 800) detailStr = detailStr.slice(0, 800) + '…';
    }
    rows.push([
      String(item.waktu || nowStr),
      String(item.deviceId || defaultDeviceId || 'unknown'),
      String(item.level || 'INFO').toUpperCase(),
      String(item.category || 'SYS').toUpperCase(),
      String(item.message || '').slice(0, 500),
      detailStr,
    ]);
  }
  if (rows.length === 0) return 0;
  var startRow = sh.getLastRow() + 1;
  sh.getRange(startRow, 1, rows.length, 6).setValues(rows);

  // Auto-prune if System_Log exceeds 2000 rows to keep sheet fast
  var totalRows = sh.getLastRow();
  if (totalRows > 2000) {
    var excess = totalRows - 1800;
    sh.deleteRows(2, excess);
  }
  return rows.length;
}

function loadProcessedOpIds() {
  var sh = ensureSheet('_Sync_Ops');
  var lastRow = sh.getLastRow();
  var map = {};
  if (lastRow <= 1) return map;
  var startRow = Math.max(2, lastRow - 1500);
  var vals = sh.getRange(startRow, 1, lastRow - startRow + 1, 1).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (vals[i][0]) map[String(vals[i][0])] = true;
  }
  return map;
}

function recordProcessedOp(opId, deviceId, type, summary) {
  var sh = ensureSheet('_Sync_Ops');
  sh.appendRow([opId, new Date().toISOString(), deviceId, type, summary]);
}

function findRowByFirstCol(sh, key) {
  var lastRow = sh.getLastRow();
  if (lastRow <= 1) return -1;
  var vals = sh.getRange(2, 1, lastRow - 1, 1).getValues();
  var target = String(key).trim().toUpperCase();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toUpperCase() === target) {
      return i + 2;
    }
  }
  return -1;
}

function adjustProductStockDelta(sku, delta, newHargaKulak) {
  var sh = ensureSheet('Master_Produk');
  var rowIdx = findRowByFirstCol(sh, sku);
  if (rowIdx === -1) return;
  var currentStock = Number(sh.getRange(rowIdx, 5).getValue()) || 0;
  var nextStock = Math.max(0, currentStock + Number(delta || 0));
  sh.getRange(rowIdx, 5).setValue(nextStock);
  if (typeof newHargaKulak === 'number' && newHargaKulak > 0) {
    sh.getRange(rowIdx, 6).setValue(newHargaKulak);
  }
  sh.getRange(rowIdx, 11).setValue(new Date().toISOString());
}

function upsertSimpleMaster(sheetName, value) {
  var clean = String(value || '').trim();
  if (!clean) return;
  var sh = ensureSheet(sheetName);
  if (findRowByFirstCol(sh, clean) !== -1) return;
  sh.appendRow([clean, new Date().toISOString()]);
}

function renameSimpleMaster(sheetName, oldVal, newVal) {
  var cleanOld = String(oldVal || '').trim();
  var cleanNew = String(newVal || '').trim();
  if (!cleanOld || !cleanNew) return;
  var sh = ensureSheet(sheetName);
  var nowIso = new Date().toISOString();
  var oldRow = findRowByFirstCol(sh, cleanOld);
  var newRow = findRowByFirstCol(sh, cleanNew);
  if (oldRow !== -1) {
    if (newRow !== -1 && newRow !== oldRow) {
      sh.deleteRow(oldRow);
    } else {
      sh.getRange(oldRow, 1, 1, 2).setValues([[cleanNew, nowIso]]);
    }
  } else if (newRow === -1) {
    sh.appendRow([cleanNew, nowIso]);
  }
}

function deleteSimpleMaster(sheetName, value) {
  var clean = String(value || '').trim();
  if (!clean) return;
  var sh = ensureSheet(sheetName);
  var rowIdx = findRowByFirstCol(sh, clean);
  if (rowIdx !== -1) {
    sh.deleteRow(rowIdx);
  }
}

function replaceSimpleMasterOrder(sheetName, items) {
  if (!Array.isArray(items) || items.length === 0) return;
  var sh = ensureSheet(sheetName);
  var nowIso = new Date().toISOString();
  var cleaned = [];
  var seen = {};
  for (var i = 0; i < items.length; i++) {
    var v = String(items[i] || '').trim();
    if (!v) continue;
    var key = v.toUpperCase();
    if (seen[key]) continue;
    seen[key] = true;
    cleaned.push([v, nowIso]);
  }
  if (cleaned.length === 0) return;
  var lastRow = sh.getLastRow();
  if (lastRow > 1) {
    sh.deleteRows(2, lastRow - 1);
  }
  sh.getRange(2, 1, cleaned.length, 2).setValues(cleaned);
}

function cascadeUpdateProductCol(colIndex, oldVal, newVal) {
  var cleanOld = String(oldVal || '').trim().toUpperCase();
  var cleanNew = String(newVal || '').trim();
  if (!cleanOld || !cleanNew) return;
  var sh = ensureSheet('Master_Produk');
  var lastRow = sh.getLastRow();
  if (lastRow <= 1) return;
  var nowIso = new Date().toISOString();
  var vals = sh.getRange(2, colIndex, lastRow - 1, 1).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0] || '').trim().toUpperCase() === cleanOld) {
      sh.getRange(i + 2, colIndex).setValue(cleanNew);
      sh.getRange(i + 2, 11).setValue(nowIso);
    }
  }
}

function applySingleOp(op, deviceId) {
  var nowIso = new Date().toISOString();
  var p = op.payload || {};

  if (op.type === 'UPSERT_PRODUCT') {
    var sh = ensureSheet('Master_Produk');
    var sku = String(p.sku || '').trim().toUpperCase();
    if (!sku) return;
    var rowIdx = findRowByFirstCol(sh, sku);
    if (rowIdx === -1) {
      sh.appendRow([
        sku,
        p.name || '',
        p.category || 'Atasan',
        p.variant || 'All Size',
        Number(p.stock) || 0,
        Number(p.hargaKulak) || 0,
        Number(p.hargaBakul) || 0,
        Number(p.hargaEceran) || 0,
        p.barcode || '',
        p.swatchColor || '#E11D48',
        nowIso,
      ]);
    } else {
      // Update metadata fields WITHOUT clobbering concurrent stock sales from Kasir!
      sh.getRange(rowIdx, 2, 1, 3).setValues([
        [p.name || '', p.category || 'Atasan', p.variant || 'All Size'],
      ]);
      sh.getRange(rowIdx, 6, 1, 6).setValues([
        [
          Number(p.hargaKulak) || 0,
          Number(p.hargaBakul) || 0,
          Number(p.hargaEceran) || 0,
          p.barcode || '',
          p.swatchColor || '#E11D48',
          nowIso,
        ],
      ]);
      if (typeof p.stockDelta === 'number' && p.stockDelta !== 0) {
        adjustProductStockDelta(sku, p.stockDelta);
      }
    }
    if (p.category) upsertSimpleMaster('Master_Kategori', p.category);
    if (p.variant) upsertSimpleMaster('Master_Varian', p.variant);
    return;
  }

  if (op.type === 'DELETE_PRODUCT') {
    var shDel = ensureSheet('Master_Produk');
    var delSku = String(p.sku || '').trim().toUpperCase();
    if (!delSku) return;
    var delRow = findRowByFirstCol(shDel, delSku);
    if (delRow !== -1) {
      shDel.deleteRow(delRow);
    }
    return;
  }

  if (op.type === 'BULK_SET_CATEGORY') {
    var nextCat = String(p.category || '').trim();
    var skusArr = Array.isArray(p.skus) ? p.skus : [];
    if (!nextCat || skusArr.length === 0) return;
    upsertSimpleMaster('Master_Kategori', nextCat);
    var shBulk = ensureSheet('Master_Produk');
    var bulkLast = shBulk.getLastRow();
    if (bulkLast > 1) {
      var skuSet = {};
      for (var bi = 0; bi < skusArr.length; bi++) {
        skuSet[String(skusArr[bi] || '').trim().toUpperCase()] = true;
      }
      var skuVals = shBulk.getRange(2, 1, bulkLast - 1, 1).getValues();
      for (var bj = 0; bj < skuVals.length; bj++) {
        var rowSku = String(skuVals[bj][0] || '').trim().toUpperCase();
        if (skuSet[rowSku]) {
          shBulk.getRange(bj + 2, 3).setValue(nextCat);
          shBulk.getRange(bj + 2, 11).setValue(nowIso);
        }
      }
    }
    return;
  }

  if (op.type === 'ADD_CATEGORY') {
    upsertSimpleMaster('Master_Kategori', p.name);
    return;
  }
  if (op.type === 'RENAME_CATEGORY') {
    renameSimpleMaster('Master_Kategori', p.oldName, p.newName);
    cascadeUpdateProductCol(3, p.oldName, p.newName);
    return;
  }
  if (op.type === 'DELETE_CATEGORY') {
    deleteSimpleMaster('Master_Kategori', p.name);
    if (p.replacementCategory) {
      upsertSimpleMaster('Master_Kategori', p.replacementCategory);
      cascadeUpdateProductCol(3, p.name, p.replacementCategory);
    }
    return;
  }
  if (op.type === 'REORDER_CATEGORIES') {
    replaceSimpleMasterOrder('Master_Kategori', p.categories);
    return;
  }

  if (op.type === 'ADD_VARIANT') {
    upsertSimpleMaster('Master_Varian', p.name);
    return;
  }
  if (op.type === 'RENAME_VARIANT') {
    renameSimpleMaster('Master_Varian', p.oldName, p.newName);
    cascadeUpdateProductCol(4, p.oldName, p.newName);
    return;
  }
  if (op.type === 'DELETE_VARIANT') {
    deleteSimpleMaster('Master_Varian', p.name);
    return;
  }
  if (op.type === 'ADD_SUPPLIER') {
    upsertSimpleMaster('Master_Supplier', p.name);
    return;
  }
  if (op.type === 'RENAME_SUPPLIER') {
    renameSimpleMaster('Master_Supplier', p.oldName, p.newName);
    return;
  }
  if (op.type === 'DELETE_SUPPLIER') {
    deleteSimpleMaster('Master_Supplier', p.name);
    return;
  }
  if (op.type === 'ADD_BAKUL') {
    upsertSimpleMaster('Master_Bakul', p.name);
    return;
  }
  if (op.type === 'RENAME_BAKUL') {
    renameSimpleMaster('Master_Bakul', p.oldName, p.newName);
    return;
  }
  if (op.type === 'DELETE_BAKUL') {
    deleteSimpleMaster('Master_Bakul', p.name);
    return;
  }
  if (op.type === 'UPDATE_PINS') {
    var cfgSh = ensureSheet('_App_Config');
    var upsertCfg = function (key, val) {
      if (!val) return;
      var cleanPin = String(val).trim();
      if (!/^\d{4}$/.test(cleanPin)) return;
      var rIdx = findRowByFirstCol(cfgSh, key);
      if (rIdx === -1) {
        cfgSh.appendRow([key, "'" + cleanPin, nowIso]);
      } else {
        cfgSh.getRange(rIdx, 2, 1, 2).setValues([["'" + cleanPin, nowIso]]);
      }
    };
    if (p.adminPin) upsertCfg('adminPin', p.adminPin);
    if (p.kasirPin) upsertCfg('kasirPin', p.kasirPin);
    appendSystemLogs(
      [{ level: 'INFO', category: 'AUTH', message: 'Perubahan PIN disinkronkan ke _App_Config' }],
      deviceId
    );
    return;
  }
  if (op.type === 'UPDATE_STORE_PROFILE') {
    var cfgSh2 = ensureSheet('_App_Config');
    var upsertTextCfg = function (key, val) {
      if (val === undefined || val === null) return;
      var cleanVal = String(val).trim();
      var rIdx = findRowByFirstCol(cfgSh2, key);
      if (rIdx === -1) {
        cfgSh2.appendRow([key, cleanVal, nowIso]);
      } else {
        cfgSh2.getRange(rIdx, 2, 1, 2).setValues([[cleanVal, nowIso]]);
      }
    };
    if (p.storeName !== undefined) {
      var cleanStoreName = String(p.storeName || '').trim();
      if (cleanStoreName) {
        upsertTextCfg('storeName', cleanStoreName);
        try {
          var activeSs = getSS();
          if (activeSs.getName() !== cleanStoreName) {
            activeSs.rename(cleanStoreName);
          }
        } catch (renameErr) {
          appendSystemLogs(
            [
              {
                level: 'WARN',
                category: 'CONFIG',
                message: 'Gagal rename nama Spreadsheet: ' + String(renameErr),
              },
            ],
            deviceId
          );
        }
      }
    }
    if (p.storeAddress !== undefined) upsertTextCfg('storeAddress', p.storeAddress);
    if (p.labelBrand !== undefined) upsertTextCfg('labelBrand', p.labelBrand);
    appendSystemLogs(
      [{ level: 'INFO', category: 'CONFIG', message: 'Profil toko & brand label diperbarui' }],
      deviceId
    );
    return;
  }

  if (op.type === 'KULAK') {
    var kSh = ensureSheet('Kulak_Supplier');
    if (findRowByFirstCol(kSh, p.idKulak) === -1) {
      kSh.appendRow([
        p.idKulak,
        p.tanggal,
        p.supplier,
        p.sku,
        p.namaBaju,
        Number(p.qtyMasuk) || 0,
        Number(p.hargaKulak) || 0,
        Number(p.totalModal) || 0,
      ]);
      // Atomic stock +delta!
      adjustProductStockDelta(p.sku, Number(p.qtyMasuk) || 0, Number(p.hargaKulak) || 0);
      upsertSimpleMaster('Master_Supplier', p.supplier);
    }
    return;
  }

  if (op.type === 'STOCK_OPNAME') {
    var oSh = ensureSheet('Stok_Opname');
    var entries = Array.isArray(p.entries) ? p.entries : [];
    var appliedCount = 0;
    for (var m = 0; m < entries.length; m++) {
      var ent = entries[m];
      if (!ent || !ent.idOpname || !ent.sku) continue;
      if (findRowByFirstCol(oSh, ent.idOpname) !== -1) continue;
      var deltaQty = Number(ent.selisih) || 0;
      oSh.appendRow([
        ent.idOpname,
        ent.tanggal || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm'),
        ent.petugas || 'Admin',
        String(ent.sku).trim().toUpperCase(),
        ent.namaBaju || '',
        ent.variant || '',
        Number(ent.stokSistem) || 0,
        Number(ent.stokFisik) || 0,
        deltaQty,
        Number(ent.nilaiSelisih) || 0,
        ent.catatan || '',
      ]);
      if (deltaQty !== 0) {
        adjustProductStockDelta(ent.sku, deltaQty);
      }
      appliedCount++;
    }
    if (appliedCount > 0) {
      appendSystemLogs(
        [
          {
            level: 'INFO',
            category: 'OPNAME',
            message: 'Stok Opname dicatat untuk ' + appliedCount + ' SKU',
          },
        ],
        deviceId
      );
    }
    return;
  }

  if (op.type === 'SALE') {
    var trx = p.transaction;
    if (!trx || !trx.noNota) return;
    var tSh = ensureSheet('Transaksi');
    if (findRowByFirstCol(tSh, trx.noNota) === -1) {
      tSh.appendRow([
        trx.noNota,
        trx.waktu,
        trx.kasir,
        trx.tipePembeli,
        trx.namaBakul || '-',
        trx.metodeBayar,
        Number(trx.subtotal) || 0,
        Number(trx.potongNota) || 0,
        Number(trx.totalAkhir) || 0,
        Number(trx.totalHpp) || 0,
        Number(trx.labaBersih) || 0,
        trx.cashReceived != null ? Number(trx.cashReceived) : '',
        trx.changeAmount != null ? Number(trx.changeAmount) : '',
        trx.adminOverride ? 'YES' : 'NO',
        JSON.stringify(trx.details || []),
      ]);

      var dSh = ensureSheet('Detail_Transaksi');
      var details = trx.details || [];
      for (var j = 0; j < details.length; j++) {
        var d = details[j];
        dSh.appendRow([
          trx.noNota,
          d.sku,
          d.namaBaju,
          d.variant,
          Number(d.qty) || 0,
          Number(d.hargaTerjadi) || 0,
          Number(d.subtotalItem) || 0,
          Number(d.hppItem) || 0,
          Number(d.labaItem) || 0,
        ]);
        // Atomic stock -qty deduction!
        adjustProductStockDelta(d.sku, -(Number(d.qty) || 0));
      }

      if (p.consignment) {
        var c = p.consignment;
        var cSh = ensureSheet('Konsinyasi_Bakul');
        if (findRowByFirstCol(cSh, c.idTitipan) === -1) {
          cSh.appendRow([
            c.idTitipan,
            c.noNotaAsal,
            c.tanggalAmbil,
            c.namaBakul,
            Number(c.dpAmount) || 0,
            c.status || 'AKTIF',
            c.settledMethod || '',
            c.settledAt || '',
            JSON.stringify(c.items || []),
            nowIso,
          ]);
        }
      }
      if (trx.tipePembeli === 'BAKUL' && trx.namaBakul && trx.namaBakul !== '-') {
        upsertSimpleMaster('Master_Bakul', trx.namaBakul);
      }
    }
    return;
  }

  if (op.type === 'RETUR_ITEM') {
    var cSh2 = ensureSheet('Konsinyasi_Bakul');
    var cRow = findRowByFirstCol(cSh2, p.idTitipan);
    if (cRow === -1 && p.noteSnapshot && p.noteSnapshot.idTitipan) {
      var snap = p.noteSnapshot;
      cSh2.appendRow([
        snap.idTitipan,
        snap.noNotaAsal || '',
        snap.tanggalAmbil || '',
        snap.namaBakul || '',
        Number(snap.dpAmount) || 0,
        snap.status || 'AKTIF',
        snap.settledMethod || '',
        snap.settledAt || '',
        JSON.stringify(snap.items || []),
        nowIso,
      ]);
      cRow = cSh2.getLastRow();
    }
    if (cRow === -1) return;
    var status = String(cSh2.getRange(cRow, 6).getValue()).trim().toUpperCase();
    if (status !== 'AKTIF') return;
    var items = JSON.parse(String(cSh2.getRange(cRow, 9).getValue() || '[]'));
    var actualDelta = 0;
    var targetSku = String(p.sku || '').trim().toUpperCase();
    for (var k = 0; k < items.length; k++) {
      if (String(items[k].sku || '').trim().toUpperCase() === targetSku) {
        var prevRetur = Number(items[k].qtyRetur) || 0;
        var qtyAmbil = Number(items[k].qtyAmbil) || 0;
        var nextRetur = Math.min(qtyAmbil, Math.max(0, prevRetur + Number(p.delta || 0)));
        actualDelta = nextRetur - prevRetur;
        items[k].qtyRetur = nextRetur;
      }
    }
    if (actualDelta !== 0) {
      cSh2.getRange(cRow, 9).setValue(JSON.stringify(items));
      cSh2.getRange(cRow, 10).setValue(nowIso);
      adjustProductStockDelta(targetSku, actualDelta);
    }
    return;
  }

  if (op.type === 'SETTLE_CONSIGNMENT') {
    var cSh3 = ensureSheet('Konsinyasi_Bakul');
    var cRow3 = findRowByFirstCol(cSh3, p.idTitipan);
    if (cRow3 === -1) return;
    cSh3.getRange(cRow3, 6, 1, 3).setValues([
      ['LUNAS', p.method || 'CASH', p.settledAt || nowIso],
    ]);
    cSh3.getRange(cRow3, 10).setValue(nowIso);
    return;
  }
}

function bootstrapIfEmpty(seed) {
  var nowIso = new Date().toISOString();
  var pSh = ensureSheet('Master_Produk');
  if (pSh.getLastRow() <= 1 && Array.isArray(seed.products)) {
    var rows = seed.products.map(function (p) {
      return [
        p.sku,
        p.name,
        p.category,
        p.variant,
        Number(p.stock) || 0,
        Number(p.hargaKulak) || 0,
        Number(p.hargaBakul) || 0,
        Number(p.hargaEceran) || 0,
        p.barcode || '',
        p.swatchColor || '#E11D48',
        nowIso,
      ];
    });
    if (rows.length) pSh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }

  if (Array.isArray(seed.categories)) {
    seed.categories.forEach(function (c) {
      upsertSimpleMaster('Master_Kategori', c);
    });
  }
  if (Array.isArray(seed.variants)) {
    seed.variants.forEach(function (v) {
      upsertSimpleMaster('Master_Varian', v);
    });
  }
  if (Array.isArray(seed.suppliers)) {
    seed.suppliers.forEach(function (s) {
      upsertSimpleMaster('Master_Supplier', s);
    });
  }
  if (Array.isArray(seed.bakuls)) {
    seed.bakuls.forEach(function (b) {
      upsertSimpleMaster('Master_Bakul', b);
    });
  }
  SpreadsheetApp.flush();
}

function readFullSnapshot() {
  // 1. Master_Produk
  var pSh = ensureSheet('Master_Produk');
  var products = [];
  if (pSh.getLastRow() > 1) {
    var pVals = pSh.getRange(2, 1, pSh.getLastRow() - 1, 11).getValues();
    for (var i = 0; i < pVals.length; i++) {
      var r = pVals[i];
      if (!r[0]) continue;
      products.push({
        sku: String(r[0]).trim().toUpperCase(),
        name: String(r[1] || '').trim(),
        category: String(r[2] || 'Atasan').trim(),
        variant: String(r[3] || 'All Size').trim(),
        stock: Number(r[4]) || 0,
        hargaKulak: Number(r[5]) || 0,
        hargaBakul: Number(r[6]) || 0,
        hargaEceran: Number(r[7]) || 0,
        barcode: String(r[8] || '').trim() || undefined,
        swatchColor: String(r[9] || '#E11D48').trim() || '#E11D48',
        daysSinceLastSale: 0,
      });
    }
  }

  // 2. Simple masters (Varian, Supplier, Bakul)
  function readCol1(name) {
    var s = ensureSheet(name);
    if (s.getLastRow() <= 1) return [];
    var v = s.getRange(2, 1, s.getLastRow() - 1, 1).getValues();
    var res = [];
    for (var x = 0; x < v.length; x++) {
      var val = String(v[x][0] || '').trim();
      if (val) res.push(val);
    }
    return res;
  }

  var categories = readCol1('Master_Kategori');
  var variants = readCol1('Master_Varian');
  var suppliers = readCol1('Master_Supplier');
  var bakuls = readCol1('Master_Bakul');

function formatSheetDateCell(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'dd/MM/yyyy HH:mm');
  }
  return String(val);
}

  // 3. Kulak_Supplier
  var kSh = ensureSheet('Kulak_Supplier');
  var supplierLogs = [];
  if (kSh.getLastRow() > 1) {
    var kVals = kSh.getRange(2, 1, kSh.getLastRow() - 1, 8).getValues();
    for (var a = kVals.length - 1; a >= 0; a--) {
      var kr = kVals[a];
      if (!kr[0]) continue;
      supplierLogs.push({
        idKulak: String(kr[0]),
        tanggal: formatSheetDateCell(kr[1]),
        supplier: String(kr[2] || ''),
        sku: String(kr[3] || ''),
        namaBaju: String(kr[4] || ''),
        qtyMasuk: Number(kr[5]) || 0,
        hargaKulak: Number(kr[6]) || 0,
        totalModal: Number(kr[7]) || 0,
      });
    }
  }

  // 3b. Stok_Opname
  var oSh = ensureSheet('Stok_Opname');
  var stockOpnameLogs = [];
  if (oSh.getLastRow() > 1) {
    var oVals = oSh.getRange(2, 1, oSh.getLastRow() - 1, 11).getValues();
    for (var o = oVals.length - 1; o >= 0; o--) {
      var orow = oVals[o];
      if (!orow[0]) continue;
      stockOpnameLogs.push({
        idOpname: String(orow[0]),
        tanggal: formatSheetDateCell(orow[1]),
        petugas: String(orow[2] || 'Admin'),
        sku: String(orow[3] || '').trim().toUpperCase(),
        namaBaju: String(orow[4] || ''),
        variant: String(orow[5] || ''),
        stokSistem: Number(orow[6]) || 0,
        stokFisik: Number(orow[7]) || 0,
        selisih: Number(orow[8]) || 0,
        nilaiSelisih: Number(orow[9]) || 0,
        catatan: String(orow[10] || ''),
      });
    }
  }

  // 4. Transaksi
  var tSh = ensureSheet('Transaksi');
  var transactions = [];
  if (tSh.getLastRow() > 1) {
    var tVals = tSh.getRange(2, 1, tSh.getLastRow() - 1, 15).getValues();
    for (var b = tVals.length - 1; b >= 0; b--) {
      var tr = tVals[b];
      if (!tr[0]) continue;
      var details = [];
      try {
        details = JSON.parse(String(tr[14] || '[]'));
      } catch (ignored) {}
      transactions.push({
        noNota: String(tr[0]),
        waktu: formatSheetDateCell(tr[1]),
        timestampMs: Date.now(),
        kasir: String(tr[2] || ''),
        tipePembeli: String(tr[3] || 'ECERAN'),
        namaBakul: String(tr[4] || '-'),
        metodeBayar: String(tr[5] || 'CASH'),
        subtotal: Number(tr[6]) || 0,
        potongNota: Number(tr[7]) || 0,
        totalAkhir: Number(tr[8]) || 0,
        totalHpp: Number(tr[9]) || 0,
        labaBersih: Number(tr[10]) || 0,
        cashReceived: tr[11] !== '' ? Number(tr[11]) : undefined,
        changeAmount: tr[12] !== '' ? Number(tr[12]) : undefined,
        adminOverride: String(tr[13]) === 'YES',
        isSynced: true,
        details: details,
      });
    }
  }

  // 5. Konsinyasi_Bakul
  var cSh = ensureSheet('Konsinyasi_Bakul');
  var consignments = [];
  if (cSh.getLastRow() > 1) {
    var cVals = cSh.getRange(2, 1, cSh.getLastRow() - 1, 10).getValues();
    for (var c = cVals.length - 1; c >= 0; c--) {
      var cr = cVals[c];
      if (!cr[0]) continue;
      var cItems = [];
      try {
        cItems = JSON.parse(String(cr[8] || '[]'));
      } catch (ignored) {}
      consignments.push({
        idTitipan: String(cr[0]),
        noNotaAsal: String(cr[1] || ''),
        tanggalAmbil: formatSheetDateCell(cr[2]),
        namaBakul: String(cr[3] || ''),
        dpAmount: Number(cr[4]) || 0,
        status: String(cr[5] || 'AKTIF'),
        settledMethod: cr[6] ? String(cr[6]) : undefined,
        settledAt: cr[7] ? formatSheetDateCell(cr[7]) : undefined,
        items: cItems,
      });
    }
  }

  // 6. _App_Config (PIN & Profil Toko sinkronisasi antar tablet)
  var ss = getSS();
  var sheetName = String(ss.getName() || '').trim();
  var spreadsheetId = String(ss.getId() || '').trim();
  var cfgSh = ensureSheet('_App_Config');
  var pins = {};
  var storeProfile = {};
  if (cfgSh.getLastRow() > 1) {
    var cfgVals = cfgSh.getRange(2, 1, cfgSh.getLastRow() - 1, 2).getValues();
    for (var g = 0; g < cfgVals.length; g++) {
      var k = String(cfgVals[g][0] || '').trim();
      var v = String(cfgVals[g][1] || '').replace(/^'/, '').trim();
      if ((k === 'adminPin' || k === 'kasirPin') && /^\d{4}$/.test(v)) {
        pins[k] = v;
      } else if (k === 'storeName' || k === 'storeAddress' || k === 'labelBrand') {
        storeProfile[k] = v;
      }
    }
  }

  // Ganti nama file Google Spreadsheet otomatis mengganti Nama Toko di semua tablet
  if (sheetName) {
    storeProfile.storeName = sheetName;
  }

  return {
    spreadsheetId: spreadsheetId,
    sheetName: sheetName,
    products: products,
    categories: categories,
    variants: variants,
    suppliers: suppliers,
    bakuls: bakuls,
    supplierLogs: supplierLogs,
    stockOpnameLogs: stockOpnameLogs,
    transactions: transactions,
    consignments: consignments,
    pins: pins,
    storeProfile: storeProfile,
  };
}

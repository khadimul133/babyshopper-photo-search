// BaBy Shopper Photo Search — single Node service (Railway second service).
// Adapted from proven Mom & Kids package ~/workspace/photo-search-railway.
// Local build only; not deployed. No secrets in code — env vars only (see .env.example).
//
// Scores are true cosine similarity in [-1, 1]. Threshold max(0.55, top-0.15),
// exact flag >= 0.92, limit 12/24, in-stock-first-within-0.03 (same as Mom & Kids).

// Thread caps must be set before native libs load.
for (const [k, v] of Object.entries({
  UV_THREADPOOL_SIZE: '1', OMP_NUM_THREADS: '1', VIPS_CONCURRENCY: '1',
  OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1', MALLOC_ARENA_MAX: '2',
})) process.env[k] ??= v;

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const SHOP = process.env.SHOPIFY_SHOP_DOMAIN || '79qizi-z0.myshopify.com';
const API_VERSION = process.env.SHOPIFY_API_VERSION || '2025-10';
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MIN || 15); // test may raise via env
const INDEX_PATH = process.env.INDEX_PATH || path.join(ROOT, 'data', 'index.json.gz');
const MODEL_CACHE = process.env.MODEL_CACHE_DIR || path.join(ROOT, 'models');
const DIM = 512;
const STOREFRONT = process.env.STOREFRONT_DOMAIN || 'babyshopperbd.shop';
const AUTO_SYNC = process.env.AUTO_SYNC !== '0';
const AUTO_SYNC_HOURS = Number(process.env.AUTO_SYNC_HOURS || 6);

const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- index (baked file; serves immediately, no sync needed) ----------
let products = [];        // lean metadata: {id,handle,title,url,price,stock,live}
let vecs = null;          // Int8Array quantized vectors, count*DIM (RAM: 16MB not 65MB)
let scales = null;        // Float32Array per-vector dequant scale
let norms = null;         // Float32Array, count
let vecProduct = null;    // Int32Array, count -> products index
let vecUrl = [];          // image url per vector
let vecCount = 0;         // live vector slots (arrays may have spare capacity)
let indexMeta = { products: 0, live: 0, images: 0, lastFull: null };

function quantizeInto(f, vi) {
  let max = 0, n = 0;
  for (let d = 0; d < DIM; d++) { const x = f[d] || 0; if (Math.abs(x) > max) max = Math.abs(x); n += x * x; }
  const scale = max / 127 || 1;
  for (let d = 0; d < DIM; d++) vecs[vi * DIM + d] = Math.max(-127, Math.min(127, Math.round((f[d] || 0) / scale)));
  scales[vi] = scale;
  norms[vi] = Math.sqrt(n) || 1;
}

function buildFromParsed(idx) {
  const entries = Object.entries(idx.products || {});
  let total = 0;
  for (const [, p] of entries) total += (p.imgs || []).length;
  products = []; vecUrl = [];
  vecs = new Int8Array(total * DIM);
  scales = new Float32Array(total);
  norms = new Float32Array(total);
  vecProduct = new Int32Array(total);
  let vi = 0, live = 0;
  for (const [id, p] of entries) {
    const pi = products.length;
    products.push({ id, handle: p.handle, title: p.title, url: p.url, price: String(p.price), stock: !!p.stock, live: p.live !== false });
    if (p.live !== false) live++;
    for (const im of p.imgs || []) {
      const buf = Buffer.from(im.v, 'base64');
      quantizeInto(new Float32Array(buf.buffer, buf.byteOffset, Math.min(DIM, buf.byteLength / 4)), vi);
      vecProduct[vi] = pi;
      vecUrl.push(im.url);
      vi++;
    }
  }
  vecCount = vi;
  indexMeta = { products: products.length, live, images: vi, lastFull: idx.lastFull || null };
}

function loadBinaryIndex() {
  // Low-RAM baked format (scripts/build-binary-index.mjs). Parsing the 91MB
  // JSON index peaked ~603MB RSS locally — over Railway Free 0.5GB — so the
  // deployed image loads vectors.i8 + vecmeta.bin + meta.json.gz instead.
  const meta = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data', 'meta.json.gz'))).toString('utf8'));
  const buf = fs.readFileSync(path.join(ROOT, 'data', 'vectors.i8'));
  vecs = new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const count = vecs.length / DIM;
  const vm = fs.readFileSync(path.join(ROOT, 'data', 'vecmeta.bin'));
  const vecmeta = new Float32Array(vm.buffer, vm.byteOffset, vm.byteLength / 4);
  scales = vecmeta.subarray(0, count);
  norms = vecmeta.subarray(count, count * 2);
  vecProduct = new Int32Array(count);
  products = []; vecUrl = [];
  let vi = 0, live = 0;
  for (const p of meta.products) {
    const pi = products.length;
    products.push({ id: p.id, handle: p.handle, title: p.title, url: p.url, price: String(p.price), stock: !!p.stock, live: p.live !== false });
    if (p.live !== false) live++;
    for (const url of p.imgs) {
      vecProduct[vi] = pi;
      vecUrl.push(url);
      vi++;
    }
  }
  if (vi !== count) throw new Error(`index mismatch meta ${vi} vs vectors ${count}`);
  vecCount = vi;
  indexMeta = { products: products.length, live, images: vi, lastFull: meta.lastFull || null };
}

function loadIndex() {
  const t0 = Date.now();
  if (fs.existsSync(path.join(ROOT, 'data', 'vectors.i8'))) {
    loadBinaryIndex();
  } else {
    const raw = fs.readFileSync(INDEX_PATH);
    const text = (INDEX_PATH.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8');
    buildFromParsed(JSON.parse(text));
  }
  log('index loaded', JSON.stringify(indexMeta), 'ms', Date.now() - t0, 'rssMB', Math.round(process.memoryUsage().rss / 1048576));
  if (global.gc) global.gc();
}

// ---------- model (lazy: /ping and /health never wait for it) ----------
let extractor = null, RawImage = null, modelLoading = null;
async function loadModel() {
  if (extractor) return;
  if (modelLoading) return modelLoading;
  modelLoading = (async () => {
    const t0 = Date.now();
    try {
      const sharp = (await import('sharp')).default;
      sharp.concurrency(1); sharp.cache(false);
      log('sharp concurrency', sharp.concurrency());
    } catch (e) { log('sharp setup failed', e.message); }
    const tf = await import('@huggingface/transformers');
    tf.env.cacheDir = MODEL_CACHE;
    tf.env.allowRemoteModels = false; // baked model only; no outbound needed to search
    RawImage = tf.RawImage;
    extractor = await tf.pipeline('image-feature-extraction', 'Xenova/clip-vit-base-patch32', { dtype: 'q8' });
    log('model ready ms', Date.now() - t0, 'rssMB', Math.round(process.memoryUsage().rss / 1048576));
  })();
  try { await modelLoading; } finally { modelLoading = null; }
}

// Serialize embeds: one decode+model run at a time.
let busy = Promise.resolve();
function exclusive(fn) { const r = busy.then(fn, fn); busy = r.catch(() => {}); return r; }

async function embed(buf) {
  await loadModel();
  return exclusive(async () => {
    const img = await RawImage.fromBlob(new Blob([buf]));
    const out = await extractor(img);
    return new Float32Array(out.data.slice(0, DIM));
  });
}

function search(vec, limit) {
  let qn = 0; for (let d = 0; d < DIM; d++) qn += vec[d] * vec[d];
  qn = Math.sqrt(qn) || 1;
  const best = new Map(); // product index -> {score, url}
  const count = vecCount;
  for (let vi = 0; vi < count; vi++) {
    const pi = vecProduct[vi];
    if (pi < 0 || !products[pi].live) continue;
    let dot = 0; const off = vi * DIM;
    for (let d = 0; d < DIM; d++) dot += vec[d] * vecs[off + d];
    const score = (dot * scales[vi]) / (qn * norms[vi]);
    const cur = best.get(pi);
    if (!cur || score > cur.score) best.set(pi, { score, url: vecUrl[vi] });
  }
  let rows = [...best.entries()].map(([pi, b]) => ({ pi, score: b.score, url: b.url }));
  rows.sort((a, b) => b.score - a.score);
  if (!rows.length) return [];
  const floor = Math.max(0.55, rows[0].score - 0.15);
  rows = rows.filter(r => r.score >= floor);
  // In-stock first among close matches (within 0.03 of group leader).
  const grouped = [];
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && rows[i].score - rows[j].score <= 0.03) j++;
    const g = rows.slice(i, j);
    g.sort((a, b) => (products[b.pi].stock - products[a.pi].stock) || (b.score - a.score));
    grouped.push(...g); i = j;
  }
  return grouped.slice(0, limit).map(r => {
    const p = products[r.pi];
    return {
      id: p.id, title: p.title, url: p.url, price: p.price, stock: p.stock,
      image: r.url + (r.url.includes('?') ? '&' : '?') + 'width=300',
      score: Math.round(r.score * 10000) / 10000, exact: r.score >= 0.92,
    };
  });
}

// ---------- Shopify sync / webhooks (background only, never blocks search) ----------
// Railway notes: disk is ephemeral and the service sleeps when idle. A full
// sync on every wake would burn the $5 credit and its result would be lost
// on sleep, so full sync is OFF unless ENABLE_FULL_SYNC=1. Baked index
// serves immediately; webhook updates apply in memory only (lost on
// restart/sleep) until a volume or periodic rebuild+redeploy is chosen.
// No keep-alive, no polling loop: nothing here holds the service awake.
let syncState = { indexing: false, queued: 0, lastAutoSync: null, lastAutoSyncResult: null, lastAutoSyncError: null };
const updateQueue = [];
let tokenCache = { token: null, exp: 0 };

async function shopifyToken() {
  if (tokenCache.token && Date.now() < tokenCache.exp) return tokenCache.token;
  const id = process.env.SHOPIFY_CLIENT_ID, secret = process.env.SHOPIFY_API_SECRET;
  if (!id || !secret) throw new Error('shopify env not set');
  const r = await fetch(`https://${SHOP}/admin/oauth/access_token`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  });
  if (!r.ok) throw new Error('token http ' + r.status);
  const j = await r.json();
  tokenCache = { token: j.access_token, exp: Date.now() + (j.expires_in ? (j.expires_in - 60) * 1000 : 3600e3) };
  return tokenCache.token;
}

async function gql(query, variables) {
  const token = await shopifyToken();
  const r = await fetch(`https://${SHOP}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-shopify-access-token': token },
    body: JSON.stringify({ query, variables }),
  });
  if (!r.ok) throw new Error('graphql http ' + r.status);
  const j = await r.json();
  if (j.errors) throw new Error('graphql ' + JSON.stringify(j.errors).slice(0, 200));
  return j.data;
}

const PRODUCT_FIELDS = `id title handle status onlineStoreUrl
  priceRangeV2 { minVariantPrice { amount } }
  variants(first: 100) { nodes { inventoryQuantity inventoryPolicy } }
  images(first: 3) { nodes { url } }`;

function productRecord(node) {
  const gid = String(node.id).split('/').pop();
  const stock = (node.variants?.nodes || []).some(v => v.inventoryPolicy === 'CONTINUE' || (v.inventoryQuantity ?? 0) > 0);
  return {
    id: gid, handle: node.handle, title: node.title,
    url: node.onlineStoreUrl || `https://babyshopperbd.shop/products/${node.handle}`,
    price: String(Math.round(Number(node.priceRangeV2?.minVariantPrice?.amount || 0))),
    stock, live: node.status === 'ACTIVE' && !!node.onlineStoreUrl,
    imageUrls: (node.images?.nodes || []).map(n => n.url),
  };
}

async function embedUrl(url) {
  const u = url + (url.includes('?') ? '&' : '?') + 'width=384';
  let res = await fetch(u);
  if (!res.ok) res = await fetch(url);
  if (!res.ok) throw new Error('image http ' + res.status);
  return embed(Buffer.from(await res.arrayBuffer()));
}

// Apply one product update in memory. Existing extra images are preserved:
// fetched images are merged in,
// never used to truncate a richer baked entry.
async function applyProduct(node) {
  const rec = productRecord(node);
  let pi = products.findIndex(p => p.id === rec.id);
  if (pi < 0) { pi = products.length; products.push({ ...rec }); indexMeta.products++; if (rec.live) indexMeta.live++; }
  else Object.assign(products[pi], rec);
  const have = new Set();
  for (let vi = 0; vi < vecCount; vi++) if (vecProduct[vi] === pi) have.add(vecUrl[vi]);
  const items = [];
  for (const url of rec.imageUrls) {
    if (have.has(url)) continue;
    try { items.push({ pi, url, vec: await embedUrl(url) }); }
    catch (e) { log('embed update failed', rec.id, e.message); }
  }
  appendVectors(items);
}

async function drainQueue() {
  if (syncState.indexing) return;
  syncState.indexing = true;
  while (updateQueue.length) {
    const job = updateQueue.shift();
    syncState.queued = updateQueue.length;
    try {
      if (job.type === 'delete') {
        const pi = products.findIndex(p => p.id === String(job.id));
        if (pi >= 0 && products[pi].live) { products[pi].live = false; indexMeta.live--; }
      } else {
        const data = await gql(`query($id: ID!) { product(id: $id) { ${PRODUCT_FIELDS} } }`,
          { id: `gid://shopify/Product/${job.id}` });
        if (data.product) await applyProduct(data.product);
      }
    } catch (e) { log('queue job failed', job.type, job.id, e.message); }
  }
  syncState.indexing = false;
}

async function fullSync() {
  if (syncState.indexing) return;
  syncState.indexing = true;
  try {
    let cursor = null, seen = 0;
    do {
      const data = await gql(
        `query($cursor: String) { products(first: 100, after: $cursor) { pageInfo { hasNextPage endCursor } nodes { ${PRODUCT_FIELDS} } } }`,
        { cursor });
      for (const node of data.products.nodes) { await applyProduct(node); seen++; }
      cursor = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
    } while (cursor);
    indexMeta.lastFull = Date.now();
    log('full sync done products', seen);
  } catch (e) { log('full sync failed', e.message); }
  syncState.indexing = false;
}


// ---------- server-side auto-sync (no Muse / no secret needed) ----------
// KHADIMUL 2026-12-17: updates must not depend on Muse's plan. This server
// checks the public storefront products.json itself: new/published products
// are embedded and added, deleted/draft products are removed from search,
// price/title/stock/image changes are applied — in memory, on top of the
// baked index. Sleep/restart loses in-memory updates, so sync re-runs after
// boot whenever the baked index is older than AUTO_SYNC_HOURS, and every
// AUTO_SYNC_HOURS while awake. Products with no Shopify images cannot be
// indexed and are skipped until images exist. AUTO_SYNC=0 disables.
//
// Variant images (KHADIMUL 2026-12-17 "sob variant er image o okhane jay"):
// desired image set per product = first-3 gallery + every unique variant
// featured image (deduped by URL without query). New products embed the
// full set; existing products missing variant images get them appended
// gradually, capped at AUTO_SYNC_MAX_EMBED embeds per sync (default 300)
// so there is no embed storm and search stays responsive. Append-only for
// missing images; old vectors are replaced only when a <=3-image product's
// gallery actually changed (stale URLs present). Products with >3 indexed
// images (e.g. the bag) are never truncated.
const baseUrl = u => String(u).split('?')[0];
function dedupeUrls(urls) {
  const seen = new Set(), out = [];
  for (const u of urls) {
    if (!u) continue;
    const b = baseUrl(u);
    if (seen.has(b)) continue;
    seen.add(b); out.push(u);
  }
  return out;
}

function appendVectors(items) {
  if (!items.length) return;
  const need = vecCount + items.length;
  if (need > norms.length) {
    // Grow with headroom so gradual variant appends do not copy the whole
    // vector array (25MB+ at ~50k images) on every sync.
    const cap = Math.max(need, Math.ceil(norms.length * 1.15) + 64);
    const nv = new Int8Array(cap * DIM); nv.set(vecs.subarray(0, vecCount * DIM)); vecs = nv;
    const ns = new Float32Array(cap); ns.set(scales.subarray(0, vecCount)); scales = ns;
    const nn = new Float32Array(cap); nn.set(norms.subarray(0, vecCount)); norms = nn;
    const np = new Int32Array(cap); np.set(vecProduct.subarray(0, vecCount)); vecProduct = np;
  }
  items.forEach((it, k) => {
    const vi = vecCount + k;
    quantizeInto(it.vec, vi);
    vecProduct[vi] = it.pi;
    vecUrl.push(it.url);
  });
  vecCount += items.length;
  indexMeta.images += items.length;
}

async function autoSync(reason) {
  if (syncState.indexing) return;
  syncState.indexing = true;
  const t0 = Date.now();
  try {
    const live = new Map();
    for (let page = 1; page <= 200; page++) {
      let r;
      for (let attempt = 1; ; attempt++) {
        try {
          r = await fetch(`https://${STOREFRONT}/products.json?limit=250&page=${page}`, {
            headers: { 'user-agent': 'Mozilla/5.0 (photo-search-autosync)' },
            signal: AbortSignal.timeout(60000),
          });
          break;
        } catch (e) {
          if (attempt >= 3) throw e;
          await new Promise(res => setTimeout(res, 5000 * attempt));
        }
      }
      if (!r.ok) throw new Error('products.json page ' + page + ' HTTP ' + r.status);
      const ps = (await r.json()).products || [];
      for (const p of ps) {
        const prices = (p.variants || []).map(v => parseFloat(v.price)).filter(x => x > 0);
        const gallery = (p.images || []).slice(0, 3).map(i => i.src).filter(Boolean);
        const variantImgs = dedupeUrls((p.variants || []).map(v => v.featured_image?.src));
        live.set(String(p.id), {
          id: String(p.id), title: p.title || '', handle: p.handle || '',
          url: `https://${STOREFRONT}/products/${p.handle}`,
          price: prices.length ? String(Math.round(Math.min(...prices))) : '0',
          stock: (p.variants || []).some(v => v.available),
          gallery,
          imgs: dedupeUrls([...gallery, ...variantImgs]),
        });
      }
      if (ps.length < 250) break;
      await new Promise(res => setTimeout(res, 250));
    }
    const liveBefore = products.filter(p => p.live).length;
    if (live.size < 50 || live.size < liveBefore * 0.7) {
      throw new Error(`live count ${live.size} vs index live ${liveBefore} — aborting sync, no changes`);
    }
    const byId = new Map(products.map((p, pi) => [p.id, pi]));
    const urlsByPi = new Map();
    for (let vi = 0; vi < vecCount; vi++) {
      const pi = vecProduct[vi];
      if (pi < 0) continue;
      if (!urlsByPi.has(pi)) urlsByPi.set(pi, []);
      urlsByPi.get(pi).push(vecUrl[vi]);
    }
    const removed = products.filter(p => p.live && !live.has(p.id));
    if (removed.length > liveBefore * 0.25) {
      throw new Error(`mass removal guard: ${removed.length}/${liveBefore} — aborting sync, no changes`);
    }
    let priceChanged = 0, titleChanged = 0, stockChanged = 0;
    const imgChanged = [];      // gallery actually changed -> replace old vectors
    const missingAppends = [];  // missing variant images -> append only
    for (const p of live.values()) {
      const pi = byId.get(p.id);
      if (pi === undefined) continue;
      const old = products[pi];
      if (p.price !== '0' && String(Math.round(parseFloat(old.price) || 0)) !== p.price) priceChanged++;
      if (p.title !== old.title || p.handle !== old.handle) titleChanged++;
      if (p.stock !== !!old.stock) stockChanged++;
      const oldUrls = urlsByPi.get(pi) || [];
      const oldBases = new Set(oldUrls.map(baseUrl));
      const desiredBases = new Set(p.imgs.map(baseUrl));
      const missing = p.imgs.filter(u => !oldBases.has(baseUrl(u)));
      const stale = oldUrls.filter(u => !desiredBases.has(baseUrl(u)));
      if (oldUrls.length <= 3 && stale.length && p.gallery.length) {
        imgChanged.push(p);
      } else if (missing.length) {
        missingAppends.push({ p, urls: missing });
      }
      if (p.price !== '0') old.price = p.price;
      old.title = p.title; old.handle = p.handle; old.url = p.url; old.stock = p.stock;
      if (!old.live) { old.live = true; indexMeta.live++; }
    }
    for (const p of removed) { p.live = false; indexMeta.live--; }

    const newProducts = [...live.values()].filter(p => !byId.has(p.id) && p.imgs.length);
    const toAdd = newProducts.slice(0, 100);
    let added = 0, imagesUpdated = 0, embedFailed = 0;
    let variantImagesAdded = 0, deferredVariantImages = 0;
    // Embed budget per sync: new products first, then gallery replacements,
    // then missing variant images. Whatever does not fit is deferred to the
    // next sync (append logic re-derives it), never an embed storm.
    let budget = Number(process.env.AUTO_SYNC_MAX_EMBED || 300);
    const appends = [];
    const embedBudgeted = async (pid, url) => {
      if (budget <= 0) return null;
      budget--;
      try { return await embedUrl(url); }
      catch (e) { embedFailed++; log('auto-sync embed failed', pid, e.message); return null; }
    };
    for (const p of toAdd) {
      if (budget <= 0) break;
      const items = [];
      for (const url of p.imgs) {
        const vec = await embedBudgeted(p.id, url);
        if (vec) items.push({ url, vec });
        if (budget <= 0) break;
      }
      if (!items.length) continue; // retried next sync; partial set is fine, rest appends later
      const pi = products.length;
      products.push({ id: p.id, handle: p.handle, title: p.title, url: p.url, price: p.price, stock: p.stock, live: true });
      indexMeta.products++; indexMeta.live++;
      for (const it of items) appends.push({ pi, url: it.url, vec: it.vec });
      added++;
    }
    for (const p of imgChanged) {
      if (budget < p.imgs.length) continue; // defer whole replacement, keep old images
      const pi = byId.get(p.id);
      const items = [];
      for (const url of p.imgs) {
        const vec = await embedBudgeted(p.id, url);
        if (vec) items.push({ url, vec });
      }
      if (!items.length) continue; // keep old images
      for (let vi = 0; vi < vecCount; vi++) {
        if (vecProduct[vi] === pi) { vecProduct[vi] = -1; indexMeta.images--; }
      }
      for (const it of items) appends.push({ pi, url: it.url, vec: it.vec });
      imagesUpdated++;
    }
    for (const { p, urls } of missingAppends) {
      const pi = byId.get(p.id);
      for (const url of urls) {
        if (budget <= 0) { deferredVariantImages++; continue; }
        const vec = await embedBudgeted(p.id, url);
        if (vec) { appends.push({ pi, url, vec }); variantImagesAdded++; }
      }
    }
    appendVectors(appends);
    syncState.lastAutoSync = new Date().toISOString();
    syncState.lastAutoSyncResult = {
      reason, live: live.size, added, removed: removed.length,
      priceChanged, titleChanged, stockChanged, imagesUpdated,
      variantImagesAdded, deferredVariantImages,
      deferredNew: newProducts.length - toAdd.length, embedFailed,
      ms: Date.now() - t0,
    };
    log('auto-sync done', JSON.stringify(syncState.lastAutoSyncResult),
      'products', indexMeta.products, 'live', indexMeta.live, 'images', indexMeta.images,
      'rssMB', Math.round(process.memoryUsage().rss / 1048576));
  } catch (e) {
    syncState.lastAutoSyncError = { at: new Date().toISOString(), reason, error: e.message };
    log('auto-sync failed', reason, e.message);
  }
  syncState.indexing = false;
  if (updateQueue.length) setImmediate(drainQueue);
}

function scheduleAutoSync() {
  if (!AUTO_SYNC) { log('auto-sync disabled (AUTO_SYNC=0)'); return; }
  const periodMs = AUTO_SYNC_HOURS * 3600e3;
  const check = () => {
    const last = syncState.lastAutoSync ? Date.parse(syncState.lastAutoSync) : 0;
    const bakedAge = indexMeta.lastFull ? Date.now() - indexMeta.lastFull : Infinity;
    if (process.env.AUTO_SYNC_FORCE === '1' || (last && Date.now() - last >= periodMs) || (!last && bakedAge >= periodMs)) {
      autoSync(last ? 'interval' : 'boot-stale-index');
    }
  };
  setTimeout(check, Number(process.env.AUTO_SYNC_FIRST_DELAY_MS || 45000)).unref?.();
  setInterval(check, 30 * 60e3).unref?.();
  log('auto-sync scheduled every', AUTO_SYNC_HOURS, 'h (storefront', STOREFRONT + ')');
}

// ---------- HTTP ----------
const ALLOWED_ORIGINS = new Set([
  'https://babyshopperbd.shop', 'https://www.babyshopperbd.shop',
  'https://79qizi-z0.myshopify.com',
]);
function corsOrigin(req) {
  const o = req.headers.origin;
  if (!o) return null;
  if (ALLOWED_ORIGINS.has(o)) return o;
  try { if (new URL(o).hostname.endsWith('.shopifypreview.com')) return o; } catch {}
  return null;
}

const hits = new Map(); // ip -> [timestamps]
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 10000) hits.clear();
  return arr.length > RATE_LIMIT;
}

function send(res, code, body, type = 'application/json', origin = null) {
  const headers = { 'content-type': type };
  if (origin) { headers['access-control-allow-origin'] = origin; headers['vary'] = 'Origin'; }
  res.writeHead(code, headers);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > max) { reject(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function health() {
  return {
    version: '1.0.0', products: indexMeta.products, live: indexMeta.live,
    images: indexMeta.images, indexed: indexMeta.images,
    indexing: syncState.indexing, queued: syncState.queued,
    autoSync: syncState.lastAutoSyncResult ? { at: syncState.lastAutoSync, ...syncState.lastAutoSyncResult } : null,
    autoSyncError: syncState.lastAutoSyncError,
    lastFull: indexMeta.lastFull ? new Date(indexMeta.lastFull).toISOString() : null,
  };
}

const DEMO = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Photo Search demo</title><body style="font-family:sans-serif;max-width:640px;margin:24px auto;padding:0 16px">
<h2>Search by photo</h2><input type="file" accept="image/*" id="f"><pre id="o"></pre>
<script>f.onchange=async()=>{o.textContent='Searching...';const r=await fetch('/search',{method:'POST',headers:{'content-type':'image/jpeg'},body:f.files[0]});o.textContent=JSON.stringify(await r.json(),null,1)};</script>`;

// Storefront widget bundle (design JS + injected CSS + preset endpoint):
// theme needs only one <script src=".../widget.js" defer></script> tag.
const WIDGET_JS = fs.readFileSync(path.join(ROOT, 'widget', 'widget.js'), 'utf8');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const origin = corsOrigin(req);
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, origin ? {
        'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST,GET,OPTIONS',
        'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin',
      } : {});
      return res.end();
    }
    if (req.method === 'GET' && url.pathname === '/ping') return send(res, 200, { ok: true }, 'application/json', origin);
    if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/status')) return send(res, 200, health(), 'application/json', origin);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/demo')) return send(res, 200, DEMO, 'text/html; charset=utf-8', origin);
    if (req.method === 'GET' && url.pathname === '/auth') return send(res, 200, 'Photo Search auth endpoint OK', 'text/plain', origin);
    if (req.method === 'GET' && url.pathname === '/widget.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'public, max-age=300' });
      return res.end(WIDGET_JS);
    }

    if (req.method === 'POST' && url.pathname === '/search') {
      const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      if (rateLimited(ip)) return send(res, 429, { error: 'rate limited' }, 'application/json', origin);
      const buf = await readBody(req, 5 * 1024 * 1024);
      if (!buf.length) return send(res, 400, { error: 'empty body' }, 'application/json', origin);
      const limit = Math.min(24, Math.max(1, Number(url.searchParams.get('limit') || 12)));
      const t0 = Date.now();
      const vec = await embed(buf);
      const results = search(vec, limit);
      log('search', results.length, 'results ms', Date.now() - t0, 'top', results[0]?.score ?? null);
      return send(res, 200, { results, ms: Date.now() - t0 }, 'application/json', origin);
    }

    if (req.method === 'POST' && url.pathname === '/webhooks') {
      const buf = await readBody(req, 1024 * 1024);
      const secret = process.env.SHOPIFY_API_SECRET;
      if (!secret) return send(res, 503, { error: 'webhook secret not configured' });
      const given = req.headers['x-shopify-hmac-sha256'] || '';
      const calc = crypto.createHmac('sha256', secret).update(buf).digest('base64');
      const a = Buffer.from(given), b = Buffer.from(calc);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return send(res, 401, { error: 'bad hmac' });
      const topic = req.headers['x-shopify-topic'] || '';
      let payload = {}; try { payload = JSON.parse(buf.toString('utf8')); } catch {}
      const id = payload.id;
      if (id && topic.startsWith('products/')) {
        updateQueue.push({ type: topic === 'products/delete' ? 'delete' : 'update', id });
        syncState.queued = updateQueue.length;
        setImmediate(drainQueue);
      }
      log('webhook', topic, id || '');
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { error: 'not found' }, 'application/json', origin);
  } catch (e) {
    log('error', req.method, url.pathname, e.message);
    return send(res, e.code || 500, { error: e.code === 413 ? 'too large' : 'failed' }, 'application/json', origin);
  }
});

loadIndex();
server.listen(PORT, '0.0.0.0', () => {
  log('photo-search listening port', PORT, 'rssMB', Math.round(process.memoryUsage().rss / 1048576));
  const stale = !indexMeta.lastFull || Date.now() - indexMeta.lastFull > 24 * 3600e3;
  if (stale && process.env.ENABLE_FULL_SYNC === '1') {
    log('full sync scheduled (background)');
    setTimeout(() => fullSync(), 2000).unref?.();
  } else if (stale) {
    log('index stale but ENABLE_FULL_SYNC!=1; serving baked index (Railway credit/ephemeral design)');
  }
  scheduleAutoSync();
});

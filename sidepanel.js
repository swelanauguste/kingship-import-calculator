import { DEFAULT_SETTINGS, CATEGORY_REVISION, upgradeCategories, calculate, validateSettings, money, summary, rateDescription, isAmazonUS } from './calculator.js';

const $ = id => document.getElementById(id);
const isExtension = Boolean(globalThis.chrome?.runtime?.id);
const storage = isExtension ? chrome.storage.local : {
  async get(keys) {
    return Object.fromEntries(keys.map(key => {
      try { return [key, JSON.parse(localStorage.getItem(`kingship:${key}`))]; } catch { return [key, null]; }
    }));
  },
  async set(values) {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(`kingship:${key}`, JSON.stringify(value));
  }
};
let settings = structuredClone(DEFAULT_SETTINGS);
let saved = [];
let result = null;
let pendingCapture = null;
let toastTimer;
let draftTimer;
let storageQueue = Promise.resolve();
const fields = ['title', 'price', 'quantity', 'shipping', 'usTax', 'url', 'weight', 'weightUnit', 'category', 'markupType', 'markupValue'];
const rateFields = ['exchangeRate', 'freightPerLb', 'minimumLb', 'weightIncrement', 'fixedFees', 'insurancePercent'];
const inputData = () => ({
  ...Object.fromEntries(fields.map(key => [key, $(key).value])),
  amazonFee: $('amazonFee').checked
});
const safeUrl = raw => {
  try { const url = new URL(raw); return ['http:', 'https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
};

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6500);
}

// Serialize writes so a slower prior autosave cannot replace a newer purchase.
function persist(values) {
  const next = storageQueue.then(() => storage.set(values));
  storageQueue = next.catch(() => {});
  return next;
}

function saveDraft() {
  clearTimeout(draftTimer);
  const draft = inputData();
  return persist({ draft });
}

function view(name) {
  for (const section of ['calculator', 'saved', 'settings']) $(`view-${section}`).hidden = section !== name;
  for (const tab of document.querySelectorAll('[data-view]')) {
    const active = tab.dataset.view === name;
    tab.classList.toggle('active', active);
    if (active) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
  }
  window.scrollTo({ top: 0 });
}

function categoryOptions(selected = $('category').value) {
  $('category').replaceChildren(new Option('Choose a category', ''));
  for (const category of settings.categories) $('category').add(new Option(`${category.name} · ${category.rate}%`, category.id));
  $('category').value = settings.categories.some(item => item.id === selected) ? selected : '';
}

function setInput(data) {
  const defaults = { quantity: '1', weightUnit: 'lb', markupType: 'none', markupValue: '0' };
  $('amazonFee').checked = data.amazonFee ?? isAmazonUS(data.url);
  for (const key of fields) $(key).value = data[key] ?? defaults[key] ?? '';
  update();
}

function update() {
  const data = inputData();
  $('markupValue').disabled = data.markupType === 'none';
  $('markupValue').step = data.markupType === 'amount' ? '0.01' : '0.0001';
  $('markup-value-label').textContent = data.markupType === 'amount' ? 'Markup per unit (EC$)' : data.markupType === 'percent' ? 'Markup on landed unit cost (%)' : 'Markup value';
  $('pricing').hidden = true;
  $('warnings').replaceChildren();
  $('warnings').hidden = true;
  try {
    result = calculate(data, settings);
    $('total').textContent = money(result.total);
    $('budget').textContent = `Budget about EC$${Math.ceil(result.total).toLocaleString('en-US')} to bring it home.`;
    $('exchange-row').hidden = !data.amazonFee;
    $('exchange-total').textContent = money(result.exchangeFee);
    $('goods-total').textContent = money(result.goods);
    $('freight-label').textContent = `Air freight · ${Number(result.billedLb.toFixed(3))} lb billed`;
    $('freight-total').textContent = money(result.freight);
    $('fees-total').textContent = money(result.fees);
    $('duties-total').textContent = money(result.duties);
    if (result.pricing.type !== 'none') {
      $('pricing').hidden = false;
      $('selling-price').textContent = money(result.pricing.sellingPrice);
      $('unit-cost').textContent = money(result.pricing.unitCost);
      $('markup-detail').textContent = result.pricing.type === 'percent' ? `Markup / unit · ${result.pricing.value}%` : 'Fixed markup / unit';
      $('markup-per-unit').textContent = money(result.pricing.markupPerUnit);
      $('selling-total').textContent = money(result.pricing.sellingTotal);
      $('gross-profit').textContent = money(result.pricing.profit);
    }
    $('tax-detail').textContent = `${rateDescription(result.category)} applied to ${money(result.taxBase)}. US$1 = EC$${settings.exchangeRate}.`;
    $('weight-hint').textContent = `${Number(result.weightLb.toFixed(3))} lb entered → ${Number(result.billedLb.toFixed(3))} lb billed. Weight covers the whole shipment.`;
    const warnings = [...result.warnings];
    if (data.url && !safeUrl(data.url)) warnings.push('The product link is invalid and will not be saved.');
    if (warnings.length) {
      const title = document.createElement('strong'); title.textContent = 'CHECK YOUR ASSUMPTIONS';
      const list = document.createElement('ul');
      for (const warning of warnings) { const item = document.createElement('li'); item.textContent = warning; list.append(item); }
      $('warnings').append(title, list);
      $('warnings').hidden = false;
    }
    $('breakdown').hidden = false;
    $('calculation-hint').hidden = true;
  } catch (error) {
    result = null;
    $('total').textContent = 'EC$—';
    $('budget').textContent = 'A little clarity before you buy.';
    $('breakdown').hidden = true;
    $('calculation-hint').hidden = false;
    $('calculation-hint').textContent = error.message;
    $('weight-hint').textContent = 'Use the packed weight of the whole shipment, including outer packaging.';
  }
  $('save').disabled = !result;
  $('copy').disabled = !result;
}

function showCapture(product) {
  if (!product?.id || typeof product.title !== 'string') return;
  pendingCapture = product;
  $('capture-title').textContent = product.title || 'Product page';
  $('capture-note').textContent = `${product.price != null ? `US$${Number(product.price).toFixed(2)} · ` : ''}${product.note || 'Check all product details before using them.'}`;
  $('capture-preview').hidden = false;
}

function addCategoryRow(category) {
  const row = document.createElement('div'); row.className = 'category-row'; row.dataset.id = category.id;
  const name = document.createElement('input'); name.type = 'text'; name.value = category.name; name.required = true; name.maxLength = 120; name.setAttribute('aria-label', 'Category name');
  const rate = document.createElement('input'); rate.type = 'number'; rate.min = '0'; rate.step = 'any'; rate.value = category.rate; rate.required = true; rate.setAttribute('aria-label', 'Combined estimated tax rate (%)');
  const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×'; remove.className = 'delete-category'; remove.setAttribute('aria-label', 'Remove category'); remove.addEventListener('click', () => row.remove());
  row.append(name, rate, remove); $('category-editor').append(row);
}

function fillSettings() {
  for (const key of [...rateFields, 'taxBase', 'source', 'checkedDate']) $(key).value = settings[key];
  $('category-editor').replaceChildren();
  settings.categories.forEach(addCategoryRow);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Summary copied.');
  } catch {
    // A selectable fallback also works when clipboard permission is unavailable.
    const area = document.createElement('textarea'); area.value = text; area.setAttribute('aria-label', 'Summary to copy'); area.rows = 12;
    const close = document.createElement('button'); close.textContent = 'Close'; close.className = 'secondary';
    const dialog = document.createElement('dialog'); dialog.style.cssText = 'width:90%;max-width:550px;border:1px solid #dce2d9;border-radius:12px;padding:18px';
    close.onclick = () => { dialog.close(); dialog.remove(); };
    dialog.append(area, close); document.body.append(dialog); dialog.showModal(); area.focus(); area.select();
    toast('Select and copy the summary shown.');
  }
}

function renderSaved() {
  $('saved-count').textContent = saved.length;
  $('export').hidden = !saved.length;
  $('saved-list').replaceChildren();
  if (!saved.length) {
    const empty = document.createElement('div'); empty.className = 'empty-state';
    const icon = document.createElement('span'); icon.textContent = '↗'; icon.setAttribute('aria-hidden', 'true');
    empty.append(icon, 'Your next good find belongs here. Save an estimate to compare it later.'); $('saved-list').append(empty);
  }
  for (const entry of saved) {
    const card = document.createElement('article'); card.className = 'saved-card';
    const title = document.createElement('h2'); title.textContent = entry.input.title || 'Untitled purchase';
    const amount = document.createElement('div'); amount.className = 'saved-total'; amount.textContent = money(entry.result.total);
    const detail = document.createElement('p'); detail.textContent = `${new Date(entry.createdAt).toLocaleDateString()} · ${entry.result.billedLb} lb billed · ${entry.result.category.rate}% estimated tax`;
    const rate = document.createElement('p'); rate.textContent = `Rates checked: ${entry.settings.checkedDate || 'unconfirmed'}`;
    const row = document.createElement('div'); row.className = 'button-row';
    const recalc = document.createElement('button'); recalc.className = 'small-button'; recalc.textContent = 'Recalculate';
    recalc.onclick = () => {
      setInput(entry.input); saveDraft().catch(error => toast(error.message)); view('calculator');
      toast('Purchase loaded using your current rate settings. The saved estimate is unchanged.');
    };
    const copy = document.createElement('button'); copy.className = 'small-button'; copy.textContent = 'Copy'; copy.onclick = () => copyText(summary(entry.input, entry.result, entry.settings));
    const remove = document.createElement('button'); remove.className = 'small-button'; remove.textContent = 'Delete';
    remove.onclick = async () => {
      remove.disabled = true;
      try { const next = saved.filter(item => item.id !== entry.id); await persist({ saved: next }); saved = next; renderSaved(); toast('Saved estimate deleted.'); } catch { remove.disabled = false; toast('Could not delete the saved estimate.'); }
    };
    row.append(recalc, copy, remove); card.append(title, amount, detail, rate);
    if (entry.result.pricing && entry.result.pricing.type !== 'none') {
      const pricing = document.createElement('p');
      pricing.textContent = `Sell / unit: ${money(entry.result.pricing.sellingPrice)} · Gross profit: ${money(entry.result.pricing.profit)}`;
      card.append(pricing);
    }
    const url = safeUrl(entry.input.url);
    if (url) { const link = document.createElement('a'); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.className = 'saved-link'; link.textContent = 'Open product ↗'; card.append(link); }
    card.append(row); $('saved-list').append(card);
  }
}

for (const tab of document.querySelectorAll('[data-view]')) tab.addEventListener('click', () => view(tab.dataset.view));
$('estimate-form').addEventListener('submit', event => event.preventDefault());
$('estimate-form').addEventListener('input', event => {
  if (event.target === $('url')) $('amazonFee').checked = isAmazonUS(event.target.value);
  update(); clearTimeout(draftTimer);
  draftTimer = setTimeout(() => { saveDraft().catch(() => toast('Could not save your draft.')); }, 250);
});
$('load-example').addEventListener('click', () => {
  setInput({ title: 'IPEVO V4K document camera', price: '108.55', quantity: '1', shipping: '0', usTax: '0', weight: '1.88', weightUnit: 'lb', category: 'camera', url: 'https://www.bhphotovideo.com/c/product/1694948-REG/ipevo_v4k_ultra_high_definition.html' });
  saveDraft().catch(() => toast('Could not save your draft.'));
  toast('Example loaded with your current settings. Starting settings produce EC$463.92.');
});
$('reset').addEventListener('click', () => { setInput({}); saveDraft().catch(() => toast('Could not save your draft.')); });
$('capture').addEventListener('click', async () => {
  $('capture').disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: 'CAPTURE_ACTIVE_TAB' });
    if (response.error) throw new Error(response.error);
    showCapture(response.product);
  } catch (error) { toast(error.message); } finally { $('capture').disabled = false; }
});
$('dismiss-capture').addEventListener('click', async () => {
  $('capture-preview').hidden = true; pendingCapture = null;
  try { await persist({ pendingCapture: null }); } catch { toast('Could not dismiss the saved capture.'); }
});
$('apply-capture').addEventListener('click', async () => {
  if (!pendingCapture) return;
  // Clear the previous purchase's checkout costs and weight; never carry those to a new item.
  setInput({ title: pendingCapture.title, url: safeUrl(pendingCapture.url), price: pendingCapture.currency === 'USD' && Number(pendingCapture.price) > 0 ? String(pendingCapture.price) : '' });
  $('capture-preview').hidden = true; pendingCapture = null;
  try { await persist({ pendingCapture: null, draft: inputData() }); } catch { toast('Could not save the captured product.'); }
  toast('Product applied. Confirm price, U.S. costs, packaged weight, and category.');
});
$('save').addEventListener('click', async () => {
  if (!result) return;
  $('save').disabled = true;
  const input = inputData(); input.url = safeUrl(input.url);
  const entry = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), input, result: structuredClone(result), settings: structuredClone(settings) };
  try { const next = [entry, ...saved]; await persist({ saved: next }); saved = next; renderSaved(); toast('Estimate saved with a snapshot of your rates.'); }
  catch { toast('Could not save. Your browser storage may be full; export your existing estimates.'); }
  finally { update(); }
});
$('copy').addEventListener('click', () => {
  if (result) { const input = inputData(); input.url = safeUrl(input.url); copyText(summary(input, result, settings)); }
});
$('add-category').addEventListener('click', () => addCategoryRow({ id: crypto.randomUUID(), name: '', rate: 0 }));
$('settings-form').addEventListener('submit', async event => {
  event.preventDefault(); $('settings-error').textContent = '';
  try {
    const next = Object.fromEntries(rateFields.map(key => [key, Number($(key).value)]));
    Object.assign(next, { categoryRevision: CATEGORY_REVISION, taxBase: $('taxBase').value, source: $('source').value.trim(), checkedDate: $('checkedDate').value });
    next.categories = [...$('category-editor').children].map(row => ({ id: row.dataset.id, name: row.children[0].value.trim(), rate: Number(row.children[1].value) }));
    validateSettings(next);
    await persist({ settings: next }); settings = next; categoryOptions(); update();
    toast('Settings saved. Your current estimate has been recalculated.');
  } catch (error) { $('settings-error').textContent = error.message; }
});
$('export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), settings, saved }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'kingship-estimates.json'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});

async function init() {
  if (!isExtension) { $('capture').disabled = true; $('preview-note').hidden = false; }
  try {
    const data = await storage.get(['settings', 'saved', 'draft', 'pendingCapture']);
    if (data.settings) {
      try { settings = upgradeCategories(data.settings); }
      catch { toast('Stored settings were invalid. Starting settings loaded; please review them.'); }
      if (settings !== data.settings) await persist({ settings });
    }
    saved = Array.isArray(data.saved) ? data.saved.filter(entry => entry?.input && entry?.result?.category && entry?.settings && Number.isFinite(entry.result.total)) : [];
    categoryOptions(); fillSettings(); renderSaved();
    if (data.draft) setInput(data.draft); else update();
    if (data.pendingCapture) showCapture(data.pendingCapture);
    if (isExtension) chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.pendingCapture?.newValue) showCapture(changes.pendingCapture.newValue);
      if (changes.captureError?.newValue) toast(changes.captureError.newValue.message);
    });
  } catch { categoryOptions(); fillSettings(); renderSaved(); update(); toast('Storage is unavailable. You can calculate, but changes may not persist.'); }
}
init();

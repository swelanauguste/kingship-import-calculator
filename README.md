# kingship · Import Calculator

A private Chrome side-panel extension for estimating the landed cost of a purchase shipped to Saint Lucia. Runs locally with no account, server, API key, analytics, or dependencies.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select this repository folder (`kingship-import-calculator`), containing `manifest.json`.
4. Pin **kingship · Import Calculator** from Chrome's Extensions menu.
5. Open a product page and click the kingship icon. The side panel opens with a captured product for you to review.

Requires Chrome 116 or newer. No compilation or `npm install` is needed. After changing files, click **Reload** on the extension's card in `chrome://extensions`, then reopen the panel.

## Use it

- **Calculate:** enter unit price in USD, quantity, total U.S. shipping/tax, packaged weight for the entire shipment, and an import category. Results update as you type. Enter **0** to confirm free shipping or no sales tax; blank fields are explicitly labeled unknown and counted as zero.
- **Amazon US exchange fee** defaults on for amazon.com links. The optional 1% estimate applies to the converted checkout total including U.S. shipping and sales tax. It increases landed cost without changing the import tax base or insurance. Turn it off if your rate already includes the fee.
- **Read current product page:** captures the title, a clean product URL, and an unambiguous USD price where available. Click **Use product** to apply the capture. This clears previous checkout costs, quantity, category, and weight. Confirm the selected variant and checkout amounts yourself.
- **Settings:** edit the USD/XCD conversion rate, air freight rate, minimum and rounding increment, handling/basic insurance, optional extra insurance, tax base, and categories. Add a source and date when you confirm the settings. Press **Save settings** to apply changes.
- **Save estimate:** keeps the purchase, breakdown, and a snapshot of the rates used. **Copy** in Saved uses that snapshot; **Recalculate** loads the purchase with your current settings, preserving the saved original. Delete individual entries or export them as JSON. Export is a readable backup; this version has no import/restore interface.
- **Try example:** loads the supplied IPEVO V4K purchase using your current settings. **Clear purchase** resets the draft without deleting saved estimates or settings.

### Markup and selling prices

Under **Your selling price**, choose **Fixed amount per unit (EC$)** or **Percentage of landed unit cost (%)**, then enter the markup. Leave **No markup** selected for a cost-only estimate.

The calculator first divides the landed shipment cost by quantity and rounds to cents. Fixed markup adds the entered EC$ amount to each unit; percentage markup applies the entered percentage to that landed unit cost and rounds the markup to cents. It shows the suggested unit selling price, total sales at that price, and estimated gross profit (total sales minus the actual shipment cost). Gross profit is before selling fees, overhead, and sales taxes. Per-unit rounding can cause a few cents of difference between the total markup and gross profit.

For the EC$463.92 camera, **25% markup → EC$579.90 selling price**, with EC$115.98 estimated gross profit. **EC$100 fixed markup → EC$563.92 selling price**. These figures are in XCD, and markup does not change import duties or the landed total. Amounts allow two decimal places; percentages allow four. Markup inputs and results are kept in drafts, saved snapshots, copied summaries, and JSON exports. Earlier saved estimates remain readable with no markup applied.

## Starting assumptions — confirm before use

These are illustrative settings derived from the user's example, **not independently verified West Tech tariffs or official Customs rules**:

| Setting | Starting value |
| --- | --- |
| EC$ per US$1 | 2.7169 |
| Air freight | EC$10 per billed lb |
| Minimum weight | 1 lb |
| Round weight upward | To the next whole lb |
| Fixed handling + basic insurance | EC$6 per shipment |
| Additional insurance | 0% |
| Digital Camera combined tax estimate | 44.56% |
| Combined tax calculation base | Purchase + U.S. shipping/tax + freight + fees |
| Rate confirmation date | Unconfirmed |

The combined tax base is inferred from the example to reproduce its total. Confirm both the percentage and its base with the carrier. The custom category starts at 0%; change it before relying on it.

The category menu includes these user-supplied combined estimates, with a separate option for each item:

| Rate | Categories |
| --- | --- |
| 6.00% | Laptops, tablets, computer parts, books |
| 22.06% | Printers, wireless routers, laptop chargers |
| 44.56% | Digital cameras, video cameras, cell phones |
| 55.81% | Brake pads, vehicle wheels, stoves |
| 21.75% | Webcams, scanners, servers, network switches, solar panels, air fryers, incubators |
| 34% | Blood pressure monitors, nebulizers |
| 44.25% | Security cameras, refrigerators, air conditioners |
| 25% | Service charge, VAT & health levy |

The 25% option combines a 10% service charge, 12.5% VAT and a 2.5% health levy on the same configured tax base. It replaces the other category rate for that estimate. The calculator rounds the combined charge once.

On upgrading from version 1.0, missing categories are added automatically. Existing custom categories, edited rates, saved estimates, and other settings are preserved. Subsequent category deletions are respected.

The default example (US$108.55, 1.88 lb, quantity 1, confirmed US$0 shipping and sales tax) produces:

| Charge | XCD |
| --- | ---: |
| Purchase | EC$294.92 |
| Freight, billed at 2 lb | EC$20.00 |
| Handling + insurance | EC$6.00 |
| Estimated duties + taxes | EC$143.00 |
| **Total** | **EC$463.92** |

The alternative US$99 purchase produces EC$426.41. Each charge is rounded to cents before summing, so the displayed breakdown adds to the total. Packaged weight is for the whole shipment and is **not multiplied by quantity**.

This models a single shipment with a single combined import category. It does not model multiple packages, sea freight, dimensional weight calculations, individual statutory levies, thresholds, concessions, or special goods. Where dimensional billing applies, enter the carrier's chargeable weight. All totals are estimates; final carrier charges and Customs assessments can differ.

## Capture and privacy

Chrome permissions are limited to `sidePanel`, `storage`, `activeTab`, and `scripting`. There are no permanent website permissions or background content scripts. Page reading occurs only when you click the extension icon or capture button. If access has expired after switching sites, click the toolbar icon again.

Capture uses a single Product offer in JSON-LD, USD product metadata, or selected Amazon/B&H price elements. Ambiguous currencies, price ranges, and multiple offers require manual entry. Amazon can display non-USD currencies, so a bare `$` price without an explicit USD signal is left for manual entry. Shipping weight, checkout tax, and shipping costs are never guessed. Retailer markup can change.

Product titles, inputs, settings, and saved estimates stay in `chrome.storage.local` on this Chrome profile. They are not sent anywhere or synced through an account. Capture strips URL query strings and fragments. There is no network code, remote script, or external font in the extension. Opening a product/source link navigates normally. Removing the extension removes its local data; export first if you want to keep it.

## Development and checks

The extension uses browser-native JavaScript ES modules, HTML, and CSS to avoid a build toolchain for personal use. The calculation engine is independent of Chrome, and capture is a self-contained injected function.

```sh
npm test
npm run check
```

Node.js 18+ is needed only for these development checks. Automated tests cover both sample quotes, currencies, rounding, quantity, kg/lb conversion, missing inputs, configurable tax bases, invalid settings, safe extraction, and the background capture flow.

For interface development:

```sh
npm run preview
```

Open `http://127.0.0.1:4173/sidepanel.html`. The preview uses a separate browser-local store and disables product capture. It does not require loading the extension. The real extension needs no preview server.

Manual extension smoke test:

1. Load unpacked and click the toolbar icon on an HTTPS product page. Check that the panel opens and offers a product to review.
2. Apply the product; confirm the fields, select a category, and supply packaged weight.
3. Try the IPEVO example with starting settings; check EC$463.92.
4. Save it, change a rate, and verify the current estimate changes while the saved copy retains its original total.
5. Reopen the panel; verify draft/settings/saved entries persist.
6. On a restricted page such as `chrome://extensions`, check that manual calculation remains usable when capture is unavailable.

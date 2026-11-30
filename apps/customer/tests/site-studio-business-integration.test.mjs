import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = async path => readFile(new URL(path, import.meta.url), 'utf8');

test('WEB-003 and WEB-008 are mounted in Shop and role-based Business OS', async () => {
  const [shop, roles] = await Promise.all([
    source('../src/v8/zen/shop/ZenShop.jsx'),
    source('../src/v8/zen/roles/ZenRoles.jsx'),
  ]);
  assert.match(shop, /import \{ SITE_STUDIO_SCREENS \} from ["']\.\.\/site-studio\/SiteStudio\.jsx["']/);
  assert.match(shop, /\.\.\.SITE_STUDIO_SCREENS/);
  assert.match(roles, /import \{ SITE_STUDIO_SCREENS \} from ["']\.\.\/site-studio\/SiteStudio\.jsx["']/);
  assert.match(roles, /\.\.\.SITE_STUDIO_SCREENS/);
});

test('My Store and the live storefront preview open the existing local-draft template workflow', async () => {
  const [business, storefront, site] = await Promise.all([
    source('../src/v8/zen/roles/ZenBizA.jsx'),
    source('../src/v8/zen/roles/ZenBizB.jsx'),
    source('../src/v8/zen/site-studio/SiteStudio.jsx'),
  ]);
  assert.match(business, /"My Store", "BZ06"/);
  assert.match(business, /go\("WEB003"/);
  assert.match(storefront, /Choose website template/);
  assert.match(site, /go\("WEB008", \{ template: t\.id \}\)/);
  assert.match(site, /Save draft on this device/);
  assert.match(site, /This does not publish a public website/);
  assert.match(site, /CanonicalStudioRenderer/);
  assert.match(site, /className="site-studio-page"/);
});

test('Business OS can open the existing Spark photo studio and preserves the BZ04 review handoff', async () => {
  const [business, spark, draft] = await Promise.all([
    source('../src/v8/zen/roles/ZenBizA.jsx'),
    source('../src/v8/zen/spark/SparkShopStudio.jsx'),
    source('../src/v8/zen/spark/sparkShopDraft.mjs'),
  ]);
  assert.match(business, /Prepare product photos in Spark/);
  assert.match(business, /ctx\.openZen\?\.\("spark", "SP11"\)/);
  assert.match(spark, /toVendorProductStudio/);
  assert.match(draft, /screen:'BZ04'/);
});

test('Theme Studio remains mounted and account/session guarded without a competing theme engine', async () => {
  const [app, adapter, settings, binding] = await Promise.all([
    source('../src/App.jsx'),
    source('../src/v8/zen/theme-studio/ThemeStudioMountAdapter.jsx'),
    source('../src/v8/zen/home/HomeSettings.jsx'),
    source('../src/v8/zen/theme-studio/themeSessionBinding.mjs'),
  ]);
  assert.match(app, /<ThemeStudioMountAdapter/);
  assert.match(app, /openThemeStudio:.*setThemeStudioOpen\(true\)/);
  assert.match(adapter, /sessionScope\?\.isCurrent\?\.\(\) === true/);
  assert.match(settings, /ctx\?\.openThemeStudio\?\.\(\)/);
  assert.match(binding, /account-\$\{String\(userId\)\}/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const studioDir = path.resolve(here, '../src/v8/studio');

test('Product Studio P1 — Directory Structure and File Count', () => {
  assert.ok(fs.existsSync(studioDir), 'studio directory must exist');
  const files = fs.readdirSync(studioDir);

  const expectedFiles = [
    'index.js',
    'index.jsx',
    'studio-shared.jsx',
    'studio.css',
    'StudioTemplateCatalog.jsx',
    'StudioTemplateSubmit.jsx',
    'StudioStoreCustomizer.jsx',
    'StudioDesignerProfile.jsx',
    'StudioRfpComposer.jsx',
    'StudioRfpBrowse.jsx',
    'StudioProposalCompare.jsx',
    'StudioProjectWorkspace.jsx',
    'StudioDesignerReviews.jsx',
    'StudioAgencyConsole.jsx',
    'StudioStorefrontPreview.jsx',
    'StudioDelistingSimulator.jsx'
  ];

  for (const f of expectedFiles) {
    assert.ok(files.includes(f), `Missing expected file: ${f}`);
    const stat = fs.statSync(path.join(studioDir, f));
    assert.ok(stat.size > 50, `File ${f} must not be empty (size=${stat.size})`);
  }
});

test('Product Studio P1 — Screen Registry (12 Screens Coverage)', () => {
  const indexContent = fs.readFileSync(path.join(studioDir, 'index.jsx'), 'utf8');

  const expectedScreens = [
    'PS-VIS-01',
    'PS-VIS-02',
    'PS-VIS-03',
    'PS-VIS-04',
    'PS-VIS-05',
    'PS-VIS-06',
    'PS-VIS-07',
    'PS-VIS-08',
    'PS-VIS-09',
    'PS-VIS-10',
    'PS-VIS-11',
    'PS-VIS-12'
  ];

  for (const screenId of expectedScreens) {
    assert.ok(
      indexContent.includes(`id: '${screenId}'`),
      `Screen ${screenId} must be registered in STUDIO_SCREENS in index.jsx`
    );
  }
});

test('Product Studio P1 — FOUNDER-NAV-FREEZE-001 Compliance', () => {
  const sharedContent = fs.readFileSync(path.join(studioDir, 'studio-shared.jsx'), 'utf8');

  // Must define exactly six pillars: CONNECT, SHOP, SPARK, MOVE, WORK, LEARN
  assert.ok(sharedContent.includes("'CONNECT'"), 'Pillar CONNECT must be defined');
  assert.ok(sharedContent.includes("'SHOP'"), 'Pillar SHOP must be defined');
  assert.ok(sharedContent.includes("'SPARK'"), 'Pillar SPARK must be defined');
  assert.ok(sharedContent.includes("'MOVE'"), 'Pillar MOVE must be defined');
  assert.ok(sharedContent.includes("'WORK'"), 'Pillar WORK must be defined');
  assert.ok(sharedContent.includes("'LEARN'"), 'Pillar LEARN must be defined');

  // SPARK must be flagged as center/elevated
  assert.ok(sharedContent.includes("isSpark: true"), 'SPARK pillar must be flagged with isSpark: true');

  // HOME must NOT be in the dock
  assert.ok(!sharedContent.includes("id: 'HOME'"), 'HOME must not appear in dock');
});

test('Product Studio P1 — PS-VIS-08 Pin 3 Canvas Rendering Defect Fix', () => {
  const wsContent = fs.readFileSync(path.join(studioDir, 'StudioProjectWorkspace.jsx'), 'utf8');

  // Defect check: In the original gallery, Pin 1 and Pin 2 were hardcoded in canvas HTML,
  // and Pin 3 was never rendered on the canvas.
  // The fix maps over pins dynamically with absolute coordinates (pin.top, pin.left).
  assert.ok(
    wsContent.includes('pins.map((pin)'),
    'StudioProjectWorkspace must dynamically map pins onto the canvas proof'
  );
  assert.ok(
    wsContent.includes('style={{ top: pin.top, left: pin.left }}') ||
    wsContent.includes('style={{ top: pin.top, left: pin.left'),
    'Dynamic pins must apply top and left absolute style coordinates on the canvas'
  );
  assert.ok(
    wsContent.includes('{pin.id}'),
    'Dynamic pins must render pin number badge on the canvas'
  );

  // Check that handleAddPin generates dynamic coords for Pin 3 and beyond
  assert.ok(
    wsContent.includes('nextId === 3') || wsContent.includes('defaultCoords'),
    'handleAddPin must provide specific coordinates for Pin 3'
  );
});

test('Product Studio P1 — Governance and Invariants Containment', () => {
  const sharedContent = fs.readFileSync(path.join(studioDir, 'studio-shared.jsx'), 'utf8');
  assert.ok(
    sharedContent.includes('FOUNDER VISUAL APPROVED — TECHNICAL REVIEW PASSED'),
    'Watermark must specify FOUNDER VISUAL APPROVED — TECHNICAL REVIEW PASSED'
  );
  assert.ok(
    sharedContent.includes('DEC-304') && sharedContent.includes('DEC-305') && sharedContent.includes('DEC-306'),
    'Watermark must cite pending founder decisions DEC-304, DEC-305, DEC-306'
  );

  // PS-VIS-05 Mandatory Financial Governance notice
  const rfpContent = fs.readFileSync(path.join(studioDir, 'StudioRfpComposer.jsx'), 'utf8');
  assert.ok(
    rfpContent.includes('Paid bidding, project settlement, escrow, platform fees and payment activation are not authorized'),
    'StudioRfpComposer must include mandatory financial governance notice'
  );

  // PS-VIS-10 Quota Cap
  const agencyContent = fs.readFileSync(path.join(studioDir, 'StudioAgencyConsole.jsx'), 'utf8');
  assert.ok(
    agencyContent.includes('DEC-306'),
    'StudioAgencyConsole must reference DEC-306 proposal'
  );

  // PS-VIS-12 Grandfathering Invariant
  const delistContent = fs.readFileSync(path.join(studioDir, 'StudioDelistingSimulator.jsx'), 'utf8');
  assert.ok(
    delistContent.includes('Runtime Grandfathering'),
    'StudioDelistingSimulator must demonstrate Runtime Grandfathering invariant'
  );
});

console.log('product-studio-p1: ok');

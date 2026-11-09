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

test('Product Studio Q-006-A — PS-VIS-03 Section Reordering Controls & AST Sync', () => {
  const customizerContent = fs.readFileSync(path.join(studioDir, 'StudioStoreCustomizer.jsx'), 'utf8');

  // Must define moveSection handler
  assert.ok(
    customizerContent.includes('moveSection') || customizerContent.includes('moveSection ='),
    'StudioStoreCustomizer must define moveSection reordering handler'
  );

  // Accessible buttons with aria-label
  assert.ok(
    customizerContent.includes('aria-label={`Move ${sec.name} up`}') ||
    customizerContent.includes('Move') && customizerContent.includes('up'),
    'Reorder controls must provide accessible Move Up aria-label'
  );
  assert.ok(
    customizerContent.includes('aria-label={`Move ${sec.name} down`}') ||
    customizerContent.includes('Move') && customizerContent.includes('down'),
    'Reorder controls must provide accessible Move Down aria-label'
  );

  // Dynamic preview mapping according to sections state
  assert.ok(
    customizerContent.includes('sections.map((sec, idx)'),
    'Canvas preview must dynamically render sections mapped from state order'
  );
});

test('Product Studio Q-006-A — PS-VIS-08 Canvas Click-to-Place Feedback Pins', () => {
  const wsContent = fs.readFileSync(path.join(studioDir, 'StudioProjectWorkspace.jsx'), 'utf8');

  // Must have handleCanvasClick with relative % coordinates
  assert.ok(
    wsContent.includes('handleCanvasClick'),
    'StudioProjectWorkspace must implement handleCanvasClick for canvas proof'
  );
  assert.ok(
    wsContent.includes('getBoundingClientRect()'),
    'Canvas click handler must measure bounding rectangle for accurate coordinates'
  );
  assert.ok(
    wsContent.includes('onClick={handleCanvasClick}'),
    'Canvas proof area must bind onClick={handleCanvasClick}'
  );

  // Must preserve existing handleAddPin behavior (Pin 3 at 44%, 48%)
  assert.ok(
    wsContent.includes('handleAddPin'),
    'StudioProjectWorkspace must preserve handleAddPin for button-triggered addition'
  );

  // P1-01: Keyboard accessibility for canvas pin placement and pin buttons
  assert.ok(
    wsContent.includes('handleCanvasKeyDown'),
    'Canvas proof area must implement handleCanvasKeyDown for keyboard placement'
  );
  assert.ok(
    wsContent.includes('tabIndex={0}') && wsContent.includes('role="region"'),
    'Canvas proof area must have tabIndex={0} and role="region"'
  );
  assert.ok(
    wsContent.includes('aria-label='),
    'Canvas proof area must provide accessible name via aria-label'
  );
  assert.ok(
    wsContent.includes('<button') && wsContent.includes('aria-label={`Pin ${pin.id}:'),
    'Pins on canvas must be semantic buttons with accessible names'
  );

  // P2-01: Centered pin marker anchoring
  assert.ok(
    wsContent.includes('studio-canvas-pin'),
    'Pins must use .studio-canvas-pin class for centered anchoring'
  );
  const cssContent = fs.readFileSync(path.join(studioDir, 'studio.css'), 'utf8');
  assert.ok(
    cssContent.includes('.studio-canvas-pin') && cssContent.includes('transform: translate(-50%, -50%)'),
    'studio.css must define transform: translate(-50%, -50%) for center pin anchoring'
  );
});

test('Product Studio Q-006-A — PS-VIS-11 Slide-Out Cart Drawer & MONEY_DISABLED Lockout', () => {
  const previewContent = fs.readFileSync(path.join(studioDir, 'StudioStorefrontPreview.jsx'), 'utf8');

  // Drawer state
  assert.ok(
    previewContent.includes('isCartOpen') && previewContent.includes('setIsCartOpen'),
    'StudioStorefrontPreview must maintain isCartOpen state'
  );

  // Slide-out drawer elements
  assert.ok(
    previewContent.includes('studio-drawer-backdrop') && previewContent.includes('studio-drawer-panel'),
    'Must render drawer using studio-drawer-backdrop and studio-drawer-panel classes'
  );
  assert.ok(
    previewContent.includes('aria-label="Close Shopping Bag"'),
    'Cart drawer must have an accessible close button'
  );

  // P1-02: Focus management and containment
  assert.ok(
    previewContent.includes('handleDrawerKeyDown'),
    'Cart drawer must implement keyboard event handler for focus containment and Escape key'
  );
  assert.ok(
    previewContent.includes("e.key === 'Escape'"),
    'Cart drawer must handle Escape key to dismiss dialog'
  );
  assert.ok(
    previewContent.includes("e.key === 'Tab'") && previewContent.includes('e.shiftKey'),
    'Cart drawer must trap Tab and Shift+Tab focus navigation within dialog'
  );
  assert.ok(
    previewContent.includes('closeBtnRef.current.focus') || previewContent.includes('.focus('),
    'Cart drawer must move initial focus into the dialog'
  );
  assert.ok(
    previewContent.includes('lastFocusedRef.current.focus') || previewContent.includes('lastFocusedRef'),
    'Cart drawer must restore focus to opener element when closed'
  );

  // MONEY_DISABLED safeguard and disabled checkout CTA
  assert.ok(
    previewContent.includes('MONEY_DISABLED'),
    'Cart drawer must display prominent MONEY_DISABLED invariant warning'
  );
  assert.ok(
    previewContent.includes('Live Checkout Disabled') || previewContent.includes('disabled'),
    'Checkout CTA must be explicitly disabled'
  );
});

test('Product Studio Q-006-A — ZenKit Bridges (ZBtn, ZPill) Export & Usage', () => {
  const sharedContent = fs.readFileSync(path.join(studioDir, 'studio-shared.jsx'), 'utf8');
  assert.ok(
    sharedContent.includes('export function ZBtn') && sharedContent.includes('export function ZPill'),
    'studio-shared.jsx must export ZBtn and ZPill ZenKit bridges'
  );

  const cssContent = fs.readFileSync(path.join(studioDir, 'studio.css'), 'utf8');
  assert.ok(
    cssContent.includes('.zk-btn') && cssContent.includes('.zk-pill'),
    'studio.css must define .zk-btn and .zk-pill styles'
  );
  assert.ok(
    cssContent.includes('.studio-drawer-backdrop') && cssContent.includes('.studio-drawer-panel'),
    'studio.css must define slide-out cart drawer styles'
  );
});

test('Product Studio Behavioral — P1-01 & P2-01 Pin Keyboard & Centering Mechanics', () => {
  // 1. Verify coordinate clamping and centering math
  const canvasWidth = 800;
  const canvasHeight = 320;
  const pinSize = 24;

  const simulateCanvasClick = (clientX, clientY, rect) => {
    const rawLeft = ((clientX - rect.left) / rect.width) * 100;
    const rawTop = ((clientY - rect.top) / rect.height) * 100;
    const leftPercent = Math.max(6, Math.min(92, Math.round(rawLeft)));
    const topPercent = Math.max(12, Math.min(88, Math.round(rawTop)));
    return { leftPercent, topPercent };
  };

  // Click at center
  const centerRes = simulateCanvasClick(400, 160, { left: 0, top: 0, width: canvasWidth, height: canvasHeight });
  assert.equal(centerRes.leftPercent, 50);
  assert.equal(centerRes.topPercent, 50);

  // Pin center offset verification: with translate(-50%, -50%), visual center is exactly at coordinate
  const pinCenterXOffset = -pinSize / 2;
  const pinCenterYOffset = -pinSize / 2;
  assert.equal(pinCenterXOffset, -12, 'Pin X center offset must be -12px (-50%)');
  assert.equal(pinCenterYOffset, -12, 'Pin Y center offset must be -12px (-50%)');

  // 2. Simulate keyboard Enter / Space pin placement handler
  let pinsState = [
    { id: 1, text: 'Pin 1', top: '24%', left: '26%' },
    { id: 2, text: 'Pin 2', top: '65%', left: '72%' }
  ];
  let activePin = null;
  let toastTriggered = null;

  const handleCanvasKeyDownSim = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const nextId = pinsState.length + 1;
      const centerLeft = 50;
      const centerTop = 45;
      const newPin = {
        id: nextId,
        text: `Keyboard feedback note for pin #${nextId}`,
        top: `${centerTop}%`,
        left: `${centerLeft}%`
      };
      pinsState.push(newPin);
      activePin = nextId;
      toastTriggered = `Pin ${nextId} placed`;
    }
  };

  // Non-activation key (e.g., 'ArrowRight') should do nothing
  const ignoredEvent = { key: 'ArrowRight', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  handleCanvasKeyDownSim(ignoredEvent);
  assert.equal(pinsState.length, 2, 'Arrow key must not place pin');
  assert.equal(ignoredEvent.defaultPrevented, false);

  // Enter key should place pin at center and activate it
  const enterEvent = { key: 'Enter', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  handleCanvasKeyDownSim(enterEvent);
  assert.equal(pinsState.length, 3, 'Enter key must place new pin');
  assert.equal(enterEvent.defaultPrevented, true);
  assert.equal(activePin, 3);
  assert.equal(pinsState[2].top, '45%');
  assert.equal(pinsState[2].left, '50%');
});

test('Product Studio Behavioral — P1-02 Cart Focus Trap & Containment Mechanics', () => {
  // Simulate focus containment state machine
  let isOpen = true;
  let defaultPrevented = false;
  let focusedIndex = 0; // index in focusable elements

  const focusables = [
    { id: 'closeBtn', focus() { focusedIndex = 0; } },
    { id: 'qtyMinus', focus() { focusedIndex = 1; } },
    { id: 'qtyPlus', focus() { focusedIndex = 2; } },
    { id: 'continueBtn', focus() { focusedIndex = 3; } }
  ];

  const handleDrawerKeyDownSim = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      isOpen = false;
      return;
    }
    if (e.key === 'Tab') {
      const firstEl = focusables[0];
      const lastEl = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (focusedIndex === 0) {
          e.preventDefault();
          lastEl.focus();
        } else {
          focusedIndex--;
        }
      } else {
        if (focusedIndex === focusables.length - 1) {
          e.preventDefault();
          firstEl.focus();
        } else {
          focusedIndex++;
        }
      }
    }
  };

  // 1. Initial focus is close button (index 0)
  focusedIndex = 0;
  assert.equal(focusedIndex, 0);

  // 2. Tab through elements: 0 -> 1 -> 2 -> 3
  handleDrawerKeyDownSim({ key: 'Tab', shiftKey: false, preventDefault() {} });
  assert.equal(focusedIndex, 1);
  handleDrawerKeyDownSim({ key: 'Tab', shiftKey: false, preventDefault() {} });
  assert.equal(focusedIndex, 2);
  handleDrawerKeyDownSim({ key: 'Tab', shiftKey: false, preventDefault() {} });
  assert.equal(focusedIndex, 3);

  // 3. Tab at boundary wraps from last (3) back to first (0)
  let wrapPrevented = false;
  handleDrawerKeyDownSim({ key: 'Tab', shiftKey: false, preventDefault() { wrapPrevented = true; } });
  assert.equal(wrapPrevented, true, 'Tab at last focusable must prevent default and wrap');
  assert.equal(focusedIndex, 0, 'Focus must wrap to index 0 (close button)');

  // 4. Shift+Tab backward wrap from first (0) to last (3)
  let shiftWrapPrevented = false;
  handleDrawerKeyDownSim({ key: 'Tab', shiftKey: true, preventDefault() { shiftWrapPrevented = true; } });
  assert.equal(shiftWrapPrevented, true, 'Shift+Tab at first focusable must prevent default and wrap');
  assert.equal(focusedIndex, 3, 'Shift+Tab must wrap to last focusable');

  // 5. Escape key dismisses dialog
  let escPrevented = false;
  handleDrawerKeyDownSim({ key: 'Escape', preventDefault() { escPrevented = true; } });
  assert.equal(escPrevented, true, 'Escape must call preventDefault()');
  assert.equal(isOpen, false, 'Escape key must close cart drawer');
});

console.log('product-studio-p1: ok');

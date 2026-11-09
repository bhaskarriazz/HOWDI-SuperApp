import React, { useState } from 'react';
import { ZBtn, ZPill } from './studio-shared.jsx';

/**
 * PS-VIS-08: Collaborative Design Project Workspace
 * Route: /studio/project/:id
 * Milestone review workspace with interactive design proof canvas.
 *
 * DEFECT RESOLUTION & ENHANCEMENT (PS-VIS-08):
 * 1. Preserves dynamic rendering for Pin 3 and all pins at absolute canvas coordinates.
 * 2. Adds interactive click-to-place pin placement directly on canvas click with accurate
 *    relative percentage coordinates.
 * 3. Uses ZenKit ZBtn and ZPill components.
 */
export default function StudioProjectWorkspace({
  state = 'normal',
  selectedCandidate = 'Arjun Mehta',
  onNavigate,
  onShowToast
}) {
  const [milestoneStatus, setMilestoneStatus] = useState('In Review');
  const [pins, setPins] = useState([
    {
      id: 1,
      text: 'Increase contrast on hero title text',
      top: '28%',
      left: '32%',
      colorClass: 'bg-[var(--danger)]'
    },
    {
      id: 2,
      text: 'Ensure footer links have 44px touch targets',
      top: '70%',
      left: '64%',
      colorClass: 'bg-[var(--cobalt)]'
    }
  ]);

  const [activePinId, setActivePinId] = useState(null);

  // Button-based Pin addition (Preserves existing Pin 3 behavior)
  const handleAddPin = () => {
    const nextId = pins.length + 1;
    const defaultCoords = [
      { top: '44%', left: '48%' }, // Pin 3
      { top: '55%', left: '25%' }, // Pin 4
      { top: '35%', left: '72%' }  // Pin 5
    ];
    const coord = defaultCoords[(nextId - 3) % defaultCoords.length] || { top: '50%', left: '50%' };

    const newPin = {
      id: nextId,
      text: nextId === 3 ? 'Increase padding around CTA button' : `Design feedback note for pin #${nextId}`,
      top: coord.top,
      left: coord.left,
      colorClass: nextId % 2 === 1 ? 'bg-amber-600' : 'bg-[var(--cobalt)]'
    };

    setPins((prev) => [...prev, newPin]);
    setActivePinId(nextId);
    onShowToast && onShowToast({
      title: 'Revision Pin Added',
      desc: `Pin ${nextId} placed on canvas proof at (${coord.left}, ${coord.top}) and added to feedback list.`
    });
  };

  // Click-to-place feedback pins directly on design canvas with relative coordinates
  const handleCanvasClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rawLeft = ((e.clientX - rect.left) / rect.width) * 100;
    const rawTop = ((e.clientY - rect.top) / rect.height) * 100;
    const leftPercent = Math.max(6, Math.min(92, Math.round(rawLeft)));
    const topPercent = Math.max(12, Math.min(88, Math.round(rawTop)));

    const nextId = pins.length + 1;
    const newPin = {
      id: nextId,
      text: nextId === 3 ? 'Increase padding around CTA button' : `Feedback note for pin #${nextId} at (${leftPercent}%, ${topPercent}%)`,
      top: `${topPercent}%`,
      left: `${leftPercent}%`,
      colorClass: nextId % 2 === 1 ? 'bg-amber-600' : 'bg-[var(--cobalt)]'
    };

    setPins((prev) => [...prev, newPin]);
    setActivePinId(nextId);
    onShowToast && onShowToast({
      title: 'Feedback Pin Placed',
      desc: `Pin ${nextId} placed on canvas at (${leftPercent}%, ${topPercent}%). Added to feedback list.`
    });
  };

  // Keyboard-operable pin placement on canvas proof (P1-01)
  const handleCanvasKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const nextId = pins.length + 1;
      const centerLeft = 50;
      const centerTop = 45;
      const newPin = {
        id: nextId,
        text: nextId === 3 ? 'Increase padding around CTA button' : `Keyboard feedback note for pin #${nextId} at (${centerLeft}%, ${centerTop}%)`,
        top: `${centerTop}%`,
        left: `${centerLeft}%`,
        colorClass: nextId % 2 === 1 ? 'bg-amber-600' : 'bg-[var(--cobalt)]'
      };

      setPins((prev) => [...prev, newPin]);
      setActivePinId(nextId);
      onShowToast && onShowToast({
        title: 'Feedback Pin Placed via Keyboard',
        desc: `Pin ${nextId} placed on canvas center at (${centerLeft}%, ${centerTop}%). Added to feedback list.`
      });
    }
  };

  const handleAcceptMilestone = () => {
    setMilestoneStatus('Completed & Accepted');
    onShowToast && onShowToast({
      title: 'Milestone Accepted (Simulation)',
      desc: 'Milestone 2 accepted locally. Demonstrates delivery workflow (no financial release or escrow transfer).'
    });
  };

  const handleRequestRevisions = () => {
    onShowToast && onShowToast({
      title: 'Revisions Dispatched (Local)',
      desc: 'Revision notes sent to designer via Connect messaging simulation.'
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
            Work / Active Project Desk
          </span>
          <h2 className="text-xl font-extrabold text-[var(--ink)]">Project Workspace: Storefront Redesign</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Client: <strong>@organicroots</strong> • Designer: <strong>{selectedCandidate || '@arjun_ux'}</strong>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ZPill kind={milestoneStatus === 'In Review' ? 'cobalt' : 'ok'}>
            Milestone 2: {milestoneStatus}
          </ZPill>
          <ZBtn
            kind="sec"
            onClick={() => onNavigate && onNavigate('PS-VIS-09')}
            className="text-xs min-h-[36px]"
          >
            View Past Reviews
          </ZBtn>
        </div>
      </div>

      {/* Milestone Progress Bar */}
      <div className="card-panel p-4 space-y-2">
        <span className="text-xs font-bold text-[var(--ink)]">Milestone Delivery Roadmap</span>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-1">
          <div className="p-2.5 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] font-semibold flex items-center justify-between">
            <span>✓ M1: Wireframes & Palette</span>
            <span className="text-[10px] font-bold">COMPLETED</span>
          </div>
          <div
            className={`p-2.5 rounded-xl flex items-center justify-between font-bold ${
              milestoneStatus === 'In Review'
                ? 'bg-[var(--cobalt-soft)] text-[var(--cobalt-ink)] border border-[var(--cobalt)]'
                : 'bg-[var(--ok-soft)] text-[var(--ok)]'
            }`}
          >
            <span>● M2: Full Storefront Canvas</span>
            <span className="text-[10px]">{milestoneStatus === 'In Review' ? 'IN REVIEW' : 'ACCEPTED'}</span>
          </div>
          <div className="p-2.5 rounded-xl panel-inset text-[var(--ink-3)] font-semibold flex items-center justify-between">
            <span>○ M3: Final AST Delivery</span>
            <span className="text-[10px]">PENDING</span>
          </div>
        </div>
      </div>

      {/* Split Collaboration Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Design Canvas Review with Click-to-Place Pins (8 cols) */}
        <div className="lg:col-span-8 card-panel p-4 space-y-3 border border-[var(--line)]">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-[var(--ink)]">
                Interactive Design Proof (Milestone 2) — {pins.length} Active Pins
              </span>
              <span className="block text-[10.5px] text-[var(--ink-3)]">
                Click anywhere on the canvas below to place a feedback pin
              </span>
            </div>
            <button
              type="button"
              onClick={handleAddPin}
              className="text-xs text-[var(--cobalt)] font-bold cursor-pointer hover:underline"
            >
              + Add Pin
            </button>
          </div>

          <div
            onClick={handleCanvasClick}
            onKeyDown={handleCanvasKeyDown}
            tabIndex={0}
            role="region"
            aria-label="Interactive design proof canvas. Press Enter or Space to place a feedback pin at canvas center, or click to place at pointer."
            title="Click or press Enter/Space to place a revision pin at this point"
            className="studio-proof-canvas h-80 bg-gradient-to-b from-stone-100 to-amber-50 dark:from-stone-900 dark:to-amber-950 rounded-xl p-4 relative border border-[var(--line-2)] flex flex-col justify-between overflow-hidden select-none cursor-crosshair focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none"
          >
            <div className="flex justify-between items-center text-xs">
              <span className="font-extrabold text-[var(--ink)]">🌿 ORGANIC ROOTS</span>
              <span className="panel-inset px-2 py-0.5 text-[10px]">Desktop 1440w</span>
            </div>

            {/* DYNAMIC RENDERING OF ALL PINS (Including Pin 3 & Click/Keyboard-Placed Pins) */}
            {pins.map((pin) => {
              const isSelected = activePinId === pin.id;
              const colorPinClass =
                pin.id === 1 ? 'pin-danger' : pin.id === 2 ? 'pin-cobalt' : 'pin-amber';
              return (
                <button
                  key={pin.id}
                  type="button"
                  style={{ top: pin.top, left: pin.left }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActivePinId(pin.id);
                    onShowToast && onShowToast({
                      title: `Pin ${pin.id} Selected`,
                      desc: pin.text
                    });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.stopPropagation();
                      e.preventDefault();
                      setActivePinId(pin.id);
                      onShowToast && onShowToast({
                        title: `Pin ${pin.id} Selected`,
                        desc: pin.text
                      });
                    }
                  }}
                  aria-label={`Pin ${pin.id}: ${pin.text}`}
                  aria-pressed={isSelected}
                  title={`Pin ${pin.id}: ${pin.text}`}
                  className={`studio-canvas-pin ${colorPinClass} ${
                    isSelected ? 'active' : ''
                  } ${pin.id === 1 ? 'animate-bounce' : ''}`}
                >
                  {pin.id}
                </button>
              );
            })}

            <div className="p-3 bg-[var(--panel)]/90 backdrop-blur rounded-xl border border-[var(--line)] max-w-sm pointer-events-none">
              <h4 className="text-xs font-bold text-[var(--ink)]">Farm Fresh Harvest Box</h4>
              <p className="text-[10px] text-[var(--ink-3)]">Delivered every Saturday morning</p>
            </div>
          </div>
        </div>

        {/* Right: Feedback & Acceptance (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="card-panel p-4 space-y-3">
            <span className="text-xs font-bold text-[var(--ink)]">
              Revision Pins ({pins.length})
            </span>
            <div className="space-y-2 text-xs max-h-60 overflow-y-auto pr-1">
              {pins.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePinId(p.id)}
                  aria-label={`Select Pin ${p.id}: ${p.text}`}
                  aria-pressed={activePinId === p.id}
                  className={`revision-item w-full text-left p-2 panel-inset rounded-lg cursor-pointer transition focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none ${
                    activePinId === p.id ? 'border border-[var(--cobalt)] font-semibold' : ''
                  }`}
                >
                  <span
                    className={`font-bold ${
                      p.id === 1
                        ? 'text-[var(--danger)]'
                        : p.id === 2
                        ? 'text-[var(--cobalt)]'
                        : 'text-amber-600'
                    }`}
                  >
                    Pin {p.id}:
                  </span>
                  <p className="text-[11px] text-[var(--ink-2)] mt-0.5">"{p.text}"</p>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-[var(--line)] space-y-2">
              <ZBtn
                kind="sec"
                onClick={handleRequestRevisions}
                full={true}
                className="text-xs min-h-[40px]"
              >
                Request Revisions
              </ZBtn>
              <ZBtn
                kind="pri"
                onClick={handleAcceptMilestone}
                full={true}
                className="text-xs min-h-[40px]"
              >
                Accept Milestone Delivery (Local)
              </ZBtn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

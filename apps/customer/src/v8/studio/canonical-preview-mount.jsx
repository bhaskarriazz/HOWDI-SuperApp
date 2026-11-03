import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { CanonicalStudioRenderer } from './CanonicalStudioPreviewRenderers.jsx';

const SAMPLE_DRAFTS = {
  'ST-FREE-006': {
    schemaVersion: 1,
    templateId: 'ST-FREE-006',
    title: 'Dr. Rao Math Studio',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Welcome to Mentorship', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Our Curriculum Modules', visible: true },
      { id: 'sec-3', type: 'text', heading: 'Our Pedagogy and Methodology', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Request Discovery Session', visible: true }
    ],
    nextSectionId: 5
  },
  'ST-FREE-010': {
    schemaVersion: 1,
    templateId: 'ST-FREE-010',
    title: 'Araku Valley Eco Retreat',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Peaceful Mountain Sanctuary', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Our Cottages and Rooms', visible: true },
      { id: 'sec-3', type: 'faq', heading: 'Frequently Asked Questions', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Reserve Your Stay', visible: true }
    ],
    nextSectionId: 5
  },
  'ST-FREE-012': {
    schemaVersion: 1,
    templateId: 'ST-FREE-012',
    title: 'Priya Sharma Design Systems',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'UX Architecture and Systems', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Selected Case Studies', visible: true },
      { id: 'sec-3', type: 'faq', heading: 'Working Process and Retainers', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Initiate a Project', visible: true }
    ],
    nextSectionId: 5
  },
  'ST-FREE-013': {
    schemaVersion: 1,
    templateId: 'ST-FREE-013',
    title: 'Vanguard Living Teak Showroom',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Handcrafted Furniture Studio', visible: true },
      { id: 'sec-2', type: 'gallery', heading: 'Curated Living and Dining Vignettes', visible: true },
      { id: 'sec-3', type: 'productGrid', heading: 'Showroom Collection', visible: true },
      { id: 'sec-4', type: 'contact', heading: 'Private Viewing Appointment', visible: true }
    ],
    nextSectionId: 5
  },
  'ST-FREE-014': {
    schemaVersion: 1,
    templateId: 'ST-FREE-014',
    title: 'Deccan Cultural and Tech Summit 2026',
    theme: 'zen-blue-light',
    sections: [
      { id: 'sec-1', type: 'hero', heading: 'Welcome Builders and Creators', visible: true },
      { id: 'sec-2', type: 'text', heading: 'Summit Manifesto and Track Overview', visible: true },
      { id: 'sec-3', type: 'gallery', heading: 'Featured Speakers and Mentors', visible: true },
      { id: 'sec-4', type: 'faq', heading: 'Attendee and Transit FAQs', visible: true }
    ],
    nextSectionId: 5
  }
};

function PreviewHarness() {
  const [currentDraft, setCurrentDraft] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const tId = params.get('template') || 'ST-FREE-006';
    const th = params.get('theme') || 'zen-blue-light';
    const base = SAMPLE_DRAFTS[tId] || SAMPLE_DRAFTS['ST-FREE-006'];
    return { ...base, theme: th };
  });

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-theme',
      currentDraft.theme === 'zen-blue-dark' ? 'dark' : 'light'
    );
  }, [currentDraft.theme]);

  useEffect(() => {
    window.setPreviewTemplate = (tId, tTheme) => {
      const base = SAMPLE_DRAFTS[tId] || SAMPLE_DRAFTS['ST-FREE-006'];
      setCurrentDraft({ ...base, theme: tTheme || base.theme });
    };
    window.setPreviewDraft = (draft) => {
      if (draft) {
        setCurrentDraft(draft);
      }
    };
  }, []);

  return (
    <div className="zk" style={{ minHeight: '100vh', padding: '16px 0' }}>
      <CanonicalStudioRenderer draft={currentDraft} />
    </div>
  );
}

const container = document.getElementById('canonical-preview-root');
if (container) {
  const root = ReactDOM.createRoot(container);
  root.render(<PreviewHarness />);
}

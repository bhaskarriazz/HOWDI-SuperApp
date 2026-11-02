import React, { useState } from 'react';
import { ZBtn, ZPill } from './studio-shared.jsx';

/**
 * HOWDI Q-012-D — Master Theme Storefront Renderer
 * Renders 15 fully functional, visually distinct starter themes.
 * 
 * Invariants:
 * - MONEY_DISABLED: simulated items, bookings, and checkout.
 * - Responsive at 390, 768, 1280, 1440px.
 * - Accessible: ARIA labels, semantic landmark elements, keyboard actionable.
 */

// Domain catalog data for all 15 themes
const THEME_DOMAIN_DATA = {
  'tmpl-pottery': {
    heroTag: 'Winter Ceramics 2026',
    heroTitle: 'Earthy Terracotta & Wheel-Thrown Ceramics',
    heroDesc: 'Handcrafted stoneware by master potters using organic red clay and lead-free mineral glazes.',
    ctaText: 'Explore Winter Pottery',
    offeringsTitle: 'Handcrafted Ceramics & Studio Workshops',
    items: [
      { id: 'pot-1', name: 'Matcha Tea Bowl & Whisk', price: 1850, type: 'good', icon: '🍵' },
      { id: 'pot-2', name: 'Terracotta Fluted Planter', price: 1250, type: 'good', icon: '🪴' },
      { id: 'pot-3', name: 'Weekend Wheel Pottery Class', price: 1500, type: 'service', unit: '/ 2-hr slot', icon: '🏺' },
    ],
    featureTitle: 'Studio Process & Clay Philosophy',
    featureContent: 'Each piece undergoes a 14-day drying cycle and 1,220°C wood firing in rural Telangana.',
    interactiveLabel: 'Book Studio Workshop Slot',
    slots: ['Sat 10:00 AM', 'Sat 2:30 PM', 'Sun 11:00 AM', 'Sun 4:00 PM'],
  },
  'tmpl-wellness': {
    heroTag: 'Clinical Ayurveda & Wellness',
    heroTitle: 'Holistic Mind-Body Balance & Healing',
    heroDesc: 'Certified BAMS practitioners offering personalized constitutional consultations and pure herbal formulations.',
    ctaText: 'Book Consultation',
    offeringsTitle: 'Therapeutic Remedies & Clinical Sessions',
    items: [
      { id: 'wel-1', name: 'Brahmi & Ashwagandha Elixir', price: 920, type: 'good', icon: '🌿' },
      { id: 'wel-2', name: 'Herbal Joint Relief Oil (200ml)', price: 650, type: 'good', icon: '🧴' },
      { id: 'wel-3', name: 'Nadi Pariksha Constitutional Diagnosis', price: 1100, type: 'service', unit: '/ 45-min session', icon: '🩺' },
    ],
    featureTitle: 'Practitioner Qualifications',
    featureContent: 'Led by Dr. Sunita Rao, BAMS, MD (Ayurveda) with 18+ years of clinical practice in holistic pulse diagnosis.',
    interactiveLabel: 'Choose Consultation Appointment',
    slots: ['Today 4:00 PM', 'Tomorrow 10:30 AM', 'Tomorrow 3:00 PM', 'Wed 11:00 AM'],
  },
  'tmpl-harvest': {
    heroTag: 'Farm Fresh Direct',
    heroTitle: 'Zero-Chemical Harvest Delivered in 24 Hours',
    heroDesc: 'Harvested at dawn from pesticide-free cooperative farms in Medak and delivered to your doorstep.',
    ctaText: 'View Harvest Basket',
    offeringsTitle: 'Weekly Crates & Seasonal Specialties',
    items: [
      { id: 'har-1', name: 'Weekly Family Veggie Basket (8kg)', price: 799, type: 'good', icon: '🥕' },
      { id: 'har-2', name: 'Cold-Pressed Groundnut Oil (1L)', price: 340, type: 'good', icon: '🛢️' },
      { id: 'har-3', name: 'Farm Visit & Fruit Picking Day', price: 600, type: 'service', unit: '/ person', icon: '🚜' },
    ],
    featureTitle: 'Soil Health & Organic Traceability',
    featureContent: '100% natural composting and zero synthetic fertilizers. Verified soil carbon score 1.8%.',
    interactiveLabel: 'Select Delivery Dispatch Day',
    slots: ['Tuesday Dawn', 'Thursday Dawn', 'Saturday Morning', 'Sunday Morning'],
  },
  'tmpl-boutique': {
    heroTag: 'Capsule Edition 2026',
    heroTitle: 'Slow Fashion & Handloom Silhouettes',
    heroDesc: 'Consciously tailored apparel woven on traditional wooden pit looms with natural plant dyes.',
    ctaText: 'Explore Lookbook',
    offeringsTitle: 'Limited Handloom Pieces',
    items: [
      { id: 'bou-1', name: 'Mulberry Silk Wrap Overlay', price: 4200, type: 'good', icon: '👘' },
      { id: 'bou-2', name: 'Hand-Spun Khadi Tunic Shirt', price: 2100, type: 'good', icon: '👔' },
      { id: 'bou-3', name: 'Custom Bespoke Tailoring Intake', price: 1500, type: 'service', unit: '/ fitting', icon: '✂️' },
    ],
    featureTitle: 'Artisan Textile Provenance',
    featureContent: 'Woven by certified master weavers in Pochampally using certified ethical organic cotton and silk.',
    interactiveLabel: 'Select Size for Fitting',
    slots: ['Size XS (32)', 'Size S (36)', 'Size M (38)', 'Size L (40)', 'Size XL (42)'],
  },
  'tmpl-services': {
    heroTag: 'Rapid Home Dispatch',
    heroTitle: 'Licensed Electrical, Plumbing & HVAC',
    heroDesc: 'Background-verified technicians at transparent hourly rates. 90-minute arrival guarantee.',
    ctaText: 'Request Urgent Dispatch',
    offeringsTitle: 'Standard Diagnostic & Repair Rates',
    items: [
      { id: 'ser-1', name: 'Home Electrical Safety Audit', price: 650, type: 'service', unit: '/ visit', icon: '⚡' },
      { id: 'ser-2', name: 'RO Water Purifier Servicing', price: 499, type: 'service', unit: '/ filter change', icon: '💧' },
      { id: 'ser-3', name: 'AC Deep Foam Jet Cleaning', price: 999, type: 'service', unit: '/ unit', icon: '❄️' },
    ],
    featureTitle: 'HOWDI Verified Safety Guarantee',
    featureContent: 'Every technician holds a state trade diploma, background check, and 30-day rework warranty.',
    interactiveLabel: 'Select Dispatch Window',
    slots: ['Within 90 mins', 'Today 2:00–4:00 PM', 'Today 5:00–7:00 PM', 'Tomorrow Morning'],
  },
  'tmpl-kisan': {
    heroTag: 'FPO Farmer Direct',
    heroTitle: 'APMC Mandi Wholesale Grains & Spices',
    heroDesc: 'Direct farmer cooperative procurement. Transparent grade testing and fair farmer payouts.',
    ctaText: 'Check Today’s Mandi Rates',
    offeringsTitle: 'Bulk Grain Sacks & Single-Origin Spices',
    items: [
      { id: 'kis-1', name: 'Sona Masoori Raw Rice (25kg Sack)', price: 1450, type: 'good', icon: '🌾' },
      { id: 'kis-2', name: 'Salem High-Curcumin Turmeric (1kg)', price: 280, type: 'good', icon: '🟡' },
      { id: 'kis-3', name: 'Agronomy Soil Testing & Advisory', price: 450, type: 'service', unit: '/ 5-acre sample', icon: '🌱' },
    ],
    featureTitle: 'Cooperative FPO Registry',
    featureContent: 'Federation of 420 smallholder farmers in Khammam district registered under NABARD.',
    interactiveLabel: 'Inquire Bulk Depot Loading',
    slots: ['500kg Minimum', '1 Metric Ton Truck', '5 Metric Ton Lorry', 'Interstate Rail Cargo'],
  },
  'tmpl-tech': {
    heroTag: 'Developer Infrastructure',
    heroTitle: 'Low-Latency Event Streaming & API Cloud',
    heroDesc: 'Multi-region JSON & Protobuf event queues built for high-throughput microservices.',
    ctaText: 'Read Developer Docs',
    offeringsTitle: 'Developer Tier Subscriptions & Retainers',
    items: [
      { id: 'tec-1', name: 'Team Cluster (10M events/mo)', price: 3499, type: 'service', unit: '/ month', icon: '🚀' },
      { id: 'tec-2', name: 'Dedicated Private VPC Gateway', price: 8999, type: 'service', unit: '/ month', icon: '🔒' },
      { id: 'tec-3', name: 'Architecture Review & Tuning Call', price: 4500, type: 'service', unit: '/ 60-min call', icon: '💻' },
    ],
    featureTitle: 'Benchmark & Uptime SLA',
    featureContent: '99.99% uptime guarantee with p99 response times under 12ms across Mumbai and Hyderabad regions.',
    interactiveLabel: 'Select Sandbox Protocol',
    slots: ['gRPC / Protobuf', 'WebSocket Stream', 'REST / Webhook', 'Kafka Compatible'],
  },
  'tmpl-creator': {
    heroTag: 'Visual Arts Edition',
    heroTitle: 'Fine Art Prints & Motion Experiments',
    heroDesc: 'Curated limited edition giclée art prints signed and numbered by visual artist Bhavana Rao.',
    ctaText: 'View Gallery Prints',
    offeringsTitle: 'Available Artwork & Commissions',
    items: [
      { id: 'cre-1', name: '“Monsoon in Deccan” Archival Print', price: 2600, type: 'good', icon: '🖼️' },
      { id: 'cre-2', name: 'Screenprint Poster Edition (1/50)', price: 1800, type: 'good', icon: '🎨' },
      { id: 'cre-3', name: 'Custom Album / Book Cover Art', price: 9500, type: 'service', unit: '/ project', icon: '✒️' },
    ],
    featureTitle: 'Archival Print Standards',
    featureContent: 'Printed on 310gsm German etching paper with pigment-based inks guaranteed fade-resistant for 100 years.',
    interactiveLabel: 'Inquire Custom Art Commission',
    slots: ['Digital Illustration', 'Oil on Linen', 'Brand Identity', 'Editorial Murals'],
  },
  'tmpl-academy': {
    heroTag: 'Gurukul Admissions Open',
    heroTitle: 'Classical Music, Dance & Vedic Arts',
    heroDesc: 'Immersive guru-shishya parampara education with graded examinations and performance diplomas.',
    ctaText: 'View Course Syllabus',
    offeringsTitle: 'Curriculum & Certification Batches',
    items: [
      { id: 'aca-1', name: 'Carnatic Vocal Foundation (Term 1)', price: 3200, type: 'service', unit: '/ 3 months', icon: '🎶' },
      { id: 'aca-2', name: 'Bharatanatyam Abhinaya Masterclass', price: 2800, type: 'service', unit: '/ 8 weeks', icon: '💃' },
      { id: 'aca-3', name: 'Handcrafted Mridangam Starter Kit', price: 7500, type: 'good', icon: '🥁' },
    ],
    featureTitle: 'Accredited Pedigree & Faculty',
    featureContent: 'Affiliated with the Gandharva Mahavidyalaya with over 300 successful diploma graduates.',
    interactiveLabel: 'Book Free Trial Audition',
    slots: ['Mon & Wed 5 PM', 'Tue & Thu 6 PM', 'Sat 10 AM', 'Sunday Morning'],
  },
  'tmpl-fitness': {
    heroTag: 'Apex Athletics 2026',
    heroTitle: 'Functional Strength & Dynamic Yoga Shala',
    heroDesc: 'Science-backed conditioning, Olympic lifting platforms, and traditional Ashtanga yoga.',
    ctaText: 'Claim Day Pass',
    offeringsTitle: 'Training Passes & Recovery Fuel',
    items: [
      { id: 'fit-1', name: 'Unlimited Monthly Shala Membership', price: 3500, type: 'service', unit: '/ month', icon: '🏋️' },
      { id: 'fit-2', name: '10-Class Drop-In Movement Pass', price: 2200, type: 'service', unit: '/ pack', icon: '🧘' },
      { id: 'fit-3', name: 'Cold-Pressed Whey Clean Protein', price: 2400, type: 'good', icon: '🥤' },
    ],
    featureTitle: 'Certified Coaching Staff',
    featureContent: 'All trainers certified by CSCS and Yoga Alliance with biomechanics movement screening.',
    interactiveLabel: 'Reserve Workout Bench / Mat',
    slots: ['6:00 AM Dawn Flow', '7:30 AM Strength', '5:30 PM CrossFit', '7:00 PM Ashtanga'],
  },
  'tmpl-salon': {
    heroTag: 'Organic Hair & Skin',
    heroTitle: 'Luxury Botanical Salon & Spa Rituals',
    heroDesc: 'Holistic ammonia-free hair colouring, bridal contouring, and herbal facial therapies.',
    ctaText: 'View Service Menu',
    offeringsTitle: 'Signature Treatments & Home Care',
    items: [
      { id: 'sal-1', name: 'Keratin Botanical Hair Therapy', price: 3200, type: 'service', unit: '/ treatment', icon: '💇' },
      { id: 'sal-2', name: 'Rose Quartz Radiance Facial', price: 1800, type: 'service', unit: '/ 60 mins', icon: '✨' },
      { id: 'sal-3', name: 'Organic Argan Intensive Serum (50ml)', price: 1150, type: 'good', icon: '🧴' },
    ],
    featureTitle: 'Clean Beauty Standard',
    featureContent: 'Free from sulfates, parabens, and animal cruelty. 100% recyclable glass packaging.',
    interactiveLabel: 'Book Stylist Appointment',
    slots: ['11:00 AM Stylist Chair', '2:00 PM Spa Suite', '4:30 PM Hair Cut', '6:00 PM Bridal Trial'],
  },
  'tmpl-mobility': {
    heroTag: 'Zero Emission City',
    heroTitle: 'Urban Electric Two-Wheelers & Battery Swap',
    heroDesc: 'High-torque commuter scooters with 120km real-world range and 60-second modular battery swap.',
    ctaText: 'Schedule Test Ride',
    offeringsTitle: 'Vehicles, Subscriptions & Accessories',
    items: [
      { id: 'mob-1', name: 'CityPro EV Scooter Booking Token', price: 999, type: 'service', unit: '/ refundable token', icon: '🛵' },
      { id: 'mob-2', name: 'Unlimited Monthly Battery Swap Plan', price: 1800, type: 'service', unit: '/ month', icon: '🔋' },
      { id: 'mob-3', name: 'Aerodynamic Smart Helmet with HUD', price: 2900, type: 'good', icon: '🪖' },
    ],
    featureTitle: 'Charging & Swap Station Network',
    featureContent: '18 active fast-charging and instant swap kiosks across the metropolitan metro line.',
    interactiveLabel: 'Pick Test Ride Time Slot',
    slots: ['Today 4:00 PM Hub', 'Tomorrow 11:00 AM', 'Tomorrow 3:00 PM', 'Sunday 10:00 AM'],
  },
  'tmpl-advisory': {
    heroTag: 'Chartered Advisory Practice',
    heroTitle: 'Corporate Tax, GST & Startup Structuring',
    heroDesc: 'Confidential tax optimization, ROC compliance, cross-border remittance, and audit defense.',
    ctaText: 'Request Retainer Call',
    offeringsTitle: 'Advisory Retainers & Audit Filings',
    items: [
      { id: 'adv-1', name: 'Annual Private Limited ROC & GST Filing', price: 18500, type: 'service', unit: '/ year', icon: '📑' },
      { id: 'adv-2', name: 'Startup Incorporation & 80-IAC Pack', price: 8500, type: 'service', unit: '/ complete', icon: '🏢' },
      { id: 'adv-3', name: 'Confidential Senior Partner Consultation', price: 3000, type: 'service', unit: '/ 45 mins', icon: '⚖️' },
    ],
    featureTitle: 'ICAI & Regulatory Accreditations',
    featureContent: 'Led by Fellow Chartered Accountants (FCA) with 24 years of dispute resolution before tax tribunals.',
    interactiveLabel: 'Schedule Consultation Call',
    slots: ['Tomorrow 11:00 AM', 'Tomorrow 4:30 PM', 'Thursday 2:00 PM', 'Friday 10:00 AM'],
  },
  'tmpl-community': {
    heroTag: 'Grassroots Foundation',
    heroTitle: 'Rural Education & Clean Water Access',
    heroDesc: 'Direct-action non-profit funding solar classrooms and gravity water filtration in tribal villages.',
    ctaText: 'View Audited Impact',
    offeringsTitle: 'Verified Sponsorship Projects',
    items: [
      { id: 'com-1', name: 'Sponsor a Student’s STEM Kit for 1 Year', price: 2400, type: 'service', unit: '/ student', icon: '🎒' },
      { id: 'com-2', name: 'Clean Village Well Filter Unit Share', price: 5000, type: 'service', unit: '/ unit share', icon: '🚰' },
      { id: 'com-3', name: 'Handwoven Rural Artisan Khadi Bag', price: 450, type: 'good', icon: '👜' },
    ],
    featureTitle: 'Transparent Impact Metrics',
    featureContent: 'Section 80G tax deductible. 94% of funds deployed directly into field supplies and village operations.',
    interactiveLabel: 'Register for Next Volunteer Drive',
    slots: ['Village Tree Plantation', 'Weekend Tutoring Drive', 'Medical Camp Support', 'Solar Panel Setup'],
  },
  'tmpl-bakery': {
    heroTag: 'Fresh From The Oven',
    heroTitle: 'Naturally Fermented Sourdough & Craft Roasts',
    heroDesc: 'Wild-yeast 36-hour slow cold fermentation with ancient emmer wheat and single-origin Araku coffee.',
    ctaText: 'Pre-Order Morning Bake',
    offeringsTitle: 'Daily Artisan Loaves & Pastries',
    items: [
      { id: 'bak-1', name: 'Country Sourdough Boule (750g)', price: 290, type: 'good', icon: '🥖' },
      { id: 'bak-2', name: 'Dark Chocolate & Sea Salt Babka', price: 380, type: 'good', icon: '🍫' },
      { id: 'bak-3', name: 'Araku Valley Washed Beans (250g)', price: 480, type: 'good', icon: '☕' },
    ],
    featureTitle: 'Baking Schedule & Starter Heritage',
    featureContent: 'Our wild levain starter has been fed daily since 2018 with locally milled organic stoneground wheat.',
    interactiveLabel: 'Select Morning Pickup Window',
    slots: ['7:00 AM – 8:30 AM', '8:30 AM – 10:00 AM', '10:00 AM – 11:30 AM', '4:00 PM Afternoon Bake'],
  },
};

export default function ThemeStorefrontRenderer({
  template,
  onAddToBag,
  onBookSlot,
  onShowToast,
  bagCount = 1,
  setIsCartOpen
}) {
  const [selectedSlot, setSelectedSlot] = useState('');
  const [activeTab, setActiveTab] = useState('All');

  const themeId = template?.id || 'tmpl-pottery';
  const data = THEME_DOMAIN_DATA[themeId] || THEME_DOMAIN_DATA['tmpl-pottery'];
  const palette = template?.paletteTokens || {
    primary: '#2563eb',
    secondary: '#c2410c',
    surface: '#f8fafc',
    accent: '#d97706'
  };

  const handleSlotSelect = (slot) => {
    setSelectedSlot(slot);
    if (onShowToast) {
      onShowToast({
        title: 'Slot Selected',
        desc: `Simulated reservation slot: ${slot}`,
      });
    }
  };

  const handleAction = (item) => {
    if (item.type === 'good') {
      if (onAddToBag) onAddToBag(item);
    } else {
      if (onBookSlot) onBookSlot(item);
    }
  };

  return (
    <article
      className="theme-storefront-wrapper border border-[var(--line)] rounded-2xl overflow-hidden bg-[var(--panel)] shadow-sm text-[var(--ink)] max-w-full"
      data-testid={`theme-storefront-${themeId}`}
      data-canonical-id={template?.canonicalId || 'ST-FREE-001'}
    >
      {/* Dynamic Header */}
      <header
        className="px-4 sm:px-6 py-3.5 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 overflow-hidden"
        style={{ backgroundColor: palette.surface }}
      >
        <div className="flex items-center gap-3 min-w-0 max-w-full">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shadow-xs shrink-0"
            style={{ backgroundColor: palette.primary, color: '#fff' }}
          >
            {template?.icon || '🏪'}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-extrabold text-[var(--ink)] leading-tight truncate">
                {template?.title || 'Artisan Storefront'}
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--badge)] text-[var(--ink-2)] border border-[var(--line)] shrink-0">
                {template?.canonicalId || 'ST-FREE-001'}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-2)] truncate">
              Managed by <strong style={{ color: palette.primary }}>{template?.creator || '@howdistudio'}</strong> • {template?.archetype || 'Retail'}
            </p>
          </div>
        </div>

        {/* Navigation & Shopping Bag */}
        <div className="flex items-center justify-between sm:justify-end gap-3 text-xs font-semibold w-full sm:w-auto">
          <nav className="hidden sm:flex items-center gap-3 text-[var(--ink-2)]">
            <button
              type="button"
              onClick={() => setActiveTab('All')}
              className={`hover:text-[var(--ink)] transition cursor-pointer ${activeTab === 'All' ? 'font-bold underline' : ''}`}
            >
              Offerings
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('About')}
              className={`hover:text-[var(--ink)] transition cursor-pointer ${activeTab === 'About' ? 'font-bold underline' : ''}`}
            >
              Story
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('Reviews')}
              className={`hover:text-[var(--ink)] transition cursor-pointer ${activeTab === 'Reviews' ? 'font-bold underline' : ''}`}
            >
              Reviews ({template?.rating || '4.9'})
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setIsCartOpen && setIsCartOpen(true)}
            aria-label={`Open Shopping Bag (${bagCount} items)`}
            aria-haspopup="dialog"
            className="panel-inset px-3 py-1.5 rounded-full cursor-pointer hover:border-[var(--line)] flex items-center gap-2 transition text-xs font-bold text-[var(--ink)] focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] shrink-0"
          >
            <span>🛍️</span>
            <span>Bag ({bagCount})</span>
          </button>
        </div>
      </header>

      {/* Hero Section with Theme Gradient */}
      <section
        className={`p-6 sm:p-8 flex flex-col justify-center transition-all bg-gradient-to-r ${
          themeId === 'tmpl-pottery'
            ? 'from-amber-50 to-stone-100 dark:from-stone-900 dark:to-amber-950'
            : (template?.gradient || 'from-indigo-100 to-blue-50')
        }`}
      >
        <span
          className="text-[11px] font-black uppercase tracking-wider mb-1"
          style={{ color: palette.secondary }}
        >
          {data.heroTag}
        </span>
        <h3 className="text-2xl sm:text-3xl font-black text-[var(--ink)] max-w-xl leading-tight">
          {data.heroTitle}
        </h3>
        <p className="text-xs sm:text-sm text-[var(--ink-2)] mt-2 max-w-lg leading-relaxed">
          {data.heroDesc}
        </p>

        <div className="flex flex-wrap items-center gap-3 mt-4">
          <button
            type="button"
            onClick={() => onShowToast && onShowToast({ title: data.ctaText, desc: 'Simulated primary navigation action.' })}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white shadow-sm transition hover:opacity-90 active:scale-98 cursor-pointer"
            style={{ backgroundColor: palette.primary }}
          >
            {data.ctaText}
          </button>
          <span className="text-[11px] text-[var(--ink-3)] font-medium">
            Verified {template?.badge || 'Official Free'} Theme
          </span>
        </div>
      </section>

      {/* Offerings Grid */}
      <section className="p-6 sm:p-8 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h4 className="text-sm sm:text-base font-extrabold text-[var(--ink)]">
            {data.offeringsTitle}
          </h4>
          <span className="text-[11px] text-[var(--ink-3)]">
            Pay After Service & Simulated Cart Active
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {data.items.map((item) => (
            <div
              key={item.id}
              className="panel-inset p-4 rounded-xl space-y-3 flex flex-col justify-between border border-[var(--line)] bg-[var(--panel)] hover:shadow-xs transition"
            >
              <div>
                <div
                  className="h-28 rounded-lg flex items-center justify-center text-3xl mb-3 shadow-inner"
                  style={{ backgroundColor: palette.surface }}
                >
                  {item.icon}
                </div>
                <div className="flex justify-between items-baseline gap-2">
                  <span className="font-bold text-[var(--ink)] line-clamp-1">{item.name}</span>
                  <span className="font-extrabold text-[var(--ink)] shrink-0">
                    ₹{item.price.toLocaleString('en-IN')}
                    {item.unit && <span className="text-[10px] text-[var(--ink-3)] font-normal">{item.unit}</span>}
                  </span>
                </div>
                <span className="text-[10px] text-[var(--ink-3)] mt-0.5 block">
                  {item.type === 'good' ? '📦 Physical Inventory' : '🗓️ Service Booking'} • Demonstration (Simulated Price)
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleAction(item)}
                className="w-full py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: item.type === 'good' ? 'var(--panel-2)' : palette.primary,
                  color: item.type === 'good' ? 'var(--ink)' : '#fff',
                  border: item.type === 'good' ? '1px solid var(--line)' : 'none',
                }}
              >
                <span>{item.type === 'good' ? '🛒' : '⚡'}</span>
                <span>{item.type === 'good' ? 'Add to Bag (Demonstration)' : 'Book Slot (Demonstration)'}</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Feature & Slot Reservation Picker */}
      <section
        className="mx-6 sm:mx-8 mb-6 p-5 rounded-2xl border border-[var(--line)] space-y-3"
        style={{ backgroundColor: palette.surface }}
      >
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h5 className="text-xs sm:text-sm font-bold text-[var(--ink)]">
            {data.featureTitle}
          </h5>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--panel)] text-[var(--ink-2)] border border-[var(--line)]">
            AST_MODULE_ACTIVE
          </span>
        </div>
        <p className="text-xs text-[var(--ink-2)] leading-relaxed">
          {data.featureContent}
        </p>

        {/* Interactive Slots Selector */}
        <div className="pt-2 border-t border-[var(--line)] space-y-2">
          <label className="text-[11px] font-bold text-[var(--ink)] block">
            {data.interactiveLabel}:
          </label>
          <div className="flex flex-wrap gap-2">
            {data.slots.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => handleSlotSelect(slot)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  selectedSlot === slot
                    ? 'border-[var(--cobalt)] shadow-xs font-bold'
                    : 'border-[var(--line)] bg-[var(--panel)] text-[var(--ink-2)] hover:border-[var(--ink-3)]'
                }`}
                style={{
                  backgroundColor: selectedSlot === slot ? palette.primary : undefined,
                  color: selectedSlot === slot ? '#fff' : undefined,
                }}
              >
                {slot}
              </button>
            ))}
          </div>
          {selectedSlot && (
            <p className="text-[11px] font-medium" style={{ color: palette.secondary }}>
              ✓ Selected: <strong>{selectedSlot}</strong> (Demonstration Reservation — Simulated)
            </p>
          )}
        </div>
      </section>

      {/* Footer & Trust Badges */}
      <footer className="px-6 py-4 border-t border-[var(--line)] bg-[var(--panel-2)] text-[11px] text-[var(--ink-3)] flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <span>🛡️ Verified HOWDI Storefront</span>
          <span>•</span>
          <span>MONEY_DISABLED: All transactions are simulated</span>
        </div>
        <div>
          Template: <strong>{template?.title}</strong> ({template?.canonicalId})
        </div>
      </footer>
    </article>
  );
}

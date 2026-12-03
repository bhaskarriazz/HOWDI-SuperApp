/* HOWDI Website Interactive Ecosystem Showcase
   Interactive 9-Screen HOWDI Ecosystem, Personalized Shortcuts,
   HTML5 Video Vibe Player, Spark Multilingual Workflow & Confirmation Gate,
   Synced Buyer/Seller Shop, Move & Work Journeys, HOWDI Pass & Navigation.
*/
(function () {
  'use strict';

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var PROFILES = {
    asha: {
      handle: '@asha_verma',
      name: 'Asha Verma',
      role: 'Customer · Learner · Neighbor',
      city: 'Indiranagar, Bengaluru',
      avatar: 'assets/avatar-asha.webp',
      bio: 'Explores local handmade makers, books verified neighborhood services, and learns practical skills in Trusted Spaces.',
      followers: 142
    },
    kavya: {
      handle: '@kavya_craft',
      name: 'Kavya Nair',
      role: 'Handmade Crochet Seller',
      city: 'Kochi, Kerala',
      avatar: 'assets/avatar-kavya.webp',
      bio: 'Natural-dyed cotton crochet totes, coasters, and home baskets crafted in small batches.',
      followers: 486
    },
    meera: {
      handle: '@meera_makes',
      name: 'Meera Kulkarni',
      role: 'Craft Teacher & Creator',
      city: 'Pune, Maharashtra',
      avatar: 'assets/avatar-meera.webp',
      bio: 'Teaches bite-sized textile & crochet workflows that turn hobbies into sustainable micro-shops.',
      followers: 915
    },
    founder: {
      handle: '@nithin_reddy',
      name: 'Nithin Reddy',
      role: 'Creator & Community Builder (Demo profile)',
      city: 'Sample community',
      avatar: 'assets/avatar-nitin.webp',
      bio: 'Demo profile — exploring local makers, learning skills, shops & community circles across HOWDI.',
      followers: 842
    },
    bhaskar: {
      handle: '@rohan_circles',
      name: 'Rohan Sharma',
      role: 'Community Organizer',
      city: 'Hyderabad, Telangana',
      avatar: 'assets/avatar-bhaskar.webp',
      bio: 'Connects neighborhood maker circles, verified workshops, and transparent local events.',
      followers: 628
    },
    aviana: {
      handle: '@aviana_dsouza',
      name: 'Aviana D\'Souza',
      role: 'Lifestyle & Home Creator',
      city: 'Panaji, Goa',
      avatar: 'assets/avatar-aviana.webp',
      bio: 'Documents zero-plastic kitchen setups and spotlights regional artisans across Vibe and Connect.',
      followers: 734
    },
    nitin: {
      handle: '@nithin_reddy',
      name: 'Nithin Reddy',
      role: 'Creator & Community Builder (Demo profile)',
      city: 'Sample community',
      avatar: 'assets/avatar-nitin.webp',
      bio: 'Demo profile — exploring local makers, learning skills & community circles across HOWDI.',
      followers: 842
    },
    adbyte: {
      handle: '@adbyte_studio',
      name: 'Adbyte Studio',
      role: 'Local Brand & Print Partner',
      city: 'Pune, Maharashtra',
      avatar: 'assets/avatar-adbyte.webp',
      bio: 'Helps small shops design eco-friendly packaging and QR story cards.',
      followers: 304
    },
    rafi: {
      handle: '@rafi_shaikh',
      name: 'Rafi Shaikh',
      role: 'Verified Driver & Technician',
      city: 'Andheri, Mumbai',
      avatar: 'assets/avatar-rafi.webp',
      bio: 'Completes transparent neighborhood rides and certified electrical wiring & fan installations.',
      followers: 511
    },
    suresh: {
      handle: '@suresh_kisan',
      name: 'Suresh Patil',
      role: 'Smallholder Farmer',
      city: 'Nashik, Maharashtra',
      avatar: 'assets/avatar-suresh.webp',
      bio: 'Shares drip irrigation notes and explores Spark Kisan advisories with verified agronomist checks.',
      followers: 389
    }
  };

  var DESTINATIONS = {
    connect: { key: 'connect', tab: 'connect', defaultLabel: 'Connect' },
    shop: { key: 'shop', tab: 'shop', defaultLabel: 'Shop' },
    spark: { key: 'spark', tab: 'spark', defaultLabel: 'Spark', locked: true },
    move: { key: 'move', tab: 'move', defaultLabel: 'Move' },
    work: { key: 'work', tab: 'work', defaultLabel: 'Work' },
    learn: { key: 'learn', tab: 'learn', defaultLabel: 'Learn' },
    home: { key: 'home', tab: 'home', defaultLabel: 'Home' },
    vibe: { key: 'vibe', tab: 'vibe', defaultLabel: 'Vibe' },
    messages: { key: 'messages', tab: 'connect', defaultLabel: 'Messages', subView: 'messages' },
    hpay: { key: 'hpay', tab: 'myhowdi', defaultLabel: 'HPay', blocked: true },
    myhowdi: { key: 'myhowdi', tab: 'myhowdi', defaultLabel: 'Spaces' }
  };

  function defaultDockSlots() {
    return [
      { key: 'connect', label: 'Connect' },
      { key: 'shop', label: 'Shop' },
      { key: 'spark', label: 'Spark' },
      { key: 'move', label: 'Move' },
      { key: 'work', label: 'Work' },
      { key: 'learn', label: 'Learn' }
    ];
  }

  function svgIcon(key) {
    var icons = {
      connect: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
      shop: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>',
      spark: '<polygon points="12 2 14.9 9.1 22 12 14.9 14.9 12 22 9.1 14.9 2 12 9.1 9.1 12 2"/>',
      move: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
      work: '<rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
      learn: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
      home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
      vibe: '<polygon points="5 3 19 12 5 21 5 3"/>',
      messages: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      hpay: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
      myhowdi: '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/>'
    };
    var body = icons[key] || icons.connect;
    return '<svg class="howdi-dock-v2-icon" viewBox="0 0 24 24" aria-hidden="true">' + body + '</svg>';
  }

  var SHOP_STEPS = [
    '1. Browse Item',
    '2. Variant Selected',
    '3. Added to Cart',
    '4. Address Ready',
    '5. HPay Preview (Coming Soon)',
    '6. Order Placed',
    '7. Seller Received',
    '8. Seller Packed',
    '9. Move Pickup Ready',
    '10. Out for Delivery',
    '11. Buyer Confirmed',
    '12. Completed & Rated'
  ];
  var LAST_SHOP_STEP = SHOP_STEPS.length - 1;

  var SPARK_STAGE_NAMES = [
    'Understand',
    'Plan',
    'Check permissions',
    'Prepare',
    'Request approval',
    'Execute',
    'Verify',
    'Report'
  ];

  var MOVE_STATES = ['Idle', 'Requested', 'Driver Accepted', 'Arrived at Pickup', 'In Transit', 'Completed'];
  var WORK_STATES = ['Open Request', 'Worker Accepted', 'On Site Check', 'Completed'];

  var SHOP_CATALOG = [
    {
      id: 'tote',
      category: 'Handmade Crafts',
      title: 'Hand-Crochet Organic Cotton Market Tote',
      sellerKey: 'kavya',
      priceLabel: 'Handmade Showcase · Interactive Preview',
      variants: ['Indigo Earth', 'Natural Ecru', 'Terracotta Trim'],
      images: ['assets/prod-tote.webp', 'assets/craft-styled-hat.jpg', 'assets/prod-coasters.webp', 'assets/vibe-crochet-poster.webp'],
      story: 'Handcrafted in 4 hours using unbleached Kochi cotton yarn.'
    },
    {
      id: 'halter',
      category: 'Handmade Crafts',
      title: 'Sunny Squares Crochet Halter & Hat Set',
      sellerKey: 'kavya',
      priceLabel: 'Maker Lookbook · Interactive Preview',
      variants: ['Granny Square Multi', 'Beach Straw + Trim'],
      images: ['assets/craft-summer-halter.jpg', 'assets/craft-styled-hat.jpg', 'assets/prod-tote.webp'],
      story: 'Small-batch festival crochet styled by community makers across coastal craft guilds.'
    },
    {
      id: 'cardigan',
      category: 'Handmade Crafts',
      title: 'Pastel Daisy & Rose Stitch Crochet Cardigan',
      sellerKey: 'meera',
      priceLabel: 'Artisan Apparel · Interactive Preview',
      variants: ['Daisy Knit Cream', 'Blush Rose Motif'],
      images: ['assets/craft-daisy-cardigan.jpg', 'assets/craft-rose-cardigan.jpg', 'assets/vibe-crochet-poster.webp'],
      story: 'Designed alongside the 15-minute Learn pattern module for aspiring maker shops.'
    },
    {
      id: 'coasters',
      category: 'Home & Living',
      title: 'Braided Table Coaster & Cup Basket Set',
      sellerKey: 'kavya',
      priceLabel: 'Home & Living · Interactive Preview',
      variants: ['Set of 4 + Basket', 'Set of 6'],
      images: ['assets/prod-coasters.webp', 'assets/prod-cup-basket.webp', 'assets/prod-tote.webp'],
      story: 'Washable tabletop weave designed with zero synthetic stiffeners.'
    },
    {
      id: 'basket',
      category: 'Digital Skills',
      title: 'Beginner Crochet Starter Kit + PDF Pattern',
      sellerKey: 'meera',
      priceLabel: 'Starter Kit · Interactive Preview',
      variants: ['Hook + Yarn Bundle', 'Pattern Guide Only'],
      images: ['assets/prod-cup-basket.webp', 'assets/vibe-crochet-poster.webp', 'assets/craft-daisy-cardigan.jpg'],
      story: 'Includes step-by-step pattern notes aligned to the 15-minute Learn module.'
    },
    {
      id: 'millets',
      category: 'Farm Fresh',
      title: 'Rainfed Finger Millet & Onion Harvest Lot',
      sellerKey: 'suresh',
      priceLabel: 'Farm Gate Listing · Direct Discovery',
      variants: ['5 kg Sample Pack', 'Neighborhood Group Crate'],
      images: ['assets/prod-coasters.webp', 'assets/prod-tote.webp'],
      story: 'Shared directly by @suresh_kisan for transparent neighborhood pickup.'
    }
  ];

  var SPARK_COPY = {
    EN: {
      title: 'Hand-Crochet Organic Cotton Market Tote — Kochi Craft',
      desc: 'Breathable reusable market tote crocheted with zero-plastic natural cotton cord. Washable, sturdy handles, direct from @kavya_craft.',
      hint: 'Suggested Fair Range: INR 640–720 (Illustrative preview range — live payments open at launch).'
    },
    TE: {
      title: 'హ్యాండ్ క్రోషెట్ ఆర్గానిక్ కాటన్ మార్కెట్ టోట్ — కొచ్చి క్రాఫ్ట్',
      desc: 'ప్లాస్టిక్ లేని సహజ పత్తి దారంతో చేతితో అల్లిన మార్కెట్ బ్యాగ్. @kavya_craft నేరుగా అందించే మన్నికైన హ్యాండ్లూమ్ డిజైన్.',
      hint: 'సూచించిన విలువ శ్రేణి: INR 640–720 (సూచనాత్మక ప్రివ్యూ మాత్రమే; చెల్లింపులు త్వరలో ప్రారంభమవుతాయి).'
    },
    HI: {
      title: 'हैंड-क्रोशेट ऑर्गेनिक कॉटन मार्केट टोट — कोच्चि क्राफ्ट',
      desc: 'बिना प्लास्टिक प्राकृतिक सूती धागे से हाथ से बुना टिकाऊ मार्केट बैग। सीधे @kavya_craft के स्टूडियो से।',
      hint: 'अनुमानित मूल्य सीमा: INR 640–720 (केवल उदाहरण पूर्वावलोकन; लाइव भुगतान जल्द शुरू होंगे)।'
    }
  };

  var state = {
    activeTab: 'home',
    dockSlots: defaultDockSlots(),
    dockEditorOpen: false,
    notificationsOpen: false,
    activeSpace: 'Personal Feed',
    spaces: ['Personal Feed', 'Family Circle', 'Indiranagar Craft Guild', 'Kisan Advisory Circle'],
    privacyMode: 'Trusted Circle',
    homeQuery: '',
    selectedHomeJourney: 'shop',
    homePreviewActionNote: '',
    following: { founder: true, kavya: true, meera: true, suresh: true, bhaskar: false, rafi: true },
    connectSubView: 'feed', // 'feed' | 'vibe' | 'live' | 'podcast' | 'spaces' | 'messages' | 'plus'
    openProfileKey: null,
    showNewsSample: false,
    liveReminderSaved: false,
    podcastPlaying: false,
    podcastSec: 18,
    shareNoticeId: null,
    selectedPersonaHandle: PROFILES.asha.handle,
    selectedPersonaSummary: 'All 6 HOWDI Pillars',
    posts: [
      {
        id: 'post-founder',
        authorKey: 'founder',
        time: '18m ago',
        space: 'Personal Feed',
        text: 'Building HOWDI has been a shared journey—turning a simple question into a connected ecosystem where everyday people can connect, shop local crafts, learn skills, find work, and move together.',
        mosaic: [
          { src: 'assets/craft-styled-hat.jpg', label: 'Makers' },
          { src: 'assets/prod-tote.webp', label: 'Storefront' },
          { src: 'assets/craft-daisy-cardigan.jpg', label: 'Community' }
        ],
        ctaTab: 'shop',
        ctaLabel: 'Explore Community Shop',
        viewsLabel: '1.4k preview views',
        shares: 42,
        likes: 124,
        liked: false,
        saved: true,
        comments: [
          { id: 'cf1', authorKey: 'kavya', text: 'Having our crochet studio linked cleanly to Connect, Vibe, and Learn makes every story easy to follow!', replies: [
            { id: 'rf1', authorKey: 'founder', text: 'So glad to see craft creators shaping HOWDI early!' }
          ] }
        ]
      },
      {
        id: 'post-1',
        authorKey: 'kavya',
        time: '32m ago',
        space: 'Indiranagar Craft Guild',
        text: 'Fresh morning batch of Sunny Squares & Indigo Earth crochet pieces finished! Zero plastic lining, tested for everyday travel.',
        image: 'assets/craft-summer-halter.jpg',
        ctaTab: 'shop',
        ctaLabel: 'Open in Shop',
        viewsLabel: '860 preview views',
        shares: 19,
        likes: 48,
        liked: false,
        saved: true,
        comments: [
          { id: 'c1', authorKey: 'nitin', text: 'The weave texture and colors look super crisp!', replies: [
            { id: 'r1', authorKey: 'kavya', text: 'Thank you! Wrapped in reusable cotton pouch.' }
          ] },
          { id: 'c2', authorKey: 'aviana', text: 'Featuring this lookbook in my creator reel later today!', replies: [] }
        ]
      },
      {
        id: 'post-2',
        authorKey: 'meera',
        time: '48m ago',
        space: 'Personal Feed',
        text: 'New 15-minute crochet & rose-stitch cardigan guide is up on Vibe + Learn! Follow along step-by-step and launch your first handmade piece.',
        image: 'assets/craft-rose-cardigan.jpg',
        ctaTab: 'vibe',
        ctaLabel: 'Watch Vibe Clip',
        viewsLabel: '620 preview views',
        shares: 14,
        likes: 41,
        liked: true,
        saved: false,
        comments: [
          { id: 'c3', authorKey: 'asha', text: 'Completed Lesson 1 this morning — the loop close-up made it click!', replies: [] }
        ]
      },
      {
        id: 'post-3',
        authorKey: 'suresh',
        time: '1h ago',
        space: 'Kisan Advisory Circle',
        text: 'Logged early morning soil moisture readings before irrigating the onion plots. Used Spark Kisan to organize field checklist + KVK contact notes.',
        image: 'assets/prod-coasters.webp',
        ctaTab: 'spark',
        ctaLabel: 'Open Kisan via Spark',
        viewsLabel: '390 preview views',
        shares: 9,
        likes: 19,
        liked: false,
        saved: false,
        comments: []
      },
      {
        id: 'post-4',
        authorKey: 'bhaskar',
        time: '2h ago',
        space: 'Indiranagar Craft Guild',
        text: 'Weekend Neighborhood Showcase: 14 local creators, 2 repair technicians, and sample QR story cards from @adbyte_studio.',
        image: 'assets/prod-cup-basket.webp',
        ctaTab: 'myhowdi',
        ctaLabel: 'Explore Trusted Spaces',
        viewsLabel: '510 preview views',
        shares: 11,
        likes: 34,
        liked: false,
        saved: false,
        comments: []
      }
    ],
    msgPartnerKey: 'kavya',
    messages: {
      kavya: [
        { id: 'm1', from: 'kavya', type: 'text', text: 'Hi! Saw your save on the Indigo Earth crochet tote.' },
        { id: 'm2', from: 'demo-user', type: 'product', text: 'Attached Product Card: Hand-Crochet Organic Cotton Market Tote (Indigo Earth)' },
        { id: 'm3', from: 'kavya', type: 'voice', text: 'Voice note (0:14): Stitching handles twice today so it stays ready by evening.' }
      ],
      rafi: [
        { id: 'm4', from: 'rafi', type: 'location', text: 'Shared Pickup Point: Indiranagar Metro Hub · 1.8 km away (Preview Route).' }
      ]
    },
    vibe: {
      playing: false,
      muted: true,
      currentTime: 0,
      duration: 6,
      liked: false,
      saved: true,
      error: false
    },
    shop: {
      subView: 'buyer', // 'buyer' | 'seller' | 'lifecycle'
      category: 'All',
      query: '',
      selectedId: 'tote',
      selectedImgIdx: 0,
      selectedVariant: 'Indigo Earth',
      orderStep: 3, // Step 4: Address Ready
      sparkPublishedListing: null,
      reviews: [
        { authorKey: 'nitin', rating: 5, text: 'Heavy-duty cotton feel and honest sizing. Arrived neatly wrapped in kraft paper.' }
      ]
    },
    spark: {
      subView: 'tasks', // 'tasks' | 'ai-gateway'
      scenario: 'seller', // 'seller' | 'normal' | 'student' | 'farmer' | 'worker'
      lang: 'EN',
      activeProviderId: 'spark-core',
      stageIndex: 4, // 'Request approval'
      sellerApproved: false,
      farmerChecklistDone: false,
      providers: [
        { id: 'spark-core', isExternal: false, short: '✦ Spark Core', name: 'HOWDI Spark Core (Built-In Preview)', status: 'Active preview', roleTag: 'Built-In Demo Engine', note: 'Interactive ecosystem assistant running inside this browser preview across EN, TE & HI.', responseTip: 'Example draft prepared via HOWDI Spark Core preview with manual approval gate.' },
        { id: 'gemini', isExternal: true, short: '◆ Gemini', name: 'Google Gemini (Proposed Integration Preview)', status: 'Simulated', roleTag: 'Simulated External · Multimodal', note: 'Demonstrates the proposed Gemini experience inside HOWDI Spark—simulated preview only, not an authenticated live connection.', responseTip: 'Example draft styled via Gemini demo preview (not a live connection) — review manually before publishing.' },
        { id: 'chatgpt', isExternal: true, short: '● ChatGPT', name: 'OpenAI ChatGPT (Proposed Integration Preview)', status: 'Simulated', roleTag: 'Simulated External · Conversational', note: 'Demonstrates the proposed ChatGPT workflow inside HOWDI Spark—simulated preview only, not an authenticated live connection.', responseTip: 'Example draft styled via ChatGPT demo preview (not a live connection) — review manually before publishing.' },
        { id: 'claude', isExternal: true, short: '▲ Claude', name: 'Anthropic Claude (Proposed Integration Preview)', status: 'Simulated', roleTag: 'Simulated External · Structured', note: 'Demonstrates the proposed Claude workflow inside HOWDI Spark—simulated preview only, not an authenticated live connection.', responseTip: 'Example draft styled via Claude demo preview (not a live connection) — review manually before publishing.' },
        { id: 'custom-local', isExternal: true, short: '⚙ Custom / Local AI', name: 'Custom or Local AI (Proposed Integration Preview)', status: 'Simulated', roleTag: 'Simulated External · BYO Model', note: 'Demonstrates how bring-your-own or local AI assistants are planned to work in Spark—simulated preview only, not an authenticated live connection.', responseTip: 'Example draft styled via Custom AI demo preview (not a live connection) — review manually before publishing.' }
      ],
      permissions: {
        drafts: true,
        learn: true,
        work: true,
        connect: false,
        noPayments: true
      }
    },
    move: {
      subView: 'rider', // 'rider' | 'driver' | 'safety'
      stepIdx: 2, // 'Driver Accepted'
      cancelled: false,
      unavailable: false,
      safetyShared: false
    },
    work: {
      subView: 'requester', // 'requester' | 'worker'
      stepIdx: 1, // 'Worker Accepted'
      cancelled: false,
      unavailable: false
    },
    learn: {
      subView: 'crochet', // 'crochet' | 'kisan' | 'schoolos'
      lessonDone: { 1: true, 2: false, 3: false },
      quizChoice: '',
      quizPassed: false
    },
    myhowdi: {
      capabilities: {
        CUSTOMER: true,
        CREATOR: true,
        VENDOR: true,
        WORKER: false,
        LEARNER: true,
        TEACHER: false
      }
    },
    notifications: [
      { id: 'n1', text: '@kavya_craft packed your Crochet Tote (Order Stage 4/12)', tab: 'shop' },
      { id: 'n2', text: 'Spark EN/TE/HI Seller Draft waiting for your manual approval', tab: 'spark' },
      { id: 'n3', text: '@rafi_shaikh accepted Pickup & Ceiling Fan Request', tab: 'move' }
    ]
  };

  function getTabButtons() {
    return Array.prototype.slice.call(document.querySelectorAll('.demo-tab'));
  }

  function resolveTabIdFromButton(btn) {
    if (!btn) return '';
    if (btn.dataset && btn.dataset.demoTab) return btn.dataset.demoTab;
    if (btn.dataset && btn.dataset.tab) return btn.dataset.tab;
    if (btn.dataset && btn.dataset.target) return btn.dataset.target;
    var ac = btn.getAttribute('aria-controls') || '';
    if (ac.indexOf('demo-panel-') === 0) return ac.replace('demo-panel-', '');
    var id = btn.id || '';
    if (id.indexOf('demo-tab-') === 0) return id.replace('demo-tab-', '');
    var txt = (btn.textContent || '').toLowerCase();
    if (txt.indexOf('my howdi') !== -1) return 'myhowdi';
    if (txt.indexOf('home') !== -1) return 'home';
    if (txt.indexOf('connect') !== -1) return 'connect';
    if (txt.indexOf('vibe') !== -1) return 'vibe';
    if (txt.indexOf('shop') !== -1) return 'shop';
    if (txt.indexOf('spark') !== -1) return 'spark';
    if (txt.indexOf('move') !== -1) return 'move';
    if (txt.indexOf('work') !== -1) return 'work';
    if (txt.indexOf('learn') !== -1) return 'learn';
    return '';
  }

  function switchTab(tabId, subOpt) {
    if (!tabId) return;
    if (tabId === 'hpay') tabId = 'myhowdi';
    var leavingPanel = document.getElementById('demo-panel-' + state.activeTab);
    var focusWasInPanel = tabId !== state.activeTab && leavingPanel && leavingPanel.contains(document.activeElement);
    var selectedButton;
    state.activeTab = tabId;
    if (subOpt && subOpt.subView && tabId === 'connect') {
      state.connectSubView = subOpt.subView;
    }

    var buttons = getTabButtons();
    buttons.forEach(function (btn) {
      var bid = resolveTabIdFromButton(btn);
      var match = bid === tabId;
      btn.classList.toggle('is-active', match);
      btn.setAttribute('aria-selected', match ? 'true' : 'false');
      btn.tabIndex = match ? 0 : -1;
      if (match) selectedButton = btn;
    });

    var panels = document.querySelectorAll('.demo-panel');
    Array.prototype.forEach.call(panels, function (panel) {
      var pid = (panel.id || '').replace('demo-panel-', '');
      var active = pid === tabId;
      panel.classList.toggle('is-active', active);
      if (active) {
        panel.removeAttribute('hidden');
      } else {
        panel.setAttribute('hidden', '');
      }
    });

    var rendered = renderPanel(tabId);
    if (focusWasInPanel && selectedButton) selectedButton.focus({ preventScroll: true });
    return rendered;
  }

  function demoAuthor(key, fallback) {
    if (key === 'demo-user') {
      return Object.assign({}, PROFILES.asha, { handle: state.selectedPersonaHandle });
    }
    return PROFILES[key] || fallback;
  }

  function previewMessageCount() {
    return Object.keys(state.messages).reduce(function (count, partnerKey) {
      return count + state.messages[partnerKey].length;
    }, 0);
  }

  function appendDemoMessage(type, body) {
    state.messages[state.msgPartnerKey].push({
      id: 'm-' + Date.now(), from: 'demo-user', type: type, text: body
    });
  }

  function continuationSummary() {
    if (!state.spark.sellerApproved && state.spark.stageIndex === 4) {
      return {
        label: 'Spark Draft Pending Manual Approval',
        detail: 'EN/TE/HI Crochet Listing prepared for @kavya_craft. Nothing publishes until you confirm.',
        tab: 'spark',
        btn: 'Review in Spark'
      };
    }
    if (state.shop.orderStep < LAST_SHOP_STEP) {
      return {
        label: 'Shop Order Journey: ' + SHOP_STEPS[state.shop.orderStep],
        detail: 'Buyer ' + state.selectedPersonaHandle + ' and seller @kavya_craft share a 12-stage preview.',
        tab: 'shop',
        btn: 'Resume Order'
      };
    }
    if (state.move.stepIdx > 0 && state.move.stepIdx < MOVE_STATES.length - 1 && !state.move.cancelled) {
      return {
        label: 'Move Trip Journey: ' + MOVE_STATES[state.move.stepIdx],
        detail: state.selectedPersonaHandle + ' paired with @rafi_shaikh along the craft studio route.',
        tab: 'move',
        btn: 'Track Move'
      };
    }
    return {
      label: 'Learn Crochet Lesson Progress',
      detail: 'Complete all three lessons and the knowledge check to finish the preview course.',
      tab: 'learn',
      btn: 'Continue Learn'
    };
  }

  function renderTopBar(screenTitle, badgeText, badgeKind) {
    var cls = badgeKind === 'warn' ? 'p1-badge is-warn' : badgeKind === 'danger' ? 'p1-badge is-danger' : 'p1-badge is-ok';
    return (
      '<header class="app-topbar">' +
        '<button type="button" class="app-brand-pill" data-action="go-home" title="HOWDI Home">' +
          '<span>HOWDI</span><span aria-hidden="true">·</span><span>Home</span>' +
        '</button>' +
        '<div class="p-row-start">' +
          '<span class="' + cls + '">' + esc(badgeText) + '</span>' +
          '<button type="button" class="app-user-chip" data-action="go-myhowdi" title="Open My HOWDI &amp; Trusted Spaces">' +
            '<img src="' + PROFILES.asha.avatar + '" alt="">' +
            '<span>' + esc(state.selectedPersonaHandle) + '</span>' +
          '</button>' +
        '</div>' +
      '</header>'
    );
  }

  function renderDockEditor() {
    if (!state.dockEditorOpen) return '';
    var destOpts = Object.keys(DESTINATIONS);
    var rows = state.dockSlots.map(function (slot, idx) {
      var isSpark = idx === 2;
      if (isSpark) {
        return (
          '<div class="dock-editor-row">' +
            '<span class="p1-badge">Slot 3 · Center</span>' +
            '<strong>Spark (Fixed Center Hub)</strong>' +
            '<span class="p-meta">Destination locked for canonical navigation</span>' +
            '<span class="p-meta">Elevated</span>' +
          '</div>'
        );
      }
      var optionsHtml = destOpts.filter(function (k) { return k !== 'spark'; }).map(function (k) {
        return '<option value="' + esc(k) + '"' + (slot.key === k ? ' selected' : '') + '>' + esc(DESTINATIONS[k].defaultLabel) + ' (' + esc(k) + ')</option>';
      }).join('');
      return (
        '<div class="dock-editor-row" data-dock-idx="' + idx + '">' +
          '<span class="p-meta">Slot ' + (idx + 1) + '</span>' +
          '<input type="text" class="p-input" maxlength="14" value="' + esc(slot.label) + '" aria-label="Slot ' + (idx + 1) + ' display name" data-dock-rename="' + idx + '">' +
          '<select class="p-select" aria-label="Slot ' + (idx + 1) + ' destination" data-dock-replace="' + idx + '">' + optionsHtml + '</select>' +
          '<div class="p-row-start">' +
            '<button type="button" class="p-btn" data-dock-move="' + idx + ':-1" aria-label="Move slot ' + (idx + 1) + ' left"' + (idx === 0 ? ' disabled' : '') + '>◀</button>' +
            '<button type="button" class="p-btn" data-dock-move="' + idx + ':1" aria-label="Move slot ' + (idx + 1) + ' right"' + (idx === 5 ? ' disabled' : '') + '>▶</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<section class="howdi-dock-v2-editor" aria-label="Customize Shortcuts">' +
        '<div class="p-row">' +
          '<div>' +
            '<h3 class="p-title">Customize Shortcuts</h3>' +
            '<p class="p-subtitle">Rename shortcut labels (up to 14 chars) or swap slots. Spark stays centered for instant assistance across HOWDI.</p>' +
          '</div>' +
          '<div class="p-row-start">' +
            '<button type="button" class="p-btn" data-action="dock-reset">Reset default</button>' +
            '<button type="button" class="p-btn is-primary" data-action="dock-toggle">Done</button>' +
          '</div>' +
        '</div>' +
        '<div class="p-stack" style="margin-top:8px;">' + rows + '</div>' +
      '</section>'
    );
  }

  function renderDock() {
    var itemsHtml = state.dockSlots.map(function (slot, idx) {
      var dest = DESTINATIONS[slot.key] || DESTINATIONS.connect;
      var isSpark = idx === 2;
      var isActive = (state.activeTab === dest.tab) && (!dest.subView || (state.activeTab === 'connect' && state.connectSubView === dest.subView));
      var cls = 'howdi-dock-v2-item' + (isSpark ? ' is-spark' : '') + (isActive ? ' is-active' : '');
      return (
        '<button type="button" class="' + cls + '" data-dock-slot="' + idx + '" data-dest-key="' + esc(dest.key) + '" aria-label="' + esc(slot.label) + ' (' + esc(dest.defaultLabel) + ')">' +
          '<span class="howdi-dock-v2-icon-wrap">' + svgIcon(dest.key) + '</span>' +
          '<span class="howdi-dock-v2-label">' + esc(slot.label) + '</span>' +
        '</button>'
      );
    }).join('');

    return (
      renderDockEditor() +
      '<div class="howdi-dock-shell">' +
        '<div class="howdi-dock-v2-row">' +
          '<nav class="howdi-dock-v2" aria-label="HOWDI Canonical Six-Slot Dock">' + itemsHtml + '</nav>' +
          '<button type="button" class="howdi-dock-v2-edit" data-action="dock-toggle" aria-label="Customize Shortcuts" aria-expanded="' + (state.dockEditorOpen ? 'true' : 'false') + '">⋯</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderHomeScreen() {
    var cont = continuationSummary();
    var q = state.homeQuery.trim().toLowerCase();
    var allItems = [
      { id: 'shop', title: '@kavya_craft Crochet Tote', pillar: 'Shop', tab: 'shop', thumb: 'assets/prod-tote.webp', thumbAlt: 'Handmade cotton crochet tote preview', desc: '12-step Buyer + Seller order journey', previewTitle: 'Shop · Buyer & Seller Storefront', previewDesc: 'Explore @kavya_craft crafts, configure variants, and test simulated order handoff with zero real money flow.', simText: 'Simulated Shop draft added to preview cart for @nithin_reddy.' },
      { id: 'spark', title: 'Connect Any AI in Spark (Preview)', pillar: 'Spark', tab: 'spark', thumb: 'assets/prod-cup-basket.webp', thumbAlt: 'HOWDI Spark AI workflow preview', desc: 'Proposed Gemini, ChatGPT, Claude & custom AI flows', previewTitle: 'Spark AI · Proposed AI Connector + Approval Gate', previewDesc: 'Explore how Gemini, ChatGPT, Claude or custom AI assistants are planned to work inside Spark with manual approval before anything publishes.', simText: 'Spark preview paused cleanly — waiting for manual user approval.' },
      { id: 'learn', title: '15-Min Crochet Micro-Business Course', pillar: 'Learn', tab: 'learn', thumb: 'assets/craft-daisy-cardigan.jpg', thumbAlt: 'Crochet pattern craft lesson preview', desc: 'Skill badge -> Shop creator workflow + School OS', previewTitle: 'Learn & Earn · Skill Badges & School OS', previewDesc: 'Practice interactive lessons, earn a demo Skill Passport badge, or preview institutional School OS.', simText: 'Lesson 1 sample checkpoint marked ready inside Learn demo.' },
      { id: 'move', title: '@rafi_shaikh Neighborhood Ride & Fan Work', pillar: 'Move / Work', tab: 'move', thumb: 'assets/avatar-rafi.webp', thumbAlt: 'Neighborhood rider and skilled worker preview', isPortrait: true, desc: 'Sample journey with ' + state.selectedPersonaHandle + ' and @rafi_shaikh', previewTitle: 'Move & Work · Upcoming Local Services', previewDesc: 'Walk through conceptual pickup handoffs and local technician request flows (live dispatch coming soon).', simText: 'Illustrative Move & Work request preview updated on screen.' },
      { id: 'vibe', title: '@meera_makes Pattern Vibe Video', pillar: 'Vibe', tab: 'vibe', thumb: 'assets/vibe-crochet-poster.webp', thumbAlt: 'Creator crochet Vibe video poster', desc: 'Playable HTML5 captions + product link', previewTitle: 'Vibe · Creator Reels Linked to Shops', previewDesc: 'Watch HTML5 pattern clips with toggleable captions linked directly to artisan catalogs.', simText: 'Vibe reel queued for playback — tap Open Vibe Demo to watch.' },
      { id: 'connect', title: 'Community News, Kisan & Trusted Spaces', pillar: 'Connect / Spaces', tab: 'connect', thumb: 'assets/craft-rose-cardigan.jpg', thumbAlt: 'Community crafts and Trusted Spaces preview', desc: 'Circle updates, messages & community digest', previewTitle: 'Connect & Trusted Spaces · Community Circles', previewDesc: 'Switch between Personal Feed, Craft Guild and Kisan Advisory under your single public @username.', simText: 'Selected circle feed refreshed with latest community notes.' }
    ];
    var items = allItems.filter(function (it) {
      return !q || it.title.toLowerCase().indexOf(q) !== -1 || it.pillar.toLowerCase().indexOf(q) !== -1 || it.desc.toLowerCase().indexOf(q) !== -1;
    });
    var activeItem = allItems.filter(function (it) { return it.id === state.selectedHomeJourney; })[0] || allItems[0];

    var notifHtml = state.notificationsOpen ? (
      '<div class="p-card-soft p-stack">' +
        '<div class="p-row"><strong>Live Ecosystem Notifications</strong><div class="p-row-start"><button type="button" class="p-btn" data-action="clear-notifs">Mark read</button><button type="button" class="p-btn" data-action="toggle-notifs">Close</button></div></div>' +
        (state.notifications.length ? state.notifications.map(function (n) {
          return '<div class="p-row"><span class="p-subtitle">' + esc(n.text) + '</span><button type="button" class="p-btn" data-jump-tab="' + esc(n.tab) + '">Open</button></div>';
        }).join('') : '<p class="p-subtitle">All sample notifications reviewed.</p>') +
      '</div>'
    ) : '';

    var spaceButtons = state.spaces.map(function (sp) {
      return '<button type="button" class="p-chip' + (state.activeSpace === sp ? ' is-active' : '') + '" data-set-space="' + esc(sp) + '">' + esc(sp) + '</button>';
    }).join('');

    return (
      renderTopBar('Home', 'INTERACTIVE PREVIEW · HOME', 'ok') +
      '<div class="app-body">' +
        '<div class="p-card">' +
          '<div class="p-row">' +
            '<div>' +
            '<h3 class="p-title">Welcome back, ' + esc(state.selectedPersonaHandle) + '</h3>' +
              '<p class="p-subtitle">Focus: <strong>' + esc(state.selectedPersonaSummary || 'All 6 HOWDI Pillars') + '</strong> · Space: <strong>' + esc(state.activeSpace) + '</strong></p>' +
            '</div>' +
            '<button type="button" class="p-btn" data-action="toggle-notifs">Notifications (' + state.notifications.length + ')</button>' +
          '</div>' +
          '<div class="p-chip-bar" style="margin-top:10px;">' + spaceButtons + '</div>' +
          '<div class="p-row" style="margin-top:10px;gap:8px;">' +
            '<input type="search" class="p-input" style="flex:1 1 auto;" placeholder="Search pillars, @creators, Kisan, crochet, fan work..." value="' + esc(state.homeQuery) + '" data-home-search aria-label="Search HOWDI Home">' +
            (q ? '<button type="button" class="p-btn" data-clear-home-search>Clear</button>' : '') +
          '</div>' +
        '</div>' +
        notifHtml +
        '<div class="p-card-soft">' +
          '<div class="p-row">' +
            '<div>' +
              '<span class="p1-badge">Active Journey</span>' +
              '<h3 class="p-title" style="margin-top:6px;">' + esc(cont.label) + '</h3>' +
              '<p class="p-subtitle">' + esc(cont.detail) + '</p>' +
            '</div>' +
            '<button type="button" class="p-btn is-primary" data-jump-tab="' + esc(cont.tab) + '">' + esc(cont.btn) + '</button>' +
          '</div>' +
        '</div>' +
        (items.length ? (
          '<div class="p-grid-2">' +
            items.map(function (it) {
              var isSel = activeItem.id === it.id;
              return (
                '<button type="button" class="p-card p-stack home-pillar-btn' + (isSel ? ' is-active' : '') + '" data-home-journey="' + esc(it.id) + '" aria-pressed="' + (isSel ? 'true' : 'false') + '" style="text-align:left;">' +
                  '<div class="home-pillar-media' + (it.isPortrait ? ' is-portrait' : '') + '">' +
                    '<img src="' + esc(it.thumb) + '" alt="' + esc(it.thumbAlt) + '" loading="lazy">' +
                    (it.isPortrait ? '<div class="home-portrait-meta"><strong>@rafi_shaikh</strong><span>Pickup · Electrical Work</span></div>' : '') +
                    '<span class="p1-badge home-pillar-tag' + (isSel ? ' is-ok' : '') + '">' + esc(it.pillar) + '</span>' +
                  '</div>' +
                  '<div class="p-row" style="width:100%;"><strong>' + esc(it.title) + '</strong><span class="p-meta">' + (isSel ? 'Active ✓' : 'Open →') + '</span></div>' +
                  '<p class="p-subtitle">' + esc(it.desc) + '</p>' +
                '</button>'
              );
            }).join('') +
          '</div>'
        ) : (
          '<div class="p-card-soft p-row"><span class="p-subtitle">No matching Home cards for "' + esc(state.homeQuery) + '".</span><button type="button" class="p-btn" data-clear-home-search>Show All 6</button></div>'
        )) +
        '<div class="home-journey-preview" id="home-journey-preview" aria-live="polite">' +
          '<div class="home-journey-preview-head">' +
            '<span class="p1-badge is-ok">SELECTED JOURNEY · ' + esc(activeItem.pillar.toUpperCase()) + '</span>' +
            '<span class="p-meta">Visual Product Preview</span>' +
          '</div>' +
          '<div class="home-journey-visual-row">' +
            '<img class="home-journey-thumb" src="' + esc(activeItem.thumb) + '" alt="' + esc(activeItem.thumbAlt) + '" loading="lazy">' +
            '<div class="home-journey-copy">' +
              '<strong>' + esc(activeItem.previewTitle) + '</strong>' +
              '<p>' + esc(state.homePreviewActionNote || activeItem.previewDesc) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="home-journey-preview-actions">' +
            '<button type="button" class="p-btn is-primary" data-jump-tab="' + esc(activeItem.tab) + '">Open ' + esc(activeItem.pillar) + ' Demo →</button>' +
            '<button type="button" class="p-btn" data-home-sim="' + esc(activeItem.id) + '">Preview Quick Action</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      renderDock()
    );
  }

  function renderConnectScreen() {
    var profileDrawer = '';
    var pr = demoAuthor(state.openProfileKey, null);
    if (pr) {
      var isF = !!state.following[state.openProfileKey];
      profileDrawer = (
        '<div class="p-card" style="border-color: var(--h-primary);">' +
          '<div class="p-row">' +
            '<div class="p-row-start">' +
              '<img class="p-avatar p-avatar-lg" src="' + pr.avatar + '" alt="' + esc(pr.handle) + '">' +
              '<div>' +
                '<h3 class="p-title">' + esc(pr.name) + ' · ' + esc(pr.handle) + '</h3>' +
                '<p class="p-subtitle">' + esc(pr.role) + ' · ' + esc(pr.city) + '</p>' +
              '</div>' +
            '</div>' +
            '<div class="p-row-start">' +
              (state.openProfileKey !== 'demo-user' ? '<button type="button" class="p-btn ' + (isF ? 'is-primary' : '') + '" data-follow-key="' + esc(state.openProfileKey) + '">' + (isF ? 'Following' : 'Follow') + ' (' + (pr.followers + (isF ? 1 : 0)) + ')</button>' : '') +
              '<button type="button" class="p-btn" data-close-profile>Close</button>' +
            '</div>' +
          '</div>' +
          '<p class="p-subtitle" style="margin-top:8px;">' + esc(pr.bio) + '</p>' +
        '</div>'
      );
    }

    var bodyHtml = '';
    if (state.connectSubView === 'messages') {
      var partner = PROFILES[state.msgPartnerKey] || PROFILES.kavya;
      bodyHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row">' +
            '<div class="p-row-start">' +
              '<img class="p-avatar p-avatar-md" src="' + PROFILES.asha.avatar + '" alt="">' +
              '<img class="p-avatar p-avatar-md" src="' + partner.avatar + '" alt="' + esc(partner.handle) + '">' +
              '<div>' +
                '<strong>' + esc(state.selectedPersonaHandle) + ' ↔ ' + esc(partner.handle) + '</strong>' +
                '<div class="p-meta">Direct Thread · Switch chat: ' +
                  '<button type="button" class="p-chip ' + (state.msgPartnerKey === 'kavya' ? 'is-active' : '') + '" aria-pressed="' + (state.msgPartnerKey === 'kavya') + '" data-msg-partner="kavya">@kavya_craft</button> ' +
                  '<button type="button" class="p-chip ' + (state.msgPartnerKey === 'rafi' ? 'is-active' : '') + '" aria-pressed="' + (state.msgPartnerKey === 'rafi') + '" data-msg-partner="rafi">@rafi_shaikh</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<span class="p1-badge is-ok">CHAT PREVIEW</span>' +
          '</div>' +
          '<div class="msg-thread">' +
            state.messages[state.msgPartnerKey].map(function (m) {
              var sender = demoAuthor(m.from, partner);
              var isMe = m.from === 'demo-user';
              return (
                '<div class="msg-row' + (isMe ? ' is-me' : '') + '">' +
                  '<img class="p-avatar" src="' + sender.avatar + '" alt="' + esc(sender.handle) + '">' +
                  '<div class="msg-bubble"><strong>' + esc(sender.handle) + '</strong><br>' + esc(m.text) + '</div>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
          '<div class="p-chip-bar">' +
            '<button type="button" class="p-btn" data-msg-attach="voice">+ Voice Note</button>' +
            '<button type="button" class="p-btn" data-msg-attach="product">+ Product Card</button>' +
            '<button type="button" class="p-btn" data-msg-attach="order">+ Order Update</button>' +
            '<button type="button" class="p-btn" data-msg-attach="location">+ Location Pin</button>' +
            '<button type="button" class="p-btn" data-msg-attach="hpay">HPay (Coming Soon)</button>' +
          '</div>' +
          '<form class="p-row" data-msg-form>' +
            '<input type="text" class="p-input" style="flex:1 1 180px;" aria-label="Demo message" placeholder="Write as ' + esc(state.selectedPersonaHandle) + '..." required>' +
            '<button type="submit" class="p-btn is-primary">Send</button>' +
          '</form>' +
        '</div>'
      );
    } else if (state.connectSubView === 'plus') {
      bodyHtml = (
        '<div class="p-card p-stack">' +
          '<h3 class="p-title">+ Action Sheet: Create vs Destinations</h3>' +
          '<div class="p-card-soft p-stack">' +
            '<strong>1. Creation (Publish in Preview)</strong>' +
            '<form class="p-stack" data-new-post-form>' +
            '<textarea class="p-textarea" rows="2" placeholder="Share a neighborhood update as ' + esc(state.selectedPersonaHandle) + '..." required></textarea>' +
              '<div class="p-row">' +
                '<button type="submit" class="p-btn is-primary">Post to Connect Feed</button>' +
                '<button type="button" class="p-btn" data-jump-tab="vibe">Upload Vibe Clip</button>' +
                '<button type="button" class="p-btn" data-jump-tab="shop">List Shop Item</button>' +
                '<button type="button" class="p-btn" data-jump-tab="work">Create Work Task</button>' +
              '</div>' +
            '</form>' +
          '</div>' +
          '<div class="p-card-soft p-stack">' +
            '<strong>2. Ecosystem Destinations</strong>' +
            '<div class="p-chip-bar">' +
              '<button type="button" class="p-btn" data-jump-tab="home">Home Feed</button>' +
              '<button type="button" class="p-btn" data-jump-tab="myhowdi">Trusted Spaces</button>' +
              '<button type="button" class="p-btn" data-toggle-news>' + (state.showNewsSample ? 'Hide' : 'Open') + ' Community News &amp; Trends</button>' +
              '<button type="button" class="p-btn" data-open-kisan>Kisan Entry (via Spark)</button>' +
              '<button type="button" class="p-btn" data-open-schoolos>School OS (via Learn)</button>' +
            '</div>' +
            (state.showNewsSample ? (
              '<div class="p-card p-stack">' +
                '<span class="p1-badge is-ok">COMMUNITY UPDATES &amp; TRENDS</span>' +
                '<p class="p-subtitle">• <strong>Handloom Export Week:</strong> Kochi &amp; Bengaluru craft guilds test QR story tags on cotton totes.<br>• <strong>Kisan Drip Bulletin:</strong> Pre-monsoon soil checks trending in Nashik circles.</p>' +
              '</div>'
            ) : '') +
          '</div>' +
        '</div>'
      );
    } else if (state.connectSubView === 'vibe') {
      bodyHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row">' +
            '<div class="p-row-start">' +
              '<img class="p-avatar p-avatar-md" src="' + PROFILES.meera.avatar + '" alt="@meera_makes">' +
              '<div><strong>' + esc(PROFILES.meera.handle) + ' · HOWDI Vibe: Craft &amp; Community</strong><div class="p-meta">Playable Video Preview · Crochet Loop Tutorial</div></div>' +
            '</div>' +
            '<span class="p1-badge is-ok">Vibe Clip</span>' +
          '</div>' +
          '<div class="vibe-player-wrap">' +
            '<video id="connect-vibe-video" class="vibe-video" controls playsinline preload="metadata" muted poster="assets/vibe-crochet-poster.webp">' +
              '<source src="assets/vibe-crochet-demo.webm" type="video/webm">' +
            '</video>' +
          '</div>' +
          '<div class="p-row">' +
            '<div class="p-row-start">' +
              '<button type="button" class="p-btn is-primary" data-jump-tab="vibe">Open Full Vibe Player →</button>' +
              '<button type="button" class="p-btn" data-jump-tab="shop">Shop Crochet Crafts</button>' +
            '</div>' +
            '<button type="button" class="p-btn" data-jump-tab="learn">15-Min Lesson</button>' +
          '</div>' +
        '</div>'
      );
    } else if (state.connectSubView === 'live') {
      bodyHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row">' +
            '<span class="p1-badge is-warn">PREVIEW · SCHEDULED SESSION</span>' +
            '<span class="p-meta">No live broadcast active on preview</span>' +
          '</div>' +
          '<h3 class="p-title">Building Local Community Circles with HOWDI</h3>' +
          '<p class="p-subtitle">Meet demo member @nithin_reddy, craft seller @kavya_craft, and creator @meera_makes for a sample community Q&amp;A walkthrough.</p>' +
          '<div class="p-row">' +
            '<div class="p-row-start">' +
              '<div class="connect-live-avatars">' +
                '<img src="' + PROFILES.nitin.avatar + '" alt="@nithin_reddy demo profile">' +
                '<img src="' + PROFILES.kavya.avatar + '" alt="@kavya_craft">' +
                '<img src="' + PROFILES.meera.avatar + '" alt="@meera_makes">' +
                '<img src="' + PROFILES.rafi.avatar + '" alt="@rafi_shaikh">' +
              '</div>' +
              '<span class="p-meta">Demo community circle hosts</span>' +
            '</div>' +
          '</div>' +
          '<div class="p-row">' +
            '<button type="button" class="p-btn ' + (state.liveReminderSaved ? '' : 'is-primary') + '" data-connect-live-remind>' + (state.liveReminderSaved ? 'Reminder Noted (Preview) ✓' : 'Set Reminder (Preview)') + '</button>' +
            '<button type="button" class="p-btn" data-connect-sub="messages">Send Topic Question →</button>' +
          '</div>' +
        '</div>'
      );
    } else if (state.connectSubView === 'podcast') {
      var heights = [10, 18, 14, 22, 16, 20, 12, 24, 15, 19, 13, 21, 17, 11, 20, 15];
      var litCount = Math.min(heights.length, Math.max(3, Math.floor((state.podcastSec % 48) / 3) + 3));
      var mm = String(Math.floor(state.podcastSec / 60)).padStart(2, '0');
      var ss = String(state.podcastSec % 60).padStart(2, '0');
      bodyHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row">' +
            '<span class="p1-badge is-ok">PODCAST PREVIEW</span>' +
            '<span class="p-meta">Episode 01 · Audio Concept</span>' +
          '</div>' +
          '<h3 class="p-title">The HOWDI Builder Series — Ep. 01</h3>' +
          '<p class="p-subtitle">From Idea to Lifecycle: how one @username connects communities, crafts, skills, mobility, and local opportunities.</p>' +
          '<div class="p-row">' +
            '<button type="button" class="p-btn is-primary" data-connect-podcast-toggle>' + (state.podcastPlaying ? '❚❚ Pause Sample' : '▶ Play Sample Preview') + '</button>' +
            '<div class="connect-podcast-wave' + (state.podcastPlaying ? ' is-playing' : '') + '" aria-hidden="true">' +
              heights.map(function (h, i) {
                return '<span class="connect-podcast-bar' + (i < litCount ? ' is-lit' : '') + '" style="height:' + h + 'px;"></span>';
              }).join('') +
            '</div>' +
            '<span class="p-meta">' + mm + ':' + ss + ' / 24:36</span>' +
          '</div>' +
          '<div class="p-row">' +
            '<span class="p-meta">Chapters: 01 Origin · 02 Six Pillars · 03 Local Makers</span>' +
            '<button type="button" class="p-btn" data-connect-sub="feed">Back to Feed →</button>' +
          '</div>' +
        '</div>'
      );
    } else if (state.connectSubView === 'spaces') {
      bodyHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row"><h3 class="p-title">Trusted Spaces &amp; Community Circles</h3><button type="button" class="p-btn is-primary" data-jump-tab="myhowdi">Manage Spaces →</button></div>' +
          '<p class="p-subtitle">Switch how you explore Connect updates across personal, craft, and Kisan circles.</p>' +
          '<div class="p-grid-2">' +
            state.spaces.map(function (sp) {
              var count = state.posts.filter(function (p) { return p.space === sp; }).length;
              return (
                '<div class="p-card-soft p-stack">' +
                  '<strong>' + esc(sp) + '</strong>' +
                  '<span class="p-meta">' + count + ' sample update' + (count === 1 ? '' : 's') + ' in feed</span>' +
                  '<button type="button" class="p-btn ' + (state.activeSpace === sp ? 'is-primary' : '') + '" data-set-space="' + esc(sp) + '">' + (state.activeSpace === sp ? 'Active Circle ✓' : 'Select Circle') + '</button>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</div>'
      );
    } else {
      bodyHtml = state.posts.map(function (post) {
        var auth = demoAuthor(post.authorKey, PROFILES.kavya);
        var commentsHtml = post.comments.map(function (c) {
          var ca = demoAuthor(c.authorKey, PROFILES.asha);
          var repHtml = (c.replies || []).map(function (r) {
            var ra = demoAuthor(r.authorKey, PROFILES.kavya);
            return (
              '<div class="comment-item comment-reply">' +
                '<img class="p-avatar" src="' + ra.avatar + '" alt="' + esc(ra.handle) + '">' +
                '<div class="comment-body"><strong>' + esc(ra.handle) + '</strong> <span class="p-subtitle">' + esc(r.text) + '</span></div>' +
              '</div>'
            );
          }).join('');
          return (
            '<div class="comment-item">' +
              '<img class="p-avatar" src="' + ca.avatar + '" alt="' + esc(ca.handle) + '">' +
              '<div class="comment-body">' +
                '<div><strong>' + esc(ca.handle) + '</strong> <span class="p-subtitle">' + esc(c.text) + '</span></div>' +
                repHtml +
                '<form class="p-row" style="margin-top:6px;" data-reply-form="' + esc(post.id) + ':' + esc(c.id) + '">' +
                  '<input type="text" class="p-input" style="flex:1 1 130px;padding:4px 8px;" placeholder="Reply as ' + esc(state.selectedPersonaHandle) + '..." required>' +
                  '<button type="submit" class="p-btn" style="min-height:30px;padding:4px 10px;">Reply</button>' +
                '</form>' +
              '</div>' +
            '</div>'
          );
        }).join('');

        var mediaHtml = '';
        if (post.mosaic && post.mosaic.length) {
          mediaHtml = '<div class="connect-mosaic">' + post.mosaic.map(function (tile) {
            return (
              '<div class="connect-mosaic-card">' +
                '<img src="' + esc(tile.src) + '" alt="' + esc(tile.label) + ' preview">' +
                '<span class="connect-mosaic-tag">' + esc(tile.label) + '</span>' +
              '</div>'
            );
          }).join('') + '</div>';
        } else if (post.image) {
          mediaHtml = '<img class="p-media-img" src="' + post.image + '" alt="' + esc(auth.handle) + ' post visual">';
        }

        var shareNotice = state.shareNoticeId === post.id
          ? '<div class="connect-share-toast" role="status">Share link preview prepared for ' + esc(auth.handle) + ' (copy or explore across HOWDI).</div>'
          : '';

        return (
          '<article class="p-card p-stack">' +
            '<div class="p-row">' +
              '<button type="button" class="p-row-start" style="background:none;border:0;padding:0;cursor:pointer;text-align:left;" data-open-profile="' + esc(post.authorKey) + '">' +
                '<img class="p-avatar p-avatar-md" src="' + auth.avatar + '" alt="' + esc(auth.handle) + '">' +
                '<div>' +
                  '<strong>' + esc(auth.name) + (auth.verified ? ' <span class="p1-badge is-ok">Founder</span>' : '') + ' <span class="p-meta">' + esc(auth.handle) + '</span></strong>' +
                  '<div class="p-meta">' + esc(post.space) + ' · ' + esc(post.time) + '</div>' +
                '</div>' +
              '</button>' +
              '<button type="button" class="p-btn" data-follow-key="' + esc(post.authorKey) + '">' + (state.following[post.authorKey] ? 'Following' : 'Follow') + '</button>' +
            '</div>' +
            '<p class="p-subtitle" style="color:var(--h-ink);">' + esc(post.text) + '</p>' +
            mediaHtml +
            '<div class="connect-post-stats">' +
              '<span>' + esc(post.viewsLabel || 'Preview activity') + ' · ' + post.comments.length + ' comments · ' + (post.shares || 0) + ' shares</span>' +
            '</div>' +
            shareNotice +
            '<div class="p-row">' +
              '<div class="p-row-start">' +
                '<button type="button" class="p-btn" data-like-post="' + esc(post.id) + '">' + (post.liked ? '♥ Liked' : '♡ Like') + ' (' + post.likes + ')</button>' +
                '<button type="button" class="p-btn" data-share-post="' + esc(post.id) + '">↗ Share</button>' +
                '<button type="button" class="p-btn" data-save-post="' + esc(post.id) + '">' + (post.saved ? 'Saved' : 'Save') + '</button>' +
                '<button type="button" class="p-btn" data-connect-sub="messages">Message</button>' +
              '</div>' +
              '<button type="button" class="p-btn is-primary" data-jump-tab="' + esc(post.ctaTab) + '">' + esc(post.ctaLabel) + '</button>' +
            '</div>' +
            commentsHtml +
            '<form class="p-row" data-comment-form="' + esc(post.id) + '">' +
                '<input type="text" class="p-input" style="flex:1 1 160px;" placeholder="Add comment as ' + esc(state.selectedPersonaHandle) + '..." required>' +
              '<button type="submit" class="p-btn">Comment</button>' +
            '</form>' +
          '</article>'
        );
      }).join('');
    }

    return (
      renderTopBar('Connect', 'INTERACTIVE PREVIEW · CONNECT', 'ok') +
      '<div class="app-body">' +
        '<div class="p-chip-bar">' +
          '<button type="button" class="p-chip' + (state.connectSubView === 'feed' ? ' is-active' : '') + '" data-connect-sub="feed">Feed</button>' +
          '<button type="button" class="p-chip' + (state.connectSubView === 'vibe' ? ' is-active' : '') + '" data-connect-sub="vibe">Vibe</button>' +
          '<button type="button" class="p-chip' + (state.connectSubView === 'live' ? ' is-active' : '') + '" data-connect-sub="live">Live (Preview)</button>' +
          '<button type="button" class="p-chip' + (state.connectSubView === 'podcast' ? ' is-active' : '') + '" data-connect-sub="podcast">Podcast</button>' +
          '<button type="button" class="p-chip' + (state.connectSubView === 'spaces' ? ' is-active' : '') + '" data-connect-sub="spaces">Spaces</button>' +
          '<button type="button" class="p-chip' + (state.connectSubView === 'messages' ? ' is-active' : '') + '" data-connect-sub="messages">Messages (' + previewMessageCount() + ')</button>' +
          '<button type="button" class="p-chip' + (state.connectSubView === 'plus' ? ' is-active' : '') + '" data-connect-sub="plus">+ Create</button>' +
        '</div>' +
        profileDrawer +
        bodyHtml +
      '</div>' +
      renderDock()
    );
  }

  function renderVibeScreen() {
    var fallbackHtml = state.vibe.error ? (
      '<div class="vibe-fallback" role="status">' +
        '<strong>Video Stream Fallback:</strong> Local clip unavailable in this browser environment. Poster frame and linked Shop/Learn actions remain interactive.' +
      '</div>'
    ) : '';

    return (
      renderTopBar('Vibe', 'PLAYABLE VIDEO PREVIEW', 'ok') +
      '<div class="app-body">' +
        '<div class="p-card p-stack">' +
          '<div class="p-row">' +
            '<button type="button" class="p-row-start" style="background:none;border:0;padding:0;cursor:pointer;" data-jump-tab="connect">' +
              '<img class="p-avatar p-avatar-md" src="' + PROFILES.meera.avatar + '" alt="@meera_makes">' +
              '<div style="text-align:left;"><strong>' + esc(PROFILES.meera.handle) + ' · Crochet Loop Tutorial</strong><div class="p-meta">Short Video -> Product &amp; Skill Flow</div></div>' +
            '</button>' +
            '<span class="p1-badge">Captions ON</span>' +
          '</div>' +
          fallbackHtml +
          '<div class="vibe-player-wrap">' +
            '<video id="vibe-video-player" class="vibe-video" playsinline preload="metadata" poster="assets/vibe-crochet-poster.webp"' + (state.vibe.muted ? ' muted' : '') + '>' +
              '<source src="assets/vibe-crochet-demo.webm" type="video/webm">' +
              '<track kind="subtitles" src="assets/vibe-crochet-demo.vtt" srclang="en" label="English" default>' +
            '</video>' +
            '<div class="vibe-controls">' +
              '<button type="button" id="vibe-play-btn" class="p-btn is-primary" data-vibe-action="play">' + (state.vibe.playing ? 'Pause' : 'Play Video') + '</button>' +
              '<button type="button" id="vibe-mute-btn" class="p-btn" data-vibe-action="mute">' + (state.vibe.muted ? 'Unmute' : 'Mute') + '</button>' +
              '<input type="range" id="vibe-scrubber" class="vibe-scrubber" min="0" max="100" value="0" aria-label="Video timeline position">' +
              '<span id="vibe-time-readout" class="p-meta">0:00 / 0:06</span>' +
            '</div>' +
          '</div>' +
          '<div class="p-row">' +
            '<div class="p-row-start">' +
              '<button type="button" class="p-btn" data-vibe-action="like">' + (state.vibe.liked ? '♥ Liked (129)' : '♡ Like (128)') + '</button>' +
              '<button type="button" class="p-btn" data-vibe-action="save">' + (state.vibe.saved ? 'Bookmarked' : 'Bookmark') + '</button>' +
            '</div>' +
            '<div class="p-row-start">' +
              '<button type="button" class="p-btn" data-jump-tab="learn">Open Crochet Course</button>' +
              '<button type="button" class="p-btn is-primary" data-jump-tab="shop">Buy Featured Tote</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      renderDock()
    );
  }

  function renderShopScreen() {
    var selected = SHOP_CATALOG.filter(function (c) { return c.id === state.shop.selectedId; })[0] || SHOP_CATALOG[0];
    var seller = PROFILES[selected.sellerKey] || PROFILES.kavya;
    var activeImg = selected.images[state.shop.selectedImgIdx] || selected.images[0];
    var categories = ['All', 'Handmade Crafts', 'Home & Living', 'Farm Fresh', 'Digital Skills'];
    var filtered = SHOP_CATALOG.filter(function (item) {
      var catOk = state.shop.category === 'All' || item.category === state.shop.category;
      var q = state.shop.query.trim().toLowerCase();
      var qOk = !q || item.title.toLowerCase().indexOf(q) !== -1 || item.category.toLowerCase().indexOf(q) !== -1;
      return catOk && qOk;
    });

    var sparkPublishedBanner = state.shop.sparkPublishedListing ? (
      '<div class="p-card" style="border-color: var(--h-ok-border); background: var(--h-ok-bg);">' +
        '<span class="p1-badge is-ok">Spark Approved &amp; Published to Seller Studio (' + esc(state.shop.sparkPublishedListing.lang) + ')</span>' +
        '<h3 class="p-title" style="margin-top:6px;">' + esc(state.shop.sparkPublishedListing.title) + '</h3>' +
        '<p class="p-subtitle">' + esc(state.shop.sparkPublishedListing.desc) + '</p>' +
      '</div>'
    ) : '';

    var bodyHtml = '';
    if (state.shop.subView === 'seller') {
      bodyHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row">' +
            '<div class="p-row-start"><img class="p-avatar p-avatar-md" src="' + PROFILES.kavya.avatar + '" alt="@kavya_craft"><div><h3 class="p-title">Seller Studio · ' + esc(PROFILES.kavya.handle) + '</h3><p class="p-subtitle">Synced in real time with Buyer Checkout (' + esc(SHOP_STEPS[state.shop.orderStep]) + ')</p></div></div>' +
            '<span class="p1-badge is-ok">Interactive Preview</span>' +
          '</div>' +
          sparkPublishedBanner +
          '<blockquote class="p-quote">"I never imagined my handmade work could find its first customer through one connected experience."<cite>— @kavya_craft · Maker Story</cite></blockquote>' +
          '<div class="p-card-soft p-stack">' +
            '<strong>Sample Order from ' + esc(state.selectedPersonaHandle) + '</strong>' +
            '<p class="p-subtitle">Current Stage (' + (state.shop.orderStep + 1) + '/12): <strong>' + esc(SHOP_STEPS[state.shop.orderStep]) + '</strong></p>' +
            '<div class="p-row">' +
              '<button type="button" class="p-btn is-primary" data-shop-step="next"' + (state.shop.orderStep === LAST_SHOP_STEP ? ' disabled' : '') + '>Advance Fulfillment Step</button>' +
              '<button type="button" class="p-btn" data-shop-step="reset">Reset 12-Step Journey</button>' +
              '<button type="button" class="p-btn" data-jump-tab="spark">Draft with Spark AI</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    } else if (state.shop.subView === 'lifecycle') {
      var stepsHtml = SHOP_STEPS.map(function (st, idx) {
        var cls = idx < state.shop.orderStep ? 'spark-step is-done' : (idx === state.shop.orderStep ? 'spark-step is-current' : 'spark-step');
        return '<button type="button" class="' + cls + '" data-shop-set-step="' + idx + '">' + esc(st) + '</button>';
      }).join('');
      bodyHtml = (
        '<div class="p-card p-stack">' +
          '<h3 class="p-title">12-Step Buyer &amp; Seller Order Lifecycle</h3>' +
          '<p class="p-subtitle">Tap any stage to inspect synced buyer and seller progress across the full order journey.</p>' +
          '<div class="spark-pipeline">' + stepsHtml + '</div>' +
          '<div class="p-row">' +
            '<button type="button" class="p-btn is-primary" data-shop-step="next"' + (state.shop.orderStep === LAST_SHOP_STEP ? ' disabled' : '') + '>Next Stage -></button>' +
            '<button type="button" class="p-btn" data-shop-sub="seller">Open Seller Console</button>' +
          '</div>' +
        '</div>'
      );
    } else {
      bodyHtml = (
        sparkPublishedBanner +
        '<div class="p-card p-stack">' +
          '<div class="p-chip-bar">' +
            categories.map(function (c) {
              return '<button type="button" class="p-chip' + (state.shop.category === c ? ' is-active' : '') + '" data-shop-cat="' + esc(c) + '">' + esc(c) + '</button>';
            }).join('') +
          '</div>' +
          '<input type="search" class="p-input" placeholder="Search Shop categories, crochet, millet crates, starter kits..." value="' + esc(state.shop.query) + '" data-shop-search aria-label="Search Shop">' +
          '<div class="p-grid-2">' +
            filtered.map(function (it) {
              return (
                '<button type="button" class="p-card-soft" style="text-align:left;cursor:pointer;' + (it.id === selected.id ? 'border-color:var(--h-primary);background:var(--h-primary-soft);' : '') + '" data-shop-select="' + esc(it.id) + '">' +
                  '<strong>' + esc(it.title) + '</strong>' +
                  '<div class="p-meta">' + esc(it.category) + ' · ' + esc((PROFILES[it.sellerKey] || PROFILES.kavya).handle) + '</div>' +
                '</button>'
              );
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="p-card p-stack">' +
          '<img class="p-media-img" src="' + activeImg + '" alt="' + esc(selected.title) + '">' +
          '<div class="p-chip-bar">' +
            selected.images.map(function (im, i) {
              return '<button type="button" class="p-chip' + (i === state.shop.selectedImgIdx ? ' is-active' : '') + '" data-shop-img="' + i + '">Photo ' + (i + 1) + '</button>';
            }).join('') +
          '</div>' +
          '<div class="p-row">' +
            '<div><h3 class="p-title">' + esc(selected.title) + '</h3><p class="p-subtitle">Seller: ' + esc(seller.handle) + ' · ' + esc(selected.priceLabel) + '</p></div>' +
            '<span class="p1-badge is-ok">Order Step ' + (state.shop.orderStep + 1) + '/12</span>' +
          '</div>' +
          '<p class="p-subtitle">' + esc(selected.story) + '</p>' +
          '<div class="p-chip-bar">' +
            selected.variants.map(function (v) {
              return '<button type="button" class="p-chip' + (state.shop.selectedVariant === v ? ' is-active' : '') + '" data-shop-variant="' + esc(v) + '">' + esc(v) + '</button>';
            }).join('') +
          '</div>' +
          '<div class="p-row">' +
            '<button type="button" class="p-btn is-primary" data-shop-step="next"' + (state.shop.orderStep === LAST_SHOP_STEP ? ' disabled>Preview journey complete' : '>Advance to Step ' + (state.shop.orderStep + 2)) + '</button>' +
            '<button type="button" class="p-btn" data-jump-tab="vibe">Watch Maker Clip</button>' +
          '</div>' +
          '<blockquote class="p-quote">"I never imagined my handmade work could find its first customer through one connected experience."<cite>— @kavya_craft · Maker Story</cite></blockquote>' +
        '</div>' +
        '<div class="p-card p-stack">' +
          '<strong>Community Product Reviews (' + state.shop.reviews.length + ')</strong>' +
          state.shop.reviews.map(function (rv) {
            var ra = demoAuthor(rv.authorKey, PROFILES.nitin);
            return '<div class="comment-item"><img class="p-avatar" src="' + ra.avatar + '" alt="' + esc(ra.handle) + '"><div><strong>' + esc(ra.handle) + ' · ★' + rv.rating + '/5</strong><p class="p-subtitle">' + esc(rv.text) + '</p></div></div>';
          }).join('') +
          '<form class="p-row" data-shop-review-form>' +
            '<input type="text" class="p-input" style="flex:1 1 160px;" placeholder="Add review as ' + esc(state.selectedPersonaHandle) + '..." required>' +
            '<button type="submit" class="p-btn">Post Review</button>' +
          '</form>' +
        '</div>'
      );
    }

    return (
      renderTopBar('Shop', 'MARKETPLACE PREVIEW · DIRECT DISCOVERY', 'ok') +
      '<div class="app-body">' +
        '<div class="p-chip-bar">' +
          '<button type="button" class="p-chip' + (state.shop.subView === 'buyer' ? ' is-active' : '') + '" data-shop-sub="buyer">Buyer Marketplace</button>' +
          '<button type="button" class="p-chip' + (state.shop.subView === 'seller' ? ' is-active' : '') + '" data-shop-sub="seller">Seller Studio (@kavya_craft)</button>' +
          '<button type="button" class="p-chip' + (state.shop.subView === 'lifecycle' ? ' is-active' : '') + '" data-shop-sub="lifecycle">12-Step Lifecycle</button>' +
        '</div>' +
        bodyHtml +
      '</div>' +
      renderDock()
    );
  }

  function renderSparkScreen() {
    var sc = state.spark.scenario;
    var activePv = state.spark.providers.filter(function (p) { return p.id === state.spark.activeProviderId; })[0] || state.spark.providers[0];
    var aiQuickBar = (
      '<div class="spark-ai-connector-bar">' +
        '<div class="p-row" style="width:100%;margin-bottom:6px;">' +
          '<span class="p-meta">Proposed AI Integration Experience · Not an authenticated live connection</span>' +
          '<span class="p1-badge is-ok">Active preview · ' + esc(activePv.short) + '</span>' +
        '</div>' +
        '<div class="p-chip-bar" role="group" aria-label="Select a simulated AI integration preview in HOWDI Spark">' +
          state.spark.providers.map(function (pv) {
            var on = pv.id === activePv.id;
            return '<button type="button" class="p-chip spark-ai-chip' + (on ? ' is-active' : '') + '" data-spark-provider="' + esc(pv.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(pv.short) + '</button>';
          }).join('') +
        '</div>' +
      '</div>'
    );

    var pipelineHtml = SPARK_STAGE_NAMES.map(function (name, idx) {
      var cls = idx < state.spark.stageIndex ? 'spark-step is-done' : (idx === state.spark.stageIndex ? 'spark-step is-current' : 'spark-step');
      return '<span class="' + cls + '">' + (idx + 1) + '. ' + esc(name) + '</span>';
    }).join('');

    var subHtml = '';
    if (state.spark.subView === 'ai-gateway') {
      subHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row"><h3 class="p-title">Spark AI Gateway · Proposed Integration Preview</h3><span class="p1-badge is-ok">Simulated Only · No Account Sign-In</span></div>' +
          '<p class="p-subtitle">Gemini, ChatGPT, Claude and custom AI choices demonstrate the proposed integration experience—not an authenticated live connection. API keys and external accounts are never requested or connected here.</p>' +
          state.spark.providers.map(function (pv) {
            var isConn = pv.id === activePv.id;
            var btnLabel = isConn
              ? (pv.isExternal ? 'Selected for demo ✓' : 'Active preview ✓')
              : 'Preview in demo →';
            return (
              '<div class="p-card-soft p-row spark-provider-row' + (isConn ? ' is-connected' : '') + '">' +
                '<div style="min-width:0;flex:1 1 220px;">' +
                  '<div class="p-row-start" style="flex-wrap:wrap;gap:6px;"><strong>' + esc(pv.name) + '</strong><span class="p1-badge ' + (isConn ? 'is-ok' : '') + '">' + esc(isConn ? 'Active preview' : pv.roleTag) + '</span></div>' +
                  '<p class="p-subtitle" style="margin-top:4px;">' + esc(pv.note) + '</p>' +
                '</div>' +
                '<button type="button" class="p-btn ' + (isConn ? 'is-primary' : '') + '" data-spark-provider="' + esc(pv.id) + '" aria-pressed="' + (isConn ? 'true' : 'false') + '">' + btnLabel + '</button>' +
              '</div>'
            );
          }).join('') +
          '<div class="p-card-soft p-stack">' +
            '<div class="p-row" style="width:100%;"><strong>Simulated Pillar Permissions (' + esc(activePv.short) + ')</strong><span class="p1-badge is-warn">Simulated Until Authorization Launches</span></div>' +
            '<p class="p-meta">Permission toggles below simulate how Spark will scope AI access once real authorization is implemented.</p>' +
            '<label class="p-row-start"><input type="checkbox" ' + (state.spark.permissions.drafts ? 'checked' : '') + ' data-spark-perm="drafts"> Simulated: Allow ' + esc(activePv.short) + ' to prepare Shop &amp; Kisan drafts (manual confirm required)</label>' +
            '<label class="p-row-start"><input type="checkbox" ' + (state.spark.permissions.learn ? 'checked' : '') + ' data-spark-perm="learn"> Simulated: Personalize Learn study plans locally in this preview</label>' +
            '<label class="p-row-start"><input type="checkbox" ' + (state.spark.permissions.work ? 'checked' : '') + ' data-spark-perm="work"> Simulated: Structure Work scope &amp; quote breakdowns in preview</label>' +
            '<label class="p-row-start"><input type="checkbox" ' + (state.spark.permissions.connect ? 'checked' : '') + ' data-spark-perm="connect"> Simulated: Summarize Connect discussions into Home digest</label>' +
            '<label class="p-row-start"><input type="checkbox" checked disabled> Enforced: No API keys requested, no live external connections or HPay charges</label>' +
          '</div>' +
        '</div>'
      );
    } else {
      var scenContent = '';
      if (sc === 'seller') {
        var copy = SPARK_COPY[state.spark.lang] || SPARK_COPY.EN;
        scenContent = (
          '<div class="p-card p-stack">' +
            '<div class="p-row">' +
              '<strong>Seller Draft Assistant (' + esc(PROFILES.kavya.handle) + ')</strong>' +
              '<div class="p-chip-bar">' +
                '<button type="button" class="p-chip' + (state.spark.lang === 'EN' ? ' is-active' : '') + '" data-spark-lang="EN">English (EN)</button>' +
                '<button type="button" class="p-chip' + (state.spark.lang === 'TE' ? ' is-active' : '') + '" data-spark-lang="TE">తెలుగు (TE)</button>' +
                '<button type="button" class="p-chip' + (state.spark.lang === 'HI' ? ' is-active' : '') + '" data-spark-lang="HI">हिन्दी (HI)</button>' +
              '</div>' +
            '</div>' +
            '<div class="p-card-soft p-stack">' +
              '<div class="p-row" style="width:100%;"><span class="p1-badge">' + esc(state.spark.lang) + ' Draft Preview — Pending Seller Confirmation</span><span class="p1-badge is-ok">Active preview: ' + esc(activePv.short) + '</span></div>' +
              '<strong>' + esc(copy.title) + '</strong>' +
              '<p class="p-subtitle">' + esc(copy.desc) + '</p>' +
              '<p class="p-meta">' + esc(copy.hint) + ' · ' + esc(activePv.responseTip) + '</p>' +
            '</div>' +
            '<div class="p-row">' +
              (state.spark.sellerApproved ? (
                '<span class="p1-badge is-ok">Approved &amp; Sent to Shop Seller Studio</span>' +
                '<div class="p-row-start"><button type="button" class="p-btn is-primary" data-jump-tab="shop">View Published Draft in Shop</button><button type="button" class="p-btn" data-spark-unapprove>Revoke Draft</button></div>'
              ) : (
                '<button type="button" class="p-btn is-primary" data-spark-approve>Approve &amp; Publish Demo Listing to Shop</button>' +
                '<span class="p-meta">Gate active: Spark never writes to Shop until clicked.</span>'
              )) +
            '</div>' +
          '</div>'
        );
      } else if (sc === 'farmer') {
        scenContent = (
          '<div class="p-card p-stack">' +
            '<div class="p-row" style="width:100%;"><strong>Kisan Field Planner (' + esc(PROFILES.suresh.handle) + ')</strong><span class="p1-badge is-ok">Active preview: ' + esc(activePv.short) + '</span></div>' +
            '<p class="p-subtitle">Example Draft Observation (' + esc(activePv.short) + ' preview): Check morning topsoil moisture 4 cm deep before turning drip valve on Onion Block B.</p>' +
            '<div class="p-card-soft" style="border-color: var(--h-warn-border); background: var(--h-warn-bg);">' +
              '<span class="p1-badge is-warn">OFFICIAL ADVISORY BOUNDARY</span>' +
              '<p class="p-subtitle" style="margin-top:6px;">Spark suggestions are non-binding planning drafts. Always verify dosage, sprays, or seed advisories with your local Krishi Vigyan Kendra (KVK) or State Agriculture Officer.</p>' +
            '</div>' +
            '<div class="p-row">' +
              '<button type="button" class="p-btn is-primary" data-spark-farmer-check>' + (state.spark.farmerChecklistDone ? 'Field Checklist Verified ✓' : 'Confirm Local KVK Check') + '</button>' +
              '<button type="button" class="p-btn" data-open-kisan-learn>Open Kisan Doorway in Learn</button>' +
            '</div>' +
          '</div>'
        );
      } else if (sc === 'student') {
        scenContent = (
          '<div class="p-card p-stack">' +
            '<div class="p-row" style="width:100%;"><strong>Student Learning Schedule (' + esc(state.selectedPersonaHandle) + ')</strong><span class="p1-badge is-ok">Active preview: ' + esc(activePv.short) + '</span></div>' +
            '<p class="p-subtitle">Example Plan (' + esc(activePv.short) + ' preview): 15 mins crochet loop mechanics -> 1 quiz check -> draft your first eco-craft card in School OS / Learn.</p>' +
            '<button type="button" class="p-btn is-primary" data-jump-tab="learn">Launch Learn Study Track</button>' +
          '</div>'
        );
      } else if (sc === 'worker') {
        scenContent = (
          '<div class="p-card p-stack">' +
            '<div class="p-row" style="width:100%;"><strong>Worker Quote Verification (' + esc(PROFILES.rafi.handle) + ')</strong><span class="p1-badge is-ok">Active preview: ' + esc(activePv.short) + '</span></div>' +
            '<p class="p-subtitle">Example breakdown (' + esc(activePv.short) + ' preview): fan installation labor + earthing check separated into transparent line items for customer sign-off before arrival.</p>' +
            '<button type="button" class="p-btn is-primary" data-jump-tab="work">Inspect Quote in Work</button>' +
          '</div>'
        );
      } else {
        scenContent = (
          '<div class="p-card p-stack">' +
            '<div class="p-row" style="width:100%;"><strong>Everyday Neighbor Plan (' + esc(state.selectedPersonaHandle) + ')</strong><span class="p1-badge is-ok">Active preview: ' + esc(activePv.short) + '</span></div>' +
            '<p class="p-subtitle">Example summary (' + esc(activePv.short) + ' preview): 1 handmade gift from @kavya_craft, 1 short afternoon Move ride with @rafi_shaikh, and clear transparent steps.</p>' +
            '<button type="button" class="p-btn is-primary" data-jump-tab="home">Sync to Home Continuation</button>' +
          '</div>'
        );
      }

      subHtml = (
        '<div class="p-chip-bar">' +
          '<button type="button" class="p-chip' + (sc === 'seller' ? ' is-active' : '') + '" data-spark-scen="seller">Seller (EN/TE/HI)</button>' +
          '<button type="button" class="p-chip' + (sc === 'farmer' ? ' is-active' : '') + '" data-spark-scen="farmer">Farmer (Kisan)</button>' +
          '<button type="button" class="p-chip' + (sc === 'student' ? ' is-active' : '') + '" data-spark-scen="student">Student</button>' +
          '<button type="button" class="p-chip' + (sc === 'worker' ? ' is-active' : '') + '" data-spark-scen="worker">Worker Quote</button>' +
          '<button type="button" class="p-chip' + (sc === 'normal' ? ' is-active' : '') + '" data-spark-scen="normal">Normal Day</button>' +
        '</div>' +
        '<div class="p-card-soft p-stack">' +
          '<span class="p-meta">8-Stage Human-Gated Spark Flow</span>' +
          '<div class="spark-pipeline">' + pipelineHtml + '</div>' +
        '</div>' +
        scenContent
      );
    }

    return (
      renderTopBar('Spark', 'SPARK ASSISTANT · PROPOSED AI PREVIEW', 'ok') +
      '<div class="app-body">' +
        '<div class="p-card p-stack">' +
          '<h3 class="p-title">One Spark. Connect any AI. More possibilities.</h3>' +
          aiQuickBar +
          '<div class="p-chip-bar">' +
            '<button type="button" class="p-chip' + (state.spark.subView === 'tasks' ? ' is-active' : '') + '" data-spark-sub="tasks">Task Workflows</button>' +
            '<button type="button" class="p-chip' + (state.spark.subView === 'ai-gateway' ? ' is-active' : '') + '" data-spark-sub="ai-gateway">Proposed AI Gateway (Demo)</button>' +
          '</div>' +
        '</div>' +
        subHtml +
      '</div>' +
      renderDock()
    );
  }

  function renderMoveScreen() {
    var statusText = state.move.cancelled ? 'Cancelled' : state.move.unavailable ? 'No Partner Available Right Now' : MOVE_STATES[state.move.stepIdx];
    var subHtml = '';
    if (state.move.subView === 'driver') {
      subHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row"><div class="p-row-start"><img class="p-avatar p-avatar-md" src="' + PROFILES.rafi.avatar + '" alt="@rafi_shaikh"><div><strong>Driver View · ' + esc(PROFILES.rafi.handle) + '</strong><div class="p-meta">Paired with Rider ' + esc(state.selectedPersonaHandle) + '</div></div></div><span class="p1-badge">' + esc(statusText) + '</span></div>' +
          '<p class="p-subtitle">Pickup: Indiranagar Metro Gate -> Drop: Ulsoor Craft Studio (2.6 km route preview).</p>' +
          '<div class="p-row">' +
            '<button type="button" class="p-btn is-primary" data-move-action="advance"' + (state.move.cancelled || state.move.unavailable || state.move.stepIdx >= MOVE_STATES.length - 1 ? ' disabled' : '') + '>Advance Driver Stage -></button>' +
            '<button type="button" class="p-btn" data-move-action="reset">Reset Trip</button>' +
          '</div>' +
        '</div>'
      );
    } else if (state.move.subView === 'safety') {
      subHtml = (
        '<div class="p-card p-stack">' +
          '<strong>Move Route Summary &amp; Safety Preview</strong>' +
          '<div class="p-card-soft p-stack">' +
            '<span><strong>Route Reference:</strong> Indiranagar -> Ulsoor (Interactive Route Preview)</span>' +
            '<span><strong>Estimated Distance:</strong> 2.6 km · <strong>Payment Status:</strong> Coming Soon (No charge in preview)</span>' +
          '</div>' +
          '<div class="p-row">' +
            '<button type="button" class="p-btn is-primary" data-move-action="safety">' + (state.move.safetyShared ? 'Route Shared to Trusted Circle ✓' : 'Share Route to Family Circle') + '</button>' +
            '<span class="p-meta">Trusted family sharing and verified partner onboarding protect every ride.</span>' +
          '</div>' +
        '</div>'
      );
    } else {
      subHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row"><div class="p-row-start"><img class="p-avatar p-avatar-md" src="' + PROFILES.asha.avatar + '" alt=""><img class="p-avatar p-avatar-md" src="' + PROFILES.rafi.avatar + '" alt="@rafi_shaikh"><div><strong>Rider ' + esc(state.selectedPersonaHandle) + ' + Driver ' + esc(PROFILES.rafi.handle) + '</strong><div class="p-meta">Current State: ' + esc(statusText) + '</div></div></div><span class="p1-badge is-ok">PREVIEW ROUTE</span></div>' +
          '<div class="spark-pipeline">' +
            MOVE_STATES.map(function (st, idx) {
              var cls = !state.move.cancelled && !state.move.unavailable && idx === state.move.stepIdx ? 'spark-step is-current' : (!state.move.cancelled && idx < state.move.stepIdx ? 'spark-step is-done' : 'spark-step');
              return '<span class="' + cls + '">' + esc(st) + '</span>';
            }).join('') +
          '</div>' +
          '<div class="p-row">' +
            '<button type="button" class="p-btn is-primary" data-move-action="advance"' + (state.move.cancelled || state.move.unavailable || state.move.stepIdx >= MOVE_STATES.length - 1 ? ' disabled' : '') + '>Advance Trip Stage</button>' +
            '<button type="button" class="p-btn" data-move-action="cancel">Simulate Cancel</button>' +
            '<button type="button" class="p-btn" data-move-action="unavailable">Simulate Unavailable</button>' +
            '<button type="button" class="p-btn" data-move-action="reset">Reset</button>' +
          '</div>' +
          '<blockquote class="p-quote">"Having pickup requests, Shop parcel drops, and electrical Work gigs in one honest app saves two hours every morning."<cite>— @rafi_shaikh · Community Driver &amp; Technician</cite></blockquote>' +
        '</div>'
      );
    }

    return (
      renderTopBar('Move', 'MOBILITY PREVIEW · CONNECTED PARTNER', 'ok') +
      '<div class="app-body">' +
        '<div class="p-chip-bar">' +
          '<button type="button" class="p-chip' + (state.move.subView === 'rider' ? ' is-active' : '') + '" data-move-sub="rider">Rider View (' + esc(state.selectedPersonaHandle) + ')</button>' +
          '<button type="button" class="p-chip' + (state.move.subView === 'driver' ? ' is-active' : '') + '" data-move-sub="driver">Driver View (@rafi_shaikh)</button>' +
          '<button type="button" class="p-chip' + (state.move.subView === 'safety' ? ' is-active' : '') + '" data-move-sub="safety">Receipt &amp; Safety</button>' +
        '</div>' +
        subHtml +
      '</div>' +
      renderDock()
    );
  }

  function renderWorkScreen() {
    var statusText = state.work.cancelled ? 'Job Cancelled' : state.work.unavailable ? 'Worker Unavailable' : WORK_STATES[state.work.stepIdx];
    return (
      renderTopBar('Work', 'INDEPENDENT SERVICES · PREVIEW', 'ok') +
      '<div class="app-body">' +
        '<div class="p-chip-bar">' +
          '<button type="button" class="p-chip' + (state.work.subView === 'requester' ? ' is-active' : '') + '" data-work-sub="requester">Customer View (' + esc(state.selectedPersonaHandle) + ')</button>' +
          '<button type="button" class="p-chip' + (state.work.subView === 'worker' ? ' is-active' : '') + '" data-work-sub="worker">Technician View (@rafi_shaikh)</button>' +
        '</div>' +
        '<div class="p-card p-stack">' +
          '<div class="p-row">' +
            '<div class="p-row-start"><img class="p-avatar p-avatar-md" src="' + PROFILES.rafi.avatar + '" alt="@rafi_shaikh"><div><h3 class="p-title">' + (state.work.subView === 'worker' ? 'Worker Console · @rafi_shaikh' : 'Ceiling Fan Installation &amp; Wiring Check') + '</h3><p class="p-subtitle">Work stays independent and focused on skilled jobs · Status: <strong>' + esc(statusText) + '</strong></p></div></div>' +
            '<span class="p1-badge is-ok">Preview Quote</span>' +
          '</div>' +
          '<div class="spark-pipeline">' +
            WORK_STATES.map(function (st, idx) {
              var cls = !state.work.cancelled && !state.work.unavailable && idx === state.work.stepIdx ? 'spark-step is-current' : (!state.work.cancelled && idx < state.work.stepIdx ? 'spark-step is-done' : 'spark-step');
              return '<span class="' + cls + '">' + esc(st) + '</span>';
            }).join('') +
          '</div>' +
          '<div class="p-row">' +
            '<button type="button" class="p-btn is-primary" data-work-action="advance"' + (state.work.cancelled || state.work.unavailable || state.work.stepIdx >= WORK_STATES.length - 1 ? ' disabled' : '') + '>Advance Work State</button>' +
            '<button type="button" class="p-btn" data-work-action="cancel">Cancel Request</button>' +
            '<button type="button" class="p-btn" data-work-action="unavailable">Test Unavailable</button>' +
            '<button type="button" class="p-btn" data-work-action="reset">Reset</button>' +
          '</div>' +
          '<blockquote class="p-quote">"Upfront scope and transparent pricing give technicians confidence to accept nearby jobs fairly."<cite>— @rafi_shaikh · Skilled Service Partner</cite></blockquote>' +
        '</div>' +
      '</div>' +
      renderDock()
    );
  }

  function renderLearnScreen() {
    var doneCount = [1, 2, 3].filter(function (i) { return state.learn.lessonDone[i]; }).length + (state.learn.quizPassed ? 1 : 0);
    var pct = Math.round((doneCount / 4) * 100);
    var courseComplete = doneCount === 4;
    var subHtml = '';
    if (state.learn.subView === 'kisan') {
      subHtml = (
        '<div class="p-card p-stack">' +
          '<span class="p1-badge is-ok">KISAN DOORWAY (UNDER SPARK &amp; LEARN/WORK)</span>' +
          '<h3 class="p-title">Soil Moisture, Drip Schedules &amp; FPO Catalog Prep</h3>' +
          '<p class="p-subtitle">Explore short seasonal modules built for @suresh_kisan. Direct farm-gate discovery flows into Shop while chemical guidance stays verified with local KVK advisories.</p>' +
          '<div class="p-row"><button type="button" class="p-btn is-primary" data-open-kisan>Open Kisan Planner in Spark</button><button type="button" class="p-btn" data-jump-tab="shop">View Farm Listing in Shop</button></div>' +
        '</div>'
      );
    } else if (state.learn.subView === 'schoolos') {
      subHtml = (
        '<div class="p-card p-stack">' +
          '<span class="p1-badge">SCHOOL OS DOORWAY</span>' +
          '<h3 class="p-title">Structured Organization Learning · Sample Classroom</h3>' +
          '<p class="p-subtitle">Accessed via Learn and approved School organization routes — keeps verified timetables, homework check-ins, and parent notes inside safe circle permissions.</p>' +
          '<div class="p-card-soft p-stack"><strong>Today\'s Sample Modules</strong><span>• Class 8 Mathematics: Linear Equations Practice (18/25 completed)</span><span>• Vernacular Science Lab: Soil Filtration Worksheet</span></div>' +
        '</div>'
      );
    } else {
      subHtml = (
        '<div class="p-card p-stack">' +
          '<div class="p-row"><div class="p-row-start"><img class="p-avatar p-avatar-md" src="' + PROFILES.meera.avatar + '" alt="@meera_makes"><div><h3 class="p-title">Crochet Micro-Business in 15 Minutes</h3><p class="p-subtitle">Instructor: ' + esc(PROFILES.meera.handle) + ' · Progress: ' + pct + '%</p></div></div><button type="button" class="p-btn" data-jump-tab="vibe">Watch Companion Vibe</button></div>' +
          '<div class="p-stack">' +
            '<label class="p-card-soft p-row-start"><input type="checkbox"' + (state.learn.lessonDone[1] ? ' checked' : '') + ' data-learn-lesson="1"> Lesson 1: Even Stitch Tension &amp; Natural Cotton Cord Prep (5 min)</label>' +
            '<label class="p-card-soft p-row-start"><input type="checkbox"' + (state.learn.lessonDone[2] ? ' checked' : '') + ' data-learn-lesson="2"> Lesson 2: Handle Reinforcement for 5 kg Grocery Loads (5 min)</label>' +
            '<label class="p-card-soft p-row-start"><input type="checkbox"' + (state.learn.lessonDone[3] ? ' checked' : '') + ' data-learn-lesson="3"> Lesson 3: Fair Zero-Hidden-Fee Packaging &amp; Photo Card (5 min)</label>' +
          '</div>' +
          '<div class="p-card-soft p-stack">' +
            '<strong>Quick Knowledge Check</strong>' +
            '<div class="p-chip-bar">' +
              '<button type="button" class="p-chip' + (state.learn.quizChoice === 'cotton' ? ' is-active' : '') + '" data-learn-quiz="cotton">Double-reinforced unbleached cotton cord</button>' +
              '<button type="button" class="p-chip' + (state.learn.quizChoice === 'plastic' ? ' is-active' : '') + '" data-learn-quiz="plastic">Thin single-ply nylon</button>' +
            '</div>' +
            (courseComplete
              ? '<div class="p-row"><span class="p1-badge is-ok">Course Completed · Preview</span><button type="button" class="p-btn is-primary" data-jump-tab="spark">Draft First Tote in Spark -> Shop</button></div>'
              : state.learn.quizPassed
                ? '<span class="p1-badge is-ok">Knowledge check passed · Finish all three lessons</span>'
                : state.learn.quizChoice
                  ? '<span class="p1-badge is-warn">Try the knowledge check again</span>'
                  : '') +
          '</div>' +
        '</div>'
      );
    }

    return (
      renderTopBar('Learn', 'LEARN & EARN · ' + pct + '% COMPLETE', 'ok') +
      '<div class="app-body">' +
        '<div class="p-chip-bar">' +
          '<button type="button" class="p-chip' + (state.learn.subView === 'crochet' ? ' is-active' : '') + '" data-learn-sub="crochet">Crochet -> Shop Course</button>' +
          '<button type="button" class="p-chip' + (state.learn.subView === 'kisan' ? ' is-active' : '') + '" data-learn-sub="kisan">Kisan Learning Doorway</button>' +
          '<button type="button" class="p-chip' + (state.learn.subView === 'schoolos' ? ' is-active' : '') + '" data-learn-sub="schoolos">School OS Showcase</button>' +
        '</div>' +
        subHtml +
      '</div>' +
      renderDock()
    );
  }

  function renderMyHowdiScreen() {
    var caps = Object.keys(state.myhowdi.capabilities).map(function (role) {
      var locked = role === 'CUSTOMER';
      var active = !!state.myhowdi.capabilities[role];
      return (
        '<button type="button" class="p-chip' + (active ? ' is-active' : '') + '" data-cap-toggle="' + esc(role) + '"' + (locked ? ' disabled title="CUSTOMER is the permanent base role"' : '') + '>' +
          esc(role) + (locked ? ' (Always Active)' : active ? ' ✓' : '') +
        '</button>'
      );
    }).join('');

    return (
      renderTopBar('My HOWDI', 'YOUR WORLD · ONE HOWDI', 'ok') +
      '<div class="app-body">' +
        '<div class="p-card p-stack">' +
          '<div class="p-row">' +
            '<div class="p-row-start"><img class="p-avatar p-avatar-lg" src="' + PROFILES.asha.avatar + '" alt=""><div><h3 class="p-title">Your world. Your way. One HOWDI.</h3><p class="p-subtitle">' + esc(PROFILES.asha.name) + ' · ' + esc(state.selectedPersonaHandle) + ' · Your Profile · Your Communities · Your Spaces · Your Shortcuts</p></div></div>' +
            '<button type="button" class="p-btn is-primary" data-action="dock-toggle">Customize Shortcuts (⋯)</button>' +
          '</div>' +
          '<strong>My Roles &amp; Capabilities</strong>' +
          '<div class="p-chip-bar">' + caps + '</div>' +
        '</div>' +
        '<div class="p-card p-stack">' +
          '<div class="p-row"><strong>Trusted Spaces &amp; Privacy Control</strong><span class="p1-badge">' + esc(state.privacyMode) + '</span></div>' +
          '<div class="p-chip-bar">' +
            ['Public Circle', 'Trusted Circle', 'Private Only'].map(function (pm) {
              return '<button type="button" class="p-chip' + (state.privacyMode === pm ? ' is-active' : '') + '" data-privacy-mode="' + esc(pm) + '">' + esc(pm) + '</button>';
            }).join('') +
          '</div>' +
          '<form class="p-row" data-add-space-form>' +
            '<input type="text" class="p-input" style="flex:1 1 160px;" placeholder="Add a Trusted Space name..." required>' +
            '<button type="submit" class="p-btn">Create Space</button>' +
          '</form>' +
        '</div>' +
        '<div class="p-card-soft p-stack">' +
          '<span class="p1-badge is-warn">HPay · Coming Soon</span>' +
          '<h3 class="p-title">Meet HPay. One connected payment experience.</h3>' +
          '<p class="p-subtitle">Imagine a simpler way to manage payments across shopping, services, learning and everyday opportunities—all within your HOWDI world.</p>' +
        '</div>' +
      '</div>' +
      renderDock()
    );
  }

  var interactionStyles;
  var interactionStylesSettled = false;
  var interactionStylesFailed = false;

  function loadInteractionStyles() {
    if (interactionStylesSettled) return Promise.resolve(true);
    if (interactionStyles) return interactionStyles;
    interactionStyles = new Promise(function (resolve) {
      var link = document.createElement('link');
      var finished = false;
      link.rel = 'stylesheet';
      link.href = 'phase1-interactions.css';
      function finish(ok) {
        if (finished) return;
        finished = true;
        interactionStylesSettled = ok;
        interactionStylesFailed = !ok;
        if (!ok) {
          link.remove();
          interactionStyles = null;
          console.warn('HOWDI preview interaction styles could not be loaded.');
        }
        resolve(ok);
      }
      link.addEventListener('load', function () { finish(true); }, { once: true });
      link.addEventListener('error', function () { finish(false); }, { once: true });
      var base = document.getElementById('phase1-styles');
      document.head.insertBefore(link, base);
    });
    return interactionStyles;
  }

  function retryInteractionStyles() {
    interactionStyles = null;
    interactionStylesSettled = false;
    interactionStylesFailed = false;
    return loadInteractionStyles();
  }

  function showDemoResourceState(panel, message, retry) {
    var screen = panel && panel.querySelector('.demo-screen');
    if (!screen) return;
    var stateEl = document.createElement('div');
    stateEl.className = 'demo-resource-state';
    var status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    status.textContent = message;
    stateEl.appendChild(status);
    if (retry) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'demo-resource-retry';
      button.textContent = 'Retry loading preview';
      button.addEventListener('click', function () {
        button.disabled = true;
        status.textContent = 'Retrying the interactive preview…';
        retryInteractionStyles().then(function (loaded) {
          if (loaded && stateEl.isConnected) renderPanel(stateEl.closest('.demo-panel').id.replace('demo-panel-', ''));
          else if (stateEl.isConnected) showDemoResourceState(panel, 'The interactive preview is still unavailable. Check your connection and try again.', true);
        });
      });
      stateEl.appendChild(button);
    }
    screen.replaceChildren(stateEl);
  }

  function renderPanel(tabId) {
    var panel = document.getElementById('demo-panel-' + tabId);
    if (!panel) return;
    var screen = panel.querySelector('.demo-screen');
    if (!screen) return;
    if (!interactionStylesSettled) {
      showDemoResourceState(panel, interactionStylesFailed ? 'The interactive preview could not load its styles.' : 'Loading the interactive preview…', interactionStylesFailed);
      if (interactionStylesFailed) return Promise.resolve(false);
      return loadInteractionStyles().then(function (loaded) {
        if (tabId !== state.activeTab) return loaded;
        if (!loaded) {
          showDemoResourceState(panel, 'The interactive preview could not load. Check your connection and try again.', true);
          return false;
        }
        return renderPanel(tabId);
      });
    }

    var html = '';
    if (tabId === 'home') html = renderHomeScreen();
    else if (tabId === 'connect') html = renderConnectScreen();
    else if (tabId === 'vibe') html = renderVibeScreen();
    else if (tabId === 'shop') html = renderShopScreen();
    else if (tabId === 'spark') html = renderSparkScreen();
    else if (tabId === 'move') html = renderMoveScreen();
    else if (tabId === 'work') html = renderWorkScreen();
    else if (tabId === 'learn') html = renderLearnScreen();
    else html = renderMyHowdiScreen();

    screen.innerHTML = html;

    if (tabId === 'vibe') {
      bindVideoElement();
    }
    return Promise.resolve(true);
  }

  function bindVideoElement() {
    var video = document.getElementById('vibe-video-player');
    var playBtn = document.getElementById('vibe-play-btn');
    var muteBtn = document.getElementById('vibe-mute-btn');
    var scrubber = document.getElementById('vibe-scrubber');
    var readout = document.getElementById('vibe-time-readout');
    if (!video) return;

    function safeDur() {
      return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : (state.vibe.duration || 6);
    }

    function fmtTime(sec) {
      if (!Number.isFinite(sec) || sec < 0) return '0:06';
      var s = Math.floor(sec);
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }

    function syncReadout() {
      var dur = safeDur();
      var cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      if (scrubber && dur > 0) scrubber.value = String(Math.min(100, Math.round((cur / dur) * 100)));
      if (readout) readout.textContent = fmtTime(cur) + ' / ' + fmtTime(dur);
    }

    video.muted = !!state.vibe.muted;
    video.addEventListener('loadedmetadata', function () {
      state.vibe.duration = safeDur();
      syncReadout();
    });
    video.addEventListener('durationchange', function () {
      state.vibe.duration = safeDur();
      syncReadout();
    });
    video.addEventListener('timeupdate', function () {
      state.vibe.currentTime = video.currentTime;
      syncReadout();
    });
    video.addEventListener('play', function () {
      state.vibe.playing = true;
      if (playBtn) playBtn.textContent = 'Pause';
    });
    video.addEventListener('pause', function () {
      state.vibe.playing = false;
      if (playBtn) playBtn.textContent = 'Play Video';
    });
    video.addEventListener('error', function () {
      state.vibe.error = true;
      renderPanel('vibe');
    });
    if (muteBtn) muteBtn.textContent = video.muted ? 'Unmute' : 'Mute';
    if (scrubber) {
      scrubber.addEventListener('input', function () {
        video.currentTime = (Number(scrubber.value) / 100) * safeDur();
        syncReadout();
      });
    }
    syncReadout();
  }

  function handleGlobalClick(e) {
    var target = e.target.closest('button, [data-open-profile]');
    if (!target) return;

    var tabJump = target.getAttribute('data-jump-tab');
    if (tabJump) {
      e.preventDefault();
      switchTab(tabJump);
      return;
    }

    if (target.matches('[data-action="go-home"]')) {
      e.preventDefault();
      switchTab('home');
      return;
    }
    if (target.matches('[data-action="go-myhowdi"]')) {
      e.preventDefault();
      switchTab('myhowdi');
      return;
    }
    if (target.matches('[data-action="toggle-notifs"]')) {
      state.notificationsOpen = !state.notificationsOpen;
      renderPanel(state.activeTab);
      return;
    }
    if (target.matches('[data-action="clear-notifs"]')) {
      state.notifications = [];
      state.notificationsOpen = true;
      renderPanel(state.activeTab);
      return;
    }
    if (target.matches('[data-clear-home-search]')) {
      state.homeQuery = '';
      renderPanel('home');
      return;
    }
    if (target.matches('[data-home-journey]')) {
      state.selectedHomeJourney = target.getAttribute('data-home-journey') || 'shop';
      state.homePreviewActionNote = '';
      renderPanel('home');
      return;
    }
    if (target.matches('[data-home-sim]')) {
      var simId = target.getAttribute('data-home-sim') || 'shop';
      var simMessages = {
        shop: 'Sample Shop draft prepared for ' + state.selectedPersonaHandle + ' on this page. Live checkout is disabled.',
        spark: 'Spark draft paused for manual user approval — nothing published automatically.',
        learn: 'Lesson 1 checkpoint previewed — progress stays local to this browser session.',
        move: 'Sample pickup route previewed between neighborhood circle points (coming soon).',
        vibe: 'Vibe HTML5 tutorial reel selected — tap Open Vibe Demo to watch & toggle captions.',
        connect: 'Sample community digest previewed for ' + state.selectedPersonaHandle + '.'
      };
      state.homePreviewActionNote = simMessages[simId] || 'Simulated action preview updated.';
      renderPanel('home');
      return;
    }
    if (target.matches('[data-set-space]')) {
      state.activeSpace = target.getAttribute('data-set-space');
      renderPanel(state.activeTab);
      return;
    }
    if (target.matches('[data-action="dock-toggle"]')) {
      state.dockEditorOpen = !state.dockEditorOpen;
      renderPanel(state.activeTab);
      return;
    }
    if (target.matches('[data-action="dock-reset"]')) {
      state.dockSlots = defaultDockSlots();
      renderPanel(state.activeTab);
      return;
    }
    if (target.matches('[data-dock-move]')) {
      var parts = target.getAttribute('data-dock-move').split(':');
      var idx = Number(parts[0]);
      var dir = Number(parts[1]);
      var dest = idx + dir;
      if (dest === 2) dest += dir; // Keep index 2 strictly reserved for Spark!
      if (idx !== 2 && dest >= 0 && dest < 6 && dest !== 2) {
        var tmp = state.dockSlots[idx];
        state.dockSlots[idx] = state.dockSlots[dest];
        state.dockSlots[dest] = tmp;
        renderPanel(state.activeTab);
      }
      return;
    }
    if (target.matches('[data-dock-slot]')) {
      var dKey = target.getAttribute('data-dest-key');
      var cfg = DESTINATIONS[dKey] || DESTINATIONS.connect;
      switchTab(cfg.tab, cfg.subView ? { subView: cfg.subView } : null);
      return;
    }

    // Connect
    if (target.matches('[data-connect-sub]')) {
      state.connectSubView = target.getAttribute('data-connect-sub');
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-open-profile]')) {
      state.openProfileKey = target.getAttribute('data-open-profile');
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-close-profile]')) {
      state.openProfileKey = null;
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-follow-key]')) {
      var fk = target.getAttribute('data-follow-key');
      state.following[fk] = !state.following[fk];
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-like-post]')) {
      var pid = target.getAttribute('data-like-post');
      state.posts.forEach(function (p) {
        if (p.id === pid) {
          p.liked = !p.liked;
          p.likes += p.liked ? 1 : -1;
        }
      });
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-save-post]')) {
      var spid = target.getAttribute('data-save-post');
      state.posts.forEach(function (p) {
        if (p.id === spid) p.saved = !p.saved;
      });
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-share-post]')) {
      var shid = target.getAttribute('data-share-post');
      state.posts.forEach(function (p) {
        if (p.id === shid) p.shares = (p.shares || 0) + 1;
      });
      state.shareNoticeId = state.shareNoticeId === shid ? null : shid;
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-connect-live-remind]')) {
      state.liveReminderSaved = !state.liveReminderSaved;
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-connect-podcast-toggle]')) {
      state.podcastPlaying = !state.podcastPlaying;
      if (window._howdiPodcastTimer) {
        clearInterval(window._howdiPodcastTimer);
        window._howdiPodcastTimer = null;
      }
      if (state.podcastPlaying) {
        window._howdiPodcastTimer = setInterval(function () {
          if (!state.podcastPlaying || state.activeTab !== 'connect' || state.connectSubView !== 'podcast') {
            clearInterval(window._howdiPodcastTimer);
            window._howdiPodcastTimer = null;
            return;
          }
          state.podcastSec = state.podcastSec >= 1476 ? 0 : state.podcastSec + 1;
          renderPanel('connect');
        }, 1000);
      }
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-toggle-news]')) {
      state.showNewsSample = !state.showNewsSample;
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-open-kisan]')) {
      state.spark.subView = 'tasks';
      state.spark.scenario = 'farmer';
      switchTab('spark');
      return;
    }
    if (target.matches('[data-open-schoolos]')) {
      state.learn.subView = 'schoolos';
      switchTab('learn');
      return;
    }
    if (target.matches('[data-open-kisan-learn]')) {
      state.learn.subView = 'kisan';
      switchTab('learn');
      return;
    }
    if (target.matches('[data-msg-partner]')) {
      var partnerKey = target.getAttribute('data-msg-partner');
      if (!Object.prototype.hasOwnProperty.call(state.messages, partnerKey)) return;
      state.msgPartnerKey = partnerKey;
      renderPanel('connect');
      return;
    }
    if (target.matches('[data-msg-attach]')) {
      var kind = target.getAttribute('data-msg-attach');
      var msgMap = {
        voice: 'Voice Note (0:09): Requesting gift wrapping without plastic ribbon.',
        product: 'Shared Shop Card: Braided Table Coaster & Cup Basket Set',
        order: 'Order Status Sync: ' + SHOP_STEPS[state.shop.orderStep],
        location: 'Pickup Pin Shared: Indiranagar Metro Pickup Point',
        hpay: 'HPay Coming Soon: Live payments are not enabled in this preview experience.'
      };
      if (Object.prototype.hasOwnProperty.call(msgMap, kind)) appendDemoMessage(kind, msgMap[kind]);
      renderPanel('connect');
      return;
    }

    // Vibe actions
    if (target.matches('[data-vibe-action]')) {
      var va = target.getAttribute('data-vibe-action');
      var vid = document.getElementById('vibe-video-player');
      if (va === 'play' && vid) {
        if (vid.paused) {
          var playPromise = vid.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(function () { state.vibe.playing = false; });
          }
        } else {
          vid.pause();
        }
        return;
      }
      if (va === 'mute' && vid) {
        vid.muted = !vid.muted;
        state.vibe.muted = vid.muted;
        target.textContent = vid.muted ? 'Unmute' : 'Mute';
        return;
      }
      if (va === 'like') { state.vibe.liked = !state.vibe.liked; renderPanel('vibe'); return; }
      if (va === 'save') { state.vibe.saved = !state.vibe.saved; renderPanel('vibe'); return; }
    }

    // Shop actions
    if (target.matches('[data-shop-sub]')) { state.shop.subView = target.getAttribute('data-shop-sub'); renderPanel('shop'); return; }
    if (target.matches('[data-shop-cat]')) { state.shop.category = target.getAttribute('data-shop-cat'); renderPanel('shop'); return; }
    if (target.matches('[data-shop-select]')) {
      state.shop.selectedId = target.getAttribute('data-shop-select');
      state.shop.selectedImgIdx = 0;
      renderPanel('shop');
      return;
    }
    if (target.matches('[data-shop-img]')) { state.shop.selectedImgIdx = Number(target.getAttribute('data-shop-img')); renderPanel('shop'); return; }
    if (target.matches('[data-shop-variant]')) { state.shop.selectedVariant = target.getAttribute('data-shop-variant'); renderPanel('shop'); return; }
    if (target.matches('[data-shop-set-step]')) {
      var requestedStep = Number(target.getAttribute('data-shop-set-step'));
      if (!Number.isInteger(requestedStep) || requestedStep < 0 || requestedStep > LAST_SHOP_STEP) return;
      state.shop.orderStep = requestedStep;
      renderPanel('shop');
      return;
    }
    if (target.matches('[data-shop-step]')) {
      var sAct = target.getAttribute('data-shop-step');
      if (sAct === 'reset') state.shop.orderStep = 0;
      else if (sAct === 'next' && state.shop.orderStep < LAST_SHOP_STEP) state.shop.orderStep += 1;
      renderPanel('shop');
      return;
    }

    // Spark actions
    if (target.matches('[data-spark-sub]')) { state.spark.subView = target.getAttribute('data-spark-sub'); renderPanel('spark'); return; }
    if (target.matches('[data-spark-provider]')) { state.spark.activeProviderId = target.getAttribute('data-spark-provider') || 'spark-core'; renderPanel('spark'); return; }
    if (target.matches('[data-spark-perm]')) {
      var permKey = target.getAttribute('data-spark-perm');
      if (permKey && permKey !== 'noPayments') {
        state.spark.permissions[permKey] = !!target.checked;
      }
      renderPanel('spark');
      return;
    }
    if (target.matches('[data-spark-scen]')) { state.spark.scenario = target.getAttribute('data-spark-scen'); renderPanel('spark'); return; }
    if (target.matches('[data-spark-lang]')) { state.spark.lang = target.getAttribute('data-spark-lang'); renderPanel('spark'); return; }
    if (target.matches('[data-spark-approve]')) {
      var chosen = SPARK_COPY[state.spark.lang] || SPARK_COPY.EN;
      state.spark.sellerApproved = true;
      state.spark.stageIndex = 7;
      state.shop.sparkPublishedListing = { lang: state.spark.lang, title: chosen.title, desc: chosen.desc };
      renderPanel('spark');
      return;
    }
    if (target.matches('[data-spark-unapprove]')) {
      state.spark.sellerApproved = false;
      state.spark.stageIndex = 4;
      state.shop.sparkPublishedListing = null;
      renderPanel('spark');
      return;
    }
    if (target.matches('[data-spark-farmer-check]')) {
      state.spark.farmerChecklistDone = !state.spark.farmerChecklistDone;
      renderPanel('spark');
      return;
    }

    // Move actions
    if (target.matches('[data-move-sub]')) { state.move.subView = target.getAttribute('data-move-sub'); renderPanel('move'); return; }
    if (target.matches('[data-move-action]')) {
      var ma = target.getAttribute('data-move-action');
      if (ma === 'advance' && state.move.stepIdx < MOVE_STATES.length - 1) state.move.stepIdx += 1;
      else if (ma === 'cancel') state.move.cancelled = true;
      else if (ma === 'unavailable') state.move.unavailable = true;
      else if (ma === 'safety') state.move.safetyShared = !state.move.safetyShared;
      else if (ma === 'reset') { state.move.stepIdx = 0; state.move.cancelled = false; state.move.unavailable = false; }
      renderPanel('move');
      return;
    }

    // Work actions
    if (target.matches('[data-work-sub]')) { state.work.subView = target.getAttribute('data-work-sub'); renderPanel('work'); return; }
    if (target.matches('[data-work-action]')) {
      var wa = target.getAttribute('data-work-action');
      if (wa === 'advance' && state.work.stepIdx < WORK_STATES.length - 1) state.work.stepIdx += 1;
      else if (wa === 'cancel') state.work.cancelled = true;
      else if (wa === 'unavailable') state.work.unavailable = true;
      else if (wa === 'reset') { state.work.stepIdx = 0; state.work.cancelled = false; state.work.unavailable = false; }
      renderPanel('work');
      return;
    }

    // Learn & My HOWDI
    if (target.matches('[data-learn-sub]')) { state.learn.subView = target.getAttribute('data-learn-sub'); renderPanel('learn'); return; }
    if (target.matches('[data-learn-quiz]')) {
      var qv = target.getAttribute('data-learn-quiz');
      state.learn.quizChoice = qv;
      state.learn.quizPassed = (qv === 'cotton');
      renderPanel('learn');
      return;
    }
    if (target.matches('[data-cap-toggle]')) {
      var rKey = target.getAttribute('data-cap-toggle');
      if (rKey !== 'CUSTOMER') state.myhowdi.capabilities[rKey] = !state.myhowdi.capabilities[rKey];
      renderPanel('myhowdi');
      return;
    }
    if (target.matches('[data-privacy-mode]')) {
      state.privacyMode = target.getAttribute('data-privacy-mode');
      renderPanel('myhowdi');
      return;
    }
  }

  function handleGlobalInput(e) {
    var t = e.target;
    if (t.matches('[data-home-search]')) {
      state.homeQuery = t.value;
      renderPanel('home');
      var inp = document.querySelector('#demo-panel-home [data-home-search]');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      return;
    }
    if (t.matches('[data-shop-search]')) {
      state.shop.query = t.value;
      renderPanel('shop');
      var sinp = document.querySelector('#demo-panel-shop [data-shop-search]');
      if (sinp) { sinp.focus(); sinp.setSelectionRange(sinp.value.length, sinp.value.length); }
      return;
    }
    if (t.matches('[data-dock-rename]')) {
      var idx = Number(t.getAttribute('data-dock-rename'));
      if (idx !== 2 && state.dockSlots[idx]) {
        state.dockSlots[idx].label = t.value.slice(0, 14) || DESTINATIONS[state.dockSlots[idx].key].defaultLabel;
        var labelEl = document.querySelector('#demo-panel-' + state.activeTab + ' [data-dock-slot="' + idx + '"] .howdi-dock-v2-label');
        if (labelEl) labelEl.textContent = state.dockSlots[idx].label;
      }
      return;
    }
  }

  function handleGlobalChange(e) {
    var t = e.target;
    if (t.matches('[data-dock-replace]')) {
      var idx = Number(t.getAttribute('data-dock-replace'));
      var key = t.value;
      if (idx !== 2 && key !== 'spark' && DESTINATIONS[key]) {
        state.dockSlots[idx] = { key: key, label: DESTINATIONS[key].defaultLabel };
        renderPanel(state.activeTab);
      }
      return;
    }
    if (t.matches('[data-learn-lesson]')) {
      var ln = t.getAttribute('data-learn-lesson');
      state.learn.lessonDone[ln] = !!t.checked;
      renderPanel('learn');
      return;
    }
    if (t.matches('[data-spark-perm]')) {
      var pk = t.getAttribute('data-spark-perm');
      state.spark.permissions[pk] = !!t.checked;
      renderPanel('spark');
      return;
    }
  }

  function handleGlobalSubmit(e) {
    var form = e.target;
    if (form.matches('[data-comment-form]')) {
      e.preventDefault();
      var pid = form.getAttribute('data-comment-form');
      var txt = (form.querySelector('input').value || '').trim();
      if (!txt) return;
      state.posts.forEach(function (p) {
        if (p.id === pid) p.comments.push({ id: 'c-' + Date.now(), authorKey: 'demo-user', text: txt, replies: [] });
      });
      renderPanel('connect');
      return;
    }
    if (form.matches('[data-reply-form]')) {
      e.preventDefault();
      var ids = form.getAttribute('data-reply-form').split(':');
      var rTxt = (form.querySelector('input').value || '').trim();
      if (!rTxt) return;
      state.posts.forEach(function (p) {
        if (p.id === ids[0]) {
          p.comments.forEach(function (c) {
            if (c.id === ids[1]) c.replies.push({ id: 'r-' + Date.now(), authorKey: 'demo-user', text: rTxt });
          });
        }
      });
      renderPanel('connect');
      return;
    }
    if (form.matches('[data-new-post-form]')) {
      e.preventDefault();
      var nTxt = (form.querySelector('textarea').value || '').trim();
      if (!nTxt) return;
      state.posts.unshift({
        id: 'post-' + Date.now(),
        authorKey: 'demo-user',
        time: 'Just now',
        space: state.activeSpace,
        text: nTxt,
        image: null,
        ctaTab: 'myhowdi',
        ctaLabel: 'View Space',
        likes: 1,
        liked: true,
        saved: false,
        comments: []
      });
      state.connectSubView = 'feed';
      renderPanel('connect');
      return;
    }
    if (form.matches('[data-msg-form]')) {
      e.preventDefault();
      var mTxt = (form.querySelector('input').value || '').trim();
      if (!mTxt) return;
      appendDemoMessage('text', mTxt);
      renderPanel('connect');
      return;
    }
    if (form.matches('[data-shop-review-form]')) {
      e.preventDefault();
      var srTxt = (form.querySelector('input').value || '').trim();
      if (!srTxt) return;
      state.shop.reviews.unshift({ authorKey: 'demo-user', rating: 5, text: srTxt });
      renderPanel('shop');
      return;
    }
    if (form.matches('[data-add-space-form]')) {
      e.preventDefault();
      var spName = (form.querySelector('input').value || '').trim();
      if (!spName) return;
      state.spaces.push(spName);
      state.activeSpace = spName;
      renderPanel('myhowdi');
      return;
    }
  }

  function initHowdiPassCustomizer() {
    var passFlip = document.getElementById('pass-flip');
    if (!passFlip) return;

    var PASS_BENEFITS = {
      username: {
        title: 'Your public @username',
        desc: 'One human-friendly handle represents you across Connect, Shop, Move, Work & Learn—without exposing private phone numbers or internal IDs.'
      },
      profile: {
        title: 'Your profile & interests',
        desc: 'Curate a public intro, tagline, and creative focus so neighbors, shops and collaborators immediately see what you are about.'
      },
      communities: {
        title: 'Your communities',
        desc: 'Highlight craft guilds, campus clubs, and Kisan or neighborhood circles you opt into—never shared without your control.'
      },
      skills: {
        title: 'Skills & achievements',
        desc: 'Carry completed Learn micro-credentials and community endorsements into everyday work and commerce.'
      },
      roles: {
        title: 'Your HOWDI roles',
        desc: 'Switch smoothly between Customer, Creator, Seller, Worker, Teacher or Learner capabilities with one Pass.'
      },
      qr: {
        title: 'Public profile QR (upcoming)',
        desc: 'Illustrative preview concept for sharing your chosen public card face-to-face—never a government ID or payment code.'
      }
    };
    var BENEFIT_ORDER = ['username', 'profile', 'communities', 'skills', 'roles', 'qr'];
    var activeBenefitIdx = 0;

    var benefitButtons = Array.prototype.slice.call(document.querySelectorAll('[data-pass-benefit]'));
    var benefitPrevBtn = document.getElementById('pass-benefits-prev');
    var benefitNextBtn = document.getElementById('pass-benefits-next');
    var benefitTitleEl = document.getElementById('pass-benefit-title');
    var benefitDescEl = document.getElementById('pass-benefit-desc');

    function setActivePassBenefit(idxOrKey, moveFocus) {
      if (!benefitButtons.length) return;
      var idx = typeof idxOrKey === 'number'
        ? ((idxOrKey % BENEFIT_ORDER.length) + BENEFIT_ORDER.length) % BENEFIT_ORDER.length
        : Math.max(0, BENEFIT_ORDER.indexOf(idxOrKey));
      activeBenefitIdx = idx;
      var key = BENEFIT_ORDER[idx] || 'username';
      var data = PASS_BENEFITS[key] || PASS_BENEFITS.username;
      var activeBtnId = '';
      benefitButtons.forEach(function (btn) {
        var on = btn.getAttribute('data-pass-benefit') === key;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.setAttribute('tabindex', on ? '0' : '-1');
        if (on) activeBtnId = btn.id || ('pass-tab-' + key);
        if (on && moveFocus) {
          btn.focus({ preventScroll: true });
          btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      });
      var previewPanel = document.getElementById('pass-benefit-preview');
      if (previewPanel && activeBtnId) {
        previewPanel.setAttribute('aria-labelledby', activeBtnId);
      }
      if (benefitTitleEl) benefitTitleEl.textContent = data.title;
      if (benefitDescEl) benefitDescEl.textContent = data.desc;
    }

    benefitButtons.forEach(function (btn, idx) {
      btn.addEventListener('click', function () {
        setActivePassBenefit(idx, true);
      });
      btn.addEventListener('keydown', function (event) {
        var next = tabKeyboardIndex(event, idx, benefitButtons.length);
        if (next !== null) setActivePassBenefit(next, true);
      });
    });
    if (benefitPrevBtn) {
      benefitPrevBtn.addEventListener('click', function () {
        setActivePassBenefit(activeBenefitIdx - 1, true);
      });
    }
    if (benefitNextBtn) {
      benefitNextBtn.addEventListener('click', function () {
        setActivePassBenefit(activeBenefitIdx + 1, true);
      });
    }

    var PASS_PRESETS = {
      nithin: {
        key: 'nithin',
        name: 'Nithin Reddy',
        handle: '@nithin_reddy',
        tagline: 'Exploring local makers, skills & community circles.',
        roles: ['Creator', 'Builder', 'Community'],
        portrait: 'assets/avatar-nitin.webp',
        summary: 'Bio · Communities · Storefront · Portfolio · Skills · Demo profile',
        socials: 'One Public Profile · Connect · Shop · Work · Learn',
        actionTab: 'connect',
        actionLabel: 'Explore Connect Community'
      },
      kavya: {
        key: 'kavya',
        name: 'Kavya Nair',
        handle: '@kavya_craft',
        tagline: 'Handmade natural-dyed crochet & everyday craft.',
        roles: ['Creator', 'Seller', 'Maker'],
        portrait: 'assets/avatar-kavya.webp',
        summary: 'Handmade Totes · Story Cards · Kochi Craft Guild · Demo profile',
        socials: 'Shop (@kavya_craft) · Vibe Studio',
        actionTab: 'shop',
        actionLabel: 'Open @kavya_craft Storefront'
      },
      asha: {
        key: 'asha',
        name: 'Asha Verma',
        handle: '@asha_verma',
        tagline: 'Exploring local makers, learning skills & trusted circles.',
        roles: ['Customer', 'Learner', 'Neighbor'],
        portrait: 'assets/avatar-asha.webp',
        summary: 'Communities · Saved Makers · Learning Tracks · Demo profile',
        socials: 'Communities · Learn Progress',
        actionTab: 'myhowdi',
        actionLabel: 'Explore My HOWDI & Spaces'
      }
    };

    var passState = {
      presetKey: 'nithin',
      name: PASS_PRESETS.nithin.name,
      handle: PASS_PRESETS.nithin.handle,
      tagline: PASS_PRESETS.nithin.tagline,
      roles: PASS_PRESETS.nithin.roles.slice(),
      portrait: PASS_PRESETS.nithin.portrait,
      summary: PASS_PRESETS.nithin.summary,
      socials: PASS_PRESETS.nithin.socials,
      actionTab: PASS_PRESETS.nithin.actionTab,
      actionLabel: PASS_PRESETS.nithin.actionLabel,
      layout: 'signature',
      font: 'sans',
      pattern: 'rings',
      showHandle: true,
      showRoles: true,
      showQr: true,
      followed: false
    };

    var elLayout = document.getElementById('pass-layout-select');
    var elFont = document.getElementById('pass-font-select');
    var elPattern = document.getElementById('pass-pattern-select');
    var elName = document.getElementById('pass-input-name');
    var elHandle = document.getElementById('pass-input-handle');
    var elTagline = document.getElementById('pass-input-tagline');
    var elTogHandle = document.getElementById('pass-tog-handle');
    var elTogRoles = document.getElementById('pass-tog-roles');
    var elTogQr = document.getElementById('pass-tog-qr');
    var elPortrait = document.getElementById('pass-portrait');
    var elFrontName = document.getElementById('pass-front-name');
    var elFrontHandle = document.getElementById('pass-front-handle');
    var elFrontTagline = document.getElementById('pass-front-tagline');
    var elFrontRoles = document.getElementById('pass-front-roles');
    var elFrontTag = document.getElementById('pass-front-theme-tag');
    var elBackName = document.getElementById('pass-back-name');
    var elBackHandle = document.getElementById('pass-back-handle');
    var elBackSummary = document.getElementById('pass-back-summary');
    var elBackSocials = document.getElementById('pass-back-socials');
    var elQrBox = document.getElementById('pass-qr-box');
    var elPrivacyNote = document.getElementById('pass-back-privacy-note');
    var elFrontBtn = document.getElementById('pass-face-front-btn');
    var elFlipBtn = document.getElementById('pass-flip-btn');
    var elScanBtn = document.getElementById('pass-scan-btn');
    var elQrCardViewBtn = document.getElementById('pass-qr-card-view-btn');
    var elQrCardName = document.getElementById('pass-qr-card-name');
    var elQrCardHandle = document.getElementById('pass-qr-card-handle');
    var elQrCardSummary = document.getElementById('pass-qr-card-summary');
    var elTaglineCount = document.getElementById('pass-tagline-count');
    var elAdvGroup = document.getElementById('pass-advanced-group');
    var elKavyaTrigger = document.getElementById('kavya-journey-trigger');
    var elProfileRoute = document.getElementById('pass-profile-route');
    var elProfileCard = document.getElementById('pass-public-profile-card');
    var layoutPills = document.querySelectorAll('[data-pass-layout]');

    if (elAdvGroup && window.innerWidth <= 768) {
      elAdvGroup.removeAttribute('open');
    }

    function normHandle(raw) {
      var h = String(raw || '').trim();
      if (!h) return '@howdi_member';
      return h.charAt(0) === '@' ? h : '@' + h;
    }

    function syncPassControlButtons(activeKey) {
      var mode = activeKey;
      if (!mode) {
        if (elProfileRoute && !elProfileRoute.hidden) {
          mode = 'qr';
        } else {
          mode = passFlip.getAttribute('data-flipped') === 'true' ? 'back' : 'front';
        }
      }
      var controls = [
        [elFrontBtn, mode === 'front'],
        [elFlipBtn, mode === 'back'],
        [elScanBtn, mode === 'qr']
      ];
      controls.forEach(function (pair) {
        var b = pair[0];
        var on = !!pair[1];
        if (!b) return;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    function setPassFace(face) {
      var toBack = face === 'back';
      passFlip.setAttribute('data-flipped', toBack ? 'true' : 'false');
      var front = passFlip.querySelector('.pass-face.front');
      var back = passFlip.querySelector('.pass-face.back');
      front.toggleAttribute('inert', toBack);
      back.toggleAttribute('inert', !toBack);
      front.setAttribute('aria-hidden', String(toBack));
      back.setAttribute('aria-hidden', String(!toBack));
      if (elProfileRoute) elProfileRoute.hidden = true;
      syncPassControlButtons(toBack ? 'back' : 'front');
    }

    function renderProfilePreview(contextNote) {
      if (!elProfileRoute || !elProfileCard) return;
      var safeName = passState.name.trim() || 'HOWDI Member';
      var safeHandle = normHandle(passState.handle);
      var handleDisplay = passState.showHandle ? esc(safeHandle) : 'Public @handle hidden by owner privacy toggle';
      var rolesHtml = passState.showRoles
        ? '<div class="p-chip-bar" style="margin-top:6px;">' + passState.roles.map(function (r) {
          return '<span class="p1-badge">' + esc(r) + '</span>';
        }).join('') + '</div>'
        : '';

      elProfileCard.innerHTML =
        '<div class="p-stack">' +
          '<div class="p-row">' +
            '<div class="p-row-start">' +
              '<img class="p-avatar p-avatar-lg" src="' + esc(passState.portrait) + '" alt="' + esc(safeName) + ' demo profile">' +
              '<div>' +
                '<span class="p1-badge is-ok">' + esc(contextNote || 'Demo profile · Public HOWDI Profile Route') + '</span>' +
                '<h3 class="p-title" style="margin-top:6px;">' + esc(safeName) + '</h3>' +
                '<p class="p-subtitle">' + handleDisplay + ' · ' + esc(passState.summary) + '</p>' +
              '</div>' +
            '</div>' +
            '<div class="p-row-start">' +
              '<button type="button" class="p-btn ' + (passState.followed ? 'is-primary' : '') + '" id="pass-preview-follow">' + (passState.followed ? 'Connected ✓' : 'Connect / Follow') + '</button>' +
              '<button type="button" class="p-btn" id="pass-preview-close">Close</button>' +
            '</div>' +
          '</div>' +
          '<p class="p-subtitle" style="color:var(--h-ink);">“' + esc(passState.tagline) + '”</p>' +
          rolesHtml +
          '<div class="p-row">' +
            '<div class="p-row-start">' +
              '<button type="button" class="p-btn is-primary" id="pass-preview-jump">' + esc(passState.actionLabel) + ' →</button>' +
            '</div>' +
            '<span class="p-meta">Demo profile preview — only chosen public fields appear on scan.</span>' +
          '</div>' +
        '</div>';

      elProfileRoute.hidden = false;
      syncPassControlButtons('qr');

      var fBtn = document.getElementById('pass-preview-follow');
      if (fBtn) {
        fBtn.addEventListener('click', function () {
          passState.followed = !passState.followed;
          renderProfilePreview(contextNote);
        });
      }
      var jBtn = document.getElementById('pass-preview-jump');
      if (jBtn) {
        jBtn.addEventListener('click', function () {
          if (passState.presetKey === 'kavya') state.shop.subView = 'buyer';
          switchTab(passState.actionTab || 'connect');
          var gallery = document.getElementById('onboarding') || document.querySelector('.demo-gallery');
          if (gallery) gallery.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
      var cBtn = document.getElementById('pass-preview-close');
      if (cBtn) {
        cBtn.addEventListener('click', function () {
          elProfileRoute.hidden = true;
          syncPassControlButtons();
        });
      }
    }

    function renderPassCard() {
      var safeName = (passState.name || 'HOWDI Member').trim();
      var safeHandle = normHandle(passState.handle);
      var safeTagline = (passState.tagline || 'Exploring local makers, skills & community circles.').trim().replace(/^["“]|["”]$/g, '');

      passFlip.setAttribute('data-layout', passState.layout);
      passFlip.setAttribute('data-font', passState.font);
      passFlip.setAttribute('data-pattern', passState.pattern);

      if (elPortrait) {
        elPortrait.src = passState.portrait;
        elPortrait.alt = safeName + ' demo profile portrait';
      }
      if (elFrontName) elFrontName.textContent = safeName.toUpperCase();
      if (elBackName) elBackName.textContent = safeName.toUpperCase();
      if (elFrontHandle) {
        elFrontHandle.textContent = safeHandle;
        elFrontHandle.hidden = !passState.showHandle;
      }
      if (elBackHandle) {
        elBackHandle.textContent = safeHandle;
        elBackHandle.hidden = !passState.showHandle;
      }
      if (elFrontTagline) elFrontTagline.textContent = '“' + safeTagline + '”';
      if (elFrontRoles) {
        elFrontRoles.hidden = !passState.showRoles;
        elFrontRoles.innerHTML = passState.roles.map(function (r) {
          return '<span>' + esc(r) + '</span>';
        }).join('');
      }
      if (elFrontTag) {
        var layoutLabel = passState.layout === 'minimal' ? 'Demo profile · Minimal' : (passState.layout === 'spotlight' ? 'Demo profile · Spotlight' : 'Demo profile · Signature');
        elFrontTag.textContent = layoutLabel;
      }
      if (elBackSummary) elBackSummary.textContent = passState.summary;
      if (elBackSocials) elBackSocials.textContent = passState.socials;
      if (elQrBox) elQrBox.hidden = !passState.showQr;
      if (elPrivacyNote) {
        elPrivacyNote.textContent = passState.showQr
          ? 'Private details stay hidden'
          : 'QR preview hidden — share @handle directly';
      }
      if (elTaglineCount) elTaglineCount.textContent = safeTagline.length + ' / 64';
      if (elLayout && elLayout.value !== passState.layout) elLayout.value = passState.layout;
      Array.prototype.forEach.call(layoutPills, function (lp) {
        var on = lp.getAttribute('data-pass-layout') === passState.layout;
        lp.classList.toggle('is-active', on);
        lp.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (elQrCardName) elQrCardName.textContent = safeName;
      if (elQrCardHandle) elQrCardHandle.textContent = passState.showHandle ? safeHandle : 'Demo profile QR';
      if (elQrCardSummary) elQrCardSummary.textContent = passState.summary;
      if (elProfileRoute && !elProfileRoute.hidden) {
        renderProfilePreview();
      }
    }

    function applyPreset(key) {
      var pr = PASS_PRESETS[key] || PASS_PRESETS.nithin;
      passState.presetKey = pr.key;
      passState.name = pr.name;
      passState.handle = pr.handle;
      passState.tagline = pr.tagline;
      passState.roles = pr.roles.slice();
      passState.portrait = pr.portrait;
      passState.summary = pr.summary;
      passState.socials = pr.socials;
      passState.actionTab = pr.actionTab;
      passState.actionLabel = pr.actionLabel;
      passState.followed = false;

      if (elName) elName.value = pr.name;
      if (elHandle) elHandle.value = pr.handle;
      if (elTagline) elTagline.value = pr.tagline;

      var chips = document.querySelectorAll('[data-pass-preset]');
      Array.prototype.forEach.call(chips, function (ch) {
        ch.classList.toggle('is-active', ch.getAttribute('data-pass-preset') === pr.key);
      });
      renderPassCard();
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-pass-preset]'), function (btn) {
      btn.addEventListener('click', function () {
        applyPreset(btn.getAttribute('data-pass-preset'));
      });
    });

    Array.prototype.forEach.call(layoutPills, function (btn) {
      btn.addEventListener('click', function () {
        passState.layout = btn.getAttribute('data-pass-layout') || 'signature';
        renderPassCard();
      });
    });

    if (elLayout) elLayout.addEventListener('change', function () { passState.layout = elLayout.value; renderPassCard(); });
    if (elFont) elFont.addEventListener('change', function () { passState.font = elFont.value; renderPassCard(); });
    if (elPattern) elPattern.addEventListener('change', function () { passState.pattern = elPattern.value; renderPassCard(); });
    if (elName) elName.addEventListener('input', function () { passState.name = elName.value; renderPassCard(); });
    if (elHandle) elHandle.addEventListener('input', function () { passState.handle = elHandle.value; renderPassCard(); });
    if (elTagline) elTagline.addEventListener('input', function () { passState.tagline = elTagline.value; renderPassCard(); });
    if (elTogHandle) elTogHandle.addEventListener('change', function () { passState.showHandle = !!elTogHandle.checked; renderPassCard(); });
    if (elTogRoles) elTogRoles.addEventListener('change', function () { passState.showRoles = !!elTogRoles.checked; renderPassCard(); });
    if (elTogQr) elTogQr.addEventListener('change', function () { passState.showQr = !!elTogQr.checked; renderPassCard(); });

    passFlip.addEventListener('click', function () {
      setPassFace(passFlip.getAttribute('data-flipped') === 'true' ? 'front' : 'back');
    });
    if (elFrontBtn) {
      elFrontBtn.addEventListener('click', function () {
        setPassFace('front');
      });
    }
    if (elFlipBtn) {
      elFlipBtn.addEventListener('click', function () {
        setPassFace('back');
      });
    }
    var openProfileRoute = function (note) {
      renderProfilePreview(note || 'Illustrative QR Preview · Demo profile');
      if (elProfileRoute) {
        elProfileRoute.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };
    if (elScanBtn) {
      elScanBtn.addEventListener('click', function () {
        openProfileRoute('Illustrative QR Preview · Demo profile');
      });
    }
    if (elQrCardViewBtn) {
      elQrCardViewBtn.addEventListener('click', function () {
        openProfileRoute('Demo profile · Public View');
      });
    }
    if (elKavyaTrigger) {
      elKavyaTrigger.addEventListener('click', function () {
        applyPreset('kavya');
        setPassFace('back');
        renderProfilePreview('Meet Kavya at a Community Event · QR Scanned');
        if (elProfileRoute) elProfileRoute.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }

    renderPassCard();
    syncPassControlButtons('front');
  }

  function tabKeyboardIndex(event, index, length) {
    var next;
    if (event.key === 'ArrowRight') next = (index + 1) % length;
    else if (event.key === 'ArrowLeft') next = (index + length - 1) % length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = length - 1;
    else return null;
    event.preventDefault();
    return next;
  }

  function activateNear(id, initialize) {
    var section = document.getElementById(id);
    if (!section) return;
    var observer;
    var initialized = false;
    function activate() {
      if (initialized) return;
      initialized = true;
      window.removeEventListener('scroll', observe);
      if (observer) observer.disconnect();
      section.removeEventListener('focusin', activate, true);
      section.removeEventListener('click', activate, true);
      hydrateDeferredSectionContent(section);
      initialize();
    }
    if (!('IntersectionObserver' in window)) {
      activate();
      return;
    }
    section.addEventListener('focusin', activate, true);
    section.addEventListener('click', activate, true);
    function observe() {
      if (initialized) return;
      observer = new IntersectionObserver(function (entries) {
        if (entries.some(function (entry) { return entry.isIntersecting; })) activate();
      }, { rootMargin: section.querySelector('template[data-howdi-deferred-content]') ? '800px 0px' : '160px 0px' });
      observer.observe(section);
    }
    if (window.location.hash) {
      var targetId = getLocationHashId();
      var existingTarget = targetId && document.getElementById(targetId);
      var targetBelongsToSection = existingTarget ? section.contains(existingTarget) : Boolean(targetId && findDeferredTemplateTarget(section, targetId));
      if (targetBelongsToSection && section.querySelector('template[data-howdi-deferred-content]')) {
        activate();
        window.requestAnimationFrame(function () { alignDeferredHashTarget(targetId, 0); });
      } else {
        observe();
      }
    }
    else window.addEventListener('scroll', observe, { once: true, passive: true });
  }

  function getLocationHashId(href) {
    var raw = href || window.location.hash;
    if (!raw || raw.charAt(0) !== '#') return '';
    try { return decodeURIComponent(raw.slice(1)); } catch (_) { return raw.slice(1); }
  }

  function alignDeferredHashTarget(targetId, attempt, restoreScrollBehavior) {
    if (typeof restoreScrollBehavior === 'undefined') restoreScrollBehavior = document.documentElement.style.scrollBehavior;
    if (attempt === 0) document.documentElement.style.scrollBehavior = 'auto';
    var target = document.getElementById(targetId);
    if (!target) {
      document.documentElement.style.scrollBehavior = restoreScrollBehavior;
      return;
    }
    var header = document.querySelector('.topnav');
    var offset = header ? header.getBoundingClientRect().height + 12 : 84;
    var delta = target.getBoundingClientRect().top - offset;
    if (Math.abs(delta) > 2) window.scrollBy({ top: delta, left: 0, behavior: 'instant' });
    if (attempt < 6) window.requestAnimationFrame(function () { alignDeferredHashTarget(targetId, attempt + 1, restoreScrollBehavior); });
    else document.documentElement.style.scrollBehavior = restoreScrollBehavior;
  }

  function findDeferredTemplateTarget(section, targetId) {
    if (!section || !targetId) return null;
    var templates = section.querySelectorAll('template[data-howdi-deferred-content]');
    for (var i = 0; i < templates.length; i += 1) {
      var ids = templates[i].content.querySelectorAll('[id]');
      for (var j = 0; j < ids.length; j += 1) {
        if (ids[j].id === targetId) return templates[i];
      }
    }
    return null;
  }

  function hydrateDeferredSectionContent(section) {
    if (!section) return 0;
    var templates = Array.prototype.slice.call(section.querySelectorAll('template[data-howdi-deferred-content]'));
    templates.forEach(function (template) {
      if (!template.parentNode) return;
      template.parentNode.insertBefore(template.content, template);
      template.remove();
    });
    return templates.length;
  }

  function findDeferredSectionForTarget(targetId) {
    if (!targetId) return null;
    var existing = document.getElementById(targetId);
    var existingSection = existing && existing.closest('main > section');
    if (existingSection && existingSection.querySelector('template[data-howdi-deferred-content]')) return existingSection;
    var templates = document.querySelectorAll('template[data-howdi-deferred-content]');
    for (var i = 0; i < templates.length; i += 1) {
      var section = templates[i].closest('main > section');
      if (findDeferredTemplateTarget(section, targetId)) return section;
    }
    return null;
  }

  function hydrateNextDeferredSectionForKeyboard(event) {
    if (!event || event.key !== 'Tab') return;
    var active = document.activeElement;
    var templates = Array.prototype.slice.call(document.querySelectorAll('main > section template[data-howdi-deferred-content]'));
    var sections = [];
    templates.forEach(function (template) {
      var section = template.closest('main > section');
      if (section && sections.indexOf(section) === -1) sections.push(section);
    });
    sections.sort(function (a, b) {
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
    var candidates = sections.filter(function (section) {
      if (section.contains(active)) return false;
      var relation = section.compareDocumentPosition(active);
      return event.shiftKey
        ? Boolean(relation & Node.DOCUMENT_POSITION_FOLLOWING)
        : Boolean(relation & Node.DOCUMENT_POSITION_PRECEDING);
    });
    if (candidates.length) hydrateDeferredSectionContent(event.shiftKey ? candidates[candidates.length - 1] : candidates[0]);
  }

  function wirePageFormsAndHero() {
    document.addEventListener('click', function (event) {
      var anchor = event.target.closest && event.target.closest('a[href^="#"]');
      if (!anchor) return;
      var targetId = getLocationHashId(anchor.getAttribute('href'));
      var section = findDeferredSectionForTarget(targetId);
      if (section) hydrateDeferredSectionContent(section);
    }, true);
    document.addEventListener('keydown', hydrateNextDeferredSectionForKeyboard, true);

    // 1. Hero Orbital pillar clicks jump straight into Interactive Ecosystem Demo
    var heroTabOrder = ['connect', 'shop', 'spark', 'move', 'work', 'learn'];
    var satellites = document.querySelectorAll('.orbital .satellite');
    Array.prototype.forEach.call(satellites, function (sat, idx) {
      var targetTab = heroTabOrder[idx] || 'home';
      sat.setAttribute('role', 'button');
      sat.setAttribute('tabindex', '0');
      sat.addEventListener('click', function () {
        var gallery = document.getElementById('onboarding') || document.querySelector('.demo-gallery');
        Promise.resolve(switchTab(targetTab)).then(function () {
          if (gallery) gallery.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
      sat.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          sat.click();
        }
      });
    });

    // Tabs own both selection and keyboard activation.
    var tabBar = document.querySelector('.demo-tabs');
    if (tabBar) {
      tabBar.addEventListener('click', function (ev) {
        var btn = ev.target.closest('.demo-tab');
        if (!btn) return;
        var tid = resolveTabIdFromButton(btn);
        if (tid) switchTab(tid);
      });
      tabBar.addEventListener('keydown', function (event) {
        var tabs = getTabButtons();
        var index = tabs.indexOf(event.target);
        if (index === -1) return;
        var next = tabKeyboardIndex(event, index, tabs.length);
        if (next === null) return;
        switchTab(resolveTabIdFromButton(tabs[next]));
        tabs[next].focus();
      });
    }

    // 3. Footer pillar navigation links & direct pillar deep-links (#pillar-shop, #pillar-connect...)
    function scrollOnboardingCleanly() {
      var gallery = document.getElementById('onboarding') || document.querySelector('.demo-gallery');
      if (!gallery) return;
      var header = document.querySelector('.topnav');
      var navOffset = header ? header.getBoundingClientRect().height + 12 : 84;
      var targetTop = Math.max(0, gallery.getBoundingClientRect().top + window.scrollY - navOffset);
      window.scrollTo({ top: targetTop, behavior: 'smooth' });
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-open-pillar]'), function (link) {
      link.addEventListener('click', function (ev) {
        var pid = link.getAttribute('data-open-pillar');
        if (!pid) return;
        ev.preventDefault();
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(null, '', '#pillar-' + pid);
        } else {
          window.location.hash = 'pillar-' + pid;
        }
        Promise.resolve(switchTab(pid)).then(scrollOnboardingCleanly);
      });
    });

    window.addEventListener('howdi:persona-change', function (ev) {
      var detail = (ev && ev.detail) || {};
      var rawHandle = String(detail.handle || '').trim().replace(/^@+/, '');
      state.selectedPersonaHandle = rawHandle && rawHandle !== 'yourname' ? '@' + rawHandle : PROFILES.asha.handle;
      if (Array.isArray(detail.labels) && detail.labels.length) {
        state.selectedPersonaSummary = detail.labels.join(' · ');
      }
      if (document.querySelector('#demo-panel-' + state.activeTab + ' .app-user-chip')) renderPanel(state.activeTab);
    });


    activateNear('identity', initHowdiPassCustomizer);

    activateNear('trust-status', initTrustJourney);

    activateNear('partner', initPartnerCards);

    activateNear('site-studio', initSiteStudio);

    activateNear('where-pass', initPassUseCases);

    activateNear('our-story', initStoryBook);

    activateNear('everyone', initAudiencePaths);
  }

  function initAudiencePaths() {
    // 13. Why HOWDI 8 Uniform Audience Cards (#everyone)
    var AUDIENCE_PATHS = {
      users: {
        eyebrow: 'EVERYDAY USERS · HOME & CONNECT',
        title: 'Start with Home & Connect using one @username',
        desc: 'Discover nearby circles, shops, skills and everyday tools inside one interactive demo.',
        btn: 'Open Home & Connect Demo →',
        tab: 'home'
      },
      sellers: {
        eyebrow: 'SELLERS · SHOP & SPARK LISTINGS',
        title: 'Turn handmade inventory into connected storefronts',
        desc: 'Explore multilingual Spark catalog drafts, sample storefronts and Site Studio concepts.',
        btn: 'Open Shop Demo →',
        tab: 'shop'
      },
      creators: {
        eyebrow: 'CREATORS · VIBE, PODCASTS & CIRCLES',
        title: 'Share video stories directly connected to your work',
        desc: 'Publish captioned Vibe reels and link community conversations back to your public Pass.',
        btn: 'Open Vibe & Connect Demo →',
        tab: 'vibe'
      },
      workers: {
        eyebrow: 'WORKERS & RIDERS · UPCOMING SERVICE PATHS',
        title: 'Connect skills and approved local opportunities cleanly',
        desc: 'Walk through upcoming pickup and home-service flows with clear regional pilot boundaries.',
        btn: 'Open Work & Move Demo →',
        tab: 'work'
      },
      teachers: {
        eyebrow: 'TEACHERS & LEARNERS · LEARN & EARN',
        title: 'Practice skills, earn badges and grow classroom momentum',
        desc: 'Explore interactive micro-courses, creator lessons and Skill Passport concepts.',
        btn: 'Open Learn & Earn Demo →',
        tab: 'learn'
      },
      institutions: {
        eyebrow: 'INSTITUTIONS & BUSINESSES · TRUSTED SPACES & SCHOOL OS',
        title: 'Age-safe classroom hubs and role-aware operations',
        desc: 'See how Trusted Spaces and School OS keep institutional rules clear while protecting privacy.',
        btn: 'Explore My HOWDI & Spaces →',
        tab: 'myhowdi'
      },
      partners: {
        eyebrow: 'PARTNERS & INVESTORS · REGIONAL PILOTS',
        title: 'Collaborate on community pilots & ecosystem building',
        desc: 'Review partner inquiry channels, open roadmap boundaries and ecosystem collaboration areas.',
        btn: 'Explore Partner Opportunities →',
        sectionId: 'partner'
      },
      rural: {
        eyebrow: 'RURAL & LOCAL GUILDS · KISAN & REGIONAL ACCESS',
        title: 'Bring Kisan workflows & hometown craft into one network',
        desc: 'See bilingual Spark Kisan assistance alongside community-led rural discovery.',
        btn: 'Open Kisan via Spark →',
        tab: 'spark'
      }
    };
    var audienceCards = Array.prototype.slice.call(document.querySelectorAll('#people-grid [data-audience]'));
    var audEyebrowEl = document.getElementById('people-action-eyebrow');
    var audTitleEl = document.getElementById('people-action-title');
    var audDescEl = document.getElementById('people-action-desc');
    var audExploreBtn = document.getElementById('people-action-explore');
    var audEarlyBtn = document.getElementById('people-action-early');
    var activeAudienceKey = 'users';

    function selectAudiencePath(key) {
      var info = AUDIENCE_PATHS[key] || AUDIENCE_PATHS.users;
      activeAudienceKey = AUDIENCE_PATHS[key] ? key : 'users';
      audienceCards.forEach(function (c) {
        var on = c.getAttribute('data-audience') === activeAudienceKey;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (audEyebrowEl) audEyebrowEl.textContent = info.eyebrow;
      if (audTitleEl) audTitleEl.textContent = info.title;
      if (audDescEl) audDescEl.textContent = info.desc;
      if (audExploreBtn) audExploreBtn.textContent = info.btn;
    }

    audienceCards.forEach(function (card) {
      card.addEventListener('click', function () {
        selectAudiencePath(card.getAttribute('data-audience'));
      });
    });

    if (audExploreBtn) {
      audExploreBtn.addEventListener('click', function () {
        var info = AUDIENCE_PATHS[activeAudienceKey] || AUDIENCE_PATHS.users;
        if (info.sectionId) {
          scrollElWithHeader(document.getElementById(info.sectionId));
          return;
        }
        switchTab(info.tab || 'home');
        scrollOnboardingCleanly();
      });
    }

    if (audEarlyBtn) {
      audEarlyBtn.addEventListener('click', function () {
        var activeCard = document.querySelector('#people-grid [data-audience="' + activeAudienceKey + '"]');
        var role = (activeCard && activeCard.getAttribute('data-early-role')) || 'Beta User / Tester';
        var roleSelect = document.getElementById('join-role');
        var label = document.getElementById('early-selected-role');
        var joinFeedback = document.getElementById('join-feedback');
        if (roleSelect) {
          roleSelect.value = role;
          roleSelect.dispatchEvent(new Event('change'));
        }
        if (label) label.textContent = role + ' · Ready to apply';
        if (joinFeedback) joinFeedback.textContent = 'Selected: ' + role + '. Complete the short form below.';
        scrollElWithHeader(document.getElementById('join-form-card'));
      });
    }
    selectAudiencePath('users');
  }

  function scrollElWithHeader(el, immediate) {
    if (!el) return;
    var header = document.querySelector('.topnav');
    var navOffset = header ? header.getBoundingClientRect().height + 14 : 84;
    var top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - navOffset);
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: top, behavior: immediate || reduce ? 'instant' : 'smooth' });
  }

  function initTrustJourney() {
    // 8. Sequential Privacy & Trust Journey (explicitly read-only, never implies legal consent)
    var trustCards = Array.prototype.slice.call(document.querySelectorAll('#trust-status [data-trust-card]'));
    var trustStepPills = Array.prototype.slice.call(document.querySelectorAll('#trust-status [data-trust-goto]'));
    var trustStepCount = document.getElementById('trust-step-count');
    var trustStepLabel = document.getElementById('trust-step-label');
    var TRUST_STEP_NOTES = [
      'Privacy Policy · Reviewing does not accept terms automatically',
      'Terms of Service · Preview terms (reading never records consent)',
      'Staged rollout · Coming soon roadmap info (no sign-up recorded)',
      'Public vs. private boundaries · Safety & institution rules'
    ];

    function setActiveTrustStep(idx, scrollOnAdvance) {
      if (!trustCards.length) return;
      var safeIdx = ((idx % trustCards.length) + trustCards.length) % trustCards.length;
      trustCards.forEach(function (card, i) {
        var active = i === safeIdx;
        card.classList.toggle('is-active', active);
        card.setAttribute('data-trust-active', active ? 'true' : 'false');
      });
      trustStepPills.forEach(function (pill, i) {
        var active = i === safeIdx;
        pill.classList.toggle('is-active', active);
        pill.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (trustStepCount) trustStepCount.textContent = (safeIdx + 1) + ' of ' + trustCards.length;
      if (trustStepLabel) trustStepLabel.textContent = TRUST_STEP_NOTES[safeIdx] || '';
      if (scrollOnAdvance && window.innerWidth <= 850) {
        scrollElWithHeader(trustCards[safeIdx]);
      }
    }

    trustCards.forEach(function (tc, idx) {
      var arrowBtn = tc.querySelector('[data-trust-next]');
      if (arrowBtn) {
        arrowBtn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          var nextIdx = Number(arrowBtn.getAttribute('data-trust-next'));
          var targetIdx = Number.isFinite(nextIdx) ? nextIdx : idx + 1;
          setActiveTrustStep(targetIdx, true);
          var nextCard = trustCards[targetIdx % trustCards.length];
          var nextArrow = nextCard && nextCard.querySelector('[data-trust-next]');
          if (nextArrow) {
            try { nextArrow.focus({ preventScroll: true }); } catch (_) {}
          }
        });
      }
      tc.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest('[data-trust-next]')) return;
        setActiveTrustStep(idx, false);
      });
      tc.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          setActiveTrustStep(idx + 1, true);
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          setActiveTrustStep(idx - 1, true);
        } else if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          setActiveTrustStep(tc.classList.contains('is-active') ? idx + 1 : idx, true);
        }
      });
    });

    trustStepPills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        var gotoIdx = Number(pill.getAttribute('data-trust-goto'));
        if (Number.isFinite(gotoIdx)) setActiveTrustStep(gotoIdx, window.innerWidth <= 850);
      });
    });
  }

  function initPartnerCards() {
    // 9. Partner With HOWDI & Find a Partner Interactive Cards
    var partnerCards = Array.prototype.slice.call(document.querySelectorAll('.partner-card'));
    function handlePartnerAction(action, activeCard) {
      partnerCards.forEach(function (c) {
        var on = c === activeCard;
        c.classList.toggle('is-active', on);
        var btn = c.querySelector('.partner-action-btn');
        if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (action === 'partner-inquiry') {
        var joinCard = document.getElementById('join-form-card');
        var roleSelect = document.getElementById('join-role');
        var joinFeedback = document.getElementById('join-feedback') || document.getElementById('join-preview-status');
        var joinName = document.getElementById('join-name');
        if (roleSelect) {
          roleSelect.value = 'Partnership / Collaboration';
          roleSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (joinFeedback) {
          joinFeedback.className = 'early-feedback is-ok';
          joinFeedback.textContent = 'Partnership inquiry preselected — add your details to prepare a draft email to support@howdi.in.';
          joinFeedback.removeAttribute('hidden');
        }
        scrollElWithHeader(joinCard);
        if (joinName) setTimeout(function () { try { joinName.focus({ preventScroll: true }); } catch (_) {} }, 220);
      } else if (action === 'find-partner') {
        var briefCard = document.getElementById('website-brief');
        var helpSel = document.getElementById('brief-help');
        var ctxBadge = document.getElementById('brief-context-badge');
        var discPanel = document.getElementById('collab-discovery-panel');
        var briefMsgInp = document.getElementById('brief-message');
        if (helpSel) helpSel.value = 'Find a frontend developer';
        if (ctxBadge) ctxBadge.textContent = 'Find a Partner · Collaboration Brief (Coming soon directory)';
        if (discPanel) discPanel.hidden = false;
        scrollElWithHeader(briefCard);
        if (briefMsgInp) setTimeout(function () { try { briefMsgInp.focus({ preventScroll: true }); } catch (_) {} }, 220);
      }
    }

    partnerCards.forEach(function (card) {
      var act = card.getAttribute('data-partner-card');
      card.addEventListener('click', function () {
        handlePartnerAction(act, card);
      });
      card.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          handlePartnerAction(act, card);
        }
      });
    });
  }

  function initSiteStudio() {
    // 10. Interactive Site Studio (Up/Down + Click + Keyboard -> Personalize -> Preview) & Collaboration Steps
    var sitePreviewEl = document.getElementById('site-preview');
    var studioSidebarEl = document.querySelector('.studio-sidebar');
    var studioChoiceListEl = document.getElementById('studio-choice-list');
    var studioChoiceBtns = Array.prototype.slice.call(document.querySelectorAll('.studio-choice[data-studio]'));
    var studioUpBtn = document.getElementById('studio-tpl-up');
    var studioDownBtn = document.getElementById('studio-tpl-down');
    var studioStepCountEl = document.getElementById('studio-step-count');
    var studioPersonalizerEl = document.getElementById('studio-personalizer');
    var studioPersToggleBtn = document.getElementById('studio-personalize-toggle');
    var studioAccentBtns = Array.prototype.slice.call(document.querySelectorAll('[data-studio-accent]'));
    var studioFontSel = document.getElementById('studio-font-select');
    var studioLayoutSel = document.getElementById('studio-layout-select');
    var studioBrandInp = document.getElementById('studio-brand-input');
    var studioTaglineInp = document.getElementById('studio-tagline-input');
    var studioStepBtns = Array.prototype.slice.call(document.querySelectorAll('[data-studio-step]'));
    var exploreStudioBtn = document.getElementById('explore-site-studio-btn');
    var studioCustom = { editedBrand: false, editedDesc: false };

    function getActiveStudioIdx() {
      for (var i = 0; i < studioChoiceBtns.length; i += 1) {
        if (studioChoiceBtns[i].getAttribute('aria-pressed') === 'true') return i;
      }
      return 0;
    }

    function syncStudioCounter(idx) {
      if (!studioChoiceBtns.length || !studioStepCountEl) return;
      var safe = Math.max(0, Math.min(studioChoiceBtns.length - 1, idx));
      studioStepCountEl.textContent = '0' + (safe + 1) + ' / 0' + studioChoiceBtns.length;
    }

    function stepStudioTemplate(delta, moveFocus) {
      if (!studioChoiceBtns.length) return false;
      var cur = getActiveStudioIdx();
      var next = cur + delta;
      if (next < 0) next = studioChoiceBtns.length - 1;
      if (next >= studioChoiceBtns.length) next = 0;
      studioChoiceBtns[next].click();
      if (moveFocus) {
        try { studioChoiceBtns[next].focus({ preventScroll: true }); } catch (_) {}
      }
      return true;
    }

    if (studioUpBtn) {
      studioUpBtn.addEventListener('click', function () {
        stepStudioTemplate(-1, false);
      });
    }
    if (studioDownBtn) {
      studioDownBtn.addEventListener('click', function () {
        stepStudioTemplate(1, false);
      });
    }
    if (studioChoiceListEl) {
      studioChoiceListEl.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
          ev.preventDefault();
          stepStudioTemplate(1, true);
        } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
          ev.preventDefault();
          stepStudioTemplate(-1, true);
        } else if (ev.key === 'Home') {
          ev.preventDefault();
          if (studioChoiceBtns[0]) studioChoiceBtns[0].click();
        } else if (ev.key === 'End') {
          ev.preventDefault();
          if (studioChoiceBtns.length) studioChoiceBtns[studioChoiceBtns.length - 1].click();
        }
      });
      var lastStudioWheelTs = 0;
      studioChoiceListEl.addEventListener('wheel', function (ev) {
        if (window.innerWidth <= 850 || Math.abs(ev.deltaY) < 12) return;
        var now = Date.now();
        var cur = getActiveStudioIdx();
        var dir = ev.deltaY > 0 ? 1 : -1;
        if ((cur === 0 && dir < 0) || (cur === studioChoiceBtns.length - 1 && dir > 0)) return;
        ev.preventDefault();
        if (now - lastStudioWheelTs < 200) return;
        lastStudioWheelTs = now;
        stepStudioTemplate(dir, false);
      }, { passive: false });
    }
    syncStudioCounter(getActiveStudioIdx());

    function setPersonalizerOpen(open) {
      if (!studioPersonalizerEl || !studioPersToggleBtn) return;
      studioPersonalizerEl.hidden = !open;
      studioPersToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      studioPersToggleBtn.textContent = open ? 'Customize ▴' : 'Customize ▾';
    }

    function setStudioStep(stepKey) {
      studioStepBtns.forEach(function (b) {
        var on = b.getAttribute('data-studio-step') === stepKey;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (studioSidebarEl) studioSidebarEl.classList.toggle('is-highlighted', stepKey === 'template');
      if (sitePreviewEl) sitePreviewEl.classList.toggle('is-highlighted', stepKey === 'preview');
      if (stepKey === 'template') {
        scrollElWithHeader(studioSidebarEl);
        var activeChoice = document.querySelector('.studio-choice[aria-pressed="true"]') || document.querySelector('.studio-choice');
        if (activeChoice) setTimeout(function () { try { activeChoice.focus({ preventScroll: true }); } catch (_) {} }, 220);
      } else if (stepKey === 'personalize') {
        setPersonalizerOpen(true);
        scrollElWithHeader(sitePreviewEl);
        if (studioBrandInp) setTimeout(function () { try { studioBrandInp.focus({ preventScroll: true }); } catch (_) {} }, 220);
      } else if (stepKey === 'preview') {
        scrollElWithHeader(sitePreviewEl);
      }
    }

    if (studioPersToggleBtn) {
      studioPersToggleBtn.addEventListener('click', function () {
        var nextOpen = studioPersonalizerEl ? studioPersonalizerEl.hidden : true;
        setPersonalizerOpen(nextOpen);
      });
    }
    studioStepBtns.forEach(function (b) {
      b.addEventListener('click', function () { setStudioStep(b.getAttribute('data-studio-step')); });
    });
    if (exploreStudioBtn) {
      exploreStudioBtn.setAttribute('aria-pressed', 'false');
      exploreStudioBtn.addEventListener('click', function () {
        exploreStudioBtn.classList.add('is-active');
        exploreStudioBtn.setAttribute('aria-pressed', 'true');
        setStudioStep('preview');
      });
    }
    studioAccentBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var acc = btn.getAttribute('data-studio-accent') || 'ocean';
        if (sitePreviewEl) sitePreviewEl.setAttribute('data-studio-accent', acc);
        studioAccentBtns.forEach(function (x) {
          var on = x === btn;
          x.classList.toggle('is-active', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
    });
    if (studioFontSel) {
      studioFontSel.addEventListener('change', function () {
        if (sitePreviewEl) sitePreviewEl.setAttribute('data-studio-font', studioFontSel.value || 'sans');
      });
    }
    if (studioLayoutSel) {
      studioLayoutSel.addEventListener('change', function () {
        if (sitePreviewEl) sitePreviewEl.setAttribute('data-studio-layout', studioLayoutSel.value || 'split');
      });
    }
    if (studioBrandInp) {
      studioBrandInp.addEventListener('input', function () {
        studioCustom.editedBrand = !!studioBrandInp.value.trim();
        var brandEl = document.getElementById('studio-brand');
        if (brandEl && studioBrandInp.value.trim()) brandEl.textContent = studioBrandInp.value.trim();
      });
    }
    if (studioTaglineInp) {
      studioTaglineInp.addEventListener('input', function () {
        studioCustom.editedDesc = !!studioTaglineInp.value.trim();
        var descEl = document.getElementById('studio-desc');
        if (descEl && studioTaglineInp.value.trim()) descEl.textContent = studioTaglineInp.value.trim();
      });
    }
    window.addEventListener('howdi:studio-template', function (ev) {
      var d = (ev && ev.detail && ev.detail.content) || {};
      var key = (ev && ev.detail && ev.detail.key) || '';
      var matchedIdx = studioChoiceBtns.map(function (b) { return b.getAttribute('data-studio'); }).indexOf(key);
      if (matchedIdx !== -1) syncStudioCounter(matchedIdx);
      var brandEl = document.getElementById('studio-brand');
      var descEl = document.getElementById('studio-desc');
      if (studioCustom.editedBrand && studioBrandInp && studioBrandInp.value.trim() && brandEl) {
        brandEl.textContent = studioBrandInp.value.trim();
      } else if (studioBrandInp && d.brand) {
        studioBrandInp.value = d.brand;
      }
      if (studioCustom.editedDesc && studioTaglineInp && studioTaglineInp.value.trim() && descEl) {
        descEl.textContent = studioTaglineInp.value.trim();
      } else if (studioTaglineInp && d.desc) {
        studioTaglineInp.value = d.desc;
      }
    });

    var collabStepBtns = Array.prototype.slice.call(document.querySelectorAll('[data-collab-step]'));
    var collabDiscPanel = document.getElementById('collab-discovery-panel');
    var exploreCollabBtn = document.getElementById('explore-collab-btn');
    var briefCardEl = document.getElementById('website-brief');
    function handleCollabStep(step, fromExplore) {
      collabStepBtns.forEach(function (b) {
        var on = b.getAttribute('data-collab-step') === step;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (exploreCollabBtn && typeof fromExplore === 'boolean') {
        exploreCollabBtn.classList.toggle('is-active', fromExplore);
        exploreCollabBtn.setAttribute('aria-pressed', fromExplore ? 'true' : 'false');
      }
      var briefCard = briefCardEl;
      var helpSel = document.getElementById('brief-help');
      var ctxBadge = document.getElementById('brief-context-badge');
      var msgInp = document.getElementById('brief-message');
      if (briefCard) briefCard.classList.toggle('is-highlighted', step === 'brief' || step === 'build');
      if (step === 'discover') {
        if (collabDiscPanel) collabDiscPanel.hidden = false;
      } else if (step === 'brief') {
        if (ctxBadge) ctxBadge.textContent = 'Project Brief · Free email inquiry';
        scrollElWithHeader(briefCard);
        if (msgInp) setTimeout(function () { try { msgInp.focus({ preventScroll: true }); } catch (_) {} }, 220);
      } else if (step === 'build') {
        if (helpSel) helpSel.value = 'Both options';
        if (ctxBadge) ctxBadge.textContent = 'Build Together · Collaboration inquiry';
        scrollElWithHeader(briefCard);
        if (msgInp) setTimeout(function () { try { msgInp.focus({ preventScroll: true }); } catch (_) {} }, 220);
      }
    }
    collabStepBtns.forEach(function (b) {
      b.addEventListener('click', function () { handleCollabStep(b.getAttribute('data-collab-step'), false); });
    });
    if (exploreCollabBtn) {
      exploreCollabBtn.setAttribute('aria-pressed', 'false');
      exploreCollabBtn.addEventListener('click', function () {
        if (collabDiscPanel) collabDiscPanel.hidden = false;
        handleCollabStep('brief', true);
      });
    }
  }

  function initPassUseCases() {
    // 11. Interactive 8 HOWDI Pass Use Cases (#where-pass)
    var PASS_USE_CASES = {
      social: {
        badge: 'USE CASE · SOCIAL CONNECTION',
        title: 'Meet & connect in one scan',
        desc: 'Shares your display name, public @username, bio and chosen community circles while phone numbers and email stay strictly private.',
        fields: '@username · Bio · Public Communities',
        features: 'Connect Feed · Trusted Spaces · QR Preview',
        btn: 'Preview Connect Community →',
        tab: 'connect'
      },
      creator: {
        badge: 'USE CASE · CREATOR IDENTITY',
        title: 'Link Vibe stories, portfolio & Shop crafts',
        desc: 'Lets followers discover a creator handle, recent reels, handmade storefront items, and social links on one public card.',
        fields: 'Display Name · @handle · Creator Bio · Shop Link',
        features: 'Vibe Clips · Shop Storefront · Connect',
        btn: 'Open Vibe & Creator Preview →',
        tab: 'vibe'
      },
      networking: {
        badge: 'USE CASE · PROFESSIONAL NETWORKING',
        title: 'Introduce skills & public work cleanly',
        desc: 'Showcases trade categories, approved skills, service availability, and portfolio highlights without leaking private contact numbers.',
        fields: 'Trade / Role Tags · City Circle · Work Portfolio',
        features: 'Work Console · Collaboration Brief · Pass QR',
        btn: 'Preview Work Opportunities →',
        tab: 'work'
      },
      learning: {
        badge: 'USE CASE · LEARNING AND SKILLS',
        title: 'Carry a verifiable Skill Passport',
        desc: 'Displays completed micro-courses and creator badges alongside learning tracks in one public profile.',
        fields: 'Skill Badges · Mentor Credits · Learning Circles',
        features: 'Learn Lessons · Quiz Certificates · Shop Studio',
        btn: 'Open Learn & Earn →',
        tab: 'learn'
      },
      business: {
        badge: 'USE CASE · BUSINESS AND STOREFRONT',
        title: 'Connect buyers directly to your storefront',
        desc: 'Links neighborhood shoppers from a physical card or QR scan straight into your curated Shop catalog and delivery flow.',
        fields: 'Storefront Brand · Catalog Link · Guild Circle',
        features: 'Shop Catalog · Buyer-Seller Sync · Spark Drafts',
        btn: 'Open @kavya_craft Storefront →',
        tab: 'shop'
      },
      community: {
        badge: 'USE CASE · COMMUNITY AND EVENTS',
        title: 'Discover local guilds & neighborhood circles',
        desc: 'Surfaces public event updates, maker guilds, and Kisan or civic interest circles opted in by the member.',
        fields: 'Joined Spaces · Event Notes · @handle',
        features: 'Trusted Spaces · Feed · Messages',
        btn: 'Preview Trusted Spaces →',
        tab: 'myhowdi'
      },
      partnership: {
        badge: 'USE CASE · PARTNERSHIP AND COLLABORATION',
        title: 'Introduce projects & co-build proposals',
        desc: 'Gives partners, designers, and institutions a clear snapshot of what you are building and how to collaborate.',
        fields: 'Project Summary · Collaboration Roles · Public Links',
        features: 'Partner Inquiries · Collaboration Brief · Site Studio',
        btn: 'Go to Partner & Collaboration →',
        sectionId: 'partner'
      },
      school: {
        badge: 'USE CASE · SCHOOL AND COLLEGE',
        title: 'Institution-approved, age-safe identity',
        desc: 'Shows only institution-sanctioned campus tags and supervised classroom circles; minor profiles never appear in open public discovery.',
        fields: 'Institution Tag · Approved Class Circle ONLY (Private details hidden)',
        features: 'School OS · Supervised Classrooms · Strict Privacy Lock',
        btn: 'Open School OS in Learn →',
        tab: 'learn',
        subAction: 'schoolos'
      }
    };
    var activePassCaseKey = 'social';
    var caseCards = Array.prototype.slice.call(document.querySelectorAll('[data-pass-case]'));
    var caseBadge = document.getElementById('pass-case-badge');
    var caseTitle = document.getElementById('pass-case-title');
    var caseDesc = document.getElementById('pass-case-desc');
    var caseFields = document.getElementById('pass-case-fields');
    var caseFeatures = document.getElementById('pass-case-features');
    var caseActionBtn = document.getElementById('pass-case-action-btn');

    function selectPassUseCase(key) {
      var item = PASS_USE_CASES[key] || PASS_USE_CASES.social;
      activePassCaseKey = PASS_USE_CASES[key] ? key : 'social';
      caseCards.forEach(function (c) {
        var on = c.getAttribute('data-pass-case') === activePassCaseKey;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (caseBadge) caseBadge.textContent = item.badge;
      if (caseTitle) caseTitle.textContent = item.title;
      if (caseDesc) caseDesc.textContent = item.desc;
      if (caseFields) caseFields.textContent = item.fields;
      if (caseFeatures) caseFeatures.textContent = item.features;
      if (caseActionBtn) caseActionBtn.textContent = item.btn;
    }

    caseCards.forEach(function (c) {
      c.addEventListener('click', function () {
        selectPassUseCase(c.getAttribute('data-pass-case'));
      });
    });
    if (caseActionBtn) {
      caseActionBtn.addEventListener('click', function () {
        var item = PASS_USE_CASES[activePassCaseKey] || PASS_USE_CASES.social;
        if (item.sectionId) {
          scrollElWithHeader(document.getElementById(item.sectionId));
          return;
        }
        if (item.subAction === 'schoolos') {
          state.learn.subView = 'schoolos';
        }
        switchTab(item.tab || 'connect');
        scrollOnboardingCleanly();
      });
    }
  }

  function initStoryBook() {
    // 12. Founder Story Interactive Book Reader (#our-story) & On-Demand Behind the Screens Rail
    var storyOpenBtn = document.getElementById('story-open-btn');
    var storyCloseBtn = document.getElementById('story-close-btn');
    var storyBookShell = document.getElementById('story-book-shell');
    var storyResourceStatus = document.getElementById('story-resource-status');
    var storyBookPage = document.getElementById('story-book-page');
    var storyProgress = document.getElementById('story-book-progress');
    var storyPagerInd = document.getElementById('story-pager-indicator');
    var storyPrevBtn = document.getElementById('story-prev-btn');
    var storyNextBtn = document.getElementById('story-next-btn');
    var storyTabs = Array.prototype.slice.call(document.querySelectorAll('#our-story [data-story-step]'));
    var storyChapters = Array.prototype.slice.call(document.querySelectorAll('#our-story [data-story-chapter]'));
    var behindWrapper = document.getElementById('story-behind-wrapper');
    var behindOpenBtn = document.getElementById('story-behind-open-btn');
    var behindCloseBtn = document.getElementById('story-behind-close-btn');
    var behindCards = Array.prototype.slice.call(document.querySelectorAll('#behind-rail [data-behind-idx]'));
    var behindPrevBtn = document.getElementById('behind-rail-prev');
    var behindNextBtn = document.getElementById('behind-rail-next');
    var behindStatusEl = document.getElementById('behind-rail-status');
    var activeStoryIdx = 0;
    var activeBehindIdx = 0;

    var STORY_STEP_LABELS = [
      'Chapter 01 / 04 · 2019 — The Beginning',
      'Chapter 02 / 04 · 2021 — The Pause',
      'Chapter 03 / 04 · 2026 — The Comeback',
        'Chapter 04 / 04 · A staged rollout'
    ];
    var BEHIND_LABELS = [
      '01 / 06 · LEARNING',
      '02 / 06 · LATE-NIGHT PROBLEM SOLVING',
      '03 / 06 · TECHNICAL SETBACKS',
      '04 / 06 · PERSISTENCE',
      '05 / 06 · TEAMWORK WITH AI TOOLS',
      '06 / 06 · BUILDING FOR COMMUNITIES'
    ];

    function setActiveStoryStep(idx, moveFocus, animateTurn) {
      if (!storyTabs.length) return;
      var safeIdx = Math.max(0, Math.min(storyTabs.length - 1, idx));
      activeStoryIdx = safeIdx;
      storyTabs.forEach(function (tab, i) {
        var active = i === safeIdx;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.setAttribute('tabindex', active ? '0' : '-1');
        if (active && moveFocus) {
          try { tab.focus({ preventScroll: true }); } catch (_) {}
        }
      });
      storyChapters.forEach(function (ch, i) {
        var active = i === safeIdx;
        ch.hidden = !active;
        ch.classList.toggle('is-active', active);
      });
      if (storyProgress) storyProgress.textContent = STORY_STEP_LABELS[safeIdx] || '';
      if (storyPagerInd) storyPagerInd.textContent = '0' + (safeIdx + 1) + ' / 0' + storyTabs.length;
      if (storyPrevBtn) storyPrevBtn.disabled = safeIdx === 0;
      if (storyNextBtn) storyNextBtn.disabled = safeIdx === storyTabs.length - 1;
      if (animateTurn && storyBookPage && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        storyBookPage.classList.remove('is-turning');
        void storyBookPage.offsetWidth;
        storyBookPage.classList.add('is-turning');
      }
    }

    var pendingStoryOpen = null;

    function setStoryResourceState(message, retry) {
      if (!storyResourceStatus) return;
      storyResourceStatus.hidden = false;
      storyResourceStatus.replaceChildren();
      var status = document.createElement('p');
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      status.setAttribute('aria-atomic', 'true');
      status.textContent = message;
      storyResourceStatus.appendChild(status);
      if (retry) {
        var retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'demo-resource-retry';
        retryBtn.textContent = 'Retry loading story';
        retryBtn.addEventListener('click', function () {
          if (pendingStoryOpen) return;
          if (interactionStylesSettled) {
            openStoryBook(0);
            return;
          }
          retryBtn.setAttribute('aria-disabled', 'true');
          status.textContent = 'Retrying the interactive story…';
          waitForStoryStyles(retryBtn, 0, retryInteractionStyles);
        });
        storyResourceStatus.appendChild(retryBtn);
        return retryBtn;
      }
    }

    function waitForStoryStyles(control, startIdx, loadStyles) {
      control.focus({ preventScroll: true });
      var request = { scrollTop: window.scrollY, startedAt: performance.now() };
      pendingStoryOpen = request;
      loadStyles().then(function (loaded) {
        if (pendingStoryOpen !== request) return;
        pendingStoryOpen = null;
        control.removeAttribute('aria-disabled');

        // A late response must not expand the reader below a user who has moved on.
        if (document.activeElement !== control || Math.abs(window.scrollY - request.scrollTop) > 2) {
          if (storyResourceStatus) storyResourceStatus.hidden = true;
          return;
        }
        if (loaded) {
          // Keep the current view stable after a slow load. A fresh activation
          // opens the reader once the user is ready to move into it.
          if (performance.now() - request.startedAt >= 350) {
            if (control !== storyOpenBtn) control.textContent = 'Read Our Story';
            var status = storyResourceStatus && storyResourceStatus.querySelector('[role="status"]');
            if (status) status.textContent = 'The story is ready to open.';
            return;
          }
          openStoryBook(startIdx);
        } else {
          var retryBtn = setStoryResourceState('The interactive story could not load. Check your connection and try again.', true);
          if (control !== storyOpenBtn && retryBtn) retryBtn.focus({ preventScroll: true });
        }
      });
    }

    function openStoryBook(startIdx) {
      if (!storyBookShell) return;
      if (!interactionStylesSettled) {
        if (interactionStylesFailed) {
          setStoryResourceState('The interactive story could not load. Check your connection and try again.', true);
          return;
        }
        setStoryResourceState('Loading the interactive story…', false);
        waitForStoryStyles(storyOpenBtn, startIdx, loadInteractionStyles);
        return;
      }
      if (storyResourceStatus) storyResourceStatus.hidden = true;
      storyBookShell.hidden = false;
      if (storyOpenBtn) storyOpenBtn.setAttribute('aria-expanded', 'true');
      setActiveStoryStep(typeof startIdx === 'number' ? startIdx : 0, true, true);
      scrollElWithHeader(storyTabs[activeStoryIdx] || storyBookShell, true);
    }

    function closeStoryBook() {
      if (behindWrapper) behindWrapper.hidden = true;
      if (behindOpenBtn) behindOpenBtn.setAttribute('aria-expanded', 'false');
      if (storyBookShell) storyBookShell.hidden = true;
      if (storyOpenBtn) {
        storyOpenBtn.setAttribute('aria-expanded', 'false');
        storyOpenBtn.focus({ preventScroll: true });
        scrollElWithHeader(storyOpenBtn, true);
      }
    }

    function setActiveBehindCard(idx, shouldScroll) {
      if (!behindCards.length) return;
      var safeIdx = ((idx % behindCards.length) + behindCards.length) % behindCards.length;
      activeBehindIdx = safeIdx;
      behindCards.forEach(function (card, i) {
        var on = i === safeIdx;
        card.classList.toggle('is-active', on);
        card.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on && shouldScroll) {
          try { card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' }); } catch (_) {}
        }
      });
      if (behindStatusEl) behindStatusEl.textContent = BEHIND_LABELS[safeIdx] || '';
    }

    if (storyBookShell) storyBookShell.hidden = true;
    if (behindWrapper) behindWrapper.hidden = true;
    setActiveStoryStep(0, false, false);
    setActiveBehindCard(0, false);

    if (storyOpenBtn) {
      storyOpenBtn.addEventListener('click', function () {
        if (storyBookShell && !storyBookShell.hidden) {
          var activeTab = storyTabs[activeStoryIdx];
          if (activeTab) activeTab.focus({ preventScroll: true });
          scrollElWithHeader(activeTab || storyBookShell, true);
        } else {
          openStoryBook(0);
        }
      });
    }
    if (storyCloseBtn) {
      storyCloseBtn.addEventListener('click', closeStoryBook);
    }
    if (storyBookShell) {
      storyBookShell.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        closeStoryBook();
      });
    }
    if (storyPrevBtn) {
      storyPrevBtn.addEventListener('click', function () {
        setActiveStoryStep(activeStoryIdx - 1, false, true);
        if (storyPrevBtn.disabled && storyNextBtn) storyNextBtn.focus();
      });
    }
    if (storyNextBtn) {
      storyNextBtn.addEventListener('click', function () {
        setActiveStoryStep(activeStoryIdx + 1, false, true);
        if (storyNextBtn.disabled && storyPrevBtn) storyPrevBtn.focus();
      });
    }
    storyTabs.forEach(function (tab, idx) {
      tab.addEventListener('click', function () {
        setActiveStoryStep(idx, false, true);
      });
      tab.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
          ev.preventDefault();
          setActiveStoryStep(Math.min(storyTabs.length - 1, idx + 1), true, true);
        } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
          ev.preventDefault();
          setActiveStoryStep(Math.max(0, idx - 1), true, true);
        } else if (ev.key === 'Home') {
          ev.preventDefault();
          setActiveStoryStep(0, true, true);
        } else if (ev.key === 'End') {
          ev.preventDefault();
          setActiveStoryStep(storyTabs.length - 1, true, true);
        }
      });
    });

    if (behindOpenBtn && behindWrapper) {
      behindOpenBtn.addEventListener('click', function () {
        var opening = behindWrapper.hidden;
        behindWrapper.hidden = !opening;
        behindOpenBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
        if (opening) {
          setActiveBehindCard(0, false);
          scrollElWithHeader(behindWrapper);
        }
      });
    }
    if (behindCloseBtn && behindWrapper) {
      behindCloseBtn.addEventListener('click', function () {
        behindWrapper.hidden = true;
        if (behindOpenBtn) {
          behindOpenBtn.setAttribute('aria-expanded', 'false');
          try { behindOpenBtn.focus({ preventScroll: true }); } catch (_) {}
        }
      });
    }
    behindCards.forEach(function (card, idx) {
      card.addEventListener('click', function () {
        setActiveBehindCard(idx, true);
      });
    });
    if (behindPrevBtn) {
      behindPrevBtn.addEventListener('click', function () {
        setActiveBehindCard(activeBehindIdx - 1, true);
      });
    }
    if (behindNextBtn) {
      behindNextBtn.addEventListener('click', function () {
        setActiveBehindCard(activeBehindIdx + 1, true);
      });
    }
  }

  function resolvePillarFromLocation() {
    var allowed = { home: 1, connect: 1, vibe: 1, shop: 1, spark: 1, move: 1, work: 1, learn: 1, myhowdi: 1 };
    var rawHash = (window.location.hash || '').replace(/^#/, '').toLowerCase();
    if (rawHash.indexOf('pillar-') === 0) {
      var fromHash = rawHash.replace('pillar-', '');
      if (allowed[fromHash]) return fromHash;
    }
    try {
      var params = new URLSearchParams(window.location.search || '');
      var qPillar = (params.get('pillar') || '').toLowerCase();
      if (allowed[qPillar]) return qPillar;
    } catch (_) {}
    return '';
  }

  function jumpToDeepLinkedPillar(instantScroll) {
    var deep = resolvePillarFromLocation();
    if (!deep) return false;
    var rendered = switchTab(deep);
    var gallery = document.getElementById('onboarding') || document.querySelector('.demo-gallery');
    if (gallery) {
      var attempts = 0;
      var alignScroll = function () {
        var header = document.querySelector('.topnav');
        var navOffset = header ? header.getBoundingClientRect().height + 12 : 84;
        var targetTop = Math.max(0, gallery.getBoundingClientRect().top + window.scrollY - navOffset);
        try {
          window.scrollTo({ top: targetTop, behavior: instantScroll ? 'instant' : 'smooth' });
        } catch (_) {
          window.scrollTo(0, targetTop);
        }
        if (instantScroll && attempts < 5) {
          attempts += 1;
          requestAnimationFrame(function () {
            var delta = gallery.getBoundingClientRect().top - navOffset;
            if (Math.abs(delta) > 2) window.scrollBy(0, delta);
            if (attempts < 5) requestAnimationFrame(alignScroll);
          });
        }
      };
      Promise.resolve(rendered).then(function () { requestAnimationFrame(alignScroll); }, function () { requestAnimationFrame(alignScroll); });
    }
    return true;
  }

  function init() {
    var gallery = document.querySelector('.demo-gallery');
    if (gallery) {
      gallery.addEventListener('click', handleGlobalClick);
      gallery.addEventListener('input', handleGlobalInput);
      gallery.addEventListener('change', handleGlobalChange);
      gallery.addEventListener('submit', handleGlobalSubmit);
    }

    wirePageFormsAndHero();
    if (!jumpToDeepLinkedPillar(true)) {
      activateNear('onboarding', function () {
        var panel = document.getElementById('demo-panel-' + state.activeTab);
        if (panel && !panel.querySelector('.howdi-dock-v2')) switchTab(state.activeTab);
      });
    }
    window.addEventListener('hashchange', function () {
      jumpToDeepLinkedPillar(false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

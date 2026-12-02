/* HOWDI Phase 1 Interactive Experience (Home -> Connect -> Shop, then Learn -> First Shop Sale) */
/* Strict local demo state only. MONEY_DISABLED = true. No backend API writes or internal IDs. */
(() => {
  'use strict';

  const MONEY_DISABLED = true;

  const INITIAL_PRODUCTS = [
    {
      id: 'prod-kavya-tote',
      title: 'Sunburst Crochet Tote',
      category: 'Crochet',
      makerName: 'Kavya',
      makerHandle: '@kavya_craft',
      makerBio: 'Handmade cotton crochet bags & home accents · Fictional seller',
      price: 790,
      variants: ['Ochre Sunburst', 'Indigo Trim', 'Natural Cotton'],
      art: 'crochet-tote',
      desc: 'Hand-crocheted everyday cotton tote with reinforced handles. Sample listing linked from Connect.',
    },
    {
      id: 'prod-indigo-tote',
      title: 'Indigo Day Tote',
      category: 'Bags',
      makerName: 'Kavya',
      makerHandle: '@kavya_craft',
      makerBio: 'Handmade cotton crochet bags & home accents · Fictional seller',
      price: 640,
      variants: ['Deep Indigo', 'Sky Stripe'],
      art: 'tote',
      desc: 'Woven cotton tote built for market runs and books.',
    },
    {
      id: 'prod-cloud-cup',
      title: 'Cloudline Ceramic Cup',
      category: 'Home & Craft',
      makerName: 'Nitin',
      makerHandle: '@nitin_demo',
      makerBio: 'Small-batch wheel-thrown stoneware · Fictional creator',
      price: 420,
      variants: ['Mist Blue', 'Chalk White'],
      art: 'cup',
      desc: 'Matte glazed stoneware mug shaped in small studio runs.',
    },
    {
      id: 'prod-market-basket',
      title: 'Market-Day Basket',
      category: 'Home & Craft',
      makerName: 'Aviana',
      makerHandle: '@aviana_demo',
      makerBio: 'Woven natural-fibre storage baskets · Fictional maker',
      price: 560,
      variants: ['Warm Reed', 'Two-Tone'],
      art: 'basket',
      desc: 'Sturdy hand-plaited basket for produce or craft yarn.',
    },
  ];

  const INITIAL_POSTS = [
    {
      id: 'post-kavya-1',
      authorName: 'Kavya',
      handle: '@kavya_craft',
      role: 'Crochet Seller (Demo)',
      avatar: 'KV',
      tone: 'coral',
      time: '12m ago',
      copy: 'Just finished three Sunburst Crochet Totes with soft cotton yarn. Tap below to inspect variants in Shop!',
      productId: 'prod-kavya-tote',
      likes: 18,
      liked: false,
      comments: [
        { handle: '@asha_demo', text: 'The Ochre Sunburst weave looks so neat!' },
        { handle: '@meera_makes', text: 'Saving this stitch inspiration for my crochet lesson.' },
      ],
    },
    {
      id: 'post-aviana-1',
      authorName: 'Aviana',
      handle: '@aviana_demo',
      role: 'Community Host (Demo)',
      avatar: 'AV',
      tone: 'lilac',
      time: '45m ago',
      copy: 'Weekend Neighbourhood Craft Circle starts Saturday 4 PM. Bring a work-in-progress or say hello!',
      productId: null,
      likes: 11,
      liked: false,
      comments: [{ handle: '@bhaskar_demo', text: 'Count me in — bringing sketches.' }],
    },
    {
      id: 'post-nitin-1',
      authorName: 'Nitin',
      handle: '@nitin_demo',
      role: 'Maker (Demo)',
      avatar: 'NT',
      tone: 'blue',
      time: '2h ago',
      copy: 'Fresh kiln batch of Cloudline Ceramic Cups cooled overnight. Demo stock listed for preview.',
      productId: 'prod-cloud-cup',
      likes: 9,
      liked: false,
      comments: [{ handle: '@adbyte_demo', text: 'Mist Blue glaze turned out crisp.' }],
    },
  ];

  const INITIAL_STORIES = [
    { handle: '@kavya_craft', name: 'Kavya', title: 'Packing tote orders', note: 'Double-checking cotton straps before dispatch (demo).' },
    { handle: '@meera_makes', name: 'Meera', title: 'Day 3 Crochet Practice', note: 'Practicing circular coaster stitches in Learn & Earn.' },
    { handle: '@aviana_demo', name: 'Aviana', title: 'Craft Circle Prep', note: 'Setting up community tables for Saturday meetup.' },
    { handle: '@bhaskar_demo', name: 'Bhaskar Riaz', title: 'HOWDI Field Notes', note: 'Testing the 6-pillar cross-flow preview.' },
    { handle: '@adbyte_demo', name: 'Adbyte', title: 'Creator Tools', note: 'Exploring craft discovery across Connect and Shop.' },
  ];

  const INITIAL_THREADS = {
    '@kavya_craft': [
      { from: 'them', text: 'Hi @asha_demo! Ochre Sunburst and Indigo Trim are both in my sample Shop shelf.' },
      { from: 'me', text: 'Thanks @kavya_craft — heading to Shop to pick a variant.' },
    ],
    '@meera_makes': [
      { from: 'them', text: 'Just started the Crochet Foundations lesson in Learn!' },
    ],
    '@aviana_demo': [
      { from: 'them', text: 'See you at the Neighbourhood Craft Circle this weekend.' },
    ],
  };

  const CONNECT_DESTINATIONS = {
    Feed: 'Live community stream with fictional profiles and Shop links.',
    Messages: 'Direct demo chats with @kavya_craft, @meera_makes, and @aviana_demo.',
    Live: 'Preview schedule: Crochet Q&A with @kavya_craft (Sat 5 PM IST). Live stream disabled.',
    Spaces: '2 sample spaces: Neighbourhood Craft Circle · Local Sellers Corner.',
    Podcasts: 'Episode 12 (Preview): Makers Turning Hobbies Into Everyday Income.',
    Communities: '3 sample communities: Crochet Circle · Hyderabad Makers · Zero-Waste Craft.',
    Channels: 'HOWDI Makers Digest · Weekly craft & learning highlights (fictional).',
    Groups: 'Weekend Craft Meetup Group · 24 fictional members.',
    Stories: 'Tap any @handle story pill above to step through sample updates.',
    Vibe: 'Full-frame vertical showcase demo (see Vibe Video tab).',
    News: 'Community bulletin: Handmade crochet showcase opens in Shop demo.',
    'Global Trending Videos': 'Sample reels from @aviana_demo & @kavya_craft (CSS preview only).',
  };

  function createInitialState() {
    return {
      activeTab: 'home',
      homeFeaturePillar: 'Connect',
      connectDestination: 'Feed',
      connectPlusOpen: false,
      connectComposer: null, // 'post' | 'story' | null
      selectedStoryHandle: null,
      selectedProfileHandle: null,
      activeChatHandle: '@kavya_craft',
      posts: INITIAL_POSTS.map((p) => ({ ...p, comments: p.comments.map((c) => ({ ...c })) })),
      stories: INITIAL_STORIES.map((s) => ({ ...s })),
      threads: JSON.parse(JSON.stringify(INITIAL_THREADS)),
      products: INITIAL_PRODUCTS.map((p) => ({ ...p, variants: [...p.variants] })),
      shopCategory: 'All',
      shopSearch: '',
      selectedProductId: 'prod-kavya-tote',
      selectedVariant: 'Ochre Sunburst',
      selectedQty: 1,
      shopSubView: 'browse', // 'browse' | 'detail' | 'bag' | 'orders'
      orderPersona: 'customer', // 'customer' | 'seller'
      bag: [],
      orders: [],
      learnLessons: [false, false, false],
      learnLiveRsvp: false,
      meeraDraft: {
        title: 'Terracotta Crochet Coaster Set',
        variant: 'Set of 4 · Terracotta',
        price: 350,
        submitted: false,
        approved: false,
      },
      activity: [
        { id: 'act-init', text: 'Demo session ready as @asha_demo (local only · MONEY_DISABLED=true).', tab: 'connect' },
      ],
    };
  }

  let state = createInitialState();

  function addActivity(text, tab) {
    state.activity.unshift({ id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, tab });
    if (state.activity.length > 6) state.activity.length = 6;
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const child of Array.isArray(children) ? children : [children]) {
      if (child !== null && child !== undefined) {
        node.append(typeof child === 'string' ? document.createTextNode(child) : child);
      }
    }
    return node;
  }

  function productArtSvg(kind) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 120 72');
    svg.setAttribute('width', '72');
    svg.setAttribute('height', '46');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('fill', 'currentColor');
    if (kind === 'cup') {
      path.setAttribute('d', 'M36 16h44l-5 44a10 10 0 0 1-10 9H51a10 10 0 0 1-10-9zm42 9h9a10 10 0 0 1 0 20h-7');
    } else if (kind === 'basket') {
      path.setAttribute('d', 'M28 30h64l-7 34H35z M41 31c2-20 36-20 38 0');
    } else if (kind === 'coasters') {
      path.setAttribute('d', 'M45 36a20 20 0 1 0 0.1 0zm30 2a18 18 0 1 0 0.1 0z');
    } else {
      path.setAttribute('d', 'M38 28v-7a22 22 0 0 1 44 0v7 M28 28h64l-6 38H34z');
    }
    svg.append(path);
    return svg;
  }

  function renderDock(activePillar) {
    const pillars = [
      ['Connect', '♡', 'connect'],
      ['Shop', '▢', 'shop'],
      ['Spark', '✦', 'spark'],
      ['Move', '➤', 'home'],
      ['Work', '⌘', 'work'],
      ['Learn', '⌂', 'learn'],
    ];
    return el('nav', { class: 'demo-dock-6', 'aria-label': 'HOWDI canonical six-pillar dock' }, pillars.map(([label, icon, target]) =>
      el('button', {
        type: 'button',
        class: `demo-dock-btn${label === 'Spark' ? ' is-spark' : ''}${activePillar === label ? ' is-active' : ''}`,
        'aria-current': activePillar === label ? 'page' : null,
        onClick: () => {
          if (label === 'Move') {
            state.homeFeaturePillar = 'Move';
            switchGalleryTab('home');
          } else {
            switchGalleryTab(target);
          }
        },
      }, [el('span', { 'aria-hidden': 'true', text: icon }), el('span', { text: label })])
    ));
  }

  function renderTopBar(sectionTitle, rightNode) {
    return el('div', { class: 'screen-topline' }, [
      el('button', {
        type: 'button',
        class: 'screen-brand-btn',
        'aria-label': 'HOWDI Home',
        onClick: () => switchGalleryTab('home'),
      }, [
        el('span', { class: 'screen-logo', text: 'H' }),
        el('span', { text: sectionTitle ? `HOWDI · ${sectionTitle}` : 'HOWDI' }),
      ]),
      rightNode || el('span', { class: 'screen-user', text: '@asha_demo · demo' }),
    ]);
  }

  function switchGalleryTab(tabKey) {
    state.activeTab = tabKey;
    const root = document.querySelector('[data-demo-gallery]');
    if (!root) return;
    const tabs = [...root.querySelectorAll('[data-demo-tab]')];
    const panels = [...root.querySelectorAll('[data-demo-panel]')];
    tabs.forEach((t) => {
      const on = t.dataset.demoTab === tabKey;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    panels.forEach((p) => {
      p.hidden = p.dataset.demoPanel !== tabKey;
    });
    renderAll();
  }

  function renderHomePanel() {
    const host = document.getElementById('demo-panel-home');
    if (!host) return;
    const screen = host.querySelector('.demo-screen');
    if (!screen) return;

    const bagCount = state.bag.reduce((sum, item) => sum + item.qty, 0);
    const doneLessons = state.learnLessons.filter(Boolean).length;
    const latestOrder = state.orders[0] || null;

    const wrap = el('div', { class: 'screen-inner p1-wrap' }, [
      el('div', { class: 'p1-row-between' }, [
        el('div', {}, [
          el('div', { class: 'screen-eyebrow', text: 'HOME · PERSONALIZED DEMO' }),
          el('h3', { text: 'Good morning, Asha.' }),
        ]),
        el('button', {
          type: 'button',
          class: 'p1-btn',
          id: 'p1-home-reset',
          onClick: () => {
            state = createInitialState();
            switchGalleryTab('home');
          },
        }, 'Reset demo'),
      ]),
      el('p', { class: 'p1-muted', text: 'Open Connect, Shop, or Learn below — every action updates your Home activity immediately (local demo only).' }),

      el('div', { class: 'p1-chip-row', role: 'group', 'aria-label': 'Quick jump across Phase 1 pillars' }, [
        el('button', { type: 'button', class: 'p1-btn is-primary', onClick: () => switchGalleryTab('connect') }, 'Open Connect →'),
        el('button', { type: 'button', class: 'p1-btn', onClick: () => switchGalleryTab('shop') }, `Open Shop (${bagCount} in bag) →`),
        el('button', { type: 'button', class: 'p1-btn', onClick: () => switchGalleryTab('learn') }, `Open Learn (${doneLessons}/3) →`),
      ]),

      el('div', { class: 'p1-card-soft' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: 'Your six pillars' }),
          el('span', { class: 'p1-badge', text: `Spark centered · ${state.homeFeaturePillar}` }),
        ]),
        el('div', { class: 'home-pillar-grid', role: 'group', 'aria-label': 'Explore the six HOWDI pillars in this local demo' },
          [
            ['Connect', '♡', 'connect'],
            ['Shop', '▢', 'shop'],
            ['Spark', '✦', 'spark'],
            ['Move', '➤', 'home'],
            ['Work', '⌘', 'work'],
            ['Learn', '⌂', 'learn'],
          ].map(([name, ico, target]) => el('button', {
            type: 'button',
            class: `home-pillar${state.homeFeaturePillar === name ? ' is-selected' : ''}`,
            'aria-pressed': String(state.homeFeaturePillar === name),
            onClick: () => {
              state.homeFeaturePillar = name;
              if (name === 'Move') renderAll();
              else switchGalleryTab(target);
            },
          }, [el('span', { text: ico }), name]))
        ),
        state.homeFeaturePillar === 'Move'
          ? el('p', { class: 'p1-muted', text: 'Move paired rider/passenger demo is scheduled for Phase 2. Preview remains non-booking.' })
          : null,
      ]),

      latestOrder ? el('div', { class: 'p1-card' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: `Latest Shop order · ${latestOrder.orderId}` }),
          el('span', { class: `p1-badge ${latestOrder.status === 'Delivered' ? 'is-ok' : ''}`, text: latestOrder.status }),
        ]),
        el('p', { class: 'p1-muted', text: `${latestOrder.title} (${latestOrder.variant}) × ${latestOrder.qty} · ₹${latestOrder.totalPrice} · Seller ${latestOrder.sellerHandle}` }),
        el('button', {
          type: 'button',
          class: 'p1-link',
          onClick: () => {
            state.shopSubView = 'orders';
            switchGalleryTab('shop');
          },
        }, 'Inspect shared buyer & seller order →'),
      ]) : null,

      el('div', { class: 'p1-card' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: 'Recent activity on your demo' }),
          el('span', { class: 'p1-badge is-warn', text: 'MONEY_DISABLED=true' }),
        ]),
        el('div', { class: 'p1-activity-list', id: 'p1-home-activity' }, state.activity.map((item) =>
          el('div', { class: 'p1-activity-item' }, [
            el('span', { text: item.text }),
            el('button', { type: 'button', class: 'p1-link', onClick: () => switchGalleryTab(item.tab) }, 'View'),
          ])
        )),
      ]),
    ]);

    screen.replaceChildren(
      renderTopBar('HOME'),
      wrap,
      renderDock(null)
    );
  }

  function renderConnectPanel() {
    const host = document.getElementById('demo-panel-connect');
    if (!host) return;
    const screen = host.querySelector('.demo-screen');
    if (!screen) return;

    const topRight = el('div', { style: 'display:flex;align-items:center;gap:6px;' }, [
      el('span', { class: 'screen-user', text: state.connectDestination }),
      el('button', {
        type: 'button',
        class: 'p1-plus-btn',
        id: 'p1-connect-plus',
        'aria-expanded': String(state.connectPlusOpen),
        onClick: () => {
          state.connectPlusOpen = !state.connectPlusOpen;
          renderConnectPanel();
        },
      }, '+'),
    ]);

    const plusSheet = state.connectPlusOpen ? el('div', { class: 'p1-plus-sheet', id: 'p1-plus-sheet', role: 'region', 'aria-label': 'Connect actions and destinations' }, [
      el('div', { class: 'p1-plus-group-label', text: 'Create (Actions)' }),
      el('div', { class: 'p1-chip-row' }, [
        ['New Post', () => { state.connectComposer = 'post'; state.connectDestination = 'Feed'; state.connectPlusOpen = false; }],
        ['New Story', () => { state.connectComposer = 'story'; state.connectDestination = 'Feed'; state.connectPlusOpen = false; }],
        ['Vibe Preview', () => { state.connectPlusOpen = false; switchGalleryTab('vibe'); }],
        ['New Message', () => { state.connectDestination = 'Messages'; state.connectPlusOpen = false; }],
      ].map(([label, handler]) => el('button', { type: 'button', class: 'p1-btn is-primary', onClick: () => { handler(); renderConnectPanel(); } }, label))),
      el('div', { class: 'p1-plus-group-label', text: 'Destinations (Explore Connect)' }),
      el('div', { class: 'p1-chip-row' }, Object.keys(CONNECT_DESTINATIONS).map((dest) =>
        el('button', {
          type: 'button',
          class: `p1-chip${state.connectDestination === dest ? ' is-selected' : ''}`,
          'aria-pressed': String(state.connectDestination === dest),
          onClick: () => {
            if (dest === 'Vibe') {
              state.connectPlusOpen = false;
              switchGalleryTab('vibe');
              return;
            }
            state.connectDestination = dest;
            state.connectPlusOpen = false;
            addActivity(`Opened Connect → ${dest}.`, 'connect');
            renderConnectPanel();
          },
        }, dest)
      )),
    ]) : null;

    const selectedProfile = state.selectedProfileHandle
      ? (() => {
        const isKavya = state.selectedProfileHandle === '@kavya_craft';
        const isMeera = state.selectedProfileHandle === '@meera_makes';
        return el('div', { class: 'p1-card-soft', id: 'p1-connect-profile-card' }, [
          el('div', { class: 'p1-row-between' }, [
            el('strong', { text: `${state.selectedProfileHandle} · Fictional profile` }),
            el('button', { type: 'button', class: 'p1-link', onClick: () => { state.selectedProfileHandle = null; renderConnectPanel(); } }, 'Close'),
          ]),
          el('p', { class: 'p1-muted', text: isKavya ? 'Kavya · Handmade crochet artist & verified demo seller.' : isMeera ? 'Meera · Learning crochet in Learn & Earn to launch her first Shop product.' : 'Fictional HOWDI community profile. Public @username only.' }),
          el('div', { class: 'p1-chip-row' }, [
            (isKavya || (isMeera && state.meeraDraft.approved)) ? el('button', {
              type: 'button',
              class: 'p1-btn is-primary',
              onClick: () => {
                const targetProd = state.products.find((pr) => pr.makerHandle === state.selectedProfileHandle);
                if (targetProd) {
                  state.selectedProductId = targetProd.id;
                  state.selectedVariant = targetProd.variants[0];
                  state.shopSubView = 'detail';
                }
                switchGalleryTab('shop');
              },
            }, 'Open Shop storefront →') : null,
            el('button', {
              type: 'button',
              class: 'p1-btn',
              onClick: () => {
                if (state.threads[state.selectedProfileHandle]) state.activeChatHandle = state.selectedProfileHandle;
                state.connectDestination = 'Messages';
                state.selectedProfileHandle = null;
                renderConnectPanel();
              },
            }, 'Message'),
          ]),
        ]);
      })()
      : null;

    const selectedStory = state.selectedStoryHandle
      ? (() => {
        const s = state.stories.find((x) => x.handle === state.selectedStoryHandle);
        if (!s) return null;
        return el('div', { class: 'p1-card-soft', id: 'p1-story-viewer' }, [
          el('div', { class: 'p1-row-between' }, [
            el('strong', { text: `${s.name} (${s.handle}) · Story` }),
            el('button', { type: 'button', class: 'p1-link', onClick: () => { state.selectedStoryHandle = null; renderConnectPanel(); } }, 'Close'),
          ]),
          el('p', { style: 'margin:0;font-weight:650;', text: s.title }),
          el('p', { class: 'p1-muted', text: s.note }),
        ]);
      })()
      : null;

    let bodyNode;
    if (state.connectDestination === 'Messages') {
      const chatHandles = Object.keys(state.threads);
      const msgs = state.threads[state.activeChatHandle] || [];
      const inputId = 'p1-chat-input';
      bodyNode = el('div', { class: 'p1-card' }, [
        el('div', { class: 'p1-chip-row' }, chatHandles.map((h) =>
          el('button', {
            type: 'button',
            class: `p1-chip${state.activeChatHandle === h ? ' is-selected' : ''}`,
            onClick: () => { state.activeChatHandle = h; renderConnectPanel(); },
          }, h)
        )),
        el('div', { class: 'chat-demo-thread', id: 'p1-chat-thread' }, msgs.map((m) =>
          el('div', { class: `chat-bubble ${m.from === 'me' ? 'mine' : 'theirs'}`, text: m.text })
        )),
        el('form', {
          class: 'chat-demo-composer',
          onSubmit: (e) => {
            e.preventDefault();
            const inp = document.getElementById(inputId);
            const val = inp ? inp.value.trim() : '';
            if (!val) return;
            state.threads[state.activeChatHandle].push({ from: 'me', text: val });
            addActivity(`Messaged ${state.activeChatHandle} in Connect.`, 'connect');
            renderConnectPanel();
          },
        }, [
          el('label', { class: 'sr-only', for: inputId, text: 'Write a demo message' }),
          el('input', { id: inputId, class: 'p1-input', maxlength: '140', placeholder: `Message ${state.activeChatHandle}…`, required: true }),
          el('button', { type: 'submit', class: 'p1-btn is-primary', text: 'Send' }),
        ]),
      ]);
    } else if (state.connectDestination !== 'Feed') {
      bodyNode = el('div', { class: 'p1-card', id: 'p1-connect-dest-card' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: state.connectDestination }),
          el('button', { type: 'button', class: 'p1-link', onClick: () => { state.connectDestination = 'Feed'; renderConnectPanel(); } }, '← Back to Feed'),
        ]),
        el('p', { class: 'p1-muted', text: CONNECT_DESTINATIONS[state.connectDestination] }),
        el('span', { class: 'p1-badge', text: 'Fictional preview destination · local only' }),
      ]);
    } else {
      const composerNode = state.connectComposer === 'post'
        ? el('form', {
          class: 'p1-card-soft',
          onSubmit: (e) => {
            e.preventDefault();
            const inp = document.getElementById('p1-new-post-text');
            const val = inp ? inp.value.trim() : '';
            if (!val) return;
            state.posts.unshift({
              id: `post-${Date.now()}`,
              authorName: 'Asha',
              handle: '@asha_demo',
              role: 'Shopper (You · Demo)',
              avatar: 'AS',
              tone: 'blue',
              time: 'Just now',
              copy: val,
              productId: null,
              likes: 1,
              liked: true,
              comments: [],
            });
            state.connectComposer = null;
            addActivity('Shared a new Connect post as @asha_demo.', 'connect');
            renderConnectPanel();
          },
        }, [
          el('strong', { text: 'Create a Connect post (@asha_demo)' }),
          el('input', { id: 'p1-new-post-text', class: 'p1-input', maxlength: '180', placeholder: 'Share a demo post with your circle…', required: true }),
          el('div', { class: 'p1-chip-row' }, [
            el('button', { type: 'submit', class: 'p1-btn is-primary', text: 'Post locally' }),
            el('button', { type: 'button', class: 'p1-btn', text: 'Cancel', onClick: () => { state.connectComposer = null; renderConnectPanel(); } }),
          ]),
        ])
        : state.connectComposer === 'story'
          ? el('form', {
            class: 'p1-card-soft',
            onSubmit: (e) => {
              e.preventDefault();
              const inp = document.getElementById('p1-new-story-text');
              const val = inp ? inp.value.trim() : '';
              if (!val) return;
              state.stories.unshift({ handle: '@asha_demo', name: 'Asha', title: 'New demo story', note: val });
              state.selectedStoryHandle = '@asha_demo';
              state.connectComposer = null;
              addActivity('Added a Connect story under @asha_demo.', 'connect');
              renderConnectPanel();
            },
          }, [
            el('strong', { text: 'Create a Story (@asha_demo)' }),
            el('input', { id: 'p1-new-story-text', class: 'p1-input', maxlength: '120', placeholder: 'Write a quick story caption…', required: true }),
            el('div', { class: 'p1-chip-row' }, [
              el('button', { type: 'submit', class: 'p1-btn is-primary', text: 'Add story' }),
              el('button', { type: 'button', class: 'p1-btn', text: 'Cancel', onClick: () => { state.connectComposer = null; renderConnectPanel(); } }),
            ]),
          ])
          : null;

      bodyNode = el('div', { class: 'p1-wrap' }, [
        composerNode,
        ...state.posts.map((post) => {
          const linkedProd = post.productId ? state.products.find((pr) => pr.id === post.productId) : null;
          const replyId = `reply-${post.id}`;
          return el('article', { class: 'demo-post', 'data-post-id': post.id }, [
            el('div', { class: 'demo-post-author' }, [
              el('span', { class: `demo-avatar ${post.tone}`, text: post.avatar }),
              el('span', {}, [
                el('strong', { text: post.authorName }),
                ' ',
                el('button', {
                  type: 'button',
                  class: 'p1-link',
                  onClick: () => { state.selectedProfileHandle = post.handle; renderConnectPanel(); },
                }, post.handle),
                el('small', { style: 'display:block;', text: `${post.role} · ${post.time}` }),
              ]),
            ]),
            el('p', { class: 'demo-post-copy', text: post.copy }),
            linkedProd ? el('div', { class: 'p1-shop-embed' }, [
              el('div', {}, [
                el('strong', { style: 'display:block;font-size:.85rem;', text: linkedProd.title }),
                el('small', { class: 'p1-muted', text: `₹${linkedProd.price} · by ${linkedProd.makerHandle} · Shop listing` }),
              ]),
              el('button', {
                type: 'button',
                class: 'p1-btn is-primary',
                'data-open-shop-product': linkedProd.id,
                onClick: () => {
                  state.selectedProductId = linkedProd.id;
                  state.selectedVariant = linkedProd.variants[0];
                  state.selectedQty = 1;
                  state.shopSubView = 'detail';
                  addActivity(`Opened ${linkedProd.title} from ${post.handle}'s Connect post.`, 'shop');
                  switchGalleryTab('shop');
                },
              }, 'View in Shop →'),
            ]) : null,
            el('div', { class: 'demo-post-actions' }, [
              el('button', {
                type: 'button',
                class: 'demo-reaction',
                'aria-pressed': String(post.liked),
                onClick: () => {
                  post.liked = !post.liked;
                  post.likes += post.liked ? 1 : -1;
                  if (post.liked) addActivity(`Liked ${post.handle}'s post in Connect.`, 'connect');
                  renderConnectPanel();
                },
              }, `${post.liked ? '♥' : '♡'} ${post.likes}`),
              el('span', { class: 'p1-muted', text: `${post.comments.length} replies` }),
            ]),
            post.comments.length ? el('div', { class: 'demo-comments' }, post.comments.map((c) =>
              el('div', { class: 'demo-comment-row' }, [
                el('div', {}, [
                  el('strong', { text: c.handle }),
                  el('p', { text: c.text }),
                ]),
              ])
            )) : null,
            el('form', {
              class: 'chat-demo-composer',
              onSubmit: (e) => {
                e.preventDefault();
                const inp = document.getElementById(replyId);
                const val = inp ? inp.value.trim() : '';
                if (!val) return;
                post.comments.push({ handle: '@asha_demo', text: val });
                addActivity(`Replied to ${post.handle} in Connect.`, 'connect');
                renderConnectPanel();
              },
            }, [
              el('label', { class: 'sr-only', for: replyId, text: `Reply to ${post.handle}` }),
              el('input', { id: replyId, class: 'p1-input', maxlength: '140', placeholder: `Reply to ${post.handle}…` }),
              el('button', { type: 'submit', class: 'p1-btn', text: 'Reply' }),
            ]),
          ]);
        }),
      ]);
    }

    const wrap = el('div', { class: 'screen-inner p1-wrap' }, [
      el('div', { class: 'connect-view-toggle', role: 'group', 'aria-label': 'Connect quick views' }, [
        ['Feed', 'Feed'],
        ['Messages', 'Messages'],
        ['Stories', 'Stories'],
      ].map(([dest, label]) => el('button', {
        type: 'button',
        class: `connect-view${state.connectDestination === dest ? ' is-selected' : ''}`,
        'aria-pressed': String(state.connectDestination === dest),
        onClick: () => { state.connectDestination = dest; state.connectPlusOpen = false; renderConnectPanel(); },
      }, label))),
      plusSheet,
      el('div', { class: 'p1-stories', 'aria-label': 'Connect stories' }, state.stories.map((s) =>
        el('button', {
          type: 'button',
          class: 'p1-story-pill',
          onClick: () => { state.selectedStoryHandle = s.handle; renderConnectPanel(); },
        }, `${s.name} · ${s.handle}`)
      )),
      selectedStory,
      selectedProfile,
      bodyNode,
    ]);

    screen.replaceChildren(
      renderTopBar('CONNECT', topRight),
      wrap,
      renderDock('Connect')
    );
  }

  function renderShopPanel() {
    const host = document.getElementById('demo-panel-shop');
    if (!host) return;
    const screen = host.querySelector('.demo-screen');
    if (!screen) return;

    const bagCount = state.bag.reduce((sum, item) => sum + item.qty, 0);
    const bagTotal = state.bag.reduce((sum, item) => sum + item.price * item.qty, 0);

    const topRight = el('div', { class: 'p1-chip-row' }, [
      el('button', {
        type: 'button',
        class: `p1-chip${state.shopSubView === 'browse' ? ' is-selected' : ''}`,
        onClick: () => { state.shopSubView = 'browse'; renderShopPanel(); },
      }, 'Discover'),
      el('button', {
        type: 'button',
        class: `p1-chip${state.shopSubView === 'bag' ? ' is-selected' : ''}`,
        id: 'shop-demo-bag',
        onClick: () => { state.shopSubView = 'bag'; renderShopPanel(); },
      }, `Demo bag · ${bagCount}`),
      el('button', {
        type: 'button',
        class: `p1-chip${state.shopSubView === 'orders' ? ' is-selected' : ''}`,
        id: 'p1-shop-orders-tab',
        onClick: () => { state.shopSubView = 'orders'; renderShopPanel(); },
      }, `Orders (${state.orders.length})`),
    ]);

    let content;
    if (state.shopSubView === 'detail') {
      const prod = state.products.find((p) => p.id === state.selectedProductId) || state.products[0];
      if (!prod.variants.includes(state.selectedVariant)) state.selectedVariant = prod.variants[0];
      content = el('div', { class: 'p1-card', id: 'p1-shop-detail' }, [
        el('div', { class: 'p1-row-between' }, [
          el('button', { type: 'button', class: 'p1-link', onClick: () => { state.shopSubView = 'browse'; renderShopPanel(); } }, '← Back to Shop'),
          el('span', { class: 'p1-badge is-warn', text: 'MONEY_DISABLED=true · Preview' }),
        ]),
        el('div', { class: 'p1-product-thumb' }, productArtSvg(prod.art)),
        el('strong', { style: 'font-size:1.05rem;', text: prod.title }),
        el('p', { class: 'p1-muted', text: `${prod.makerName} (${prod.makerHandle}) · ${prod.makerBio}` }),
        el('p', { style: 'margin:0;font-size:.86rem;', text: prod.desc }),
        el('strong', { text: `Sample price: ₹${prod.price}` }),
        el('div', { class: 'p1-plus-group-label', text: 'Choose variant' }),
        el('div', { class: 'p1-chip-row', role: 'group', 'aria-label': 'Product variants' }, prod.variants.map((v) =>
          el('button', {
            type: 'button',
            class: `p1-chip${state.selectedVariant === v ? ' is-selected' : ''}`,
            'aria-pressed': String(state.selectedVariant === v),
            onClick: () => { state.selectedVariant = v; renderShopPanel(); },
          }, v)
        )),
        el('div', { class: 'p1-row-between' }, [
          el('div', { style: 'display:flex;align-items:center;gap:8px;' }, [
            el('span', { class: 'p1-muted', text: 'Quantity:' }),
            el('button', { type: 'button', class: 'p1-btn', 'aria-label': 'Decrease quantity', onClick: () => { state.selectedQty = Math.max(1, state.selectedQty - 1); renderShopPanel(); } }, '−'),
            el('strong', { id: 'p1-shop-qty', text: String(state.selectedQty) }),
            el('button', { type: 'button', class: 'p1-btn', 'aria-label': 'Increase quantity', onClick: () => { state.selectedQty = Math.min(10, state.selectedQty + 1); renderShopPanel(); } }, '+'),
          ]),
          el('button', {
            type: 'button',
            class: 'p1-btn is-primary',
            id: 'p1-add-to-bag',
            onClick: () => {
              const existing = state.bag.find((b) => b.productId === prod.id && b.variant === state.selectedVariant);
              if (existing) existing.qty += state.selectedQty;
              else state.bag.push({ productId: prod.id, title: prod.title, sellerHandle: prod.makerHandle, variant: state.selectedVariant, price: prod.price, qty: state.selectedQty });
              addActivity(`Added ${state.selectedQty} × ${prod.title} (${state.selectedVariant}) to demo bag.`, 'shop');
              state.shopSubView = 'bag';
              renderShopPanel();
            },
          }, 'Add to demo bag'),
        ]),
      ]);
    } else if (state.shopSubView === 'bag') {
      content = el('div', { class: 'p1-card', id: 'p1-shop-bag-view' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: 'Demo Bag & Checkout Preview' }),
          el('span', { class: 'p1-badge is-warn', text: `MONEY_DISABLED=${MONEY_DISABLED} · No real charge` }),
        ]),
        state.bag.length === 0
          ? el('div', { class: 'p1-card-soft' }, [
            el('p', { class: 'p1-muted', text: 'Your demo bag is empty. Pick a handmade item from Kavya or Meera to test the full order flow.' }),
            el('button', { type: 'button', class: 'p1-btn is-primary', onClick: () => { state.shopSubView = 'browse'; renderShopPanel(); } }, 'Browse handmade shelf'),
          ])
          : el('div', { class: 'p1-wrap' }, [
            ...state.bag.map((item, idx) => el('div', { class: 'p1-activity-item' }, [
              el('div', {}, [
                el('strong', { text: `${item.title} (${item.variant})` }),
                el('small', { class: 'p1-muted', style: 'display:block;', text: `Qty ${item.qty} × ₹${item.price} = ₹${item.qty * item.price} · Seller ${item.sellerHandle}` }),
              ]),
              el('button', {
                type: 'button',
                class: 'p1-link',
                onClick: () => { state.bag.splice(idx, 1); renderShopPanel(); },
              }, 'Remove'),
            ])),
            el('div', { class: 'p1-row-between' }, [
              el('strong', { text: `Preview total: ₹${bagTotal}` }),
              el('button', {
                type: 'button',
                class: 'p1-btn is-primary',
                id: 'p1-place-demo-order',
                onClick: () => {
                  const first = state.bag[0];
                  const orderId = `ORD-DEMO-${4082 + state.orders.length}`;
                  state.orders.unshift({
                    orderId,
                    productId: first.productId,
                    title: first.title,
                    variant: first.variant,
                    qty: first.qty,
                    unitPrice: first.price,
                    totalPrice: first.price * first.qty,
                    buyerHandle: '@asha_demo',
                    sellerHandle: first.sellerHandle,
                    status: 'Placed',
                  });
                  state.bag = [];
                  state.shopSubView = 'orders';
                  addActivity(`Placed demo order ${orderId} for ${first.title} (${first.variant}).`, 'shop');
                  renderAll();
                },
              }, 'Place demo order (Preview)'),
            ]),
          ]),
      ]);
    } else if (state.shopSubView === 'orders') {
      content = el('div', { class: 'p1-wrap', id: 'p1-shop-orders-view' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: 'Shared Customer & Vendor Order Records' }),
          el('div', { class: 'p1-chip-row' }, [
            el('button', { type: 'button', class: `p1-chip${state.orderPersona === 'customer' ? ' is-selected' : ''}`, onClick: () => { state.orderPersona = 'customer'; renderShopPanel(); } }, 'Customer (@asha_demo)'),
            el('button', { type: 'button', class: `p1-chip${state.orderPersona === 'seller' ? ' is-selected' : ''}`, onClick: () => { state.orderPersona = 'seller'; renderShopPanel(); } }, 'Seller View'),
          ]),
        ]),
        state.orders.length === 0
          ? el('div', { class: 'p1-card' }, [
            el('p', { class: 'p1-muted', text: 'No demo orders placed yet. Add an item to your demo bag and place a preview order.' }),
          ])
          : el('div', { class: 'p1-wrap' }, state.orders.map((ord) =>
            el('div', { class: 'p1-card', 'data-order-id': ord.orderId }, [
              el('div', { class: 'p1-row-between' }, [
                el('strong', { text: `${ord.orderId} · ${state.orderPersona === 'customer' ? `Buyer ${ord.buyerHandle}` : `Seller ${ord.sellerHandle}`}` }),
                el('span', { class: `p1-badge ${ord.status === 'Delivered' ? 'is-ok' : ''}`, text: ord.status }),
              ]),
              el('p', { style: 'margin:0;font-size:.84rem;', text: `${ord.title} · Variant: ${ord.variant} · Qty: ${ord.qty} · Preview price: ₹${ord.totalPrice}` }),
              el('p', { class: 'p1-muted', text: `Synced record across ${ord.buyerHandle} (Customer) and ${ord.sellerHandle} (Seller). MONEY_DISABLED=true.` }),
              el('div', { class: 'p1-chip-row' }, [
                ord.status === 'Placed' ? el('button', {
                  type: 'button',
                  class: 'p1-btn is-primary',
                  onClick: () => {
                    ord.status = 'Shipped';
                    addActivity(`${ord.sellerHandle} marked ${ord.orderId} as Shipped.`, 'shop');
                    renderAll();
                  },
                }, 'Seller: Mark shipped') : null,
                ord.status === 'Shipped' ? el('button', {
                  type: 'button',
                  class: 'p1-btn is-primary',
                  onClick: () => {
                    ord.status = 'Delivered';
                    addActivity(`Delivery confirmed for ${ord.orderId} — ${ord.sellerHandle} completed a demo sale!`, 'shop');
                    renderAll();
                  },
                }, 'Customer: Confirm delivery') : null,
                ord.status === 'Delivered' ? el('span', { class: 'p1-badge is-ok', text: `✓ ${ord.sellerHandle} · First Completed Sale (Demo)` }) : null,
              ]),
            ])
          )),
      ]);
    } else {
      const cats = ['All', 'Crochet', 'Bags', 'Home & Craft'];
      const q = state.shopSearch.trim().toLowerCase();
      const filtered = state.products.filter((p) => {
        const catOk = state.shopCategory === 'All' || p.category === state.shopCategory;
        const qOk = !q || p.title.toLowerCase().includes(q) || p.makerHandle.toLowerCase().includes(q);
        return catOk && qOk;
      });
      content = el('div', { class: 'p1-wrap' }, [
        el('div', { class: 'p1-chip-row' }, cats.map((c) =>
          el('button', {
            type: 'button',
            class: `p1-chip${state.shopCategory === c ? ' is-selected' : ''}`,
            onClick: () => { state.shopCategory = c; renderShopPanel(); },
          }, c)
        )),
        el('input', {
          type: 'search',
          class: 'p1-input',
          id: 'p1-shop-search',
          value: state.shopSearch,
          placeholder: 'Search crochet, bags, or @handle…',
          'aria-label': 'Search sample Shop products',
          onInput: (e) => { state.shopSearch = e.target.value; renderShopPanel(); },
        }),
        el('div', { class: 'p1-product-grid' }, filtered.map((p) =>
          el('article', { class: 'p1-product-card', 'data-product-id': p.id }, [
            el('div', { class: 'p1-product-thumb' }, productArtSvg(p.art)),
            el('strong', { style: 'font-size:.86rem;', text: p.title }),
            el('small', { class: 'p1-muted', text: `${p.makerHandle} · ₹${p.price} (sample)` }),
            el('button', {
              type: 'button',
              class: 'p1-btn is-primary',
              onClick: () => {
                state.selectedProductId = p.id;
                state.selectedVariant = p.variants[0];
                state.selectedQty = 1;
                state.shopSubView = 'detail';
                renderShopPanel();
              },
            }, 'Choose variant'),
          ])
        )),
      ]);
    }

    screen.replaceChildren(
      renderTopBar('SHOP', topRight),
      el('div', { class: 'screen-inner p1-wrap' }, [content]),
      renderDock('Shop')
    );
  }

  function renderLearnPanel() {
    const host = document.getElementById('demo-panel-learn');
    if (!host) return;
    const screen = host.querySelector('.demo-screen');
    if (!screen) return;

    const doneCount = state.learnLessons.filter(Boolean).length;
    const lessonsDone = doneCount === state.learnLessons.length;
    const pct = Math.round((doneCount / state.learnLessons.length) * 100);
    const meeraOrder = state.orders.find((o) => o.sellerHandle === '@meera_makes');
    const meeraDelivered = meeraOrder && meeraOrder.status === 'Delivered';

    const lessonLabels = [
      'Lesson 1: Chain & Single Crochet Foundations',
      'Lesson 2: Circular Coaster & Color Transitions',
      'Lesson 3: Product Photos & Honest Descriptions',
    ];

    const wrap = el('div', { class: 'screen-inner p1-wrap' }, [
      el('div', { class: 'p1-card-soft' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: 'Meera (@meera_makes) · Skill Passport' }),
          el('span', { class: `p1-badge ${lessonsDone ? 'is-ok' : ''}`, text: lessonsDone ? 'Crochet Skill Earned' : `${pct}% Complete` }),
        ]),
        el('div', { class: 'p1-progress-track' }, el('div', { class: 'p1-progress-fill', style: `width:${pct}%` })),
        el('p', { class: 'p1-muted', text: 'Fictional homemaker journey: learn crochet → create product → seller review → first Shop sale.' }),
      ]),

      el('div', { class: 'p1-card' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: 'Sample Live Class · Stitch Circle with @kavya_craft' }),
          el('button', {
            type: 'button',
            class: `p1-btn${state.learnLiveRsvp ? ' is-primary' : ''}`,
            onClick: () => {
              state.learnLiveRsvp = !state.learnLiveRsvp;
              addActivity(state.learnLiveRsvp ? 'Saved seat in sample live crochet class.' : 'Cleared live class RSVP.', 'learn');
              renderLearnPanel();
            },
          }, state.learnLiveRsvp ? '✓ Reminder saved (demo)' : 'Preview class RSVP'),
        ]),
        el('small', { class: 'p1-muted', text: 'Sat 5:00 PM IST · Fictional class preview; no video stream.' }),
      ]),

      el('div', { class: 'p1-card' }, [
        el('strong', { text: 'Step 1 · Complete Crochet Lessons' }),
        el('div', { class: 'p1-steps' }, lessonLabels.map((label, idx) =>
          el('label', { class: 'p1-step', style: 'cursor:pointer;' }, [
            el('span', { style: 'font-size:.82rem;', text: label }),
            el('input', {
              type: 'checkbox',
              checked: state.learnLessons[idx] ? true : null,
              'aria-label': label,
              onChange: (e) => {
                state.learnLessons[idx] = e.target.checked;
                addActivity(`Updated @meera_makes crochet lesson progress (${state.learnLessons.filter(Boolean).length}/3).`, 'learn');
                renderAll();
              },
            }),
          ])
        )),
      ]),

      el('div', { class: 'p1-card' }, [
        el('strong', { text: 'Step 2 & 3 · Create Product Draft & Seller Review' }),
        el('label', { class: 'p1-muted', for: 'p1-meera-title', text: 'Product title' }),
        el('input', {
          id: 'p1-meera-title',
          class: 'p1-input',
          value: state.meeraDraft.title,
          disabled: state.meeraDraft.approved,
          onInput: (e) => { state.meeraDraft.title = e.target.value; },
        }),
        el('div', { class: 'p1-chip-row' }, [
          !state.meeraDraft.submitted ? el('button', {
            type: 'button',
            class: 'p1-btn is-primary',
            id: 'p1-meera-submit',
            disabled: !lessonsDone,
            onClick: () => {
              state.meeraDraft.submitted = true;
              addActivity('@meera_makes submitted her crochet product draft for seller review.', 'learn');
              renderAll();
            },
          }, lessonsDone ? 'Submit for seller review' : 'Complete 3 lessons first') : null,
          state.meeraDraft.submitted && !state.meeraDraft.approved ? el('button', {
            type: 'button',
            class: 'p1-btn is-primary',
            id: 'p1-meera-approve',
            onClick: () => {
              state.meeraDraft.approved = true;
              const title = state.meeraDraft.title.trim() || 'Terracotta Crochet Coaster Set';
              if (!state.products.some((p) => p.id === 'prod-meera-coasters')) {
                state.products.unshift({
                  id: 'prod-meera-coasters',
                  title,
                  category: 'Crochet',
                  makerName: 'Meera',
                  makerHandle: '@meera_makes',
                  makerBio: 'New crochet maker graduated from HOWDI Learn & Earn · Fictional seller',
                  price: state.meeraDraft.price,
                  variants: [state.meeraDraft.variant, 'Natural Cream'],
                  art: 'coasters',
                  desc: 'Hand-crocheted coaster set created during Meera’s Learn & Earn journey.',
                });
              }
              addActivity(`Seller review approved! ${title} by @meera_makes is now live in Shop.`, 'shop');
              renderAll();
            },
          }, 'Approve demo listing → Publish to Shop') : null,
          state.meeraDraft.approved ? el('button', {
            type: 'button',
            class: 'p1-btn is-primary',
            id: 'p1-open-meera-shop',
            onClick: () => {
              state.selectedProductId = 'prod-meera-coasters';
              state.selectedVariant = state.meeraDraft.variant;
              state.selectedQty = 1;
              state.shopSubView = 'detail';
              switchGalleryTab('shop');
            },
          }, 'Open Meera’s product in Shop →') : null,
        ]),
      ]),

      el('div', { class: 'p1-card' }, [
        el('div', { class: 'p1-row-between' }, [
          el('strong', { text: 'Step 4 · First Shop Sale Status' }),
          el('span', { class: `p1-badge ${meeraDelivered ? 'is-ok' : ''}`, text: meeraDelivered ? 'First Sale Completed' : meeraOrder ? `Order ${meeraOrder.orderId}: ${meeraOrder.status}` : 'Awaiting demo purchase' }),
        ]),
        el('p', {
          class: 'p1-muted',
          text: meeraDelivered
            ? `Fictional earnings milestone: @asha_demo confirmed delivery for ${meeraOrder.orderId} (₹${meeraOrder.totalPrice} preview · MONEY_DISABLED=true).`
            : 'Once published to Shop, buy Meera’s coasters as @asha_demo and confirm delivery to trigger her first demo sale.',
        }),
      ]),
    ]);

    screen.replaceChildren(
      renderTopBar('LEARN & EARN', el('span', { class: 'screen-user', text: '@meera_makes · demo' })),
      wrap,
      renderDock('Learn')
    );
  }

  function renderAll() {
    renderHomePanel();
    renderConnectPanel();
    renderShopPanel();
    renderLearnPanel();
  }

  function setupGalleryWiring() {
    const root = document.querySelector('[data-demo-gallery]');
    if (!root) return;
    const tabs = [...root.querySelectorAll('[data-demo-tab]')];
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        state.activeTab = tab.dataset.demoTab;
        renderAll();
      });
    });

    const tryDemoBtn = document.getElementById('hero-try-demo');
    if (tryDemoBtn) {
      tryDemoBtn.addEventListener('click', () => {
        switchGalleryTab('home');
      });
    }

    // Wire dock & brand home buttons inside remaining static screens (Vibe, Spark, Work, My HOWDI)
    const mapStaticScreen = {
      'demo-panel-vibe': 'Connect',
      'demo-panel-spark': 'Spark',
      'demo-panel-work': 'Work',
      'demo-panel-myhowdi': null,
    };
    Object.entries(mapStaticScreen).forEach(([panelId, dockLabel]) => {
      const panel = document.getElementById(panelId);
      if (!panel) return;
      const topBrand = panel.querySelector('.screen-brand');
      if (topBrand && !topBrand.dataset.homeWired) {
        topBrand.dataset.homeWired = '1';
        topBrand.style.cursor = 'pointer';
        topBrand.setAttribute('role', 'button');
        topBrand.setAttribute('tabindex', '0');
        topBrand.setAttribute('aria-label', 'Return to HOWDI Home');
        topBrand.addEventListener('click', () => switchGalleryTab('home'));
        topBrand.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchGalleryTab('home'); }
        });
      }
      const oldDock = panel.querySelector('.demo-dock');
      if (oldDock) oldDock.replaceWith(renderDock(dockLabel));
    });

    // Ensure keyboard navigation includes newly added Learn tab
    tabs.forEach((tab, index) => {
      tab.addEventListener('keydown', (event) => {
        let next = null;
        if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
        if (event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
        if (event.key === 'Home') next = tabs[0];
        if (event.key === 'End') next = tabs[tabs.length - 1];
        if (next) {
          event.preventDefault();
          switchGalleryTab(next.dataset.demoTab);
          next.focus();
        }
      });
    });

    renderAll();
  }

  function setupWaitlistPreviewEnhancement() {
    const form = document.getElementById('howdi-interest-form');
    if (!form) return;
    const seenEmails = new Set();

    const previewBtn = el('button', {
      type: 'button',
      class: 'btn early-copy',
      id: 'join-preview-submit',
      text: 'Preview Submission (Demo)',
    });
    const statusBox = el('div', {
      id: 'join-preview-status',
      class: 'p1-waitlist-status',
      hidden: true,
      role: 'status',
      'aria-live': 'polite',
    });

    const actions = form.querySelector('.early-actions');
    if (actions) actions.append(previewBtn);
    form.append(statusBox);

    function showStatus(kind, msg, showRetry = false) {
      statusBox.hidden = false;
      statusBox.className = `p1-waitlist-status${kind === 'dup' ? ' is-dup' : kind === 'err' ? ' is-err' : ''}`;
      statusBox.replaceChildren(
        el('span', { text: msg }),
        showRetry ? el('button', {
          type: 'button',
          class: 'p1-link',
          onClick: () => {
            statusBox.hidden = true;
            document.getElementById('join-email')?.focus();
          },
        }, 'Edit & retry') : null
      );
    }

    previewBtn.addEventListener('click', () => {
      if (!form.reportValidity()) {
        showStatus('err', 'Preview Submission validation: complete required fields and consent checkbox first.', true);
        return;
      }
      const email = (document.getElementById('join-email')?.value || '').trim().toLowerCase();
      const role = document.getElementById('join-role')?.value || 'Member';
      if (seenEmails.has(email)) {
        showStatus('dup', `Duplicate check (Preview Submission): ${email} was already previewed in this session.`, true);
        return;
      }
      seenEmails.add(email);
      showStatus('ok', `Preview Submission recorded locally for ${email} (${role}). No registration endpoint connected yet.`, true);
    });
  }

  setupGalleryWiring();
  setupWaitlistPreviewEnhancement();
})();

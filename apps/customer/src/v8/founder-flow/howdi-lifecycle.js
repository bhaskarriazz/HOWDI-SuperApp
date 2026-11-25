// Shared by the standalone review and the React handoff.
((root) => {
  'use strict';

  const PILLARS = ['connect', 'shop', 'spark', 'move', 'work', 'learn'];
  const GREETINGS = {
    morning: ['Good morning!', 'Rise and shine!', 'Fresh start?', 'Hey, sunshine!'],
    afternoon: ['Good afternoon!', 'Hey, good to see you!', 'Hi there!', 'Back to explore?'],
    evening: ['Good evening!', 'Hello again!', 'Hey, welcome back!', 'Shall we explore?'],
    night: ['Hello, night owl!', 'Hi, good to see you!', 'Hey, you’re back!', 'Fancy a look?'],
  };
  const VISIT_KEY = 'howdi.welcome.visits.v1';
  const MAX_VISIT_COUNT = 1_000_000;
  let pageVisit;

  function nextVisit(storage) {
    try {
      const count = Number(storage.getItem(VISIT_KEY));
      const slot = Number.isSafeInteger(count) && count >= 0 ? count % MAX_VISIT_COUNT : 0;
      storage.setItem(VISIT_KEY, String(slot + 1));
      return slot;
    } catch {
      return 0;
    }
  }

  function getVisit() {
    if (pageVisit === undefined) {
      try { pageVisit = nextVisit(root.localStorage); }
      catch { pageVisit = 0; }
    }
    return pageVisit;
  }

  function getGreeting(visit, now = new Date()) {
    const hour = now.getHours();
    const period = hour < 5 || hour >= 22 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    const variants = GREETINGS[period];
    return variants[visit % variants.length];
  }

  function dateKey(now, timeZone) {
    const options = {year: 'numeric', month: '2-digit', day: '2-digit'};
    if (timeZone) options.timeZone = timeZone;
    let parts;
    try { parts = new Intl.DateTimeFormat('en-CA', options).formatToParts(now); }
    catch { return timeZone ? dateKey(now) : null; }
    const values = Object.fromEntries(parts.map(({type, value}) => [type, value]));
    return [values.year, values.month, values.day].join('-');
  }

  function active(item, today, region, now) {
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!today || !item || (item.region && item.region !== region)) return false;
    if (item.startAt || item.endAt) {
      const timed = /T.*(?:Z|[+-]\d{2}:\d{2})$/;
      return timed.test(item.startAt) && timed.test(item.endAt)
        && Date.parse(item.startAt) <= now.getTime() && now.getTime() < Date.parse(item.endAt);
    }
    return datePattern.test(item.start) && datePattern.test(item.end)
      && item.start <= today && today < item.end;
  }

  function card(headline, description, words, options = {}) {
    return {headline, description, suggestions: words.map(label => ({label})), ...options};
  }

  function getContent(pillar, context = {}, now = new Date()) {
    const {region, timeZone, interests = [], festivals = [], offers = [], exams = [], seasons = [], destinations = []} = context;
    const today = dateKey(now, timeZone);
    const currentFestivals = festivals.filter(item => active(item, today, region, now) && item.name);
    const [festival] = currentFestivals;
    const season = context.season ?? seasons.find(item => active(item, today, region, now))?.name;
    const exam = exams.find(item => active(item, today, region, now) && item.name
      && (!item.audience || interests.includes(item.audience)));
    switch (pillar) {
      case 'connect':
        if (festival) return card('Bring the family together', `Share your ${festival.name} moments with the people you love.`, ['Start a family group', 'Share a festival story', 'Find local festivities']);
        if (interests.includes('creators')) return card('Meet people who make things', 'Find creators and communities around the things you enjoy.', ['Connect with creators', 'Find communities', 'Share a story']);
        return null;
      case 'shop': {
        const offer = currentFestivals.length && offers.find(item => active(item, today, region, now)
          && item.festivalId && currentFestivals.some(event => event.id === item.festivalId)
          && item.id && item.title && item.description && item.published === true);
        if (offer) return card(offer.title, offer.description, [], {
          suggestions: [{label: offer.flash ? 'View flash offer' : 'View festival offer', offerId: offer.id}, {label: 'Browse festival picks'}],
        });
        if (festival) return card(`Shop for ${festival.name}`, 'Explore ideas for gifts, celebrations and local finds.', ['Festival gifts', 'Local vendors', 'Celebrate at home']);
        if (interests.includes('handmade')) return card('Explore handmade finds', 'Discover items made by local sellers and independent makers.', ['Handmade gifts', 'Local makers', 'Browse products']);
        return null;
      }
      case 'spark':
        if (festival) return card('Find ideas for the celebration', `Ask Spark for ${festival.name} ideas, activities or help finding a HOWDI service.`, [], {suggestions: [{label: 'Find a celebration idea'}, {label: 'Plan with Spark'}, {label: 'Find a service', pillar: 'work'}]});
        if (interests.includes('study')) return card('Get ready for your next study session', 'Use Spark to organise your revision and break down topics.', ['Build a study plan', 'Practise a topic', 'Ask Spark']);
        return null;
      case 'move': {
        const seasonal = season === 'rainy'
          ? card('Find a rainy-season outing', 'Explore nearby indoor destinations or make a plan for a break in the rain.', ['Indoor destinations', 'Nearby outings', 'Check ride options'])
          : null;
        const event = festival && card(`Plan a ${festival.name} outing`, 'Explore destinations for family visits, local events and short trips.', ['Local events', 'Plan a family visit', 'Weekend destinations']);
        const summer = season === 'summer' && card('Find a cooler escape', 'Explore early outings, indoor stops and shaded destinations nearby.', ['Early-morning outings', 'Indoor destinations', 'Plan a short trip']);
        const cool = season === 'cool' && card('Make the most of cooler days', 'Explore parks, outdoor markets and day trips near you.', ['Explore nearby parks', 'Outdoor markets', 'Plan a day trip']);
        const result = seasonal || event || summer || cool;
        if (!result) return null;
        const picks = destinations.filter(place => region && place.region === region && place.id && place.name
          && active(place, today, region, now)
          && (weatherAllows(place, context.weather) && (place.season === season && Boolean(season)
            || festival && place.festivalId === festival.id)));
        if (picks.length) {
          result.suggestions = [
            ...picks.slice(0, 2).map(place => ({label: place.name, destinationId: place.id})),
            ...result.suggestions,
          ].slice(0, 3);
        }
        return result;
      }
      case 'work':
        if (festival) return card('Get help before the celebration', 'Find people for home cleaning, repairs and event setup, or explore seasonal work.', ['Find home help', 'Event setup', 'Explore seasonal jobs']);
        if (season === 'rainy') return card('Find help for the rainy season', 'Explore local services for repairs and rainy-season home maintenance.', ['Find repair services', 'Home maintenance', 'Explore local jobs']);
        if (interests.includes('jobs')) return card('Find work that fits your day', 'Explore local shifts and short jobs based on the time you have.', ['Daily-wage work', 'Hourly jobs', 'Nearby services']);
        return null;
      case 'learn':
        if (exam) return card(`Get ready for ${exam.name}`, 'Fit short self-learning videos, revision and practice into your day.', [], {
          suggestions: [
            exam.lesson?.id && exam.lesson.title ? {label: exam.lesson.title, lessonId: exam.lesson.id} : {label: 'Self-learning videos'},
            {label: 'Quick revision'},
            {label: 'Practice questions'},
          ],
        });
        if (interests.includes('study')) return card('Learn at your own pace', 'Make progress with short lessons, practice questions and topics you want to revisit.', ['Watch a short lesson', 'Practise a topic', 'Browse courses']);
        return null;
      default:
        return null;
    }
  }

  function weatherAllows(place, weather) {
    return weather !== 'rain' || place.indoor === true;
  }

  function getSound(pillar, context = {}) {
    if (pillar === 'connect') return 'birds';
    return context.weather === 'rain' ? 'rain' : null;
  }

  function createSoundPlayer() {
    let audio;
    let playing = [];
    let revision = 0;

    function stop() {
      revision++;
      for (const node of playing) {
        try { node.stop(); } catch {}
      }
      playing = [];
    }

    async function play(kind) {
      const Audio = root.AudioContext || root.webkitAudioContext;
      if (!Audio || !['birds', 'rain'].includes(kind)) return false;
      stop();
      const request = revision;
      audio ??= new Audio();
      await audio.resume();
      if (request !== revision) return false;
      const start = audio.currentTime + 0.025;
      if (kind === 'birds') {
        // Three calls alternate in pitch and stereo position.
        for (const [delay, pitch, pan] of [[0, 1900, -.55], [.22, 2350, .55], [.46, 1700, 0], [.70, 2120, -.55], [.95, 2520, .55]]) {
          const chirp = audio.createOscillator();
          const gain = audio.createGain();
          const stereo = audio.createStereoPanner();
          const at = start + delay;
          stereo.pan.value = pan;
          chirp.frequency.setValueAtTime(pitch * .75, at);
          chirp.frequency.exponentialRampToValueAtTime(pitch, at + .06);
          chirp.frequency.exponentialRampToValueAtTime(pitch * .7, at + .14);
          gain.gain.setValueAtTime(.0001, at);
          gain.gain.exponentialRampToValueAtTime(.11, at + .035);
          gain.gain.exponentialRampToValueAtTime(.0001, at + .15);
          chirp.connect(gain).connect(stereo).connect(audio.destination);
          chirp.start(at);
          chirp.stop(at + .16);
          playing.push(chirp);
        }
      } else {
        const buffer = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate);
        const samples = buffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        const rain = audio.createBufferSource();
        const filter = audio.createBiquadFilter();
        const gain = audio.createGain();
        rain.buffer = buffer;
        filter.type = 'bandpass';
        filter.frequency.value = 1450;
        filter.Q.value = .45;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(.17, start + .35);
        gain.gain.setValueAtTime(.17, start + 3.35);
        gain.gain.linearRampToValueAtTime(0, start + 4);
        rain.connect(filter).connect(gain).connect(audio.destination);
        rain.start(start);
        rain.stop(start + 4);
        playing.push(rain);
      }
      return true;
    }
    function dispose() {
      stop();
      if (audio && audio.state !== 'closed') audio.close().catch(() => {});
      audio = undefined;
    }
    return {play, stop, dispose};
  }

  root.HowdiLifecycle = Object.freeze({PILLARS: Object.freeze(PILLARS), nextVisit, getVisit, getGreeting, getContent, getSound, createSoundPlayer});
})(globalThis);

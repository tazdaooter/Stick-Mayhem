// ============================================================================
// ROLE PLAY — the phone (our own iPhone look-alike)
// ----------------------------------------------------------------------------
// A full-screen phone screen drawn in code: Dynamic Island / notch, status bar
// (clock, signal, wifi, battery), lock screen with swipe-up, home screen icon
// grid on a blurred wallpaper, dock, app switcher and notification banners.
// Apps: Contacts, Messages, Camera (selfie / regular / gallery), Twitter,
// Instagram, FaceTime (1:1 WebRTC over the room's signaling), Live (low-fps
// frames over the room), Map, Bank, Jobs, Marketplace and Music. Social posts,
// DMs and signaling are kept by the server (RpWorld → /data/rp-social.json).
// ============================================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const WP_MAX = 44;           // photos kept in the phone gallery
  const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];

  // ---- our own app icons, drawn as tiny SVG (no Apple marks) ----------------
  const ICON = {
    contacts: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="none" stroke-width="2.4" stroke-linecap="round"/></svg>',
    messages: '<svg viewBox="0 0 24 24"><path d="M3 5h18v12H9l-6 4z"/></svg>',
    camera: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="14" rx="3"/><circle cx="12" cy="13" r="4.2" fill="#14161a"/><circle cx="12" cy="13" r="2.2"/></svg>',
    twitter: '<svg viewBox="0 0 24 24"><path d="M4 4l7 9-7 7h3l5-5 4 5h5l-7-9 7-7h-3l-6 6-4-6z"/></svg>',
    instagram: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke-width="2.2"/><circle cx="12" cy="12" r="4.4" fill="none" stroke-width="2.2"/><circle cx="17" cy="7" r="1.6"/></svg>',
    facetime: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10l6-3v10l-6-3z"/></svg>',
    live: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M6.3 6.3a8 8 0 000 11.4M17.7 6.3a8 8 0 010 11.4M3.5 3.5a12 12 0 000 17M20.5 3.5a12 12 0 010 17" fill="none" stroke-width="2" stroke-linecap="round"/></svg>',
    map: '<svg viewBox="0 0 24 24"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="none" stroke-width="2.2"/><path d="M9 4v14M15 6v14" fill="none" stroke-width="2"/></svg>',
    bank: '<svg viewBox="0 0 24 24"><path d="M3 9l9-5 9 5z"/><rect x="5" y="11" width="2.6" height="7"/><rect x="10.7" y="11" width="2.6" height="7"/><rect x="16.4" y="11" width="2.6" height="7"/><rect x="3" y="19" width="18" height="2"/></svg>',
    jobs: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2.6"/><path d="M9 7V5.4A1.4 1.4 0 0110.4 4h3.2A1.4 1.4 0 0115 5.4V7" fill="none" stroke-width="2.2"/></svg>',
    market: '<svg viewBox="0 0 24 24"><path d="M4 8h16l-1.6 11H5.6z"/><path d="M9 8a3 3 0 016 0" fill="none" stroke-width="2.2"/></svg>',
    music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13" fill="none" stroke-width="2.4"/><circle cx="6.4" cy="18" r="3"/><circle cx="17.4" cy="16" r="3"/></svg>',
    cars: '<svg viewBox="0 0 24 24"><path d="M3 15l1.6-4.2A2 2 0 016.5 9.5h11a2 2 0 011.9 1.3L21 15v3h-3v-1.2H6V18H3z"/><circle cx="7.2" cy="15.6" r="1.8" fill="#14161a"/><circle cx="16.8" cy="15.6" r="1.8" fill="#14161a"/></svg>'
  };
  const APPS = [
    { id: 'contacts', name: 'CONTACTS', col: '#6f7a8a' },
    { id: 'messages', name: 'MESSAGES', col: '#33b15e' },
    { id: 'camera', name: 'CAMERA', col: '#3a3d45' },
    { id: 'twitter', name: 'TWITTER', col: '#2596d6' },
    { id: 'instagram', name: 'INSTAGRAM', col: '#c8428f' },
    { id: 'facetime', name: 'FACETIME', col: '#22b56b' },
    { id: 'map', name: 'MAP', col: '#3f7d55' },
    { id: 'bank', name: 'BANK', col: '#2f7a56' },
    { id: 'jobs', name: 'JOBS', col: '#c98a2a' },
    { id: 'market', name: 'MARKET', col: '#7a5ad0' },
    { id: 'cars', name: 'CARS', col: '#3a6a8a' },
    { id: 'music', name: 'MUSIC', col: '#d05061' }
  ];
  const DOCK_APPS = ['messages', 'camera', 'map', 'music'];
  const AVATAR_COL = ['#c8428f', '#2f7ad0', '#33b15e', '#d8862a', '#7a5ad0', '#d8452f'];

  const P = {
    open: false, screen: 'lock', app: 'home', appStack: [],
    carsPick: '', carColor: 0,
    instaLive: false, camFlash: false, camZoom: 1, liveCam: 'front',
    people: [], feed: [], follows: [], me: { handle: '@newyorker', bio: '', avatar: 0, phone: '' },
    threads: {}, thread: '', dmAcc: 0,
    photos: [], camMode: 'back', camLast: null, camOn: false, camAcc: 0,
    liveOn: false, liveAcc: 0, liveFrames: {}, liveComments: [], liveJpg: null,
    faceStuck: false, camGallery: false, liveLikes: 0, liveLiked: false, liveSub: false, faceNear: 0.08, faceFov: 78,
    call: { state: 'idle' },
    wp: null, mapAcc: 0, mapCanvas: null, mapView: null,
    musicIdx: 0, musicOn: false, audio: null, musicList: [],
    text: '', postText: '', commentText: '', dmText: '', at: 0, banner: null, bannerAt: 0, bannerTimer: 0,
    sigQ: [], ready: false, booted: false
  };

  function toast(t) { if (typeof window.showRpToast === 'function') window.showRpToast(String(t || '').slice(0, 40)); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function online() { return typeof RPWorld !== 'undefined' && RPWorld.online; }
  function send(t, d) { return online() ? RPWorld.send(t, d) : false; }
  function mySid() { return (typeof SMNet !== 'undefined' && SMNet) ? SMNet.sessionId : ''; }
  function appDef(id) { return APPS.find((a) => a.id === id) || null; }
  function timeStr() {
    const d = new Date();
    const h = d.getHours(), m = d.getMinutes();
    const hh = ((h + 11) % 12) + 1;
    return hh + ':' + String(m).padStart(2, '0');
  }
  function dateStr() {
    const d = new Date();
    return ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'][d.getDay()] + ' · ' +
      d.getDate() + ' ' + ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()];
  }

  // ---- CSS: the phone screen itself -----------------------------------------
  function injectCss() {
    if ($('rp-phone-css')) return;
    const s = document.createElement('style');
    s.id = 'rp-phone-css';
    s.textContent = `
    #btn-phone { left: calc(96px + env(safe-area-inset-left, 0px)); top: calc(24px + env(safe-area-inset-top, 0px)); width: 52px; height: 52px;
      display: none; }
    body.rp-map.in-match #btn-phone { display: flex; }
    #btn-bag { left: calc(96px + env(safe-area-inset-left, 0px)); top: calc(84px + env(safe-area-inset-top, 0px)); width: 52px; height: 52px;
      display: none; }
    body.rp-map.in-match #btn-bag { display: flex; }
    body.no-touch #btn-phone, body.no-touch #btn-bag { display: none !important; }
    #rp-phone-root { position: fixed; inset: 0; z-index: 273; display: none; pointer-events: none;
      font-family: -apple-system, system-ui, 'Segoe UI', sans-serif; user-select: none; -webkit-user-select: none; }
    #rp-phone-root.open { display: block; }
    /* the phone is a small device over the city, never the whole screen:
       drag it by the island bar, tap the side button to lock, the home bar
       goes home / app switcher */
    .ph-device { position: absolute; right: calc(158px + env(safe-area-inset-right, 0px));
      bottom: calc(10px + env(safe-area-inset-bottom, 0px)); width: 216px; height: 424px; padding: 6px;
      border-radius: 28px; background: #0a0b0e; pointer-events: auto; touch-action: none;
      box-shadow: 0 14px 36px rgba(0,0,0,0.62), 0 0 0 1px rgba(255,255,255,0.09); transform-origin: bottom right; }
    .ph-device.moved { right: auto; bottom: auto; transform-origin: top left; }
    .ph-screen { position: absolute; inset: 6px; overflow: hidden; color: #fff; border-radius: 23px;
      background: linear-gradient(160deg, #2a2450 0%, #4a2a5a 38%, #1a2a4a 70%, #0d1220 100%); }
    .ph-grab { position: absolute; left: 0; right: 0; top: 0; height: 32px; cursor: move; z-index: 9; touch-action: none; }
    .ph-power { position: absolute; right: -3px; top: 34%; width: 4px; height: 44px; border-radius: 2px;
      background: #2e3038; cursor: pointer; }
    .ph-wall { position: absolute; inset: -20%; filter: blur(22px); opacity: 0.85;
      background: radial-gradient(circle at 30% 25%, #7a4ad0 0%, transparent 45%), radial-gradient(circle at 75% 65%, #2f8ad0 0%, transparent 45%),
        radial-gradient(circle at 50% 90%, #d04a8a 0%, transparent 45%), #101528; }
    .ph-status { position: absolute; left: 0; right: 0; top: 0; height: 22px;
      padding: 4px 12px 0; display: flex; align-items: center; justify-content: space-between; z-index: 6;
      pointer-events: none; font-size: 9px; font-weight: 700; letter-spacing: 0.3px; text-shadow: 0 1px 2px rgba(0,0,0,0.4); }
    .ph-island { position: absolute; left: 50%; top: 4px; width: 62px; height: 16px;
      transform: translateX(-50%); background: #000; border-radius: 9px; box-shadow: 0 0 0 1px rgba(255,255,255,0.04); }
    .ph-sig { display: flex; align-items: center; gap: 3px; }
    .ph-bars { display: flex; align-items: flex-end; gap: 2px; height: 8px; }
    .ph-bars i { display: block; width: 2.4px; background: #fff; border-radius: 1px; }
    .ph-wifi { width: 11px; height: 8px; position: relative; }
    .ph-wifi i { position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); border: 1.4px solid #fff; border-bottom: none;
      border-left-color: transparent; border-right-color: transparent; border-radius: 50% 50% 0 0; }
    .ph-batt { width: 18px; height: 8px; border: 1.2px solid rgba(255,255,255,0.7); border-radius: 2.5px; position: relative; padding: 0.8px; }
    .ph-batt::after { content: ''; position: absolute; right: -3px; top: 2px; width: 1.6px; height: 4px; background: rgba(255,255,255,0.7); border-radius: 1px; }
    .ph-batt i { display: block; height: 100%; width: 78%; background: #fff; border-radius: 1.5px; }
    .ph-body { position: absolute; left: 0; right: 0; top: 22px;
      bottom: 11px; z-index: 4; display: flex; flex-direction: column;
      padding: 0 12px; }
    .ph-homebar { position: absolute; left: 50%; bottom: 4px; width: 72px; height: 3px;
      border-radius: 2px; background: rgba(255,255,255,0.9); transform: translateX(-50%); z-index: 7; cursor: pointer; touch-action: none; }
    .ph-lock { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 6vh 0 2vh;
      touch-action: none; }
    .ph-lock-time { font-size: 54px; font-weight: 300; letter-spacing: -1px; text-shadow: 0 3px 12px rgba(0,0,0,0.35); }
    .ph-lock-date { font-size: 10px; font-weight: 600; letter-spacing: 0.8px; opacity: 0.85; margin-top: -4px; }
    .ph-lock-hint { font-size: 9px; letter-spacing: 1px; opacity: 0.8; animation: phUp 1.8s ease-in-out infinite; }
    @keyframes phUp { 0%,100% { transform: translateY(0); opacity: 0.5; } 50% { transform: translateY(-5px); opacity: 0.95; } }
    .ph-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px 4px; padding: 4px 0; overflow-y: auto; flex: 1; align-content: start; }
    .ph-grid::-webkit-scrollbar, .ph-scroll::-webkit-scrollbar { width: 0; height: 0; display: none; }
    .ph-app { display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer; touch-action: manipulation; min-width: 0; }
    .ph-appic { width: 40px; height: 40px; border-radius: 11px; display: flex; align-items: center; justify-content: center;
      box-shadow: 0 5px 11px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.22); position: relative; }
    .ph-appic svg { width: 22px; height: 22px; fill: #fff; stroke: #fff; }
    .ph-app:active .ph-appic { transform: scale(0.92); }
    .ph-appn { font-size: 7.5px; font-weight: 600; letter-spacing: 0; text-shadow: 0 1px 2px rgba(0,0,0,0.5);
      max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ph-badge { position: absolute; right: -4px; top: -4px; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 8px;
      background: #e33a3a; color: #fff; font-size: 8px; font-weight: 800; display: flex; align-items: center; justify-content: center; }
    .ph-dock { flex: none; display: flex; justify-content: space-around; align-items: center; margin: 4px 4px 8px; padding: 6px 6px;
      border-radius: 18px; background: rgba(255,255,255,0.16); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }
    .ph-dock .ph-appn { display: none; }
    .ph-dock .ph-appic { width: 36px; height: 36px; border-radius: 10px; }
    .ph-dock .ph-appic svg { width: 20px; height: 20px; }
    .ph-appview { flex: 1; display: flex; flex-direction: column; min-height: 0; }
    .ph-bar { flex: none; display: flex; align-items: center; gap: 5px; padding: 2px 0 5px; }
    .ph-back { border: none; background: rgba(255,255,255,0.16); color: #fff; border-radius: 12px; font-size: 9px; font-weight: 700;
      padding: 4px 7px; cursor: pointer; display: flex; align-items: center; gap: 3px; flex: none; }
    .ph-h { font-size: 12px; font-weight: 800; letter-spacing: 0.3px; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ph-scroll { flex: 1; overflow-y: auto; min-height: 0; padding-right: 1px; }
    .ph-row { display: flex; align-items: center; gap: 6px; padding: 5px 0; border-bottom: 1px solid rgba(255,255,255,0.1); }
    .ph-av { width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 800; color: #fff; flex: none; }
    .ph-name { font-size: 11px; font-weight: 700; }
    .ph-sub { font-size: 9px; opacity: 0.65; }
    .ph-grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .ph-btn { border: none; border-radius: 12px; background: rgba(255,255,255,0.18); color: #fff; font-size: 9px; font-weight: 700;
      padding: 5px 8px; cursor: pointer; flex: none; }
    .ph-btn.hot { background: #2f9a5a; }
    .ph-btn.red { background: #d33a3a; }
    .ph-btn.sel { border: 1px solid #f6c95a; color: #f6c95a; }
    .ph-btn:active { filter: brightness(1.25); }
    .ph-input { flex: 1; min-width: 0; border: 1px solid rgba(255,255,255,0.25); border-radius: 12px; background: rgba(0,0,0,0.28);
      color: #fff; font-size: 10px; padding: 5px 8px; outline: none; font-family: inherit; }
    .ph-input::placeholder { color: rgba(255,255,255,0.45); }
    .ph-post { padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.1); }
    .ph-post img { width: 100%; border-radius: 8px; margin-top: 4px; display: block; max-height: 150px; object-fit: cover; }
    .ph-postacts { display: flex; gap: 9px; margin-top: 4px; font-size: 9px; opacity: 0.8; }
    .ph-postacts span { cursor: pointer; }
    .ph-postacts span.lit { color: #ff6b8a; opacity: 1; }
    .ph-gridpics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; }
    .ph-gridpics img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 5px; display: block; }
    .ph-cam { flex: 1; position: relative; border-radius: 10px; overflow: hidden; background: #000; min-height: 0; }
    .ph-cam canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
    .ph-shutter { position: absolute; left: 50%; bottom: 8px; width: 38px; height: 38px; margin-left: -19px; border-radius: 50%;
      border: 3px solid #fff; background: rgba(255,255,255,0.25); cursor: pointer; }
    .ph-flip { position: absolute; right: 8px; top: 8px; border-radius: 12px; border: none; background: rgba(0,0,0,0.45); color: #fff;
      font-size: 9px; font-weight: 700; padding: 5px 7px; cursor: pointer; }
    .ph-badge-live { position: absolute; left: 8px; top: 8px; background: #e33a3a; color: #fff; font-size: 8px; font-weight: 800;
      padding: 3px 6px; border-radius: 8px; letter-spacing: 0.6px; }
    .ph-feedimg { width: 100%; border-radius: 10px; display: block; flex: 1; min-height: 0; object-fit: contain; background: #000; }
    .ph-comments { position: absolute; left: 6px; right: 6px; bottom: 6px; display: flex; flex-direction: column; gap: 2px; pointer-events: none; }
    .ph-comment { font-size: 9px; padding: 3px 6px; border-radius: 8px; background: rgba(0,0,0,0.5); align-self: flex-start; }
    .ph-call { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 4vh 0 2vh; }
    .ph-callav { width: 64px; height: 64px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      font-size: 24px; font-weight: 800; background: #2f8a5a; }
    .ph-callbtns { display: flex; gap: 18px; }
    .ph-callbtn { width: 46px; height: 46px; border-radius: 50%; border: none; font-size: 8px; font-weight: 800; color: #fff; cursor: pointer; }
    .ph-video { width: 100%; height: 100%; object-fit: cover; background: #000; border-radius: 10px; display: block; }
    .ph-switcher { flex: 1; display: flex; gap: 7px; align-items: center; overflow-x: auto; padding: 6px; }
    .ph-card { flex: none; width: 44%; height: 78%; border-radius: 12px; padding: 9px; cursor: pointer;
      box-shadow: 0 6px 16px rgba(0,0,0,0.35); display: flex; flex-direction: column; justify-content: space-between; }
    .ph-banner { position: absolute; left: 50%; top: calc(28px + env(safe-area-inset-top, 0px)); transform: translateX(-50%) translateY(-8px);
      width: min(86%, 320px); display: flex; align-items: center; gap: 7px; padding: 7px 9px; border-radius: 13px;
      background: rgba(36, 38, 46, 0.94); color: #fff; font-size: 10px; z-index: 275; box-shadow: 0 8px 20px rgba(0,0,0,0.45);
      opacity: 0; transition: opacity 0.18s ease, transform 0.18s ease; pointer-events: none; }
    #rp-phone-banner.on { opacity: 1; transform: translateX(-50%) translateY(0); pointer-events: auto; }
    .ph-banner .ph-appic { width: 26px; height: 26px; border-radius: 7px; }
    .ph-banner .ph-appic svg { width: 15px; height: 15px; }
    .ph-empty { font-size: 9px; opacity: 0.6; padding: 10px 0; text-align: center; }
    .ph-songs { flex: 1; overflow-y: auto; }
    .ph-song { display: flex; align-items: center; gap: 7px; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.1); cursor: pointer; font-size: 10px; }
    .ph-song.sel { color: #ffd76a; }
    /* the full-frame camera and Instagram Live views: the picture fills the
       whole screen, the controls float over it (like the phone camera in GTA) */
    .ph-full { position: absolute; left: -12px; right: -12px; top: -22px; bottom: -11px;
      overflow: hidden; background: #000; }
    .ph-full canvas, .ph-full video, .ph-full img { position: absolute; inset: 0; width: 100%; height: 100%;
      object-fit: cover; display: block; background: #000; }
    .ph-full-top { position: absolute; left: 10px; right: 10px; top: 28px; display: flex; align-items: center;
      justify-content: space-between; gap: 5px; z-index: 3; }
    .ph-round { width: 26px; height: 26px; border-radius: 50%; border: none; background: rgba(0,0,0,0.45);
      color: #fff; font-size: 11px; font-weight: 800; display: flex; align-items: center; justify-content: center;
      cursor: pointer; flex: none; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
    .ph-cam-pill { border: none; border-radius: 12px; background: rgba(0,0,0,0.45); color: #fff;
      font-size: 8px; font-weight: 800; letter-spacing: 0.4px; padding: 6px 8px; cursor: pointer; flex: none;
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
    .ph-cam-pill.red { background: #e33a3a; }
    .ph-full-bot { position: absolute; left: 0; right: 0; bottom: 16px; display: flex; align-items: center;
      justify-content: space-between; padding: 0 14px; z-index: 3; }
    .ph-shutter2 { position: static; margin: 0; width: 40px; height: 40px; border-radius: 50%; border: 3px solid #fff;
      background: rgba(255,255,255,0.22); cursor: pointer; flex: none; }
    .ph-thumb { width: 28px; height: 28px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,0.8);
      background: rgba(0,0,0,0.35) center/cover; color: #fff; font-size: 8px; font-weight: 800; cursor: pointer; flex: none; }
    .ph-lv-top { position: absolute; left: 10px; top: 28px; display: flex; align-items: center; gap: 4px; z-index: 3; }
    .ph-lv-badge { display: flex; align-items: center; gap: 3px; background: #e33a3a; color: #fff; font-size: 7.5px;
      font-weight: 900; letter-spacing: 0.5px; padding: 3px 6px; border-radius: 4px; }
    .ph-lv-badge i { width: 4px; height: 4px; border-radius: 50%; background: #fff; animation: phPulse 1.2s infinite; }
    .ph-lv-on { background: #fff; color: #111; font-size: 7px; font-weight: 900; letter-spacing: 0.5px; padding: 3px 5px;
      border-radius: 4px; }
    @keyframes phPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
    .ph-lv-acts { position: absolute; right: 10px; top: 28px; display: flex; align-items: center; gap: 4px; z-index: 3; }
    .ph-lv-side { position: absolute; right: 8px; bottom: 98px; display: flex; flex-direction: column; align-items: center;
      gap: 9px; z-index: 3; }
    .ph-lv-act { display: flex; flex-direction: column; align-items: center; gap: 2px; background: none; border: none;
      color: #fff; padding: 0; cursor: pointer; font-family: inherit; }
    .ph-lv-act svg { width: 19px; height: 19px; fill: none; stroke: #fff; stroke-width: 2; stroke-linecap: round;
      stroke-linejoin: round; filter: drop-shadow(0 1px 3px rgba(0,0,0,0.65)); }
    .ph-lv-act span { font-size: 7.5px; font-weight: 800; text-shadow: 0 1px 3px rgba(0,0,0,0.8); }
    .ph-lv-act.liked svg { fill: #ff3b5c; stroke: #ff3b5c; }
    .ph-lv-foot { position: absolute; left: 10px; right: 70px; bottom: 16px; display: flex; flex-direction: column;
      gap: 4px; z-index: 3; pointer-events: none; }
    .ph-lv-foot > * { pointer-events: auto; }
    .ph-lv-acct { display: flex; align-items: center; gap: 5px; min-width: 0; }
    .ph-lv-av { width: 22px; height: 22px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      background: #d8452f; color: #fff; font-size: 9px; font-weight: 900; border: 1.5px solid #fff; flex: none; }
    .ph-lv-handle { color: #fff; font-size: 9.5px; font-weight: 800; text-shadow: 0 1px 3px rgba(0,0,0,0.85);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ph-lv-sub { border: none; border-radius: 12px; background: #fff; color: #111; font-size: 7.5px; font-weight: 800;
      padding: 4px 8px; cursor: pointer; flex: none; }
    .ph-lv-sub.on { background: rgba(255,255,255,0.28); color: #fff; }
    .ph-lv-cap { color: #fff; font-size: 8px; line-height: 1.35; text-shadow: 0 1px 3px rgba(0,0,0,0.85);
      max-height: 22px; overflow: hidden; }
    .ph-lv-comments { display: flex; flex-direction: column; gap: 2px; max-height: 52px; overflow: hidden; }
    .ph-lv-comment { color: #fff; font-size: 8px; font-weight: 600; line-height: 1.3;
      text-shadow: 0 1px 3px rgba(0,0,0,0.9); }
    .ph-lv-input { display: flex; align-items: center; gap: 4px; }
    .ph-lv-input input { flex: 1; min-width: 0; border: 1px solid rgba(255,255,255,0.55); border-radius: 12px;
      background: rgba(0,0,0,0.3); color: #fff; font-size: 8px; padding: 5px 8px; outline: none; font-family: inherit; }
    .ph-lv-input input::placeholder { color: rgba(255,255,255,0.75); }
    .ph-lv-input button { border: none; border-radius: 12px; background: rgba(255,255,255,0.24); color: #fff;
      font-size: 8px; font-weight: 800; padding: 5px 7px; cursor: pointer; flex: none; }
    .ph-lv-pip { position: absolute; right: 8px; bottom: 16px; width: 54px; height: 76px; border-radius: 8px;
      overflow: hidden; border: 1.5px solid rgba(255,255,255,0.85); background: #111; z-index: 3;
      box-shadow: 0 4px 12px rgba(0,0,0,0.5); }
    .ph-lv-pip canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
    .ph-lv-go { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%); display: flex;
      flex-direction: column; align-items: center; gap: 8px; z-index: 3; text-align: center; }
    .ph-lv-go button { border: none; border-radius: 15px; background: #e33a3a; color: #fff; font-size: 9px;
      font-weight: 900; letter-spacing: 0.8px; padding: 8px 15px; cursor: pointer; box-shadow: 0 6px 18px rgba(0,0,0,0.5); }
    .ph-lv-go .ph-empty { padding: 0 14px; color: rgba(255,255,255,0.9); }
    .ph-lv-hearts { position: absolute; right: 16px; bottom: 128px; width: 30px; height: 150px; pointer-events: none;
      z-index: 2; overflow: hidden; }
    .ph-lv-heart { position: absolute; right: 6px; bottom: 0; color: #ff3b5c; font-size: 16px;
      animation: phHeartUp 1.6s ease-out forwards; }
    @keyframes phHeartUp { 0% { transform: translateY(0) scale(0.6); opacity: 0; } 20% { opacity: 1; }
      100% { transform: translateY(-120px) scale(1.15); opacity: 0; } }
    /* the CARS app: your cars and every model to spawn, in its own colour */
    .ph-carsw { width: 16px; height: 16px; border-radius: 4px; flex: none; border: 1px solid rgba(255,255,255,0.25); }
    .ph-carm-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
    .ph-carm { display: flex; align-items: center; gap: 5px; min-width: 0; border: 1px solid rgba(255,255,255,0.14);
      border-radius: 7px; background: rgba(30, 32, 38, 0.9); color: #fff; padding: 5px 6px; cursor: pointer; font-family: inherit; }
    .ph-carm-n { font-size: 7.5px; font-weight: 700; letter-spacing: 0.2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ph-carcols { display: flex; flex-wrap: wrap; gap: 5px; padding: 2px 0 4px; }
    .ph-carcol { width: 22px; height: 22px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.25); cursor: pointer; }
    .ph-carcol.sel { border-color: #f6c95a; box-shadow: 0 0 8px rgba(246, 201, 90, 0.6); }`;
    document.head.appendChild(s);
  }

  // ---- the phone DOM ---------------------------------------------------------
  let root = null, bodyEl = null, bannerEl = null, timeEl = null;
  let deviceEl = null;
  // the phone is a small device over the city: it scales to a part of the
  // screen (never the whole screen) and can be dragged anywhere by its island bar
  function layoutPhone() {
    if (!deviceEl) return;
    const box = deviceEl.classList.contains('moved') ? null : deviceEl.getBoundingClientRect();
    const h = Math.max(200, window.innerHeight || 400);
    const w = Math.max(200, window.innerWidth || 400);
    // fits the phone's height and its width (a portrait screen holds it too)
    const s = Math.max(0.4, Math.min(1.25, Math.min((h * 0.93) / 424, (w * 0.92) / 216)));
    deviceEl.style.transform = 'scale(' + s.toFixed(3) + ')';
    if (box) deviceEl.style.transformOrigin = 'bottom right';
  }
  function makeDom() {
    if (root) return;
    injectCss();
    root = document.createElement('div');
    root.id = 'rp-phone-root';
    root.innerHTML = `
      <div class="ph-device" id="ph-device">
        <div class="ph-screen">
          <div class="ph-wall"></div>
          <div class="ph-status"><span id="ph-time">${timeStr()}</span>
            <div class="ph-island"></div>
            <span class="ph-sig"><span class="ph-bars"><i style="height:3px"></i><i style="height:4.5px"></i><i style="height:6px"></i><i style="height:8px"></i></span>
              <span class="ph-wifi"><i style="width:7px;height:5px"></i></span>
              <span class="ph-batt"><i></i></span></span></div>
          <div class="ph-body" id="ph-body"></div>
          <div class="ph-homebar" id="ph-homebar"></div>
        </div>
        <div class="ph-grab" id="ph-grab"></div>
        <div class="ph-power" id="ph-power"></div>
      </div>`;
    document.body.appendChild(root);
    deviceEl = $('ph-device');
    bodyEl = $('ph-body');
    timeEl = $('ph-time');
    bannerEl = document.createElement('div');
    bannerEl.id = 'rp-phone-banner';
    bannerEl.className = 'ph-banner';
    document.body.appendChild(bannerEl);
    bannerEl.addEventListener('click', () => {
      const b = P.banner;
      P.banner = null; bannerEl.classList.remove('on');
      if (b) openApp(b.app);
    });
    const bar = $('ph-homebar');
    const goHome = (e) => {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      homebarTap();
    };
    bar.addEventListener('click', goHome);
    bar.addEventListener('touchstart', goHome, { passive: false });
    // the side button locks / wakes the phone
    const power = $('ph-power');
    if (power) {
      const go = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (P.screen === 'lock') { P.screen = 'home'; render(); }
        else { closePhone(); }
      };
      power.addEventListener('touchstart', go, { passive: false });
      power.addEventListener('mousedown', go);
    }
    // drag the phone around the screen by its island bar
    const grab = $('ph-grab');
    if (grab) {
      let drag = null;
      grab.addEventListener('pointerdown', (e) => {
        const r = deviceEl.getBoundingClientRect();
        drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, moved: false };
        grab.setPointerCapture && grab.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      grab.addEventListener('pointermove', (e) => {
        if (!drag) return;
        drag.moved = true;
        const x = Math.max(4, Math.min(window.innerWidth - drag.w - 4, e.clientX - drag.dx));
        const y = Math.max(4, Math.min(window.innerHeight - drag.h - 4, e.clientY - drag.dy));
        deviceEl.classList.add('moved');
        deviceEl.style.transformOrigin = 'top left';
        deviceEl.style.left = x + 'px';
        deviceEl.style.top = y + 'px';
        deviceEl.style.right = 'auto';
        deviceEl.style.bottom = 'auto';
      });
      const up = () => { if (!drag) return; drag = null; layoutPhone(); };
      grab.addEventListener('pointerup', up);
      grab.addEventListener('pointercancel', up);
    }
    window.addEventListener('resize', layoutPhone);
  }

  function homebarTap() {
    if (!P.open) return;
    if (P.screen === 'lock') { P.screen = 'home'; render(); return; }
    if (P.screen === 'app' || P.screen === 'switcher') { P.screen = 'home'; P.appStack = []; render(); return; }
    if (P.screen === 'home') {
      // a second tap on the home bar opens the app switcher
      P.screen = 'switcher'; render();
    }
  }
  function openPhone(screen) {
    makeDom();
    bindServer();
    P.open = true;
    P.screen = screen || (P.screen === 'lock' ? 'lock' : 'home');
    root.classList.add('open');
    layoutPhone();
    if (bannerEl) { bannerEl.classList.remove('on'); }
    if (!online()) send('soc', { op: 'people' });
    else send('soc', { op: 'feed' });
    if (P.people.length === 0) loadPeopleLocal();
    render();
  }
  function closePhone() {
    endCall(true);
    stopBroadcast();
    P.camOn = false;
    if (P.faceStuck) { P.faceStuck = false; releaseSelfieCamera(); }
    P.camGallery = false;
    P.open = false;
    if (root) root.classList.remove('open');
  }
  function openApp(id) {
    // LIVE lives inside Instagram now (Instagram Live): no separate app
    if (id === 'live') { id = 'instagram'; P.instaLive = true; }
    else P.instaLive = false;
    P.app = id; P.screen = 'app';
    if (P.appStack[P.appStack.length - 1] !== id) P.appStack.push(id);
    if (id === 'camera') { P.camOn = true; P.camAcc = 0; }
    else P.camOn = false;
    if (id === 'map') mapInit();
    if (id === 'music') musicInit();
    if (id === 'messages') P.thread = '';
    if (id === 'twitter' || id === 'instagram') send('soc', { op: 'feed' });
    if (!online() && id === 'contacts') loadPeopleLocal();
    render();
  }
  function loadPeopleLocal() {
    // offline test: the local bots stand in as the people in the city, each
    // with their own number (and so does she)
    const out = [];
    const h = myKeyHash();
    const area = ['212', '917', '646', '347', '929'][h % 5];
    const num = area + '-' + String(200 + ((h >> 3) % 800)).padStart(3, '0') + '-' + String(1000 + ((h >> 7) % 9000)).slice(0, 4);
    if (!P.me.phone) P.me.phone = num;
    if (typeof targets !== 'undefined' && targets) {
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const n = (t && t.userData && t.userData.name) || ('PLAYER ' + (i + 1));
        out.push({ sid: 'local' + i, key: 'local' + i, name: n,
          handle: '@' + n.toLowerCase().replace(/[^a-z0-9]/g, ''), avatar: i % 6,
          phone: '212-555-01' + String(10 + i).slice(-2), x: 0, z: 0 });
      }
    }
    P.people = out;
  }
  function myKeyHash() {
    let key = 'local';
    try { if (typeof smDeviceId === 'function') key = smDeviceId() || 'local'; } catch (_) {}
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Math.abs(h | 0);
  }
  function myNumber() { return (P.me && P.me.phone) ? P.me.phone : 'NO NUMBER YET'; }
  function phoneOfSid(sid) {
    const p = P.people.find((x) => x.sid === sid);
    return p && p.phone ? p.phone : '';
  }

  // ---- the game view (camera + live) ------------------------------------------
  function grabGame(w, q, zoom) {
    try {
      if (typeof renderer === 'undefined' || !renderer || !renderer.domElement) return null;
      if (typeof scene !== 'undefined' && typeof camera !== 'undefined') renderer.render(scene, camera);
      const src = renderer.domElement;
      const cv = document.createElement('canvas');
      const ww = w || 320;
      const z = Math.max(1, Math.min(4, zoom || 1));
      cv.width = ww; cv.height = Math.max(1, Math.round(ww * src.height / Math.max(1, src.width)));
      const c = cv.getContext('2d');
      // the zoom crops the middle of the game view (the camera's own lens)
      const sw = src.width / z, sh = src.height / z;
      c.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/jpeg', q || 0.7);
    } catch (_) { return null; }
  }
  // the phone's FRONT ("face") camera: held in front of her face, looking back
  // at her — never the game camera behind her. Used by selfie, FaceTime and
  // going live.
  const camKeep = { p: null, q: null, fov: 70, near: 0.1, aspect: 1 };
  function grabFace(w, q, zoom) {
    if (typeof renderer === 'undefined' || !renderer || !renderer.domElement) return null;
    if (typeof scene === 'undefined' || typeof camera === 'undefined' || !camera) return null;
    if (typeof THREE === 'undefined') return null;
    if (P.faceStuck) {
      // the GTA-style selfie camera: the game camera is already stuck in front
      // of her face this frame (stickSelfieCamera) — draw that view and take
      // the picture, leaving the camera where it is
      try {
        renderer.render(scene, camera);
        const src = renderer.domElement;
        const cv = document.createElement('canvas');
        const ww = w || 180;
        cv.width = ww; cv.height = Math.max(1, Math.round(ww * src.height / Math.max(1, src.width)));
        cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
        return cv.toDataURL('image/jpeg', q || 0.5);
      } catch (_) { return null; }
    }
    const yaw = (typeof state !== 'undefined' && state && typeof state.bodyYaw === 'number') ? state.bodyYaw : 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const hx = head.position.x, hy = head.position.y, hz = head.position.z;
    if (!camKeep.p) { camKeep.p = new THREE.Vector3(); camKeep.q = new THREE.Quaternion(); }
    let dist = 0.95 / Math.max(1, Math.min(4, zoom || 1));
    // never put the phone camera inside a wall behind her: it stops just in
    // front of anything solid (a wall, a prop, a doorway)
    const feetY = hy - 1.65;
    try {
      if (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.blocksAt) {
        let d = 0.24;
        while (d <= dist) {
          if (NYCRolePlay.blocksAt(hx + fx * d, hz + fz * d, feetY, 0.3)) {
            dist = Math.max(0.26, d - 0.16);
            break;
          }
          d += 0.07;
        }
      }
    } catch (_) {}
    // closer camera = wider lens, so her whole face still fits in the shot
    const faceFov = 40 + Math.min(28, Math.max(0, (0.95 - dist) * 36));
    // remember the game's own camera exactly, and put it back untouched
    camera.updateMatrixWorld(true);
    camKeep.p.copy(camera.position);
    camKeep.q.copy(camera.quaternion);
    camKeep.fov = camera.fov;
    camKeep.near = camera.near;
    camKeep.aspect = camera.aspect;
    let out = null;
    try {
      // the camera lives inside the game's camera rig (its parent sits at her
      // head): the phone's spot is worked out in the rig's own local space
      const wp = camKeep.wp || (camKeep.wp = new THREE.Vector3());
      wp.set(hx + fx * dist, hy + 0.16, hz + fz * dist);
      camera.updateWorldMatrix(true, false);
      if (camera.parent) {
        const inv = camKeep.inv || (camKeep.inv = new THREE.Matrix4());
        inv.copy(camera.parent.matrixWorld).invert();
        wp.applyMatrix4(inv);
      }
      camera.position.copy(wp);
      camera.fov = faceFov;
      camera.near = 0.05;
      if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      camera.lookAt(hx, hy + 0.06, hz);
      camera.updateMatrixWorld(true);
      renderer.render(scene, camera);
      const src = renderer.domElement;
      const cv = document.createElement('canvas');
      const ww = w || 180;
      cv.width = ww; cv.height = Math.max(1, Math.round(ww * src.height / Math.max(1, src.width)));
      cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
      out = cv.toDataURL('image/jpeg', q || 0.5);
    } catch (_) { out = null; }
    try {
      camera.position.copy(camKeep.p);
      camera.quaternion.copy(camKeep.q);
      camera.fov = camKeep.fov;
      camera.near = camKeep.near;
      camera.aspect = camKeep.aspect;
      if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    } catch (_) {}
    return out;
  }
  // ---- the GTA / FiveM selfie camera --------------------------------------------
  // Like the phone camera in GTA V / FiveM: on the FRONT (face) lens the game
  // camera itself is stuck to her face — it sits right in front of her face and
  // always looks back at it, following her as she moves and turns; the look
  // stick no longer swings it away. The camera app, the live selfie and a
  // FaceTime selfie all show that same view.
  function selfieOn() {
    if (!P.open || P.screen !== 'app') return false;
    if (P.app === 'camera') return P.camMode === 'front';
    if (P.app === 'facetime') {
      const c = P.call;
      return !!(c && c.cam !== 'back' &&
        (c.state === 'calling' || c.state === 'accepting' || c.state === 'active'));
    }
    if (P.app === 'instagram' && P.instaLive) return P.liveOn && P.liveCam !== 'back';
    return false;
  }
  function selfieZoom() {
    return P.app === 'camera' ? Math.max(1, Math.min(4, P.camZoom || 1)) : 1;
  }
  const faceKeep = { pos: null, tgt: null, inv: null, dist: 0.95 };
  function selfieSpot(zoom) {
    const yaw = (typeof state !== 'undefined' && state && typeof state.bodyYaw === 'number') ? state.bodyYaw : 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const hx = head.position.x, hy = head.position.y, hz = head.position.z;
    let dist = 0.95 / Math.max(1, Math.min(4, zoom || 1));
    // never put the selfie camera inside a wall behind her: it stops just in
    // front of anything solid (a wall, a prop, a doorway)
    const feetY = hy - 1.65;
    try {
      if (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.blocksAt) {
        let d = 0.24;
        while (d <= dist) {
          if (NYCRolePlay.blocksAt(hx + fx * d, hz + fz * d, feetY, 0.3)) {
            dist = Math.max(0.26, d - 0.16);
            break;
          }
          d += 0.07;
        }
      }
    } catch (_) {}
    if (!faceKeep.pos) { faceKeep.pos = new THREE.Vector3(); faceKeep.tgt = new THREE.Vector3(); faceKeep.inv = new THREE.Matrix4(); }
    faceKeep.pos.set(hx + fx * dist, hy + 0.16, hz + fz * dist);
    faceKeep.tgt.set(hx, hy + 0.06, hz);
    faceKeep.dist = dist;
    return faceKeep;
  }
  function faceFovFor(dist) {
    // closer camera = wider lens, so her whole face still fits in the shot
    return 40 + Math.min(28, Math.max(0, (0.95 - dist) * 36));
  }
  function stickSelfieCamera() {
    if (typeof THREE === 'undefined' || typeof camera === 'undefined' || !camera) return false;
    if (typeof head === 'undefined' || !head) return false;
    const s = selfieSpot(selfieZoom());
    try {
      // the camera sits in the game's camera rig (the head group, turned by the
      // look stick): the phone's spot is worked out in the rig's own space
      camera.updateWorldMatrix(true, false);
      if (camera.parent) {
        faceKeep.inv.copy(camera.parent.matrixWorld).invert();
        faceKeep.pos.applyMatrix4(faceKeep.inv);
      }
      camera.position.copy(faceKeep.pos);
      camera.fov = faceFovFor(s.dist);
      camera.near = 0.05;
      if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      camera.lookAt(faceKeep.tgt.x, faceKeep.tgt.y, faceKeep.tgt.z);
      camera.updateMatrixWorld(true);
      return true;
    } catch (_) { return false; }
  }
  // the selfie lens just closed (flipped to the rear lens, left the camera or
  // closed the phone): give the game's camera back exactly as the game keeps
  // it — the game only ever sets its position and its roll, never its turning,
  // so the face camera's aim is cleared here (or the whole view stays turned)
  function releaseSelfieCamera() {
    if (typeof camera === 'undefined' || !camera) return;
    try {
      camera.quaternion.set(0, 0, 0, 1);
      if (camera.rotation) camera.rotation.set(0, 0, 0);
      if (P.faceNear) camera.near = P.faceNear;
      if (P.faceFov) camera.fov = P.faceFov;
      if (camera.updateProjectionMatrix) camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    } catch (_) {}
  }
  function cameraFrame() {
    // the viewfinder: the real game camera for the rear lens, her face for
    // the front (selfie) lens — zoomed by the lens
    const img = P.camMode === 'front' ? grabFace(360, 0.62, P.camZoom) : grabGame(360, 0.62, P.camZoom);
    if (img) P.camLive = img;
    const cv = $('ph-cam-canvas');
    if (!cv) return;
    const c = cv.getContext('2d');
    if (!img) return;
    const im = new Image();
    im.onload = () => {
      const cv2 = $('ph-cam-canvas');
      if (!cv2) return;
      const ctx = cv2.getContext('2d');
      const r = Math.max(cv2.width / im.width, cv2.height / im.height);
      const dw = im.width * r, dh = im.height * r;
      const dx = (cv2.width - dw) / 2, dy = (cv2.height - dh) / 2;
      ctx.save();
      if (P.camMode === 'front') { ctx.translate(cv2.width, 0); ctx.scale(-1, 1); }
      ctx.drawImage(im, dx, dy, dw, dh);
      ctx.restore();
      // the rule of thirds grid and the camera brackets on the viewfinder
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cv2.width / 3, 0); ctx.lineTo(cv2.width / 3, cv2.height);
      ctx.moveTo(cv2.width * 2 / 3, 0); ctx.lineTo(cv2.width * 2 / 3, cv2.height);
      ctx.moveTo(0, cv2.height / 3); ctx.lineTo(cv2.width, cv2.height / 3);
      ctx.moveTo(0, cv2.height * 2 / 3); ctx.lineTo(cv2.width, cv2.height * 2 / 3);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
      const b = 16;
      [[8, 8, b, 0], [8, 8, 0, b], [cv2.width - 8, 8, -b, 0], [cv2.width - 8, 8, 0, b],
        [8, cv2.height - 8, b, 0], [8, cv2.height - 8, 0, -b],
        [cv2.width - 8, cv2.height - 8, -b, 0], [cv2.width - 8, cv2.height - 8, 0, -b]].forEach((l) => {
        ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(l[0] + l[2], l[1] + l[3]); ctx.stroke();
      });
    };
    im.src = img;
  }
  function camFlashFx() {
    const el = $('ph-cam-flash');
    if (!el) return;
    el.style.opacity = '1';
    setTimeout(() => { el.style.opacity = '0'; }, 110);
  }
  function shootPhoto() {
    if (P.camFlash) camFlashFx();
    const img = P.camMode === 'front' ? grabFace(720, 0.8, P.camZoom) : grabGame(760, 0.82, P.camZoom);
    if (!img) return;
    P.photos.unshift({ url: img, at: Date.now(), front: P.camMode === 'front' });
    if (P.photos.length > WP_MAX) P.photos.length = WP_MAX;
    P.camLast = img;
    P.camLastSmall = null;
    smallJpeg(img, 260, 0.6, (small) => { P.camLastSmall = small; });
    toast(P.camFlash ? 'PHOTO SAVED · FLASH' : 'PHOTO SAVED TO GALLERY');
    render();
  }
  function stopBroadcast() {
    // the broadcast's video and sound close together
    if (P.liveOn || P.liveViewers) {
      Object.keys(P.liveViewers || {}).forEach((sid) => {
        const v = P.liveViewers[sid];
        try { if (v && v.pc) v.pc.close(); } catch (_) {}
      });
      P.liveViewers = {};
      if (P.liveStream) { P.liveStream.getTracks().forEach((t) => t.stop()); P.liveStream = null; }
      if (P.liveVideoStream) { P.liveVideoStream.getTracks().forEach((t) => t.stop()); P.liveVideoStream = null; }
      P.liveCanvas = null; P.liveCtx = null;
      P.liveAudio = false;
    }
    if (!P.liveOn) return;
    P.liveOn = false;
    P.liveJpg = null;
    send('live', { on: 0 });
  }
  // ---- live video: a REAL live video stream (WebRTC) of the phone camera -----
  // The camera view is drawn onto a canvas at ~12 fps and that canvas is the
  // video track: the watcher watches a live video, not still pictures. The
  // camera is the phone's front (face) camera by default and can be flipped to
  // the rear (the game camera) like the FiveM phone camera.
  function makeLiveVideo() {
    if (P.liveVideoStream) return P.liveVideoStream;
    try {
      const cv = document.createElement('canvas');
      cv.width = 192; cv.height = 108;
      const ctx = cv.getContext('2d');
      if (!ctx || !cv.captureStream) return null;
      const stream = cv.captureStream(12);
      P.liveCanvas = cv; P.liveCtx = ctx; P.liveVideoStream = stream;
      return stream;
    } catch (_) { return null; }
  }
  function liveDraw(dt) {
    if (!P.liveOn || !P.liveCanvas || !P.liveCtx) return;
    P.liveDrawAt = (P.liveDrawAt || 0) + (dt || 0.016);
    if (P.liveDrawAt < 0.08) return;
    P.liveDrawAt = 0;
    // face camera (front) or the game camera behind her (rear)
    const img = P.liveCam === 'back' ? grabGame(192, 0.55, 1) : grabFace(192, 0.55, 1);
    if (!img) return;
    const im = new Image();
    im.onload = () => {
      const cv = P.liveCanvas, ctx = P.liveCtx;
      if (!cv || !ctx) return;
      try { ctx.drawImage(im, 0, 0, cv.width, cv.height); } catch (_) {}
    };
    im.src = img;
  }
  function liveStartMedia() {
    if (P.liveVideoStream || P.liveStream) return;
    if (typeof RTCPeerConnection === 'undefined') return;
    makeLiveVideo();
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { P.liveAudio = true; render(); return; }
    navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then((st) => {
      if (!P.liveOn) { st.getTracks().forEach((t) => t.stop()); return; }
      P.liveStream = st;
      P.liveAudio = true;
      // a viewer that already asked gets the sound now too
      Object.keys(P.liveViewers || {}).forEach((sid) => {
        const v = P.liveViewers[sid];
        if (!v || !v.pc) return;
        const t = st.getTracks()[0];
        if (!t) return;
        try {
          if (v.audioTx) v.audioTx.sender.replaceTrack(t);
          else if (!v.mic) v.mic = v.pc.addTrack(t, st);
        } catch (_) {}
      });
      render();
    }).catch(() => { toast('NO MIC FOR THE LIVE'); P.liveAudio = true; render(); });
  }
  function liveStopWatchAudio() {
    const w = P.watchAudio;
    if (!w) return;
    try { w.pc.close(); } catch (_) {}
    if (w.audio) { try { w.audio.pause(); } catch (_) {} if (w.audio.parentNode) w.audio.parentNode.removeChild(w.audio); }
    const v = $('ph-live-video');
    if (v) { try { v.pause(); } catch (_) {} v.srcObject = null; v.style.display = 'none'; }
    P.watchAudio = null;
  }
  function liveWatchAudio(sid) {
    if (!sid || typeof RTCPeerConnection === 'undefined') return;
    if (P.watchAudio && P.watchAudio.peer === sid) return;
    liveStopWatchAudio();
    const pc = new RTCPeerConnection({ iceServers: STUN });
    const w = P.watchAudio = { peer: sid, pc: pc, audio: null, stream: null, candQ: [] };
    pc.onicecandidate = (e) => {
      if (e && e.candidate) send('sig', { to: sid, kind: 'live', call: 'cand', cand: e.candidate });
    };
    pc.ontrack = (e) => {
      const st = (e.streams && e.streams[0]) ? e.streams[0] : null;
      if (!st) return;
      w.stream = st;
      const v = $('ph-live-video');
      if (v) {
        // the live video plays right in the live view (with its sound)
        try {
          if (v.srcObject !== st) v.srcObject = st;
          v.muted = false;
          v.style.display = 'block';
          const pr = v.play(); if (pr && pr.catch) pr.catch(() => {});
        } catch (_) {}
        const img = $('ph-live-img');
        if (img) img.style.display = 'none';
        return;
      }
      if (!w.audio) {
        const a = document.createElement('audio');
        a.autoplay = true; a.style.display = 'none';
        document.body.appendChild(a);
        w.audio = a;
        try { a.srcObject = st; const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (_) {}
      }
    };
    try {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => {
        send('sig', { to: sid, kind: 'live', call: 'offer', sdp: pc.localDescription.sdp });
      }).catch(() => {});
    } catch (_) {}
  }
  function liveFrame() {
    if (!P.liveOn) return;
    // fallback pictures for a watcher that cannot take the video track
    const img = P.liveCam === 'back' ? grabGame(180, 0.42, 1) : grabFace(180, 0.45, 1);
    if (!img) return;
    P.liveJpg = img;
    if (!send('live', { on: 1, jpg: img }) && P.open && P.screen === 'app' && P.app === 'instagram' && P.instaLive) livePaint();
  }

  // ---- music -----------------------------------------------------------------
  function musicInit() {
    if (P.musicList.length) return;
    try {
      if (typeof menuMusicTracks === 'function') {
        const list = menuMusicTracks();
        if (Array.isArray(list)) P.musicList = list.map((t) => (typeof t === 'string' ? { title: t.replace(/^.*\//, '').replace(/\.(mp3|m4a|ogg)$/i, ''), url: t } : t));
      }
    } catch (_) {}
  }
  function musicPlay(i) {
    musicInit();
    if (!P.musicList.length) { toast('NO SONGS ON THIS PHONE'); return; }
    if (i !== undefined) P.musicIdx = (i + P.musicList.length) % P.musicList.length;
    const t = P.musicList[P.musicIdx];
    try {
      if (!P.audio) { P.audio = new Audio(); P.audio.addEventListener('ended', () => { P.musicIdx = (P.musicIdx + 1) % P.musicList.length; musicPlay(); }); }
      P.audio.src = (typeof t === 'string') ? t : (t.url || '');
      const pr = P.audio.play();
      if (pr && pr.catch) pr.catch(() => {});
      P.musicOn = true;
    } catch (_) { P.musicOn = false; }
    render();
  }
  function musicToggle() {
    if (!P.audio) { musicPlay(); return; }
    if (P.musicOn) { try { P.audio.pause(); } catch (_) {} P.musicOn = false; }
    else { try { P.audio.play(); P.musicOn = true; } catch (_) {} }
    render();
  }

  // ---- FaceTime: 1:1 WebRTC through the room's signaling ---------------------
  function callClear(keep) {
    const c = P.call;
    try { if (c.pc) { c.pc.onicecandidate = null; c.pc.ontrack = null; c.pc.close(); } } catch (_) {}
    try { if (c.stream) c.stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
    try { if (c.videoTimer) clearInterval(c.videoTimer); } catch (_) {}
    try { if (c.videoStream) c.videoStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
    P.call = { state: 'idle' };
    if (!keep && P.screen === 'app' && P.app === 'facetime') render();
  }
  // the call's camera is the phone camera: her face (front) or the game
  // camera (rear) — the flip button switches it, as a real video track
  function callAddVideo(pc, call) {
    try {
      const cv = document.createElement('canvas');
      cv.width = 192; cv.height = 108;
      const ctx = cv.getContext('2d');
      if (!ctx || !cv.captureStream) return false;
      call.cam = call.cam || 'front';
      let busy = false;
      const timer = setInterval(() => {
        if (busy) return;
        busy = true;
        const img = call.cam === 'back' ? grabGame(192, 0.5, 1) : grabFace(192, 0.5, 1);
        if (!img) { busy = false; return; }
        const im = new Image();
        im.onload = () => {
          try { ctx.drawImage(im, 0, 0, cv.width, cv.height); } catch (_) {}
          busy = false;
        };
        im.onerror = () => { busy = false; };
        im.src = img;
      }, 110);
      const stream = cv.captureStream(12);
      stream.getTracks().forEach((t) => { try { pc.addTrack(t, stream); } catch (_) {} });
      call.videoTimer = timer;
      call.videoStream = stream;
      return true;
    } catch (_) { return false; }
  }
  function callNew(peer, sdp, incoming) {
    const pc = new RTCPeerConnection({ iceServers: STUN });
    const call = { state: incoming ? 'accepting' : 'calling', peerSid: peer.sid || '', peerName: peer.name || 'NEW YORKER',
      pc: pc, stream: null, remote: null, sdp: sdp || null, candQ: [], using: false, frames: 0, frameT: 0, audioTx: null };
    P.call = call;
    pc.onicecandidate = (e) => {
      if (e && e.candidate && P.call === call) {
        send('sig', { to: call.peerSid, kind: 'face', call: 'cand', cand: e.candidate });
      }
    };
    pc.ontrack = (e) => {
      if (!P.call || P.call !== call) return;
      call.remote = (e.streams && e.streams[0]) ? e.streams[0] : null;
      attachRemote();
    };
    // the phone camera's own video (her face / the game view): a canvas track
    callAddVideo(pc, call);
    // the audio line is opened now; her mic joins it the moment it is allowed
    // (never wait for the permission before the call can connect)
    try { call.audioTx = pc.addTransceiver('audio', { direction: 'sendrecv' }); } catch (_) {}
    const attachMic = (st) => {
      if (P.call !== call) { st.getTracks().forEach((t) => t.stop()); return; }
      call.stream = st;
      const t = st.getTracks()[0];
      if (!t) return;
      try {
        if (call.audioTx) call.audioTx.sender.replaceTrack(t);
        else pc.addTrack(t, st);
      } catch (_) {}
    };
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(attachMic).catch(() => {});
    }
    offerCall(call, incoming);
    return call;
  }
  function offerCall(call, incoming) {
    if (P.call !== call || !call.pc) return;
    if (incoming) {
      // the callee answers the offer that came in
      call.pc.setRemoteDescription({ type: 'offer', sdp: call.sdp }).then(() => call.pc.createAnswer()).then((a) => {
        if (P.call !== call) return null;
        return call.pc.setLocalDescription(a).then(() => {
          send('sig', { to: call.peerSid, kind: 'face', call: 'answer', sdp: a.sdp });
          call.state = 'active';
          flushCand(call);
          render();
        });
      }).catch(() => { toast('CALL FAILED'); callClear(); });
      return;
    }
    call.pc.createOffer().then((o) => {
      if (P.call !== call) return null;
      return call.pc.setLocalDescription(o).then(() => {
        call.sdp = o.sdp;
        send('sig', { to: call.peerSid, kind: 'face', call: 'offer', sdp: o.sdp });
      });
    }).catch(() => { toast('CALL FAILED'); callClear(); });
    call.sdp = null;
    render();
  }
  function flushCand(call) {
    if (!call || !call.pc || !call.pc.remoteDescription) return;
    while (call.candQ.length) {
      const c = call.candQ.shift();
      try { call.pc.addIceCandidate(c); } catch (_) {}
    }
  }
  function attachRemote() {
    const c = P.call;
    const v = $('ph-fc-video');
    if (v && c && c.remote) {
      try {
        v.srcObject = c.remote;
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
      const im = $('ph-fc-img');
      if (im) im.style.display = 'none';
    }
  }
  function startCall(peer) {
    if (P.call.state !== 'idle') { toast('ALREADY ON A CALL'); return; }
    if (!online()) { toast('CALLS NEED THE ONLINE CITY'); return; }
    P.app = 'facetime'; P.screen = 'app';
    if (typeof RTCPeerConnection === 'undefined') { toast('NO CALLS ON THIS BROWSER'); return; }
    const call = callNew({ sid: peer.sid, name: peer.name }, null, false);
    render();
  }
  function endCall(silent) {
    const c = P.call;
    if (!c || c.state === 'idle') return;
    if (!silent && c.peerSid) send('sig', { to: c.peerSid, kind: 'face', call: 'end' });
    if (!silent && c.state === 'incoming' && c.peerSid) send('sig', { to: c.peerSid, kind: 'face', call: 'reject' });
    callClear(true);
    if (!silent && P.screen === 'app' && P.app === 'facetime') render();
  }

  // ---- server messages --------------------------------------------------------
  function bindServer() {
    if (typeof RPWorld === 'undefined' || P.ready) return;
    P.ready = true;
    RPWorld.on('soc', onSoc);
    RPWorld.on('dm', onDm);
    RPWorld.on('sig', onSig);
    RPWorld.on('live', onLive);
  }
  function onSoc(d) {
    if (!d || typeof d !== 'object') return;
    const op = String(d.op || '');
    if (op === 'feed') {
      P.feed = Array.isArray(d.posts) ? d.posts : [];
      P.follows = Array.isArray(d.follows) ? d.follows : [];
      if (d.me) P.me = d.me;
      if (P.open && (P.app === 'twitter' || P.app === 'instagram')) render();
      return;
    }
    if (op === 'people') {
      P.people = Array.isArray(d.people) ? d.people : [];
      if (P.open && P.app === 'contacts') render();
      return;
    }
    if (op === 'new') {
      const p = d.post;
      if (!p) return;
      if (!P.feed.some((x) => x.id === p.id)) P.feed.push(p);
      if (P.feed.length > 80) P.feed.splice(0, P.feed.length - 80);
      if (!(P.open && P.screen === 'app' && (P.app === 'twitter' || P.app === 'instagram'))) {
        banner(p.kind === 'gram' ? 'instagram' : 'twitter', String(p.name || 'NEW YORKER'), String(p.text || 'posted a photo').slice(0, 60));
      } else render();
      return;
    }
    if (op === 'update') {
      const p = d.post;
      if (!p) return;
      for (let i = 0; i < P.feed.length; i++) if (P.feed[i].id === p.id) { P.feed[i] = p; break; }
      if (P.open && (P.app === 'twitter' || P.app === 'instagram')) render();
    }
  }
  function onDm(d) {
    if (!d || typeof d !== 'object') return;
    const op = String(d.op || '');
    if (op === 'msg') {
      const m = d.m;
      if (!m) return;
      const mine = m.fromSid === mySid();
      const sid = mine ? String(m.toSid || '') : String(m.fromSid || '');
      if (!sid) return;
      if (!P.threads[sid]) P.threads[sid] = [];
      P.threads[sid].push({ mine: mine, text: String(m.text || ''), at: m.at || Date.now() });
      if (P.threads[sid].length > 60) P.threads[sid].splice(0, P.threads[sid].length - 60);
      if (mine) return;
      if (P.open && P.screen === 'app' && P.app === 'messages' && P.thread === sid) render();
      else banner('messages', String(m.fromName || 'NEW MESSAGE').slice(0, 20), String(m.text || '').slice(0, 60));
    }
  }
  function onSig(d) {
    if (!d || typeof d !== 'object') return;
    const kind = String(d.kind || '');
    if (kind === 'live') { onSigLive(d); return; }
    if (kind !== 'face') return;
    const op = String(d.call || '');
    const from = String(d.from || '');
    if (!from) return;
    if (op === 'offer') {
      if (P.call.state !== 'idle') {
        // busy: decline
        send('sig', { to: from, kind: 'face', call: 'reject' });
        return;
      }
      const peer = P.people.find((x) => x.sid === from) || { sid: from, name: String(d.name || 'NEW YORKER') };
      P.call = { state: 'incoming', peerSid: from, peerName: peer.name || 'NEW YORKER', sdp: d.sdp || '', pc: null, stream: null, remote: null, candQ: [] };
      if (P.open && P.app !== 'live') render();
      else banner('facetime', String(peer.name || 'NEW YORKER'), 'INCOMING CALL');
      return;
    }
    if (op === 'answer') {
      const c = P.call;
      if (!c || !c.pc || c.peerSid !== from) return;
      c.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }).then(() => {
        c.state = 'active';
        flushCand(c);
        render();
      }).catch(() => { toast('CALL FAILED'); callClear(); });
      return;
    }
    if (op === 'cand') {
      const c = P.call;
      if (!c || c.peerSid !== from) return;
      if (c.pc && c.pc.remoteDescription) { try { c.pc.addIceCandidate(d.cand); } catch (_) {} }
      else c.candQ.push(d.cand);
      return;
    }
    if (op === 'reject' || op === 'end') {
      const c = P.call;
      if (!c || c.peerSid !== from) return;
      if (c.state === 'active') toast(op === 'end' ? 'CALL ENDED' : 'CALL DECLINED');
      callClear();
      if (P.open && P.app === 'facetime') render();
    }
  }
  // the live's sound connection: the watcher offers, the broadcaster answers
  // with her microphone, and the watcher plays it
  function onSigLive(d) {
    const from = String(d.from || '');
    const op = String(d.call || '');
    if (!from) return;
    if (op === 'offer' && P.liveOn) {
      if (typeof RTCPeerConnection === 'undefined') return;
      if (!P.liveViewers) P.liveViewers = {};
      if (P.liveViewers[from]) return;
      const pc = new RTCPeerConnection({ iceServers: STUN });
      const v = P.liveViewers[from] = { pc: pc, mic: null, audioTx: null };
      pc.onicecandidate = (e) => {
        if (e && e.candidate) send('sig', { to: from, kind: 'live', call: 'cand', cand: e.candidate });
      };
      const vs = makeLiveVideo();
      if (vs) vs.getTracks().forEach((t) => { try { pc.addTrack(t, vs); } catch (_) {} });
      // the audio line is opened straight away and her mic joins it when it is
      // allowed — the answer never waits for a microphone permission
      try { v.audioTx = pc.addTransceiver('audio', { direction: 'sendrecv' }); } catch (_) {}
      pc.setRemoteDescription({ type: 'offer', sdp: d.sdp }).then(() => pc.createAnswer()).then((a) => {
        return pc.setLocalDescription(a).then(() => {
          send('sig', { to: from, kind: 'live', call: 'answer', sdp: pc.localDescription.sdp });
        });
      }).catch(() => {});
      const addMic = (st) => {
        P.liveStream = st;
        P.liveAudio = true;
        const t = st.getTracks()[0];
        if (!t) return;
        try {
          if (v.audioTx) v.audioTx.sender.replaceTrack(t);
          else v.mic = pc.addTrack(t, st);
        } catch (_) {}
      };
      if (P.liveStream) {
        const t = P.liveStream.getTracks()[0];
        if (t && v.audioTx) { try { v.audioTx.sender.replaceTrack(t); } catch (_) {} }
      } else if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then((st) => {
          if (!P.liveOn) { st.getTracks().forEach((t) => t.stop()); return; }
          addMic(st);
        }).catch(() => { P.liveAudio = true; });
      } else { P.liveAudio = true; }
      return;
    }
    if (op === 'answer' && P.watchAudio && P.watchAudio.peer === from) {
      const w = P.watchAudio;
      try {
        w.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }).then(() => {
          // candidates that came in before the answer are added now
          while (w.candQ && w.candQ.length) {
            const c = w.candQ.shift();
            try { w.pc.addIceCandidate(c).catch(() => {}); } catch (_) {}
          }
        }).catch(() => {});
      } catch (_) {}
      return;
    }
    if (op === 'cand') {
      const v = P.liveViewers && P.liveViewers[from];
      const pc = v ? v.pc : ((P.watchAudio && P.watchAudio.peer === from) ? P.watchAudio.pc : null);
      if (pc && pc.remoteDescription) { try { pc.addIceCandidate(d.cand).catch(() => {}); } catch (_) {} }
      else if (P.watchAudio && P.watchAudio.peer === from) { (P.watchAudio.candQ = P.watchAudio.candQ || []).push(d.cand); }
    }
  }
  function onLive(d) {
    if (!d || typeof d !== 'object') return;
    const from = String(d.from || '');
    if (!from) return;
    const to = String(d.to || '');
    if (to && to !== mySid()) return; // a call's frame meant for somebody else
    // the game view frames of a FaceTime call go straight to the call screen
    if (String(d.call || '') === 'fc' && d.jpg) {
      const c = P.call;
      if (c && c.peerSid === from) {
        c.frames = (c.frames || 0) + 1;
        c.lastJpg = d.jpg;
        const im = $('ph-fc-img');
        if (im) { im.src = d.jpg; im.style.display = 'block'; }
        const v = $('ph-fc-video');
        if (v && !c.remote) v.style.display = 'none';
      }
      return;
    }
    if (d.on) {
      if (d.jpg) {
        P.liveFrames[from] = { jpg: d.jpg, name: String(d.name || 'NEW YORKER'), at: Date.now() };
        if (P.open && P.screen === 'app' && (P.app === 'live' || (P.app === 'instagram'))) {
          if (P.instaLive || P.app === 'live') livePaint(); else render();
        }
      }
    } else if (d.on !== undefined) {
      delete P.liveFrames[from];
    }
    if (d.like) {
      // a heart from somebody watching the live
      P.liveLikes = (P.liveLikes | 0) + 1;
      if (P.open && P.screen === 'app' && P.app === 'instagram' && P.instaLive) {
        floatHeart();
        const el = document.querySelector('#rp-phone-root [data-live-like] span');
        if (el) el.textContent = String(P.liveLikes | 0);
      }
    }
    if (d.text) {
      P.liveComments.push({ from: from, text: String(d.text).slice(0, 80), at: Date.now() });
      if (P.liveComments.length > 6) P.liveComments.shift();
      if (P.open && P.screen === 'app' && P.app === 'instagram' && P.instaLive) livePaint();
    }
  }
  // a smaller copy of a photo for the posts (the room message stays light)
  function smallJpeg(url, w, q, cb) {
    try {
      const im = new Image();
      im.onload = () => {
        const cv = document.createElement('canvas');
        const r = Math.min(1, (w || 280) / Math.max(1, im.width));
        cv.width = Math.max(1, Math.round(im.width * r));
        cv.height = Math.max(1, Math.round(im.height * r));
        const c = cv.getContext('2d');
        if (!c) { cb(url); return; }
        c.drawImage(im, 0, 0, cv.width, cv.height);
        cb(cv.toDataURL('image/jpeg', q || 0.55));
      };
      im.onerror = () => cb(url);
      im.src = url;
    } catch (_) { cb(url); }
  }
  function banner(app, title, text) {
    if (!bannerEl) makeDom();
    if (!bannerEl) return;
    P.banner = { app: app, title: title, text: text };
    const a = appDef(app) || { col: '#444' };
    bannerEl.innerHTML = `<div class="ph-appic" style="background:${a.col}">${ICON[app] || ''}</div>
      <div class="ph-grow"><div class="ph-name">${esc(title)}</div><div class="ph-sub">${esc(text)}</div></div>`;
    bannerEl.classList.add('on');
    clearTimeout(P.bannerTimer);
    P.bannerTimer = setTimeout(() => { bannerEl.classList.remove('on'); }, 4200);
  }
  function livePaint() {
    const img = $('ph-live-img');
    const vid = $('ph-live-video');
    // her own broadcast: her own camera as a live video (the canvas track)
    if (P.liveOn && vid) {
      if (P.liveVideoStream && vid.srcObject !== P.liveVideoStream) {
        try { vid.srcObject = P.liveVideoStream; vid.muted = true; } catch (_) {}
      }
      vid.style.display = 'block';
      if (img) img.style.display = 'none';
      const pr = vid.play(); if (pr && pr.catch) pr.catch(() => {});
      paintLiveComments();
      return;
    }
    // watching somebody: their live video (WebRTC), the pictures are the fallback
    if (vid && P.watchAudio && P.watchAudio.stream) {
      try {
        if (vid.srcObject !== P.watchAudio.stream) vid.srcObject = P.watchAudio.stream;
        vid.muted = false;
      } catch (_) {}
      vid.style.display = 'block';
      if (img) img.style.display = 'none';
      const pr = vid.play(); if (pr && pr.catch) pr.catch(() => {});
      paintLiveComments();
      return;
    }
    if (vid) vid.style.display = 'none';
    const keys = Object.keys(P.liveFrames);
    if (!keys.length) { paintLiveComments(); return; }
    let best = null, bestKey = '';
    for (let i = 0; i < keys.length; i++) {
      const f = P.liveFrames[keys[i]];
      if (!best || f.at > best.at) { best = f; bestKey = keys[i]; }
    }
    if (best) {
      if (img) {
        img.style.display = 'block';
        if (img.getAttribute('src') !== best.jpg) img.src = best.jpg;
      }
      // hear the live: connect to the broadcaster's video + microphone
      const who = bestKey;
      if (who) liveWatchAudio(who);
    }
    paintLiveComments();
  }
  function paintLiveComments() {
    const cw = $('ph-live-comments');
    if (cw) {
      cw.innerHTML = P.liveComments.map((c) => `<div class="ph-lv-comment">${esc(c.text)}</div>`).join('');
    }
  }
  // the little preview box in the bottom right of the live: her own camera
  // (the face on the front lens, the game on the rear) — like the dual-camera
  // preview on Instagram Live
  function paintLivePip() {
    const cv = $('ph-live-pip');
    if (!cv) return;
    const face = !P.liveOn || P.liveCam !== 'back';
    const img = face ? grabFace(120, 0.5) : grabGame(140, 0.5);
    if (!img) return;
    const im = new Image();
    im.onload = () => {
      const c = cv.getContext('2d');
      if (!c) return;
      try { c.drawImage(im, 0, 0, cv.width, cv.height); } catch (_) {}
    };
    im.src = img;
  }
  function floatHeart() {
    const box = $('ph-live-hearts');
    if (!box) return;
    const h = document.createElement('span');
    h.className = 'ph-lv-heart';
    h.textContent = '♥';
    h.style.right = (4 + Math.floor(Math.random() * 6)) + 'px';
    box.appendChild(h);
    setTimeout(() => { if (h.parentNode) h.parentNode.removeChild(h); }, 1700);
  }

  // ---- Map app: the real city streets, you, the players -----------------------
  function mapInit() {
    P.mapCanvas = $('ph-map-canvas');
    const cv = P.mapCanvas;
    if (!cv) return;
    const draw = () => drawMap();
    if (!cv.__bound) {
      cv.__bound = true;
      cv.addEventListener('click', (e) => {
        const r = cv.getBoundingClientRect();
        const v = mapScreenToWorld(e.clientX - r.left, e.clientY - r.top);
        if (v) {
          P.wp = { x: v.x, z: v.z };
          toast('CHECKPOINT SET');
          drawMap();
        }
      });
    }
    drawMap();
  }
  function mapView() {
    const cv = P.mapCanvas;
    const st = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.state) ? NYCRolePlay.state : null;
    if (!st || !st.streets) return null;
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < st.streets.length; i++) {
      const pts = st.streets[i].pts || [];
      for (let k = 0; k < pts.length; k++) {
        if (pts[k][0] < minX) minX = pts[k][0];
        if (pts[k][0] > maxX) maxX = pts[k][0];
        if (pts[k][1] < minZ) minZ = pts[k][1];
        if (pts[k][1] > maxZ) maxZ = pts[k][1];
      }
    }
    if (!isFinite(minX)) return null;
    const w = cv ? cv.clientWidth || 320 : 320, h = cv ? cv.clientHeight || 200 : 200;
    const span = Math.max(maxX - minX, maxZ - minZ) * 1.06;
    const scale = Math.min(w, h) / span;
    return { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, scale: scale,
      ox: w / 2 - ((minX + maxX) / 2) * scale, oz: h / 2 - ((minZ + maxZ) / 2) * scale };
  }
  function mapScreenToWorld(sx, sy) {
    const v = P.mapView;
    if (!v) return null;
    return { x: (sx - v.ox) / v.scale, z: (sy - v.oz) / v.scale };
  }
  function drawMap() {
    const cv = $('ph-map-canvas');
    if (!cv) return;
    const st = (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.state) ? NYCRolePlay.state : null;
    const w = cv.width = cv.clientWidth || 320, h = cv.height = cv.clientHeight || 200;
    const c = cv.getContext('2d');
    c.fillStyle = '#10161e'; c.fillRect(0, 0, w, h);
    if (!st || !st.streets) return;
    const v = P.mapView = mapView();
    if (!v) return;
    // buildings
    c.fillStyle = '#1b2530';
    const bl = st.buildings || [];
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (Math.abs(b.bx1 - b.bx0) > 400) continue;
      const x = b.bx0 * v.scale + v.ox, y = b.bz0 * v.scale + v.oz;
      c.fillRect(x, y, Math.max(1, (b.bx1 - b.bx0) * v.scale), Math.max(1, (b.bz1 - b.bz0) * v.scale));
    }
    // streets
    c.strokeStyle = '#3f4a56'; c.lineWidth = 1.4;
    c.beginPath();
    for (let i = 0; i < st.streets.length; i++) {
      const pts = st.streets[i].pts || [];
      if (pts.length < 2) continue;
      c.moveTo(pts[0][0] * v.scale + v.ox, pts[0][1] * v.scale + v.oz);
      for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0] * v.scale + v.ox, pts[k][1] * v.scale + v.oz);
    }
    c.stroke();
    // players
    if (typeof RPWorld !== 'undefined' && RPWorld.online) {
      const pl = RPWorld.players();
      c.fillStyle = '#f6c95a';
      for (let i = 0; i < pl.length; i++) {
        const px = pl[i].x * v.scale + v.ox, pz = pl[i].z * v.scale + v.oz;
        c.beginPath(); c.arc(px, pz, 3, 0, Math.PI * 2); c.fill();
      }
    }
    // me
    if (typeof head !== 'undefined' && head && (!st.interior)) {
      const mx = head.position.x * v.scale + v.ox, mz = head.position.z * v.scale + v.oz;
      c.fillStyle = '#3ad07a';
      c.beginPath(); c.arc(mx, mz, 5, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke();
    }
    // checkpoint
    if (P.wp) {
      const wx = P.wp.x * v.scale + v.ox, wz = P.wp.z * v.scale + v.oz;
      c.strokeStyle = '#ff5a5a'; c.lineWidth = 2;
      c.beginPath(); c.arc(wx, wz, 6, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(wx - 9, wz); c.lineTo(wx + 9, wz); c.moveTo(wx, wz - 9); c.lineTo(wx, wz + 9); c.stroke();
    }
  }

  // ---- screens ---------------------------------------------------------------
  function statusIcons() { return ''; }
  function lockHtml() {
    return `<div class="ph-lock" id="ph-lock">
      <div style="text-align:center"><div class="ph-lock-time">${timeStr()}</div><div class="ph-lock-date">${dateStr()}</div></div>
      <div class="ph-lock-hint">SWIPE UP TO OPEN</div></div>`;
  }
  function appIconHtml(a, big) {
    let badge = '';
    if (a.id === 'messages') {
      let n = 0;
      Object.keys(P.threads).forEach((k) => {
        const list = P.threads[k];
        if (list && list.length && !list[list.length - 1].mine) n++;
      });
      if (n > 0) badge = `<div class="ph-badge">${n}</div>`;
    }
    return `<div class="ph-app" data-app="${a.id}"><div class="ph-appic" style="background:${a.col}">${ICON[a.id] || ''}${badge}</div>
      ${big === false ? '' : `<div class="ph-appn">${a.name}</div>`}</div>`;
  }
  function homeHtml() {
    let grid = '';
    for (let i = 0; i < APPS.length; i++) grid += appIconHtml(APPS[i]);
    let dock = '';
    for (let i = 0; i < DOCK_APPS.length; i++) {
      const a = appDef(DOCK_APPS[i]);
      if (a) dock += appIconHtml(a, false);
    }
    return `<div class="ph-grid">${grid}</div><div class="ph-dock">${dock}</div>`;
  }
  function avatar(name, idx) {
    const n = String(name || 'N');
    const ch = n.trim().charAt(0).toUpperCase() || 'N';
    return `<div class="ph-av" style="background:${AVATAR_COL[(idx | 0) % AVATAR_COL.length]}">${esc(ch)}</div>`;
  }
  function appBar(title, extra) {
    return `<div class="ph-bar"><button class="ph-back" data-go="home">‹ HOME</button><div class="ph-h">${esc(title)}</div>${extra || ''}</div>`;
  }
  function contactsHtml() {
    let rows = '';
    const list = P.people;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      rows += `<div class="ph-row"><span data-contact="${esc(p.sid)}">${avatar(p.name, p.avatar || i)}</span>
        <div class="ph-grow" data-contact="${esc(p.sid)}"><div class="ph-name">${esc(p.name)}</div><div class="ph-sub">${esc(p.phone || p.handle || '@newyorker')} · ONLINE</div></div>
        <button class="ph-btn" data-msg="${esc(p.sid)}">MSG</button>
        <button class="ph-btn hot" data-call="${esc(p.sid)}">FACE</button></div>`;
    }
    const mine = `<div class="ph-row" style="border:none"><div class="ph-grow"><div class="ph-sub">YOUR NUMBER</div><div class="ph-name">${esc(myNumber())}</div></div></div>`;
    if (!rows) rows = '<div class="ph-empty">NOBODY ELSE IS IN THE CITY RIGHT NOW</div>';
    return `<div class="ph-appview">${appBar('CONTACTS', '<button class="ph-btn" data-life-board="1">TOP</button><button class="ph-btn" data-soc-refresh="1">↻</button>')}
      ${mine}<div class="ph-scroll">${rows}</div></div>`;
  }
  function threadTitle(sid) {
    const p = P.people.find((x) => x.sid === sid);
    return p ? p.name : 'NEW YORKER';
  }
  function messagesHtml() {
    if (P.thread) {
      const list = P.threads[P.thread] || [];
      let msgs = '';
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        msgs += `<div style="display:flex;justify-content:${m.mine ? 'flex-end' : 'flex-start'};padding:2px 0">
          <div style="max-width:72%;padding:7px 11px;border-radius:16px;font-size:12px;background:${m.mine ? '#2f9a5a' : 'rgba(255,255,255,0.18)'}">${esc(m.text)}</div></div>`;
      }
      if (!msgs) msgs = '<div class="ph-empty">SAY SOMETHING</div>';
      return `<div class="ph-appview">${appBar(threadTitle(P.thread), '<button class="ph-btn red" data-call-thread="1">CALL</button>')}
        <div class="ph-scroll" id="ph-thread-scroll">${msgs}</div>
        <div class="ph-bar" style="padding:6px 0 2px"><input class="ph-input" id="ph-dm-input" placeholder="MESSAGE…" maxlength="240" value="${esc(P.dmText)}">
          <button class="ph-btn hot" data-dm-send="1">SEND</button></div></div>`;
    }
    let rows = '';
    Object.keys(P.threads).forEach((sid) => {
      const list = P.threads[sid];
      const last = list[list.length - 1];
      if (!last) return;
      rows += `<div class="ph-row" data-thread="${esc(sid)}">${avatar(threadTitle(sid), 0)}
        <div class="ph-grow"><div class="ph-name">${esc(threadTitle(sid))}</div><div class="ph-sub">${esc(last.text).slice(0, 44)}</div></div></div>`;
    });
    const pl = P.people;
    for (let i = 0; i < pl.length; i++) {
      const p = pl[i];
      if (P.threads[p.sid]) continue;
      rows += `<div class="ph-row" data-thread="${esc(p.sid)}">${avatar(p.name, p.avatar || i)}
        <div class="ph-grow"><div class="ph-name">${esc(p.name)}</div><div class="ph-sub">START A MESSAGE</div></div></div>`;
    }
    if (!rows) rows = '<div class="ph-empty">NOBODY TO MESSAGE YET</div>';
    return `<div class="ph-appview">${appBar('MESSAGES', '')}<div class="ph-scroll">${rows}</div></div>`;
  }
  function cameraHtml() {
    const pics = P.photos;
    if (P.camGallery) {
      let grid = '';
      for (let i = 0; i < pics.length; i++) grid += `<img src="${pics[i].url}" data-photo="${i}">`;
      if (!grid) grid = '<div class="ph-empty" style="margin:auto">NO PHOTOS YET</div>';
      return `<div class="ph-full" style="background:#0d0e12">
        <div class="ph-full-top" style="justify-content:flex-start">
          <button class="ph-round" data-cam-gallery="1">‹</button>
          <span style="font-size:9px;font-weight:800;letter-spacing:0.5px">GALLERY · ${pics.length} PHOTO${pics.length === 1 ? '' : 'S'}</span></div>
        <div class="ph-scroll" style="position:absolute;left:10px;right:10px;top:60px;bottom:14px">
          <div class="ph-gridpics">${grid}</div></div></div>`;
    }
    const last = pics.length ? pics[0] : null;
    const thumb = last
      ? `<button class="ph-thumb" data-cam-gallery="1" style="background-image:url('${last.url}')"></button>`
      : `<button class="ph-thumb" data-cam-gallery="1">${pics.length}</button>`;
    // full-frame viewfinder, like the phone camera in GTA: the picture fills the
    // whole screen and the lens controls float over it
    return `<div class="ph-full">
      <canvas id="ph-cam-canvas" width="600" height="340"></canvas>
      <div id="ph-cam-flash" style="position:absolute;inset:0;background:#fff;opacity:0;transition:opacity 0.1s;pointer-events:none;z-index:2"></div>
      <div class="ph-full-top">
        <div style="display:flex;gap:4px;align-items:center">
          <button class="ph-round" data-go="home">‹</button>
          <button class="ph-round" data-cam-flash="1" style="${P.camFlash ? 'background:#f5c542;color:#111' : ''}">⚡</button>
          <button class="ph-round" data-cam-zoom="1">${P.camZoom}x</button></div>
        <button class="ph-cam-pill" data-cam-flip="1">${P.camMode === 'front' ? 'SELFIE' : 'REAR'}</button></div>
      <div class="ph-full-bot">
        ${thumb}
        <button class="ph-shutter2" data-shutter="1"></button>
        ${P.camLast ? '<button class="ph-cam-pill red" data-cam-post="1">POST TO INSTA</button>' : '<span style="width:28px"></span>'}</div></div>`;
  }
  function postHtml(p, i) {
    const mine = p.by && P.me && p.by === P.me.key;
    const img = p.img ? `<img src="${p.img}">` : '';
    const liked = p.liked ? 'lit' : '';
    return `<div class="ph-post">
      <div class="ph-row" style="border:none;padding:4px 0">${avatar(p.name, (p.avatar | 0) || i)}
        <div class="ph-grow"><div class="ph-name">${esc(p.name)} <span class="ph-sub">${esc(p.handle || '')}</span></div>
          <div class="ph-sub">${esc(p.text || '')}</div></div>
        ${mine ? `<button class="ph-btn" data-del="${esc(p.id)}">X</button>` : ''}</div>
      ${img}
      <div class="ph-postacts">
        <span class="${liked}" data-like="${esc(p.id)}">♥ ${p.likes | 0}</span>
        <span data-open-post="${esc(p.id)}">◌ ${(p.comments || []).length}</span>
        <span data-repost="${esc(p.id)}">↻ ${p.reposts | 0}</span>
        ${p.by ? `<span data-follow="${esc(p.by)}">${P.follows.indexOf(p.by) >= 0 ? 'FOLLOWING' : 'FOLLOW'}</span>` : ''}
      </div>
      ${(P.openPost === p.id) ? commentsHtml(p) : ''}</div>`;
  }
  function commentsHtml(p) {
    let c = '';
    const list = p.comments || [];
    for (let i = 0; i < list.length; i++) c += `<div class="ph-sub" style="padding:2px 0"><b>${esc(list[i].name)}</b> ${esc(list[i].text)}</div>`;
    if (!c) c = '<div class="ph-sub">NO COMMENTS YET</div>';
    return `<div style="padding:6px 0 2px">${c}
      <div class="ph-bar" style="padding:4px 0 0"><input class="ph-input" id="ph-comment-input" placeholder="COMMENT…" maxlength="120" value="${esc(P.commentText)}">
        <button class="ph-btn" data-comment="${esc(p.id)}">SEND</button></div></div>`;
  }
  function socialHtml(gram) {
    let items = P.feed;
    if (gram) items = items.filter((p) => p.img);
    let rows = '';
    for (let i = 0; i < items.length; i++) rows += postHtml(items[i], i);
    if (!rows) rows = '<div class="ph-empty">NO POSTS YET · BE THE FIRST</div>';
    const photo = P.camLast ? `<button class="ph-btn" data-attach-photo="1" style="flex:none">${P.postImg ? 'PHOTO ✓' : 'ADD PHOTO'}</button>` : '';
    const liveKeys = Object.keys(P.liveFrames);
    let liveRow = '';
    if (gram) {
      if (liveKeys.length) {
        for (let i = 0; i < liveKeys.length; i++) {
          const f = P.liveFrames[liveKeys[i]];
          liveRow += `<div class="ph-app" data-insta-watch="1" style="margin-right:8px;cursor:pointer"><div class="ph-appic" style="width:48px;height:48px;border-radius:50%;border:2px solid #e33a3a;overflow:hidden;padding:0"><img src="${f.jpg}" style="width:100%;height:100%;object-fit:cover;display:block"></div><div class="ph-badge" style="right:-2px;top:-2px;background:#e33a3a">●</div></div>`;
        }
        liveRow = `<div class="ph-bar" style="gap:0;overflow-x:auto"><div class="ph-app" data-insta-live-open="1" style="margin-right:8px"><div class="ph-appic" style="width:48px;height:48px;border-radius:50%;background:#d8452f">${ICON.instagram}</div></div>${liveRow}</div>`;
      }
    }
    const barBtns = (gram ? '<button class="ph-btn hot" data-insta-live-open="1">● LIVE</button>' : '') +
      '<button class="ph-btn" data-soc-refresh="1">↻</button>';
    return `<div class="ph-appview">${appBar(gram ? 'INSTAGRAM' : 'TWITTER', barBtns)}
      ${liveRow}
      <div class="ph-bar"><input class="ph-input" id="ph-post-input" placeholder="${gram ? 'CAPTION…' : 'WHAT IS HAPPENING IN THE CITY…'}" maxlength="200" value="${esc(P.postText)}">
        ${photo}<button class="ph-btn hot" data-post="1">POST</button></div>
      <div class="ph-scroll">${rows}</div></div>`;
  }
  function facetimeHtml() {
    const c = P.call;
    if (c.state === 'incoming') {
      return `<div class="ph-appview"><div class="ph-call">
        <div style="text-align:center"><div class="ph-callav">${esc(String(c.peerName || 'N').charAt(0))}</div>
          <div class="ph-name" style="margin-top:10px">${esc(c.peerName)}</div><div class="ph-sub">FACETIME · INCOMING CALL</div></div>
        <div class="ph-callbtns"><button class="ph-callbtn" style="background:#d33a3a" data-call-decline="1">DECLINE</button>
          <button class="ph-callbtn" style="background:#2f9a5a" data-call-accept="1">ACCEPT</button></div></div></div>`;
    }
    if (c.state === 'calling' || c.state === 'accepting' || c.state === 'active') {
      return `<div class="ph-appview"><div class="ph-call" style="padding:2vh 0 2vh">
        <div class="ph-name">${esc(c.peerName || 'NEW YORKER')} <span class="ph-sub">${c.state === 'active' ? (c.frames || c.remote ? 'CONNECTED' : 'CALLING…') : 'CALLING…'}</span></div>
        <div style="flex:1;width:100%;min-height:0;margin:8px 0;position:relative;border-radius:10px;overflow:hidden;background:#000">
          <video id="ph-fc-video" class="ph-video" autoplay playsinline style="position:absolute;inset:0"></video>
          <img id="ph-fc-img" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:none">
        </div>
        <div class="ph-callbtns">
          <button class="ph-callbtn" style="background:#3a6ad8" data-fc-flip="1">${c.cam === 'back' ? 'REAR' : 'SELFIE'}</button>
          <button class="ph-callbtn" style="background:#d33a3a" data-call-end="1">END</button></div></div></div>`;
    }
    const pl = P.people;
    let rows = '';
    for (let i = 0; i < pl.length; i++) {
      const p = pl[i];
      rows += `<div class="ph-row">${avatar(p.name, p.avatar || i)}
        <div class="ph-grow"><div class="ph-name">${esc(p.name)}</div><div class="ph-sub">${esc(p.phone || p.handle || '')}</div></div>
        <button class="ph-btn hot" data-call="${esc(p.sid)}">CALL</button></div>`;
    }
    if (!rows) rows = '<div class="ph-empty">NOBODY TO CALL RIGHT NOW</div>';
    return `<div class="ph-appview">${appBar('FACETIME', '')}<div class="ph-scroll">${rows}</div></div>`;
  }
  function liveHtml(insideInsta) {
    const keys = Object.keys(P.liveFrames);
    const watching = !P.liveOn && keys.length > 0;
    const onAir = P.liveOn || watching;
    let img = '';
    if (P.liveOn) img = P.liveJpg || '';
    else if (watching) img = P.liveFrames[keys[keys.length - 1]].jpg || '';
    const hasVideo = !!(P.watchAudio && P.watchAudio.stream);
    let comments = '';
    for (let i = 0; i < P.liveComments.length; i++) comments += `<div class="ph-lv-comment">${esc(P.liveComments[i].text)}</div>`;
    let handle = P.me.handle || '@newyorker';
    let caption = 'LIVE FROM NEW YORK CITY';
    if (watching) {
      const k = keys[keys.length - 1];
      const f = P.liveFrames[k] || {};
      const p = P.people.find((x) => x.sid === k);
      handle = (p && p.handle) ? p.handle : ('@' + (String(f.name || 'newyorker').toLowerCase().replace(/[^a-z0-9]/g, '') || 'newyorker'));
      caption = String(f.name || 'NEW YORKER') + ' is live on Instagram';
    }
    const likes = P.liveLikes | 0;
    // the top row: the live badge and its ON chip on the left, the lens and
    // close buttons on the right (like the Instagram Live screen)
    let top = '';
    if (onAir) {
      top = `<div class="ph-lv-top"><span class="ph-lv-badge"><i></i>LIVE</span><span class="ph-lv-on">ON</span></div>
        <div class="ph-lv-acts">${P.liveOn
          ? `<button class="ph-cam-pill" data-live-flip="1">${P.liveCam === 'back' ? 'REAR' : 'SELFIE'}</button>
             <button class="ph-cam-pill red" data-live-toggle="1">END</button>`
          : '<button class="ph-cam-pill red" data-live-toggle="1">GO LIVE</button>'}
          <button class="ph-round" data-insta-live-close="1">✕</button></div>`;
    } else {
      top = `<div class="ph-lv-acts"><button class="ph-round" data-insta-live-close="1">✕</button></div>`;
    }
    const go = onAir ? '' : `<div class="ph-lv-go">
        ${(!img && !hasVideo) ? '<div class="ph-empty">NOBODY IS LIVE ON INSTAGRAM</div>' : ''}
        <button data-live-toggle="1">● GO LIVE</button></div>`;
    // the right column: like count, comment count, Share
    const side = onAir ? `<div class="ph-lv-side">
        <button class="ph-lv-act ${P.liveLiked ? 'liked' : ''}" data-live-like="1" title="Like">
          <svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 7.5 3C19.5 15.9 12 20.5 12 20.5z"/></svg>
          <span>${likes}</span></button>
        <button class="ph-lv-act" title="Comments">
          <svg viewBox="0 0 24 24"><path d="M4 5.5h16v10H10l-4.5 3.5v-3.5H4z"/></svg>
          <span>${P.liveComments.length}</span></button>
        <button class="ph-lv-act" data-live-share="1" title="Share">
          <svg viewBox="0 0 24 24"><path d="M20 5l-7 14-2-6-6-2z"/></svg>
          <span>Share</span></button></div>
      <div class="ph-lv-hearts" id="ph-live-hearts"></div>
      <div class="ph-lv-pip"><canvas id="ph-live-pip" width="108" height="152"></canvas></div>` : '';
    // the bottom row: profile circle + @handle + Subscribe, the caption, the
    // scrolling comments and the comment field
    const foot = onAir ? `<div class="ph-lv-foot">
        <div class="ph-lv-acct"><span class="ph-lv-av">${esc(String(handle).replace('@', '').charAt(0).toUpperCase() || 'N')}</span>
          <span class="ph-lv-handle">${esc(handle)}</span>
          <button class="ph-lv-sub ${P.liveSub ? 'on' : ''}" data-live-sub="1">${P.liveSub ? 'SUBSCRIBED' : 'Subscribe'}</button></div>
        <div class="ph-lv-cap">${esc(caption)}</div>
        <div class="ph-lv-comments" id="ph-live-comments">${comments}</div>
        <div class="ph-lv-input"><input id="ph-live-input" placeholder="Add a comment…" maxlength="80" value="${esc(P.liveTemp || '')}">
          <button data-live-comment="1">➤</button></div></div>` : '';
    return `<div class="ph-full">
      <video id="ph-live-video" autoplay playsinline style="display:none"></video>
      <img id="ph-live-img" ${img ? `src="${img}"` : 'style="display:none"'}>
      ${top}${go}${side}${foot}</div>`;
  }
  function mapHtml() {
    return `<div class="ph-appview">${appBar('MAP', P.wp ? '<button class="ph-btn" data-wp-clear="1">CLEAR</button>' : '')}
      <div class="ph-cam" style="background:#10161e"><canvas id="ph-map-canvas"></canvas></div>
      <div class="ph-sub" style="padding:6px 0">TAP THE MAP TO SET A CHECKPOINT${P.wp ? ' · ' + (P.wp.x | 0) + ', ' + (P.wp.z | 0) : ''}</div></div>`;
  }
  function bankHtml() {
    const cash = (window.RPInv ? RPInv.money() : 0) | 0;
    const bank = (window.RPInv && RPInv.state ? RPInv.state.bank : 0) | 0;
    return `<div class="ph-appview">${appBar('BANK', '')}<div class="ph-scroll">
      <div class="ph-row"><div class="ph-grow">CASH ON HAND</div><div class="ph-name">$${cash}</div></div>
      <div class="ph-row"><div class="ph-grow">BANK ACCOUNT</div><div class="ph-name">$${bank}</div></div>
      <div class="ph-row" style="border:none;padding-top:10px"><button class="ph-btn hot" data-open-bank="1">OPEN THE ATM</button></div>
      <div class="ph-sub">DEPOSIT, WITHDRAW — THE ATM AT THE STATION TAKES AND GIVES CASH</div></div></div>`;
  }
  function jobsHtml() {
    return `<div class="ph-appview">${appBar('JOBS', '')}<div class="ph-scroll">
      <div class="ph-row" style="border:none"><div class="ph-grow">PAYING RUNS ACROSS THE CITY (DELIVERIES, CAB FARES, STORE RUNS)</div>
        <button class="ph-btn hot" data-open-jobs="1">JOB BOARD</button></div>
      <div class="ph-sub">THE BOARD STANDS AT THE TRAIN STATION — TAKE A JOB, WALK INTO THE GOLD RING, GET PAID</div></div></div>`;
  }
  function marketHtml() {
    return `<div class="ph-appview">${appBar('MARKET', '')}<div class="ph-scroll">
      <div class="ph-row" style="border:none"><div class="ph-grow">BUY AND SELL WITH OTHER NEW YORKERS</div>
        <button class="ph-btn hot" data-open-market="1">OPEN MARKETPLACE</button></div>
      <div class="ph-sub">LIST WHAT YOU CARRY, SET YOUR PRICE, THE CASH LANDS WHEN IT SELLS</div></div></div>`;
  }
  function musicHtml() {
    musicInit();
    let rows = '';
    for (let i = 0; i < P.musicList.length; i++) {
      const t = P.musicList[i];
      const title = (typeof t === 'string') ? t.replace(/^.*\//, '').replace(/\.(mp3|m4a|ogg)$/i, '') : (t.title || ('TRACK ' + (i + 1)));
      rows += `<div class="ph-song ${i === P.musicIdx && P.musicOn ? 'sel' : ''}" data-song="${i}">♫ ${esc(title)}</div>`;
    }
    if (!rows) rows = '<div class="ph-empty">NO SONGS ON THIS PHONE</div>';
    return `<div class="ph-appview">${appBar('MUSIC', `<button class="ph-btn ${P.musicOn ? 'red' : 'hot'}" data-music-toggle="1">${P.musicOn ? 'PAUSE' : 'PLAY'}</button>`)}
      <div class="ph-scroll">${rows}</div></div>`;
  }
  function switcherHtml() {
    let cards = '';
    const list = P.appStack;
    for (let i = list.length - 1; i >= 0; i--) {
      const a = appDef(list[i]);
      if (!a) continue;
      cards += `<div class="ph-card" data-app="${a.id}" style="background:${a.col}">
        <div class="ph-appic" style="background:rgba(0,0,0,0.2)">${ICON[a.id] || ''}</div>
        <div class="ph-name">${a.name}</div></div>`;
    }
    if (!cards) cards = '<div class="ph-empty" style="margin:auto">NO APPS OPEN</div>';
    return `<div class="ph-switcher">${cards}</div>`;
  }
  function carsHtml() {
    const RC = window.RPCars;
    const models = (RC && RC.models) ? RC.models : [];
    const mine = (RC && RC.mine) ? RC.mine() : [];
    let myRows = '';
    for (let i = 0; i < mine.length; i++) {
      const c = mine[i];
      const d = c.def || { name: c.model, colors: ['#888'] };
      myRows += `<div class="ph-row">
        <span class="ph-carsw" style="background:${esc(c.color || d.colors[0])}"></span>
        <div class="ph-grow"><div class="ph-name">${esc(d.name)}${c.plate ? ' · ' + esc(c.plate) : ''}</div>
          <div class="ph-sub">${c.locked ? 'LOCKED' : 'UNLOCKED'}${c.host ? ' · IN USE' : ''}</div></div>
        <button class="ph-btn" data-car-lock="${esc(c.id)}">${c.locked ? 'UNLOCK' : 'LOCK'}</button>
        <button class="ph-btn hot" data-car-call="${esc(c.id)}">CALL</button>
      </div>`;
    }
    if (!myRows) myRows = '<div class="ph-empty">NO CARS YET · SPAWN ONE BELOW</div>';
    let selDef = null;
    for (let i = 0; i < models.length; i++) if (models[i].id === P.carsPick) selDef = models[i];
    if (!selDef && models.length) selDef = models[0];
    const colIdx = selDef ? Math.max(0, Math.min(selDef.colors.length - 1, P.carColor | 0)) : 0;
    let list = '';
    for (let i = 0; i < models.length; i++) {
      const m = models[i];
      list += `<button class="ph-carm" data-car-pick="${esc(m.id)}" style="${selDef && m.id === selDef.id ? 'border-color:#f6c95a' : ''}">
        <span class="ph-carsw" style="background:${esc(m.colors[0])}"></span>
        <span class="ph-carm-n">${esc(m.name)}</span></button>`;
    }
    let sw = '';
    if (selDef) {
      for (let i = 0; i < selDef.colors.length; i++) {
        sw += `<button class="ph-carcol ${i === colIdx ? 'sel' : ''}" data-car-color="${i}" style="background:${esc(selDef.colors[i])}"></button>`;
      }
    }
    const cls = selDef ? ((RC && RC.classes && RC.classes[selDef.cls]) || selDef.cls || '') : '';
    return `<div class="ph-appview">${appBar('CARS', '')}
      <div class="ph-scroll">
        <div class="ph-sub" style="padding:2px 0 4px">YOUR CARS</div>
        ${myRows}
        <div class="ph-sub" style="padding:8px 0 4px">SPAWN A CAR · EVERY MODEL</div>
        <div class="ph-carm-grid">${list}</div>
        ${selDef ? `<div class="ph-sub" style="padding:6px 0 3px">COLOUR · ${esc(selDef.name)}</div>
          <div class="ph-carcols">${sw}</div>
          <div class="ph-bar" style="padding:6px 0 2px"><span class="ph-sub ph-grow">${esc(selDef.name)} · ${esc(cls)} · ${selDef.top} MPH</span>
            <button class="ph-btn hot" data-car-spawn="1">SPAWN</button></div>` : (models.length ? '<div class="ph-empty">NO CARS ON THIS PHONE</div>' : '<div class="ph-empty">THE CARS ARE BEING REPLACED · BACK SOON</div>')}
      </div></div>`;
  }
  function appBody() {
    switch (P.app) {
      case 'contacts': return contactsHtml();
      case 'messages': return messagesHtml();
      case 'camera': return cameraHtml();
      case 'twitter': return socialHtml(false);
      case 'instagram': return P.instaLive ? liveHtml(true) : socialHtml(true);
      case 'facetime': return facetimeHtml();
      case 'live': return liveHtml();
      case 'map': return mapHtml();
      case 'bank': return bankHtml();
      case 'jobs': return jobsHtml();
      case 'market': return marketHtml();
      case 'cars': return carsHtml();
      case 'music': return musicHtml();
      default: return '';
    }
  }
  function render() {
    if (!root || !bodyEl) return;
    if (timeEl) timeEl.textContent = timeStr();
    if (!P.open) { root.classList.remove('open'); return; }
    root.classList.add('open');
    if (P.screen === 'lock') bodyEl.innerHTML = lockHtml();
    else if (P.screen === 'home') bodyEl.innerHTML = homeHtml();
    else if (P.screen === 'switcher') bodyEl.innerHTML = switcherHtml();
    else bodyEl.innerHTML = appBody();
    wire();
    if (P.screen === 'app') {
      if (P.app === 'camera') { requestAnimationFrame(() => { const cv = $('ph-cam-canvas'); if (cv) { cv.width = cv.clientWidth || 600; cv.height = cv.clientHeight || 340; cameraFrame(); } }); }
      if (P.app === 'map') requestAnimationFrame(() => { const cv = $('ph-map-canvas'); if (cv) { cv.width = cv.clientWidth || 320; cv.height = cv.clientHeight || 200; P.mapCanvas = cv; P.mapView = mapView(); drawMap(); } });
      if (P.app === 'facetime') requestAnimationFrame(() => { attachRemote(); });
      if (P.app === 'instagram' && P.instaLive) requestAnimationFrame(() => livePaint());
      if (P.app === 'messages' && P.thread) {
        const sc = $('ph-thread-scroll');
        if (sc) sc.scrollTop = sc.scrollHeight;
      }
    }
  }
  function on(sel, ev, fn) {
    document.querySelectorAll('#rp-phone-root ' + sel).forEach((el) => {
      el.addEventListener(ev, (e) => {
        if (ev === 'click' || ev === 'touchstart') { e.preventDefault(); e.stopPropagation(); }
        fn(el, e);
      });
      if (ev === 'touchstart') el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); fn(el, e); });
    });
  }
  function input(sel) {
    const el = document.querySelector('#rp-phone-root ' + sel);
    if (el) el.addEventListener('input', () => {
      if (sel === '#ph-post-input') P.postText = el.value;
      else if (sel === '#ph-comment-input') P.commentText = el.value;
      else if (sel === '#ph-dm-input') P.dmText = el.value;
      else if (sel === '#ph-live-input') P.liveTemp = el.value;
    });
  }
  function wire() {
    // lock screen: swipe up (drag) or tap to unlock
    const lock = $('ph-lock');
    if (lock) {
      let sy = 0;
      lock.addEventListener('pointerdown', (e) => { sy = e.clientY; });
      lock.addEventListener('pointerup', (e) => { if (sy - e.clientY > 24) { P.screen = 'home'; render(); } });
      lock.addEventListener('click', () => { P.screen = 'home'; render(); });
    }
    on('[data-go="home"]', 'click', () => { P.screen = 'home'; P.appStack = []; P.camOn = false; P.openPost = ''; render(); });
    on('[data-app]', 'click', (el) => { openApp(el.getAttribute('data-app')); });
    on('[data-soc-refresh]', 'click', () => { send('soc', { op: 'people' }); send('soc', { op: 'feed' }); render(); });
    on('[data-life-board]', 'click', () => { if (window.RP_LIFE) RP_LIFE.openBoard(); });
    on('[data-contact]', 'click', (el) => {
      const sid = el.getAttribute('data-contact');
      const p = P.people.find((x) => x.sid === sid);
      if (p && window.RP_LIFE && RP_LIFE.contactSheet) RP_LIFE.contactSheet(p);
    });
    on('[data-msg]', 'click', (el) => { P.thread = el.getAttribute('data-msg'); P.app = 'messages'; P.dmText = ''; render(); });
    on('[data-call]', 'click', (el) => {
      const sid = el.getAttribute('data-call');
      const p = P.people.find((x) => x.sid === sid);
      if (p) startCall(p);
    });
    on('[data-call-thread]', 'click', () => {
      const p = P.people.find((x) => x.sid === P.thread);
      if (p) startCall(p);
    });
    on('[data-thread]', 'click', (el) => { P.thread = el.getAttribute('data-thread'); P.dmText = ''; render(); });
    on('[data-dm-send]', 'click', () => {
      const el = document.querySelector('#rp-phone-root #ph-dm-input');
      const text = String((el && el.value) || P.dmText || '').trim();
      if (!text || !P.thread) return;
      if (send('dm', { op: 'send', to: P.thread, text: text })) {
        P.dmText = '';
        render();
      } else toast('MESSAGES NEED THE ONLINE CITY');
    });
    on('[data-post]', 'click', () => {
      const el = document.querySelector('#rp-phone-root #ph-post-input');
      const text = String((el && el.value) || P.postText || '').trim();
      const img = P.postImg || '';
      if (!text && !img) return;
      if (!send('soc', { op: 'post', text: text, img: img, kind: P.app === 'instagram' ? 'gram' : 'post' })) {
        // offline: it still shows on this phone
        const post = { id: 'p' + Date.now().toString(36), by: 'me', name: 'YOU', handle: P.me.handle, avatar: P.me.avatar | 0,
          text: text, img: img, at: Date.now(), likes: 0, liked: false, reposts: 0, comments: [] };
        P.feed.push(post);
      }
      P.postText = ''; P.postImg = '';
      render();
    });
    on('[data-attach-photo]', 'click', () => {
      if (P.postImg) { P.postImg = ''; render(); return; }
      const src = P.camLastSmall || P.camLast || '';
      if (!src) return;
      P.postImg = src;
      smallJpeg(src, 260, 0.55, (small) => {
        if (!P.postImg) return;
        P.postImg = small;
        if (P.open && P.app === 'instagram' && !P.instaLive) render();
      });
      render();
    });
    on('[data-like]', 'click', (el) => {
      const id = el.getAttribute('data-like');
      if (send('soc', { op: 'like', id: id })) return;
      const p = P.feed.find((x) => x.id === id);
      if (p) { p.liked = !p.liked; p.likes = Math.max(0, (p.likes | 0) + (p.liked ? 1 : -1)); render(); }
    });
    on('[data-open-post]', 'click', (el) => {
      const id = el.getAttribute('data-open-post');
      P.openPost = P.openPost === id ? '' : id;
      render();
    });
    on('[data-comment]', 'click', (el) => {
      const id = el.getAttribute('data-comment');
      const inp = document.querySelector('#rp-phone-root #ph-comment-input');
      const text = String((inp && inp.value) || P.commentText || '').trim();
      if (!text) return;
      if (send('soc', { op: 'comment', id: id, text: text })) { P.commentText = ''; render(); return; }
      const p = P.feed.find((x) => x.id === id);
      if (p) { p.comments = p.comments || []; p.comments.push({ by: 'me', name: 'YOU', text: text, at: Date.now() }); P.commentText = ''; render(); }
    });
    on('[data-repost]', 'click', (el) => { send('soc', { op: 'repost', id: el.getAttribute('data-repost') }); });
    on('[data-del]', 'click', (el) => {
      const id = el.getAttribute('data-del');
      if (send('soc', { op: 'del', id: id })) return;
      P.feed = P.feed.filter((x) => x.id !== id);
      render();
    });
    on('[data-follow]', 'click', (el) => {
      const by = el.getAttribute('data-follow');
      if (send('soc', { op: 'follow', by: by })) return;
      const i = P.follows.indexOf(by);
      if (i >= 0) P.follows.splice(i, 1); else P.follows.push(by);
      render();
    });
    on('[data-shutter]', 'click', () => { shootPhoto(); });
    on('[data-cam-flip]', 'click', () => { P.camMode = P.camMode === 'front' ? 'back' : 'front'; render(); });
    on('[data-cam-zoom]', 'click', () => { P.camZoom = P.camZoom >= 3 ? 1 : P.camZoom + 1; toast('ZOOM ' + P.camZoom + 'X'); render(); });
    on('[data-cam-flash]', 'click', () => { P.camFlash = !P.camFlash; render(); });
    on('[data-cam-post]', 'click', () => {
      if (!P.camLast) return;
      P.postImg = P.camLast;
      P.instaLive = false;
      P.app = 'instagram'; P.screen = 'app'; P.postText = '';
      render();
    });
    on('[data-insta-live-open]', 'click', () => { P.instaLive = true; P.liveAcc = 0; render(); });
    on('[data-insta-watch]', 'click', () => { P.instaLive = true; livePaint(); render(); });
    on('[data-insta-live-close]', 'click', () => {
      stopBroadcast();
      liveStopWatchAudio();
      P.instaLive = false;
      P.liveLikes = 0; P.liveLiked = false; P.liveSub = false; P.liveComments = [];
      render();
    });
    on('[data-cam-gallery]', 'click', () => { P.camGallery = !P.camGallery; render(); });
    on('[data-live-like]', 'click', (el) => {
      // a tap on the heart: a heart floats up, the first one counts as the like
      floatHeart();
      if (P.liveLiked) return;
      P.liveLiked = true;
      P.liveLikes = (P.liveLikes | 0) + 1;
      send('live', { like: 1 });
      el.classList.add('liked');
      const n = el.querySelector('span');
      if (n) n.textContent = String(P.liveLikes | 0);
    });
    on('[data-live-sub]', 'click', (el) => {
      P.liveSub = !P.liveSub;
      el.classList.toggle('on', P.liveSub);
      el.textContent = P.liveSub ? 'SUBSCRIBED' : 'Subscribe';
      toast(P.liveSub ? 'SUBSCRIBED' : 'UNSUBSCRIBED');
    });
    on('[data-live-share]', 'click', () => { toast('LIVE LINK COPIED'); });
    on('[data-cam-mode]', 'click', () => { P.camMode = P.camMode === 'front' ? 'back' : 'front'; render(); });
    on('[data-photo]', 'click', (el) => {
      const i = +el.getAttribute('data-photo');
      const ph = P.photos[i];
      if (ph) {
        P.camLast = ph.url;
        P.camGallery = false;
        toast('PHOTO PICKED · POST IT');
        render();
      }
    });
    on('[data-live-toggle]', 'click', () => {
      if (P.liveOn) { stopBroadcast(); render(); return; }
      const first = grabGame(180, 0.42) || '';
      const sent = send('live', { on: 1, jpg: first });
      P.liveOn = true; P.liveJpg = first || null; P.liveAcc = 0; P.liveDrawAt = 0;
      P.liveLikes = 0; P.liveLiked = false; P.liveSub = false; P.liveComments = [];
      liveStartMedia();
      if (!sent) toast('LIVE ON THIS PHONE (OFFLINE)');
      render();
    });
    on('[data-live-flip]', 'click', () => {
      // flip the live's camera: her face (front) <-> the game camera (rear)
      P.liveCam = P.liveCam === 'back' ? 'front' : 'back';
      toast(P.liveCam === 'back' ? 'REAR CAMERA' : 'FACE CAMERA');
      render();
    });
    on('[data-live-comment]', 'click', () => {
      const el = document.querySelector('#rp-phone-root #ph-live-input');
      const text = String((el && el.value) || P.liveTemp || '').trim();
      if (!text) return;
      send('live', { text: text });
      P.liveComments.push({ from: 'me', text: text, at: Date.now() });
      if (P.liveComments.length > 6) P.liveComments.shift();
      P.liveTemp = '';
      render();
    });
    on('[data-wp-clear]', 'click', () => { P.wp = null; P.mapCanvas = $('ph-map-canvas'); P.mapView = mapView(); drawMap(); render(); });
    on('[data-open-bank]', 'click', () => { closePhone(); if (window.RPShops) RPShops.openAtm(); });
    on('[data-open-jobs]', 'click', () => { closePhone(); if (window.RPShops) RPShops.openBoard(); });
    on('[data-open-market]', 'click', () => { closePhone(); if (window.RPShops) RPShops.openMarket(); });
    on('[data-car-pick]', 'click', (el) => { P.carsPick = el.getAttribute('data-car-pick'); P.carColor = 0; render(); });
    on('[data-car-color]', 'click', (el) => { P.carColor = +el.getAttribute('data-car-color') || 0; render(); });
    on('[data-car-spawn]', 'click', () => {
      const RC = window.RPCars;
      if (!RC || !RC.models) { toast('NO CARS HERE'); return; }
      let def = null;
      for (let i = 0; i < RC.models.length; i++) if (RC.models[i].id === P.carsPick) def = RC.models[i];
      if (!def) def = RC.models[0];
      const col = def.colors[Math.max(0, Math.min(def.colors.length - 1, P.carColor | 0))];
      if (RC.spawn(def.id, col)) toast('SPAWNED · YOUR ' + def.name);
      else toast('NEEDS THE ONLINE CITY');
      render();
    });
    on('[data-car-lock]', 'click', (el) => {
      const RC = window.RPCars;
      const car = RC && RC.state ? RC.state.cars[el.getAttribute('data-car-lock')] : null;
      if (car && RC.lock) RC.lock(car, !car.locked);
      render();
    });
    on('[data-car-call]', 'click', (el) => {
      const RC = window.RPCars;
      const car = RC && RC.state ? RC.state.cars[el.getAttribute('data-car-call')] : null;
      if (car && RC.call) RC.call(car);
      render();
    });
    on('[data-music-toggle]', 'click', () => musicToggle());
    on('[data-song]', 'click', (el) => { musicPlay(+el.getAttribute('data-song')); });
    on('[data-call-accept]', 'click', () => {
      const c = P.call;
      if (!c || c.state !== 'incoming') return;
      const peer = { sid: c.peerSid, name: c.peerName };
      const sdp = c.sdp;
      callClear(true);
      const nc = callNew(peer, sdp, true);
      P.app = 'facetime'; P.screen = 'app';
      render();
    });
    on('[data-call-decline]', 'click', () => { endCall(false); });
    on('[data-call-end]', 'click', () => { endCall(false); });
    on('[data-fc-flip]', 'click', () => {
      const c = P.call;
      if (!c) return;
      c.cam = c.cam === 'back' ? 'front' : 'back';
      toast(c.cam === 'back' ? 'REAR CAMERA' : 'FACE CAMERA');
      render();
    });
    input('#ph-post-input'); input('#ph-comment-input'); input('#ph-dm-input'); input('#ph-live-input');
  }

  // ---- frame -------------------------------------------------------------------
  function frame(dt) {
    // the phone belongs to Role Play: in another game mode it is put away, so
    // its screen never stays over a match it has nothing to do with
    if (typeof state === 'undefined' || !state || state.activeMode !== 'role-play') {
      if (P.open) closePhone();
      updateButton();
      return;
    }
    // offline (or before the server answers): she still has her own number
    if (!online() && !P.me.phone) loadPeopleLocal();
    // a FaceTime call's frames go out to the peer every ~0.7 s (the camera view)
    if (P.call && P.call.state === 'active' && P.call.peerSid) {
      P.call.frameT += dt || 0.016;
      if (P.call.frameT > 0.7) {
        P.call.frameT = 0;
        const img = grabGame(160, 0.45);
        if (img) send('live', { to: P.call.peerSid, call: 'fc', jpg: img });
      }
    }
    if (!P.open) {
      // the phone still listens for calls and banners while it is in her pocket
      if (P.faceStuck) { P.faceStuck = false; releaseSelfieCamera(); }
      if (P.call.state === 'incoming' || P.call.state === 'active') { /* keep */ }
      return;
    }
    P.at += dt || 0.016;
    if (timeEl && P.at > 1) { P.at = 0; timeEl.textContent = timeStr(); }
    // the GTA-style selfie camera: on the front lens the game camera is held
    // stuck in front of her face every frame (camera app, live, FaceTime)
    const wantStick = selfieOn();
    if (wantStick && !P.faceStuck) {
      // remember the game camera's own lens and near plane, to hand them back
      P.faceNear = camera.near;
      P.faceFov = camera.fov;
    }
    if (wantStick) {
      P.faceStuck = stickSelfieCamera();
    } else if (P.faceStuck) {
      // flipped to the rear lens (or left the camera): hand the game camera
      // back exactly as the game keeps it, or the whole view stays turned
      P.faceStuck = false;
      releaseSelfieCamera();
    }
    if (P.screen === 'app' && P.app === 'camera') {
      P.camAcc += dt || 0.016;
      if (P.camAcc > 0.35) { P.camAcc = 0; cameraFrame(); }
    }
    if (P.screen === 'app' && P.app === 'instagram' && P.instaLive) {
      P.liveAcc = (P.liveAcc || 0) + (dt || 0.016);
      if (P.liveAcc > 0.5) { P.liveAcc = 0; if (!P.liveOn) livePaint(); }
      // the little preview box in the live view: her own camera
      P.pipAcc = (P.pipAcc || 0) + (dt || 0.016);
      if (P.pipAcc > 0.45) { P.pipAcc = 0; paintLivePip(); }
    }
    if (P.liveOn) {
      liveDraw(dt);
      P.liveAcc += dt || 0.016;
      if (P.liveAcc > 0.35) { P.liveAcc = 0; liveFrame(); }
    }
    if (P.screen === 'app' && P.app === 'map') {
      P.mapAcc += dt || 0.016;
      if (P.mapAcc > 1.0) { P.mapAcc = 0; if (!P.wp) { P.mapCanvas = $('ph-map-canvas'); P.mapView = mapView(); drawMap(); } }
    }
    if (P.call.state === 'incoming' && P.at > 30) endCall(false);
  }

  // ---- boot --------------------------------------------------------------------
  function bootButton() {
    if (P.booted) return;
    P.booted = true;
    injectCss();
    const b = $('btn-phone');
    if (!b) return;
    const go = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } if (P.open) closePhone(); else openPhone(P.screen === 'lock' ? 'home' : null); render(); };
    b.addEventListener('touchstart', go, { passive: false });
    b.addEventListener('mousedown', go);
  }
  function updateButton() {
    const b = $('btn-phone');
    if (!b) return;
    const on = typeof state !== 'undefined' && state && state.activeMode === 'role-play' && !state.isPaused;
    b.style.display = on ? 'flex' : '';
    if (document.body) document.body.classList.toggle('rp-map', on || (typeof NYCRolePlay !== 'undefined' && NYCRolePlay.active()));
  }
  window.addEventListener('DOMContentLoaded', () => { bootButton(); bindServer(); updateButton(); });
  window.RP_PHONE = {
    open: openPhone, close: closePhone, toggle() { if (P.open) closePhone(); else openPhone('home'); },
    frame: frame, state: P,
    onRolePlayEnd() { try { closePhone(); } catch (_) {} updateButton(); },
    onRolePlayStart(saved) {
      bootButton(); bindServer(); updateButton();
      P.screen = 'home'; P.app = 'home'; P.appStack = [];
      if (saved && Array.isArray(saved.photos)) {
        P.photos = saved.photos.filter((p) => p && typeof p.url === 'string').slice(0, WP_MAX);
      }
      if (saved && saved.wp && isFinite(saved.wp.x)) P.wp = { x: saved.wp.x, z: saved.wp.z };
      render();
    },
    snapshot() {
      return { photos: P.photos.slice(0, 8), wp: P.wp };
    }
  };
})();

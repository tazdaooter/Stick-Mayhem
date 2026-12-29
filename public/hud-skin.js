// ============================================================================
// STICK MAYHEM — HUD SKIN SWITCH
// ----------------------------------------------------------------------------
// Settings → HUD STYLE picks the look of the whole HUD and every prompt:
//   esports — Concept 3 "Esports Modern" (black-navy angular panels, cyan glow)
//   gold    — Concept 2 "Black & Gold" (black plates, gold trim)
// The choice is saved on the phone (localStorage) and is a look only: the
// skin is a data attribute on <body> that hud-skin.css keys off; no element,
// id or game function changes.
// ============================================================================
(function () {
  const KEY = 'smHudSkin';
  const SKINS = ['esports', 'gold'];
  const BLURB = {
    esports: 'Esports Modern: sharp cut-corner black panels, cyan glow rings and clean condensed labels. Same buttons, same game.',
    gold: 'Black & Gold: black plates with gold trim, warm glow and premium condensed lettering. Same buttons, same game.'
  };
  let current = 'esports';

  function readSaved() {
    try {
      const v = localStorage.getItem(KEY);
      if (SKINS.indexOf(v) >= 0) return v;
    } catch (_) {}
    return 'esports';
  }

  function paintButtons() {
    const be = document.getElementById('btn-hudskin-esports');
    const bg = document.getElementById('btn-hudskin-gold');
    if (be) be.classList.toggle('active', current === 'esports');
    if (bg) bg.classList.toggle('active', current === 'gold');
    const d = document.getElementById('hudskin-desc');
    if (d) d.textContent = BLURB[current];
  }

  function apply(skin, save) {
    current = SKINS.indexOf(skin) >= 0 ? skin : 'esports';
    if (document.body) document.body.setAttribute('data-hud-skin', current);
    if (save !== false) {
      try { localStorage.setItem(KEY, current); } catch (_) {}
    }
    paintButtons();
  }

  window.HUDSkin = {
    get: function () { return current; },
    set: function (skin) { apply(skin); },
    skins: SKINS.slice()
  };

  // set the attribute as early as possible so the first paint is already skinned
  apply(readSaved(), false);

  function wire() {
    const be = document.getElementById('btn-hudskin-esports');
    const bg = document.getElementById('btn-hudskin-gold');
    if (be) be.addEventListener('click', function () { apply('esports'); });
    if (bg) bg.addEventListener('click', function () { apply('gold'); });
    apply(readSaved(), false);
    injectChrome();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();

  // ---- HUD chrome from the concept sheets: the weapon card (arena), and the
  // plates behind the utility clusters (Role Play). Decorative only: the real
  // buttons and panels sit on top of these plates unchanged.
  function injectChrome() {
    const hud = document.getElementById('hud');
    if (!hud || document.getElementById('hs-chrome')) return;
    const wrap = document.createElement('div');
    wrap.id = 'hs-chrome';
    wrap.innerHTML =
      '<div id="hs-utility-plate"></div>' +
      '<div id="hs-util-bar"></div>' +
      '<div id="hs-weapon-card"><span id="hs-weapon-name"></span><span id="hs-weapon-ammo"></span></div>';
    hud.insertBefore(wrap, hud.firstChild);
    // the card repeats what the real HUD says (weapon name + ammo), kept in
    // step whenever the game updates those two labels
    const nameEl = document.getElementById('hs-weapon-name');
    const ammoEl = document.getElementById('hs-weapon-ammo');
    const srcName = document.getElementById('weapon-label');
    const srcAmmo = document.getElementById('ammo-val');
    function sync() {
      if (srcName && nameEl.textContent !== srcName.textContent) nameEl.textContent = srcName.textContent;
      if (srcAmmo && ammoEl.textContent !== srcAmmo.textContent) ammoEl.textContent = srcAmmo.textContent;
    }
    sync();
    if (window.MutationObserver) {
      const mo = new MutationObserver(sync);
      if (srcName) mo.observe(srcName, { childList: true, characterData: true, subtree: true });
      if (srcAmmo) mo.observe(srcAmmo, { childList: true, characterData: true, subtree: true });
    }
    setInterval(sync, 500);
  }
})();

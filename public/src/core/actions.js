// Animation action library + prompt templates.
// Every action becomes one image-to-video generation; frames are then extracted into a sprite sheet.
//   loop: true  -> the video is asked to END on the start frame (end_image_url) so the cycle loops seamlessly
//   loop: false -> one-shot (attack, jump, death...) — auto-trim keeps only the part with motion

export const CATEGORIES = [
  { id: 'basic', short: 'Dasar', label: 'Dasar' },
  { id: 'combat', short: 'Combat', label: 'Combat umum' },
  { id: 'melee', short: 'Pedang/Tombak', label: 'Senjata jarak dekat · pedang & tombak' },
  { id: 'heavy', short: 'Senjata berat', label: 'Senjata berat · kapak, palu, greatsword' },
  { id: 'agile', short: 'Senjata lincah', label: 'Senjata lincah · belati, katana, sabit, cambuk' },
  { id: 'ranged', short: 'Panah & lempar', label: 'Panah & lempar' },
  { id: 'gun', short: 'Senjata api', label: 'Senjata api · pistol, senapan, bazoka' },
  { id: 'mage', short: 'Penyihir', label: 'Penyihir · staff, tongkat, buku sihir' },
  { id: 'fighter', short: 'Magic fighter', label: 'Magic fighter · tinju, ki, martial arts' },
  { id: 'magic', short: 'Skill', label: 'Skill & support' },
  { id: 'move', short: 'Gerakan', label: 'Gerakan' },
  { id: 'emote', short: 'Emote', label: 'Emote' },
];

// style -> per-frame beats used in the pose prompt: melee (default), ranged, gun, cast, loop-style comes from `loop`
const A = (id, cat, name, loop, motion, extra = {}) => ({ id, cat, name, loop, motion, style: 'melee', ...extra });
const R = (id, cat, name, motion, extra = {}) => A(id, cat, name, false, motion, { style: 'ranged', ...extra });
const G = (id, cat, name, motion, extra = {}) => A(id, cat, name, false, motion, { style: 'gun', ...extra });
const C = (id, cat, name, motion, extra = {}) => A(id, cat, name, false, motion, { style: 'cast', ...extra });

export const ACTIONS = [
  // --- Basic (the AutoSprite sidescroller set) ---
  A('idle', 'basic', 'Idle', true, 'stands in place in a relaxed combat-ready idle stance, breathing gently: chest rises and falls slightly, hair and clothes sway softly. The feet stay planted. Very subtle, calm, cyclic motion', { calm: true }),
  A('idle_weapon', 'basic', 'Idle · Siaga senjata', true, 'stands in a ready battle stance holding their weapon, breathing steadily, weapon moving slightly with each breath, feet planted. Subtle cyclic motion', { calm: true }),
  A('walk', 'basic', 'Walk', true, 'walks in place with a natural walk cycle, legs stepping alternately and arms swinging, body bobbing slightly. Walking on the spot (treadmill style) without moving across the frame'),
  A('run', 'basic', 'Run', true, 'runs in place with a fast energetic run cycle, legs pumping, arms swinging, body leaning forward. Running on the spot (treadmill style) without moving across the frame'),
  A('jump', 'basic', 'Jump', false, 'crouches down, jumps straight up into the air, then lands back on the same spot and recovers to the original stance'),
  A('attack', 'basic', 'Attack', false, 'performs a powerful melee attack with their weapon (or fist if unarmed): wind-up, fast strike forward with a bright motion-blur slash trail, then returns to the original stance'),

  // --- Combat (generic) ---
  A('punch', 'combat', 'Punch', false, 'throws a fast straight punch forward, then returns to the original stance'),
  A('kick', 'combat', 'Kick', false, 'performs a high kick forward, then returns to the original stance'),
  A('block', 'combat', 'Block', false, 'raises their guard to block an incoming hit, braces, holds briefly, then lowers back to the original stance'),
  A('parry', 'combat', 'Parry / Counter', false, 'parries an incoming attack with a sharp deflecting motion and a bright spark, then instantly counter-strikes and returns to stance'),
  A('hurt', 'combat', 'Hurt', false, 'gets hit hard: flinches backward in pain, recoils, then recovers to the original stance'),
  A('knockback', 'combat', 'Knockback', false, 'is blasted backward by a heavy hit, sliding back with feet dragging, then regains balance in stance'),
  A('dodge', 'combat', 'Dodge', false, 'quickly dodges backward with an evasive lean and steps back to the original stance'),
  A('stun', 'combat', 'Stunned', true, 'is dizzy and stunned, swaying unsteadily on the spot with stars or birds circling above the head'),
  A('death', 'combat', 'Death', false, 'is defeated: staggers, collapses and falls to the ground, lying still at the end'),
  A('shoot', 'combat', 'Shoot (umum)', false, 'aims their weapon forward and fires a shot with a small muzzle flash or projectile, recoil, then returns to stance', { style: 'gun' }),

  // --- Melee: swords & spears ---
  A('sword_quick', 'melee', 'Pedang · Tebasan cepat', false, 'performs a quick light sword slash forward with a crisp crescent slash trail, then returns to stance', { weapon: 'sword' }),
  A('sword_combo', 'melee', 'Pedang · Kombo 3 hit', false, 'performs a fast three-hit sword combo: horizontal slash, backhand slash, then a strong overhead slash, each leaving glowing crescent slash trails, then returns to stance', { weapon: 'sword' }),
  A('sword_thrust', 'melee', 'Pedang · Tusukan', false, 'lunges forward with a straight piercing sword thrust leaving a sharp linear trail, then pulls back to stance', { weapon: 'sword' }),
  A('sword_cyclone', 'melee', 'Pedang · Cyclone (putar)', false, 'spins around in place performing a full 360 degree cyclone sword slash surrounded by a swirling slash trail, then returns to stance', { weapon: 'sword' }),
  A('sword_rising', 'melee', 'Pedang · Rising Crescent', false, 'performs a powerful upward rising sword slash that leaves a large glowing crescent arc, jumping slightly, then lands back in stance', { weapon: 'sword' }),
  A('sword_wave', 'melee', 'Pedang · Gelombang tebasan', false, 'charges the sword with energy and slashes, launching a glowing crescent sword wave projectile forward, then returns to stance', { weapon: 'sword', style: 'cast' }),
  A('dual_swords', 'melee', 'Dua pedang · Kombo silang', false, 'attacks with two swords in a fast crossing X-slash combo, alternating left and right blades with twin slash trails, then returns to stance', { weapon: 'dual swords' }),
  A('spear_thrust', 'melee', 'Tombak · Lunge', false, 'lunges forward thrusting the spear with a sharp piercing motion trail, then pulls back to stance', { weapon: 'spear' }),
  A('spear_spin', 'melee', 'Tombak · Putar & sapu', false, 'twirls the spear around the body and finishes with a wide sweeping strike, leaving a circular trail, then returns to stance', { weapon: 'spear' }),
  A('lance_charge', 'melee', 'Lance · Charge', false, 'braces the lance and charges forward with a powerful piercing thrust and speed lines, then returns to stance', { weapon: 'lance' }),
  A('shield_bash', 'melee', 'Perisai · Bash', false, 'braces behind their shield and bashes forward with it, creating an impact flash, then returns to stance', { weapon: 'shield' }),
  A('sword_shield', 'melee', 'Pedang & perisai · Block-strike', false, 'raises the shield to block, then counterattacks with a quick sword slash from behind the shield, then returns to stance', { weapon: 'sword and shield' }),

  // --- Heavy weapons ---
  A('greatsword_heavy', 'heavy', 'Greatsword · Smash berat', false, 'lifts a huge greatsword high overhead with both hands and smashes it down onto the ground with a shockwave and debris, then returns to stance', { weapon: 'greatsword' }),
  A('greatsword_spin', 'heavy', 'Greatsword · Ayunan putar', false, 'swings a huge greatsword in a full wide horizontal spin, the momentum carrying the body around, leaving a heavy slash trail, then returns to stance', { weapon: 'greatsword' }),
  A('axe_cleave', 'heavy', 'Kapak · Cleave', false, 'swings an axe in a heavy diagonal cleave with a strong slash trail, then returns to stance', { weapon: 'axe' }),
  A('axe_overhead', 'heavy', 'Kapak · Hantaman atas', false, 'raises the axe high overhead with both hands and chops straight down with crushing force, cracking the ground, then returns to stance', { weapon: 'axe' }),
  A('dual_axes', 'heavy', 'Dua kapak · Kombo', false, 'attacks with two axes in a ferocious alternating combo: left chop, right chop, then both axes swung together, with heavy slash trails, then returns to stance', { weapon: 'two axes' }),
  A('axe_throw', 'heavy', 'Kapak · Lempar', false, 'hurls the axe forward spinning through the air, then catches it as it returns and goes back to stance', { weapon: 'axe', style: 'ranged' }),
  A('hammer_slam', 'heavy', 'Palu · Ground Slam', false, 'raises a heavy hammer and slams it into the ground creating a dust shockwave, then returns to stance', { weapon: 'hammer' }),
  A('hammer_swing', 'heavy', 'Palu · Ayunan samping', false, 'swings a heavy hammer sideways in a powerful home-run swing with an impact burst, then returns to stance', { weapon: 'hammer' }),
  A('mace_smash', 'heavy', 'Gada · Pukulan', false, 'swings a spiked mace in a heavy downward smash with an impact flash, then returns to stance', { weapon: 'mace' }),

  // --- Agile weapons ---
  A('dagger_flurry', 'agile', 'Belati · Flurry', false, 'performs a rapid flurry of quick dagger stabs and slashes with small slash trails, then returns to stance', { weapon: 'dagger' }),
  A('dagger_backstab', 'agile', 'Belati · Backstab', false, 'crouches low, dashes forward and drives the dagger in a fast precise stab, then springs back to stance', { weapon: 'dagger' }),
  A('katana_iaido', 'agile', 'Katana · Iaido (cabut kilat)', false, 'crouches with the hand on the sheathed katana, then draws and slashes in one lightning-fast motion leaving a thin bright slash line, and slowly sheathes it again', { weapon: 'katana' }),
  A('scythe_reap', 'agile', 'Sabit · Reap', false, 'swings a large scythe in a wide sweeping reaping arc with a dark crescent trail, then returns to stance', { weapon: 'scythe' }),
  A('whip_lash', 'agile', 'Cambuk · Lash', false, 'cracks a whip forward in a long snapping lash with a sharp crack effect at the tip, then pulls it back to stance', { weapon: 'whip' }),
  A('claw_slash', 'agile', 'Cakar · Sabetan', false, 'slashes with claws in a fast double swipe, leaving three parallel claw-mark trails, then returns to stance', { weapon: 'claws' }),
  A('nunchaku', 'agile', 'Nunchaku · Kombo', false, 'spins the nunchaku rapidly around the body and strikes forward twice with motion blur, then returns to stance', { weapon: 'nunchaku' }),

  // --- Bows & thrown ---
  R('bow_shot', 'ranged', 'Panah · Tembakan', 'draws the bow, aims forward, releases an arrow that flies away, then lowers the bow back to stance', { weapon: 'bow' }),
  R('bow_power', 'ranged', 'Panah · Power shot (charge)', 'draws the bow fully while glowing energy gathers on the arrow, then releases a powerful glowing arrow with a burst, then lowers the bow', { weapon: 'bow' }),
  R('bow_multi', 'ranged', 'Panah · Multi-shot', 'draws the bow and fires three arrows at once in a spread, then lowers the bow back to stance', { weapon: 'bow' }),
  R('bow_rain', 'ranged', 'Panah · Hujan panah (ke atas)', 'aims the bow upward and fires a volley of arrows into the sky, then returns to stance', { weapon: 'bow' }),
  R('crossbow', 'ranged', 'Crossbow · Tembak & isi', 'aims the crossbow forward, fires a bolt with a sharp snap, then reloads by pulling the string back, returning to stance', { weapon: 'crossbow' }),
  R('throw_knives', 'ranged', 'Pisau lempar', 'flicks the wrist and throws several knives forward in a fan, then returns to stance', { weapon: 'throwing knives' }),
  R('shuriken', 'ranged', 'Shuriken', 'spins and throws spinning shuriken forward with a quick ninja motion, then returns to stance', { weapon: 'shuriken' }),
  R('boomerang', 'ranged', 'Bumerang / chakram', 'throws a spinning boomerang (or chakram) forward and catches it as it returns, then goes back to stance', { weapon: 'boomerang' }),
  R('grenade', 'ranged', 'Lempar granat / bom', 'pulls the pin, throws a grenade forward with an overhand motion, then ducks slightly and returns to stance', { weapon: 'grenade' }),
  R('throw', 'ranged', 'Lempar (umum)', 'throws an object forward with an overhand throwing motion, then returns to stance'),

  // --- Firearms ---
  G('pistol_shot', 'gun', 'Pistol · Tembak', 'aims the pistol forward with one hand and fires a shot: bright muzzle flash, the gun kicks up with recoil, a shell casing ejects, then lowers back to stance', { weapon: 'pistol' }),
  G('dual_pistols', 'gun', 'Dua pistol · Tembak beruntun', 'fires two pistols alternately in rapid succession with muzzle flashes from each gun and small recoil, then returns to stance', { weapon: 'dual pistols' }),
  G('rifle_burst', 'gun', 'Senapan · Burst', 'shoulders the rifle, aims forward and fires a three-round burst with repeated muzzle flashes and recoil, then lowers the rifle', { weapon: 'assault rifle' }),
  G('shotgun_blast', 'gun', 'Shotgun · Blast & pump', 'fires the shotgun with a big muzzle blast and strong recoil pushing the body back, then pumps the shotgun to reload and returns to stance', { weapon: 'shotgun' }),
  G('sniper_shot', 'gun', 'Sniper · Bidik & tembak', 'kneels or steadies, aims the long sniper rifle carefully, fires a single powerful shot with a long muzzle flash and heavy recoil, then works the bolt', { weapon: 'sniper rifle' }),
  G('smg_spray', 'gun', 'SMG / Minigun · Rentetan', 'fires a continuous rapid spray of bullets with flickering muzzle flashes and shaking recoil, ejecting shells, then stops and returns to stance', { weapon: 'submachine gun' }),
  G('bazooka', 'gun', 'Bazoka / Rocket launcher', 'hoists the bazooka onto the shoulder, aims, fires a rocket with a big backblast and smoke, the body recoiling backward, then lowers the launcher', { weapon: 'bazooka' }),
  G('flamethrower', 'gun', 'Flamethrower', 'aims the flamethrower forward and sprays a roaring stream of fire, then stops and returns to stance', { weapon: 'flamethrower' }),
  G('laser_gun', 'gun', 'Laser / blaster', 'aims a sci-fi blaster forward and fires a glowing laser bolt with a bright energy flash, then returns to stance', { weapon: 'laser blaster' }),
  A('gun_reload', 'gun', 'Isi ulang (reload)', false, 'reloads the gun: ejects the empty magazine, inserts a new one, racks the slide or bolt, then returns to a ready stance', { weapon: 'gun' }),
  A('gun_aim_idle', 'gun', 'Idle · Bidik (loop)', true, 'holds the gun aimed forward in a steady ready stance, breathing slowly, slight weapon sway, feet planted', { weapon: 'gun', calm: true }),

  // --- Mage: staff / wand / tome ---
  C('cast', 'mage', 'Cast Spell (umum)', 'channels magic: raises a hand, glowing magical energy and particles gather, then releases a spell blast forward, then returns to stance'),
  C('staff_fireball', 'mage', 'Staff · Fireball', 'raises the magic staff, a ball of fire grows at its tip with swirling embers, then launches a blazing fireball forward and returns to stance', { weapon: 'magic staff' }),
  C('staff_ice', 'mage', 'Staff · Ice shard', 'points the magic staff forward, frost and ice crystals gather, then fires sharp ice shards forward with a cold mist, returning to stance', { weapon: 'magic staff' }),
  C('staff_lightning', 'mage', 'Staff · Petir', 'lifts the staff to the sky, crackling electricity gathers, then a lightning bolt strikes forward with bright flashes, returning to stance', { weapon: 'magic staff' }),
  C('staff_beam', 'mage', 'Staff · Laser beam', 'thrusts the staff forward and fires a continuous glowing arcane beam, then the beam fades and returns to stance', { weapon: 'magic staff' }),
  C('staff_meteor', 'mage', 'Staff · Meteor / AoE', 'raises the staff high with a large glowing magic circle appearing under the feet, then calls down a powerful area spell with a big burst, returning to stance', { weapon: 'magic staff' }),
  C('staff_strike', 'mage', 'Staff · Pukulan arcane', 'swings the magic staff forward like a club, releasing a burst of glowing arcane energy on impact, then returns to stance', { weapon: 'magic staff' }),
  C('wand_flick', 'mage', 'Tongkat kecil · Kilatan', 'flicks a small magic wand forward, shooting a quick sparkling magic bolt with a trail of sparkles, then returns to stance', { weapon: 'magic wand' }),
  C('tome_cast', 'mage', 'Buku sihir · Rapal', 'holds an open spellbook whose pages flip and glow, magic runes swirl around, then releases a spell forward from the book, returning to stance', { weapon: 'spellbook' }),
  C('summon', 'mage', 'Summon', 'kneels or raises both hands, a glowing magic circle appears on the ground and a summoned creature or spirit rises from it, then the caster returns to stance'),
  C('dark_magic', 'mage', 'Sihir gelap / kutukan', 'gathers swirling dark purple shadow energy in the hands, then unleashes a cursed dark blast forward, returning to stance'),
  A('channel', 'mage', 'Channel (loop)', true, 'channels magic continuously in place: hands or staff raised, glowing energy and particles swirl steadily around, robes and hair floating', { style: 'cast' }),

  // --- Magic fighter / martial arts ---
  C('ki_blast', 'fighter', 'Ki blast (energi dari tangan)', 'pulls both hands back to the hip gathering a glowing energy ball, then thrusts both palms forward firing a powerful energy blast, then returns to stance'),
  C('energy_punch', 'fighter', 'Tinju energi', 'charges a fist with glowing elemental energy, then delivers a powerful punch that releases an energy shockwave forward, returning to stance'),
  A('fist_combo', 'fighter', 'Kombo tinju cepat', false, 'delivers a fast martial arts combo: jab, cross, hook and a final strong punch, with small impact flashes, then returns to stance'),
  A('uppercut', 'fighter', 'Uppercut melompat', false, 'crouches and launches a rising uppercut that carries the body up into a small jump with an upward energy trail, then lands in stance'),
  A('flying_kick', 'fighter', 'Tendangan terbang', false, 'leaps forward into a flying kick with a speed trail, then lands and returns to stance'),
  A('spin_kick', 'fighter', 'Tendangan putar', false, 'performs a spinning roundhouse kick with a circular motion trail, then returns to stance'),
  C('palm_strike', 'fighter', 'Telapak tangan (palm strike)', 'steps in and pushes a palm strike forward releasing a burst of wind or chi energy, then returns to stance'),
  C('ground_pound', 'fighter', 'Hantam tanah (shockwave)', 'jumps up and smashes both fists into the ground creating a glowing shockwave ring and flying debris, then stands back in stance'),
  C('aura_burst', 'fighter', 'Ledakan aura', 'clenches fists and roars as a huge blazing aura explodes outward around the body with energy sparks, then calms down'),
  A('fighter_idle', 'fighter', 'Idle · Kuda-kuda petarung (loop)', true, 'bounces lightly on the balls of the feet in a fighting stance with fists raised, a faint energy aura flickering, rhythmic cyclic motion'),

  // --- Skills & support ---
  C('buff', 'magic', 'Power Up', 'powers up: clenches fists, a glowing aura flares around the body with rising energy particles, then calms down'),
  C('heal', 'magic', 'Heal', 'casts a healing spell: soft green and golden light sparkles swirl around the body, then fade'),
  C('shield_spell', 'magic', 'Perisai sihir', 'raises a hand and a translucent glowing magic barrier forms in front of the body, holds, then fades'),
  C('teleport', 'magic', 'Teleport', 'vanishes in a burst of magical particles and reappears on the same spot with a flash, returning to stance'),
  A('pickup', 'magic', 'Pick Up', false, 'bends down to pick something up from the ground, then stands back up to the original stance'),

  // --- Movement ---
  A('dash', 'move', 'Dash', false, 'performs a quick forward dash burst with speed lines and returns to stance in place'),
  A('crouch', 'move', 'Crouch', false, 'crouches down low, holds, then stands back up'),
  A('roll', 'move', 'Roll', false, 'does a quick forward somersault roll in place and recovers to stance'),
  A('slide', 'move', 'Slide', false, 'drops into a fast low slide along the ground with dust, then springs back up to stance'),
  A('fly', 'move', 'Fly / Hover', true, 'hovers in the air in place with gentle up and down floating motion, clothes and hair flowing'),
  A('fall', 'move', 'Fall', true, 'is falling through the air, limbs flailing slightly, hair and clothes blown upward'),
  A('climb', 'move', 'Climb', true, 'climbs upward in place as if on a ladder, alternating hands and feet'),

  // --- Emotes ---
  A('wave', 'emote', 'Wave', false, 'waves hello with one hand in a friendly way, then lowers the hand'),
  A('victory', 'emote', 'Victory', false, 'celebrates a victory: raises weapon or fist into the air triumphantly with a confident pose'),
  A('taunt', 'emote', 'Taunt / provokasi', false, 'taunts the enemy with a cocky gesture, beckoning with one hand and smirking, then returns to stance'),
  A('dance', 'emote', 'Dance', true, 'dances happily in place with a cute rhythmic dance loop'),
  A('sit', 'emote', 'Sit', false, 'sits down on the ground and stays seated'),
  A('sleep', 'emote', 'Sleep', true, 'sleeps standing or sitting with head nodding gently, slow breathing, calm'),
  A('talk', 'emote', 'Talk', true, 'talks expressively with small hand gestures and head movement'),
];

export const ACTION_MAP = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

export const VIEWS = [
  { value: 'keep', label: 'Sesuai gambar' },
  { value: 'side', label: 'Side view (hadap kanan)' },
];

/**
 * Build the video prompt. The background colour must stay flat so frames can be keyed out cleanly.
 */
export function buildPrompt({ motion, view = 'keep', keyName = 'bright green', loop = false, raw = false }) {
  if (raw) return motion.trim();
  const facing = view === 'side'
    ? 'The character is shown in a 2D side view facing right for the whole clip.'
    : 'Keep the same viewing angle and facing direction as the input image.';
  const loopTxt = loop ? ' The motion is a seamless loop: the last frame matches the first frame exactly.' : '';
  return [
    `2D game sprite animation of the exact character from the image. The character ${motion.trim().replace(/\.$/, '')}.${loopTxt}`,
    facing,
    'Full body always fully visible and centered inside the frame, never cropped.',
    'Locked static camera: no camera movement, no zoom, no pan, no cuts, no scene change.',
    `Plain flat solid ${keyName} background that stays perfectly uniform for the whole clip: no shadows, no floor, no scenery, no text, no extra characters.`,
    'Preserve the exact character design, outfit, colors, proportions and art style. Clean crisp 2D game art, smooth fluid motion.',
  ].join(' ');
}

export const NEGATIVE_PROMPT = 'camera movement, zoom, pan, cut, scene change, background change, shadow, floor, scenery, text, watermark, extra characters, extra limbs, deformed, morphing, blurry, flicker, low quality';

/**
 * Prompt for a FREE image model (Gemini app, ChatGPT, Copilot, Meta AI…) to draw several poses in one picture.
 * The result is uploaded back and split into frames.
 */
/** Grid per image for a given number of poses: big cells, portrait-ish, matching AI image aspect ratios. */
const LAYOUTS = {
  1: { cols: 1, rows: 1, ar: '3:4', orient: 'portrait' },
  2: { cols: 2, rows: 1, ar: '4:3', orient: 'landscape' },
  3: { cols: 3, rows: 1, ar: '16:9', orient: 'landscape' },
  4: { cols: 2, rows: 2, ar: '1:1', orient: 'square' },
  6: { cols: 3, rows: 2, ar: '4:3', orient: 'landscape' },
  8: { cols: 4, rows: 2, ar: '4:3', orient: 'landscape' },
};
export const POSES_PER_IMAGE = [2, 4, 6, 8];

/** Approximate pose height in px for an AI image of ~1 megapixel (Gemini/ChatGPT default). */
export function estPoseHeight(count) {
  const L = LAYOUTS[count] || LAYOUTS[8];
  const [aw, ah] = L.ar.split(':').map(Number);
  const H = Math.sqrt(1e6 / (aw / ah));
  return Math.round((H / L.rows) * 0.85 / 10) * 10;
}

/**
 * Split N frames into parts of at most `perImage` poses, with equal counts per part (so every image has
 * the same grid and the character the same size). Returns [{ index, from, to, count, cols, rows, ar, orient }].
 */
export function planParts(frames, perImage) {
  let p = Math.ceil(frames / perImage);
  while (frames % p && p < frames) p++;
  const per = Math.ceil(frames / p);
  const parts = [];
  for (let i = 0, f = 1; i < p; i++) {
    const count = Math.min(per, frames - f + 1);
    const L = LAYOUTS[count] || LAYOUTS[Math.min(8, count + (count & 1))];
    parts.push({ index: i + 1, from: f, to: f + count - 1, count, ...L });
    f += count;
  }
  return parts;
}

/** What happens on frame i of n — gives the AI a clear key-pose timeline instead of "some frames". */
function beat(i, n, loop, style = 'melee') {
  if (loop) {
    const t = (i - 1) / n;
    if (i === 1) return 'starting pose of the cycle';
    if (t < 0.25) return 'moving toward the first extreme of the motion';
    if (t < 0.5) return 'first extreme of the motion';
    if (t < 0.75) return 'passing back through the middle of the cycle';
    return i === n ? 'second extreme, about to flow back into frame 1' : 'second extreme of the motion';
  }
  const t = n === 1 ? 0 : (i - 1) / (n - 1);
  const B = {
    melee: [[0, 'ready stance, about to start'], [0.3, 'anticipation / wind-up, gathering power'], [0.55, 'main strike at full speed (slash trail / effect allowed inside the cell)'], [0.8, 'impact and follow-through'], [1, 'recovering toward the ready stance']],
    ranged: [[0, 'ready stance holding the weapon'], [0.3, 'drawing / winding up and aiming'], [0.5, 'release: the projectile leaves the hand or weapon'], [0.75, 'follow-through, the projectile flying away (keep it inside the cell)'], [1, 'lowering the weapon back to the ready stance']],
    gun: [[0, 'ready stance holding the gun'], [0.25, 'raising the gun and aiming'], [0.5, 'FIRING: bright muzzle flash and recoil'], [0.75, 'recoil recovery, smoke drifting from the weapon'], [1, 'lowering the gun back to the ready stance']],
    cast: [[0, 'ready stance'], [0.35, 'gathering energy: glowing particles and light growing'], [0.6, 'release: the spell / energy bursts out at full power'], [0.85, 'energy dissipating, afterglow'], [1, 'returning to the ready stance']],
  }[style] || [];
  if (t === 0) return B[0][1];
  if (t === 1) return 'back to the ready stance';
  for (let k = 1; k < B.length; k++) if (t <= B[k][0]) return B[k][1];
  return B[B.length - 1][1];
}

/**
 * Prompt for one image (part) of a pose-sheet animation for a free AI image app (Gemini, ChatGPT…).
 * Big poses = sharp sprites: explicit grid, cell fill ~85–90%, aspect ratio, per-frame beats.
 */
export function buildPosePrompt({ motion, frames = 8, view = 'keep', loop = false, perImage = 8, part = 1, style = 'melee', weapon = '' }) {
  const parts = planParts(frames, perImage);
  const P = parts[Math.min(part, parts.length) - 1];
  const facing = view === 'side' ? 'in a 2D side view facing right' : 'with the same viewing angle and facing direction as the reference image';
  const what = motion.trim().replace(/\.$/, '');
  const grid = P.cols * P.rows === 1
    ? `a single ${P.ar} ${P.orient} image with ONE pose, centered`
    : `a ${P.ar} ${P.orient} image divided into an invisible grid of exactly ${P.cols} columns × ${P.rows} row${P.rows > 1 ? 's' : ''} of equal cells (${P.count} cells), read left to right${P.rows > 1 ? ', top to bottom' : ''}; exactly one pose per cell, centered in its cell`;
  const beats = [];
  for (let i = P.from; i <= P.to; i++) beats.push(`Frame ${i}${frames > 1 ? `/${frames}` : ''}: ${beat(i, frames, loop, style)}.`);
  const rules = [
    `Layout: ${grid}.`,
    'Make each character as LARGE as possible: about 85–90% of the cell height, full body from head to feet, nothing cropped.',
    P.count > 1 ? 'Leave a clear green gap between cells: poses, weapons and effects never touch, overlap or cross into a neighbouring cell.' : '',
    'Every frame: identical character design, face, hair, outfit, colors, proportions and art style; the same scale in every frame; feet on the same ground line.',
    'Background: one flat solid pure green color (#00FF00) everywhere. No shadows, no ground, no scenery, no frame borders, no grid lines, no numbers, no text. Do not use green on the character or its effects.',
    'Render at the highest resolution and detail possible, with crisp clean line art.',
  ].filter(Boolean);
  if (P.index === 1) {
    return [
      `Create a high-resolution 2D game sprite sheet of the exact character in the attached image, ${facing}.`,
      weapon ? `The character's weapon/equipment: ${weapon.trim()} — draw it exactly like in the reference image and keep it consistent in every frame.` : '',
      `Animation: the character ${what}. ${loop ? 'It is a seamless loop: the last frame flows smoothly back into the first.' : 'It goes from the start of the action to its end.'}`,
      parts.length > 1
        ? `The whole animation has ${frames} frames, split over ${parts.length} images. This image is part 1 of ${parts.length} and shows frames ${P.from}–${P.to}; I will ask for the next frames afterwards.`
        : `Show ${frames} sequential animation frames.`,
      ...rules,
      'Frames:\n' + beats.join('\n'),
    ].filter(Boolean).join('\n');
  }
  return [
    `Great. Now continue the SAME animation (the character ${what}) with part ${P.index} of ${parts.length}: frames ${P.from}–${P.to} of ${frames}.`,
    `Keep exactly the same character${weapon ? `, the same ${weapon.trim()}` : ''}, art style, size and scale as in the previous image${loop && P.index === parts.length ? ', and make the last frame flow back into frame 1' : ''}.`,
    ...rules,
    'Frames:\n' + beats.join('\n'),
  ].join('\n');
}

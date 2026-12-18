// Animation action library + prompt templates.
// Every action becomes one image-to-video generation; frames are then extracted into a sprite sheet.
//   loop: true  -> the video is asked to END on the start frame (end_image_url) so the cycle loops seamlessly
//   loop: false -> one-shot (attack, jump, death...) — auto-trim keeps only the part with motion

export const CATEGORIES = [
  { id: 'basic', label: 'Dasar' },
  { id: 'combat', label: 'Combat' },
  { id: 'weapon', label: 'Serangan Senjata' },
  { id: 'magic', label: 'Skill & Sihir' },
  { id: 'move', label: 'Gerakan' },
  { id: 'emote', label: 'Emote' },
];

const A = (id, cat, name, loop, motion, extra = {}) => ({ id, cat, name, loop, motion, ...extra });

export const ACTIONS = [
  // --- Basic (the AutoSprite sidescroller set) ---
  A('idle', 'basic', 'Idle', true, 'stands in place in a relaxed combat-ready idle stance, breathing gently: chest rises and falls slightly, hair and clothes sway softly. The feet stay planted. Very subtle, calm, cyclic motion', { calm: true }),
  A('walk', 'basic', 'Walk', true, 'walks in place with a natural walk cycle, legs stepping alternately and arms swinging, body bobbing slightly. Walking on the spot (treadmill style) without moving across the frame'),
  A('run', 'basic', 'Run', true, 'runs in place with a fast energetic run cycle, legs pumping, arms swinging, body leaning forward. Running on the spot (treadmill style) without moving across the frame'),
  A('jump', 'basic', 'Jump', false, 'crouches down, jumps straight up into the air, then lands back on the same spot and recovers to the original stance'),
  A('attack', 'basic', 'Attack', false, 'performs a powerful melee attack with their weapon (or fist if unarmed): wind-up, fast strike forward with a bright motion-blur slash trail, then returns to the original stance'),

  // --- Combat ---
  A('punch', 'combat', 'Punch', false, 'throws a fast straight punch forward, then returns to the original stance'),
  A('kick', 'combat', 'Kick', false, 'performs a high kick forward, then returns to the original stance'),
  A('block', 'combat', 'Block', false, 'raises their guard to block an incoming hit, braces, holds briefly, then lowers back to the original stance'),
  A('hurt', 'combat', 'Hurt', false, 'gets hit hard: flinches backward in pain, recoils, then recovers to the original stance'),
  A('dodge', 'combat', 'Dodge', false, 'quickly dodges backward with an evasive lean and steps back to the original stance'),
  A('death', 'combat', 'Death', false, 'is defeated: staggers, collapses and falls to the ground, lying still at the end'),
  A('shoot', 'combat', 'Shoot', false, 'aims their weapon forward and fires a shot with a small muzzle flash or projectile, recoil, then returns to stance'),

  // --- Weapon movesets (light / heavy / special) ---
  A('sword_quick', 'weapon', 'Sword · Quick Strike', false, 'performs a quick light sword slash forward with a crisp crescent slash trail, then returns to stance', { weapon: 'sword' }),
  A('sword_combo', 'weapon', 'Sword · Triple Combo', false, 'performs a fast three-hit sword combo: horizontal slash, backhand slash, then a strong overhead slash, each leaving glowing crescent slash trails, then returns to stance', { weapon: 'sword' }),
  A('sword_cyclone', 'weapon', 'Sword · Cyclone Slash', false, 'spins around in place performing a full 360 degree cyclone sword slash surrounded by a swirling slash trail, then returns to stance', { weapon: 'sword' }),
  A('sword_rising', 'weapon', 'Sword · Rising Crescent', false, 'performs a powerful upward rising sword slash that leaves a large glowing crescent arc, jumping slightly, then lands back in stance', { weapon: 'sword' }),
  A('greatsword_heavy', 'weapon', 'Greatsword · Heavy Smash', false, 'lifts a huge greatsword high overhead with both hands and smashes it down onto the ground with a shockwave and debris, then returns to stance', { weapon: 'greatsword' }),
  A('spear_thrust', 'weapon', 'Spear · Lunge Thrust', false, 'lunges forward thrusting the spear with a sharp piercing motion trail, then pulls back to stance', { weapon: 'spear' }),
  A('axe_cleave', 'weapon', 'Axe · Cleave', false, 'swings an axe in a heavy diagonal cleave with a strong slash trail, then returns to stance', { weapon: 'axe' }),
  A('hammer_slam', 'weapon', 'Hammer · Ground Slam', false, 'raises a heavy hammer and slams it into the ground creating a dust shockwave, then returns to stance', { weapon: 'hammer' }),
  A('dagger_flurry', 'weapon', 'Dagger · Flurry', false, 'performs a rapid flurry of quick dagger stabs and slashes with small slash trails, then returns to stance', { weapon: 'dagger' }),
  A('staff_strike', 'weapon', 'Staff · Arcane Strike', false, 'swings a magic staff forward releasing a burst of glowing arcane energy, then returns to stance', { weapon: 'staff' }),
  A('bow_shot', 'weapon', 'Bow · Power Shot', false, 'draws the bow, aims forward, releases a glowing arrow that flies away, then lowers the bow back to stance', { weapon: 'bow' }),
  A('shield_bash', 'weapon', 'Shield · Bash', false, 'braces behind their shield and bashes forward with it, creating an impact flash, then returns to stance', { weapon: 'shield' }),

  // --- Magic / skills ---
  A('cast', 'magic', 'Cast Spell', false, 'channels magic: raises a hand, glowing magical energy and particles gather, then releases a spell blast forward, then returns to stance'),
  A('buff', 'magic', 'Power Up', false, 'powers up: clenches fists, a glowing aura flares around the body with rising energy particles, then calms down'),
  A('heal', 'magic', 'Heal', false, 'casts a healing spell: soft green and golden light sparkles swirl around the body, then fade'),
  A('throw', 'magic', 'Throw', false, 'throws an object forward with an overhand throwing motion, then returns to stance'),
  A('pickup', 'magic', 'Pick Up', false, 'bends down to pick something up from the ground, then stands back up to the original stance'),

  // --- Movement ---
  A('dash', 'move', 'Dash', false, 'performs a quick forward dash burst with speed lines and returns to stance in place'),
  A('crouch', 'move', 'Crouch', false, 'crouches down low, holds, then stands back up'),
  A('roll', 'move', 'Roll', false, 'does a quick forward somersault roll in place and recovers to stance'),
  A('fly', 'move', 'Fly / Hover', true, 'hovers in the air in place with gentle up and down floating motion, clothes and hair flowing'),
  A('fall', 'move', 'Fall', true, 'is falling through the air, limbs flailing slightly, hair and clothes blown upward'),
  A('climb', 'move', 'Climb', true, 'climbs upward in place as if on a ladder, alternating hands and feet'),

  // --- Emotes ---
  A('wave', 'emote', 'Wave', false, 'waves hello with one hand in a friendly way, then lowers the hand'),
  A('victory', 'emote', 'Victory', false, 'celebrates a victory: raises weapon or fist into the air triumphantly with a confident pose'),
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
export function buildPosePrompt({ motion, frames = 6, view = 'keep', loop = false }) {
  const layout = frames <= 6
    ? `in ONE horizontal row of ${frames} frames, left to right`
    : `in a grid of ${Math.ceil(frames / 2)} columns and 2 rows, read left to right, top to bottom`;
  const facing = view === 'side' ? 'in a 2D side view facing right' : 'with the same viewing angle and facing direction as the reference image';
  return [
    `Create a 2D game sprite sheet of the exact character in the attached image, ${facing}.`,
    `Show ${frames} sequential animation frames of the character: the character ${motion.trim().replace(/\.$/, '')}.`,
    loop ? 'The frames form a seamless loop: the last frame leads smoothly back to the first.' : 'The frames go from the start of the action to its end.',
    `Arrange the frames ${layout}, evenly spaced, with clear empty space between frames so they never touch or overlap.`,
    'Every frame: identical character design, outfit, colors, proportions and art style; same size and scale; full body visible from head to feet; feet on the same ground line.',
    'Background: one flat solid bright green color (#00FF00) everywhere. No shadows, no ground, no scenery, no frame borders, no grid lines, no numbers, no text.',
  ].join(' ');
}

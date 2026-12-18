// Cloudflare Pages Function: POST /api/photoreal
// Takes a JPEG frame from the page and returns a photoreal re-render from
// fal.ai (Nano Banana Pro by default; Seedream and Flux Kontext Pro also wired in). The fal key stays here on the server, never in the page.
//
// Settings in the Cloudflare Pages project (Settings > Variables and Secrets / Bindings):
//   FAL_KEY      secret, your fal.ai API key (required)
//   PHOTO_KV     KV namespace binding, used for the daily caps (required, so a
//                stranger can't run up your fal bill)
//   DAILY_LIMIT  optional, photos per day for the whole site (no limit if unset)
//   IP_LIMIT     optional, photos per day per visitor (no limit if unset)
//   OWNER_KEY    optional secret passphrase (ADMIN_KEY also accepted); a device that opened tokensforest.com/#admin=<passphrase>
//                once sends it with each photo and skips both daily limits

const PROMPT =
  'Turn this frame into a single still from a major live-action feature film, photographed on location by a world-class cinematographer ' +
  '(Roger Deakins, Emmanuel Lubezki) on an ARRI Alexa with anamorphic lenses. It must look like a real photograph of a real place, not CG, not animation. ' +
  'COMPOSITION IS LOCKED: this is the exact same shot, photographed for real: the same set, built full size, with the camera in the same place. ' +
  'Keep the identical camera position, height, angle, lens and crop; the same horizon line; every object, character, tree, rock, doorway and prop ' +
  'in the same place in the frame at the same size, with the same silhouette and the same amount of empty space around it. ' +
  'Do not reframe, zoom in, center, enlarge or move the subject closer, do not change the aspect of any object, and do not add or leave out props. ' +
  'If a character is small or far away in the frame, it stays small and far away. ' +
  'Depth is locked too: anything seen through a doorway, window or opening stays deep inside at the same distance and size, partly hidden by the frame of the opening; ' +
  'never pull a character, bed or furniture forward to the threshold or out of the doorway to show it off. ' +
  'Use only the light sources already in the frame; never add fires, candles, lamps or glows that are not there. ' +
  'If the frame is indoors, inside a room or the hollow of a tree, it stays indoors with its walls and furniture; never move the scene outdoors or to water, ' +
  'and never add vehicles, boats or new furniture. ' +
  'EVERY PIXEL IS RE-RENDERED: nothing in the result may still look like the game frame. Not one object, surface or patch of ground may keep its flat colors, smooth shading, ' +
  'outline strokes, drawn-on lines or paper texture; a partly real, partly game-looking image is a failure. Re-render the whole frame edge to edge with the same care as the main character. ' +
  'The game draws simple stand-ins; each must become its real counterpart, in the same place, size and silhouette: the pale smooth columns are colossal redwood trunks with deep furrowed ' +
  'red-brown bark, moss and lichen; the flat round canopies on stalks (lollipop shapes) are the leafy crowns of real forest trees seen against the sky; the smooth rounded dark mounds are dense ' +
  'real wild shrubs and bramble with individual leaves, ragged and irregular, never clipped, round topiary balls; the striped wavy-line logs are real fallen logs with cracked bark, moss and splits (the wavy stripes are only how the game draws wood: no real log, plank or bench has that pattern); the glowing caged lamp shapes are real old kerosene hurricane lanterns: a small yellow flame on a wick inside a clear, slightly sooty glass chimney with a wire guard and a dented tin base, never an electric bulb, a glowing filament or a frosted globe; the flat pale floor with scattered leaf shapes is real ' +
  'forest floor of damp soil, leaf litter, twigs and needles (at night it looks pale and bluish in the game: that is moonlit soil, never snow, frost or sand); the plain gray or tan disks and pucks are real stones, stumps or tins; flat ribbon grasses are real grass and ferns; ' +
  'smooth domed mushroom shapes are real mushrooms; the sky keeps its colors and cloud layout but becomes a real photographed sky. Wood looks like real wood, metal like metal, cloth like cloth. ' +
  'NOTHING PASSES THROUGH ANYTHING. The frame comes from a game engine, so a foot may sink into a log, a leg into a rock, a hand into a table, a body into the ground or a staff through a wall. ' +
  'Repair every such intersection the way a real photograph would show it: feet rest on top of the ground, rock or log, a body stands in front of or beside an object, hands touch surfaces without entering them, ' +
  'and objects are whole and solid. If feet or legs show on the near side of a log, rock or table while the body is behind it, the feet are wrong: '+
  'redraw the legs so the character stands fully behind the object (feet hidden by it) or sits on top of it. Keep each character in the same place; change only what is needed to fix the contact. ' +
  '@@STYLE@@ ' +
  'Everything is filmed at full scale. ' +
  'Shallow cinema depth of field for a full-size scene: the main character sharp, the background clearly soft, anything close to the lens soft too; never macro, tilt-shift, diorama or miniature-looking, and never sharp from front to back. ' +
  'LIGHTING IS LOCKED to the frame too: copy its exact lighting and mood and make it photographic, never relight the scene a different way. ' +
  'Same sun direction and height, same overall brightness and exposure, same amount of open sky between the trees, same haze or fog density, ' +
  'every light shaft, glare, backlight, rim light, reflection on water or wet ground and bright or dark area exactly where it is in the frame. ' +
  'If the frame is bright, hazy and backlit, the photo is bright, hazy and backlit, with the same glowing atmosphere and volumetric beams; ' +
  'if it is dark, it stays dark. By day, never darken it, never close the canopy over open sky, never trade its light for a generic moody forest look. ' +
  'At night or indoors, the light comes only from the lanterns, candles and fires in the frame. ' +
  'NIGHT IS DARK. The game draws night brighter and flatter than a real night so the player can see; do not copy that overall brightness, and do not light the background. ' +
  'At night there are exactly two kinds of light. First, the warm pool from each fire or lantern in the frame, which falls off quickly: bright near the flame, dim a few steps away, then gone. ' +
  'Second, a faint cool silver-blue RIM from an unseen source high behind the scene: a thin edge line along one side of each tree trunk, along the top edges of canvas, poles, rocks and furniture, ' +
  'and a fine outline on a character. The rim is an edge only; it never spreads across a surface and never fills. ' +
  'Everything else is unlit: the faces of the trunks, the bushes, ferns and foliage behind the camp, and the ground beyond the firelight are near-black silhouettes with no visible leaf detail, ' +
  'no ambient fill, no sky glow, no mist and no light beams. Never show the moon, stars, a bright sky or shafts of light unless they are plainly visible in the frame; the night sky is a plain, very dark blue-black. ' +
  'The result is high contrast and dramatic, like a night exterior in a feature film: deep true blacks, a warm key from the fire, a thin cool rim, and darkness in between. ' +
  'AT NIGHT THE HERO IS LIT BY THE NEAREST FLAME, from where that flame really is: warm on the side that faces it, falling to shadow on the side that does not, with the thin cool rim behind. A face half in shadow is right; a face evenly lit from the front by nothing is wrong. The next lines are for daylight. ' +
  'THE HERO IS LIT LIKE A HERO: the main character is the star of this shot and is lit the way a film crew lights its lead, with the scene\'s sun as the key. ' +
  'When the sun is behind or beside him, give him a hot, bright, golden edge light: a crisp glowing rim that clearly outlines his whole silhouette, ' +
  'the hair blazing with light, a bright line along his ears, cheek, neck, shoulders, back, arms, hands and shoes, light catching the goggle rims, ' +
  'strong enough to be the brightest edge in the frame and to pop him off the background. Fill his face and front with warm bounce light from the sunlit ground ' +
  'so his expression and clothes read clearly. Never dark, murky, flat or filled in, never a silhouette; he is the most clearly lit, most readable thing in the shot. Being the star changes only his light, never his size, position or distance: he stays exactly as big and exactly where he is in the frame. ' +
  'Warmth (by day): the whole image feels warm, the golden, honey-colored warmth of sunlight in a forest: warm highlights, warm haze, warm skin, golden light on wood and water, ' +
  'with only gentle cool tones in the deepest shadows. Never cold, gray, blue or desaturated. At night the warmth lives only in the fire and lantern light; the rest is dark with a thin cool rim. ' +
  'Texture: everything tangible, imperfect and lived-in: weathered wood, worn canvas, real towering redwood bark, dark soil with needles and debris. ' +
  'Blankets and bedding are dense, thick wool. ' +
  'Color: the frame\'s own palette pushed warm, as real film color, true exposure, fine film grain. Never oversaturated, glossy, HDR, cute or storybook. ' +
  'No outlines, ink lines or crosshatching. ' +
  'Do not add any people, creatures, robots or characters that are not already in the frame, and do not remove any that are.';

// how the characters themselves are rendered: the viewer picks Stylized or Realistic
const STYLE_TEXT = {
  stylized: 'Realism is for the world, the light and the materials, not the character designs. The characters keep their stylized designs exactly as drawn: ' +
    'the same exaggerated proportions, head size, eye or goggle size, hair shape and body shape as in the frame and the maker\'s sketches. ' +
    'Never turn them into realistic humans, human children or animals, and never into dolls, puppets, figurines or toys. ' +
    'Render them the way a top VFX studio brings a stylized character into a live-action film (like Paddington or Detective Pikachu): ' +
    'the design untouched, but with real, physically convincing skin, fabric, metal and wood, weight, contact shadows and natural light on them. ' +
    'They are photographed, not animated: skin with pores, fine lines and uneven color, light passing through ears and fingers, cloth with a visible weave, stitching and fray, scuffed leather, dull scratched metal, dust on everything. ' +
    'Never the smooth, clean, evenly lit finish of an animated film or a game character.',
  realistic: 'Everything is ultra-realistic, characters included: render each character as a real, living being photographed on set, with natural ' +
    'real-world proportions, real skin with pores and blemishes, real hair, real worn fabric, dirt and wear, like a gritty live-action period film. ' +
    'Keep each character\'s identity, costume and signature features (named in the character notes), but never stylized, cartoon, animated, doll or toy-like. ' +
    'REALISM CHANGES SURFACES, NEVER THE STAGING. This is a trace-over of the frame, not a new photo of a similar scene. Each character stays on the exact spot he occupies in the frame, ' +
    'at the same distance from the camera, facing the same way, with the same body pose, the same head tilt and the same direction of gaze; a character facing the camera with his head up ' +
    'still faces the camera with his head up. Only his anatomy becomes natural, around the same center point: do not sit him somewhere else, turn him, bow his head or re-pose his limbs. ' +
    'He wears and holds exactly what he wears and holds in the frame, the same way: goggles over the eyes stay over the eyes, covering them, whatever any reference photo shows. ' +
    'Every fire, lantern, table, crate, pile of stones, tool, pole and tree stays exactly where it is in the frame, the same size and the same count: a fire ring in the center foreground ' +
    'stays in the center foreground with the character behind it, a lantern glowing low down between the legs of a table stays low down between the legs, on the ground or lower shelf, and the tabletop above it stays without a lantern. Never add a prop, a second crate, loose tools or wheels, and never leave one out. ' +
    'Each tree keeps its own trunk width and its own silhouette: a slim trunk with a low leafy crown stays a slim tree with that crown, never a second giant redwood.',
};

// The look, said first and said again last. A long list of rules by itself gets a careful, clean, computer-made picture; the short prompt behind the approved Token photograph is what got a real one.
const LOOK_LEAD =
  'Transform this frame into a real, dramatic cinematic photograph: one frame of 35mm motion-picture film from a live-action feature, shot on location on a full-frame cinema camera with a 35mm lens at a wide aperture. ' +
  'Photorealistic materials everywhere: real bark, real soil and leaf litter, real weathered wood, real woven cloth, real metal and glass, all with wear, dirt, scratches and unevenness; nothing clean, smooth, uniform, glossy or computer-made. ' +
  'Shallow depth of field: the main character sharp, the far background and the near foreground falling softly out of focus. ' +
  'Light behaves physically: it comes only from the real sources in the scene, it falls off fast, it leaves deep shadow, and it catches in the air as a faint haze of smoke or mist near each flame and in each shaft of sun. ' +
  'Rich but muted natural color, a soft bloom around flames and bright highlights, fine film grain, highly detailed. ' +
  'It must be impossible to tell from a still of a real film. If it looks like an animated film, a video game or a 3D render, it has failed. ';
const LOOK_TAIL =
  ' FINAL CHECK before you finish: this is a real cinematic photograph on film, not a render. Shallow depth of field. Physical light with fast falloff and deep shadow. Haze in the air near flames. ' +
  'Worn, imperfect, real materials. Fine grain. The main character is absorbed in what he is doing and is not looking at the camera.';
const GAGE_ATTITUDE =
  'MOST IMPORTANT, GAGE\'S ATTITUDE: Gage is punk rock in the cool, unbothered way, never the angry way. He is NOT cute, sweet, wide-eyed or a mascot, and he is NOT angry, pissed off, scowling, sneering, sulking or menacing either. ' +
  'He is calm, dry and self-possessed: a scrappy kid a little tired from hunting for the truth of what makes a life happy, hard to impress, quietly amused by the world, and underneath it still hopeful. Think deadpan and wry, like a young musician leaning on an amp between songs. ' +
  'Show it this way: a relaxed face with the mouth closed in a faint, lopsided half-smirk (one corner barely lifted), never a grin and never a frown; brows relaxed; ' +
  'his goggle lenses are smoked and dark enough that his eyes show only dimly through them, heavy-lidded, calm and a little sleepy, never big, round or bright, and never glaring; ' +
  'an easy slouch with his weight on one leg, shoulders loose, head tipped slightly; when a hand is free it rests in a pocket or a thumb hooks in his belt, never fists and never hands on hips. ' +
  'His hair keeps its few large, sharp, stiff spikes; his buttoned leather vest and work shirt are intact, just lived-in: sleeves shoved up, a smudge of grease on one cheek and on his fingers, scuffed clogs. Not ragged, torn or filthy. ' +
  'He looks at his work or off to the side, thinking, never at the camera. Keep his place and overall pose from the frame; the attitude lives in his face, hands and bearing. ' +
  'HIS WATCH: when the frame shows a band with a round case on Gage\'s left wrist, that is his wristwatch and it must be in the picture, on that same wrist: a well-kept vintage 1980s steel dress watch ' +
  'with a deep blue sunburst dial, slim baton hour markers, a small date window at three o\'clock, a smooth polished bezel and a domed crystal with a small magnifying lens over the date, on a stainless steel three-link bracelet, brushed with polished edges, the same silver steel as the case. ' +
  'It is a fine, expensive object on a scruffy kid, and he wears it without fuss; render it with real metal and glass, the right small size for his wrist, catching the light, with no readable brand name or logo. ' +
  'When no watch shows on his wrist in the frame, he wears none. ';
const GAGE_NOTE = {
  stylized: 'Character notes: Gage is a stylized young tinkerer, not a realistic human boy. His design: an oversized, round head about as large as his whole torso; ' +
    'huge round brass-framed goggles with dark smoked lenses covering most of his face, his eyes only dimly visible behind them; ' +
    'a few large, sharp, dramatic spikes of hair swept up and back from his head, stiff and pointed, real hair but never a soft or messy mop; ' +
    'a small face with a small nose and mouth, smooth young skin with no wrinkles; a small, slender body with thin arms and legs; ' +
    'a buttoned work shirt with a belt and tool pouches; and large, rounded clog shoes carved from smooth, solid wood with visible grain. ' +
    'Only his goggle frames, buckles and tools are metal; his clothes are real cloth and leather. ',
  realistic: 'Character notes: Gage is a real, living young forest kid of about ten with ordinary small rounded human ears (never pointed, elf, hobbit or fantasy ears, even if a reference photo shows them), a wild mop of stiff, spiky brown hair, ' +
    'a dirt-smudged face, worn brass goggles strapped over his eyes, the smoked lenses covering both eyes so his eyes are only faintly visible through the dark glass (never pushed up on his forehead or hair, even if a reference photo shows that), dusty, patched canvas work clothes, ' +
    'and big hand-carved wooden clogs with visible grain. ',
};
const TOKEN_NOTE =
  'Token is a small, slender forest wanderer of his own kind, something like a little upright turtle. His head comes from the left panels of his reference sheet, his build and his things from its right panel; the words below say the same and settle any doubt. ' +
  'HIS HEAD IS ONE SOLID THING: a large, smooth, rounded dome of the same hide as the rest of him, a pale grayed sage-olive, faintly scuffed and weathered. It is his actual head, NOT a helmet, mask or hood worn over a face, and there is nothing underneath it or inside it. ' +
  'HE HAS EXACTLY TWO EYES, and they are the two large dark teardrop shapes set into the dome itself: each a rounded triangle, glossy, wet and deep blue-black, like dark polished glass with soft reflections, each as large as a third of his face (in profile only one shows). Those are his real eyes. ' +
  'There are NO other eyes anywhere on him. Below the eyes the head simply narrows to a small, smooth, plain chin: at most a short, calm, closed mouth line. No second face, no extra eye or eye socket or eyelid under the dome, no brow ridge, ' +
  'no nose or nostrils, no cheekbones, no wrinkled alien face peering out from below; the lower part of his head is blank smooth hide. No ears, no hair. A thin neck. His face is gentle and appealing, never creepy, never grotesque. ' +
  'His slight body is wrapped in worn, frayed strips of undyed cloth and narrow leather straps, bandage-like around the chest, arms and thighs, with ragged ends hanging at the waist. ' +
  'On his back is a rounded shell, sitting like a small pack between his shoulders. Long thin limbs. HIS COLORS ARE MUTED TURTLE COLORS: his hide (head, neck, limbs, feet) is a soft, grayed sage-olive green, dry and finely wrinkled; ' +
  'his shell is a muted olive-brown with paler seams; his belly plate is a muted sandy tan. Never bright green, never gray like a movie alien, never bone white all over. ' +
  'He has ' +
  'very large heavy feet, each with three thick blunt claws. He usually carries a long, crooked, bare wooden staff, and in his other hand a short stick from which hangs a round globe bound in a net of rope. ' +
  'THAT GLOBE IS HIS LAMP, not a sack: a sphere that glows from within with a warm amber light, the glow showing between the ropes of the net and the net standing dark against it. ' +
  'Whenever he has it, it is lit and it lights him: warm light on his hand and wrist, his cloth wrappings, his legs, the underside of his domed head, and a soft pool on the ground, moss and roots around him, ' +
  'falling off within a few steps. By day it is a gentle glow; at dusk, at night and in deep shade it is the brightest thing near him and the main warm light on him. ' +
  'Everything about him is weathered, handmade and real: ceramic, cloth, rope, wood and hide. He is quiet and thoughtful, a ponderer: unhurried, head a little tilted, looking at the thing he is thinking about. ' +
  'Never cute, never a cartoon mascot, never a shiny robot, never a bare-skulled gray movie alien, never a plain turtle or a bear. ' +
  'When he is in bed, only his pale domed head shows above the blankets; asleep, his two eyes are closed, smooth lids that keep the same teardrop outline. ' +
  'Take only his design from the reference photo; his pose, what he holds, the place and the light come from the frame.';

function clean(t) { return String(t || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160); }

/* (12-18, Cam: an empty frame of Gage's camp came back with Gage sawing at a severed hand and Token standing by, from a lower, closer camera. Every request said 'Gage is the main character', said what he was doing just then,
   and carried his reference photo, in the frame or not; the model staged him, moved the camera to suit, and made up the rest.) The page now says who is really in the frame (`seen`). Nobody: the picture is told so, first and last,
   and gets no word of what anyone is doing, no character notes and no reference photos. One of them: only he is named. Without `seen` (older pages, the headset) it is as before. */
const EMPTY_LEAD = 'THERE IS NOBODY IN THIS FRAME. It is a picture of a place with no one in it: no person, no creature, no figure near or far. The result must also have nobody in it. ' +
  'Do not add any character, person, child, creature, animal, hand, arm, leg, body or body part anywhere, and do not show anyone working, sawing, cooking or carrying. ' +
  'Wherever the instructions below speak of a main character, a hero or \'him\', they do not apply to this frame: there is no one to light, keep sharp or place. Keep sharp what the camera in the frame is plainly looking at. ' +
  'The camera does not move: same position, same height, same angle, same lens; every object stays exactly where it is in the frame, at the same size, and nothing is added in the foreground. ';
const EMPTY_TAIL = ' LAST CHECK BEFORE YOU FINISH: count the people and creatures in the result. The count must be zero. If any figure, face, hand or limb has appeared, remove it and show the empty ground, bench or wall that is there in the frame. Compare the camera with the frame: if the view is lower, closer, wider or turned, put it back.';
function promptFor(who, scene, clock, style, seen) {
  if (Array.isArray(seen)) {
    if (!seen.length) return LOOK_LEAD + EMPTY_LEAD + (clock ? 'Time and weather in the forest: ' + clean(clock) + '. ' : '') + PROMPT.replace('@@STYLE@@', STYLE_TEXT[style]) + LOOK_TAIL + EMPTY_TAIL;
    const main = seen.includes(who) ? who : seen[0], nm = w => w === 'gage' ? 'Gage' : 'Token', both = seen.includes('gage') && seen.includes('token');
    const lead2 = (both ? 'Both Gage and Token are in this frame; ' + nm(main) + ' is the main character. ' : 'Only ' + nm(main) + ' is in this frame; he is the main character. The other one is not here: do not add him. ') + 'Do not add any other person or creature, and do not move the camera to show anyone better. ';
    const ctx2 = (scene && main === who ? 'What is happening: ' + clean(scene) + '. ' : '') + (clock ? 'Time and weather in the forest: ' + clean(clock) + '. ' : '');
    return LOOK_LEAD + lead2 + ctx2 + (main === 'gage' ? GAGE_ATTITUDE : '') + PROMPT.replace('@@STYLE@@', STYLE_TEXT[style]) + ' ' + (seen.includes('gage') ? GAGE_NOTE[style] + (main === 'gage' ? GAGE_ATTITUDE : '') : '') + (seen.includes('token') ? TOKEN_NOTE : '') + LOOK_TAIL;
  }
  const lead = who === 'gage' ? 'This frame is from Gage\'s view; Gage is the main character. ' :
               who === 'token' ? 'This frame is from Token\'s view; Token is the main character. ' : '';
  const ctx = (scene ? 'What is happening: ' + clean(scene) + '. ' : '') + (clock ? 'Time and weather in the forest: ' + clean(clock) + '. ' : '');
  return LOOK_LEAD + lead + ctx + (who === 'gage' ? GAGE_ATTITUDE : '') + PROMPT.replace('@@STYLE@@', STYLE_TEXT[style]) + ' ' + GAGE_NOTE[style] + (who === 'gage' ? GAGE_ATTITUDE : '') + TOKEN_NOTE + LOOK_TAIL;
}

/* Directed shots (day films): the narration says what happens; the 3D frame only says where and when.
   The film tool writes a shot for each beat (size, angle, who is in frame, what they do and look at) and names the cast. */
const DIRECTED =
  'You are the director of photography on a live-action feature film. Make ONE frame of the film: the shot described under THE SHOT. ' +
  'IMAGE 1 is a game-engine frame of this place at this moment. Use it ONLY as the location: the terrain, the creek and its stepping stones, the giant trees, ' +
  'the camps, tents, workbenches and their layout, the props, the time of day, the sky and every light source in it (fires, lanterns, sun or moon). ' +
  'Do NOT copy its camera angle, its framing or the characters\' poses: compose the new shot. Do not invent new buildings, places or light sources. ' +
  '@@REFS@@ THE SHOT: @@SHOT@@ ' +
  'FILM GRAMMAR: nobody looks into the lens; the camera is an unseen observer. Each character looks at exactly what the shot names (the other character, the water, ' +
  'the fish, the object in his hands), and when two characters face each other their eyelines meet across the frame. Leave look room on the side each one faces. ' +
  'Place subjects on the thirds, use foreground elements for depth, and put the camera at the height the shot names. The action of the line must read at a glance: ' +
  'a raised open hand is clearly a wave, a held-up object is clearly shown. Faces show a quiet, specific feeling that fits the moment, never a blank stare. ' +
  'Nothing passes through anything: feet rest on the ground, hands touch objects without entering them. ' +
  'Light comes only from the sources in image 1, shaped like a feature film: the main character gets a clear warm rim or key light from the strongest source (light only: fire stays in the fire, never on a character), ' +
  'the grade is warm and rich, blacks are deep but never crushed. No text, letters, signs or watermarks. ';
const CAST_REFS = { gage: ['sketches/gage_real_ref.jpg'], token: ['sketches/token_sheet.jpg'] };
function directed(shot, cast, aspectOk) {
  const imgs = [], parts = []; let n = 2;
  cast.forEach(w => {
    const f = CAST_REFS[w]; if (!f) return; const a = n, b = n + f.length - 1; n += f.length; imgs.push(...f);
    parts.push(w === 'gage' ? 'IMAGE ' + a + ' is the approved look for Gage: he must look exactly like that kid (face, spiky hair, goggles, clothes, wooden clogs; but with ordinary rounded human ears, never pointed) but take his pose and expression from THE SHOT.'
                            : 'IMAGE ' + a + ' is the approved look for Token: he must look exactly like that figure (the weathered off-white round smooth dome of a head with two very large glossy deep-blue teardrop eyes and nothing else on it, the cloth wrappings and straps, the shell on his back, the big clawed feet, the same real materials; the netted globe he carries is his lamp and glows warm from within), but take his pose, what he holds and the light from THE SHOT, never that photo\'s forest, mist or light shafts.');
  });
  const notes = (cast.includes('gage') ? GAGE_NOTE.realistic + GAGE_ATTITUDE : '') + (cast.includes('token') ? 'Token: ' + TOKEN_NOTE +
    ' Token looks like his approved photo in every shot, whatever the light. ': '');
  return { refs: imgs, prompt: DIRECTED.replace('@@REFS@@', parts.join(' ')).replace('@@SHOT@@', String(shot).replace(/[\u0000-\u001f<>]/g, ' ').slice(0, 1400)) + STYLE_TEXT.realistic + ' ' + notes };
}

// the maker's sketches, sent as extra reference images to models that take several images
const SKETCHES = {
  token: ['sketches/token_sheet.jpg', 'sketches/token_turnaround.jpg'],   /* (12-18, Cam: 'for the love of god what can we do about token's face in these image gens'. The approved photo that went with every Token picture showed a visor helmet with a second small face under its rim, and the notes described it so; the pictures copied it whatever the words said.
     The sheet has his head from the page itself (three views of the real-time model) and the photo only from the neck down. The 'wanderer' pencil sketch, which reads as a visor too, is no longer sent) */
  gage: ['sketches/gage_stylized_ref.jpg', 'sketches/gage_goggles.jpg', 'sketches/gage_turnaround.jpg', 'sketches/token_sheet.jpg'],   // Token's approved look rides along on Gage's shots too, for when Token is in the frame
  gage_realistic: ['sketches/gage_real_ref.jpg', 'sketches/token_sheet.jpg'],
};
const REF_NOTE = {
  gage_realistic: ' The first image is the frame to turn into a photo. The second image is the approved realistic look for Gage: when Gage appears, make him look exactly like the kid in that photo (same face, hair, goggles, clothes, wooden clogs, same gritty photographic realism), except his ears: give him ordinary rounded human ears, never the pointed ears of that photo. Take everything else (pose, framing, setting, time of day, light) only from the first image; do not copy the second image\'s pose, lanterns, wall or background, and do not copy where he wears his goggles: if the first image shows the goggles over his eyes, they are over his eyes. The LAST image is Token\'s reference sheet. Its LEFT panels show his head exactly as it is, from three sides: one round, smooth dome with two very large glossy deep-blue teardrop eyes set into it, and nothing else on it. Its RIGHT panel shows him from the neck down only (his head is cut off there on purpose): the cloth wrappings and straps, the shell on his back, the long thin limbs, the big clawed feet, his staff, and the netted globe on its stick, which is his lamp and glows. Token is the small creature who lives across the creek. Use the sheet only if Token is actually visible in the first image: then give him that head and that body, in real materials, in the place and pose the first image shows. The left panels are drawn in the game\'s pencil style: take the SHAPE of his head and eyes from them, never the drawn look. If Token is not in the first image, ignore the last image completely and never add him, his staff or his lamp to the picture.',
  token: ' The first image is the frame to turn into a photo. The second image is Token\'s reference sheet. Its LEFT panels show his head exactly as it is, from three sides: one round, smooth dome with two very large glossy deep-blue teardrop eyes set into it, and nothing else on it. Its RIGHT panel shows him from the neck down only (his head is cut off there on purpose): the cloth wrappings and straps, the shell on his back, the long thin limbs, the big clawed feet, his staff, and the netted globe on its stick, which is his lamp and glows. Wherever Token appears, his head is the head of the left panels and his body is the body of the right panel, both in real, worn materials. The left panels are drawn in the game\'s pencil style: take the SHAPE of his head and eyes from them, never the drawn look; his head is smooth living hide, a pale grayed sage-olive, and his eyes are wet, glossy and deep blue-black. The third image is the maker\'s pencil turnaround of him, for his proportions and his back and side views only. Take everything else (his pose, what he is holding, the framing, the setting, the time of day and the light) only from the first image; do not copy the sheet\'s forest, mist, light or color, and give him the staff or the glowing netted lamp only when the first image shows him carrying them.',
  gage: ' The first image is the frame to turn into a photo. The second image is the approved film look for Gage: when Gage appears, take his build and costume from that photo (head shape, hair, goggle frames, clothes, wooden shoes, skin and materials, same live-action finish), but NOT his expression, his eyes or his clean look: his face, his smoked lenses and his bearing come from GAGE\'S ATTITUDE. The remaining images are the maker\'s pencil sketches of Gage, for his design only. Take everything else (pose, framing, setting, time of day, light) only from the first image; do not copy the second image\'s pose, camp, fire, night or background (it happens to be a night photo: by day he is lit by the day in the first image), do not copy its facial expression (his expression comes from GAGE\'S ATTITUDE: calm, heavy-lidded, a faint wry half-smirk), and do not copy the pencil style. The LAST image is Token\'s reference sheet. Its LEFT panels show his head exactly as it is, from three sides: one round, smooth dome with two very large glossy deep-blue teardrop eyes set into it, and nothing else on it. Its RIGHT panel shows him from the neck down only (his head is cut off there on purpose): the cloth wrappings and straps, the shell on his back, the long thin limbs, the big clawed feet, his staff, and the netted globe on its stick, which is his lamp and glows. Token is the small creature who lives across the creek. Use the sheet only if Token is actually visible in the first image: then give him that head and that body, in real materials, in the place and pose the first image shows. The left panels are drawn in the game\'s pencil style: take the SHAPE of his head and eyes from them, never the drawn look. If Token is not in the first image, ignore the last image completely and never add him, his staff or his lamp to the picture.',
};

// model choices; the page sends one of these keys (default first)
const MODELS = {
  kontext: { url: 'https://fal.run/fal-ai/flux-pro/kontext', body: (img, aspect, prompt) => ({ prompt, image_url: img, aspect_ratio: aspect, guidance_scale: 4, output_format: 'jpeg', num_images: 1, safety_tolerance: '2' }) },
  nanopro: { url: 'https://fal.run/fal-ai/nano-banana-pro/edit', refs: true, body: (img, aspect, prompt, refs, refWho) => ({ prompt: refs.length ? prompt + (REF_NOTE[refWho] || REF_NOTE[String(refWho).split('_')[0]] || '') : prompt, image_urls: [img].concat(refs), aspect_ratio: aspect, resolution: '2K', output_format: 'jpeg', num_images: 1 }) },
  seedream: { url: 'https://fal.run/fal-ai/bytedance/seedream/v4/edit', body: (img, aspect, prompt) => ({ prompt, image_urls: [img], image_size: 'auto_2K', num_images: 1 }) },
};

const ASPECTS = ['21:9', '16:9', '4:3', '3:2', '1:1', '2:3', '3:4', '9:16', '9:21'];

const ALLOWED_HOSTS = [/^tokensforest\.com$/, /^www\.tokensforest\.com$/, /\.?tokensforest\.pages\.dev$/, /^localhost$/, /^127\.0\.0\.1$/];

function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

export async function onRequestPost(ctx) {
  try { return await handle(ctx); }
  catch (e) { console.log('photoreal crash', e && e.stack); return json({ error: 'The photo did not develop. Try again in a moment.', detail: String(e && e.message || e).slice(0, 200) }, 422); }
}

async function handle({ request, env }) {
  if (!env.FAL_KEY) return json({ error: 'The camera is not switched on yet.' }, 424);
  if (!env.PHOTO_KV) return json({ error: 'The camera is missing its daily limit setting.' }, 424);

  // only answer the forest's own pages
  let host = '';
  try { host = new URL(request.headers.get('Origin') || request.headers.get('Referer') || '').hostname; } catch (e) {}
  if (!ALLOWED_HOSTS.some(r => r.test(host))) return json({ error: 'Not allowed.' }, 403);

  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'Bad request.' }, 400); }
  const image = body && body.image;
  if (typeof image !== 'string' || !image.startsWith('data:image/jpeg;base64,') || image.length > 4_000_000) {
    return json({ error: 'Bad image.' }, 400);
  }
  const aspect = ASPECTS.includes(body.aspect) ? body.aspect : '16:9';

  // daily caps, whole site and per visitor
  const day = new Date().toISOString().slice(0, 10);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const siteKey = `site:${day}`, ipKey = `ip:${day}:${ip}`;
  const [siteN, ipN] = await Promise.all([env.PHOTO_KV.get(siteKey), env.PHOTO_KV.get(ipKey)]).then(v => v.map(x => parseInt(x || '0', 10)));
  // limits are off unless set in Cloudflare (DAILY_LIMIT / IP_LIMIT)
  const siteMax = env.DAILY_LIMIT ? parseInt(env.DAILY_LIMIT, 10) : Infinity, ipMax = env.IP_LIMIT ? parseInt(env.IP_LIMIT, 10) : Infinity;
  const given = (request.headers.get('X-Forest-Admin') || '').trim();
  const admin = !!given && [env.OWNER_KEY, env.ADMIN_KEY].some(k => typeof k === 'string' && k.trim() && sameText(given, k.trim()));
  if (!admin && siteN >= siteMax) return json({ error: 'The forest camera has taken all its photos for today. Try again tomorrow.' }, 429);
  if (!admin && ipN >= ipMax) return json({ error: 'You have used all your photos for today. Try again tomorrow.' }, 429);
  if (!admin) await Promise.all([
    env.PHOTO_KV.put(siteKey, String(siteN + 1), { expirationTtl: 172800 }),
    env.PHOTO_KV.put(ipKey, String(ipN + 1), { expirationTtl: 172800 }),
  ]);

  const model = MODELS[body.model] ? body.model : 'nanopro';
  const style = body.style === 'realistic' ? 'realistic' : 'stylized';
  const seen = Array.isArray(body.seen) ? body.seen.filter(w => w === 'token' || w === 'gage').slice(0, 2) : null;   // who the page says is really in the frame (null: it did not say)
  const refWho0 = seen ? (seen.includes(body.who) ? body.who : seen[0] || '') : body.who;                          // whose reference photo goes with the frame: only someone who is in it
  const refKey = style === 'realistic' && SKETCHES[refWho0 + '_realistic'] ? refWho0 + '_realistic' : refWho0;
  const m = MODELS[model];
  const cast = Array.isArray(body.cast) ? body.cast.filter(w => w === 'token' || w === 'gage').slice(0, 2) : [];
  const D = typeof body.shot === 'string' && body.shot.trim() && m.refs ? directed(body.shot, cast.length ? cast : [body.who]) : null;   // a directed day-film shot
  const r = await fetch(m.url, {
    method: 'POST',
    headers: { Authorization: `Key ${env.FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(D ? m.body(image, aspect, D.prompt, D.refs.map(f => new URL('/' + f, request.url).href), null)
                           : m.body(image, aspect, promptFor(body.who, body.scene, body.clock, style, seen), m.refs && refWho0 ? (SKETCHES[refKey] || SKETCHES[refWho0] || []).map(f => new URL('/' + f, request.url).href) : [], refKey)),
  });
  if (!r.ok) {
    const detail = (await r.text()).slice(0, 300);
    console.log('fal error', r.status, detail);
    return json({ error: 'The photo did not develop. Try again in a moment.', detail: `fal ${r.status}: ${detail.slice(0, 160)}` }, 424);
  }
  const out = await r.json();
  const url = out && out.images && out.images[0] && out.images[0].url;
  if (!url) return json({ error: 'The photo did not develop. Try again in a moment.' }, 424);
  // keep a copy here so the photo outlives the model's temporary link
  let saved = url, id = '';
  try {
    const got = await fetch(url);
    if (got.ok) {
      const buf = await got.arrayBuffer();
      id = day.replace(/-/g, '') + '-' + crypto.randomUUID().slice(0, 12);
      await env.PHOTO_KV.put('img:' + id, buf, { metadata: { who: body.who || '', style: D ? 'directed' : style, model, at: new Date().toISOString() } });
      saved = '/api/photo/' + id + '.jpg';
    }
  } catch (e) { console.log('photo save failed', e && e.message); }
  return json({ url: saved, id, model, style, left: ipMax === Infinity ? null : Math.max(0, ipMax - ipN - 1) });
}

export function onRequest() {
  return json({ error: 'Use POST.' }, 405);
}

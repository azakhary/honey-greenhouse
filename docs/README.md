# Building Honey in 3D

[Open the interactive guide file](Honey.html) and choose **Download raw file**. Open the saved HTML in your browser to compare model revisions, inspect all 576 motion frames and copy the prompts offline.

**19 prompts for a character, a film and a playable fight.** Attach your own art and start with the step that solves your current problem. Use one prompt at a time. Keep a copy of the last accepted result, and feed the next review the actual render from the same angle.

These copy blocks are newly written from the project. Short italic quotations marked *Original brief* are exact excerpts. Honey’s measurements are worked examples.

## Model

### 1. Give each drawing one job

A dramatic pose is good for the color and character. It can make a terrible ruler.

*Original brief* — “Identical pose, scale and landmarks between views.”

```text
Use my artwork to make a model sheet for the same adult character. Put the front, exact side and back on one page at the same scale. Keep head and soles visible, feet on one line, arms just clear of the torso, even light and a plain gray background. No perspective or cast shadows.

Make a second sheet of the head from the front, three-quarter, side and back. Keep the eyes level. Preserve the silhouette and expression I chose. Call out differences between the views before modeling.
```

Honey’s sheet paired a posed illustration with three standing panels. A separate template combined Honey’s proportions with Dusk’s face and hands. The new drawing made the shorts too wide, so the original measurements took priority.

*Andrew’s iteration guide · Wardrobe reference brief* · [Reference workflow](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/generating-references/SKILL.md)

### 2. Build a table before a mesh

When the jaw is too wide, the artist should know exactly which number to change.

*Original brief* — “Work in reference pixel UNITS.”

```text
Measure the neutral front view. Record the centerline, sole row and head height in image pixels. Let X = pixel x − center and Y = sole row − pixel y. Use the front for widths and heights, the side for depth, the rear for attachments and the posed illustration for style.

Make a named table for each major shape. At each height store half-width, front depth and rear depth. Start with 6–12 points per curve. Interpolate smoothly and join the sections into a surface. Record which view supplied each value. Keep the reference image out of the model materials.
```

Honey’s centerline was x = 939 and the floor was y = 1634. A helmet row was [1337, 131, 148, 113] in drawing units. The numbers belong to her sheet. Use your own anchors.

*Andrew’s body and iteration guides · Honey landmarks* · [Drawing and render guide](https://github.com/andrewtdiz/anime-pilot/blob/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code/references/iterate.md)

### 3. Keep the camera out of the model

A fixed studio makes a geometry change visible. An artist can otherwise improve a screenshot by moving the lens.

*Original brief* — “I handle preview rendering and will send you contact sheets for refinement when you finish your first working version.”

```text
Build one editable Three.js character in modules. Export build() returning a root group and an optional updateView(azimuth, elevation). Keep cameras, lights and controls in a separate viewer. Finish one runnable whole figure before polishing a single part.

Render front, 45°, side and back from a fixed orthographic camera. Freeze pose, time, lighting and random seed. Show a front overlay at the drawing’s scale and one unlit view. Save the first pass. Return the images and the three largest mismatches for the next review.
```

Honey, Dusk and Pop each had a dedicated Claude Code artist. A separate reviewer rendered the work in one viewer, then sent each artist its own images. The 11 saved revisions were static studies. Rigging came later.

*Honey’s first Claude brief · Orbit Trio* · [Modeling workflow](https://github.com/andrewtdiz/anime-pilot/blob/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code/SKILL.md)

### 4. Describe the empty space

The first glove formed an O. Describing the shape of the gap gave the artist a test for the next render.

*Original brief* — “Currently the thumb and curled fingers nearly touch like an O with yellow inside.”

*Follow-up brief* — “Remove the little stem, spacer, stalk, and any visible support completely.”

```text
Look at the front view and the reference together. The thumb and curled fingers currently almost touch. End the thumb in a free hook with daylight between it and the fingers. Keep the inner segments dark and the palm pads teal. Keep the boots, stance and camera fixed.

Show the new front view beside the old one. Add a palm view so I can check the pads. Then turn the model around and inspect each attachment from the angle where a gap would be most obvious.

For the tail, erase every support. Sample the suit at the attachment and inset the sphere into it. Render a rear three-quarter close-up at the same scale as before. Preserve the accepted boots and gloves.
```

The front outline overlapped the drawing by 91.4% before the hand, hair and shadow pass and 92.4% afterward. That view missed the stalk under the bear tail. The fix placed the center of a 35-unit sphere 25.5 units from the suit surface, leaving 9.5 units of overlap.

*Honey’s second and third Claude briefs* · [Drawing and render guide](https://github.com/andrewtdiz/anime-pilot/blob/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code/references/iterate.md)

## Fit

### 5. Measure the smile

The first close-up had a pronounced pink pucker. The approved drawing had almost a straight line.

*Original brief* — “These are RELATIVE measurements, use ratios.”

```text
Align the approved face and the current render by eye line and chin. Measure the mouth width and corner lift as fractions of that distance. Trace the jaw width at several heights. In profile, follow the curve from chin into throat. Use one continuous section table so the jaw cannot form a shelf.

Give the smile a fine line with a lighter break in the center. Keep the upper lip close to skin color. Make the blush and hatching independent of the geometry. Render the same front, 35° and profile views again. Leave the accepted hair alone.
```

The drawing’s eyes and chin were 155 pixels apart. Honey’s smile measured 59 pixels across and rose only five at the corners, roughly 38% and 3% of that distance. The model used a 31-unit mouth with less than three units of lift. The next review still found the mouth a little odd.

*Honey 02 portrait follow-up · Andrew’s face guide* · [Face guide](https://github.com/andrewtdiz/anime-pilot/blob/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code/references/face.md)

### 6. Put the hair on the head

The helmet initially hid the bob and substituted six new locks. The audience could see Honey changing haircuts mid-shot.

```text
Give the head one hairstyle. Trace a continuous crown, then a few broad asymmetric locks. Vary widths, tips and gaps. Anchor the front locks to the scalp. Remove any duplicate hair from the helmet.

As the shell closes, bend those same locks around the opening. Fit the outlines with the same points. Render the helmet off, open and closed from one fixed camera. Scrub backward. The original hair must return to its starting shape with no pop.
```

Six guided locks move around the visor. Their roots stay under the shell and the same geometry carries the ink. The film uses an authored deformation.

*User’s helmet correction · Honey 02 fit review* · [Body and clothing guide](https://github.com/andrewtdiz/anime-pilot/blob/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code/references/body.md)

### 7. Make clothing read the body

A sleeve, cuff and armband should follow one shape change together.

*Original brief* — “Record common measurements as reusable exported tables/functions.”

```text
Expose torsoAt(height), armAt(height) and legAt(height) on one covered base body. Fit each garment to the wearer’s cross-sections, with extra room only where needed. Attach the trim and hardware to the finished garment surface. Carry skin weights across shared seams.

Test a second wearer by increasing four upper-arm radii by 10 mm. Compare the old sleeve held fixed with the rebuilt one. Report the signed clearance, number of intersections and whether the cuff follows. Repeat with the elbow bent and check the triangles between sampled vertices.
```

In a separate Clay study of Andrew’s pilot, the enlarged arm enclosed 761 of 10,961 original sleeve vertices. Rebuilding the garment brought that to zero. The test covered one straight arm. The bent elbow and triangle checks are proposed follow-ups.

*Independent pilot fit study · Orbit Wardrobe measurements* · [Body and clothing guide](https://github.com/andrewtdiz/anime-pilot/blob/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code/references/body.md)

### 8. Give each paint its own shadow color

Yellow armor looked lit from inside. The next brief asked for ochre under the plates and charcoal between joints.

*Original brief* — “Aim rich warm ochre stepped shadows, clear overlaps, contact shading on plates and machinery, a darker shade below visor, curved shadow under bust, belt height and abdomen.”

```text
For every material, define a lit paint, a shadow paint and an ink color. In the studio use sRGB output, neutral lighting and no filmic tone mapping. In the shader work in linear color with the normal and key direction normalized in the same space.

Blend the two paints through a narrow band. Let local occlusion push recesses into shadow sooner. Widen the band with screen derivatives to reduce shimmer. Give enamel a controlled glint and keep the face evenly lit. Draw a tinted back-face outline with the same skinning and deformation as the surface. Rotate the key and inspect the profile.
```

Honey’s base, shadow and ink are #f6b432, #c97c1e and #2e1505. These two lines show the basic color transition. The full shader also uses local contact, a deeper accent, half tones, reflections and outline geometry.

```glsl
float t = smoothstep(.154, .186, dot(N, L));
rgb = mix(shadow, base, t);
```

*Honey cel shader · Andrew’s shading guide* · [Shading guide](https://github.com/andrewtdiz/anime-pilot/blob/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code/references/shading.md)

## Motion

### 9. Freeze the camera and score the whole take

The tracker sometimes mistook Honey’s hip rings for her hands. A single good pause frame would miss the mistake.

```text
Keep the source, unedited solve and fitted rig separate. Fit one camera for each continuous shot and save the time map. Render the dressed model at every source frame. Mark source-only pixels in one color and render-only pixels in another. Report silhouette intersection-over-union and the largest connected residual after a small edge tolerance.

Review the worst stretches in motion, including nearby good frames. Fix the underlying joints while preserving bone lengths and foot contacts. Rerun the same camera and thresholds across the whole clip. Orbit the worst poses to inspect hidden limbs.
```

The first comparison flagged 469 frames. Take 02 had 45 flags. Take 03 had none. A frame failed below 75% overlap or with a connected mismatch of at least 700 pixels after edge tolerance. Those settings depend on the mask resolution and camera. At frame 372 the test missed a boot tilting by about 10°.

*Honey motion reports · Rivetland human-mocap* · [Capture and retargeting](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/human-mocap/SKILL.md)

### 10. Repair the source before smoothing playback

The performer in the second video reached the squat 2½ seconds earlier. A frame-rate conversion would have aligned the wrong gestures.

```text
Match the gestures shot by shot. Let the human guide steer wrists and elbows relative to the chest only where the hands are visible. Reduce its weight through crossings and occlusion. Preserve the trusted body and leg motion. Never smooth across an editorial cut.

Keep quaternion signs continuous. Interpolate local rotations with shortest-path SLERP and root travel linearly. Then pin each planted sole in world space, retain its heading and solve the knee toward the original bend direction. Inspect the dressed character front and side at landing, hold and release.
```

For the 24 Hz source, the cuts fell after frames 315 and 390. Honey held both soles flat from 362 through 390. Take 04 reduced the 95th percentile of fingertip jerk by 55%. Take 05 reduced it by a further 30%. Jerk measures how abruptly acceleration changes. Actual finger positions were partly inferred.

*Take 04 human guide · Take 05 refinement · Wardrobe plant solver* · [Capture and retargeting](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/human-mocap/SKILL.md)

### 11. Interrupt a gesture halfway through a blend

The useful test is switching actions while the character is already changing poses.

```text
Split the performance at natural gesture boundaries. Keep the source frame numbers and a separate untouched full take. Give each action a name, one-shot playback and a loop with a short return pose.

When I trigger another move, start from the pose currently displayed, even halfway through a blend. Use explicit bridges only where the player needs them. Check a pause, a scrub, an outfit switch and a second interruption without resetting the clock. Show the feet during the hardest transition.
```

Orbit Wardrobe offers nine playable gestures and a complete loop of the 473-frame edit. It adds connections where the raw performance cuts. A generated return can still slide. The reviewer’s verdict on the gesture player was “Nice, this is very smooth.”

*Orbit Wardrobe gesture map and player* · [Capture and retargeting](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/human-mocap/SKILL.md)

## Film

### 12. Build the object in an order people recognize

A blanket triangle reveal hid the work. The user asked to see the band of a belt form before the buckle and studs.

*Original brief* — “Preserve actual exact final geometry.”

*Follow-up brief* — “Make it deterministic and reversible for scrubbing.”

```text
Use the completed model to stage a construction breakdown and label the sequence as a reconstruction. Give each real part its own progress value. For a glove, form the wrist socket, forearm plates and knuckles, curl the finger links, then add fasteners and painted seams. Start a plate flat against its host, raise it and bevel the edge.

Keep the control loops sparse and show eyes in the clay head. At full progress every part must land on its original geometry. Make the result deterministic at any time, including when I scrub backward.
```

The first cut was rejected. The revision grouped real parts into stages and held the wireframe long enough to read. Honey now rewinds into a sphere. The build runs at 4× except for two selected 2× detail shots.

*Honey 02 assembly brief · Honey 03 topology · Honey 05 sphere revision* · [Sorin film reference](https://x.com/toyxyz3/status/2136214228696719781)

### 13. Cut on a hand, a foot or an impact

The strongest reason for a camera move is that the next thing you need to see has moved.

```text
Open in the middle of a real game action. Match the camera and pose into a quick reverse to the starting sphere. Keep the orbit moving while the eyes form in the full face. Show the satisfying end of the boot and finger assembly at half the surrounding build speed.

Let the rig grow outward from the pelvis with slight overshoot. Move the key light across the paint as you show the shader split. Pull up to the game view before the hit. Let the final impact reveal the field. Cut one continuous gameplay take across the end and beginning so the loop carries the motion.
```

The 60-second Meadow cut uses one 13-second staged engine take across the loop. The build starts at 5.60 s, the crown erupts at 32.10 s and the field starts returning at 52.65 s. The later bosses belong to a different showcase.

*Honey 14 edit notes and frame split* · [Suntrail film reference](https://x.com/toyxyz3/status/2138059297473044656)

### 14. Stop the splash from flashing like metal

The liquid mesh changed connectivity across frames. A sharp highlight chased a different surface every instant.

```text
Compare the splash at normal speed and half speed with the same camera and timing. Separate three causes of stepping. Check the source bake rate, the number of samples shown by the export and whether triangle connectivity changes between keys.

For a changing surface, shade the large forms by height and radius in the emitter’s local space. Keep the pilot’s ink. Soften the liquid bands and suppress unstable specular hits. If triangle IDs change, use a valid nearby mesh with estimated local motion. Make droplets hit the ground, spread and then disappear.
```

The film moved from 30 to 60 fps. The crown went from 50 to 75 samples, then the exporter estimated motion at thirds of a frame. No fresh fluid simulation was run. The grid uses the earlier cut’s times.

*Honey 10–13 lighting and retiming · NixieFX* · [Playable effects](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/authoring-vfx/SKILL.md)

## Game

### 15. Turn one film effect into four buttons

If the player dashes away, should the effect stay behind? Each answer changes how the skill is built.

```text
Split the combo into four editable effects. The circular Sweep follows the actor. The straight Strike keeps its launch line. The Burst samples the actor at the bottom of the crouch and stays on that ground point. The Claw lands at its marked target.

Give each move an independent cooldown and release time. Keep the effect running if a new action takes over the pose. Drive damage from timed ground regions with one hit per target per contact. Test casting all four while moving, then inspect the empty field after every layer fades.
```

The film combo became four NixieFX projects with 1, 9, 10 and 20 emitters. Burst locks its position after a 0.32-second crouch. Claw’s slam starts on effect frame 89 at 60 Hz. Bell, Bloom, Sunwheel and Storm came later from Rivetland.

*Honey skills and hit checks · Rivetland authoring-vfx* · [Playable effects](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/authoring-vfx/SKILL.md)

### 16. Design enemies at the size you play

The concept artist needs the player’s view of the field as much as the character sheet.

*Original brief* — “Keep forms bold and readable at 80 px”

```text
Use the game screenshot for camera height, ground and scale. Use the character sheet for enamel, dark joints, colored outlines and tiny glints. Design three original enemies in one aligned row with space around each silhouette. At about 80 pixels tall I should recognize the attack from the shape alone. Try a lance, a mortar and two opposing blades.

After the concept is chosen, give each modeler just their assignment, the whole sheet, a working creature example, a shared shader and the same movement inputs. Require articulated parts. Inspect the model in the game view and from the side.
```

Six separate Claude sessions modeled three smaller enemies and three guardians from two approved Nano Banana lineups. The original beetle made seven enemy types. Their movement is procedural. The 80-pixel requirement was an art target for the smaller enemies.

*Greenhouse concept prompts · Rivetland animating-animals* · [Creature animation](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/animating-animals/SKILL.md)

### 17. Make the warning and the damage agree

The warning becomes a promise the player can test by dodging.

```text
Set zero on the attack clock to the frame damage is tested. Use the same frozen floor shape for the warning and hit detection. Wind up before zero. The weapon reaches its target at zero and its weight carries through afterward. Let eyes follow a dodging player while the committed strike keeps its aim.

On interruption, cancel damage immediately and carry the current pose into the reaction. Test a miss, an interrupt, a knockdown halfway through a spin and two attacks back to back. Render the strike with its effects hidden to inspect where the weapon and feet actually land.
```

The film’s moves were reconstructed using 120 tracked reference crops. In the game, a separate combat clock coordinates damage, warning and recovery. Honey’s mid-spin fall now starts from the direction her hips reached.

*Honey attack study · Greenhouse combat timing* · [Combat checks](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/combat-and-progression/SKILL.md)

### 18. Let the last hit ring out

The first mix muted the fatal impact in the very same audio block in which it started.

```text
Trigger contact sounds from the actual foot plant, wing stroke or weapon arrival. Check the recording’s acoustic peak against the animation. Leave space for the lethal hit before fading. On defeat, lower and filter the music while its playback clock continues. Restore the same passage as the character stands up.

Test several simultaneous hits for clipping and test one quiet approach for missing cues. Reload during recovery. The remaining recovery time and saved progress should survive. Keep practice fights separate from the normal save.
```

Honey preserves 64 ms for the fatal hit. Music drops about 15 dB during the three-second recovery. The final garden bank contains 52 cues assembled from 20 new recordings and earlier material.

*Greenhouse sound audit · Rivetland integrating-sound* · [Sound integration](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/integrating-sound/SKILL.md)

### 19. Count the invisible second character

The shadow pass was redrawing the visor, suit and ink. One shadow alone cost about 400,000 triangles.

```text
Replay the same fight before and after each change. Lock camera, drawing resolution, seed, input and timing. Count every render pass, including shadows. Keep a matched image of the hero, field and largest effect.

Try one lighter skinned shadow mesh, batch armor offline by material and cull grass outside the camera. Warm each visible shader and effect with a real draw before play. Check the first cast, overlapping effects and the return to idle. Report measured GPU time, draws and visual differences alongside the device and sample length.
```

In an earlier 195-step four-skill replay at 960 × 540, median combat draws fell from 62 to 26 and measured median GPU time from 2.43 to 1.10 ms. That short M4 Max test covered several changes. Sustained frame rate and temperatures were unmeasured.

*Honey Glaze rendering report · Rivetland profiling-performance* · [Performance checks](https://github.com/azakhary/mmorpg-mega-skillbox/blob/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66/profiling-performance/SKILL.md)

## Sources worth saving

- [Andrew DiZenzo’s modeling skill](https://github.com/andrewtdiz/anime-pilot/tree/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code)
- [Andrew DiZenzo’s film reference](https://x.com/andrew_dizenzo/status/2136654728155296006)
- [Reference comparison script](https://github.com/andrewtdiz/anime-pilot/blob/acd77b1dc71295ae664a1c0c40779b85bf34cda2/.claude/skills/anime-character-in-code/scripts/compare.py)
- [toyxyz’s character guide](https://github.com/toyxyz/Anime-Character-AI-Guide)
- [toyxyz RGB MoCap](https://github.com/toyxyz/toyxyz_RGBMocap)
- [NVIDIA GEM-X](https://github.com/NVlabs/GEM-X)
- [Rivetland’s game skills](https://github.com/azakhary/mmorpg-mega-skillbox/tree/d80f3d5ca5e99ce253b3c9a0be6f58b69643ab66)
- [NixieFX](https://nixiefx.com/)

Honey was built in Three.js with Claude Code Opus 5.6, Codex and repeated human art direction. The 3D model uses its own measurements and custom rig. The film reconstructs its assembly. The game reuses some geometry, movement, effects and terrain from Rivetland. The capture used the toyxyz manifest and GEM-X. The skill pages contain additional options that the project did not have to use.

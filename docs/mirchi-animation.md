# Mirchi opening and scroll experience

The home page opens once per browser-tab session with a large centred Code Mirchi logo. The realistic pepper enters from the right at its existing size and replaces the illustrated pepper inside the logo. The logo frame stays centred and visible through the replacement. After a brief hold, the site appears automatically and the pepper moves into the right-hand hero space. Replay intro is available in the story header. Escape and Skip intro also enter the site. Google OAuth callbacks skip the opening.

The home page then has four scroll-linked chapters: The spark, Learn, Build, Get hired. Normal scrolling controls the image position, angle, background colour, and content cards. Chapter buttons support mouse, touch, and arrow keys. My dashboard skips the story. The same story remains available after signing in.

Implementation: `mirchi-scroll.js`, `mirchi-scroll.css`, and integration in `index.html` / `workspace-features.js`. The image is a photographic cutout with CSS transforms, not a rotatable 3D model. There is no video download, external animation dependency, audio, or continuous animation loop. Animation work pauses off screen. Reduced-motion and short-height layouts show the chapters in ordinary document flow.

## Generated asset

Saved asset: `assets/mirchi-realistic.png` (transparent PNG, 887 × 1774). Created with the built-in image generation tool.

Prompt:

Create a premium photorealistic studio product cutout of ONE long fresh red Indian chili pepper, for a website scroll animation. Entire pepper fully visible including green stem and pointed tip, centered with generous transparent padding. Portrait-oriented natural tapered curved shape: slender dark forest-green gently hooked stem at upper center, broad red shoulder below, glossy deep scarlet body flowing downward in a graceful organic curve, narrow tip curves left near the bottom. Pepper occupies 85 percent of image height and about 42 percent of width. Camera straight-on three-quarter product view, physically realistic volume, sophisticated long softbox reflections along left front, deep burgundy shaded edge on right, very subtle natural skin wrinkles near calyx and fine surface texture. Looks like an expensive macro product photograph, NOT an illustration, no eyes, no face, no cartoon, no lettering, no objects, no plate, no floor, no graphic decorations. True transparent alpha background, no cast shadow baked into background; reflections and self-shadow on the pepper only. High detail clean edges; this asset will rotate on cream, lime and dark brown backgrounds.

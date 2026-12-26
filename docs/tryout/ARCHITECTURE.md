# Tryout scene studio

## Shipped execution path

Tryout accepts a multi-file selection and processes one layout page at a time. Nothing uploads in the browser execution path. The collection carousel shows twenty-four compositions of the current page. Choosing one applies its settings across the selection. Download all looks renders each recipe over every page, then packages the results in a ZIP. Multi-page looks contain their own ZIP inside that collection archive.

```mermaid
flowchart LR
  A[Local photos, PNGs and video] --> B[Decode current page]
  B --> C[Depth Anything V2 Small]
  B --> D[MediaPipe person segmentation]
  C --> E[Scene geometry and focus]
  D --> F[Optional subject cutouts]
  E --> G[Shared recipe planner]
  F --> G
  G --> H[Versioned recipe catalog]
  H --> I[Canvas composition and enhancement]
  I --> J[Carousel]
  I --> K[PNG, video and ZIP downloads]
  L[Authenticated API client] --> M[POST v1/plans]
  M --> G
```

The depth model is real neural inference. Its quantized ONNX artifact is pinned to upstream revision `4472b7362082ad9968fee890ca0f1e5aca36b93d`. The person model is MediaPipe Selfie Segmenter version 1. The preset ranking is deterministic rules based on dimensions, measured light, model-estimated depth variation and model-estimated person coverage; it is not advertised as another learned model. Compositing, floral drawing, paper edges, sharpening and ZIP creation are application code. No generative model fabricates faces, text, music or missing scene details.

## Modules and contracts

| Module | Responsibility |
| --- | --- |
| `shared/tryout/presets.js` | Platform-independent planner, recipe version, engine version and preset definitions |
| `src/lib/tryout/depth.worker.ts` | Quantized depth inference in a module worker with local model/runtime assets |
| `src/lib/tryout/depth.ts` | Cancellation, lifecycle, normalized geometry and measured color/light |
| `src/lib/tryout/subject.ts` | Person segmentation with worker and DOM fallback paths |
| `src/lib/tryout/scene.ts` | Geometry cache, video keyframes, depth-light compositing and detail enhancement |
| `src/lib/tryout/composition.ts`, `editorial.ts` | Media-driven collages, heart mosaics, camera frames, browser windows, photo strips and illustrations |
| `src/lib/tryout/typography.ts` | Editable text wrapping, mixed and curved headings, note cards, font loading and gradient light washes |
| `src/lib/tryout/renderer.ts` | Shared preview/export renderer |
| `src/lib/tryout/export.ts` | Sequential output rendering, recording, collection archives and progress |
| `src/lib/tryout/encode.ts` | Frame-by-frame 24 fps MP4 encoding, native decode/seek and optional first-clip AAC audio |
| `src/components/tryout/VariantCarousel.tsx` | Swipeable comparisons of actual generated previews |
| `backend/routes/tryoutRoutes.js` | Authenticated metadata-to-recipe planning API |

Recipes carry `schema`, `engine`, `presetId`, ordered `assetIds`, settings, ranking score and analysis requirements. Save recipe also records the user's current settings and local filename mapping. It does not embed media bytes. A recipe is reproducible when supplied the same assets, model artifacts, engine version and settings. Browser video encoders can still produce different binary files.

## Actual API surface

`GET /api/tryout/v1/capabilities` lists presets, model requirements and supported operations. `POST /api/tryout/v1/plans` takes validated metadata for up to 256 assets per request and returns the ranked preset catalog. Larger client selections can be batched. The browser planner itself has no fixed selection-count cap.

Configure `TRYOUT_API_CLIENTS` as a JSON array of objects with a tenant `id` and a random bearer `key` of at least 32 characters. Keep these credentials on customer servers. Missing configuration returns 503 and invalid credentials return 401. Requests are limited to 256 KB and 60 plans per tenant per minute per running process. The route is mounted before the site's legacy JSON interceptor and database middleware so it has a standard JSON contract and no database dependency. It does not change existing API response behavior.

See `openapi.json` for the executable contract. Tests cover auth, tenant attribution, input validation, request-size limits, version fields and distinct presets.

For an independent planning service, run `node backend/tryout-api.js`. It listens on `127.0.0.1:3002` by default and imports no database or portfolio session code. Configure `TRYOUT_API_PORT` and `TRYOUT_API_HOST` for the deployment environment. The same router is also mounted in the existing backend.

## Path to a paid rendering service

The current API sells planning capability only if enabled; it does not claim to host inference, accept uploads, render jobs or bill customers. The capability response explicitly reports those operations as unavailable. The browser engine is a working renderer adapter, and the shared recipe is the boundary for additional render engines.

A hosted render adapter should consume an immutable recipe plus tenant-owned asset IDs and return artifact metadata, including model versions and output dimensions. Keep storage locators out of public recipe settings. Use private object storage with short-lived upload/download URLs, validate decoded media, and resolve only owned asset IDs. Do not accept arbitrary fetch URLs into the inference worker.

For production billing, introduce durable tenant records and scoped, rotated API keys, shared quota/rate-limit storage, usage metering, a durable job queue with leases/idempotency, cancellation, worker isolation, private artifacts and retention policies. GPU workers can then implement depth, segmentation and an explicitly licensed restoration/super-resolution provider behind the same recipe contract. Store the complete model/renderer version for each job. These services are deployment work, not hidden placeholder implementations in this branch.

## Quality and performance boundaries

- Depth is relative monocular estimation, not measured distance or recovered 3D geometry. Lighting is an artistic depth-guided composite, not physically accurate neural relighting.
- Person masks add cutouts where a person exists; other scenes still receive general depth lighting and compositions.
- PNG alpha is preserved through scene enhancement. Transparent pixels are composited onto a neutral surface only for model input.
- Video exports analyze up to four scene keyframes per clip and interpolate the depth values while recording. Preview uses a single scene map. Fast camera cuts or movement can still show artifacts. Portrait video masks update separately.
- Where WebCodecs supports H.264 and the requested audio tracks, video is rendered and encoded frame by frame at 24 fps with exact output timestamps. Rendering can take longer than the clip's playback duration. Person masks are refreshed per encoded frame when needed. The optional first clip's audio is decoded, looped/trimmed and encoded as AAC from the uploaded file only. The MediaRecorder compatibility fallback is real-time and its frame rate depends on device performance.
- Repeated slots from a single video can show three different frozen moments from that uploaded clip while its primary slot stays live. The moments are decoded from the actual file, not generated footage.
- Standard and large output sizes are real dimensions. Large uses a 3840-pixel long edge, resampling and controlled sharpening. It is not neural super-resolution and cannot guarantee recovered source detail.
- Color finishing is applied to media layers, leaving the chosen paper and frame colors intact. Video uses a finer cached color lookup for low-cost live grading; photo grading retains interpolated color lookup.
- First use loads about 27 MB of depth weights plus the ONNX WASM runtime, and the smaller segmentation runtime. These assets load only when analysis is requested and are served from the same origin. No external inference endpoint receives media.
- The browser must support module workers and WASM for general-scene inference. Decode and encoder support vary by browser. Unsupported files or inference failures show an error and retain the user's selection. Basic layouts remain available.
- There is no fixed browser file-count cap, but decoded frames, generated canvases and archives consume device memory. Large video batches and high-resolution recording may exceed phone memory or encoder limits. A GPU job service is the appropriate path for reliable high-volume production output.

## Collection catalog

The catalog includes eight additional reference-inspired compositions: Rose Reel, Cut & Frame, Linen Album, Midnight Prints, Vellum, Gallery Wall, Paper Trail, and Pressed Petals. Categories and composition choices come from the same shared preset registry as the API. Subject-mask requirements are declared in that registry so cutout layouts use the same analysis for previews and exports. Carousel previews paint when visible, keeping the larger catalog responsive. No sample captions, artist names, dates or music are inserted into output.


The next ten collections are Heart Archive, City Snaps, Autumn Camera, Silver Frame, Window Diary, Desk Letters, Day in Frames, Café Notes, Aurora Glass and Photo Booth. Camera hardware, leaves, browser-window frames and other decorations are original canvas illustrations. Transparent PNGs can supply a foreground cutout when no person mask is found; scene-only photos use a framed fallback.

Heart Archive uses up to fourteen files per page and Photo Booth uses eight. Other collection layouts use four. Each look repartitions the full ordered selection at export time, so changing a layout's capacity never drops files. Missing slots repeat selected files; repeated video slots can use actual moments decoded from that clip. Collections remain available when page capacity or page navigation changes. Changing the selection clears them.

Dense pages (more than four files) decode still images sequentially and retain proxies at a maximum 1600-pixel long edge, preserving PNG alpha. Original File objects remain unchanged. This bounds decoded image memory; it is not a guarantee that arbitrarily large batches fit every phone. These smaller tiles are intended for dense mosaics, not full-frame neural restoration.

Heading and caption fields are empty by default. Font, size, alignment, color, position and text backdrop are editable. Straight, mixed bold/handwritten, curved Latin text and note-card styles are available; other scripts retain normal text shaping. Curved titles ignore alignment and use a centered arc. Café Notes renders up to four user-written caption lines as individual photo labels. Long text wraps to the available area, then truncates with an ellipsis. Caveat is bundled locally under the SIL Open Font License and loaded before export. Four adjustable gradient washes are artistic composites, separate from model-guided scene lighting. Neither feature generates text or reconstructs missing image detail.


## Optical filter pipeline

The Filters tab contains fourteen photographic/creative presets plus Natural. It is separate from the twenty-four layout recipes: changing a filter keeps the layout and text. Presets are original ordered combinations of tone/color, custom LUT grades, threshold highlight bloom, warm highlight-edge halation, soft diffusion, dark bloom, anamorphic streaks, radial-biased channel separation, three-stop gradient maps, four-color light fields, deterministic film grain, lens vignette, highlight-derived star glints and channel remapping. These are pixel/image operations, not an additional neural model. Existing optional depth lighting still runs before them.

Alight Motion's public guides informed the effect mechanics (thresholding, diffusion, screen/multiply blending and ordered combinations). No proprietary presets, assets, source code, project files or shader binaries were imported. Tryout JSON is its own format and does not import Alight Motion XML/project packages. Research references:

- https://guide.alightmotion.com/effects/light-glow
- https://guide.alightmotion.com/effects/dark-glow
- https://guide.alightmotion.com/effects/gradient-map
- https://guide.alightmotion.com/effects/four-color-gradient
- https://guide.alightmotion.com/effects/highlights-and-shadows
- https://guide.alightmotion.com/effects/copy-background

`shared/tryout/filters.js` owns the effect parameter definitions, defaults, limits, presets and portable validation. `src/lib/tryout/filters.ts` is the preview/export engine. `FilterPanel.tsx` presents source-image previews and controls. The API capability document includes the same effect definitions and preset catalog. Recipes save the full filter config under `settings.filters`.

A filter has schema `tryout.filter.v1`, engine `tryout.optics.v1`, `presetId`, global `strength` (0–100) and an ordered `effects` array. Each effect has a unique local `id`, `type`, `enabled` and validated `params`. Save/Load preset round-trips this data only, without images or file URLs. Imports validate the version and effect types, clamp finite parameter values, validate hex colors/enums and cap stacks at sixteen effects. The editor limits imported JSON to 64 KB. No expressions, asset URLs or executable hooks are accepted.

The renderer applies each source's scene/portrait treatment, then the ordered optical stack, then places it in the layout. Paper, illustrations, frames and user text keep their colors. A strength of zero, no effects or all effects bypassed returns the unmodified media input exactly. Global strength mixes the completed stack against that input. Original PNG alpha and fully transparent RGB remain unchanged, including around glows and channel shifts.

Blur fields use three separable box passes as a bounded Gaussian approximation, with no dependency on `CanvasRenderingContext2D.filter`; this also works on WebKit versions without that property. Bloom and shadow masks are capped at a 320-pixel long edge, streak fields at 256 and star detection at 240, then interpolated into the media layer. Film halation is the positive difference between broad and narrow highlight masks. Streaks first subtract broad luminance so bright skies/walls do not become opaque flare bands. Glints need local highlight contrast and are separated spatially; a picture without qualifying highlights will not gain arbitrary stars. These are artistic optical approximations, not a calibrated physical lens simulation.

Still images cache filtered media by filter/base settings and resolution; video recomputes against each actual decoded frame. Animated grain uses the source timestamp at 24 fps with a deterministic integer seed. Frozen video moments retain stable grain. Source disposal clears filtered canvases as well as scene/mask caches. Preview and frame-by-frame MP4/PNG exports share the exact pipeline. Spatial sampling and output resolution can produce small differences between thumbnails and exports. Complex stacks cost CPU time, particularly on large video exports; mask downsampling bounds spatial-pass memory. Optical filters do not restore missing detail or convert low-resolution footage into native 4K.


## Focused editor interface

The route now opens on a single canvas instead of a scrolling dashboard. Five tools (Media, Layout, Filters, Light, Text) open one contextual view at a time. Filter and layout choices use horizontal preset strips; the Layout tool exposes all twenty-four compositions immediately. Suggest remains available for model-based scene analysis and ranking. Applying a layout still triggers any required lighting/cutout analysis. Imported media, filter configuration and export recipes use the existing session/data types.

Detailed controls live in `EditorControls.tsx` and `FilterPanel.tsx`, opened by Adjust, Crop & order, or the Light/Text tools. They dock alongside the canvas on desktop and below it on phones. Export has one entry point with resolution, page scope, video length/audio, still-frame fallback, collection archive and recipe actions. Filter preset save/load, per-effect controls, reordering, bypass and reset remain in the filter inspector. Tapping the selected tool or pressing Escape returns to the canvas; Done closes settings and restores tool focus.

`editor.css` is lazy-loaded with the route and uses the `tryout-` namespace. No V1/V2 page implementations or feature flags change. ResizeObserver fits the artboard into the remaining canvas area. The visual viewport height also drives panel sizing so mobile keyboard changes do not consume the preview or hide the active text field. Inspector scrolling uses an ordinary div around a disabled fieldset, avoiding WebKit fieldset focus/scroll behavior. Short and landscape screens use denser controls and a side tray. Canvas backing resolution adapts to preview size/device pixel ratio, capped below the export rendering path; export dimensions are unchanged.

The editor remains local and temporary. This UI change adds no uploads, analytics events, sample text, remote inference, publishing or account requirement. The existing on-device models, optical rendering, cancellation, media disposal and export pipeline remain shared with the previous interface.


## Individual photo and frame positioning

The canvas supports mouse/touch dragging, two-pointer pinch zoom, anchored mouse-wheel/trackpad zoom and keyboard arrows/+/−. Crop & order offers Top, Center and Bottom, 100–500% zoom, Fill/Fit, reset, and fine horizontal/vertical positioning. Pan and zoom are bounded to valid image alignment, avoiding blank edges in Fill mode. Wheel and pinch zoom keep the image point under the cursor or gesture midpoint stable where bounds allow.

`crop.ts` owns normalized crop math and a render-generated frame registry. Each actual photo draw records its local image bounds, source/subject dimensions, shape and complete canvas transform. Hit testing walks visible frames in reverse paint order and inverts that transform. This covers grid/focus/prints, circular and heart insets, nested camera displays, film strips, rounded/torn prints and person/PNG cutouts without a second set of guessed layout rectangles. Cutouts preserve their original contain/bottom alignment until edited; their image and mask then use the same crop.

A uniquely placed photo stores framing on its MediaItem (`fit`, `zoom`, `x`, `y`, `manualCrop`). Repeated copies in a collection instead receive independent `frameCrops` overrides under a composition/occurrence key on that media item. The source ID keeps edits attached to the chosen file; duplicates and other files are unaffected. Explicit manual framing wins over automatic scene focus without disabling automatic focus for untouched images. Membership, layout, format and viewport changes cancel in-progress gestures safely. Pointer capture handles dragging beyond the frame; native non-passive wheel handling and canvas-only touch-action avoid competing page gestures.

The same frame/crop calculation is used for preview, PNG, MP4 and frozen clip moments. Save recipe now includes source and repeated-frame crops in the asset mapping. Filtering and source decoding remain independent of crop updates, so dragging reuses existing media and effect caches. Layout thumbnails repaint after crop input settles. No V1/V2 pages or database records are changed.

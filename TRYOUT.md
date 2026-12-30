# Tryout editor

The scene collection pipeline and API boundary are documented in [docs/tryout/ARCHITECTURE.md](docs/tryout/ARCHITECTURE.md). Its API contract is [docs/tryout/openapi.json](docs/tryout/openapi.json).

Tryout is an isolated, lazy-loaded route at `/tryout/`. It does not change V1 or V2 page implementations. The editor uses local object URLs and does not upload selected files. Site activity tracking is excluded from this route so selected filenames and editor content do not enter page telemetry.

## Data flow

- `src/lib/tryout/model.ts` owns formats, settings, pagination, and deterministic layout geometry. Every selected file remains in order, with up to fourteen per Heart Archive page, eight per Photo Booth, four per other collection pages or one in Solo.
- `src/lib/tryout/renderer.ts` loads only the active page, renders images and videos onto a canvas, and applies crop, color, grain, vignette, and user-entered text. Preview and export use the same renderer.
- `src/lib/tryout/color.ts` defines six custom color grades with luminance curves, selective saturation, and separate shadow, midtone, and highlight colors. Each grade is cached in a compact color cube and interpolated for photo and video rendering. The Look panel previews the selected media and offers an original/edited comparison without changing export settings.
- `src/lib/tryout/subject.ts` runs the actual MediaPipe Selfie Segmenter model, version 1. The preferred path uses a classic worker and OffscreenCanvas. Browsers without those APIs use a lazy-loaded DOM-canvas fallback that yields between files. Video masks refresh as frames change. Analysis supports cancellation, retry, and an explicit no-person state.
- `src/lib/tryout/lighting.ts` uses the model's person mask for five distinct compositions: window light, an amber halo, split-color light and a curved trail, a silver spotlight, and a paper cutout with an offset silhouette. These are 2D composites driven by ML segmentation, not estimated 3D surface normals or physically accurate neural relighting. Hair, transparent details, and fast movement can produce mask artifacts.
- `src/lib/tryout/export.ts` renders full-resolution PNGs or encodes 24 fps MP4 video frame by frame, with a MediaRecorder compatibility fallback. Multiple pages download in a ZIP, with pages processed sequentially. Recording supports cancellation and stops if the tab is hidden.
- `src/pages/Tryout.tsx` owns the temporary editing session and accessible controls. Media and export URLs are released when removed or the editor unmounts.

## Browser limits

There is no fixed file-count cap. Available device memory still limits very large selections and ZIP downloads. Files are decoded one page at a time. Unsupported formats produce an error that names the affected file.

Portrait treatments are opt-in and work on people. Files without a detected person keep their original scene. The first portrait treatment loads a same-origin model and WASM runtime, approximately 12 MB before HTTP compression. The runtime is pinned to `@mediapipe/tasks-vision` 0.10.32. Vite serves runtime assets from that dependency during development and emits them separately for production. No inference service or API key is required. Performance varies with device, number of videos, and browser capabilities.

The upstream model, SDK attribution, and Apache 2.0 license are documented in `public/tryout-ml/NOTICE.txt` and `public/tryout-ml/LICENSE.txt`.

Video export uses frame-by-frame 24 fps MP4 encoding where supported. Rendering can take longer than playback duration. A real-time recorder remains as a compatibility path, producing MP4 or WebM according to browser support. WebM may need conversion before publishing to Instagram. A current-page PNG fallback is always available. Clips loop to the selected duration, with optional audio from the first clip. There is no server transcoding, account requirement, persistent project storage, or direct Instagram publishing. Reloading or leaving the editor ends the session.

The 24-look collection now includes heart mosaics, city diary grids, gold and silver camera frames, browser windows, desk notes, café labels, editorial photo inserts, gradient glass and double photo strips. Text controls support editable headings and captions, local Caveat handwriting, serif and sans fonts, mixed or curved headings, note cards, position, size, alignment and color. Only user-entered words are exported. Lighting includes four adjustable gradient washes alongside existing depth-aware scene light. See `docs/tryout/ARCHITECTURE.md` for capacities and quality limits.

Filters are available without generating a layout collection. Fourteen optical presets use editable, ordered effects; global strength, individual bypass, effect controls, reordering and Save/Load preset are available in the Filters tab. The photo/video pipeline applies these to media before frames and text. Filter recipes use `tryout.filter.v1` and are advertised by the planning API capability endpoint. See the optical filter pipeline in the architecture guide for research sources, format and rendering limits.

The editor now uses a full-height canvas with five tools. Media, Layout and Filters open compact strips; detailed controls dock only when needed. Light and Text open focused panels. Format and Export stay in the header. All existing rendering, presets, crop/order, typography, lighting, preset files, pagination and download options are retained. Phone, tablet, landscape and keyboard layouts are handled within the editor rather than through a long page.

Drag inside a photo to reframe it; pinch or scroll to zoom around a chosen point. Crop & order adds Top/Center/Bottom and fine adjustments. Photos keep their own framing; repeated copies in collages can be adjusted independently. PNG/video exports and saved recipes retain those crops. Keyboard arrows and +/− provide an alternative to gestures.

Year Recap is available at `/tryout/recap/` and from the editor toolbar. It offers on-device scene/subject analysis, editable highlights and dates, three animated looks, direct framing, uploaded soundtracks, 1080p/portrait 4K MP4 export, PNG covers, and native file sharing. See [docs/tryout/YEAR-RECAP.md](docs/tryout/YEAR-RECAP.md) for the model/heuristic boundary, API, privacy, and browser limits.

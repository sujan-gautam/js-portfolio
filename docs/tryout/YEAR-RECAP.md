# Year Recap

`/tryout/recap/` is a separate, lazy-loaded Tryout mode. The regular editor has a Recap entry and transfers selected File objects and their existing crops through a temporary in-memory handoff. Each editor owns and releases its own object URLs. No V1/V2 portfolio or feed implementations change.

## Analysis and planning

Selected files are processed sequentially. Each image is decoded once for analysis, reduced to a local 512-pixel thumbnail, and released before the next file. Clips are sampled at three actual timestamps; measured clarity chooses a representative moment and a playback start. Dates come from EXIF, available video metadata, or a recognizable date in a filename. Files without a date stay undated; their filesystem modification time is not presented as a capture date. The inferred year remains editable.

Smart edits use two actual on-device models:

- Quantized ResNet-18 classifies the representative frame into ImageNet labels. A module worker serves the pinned model and ONNX runtime from the same origin. The approximately 12 MB artifact is `Xenova/resnet-18` revision `549a3007ab1a7a2a4d3af94c287ebbb27f8f65c5`, derived from Apache-2.0 `microsoft/resnet-18`. Its SHA-256 and attribution are in `public/tryout-ml/NOTICE.txt`.
- The existing MediaPipe Selfie Segmenter measures visible person coverage and a subject-aware focus point. Files without a detected person use measured image detail for their focus.

ImageNet labels are imperfect model predictions. They are mapped to broad visual categories; they do not identify people, infer relationships, establish a location, or generate factual captions. The planner is inspectable application code, not an additional learned ranking model. Its heuristics combine measured exposure/detail, dimensions, category variety, dates, video presence, and perceptual-hash similarity. It balances dated groups under the target-length budget, then creates an opening contact sheet, single/pair scenes, and a closing archive. Explicit inclusion and exclusion take priority over automatic recommendations. Manually including many moments can extend the target length; the actual duration is always shown.

If model loading or inference fails, the UI retains the selected files and offers Retry AI or Quick edit. Quick edit explicitly skips both models, using measured image properties, dates and similarity instead. It is identified as such in the edit details. Cancellation terminates pending inference; completed analysis releases the model workers to free memory for editing and export. There is no remote inference request or image upload.

`shared/tryout/recap.js` is the platform-independent `tryout.recap.v1` planner. It has no browser, database or file-storage dependency. A recap lists ordered asset IDs and time-addressed scenes. Date order, visual flow and manual order are supported. An asset mapping is supplied separately by the renderer adapter.

## Editing and rendering

The Archive, After Hours and Postcards use distinct framing, typography, margins and transitions. Their contact sheets, dates and colors come from selected media and the chosen year. No stock photographs, invented captions, quotes or background music are inserted. Optional titles and individual moment captions are user-entered.

The preview and export share `recap/render.ts`. It records each rendered image's real frame transform through the existing CropTracker. Paused previews support direct drag, wheel/pinch zoom and keyboard framing. The Frame inspector also offers Top/Center/Bottom, fit/fill, reset and fine position. Manual framing takes priority over analysis. A source pool retains only assets needed by the current and next scenes. Preview photos use local thumbnails; final exports decode the user's originals. Active video previews use muted inline elements and release them as the timeline moves.

The preview clock updates the canvas without rerendering the whole React tree on every animation frame. Hidden tabs pause playback. The layout uses the visual viewport and scoped styles, including small-screen and landscape handling. The original editor's toolbar fits the added Recap entry without horizontal overflow.

## Video, audio, cover and sharing

1080p outputs are 1080 × 1920. Portrait 4K outputs are 2160 × 3840. These are real canvas and encoded video dimensions, not a quality badge. Source detail still limits final detail; no neural super-resolution or restoration is claimed.

Where WebCodecs can encode the requested AVC dimensions, Mediabunny creates an offline 24 fps MP4 with fixed frame timestamps. Scenes load sequentially from original files; clips are sought to the actual timestamp before each encoded frame. A MediaRecorder compatibility path can also record at the selected dimensions, preferring explicit AVC/AAC MP4 before generic MP4 or WebM. Both paths verify the actual encoded track dimensions before offering a download, so a device that cannot preserve 4K receives an actionable error instead of a silently smaller video. The compatibility path is real-time and its frame cadence depends on the device. Rendering time and memory requirements vary by browser and media. Export cancellation leaves the edit intact.

The recap is silent by default, including imported clip audio. Users can add their own soundtrack. The uploaded audio is decoded locally, looped/trimmed to the timeline, faded at the ends and encoded as AAC when supported. Preview playback also uses that uploaded file. No protected music is downloaded or reconstructed. A current-frame PNG cover can be saved at the selected output dimensions.

After export, the actual video File is retained for Download and Share video. File sharing tests `navigator.canShare({files})` and invokes `navigator.share` directly from a user click, preserving transient activation. On unsupported devices, the user can download and share through their installed apps. The application does not upload the recap, fabricate a public link, or claim to publish directly to Instagram/TikTok. Cancelling the native share sheet is handled without an error message.

## API boundary

`GET /api/tryout/v1/capabilities` advertises the recap schema, three styles and both output dimensions. `POST /api/tryout/v1/recaps` accepts metadata and settings and returns a reproducible planning recipe. It shares the existing configured tenant keys, timing-safe key verification, process-local rate limit, 256 KB JSON limit, and 256-descriptor request limit. Missing configuration returns 503. The browser planner itself has no fixed file-count cap.

The API provides planning only. Hosted rendering, uploads, durable jobs, storage links, metering and billing remain unavailable and are reported honestly by the capability contract. A future renderer worker can consume the same recipe and tenant-owned asset mapping without moving UI logic into an API controller. See `openapi.json` and the existing architecture guide for the commercial deployment boundary.

The editor session remains local and temporary. Reloading ends it. Leaving the page with selected files triggers the same browser safeguard used by the original Tryout editor.

Research and dependency references: [ResNet-18 base model](https://huggingface.co/microsoft/resnet-18), [ONNX conversion](https://huggingface.co/Xenova/resnet-18), [Transformers.js image classification](https://huggingface.co/docs/transformers.js/en/api/pipelines#transformers.ImageClassificationPipeline), [exifr](https://github.com/MikeKovarik/exifr), [Web Share files and activation](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share).

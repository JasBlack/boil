# Third-party files

| File | What it does | Source | Licence |
|---|---|---|---|
| `models/eomt_small_parts_q8.onnx` | Splits the picture into people, objects, sky, ground | EoMT small, COCO panoptic (tue-mps). A small clothing part was trained for this tool on about 680 Pexels photos, labelled by the MediaPipe models. The Pexels terms on training were not checked | MIT |
| `models/selfie_multiclass_q8.onnx` | Hair, skin, clothes | MediaPipe selfie multiclass (Google), converted | Apache 2.0 |
| `models/depth_anything_v2_small_q8.onnx` | Near and far, for claymation | Depth Anything V2 Small | Apache 2.0 |
| `models/face_landmarker.task`, `models/pose_landmarker_full.task` | Points of the face and body | MediaPipe (Google) | Apache 2.0 |
| `models/rvm_mobilenetv3_*.onnx` | Clean cut-out of people | [Robust Video Matting](https://github.com/PeterL1n/RobustVideoMatting) by Peter Lin and others, mobilenetv3, ONNX. `noceil` is the same model with the rounding of three pooling steps changed so that it runs on WebGPU | GPL-3.0 |
| `vendor/ort` | Runs the models | onnxruntime-web (Microsoft) | MIT |
| `vendor/mediapipe` | Runs the point finders | MediaPipe Tasks (Google) | Apache 2.0 |
| `models/edgetam_S512_m2_fp16.task` | Follows a clicked thing through the clip | [EdgeTAM](https://github.com/facebookresearch/EdgeTAM) (Meta), builds on SAM 2 (Meta) and RepViT, converted for MediaPipe by [litert-community](https://huggingface.co/litert-community/MediaPipe-MaskTracker-EdgeTAM). Notice in `licences/EdgeTAM-NOTICE.txt` | Apache 2.0 |
| `vendor/mediapipe-track` | Runs the object follower | MediaPipe Tasks Vision 1.5.0 (Google), only the mask tracker files | Apache 2.0 |
| `vendor/mp4-muxer` | Writes MP4 files | mp4-muxer (Vanilagy) | MIT |
| `vendor/mediabunny` | Reads MP4, MOV and WebM files | [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8 (Vanilagy), only its reading part, bundled with esbuild | MPL-2.0 |
| `css/fonts` | Archivo, IBM Plex Mono; for the newspaper Chomsky, Old Standard TT, Playfair Display, League Gothic | Google Fonts, Fontsource | SIL Open Font Licence 1.1, texts in `licences/` |
| `media/news.webp` | Photographs in the newspaper | Stills and artwork by Jas Black | Jas Black |

**Robust Video Matting is the one to settle before publishing.** GPL-3.0 can require that the source of what you distribute together with it
is offered under the same licence. It is used in the Cut out and Match cut tabs only. The drawing styles do not need it.

Details of the three region models are in `models/REGION-MODELS.md`.

Full texts of GPL-3.0 and Apache 2.0 are in `licences/`.

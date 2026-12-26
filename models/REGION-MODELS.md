# Models shipped with the region finder

All three files are weight-only int8 repacks (one scale per channel, `pack8.py`). The graph turns the weights back into float32 when it loads, so the maths is float32 on both wasm and WebGPU.

## 1. eomt_small_parts_q8.onnx (25.2 MB)
- What: EoMT-Small 640 "2x", COCO panoptic: every object and background surface as its own mask. Plain vision transformer, 24 M parameters.
- Source: https://huggingface.co/tue-mps/coco_panoptic_eomt_small_640_2x , code https://github.com/tue-mps/eomt
- Licence: MIT (model card and repository). The backbone started from DINOv2 (Meta, Apache-2.0). Trained by its authors on COCO.
- Changed here: re-exported to ONNX by us with free input size (position table resized in the graph), and a small extra head (0.68 M parameters) that names the parts of a person.
- The extra head is ours. Trained on about 680 Pexels photos taken from https://huggingface.co/datasets/opendiffusionai/pexels-photos-janpf (Pexels licence; the photos are not redistributed; whether the Pexels terms say anything about training was not checked). Its labels were made automatically by MediaPipe selfie multiclass and MediaPipe Pose Landmarker (both Apache-2.0). No human-parsing dataset or model (SCHP, LIP, ATR, CIHP, SegFormer) was used for it.
- Input `image` float32 [1,3,H,W], RGB 0..1, minus mean (0.485,0.456,0.406), divided by std (0.229,0.224,0.225). H and W any multiple of 16, picture stretched to fit. Used at about 960 tokens (656x368 for 16:9) for the frame and 784 tokens for a crop of each near person.
- Outputs: `cls` [200,134] logits (133 COCO panoptic classes + "nothing"), `masks` [200,H/4,W/4] logits, `parts` [16,H/4,W/4] logits.
- `parts` classes: bg, hair, face, arm (all skin but face and legs), top, coat*, dress*, pants, skirt*, shoe, socks*, hat, glasses, scarf*, other, leg. Those marked * are placeholders that were never trained.
- COCO class to kind: tree/grass/flower/potted plant = veg; sky = sky; road = road; river/sea/water = water; pavement/floor/dirt/sand/gravel/snow/playingfield/platform/railroad/rug/stairs = ground; building/house/roof/bridge/tent = building; wall*/ceiling/window*/curtain/door/fence/cabinet/mountain/rock = wall; handbag/backpack/suitcase = bag; tie = scarf; person = split into parts; everything else (cars, buses, phones, laptops, furniture, lights...) = thing. The COCO name is kept in `name`.

## 2. selfie_multiclass_q8.onnx (4.4 MB)
- What: MediaPipe selfie multiclass segmenter 256x256, by Google.
- Source: https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/ , ONNX conversion https://huggingface.co/senty-au/selfie_multiclass_256x256-ONNX
- Licence: Apache-2.0.
- Always run on wasm: onnxruntime-web 1.31.1 returns wrong numbers for this model on WebGPU.
- Input `input_29` float32 [1,256,256,3] RGB 0..1 (no mean/std), crop stretched to the square. Output [1,256,256,6] logits: background, hair, body skin, face skin, clothes, others.

## 3. depth_anything_v2_small_q8.onnx (25.3 MB, optional, only for the clay style)
- What: Depth Anything V2 Small, relative depth (large = near).
- Source: https://huggingface.co/depth-anything/Depth-Anything-V2-Small , ONNX https://huggingface.co/onnx-community/depth-anything-v2-small
- Licence: Apache-2.0 (only the Small size; Base and Large are non-commercial).
- Input `pixel_values` float32 [1,3,H,W], same mean/std as 1, H and W multiples of 14 (short side 378 here). Output [1,H,W].

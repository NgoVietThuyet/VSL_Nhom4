"""Record labelled hand-landmark samples from a webcam (idea from Kazuhito00's keypoint logger,
Apache-2.0; rewritten for this project's sample format).

Usage (from AI/):
  .venv/bin/python -m training.collect --config models/config.json --person p01 --split train \
      --out data/samples.json [--camera 0] [--every 3]

Keys (window must be focused):
  1..9   select class N from config "classes" (shown on screen)
  0      select NEGATIVE: any hand pose that is not a supported sign (signId null)
  SPACE  start / stop recording
  u      undo the last 20 samples of this session
  q/ESC  save and quit (also autosaves every 100 samples)

Frames are NOT mirrored before detection, matching photos the app sends (mirror=false). The window
shows a mirrored copy only for comfort. MediaPipe's "Left"/"Right" label on a non-mirrored image may be
the opposite of the physical hand: set each class's "handedness" in config to the label shown on screen.
Consecutive frames are near-duplicates; use --every and many people/sessions instead of long recordings.
"""
import argparse
import json
import os
import sys
import time
from collections import Counter
from pathlib import Path

CONNECTIONS = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10), (10, 11),
               (11, 12), (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (17, 18), (18, 19), (19, 20), (0, 17)]
MARGIN = 0.02  # same out-of-frame rule as app.main


def load_samples(path, person, split):
    samples = json.loads(path.read_text()) if path.exists() else []
    other = {s["split"] for s in samples if s.get("personId") == person} - {split}
    if other:
        sys.exit(f"Person {person} already has samples in split {sorted(other)}; one person = one split.")
    return samples


def save_samples(path, samples):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(samples))
    os.replace(tmp, path)


def check_hand(detection, target):
    """Return (sample_fields, None) when the frame is usable, else (None, reason)."""
    hands = detection.hand_landmarks
    if not hands:
        return None, "no hand"
    if len(hands) != 1:
        return None, "one hand only"
    points = [[p.x, p.y, p.z] for p in hands[0]]
    if any(not MARGIN <= p[0] <= 1 - MARGIN or not MARGIN <= p[1] <= 1 - MARGIN for p in points):
        return None, "hand out of frame"
    handedness = detection.handedness[0][0].category_name
    if target["handedness"] and handedness != target["handedness"]:
        return None, f"detected {handedness}, class expects {target['handedness']}"
    return {"handedness": handedness, "landmarks": points}, None


def draw(cv2, frame, detection):
    height, width = frame.shape[:2]
    for hand in detection.hand_landmarks:
        xy = [(int(p.x * width), int(p.y * height)) for p in hand]
        for a, b in CONNECTIONS:
            cv2.line(frame, xy[a], xy[b], (255, 255, 255), 2)
        for i, point in enumerate(xy):
            cv2.circle(frame, point, 6 if i in (4, 8, 12, 16, 20) else 4, (0, 105, 92), -1)


def overlay(cv2, frame, lines, color=(255, 255, 255)):
    # OpenCV fonts are ASCII-only, so on-screen text has no Vietnamese diacritics.
    for i, text in enumerate(lines):
        y = 28 + i * 26
        cv2.putText(frame, text, (12, y), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (0, 0, 0), 4, cv2.LINE_AA)
        cv2.putText(frame, text, (12, y), cv2.FONT_HERSHEY_SIMPLEX, 0.65, color, 1, cv2.LINE_AA)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--person", required=True, help="anonymous id, e.g. p01")
    parser.add_argument("--split", required=True, choices=("train", "validation", "test"))
    parser.add_argument("--out", type=Path, default=Path("data/samples.json"))
    parser.add_argument("--task", type=Path, default=Path(os.getenv("HAND_LANDMARKER_PATH",
                                                                    "models/hand_landmarker.task")))
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--every", type=int, default=3, help="keep one frame out of N while recording")
    args = parser.parse_args()

    import cv2
    import mediapipe as mp
    from mediapipe.tasks import python
    from mediapipe.tasks.python import vision

    classes = json.loads(args.config.read_text())["classes"][:9]
    targets = [{"signId": c["signId"], "handedness": c["handedness"],
                "name": f"{i + 1}: id {c['signId']} {c['handedness']}"} for i, c in enumerate(classes)]
    negative = {"signId": None, "handedness": None, "name": "0: NEGATIVE (not a sign)"}
    samples = load_samples(args.out, args.person, args.split)
    session = []
    counts = Counter(s.get("signId") for s in samples if s.get("personId") == args.person)

    options = vision.HandLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(args.task)),
        running_mode=vision.RunningMode.VIDEO, num_hands=2,
        min_hand_detection_confidence=0.6, min_hand_presence_confidence=0.6)
    capture = cv2.VideoCapture(args.camera)
    if not capture.isOpened():
        sys.exit(f"Cannot open camera {args.camera}")
    target, recording, frame_no, last_ts, reason = targets[0] if targets else negative, False, 0, -1, ""
    unsaved = 0
    try:
        with vision.HandLandmarker.create_from_options(options) as detector:
            while True:
                ok, frame = capture.read()
                if not ok:
                    break
                timestamp = max(int(time.monotonic() * 1000), last_ts + 1)  # must strictly increase
                last_ts = timestamp
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                detection = detector.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), timestamp)
                fields, reason = check_hand(detection, target)
                frame_no += 1
                if recording and fields and frame_no % args.every == 0:
                    sample = {"signId": target["signId"], "personId": args.person, "split": args.split,
                              "source": "webcam", **fields}
                    samples.append(sample)
                    session.append(sample)
                    counts[target["signId"]] += 1
                    unsaved += 1
                    if unsaved >= 100:
                        save_samples(args.out, samples)
                        unsaved = 0

                draw(cv2, frame, detection)
                view = cv2.flip(frame, 1)
                status = "REC" if recording else "paused (SPACE to record)"
                overlay(cv2, view, [f"{args.person}/{args.split}  class {target['name']}  [{status}]",
                                    f"this class: {counts[target['signId']]}  session: {len(session)}",
                                    reason or "ok"],
                        (80, 80, 255) if recording else (255, 255, 255))
                overlay(cv2, view[-26 * (len(targets) + 2):], [t["name"] for t in targets] + [negative["name"]])
                cv2.imshow("VSL collect", view)

                key = cv2.waitKey(1) & 0xFF
                if key in (27, ord("q")):
                    break
                if key == ord(" "):
                    recording = not recording
                elif key == ord("0"):
                    target, recording = negative, False
                elif ord("1") <= key <= ord("9") and key - ord("1") < len(targets):
                    target, recording = targets[key - ord("1")], False
                elif key == ord("u") and session:
                    undo = min(20, len(session))  # session samples are always the tail of samples
                    for sample in session[-undo:]:
                        counts[sample["signId"]] -= 1
                    del session[-undo:]
                    del samples[-undo:]
                    unsaved += 1
    finally:
        capture.release()
        cv2.destroyAllWindows()
        save_samples(args.out, samples)
        print(f"Saved {len(session)} new sample(s) to {args.out}; per signId for {args.person}: "
              f"{dict(counts)}", file=sys.stderr)


if __name__ == "__main__":
    main()

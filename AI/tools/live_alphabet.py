"""Realtime webcam demo for the kimcuongdev VSL alphabet checkpoint (ResNet18 on hand-skeleton images).

Setup (once):
    git clone --depth 1 https://github.com/kimcuongdev/vsl-alphabet-regcognition.git AI/vendor/kimcuong
    AI/.venv/bin/pip install torch==2.2.2 torchvision==0.17.2 "numpy<2"
Run:
    AI/.venv/bin/python AI/tools/live_alphabet.py          # ESC or q to quit
"""
import argparse
import collections
import time
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
import torch
from torch import nn
from torchvision import models, transforms

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CKPT = ROOT / "vendor" / "kimcuong" / "saved_models" / "resnet18_full_finetune.pth"

# Order = sorted() of the author's class folders (notebooks/eda_1.ipynb); ImageFolder uses the same order.
CLASS_NAMES = ["A", "B", "C", "D", "E", "G", "H", "I", "K", "L", "M", "N", "O", "P", "Q",
               "R", "Râu", "S", "T", "U", "V", "X", "Y", "mũ", "Đ"]
# How each label is shown on screen ("Râu" = horn mark for Ơ/Ư, "mũ" = circumflex for Â/Ê/Ô).
DISPLAY = {"Râu": "dau rau (O'/U')", "mu": "dau mu (^)", "mũ": "dau mu (^)", "Đ": "DD"}

# Must match HandSkeletonExtractor defaults used to build the training images.
SIZE, MARGIN, LINE, RADIUS = 224, 20, 2, 5

TFMS = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])


def load_model(path, device):
    model = models.resnet18(weights=None)
    model.fc = nn.Linear(model.fc.in_features, len(CLASS_NAMES))
    model.load_state_dict(torch.load(path, map_location=device))
    return model.to(device).eval()


def skeleton_image(landmarks, width, height):
    """Replicates HandSkeletonExtractor._get_keypoints_img (grayscale 224x224, black background)."""
    xs = [lm.x * width for lm in landmarks]
    ys = [lm.y * height for lm in landmarks]
    x_min = max(0, int(min(xs)) - MARGIN)
    y_min = max(0, int(min(ys)) - MARGIN)
    x_max = min(width, int(max(xs)) + MARGIN)
    y_max = min(height, int(max(ys)) + MARGIN)
    if x_max <= x_min or y_max <= y_min:
        return None, None
    crop_w, crop_h = x_max - x_min, y_max - y_min
    pts = [(int((x - x_min) / crop_w * SIZE), int((y - y_min) / crop_h * SIZE)) for x, y in zip(xs, ys)]
    canvas = np.zeros((SIZE, SIZE, 3), dtype=np.uint8)
    for a, b in mp.solutions.hands.HAND_CONNECTIONS:
        cv2.line(canvas, pts[a], pts[b], (255, 255, 255), LINE)
    for p in pts:
        cv2.circle(canvas, p, RADIUS, (0, 0, 255), -1)
    gray = cv2.cvtColor(canvas, cv2.COLOR_BGR2GRAY)
    return gray, (x_min, y_min, x_max, y_max)


@torch.no_grad()
def predict(model, gray, device):
    rgb = cv2.cvtColor(gray, cv2.COLOR_GRAY2RGB)  # same as predictor.predict_from_opencv_frame
    from PIL import Image
    probs = torch.softmax(model(TFMS(Image.fromarray(rgb)).unsqueeze(0).to(device)), dim=1)[0]
    conf, idx = probs.max(dim=0)
    return CLASS_NAMES[idx.item()], conf.item()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", default=str(DEFAULT_CKPT))
    ap.add_argument("--camera", type=int, default=0)
    ap.add_argument("--min-conf", type=float, default=0.6, help="hide predictions below this confidence")
    ap.add_argument("--smooth", type=int, default=5, help="majority vote over the last N frames")
    args = ap.parse_args()

    device = "cpu"
    model = load_model(args.ckpt, device)
    hands = mp.solutions.hands.Hands(static_image_mode=False, max_num_hands=1,
                                     min_detection_confidence=0.5, min_tracking_confidence=0.5)
    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        raise SystemExit("Khong mo duoc camera (kiem tra quyen Camera cho Terminal trong System Settings).")

    history = collections.deque(maxlen=args.smooth)
    last = time.time()
    fps = 0.0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        h, w = frame.shape[:2]
        # Training images were made from the un-mirrored camera frame, so predict on that.
        result = hands.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        label, conf, box, gray = None, 0.0, None, None
        if result.multi_hand_landmarks:
            lms = result.multi_hand_landmarks[0].landmark
            gray, box = skeleton_image(lms, w, h)
            if gray is not None:
                label, conf = predict(model, gray, device)
            mp.solutions.drawing_utils.draw_landmarks(frame, result.multi_hand_landmarks[0],
                                                      mp.solutions.hands.HAND_CONNECTIONS)
        history.append(label if conf >= args.min_conf else None)
        votes = collections.Counter(x for x in history if x)
        shown = votes.most_common(1)[0][0] if votes and votes.most_common(1)[0][1] > len(history) // 2 else None

        if box:
            x0, y0, x1, y1 = box
            cv2.rectangle(frame, (x0, y0), (x1, y1), (0, 200, 0), 2)
        view = cv2.flip(frame, 1)  # mirror only for display
        now = time.time()
        fps = 0.9 * fps + 0.1 / max(now - last, 1e-6)
        last = now
        text = DISPLAY.get(shown, shown) if shown else "-"
        cv2.rectangle(view, (0, 0), (w, 70), (0, 0, 0), -1)
        cv2.putText(view, text, (16, 52), cv2.FONT_HERSHEY_SIMPLEX, 1.6, (0, 255, 0), 3)
        if label:
            cv2.putText(view, f"raw: {DISPLAY.get(label, label)} {conf:.2f}", (w - 330, 30),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (200, 200, 200), 1)
        cv2.putText(view, f"{fps:.1f} fps", (w - 120, 58), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (200, 200, 200), 1)
        if gray is not None:
            view[h - SIZE // 2:h, 0:SIZE // 2] = cv2.cvtColor(cv2.resize(gray, (SIZE // 2, SIZE // 2)),
                                                              cv2.COLOR_GRAY2BGR)
        cv2.imshow("VSL alphabet (ESC/q de thoat)", view)
        if cv2.waitKey(1) & 0xFF in (27, ord("q")):
            break
    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()

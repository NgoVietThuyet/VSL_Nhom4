"""Extract labeled training/evaluation samples without starting the HTTP service.
Input JSON: [{image: "relative/path.jpg", signId: 1, personId: "p01", split: "train"}]
Usage: python -m training.extract_landmarks dataset/index.json models/hand_landmarker.task samples.json
Reject failed samples; inspect rejected images and labels manually.
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision


def extract(index_path, task_path):
    output = []
    options = vision.HandLandmarkerOptions(base_options=python.BaseOptions(model_asset_path=str(task_path)), num_hands=2)
    with vision.HandLandmarker.create_from_options(options) as detector:
        for row in json.loads(index_path.read_text()):
            if row["split"] not in ("train","validation","test") or not row["personId"]:
                raise ValueError("Every sample requires personId and split")
            with Image.open(index_path.parent / row["image"]) as source:
                image = ImageOps.exif_transpose(source).convert("RGB")
                image.thumbnail((1280,1280))
            result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.asarray(image)))
            if len(result.hand_landmarks) != 1:
                print(f"Rejected {row['image']}: expected one hand", file=sys.stderr)
                continue
            output.append({**row, "handedness":result.handedness[0][0].category_name,
                "landmarks":[[p.x,p.y,p.z] for p in result.hand_landmarks[0]]})
    return output


if __name__ == "__main__":
    index, task, output = map(Path,sys.argv[1:])
    output.write_text(json.dumps(extract(index,task)))

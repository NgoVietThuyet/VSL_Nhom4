import io
import json
import os
import secrets
import threading
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile, Depends
from .recognition import classify, validate_model

MAX_BYTES = 5 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 16_000_000
lock = threading.Lock()


@asynccontextmanager
async def lifespan(app):
    app.state.key = os.environ.get("AI_SERVICE_KEY", "")
    if len(app.state.key) < 32:
        raise RuntimeError("Set AI_SERVICE_KEY to a random secret of at least 32 characters")
    model_path = Path(os.getenv("VSL_MODEL_PATH", "models/vsl.json"))
    app.state.model = validate_model(json.loads(model_path.read_text())) if model_path.exists() else None
    app.state.detector = None
    task = Path(os.getenv("HAND_LANDMARKER_PATH", "models/hand_landmarker.task"))
    if task.exists():
        import mediapipe as mp
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        options = vision.HandLandmarkerOptions(base_options=python.BaseOptions(model_asset_path=str(task)),
            num_hands=2, min_hand_detection_confidence=0.6, min_hand_presence_confidence=0.6)
        app.state.detector = vision.HandLandmarker.create_from_options(options)
    yield
    if app.state.detector:
        app.state.detector.close()


app = FastAPI(title="VietSign recognition", lifespan=lifespan)


def authorize(x_ai_key: str = Header(default="")):
    if not secrets.compare_digest(x_ai_key, app.state.key):
        raise HTTPException(401, "Invalid service key")


@app.get("/health")
def health():
    return {"landmarkerReady": app.state.detector is not None, "classifierReady": app.state.model is not None}


@app.get("/capabilities", dependencies=[Depends(authorize)])
def capabilities():
    model = app.state.model
    return {"landmarkerReady": app.state.detector is not None,
        "modelVersion": model["version"] if model else None,
        "supportedSignIds": sorted({c["signId"] for c in model["classes"]}) if model else [],
        "maxImageBytes": MAX_BYTES, "mode": "static"}


@app.post("/predict", dependencies=[Depends(authorize)])
def predict(image: UploadFile = File(...), targetSignId: int | None = Form(None)):
    raw = image.file.read(MAX_BYTES + 1)
    if not raw or len(raw) > MAX_BYTES:
        raise HTTPException(413, "Image must be between 1 byte and 5 MB")
    try:
        with Image.open(io.BytesIO(raw)) as source:
            if source.format not in ("JPEG", "PNG", "WEBP") or source.width * source.height > 16_000_000:
                raise ValueError("Unsupported image")
            photo = ImageOps.exif_transpose(source).convert("RGB")
            photo.thumbnail((1280,1280))
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(400, "Invalid image")
    detector = app.state.detector
    model = app.state.model
    base = {"landmarks": [], "feedback": [], "passed": None, "qualityScore": None,
            "confidence": None, "predictedSignId": None, "predictedLabel": None,
            "modelVersion": model["version"] if model else None,
            "rubricVersion": model["rubricVersion"] if model else None}
    if detector is None:
        return {**base, "status":"landmarker_unavailable"}
    import mediapipe as mp
    with lock:
        detection = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.asarray(photo)))
    hands = detection.hand_landmarks
    if not hands:
        return {**base, "status":"no_hand"}
    if len(hands) != 1:
        return {**base, "status":"poor_quality", "feedback":[{"code":"ONE_HAND_REQUIRED",
            "message":"Bản hiện tại hỗ trợ một bàn tay trong khung hình.", "landmarkIds":[]}]}
    points = [[p.x,p.y,p.z] for p in hands[0]]
    base["landmarks"] = points
    if any(p[0]<0.02 or p[0]>0.98 or p[1]<0.02 or p[1]>0.98 for p in points):
        return {**base, "status":"poor_quality", "feedback":[{"code":"HAND_OUT_OF_FRAME",
            "message":"Đưa toàn bộ bàn tay vào giữa khung hình.", "landmarkIds":[]}]}
    try:
        result = classify(points, detection.handedness[0][0].category_name, model, targetSignId)
    except ValueError:
        return {**base, "status":"poor_quality"}
    return {**base, **result}

"""Export the kimcuongdev VSL alphabet ResNet18 to ONNX for in-browser inference (onnxruntime-web).

    AI/.venv/bin/pip install onnx==1.16.2 onnxruntime==1.19.2
    AI/.venv/bin/python AI/tools/export_alphabet_onnx.py

Writes FE/public/models/vsl_alphabet.onnx (fp32: dynamic int8 quantization changed
the top-1 class on ~40% of inputs) and vsl_alphabet.json (labels + preprocessing),
and checks that the ONNX output matches PyTorch on random skeleton-like inputs.
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import live_alphabet as la  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "FE" / "public" / "models"


def main():
    import onnxruntime as ort

    OUT.mkdir(parents=True, exist_ok=True)
    model = la.load_model(la.DEFAULT_CKPT, "cpu")
    onnx_path = OUT / "vsl_alphabet.onnx"
    torch.onnx.export(model, torch.zeros(1, 3, 224, 224), str(onnx_path), input_names=["input"],
                      output_names=["logits"], opset_version=17, dynamic_axes=None)

    # Parity check on real-looking inputs: random hand skeletons drawn exactly like the extractor.
    rng = np.random.default_rng(0)
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    agree, max_diff = 0, 0.0
    n = 40
    import types
    for _ in range(n):
        base = rng.uniform(0.3, 0.7, size=(21, 2))
        lms = [types.SimpleNamespace(x=x, y=y) for x, y in base]
        gray, _ = la.skeleton_image(lms, 640, 480)
        from PIL import Image
        import cv2
        x = la.TFMS(Image.fromarray(cv2.cvtColor(gray, cv2.COLOR_GRAY2RGB))).unsqueeze(0)
        with torch.no_grad():
            p_t = torch.softmax(model(x), 1)[0].numpy()
        logits = sess.run(None, {"input": x.numpy()})[0][0]
        p_o = np.exp(logits - logits.max())
        p_o /= p_o.sum()
        agree += int(p_t.argmax() == p_o.argmax())
        max_diff = max(max_diff, float(np.abs(p_t - p_o).max()))
    print(f"onnx vs torch: top-1 agreement {agree}/{n}, max prob diff {max_diff:.3f}")

    meta = {
        "source": "https://github.com/kimcuongdev/vsl-alphabet-regcognition (resnet18_full_finetune.pth, no license: demo only)",
        "labels": la.CLASS_NAMES,
        "input": {"size": la.SIZE, "margin": la.MARGIN, "lineWidth": la.LINE, "radius": la.RADIUS,
                  "lineGray": 255, "pointGray": 76, "mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225]},
    }
    (OUT / "vsl_alphabet.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print("wrote", onnx_path, f"{onnx_path.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()

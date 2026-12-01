"""Train a small MLP on hand landmarks and export it as plain JSON for the AI service.
Usage: python -m training.train_mlp data/samples.json models/config.json models/vsl.json
samples: output of training.collect or training.extract_landmarks
  [{signId|null, handedness, personId, split, landmarks: [[x,y,z] x21]}]
  signId null = negative sample (hand pose that is NOT a supported sign) -> trains the "unknown" output.
config: {version, rubricVersion, minMargin, minConfidence, hidden?: [64, 32],
         classes: [{signId, handedness, nameVi, rules: []}]}
Only TRAIN subjects are used for fitting. Tune minConfidence/minMargin with training.evaluate on
validation subjects, then report test once. Requires requirements-train.txt (scikit-learn).
"""
import json
import sys
from collections import Counter
from pathlib import Path

from app.recognition import features, validate_model

BACKGROUND = -1


def check_subject_splits(samples):
    people = {}
    for sample in samples:
        if sample.get("split") not in ("train", "validation", "test") or not sample.get("personId"):
            raise ValueError("Each sample needs personId and train/validation/test split")
        people.setdefault(sample["personId"], set()).add(sample["split"])
    leaked = sorted(person for person, splits in people.items() if len(splits) != 1)
    if leaked:
        raise ValueError(f"Subject leakage between data splits: {leaked}")


def label_rows(samples, classes):
    """Map each train sample to a class index (or BACKGROUND). Returns rows and skip counts."""
    index = {(c["signId"], c["handedness"]): i for i, c in enumerate(classes)}
    rows, skipped = [], Counter()
    for sample in samples:
        if sample["split"] != "train":
            continue
        if sample.get("signId") is None:
            label = BACKGROUND
        else:
            label = index.get((sample["signId"], sample["handedness"]))
            if label is None:
                skipped[f"signId={sample['signId']} handedness={sample['handedness']} not in config"] += 1
                continue
        try:
            rows.append((features(sample["landmarks"]), label))
        except ValueError as error:
            skipped[str(error)] += 1
    return rows, skipped


def train(samples, config, seed=0):
    import numpy as np
    from sklearn.neural_network import MLPClassifier

    check_subject_splits(samples)
    classes = config["classes"]
    rows, skipped = label_rows(samples, classes)
    for reason, count in skipped.items():
        print(f"Skipped {count} sample(s): {reason}", file=sys.stderr)
    counts = Counter(label for _, label in rows)
    missing = [f"{c['signId']}/{c['handedness']}" for i, c in enumerate(classes) if not counts[i]]
    if missing:
        raise ValueError(f"No train samples for classes: {missing}")
    if len(counts) < 2:
        raise ValueError("Need at least two labels (two classes, or one class plus negative samples)")

    x = np.array([vector for vector, _ in rows], dtype=float)
    y = np.array([label for _, label in rows])
    mean = x.mean(axis=0)
    scale = x.std(axis=0)
    scale[scale < 1e-6] = 1.0
    net = MLPClassifier(hidden_layer_sizes=tuple(config.get("hidden", [64, 32])), activation="relu",
                        alpha=1e-3, max_iter=2000, random_state=seed)
    net.fit((x - mean) / scale, y)
    print(f"Train samples: {len(rows)}, per label: {dict(sorted(counts.items()))}, "
          f"train accuracy: {net.score((x - mean) / scale, y):.3f} (not a generalisation metric)",
          file=sys.stderr)

    model = {key: config[key] for key in ("version", "rubricVersion", "minMargin")}
    model["classes"] = [{k: v for k, v in c.items() if k not in ("prototypes", "maxDistance")}
                        for c in classes]
    model["classifier"] = {
        "type": "mlp",
        "minConfidence": config.get("minConfidence", 0.6),
        "mean": mean.tolist(),
        "scale": scale.tolist(),
        # scikit-learn stores coefs_ as [in][out]; the service expects [out][in].
        "layers": [{"weights": w.T.tolist(), "bias": b.tolist()}
                   for w, b in zip(net.coefs_, net.intercepts_)],
        "labels": [None if int(label) == BACKGROUND else int(label) for label in net.classes_],
    }
    return validate_model(model)


if __name__ == "__main__":
    samples_path, config_path, output = map(Path, sys.argv[1:])
    model = train(json.loads(samples_path.read_text()), json.loads(config_path.read_text()))
    output.write_text(json.dumps(model))
    print(f"Wrote {output}", file=sys.stderr)

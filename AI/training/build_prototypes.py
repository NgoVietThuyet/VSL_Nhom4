"""Build a baseline from labeled landmarks; thresholds/rules must be validated separately.
Usage: python -m training.build_prototypes samples.json config.json models/vsl.json
samples: [{signId, handedness, landmarks: [[x,y,z], ...]}]
config: {version, rubricVersion, minMargin, classes:[{signId, handedness, maxDistance, rules:[]}]}
Use only TRAIN subjects here. Evaluate thresholds on separate validation subjects.
"""
import json
import sys
from pathlib import Path
from app.recognition import features, validate_model


def build(samples, config):
    people = {}
    for sample in samples:
        if sample.get("split") not in ("train", "validation", "test") or not sample.get("personId"):
            raise ValueError("Each sample needs personId and train/validation/test split")
        people.setdefault(sample["personId"], set()).add(sample["split"])
    if any(len(splits) != 1 for splits in people.values()):
        raise ValueError("Subject leakage between data splits")
    samples = [sample for sample in samples if sample["split"] == "train"]
    for cls in config["classes"]:
        cls["prototypes"] = [features(s["landmarks"]) for s in samples
            if s["signId"] == cls["signId"] and s["handedness"] == cls["handedness"]]
    return validate_model(config)


if __name__ == "__main__":
    samples, config, output = map(Path, sys.argv[1:])
    output.write_text(json.dumps(build(json.loads(samples.read_text()), json.loads(config.read_text()))))

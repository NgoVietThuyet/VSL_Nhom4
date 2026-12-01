"""Evaluate held-out subjects; unknown examples use signId=null. Outputs actual metrics only.
Usage: python -m training.evaluate samples.json models/vsl.json test
"""
import json
import sys
from pathlib import Path
from app.recognition import classify, validate_model


def evaluate(samples, model, split):
    people = {}
    for sample in samples:
        people.setdefault(sample["personId"], set()).add(sample["split"])
    if split not in ("validation","test") or any(len(v)>1 for v in people.values()):
        raise ValueError("Use disjoint held-out subjects")
    matrix = {}
    selected = [s for s in samples if s["split"] == split]
    if not selected: raise ValueError("No held-out samples")
    for s in selected:
        result = classify(s["landmarks"],s["handedness"],model)
        key = str(s["signId"])
        prediction = str(result["predictedSignId"])
        matrix.setdefault(key,{})[prediction] = matrix.get(key,{}).get(prediction,0)+1
    metrics = {}
    for label in {str(c["signId"]) for c in model["classes"]}:
        tp = matrix.get(label,{}).get(label,0)
        actual = sum(matrix.get(label,{}).values())
        predicted = sum(row.get(label,0) for row in matrix.values())
        precision = tp/predicted if predicted else 0
        recall = tp/actual if actual else 0
        metrics[label] = {"precision":precision,"recall":recall,
            "f1":2*precision*recall/(precision+recall) if precision+recall else 0,"support":actual}
    negatives = matrix.get("None",{})
    negative_count = sum(negatives.values())
    return {"split":split,"samples":len(selected),"confusionMatrix":matrix,"perClass":metrics,
        "macroF1":sum(v["f1"] for v in metrics.values())/len(metrics) if metrics else None,
        "unknownFalseAcceptance":(negative_count-negatives.get("None",0))/negative_count if negative_count else None}


if __name__ == "__main__":
    print(json.dumps(evaluate(json.loads(Path(sys.argv[1]).read_text()),
        validate_model(json.loads(Path(sys.argv[2]).read_text())),sys.argv[3]),indent=2))

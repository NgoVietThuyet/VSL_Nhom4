"""Deterministic landmark features and versioned, explicitly supplied VSL prototypes."""
import math


def features(points):
    if len(points) != 21:
        raise ValueError("Expected 21 landmarks")
    wrist = points[0]
    scale = math.dist(wrist, points[9])
    if scale < 1e-6:
        raise ValueError("Degenerate hand")
    # Preserve camera-space orientation; do not silently mirror left/right hands.
    return [(p[j] - wrist[j]) / scale for p in points for j in range(3)]


def angle(points, ids):
    a, b, c = [points[i] for i in ids]
    u = [x-y for x, y in zip(a, b)]
    v = [x-y for x, y in zip(c, b)]
    denom = math.sqrt(sum(x*x for x in u) * sum(x*x for x in v))
    if denom < 1e-9:
        raise ValueError("Degenerate joint")
    return math.degrees(math.acos(max(-1, min(1, sum(x*y for x,y in zip(u,v))/denom))))


def _prototype_match(vector, handedness, model):
    """Nearest prototype baseline. Distance is not a probability, so confidence stays None."""
    candidates = []
    for cls in model["classes"]:
        if cls["handedness"] != handedness:
            continue
        distance = min(math.sqrt(sum((x-y)**2 for x,y in zip(vector,p))/len(vector))
                       for p in cls["prototypes"])
        candidates.append((distance, cls))
    candidates.sort(key=lambda item: item[0])
    if not candidates:
        return None
    distance, cls = candidates[0]
    # Thresholds are supplied by a validated model manifest, never inferred as confidence.
    if distance > cls["maxDistance"] or (len(candidates)>1 and
            candidates[1][0] - distance < model["minMargin"]):
        return None
    return cls, None


def _sigmoid(x):
    if x >= 0:
        return 1 / (1 + math.exp(-x))
    e = math.exp(x)
    return e / (1 + e)


def mlp_probabilities(vector, net):
    """Forward pass of an exported scikit-learn MLP (ReLU hidden layers). Pure Python on purpose:
    the service loads plain JSON weights, never pickled objects."""
    x = [(v-m)/s for v, m, s in zip(vector, net["mean"], net["scale"])]
    layers = net["layers"]
    for i, layer in enumerate(layers):
        x = [sum(w*v for w, v in zip(row, x)) + b for row, b in zip(layer["weights"], layer["bias"])]
        if i < len(layers) - 1:
            x = [v if v > 0 else 0.0 for v in x]
    if len(x) == 1:  # scikit-learn binary output: one logistic unit = P(labels[1])
        p = _sigmoid(x[0])
        return [1 - p, p]
    top = max(x)
    exps = [math.exp(v - top) for v in x]
    total = sum(exps)
    return [v / total for v in exps]


def _mlp_match(vector, handedness, model):
    net = model["classifier"]
    classes = model["classes"]
    scored = sorted(zip(mlp_probabilities(vector, net), net["labels"]), key=lambda item: -item[0])
    best_p, best = scored[0]
    runner_up = scored[1][0] if len(scored) > 1 else 0.0
    # labels: index into classes, or None for the "not a supported sign" background class.
    # A class trained for the other hand never matches; its probability mass is not redistributed.
    if best is None or classes[best]["handedness"] != handedness:
        return None
    if best_p < net["minConfidence"] or best_p - runner_up < model["minMargin"]:
        return None
    return classes[best], round(best_p, 4)


def classify(points, handedness, model, target_id=None):
    result = {"status": "model_unavailable", "predictedSignId": None, "predictedLabel": None,
              "confidence": None, "qualityScore": None, "passed": None, "feedback": []}
    if not model or not model.get("classes"):
        return result
    classes = model["classes"]
    if target_id is not None and not any(c["signId"] == target_id for c in classes):
        return {**result, "status": "unsupported"}
    vector = features(points)
    if model.get("classifier"):
        found = _mlp_match(vector, handedness, model)
    else:
        found = _prototype_match(vector, handedness, model)
    if found is None:
        return {**result, "status": "unknown"}
    cls, confidence = found
    result.update(status="recognized", predictedSignId=cls["signId"], predictedLabel=cls.get("nameVi"),
                  confidence=confidence)
    if target_id is None:
        return result
    if target_id != cls["signId"]:
        result.update(passed=False, feedback=[{"code":"DIFFERENT_SIGN",
            "message":"Ký hiệu nhận diện khác ký tự đang luyện. Hãy xem lại mẫu.", "landmarkIds":[]}])
        return result
    rules = cls.get("rules", [])
    if not rules:
        result["feedback"] = [{"code":"RUBRIC_UNAVAILABLE",
            "message":"Đã nhận diện ký tự; chưa có tiêu chí đã kiểm chứng để chấm tư thế.", "landmarkIds":[]}]
        return result
    for rule in rules:
        value = angle(points, rule["landmarkIds"])
        if not rule["minDegrees"] <= value <= rule["maxDegrees"]:
            result["feedback"].append({k:rule[k] for k in ("code","message","landmarkIds")})
    result["passed"] = not result["feedback"]
    # No quality score until a separately validated scoring function is provided.
    return result


def validate_model(model):
    if not model.get("version") or not model.get("rubricVersion"):
        raise ValueError("Model and rubric versions required")
    if not isinstance(model.get("minMargin"), (float,int)) or not math.isfinite(model["minMargin"]) or model["minMargin"] < 0:
        raise ValueError("Validated minMargin required")
    if not model.get("classes"):
        raise ValueError("At least one class required")
    uses_mlp = "classifier" in model
    seen = set()
    for cls in model["classes"]:
        key = (cls["signId"], cls["handedness"])
        if key in seen or cls["handedness"] not in ("Left","Right") or cls["signId"] <= 0:
            raise ValueError("Invalid/duplicate class")
        seen.add(key)
        if not uses_mlp:
            if not math.isfinite(cls["maxDistance"]) or cls["maxDistance"] <= 0 or not cls["prototypes"]:
                raise ValueError("Validated maxDistance and prototypes required")
            for prototype in cls["prototypes"]:
                if len(prototype) != 63 or not all(math.isfinite(x) for x in prototype):
                    raise ValueError("Invalid feature vector")
        for rule in cls.get("rules", []):
            if (len(rule["landmarkIds"]) != 3 or any(i not in range(21) for i in rule["landmarkIds"])
                or not 0 <= rule["minDegrees"] <= rule["maxDegrees"] <= 180
                or not rule.get("code") or not rule.get("message")):
                raise ValueError("Invalid rubric")
    if uses_mlp:
        _validate_mlp(model["classifier"], len(model["classes"]))
    return model


def _finite_vector(values, size=None):
    return (isinstance(values, list) and (size is None or len(values) == size)
            and all(isinstance(v, (int, float)) and math.isfinite(v) for v in values))


def _validate_mlp(net, class_count):
    if net.get("type") != "mlp":
        raise ValueError("Unsupported classifier type")
    confidence = net.get("minConfidence")
    if not isinstance(confidence, (int, float)) or not 0 < confidence <= 1:
        raise ValueError("minConfidence must be in (0, 1]")
    if not _finite_vector(net.get("mean"), 63) or not _finite_vector(net.get("scale"), 63) \
            or any(s <= 0 for s in net["scale"]):
        raise ValueError("Invalid feature scaling")
    layers = net.get("layers")
    if not layers:
        raise ValueError("MLP layers required")
    width = 63
    for layer in layers:
        weights, bias = layer.get("weights"), layer.get("bias")
        if not _finite_vector(bias) or not bias or not isinstance(weights, list) or len(weights) != len(bias) \
                or not all(_finite_vector(row, width) for row in weights):
            raise ValueError("Invalid MLP layer shape")
        width = len(bias)
    labels = net.get("labels")
    # Softmax: one output per label. scikit-learn binary nets use a single logistic output instead.
    if not isinstance(labels, list) or len(labels) < 2 or (width != len(labels)
                                                           and not (width == 1 and len(labels) == 2)):
        raise ValueError("MLP output does not match labels")
    real = [label for label in labels if label is not None]
    if len(real) != len(set(real)) or labels.count(None) > 1 \
            or any(not isinstance(label, int) or not 0 <= label < class_count for label in real):
        raise ValueError("Invalid MLP labels")

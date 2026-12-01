import copy
import unittest
from app.recognition import features, classify, validate_model


class RecognitionTests(unittest.TestCase):
    def setUp(self):
        self.points = [[i*.01, (i%4)*.03, i*.002] for i in range(21)]
        self.model = {"version":"test", "rubricVersion":"test", "minMargin":0.01,
            "classes":[{"signId":1,"handedness":"Right", "maxDistance":0.05,
            "prototypes":[features(self.points)], "rules":[]}]}

    def test_translation_and_scale_invariance(self):
        moved = [[x*3+2,y*3+4,z*3+1] for x,y,z in self.points]
        for a,b in zip(features(self.points),features(moved)):
            self.assertAlmostEqual(a,b)

    def test_missing_model_never_passes(self):
        self.assertIsNone(classify(self.points,"Right",None,1)["passed"])

    def test_no_rubric_does_not_award_pass(self):
        result = classify(self.points,"Right",self.model,1)
        self.assertEqual(result["status"],"recognized")
        self.assertIsNone(result["passed"])

    def test_unknown_hand_and_unsupported_target(self):
        self.assertEqual(classify(self.points,"Left",self.model)["status"],"unknown")
        self.assertEqual(classify(self.points,"Right",self.model,99)["status"],"unsupported")

    def test_ambiguous_classes_rejected(self):
        other = copy.deepcopy(self.model["classes"][0]); other["signId"] = 2
        self.model["classes"].append(other)
        self.assertEqual(classify(self.points,"Right",self.model)["status"],"unknown")

    def test_angle_feedback(self):
        self.model["classes"][0]["rules"] = [{"code":"BEND", "message":"Gập ngón",
            "landmarkIds":[0,1,2], "minDegrees":0,"maxDegrees":1}]
        result = classify(self.points,"Right",self.model,1)
        self.assertFalse(result["passed"])
        self.assertEqual(result["feedback"][0]["code"],"BEND")

    def test_corrupt_model_rejected(self):
        self.model["classes"][0]["prototypes"] = [[0]]
        with self.assertRaises(ValueError): validate_model(self.model)


class MlpTests(unittest.TestCase):
    """Hand-built one-layer nets: output = bias, so probabilities are known exactly."""
    def setUp(self):
        self.points = [[i*.01, (i%4)*.03, i*.002] for i in range(21)]
        self.model = {"version":"test", "rubricVersion":"test", "minMargin":0.1,
            "classes":[{"signId":7,"handedness":"Right","nameVi":"A","rules":[]}],
            "classifier":{"type":"mlp","minConfidence":0.6,"mean":[0.0]*63,"scale":[1.0]*63,
                "layers":[{"weights":[[0.0]*63,[0.0]*63],"bias":[2.0,0.0]}],"labels":[0,None]}}

    def test_recognized_with_real_confidence(self):
        validate_model(self.model)
        result = classify(self.points,"Right",self.model,7)
        self.assertEqual(result["status"],"recognized")
        self.assertEqual(result["predictedSignId"],7)
        self.assertAlmostEqual(result["confidence"],0.8808,places=4)
        self.assertEqual(result["feedback"][0]["code"],"RUBRIC_UNAVAILABLE")

    def test_background_wins_is_unknown(self):
        self.model["classifier"]["layers"][0]["bias"] = [0.0,2.0]
        self.assertEqual(classify(self.points,"Right",self.model)["status"],"unknown")

    def test_other_hand_is_unknown(self):
        self.assertEqual(classify(self.points,"Left",self.model)["status"],"unknown")

    def test_low_confidence_is_unknown(self):
        self.model["classifier"]["minConfidence"] = 0.95
        self.assertEqual(classify(self.points,"Right",self.model)["status"],"unknown")

    def test_binary_logistic_output(self):
        self.model["classifier"]["layers"] = [{"weights":[[0.0]*63],"bias":[3.0]}]
        self.model["classifier"]["labels"] = [None,0]
        validate_model(self.model)
        self.assertAlmostEqual(classify(self.points,"Right",self.model)["confidence"],0.9526,places=4)

    def test_hidden_relu_layer(self):
        self.model["classifier"]["layers"] = [{"weights":[[0.0]*63],"bias":[-5.0]},
            {"weights":[[1.0],[1.0]],"bias":[2.0,0.0]}]
        validate_model(self.model)
        self.assertAlmostEqual(classify(self.points,"Right",self.model)["confidence"],0.8808,places=4)

    def test_corrupt_mlp_rejected(self):
        bad = copy.deepcopy(self.model); bad["classifier"]["labels"] = [0,5]
        with self.assertRaises(ValueError): validate_model(bad)
        bad = copy.deepcopy(self.model); bad["classifier"]["layers"][0]["weights"][0] = [0.0]*10
        with self.assertRaises(ValueError): validate_model(bad)
        bad = copy.deepcopy(self.model); bad["classifier"]["scale"][0] = 0.0
        with self.assertRaises(ValueError): validate_model(bad)


if __name__ == "__main__": unittest.main()

import io
import os
import unittest
from unittest.mock import patch
from types import SimpleNamespace

try:
    from fastapi.testclient import TestClient
    from PIL import Image
    from app.main import app
except ImportError:
    TestClient = None


@unittest.skipIf(TestClient is None, 'Install AI requirements and httpx for API tests')
class ApiTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {
            'AI_SERVICE_KEY': 'x'*32,
            'HAND_LANDMARKER_PATH': '/tmp/vsl-nonexistent-task',
            'VSL_MODEL_PATH': '/tmp/vsl-nonexistent-model',
        })
        self.env.start()
        self.client = TestClient(app)
        self.client.__enter__()
        self.headers = {'X-AI-Key': 'x'*32}

    def tearDown(self):
        self.client.__exit__(None,None,None)
        self.env.stop()

    def test_requires_service_key(self):
        self.assertEqual(self.client.get('/capabilities').status_code,401)

    def test_missing_models_reported_honestly(self):
        self.assertFalse(self.client.get('/health').json()['classifierReady'])
        image = io.BytesIO(); Image.new('RGB',(32,32)).save(image,format='JPEG')
        response = self.client.post('/predict',headers=self.headers,
            files={'image':('a.jpg',image.getvalue(),'image/jpeg')})
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.json()['status'],'landmarker_unavailable')
        self.assertIsNone(response.json()['passed'])

    def test_spoofed_image_is_rejected(self):
        response = self.client.post('/predict',headers=self.headers,
            files={'image':('a.jpg',b'not an image','image/jpeg')})
        self.assertEqual(response.status_code,400)

    def test_oversized_image_is_rejected(self):
        response = self.client.post('/predict',headers=self.headers,
            files={'image':('a.jpg',b'x'*(5*1024*1024+1),'image/jpeg')})
        self.assertEqual(response.status_code,413)

    def test_detected_hand_is_returned_without_inventing_a_character(self):
        landmarks = [SimpleNamespace(x=0.3+i*0.01,y=0.4+(i%4)*0.02,z=0.01*i) for i in range(21)]
        detection = SimpleNamespace(hand_landmarks=[landmarks],
            handedness=[[SimpleNamespace(category_name="Right")]])
        app.state.detector = SimpleNamespace(detect=lambda image:detection, close=lambda:None)
        fake_mp = SimpleNamespace(Image=lambda **kwargs:kwargs,ImageFormat=SimpleNamespace(SRGB=1))
        image = io.BytesIO(); Image.new("RGB",(64,64)).save(image,format="JPEG")
        with patch.dict("sys.modules",{"mediapipe":fake_mp}):
            response = self.client.post("/predict",headers=self.headers,
                files={"image":("a.jpg",image.getvalue(),"image/jpeg")})
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.json()["status"],"model_unavailable")
        self.assertEqual(len(response.json()["landmarks"]),21)
        self.assertIsNone(response.json()["predictedSignId"])

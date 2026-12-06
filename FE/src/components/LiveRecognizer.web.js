import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';

// In-browser realtime recognition: MediaPipe Hand Landmarker -> hand-skeleton image -> ResNet18 (ONNX).
// The skeleton image replicates kimcuongdev's HandSkeletonExtractor (see AI/tools/live_alphabet.py),
// because that is what the checkpoint was trained on. Nothing leaves the browser.
const ORT_VERSION = '1.19.2';
const TASKS_VERSION = '0.10.14';
const ORT_URL = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/ort.min.js`;
const TASKS_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}`;
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const MODEL_URL = '/models/vsl_alphabet.onnx';
const META_URL = '/models/vsl_alphabet.json';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
const MIN_CONFIDENCE = 0.6;
const SMOOTH_FRAMES = 5;

// Model label -> text shown to the learner.
export const LABEL_TEXT = { 'Râu': 'Dấu râu (ơ, ư)', 'mũ': 'Dấu mũ (^)' };

/** Which model label a sign word corresponds to (null = this model cannot check it). */
export function labelForWord(word, labels) {
  if (!word || !labels) return null;
  const w = word.trim().toLowerCase();
  if (w.includes('râu')) return labels.includes('Râu') ? 'Râu' : null;
  if (w.includes('mũ')) return labels.includes('mũ') ? 'mũ' : null;
  const letter = w.replace(/^(chữ|chu)\s+/, '').toUpperCase();
  return labels.includes(letter) ? letter : null;
}

let libsPromise = null;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = resolve;
    el.onerror = () => reject(new Error(`Không tải được ${src}`));
    document.head.appendChild(el);
  });
}
// Loaded from CDN at runtime so Metro does not have to bundle the WASM runtimes.
function loadLibs() {
  if (!libsPromise) {
    // eslint-disable-next-line no-new-func
    const importUrl = new Function('u', 'return import(u)');
    libsPromise = Promise.all([
      window.ort ? Promise.resolve() : loadScript(ORT_URL),
      importUrl(`${TASKS_URL}/vision_bundle.mjs`),
      fetch(META_URL).then((r) => { if (!r.ok) throw new Error('Thiếu file mô hình vsl_alphabet.json'); return r.json(); }),
    ]).then(async ([, vision, meta]) => {
      const ort = window.ort;
      ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
      const fileset = await vision.FilesetResolver.forVisionTasks(`${TASKS_URL}/wasm`);
      const landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      let session = null;
      let backend = null;
      for (const ep of ['webgl', 'wasm']) {
        try {
          session = await ort.InferenceSession.create(MODEL_URL, { executionProviders: [ep] });
          backend = ep;
          break;
        } catch (e) {
          // try the next backend
        }
      }
      if (!session) throw new Error('Không khởi tạo được mô hình nhận diện.');
      return { ort, landmarker, session, backend, meta };
    });
    libsPromise.catch(() => { libsPromise = null; });
  }
  return libsPromise;
}

/** Draws the training-style skeleton (gray 224x224) and returns the normalized NCHW tensor data. */
function skeletonTensor(ctx, points, width, height, input) {
  const { size, margin, lineWidth, radius, lineGray, pointGray, mean, std } = input;
  const xs = points.map((p) => p.x * width);
  const ys = points.map((p) => p.y * height);
  const x0 = Math.max(0, Math.trunc(Math.min(...xs)) - margin);
  const y0 = Math.max(0, Math.trunc(Math.min(...ys)) - margin);
  const x1 = Math.min(width, Math.trunc(Math.max(...xs)) + margin);
  const y1 = Math.min(height, Math.trunc(Math.max(...ys)) + margin);
  if (x1 <= x0 || y1 <= y0) return null;
  const pts = xs.map((x, i) => [Math.trunc(((x - x0) / (x1 - x0)) * size), Math.trunc(((ys[i] - y0) / (y1 - y0)) * size)]);

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = `rgb(${lineGray},${lineGray},${lineGray})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  for (const [a, b] of HAND_CONNECTIONS) {
    ctx.moveTo(pts[a][0], pts[a][1]);
    ctx.lineTo(pts[b][0], pts[b][1]);
  }
  ctx.stroke();
  ctx.fillStyle = `rgb(${pointGray},${pointGray},${pointGray})`;
  for (const [x, y] of pts) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const pixels = ctx.getImageData(0, 0, size, size).data;
  const plane = size * size;
  const data = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const v = pixels[i * 4] / 255;
    data[i] = (v - mean[0]) / std[0];
    data[plane + i] = (v - mean[1]) / std[1];
    data[2 * plane + i] = (v - mean[2]) / std[2];
  }
  return { data, box: [x0, y0, x1, y1] };
}

function softmax(logits) {
  const max = Math.max(...logits);
  const exps = Array.from(logits, (v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((v) => v / sum);
}

/**
 * Props: target (sign word being practised, optional), onMatch(label) called once when the
 * stable prediction equals the target.
 */
export default function LiveRecognizer({ target, onMatch, active = true }) {
  const videoRef = useRef(null);
  const overlayRef = useRef(null);
  const workRef = useRef(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [shown, setShown] = useState(null);
  const [raw, setRaw] = useState(null);
  const [fps, setFps] = useState(0);
  const [backend, setBackend] = useState('');
  const [labels, setLabels] = useState(null);
  const matchedRef = useRef(false);
  const onMatchRef = useRef(onMatch);
  onMatchRef.current = onMatch;

  const targetLabel = labelForWord(target, labels);

  useEffect(() => { matchedRef.current = false; }, [target]);

  useEffect(() => {
    if (!active) return undefined;
    let stopped = false;
    let stream = null;
    let raf = 0;
    const history = [];
    let last = performance.now();
    let fpsAvg = 0;

    (async () => {
      try {
        const libsP = loadLibs();
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false,
        });
        if (stopped) return;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        const { landmarker, session, backend: be, meta, ort } = await libsP;
        if (stopped) return;
        setBackend(be);
        setLabels(meta.labels);
        setStatus('running');
        const work = workRef.current;
        work.width = meta.input.size;
        work.height = meta.input.size;
        const wctx = work.getContext('2d', { willReadFrequently: true });
        let busy = false;
        let lastVideoTime = -1;

        const tick = async () => {
          if (stopped) return;
          raf = requestAnimationFrame(tick);
          if (busy || video.readyState < 2 || video.currentTime === lastVideoTime) return;
          busy = true;
          lastVideoTime = video.currentTime;
          try {
            const W = video.videoWidth;
            const H = video.videoHeight;
            const res = landmarker.detectForVideo(video, performance.now());
            const overlay = overlayRef.current;
            if (overlay.width !== W) { overlay.width = W; overlay.height = H; }
            const octx = overlay.getContext('2d');
            octx.clearRect(0, 0, W, H);
            let label = null;
            let conf = 0;
            const hand = res.landmarks && res.landmarks[0];
            if (hand) {
              const sk = skeletonTensor(wctx, hand, W, H, meta.input);
              if (sk) {
                const out = await session.run({ input: new ort.Tensor('float32', sk.data, [1, 3, 224, 224]) });
                const probs = softmax(out.logits.data);
                let best = 0;
                for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
                label = meta.labels[best];
                conf = probs[best];
                // overlay: box + skeleton
                octx.strokeStyle = '#00e676';
                octx.lineWidth = 3;
                octx.strokeRect(sk.box[0], sk.box[1], sk.box[2] - sk.box[0], sk.box[3] - sk.box[1]);
                octx.strokeStyle = '#ffffff';
                octx.lineWidth = 2;
                octx.beginPath();
                for (const [a, b] of HAND_CONNECTIONS) {
                  octx.moveTo(hand[a].x * W, hand[a].y * H);
                  octx.lineTo(hand[b].x * W, hand[b].y * H);
                }
                octx.stroke();
                octx.fillStyle = '#ff5252';
                for (const p of hand) { octx.beginPath(); octx.arc(p.x * W, p.y * H, 4, 0, Math.PI * 2); octx.fill(); }
              }
            }
            history.push(conf >= MIN_CONFIDENCE ? label : null);
            if (history.length > SMOOTH_FRAMES) history.shift();
            const counts = {};
            for (const h of history) if (h) counts[h] = (counts[h] || 0) + 1;
            const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
            const stable = top && top[1] > history.length / 2 ? top[0] : null;
            if (!stopped) {
              setShown(stable);
              setRaw(label ? { label, conf } : null);
              const now = performance.now();
              fpsAvg = fpsAvg ? fpsAvg * 0.9 + (1000 / (now - last)) * 0.1 : 1000 / (now - last);
              last = now;
              setFps(fpsAvg);
            }
          } catch (e) {
            if (!stopped) setError(e.message || String(e));
          } finally {
            busy = false;
          }
        };
        raf = requestAnimationFrame(tick);
      } catch (e) {
        if (stopped) return;
        setStatus('error');
        setError(e && e.name === 'NotAllowedError'
          ? 'Trình duyệt chưa cho phép camera. Hãy bấm biểu tượng camera trên thanh địa chỉ để cho phép.'
          : (e.message || String(e)));
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [active]);

  const matched = !!targetLabel && shown === targetLabel;
  useEffect(() => {
    if (matched && !matchedRef.current) {
      matchedRef.current = true;
      if (onMatchRef.current) onMatchRef.current(shown);
    }
  }, [matched, shown]);

  const mirror = { transform: 'scaleX(-1)' };
  return (
    <View style={styles.root}>
      <View style={styles.stage}>
        <video ref={videoRef} playsInline muted style={{ ...mirror, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }} />
        <canvas ref={overlayRef} style={{ ...mirror, position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />
        <canvas ref={workRef} style={{ display: 'none' }} />
        <View style={styles.banner} pointerEvents="none">
          <Text style={[styles.big, matched && styles.ok]}>
            {status === 'loading' ? 'Đang tải mô hình…' : shown ? (LABEL_TEXT[shown] || shown) : '—'}
          </Text>
          {matched && <Text style={styles.okText}>Đúng ký hiệu {target} ✅</Text>}
          {!!target && !matched && status === 'running' && (
            <Text style={styles.small}>
              {targetLabel ? `Mục tiêu: ${target}` : `“${target}” chưa có trong mô hình chữ cái`}
            </Text>
          )}
        </View>
      </View>
      <View style={styles.info}>
        {!!error && <Text style={styles.error}>{error}</Text>}
        {status === 'running' && (
          <Text style={styles.small}>
            {raw ? `Thô: ${LABEL_TEXT[raw.label] || raw.label} ${(raw.conf * 100).toFixed(0)}%` : 'Chưa thấy bàn tay'}
            {`  ·  ${fps.toFixed(1)} khung/giây  ·  ${backend}`}
          </Text>
        )}
        <Text style={styles.note}>
          Nhận diện chạy ngay trong trình duyệt, ảnh không gửi lên máy chủ. Mô hình chữ cái demo (25 lớp), dùng một tay.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stage: { flex: 1, minHeight: 240, backgroundColor: '#000', position: 'relative', overflow: 'hidden' },
  banner: { position: 'absolute', top: 0, left: 0, right: 0, padding: 12, backgroundColor: 'rgba(0,0,0,0.55)' },
  big: { color: '#69f0ae', fontSize: 34, fontWeight: '800' },
  ok: { color: '#b9f6ca' },
  okText: { color: '#b9f6ca', fontSize: 16, fontWeight: '700', marginTop: 2 },
  small: { color: '#c2d5d1', fontSize: 13, marginTop: 4 },
  info: { padding: 12 },
  error: { color: '#ffb4ab', marginBottom: 6 },
  note: { color: '#8fa9a4', fontSize: 12, marginTop: 6 },
});

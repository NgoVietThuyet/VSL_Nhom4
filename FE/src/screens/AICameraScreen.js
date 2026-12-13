import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Image, Linking, ScrollView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { COLORS, SPACING, RADIUS, TOUCH_TARGET, TYPOGRAPHY } from '../constants/theme';
import HandLandmarksSVG from '../components/HandLandmarksSVG';
import LiveRecognizer from '../components/LiveRecognizer';
import { apiGetRecognitionCapabilities, apiCreatePracticeSession, apiRecognizePhoto, apiAnswerQuiz, getAuthToken } from '../api/apiClient';

const MESSAGES = {
  recognized: 'Đã nhận diện ký tự', unknown: 'Chưa xác định được ký tự. Hãy xem mẫu và thử lại.',
  no_hand: 'Chưa thấy bàn tay. Hãy đưa tay vào khung hình.',
  poor_quality: 'Chưa đủ điều kiện đánh giá. Hãy điều chỉnh bàn tay.',
  unsupported: 'Ký tự này chưa có trong bộ nhận diện.',
  model_unavailable: 'Chưa có mô hình VSL. Hiện chỉ hiển thị các khớp bàn tay.',
  landmarker_unavailable: 'Dịch vụ chưa được cài mô hình phát hiện bàn tay.',
};

// Web nhận diện trực tiếp; câu hỏi camera trong Quiz vẫn dùng luồng chụp ảnh.
const LIVE = Platform.OS === 'web';
const MODES = ['explore', 'practice'];
const MODE_TEXT = { explore: 'Nhận diện tự do', practice: 'Luyện theo mẫu' };

// UUID usable in Expo Go without a native crypto dependency; only an idempotency key.
function attemptId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const n = Math.floor(Math.random()*16); return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
}

export default function AICameraScreen({ route, navigation }) {
  const sign = route.params?.sign;
  const signId = sign?.signId || sign?.id;
  // Opened from a quiz camera question: practice mode only, result is sent to the quiz.
  const quiz = route.params?.quiz;
  const quizPending = useRef(null);
  const [quizAnswer, setQuizAnswer] = useState(null);
  const initialMode = () => (route.params?.quiz || signId ? 'practice' : 'explore');
  const [mode, setMode] = useState(initialMode);
  const [permission, requestPermission] = useCameraPermissions();
  const focused = useIsFocused();
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const camera = useRef(null);
  const lock = useRef(false);
  const retry = useRef(null);
  const mounted = useRef(true);
  const [facing, setFacing] = useState('front');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [countdown, setCountdown] = useState(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [capabilities, setCapabilities] = useState(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    apiGetRecognitionCapabilities().then(c => { if (active) setCapabilities(c); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => { setMode(initialMode()); reset(); }, [signId]);
  useEffect(() => { if (!focused) setReady(false); }, [focused]);

  function reset() { retry.current = null; quizPending.current = null; setPhoto(null); setResult(null); setError(''); setQuizAnswer(null); }
  async function sendToQuiz() {
    if (!quiz || !quizPending.current) return;
    setBusy(true); setError('');
    try {
      const answer = await apiAnswerQuiz(quiz.id, quiz.index, { practiceSessionId: quizPending.current });
      quizPending.current = null;
      if (mounted.current) setQuizAnswer(answer);
    } catch (e) {
      if (mounted.current) setError(e.message || 'Không gửi được kết quả cho quiz.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function evaluate() {
    if (lock.current) return;
    if (!getAuthToken()) { setError('Hãy đăng nhập để sử dụng nhận diện và lưu phiên luyện.'); return; }
    if (mode === 'practice' && !signId) { setError('Hãy chọn một ký tự trong mục Chủ đề.'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      let pending = retry.current;
      if (!pending) {
        for (let i=3; i>0; i--) {
          if (!mounted.current || !focusedRef.current) return;
          setCountdown(i); await new Promise(resolve => setTimeout(resolve, 1000));
        }
        if (!mounted.current || !focusedRef.current) return;
        setCountdown(null);
        const captured = await camera.current.takePictureAsync({ quality: 0.65 });
        if (!mounted.current) return;
        setPhoto(captured);
        pending = { photo: captured, id: attemptId(), sessionId: null };
        retry.current = pending;
      }
      if (mode === 'practice' && !pending.sessionId) {
        pending.sessionId = (await apiCreatePracticeSession(signId)).id;
      }
      const data = await apiRecognizePhoto(pending.photo, pending.sessionId, pending.id);
      if (mounted.current) setResult(data);
      retry.current = null;
      if (quiz) quizPending.current = pending.sessionId;
    } catch (e) {
      if (mounted.current) setError(e.message || 'Không thể đánh giá. Hãy thử lại.');
    } finally {
      lock.current = false;
      if (mounted.current) { setCountdown(null); setBusy(false); }
    }
    if (quizPending.current) await sendToQuiz();
  }
  const scale = photo && viewport.width ? Math.min(viewport.width/photo.width, viewport.height/photo.height) : 0;
  const imageWidth = scale ? photo.width*scale : 0;
  const imageHeight = scale ? photo.height*scale : 0;
  const errorIds = result?.feedback?.flatMap(f => f.landmarkIds || []) || [];

  return (
    <SafeAreaView style={styles.root}>
      {focused && <StatusBar style="light" backgroundColor={COLORS.inverseSurface} />}
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBack} onPress={() => navigation.goBack()} disabled={!navigation.canGoBack()}><Text style={styles.link}>Quay lại</Text></TouchableOpacity>
        <Text pointerEvents="none" style={styles.title}>{quiz ? `Quiz · Câu ${quiz.index + 1}` : 'Luyện ký tự VSL'}</Text>
      </View>
      {!quiz && <View style={styles.tabs}>
        {MODES.map(value => <TouchableOpacity key={value} disabled={busy}
          onPress={() => { setMode(value); reset(); }} style={[styles.tab,mode===value && styles.selected]}>
          <Text style={styles.tabText}>{MODE_TEXT[value]}</Text>
        </TouchableOpacity>)}
      </View>}
      {LIVE && !quiz ? <LiveRecognizer target={sign?.word} pickTarget={mode==='practice'} active={focused} /> : <>
      {mode==='practice' && <View style={styles.target}>
        <Text style={styles.text}>Mục tiêu: {sign?.word || 'Chưa chọn ký tự'}</Text>
        {!signId && <TouchableOpacity onPress={() => navigation.navigate('MainTabs', { screen:'Topics' })}><Text style={styles.link}>Chọn trong Chủ đề</Text></TouchableOpacity>}
        {!!sign?.videoUrl && <TouchableOpacity onPress={() => navigation.navigate('SignDetail', { sign })}><Text style={styles.link}>Xem hướng dẫn mẫu</Text></TouchableOpacity>}
        {!!signId && capabilities && !capabilities.supportedSignIds?.includes(Number(signId)) &&
          <Text style={styles.note}>Ký tự này chưa có mô hình nhận diện. Bạn vẫn có thể kiểm tra camera và khớp tay.</Text>}
      </View>}
      <View style={styles.camera} onLayout={e => setViewport(e.nativeEvent.layout)}>
        {!permission ? <ActivityIndicator /> : !permission.granted ? <View style={styles.permission}>
          <Text style={styles.text}>Cần quyền camera để quan sát bàn tay.</Text>
          <TouchableOpacity style={styles.button} onPress={permission.canAskAgain ? requestPermission : () => {
              if (Platform.OS === 'web') setError('Mở cài đặt của trình duyệt và cho phép camera cho trang này.');
              else Linking.openSettings();
            }}>
            <Text style={styles.text}>{permission.canAskAgain ? 'Cho phép camera' : 'Mở cài đặt quyền camera'}</Text>
          </TouchableOpacity>
        </View> : photo ? <View style={{ width:imageWidth, height:imageHeight }}>
          <Image source={{ uri:photo.uri }} style={{ width:imageWidth,height:imageHeight }} resizeMode="contain" />
          <HandLandmarksSVG width={imageWidth} height={imageHeight} landmarks={result?.landmarks} errorIds={errorIds} />
        </View> : focused && <CameraView key={facing} ref={camera} style={StyleSheet.absoluteFill}
          facing={facing} mirror={false} onCameraReady={() => setReady(true)}
          onMountError={() => { setError('Không mở được camera. Hãy kiểm tra quyền hoặc thiết bị.'); setReady(false); }} />}
        {countdown && <Text style={styles.countdown}>{countdown}</Text>}
      </View>
      <ScrollView style={styles.feedback}>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {result && <>
          <Text style={styles.text}>{MESSAGES[result.status] || 'Chưa có kết quả'}</Text>
          {result.predictedSignId != null && <Text style={styles.text}>Ký tự nhận diện: {result.predictedLabel || `#${result.predictedSignId}`}</Text>}
          {result.passed != null && <Text style={styles.text}>{result.passed ? 'Đạt tiêu chí tư thế đã cấu hình.' : 'Hãy điều chỉnh và thử lại.'}</Text>}
          {result.feedback?.slice(0,2).map((f,i) => <Text key={`${f.code}-${i}`} style={styles.note}>{f.message}</Text>)}
        </>}
        {quizAnswer && <View style={styles.target}>
          <Text style={styles.text}>{quizAnswer.retry ? 'Chụp lại để trả lời câu quiz'
            : !quizAnswer.graded ? 'Câu quiz không tính điểm' : quizAnswer.correct ? 'Quiz: Chính xác! 🎉' : 'Quiz: Chưa đúng'}</Text>
          {!!quizAnswer.explanation && <Text style={styles.note}>{quizAnswer.explanation}</Text>}
        </View>}
        <Text style={styles.note}>Đánh giá ảnh tĩnh. Kết quả hiện chưa cộng XP hoặc xác nhận thuần thục.</Text>
      </ScrollView>
      <View style={styles.actions}>
        <TouchableOpacity disabled={busy || !!photo} onPress={() => { setReady(false); setFacing(facing==='front'?'back':'front'); }}><Text style={styles.link}>Đổi camera</Text></TouchableOpacity>
        {quizAnswer?.answered && !busy ? <TouchableOpacity style={styles.button} onPress={() => navigation.goBack()}>
          <Text style={styles.text}>Quay lại quiz</Text>
        </TouchableOpacity> : photo && !busy ? <>
          {!!retry.current && <TouchableOpacity style={styles.button} onPress={evaluate}><Text style={styles.text}>Gửi lại ảnh</Text></TouchableOpacity>}
          {!!quizPending.current && <TouchableOpacity style={styles.button} onPress={sendToQuiz}><Text style={styles.text}>Gửi lại cho quiz</Text></TouchableOpacity>}
          <TouchableOpacity style={styles.button} onPress={() => { reset(); setReady(false); }}><Text style={styles.text}>Chụp lại</Text></TouchableOpacity>
        </> : <TouchableOpacity style={[styles.button, (!ready || busy) && { opacity:0.5 }]} onPress={evaluate} disabled={!ready || busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.text}>Chụp và kiểm tra</Text>}
        </TouchableOpacity>}
      </View>
      </>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root:{flex:1,backgroundColor:COLORS.inverseSurface}, header:{minHeight:64,paddingHorizontal:SPACING.lg,flexDirection:'row',alignItems:'center'},
  headerBack:{zIndex:1},title:{...TYPOGRAPHY.title,color:COLORS.inverseOnSurface,position:'absolute',left:0,right:0,textAlign:'center',paddingHorizontal:96},text:{...TYPOGRAPHY.body,color:COLORS.inverseOnSurface,flexShrink:1},link:{...TYPOGRAPHY.label,color:COLORS.primaryFixed,paddingVertical:SPACING.md},
  tabs:{flexDirection:'row',paddingHorizontal:SPACING.lg,gap:SPACING.sm},tab:{flex:1,minWidth:0,padding:SPACING.md,minHeight:TOUCH_TARGET,borderRadius:RADIUS.md,backgroundColor:COLORS.inverseSurfaceRaised,alignItems:'center',justifyContent:'center'},selected:{backgroundColor:COLORS.primary},
  tabText:{...TYPOGRAPHY.body,color:COLORS.inverseOnSurface,textAlign:'center'},
  target:{padding:12,gap:6},note:{...TYPOGRAPHY.caption,color:COLORS.primaryFixed,marginTop:SPACING.sm},camera:{flex:1,minHeight:320,marginHorizontal:SPACING.lg,marginTop:SPACING.lg,borderWidth:1,borderColor:COLORS.outlineVariant,borderRadius:RADIUS.lg,backgroundColor:'#000',alignItems:'center',justifyContent:'center',overflow:'hidden'},
  permission:{padding:20,gap:16},countdown:{position:'absolute',fontSize:70,color:'#fff',fontWeight:'700'},
  feedback:{flexGrow:0,flexShrink:0,maxHeight:170,padding:14},error:{color:'#ffb4ab',marginBottom:8},actions:{padding:SPACING.lg,flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:SPACING.sm},
  button:{backgroundColor:COLORS.primary,padding:SPACING.md,minHeight:TOUCH_TARGET,borderRadius:RADIUS.md,justifyContent:'center',alignItems:'center'},
});

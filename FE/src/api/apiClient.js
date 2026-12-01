import { Platform, NativeModules } from 'react-native';
import Constants from 'expo-constants';

const CONFIGURED_API_URL = process.env.EXPO_PUBLIC_API_URL;

const CURRENT_LAN_IP = '192.168.110.53';
const PREVIOUS_LAN_IP = '192.168.0.106';

// Tự động phân giải các địa chỉ IP của Backend theo môi trường
function getCandidateBaseUrls() {
  const list = [];
  if (CONFIGURED_API_URL) return [CONFIGURED_API_URL.replace(/\/$/, '')];

  // 1. Web browser: lấy hostname hiện tại của trình duyệt nếu có
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined' && window.location && window.location.hostname) {
        list.push(`http://${window.location.hostname}:5228/api/v1`);
      }
    } catch (e) {}
    list.push('http://localhost:5228/api/v1');
    list.push(`http://${CURRENT_LAN_IP}:5228/api/v1`);
    return [...new Set(list)];
  }

  // 2. Lấy host IP tự động từ Metro Bundler khi chạy trên điện thoại
  //    (New Architecture/bridgeless không còn NativeModules.SourceCode, nên ưu tiên hostUri của Expo)
  try {
    const hostUri =
      Constants?.expoConfig?.hostUri ||
      Constants?.expoGoConfig?.debuggerHost ||
      NativeModules?.SourceCode?.scriptURL;
    if (hostUri) {
      const match = hostUri.match(/^(?:[a-z]+:\/\/)?([^:\/]+)/i);
      if (match && match[1] && match[1] !== 'localhost' && match[1] !== '127.0.0.1') {
        list.push(`http://${match[1]}:5228/api/v1`);
      }
    }
  } catch (e) {}

  // 3. Địa chỉ IP LAN thực tế của máy tính
  list.push(`http://${CURRENT_LAN_IP}:5228/api/v1`);
  list.push(`http://${PREVIOUS_LAN_IP}:5228/api/v1`);

  // 4. Máy ảo Android Emulator
  if (Platform.OS === 'android') {
    list.push('http://10.0.2.2:5228/api/v1');
  }

  // 5. Localhost (iOS Simulator)
  list.push('http://localhost:5228/api/v1');

  return [...new Set(list)];
}

let activeBaseUrl = null;
let currentToken = null;
let currentUser = null;

export const setAuthToken = (token) => {
  currentToken = token;
};

export const getAuthToken = () => currentToken;

export const setCurrentUser = (user) => {
  currentUser = user;
};

export const getCurrentUser = () => currentUser;

export const clearAuth = () => {
  currentToken = null;
  currentUser = null;
};

// Gọi khi Backend trả 401 cho request đang mang token (phiên hết hạn / tài khoản bị khóa)
let unauthorizedHandler = null;
export const setUnauthorizedHandler = (fn) => {
  unauthorizedHandler = fn;
};

// Hàm gửi request tiện ích với cơ chế tự động tìm máy chủ Backend
async function request(endpoint, options = {}) {
  const candidates = activeBaseUrl ? [activeBaseUrl] : getCandidateBaseUrls();
  let lastError = null;

  for (const base of candidates) {
    const url = `${base}${endpoint}`;
    const headers = {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      Accept: 'application/json',
      ...(options.headers || {}),
    };

    if (currentToken) {
      headers['Authorization'] = `Bearer ${currentToken}`;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 4500);

      let response;
      try {
        response = await fetch(url, { ...options, headers, signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }

      let data;
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        data = await response.json();
      } else {
        const text = await response.text();
        try {
          data = JSON.parse(text);
        } catch {
          data = { message: text };
        }
      }

      if (!response.ok) {
        // Lỗi từ Backend (400, 401, 403, 500) -> URL này kết nối được
        activeBaseUrl = base;
        if (response.status === 401 && currentToken && !endpoint.startsWith('/auth/login')) {
          clearAuth();
          if (unauthorizedHandler) unauthorizedHandler();
          throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        }
        const errorMessage = data?.message || `Lỗi HTTP ${response.status}`;
        throw new Error(errorMessage);
      }

      // Kết nối thành công, ghim lại base URL
      activeBaseUrl = base;
      return data;
    } catch (error) {
      lastError = error;

      // Nếu là lỗi nghiệp vụ (như sai pass, trùng email), ném lỗi ngay lập tức
      const isNetworkError =
        error.name === 'AbortError' ||
        error.message?.includes('Network') ||
        error.message?.includes('Failed to fetch') ||
        error.message?.includes('Network request failed');

      if (!isNetworkError) {
        throw error;
      }

      console.warn(`[API] Không kết nối được ${url}:`, error.message);
    }
  }

  throw (
    lastError ||
    new Error(`Không thể kết nối đến máy chủ Backend (http://${CURRENT_LAN_IP}:5228). Vui lòng đảm bảo điện thoại và máy tính chung một mạng WiFi.`)
  );
}

// 1. API Đăng Nhập
export async function apiLogin(email, password) {
  const res = await request('/auth/login', {
    method: 'POST',
    timeoutMs: 15000, // a sleeping cloud DB can take several seconds to wake up
    body: JSON.stringify({ email, password }),
  });

  if (res?.data?.accessToken) {
    setAuthToken(res.data.accessToken);
    setCurrentUser(res.data.user);
  }

  return res;
}

// 2. API Đăng Ký Tài Khoản
export async function apiRegister(fullName, email, password, phone = '') {
  const res = await request('/auth/register', {
    method: 'POST',
    timeoutMs: 15000, // a sleeping cloud DB can take several seconds to wake up
    body: JSON.stringify({ fullName, email, password, phone }),
  });

  if (res?.data?.accessToken) {
    setAuthToken(res.data.accessToken);
    setCurrentUser(res.data.user);
  }

  return res;
}

// 3. API Lấy dữ liệu Trang Chủ & Tiến Độ
export async function apiGetDashboard() {
  const res = await request('/dashboard', {
    method: 'GET',
  });
  return res?.data;
}

// 4. API Lấy thông tin tài khoản hiện tại
export async function apiGetMe() {
  const res = await request('/auth/me', {
    method: 'GET',
  });
  if (res?.data) {
    setCurrentUser(res.data);
  }
  return res?.data;
}

// 5. API Cập nhật thông tin tài khoản
export async function apiUpdateProfile(payload) {
  const res = await request('/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (res?.data) {
    setCurrentUser(res.data);
  }
  return res?.data;
}

// Đổi ảnh đại diện. asset: kết quả từ expo-image-picker ({ uri, mimeType, fileName })
export async function apiUploadAvatar(asset) {
  const form = new FormData();
  const type = asset.mimeType || 'image/jpeg';
  const name = asset.fileName || `avatar.${type.split('/')[1] || 'jpg'}`;
  if (Platform.OS === 'web') {
    const blob = await (await fetch(asset.uri)).blob();
    form.append('file', blob, name);
  } else {
    form.append('file', { uri: asset.uri, name, type });
  }
  const res = await request('/me/avatar', { method: 'POST', body: form, timeoutMs: 30000 });
  if (res?.data) setCurrentUser(res.data);
  return res?.data;
}

export async function apiChangePassword(currentPassword, newPassword) {
  const res = await request('/me/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return res?.data;
}

// Huy hiệu & cột mốc: { earnedCount, totalCount, badges: [{ code, title, description, icon, current, target, earned }] }
export async function apiGetAchievements() {
  const res = await request('/me/achievements', { method: 'GET' });
  return res?.data;
}

// 6. API Lấy danh sách Chủ Đề (lọc theo cấp độ / từ khóa, kèm tiến độ nếu đã đăng nhập)
export async function apiGetTopics(level = '', search = '') {
  const params = new URLSearchParams();
  if (level) params.append('level', level);
  if (search) params.append('search', search);
  const queryStr = params.toString() ? `?${params.toString()}` : '';

  const res = await request(`/topics${queryStr}`, {
    method: 'GET',
  });
  return res?.data;
}

// 7. API Lấy chi tiết một Chủ Đề
export async function apiGetTopicDetail(topicId) {
  const res = await request(`/topics/${topicId}`, {
    method: 'GET',
  });
  return res?.data;
}

// 8. API Lấy danh sách Từ Vựng / Ký Hiệu của một Chủ Đề
export async function apiGetTopicSigns(topicId) {
  const res = await request(`/topics/${topicId}/signs`, {
    method: 'GET',
  });
  return res?.data;
}

// 8.1 API Lấy danh sách Bài Học đang hiển thị của một Chủ Đề (kèm tiến độ nếu đã đăng nhập)
export async function apiGetTopicLessons(topicId) {
  const res = await request(`/topics/${topicId}/lessons`, {
    method: 'GET',
  });
  return res?.data;
}

// 8.2 API Lấy chi tiết một Bài Học kèm danh sách ký hiệu
export async function apiGetLessonDetail(lessonId) {
  const res = await request(`/lessons/${lessonId}`, {
    method: 'GET',
  });
  return res?.data;
}

// 9. API Lấy danh sách Ký Hiệu (tìm kiếm/lọc)
export async function apiGetAllSigns(search = '', topicId = null) {
  const params = new URLSearchParams();
  if (search) params.append('search', search);
  if (topicId) params.append('topicId', topicId);
  const queryStr = params.toString() ? `?${params.toString()}` : '';

  const res = await request(`/signs${queryStr}`, {
    method: 'GET',
  });
  return res?.data;
}

// 10. API Lấy chi tiết một Ký Hiệu
export async function apiGetSignDetail(signId) {
  const res = await request(`/signs/${signId}`, {
    method: 'GET',
  });
  return res?.data;
}

// 11. API Gửi kết quả luyện tập AI Camera
export async function apiSubmitPractice() {
  throw new Error('Hãy sử dụng phiên luyện và gửi ảnh để hệ thống đánh giá.');
}

// 12. Tiến độ học ký hiệu của người dùng hiện tại
// Trả về { status: 'unlearned' | 'review' | 'mastered', masteryScore, ... }; khách -> 'unlearned'
export async function apiGetSignProgress(signId) {
  const res = await request(`/signs/${signId}/progress`, { method: 'GET' });
  return res?.data;
}

// Cập nhật trạng thái; kết quả kèm thưởng { xpGained, totalXp, level, leveledUp, streakDays }
export async function apiUpdateSignProgress(signId, status, masteryScore = null) {
  const res = await request(`/signs/${signId}/progress`, {
    method: 'POST',
    body: JSON.stringify({
      signId,
      status, // 'unlearned' | 'review' | 'mastered'
      ...(masteryScore != null ? { masteryScore } : {}),
    }),
  });
  return res?.data;
}

// 13. Bộ đề Quiz do admin tạo (QUIZZES / QUIZ_QUESTIONS / QUIZ_OPTIONS)
export async function apiGetQuizzes() {
  const res = await request('/quiz-sets', { method: 'GET' });
  return res?.data || [];
}

export async function apiGetQuiz(quizId) {
  const res = await request(`/quiz-sets/${quizId}`, { method: 'GET' });
  return res?.data;
}

export async function apiCheckQuizAnswer(quizId, questionId, optionId) {
  const res = await request(`/quiz-sets/${quizId}/questions/${questionId}/check`, {
    method: 'POST',
    body: JSON.stringify({ questionId, optionId }),
  });
  return res?.data;
}

// Lịch sử làm bộ đề của tôi (30 lượt gần nhất)
export async function apiGetQuizHistoryMine() {
  const res = await request('/quiz-sets/history', { method: 'GET' });
  return res?.data || [];
}

// answers: [{ questionId, optionId }]; BE chấm điểm và lưu lượt làm bài nếu đã đăng nhập
export async function apiSubmitQuiz(quizId, answers, startedAt) {
  const res = await request(`/quiz-sets/${quizId}/submit`, {
    method: 'POST',
    body: JSON.stringify({ answers, startedAt }),
  });
  return res?.data;
}

// The server evaluates the image; no client-supplied score or correctness.
export async function apiGetRecognitionCapabilities() {
  return (await request('/recognition/capabilities')).data;
}

export async function apiCreatePracticeSession(targetSignId) {
  return (await request('/practice-sessions', {
    method: 'POST', body: JSON.stringify({ targetSignId }),
  })).data;
}

export async function apiRecognizePhoto(photo, sessionId, clientAttemptId) {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(photo.uri)).blob();
    form.append('image', blob, 'capture.jpg');
  } else {
    form.append('image', { uri: photo.uri, name: 'capture.jpg', type: 'image/jpeg' });
  }
  const endpoint = sessionId
    ? `/practice-sessions/${sessionId}/evaluate?clientAttemptId=${clientAttemptId}`
    : '/recognition/predict';
  return (await request(endpoint, { method: 'POST', body: form, timeoutMs: 22000 })).data;
}

// Quiz: the server builds questions, keeps the answer key and grades every answer.
export async function apiCreateQuiz({ topicId = null, questionCount = 8, includeCamera = true } = {}) {
  return (await request('/quizzes', {
    method: 'POST', body: JSON.stringify({ topicId, questionCount, includeCamera }), timeoutMs: 8000,
  })).data;
}

export async function apiGetQuizSession(quizId) {
  return (await request(`/quizzes/${quizId}`)).data;
}

// body: { optionId } | { practiceSessionId } | { skip: true }
export async function apiAnswerQuiz(quizId, index, body) {
  return (await request(`/quizzes/${quizId}/questions/${index}/answer`, {
    method: 'POST', body: JSON.stringify(body),
  })).data;
}

export async function apiCompleteQuiz(quizId) {
  return (await request(`/quizzes/${quizId}/complete`, { method: 'POST' })).data;
}

export async function apiGetQuizHistory() {
  return (await request('/quizzes/history')).data;
}

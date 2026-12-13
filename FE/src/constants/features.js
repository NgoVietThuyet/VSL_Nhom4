// Cờ bật/tắt tính năng. Đổi bằng biến môi trường, không cần sửa code:
//   EXPO_PUBLIC_FEATURE_AI_CAMERA=false -> tắt Luyện AI Camera (mặc định: bật)
const flag = (value, fallback) => (value == null || value === '' ? fallback : String(value).toLowerCase() === 'true');

export const FEATURES = {
  aiCamera: flag(process.env.EXPO_PUBLIC_FEATURE_AI_CAMERA, true),
};

export const COMING_SOON_LABEL = 'Sắp ra mắt';

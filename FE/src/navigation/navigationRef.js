import { createNavigationContainerRef, CommonActions } from '@react-navigation/native';

// Cho phép điều hướng từ ngoài component (VD: apiClient khi phiên đăng nhập hết hạn)
export const navigationRef = createNavigationContainerRef();

// Xóa toàn bộ lịch sử màn hình và quay về Đăng nhập (không thể bấm Back vào lại app)
export function resetToLogin() {
  if (!navigationRef.isReady()) return;
  const current = navigationRef.getCurrentRoute()?.name;
  if (current === 'Login' || current === 'Register') return;
  navigationRef.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Login' }] }));
}

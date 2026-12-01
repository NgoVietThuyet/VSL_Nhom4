import * as ImagePicker from 'expo-image-picker';
import { apiUploadAvatar } from '../api/apiClient';
import { notify } from './notify';

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Mở thư viện ảnh, cắt vuông và tải lên làm ảnh đại diện.
 * @returns hồ sơ mới (UserResponse) hoặc null nếu người dùng hủy / lỗi (đã báo lỗi).
 */
export async function pickAndUploadAvatar() {
  try {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      notify('Chưa có quyền truy cập ảnh', 'Hãy cho phép VietSign truy cập thư viện ảnh trong phần Cài đặt của máy.');
      return null;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (picked.canceled || !picked.assets?.length) return null;

    const asset = picked.assets[0];
    if (asset.fileSize && asset.fileSize > MAX_BYTES) {
      notify('Ảnh quá lớn', 'Vui lòng chọn ảnh tối đa 5MB.');
      return null;
    }
    return await apiUploadAvatar(asset);
  } catch (err) {
    notify('Không đổi được ảnh đại diện', err.message);
    return null;
  }
}

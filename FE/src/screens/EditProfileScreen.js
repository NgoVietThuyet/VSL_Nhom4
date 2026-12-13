import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, SURFACES,  TOUCH_TARGET, CONTENT_MAX_WIDTH } from '../constants/theme';
import Header from '../components/Header';
import Touchable from '../components/Touchable';
import { apiUpdateProfile, apiChangePassword, getCurrentUser } from '../api/apiClient';
import { pickAndUploadAvatar } from '../utils/avatar';
import { notify } from '../utils/notify';

const PHONE_RE = /^[0-9+\s().-]{8,20}$/;

function Field({ label, icon, optional, children }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>
        {label} {optional && <Text style={styles.optionalText}>(không bắt buộc)</Text>}
      </Text>
      <View style={styles.inputWrapper}>
        <MaterialIcons name={icon} size={20} color={COLORS.outline} style={styles.inputIcon} />
        {children}
      </View>
    </View>
  );
}

export default function EditProfileScreen({ navigation }) {
  const initial = getCurrentUser() || {};
  const [avatarUrl, setAvatarUrl] = useState(initial.avatarUrl || null);
  const [fullName, setFullName] = useState(initial.fullName || '');
  const [phone, setPhone] = useState(initial.phone || '');
  const [savingInfo, setSavingInfo] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const changeAvatar = async () => {
    if (uploading) return;
    setUploading(true);
    const updated = await pickAndUploadAvatar();
    setUploading(false);
    if (updated?.avatarUrl) setAvatarUrl(updated.avatarUrl);
  };

  const saveInfo = async () => {
    const name = fullName.trim();
    const tel = phone.trim();
    if (!name) {
      notify('Thiếu thông tin', 'Họ và tên không được để trống.');
      return;
    }
    if (name.length > 100) {
      notify('Họ tên quá dài', 'Họ và tên tối đa 100 ký tự.');
      return;
    }
    if (tel && !PHONE_RE.test(tel)) {
      notify('Số điện thoại không hợp lệ', 'Vui lòng nhập 8–20 chữ số.');
      return;
    }
    setSavingInfo(true);
    try {
      await apiUpdateProfile({ fullName: name, phone: tel });
      notify('Đã lưu', 'Thông tin cá nhân đã được cập nhật.');
    } catch (err) {
      notify('Không lưu được', err.message);
    } finally {
      setSavingInfo(false);
    }
  };

  const savePassword = async () => {
    if (!currentPassword || !newPassword) {
      notify('Thiếu thông tin', 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới.');
      return;
    }
    if (newPassword.length < 6) {
      notify('Mật khẩu quá ngắn', 'Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('Không khớp', 'Mật khẩu nhập lại không trùng với mật khẩu mới.');
      return;
    }
    setSavingPassword(true);
    try {
      await apiChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('Đổi mật khẩu thành công', 'Lần đăng nhập sau hãy dùng mật khẩu mới.');
    } catch (err) {
      notify('Không đổi được mật khẩu', err.message);
    } finally {
      setSavingPassword(false);
    }
  };

  const passwordInput = (value, setter, placeholder) => (
    <TextInput
      style={styles.input}
      value={value}
      onChangeText={setter}
      placeholder={placeholder}
      placeholderTextColor={COLORS.outline}
      secureTextEntry={!showPasswords}
      autoCapitalize="none"
      autoCorrect={false}
    />
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <Header title="Tài khoản" showBack onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Ảnh đại diện */}
          <View style={styles.avatarSection}>
            <Touchable style={styles.avatarWrap} onPress={changeAvatar} disabled={uploading}
              accessibilityLabel="Đổi ảnh đại diện">
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
              ) : (
                <View style={[styles.avatarImg, styles.avatarPlaceholder]}>
                  <MaterialIcons name="person" size={44} color={COLORS.primary} />
                </View>
              )}
              <View style={styles.avatarBadge}>
                {uploading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <MaterialIcons name="photo-camera" size={16} color="#fff" />
                )}
              </View>
            </Touchable>
            <Text style={styles.avatarHint}>Chạm để đổi ảnh (JPG, PNG · tối đa 5MB)</Text>
          </View>

          {/* Thông tin cá nhân */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Thông tin cá nhân</Text>
            <Field label="Họ và tên" icon="person-outline">
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={setFullName}
                placeholder="Ví dụ: Nguyễn Văn An"
                placeholderTextColor={COLORS.outline}
                maxLength={100}
              />
            </Field>
            <Field label="Email" icon="mail-outline">
              <Text style={[styles.input, styles.readonly]} numberOfLines={1}>{initial.email}</Text>
            </Field>
            <Field label="Số điện thoại" icon="phone" optional>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="0912 345 678"
                placeholderTextColor={COLORS.outline}
                keyboardType="phone-pad"
                maxLength={20}
              />
            </Field>
            <Touchable style={[styles.primaryButton, savingInfo && styles.disabled]} onPress={saveInfo} disabled={savingInfo}>
              {savingInfo ? <ActivityIndicator color={COLORS.onPrimary} /> : (
                <>
                  <MaterialIcons name="save" size={20} color={COLORS.onPrimary} />
                  <Text style={styles.primaryButtonText}>Lưu thông tin</Text>
                </>
              )}
            </Touchable>
          </View>

          {/* Đổi mật khẩu */}
          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <Text style={styles.cardTitle}>Đổi mật khẩu</Text>
              <Touchable onPress={() => setShowPasswords((v) => !v)} accessibilityLabel="Hiện hoặc ẩn mật khẩu">
                <MaterialIcons name={showPasswords ? 'visibility-off' : 'visibility'} size={20} color={COLORS.outline} />
              </Touchable>
            </View>
            <Field label="Mật khẩu hiện tại" icon="lock-outline">
              {passwordInput(currentPassword, setCurrentPassword, 'Nhập mật khẩu đang dùng')}
            </Field>
            <Field label="Mật khẩu mới" icon="lock">
              {passwordInput(newPassword, setNewPassword, 'Tối thiểu 6 ký tự')}
            </Field>
            <Field label="Nhập lại mật khẩu mới" icon="lock">
              {passwordInput(confirmPassword, setConfirmPassword, 'Nhập lại mật khẩu mới')}
            </Field>
            <Touchable style={[styles.secondaryButton, savingPassword && styles.disabled]} onPress={savePassword}
              disabled={savingPassword}>
              {savingPassword ? <ActivityIndicator color={COLORS.primary} /> : (
                <Text style={styles.secondaryButtonText}>Đổi mật khẩu</Text>
              )}
            </Touchable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  scrollContent: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: SPACING.margin,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xl * 2,
    gap: SPACING.md,
  },
  avatarSection: {
    alignItems: 'center',
    gap: 8,
    marginVertical: SPACING.sm,
  },
  avatarWrap: {
    width: 104,
    height: 104,
  },
  avatarImg: {
    width: 104,
    height: 104,
    borderRadius: 52,
  },
  avatarPlaceholder: {
    backgroundColor: COLORS.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarHint: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
  },
  card: {
    ...SURFACES.card,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  field: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.onSurface,
  },
  optionalText: {
    fontSize: 12,
    fontWeight: '400',
    color: COLORS.outline,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.surfaceContainerHighest,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceContainerLow,
    paddingHorizontal: SPACING.md,
    minHeight: 56,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: COLORS.onSurface,
    minHeight: TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  readonly: {
    color: COLORS.onSurfaceVariant,
  },
  primaryButton: {
    marginTop: SPACING.xs,
    height: 48,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.onPrimary,
  },
  secondaryButton: {
    marginTop: SPACING.xs,
    height: 48,
    borderRadius: RADIUS.lg,
    borderWidth: 2,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
  },
  disabled: {
    opacity: 0.7,
  },
});

import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, TYPOGRAPHY, TOUCH_TARGET, CONTENT_MAX_WIDTH } from '../constants/theme';
import { notify } from '../utils/notify';
import { apiLogin } from '../api/apiClient';
import Touchable from '../components/Touchable';
import FormField from '../components/FormField';
import ActionButton from '../components/ActionButton';

export default function LoginScreen({ navigation }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      notify('Thông báo', 'Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    try {
      setLoading(true);
      await apiLogin(identifier.trim(), password);
      // Chuyển hướng sang màn hình Trang chủ (MainTabs)
      navigation.replace('MainTabs');
    } catch (err) {
      notify('Đăng nhập thất bại', err.message || 'Email hoặc mật khẩu không chính xác.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.surfaceContainerLowest }} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: COLORS.surfaceContainerLowest }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.topBar}>
          {navigation.canGoBack() && (
            <Touchable style={styles.backButton} onPress={() => navigation.goBack()}
              activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Quay lại">
              <MaterialIcons name="arrow-back" size={24} color={COLORS.onSurface} />
            </Touchable>
          )}
          <Text style={styles.topTitle}>Ký Hiệu Việt</Text>
        </View>

        <View style={styles.intro}>
          <Text style={styles.welcomeHeading}>Đăng nhập</Text>
          <Text style={styles.welcomeDesc}>Tiếp tục học ngôn ngữ ký hiệu Việt Nam.</Text>
        </View>

        {/* Input Form */}
        <View>
          {/* Identity input */}
          <FormField
            label="Email hoặc Số điện thoại"
            icon="mail-outline"
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="vidu@domain.com hoặc 09..."
            keyboardType="email-address"
            autoCapitalize="none"
          />

          {/* Password input */}
          <FormField
            label="Mật khẩu"
            icon="lock-outline"
            value={password}
            onChangeText={setPassword}
            placeholder="Nhập mật khẩu của bạn"
            secure
          />

          {/* Options Row */}
          <View style={styles.optionsRow}>
            <Touchable
              style={styles.rememberRow}
              onPress={() => setRememberMe(!rememberMe)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
              accessibilityLabel="Ghi nhớ tôi"
              accessibilityState={{ checked: rememberMe }}
            >
              <MaterialIcons
                name={rememberMe ? 'check-box' : 'check-box-outline-blank'}
                size={20}
                color={rememberMe ? COLORS.primary : COLORS.outline}
              />
              <Text style={styles.rememberText}>Ghi nhớ tôi</Text>
            </Touchable>

          </View>

          {/* Submit Button */}
          <ActionButton label="Đăng nhập" onPress={handleLogin} loading={loading} icon="arrow-forward" />

        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Chưa có tài khoản? </Text>
          <Touchable onPress={() => navigation.navigate('Register')} style={styles.footerLink}
            accessibilityRole="button" accessibilityLabel="Đăng ký ngay">
            <Text style={styles.registerLink}>Đăng ký ngay</Text>
          </Touchable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.margin,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xxxl,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  topBar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  backButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceContainerLow,
  },
  topTitle: {
    ...TYPOGRAPHY.label,
    color: COLORS.primary,
  },
  intro: { marginBottom: SPACING.xxl },
  welcomeHeading: {
    ...TYPOGRAPHY.screenTitle,
    color: COLORS.onSurface,
  },
  welcomeDesc: {
    ...TYPOGRAPHY.body,
    color: COLORS.onSurfaceVariant,
    marginTop: SPACING.sm,
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginVertical: 4,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
  },
  rememberText: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    marginTop: SPACING.xl,
  },
  footerText: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
  },
  registerLink: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
  footerLink: { minHeight: 44, justifyContent: 'center' },
});

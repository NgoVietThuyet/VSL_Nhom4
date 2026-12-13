import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, TYPOGRAPHY, TOUCH_TARGET } from '../constants/theme';
import Touchable from './Touchable';

export default function Header({
  title,
  showBack = false,
  onBack,
  rightComponent,
  subtitle,
}) {
  return (
    <View style={styles.container}>
      <View style={styles.leftRow}>
        {showBack ? (
          <Touchable
            style={styles.backButton}
            onPress={onBack}
            activeOpacity={0.7}
          >
            <MaterialIcons name="arrow-back" size={24} color={COLORS.onSurface} />
          </Touchable>
        ) : (
          <View style={styles.logoBadge}>
            <MaterialIcons name="sign-language" size={20} color={COLORS.onPrimary} />
          </View>
        )}
      </View>

      <View style={styles.centerCol}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle && (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>

      <View style={styles.rightRow}>
        {rightComponent ? rightComponent : <View style={{ width: 40 }} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 60,
    backgroundColor: COLORS.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.margin,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.outlineVariant,
    paddingVertical: SPACING.xs,
  },
  leftRow: {
    width: TOUCH_TARGET,
    alignItems: 'flex-start',
  },
  backButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceContainerLow,
  },
  logoBadge: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xs,
  },
  title: {
    ...TYPOGRAPHY.section,
    color: COLORS.onSurface,
    textAlign: 'center',
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.onSurfaceVariant,
    marginTop: 2,
    textAlign: 'center',
  },
  rightRow: {
    width: TOUCH_TARGET,
    alignItems: 'flex-end',
  },
});

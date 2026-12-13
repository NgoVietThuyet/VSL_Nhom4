import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/theme';

// Native builds: realtime in-app recognition needs a dev build with a frame processor; web only for now.
export const LABEL_TEXT = {};
export function labelForWord() { return null; }

export default function LiveRecognizer() {
  return (
    <View style={styles.root}>
      <Text style={styles.text}>Nhận diện trực tiếp hiện chỉ có trên bản web.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { padding: SPACING.xl },
  text: { ...TYPOGRAPHY.body, color: COLORS.inverseOnSurface },
});

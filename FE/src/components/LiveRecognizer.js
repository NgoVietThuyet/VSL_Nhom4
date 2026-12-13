import React from 'react';
import { View, Text } from 'react-native';

// Native builds: realtime in-app recognition needs a dev build with a frame processor; web only for now.
export const LABEL_TEXT = {};
export function labelForWord() { return null; }

export default function LiveRecognizer() {
  return (
    <View style={{ padding: 20 }}>
      <Text style={{ color: '#fff' }}>Nhận diện trực tiếp hiện chỉ có trên bản web.</Text>
    </View>
  );
}

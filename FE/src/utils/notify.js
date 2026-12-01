import { Alert, Platform } from 'react-native';

// Alert.alert is a no-op on react-native-web, so failures were silent in the browser.
export function notify(title, message = '') {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}

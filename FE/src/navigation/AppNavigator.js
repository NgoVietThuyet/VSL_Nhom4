import React, { useEffect } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialIcons } from '@expo/vector-icons';
import { PlatformPressable } from '@react-navigation/elements';
import { COLORS, SHADOWS } from '../constants/theme';
import { FEATURES } from '../constants/features';
import { feedback } from '../utils/feedback';
import { getAuthToken, setUnauthorizedHandler } from '../api/apiClient';
import { navigationRef, resetToLogin } from './navigationRef';

// Screens
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import HomeScreen from '../screens/HomeScreen';
import TopicsScreen from '../screens/TopicsScreen';
import TopicDetailScreen from '../screens/TopicDetailScreen';
import LessonDetailScreen from '../screens/LessonDetailScreen';
import SignDetailScreen from '../screens/SignDetailScreen';
import AICameraScreen from '../screens/AICameraScreen';
import QuizScreen from '../screens/QuizScreen';
import ProfileScreen from '../screens/ProfileScreen';
import EditProfileScreen from '../screens/EditProfileScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

// Không có chế độ khách: chưa đăng nhập (hoặc phiên hết hạn) -> đưa về màn Đăng nhập
function RedirectToLogin() {
  useEffect(() => {
    resetToLogin();
  }, []);
  return null;
}

function requireAuth(Screen) {
  function Protected(props) {
    return getAuthToken() ? <Screen {...props} /> : <RedirectToLogin />;
  }
  Protected.displayName = `RequireAuth(${Screen.displayName || Screen.name || 'Screen'})`;
  return Protected;
}

// Nút tab: có hiệu ứng hover (web) và rung nhẹ khi chuyển tab (điện thoại)
function TabBarButton(props) {
  return (
    <PlatformPressable
      {...props}
      hoverEffect={{ color: COLORS.primary, hoverOpacity: 0.1, activeOpacity: 0.2 }}
      onPress={(e) => {
        feedback.tap();
        if (props.onPress) props.onPress(e);
      }}
    />
  );
}

function MainTabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.outline,
        tabBarStyle: {
          backgroundColor: COLORS.surfaceContainerLowest,
          borderTopColor: COLORS.surfaceContainerHigh,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: Platform.OS === 'ios' ? 84 : 64,
          paddingBottom: Platform.OS === 'ios' ? 24 : 10,
          paddingTop: 8,
          ...SHADOWS.md,
        },
        tabBarButton: (props) => <TabBarButton {...props} />,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarLabel: 'Trang chủ',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="home" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Topics"
        component={TopicsScreen}
        options={{
          tabBarLabel: 'Chủ đề',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="category" size={size} color={color} />
          ),
        }}
      />
      {FEATURES.aiCamera && (
        <Tab.Screen
          name="AICameraTab"
          component={AICameraScreen}
          options={{
            tabBarLabel: 'Luyện AI',
            tabBarIcon: ({ color, size }) => (
              <View style={styles.cameraTabBadge}>
                <MaterialIcons name="photo-camera-front" size={22} color={COLORS.onPrimary} />
              </View>
            ),
          }}
        />
      )}
      <Tab.Screen
        name="QuizTab"
        component={QuizScreen}
        options={{
          tabBarLabel: 'Quiz',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="psychology" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Cá nhân',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="person" size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

const ProtectedMainTabs = requireAuth(MainTabNavigator);
const ProtectedTopicDetail = requireAuth(TopicDetailScreen);
const ProtectedLessonDetail = requireAuth(LessonDetailScreen);
const ProtectedSignDetail = requireAuth(SignDetailScreen);
const ProtectedAICamera = requireAuth(AICameraScreen);
const ProtectedQuiz = requireAuth(QuizScreen);
const ProtectedEditProfile = requireAuth(EditProfileScreen);

export default function AppNavigator() {
  // Backend trả 401 cho một request có token -> phiên hết hạn, quay về Đăng nhập
  useEffect(() => {
    setUnauthorizedHandler(resetToLogin);
    return () => setUnauthorizedHandler(null);
  }, []);

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        initialRouteName="Login"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="MainTabs" component={ProtectedMainTabs} />
        <Stack.Screen name="TopicDetail" component={ProtectedTopicDetail} />
        <Stack.Screen name="LessonDetail" component={ProtectedLessonDetail} />
        <Stack.Screen name="SignDetail" component={ProtectedSignDetail} />
        <Stack.Screen
          name="AICamera"
          component={ProtectedAICamera}
          options={{ animation: 'fade' }}
        />
        <Stack.Screen name="Quiz" component={ProtectedQuiz} />
        <Stack.Screen name="EditProfile" component={ProtectedEditProfile} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  cameraTabBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    ...SHADOWS.sm,
  },
});

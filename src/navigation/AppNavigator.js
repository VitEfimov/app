import React, { useEffect, useMemo, useRef } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
export const navigationRef = createNavigationContainerRef();
import { useSelector } from 'react-redux';
import { Keyboard, Platform, StatusBar, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import BoardScreen from '../screens/BoardScreen';
import CalendarScreen from '../screens/CalendarScreen';
import SettingsScreen from '../screens/SettingsScreen';
import LoginScreen from '../screens/LoginScreen';
import DevLogsScreen from '../screens/DevLogsScreen';
import BottomMenu from '../components/BottomMenu';
import { closeOpenSwipeableRow } from '../components/TaskRow';
import { useTheme } from '../styles/ThemeContext';
import { HapticHelper } from '../utils/hapticHelper';
import {
  MAIN_TAB_ORDER,
  shouldAllowTabSwipe,
  resolveTabSwipeTarget,
} from '../utils/tabSwipeCoordinator';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function SwipeableTabWrapper({ tabName, navigation, children }) {
  const isKeyboardVisibleRef = useRef(false);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      isKeyboardVisibleRef.current = true;
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      isKeyboardVisibleRef.current = false;
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const panGesture = useMemo(() => {
    return Gesture.Pan()
      .runOnJS(true)
      .activeOffsetX([-32, 32])
      .failOffsetY([-18, 18])
      .onEnd((e) => {
        if (!shouldAllowTabSwipe({ isKeyboardVisible: isKeyboardVisibleRef.current })) {
          return;
        }
        const targetTab = resolveTabSwipeTarget(
          tabName,
          e.translationX,
          e.translationY,
          e.velocityX,
          MAIN_TAB_ORDER
        );
        if (targetTab) {
          closeOpenSwipeableRow?.();
          HapticHelper.selection();
          navigation.navigate(targetTab);
        }
      });
  }, [tabName, navigation]);

  return (
    <GestureDetector gesture={panGesture}>
      <View style={{ flex: 1 }}>{children}</View>
    </GestureDetector>
  );
}

function makeSwipeTabScreen(Component, tabName) {
  return function SwipeTabScreen(props) {
    return (
      <SwipeableTabWrapper tabName={tabName} navigation={props.navigation}>
        <Component {...props} />
      </SwipeableTabWrapper>
    );
  };
}

const SwipeBoardScreen = makeSwipeTabScreen(BoardScreen, 'Board');
const SwipeCalendarScreen = makeSwipeTabScreen(CalendarScreen, 'Calendar');
const SwipeSettingsScreen = makeSwipeTabScreen(SettingsScreen, 'Settings');

function MainTabs() {
  const { colors } = useTheme();
  return (
    <Tab.Navigator
      tabBar={(props) => <BottomMenu {...props} />}
      detachInactiveScreens={false}
      sceneContainerStyle={{ backgroundColor: colors.bgMain }}
      screenOptions={{
        headerShown: false,
      }}
      initialRouteName="Board"
    >
      <Tab.Screen name="Board" component={SwipeBoardScreen} />
      <Tab.Screen name="Calendar" component={SwipeCalendarScreen} />
      <Tab.Screen name="Settings" component={SwipeSettingsScreen} />
    </Tab.Navigator>
  );
}

function MainStack() {
  const { colors } = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: Platform.OS === 'android' ? 'none' : 'fade',
        contentStyle: Platform.OS === 'web'
          ? { flex: 1, height: '100%', overflow: 'hidden', backgroundColor: colors.bgMain }
          : { flex: 1, backgroundColor: colors.bgMain },
      }}
    >
      <Stack.Screen name="MainTabs" component={MainTabs} />
      <Stack.Screen name="DevLogs" component={DevLogsScreen} />
    </Stack.Navigator>
  );
}

const linking = {
  prefixes: ['taskflow://', 'taskmanager://', 'taskcalendar://', 'com.vitvalef.app://'],
  config: {
    screens: {
      MainTabs: {
        screens: {
          Board: 'board',
          Calendar: 'calendar',
          Settings: 'settings',
        },
      },
      Login: 'login',
    },
  },
};

export default function AppNavigator() {
  const { isAuthenticated, isGuest } = useSelector((state) => state.userReducer);
  const { colors, isDark } = useTheme();

  const MyTheme = {
    dark: isDark,
    colors: {
      primary: colors.primary,
      background: colors.bgMain,
      card: colors.bgCard,
      text: colors.textPrimary,
      border: colors.borderColor,
      notification: colors.primary,
    },
  };

  return (
    <NavigationContainer ref={navigationRef} theme={MyTheme} linking={linking}>
      <StatusBar 
        backgroundColor={colors.bgMain} 
        barStyle={isDark ? 'light-content' : 'dark-content'} 
      />
      <MainStack />
      {!(isAuthenticated || isGuest) && (
        <View style={{ display: 'none' }}>
          <LoginScreen />
        </View>
      )}
    </NavigationContainer>
  );
}

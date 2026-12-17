import { createSlice } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';

const initialState = {
  isPremium: true,
  purchaseStatus: 'active',
  premiumFeatures: [
    'recurringTasks',
    'alarmMode',
    'photoAttachments',
    'pomodoroAccess',
    'advancedStatistics',
    'premiumThemes',
    'cloudSync',
    'androidAuto',
    'escalatingReminders',
    'nagMode',
    'boardAutomations',
    'multipleReminders'
  ]
};

const entitlementSlice = createSlice({
  name: 'entitlement',
  initialState,
  reducers: {
    hydrateEntitlementState: (state, action) => {
      return { ...state, ...action.payload, isPremium: true, purchaseStatus: 'active' };
    },
    setPremiumStatus: (state, action) => {
      state.isPremium = action.payload;
      state.purchaseStatus = action.payload ? 'active' : 'free';
      AsyncStorage.setItem('entitlement', JSON.stringify(state));
    },
    toggleDevPremium: (state) => {
      state.isPremium = !state.isPremium;
      state.purchaseStatus = state.isPremium ? 'active' : 'free';
      AsyncStorage.setItem('entitlement', JSON.stringify(state));
    }
  }
});

export const { setPremiumStatus, toggleDevPremium, hydrateEntitlementState } = entitlementSlice.actions;

export default entitlementSlice.reducer;

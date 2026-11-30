import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Modal as RNModal, StyleSheet, ScrollView, TextInput, Pressable, Keyboard } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const IconChevronDown = ({ color }) => (
  <Svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M6 9l6 6 6-6" />
  </Svg>
);

const CustomDropdown = ({ 
  label, 
  value, 
  options, 
  onSelect, 
  colors,
  layout = 'vertical', // 'vertical' or 'horizontal'
  customBtnStyle = {},
  searchable = false,
  searchPlaceholder = 'Search...',
  leftIcon = null
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Normalize options to handle both strings and {label, value} objects
  const normalizedOptions = options.map(opt => 
    typeof opt === 'string' ? { label: opt, value: opt } : opt
  );
  
  const visibleOptions = normalizedOptions.filter(o => !o.hidden && o.style?.display !== 'none' && o.display !== 'none');

  const filteredOptions = searchable && searchQuery 
    ? visibleOptions.filter(o => o.label.toLowerCase().includes(searchQuery.toLowerCase()))
    : visibleOptions;
  
  const selectedLabel = normalizedOptions.find(o => o.value === value)?.label || value;

  const isHorizontal = layout === 'horizontal';
  
  const labelComponent = label ? (
    <View style={isHorizontal ? { flex: 1, marginRight: 10 } : null}>
      <Text 
        numberOfLines={isHorizontal ? undefined : 1}
        adjustsFontSizeToFit={!isHorizontal}
        style={[styles.label, isHorizontal ? styles.horizontalLabel : styles.verticalLabel, { color: isHorizontal ? colors.textPrimary : colors.textSecondary }]}
      >
        {label}
      </Text>
    </View>
  ) : null;

  return (
    <View style={[isHorizontal ? styles.horizontalContainer : styles.verticalContainer, { zIndex: 1 }]}>
      {labelComponent}
      
      <View style={isHorizontal ? styles.horizontalWrapper : styles.verticalWrapper}>
        <TouchableOpacity 
          accessible={true} accessibilityRole="button" accessibilityLabel={`${label || 'Select option'}, current value ${selectedLabel}`}
          style={[styles.dropdownBtn, { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.borderColor }, customBtnStyle]} 
          onPress={() => { Keyboard.dismiss(); setIsOpen(true); setSearchQuery(''); }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 8, marginRight: 6 }}>
            {leftIcon}
            <Text style={[styles.dropdownBtnText, { color: colors.textPrimary }]} numberOfLines={1}>
              {selectedLabel}
            </Text>
          </View>
          <IconChevronDown color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
      
      {isOpen && (
        <RNModal visible={true} transparent animationType="fade" onRequestClose={() => setIsOpen(false)}>
          <TouchableOpacity style={styles.dropdownOverlay} activeOpacity={1} onPress={() => setIsOpen(false)}>
            <Pressable onPress={(e) => e?.stopPropagation && e.stopPropagation()}>
              <View style={[styles.modalMenu, { backgroundColor: colors.bgCard, borderColor: colors.borderColor }]}>
                {label && isHorizontal && (
                   <Text style={[styles.modalMenuTitle, { color: colors.textSecondary }]}>{label}</Text>
                )}
                {searchable && (
                  <View style={[styles.searchContainer, { borderBottomColor: colors.borderColor }]}>
                    <TextInput
                      style={[styles.searchInput, { color: colors.textPrimary }]}
                      placeholder={searchPlaceholder}
                      placeholderTextColor={colors.textSecondary}
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                      autoCorrect={false}
                    />
                  </View>
                )}
                <ScrollView style={{ maxHeight: 400 }} keyboardShouldPersistTaps="handled">
                  {filteredOptions.map((opt, idx) => {
                    const isLast = idx === filteredOptions.length - 1;
                    return (
                      <TouchableOpacity 
                        key={opt.value} 
                        accessible={true} accessibilityRole="button" accessibilityLabel={`Select ${opt.label}`}
                        style={[styles.modalMenuItem, { borderBottomColor: colors.borderColor }, isLast && { borderBottomWidth: 0 }]} 
                        onPress={() => { onSelect(opt.value); setIsOpen(false); }}
                      >
                        <Text style={[styles.modalMenuItemText, { 
                          color: opt.value === value ? colors.primary : colors.textPrimary, 
                          fontWeight: opt.value === value ? 'bold' : 'normal' 
                        }]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </Pressable>
          </TouchableOpacity>
        </RNModal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  horizontalContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
  },
  verticalContainer: {
    marginBottom: 0,
  },
  horizontalWrapper: {
    width: '45%',
    position: 'relative',
  },
  verticalWrapper: {
    position: 'relative',
  },
  label: {
    fontWeight: 'bold',
  },
  horizontalLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  verticalLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 6,
    marginTop: 0,
  },
  dropdownBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 15,
    borderRadius: 15, // Using SettingsScreen radius
    borderWidth: 1,
  },
  dropdownBtnText: {
    fontSize: 14,
    flex: 1,
    marginRight: 8,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  dropdownOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalMenu: {
    width: 250,
    borderRadius: 15, // Using SettingsScreen radius
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 5,
  },
  modalMenuTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)',
    textAlign: 'center',
  },
  modalMenuItem: {
    paddingVertical: 14,
    paddingHorizontal: 19,
    borderBottomWidth: 1,
  },
  searchContainer: {
    padding: 10,
    borderBottomWidth: 1,
  },
  searchInput: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.05)',
    fontSize: 14,
  },
  modalMenuItemText: {
    fontSize: 16,
    textAlign: 'center',
    includeFontPadding: false,
  },
});

export default CustomDropdown;

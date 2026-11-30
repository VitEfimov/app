import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Modal from 'react-native-modal';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../styles/ThemeContext';

export default function ConfirmModal({ isVisible, inline = false, title, message, onCancel, onConfirm, confirmText = 'Confirm', cancelText = 'Cancel', isDestructive = false, secondaryIsDestructive = false, hideCancel = false, secondaryConfirmText, onSecondaryConfirm }) {
  const { colors } = useTheme();
  const { t } = useTranslation();

  const resolvedTitle = typeof title === 'string' && title ? (t(title) || title) : title;
  const resolvedMessage = typeof message === 'string' && message ? (t(message) || message) : message;
  const resolvedCancelText = cancelText ? (t(cancelText) || cancelText) : (t('Cancel') || 'Cancel');
  const resolvedConfirmText = confirmText ? (t(confirmText) || confirmText) : (t('Confirm') || 'Confirm');
  const resolvedSecondaryText = secondaryConfirmText ? (t(secondaryConfirmText) || secondaryConfirmText) : secondaryConfirmText;

  const content = (
    <View style={[styles.container, { backgroundColor: colors.bgCard, borderColor: colors.borderColor || 'transparent' }]}>
      <Text testID="confirm_modal_title" style={[styles.title, { color: colors.textPrimary }]}>{resolvedTitle}</Text>
      {resolvedMessage ? <Text style={[styles.message, { color: colors.textSecondary }]}>{resolvedMessage}</Text> : null}

      <View style={styles.actions}>
        {!hideCancel && (
          <TouchableOpacity testID="confirm_modal_cancel" accessible={true} accessibilityRole="button" accessibilityLabel={String(resolvedCancelText)} style={[styles.btn, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderColor, borderWidth: 1 }]} onPress={onCancel}>
            <Text style={[styles.btnText, { color: colors.textPrimary }]}>{resolvedCancelText}</Text>
          </TouchableOpacity>
        )}
        {resolvedSecondaryText && onSecondaryConfirm && (
          <TouchableOpacity testID="confirm_modal_secondary" accessible={true} accessibilityRole="button" accessibilityLabel={String(resolvedSecondaryText)} style={[styles.btn, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderColor, borderWidth: 1 }]} onPress={onSecondaryConfirm}>
            <Text style={[styles.btnText, { color: secondaryIsDestructive ? '#f44336' : colors.textPrimary, fontWeight: 'bold' }]}>{resolvedSecondaryText}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity testID="confirm_modal_submit" accessible={true} accessibilityRole="button" accessibilityLabel={String(resolvedConfirmText)} style={[styles.btn, { backgroundColor: isDestructive ? 'transparent' : colors.primary }]} onPress={onConfirm}>
          <Text style={[styles.btnText, { color: isDestructive ? '#f44336' : colors.textInverse, fontWeight: 'bold' }]}>{resolvedConfirmText}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  if (inline) {
    if (!isVisible) return null;
    return (
      <View style={[StyleSheet.absoluteFillObject, styles.inlineOverlay, { zIndex: 999999, elevation: 999999 }]}>
        <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onCancel} />
        {content}
      </View>
    );
  }

  return (
    <Modal 
      isVisible={isVisible} 
      animationIn="fadeIn" 
      animationOut="fadeOut"
      backdropOpacity={0.5}
      onBackdropPress={onCancel}
      accessibilityViewIsModal={true}
      style={{ margin: 20, justifyContent: 'center', alignItems: 'center' }}
    >
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  inlineOverlay: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  container: {
    width: '100%',
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  message: {
    fontSize: 14,
    marginBottom: 20,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 12,
  },
  btn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  btnText: {
    fontSize: 16,
  }
});

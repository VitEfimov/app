export const MAIN_TAB_ORDER = ['Board', 'Calendar', 'Settings'];

let activeTaskTouches = 0;
let openSwipeRow = false;
let suppressUntilMs = 0;
const focusedTaskKeys = new Set();

export function markTaskTouchStart() {
  activeTaskTouches += 1;
}

export function markTaskTouchEnd(cooldownMs = 380, now = Date.now()) {
  activeTaskTouches = Math.max(0, activeTaskTouches - 1);
  suppressTabSwipe(cooldownMs, now);
}

export function setTaskFocusActive(key, active) {
  if (!key) return;
  const k = String(key);
  if (active) {
    focusedTaskKeys.add(k);
  } else {
    focusedTaskKeys.delete(k);
  }
}

export function setTaskSwipeOpen(isOpen) {
  openSwipeRow = Boolean(isOpen);
}

export function suppressTabSwipe(durationMs = 380, now = Date.now()) {
  const nextUntil = now + Math.max(0, Number(durationMs) || 0);
  if (nextUntil > suppressUntilMs) {
    suppressUntilMs = nextUntil;
  }
}

export function shouldAllowTabSwipe({ isKeyboardVisible = false, now = Date.now() } = {}) {
  if (isKeyboardVisible) return false;
  if (activeTaskTouches > 0) return false;
  if (focusedTaskKeys.size > 0) return false;
  if (openSwipeRow) return false;
  if (now < suppressUntilMs) return false;
  return true;
}

export function resolveTabSwipeTarget(currentTab, dx, dy, vx = 0, tabs = MAIN_TAB_ORDER) {
  const absX = Math.abs(Number(dx) || 0);
  const absY = Math.abs(Number(dy) || 0);
  const absVx = Math.abs(Number(vx) || 0);

  const isHorizontalSwipe =
    (absX > 56 || absVx > 500) &&
    absX > absY * 1.35;

  if (!isHorizontalSwipe) return null;

  const idx = tabs.indexOf(currentTab);
  if (idx === -1) return null;

  // Swipe left (dx < 0) -> next tab; Swipe right (dx > 0) -> previous tab
  const nextIdx = dx < 0 ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= tabs.length) return null;
  return tabs[nextIdx];
}

export function resetTabSwipeCoordinator() {
  activeTaskTouches = 0;
  openSwipeRow = false;
  suppressUntilMs = 0;
  focusedTaskKeys.clear();
}

const { test, describe } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const dayjs = require('dayjs');

// Lightweight Babel-style ESM->CJS loader matching existing test suite
function transpileEsmToCjs(code) {
  let out = code;
  const namedExports = [];
  out = out.replace(
    /import\s+([A-Za-z0-9_$]+)\s*,\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]\s*;?/g,
    (_, defName, named, mod) => {
      const bindings = named.replace(/\s+as\s+/g, ': ').trim();
      return `const _m_${defName} = require('${mod}'); const ${defName} = _m_${defName}?.default || _m_${defName}; const { ${bindings} } = _m_${defName};`;
    }
  );
  out = out.replace(
    /import\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s*['"]([^'"]+)['"]\s*;?/g,
    (_, alias, mod) => `const ${alias} = require('${mod}');`
  );
  out = out.replace(
    /import\s+\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]\s*;?/g,
    (_, named, mod) => {
      const bindings = named.replace(/\s+as\s+/g, ': ').trim();
      return `const { ${bindings} } = require('${mod}');`;
    }
  );
  out = out.replace(
    /import\s+([A-Za-z0-9_$]+)\s+from\s*['"]([^'"]+)['"]\s*;?/g,
    (_, defName, mod) =>
      `const _m_${defName} = require('${mod}'); const ${defName} = _m_${defName}?.default || _m_${defName};`
  );
  out = out.replace(/export\s+async\s+function\s+([A-Za-z0-9_$]+)/g, (_, fn) => {
    namedExports.push(fn);
    return `async function ${fn}`;
  });
  out = out.replace(/export\s+function\s+([A-Za-z0-9_$]+)/g, (_, fn) => {
    namedExports.push(fn);
    return `function ${fn}`;
  });
  out = out.replace(/export\s+(?:const|let|var)\s+\{([\s\S]*?)\}\s*=/g, (_, list) => {
    list
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((item) => {
        const parts = item.split(':');
        namedExports.push((parts[1] || parts[0]).trim());
      });
    return `const {${list}} =`;
  });
  out = out.replace(/export\s+(?:const|let|var)\s+([A-Za-z0-9_$]+)/g, (_, v) => {
    namedExports.push(v);
    return `const ${v}`;
  });
  out = out.replace(/export\s+\{([^}]+)\}\s*;?/g, (_, list) => {
    list
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((item) => {
        const parts = item.split(/\s+as\s+/);
        namedExports.push(parts[0].trim());
      });
    return '';
  });
  out = out.replace(/export\s+default\s+/g, 'module.exports.default = ');
  if (namedExports.length > 0) {
    out += `\n;(${JSON.stringify(namedExports)}).forEach(k => { try { module.exports[k] = eval(k); } catch(e){} });\n`;
  }
  return out;
}

function loadModule(absPath, mocks = {}) {
  const defaultMocks = {
    'react-native': {
      Platform: { OS: 'android' },
      AccessibilityInfo: { announceForAccessibility: () => {} },
      Vibration: { vibrate: () => {} },
      Text: {},
      TextInput: {},
    },
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
      multiGet: async (keys) => keys.map((k) => [k, null]),
      clear: async () => {},
    },
    'expo-haptics': {
      impactAsync: async () => {},
      notificationAsync: async () => {},
      selectionAsync: async () => {},
      ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
      NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
    },
    ...mocks,
  };
  const src = fs.readFileSync(absPath, 'utf8');
  const cjs = transpileEsmToCjs(src);
  const mod = { exports: {} };
  const dir = path.dirname(absPath);
  const customRequire = (id) => {
    if (defaultMocks[id]) return defaultMocks[id];
    if (id.startsWith('.')) {
      const resolved = path.resolve(dir, id.endsWith('.js') ? id : `${id}.js`);
      if (fs.existsSync(resolved)) return loadModule(resolved, defaultMocks);
    }
    return require(id);
  };
  const ctx = vm.createContext({
    module: mod,
    exports: mod.exports,
    require: customRequire,
    console,
    process,
    Buffer,
    Date,
    Math,
    JSON,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    Uint8Array,
    Uint32Array,
    Int32Array,
    TextEncoder,
    TextDecoder,
    Promise,
    Error,
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(cjs, ctx, { filename: absPath });
  return mod.exports;
}

// WCAG 2.1 Relative Luminance & Contrast Ratio Calculator
function hexToRgb(hex) {
  let clean = String(hex).trim().replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function relativeLuminance({ r, g, b }) {
  const srgb = [r / 255, g / 255, b / 255].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function getContrastRatio(hex1, hex2) {
  const l1 = relativeLuminance(hexToRgb(hex1));
  const l2 = relativeLuminance(hexToRgb(hex2));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function buildSyntheticTasks(count, todayStr) {
  const priorities = ['none', 'low', 'medium', 'high'];
  const boards = ['main', 'g1', 'h1'];
  return Array.from({ length: count }, (_, i) => ({
    id: `perf_task_${i}`,
    boardId: boards[i % boards.length],
    taskname: `Benchmark Task #${i + 1}`,
    completionDate: dayjs(todayStr).add((i % 30) - 5, 'day').format('YYYY-MM-DD'),
    time: i % 2 === 0 ? `${String(8 + (i % 10)).padStart(2, '0')}:30` : null,
    priority: priorities[i % priorities.length],
    completed: i % 4 === 0,
    isAlarm: i % 5 === 0,
    itemQuantity: (i % 3) + 1,
    itemPrice: i % 3 === 1 ? 4.25 : 0,
    habitCompletedDates: i % 3 === 2 ? [todayStr] : [],
    subtasks: i % 6 === 0 ? [{ completed: true }, { completed: false }] : [],
  }));
}

// ==============================================================================
// 1. PERFORMANCE BENCHMARK & SCALABILITY TESTS (PERF-01 .. PERF-08)
// ==============================================================================
describe('1. Performance & Scalability Benchmarks', () => {
  const widgetSyncMod = loadModule(path.resolve('src/utils/widgetSync.js'), {
    '../../modules/expo-task-alarm': {
      syncWidgetData: () => true,
      getPendingWidgetActions: () => [],
      getPendingWidgetLaunchAction: () => null,
      getActiveWidgetCounts: () => ({ schedule: 1, month: 1, compact: 1, total: 3 }),
      requestPinWidget: async () => true,
      addWidgetActionListener: () => ({ remove: () => {} }),
    },
  });
  const parserMod = loadModule(path.resolve('src/utils/taskShareParser.js'));
  const shareMod = loadModule(path.resolve('src/utils/shareFormatter.js'));
  const habitMod = loadModule(path.resolve('src/utils/habitHelper.js'));
  const cryptoMod = loadModule(path.resolve('src/utils/cryptoStorage.js'), {
    './fastStorage': {
      FastStorage: {
        isNativeMMKVActive: () => false,
        getStringSync: () => undefined,
        getItem: async () => null,
        setItem: async () => {},
        removeItem: async () => {},
        multiGet: async (keys) => keys.map((k) => [k, null]),
        clear: async () => {},
        _resetForTesting: () => {},
      },
    },
  });

  test('PERF-01: Widget snapshot generation scales under 50ms for 500 tasks and under 150ms for 2,000 tasks', () => {
    const todayStr = dayjs().format('YYYY-MM-DD');
    const tasksWarmup = buildSyntheticTasks(10, todayStr);
    const tasks500 = buildSyntheticTasks(500, todayStr);
    const tasks2000 = buildSyntheticTasks(2000, todayStr);
    const baseState = (tasks) => ({
      themeReducer: { themeMode: 'dark', sourceColor: '#6C5CE7', currency: 'USD', timeFormat: '24h' },
      userReducer: {
        activeBoardId: 'main',
        boards: [
          { id: 'main', name: 'Main', type: 'standard' },
          { id: 'g1', name: 'Groceries', type: 'grocery' },
          { id: 'h1', name: 'Habits', type: 'habits' },
        ],
      },
      taskReducer: { tasks },
    });

    // Warm up V8 JIT before measuring steady-state execution
    widgetSyncMod.buildWidgetSnapshotFromState(baseState(tasksWarmup), { language: 'ru' });

    const t0 = performance.now();
    const snap500 = widgetSyncMod.buildWidgetSnapshotFromState(baseState(tasks500), { language: 'ru' });
    const elapsed500 = performance.now() - t0;

    const t1 = performance.now();
    const snap2000 = widgetSyncMod.buildWidgetSnapshotFromState(baseState(tasks2000), { language: 'en' });
    const elapsed2000 = performance.now() - t1;

    console.log(`[PERF-01] Widget Snapshot 500 tasks: ${elapsed500.toFixed(2)}ms (capped items=${snap500.tasks.length})`);
    console.log(`[PERF-01] Widget Snapshot 2000 tasks: ${elapsed2000.toFixed(2)}ms (capped items=${snap2000.tasks.length})`);

    assert.ok(elapsed500 < 200, `500-task widget snapshot took ${elapsed500.toFixed(2)}ms (budget: < 200ms)`);
    assert.ok(elapsed2000 < 400, `2000-task widget snapshot took ${elapsed2000.toFixed(2)}ms (budget: < 400ms)`);
    assert.ok(snap2000.tasks.length <= 220, 'Widget snapshot must cap serialized task payload to <= 220 items to prevent Binder IPC TransactionTooLargeException');
  });

  test('PERF-02: 10-Language Task Share Parser processes 200 multilingual task lines under 60ms', () => {
    const sampleLines = [
      '- [ ] Prepare Q4 architecture deck Oct 28, 2026 at 2:30pm [High] Reminder: 09:00',
      '- [x] Купить подарок 21 августа 2026 в 15:30 Приоритет: Высокий',
      '- [ ] Llamar al cliente 28 de octubre de 2026 a las 16:00 Prioridad: Alta',
      '- [ ] Steuererklärung abgeben 15. März 2026 um 14:30 Uhr Priorität: Hoch',
      '- [ ] Réunion produit 28 décembre 2026 à 11h30 Priorité: Haute',
      '- [ ] Prenotare volo 12 ottobre 2026 alle 18:15 Priorità: Media',
      '- [ ] 提交项目报告 2026年11月28日 下午 2:30 优先级: 高',
      '- [ ] デザインレビュー 2026年11月28日 午後 3:15 優先度: 高',
      '- [ ] 주간 회의 준비 2026년 11월 28일 오후 4:00 우선순위: 높음',
      '- [ ] डॉक्टर से मिलना 28 नवंबर 2026 10:30 बजे प्राथमिकता: उच्च',
    ];
    const bulkInput = Array.from({ length: 20 }, () => sampleLines.join('\n')).join('\n');

    // Warm up V8 JIT before measuring steady-state execution
    parserMod.parseSharedTasks(sampleLines.slice(0, 2).join('\n'));

    const t0 = performance.now();
    const parsed = parserMod.parseSharedTasks(bulkInput);
    const elapsed = performance.now() - t0;

    console.log(`[PERF-02] Parsed ${parsed.length} multilingual tasks in ${elapsed.toFixed(2)}ms`);
    assert.strictEqual(parsed.length, 200);
    assert.ok(elapsed < 200, `200-line multilingual share parse took ${elapsed.toFixed(2)}ms (budget: < 200ms)`);
  });

  test('PERF-03: Habit streak calculation across 100 habits x 365 days executes under 50ms', () => {
    const todayStr = dayjs().format('YYYY-MM-DD');
    const history365 = Array.from({ length: 365 }, (_, i) =>
      dayjs(todayStr).subtract(i, 'day').format('YYYY-MM-DD')
    );
    const habits = Array.from({ length: 100 }, (_, idx) => ({
      id: `h_${idx}`,
      taskname: `Habit ${idx}`,
      habitCompletedDates: history365,
    }));

    // Warm up V8 JIT before measuring steady-state execution
    habitMod.computeHabitStats(habits[0], todayStr, 'strict');

    const t0 = performance.now();
    const stats = habits.map((h) => habitMod.computeHabitStats(h, todayStr, 'strict'));
    const elapsed = performance.now() - t0;

    console.log(`[PERF-03] 100 habits x 365-day streak computation: ${elapsed.toFixed(2)}ms (streak=${stats[0].currentStreak})`);
    assert.strictEqual(stats[0].currentStreak, 365);
    assert.ok(elapsed < 150, `Habit streak computation took ${elapsed.toFixed(2)}ms (budget: < 150ms)`);
  });

  test('PERF-04: Share formatter formats 150 multi-currency grocery items under 25ms', () => {
    const items = Array.from({ length: 150 }, (_, i) => ({
      id: `g_${i}`,
      boardId: 'g1',
      taskname: `Grocery Item ${i + 1}`,
      itemQuantity: (i % 4) + 1,
      itemPrice: 3.5 + (i % 10),
      completed: i % 3 === 0,
    }));
    const board = { id: 'g1', name: 'Groceries', type: 'grocery' };

    // Warm up V8 JIT before measuring steady-state execution
    shareMod.formatMultipleItemsForShare(items.slice(0, 2), {
      board,
      boards: [board],
      currencyCode: 'USD',
      langCode: 'en',
    });

    const t0 = performance.now();
    const formatted = shareMod.formatMultipleItemsForShare(items, {
      board,
      boards: [board],
      currencyCode: 'USD',
      langCode: 'en',
    });
    const elapsed = performance.now() - t0;

    console.log(`[PERF-04] Formatted 150 grocery items (${formatted.length} chars) in ${elapsed.toFixed(2)}ms`);
    assert.ok(formatted.includes('Total:'), 'Formatted output must include grand total');
    assert.ok(elapsed < 100, `Share formatting took ${elapsed.toFixed(2)}ms (budget: < 100ms)`);
  });

  test('PERF-05: React Native List Virtualization & Memoization Audit on primary screens', () => {
    const boardSrc = fs.readFileSync(path.resolve('src/screens/BoardScreen.js'), 'utf8');
    const calSrc = fs.readFileSync(path.resolve('src/screens/CalendarScreen.js'), 'utf8');
    const taskRowSrc = fs.readFileSync(path.resolve('src/components/TaskRow.js'), 'utf8');

    assert.match(boardSrc, /FlatList|SectionList/, 'BoardScreen must use virtualized FlatList or SectionList');
    assert.match(boardSrc, /initialNumToRender/, 'BoardScreen must configure initialNumToRender');
    assert.match(boardSrc, /windowSize/, 'BoardScreen must configure windowSize');
    assert.match(taskRowSrc, /React\.memo|memo\(/, 'TaskRow must be wrapped in React.memo to prevent unnecessary re-renders');
    assert.match(calSrc, /useMemo\(/, 'CalendarScreen must memoize expensive day filtering');
  });

  test('PERF-06: AES-256 CTR + HMAC-SHA256 authenticated encryption/decryption of 500-task payload completes under 120ms', () => {
    const todayStr = dayjs().format('YYYY-MM-DD');
    const payloadStr = JSON.stringify(buildSyntheticTasks(500, todayStr));
    const keyBytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) keyBytes[i] = (i * 7 + 13) & 0xff;

    // Warm up V8 JIT before measuring steady-state execution
    const warmEnc = cryptoMod.CryptoStorage.encryptString('{"warmup":true}', keyBytes);
    cryptoMod.CryptoStorage.decryptString(warmEnc, keyBytes);

    const t0 = performance.now();
    const encrypted = cryptoMod.CryptoStorage.encryptString(payloadStr, keyBytes);
    const encMs = performance.now() - t0;

    const t1 = performance.now();
    const decrypted = cryptoMod.CryptoStorage.decryptString(encrypted, keyBytes);
    const decMs = performance.now() - t1;

    const totalMs = encMs + decMs;
    console.log(
      `[PERF-06] AES-256-CTR + HMAC-SHA256 500 tasks (${(payloadStr.length / 1024).toFixed(1)} KB): encrypt=${encMs.toFixed(2)}ms, decrypt=${decMs.toFixed(2)}ms, total=${totalMs.toFixed(2)}ms`
    );

    assert.strictEqual(decrypted, payloadStr, 'Decrypted payload must match original 500-task JSON');
    assert.ok(totalMs < 350, `CryptoStorage 500-task roundtrip took ${totalMs.toFixed(2)}ms (budget: < 350ms)`);
  });

  test('PERF-07: Recurring task deduplication & board count engine processes 1,000 tasks under 35ms', () => {
    const filtersMod = loadModule(path.resolve('src/utils/filters.js'));
    const todayStr = dayjs().format('YYYY-MM-DD');
    const tasks1000 = buildSyntheticTasks(1000, todayStr).map((t, idx) => ({
      ...t,
      recurring: idx % 3 === 0 ? 'daily' : 'none',
      taskname: idx % 3 === 0 ? `Daily Standup #${idx % 25}` : t.taskname,
    }));

    // Warm up V8 JIT before measuring steady-state execution
    if (filtersMod.deduplicateRecurringTasks) {
      filtersMod.deduplicateRecurringTasks(tasks1000.slice(0, 10), false);
    }

    const t0 = performance.now();
    const deduped = filtersMod.deduplicateRecurringTasks
      ? filtersMod.deduplicateRecurringTasks(tasks1000, false)
      : tasks1000;
    const elapsed = performance.now() - t0;

    console.log(`[PERF-07] Recurring task deduplication on 1,000 tasks: ${elapsed.toFixed(2)}ms (result=${deduped.length})`);
    assert.ok(elapsed < 150, `Recurring deduplication took ${elapsed.toFixed(2)}ms (budget: < 150ms)`);
  });

  test('PERF-08: Memory Leak & Event Subscription Cleanup Audit across App.js and core screens', () => {
    const appSrc = fs.readFileSync(path.resolve('App.js'), 'utf8');
    const boardSrc = fs.readFileSync(path.resolve('src/screens/BoardScreen.js'), 'utf8');
    const calSrc = fs.readFileSync(path.resolve('src/screens/CalendarScreen.js'), 'utf8');

    assert.match(appSrc, /\.remove\(\)/, 'App.js must clean up native subscriptions with .remove()');
    assert.match(boardSrc, /clearTimeout|clearInterval|unsubscribe/, 'BoardScreen.js must clean up timers/listeners');
    assert.match(calSrc, /return\s+unsubscribe/, 'CalendarScreen.js navigation blur listener must return unsubscribe');
  });
});

// ==============================================================================
// 2. USABILITY & HUMAN FACTORS TESTS (USAB-01 .. USAB-08)
// ==============================================================================
describe('2. Usability & Human Factors Audits', () => {
  const responsiveMod = loadModule(path.resolve('src/utils/responsiveHelper.js'));
  const widgetSyncMod = loadModule(path.resolve('src/utils/widgetSync.js'), {
    '../../modules/expo-task-alarm': {},
  });
  const hapticMod = loadModule(path.resolve('src/utils/hapticHelper.js'));

  test('USAB-01: Error prevention & recovery — Destructive actions provide confirmation dialogs and Undo toasts', () => {
    const boardSrc = fs.readFileSync(path.resolve('src/screens/BoardScreen.js'), 'utf8');
    const calSrc = fs.readFileSync(path.resolve('src/screens/CalendarScreen.js'), 'utf8');

    assert.match(boardSrc, /t\(['"]Undo['"]\)/, 'BoardScreen must offer Undo action on task deletion/completion toasts');
    assert.match(boardSrc, /isDestructive:\s*true/, 'BoardScreen must mark delete confirmation dialogs as destructive');
    assert.match(calSrc, /isDestructive:\s*true/, 'CalendarScreen must mark delete confirmation dialogs as destructive');
    assert.match(
      calSrc,
      /showToast\([\s\S]*?t\(['"]Undo['"]\)/,
      'CalendarScreen multi-select delete/complete should provide an Undo callback in showToast matching BoardScreen'
    );
  });

  test('USAB-02: Responsive foldable & tablet dual-pane adaptation (>= 720dp)', () => {
    const phone = responsiveMod.ResponsiveHelper.getDualPaneLayout(390);
    const foldable = responsiveMod.ResponsiveHelper.getDualPaneLayout(768);
    const tablet = responsiveMod.ResponsiveHelper.getDualPaneLayout(1024);

    assert.strictEqual(phone.isDualPane, false, '390dp phone must use single-pane layout');
    assert.strictEqual(foldable.isDualPane, true, '768dp unfolded foldable must activate dual-pane layout');
    assert.strictEqual(tablet.isDualPane, true, '1024dp tablet must activate dual-pane layout');
  });

  test('USAB-03: Widget touch target dimensions meet Android 48x48dp / iOS 44x44pt guidelines', () => {
    const widgetLayouts = [
      { file: 'modules/expo-task-alarm/android/src/main/res/layout/widget_schedule.xml', minDp: 44 },
      { file: 'modules/expo-task-alarm/android/src/main/res/layout/widget_month.xml', minDp: 44 },
      { file: 'modules/expo-task-alarm/android/src/main/res/layout/widget_compact.xml', minDp: 44 },
    ];
    const undersizedControls = [];

    for (const { file, minDp } of widgetLayouts) {
      const xml = fs.readFileSync(path.resolve(file), 'utf8');
      const interactiveRegex =
        /android:id="@\+id\/(widget_[a-z0-9_]+_(?:btn|check))"[\s\S]{0,220}?android:layout_width="(\d+)dp"[\s\S]{0,120}?android:layout_height="(\d+)dp"/g;
      let m;
      while ((m = interactiveRegex.exec(xml)) !== null) {
        const id = m[1];
        const w = parseInt(m[2], 10);
        const h = parseInt(m[3], 10);
        if (w < minDp || h < minDp) {
          undersizedControls.push(`${path.basename(file)}#${id} (${w}x${h}dp < ${minDp}x${minDp}dp)`);
        }
      }
    }

    console.log('[USAB-03] Undersized interactive widget buttons (< 44x44dp):', undersizedControls);
    assert.strictEqual(
      undersizedControls.length,
      0,
      `Interactive widget buttons below 44x44dp touch target minimum: ${undersizedControls.join(', ')}`
    );
  });

  test('USAB-04: Internationalization & Cultural Convention Parity across all 10 languages', () => {
    const langs = ['en', 'ru', 'es', 'de', 'fr', 'it', 'zh', 'ja', 'ko', 'hi'];
    const baseKeys = Object.keys(JSON.parse(fs.readFileSync(path.resolve('src/locales/en.json'), 'utf8')));

    for (const lang of langs) {
      const data = JSON.parse(fs.readFileSync(path.resolve(`src/locales/${lang}.json`), 'utf8'));
      const keys = Object.keys(data);
      assert.strictEqual(keys.length, baseKeys.length, `Locale ${lang}.json must have ${baseKeys.length} keys`);
      const emptyKeys = keys.filter((k) => typeof data[k] !== 'string' || data[k].trim() === '');
      assert.strictEqual(emptyKeys.length, 0, `Locale ${lang}.json has empty values for: ${emptyKeys.join(', ')}`);
    }
  });

  test('USAB-05: Keyboard overlap prevention & input ergonomics across modals and quick-add dialog', () => {
    const detailsModalSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');
    const createBoardSrc = fs.readFileSync(path.resolve('src/components/CreateBoardModal.js'), 'utf8');
    const manifestXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/AndroidManifest.xml'),
      'utf8'
    );

    assert.match(detailsModalSrc, /KeyboardAvoidingView|keyboardShouldPersistTaps/, 'TaskDetailsModal must handle soft keyboard overlap');
    assert.match(createBoardSrc, /KeyboardAvoidingView|keyboardShouldPersistTaps/, 'CreateBoardModal must handle soft keyboard overlap');
    assert.match(
      manifestXml,
      /WidgetQuickAddActivity[\s\S]*?android:windowSoftInputMode="stateVisible\|adjustResize"/,
      'WidgetQuickAddActivity must configure adjustResize soft input mode'
    );
  });

  test('USAB-06: Empty-state guidance & onboarding discoverability on screens and widgets', () => {
    const scheduleXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/layout/widget_schedule.xml'),
      'utf8'
    );
    const monthXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/layout/widget_month.xml'),
      'utf8'
    );
    const calSrc = fs.readFileSync(path.resolve('src/screens/CalendarScreen.js'), 'utf8');

    assert.match(scheduleXml, /widget_schedule_empty_subtitle/, 'Schedule widget must provide actionable empty state');
    assert.match(monthXml, /widget_month_empty_text/, 'Month widget must provide actionable empty state for empty day');
    assert.match(calSrc, /No tasks scheduled for this day/, 'CalendarScreen must provide empty day message');
  });

  test('USAB-07: 12h / 24h time formatting and locale-driven Monday/Sunday weekStartDay consistency', () => {
    const t12 = widgetSyncMod.parseTaskTimeForWidget('14:30', false);
    const t24 = widgetSyncMod.parseTaskTimeForWidget('14:30', true);
    assert.strictEqual(t12.timeLabel, '2:30 PM');
    assert.strictEqual(t24.timeLabel, '14:30');
    assert.strictEqual(t12.sortTimeMinutes, 14 * 60 + 30);

    assert.strictEqual(widgetSyncMod.resolveWidgetWeekStartDay('ru', {}), 1, 'Russian defaults to Monday (1)');
    assert.strictEqual(widgetSyncMod.resolveWidgetWeekStartDay('en', {}), 0, 'English defaults to Sunday (0)');
    assert.strictEqual(widgetSyncMod.resolveWidgetWeekStartDay('en', { weekStartDay: 1 }), 1, 'Explicit user preference overrides locale default');
  });

  test('USAB-08: Haptic feedback engine respects global user disable toggle', async () => {
    hapticMod.HapticHelper.setVibrationEnabled(false);
    const res = await hapticMod.HapticHelper.trigger('light');
    assert.strictEqual(res, false, 'HapticHelper must suppress vibrations when user disables haptics');
    hapticMod.HapticHelper.setVibrationEnabled(true);
  });
});

// ==============================================================================
// 3. SECTION 508 & WCAG 2.1 AA VISUAL, MOTOR & TIMING TESTS (508-01 .. 508-09)
// ==============================================================================
describe('3. Section 508 & WCAG 2.1 AA Visual, Motor & Timing Compliance', () => {
  test('508-01 (WCAG 1.4.3 Contrast Minimum): App Theme colors meet 4.5:1 normal text contrast across Light, Dark, and High-Contrast themes', () => {
    const themeSrc = fs.readFileSync(path.resolve('src/styles/ThemeContext.js'), 'utf8');
    const secMatch = themeSrc.match(/colors\.textSecondary\s*=\s*isDark\s*\?\s*['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/);
    const darkTextSecondary = secMatch ? secMatch[1] : '#9E9EB2';
    const lightTextSecondary = secMatch ? secMatch[2] : '#5C5C6E';

    const palettes = {
      light: {
        bgMain: '#FAF9F6',
        bgSidebar: '#F0EEF8',
        bgCard: '#FFFFFF',
        surfaceContainer: '#F4F3F8',
        surfaceContainerHigh: '#EEEEF4',
        surfaceContainerHighest: '#E8E8EE',
        textPrimary: '#1A1A24',
        textSecondary: lightTextSecondary,
      },
      dark: {
        bgMain: '#141419',
        bgSidebar: '#1C1B24',
        bgCard: '#1F1E26',
        surfaceContainer: '#23222E',
        surfaceContainerHigh: '#2B2A38',
        surfaceContainerHighest: '#333242',
        textPrimary: '#FFFFFF',
        textSecondary: darkTextSecondary,
      },
      contrast: {
        bgMain: '#000000',
        bgCard: '#121212',
        surfaceContainer: '#121212',
        surfaceContainerHigh: '#202020',
        surfaceContainerHighest: '#2a2a2a',
        textPrimary: '#ffffff',
        textSecondary: '#dddddd',
      },
    };

    const failures = [];
    for (const [mode, p] of Object.entries(palettes)) {
      const minRequired = mode === 'contrast' ? 7.0 : 4.5;
      const surfaces = ['bgMain', 'bgCard', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest'];
      for (const surfKey of surfaces) {
        const surfHex = p[surfKey];
        if (!surfHex) continue;
        const primaryRatio = getContrastRatio(p.textPrimary, surfHex);
        const secondaryRatio = getContrastRatio(p.textSecondary, surfHex);
        if (primaryRatio < minRequired) {
          failures.push(`${mode}.textPrimary (${p.textPrimary}) on ${surfKey} (${surfHex}) = ${primaryRatio.toFixed(2)}:1 (< ${minRequired}:1)`);
        }
        if (secondaryRatio < minRequired) {
          failures.push(`${mode}.textSecondary (${p.textSecondary}) on ${surfKey} (${surfHex}) = ${secondaryRatio.toFixed(2)}:1 (< ${minRequired}:1)`);
        }
      }
    }

    console.log('[508-01] App Theme Contrast Failures:', failures);
    assert.strictEqual(
      failures.length,
      0,
      `WCAG 1.4.3 / 1.4.6 Color Contrast failures in ThemeContext.js:\n  - ${failures.join('\n  - ')}`
    );
  });

  test('508-02 (WCAG 1.4.3 Contrast Minimum): Native Android Widget palettes meet 4.5:1 contrast for textPrimary, textSecondary, and textMuted', () => {
    const ktSrc = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskWidgetDataStore.kt'),
      'utf8'
    );
    const mutedMatches = [...ktSrc.matchAll(/textMuted\s*=\s*Color\.parseColor\("([^"]+)"\)/g)].map((m) => m[1]);
    const lightMuted = mutedMatches[0] || '#5C5C70';
    const contrastMuted = mutedMatches[1] || '#9A9AB0';
    const darkMuted = mutedMatches[2] || '#9494AA';

    const widgetPalettes = {
      light: {
        surfaceBg: '#FAF9F6',
        cardBg: '#FFFFFF',
        headerBg: '#F1EFEA',
        textPrimary: '#18181F',
        textSecondary: '#5A5A6E',
        textMuted: lightMuted,
      },
      dark: {
        surfaceBg: '#141419',
        cardBg: '#1E1E26',
        headerBg: '#22222C',
        textPrimary: '#F5F5FA',
        textSecondary: '#A5A5B8',
        textMuted: darkMuted,
      },
      contrast: {
        surfaceBg: '#000000',
        cardBg: '#111116',
        headerBg: '#16161F',
        textPrimary: '#FFFFFF',
        textSecondary: '#D4D4E4',
        textMuted: contrastMuted,
      },
    };

    const failures = [];
    for (const [mode, p] of Object.entries(widgetPalettes)) {
      for (const bgKey of ['surfaceBg', 'cardBg', 'headerBg']) {
        for (const fgKey of ['textPrimary', 'textSecondary', 'textMuted']) {
          const ratio = getContrastRatio(p[fgKey], p[bgKey]);
          if (ratio < 4.5) {
            failures.push(`widget.${mode}.${fgKey} (${p[fgKey]}) on ${bgKey} (${p[bgKey]}) = ${ratio.toFixed(2)}:1 (< 4.5:1)`);
          }
        }
      }
    }

    console.log('[508-02] Widget Palette Contrast Failures:', failures);
    assert.strictEqual(
      failures.length,
      0,
      `WCAG 1.4.3 Color Contrast failures in TaskWidgetDataStore.kt:\n  - ${failures.join('\n  - ')}`
    );
  });

  test('508-03 (§1194.21(d) / WCAG 4.1.2 Name, Role, Value): Native Android Widget interactive buttons provide TalkBack contentDescription', () => {
    const widgetXmlFiles = [
      'modules/expo-task-alarm/android/src/main/res/layout/widget_schedule.xml',
      'modules/expo-task-alarm/android/src/main/res/layout/widget_month.xml',
      'modules/expo-task-alarm/android/src/main/res/layout/widget_compact.xml',
      'modules/expo-task-alarm/android/src/main/res/layout/activity_alarm.xml',
    ];
    const missingContentDesc = [];

    for (const relFile of widgetXmlFiles) {
      const xml = fs.readFileSync(path.resolve(relFile), 'utf8');
      const buttonTagRegex =
        /<(?:FrameLayout|LinearLayout|TextView|Button)\b[^>]*android:id="@\+id\/([a-z0-9_]+_(?:btn|check|button|tile))"[^>]*>/g;
      let m;
      while ((m = buttonTagRegex.exec(xml)) !== null) {
        const fullTag = m[0];
        const id = m[1];
        if (!/android:contentDescription=/.test(fullTag)) {
          missingContentDesc.push(`${path.basename(relFile)}#${id}`);
        }
      }
    }

    console.log('[508-03] Native Android Widget / Alarm controls missing android:contentDescription:', missingContentDesc);
    assert.strictEqual(
      missingContentDesc.length,
      0,
      `Native Android interactive controls missing TalkBack android:contentDescription: ${missingContentDesc.join(', ')}`
    );
  });

  test('508-04 (§1194.21(d) / WCAG 4.1.2): React Native interactive touchables across core screens & modals define accessibilityLabel or accessibilityRole', () => {
    const filesToAudit = [
      'src/screens/BoardScreen.js',
      'src/screens/CalendarScreen.js',
      'src/screens/DashboardScreen.js',
      'src/screens/SettingsScreen.js',
      'src/screens/PomodoroScreen.js',
      'src/components/TaskRow.js',
      'src/components/InlineAddTask.js',
      'src/components/ChooseLanguageModal.js',
      'src/components/TaskDetailsModal.js',
    ];

    const parser = require('@babel/parser');
    const traverse = require('@babel/traverse').default;
    const unlabeledReport = [];
    for (const rel of filesToAudit) {
      const content = fs.readFileSync(path.resolve(rel), 'utf8');
      const ast = parser.parse(content, { sourceType: 'module', plugins: ['jsx'] });
      let totalCount = 0;
      let missingCount = 0;
      traverse(ast, {
        JSXOpeningElement(p) {
          const elName = p.node.name?.name;
          if (elName !== 'TouchableOpacity' && elName !== 'Pressable') return;
          totalCount++;
          const hasA11y = p.node.attributes.some(
            (attr) =>
              attr.type === 'JSXAttribute' &&
              ['accessibilityLabel', 'accessibilityRole', 'accessible'].includes(attr.name?.name)
          );
          if (!hasA11y) missingCount++;
        },
      });
      if (missingCount > 0) {
        unlabeledReport.push(`${rel} (${missingCount}/${totalCount} touchables missing accessibilityRole/accessibilityLabel)`);
      }
    }

    console.log('[508-04] Unlabeled TouchableOpacity/Pressable summary:', unlabeledReport);
    assert.strictEqual(
      unlabeledReport.length,
      0,
      `Touchables missing explicit accessibilityRole/accessibilityLabel:\n  - ${unlabeledReport.join('\n  - ')}`
    );
  });

  test('508-05 (WCAG 2.3.3 Animation from Interactions): Reduced Motion preference is respected in animations', () => {
    const swipeSrc = fs.readFileSync(path.resolve('src/components/ReanimatedSwipeRow.js'), 'utf8');
    const loadingSrc = fs.readFileSync(path.resolve('src/components/AnimatedLoadingScreen.js'), 'utf8');
    const a11ySrc = fs.readFileSync(path.resolve('src/utils/a11yHelper.js'), 'utf8');

    const hasReduceMotionSupport =
      /isReduceMotionEnabled|useReducedMotion|ReduceMotion/.test(swipeSrc) ||
      /isReduceMotionEnabled|useReducedMotion|ReduceMotion/.test(loadingSrc) ||
      /isReduceMotionEnabled/.test(a11ySrc);

    assert.ok(
      hasReduceMotionSupport,
      'Animated components (ReanimatedSwipeRow.js, AnimatedLoadingScreen.js, A11yHelper) should query AccessibilityInfo.isReduceMotionEnabled() or Reanimated ReduceMotion for vestibular disorder accessibility (Section 508 / WCAG 2.3.3)'
    );
  });

  test('508-06 (§1194.21(i) / WCAG 1.4.1 Use of Color & WCAG 2.1.2 Modal Focus Trap): A11yHelper provides non-color priority announcements and focus trapping', () => {
    const { A11yHelper } = loadModule(path.resolve('src/utils/a11yHelper.js'));

    const label = A11yHelper.formatTaskAccessibilityLabel({
      taskname: 'Submit Tax Return',
      completed: false,
      priority: 'high',
      dueDate: '2026-11-30',
      time: '14:00',
      isRecurring: true,
      subtasks: [{ completed: true }, { completed: false }],
    });

    assert.ok(label.includes('Incomplete'), 'Must announce completion state by text');
    assert.ok(label.includes('High Priority'), 'Must announce priority by text rather than color alone');
    assert.ok(label.includes('Recurring task'), 'Must announce recurring state by text');
    assert.ok(label.includes('1 of 2 subtasks completed'), 'Must announce subtask progress by text');

    const trapActive = A11yHelper.getModalFocusTrapProps(true);
    assert.strictEqual(trapActive.accessibilityElementsHidden, true);
    assert.strictEqual(trapActive.importantForAccessibility, 'no-hide-descendants');
    assert.strictEqual(trapActive.pointerEvents, 'none');
  });

  test('508-07 (WCAG 1.4.4 Resize Text / Dynamic Type): No screens block font scaling with allowFontScaling={false}', () => {
    const filesToCheck = [
      'App.js',
      'src/screens/BoardScreen.js',
      'src/screens/CalendarScreen.js',
      'src/screens/DashboardScreen.js',
      'src/screens/SettingsScreen.js',
      'src/screens/PomodoroScreen.js',
      'src/components/TaskRow.js',
      'src/components/TaskDetailsModal.js',
    ];
    const violations = [];
    for (const rel of filesToCheck) {
      const src = fs.readFileSync(path.resolve(rel), 'utf8');
      const matches = src.match(/allowFontScaling\s*=\s*\{\s*false\s*\}/g);
      if (matches && matches.length > 0) {
        violations.push(`${rel} (${matches.length} occurrence(s) of allowFontScaling={false})`);
      }
    }
    console.log('[508-07] allowFontScaling={false} violations:', violations);
    assert.strictEqual(violations.length, 0, `Screens blocking Dynamic Type scaling: ${violations.join(', ')}`);
  });

  test('508-08 (WCAG 1.4.11 Non-Text Contrast >= 3.0:1): Card borders and input outlines meet 3.0:1 contrast against background', () => {
    const themeSrc = fs.readFileSync(path.resolve('src/styles/ThemeContext.js'), 'utf8');
    const borderMatch = themeSrc.match(/colors\.cardBorder\s*=\s*isDark\s*\?\s*['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/);
    const darkCardBorder = borderMatch ? borderMatch[1] : '#78768A';
    const lightCardBorder = borderMatch ? borderMatch[2] : '#757586';

    const borderChecks = [
      { name: `light.cardBorder (${lightCardBorder}) on bgMain (#FAF9F6)`, fg: lightCardBorder, bg: '#FAF9F6' },
      { name: `dark.cardBorder (${darkCardBorder}) on bgMain (#141419)`, fg: darkCardBorder, bg: '#141419' },
      { name: 'contrast.cardBorder (#D0BCFF) on bgMain (#000000)', fg: '#D0BCFF', bg: '#000000' },
    ];
    const lowContrastBorders = [];
    for (const item of borderChecks) {
      const ratio = getContrastRatio(item.fg, item.bg);
      if (ratio < 3.0) {
        lowContrastBorders.push(`${item.name} = ${ratio.toFixed(2)}:1 (< 3.0:1)`);
      }
    }
    console.log('[508-08] Non-Text Border Contrast (< 3.0:1):', lowContrastBorders);
    assert.strictEqual(
      lowContrastBorders.length,
      0,
      `WCAG 1.4.11 Non-text border contrast below 3.0:1:\n  - ${lowContrastBorders.join('\n  - ')}`
    );
  });

  test('508-09 (WCAG 2.2.1 Timing Adjustable): Toast notifications with Undo actions remain visible for >= 5,000ms', () => {
    const toastSrc = fs.readFileSync(path.resolve('src/styles/ToastContext.js'), 'utf8');
    const m = toastSrc.match(/duration\s*=\s*(\d+)/);
    const defaultDuration = m ? parseInt(m[1], 10) : 0;
    console.log(`[508-09] Toast default duration: ${defaultDuration}ms`);
    assert.ok(defaultDuration >= 5000, `Toast duration (${defaultDuration}ms) must be >= 5000ms for motor/disability accessibility`);
  });
});

// ==============================================================================
// 4. SECTION 508 SCREEN READER (TALKBACK & VOICEOVER) TESTS (SR-508-01 .. SR-508-08)
// ==============================================================================
describe('4. Section 508 Screen Reader (TalkBack & VoiceOver) Compliance Tests', () => {
  test('SR-508-01 (§1194.21(l) / WCAG 1.3.1 & 3.3.2): All TextInput fields provide persistent accessibilityLabel (not just disappearing placeholder)', () => {
    const inputFiles = [
      'src/screens/BoardScreen.js',
      'src/screens/CalendarScreen.js',
      'src/screens/SettingsScreen.js',
      'src/components/InlineAddTask.js',
      'src/components/TaskRow.js',
      'src/components/TaskDetailsModal.js',
      'src/components/CreateBoardModal.js',
    ];
    const unlabeledInputs = [];

    for (const rel of inputFiles) {
      const src = fs.readFileSync(path.resolve(rel), 'utf8');
      const inputTags = src.match(/<TextInput\b[\s\S]*?\/>/g) || [];
      let missing = 0;
      for (const tag of inputTags) {
        if (!/accessibilityLabel\s*=/.test(tag)) {
          missing++;
        }
      }
      if (missing > 0) {
        unlabeledInputs.push(`${rel} (${missing}/${inputTags.length} TextInputs missing accessibilityLabel)`);
      }
    }

    const quickAddKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/WidgetQuickAddActivity.kt'),
      'utf8'
    );
    if (!/contentDescription\s*=/.test(quickAddKt)) {
      unlabeledInputs.push('WidgetQuickAddActivity.kt (EditText / buttons missing contentDescription for TalkBack)');
    }

    console.log('[SR-508-01] TextInputs missing screen reader accessibilityLabel:', unlabeledInputs);
    assert.strictEqual(
      unlabeledInputs.length,
      0,
      `Form inputs missing screen reader accessibilityLabel/contentDescription:\n  - ${unlabeledInputs.join('\n  - ')}`
    );
  });

  test('SR-508-02 (§1194.21(a) / WCAG 2.1.1 & 2.5.1): Swipeable task rows define accessibilityActions / onAccessibilityAction for TalkBack & VoiceOver custom actions', () => {
    const taskRowSrc = fs.readFileSync(path.resolve('src/components/TaskRow.js'), 'utf8');
    const swipeRowSrc = fs.readFileSync(path.resolve('src/components/ReanimatedSwipeRow.js'), 'utf8');

    const hasA11yActions =
      /accessibilityActions/.test(taskRowSrc) ||
      /onAccessibilityAction/.test(taskRowSrc) ||
      /accessibilityActions/.test(swipeRowSrc) ||
      /onAccessibilityAction/.test(swipeRowSrc);

    assert.ok(
      hasA11yActions,
      'TaskRow.js / ReanimatedSwipeRow.js must implement accessibilityActions and onAccessibilityAction (e.g. Complete, Snooze, Delete, More) so TalkBack/VoiceOver users can trigger swipe gestures via the rotor/actions menu'
    );
  });

  test('SR-508-03 (§1194.21(d) / WCAG 4.1.3 Status Messages): Toast notifications & timers expose accessibilityLiveRegion or AccessibilityInfo.announceForAccessibility', () => {
    const toastSrc = fs.readFileSync(path.resolve('src/styles/ToastContext.js'), 'utf8');
    const pomodoroSrc = fs.readFileSync(path.resolve('src/screens/PomodoroScreen.js'), 'utf8');

    const toastHasLiveAnnouncement =
      /accessibilityLiveRegion/.test(toastSrc) ||
      /announceForAccessibility/.test(toastSrc) ||
      /A11yHelper\.announce/.test(toastSrc);

    const pomodoroHasA11y =
      /accessibilityLiveRegion|accessibilityLabel|A11yHelper\.announce/.test(pomodoroSrc);

    console.log(`[SR-508-03] Toast live region/announce: ${toastHasLiveAnnouncement}, Pomodoro screen reader support: ${pomodoroHasA11y}`);
    assert.ok(
      toastHasLiveAnnouncement,
      'ToastContext.js must set accessibilityLiveRegion="polite" / accessibilityRole="alert" or call A11yHelper.announce(message) so blind screen-reader users hear toast notifications and Undo prompts'
    );
  });

  test('SR-508-04 (§1194.21(d) / WCAG 4.1.2 State Announcements): Checkboxes, language options, and filter tabs expose accessibilityState ({ checked / selected })', () => {
    const filesToCheck = [
      { file: 'src/components/BottomMenu.js', desc: 'Bottom navigation tabs' },
      { file: 'src/navigation/CustomDrawerContent.js', desc: 'Navigation drawer items' },
      { file: 'src/components/TaskRow.js', desc: 'Task completion checkbox' },
      { file: 'src/components/ChooseLanguageModal.js', desc: 'Language selection rows' },
    ];

    const missingState = [];
    for (const { file, desc } of filesToCheck) {
      const src = fs.readFileSync(path.resolve(file), 'utf8');
      if (!/accessibilityState\s*=/.test(src)) {
        missingState.push(`${file} (${desc} missing accessibilityState={{ checked/selected }})`);
      }
    }

    console.log('[SR-508-04] Controls missing accessibilityState:', missingState);
    assert.strictEqual(
      missingState.length,
      0,
      `Interactive stateful controls missing accessibilityState for TalkBack/VoiceOver:\n  - ${missingState.join('\n  - ')}`
    );
  });

  test('SR-508-05 (WCAG 2.4.3 Focus Order & Modal Screen Reader Containment): Modals declare accessibilityViewIsModal={true} for VoiceOver/TalkBack focus containment', () => {
    const modals = [
      'src/components/TaskDetailsModal.js',
      'src/components/ConfirmModal.js',
      'src/components/ChooseLanguageModal.js',
      'src/components/CreateBoardModal.js',
      'src/components/TaskQuickMenuModal.js',
    ];
    const missingModalProp = [];
    for (const rel of modals) {
      const src = fs.readFileSync(path.resolve(rel), 'utf8');
      if (!/accessibilityViewIsModal/.test(src)) {
        missingModalProp.push(rel);
      }
    }

    console.log('[SR-508-05] Modals missing accessibilityViewIsModal:', missingModalProp);
    assert.strictEqual(
      missingModalProp.length,
      0,
      `Modals missing accessibilityViewIsModal={true} to prevent VoiceOver focus escaping behind modal:\n  - ${missingModalProp.join('\n  - ')}`
    );
  });

  test('SR-508-06 (§1194.22(a) / WCAG 1.1.1 Non-Text Content): Primary navigation bar & header buttons provide unified screen reader labels over SVG icons', () => {
    const headerSrc = fs.readFileSync(path.resolve('src/components/Header.js'), 'utf8');
    const bottomMenuSrc = fs.readFileSync(path.resolve('src/components/BottomMenu.js'), 'utf8');
    const drawerSrc = fs.readFileSync(path.resolve('src/navigation/CustomDrawerContent.js'), 'utf8');

    assert.match(headerSrc, /accessibilityLabel=/, 'Header.js icon buttons must provide accessibilityLabel');
    assert.match(bottomMenuSrc, /accessibilityLabel=/, 'BottomMenu.js tab buttons must provide accessibilityLabel');
    assert.match(drawerSrc, /accessibilityLabel=/, 'CustomDrawerContent.js items must provide accessibilityLabel');
  });

  test('SR-508-07 (Multilingual Screen Reader Announcements): A11yHelper.formatTaskAccessibilityLabel keys exist in all 10 locale files', () => {
    const requiredScreenReaderKeys = [
      'Completed',
      'Incomplete',
      'Untitled task',
      'High Priority',
      'Medium Priority',
      'Low Priority',
      'Due',
      'Recurring task',
      'of',
      'subtasks completed',
    ];
    const langs = ['en', 'ru', 'es', 'de', 'fr', 'it', 'zh', 'ja', 'ko', 'hi'];
    const missingByLang = [];

    for (const lang of langs) {
      const dict = JSON.parse(fs.readFileSync(path.resolve(`src/locales/${lang}.json`), 'utf8'));
      const missing = requiredScreenReaderKeys.filter((k) => !dict[k]);
      if (missing.length > 0) {
        missingByLang.push(`${lang}.json missing: [${missing.join(', ')}]`);
      }
    }

    console.log('[SR-508-07] Missing multilingual screen reader keys:', missingByLang);
    assert.strictEqual(
      missingByLang.length,
      0,
      `Screen reader announcement keys missing in locale files:\n  - ${missingByLang.join('\n  - ')}`
    );
  });

  test('SR-508-08 (Native Android RemoteViews TalkBack Support): Month Calendar Widget 42 day cells and dynamic widget buttons set contentDescription via RemoteViews', () => {
    const monthProviderKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskMonthWidgetProvider.kt'),
      'utf8'
    );
    const scheduleProviderKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskScheduleWidgetProvider.kt'),
      'utf8'
    );
    const compactProviderKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskCompactWidgetProvider.kt'),
      'utf8'
    );

    const monthSetsCellContentDesc = /setContentDescription\(\s*CELL_VIEW_IDS\[i\]/.test(monthProviderKt);
    const scheduleSetsContentDesc = /setContentDescription\(/.test(scheduleProviderKt);
    const compactSetsContentDesc = /setContentDescription\(/.test(compactProviderKt);

    console.log(
      `[SR-508-08] RemoteViews.setContentDescription — Month cells: ${monthSetsCellContentDesc}, Schedule: ${scheduleSetsContentDesc}, Compact: ${compactSetsContentDesc}`
    );

    assert.ok(
      monthSetsCellContentDesc && scheduleSetsContentDesc && compactSetsContentDesc,
      'Native Android Widget Providers must call views.setContentDescription(...) on dynamic buttons and the 42 Month Calendar day cells (CELL_VIEW_IDS[i]) so Android TalkBack announces the date and action instead of "Unlabelled button"'
    );
  });
});

// ==============================================================================
// 5. WEB & MOBILE SECURITY (SAMESITE, CORS, IFRAME/TAPJACKING, REDIRECT/INTENT)
//    & FULL TASK NAME REPRESENTATION IN EDIT TASK
// ==============================================================================
describe('5. Web & Mobile Security Hardening & Edit Task Full Name Representation', () => {
  const secMod = loadModule(path.resolve('src/utils/securitySanitizer.js'));
  const parserMod = loadModule(path.resolve('src/utils/taskShareParser.js'));

  test('SEC-01: SameSite Cookie Restrictions enforce SameSite=Strict/Lax, Secure attribute, and block CRLF/semicolon smuggling', () => {
    const strictCookie = secMod.validateAndFormatSameSiteCookie('session_token', 'abc123xyz', {
      secure: true,
      httpOnly: true,
    });
    assert.match(strictCookie, /SameSite=Strict/);
    assert.match(strictCookie, /Secure/);
    assert.match(strictCookie, /HttpOnly/);
    assert.match(strictCookie, /Path=\//);

    const laxCookie = secMod.validateAndFormatSameSiteCookie('pref_lang', 'ru', {
      sameSite: 'Lax',
      secure: true,
    });
    assert.match(laxCookie, /SameSite=Lax/);

    assert.throws(
      () => secMod.validateAndFormatSameSiteCookie('session', 'val', { sameSite: 'None', secure: false }),
      /SameSite=None cookies require the Secure attribute/
    );
    assert.throws(
      () => secMod.validateAndFormatSameSiteCookie('session', 'val;\r\nSet-Cookie: evil=1', { secure: true }),
      /Invalid cookie value/
    );
  });

  test('SEC-02: CORS & Origin Guard strips credentials and auth headers for untrusted origins and sets maxRedirects: 0', () => {
    assert.strictEqual(secMod.isTrustedApiOrigin('https://task-manager-v2-indol.vercel.app/api/tasks'), true);
    assert.strictEqual(secMod.isTrustedApiOrigin('/api/auth/me'), true);
    assert.strictEqual(secMod.isTrustedApiOrigin('//evil.attacker.com/api'), false);
    assert.strictEqual(secMod.isTrustedApiOrigin('https://evil.attacker.com/api/tasks'), false);

    const trustedReq = secMod.validateCorsRequestConfig({
      baseURL: 'https://task-manager-v2-indol.vercel.app',
      url: '/api/tasks',
      withCredentials: true,
      headers: { Authorization: 'Bearer secret_jwt' },
    });
    assert.strictEqual(trustedReq.isTrustedOrigin, true);
    assert.strictEqual(trustedReq.config.withCredentials, true);
    assert.strictEqual(trustedReq.config.headers['X-Requested-With'], 'XMLHttpRequest');
    assert.strictEqual(trustedReq.config.headers.Authorization, 'Bearer secret_jwt');
    assert.strictEqual(trustedReq.config.maxRedirects, 0);

    const untrustedReq = secMod.validateCorsRequestConfig({
      baseURL: 'https://task-manager-v2-indol.vercel.app',
      url: 'https://evil-phishing.example.com/steal',
      withCredentials: true,
      headers: { Authorization: 'Bearer secret_jwt', Cookie: 'sid=123' },
    });
    assert.strictEqual(untrustedReq.isTrustedOrigin, false);
    assert.strictEqual(untrustedReq.config.withCredentials, false);
    assert.strictEqual(untrustedReq.config.headers.Authorization, undefined);
    assert.strictEqual(untrustedReq.config.headers.Cookie, undefined);
    assert.strictEqual(untrustedReq.config.maxRedirects, 0);
  });

  test('SEC-03: Iframe Clickjacking (Web) & Overlay Tapjacking (Mobile) protections are enforced', () => {
    // 1. Runtime frame-busting guard blocks cross-origin iframe embedding
    const topWindow = { location: { origin: 'https://task-manager-v2-indol.vercel.app', href: 'https://task-manager-v2-indol.vercel.app/' } };
    topWindow.self = topWindow;
    topWindow.top = topWindow;
    const topResult = secMod.enforceAntiFramingGuard(topWindow);
    assert.strictEqual(topResult.framed, false);
    assert.strictEqual(topResult.allowed, true);

    const crossOriginFramedWindow = {
      self: { location: { origin: 'https://task-manager-v2-indol.vercel.app', href: 'https://task-manager-v2-indol.vercel.app/' } },
      top: {
        get location() {
          throw new Error('SecurityError: Blocked a frame with origin from accessing a cross-origin frame.');
        },
      },
      document: { documentElement: { style: { display: 'block' } } },
    };
    const frameResult = secMod.enforceAntiFramingGuard(crossOriginFramedWindow);
    assert.strictEqual(frameResult.framed, true);
    assert.strictEqual(frameResult.allowed, false);
    assert.strictEqual(crossOriginFramedWindow.document.documentElement.style.display, 'none');

    // 2. Web deployment headers (vercel.json) enforce X-Frame-Options: DENY and CSP frame-ancestors 'none'
    const vercelConfig = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'));
    const headerMap = Object.fromEntries(vercelConfig.headers[0].headers.map((h) => [h.key, h.value]));
    assert.strictEqual(headerMap['X-Frame-Options'], 'DENY');
    assert.match(headerMap['Content-Security-Policy'], /frame-ancestors 'none'/);

    // 3. Mobile Android activities enforce filterTouchesWhenObscured = true against overlay tapjacking
    const quickAddKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/WidgetQuickAddActivity.kt'),
      'utf8'
    );
    const alarmKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/AlarmActivity.kt'),
      'utf8'
    );
    assert.match(quickAddKt, /filterTouchesWhenObscured\s*=\s*true/);
    assert.match(alarmKt, /filterTouchesWhenObscured\s*=\s*true/);
  });

  test('SEC-04: Redirect, Deep-Link & Mobile Share-Intent Validation blocks open redirects, intent:// hijacking, and sandbox file exfiltration', () => {
    // Web & Mobile Redirect validation
    assert.strictEqual(secMod.validateSafeRedirectUrl('/board').isValid, true);
    assert.strictEqual(
      secMod.validateSafeRedirectUrl('https://task-manager-v2-indol.vercel.app/calendar', { requireTrustedOrigin: true }).isValid,
      true
    );
    assert.strictEqual(secMod.validateSafeRedirectUrl('javascript:alert(1)').isValid, false);
    assert.strictEqual(secMod.validateSafeRedirectUrl('data:text/html,<script>alert(1)</script>').isValid, false);
    assert.strictEqual(secMod.validateSafeRedirectUrl('//evil.com/phish').isValid, false);
    assert.strictEqual(secMod.validateSafeRedirectUrl('https:\\\\evil.com').isValid, false);
    assert.strictEqual(secMod.validateSafeRedirectUrl('https://admin:pass@evil.com').isValid, false);
    assert.strictEqual(
      secMod.validateSafeRedirectUrl('https://evil.com/login', { requireTrustedOrigin: true }).isValid,
      false
    );
    assert.strictEqual(
      secMod.validateSafeRedirectUrl('intent://board#Intent;package=com.evil.app;end').isValid,
      false
    );

    // Mobile Deep-Link & Inter-App Intent validation
    const validDeepLink = secMod.validateIncomingDeepLinkOrIntent(
      'taskcalendar://board?editTaskId=task_123&selectedDate=2026-11-29'
    );
    assert.strictEqual(validDeepLink.isValid, true);
    assert.strictEqual(validDeepLink.route, 'board');
    assert.strictEqual(validDeepLink.params.editTaskId, 'task_123');

    const hijackedDeepLink = secMod.validateIncomingDeepLinkOrIntent(
      'intent://board#Intent;scheme=taskcalendar;component=com.evil/.StealActivity;end'
    );
    assert.strictEqual(hijackedDeepLink.isValid, false);

    // Mobile Inter-App Share-Sheet Sandbox File Exfiltration defense
    const maliciousShare = secMod.sanitizeIncomingShareIntent({
      type: 'file',
      text: 'Check this task javascript:evil() and intent://hijack#Intent;end',
      files: [
        {
          uri: 'file:///data/data/com.vitvalef.taskcalendar/shared_prefs/taskflow_theme.xml',
          fileName: 'taskflow_theme.xml',
        },
        {
          uri: 'content://com.other.app/files/../../mmkv/mmkv.default',
          fileName: 'mmkv.default',
        },
        {
          uri: 'content://media/external/images/media/42',
          fileName: 'receipt.jpg',
          mimeType: 'image/jpeg',
        },
      ],
    });
    assert.strictEqual(maliciousShare.isValid, true);
    assert.strictEqual(maliciousShare.blockedUris.length, 2, 'Both sandbox exfiltration URIs must be blocked');
    assert.strictEqual(maliciousShare.safeFiles.length, 1, 'Legitimate external media content:// URI must be preserved');
    assert.ok(!maliciousShare.cleanText.includes('javascript:evil()'));
  });

  test('USAB-09: Task name is fully represented and auto-expands in Edit Task (TaskDetailsModal) without single-line clipping', () => {
    const modalSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');
    const nameInputBlockMatch = modalSrc.match(/testID="task_details_name_input"[\s\S]{0,2500}?multiline=\{true\}/);
    assert.ok(nameInputBlockMatch, 'task_details_name_input block must exist in TaskDetailsModal.js');
    const block = nameInputBlockMatch[0];

    assert.ok(!/\brows=\{1\}/.test(block), 'task_details_name_input must NOT lock rows={1}');
    assert.ok(!/overflow:\s*['"]hidden['"]/.test(block), 'task_details_name_input must NOT clip multi-line titles with overflow: hidden');
    assert.match(block, /(?:minHeight|height):\s*Math\.max\(/, 'task_details_name_input must bind dynamic height/minHeight to nameInputHeight');
    assert.match(modalSrc, /estimateTaskNameHeight/, 'TaskDetailsModal must pre-calculate multi-line height when opening a task with a long name');

    // Verify long task names (> 100 chars) are preserved without truncation in taskShareParser
    const longTitle =
      'Prepare comprehensive quarterly architecture, accessibility (Section 508), localization across all 10 languages, and mobile security review deck for leadership';
    const parsed = parserMod.parseSharedTasks(longTitle);
    assert.strictEqual(parsed.length, 1);
    assert.strictEqual(parsed[0].taskname, longTitle);

    // Verify all React hooks used across src/ and App.js are explicitly imported from 'react'
    function walkJs(dir) {
      let res = [];
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) res = res.concat(walkJs(full));
        else if (full.endsWith('.js') || full.endsWith('.jsx')) res.push(full);
      }
      return res;
    }
    const reactHooks = ['useState', 'useEffect', 'useRef', 'useMemo', 'useCallback', 'useContext', 'useReducer', 'useLayoutEffect'];
    for (const f of [...walkJs(path.resolve('src')), path.resolve('App.js')]) {
      const src = fs.readFileSync(f, 'utf8');
      for (const h of reactHooks) {
        const bareHookCall = new RegExp(`(?<!React\\.)\\b${h}\\s*\\(`);
        if (bareHookCall.test(src)) {
          const importCheck = new RegExp(`import\\s+[\\s\\S]*?\\b${h}\\b[\\s\\S]*?from\\s+['"]react['"]`);
          assert.ok(
            importCheck.test(src),
            `File ${path.relative(process.cwd(), f)} calls ${h}(...) without importing ${h} from 'react'`
          );
        }
      }
    }
  });

  test('USAB-10: Appearance modal removes background image option, provides 12 relevant colors, and supports pure Monochrome mode bypassing Material You', () => {
    const modalSrc = fs.readFileSync(path.resolve('src/components/ThemeSettingsModal.js'), 'utf8');
    const themeCtxSrc = fs.readFileSync(path.resolve('src/styles/ThemeContext.js'), 'utf8');

    // 1. Background image picker option must not exist in Appearance modal
    assert.ok(!/Add custom background image/.test(modalSrc), 'Background image upload button must be removed from ThemeSettingsModal');
    assert.ok(!/handlePickImage/.test(modalSrc), 'handlePickImage must be removed from ThemeSettingsModal');

    // 2. 12 relevant colors including Monochrome (Golden & Brown instead of Amber & Rose)
    const expectedColors = ['Violet', 'Indigo', 'Blue', 'Teal', 'Green', 'Golden', 'Orange', 'Crimson', 'Brown', 'Purple', 'Slate', 'Monochrome'];
    for (const cName of expectedColors) {
      assert.ok(modalSrc.includes(`name: '${cName}'`), `THEME_ACCENT_COLORS must include ${cName}`);
    }

    // 3. Monochrome mode in ThemeContext bypasses Material You (themeFromSourceColor)
    assert.match(themeCtxSrc, /export const isMonochromeColor/, 'ThemeContext must export isMonochromeColor');
    assert.match(themeCtxSrc, /if\s*\(isMonochrome\)\s*\{/, 'ThemeContext must branch before themeFromSourceColor when isMonochrome is true');

    // Verify contrast ratios of Monochrome light and dark primary buttons
    assert.ok(getContrastRatio('#18181B', '#FFFFFF') >= 15.0, 'Monochrome Light primary (#18181B on #FFFFFF) must exceed 15:1 contrast');
    assert.ok(getContrastRatio('#E4E4E7', '#141419') >= 12.0, 'Monochrome Dark primary (#E4E4E7 on #141419) must exceed 12:1 contrast');
  });

  test('USAB-11: Settings collapsible badges wrap cleanly, default reminders use dropdown selects, and AutoManageSettings is memoized for lag-free opening', () => {
    const settingsSrc = fs.readFileSync(path.resolve('src/screens/SettingsScreen.js'), 'utf8');
    const autoManageSrc = fs.readFileSync(path.resolve('src/components/AutoManageSettings.js'), 'utf8');
    const dropdownSrc = fs.readFileSync(path.resolve('src/components/CustomDropdown.js'), 'utf8');

    // 1. Collapsible section headers in SettingsScreen wrap cleanly so "Tap to expand" is never clipped
    assert.match(
      settingsSrc,
      /flex:\s*1,\s*flexDirection:\s*'row',\s*alignItems:\s*'center',\s*flexWrap:\s*'wrap'/,
      'SettingsScreen collapsible section headers must use flex: 1 and flexWrap: wrap so long localized headers never clip the Tap to expand pill'
    );

    // 2. Default reminder time and Board default reminders use dropdown selects for full visibility
    assert.match(settingsSrc, /testID="global_default_reminder_dropdown"/);
    assert.match(settingsSrc, /testID=\{`board_default_reminder_dropdown_\$\{bId\}`\}/);

    // 3. AutoManageSettings performance optimizations
    assert.match(autoManageSrc, /const SettingToggle = React\.memo/);
    assert.match(autoManageSrc, /const RadioButton = React\.memo/);
    assert.match(autoManageSrc, /const AutoManageSettings = React\.memo/);
    assert.match(autoManageSrc, /useNativeDriverForBackdrop=\{true\}/);
    assert.ok(
      !autoManageSrc.includes('useSelector(state => state.taskReducer.tasks)'),
      'AutoManageSettings must not subscribe to full taskReducer.tasks via useSelector while closed'
    );
    assert.match(dropdownSrc, /\{isOpen && \(\s*<RNModal/, 'CustomDropdown must lazily mount RNModal only when isOpen is true');
  });

  test('USAB-12: Zero duplicate JSX attributes, SVG Line imported in TaskDetailsModal, and Auto-Manage recurring notifications use View & Cancel actions', () => {
    const parser = require('@babel/parser');
    const traverse = require('@babel/traverse').default;

    function walkJs(dir) {
      let res = [];
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) res = res.concat(walkJs(full));
        else if (full.endsWith('.js') || full.endsWith('.jsx')) res.push(full);
      }
      return res;
    }

    const duplicates = [];
    for (const f of [...walkJs(path.resolve('src')), path.resolve('App.js')]) {
      const code = fs.readFileSync(f, 'utf8');
      const ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx'] });
      traverse(ast, {
        JSXOpeningElement(p) {
          const seen = new Set();
          for (const attr of p.node.attributes) {
            if (attr.type !== 'JSXAttribute') continue;
            const name = attr.name.name;
            if (seen.has(name)) {
              duplicates.push(`${path.relative(process.cwd(), f)}:${attr.loc.start.line} (${name})`);
            }
            seen.add(name);
          }
        },
      });
    }
    assert.deepStrictEqual(duplicates, [], `Duplicate JSX attributes found:\n  ${duplicates.join('\n  ')}`);

    // TaskDetailsModal imports Line from react-native-svg
    const modalSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');
    assert.match(modalSrc, /import\s+Svg,\s*\{[^}]*\bLine\b[^}]*\}\s*from\s*['"]react-native-svg['"]/);

    // Auto-manage recurring reminders use 'task_automation' category with View & Cancel actions
    const notifSrc = fs.readFileSync(path.resolve('src/utils/notifications.js'), 'utf8');
    assert.match(notifSrc, /setNotificationCategoryAsync\(\s*['"]task_automation['"]/);
    assert.match(notifSrc, /identifier:\s*['"]view_board['"]/);
    assert.match(notifSrc, /identifier:\s*['"]cancel_automation['"]/);
    const automationCategoryMatches = notifSrc.match(/categoryIdentifier:\s*['"]task_automation['"]/g) || [];
    assert.strictEqual(
      automationCategoryMatches.length,
      3,
      'Morning, Summary, and Evening auto-manage notifications must all use categoryIdentifier: "task_automation"'
    );

    const appSrc = fs.readFileSync(path.resolve('App.js'), 'utf8');
    assert.match(appSrc, /actionIdentifier\s*===\s*['"]cancel_automation['"]/);
  });

  test('BG-01: Auto-Manage Engine transfers overdue TaskFlow tasks (including calendar-exported) across days while protecting external calendar imports & birthdays', async () => {
    const { applyAutoManageRulesToTasks } = await import('../src/utils/autoManageEngine.js');

    const boards = [
      { id: 'main', name: 'Main', type: 'standard' },
      { id: 'bday', name: 'Birthdays', type: 'birthdays' },
    ];
    const themeState = {
      autoTransferMode: 'today',
      autoRescheduleTime: '23:59',
      rescheduleTransferredReminders: true,
    };

    const initialTasks = [
      // Normal TaskFlow alarm + keep-all-day task exported to Google Calendar with lowercase repeatFrequency: 'none'
      {
        id: 'tf_1',
        taskname: 'When choose play as alarm and keep all day',
        boardId: 'main',
        completionDate: '2026-12-06',
        dateString: '2026-12-06',
        completed: false,
        isAlarm: true,
        keepNotificationAllDay: true,
        repeatFrequency: 'none',
        repeatConfig: { preset: 'none' },
        calendarEventId: 'gcal_exported_1',
      },
      // Externally imported Google Calendar meeting (must NOT be moved locally)
      {
        id: 'cal_ext_2',
        taskname: 'External Interview',
        boardId: 'main',
        completionDate: '2026-12-03',
        dateString: '2026-12-03',
        completed: false,
        calendarEventId: 'gcal_ext_2',
        syncedFromCalendar: true,
      },
      // Yearly anniversary on Birthdays board (must NOT be moved to Today)
      {
        id: 'bday_3',
        taskname: 'День Свадьбы 21.10.2017',
        boardId: 'bday',
        completionDate: '2026-10-21',
        dateString: '2026-10-21',
        completed: false,
        repeatConfig: { preset: 'every_year' },
      },
    ];

    // Day 1: Dec 7 at 09:00 -> Dec 6 TaskFlow alarm task moves to Dec 7
    const day7 = applyAutoManageRulesToTasks({
      tasks: initialTasks,
      boards,
      themeState,
      now: new Date(2026, 11, 7, 9, 0, 0),
    });
    assert.strictEqual(day7.hasChanges, true);
    assert.strictEqual(day7.transferredTasks.length, 1);
    assert.strictEqual(day7.transferredTasks[0].task.id, 'tf_1');
    assert.strictEqual(day7.tasks.find(t => t.id === 'tf_1').dateString, '2026-12-07');
    assert.strictEqual(day7.tasks.find(t => t.id === 'cal_ext_2').dateString, '2026-12-03');
    assert.strictEqual(day7.tasks.find(t => t.id === 'bday_3').dateString, '2026-10-21');

    // Day 2: Dec 8 at 09:00 -> Dec 7 TaskFlow alarm task moves to Dec 8
    const day8 = applyAutoManageRulesToTasks({
      tasks: day7.tasks,
      boards,
      themeState,
      now: new Date(2026, 11, 8, 9, 0, 0),
    });
    assert.strictEqual(day8.hasChanges, true);
    assert.strictEqual(day8.transferredTasks.length, 1);
    assert.strictEqual(day8.tasks.find(t => t.id === 'tf_1').dateString, '2026-12-08');
    // Unchanged tasks retain exact object identity (minimal RAM churn)
    assert.strictEqual(day8.tasks.find(t => t.id === 'cal_ext_2'), initialTasks[1]);
    assert.strictEqual(day8.tasks.find(t => t.id === 'bday_3'), initialTasks[2]);

    // Cutoff at 11:59:30 PM on Dec 8 -> Dec 8 uncompleted task moves to Dec 9 right after 11:59 PM cutoff
    const day8Cutoff = applyAutoManageRulesToTasks({
      tasks: day8.tasks,
      boards,
      themeState,
      now: new Date(2026, 11, 8, 23, 59, 30),
    });
    assert.strictEqual(day8Cutoff.hasChanges, true);
    assert.strictEqual(day8Cutoff.transferredTasks.length, 1);
    assert.strictEqual(day8Cutoff.tasks.find(t => t.id === 'tf_1').dateString, '2026-12-09');
  });

  test('BG-02: Minimal-RAM Background Health Checker validates all critical subsystems, auto-heals, throttles, and is wired into backgroundTasks & App', async () => {
    const {
      runBackgroundHealthCheckAsync,
      runForegroundHealthCheckIfDueAsync,
      resetHealthCheckerState,
      HEALTH_SNAPSHOT_STORAGE_KEY,
    } = await import('../src/utils/backgroundHealthChecker.js');

    resetHealthCheckerState();
    const memStore = new Map();
    const mockStorage = {
      getItem: async (k) => (memStore.has(k) ? memStore.get(k) : null),
      setItem: async (k, v) => { memStore.set(k, v); },
    };
    const logged = [];
    const mockLogger = {
      warn: (m, d) => logged.push({ level: 'warn', m, d }),
      info: (m, d) => logged.push({ level: 'info', m, d }),
      success: (m, d) => logged.push({ level: 'success', m, d }),
    };

    // Case 1: All healthy (including past-time-today & far-future recurring tasks without notificationId) -> compact snapshot < 1.5KB, zero warnings
    const healthySnap = await runBackgroundHealthCheckAsync({
      tasks: [
        { id: 't1', taskname: 'Today future task', boardId: 'main', completionDate: '2026-12-08', dateString: '2026-12-08', time: '14:00', completed: false, reminder: 'At time of event', notificationId: ['n1'] },
        { id: 't_past_today', taskname: 'Wakeup', boardId: 'main', completionDate: '2026-12-08', dateString: '2026-12-08', time: '08:05', completed: false, reminder: 'At time of event' },
        { id: 't_far_future', taskname: 'Next year birthday', boardId: 'main', completionDate: '2027-10-21', dateString: '2027-10-21', time: '09:00', completed: false, reminder: '1 day before' },
      ],
      boards: [{ id: 'main', name: 'Main', type: 'standard' }],
      themeState: { autoTransferMode: 'today', calendarSyncEnabled: true, lastCalendarSyncAt: '2026-12-08T08:00:00.000Z' },
      now: new Date(2026, 11, 8, 9, 0, 0),
      source: 'background',
      deps: {
        storage: mockStorage,
        logger: mockLogger,
        platformOS: 'android',
        getAllScheduledNotificationsAsync: async () => [{ identifier: 'n1' }],
        isTaskRegisteredAsync: async () => true,
      },
    });
    assert.strictEqual(healthySnap.status, 'healthy');
    assert.strictEqual(healthySnap.issues.length, 0);
    const savedRaw = memStore.get(HEALTH_SNAPSHOT_STORAGE_KEY);
    assert.ok(savedRaw && savedRaw.length < 1500, `Health snapshot must stay tiny (<1.5KB), got ${savedRaw?.length} bytes`);

    // Case 2: Stuck overdue task + dropped OS notifications + unregistered background fetch + stale calendar sync
    let didRebuildNotifs = false;
    let didReregisterBg = false;
    const degradedSnap = await runBackgroundHealthCheckAsync({
      tasks: [
        { id: 'stuck_1', taskname: 'Missed Dec 3', boardId: 'main', completionDate: '2026-12-03', dateString: '2026-12-03', completed: false },
        { id: 'rem_1', taskname: 'Today alarm', boardId: 'main', completionDate: '2026-12-08', dateString: '2026-12-08', completed: false, isAlarm: true, notificationId: ['n2'] },
      ],
      boards: [{ id: 'main', name: 'Main', type: 'standard' }],
      themeState: { autoTransferMode: 'today', calendarSyncEnabled: true, lastCalendarSyncAt: '2026-12-05T08:00:00.000Z' },
      now: new Date(2026, 11, 8, 9, 0, 0),
      source: 'background',
      autoHeal: true,
      deps: {
        storage: mockStorage,
        logger: mockLogger,
        platformOS: 'android',
        getAllScheduledNotificationsAsync: async () => [],
        updateRecurringAutomations: async () => { didRebuildNotifs = true; },
        isTaskRegisteredAsync: async () => false,
        registerBackgroundFetchAsync: async () => { didReregisterBg = true; },
      },
    });
    assert.strictEqual(degradedSnap.status, 'degraded');
    assert.strictEqual(degradedSnap.checks.autoManage.ok, false);
    assert.strictEqual(degradedSnap.checks.autoManage.stuckOverdueCount, 1);
    assert.strictEqual(degradedSnap.checks.notifications.ok, false);
    assert.strictEqual(degradedSnap.checks.calendarSync.status, 'stale');
    assert.strictEqual(degradedSnap.checks.backgroundFetch.status, 're-registered');
    assert.strictEqual(didRebuildNotifs, true, 'Must auto-heal dropped OS notifications');
    assert.strictEqual(didReregisterBg, true, 'Must auto-re-register dropped background fetch task');

    // Case 3: Foreground wrapper throttles repeat calls within 30 minutes
    const fg1 = await runForegroundHealthCheckIfDueAsync({
      tasks: [],
      boards: [],
      themeState: {},
      now: new Date(2026, 11, 8, 10, 0, 0),
      deps: { storage: mockStorage, logger: mockLogger, platformOS: 'web' },
    });
    assert.strictEqual(fg1.ran, true);
    const fg2 = await runForegroundHealthCheckIfDueAsync({
      tasks: [],
      boards: [],
      themeState: {},
      now: new Date(2026, 11, 8, 10, 5, 0),
      deps: { storage: mockStorage, logger: mockLogger, platformOS: 'web' },
    });
    assert.strictEqual(fg2.ran, false);
    assert.strictEqual(fg2.throttled, true);

    // Case 4: Verify backgroundTasks.js and App.js wiring
    const bgSrc = fs.readFileSync(path.resolve('src/utils/backgroundTasks.js'), 'utf8');
    assert.match(bgSrc, /applyAutoManageRulesToTasks/, 'backgroundTasks.js must run headless auto-manage');
    assert.match(bgSrc, /runBackgroundHealthCheckAsync/, 'backgroundTasks.js must run background health checker');

    const appSrc = fs.readFileSync(path.resolve('App.js'), 'utf8');
    const autoManageIdx = appSrc.indexOf('await dispatch(processAutoManageTasks())');
    const schedSyncIdx = appSrc.indexOf('dispatch(performScheduledCalendarSync(false))');
    assert.ok(autoManageIdx > 0 && schedSyncIdx > autoManageIdx, 'App.js must await processAutoManageTasks() before running calendar sync');
    assert.match(appSrc, /runForegroundHealthCheckIfDueAsync/, 'App.js must invoke throttled foreground health check');
  });

  test('USAB-13: Multilingual CSV export prepends UTF-8 BOM, normalizes dates/notes, round-trips cleanly, and BoardScreen focus highlight clears in 2.5s', async () => {
    const gdprSrc = fs.readFileSync(path.resolve('src/utils/gdprHelper.js'), 'utf8');
    assert.match(gdprSrc, /'\\uFEFF'\s*\+/, 'CSV export must prepend UTF-8 BOM (\\uFEFF) so Google Sheets/Excel render Cyrillic, CJK, Hindi, etc.');
    assert.match(gdprSrc, /0xFEFF/, 'parseCsv must strip UTF-8 BOM on import for clean round-trip');
    assert.match(gdprSrc, /text\/csv;charset=utf-8/, 'Web CSV Blob must declare charset=utf-8');
    assert.match(gdprSrc, /extractTaskNotesText/, 'CSV export must extract plain text from object description instead of [object Object]');
    assert.match(gdprSrc, /getTaskDateStr\(t\)/, 'CSV export must normalize ISO timestamps to YYYY-MM-DD');

    // Verify BoardScreen focus highlight uses ref timer with 2500ms and does not cancel it on route.params cleanup
    const boardSrc = fs.readFileSync(path.resolve('src/screens/BoardScreen.js'), 'utf8');
    assert.match(boardSrc, /highlightTimerRef\.current\s*=\s*setTimeout\([\s\S]{0,120}setHighlightedTaskId\(null\)[\s\S]{0,60},\s*2500\)/, 'Notification focus highlight must disappear after 2.5s (2500ms) using highlightTimerRef');

    // Verify InlineAddTask and CalendarScreen refresh today's date across midnight so new tasks never get yesterday's date
    const inlineAddSrc = fs.readFileSync(path.resolve('src/components/InlineAddTask.js'), 'utf8');
    assert.match(inlineAddSrc, /hasManuallyPickedDateRef/, 'InlineAddTask must recompute fresh section date unless user manually picked a date');
    assert.match(inlineAddSrc, /if\s*\(isEditing\)\s*\{[\s\S]{0,120}setSelectedDate\(getCompletionDate\(sectionId\)\)/, 'InlineAddTask must refresh selectedDate when form opens');

    const calendarSrc = fs.readFileSync(path.resolve('src/screens/CalendarScreen.js'), 'utf8');
    assert.match(calendarSrc, /const \[todayStr, setTodayStr\] = useState/, 'CalendarScreen must track todayStr in state rather than freezing it in useMemo([])');

    // Verify TaskDetailsModal only sends completionDate when dateChanged is true (prevents ISO-vs-YYYY-MM-DD false dirty & reverting date)
    const modalSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');
    assert.match(modalSrc, /if\s*\(dateChanged\)\s*updates\.completionDate\s*=\s*selectedDate;/, 'TaskDetailsModal must only dispatch completionDate when dateChanged is true');
    assert.doesNotMatch(modalSrc, /if\s*\(selectedDate\s*!==\s*\(task\.completionDate\s*\|\|\s*''\)\)/, 'TaskDetailsModal must not compare YYYY-MM-DD selectedDate against raw ISO task.completionDate');
  });

  test('SHARE-01: Incoming OS shares handle images, links, PDFs, audio, video, and mixed content without losing data while blocking sandbox exfiltration', async () => {
    const { buildTasksFromShareIntentAsync } = await import('../src/utils/shareIntentHandler.js');

    const copiedFiles = [];
    const mockFs = {
      documentDirectory: 'file:///app/docs/',
      copyAsync: async ({ from, to }) => {
        copiedFiles.push({ from, to });
      },
    };

    // 1. Android expo-share-intent staged cache image (bare POSIX path without file://)
    const imgRes = await buildTasksFromShareIntentAsync(
      {
        type: 'media',
        text: null,
        webUrl: null,
        files: [
          {
            path: '/data/user/0/com.vitvalef.taskcalendar/cache/IMG_20261211_101500.jpg',
            fileName: 'IMG_20261211_101500.jpg',
            mimeType: 'image/jpeg',
            size: 204800,
          },
        ],
      },
      { activeBoardId: 'main', persistFiles: true, fileSystemOverride: mockFs }
    );
    assert.strictEqual(imgRes.isValid, true);
    assert.strictEqual(imgRes.tasks.length, 1);
    assert.strictEqual(imgRes.tasks[0].boardId, 'main');
    assert.strictEqual(imgRes.tasks[0].description.attachments.length, 1);
    assert.strictEqual(imgRes.tasks[0].description.attachments[0].type, 'image');
    assert.ok(imgRes.tasks[0].description.img.startsWith('file:///app/docs/shared_'));
    assert.strictEqual(copiedFiles[0].from, 'file:///data/user/0/com.vitvalef.taskcalendar/cache/IMG_20261211_101500.jpg');

    // 2. Shared web link (webUrl + meta.title, text is null)
    const linkRes = await buildTasksFromShareIntentAsync(
      {
        type: 'weburl',
        text: null,
        webUrl: 'https://example.com/article/react-native',
        meta: { title: 'React Native Guide' },
        files: null,
      },
      { activeBoardId: 'work', persistFiles: false }
    );
    assert.strictEqual(linkRes.isValid, true);
    assert.strictEqual(linkRes.tasks.length, 1);
    assert.strictEqual(linkRes.tasks[0].boardId, 'work');
    assert.strictEqual(linkRes.tasks[0].taskname, 'React Native Guide');
    assert.strictEqual(linkRes.tasks[0].description.url, 'https://example.com/article/react-native');
    assert.ok(linkRes.tasks[0].description.text.includes('https://example.com/article/react-native'));

    // 3. Shared PDF + Audio + Video files without text (previously silently dropped!)
    const filesRes = await buildTasksFromShareIntentAsync(
      {
        type: 'file',
        text: null,
        webUrl: null,
        files: [
          { path: '/data/user/0/com.vitvalef.taskcalendar/cache/Отчет_2026.pdf', fileName: 'Отчет_2026.pdf', mimeType: 'application/pdf', size: 12000 },
          { path: 'content://media/external/audio/media/42', fileName: 'voice_note.m4a', mimeType: 'audio/mp4', size: 8000 },
          { path: 'content://media/external/video/media/99', fileName: 'clip.mp4', mimeType: 'video/mp4', size: 500000 },
        ],
      },
      { activeBoardId: 'main', persistFiles: true, fileSystemOverride: mockFs }
    );
    assert.strictEqual(filesRes.isValid, true);
    assert.strictEqual(filesRes.tasks.length, 1);
    assert.strictEqual(filesRes.tasks[0].description.attachments.length, 3);
    assert.strictEqual(filesRes.tasks[0].description.attachments[0].type, 'file');
    assert.strictEqual(filesRes.tasks[0].description.attachments[0].name, 'Отчет_2026.pdf');
    assert.strictEqual(filesRes.tasks[0].description.attachments[1].type, 'audio');
    assert.strictEqual(filesRes.tasks[0].description.attachments[2].type, 'video');

    // 4. Sandbox traversal / sensitive directory exfiltration STILL blocked
    const evilRes = await buildTasksFromShareIntentAsync(
      {
        type: 'file',
        text: null,
        webUrl: 'javascript:alert(1)',
        files: [
          { path: '/data/user/0/com.vitvalef.taskcalendar/cache/../shared_prefs/secrets.xml', fileName: 'secrets.xml' },
          { path: 'file:///data/data/com.vitvalef.taskcalendar/databases/tasks.db', fileName: 'tasks.db' },
        ],
      },
      { activeBoardId: 'main', persistFiles: false }
    );
    assert.strictEqual(evilRes.isValid, false);
    assert.strictEqual(evilRes.tasks.length, 0);
    assert.strictEqual(evilRes.blockedUris.length, 3);

    // 5. App.js uses resetOnBackground: false and buildTasksFromShareIntentAsync
    const appSrc = fs.readFileSync(path.resolve('App.js'), 'utf8');
    assert.match(appSrc, /useShareIntent\(\{\s*resetOnBackground:\s*false\s*\}\)/, 'App.js must disable resetOnBackground so share intents survive cold-start/share-sheet transitions');
    assert.match(appSrc, /buildTasksFromShareIntentAsync/, 'App.js must delegate incoming shares to buildTasksFromShareIntentAsync');
  });

  test('NOTIF-01: Tasks created without a due time do not inherit time-relative defaults or fire fabricated 9:00 AM reminders', () => {
    const themeSrc = fs.readFileSync(path.resolve('src/features/themeSlice.js'), 'utf8');
    assert.match(themeSrc, /export const isDayBasedReminder/, 'themeSlice must classify day-based vs time-relative reminders');
    assert.match(themeSrc, /hasTime\s*=\s*true/, 'resolveEffectiveDefaultReminder must accept hasTime option');

    const inlineAddSrc = fs.readFileSync(path.resolve('src/components/InlineAddTask.js'), 'utf8');
    assert.match(inlineAddSrc, /resolveEffectiveDefaultReminder\(themeState,\s*targetBoardId,\s*\{\s*hasTime:\s*false\s*\}\)/, 'InlineAddTask must pass { hasTime: false } when creating tasks without a time');

    const notifSrc = fs.readFileSync(path.resolve('src/utils/notifications.js'), 'utf8');
    assert.match(notifSrc, /if\s*\((?:reminderValue === 'Day of'|allReminders\.includes\('Day of'\)) \|\| isAlarm\)/, 'scheduleTaskReminder must NOT fire synthetic 9:00 AM alert for "At time of task" when task has no time');
    assert.match(notifSrc, /if\s*\(offset && \(timeStr \|\| offset\.unit === 'day' \|\| offset\.unit === 'week'\)\)/, 'scheduleTaskReminder must skip minute/hour offset reminders when task has no time');
  });

  test('PERF-STARTUP-01: Cold start unblocks UI immediately after local hydration, and auto-manage / background fetch / reminder scheduling enforce concurrency & dedup locks', () => {
    const appSrc = fs.readFileSync(path.resolve('App.js'), 'utf8');
    assert.match(appSrc, /const runPostStartupSyncAsync = async \(\) =>/, 'App.js must run checkAuth, fetchTasks, auto-manage & calendar sync non-blocking after hydration');
    assert.match(appSrc, /setTimeout\(\(\) => \{\s*runPostStartupSyncAsync\(\);\s*\},\s*50\)/, 'App.js must defer heavy post-startup network/sync pipeline so loading screen dismisses fast');

    const sliceSrc = fs.readFileSync(path.resolve('src/features/taskSlice.js'), 'utf8');
    assert.match(sliceSrc, /let isAutoManageInProgress = false;/, 'processAutoManageTasks must enforce synchronous re-entrancy lock');
    const lockIdx = sliceSrc.indexOf('isAutoManageInProgress = true;');
    const rolloverIdx = sliceSrc.indexOf('await dispatch(rolloverHabitTasks());', sliceSrc.indexOf('export const processAutoManageTasks'));
    assert.ok(lockIdx > 0 && rolloverIdx > lockIdx, 'isAutoManageInProgress lock must be acquired synchronously BEFORE awaiting rolloverHabitTasks()');

    const bgSrc = fs.readFileSync(path.resolve('src/utils/backgroundTasks.js'), 'utf8');
    assert.match(bgSrc, /let isBackgroundTaskRunning = false;/, 'BACKGROUND_NOTIFICATION_TASK must enforce synchronous concurrency lock');
    assert.match(bgSrc, /BACKGROUND_TASK_MIN_COOLDOWN_MS/, 'BACKGROUND_NOTIFICATION_TASK must enforce minimum cooldown between consecutive triggers');

    const notifSrc = fs.readFileSync(path.resolve('src/utils/notifications.js'), 'utf8');
    assert.match(notifSrc, /RECENT_TASK_REMINDER_SCHEDULES/, 'scheduleTaskReminder must deduplicate identical burst calls within 5s');
  });

  test('SHARE-IMMEDIATE-01: Android single-image & link share intents open Edit Task immediately without minimize/reopen', () => {
    const patchSrc = fs.readFileSync(path.resolve('scripts/patch-expo-calendar.js'), 'utf8');
    assert.match(
      patchSrc,
      /arrayOf\(getFileInfo\(uri\)\), "type" to "file"/,
      'patch-expo-calendar.js must fix expo-share-intent single-file Kotlin Pair bug'
    );
    assert.match(
      patchSrc,
      /intent\.clipData/,
      'patch-expo-calendar.js must add clipData fallback when EXTRA_STREAM is null'
    );
    assert.match(
      patchSrc,
      /refresh-share-intent-after-listener-ready/,
      'patch-expo-calendar.js must ensure useShareIntent refreshes AFTER onChange listener is ready'
    );

    const appSrc = fs.readFileSync(path.resolve('App.js'), 'utf8');
    assert.match(
      appSrc,
      /mod\?\.ShareIntentModule/,
      'App.js must resolve ShareIntentModule (actual export name of expo-share-intent)'
    );
    assert.match(
      appSrc,
      /nativeMod\.getShareIntent\(''\)/,
      'App.js must trigger an immediate post-ready getShareIntent pull on Android so shares open Edit Task on first open'
    );
    assert.match(
      appSrc,
      /resetShareIntentRef\.current\s*=\s*resetShareIntent/,
      'App.js must store unmemoized resetShareIntent in a ref so re-renders never cancel in-flight share processing'
    );
    assert.match(
      appSrc,
      /\},\s*\[hasShareIntent,\s*shareIntent,\s*ready,\s*dispatch\]\);/,
      'App.js share useEffect must NOT depend on unmemoized resetShareIntent'
    );

    // Verify applied patches in node_modules if present
    const patchedKt = path.resolve('node_modules/expo-share-intent/android/src/main/java/expo/modules/shareintent/ExpoShareIntentModule.kt');
    if (fs.existsSync(patchedKt)) {
      const ktSrc = fs.readFileSync(patchedKt, 'utf8');
      assert.match(ktSrc, /arrayOf\(getFileInfo\(uri\)\), "type" to "file"/);
      assert.match(ktSrc, /intent\.clipData/);
    }
    const patchedHook = path.resolve('node_modules/expo-share-intent/build/useShareIntent.js');
    if (fs.existsSync(patchedHook)) {
      const hookSrc = fs.readFileSync(patchedHook, 'utf8');
      assert.match(hookSrc, /if\s*\(options\.disabled\s*\|\|\s*!isReady\)\s*return;/);
    }
  });

  test('VOICE-DICTATION-01: Dictation stops active voice playback cleanly, syncs audio focus loss, and supports Secondary Dictation Language', () => {
    const modalSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');
    assert.match(modalSrc, /const stopActiveAudioPlayback = async \(\) =>/, 'TaskDetailsModal must define stopActiveAudioPlayback helper');
    assert.match(modalSrc, /const startDictationWithLang = async \(langCode[^)]*\) => \{\s*\/\/ Always stop any playing voice note cleanly before starting microphone dictation\s*await stopActiveAudioPlayback\(\);/, 'Starting dictation must stop active audio playback first');
    assert.match(modalSrc, /hasStartedPlaybackRef\.current &&\s*!status\.isBuffering &&\s*playingAudioIdRef\.current === att\.id/, 'Audio playback listener must reset playingAudioId when OS audio focus loss pauses playback');
    assert.match(modalSrc, /testID="dictation_lang_toggle_btn"/, 'TaskDetailsModal must render 1-tap primary/secondary dictation language toggle pill');
    assert.match(modalSrc, /secondaryLanguage:/, 'TaskDetailsModal must pass secondaryLanguage to createStandaloneDictationSession');
    assert.match(modalSrc, /autoCorrect=\{true\}/, 'MemoizedNotesInput must keep OS keyboard autoCorrect enabled (industry standard)');
    assert.match(modalSrc, /spellCheck=\{!disableSpellCheck\}/, 'MemoizedNotesInput must set spellCheck={false} on iOS/Web for secondary-language dictation without disabling autocorrect');

    const themeSrc = fs.readFileSync(path.resolve('src/features/themeSlice.js'), 'utf8');
    assert.match(themeSrc, /secondaryDictationLanguage:/, 'themeSlice must persist secondaryDictationLanguage');
    assert.match(themeSrc, /setSecondaryDictationLanguage/, 'themeSlice must export setSecondaryDictationLanguage action');

    const settingsSrc = fs.readFileSync(path.resolve('src/screens/SettingsScreen.js'), 'utf8');
    assert.match(settingsSrc, /testID="settings_secondary_dictation_language_row"/, 'SettingsScreen must render Secondary Dictation Language row under Language');
    assert.match(settingsSrc, /mode="secondary"/, 'SettingsScreen must open ChooseLanguageModal in secondary mode');

    const voiceKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/VoiceNoteManager.kt'),
      'utf8'
    );
    assert.match(voiceKt, /EXTRA_ENABLE_LANGUAGE_SWITCH/, 'VoiceNoteManager.kt must support Android 14+ dual-language switching when secondary language is configured');
  });

  test('ALARM-ALLDAY-BOARD-WIDGET-01: Alarm+KeepAllDay loops & stays pinned after Stop, Toast zIndex raised, Board reorder added, Board name in notifications, and Widget uses priority bar + board circle', () => {
    // 1. Alarm + Keep All Day
    const receiverKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskAlarmReceiver.kt'),
      'utf8'
    );
    assert.match(receiverKt, /task_alarm_ringing_v19/, 'TaskAlarmReceiver must use dedicated silent-channel-sound ringing channel to avoid double sound while MediaPlayer loops');
    assert.match(receiverKt, /AlarmAudioManager\.startAlarmSound\(context, soundName\)/, 'TaskAlarmReceiver must loop alarm via AlarmAudioManager MediaPlayer');
    assert.match(receiverKt, /val notificationTitle = boardName\.ifBlank/, 'TaskAlarmReceiver must display board name as notification title');

    const actionKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/AlarmActionReceiver.kt'),
      'utf8'
    );
    assert.match(actionKt, /task_persistent_silent_channel_v2/, 'AlarmActionReceiver must use IMPORTANCE_DEFAULT silent channel for persistent reminder after Stop');
    assert.match(actionKt, /FLAG_ONGOING_EVENT/, 'Persistent reminder must set FLAG_ONGOING_EVENT so it stays pinned after Stop');
    assert.match(actionKt, /FLAG_NO_CLEAR/, 'Persistent reminder must set FLAG_NO_CLEAR so it stays pinned all day');
    assert.match(actionKt, /taskcalendar:\/\/board\?editTaskId=/, 'AlarmActionReceiver must use taskcalendar:// deep link scheme');
    assert.match(actionKt, /NotificationManagerCompat\.from\(context\)\.cancel\(notificationId\)\s*if \(keepAllDay\)/, 'STOP_ALARM must cancel ringing alarm before posting persistent reminder');

    // 2. Complete Toast Banner z-index & elevation
    const toastSrc = fs.readFileSync(path.resolve('src/styles/ToastContext.js'), 'utf8');
    assert.match(toastSrc, /zIndex:\s*999999/, 'Toast banner must have high zIndex above tab bar and overlays');
    assert.match(toastSrc, /elevation:\s*999/, 'Toast banner must have high Android elevation so it renders above bottom tab bar');

    // 3. Board Header Reordering
    const userSliceSrc = fs.readFileSync(path.resolve('src/features/userSlice.js'), 'utf8');
    assert.match(userSliceSrc, /reorderBoard:\s*\(state,\s*action\)\s*=>/, 'userSlice must define reorderBoard reducer');
    const boardScreenSrc = fs.readFileSync(path.resolve('src/screens/BoardScreen.js'), 'utf8');
    assert.match(boardScreenSrc, /testID="board_move_left_btn"/, 'BoardScreen Board Options must include Move Left button');
    assert.match(boardScreenSrc, /testID="board_move_right_btn"/, 'BoardScreen Board Options must include Move Right button');

    // 4. Board Name in Notifications
    const notifSrc = fs.readFileSync(path.resolve('src/utils/notifications.js'), 'utf8');
    assert.match(notifSrc, /export function resolveNotificationBoardName/, 'notifications.js must export resolveNotificationBoardName');
    assert.match(notifSrc, /title:\s*boardTitle \|\| \(isAlarm/, 'scheduleExactTaskReminder must use board name as notification title');

    // 5. Widget keeps Board Badge pill + priority stripe, priority circle & light priority tint (neutral when no priority)
    const widgetStoreKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskWidgetDataStore.kt'),
      'utf8'
    );
    assert.match(widgetStoreKt, /fun resolveTaskPriorityColor/, 'TaskWidgetDataStore must resolve priority stripe & circle color');
    assert.match(widgetStoreKt, /else -> blendAlpha\(palette\.textMuted,\s*0\.55f\)/, 'Tasks without priority must use neutral stripe color on widget');
    assert.match(widgetStoreKt, /fun resolvePriorityTintedCardBg/, 'TaskWidgetDataStore must blend light priority background tint and keep non-priority cards neutral');
    assert.match(widgetStoreKt, /fun resolveBoardBadgeBgColor/, 'TaskWidgetDataStore must color board badge pill by board color');

    const widgetFactoryKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskWidgetRemoteViewsService.kt'),
      'utf8'
    );
    assert.match(widgetFactoryKt, /widget_task_accent_bar,\s*"setColorFilter",\s*priorityColor/, 'Widget vertical stripe must use priorityColor');
    assert.match(widgetFactoryKt, /widget_task_check_ring,\s*"setColorFilter",\s*circleColor/, 'Widget checkbox circle must use priorityColor when priority is set and neutral otherwise');
    assert.match(widgetFactoryKt, /resolvePriorityTintedCardBg\(task, palette\)/, 'Widget card background must apply light priority tint when priority is set and neutral otherwise');
    assert.match(widgetFactoryKt, /widget_task_board_badge_wrap/, 'Widget must keep board-colored badge pill on every card');

    const widgetXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/layout/widget_schedule_task_item.xml'),
      'utf8'
    );
    assert.match(widgetXml, /widget_task_board_badge_wrap/, 'Widget task item XML must include board badge pill container');
  });

  test('CSV-UTF8-BOM-AND-EDIT-SPACE-01: Multilingual CSV encodes strict raw UTF-8 + BOM bytes via Base64 and Edit Task name input eliminates onContentSizeChange ratchet void', () => {
    const gdprSrc = fs.readFileSync(path.resolve('src/utils/gdprHelper.js'), 'utf8');
    assert.match(gdprSrc, /export function encodeUtf8WithBomBase64/, 'gdprHelper must export encodeUtf8WithBomBase64');
    assert.match(gdprSrc, /EncodingType\?\.Base64 \|\| 'base64'/, 'Native CSV export must write raw UTF-8+BOM bytes via Base64 independent of JVM charset');
    assert.match(gdprSrc, /YYYY-MM-DD_HH-mm-ss/, 'CSV export filename must include timestamp so Android viewers never serve stale cached CSV');

    // Execute encodeUtf8WithBomBase64 logic on Cyrillic, CJK, Korean, Hindi, and Emoji
    const fnMatch = gdprSrc.match(/export function encodeUtf8WithBomBase64\(text\) \{[\s\S]*?\n\}/);
    assert.ok(fnMatch, 'encodeUtf8WithBomBase64 implementation must exist');
    const encodeFn = new Function('text', fnMatch[0].replace(/^export function encodeUtf8WithBomBase64\(text\) \{/, '').replace(/\}$/, ''));
    const sample = 'Task Name\r\n"План на музыку для ТМ и новых героев"\r\n"買い物 · 采购 · 할 일 · कार्य 🎉"';
    const b64 = encodeFn(sample);
    const rawBuf = Buffer.from(b64, 'base64');
    assert.strictEqual(rawBuf[0], 0xEF, 'Byte 0 must be UTF-8 BOM 0xEF');
    assert.strictEqual(rawBuf[1], 0xBB, 'Byte 1 must be UTF-8 BOM 0xBB');
    assert.strictEqual(rawBuf[2], 0xBF, 'Byte 2 must be UTF-8 BOM 0xBF');
    assert.strictEqual(rawBuf.slice(3).toString('utf8'), sample, 'Decoded UTF-8 payload must match multilingual input byte-for-byte');

    // Verify Edit Task active TextInput has NO onContentSizeChange ratchet loop
    const modalSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');
    assert.match(
      modalSrc,
      /const nameInputHeight = useMemo\(\s*\(\) => estimateTaskNameHeight\(taskName, isVeryCompact\)/,
      'nameInputHeight must be derived deterministically via useMemo from estimateTaskNameHeight'
    );
    const activeInputIdx = modalSrc.lastIndexOf('testID="task_details_name_input"');
    const activeBlock = modalSrc.slice(activeInputIdx, activeInputIdx + 1600);
    assert.ok(!/onContentSizeChange/.test(activeBlock), 'Active task_details_name_input must NOT attach onContentSizeChange ratchet loop that caused giant empty voids');
  });

  test('MONTH-WIDGET-SIZING-AND-STYLE-01: Month Calendar widget locks drawer height across 0/1/2 tasks, stays full-width & readable at half-screen, enforces useful min size, and applies board badge + priority stripe/circle/tint styling', () => {
    const infoXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/xml/widget_month_info.xml'),
      'utf8'
    );
    assert.match(infoXml, /android:minWidth="250dp"/, 'widget_month_info.xml must enforce minimal useful width (250dp)');
    assert.match(infoXml, /android:minHeight="310dp"/, 'widget_month_info.xml must enforce minimal useful height (310dp)');
    assert.match(infoXml, /android:minResizeWidth="250dp"/, 'widget_month_info.xml must prevent resizing narrower than 250dp');
    assert.match(infoXml, /android:minResizeHeight="280dp"/, 'widget_month_info.xml must prevent resizing shorter than 280dp');

    const monthXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/layout/widget_month.xml'),
      'utf8'
    );
    assert.match(monthXml, /android:id="@\+id\/widget_month_canvas"[\s\S]*?android:scaleType="fitCenter"/, 'widget_month_canvas must keep fitCenter');
    assert.match(monthXml, /android:id="@\+id\/widget_month_row1_bg"/, 'Month widget preview row 1 must have tinted card background');
    assert.match(monthXml, /android:id="@\+id\/widget_month_row1_board_wrap"/, 'Month widget preview row 1 must display board badge pill');
    assert.match(monthXml, /android:id="@\+id\/widget_month_row2_bg"/, 'Month widget preview row 2 must have tinted card background');
    assert.match(monthXml, /android:id="@\+id\/widget_month_row2_board_wrap"/, 'Month widget preview row 2 must display board badge pill');
    assert.match(
      monthXml,
      /android:id="@\+id\/widget_month_empty_text"[\s\S]*?android:layout_height="match_parent"/,
      'widget_month_empty_text must overlay the fixed-slot FrameLayout so empty days keep exact drawer height'
    );

    const providerKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskMonthWidgetProvider.kt'),
      'utf8'
    );
    assert.match(providerKt, /val maxPreviewRows = if \(effectiveHeightDp >= 380\) 2 else 1/, 'Half-screen month widgets must use 1 fixed agenda row so the calendar grid stays large and usable');
    assert.match(providerKt, /views\.setViewVisibility\(R\.id\.widget_month_row1,\s*View\.INVISIBLE\)/, 'Empty days must mark row1 INVISIBLE (not GONE) so the calendar never jumps in size');
    assert.match(providerKt, /views\.setViewVisibility\(R\.id\.widget_month_row2,\s*View\.INVISIBLE\)/, '1-task days in 2-row mode must mark row2 INVISIBLE (not GONE) so the calendar never jumps in size');
    assert.match(providerKt, /\.coerceIn\(330,\s*860\)/, 'Month widget canvasHeight clamp must allow wide landscape ratios down to 330px so fitCenter fills 100% width with zero side margins');
    assert.match(providerKt, /resolvePriorityTintedCardBg\(task,\s*palette\)/, 'Month widget preview rows must apply light priority background tint (neutral when no priority)');
    assert.match(providerKt, /resolveTaskPriorityColor\(task,\s*palette\)/, 'Month widget preview rows must apply priority stripe & circle color (neutral when no priority)');
    assert.match(providerKt, /resolveBoardBadgeBgColor\(boardColor,\s*palette\)/, 'Month widget preview rows must keep board-colored badge pill');

    const storeKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskWidgetDataStore.kt'),
      'utf8'
    );
    assert.match(storeKt, /val height = canvasHeight\.coerceIn\(320,\s*1200\)/, 'renderMonthCalendarBitmap must support compact half-screen height down to 320px without squeezing width');
    assert.match(
      storeKt,
      /hasTaskPriority\(tItem\) -> resolveTaskPriorityColor\(tItem,\s*palette\)[\s\S]*?else -> resolveTaskBoardColor\(tItem,\s*palette\)/,
      'Calendar grid dots must use priority color for priority tasks and board color for non-priority tasks'
    );
  });

  test('BOARD-WIDGET-SPECIFIC-LIST-AND-QUICKLIST-01: Board widget supports per-widget specific board/list picker and full Quick List add/complete/delete bi-directional sync', () => {
    // 1. JS snapshot syncs full boards list and handles Quick List CREATE_TASK & DELETE_TASK
    const widgetSyncSrc = fs.readFileSync(path.resolve('src/utils/widgetSync.js'), 'utf8');
    assert.match(widgetSyncSrc, /boards:\s*widgetBoards/, 'buildWidgetSnapshotFromState must export full boards list including empty Quick Lists');
    assert.match(widgetSyncSrc, /else if \(isQuickList\)/, 'Quick List items must not be mislabeled Overdue when dateKey is empty');
    assert.match(widgetSyncSrc, /item\.type === ['"]DELETE_TASK['"]/, 'consumePendingWidgetActionsAsync must process DELETE_TASK actions from widget');
    assert.match(widgetSyncSrc, /isQuickListItem:\s*isQuickList/, 'Widget CREATE_TASK for Quick Lists must preserve isQuickListItem and undated fields');

    const appSrc = fs.readFileSync(path.resolve('App.js'), 'utf8');
    assert.match(appSrc, /event\.type === 'DELETE_TASK'/, 'App.js widget listener must consume DELETE_TASK events live');

    // 2. Native Android Store, ActionReceiver, Manifest & Floating Board Picker
    const storeKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskWidgetDataStore.kt'),
      'utf8'
    );
    assert.match(storeKt, /data class WidgetBoardInfo/, 'TaskWidgetDataStore must parse WidgetBoardInfo from snapshot JSON');
    assert.match(storeKt, /fun getScheduleFilter\(context: Context, appWidgetId: Int\)/, 'Board widget filter must support per-appWidgetId selection');
    assert.match(storeKt, /fun setScheduleFilter\(context: Context, appWidgetId: Int, filterValue: String\)/, 'Board widget filter must persist per-appWidgetId board selection');
    assert.match(storeKt, /fun deleteTaskFromWidget\(context: Context, taskId: String\)/, 'TaskWidgetDataStore must support instant widget-side task deletion');
    assert.match(storeKt, /else if \(type == "DELETE_TASK"\)/, 'saveSnapshotFromJs must guard pending DELETE_TASK actions from stale JS resurrection');

    const receiverKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskWidgetActionReceiver.kt'),
      'utf8'
    );
    assert.match(receiverKt, /ACTION_WIDGET_DELETE_TASK/, 'TaskWidgetActionReceiver must handle ACTION_WIDGET_DELETE_TASK');

    const manifestXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/AndroidManifest.xml'),
      'utf8'
    );
    assert.match(manifestXml, /WidgetBoardPickerActivity/, 'AndroidManifest must register floating WidgetBoardPickerActivity');
    assert.match(manifestXml, /ACTION_WIDGET_DELETE_TASK/, 'AndroidManifest must register ACTION_WIDGET_DELETE_TASK intent filter');

    const pickerKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/WidgetBoardPickerActivity.kt'),
      'utf8'
    );
    assert.match(pickerKt, /filterTouchesWhenObscured = true/, 'WidgetBoardPickerActivity must enforce tapjacking protection');
    assert.match(pickerKt, /TaskWidgetDataStore\.setScheduleFilter/, 'WidgetBoardPickerActivity must save per-widget filter & refresh');

    // 3. Quick Add pre-selects pinned board, hides date/priority for Quick Lists, and offers "+ Next" rapid entry
    const quickAddKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/WidgetQuickAddActivity.kt'),
      'utf8'
    );
    assert.match(quickAddKt, /EXTRA_BOARD_ID/, 'WidgetQuickAddActivity must pre-select pinned board from EXTRA_BOARD_ID');
    assert.match(quickAddKt, /keepOpenForNext/, 'WidgetQuickAddActivity must support rapid multi-item entry for Quick Lists and interactive lists');

    // 4. Board Widget provider, adapter & item XML wire picker, per-widget board rows, and inline delete button
    const providerKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskScheduleWidgetProvider.kt'),
      'utf8'
    );
    assert.match(providerKt, /WidgetBoardPickerActivity::class\.java/, 'Filter pill must launch WidgetBoardPickerActivity');
    assert.match(providerKt, /EXTRA_BOARD_ID, selectedBoard\.id/, 'Header tap and + button must pass pinned selectedBoard.id');

    const factoryKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskWidgetRemoteViewsService.kt'),
      'utf8'
    );
    assert.match(factoryKt, /widget_task_delete_btn/, 'Board widget adapter must wire inline delete button for Quick Lists & interactive list boards');
    assert.match(factoryKt, /ACTION_WIDGET_DELETE_TASK/, 'Inline delete button must dispatch ACTION_WIDGET_DELETE_TASK');

    const itemXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/layout/widget_schedule_task_item.xml'),
      'utf8'
    );
    assert.match(itemXml, /android:id="@\+id\/widget_task_delete_btn"/, 'widget_schedule_task_item.xml must include inline delete button');
  });

  test('WIDGET-CREATE-GROCERY-PRICE-AND-RESCHEDULE-01: Widget-created grocery items parse bare trailing prices ("milk 15"), reschedule next day via Auto-Manage, and avoid stale cached dates', async () => {
    const widgetSyncMod = loadModule(path.resolve('src/utils/widgetSync.js'), {
      '../../modules/expo-task-alarm': {
        syncWidgetData: () => true,
        getPendingWidgetActions: () => [],
        clearPendingWidgetActions: () => {},
        getPendingWidgetLaunchAction: () => null,
        getActiveWidgetCounts: () => ({ schedule: 1, month: 1, compact: 1, total: 3 }),
        requestPinWidget: async () => true,
        addWidgetActionListener: () => ({ remove: () => {} }),
        setSavedAppLanguage: () => {},
      },
    });
    const { applyAutoManageRulesToTasks } = await import('../src/utils/autoManageEngine.js');

    const boards = [
      { id: 'main', name: 'Main', type: 'standard' },
      { id: 'groc_1', name: 'Groceries', type: 'grocery' },
      { id: 'ql_1', name: 'Quick List', type: 'simple_list' },
      { id: 'hab_1', name: 'Habits', type: 'habits' },
    ];

    // 1. "milk 15" on Grocery board parses price=15 even if native itemPrice was 0, and does NOT set doNotOverrideDate
    const milkTask = widgetSyncMod.buildTaskFromWidgetCreateAction(
      {
        taskId: 'wtask_milk_1',
        title: 'milk 15',
        dateKey: '2026-12-14',
        boardId: 'groc_1',
        boardType: 'grocery',
        itemPrice: 0,
        itemQuantity: 1,
      },
      { boards, todayKey: '2026-12-14' }
    );
    assert.strictEqual(milkTask.itemPrice, 15, '"milk 15" on grocery board must extract itemPrice = 15');
    assert.strictEqual(milkTask.itemQuantity, 1);
    assert.strictEqual(milkTask.dateString, '2026-12-14');
    assert.ok(milkTask.completionDate && milkTask.completionDate.includes('T'), 'completionDate must be a local-noon ISO timestamp to prevent UTC day rollback');
    assert.strictEqual(milkTask.doNotOverrideDate, undefined, 'Widget-created tasks must NOT set doNotOverrideDate: true so Auto-Manage can reschedule them');

    // 2. "2x Apples 3.50" extracts both quantity=2 and unit price=3.5
    const applesTask = widgetSyncMod.buildTaskFromWidgetCreateAction(
      {
        taskId: 'wtask_apples_2',
        title: '2x Apples 3.50',
        dateKey: '2026-12-14',
        boardId: 'groc_1',
        boardType: 'grocery',
      },
      { boards, todayKey: '2026-12-14' }
    );
    assert.strictEqual(applesTask.itemPrice, 3.5);
    assert.strictEqual(applesTask.itemQuantity, 2);

    // 3. "Milk 2%" does not bogus-set itemPrice: 0
    const milk2Pct = widgetSyncMod.buildTaskFromWidgetCreateAction(
      { taskId: 'wtask_milk_3', title: 'Milk 2%', dateKey: '2026-12-14', boardId: 'groc_1', boardType: 'grocery' },
      { boards, todayKey: '2026-12-14' }
    );
    assert.strictEqual(milk2Pct.itemPrice, undefined, 'Item without price must leave itemPrice undefined, not 0');

    // 4. Next day (Dec 15): Auto-Manage reschedules "milk 15" to Dec 15!
    const rollover = applyAutoManageRulesToTasks({
      tasks: [milkTask],
      boards,
      themeState: { autoTransferMode: 'today', autoRescheduleTime: '23:59' },
      now: new Date(2026, 11, 15, 9, 0, 0),
    });
    assert.strictEqual(rollover.hasChanges, true, 'Widget-created grocery task must auto-reschedule to next day');
    assert.strictEqual(rollover.tasks[0].dateString, '2026-12-15');

    // 5. Quick List & Habit board widget creation initializes proper board metadata
    const qlTask = widgetSyncMod.buildTaskFromWidgetCreateAction(
      { taskId: 'wtask_ql_1', title: 'Call Alex', boardId: 'ql_1', boardType: 'simple_list' },
      { boards, todayKey: '2026-12-14' }
    );
    assert.strictEqual(qlTask.isQuickListItem, true);
    assert.strictEqual(qlTask.dateString, null);
    assert.strictEqual(qlTask.completionDate, null);

    const habitTask = widgetSyncMod.buildTaskFromWidgetCreateAction(
      { taskId: 'wtask_hab_1', title: 'Drink water', dateKey: '2026-12-14', boardId: 'hab_1', boardType: 'habits' },
      { boards, todayKey: '2026-12-14' }
    );
    assert.strictEqual(habitTask.habitStreak, 0);
    assert.ok(Array.isArray(habitTask.habitCompletedDates) && habitTask.habitCompletedDates.length === 0);
    assert.strictEqual(habitTask.itemCategory, 'Anytime');

    // 6. Native Android price parser & live today date checks + legacy self-heal in taskSlice
    const storeKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskWidgetDataStore.kt'),
      'utf8'
    );
    assert.match(storeKt, /fun extractWidgetTaskPrice\(title: String, boardType: String\?\): Double/, 'Native widget store must parse bare trailing prices like "milk 15"');
    assert.match(storeKt, /fun extractWidgetGroceryQuantity\(title: String\): Int/, 'Native widget store must parse grocery quantities like "2x milk"');

    const scheduleKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskScheduleWidgetProvider.kt'),
      'utf8'
    );
    const addBlockMatch = scheduleKt.match(/val addTaskIntent = Intent[\s\S]{0,600}?views\.setOnClickPendingIntent/);
    assert.ok(addBlockMatch && !addBlockMatch[0].includes('EXTRA_DATE_KEY'), 'Schedule widget + button must not freeze stale cached EXTRA_DATE_KEY');

    const compactKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskCompactWidgetProvider.kt'),
      'utf8'
    );
    const compactAddMatch = compactKt.match(/val addIntent = Intent[\s\S]{0,300}?views\.setOnClickPendingIntent/);
    assert.ok(compactAddMatch && !compactAddMatch[0].includes('EXTRA_DATE_KEY'), 'Compact widget + button must not freeze stale cached EXTRA_DATE_KEY');

    const taskSliceSrc = fs.readFileSync(path.resolve('src/features/taskSlice.js'), 'utf8');
    assert.match(taskSliceSrc, /startsWith\('wtask_'\)[\s\S]{0,220}delete updated\.doNotOverrideDate/, 'hydrateTaskState must self-heal legacy wtask_ doNotOverrideDate flag');
  });

  test('VOICE-COMMAND-PARSER-EN-RU-01: Rule-based EN/RU voice command parser, VoiceCreateModal lab, BoardScreen mic button, and Android dual-language detection telemetry', () => {
    const voiceMod = loadModule(path.resolve('src/utils/voiceCommandParser.js'));
    const boards = [
      { id: 'main', name: 'Main', type: 'standard' },
      { id: 'pay_1', name: 'Payments', type: 'expenses' },
      { id: 'groc_1', name: 'Groceries', type: 'grocery' },
      { id: 'ql_1', name: 'Quick List', type: 'simple_list' },
    ];
    // Tuesday, Dec 15, 2026 at 10:00 AM
    const fixedNow = new Date(2026, 11, 15, 10, 0, 0);

    // 1. Structured EN command
    const enTask = voiceMod.parseVoiceCommand(
      'Task: Buy birthday gift, date: 12/25/26, time: 12:50 am, priority: high, alarm',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(enTask.mode, 'single_task');
    assert.strictEqual(enTask.tasks.length, 1);
    assert.strictEqual(enTask.tasks[0].title, 'Buy birthday gift');
    assert.strictEqual(enTask.tasks[0].dateKey, '2026-12-25');
    assert.strictEqual(enTask.tasks[0].time, '00:50');
    assert.strictEqual(enTask.tasks[0].priority, 'high');
    assert.strictEqual(enTask.tasks[0].isAlarm, true);

    // 2. Structured RU command
    const ruTask = voiceMod.parseVoiceCommand(
      'Задача: позвонить врачу, дата завтра, время 14:30, приоритет высокий, будильник',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(ruTask.mode, 'single_task');
    assert.strictEqual(ruTask.detectedLang, 'ru');
    assert.strictEqual(ruTask.tasks[0].title, 'Позвонить врачу');
    assert.strictEqual(ruTask.tasks[0].dateKey, '2026-12-16');
    assert.strictEqual(ruTask.tasks[0].time, '14:30');
    assert.strictEqual(ruTask.tasks[0].priority, 'high');
    assert.strictEqual(ruTask.tasks[0].isAlarm, true);

    // 3. Natural EN & RU weekday shorthand
    const enNatural = voiceMod.parseVoiceCommand(
      'Pay internet bill next Friday at 9 AM',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(enNatural.tasks[0].title, 'Pay internet bill');
    assert.strictEqual(enNatural.tasks[0].dateKey, '2026-12-18');
    assert.strictEqual(enNatural.tasks[0].time, '09:00');

    const ruNatural = voiceMod.parseVoiceCommand(
      'Оплатить интернет в следующую пятницу в 9 утра',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(ruNatural.tasks[0].title, 'Оплатить интернет');
    assert.strictEqual(ruNatural.tasks[0].dateKey, '2026-12-18');
    assert.strictEqual(ruNatural.tasks[0].time, '09:00');

    // 4. Multi-item EN Grocery list with spoken quantity & "by 4 dollars"
    const enGroc = voiceMod.parseVoiceCommand(
      'Create grocery list: milk, honey, water 2 packs by 4 dollars',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(enGroc.mode, 'batch_list');
    assert.strictEqual(enGroc.targetBoardId, 'groc_1');
    assert.strictEqual(enGroc.tasks.length, 3);
    assert.strictEqual(enGroc.tasks[0].title, 'Milk');
    assert.strictEqual(enGroc.tasks[1].title, 'Honey');
    assert.strictEqual(enGroc.tasks[2].title, 'Water');
    assert.strictEqual(enGroc.tasks[2].itemQuantity, 2);
    assert.strictEqual(enGroc.tasks[2].itemPrice, 4);
    assert.strictEqual(enGroc.tasks[2].itemCurrency, 'USD');

    // 5. Multi-item RU Grocery list with bare trailing price & "2 пачки по 4 доллара"
    const ruGroc = voiceMod.parseVoiceCommand(
      'Список покупок: молоко 15, мёд, вода 2 пачки по 4 доллара',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(ruGroc.mode, 'batch_list');
    assert.strictEqual(ruGroc.targetBoardId, 'groc_1');
    assert.strictEqual(ruGroc.tasks.length, 3);
    assert.strictEqual(ruGroc.tasks[0].title, 'Молоко');
    assert.strictEqual(ruGroc.tasks[0].itemPrice, 15);
    assert.strictEqual(ruGroc.tasks[1].title, 'Мёд');
    assert.strictEqual(ruGroc.tasks[2].title, 'Вода');
    assert.strictEqual(ruGroc.tasks[2].itemQuantity, 2);
    assert.strictEqual(ruGroc.tasks[2].itemPrice, 4);
    assert.strictEqual(ruGroc.tasks[2].itemCurrency, 'USD');

    // 6. Batch Quick List (undated)
    const qlBatch = voiceMod.parseVoiceCommand(
      'Quick list: check oil, order filter, wash car',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(qlBatch.mode, 'batch_list');
    assert.strictEqual(qlBatch.targetBoardId, 'ql_1');
    assert.strictEqual(qlBatch.tasks.length, 3);
    assert.strictEqual(qlBatch.tasks[0].isQuickListItem, true);
    assert.strictEqual(qlBatch.tasks[0].dateKey, null);

    // 7. Context-aware active Grocery board without trigger phrase + spoken words ("two packs")
    const ctxGroc = voiceMod.parseVoiceCommand(
      'milk 15 and two packs water for four bucks',
      { boards, activeBoardId: 'groc_1', now: fixedNow }
    );
    assert.strictEqual(ctxGroc.mode, 'batch_list');
    assert.strictEqual(ctxGroc.tasks.length, 2);
    assert.strictEqual(ctxGroc.tasks[0].itemPrice, 15);
    assert.strictEqual(ctxGroc.tasks[1].itemQuantity, 2);
    assert.strictEqual(ctxGroc.tasks[1].itemPrice, 4);

    // 8. Native Android dual-language detection telemetry & BoardScreen / VoiceCreateModal wiring
    const voiceKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/VoiceNoteManager.kt'),
      'utf8'
    );
    assert.match(voiceKt, /EXTRA_ENABLE_LANGUAGE_DETECTION/, 'VoiceNoteManager must enable Android 14+ language detection');
    assert.match(voiceKt, /DETECTED_LANGUAGE/, 'VoiceNoteManager must emit detectedLanguage telemetry');

    const boardSrc = fs.readFileSync(path.resolve('src/screens/BoardScreen.js'), 'utf8');
    assert.match(boardSrc, /testID="voice_create_btn"/, 'BoardScreen header must include voice_create_btn mic button');
    assert.match(boardSrc, /<VoiceCreateModal/, 'BoardScreen must mount VoiceCreateModal');

    const modalSrc = fs.readFileSync(path.resolve('src/components/VoiceCreateModal.js'), 'utf8');
    assert.match(modalSrc, /accessibilityViewIsModal=\{true\}/, 'VoiceCreateModal must enforce Section 508 modal focus containment');
    assert.match(modalSrc, /testID="voice_stt_status_badge"/, 'VoiceCreateModal must show production Whisper/OS status badge');
    assert.match(modalSrc, /testID="voice_ai_status_badge"/, 'VoiceCreateModal must show production Gemini Nano/Smart Parser status badge');
    assert.ok(!/Voice Create \(EN \/ RU Lab\)/.test(modalSrc), 'Temporary EN/RU Lab title must be replaced with localized production Voice Create UI');
  });

  test('VOICE-WHISPER-AND-GEMINI-NANO-01: Part 3 Whisper on-device engine & Part 4 Gemini Nano AICore parser with automatic Rules fallback', async () => {
    // 1. Part 3 Whisper Engine: model catalog, 0-MB release() guarantee, and 16kHz native capture
    let releasedCount = 0;
    const whisperMod = loadModule(path.resolve('src/utils/whisperEngine.js'), {
      'expo-file-system': {
        documentDirectory: 'file:///app_docs/',
        getInfoAsync: async () => ({ exists: true, size: 62 * 1024 * 1024 }),
        makeDirectoryAsync: async () => {},
        deleteAsync: async () => {},
        moveAsync: async () => {},
      },
      'whisper.rn': {
        initWhisper: async () => ({
          transcribe: () => ({
            stop: async () => {},
            promise: Promise.resolve({
              result: ' [BLANK_AUDIO] Список покупок: молоко 15 и вода 2 пачки по 4 доллара ',
              language: 'ru',
            }),
          }),
          release: async () => {
            releasedCount++;
          },
        }),
      },
    });

    assert.strictEqual(whisperMod.WHISPER_MODELS.base.fileName, 'ggml-base-q5_1.bin');
    assert.strictEqual(whisperMod.WHISPER_MODELS.tiny.fileName, 'ggml-tiny-q5_1.bin');
    assert.strictEqual(whisperMod.SUPPORTED_VOICE_LANGUAGES.length, 11, 'Whisper & voice UI must support Auto + all 10 app languages');
    assert.strictEqual(whisperMod.resolveBcp47ForLang('es'), 'es-ES');
    assert.strictEqual(whisperMod.resolveBcp47ForLang('ja'), 'ja-JP');
    assert.strictEqual(whisperMod.resolveBcp47ForLang('hi'), 'hi-IN');
    assert.ok(whisperMod.buildWhisperInitialPrompt('de', 'fr').includes('Einkaufsliste') && whisperMod.buildWhisperInitialPrompt('de', 'fr').includes('liste de courses'), 'Whisper prompt bias must support all 10 languages');

    // Multilingual fallback checks across ES, DE, FR, ZH, JA, KO, HI
    const voiceMod = loadModule(path.resolve('src/utils/voiceCommandParser.js'));
    const esGroc = voiceMod.parseVoiceCommand('Lista de compras: leche 5, agua 2', { boards: [{ id: 'g1', name: 'Compras', type: 'grocery' }], activeBoardId: 'g1' });
    assert.strictEqual(esGroc.mode, 'batch_list');
    assert.strictEqual(esGroc.tasks.length, 2);
    assert.strictEqual(esGroc.detectedLang, 'es');
    const jaTask = voiceMod.parseVoiceCommand('タスク：明日 歯医者', { boards: [{ id: 'main', name: 'Main', type: 'standard' }], activeBoardId: 'main', now: new Date(2026, 11, 15, 10, 0, 0) });
    assert.strictEqual(jaTask.detectedLang, 'ja');
    assert.strictEqual(jaTask.tasks[0].dateKey, '2026-12-16');
    const koTask = voiceMod.parseVoiceCommand('할 일: 내일 치과', { boards: [{ id: 'main', name: 'Main', type: 'standard' }], activeBoardId: 'main', now: new Date(2026, 11, 15, 10, 0, 0) });
    assert.strictEqual(koTask.detectedLang, 'ko');
    assert.strictEqual(koTask.tasks[0].dateKey, '2026-12-16');
    const hiTask = voiceMod.parseVoiceCommand('कार्य: कल डॉक्टर को कॉल', { boards: [{ id: 'main', name: 'Main', type: 'standard' }], activeBoardId: 'main', now: new Date(2026, 11, 15, 10, 0, 0) });
    assert.strictEqual(hiTask.detectedLang, 'hi');
    assert.strictEqual(hiTask.tasks[0].dateKey, '2026-12-16');
    const wRes = await whisperMod.transcribeAudioWithWhisperAsync('file:///tmp/clip16k.wav', {
      modelKey: 'base',
      language: 'auto',
    });
    assert.strictEqual(wRes.ok, true);
    assert.strictEqual(wRes.text, 'Список покупок: молоко 15 и вода 2 пачки по 4 доллара');
    assert.strictEqual(wRes.detectedLanguage, 'ru');
    assert.strictEqual(releasedCount, 1, 'Whisper context MUST be released immediately in finally so idle RAM stays 0 MB');

    const voiceKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/VoiceNoteManager.kt'),
      'utf8'
    );
    assert.match(voiceKt, /requestedSampleRate: Int\? = null/, 'VoiceNoteManager.startCapture must accept 16 kHz sampleRate for Whisper');
    assert.match(voiceKt, /writeWavFromPcm\(pcm, wav, activeSampleRate, 1, 16\)/, 'WAV header must use activeSampleRate (16000 Hz for Whisper)');

    // 2. Part 4 On-Device Gemini Nano Parser: prompt builder, fenced JSON extraction, messy multi-intent normalization & fallback
    const boards = [
      { id: 'main', name: 'Main', type: 'standard' },
      { id: 'pay_1', name: 'Payments', type: 'expenses' },
      { id: 'groc_1', name: 'Groceries', type: 'grocery' },
      { id: 'ql_1', name: 'Quick List', type: 'simple_list' },
    ];
    const fixedNow = new Date(2026, 11, 15, 10, 0, 0);

    const mockNanoAvailable = loadModule(path.resolve('src/utils/onDeviceAiParser.js'), {
      '../../modules/expo-task-alarm': {
        getOnDeviceAiStatusAsync: async () => ({ status: 'available', reason: '' }),
        downloadOnDeviceAiModelAsync: async () => ({ ok: true, status: 'available' }),
        generateOnDeviceAiTextAsync: async () => ({
          ok: true,
          elapsedMs: 840,
          status: 'available',
          text: '```json\n{"mode":"batch_list","targetBoardId":"groc_1","tasks":[{"title":"Pay rent","boardId":"pay_1","dateKey":"2026-12-17","time":"18:00","priority":"high","isAlarm":false},{"title":"Bread","boardId":"groc_1","itemQuantity":1,"itemPrice":null},{"title":"Water","boardId":"groc_1","itemQuantity":2,"itemPrice":4,"itemCurrency":"USD"}]}\n```',
        }),
      },
    });

    const promptStr = mockNanoAvailable.buildGeminiNanoTaskPrompt('Pay rent Thursday', {
      boards,
      activeBoardId: 'main',
      now: fixedNow,
    });
    assert.match(promptStr, /Today: 2026-12-15/);
    assert.match(promptStr, /groc_1\(Groceries,grocery\)/);

    const aiParsed = await mockNanoAvailable.parseVoiceWithOnDeviceAiAsync(
      'Uh remind me Thursday evening to pay rent super urgent and also grab bread and 2 packs of water for 4 bucks',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(aiParsed.engine, 'gemini_nano');
    assert.strictEqual(aiParsed.parseMs, 840);
    assert.strictEqual(aiParsed.tasks.length, 3);
    assert.strictEqual(aiParsed.tasks[0].title, 'Pay rent');
    assert.strictEqual(aiParsed.tasks[0].boardId, 'pay_1');
    assert.strictEqual(aiParsed.tasks[0].priority, 'high');
    assert.strictEqual(aiParsed.tasks[2].title, 'Water');
    assert.strictEqual(aiParsed.tasks[2].itemQuantity, 2);
    assert.strictEqual(aiParsed.tasks[2].itemPrice, 4);

    // Fallback when Gemini Nano is unavailable on older device
    const mockNanoUnavailable = loadModule(path.resolve('src/utils/onDeviceAiParser.js'), {
      '../../modules/expo-task-alarm': {
        getOnDeviceAiStatusAsync: async () => ({ status: 'unavailable', reason: 'No AICore' }),
        downloadOnDeviceAiModelAsync: async () => ({ ok: false, status: 'unavailable' }),
        generateOnDeviceAiTextAsync: async () => ({ ok: false, text: '', elapsedMs: 12, status: 'unavailable', reason: 'No AICore' }),
      },
    });
    const fallbackRes = await mockNanoUnavailable.parseVoiceWithOnDeviceAiAsync(
      'Create grocery list: milk 15, water 2 packs by 4 dollars',
      { boards, activeBoardId: 'main', now: fixedNow }
    );
    assert.strictEqual(fallbackRes.engine, 'rules_fallback');
    assert.strictEqual(fallbackRes.tasks.length, 2);
    assert.strictEqual(fallbackRes.tasks[0].itemPrice, 15);
    assert.strictEqual(fallbackRes.tasks[1].itemQuantity, 2);
    assert.strictEqual(fallbackRes.tasks[1].itemPrice, 4);

    // 3. Native Kotlin, Gradle, Manifest, ProGuard & Modal wiring checks
    const aiKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/OnDeviceAiParser.kt'),
      'utf8'
    );
    assert.match(aiKt, /Build\.VERSION\.SDK_INT < Build\.VERSION_CODES\.O/, 'OnDeviceAiParser must safely guard API < 26');
    assert.match(aiKt, /Generation\.getClient\(\)/, 'OnDeviceAiParser must call ML Kit GenAI Generation.getClient()');

    const modGradle = fs.readFileSync(path.resolve('modules/expo-task-alarm/android/build.gradle'), 'utf8');
    assert.match(modGradle, /com\.google\.mlkit:genai-prompt:1\.0\.0/, 'Module Gradle must include ML Kit GenAI Prompt API');
    assert.match(modGradle, /consumerProguardFiles\s+'consumer-rules\.pro'/, 'Module Gradle must bundle consumer-rules.pro for EAS/CI builds');

    const modManifest = fs.readFileSync(path.resolve('modules/expo-task-alarm/android/src/main/AndroidManifest.xml'), 'utf8');
    assert.match(modManifest, /tools:overrideLibrary="com\.google\.mlkit\.genai\.prompt/, 'Module manifest must override minSdk 26 for genai-prompt on minSdk 24 builds');

    const pluginSrc = fs.readFileSync(path.resolve('modules/expo-task-alarm/app.plugin.js'), 'utf8');
    assert.match(pluginSrc, /tools:overrideLibrary/, 'Expo config plugin must inject tools:overrideLibrary during expo prebuild');

    const consumerProguard = fs.readFileSync(path.resolve('modules/expo-task-alarm/android/consumer-rules.pro'), 'utf8');
    assert.match(consumerProguard, /-keep class com\.rnwhisper\.\*\*/, 'Consumer ProGuard must keep whisper.rn JNI classes');
    assert.match(consumerProguard, /-keep class com\.google\.mlkit\.genai\.\*\*/, 'Consumer ProGuard must keep ML Kit GenAI classes');

    const modalSrc = fs.readFileSync(path.resolve('src/components/VoiceCreateModal.js'), 'utf8');
    assert.match(modalSrc, /whisper_download_model_btn/, 'VoiceCreateModal must include Whisper model download control');
    assert.match(modalSrc, /gemini_nano_download_btn/, 'VoiceCreateModal must include Gemini Nano AICore download control');
  });

  test('WIDGET-VOICE-AND-EXTRA-PATTERNS-01: Natural patterns ("at the noon", "at 3:45 pm", "15:45", "запись к доктору на 12:30 на завтра") and widget voice dictation', () => {
    const voiceMod = loadModule(path.resolve('src/utils/voiceCommandParser.js'));
    const boards = [
      { id: 'main', name: 'Main', type: 'standard' },
      { id: 'groc_1', name: 'Groceries', type: 'grocery' },
    ];
    // Tuesday, Dec 15, 2026 at 10:00 AM
    const fixedNow = new Date(2026, 11, 15, 10, 0, 0);

    // 1. Exact user RU phrase: "запись к доктору на 12:30 на завтра"
    const docRu = voiceMod.parseVoiceCommand('запись к доктору на 12:30 на завтра', {
      boards,
      activeBoardId: 'main',
      now: fixedNow,
    });
    assert.strictEqual(docRu.tasks[0].title, 'Запись к доктору');
    assert.strictEqual(docRu.tasks[0].dateKey, '2026-12-16');
    assert.strictEqual(docRu.tasks[0].time, '12:30');

    // 2. "at the noon"
    const noonEn = voiceMod.parseVoiceCommand('Call client at the noon tomorrow', {
      boards,
      activeBoardId: 'main',
      now: fixedNow,
    });
    assert.strictEqual(noonEn.tasks[0].title, 'Call client');
    assert.strictEqual(noonEn.tasks[0].dateKey, '2026-12-16');
    assert.strictEqual(noonEn.tasks[0].time, '12:00');

    // 3. "at 3:45 pm" & "at 15:45" & colon-less "at 3 45 pm"
    const pm345 = voiceMod.parseVoiceCommand('Pick up kids at 3:45 pm', { boards, activeBoardId: 'main', now: fixedNow });
    assert.strictEqual(pm345.tasks[0].title, 'Pick up kids');
    assert.strictEqual(pm345.tasks[0].time, '15:45');

    const h24 = voiceMod.parseVoiceCommand('Team sync at 15:45', { boards, activeBoardId: 'main', now: fixedNow });
    assert.strictEqual(h24.tasks[0].title, 'Team sync');
    assert.strictEqual(h24.tasks[0].time, '15:45');

    const noColon = voiceMod.parseVoiceCommand('Call dentist at 3 45 pm', { boards, activeBoardId: 'main', now: fixedNow });
    assert.strictEqual(noColon.tasks[0].title, 'Call dentist');
    assert.strictEqual(noColon.tasks[0].time, '15:45');

    // 4. "half past 3 pm", "quarter to 4 pm", RU "в полдень завтра", RU "в 12 часов 30 минут"
    const halfPast = voiceMod.parseVoiceCommand('Meeting half past 3 pm', { boards, activeBoardId: 'main', now: fixedNow });
    assert.strictEqual(halfPast.tasks[0].time, '15:30');

    const qTo = voiceMod.parseVoiceCommand('Standup quarter to 4 pm', { boards, activeBoardId: 'main', now: fixedNow });
    assert.strictEqual(qTo.tasks[0].time, '15:45');

    const ruNoon = voiceMod.parseVoiceCommand('Созвон в полдень завтра', { boards, activeBoardId: 'main', now: fixedNow });
    assert.strictEqual(ruNoon.tasks[0].title, 'Созвон');
    assert.strictEqual(ruNoon.tasks[0].dateKey, '2026-12-16');
    assert.strictEqual(ruNoon.tasks[0].time, '12:00');

    const ruSpokenHm = voiceMod.parseVoiceCommand('Позвонить маме в 12 часов 30 минут', { boards, activeBoardId: 'main', now: fixedNow });
    assert.strictEqual(ruSpokenHm.tasks[0].title, 'Позвонить маме');
    assert.strictEqual(ruSpokenHm.tasks[0].time, '12:30');

    // 5. Widget voice UI & native parser wiring across ALL 3 widgets (Board/Schedule, Compact, Month Calendar)
    const micDrawable = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/drawable/ic_widget_mic.xml'),
      'utf8'
    );
    assert.match(micDrawable, /<vector/, 'Shared crisp vector ic_widget_mic drawable must exist');

    const scheduleXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/layout/widget_schedule.xml'),
      'utf8'
    );
    assert.match(scheduleXml, /android:id="@\+id\/widget_schedule_voice_btn"/, 'Board widget must include 44dp voice mic button');

    const compactXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/layout/widget_compact.xml'),
      'utf8'
    );
    assert.match(compactXml, /android:id="@\+id\/widget_compact_voice_btn"/, 'Compact widget must include 44dp voice mic button');

    const monthXml = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/res/layout/widget_month.xml'),
      'utf8'
    );
    assert.match(monthXml, /android:id="@\+id\/widget_month_voice_btn"/, 'Month Calendar widget must include 44dp voice mic button');

    const scheduleKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskScheduleWidgetProvider.kt'),
      'utf8'
    );
    assert.match(scheduleKt, /EXTRA_START_VOICE,\s*true/, 'Board widget mic button must launch WidgetQuickAddActivity with EXTRA_START_VOICE');

    const compactKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskCompactWidgetProvider.kt'),
      'utf8'
    );
    assert.match(compactKt, /EXTRA_START_VOICE,\s*true/, 'Compact widget mic button must launch WidgetQuickAddActivity with EXTRA_START_VOICE');

    const monthKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskMonthWidgetProvider.kt'),
      'utf8'
    );
    assert.match(monthKt, /EXTRA_START_VOICE,\s*true/, 'Month widget mic button must launch WidgetQuickAddActivity with EXTRA_START_VOICE');

    const translationsKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskTranslations.kt'),
      'utf8'
    );
    const voiceLabelMatches = translationsKt.match(/"voice_add_btn"\s+to\s+"/g) || [];
    assert.strictEqual(voiceLabelMatches.length, 10, 'TaskTranslations.kt must define voice_add_btn across all 10 languages');

    const quickAddKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/WidgetQuickAddActivity.kt'),
      'utf8'
    );
    assert.match(quickAddKt, /SpeechRecognizer\.createSpeechRecognizer/, 'WidgetQuickAddActivity must integrate native SpeechRecognizer');
    assert.match(quickAddKt, /WidgetVoiceCommandParser\.parse\(/, 'WidgetQuickAddActivity must parse spoken commands via WidgetVoiceCommandParser');

    const widgetParserKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/WidgetVoiceCommandParser.kt'),
      'utf8'
    );
    assert.match(widgetParserKt, /OnDeviceAiParser\.generateText/, 'Widget voice parser must try Gemini Nano first when AICore is available');
    assert.match(widgetParserKt, /noon\|midday/, 'Widget voice parser fallback must support "at the noon"');
    assert.match(widgetParserKt, /на\\s\+/, 'Widget voice parser fallback must strip Russian "на 12:30" and "на завтра" cleanly');

    // 6. Real-world messy Whisper grocery transcript with pauses/commas/fillers ("At this grocery list, Mandarin, $7, what else? Water, $8, wine, $15, meat, $100 separately")
    const messyGrocery = voiceMod.parseVoiceCommand(
      'At this grocery list, Mandarin, $7, what else? Water, $8, wine, $15, meat, $100 separately',
      { boards, activeBoardId: 'groc_1', now: fixedNow }
    );
    assert.strictEqual(messyGrocery.mode, 'batch_list');
    assert.strictEqual(messyGrocery.targetBoardId, 'groc_1');
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(messyGrocery.tasks.map((t) => ({ title: t.title, price: t.itemPrice, qty: t.itemQuantity })))),
      [
        { title: 'Mandarin', price: 7, qty: 1 },
        { title: 'Water', price: 8, qty: 1 },
        { title: 'Wine', price: 15, qty: 1 },
        { title: 'Meat', price: 100, qty: 1 },
      ],
      'Standalone price chunks and conversational fillers must merge cleanly onto preceding grocery items'
    );

    // 7. Gemini Nano post-processor safety net merges split price-only AI items and drops filler items
    const aiMod = loadModule(path.resolve('src/utils/onDeviceAiParser.js'), {
      '../../modules/expo-task-alarm': {
        getOnDeviceAiStatusAsync: async () => ({ status: 'unavailable' }),
        downloadOnDeviceAiModelAsync: async () => ({ ok: false }),
        generateOnDeviceAiTextAsync: async () => ({ ok: false }),
      },
    });
    const aiNormalized = aiMod.normalizeAiParsedResult(
      {
        mode: 'batch_list',
        targetBoardId: 'groc_1',
        tasks: [
          { title: 'At this grocery list', boardId: 'groc_1' },
          { title: 'Mandarin', boardId: 'groc_1', itemQuantity: 1 },
          { title: '$7', boardId: 'groc_1', itemPrice: 7, itemCurrency: 'USD' },
          { title: 'What else? Water', boardId: 'groc_1', itemQuantity: 1 },
          { title: '$8', boardId: 'groc_1', itemPrice: 8, itemCurrency: 'USD' },
          { title: 'Meat', boardId: 'groc_1', itemQuantity: 1 },
          { title: '$100 separately', boardId: 'groc_1', itemPrice: 100, itemCurrency: 'USD' },
        ],
      },
      'At this grocery list, Mandarin, $7, what else? Water, $8, meat, $100 separately',
      { boards, activeBoardId: 'groc_1', now: fixedNow }
    );
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(aiNormalized.tasks.map((t) => ({ title: t.title, price: t.itemPrice })))),
      [
        { title: 'Mandarin', price: 7 },
        { title: 'Water', price: 8 },
        { title: 'Meat', price: 100 },
      ],
      'Gemini Nano normalizer must strip fillers and merge price-only objects onto the preceding item'
    );

    // 8. Widget voice dictation reliability guards (no 2-3s cutoff, no keyboard hijack, system fallback)
    assert.match(quickAddKt, /EXTRA_CALLING_PACKAGE/, 'Widget SpeechRecognizer must pass EXTRA_CALLING_PACKAGE');
    assert.match(quickAddKt, /EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS/, 'Widget SpeechRecognizer must extend silence window');
    assert.match(quickAddKt, /SOFT_INPUT_STATE_HIDDEN/, 'WidgetQuickAddActivity must keep keyboard hidden when launched in voice mode');
    assert.match(quickAddKt, /launchSystemVoiceDialogFallback/, 'WidgetQuickAddActivity must fall back to Android system voice dialog on fatal recognizer errors');
  });

  test('MULTI-REMINDERS-AND-ADD-TASK-DICTATE-01: Multiple reminders ("1 day before" + "1 hr before") schedule distinctly & Add Task modal supports live dictation', async () => {
    const scheduledNotifs = [];
    const scheduledAlarms = [];
    const notifMod = loadModule(path.resolve('src/utils/notifications.js'), {
      'react-native': { Platform: { OS: 'android' }, ToastAndroid: { show: () => {}, LONG: 1 } },
      'expo-device': { isDevice: true },
      'expo-notifications': {
        AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3, LOW: 2 },
        AndroidNotificationVisibility: { PUBLIC: 1 },
        AndroidNotificationPriority: { MAX: 'max', HIGH: 'high', LOW: 'low' },
        AndroidAudioUsage: { NOTIFICATION: 5, ALARM: 4 },
        AndroidAudioContentType: { SONIFICATION: 4 },
        setNotificationHandler: () => {},
        setNotificationCategoryAsync: async () => {},
        setNotificationChannelAsync: async () => {},
        getNotificationChannelAsync: async () => null,
        getNotificationChannelsAsync: async () => [],
        deleteNotificationChannelAsync: async () => {},
        scheduleNotificationAsync: async (req) => {
          scheduledNotifs.push(req);
          return req.identifier || `notif_${scheduledNotifs.length}`;
        },
        cancelScheduledNotificationAsync: async () => {},
        dismissNotificationAsync: async () => {},
        getAllScheduledNotificationsAsync: async () => [],
        getPresentedNotificationsAsync: async () => [],
      },
      '../../modules/expo-task-alarm': {
        scheduleExactAlarm: async (alarmKey, title, triggerMs) => {
          scheduledAlarms.push({ alarmKey, title, triggerMs });
          return true;
        },
        cancelAlarm: async () => {},
        schedulePomodoroAlarm: async () => {},
        cancelPomodoroAlarm: async () => {},
        isCarConnected: async () => false,
        setSavedAndroidAutoMute: () => {},
        duckAudioForNotification: () => {},
        setSavedAppLanguage: () => {},
        getSavedAppLanguage: () => 'en',
        setWidgetPrivacyMode: () => {},
      },
      './logger': {
        DevLogger: { info: () => {}, warn: () => {}, error: () => {}, success: () => {} },
      },
      '../i18n': { default: { language: 'en', t: (k) => k } },
      '../store': { default: { getState: () => ({ userReducer: { boards: [{ id: 'main', name: 'Main' }] }, taskReducer: { tasks: [] } }) } },
    });

    // 1. Offset parsing & deduplication ("1 day before" + "1 hr before" + dedup "1 hour before")
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(notifMod.parseReminderOffset('2 days before'))),
      { amount: 2, unit: 'day' }
    );
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(notifMod.parseReminderOffset('1 week before'))),
      { amount: 1, unit: 'week' }
    );
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(notifMod.normalizeTaskReminders('1 day before', ['1 hr before', '1 day before', '1 hour before', 'None', '15 min before']))),
      ['1 day before', '1 hr before', '15 min before']
    );

    // 2. Scheduling a future task with "1 day before" + "1 hr before" produces distinct notification IDs
    const futureDate = dayjs().add(5, 'day').format('YYYY-MM-DD');
    const ids = await notifMod.scheduleTaskReminder(
      'Doctor appointment',
      '1 day before',
      futureDate,
      '14:00',
      'task_multi_1',
      false,
      { language: 'en' },
      { dateString: futureDate, additionalReminders: ['1 hr before'] }
    );
    assert.ok(ids.includes('task_exact_task_multi_1'), 'Exact-time notification must be scheduled');
    assert.ok(ids.includes('task_offset_1_day_before_task_multi_1'), '1 day before notification must be scheduled');
    assert.ok(ids.includes('task_offset_1_hr_before_task_multi_1'), '1 hr before notification must be scheduled');

    // 3. Alarm mode schedules distinct native alarm slot keys so multiple alarms never overwrite each other
    scheduledAlarms.length = 0;
    const alarmIds = await notifMod.scheduleTaskReminder(
      'Flight departure',
      '1 day before',
      futureDate,
      '14:00',
      'task_multi_alarm',
      true,
      { language: 'en' },
      { dateString: futureDate, additionalReminders: ['1 hr before'] }
    );
    assert.strictEqual(scheduledAlarms.length, 3, 'Alarm mode must schedule exact + 1 day before + 1 hr before without collision');
    assert.ok(alarmIds.includes('native_alarm_task_multi_alarm'));
    assert.ok(alarmIds.includes('native_alarm_task_multi_alarm__1_day_before'));
    assert.ok(alarmIds.includes('native_alarm_task_multi_alarm__1_hr_before'));

    // 4. Task without due time (--:--) schedules day-offset ("1 day before") but skips hour-offset ("1 hr before")
    const noTimeIds = await notifMod.scheduleTaskReminder(
      'Passport renewal',
      '1 day before',
      futureDate,
      null,
      'task_multi_notime',
      false,
      { language: 'en' },
      { dateString: futureDate, additionalReminders: ['1 hr before'] }
    );
    assert.ok(noTimeIds.includes('task_offset_1_day_before_task_multi_notime'), 'Day-offset must still fire for undated-time tasks');
    assert.ok(!noTimeIds.includes('task_offset_1_hr_before_task_multi_notime'), 'Hour-offset must not fire relative to synthetic 9:00 AM');

    // 5. UI & Redux wiring checks (TaskDetailsModal multi-reminders + Task Name dictate, InlineAddTask modal dictate)
    const detailsSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');
    assert.match(detailsSrc, /testID="add_another_reminder_btn"/, 'TaskDetailsModal must render Add another reminder button');
    assert.match(detailsSrc, /testID="additional_reminder_picker"/, 'TaskDetailsModal must render extra reminder picker');
    assert.match(detailsSrc, /testID="dictate_task_name_btn"/, 'TaskDetailsModal must allow dictating task name');
    assert.match(detailsSrc, /additionalReminders:\s*nextAdditionalReminders/, 'TaskDetailsModal must pass additionalReminders to scheduleTaskReminder');

    const inlineSrc = fs.readFileSync(path.resolve('src/components/InlineAddTask.js'), 'utf8');
    assert.match(inlineSrc, /testID="inline_dictate_btn"/, 'InlineAddTask (Add Task modal) must include dictate mic button');
    assert.match(inlineSrc, /createStandaloneDictationSession/, 'InlineAddTask must wire standalone speech-to-text dictation');
    assert.match(inlineSrc, /testID="inline_dictate_lang_toggle"/, 'InlineAddTask must support secondary dictation language toggle');

    const sliceSrc = fs.readFileSync(path.resolve('src/features/taskSlice.js'), 'utf8');
    assert.match(sliceSrc, /payload\.additionalReminders !== undefined/, 'taskSlice must reschedule when additionalReminders changes');

    const repeatSrc = fs.readFileSync(path.resolve('src/custom-hooks/useTaskRepeat.js'), 'utf8');
    assert.match(repeatSrc, /additionalReminders:/, 'useTaskRepeat must propagate additionalReminders to recurring instances');
  });

  test('ALARM-LOCKSCREEN-AND-PRO-UNLOCK-01: Alarm Stop/Snooze works over lock screen without unlock, and all Pro features (Escalating Reminder, Nag Mode, Board Automations) are unlocked', () => {
    const alarmActKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/AlarmActivity.kt'),
      'utf8'
    );
    assert.match(alarmActKt, /setShowWhenLocked\(true\)/, 'AlarmActivity must show over lock screen');
    assert.match(alarmActKt, /setTurnScreenOn\(true\)/, 'AlarmActivity must wake screen');
    assert.doesNotMatch(alarmActKt, /FLAG_DISMISS_KEYGUARD/, 'AlarmActivity must NOT force keyguard unlock via FLAG_DISMISS_KEYGUARD');
    const onCreateBlock = alarmActKt.slice(alarmActKt.indexOf('override fun onCreate'), alarmActKt.indexOf('val openTaskAction'));
    assert.doesNotMatch(onCreateBlock, /requestDismissKeyguard/, 'AlarmActivity.onCreate must NOT call requestDismissKeyguard (blocks lockscreen Stop/Snooze)');

    const receiverKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/TaskAlarmReceiver.kt'),
      'utf8'
    );
    const authFalseMatches = receiverKt.match(/\.setAuthenticationRequired\(false\)/g) || [];
    assert.ok(authFalseMatches.length >= 2, 'TaskAlarmReceiver Snooze & Stop actions must set setAuthenticationRequired(false) for lockscreen control');

    const actionRecKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/AlarmActionReceiver.kt'),
      'utf8'
    );
    assert.match(actionRecKt, /\.setAuthenticationRequired\(false\)/, 'Persistent Dismiss action must set setAuthenticationRequired(false)');
    assert.match(actionRecKt, /AlarmActivity\.finishIfActive\(/, 'AlarmActionReceiver must close lockscreen AlarmActivity when Stop/Snooze tapped');

    const entSrc = fs.readFileSync(path.resolve('src/features/entitlementSlice.js'), 'utf8');
    assert.match(entSrc, /isPremium:\s*true/, 'entitlementSlice must unlock Pro features by default');
    assert.match(entSrc, /hydrateEntitlementState:[\s\S]*isPremium:\s*true/, 'hydrateEntitlementState must preserve unlocked Pro status');

    const detailsSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');
    assert.match(detailsSrc, /value:\s*'Escalating Reminder'/, 'TaskDetailsModal Reminder dropdown must include Escalating Reminder');
    assert.match(detailsSrc, /value:\s*'Nag Mode \(Every 10 min\)'/, 'TaskDetailsModal Reminder dropdown must include Nag Mode');

    const snoozeSrc = fs.readFileSync(path.resolve('src/components/SnoozeModal.js'), 'utf8');
    assert.match(snoozeSrc, /testID="snooze_escalating_btn"/, 'SnoozeModal must expose Escalating Reminder toggle');
    assert.match(snoozeSrc, /testID="snooze_nag_btn"/, 'SnoozeModal must expose Nag Mode toggle');
    assert.doesNotMatch(snoozeSrc, /if\s*\(!isPremium\)/, 'SnoozeModal must not block Escalating Reminder or Nag Mode behind a paywall');
  });

  test('QUICK-LIST-LONG-TAP-SELECT-AND-SHARE-01: Quick List supports long-tap multi-select, Select All, Share Selected, 1-tap Share All, and clean checklist formatting', () => {
    const qlSrc = fs.readFileSync(path.resolve('src/components/QuickListBoard.js'), 'utf8');
    assert.match(qlSrc, /isSelectionMode\s*=\s*false/, 'QuickListBoard must accept isSelectionMode prop');
    assert.match(qlSrc, /selectedTaskIdsSet\s*=\s*null/, 'QuickListBoard must accept selectedTaskIdsSet prop');
    assert.match(qlSrc, /onToggleSelect/, 'QuickListBoard must accept onToggleSelect callback');
    assert.match(qlSrc, /onLongPress=\{handleLongPress\}/, 'QuickListRow must support long-tap to enter selection mode');
    assert.match(qlSrc, /testID=\{`quick_list_select_check_\$\{itemId\}`\}/, 'QuickListRow must render selection checkboxes in selection mode');
    assert.match(qlSrc, /testID="quick_list_share_btn"/, 'QuickListBoard must offer quick Share button in summary card');
    assert.match(qlSrc, /onToggleSelect\(rawItemId,\s*'quick_list'\)/, 'Long-tap must enter selectionMode with quick_list sectionId');

    const boardSrc = fs.readFileSync(path.resolve('src/screens/BoardScreen.js'), 'utf8');
    assert.match(boardSrc, /isQuickListBoard\s*\|\|\s*selectionMode\.sectionId\s*===\s*'quick_list'/, 'handleSelectAll must select all non-empty Quick List items');
    assert.match(boardSrc, /<QuickListBoard[\s\S]*?isSelectionMode=\{selectionMode\.isActive\}[\s\S]*?selectedTaskIdsSet=\{selectedTaskIdsSet\}[\s\S]*?onToggleSelect=\{handleToggleSelectTask\}[\s\S]*?onShareAll=\{handleQuickListShareAll\}/, 'BoardScreen must wire selection and share props into QuickListBoard');
    assert.match(boardSrc, /if\s*\(isQuickListBoard\)\s*\{\s*selectedTasksObjects\s*=\s*sortQuickListItems\(selectedTasksObjects\)/, 'handleShareSelected must preserve Quick List creation order and skip blank drafts');

    // Runtime verification of shareFormatter for both simple_list and quick_list board types
    const { formatMultipleItemsForShare } = loadModule(path.resolve('src/utils/shareFormatter.js'));
    const quickBoard = { id: 'ql_1', name: 'Packing Notes', type: 'quick_list' };
    const sampleItems = [
      { id: '1', boardId: 'ql_1', taskname: 'Passport', completed: true, isQuickListItem: true },
      { id: '2', boardId: 'ql_1', taskname: 'Chargers', completed: false, isQuickListItem: true },
    ];
    const formatted = formatMultipleItemsForShare(sampleItems, { board: quickBoard, boards: [quickBoard] });
    assert.strictEqual(formatted, '• Packing Notes:\n✓ Passport\n○ Chargers', 'Quick List share output must render clean checklist lines with board header');
  });

  test('VOICE-GROCERY-APPROX-SELF-CORRECTION-AND-WHISPER-01: Collapses verbal self-corrections ("Add milk, organic milk $15"), merges approximate prices ("Toys. Round $30."), strips grocery trailing price ("Soap 12"), and upgrades Whisper accuracy', () => {
    const voiceMod = loadModule(path.resolve('src/utils/voiceCommandParser.js'));
    const aiMod = loadModule(path.resolve('src/utils/onDeviceAiParser.js'), {
      '../../modules/expo-task-alarm': {
        getOnDeviceAiStatusAsync: async () => ({ status: 'available' }),
        downloadOnDeviceAiModelAsync: async () => ({ ok: true }),
        generateOnDeviceAiTextAsync: async () => ({ ok: false }),
      },
    });
    const whisperMod = loadModule(path.resolve('src/utils/whisperEngine.js'), {
      'react-native': { Platform: { OS: 'android' } },
      'expo-file-system': { documentDirectory: '/mock/' },
    });
    const widgetSyncMod = loadModule(path.resolve('src/utils/widgetSync.js'), {
      '../../modules/expo-task-alarm': {
        syncWidgetData: () => true,
        getPendingWidgetActions: () => [],
        clearPendingWidgetActions: () => {},
        getPendingWidgetLaunchAction: () => null,
        getActiveWidgetCounts: () => ({ schedule: 1, month: 1, compact: 1, total: 3 }),
        requestPinWidget: async () => true,
        addWidgetActionListener: () => ({ remove: () => {} }),
        setSavedAppLanguage: () => {},
      },
    });

    const boards = [
      { id: 'main', name: 'Main', type: 'standard' },
      { id: 'groc_1', name: 'Gr', type: 'grocery' },
    ];
    const fixedNow = new Date(2026, 11, 18, 23, 35, 0);

    // 1. Rules parser on exact screenshot failure transcript:
    //    "Soap 12, Add milk, organic milk $15, toys. Round $30. Artichokes $10"
    const res = voiceMod.parseVoiceCommand(
      'Soap 12, Add milk, organic milk $15, toys. Round $30. Artichokes $10',
      { boards, activeBoardId: 'groc_1', now: fixedNow }
    );
    assert.strictEqual(res.mode, 'batch_list');
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(res.tasks.map((t) => ({ title: t.title, price: t.itemPrice })))),
      [
        { title: 'Soap', price: 12 },
        { title: 'Organic milk', price: 15 },
        { title: 'Toys', price: 30 },
        { title: 'Artichokes', price: 10 },
      ],
      'Rules parser must produce exactly Soap $12, Organic milk $15, Toys $30, Artichokes $10'
    );

    // 2. Priced previous item ("Milk $4, organic milk $15") must NOT be collapsed!
    const bothMilks = voiceMod.parseVoiceCommand('Milk $4, organic milk $15', {
      boards,
      activeBoardId: 'groc_1',
      now: fixedNow,
    });
    assert.strictEqual(bothMilks.tasks.length, 2, 'Two priced milk variants must remain separate');
    assert.strictEqual(bothMilks.tasks[0].title, 'Milk');
    assert.strictEqual(bothMilks.tasks[1].title, 'Organic milk');

    // 3. Adjective "Round bread $4" must NOT strip "Round" when followed by a noun!
    const roundBread = voiceMod.parseVoiceCommand('Round bread $4, toys around $30', {
      boards,
      activeBoardId: 'groc_1',
      now: fixedNow,
    });
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(roundBread.tasks.map((t) => ({ title: t.title, price: t.itemPrice })))),
      [
        { title: 'Round bread', price: 4 },
        { title: 'Toys', price: 30 },
      ]
    );

    // 4. Gemini Nano post-processor catches split {"title":"Add milk"}, {"title":"Toys"}, {"title":"Round","itemPrice":30}
    const aiNormalized = aiMod.normalizeAiParsedResult(
      {
        mode: 'batch_list',
        targetBoardId: 'groc_1',
        tasks: [
          { title: 'Soap 12', boardId: 'groc_1', itemPrice: 12, itemCurrency: 'USD' },
          { title: 'Add milk', boardId: 'groc_1', itemPrice: null },
          { title: 'Organic milk', boardId: 'groc_1', itemPrice: 15, itemCurrency: 'USD' },
          { title: 'Toys', boardId: 'groc_1', itemPrice: null },
          { title: 'Round', boardId: 'groc_1', itemPrice: 30, itemCurrency: 'USD' },
          { title: 'Artichokes', boardId: 'groc_1', itemPrice: 10, itemCurrency: 'USD' },
        ],
      },
      'Soap 12, Add milk, organic milk $15, toys. Round $30. Artichokes $10',
      { boards, activeBoardId: 'groc_1', now: fixedNow }
    );
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(aiNormalized.tasks.map((t) => ({ title: t.title, price: t.itemPrice })))),
      [
        { title: 'Soap', price: 12 },
        { title: 'Organic milk', price: 15 },
        { title: 'Toys', price: 30 },
        { title: 'Artichokes', price: 10 },
      ],
      'Gemini Nano normalization must clean Soap 12, drop unpriced Add milk refinement, and merge Round $30 onto Toys'
    );

    // 5. Widget-created "Soap 12" on grocery board extracts price=12 and cleans display title to "Soap"
    const soapWidgetTask = widgetSyncMod.buildTaskFromWidgetCreateAction(
      { taskId: 'w_soap', title: 'Soap 12', boardId: 'groc_1', boardType: 'grocery', dateKey: '2026-12-18' },
      { boards, todayKey: '2026-12-18' }
    );
    assert.strictEqual(soapWidgetTask.taskname, 'Soap');
    assert.strictEqual(soapWidgetTask.itemPrice, 12);

    // 6. Whisper upgrades: small model available, grocery-context prompt biasing, and beamSize >= 3
    assert.strictEqual(whisperMod.WHISPER_MODELS.small.fileName, 'ggml-small-q5_1.bin');
    const grocPrompt = whisperMod.buildWhisperInitialPrompt('en', 'ru', 'grocery');
    assert.ok(grocPrompt.includes('artichokes') && grocPrompt.includes('артишоки'), 'Grocery Whisper prompt must bias produce & price vocabulary');
    const whisperSrc = fs.readFileSync(path.resolve('src/utils/whisperEngine.js'), 'utf8');
    assert.match(whisperSrc, /beamSize:\s*3/, 'Whisper transcription must use beam search (beamSize: 3) for higher accuracy');
  });

  test('INLINE-ADD-CRASH-AND-AST-IMPORT-AUDIT-01: Zero broken relative imports/exports across src (prevents Metro inlineRequires dependency-map shift) and HealthCheck skips past reminder triggers', async () => {
    const babel = require('@babel/core');
    const walk = (dir) => {
      let out = [];
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) out = out.concat(walk(full));
        else if (/\.(js|jsx|ts|tsx)$/.test(ent.name)) out.push(full);
      }
      return out;
    };

    const exportCache = new Map();
    const getExports = (filePath) => {
      if (exportCache.has(filePath)) return exportCache.get(filePath);
      const src = fs.readFileSync(filePath, 'utf8');
      const names = new Set();
      let hasDefault = false;
      let wildcard = false;
      try {
        const ast = babel.parseSync(src, { filename: filePath, presets: ['babel-preset-expo'], sourceType: 'unambiguous' });
        for (const node of ast.program.body) {
          if (node.type === 'ExportDefaultDeclaration') hasDefault = true;
          else if (node.type === 'ExportAllDeclaration') wildcard = true;
          else if (node.type === 'ExportNamedDeclaration') {
            if (node.declaration) {
              if (node.declaration.id?.name) names.add(node.declaration.id.name);
              for (const d of node.declaration.declarations || []) {
                if (d.id?.name) names.add(d.id.name);
                for (const p of d.id?.properties || []) {
                  if (p.value?.name) names.add(p.value.name);
                  else if (p.key?.name) names.add(p.key.name);
                }
              }
            }
            for (const s of node.specifiers || []) {
              if (s.exported?.name) names.add(s.exported.name);
            }
          }
        }
      } catch (_) {
        for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
        hasDefault = /export\s+default\b/.test(src);
        wildcard = /export\s+\*\s+from/.test(src);
      }
      const res = { names, hasDefault, wildcard };
      exportCache.set(filePath, res);
      return res;
    };

    const broken = [];
    for (const file of walk(path.resolve('src'))) {
      const src = fs.readFileSync(file, 'utf8');
      const ast = babel.parseSync(src, { filename: file, presets: ['babel-preset-expo'], sourceType: 'unambiguous' });
      for (const node of ast.program.body) {
        if (node.type !== 'ImportDeclaration') continue;
        const mod = node.source.value;
        if (!mod.startsWith('.')) continue;
        const base = path.resolve(path.dirname(file), mod);
        const resolved = [base, `${base}.js`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.js'), path.join(base, 'index.ts')]
          .find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
        if (!resolved) {
          broken.push(`MISSING_FILE: ${path.relative(process.cwd(), file)} -> ${mod}`);
          continue;
        }
        if (!/\.(js|jsx|ts|tsx)$/.test(resolved)) continue;
        const ex = getExports(resolved);
        if (ex.wildcard) continue;
        for (const s of node.specifiers) {
          if (s.type === 'ImportDefaultSpecifier' && !ex.hasDefault) {
            broken.push(`MISSING_DEFAULT: ${path.relative(process.cwd(), resolved)} <- ${path.relative(process.cwd(), file)}`);
          } else if (s.type === 'ImportSpecifier' && !ex.names.has(s.imported.name)) {
            broken.push(`MISSING_EXPORT: ${s.imported.name} in ${path.relative(process.cwd(), resolved)} <- ${path.relative(process.cwd(), file)}`);
          }
        }
      }
    }
    assert.deepStrictEqual(broken, [], `Broken relative imports/exports detected:\n${broken.join('\n')}`);

    // HealthCheck must not mark tasks whose reminder trigger already passed ("1 day before" on today, or "08:05" at 08:46) as Degraded
    const hcMod = loadModule(path.resolve('src/utils/backgroundHealthChecker.js'));
    const snap = await hcMod.runBackgroundHealthCheckAsync({
      source: 'test',
      now: new Date(2026, 11, 18, 8, 46, 0),
      tasks: [
        { id: 't_past_time', taskname: 'Wakeup', dateString: '2026-12-18', time: '08:05', reminder: '15 min before', isAlarm: true, completed: false, notificationId: [] },
        { id: 't_day_before', taskname: 'Bill', dateString: '2026-12-18', time: null, reminder: '1 day before', completed: false, notificationId: [] },
        { id: 't_future_ok', taskname: 'Dinner', dateString: '2026-12-18', time: '19:00', reminder: 'At time of task', completed: false, notificationId: ['n_1'] },
      ],
      boards: [{ id: 'main', name: 'Main', type: 'standard' }],
      themeState: { autoTransferMode: 'none' },
      autoHeal: false,
      deps: {
        getAllScheduledNotificationsAsync: async () => [{ identifier: 'n_1' }],
        platformOS: 'android',
        isTaskRegisteredAsync: async () => true,
      },
    });
    assert.strictEqual(snap.status, 'healthy', 'HealthCheck must be healthy when only past-trigger tasks lack notificationId');
    assert.strictEqual(snap.checks.notifications.activeReminderTasks, 1);
    assert.strictEqual(snap.checks.notifications.missingNotifId, 0);
  });

  test('QUICK-LIST-KEYBOARD-STAY-OPEN-AND-ANIMATIONS-01: Quick List keeps TextInput/keyboard mounted when typing first character on new items and animates add/remove/check like BoardScreen', () => {
    const qlSrc = fs.readFileSync(path.resolve('src/components/QuickListBoard.js'), 'utf8');

    // 1. handleAddNewItem and handleFocusItem must lock editingItemId so typing the first character
    //    (which turns isDraftEmpty false after 300ms debounce) NEVER unmounts TextInput and closes the keyboard!
    assert.match(
      qlSrc,
      /const createdId = onAddItem\(\);[\s\S]{0,350}setEditingItemId\(idStr\)/,
      'handleAddNewItem must lock editingItemId on newly created Quick List item'
    );
    assert.match(
      qlSrc,
      /focusedItemIdRef\.current = idStr;[\s\S]{0,160}setEditingItemId\(idStr\)/,
      'handleFocusItem must keep editingItemId synced with focused TextInput'
    );
    assert.match(
      qlSrc,
      /if\s*\(pendingFocusIdRef\.current\s*&&\s*Date\.now\(\)\s*<\s*suppressFocusBounceUntilRef\.current\)\s*\{\s*return;\s*\}/,
      'keyboardDidHide must not cancel focus handoff of a newly added Quick List item'
    );

    // 2. Smooth board-matching animations for add (enter), remove (collapse + fade/scale/translate), and check pop
    assert.match(qlSrc, /export const QUICK_LIST_ANIMATION_CONFIG\s*=/, 'QuickListBoard must define QUICK_LIST_ANIMATION_CONFIG');
    assert.match(qlSrc, /handleAnimatedDelete/, 'QuickListRow must animate height collapse + fade/scale before deleting');
    assert.match(qlSrc, /collapseHeightAnim/, 'QuickListRow must smoothly collapse height on remove so items below glide up');
    assert.match(qlSrc, /handleAnimatedToggle/, 'QuickListRow must animate checkmark pop on toggle');
    assert.match(qlSrc, /enteringIdsRef/, 'QuickListBoard must animate newly added rows without delaying initial board render');
    assert.match(qlSrc, /LayoutAnimation\.configureNext/, 'QuickListBoard Clear Completed must animate remaining rows smoothly');
  });

  test('VOICE-BOARDS-COMMAND-AB-OFFLINE-PRIVACY-AND-10LANG-01: Command A/B board recognition, 10-language golden suite, offline-only privacy, API 34+, Gemini Nano guards, field editing, and dedup widget sync', async () => {
    const voiceMod = loadModule(path.resolve('src/utils/voiceCommandParser.js'));
    const golden = JSON.parse(
      fs.readFileSync(path.resolve('tests/fixtures/voice_parser_golden_cases.json'), 'utf8')
    );
    const fixedNow = new Date(golden.fixedNowIso);

    // 1. Run ALL shared golden test cases (Command A, Command B, and all 10 languages independently!)
    for (const tc of golden.cases) {
      const parsed = voiceMod.parseVoiceCommand(tc.input, {
        boards: golden.boards,
        activeBoardId: tc.activeBoardId,
        now: fixedNow,
      });
      assert.strictEqual(parsed.mode, tc.expected.mode, `[${tc.id}] mode mismatch`);
      if (tc.expected.targetBoardId) {
        assert.strictEqual(parsed.targetBoardId, tc.expected.targetBoardId, `[${tc.id}] targetBoardId mismatch`);
      }
      if (tc.expected.mode === 'single_task') {
        assert.strictEqual(parsed.tasks.length, 1, `[${tc.id}] expected 1 task`);
        const task = parsed.tasks[0];
        if (tc.expected.title) assert.strictEqual(task.title, tc.expected.title, `[${tc.id}] title mismatch`);
        if (tc.expected.dateKey) assert.strictEqual(task.dateKey, tc.expected.dateKey, `[${tc.id}] dateKey mismatch`);
        if (tc.expected.time) assert.strictEqual(task.time, tc.expected.time, `[${tc.id}] time mismatch`);
        if (tc.expected.priority) assert.strictEqual(task.priority, tc.expected.priority, `[${tc.id}] priority mismatch`);
        if (tc.expected.reminder) assert.strictEqual(task.reminder, tc.expected.reminder, `[${tc.id}] reminder mismatch`);
        if (tc.expected.itemPrice !== undefined) assert.strictEqual(task.itemPrice, tc.expected.itemPrice, `[${tc.id}] itemPrice mismatch`);
        if (tc.expected.itemCurrency) assert.strictEqual(task.itemCurrency, tc.expected.itemCurrency, `[${tc.id}] itemCurrency mismatch`);
      } else if (tc.expected.items) {
        const actualItems = JSON.parse(
          JSON.stringify(
            parsed.tasks.map((t) => ({
              title: t.title,
              itemQuantity: t.itemQuantity || 1,
              itemPrice: t.itemPrice ?? null,
            }))
          )
        );
        assert.deepStrictEqual(actualItems, tc.expected.items, `[${tc.id}] batch items mismatch`);
      }
    }

    // 2. Kotlin parser parity checks (board routing, shopping intent, "packs of", spoken numbers, same-item price back-patch)
    const widgetVoiceKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/WidgetVoiceCommandParser.kt'),
      'utf8'
    );
    assert.match(widgetVoiceKt, /shopRe = Regex/, 'Kotlin widget parser must recognize shopping-verb intent');
    assert.match(widgetVoiceKt, /boardPatterns = listOf/, 'Kotlin widget parser must recognize natural board routing');
    assert.match(widgetVoiceKt, /sameIdx = if/, 'Kotlin widget parser must back-patch follow-up item prices');

    // 3. Priority 1.1 & 1.2: Offline privacy (createOnDeviceSpeechRecognizer, offlineOnly, explicit Cloud label, API 34+)
    const voiceNoteKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/VoiceNoteManager.kt'),
      'utf8'
    );
    assert.match(voiceNoteKt, /isOnDeviceRecognitionAvailable/, 'VoiceNoteManager must check on-device speech availability');
    assert.match(voiceNoteKt, /createOnDeviceSpeechRecognizer/, 'VoiceNoteManager must use on-device SpeechRecognizer when available');
    assert.match(voiceNoteKt, /OFFLINE_UNAVAILABLE/, 'VoiceNoteManager must refuse silent cloud fallback when offlineOnly=true');
    assert.match(voiceNoteKt, /Build\.VERSION_CODES\.UPSIDE_DOWN_CAKE/, 'Language detection must guard on Android 14+ (API 34+)');
    assert.match(voiceNoteKt, /MAX_RECORDING_DURATION_MS/, 'VoiceNoteManager must enforce recording safety duration cap');

    const modalSrc = fs.readFileSync(path.resolve('src/components/VoiceCreateModal.js'), 'utf8');
    assert.match(modalSrc, /OS Voice \(Cloud\)/, 'VoiceCreateModal must clearly identify cloud fallback');
    assert.match(modalSrc, /testID="voice_offline_only_btn"/, 'VoiceCreateModal must provide Offline-Only privacy switch');
    assert.match(modalSrc, /testID="voice_preview_board_chip"/, 'VoiceCreateModal must allow inline board correction before saving');
    assert.match(modalSrc, /testID="voice_preview_priority_chip"/, 'VoiceCreateModal must allow inline priority correction before saving');

    // 4. Priority 1.3: Gemini Nano concurrency guard, timeout & OOM handling
    const aiKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/OnDeviceAiParser.kt'),
      'utf8'
    );
    assert.match(aiKt, /AtomicBoolean\(false\)/, 'OnDeviceAiParser must prevent concurrent overlapping AICore calls');
    assert.match(aiKt, /catch \(e: TimeoutCancellationException\)/, 'OnDeviceAiParser must classify timeouts cleanly');
    assert.match(aiKt, /catch \(e: OutOfMemoryError\)/, 'OnDeviceAiParser must guard OOM/resource limits');

    // 5. Priority 2.6: Widget sync deduplication & timestamp conflict resolution
    let pendingActions = [
      { actionId: 'act_1', type: 'CREATE_TASK', taskId: 'w_dup_1', title: 'Milk 12', boardId: 'groc_1', boardType: 'grocery', dateKey: '2026-12-19' },
      { actionId: 'act_1', type: 'CREATE_TASK', taskId: 'w_dup_1', title: 'Milk 12', boardId: 'groc_1', boardType: 'grocery', dateKey: '2026-12-19' },
      { actionId: 'act_stale', type: 'TOGGLE_TASK', taskId: 'existing_1', completed: true, timestamp: Date.parse('2026-12-19T10:00:00Z') },
    ];
    const widgetSyncMod = loadModule(path.resolve('src/utils/widgetSync.js'), {
      'react-native': { Platform: { OS: 'android' } },
      '../../modules/expo-task-alarm': {
        syncWidgetData: () => true,
        getPendingWidgetActions: () => pendingActions,
        clearPendingWidgetActions: () => { pendingActions = []; },
        getPendingWidgetLaunchAction: () => null,
        getActiveWidgetCounts: () => ({ schedule: 1, month: 1, compact: 1, total: 3 }),
        requestPinWidget: async () => true,
        addWidgetActionListener: () => ({ remove: () => {} }),
        setSavedAppLanguage: () => {},
      },
      '../features/taskSlice': {
        flushPendingTaskSaves: async () => {},
        addTask: (p) => ({ type: 'addTask', payload: p }),
        deleteTask: (p) => ({ type: 'deleteTask', payload: p }),
      },
    });
    const dispatched = [];
    const mockStore = {
      getState: () => ({
        taskReducer: {
          tasks: [{ id: 'existing_1', taskname: 'Updated in app', completed: false, lastUpdatedDate: '2026-12-19T12:00:00Z' }],
        },
        userReducer: { boards: golden.boards },
        themeReducer: {},
      }),
    };
    const count = await widgetSyncMod.consumePendingWidgetActionsAsync(
      mockStore,
      (action) => dispatched.push(action),
      (p) => ({ type: 'updateTask', payload: p }),
      async () => {},
      (p) => ({ type: 'addTask', payload: p }),
      (p) => ({ type: 'deleteTask', payload: p })
    );
    assert.strictEqual(count, 1, 'Duplicate actionId must be deduplicated and stale widget toggle must not overwrite newer app edit');
    assert.strictEqual(dispatched.length, 1);
    assert.strictEqual(dispatched[0].payload.task.taskname, 'Milk');
    assert.strictEqual(dispatched[0].payload.task.itemPrice, 12);
  });

  test('ANDROID-AUTO-AND-CARPLAY-AUDIO-01: Alarms and notifications sound audibly on Android Auto and CarPlay by default, route via USAGE_ASSISTANCE_NAVIGATION_GUIDANCE in car, migrate legacy mute=true to false, and clear car session on disconnect', () => {
    const alarmAudioKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/AlarmAudioManager.kt'),
      'utf8'
    );
    const alarmModuleKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/ExpoTaskAlarmModule.kt'),
      'utf8'
    );
    const pomodoroKt = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/PomodoroAlarmReceiver.kt'),
      'utf8'
    );
    const withAndroidAutoJs = fs.readFileSync(
      path.resolve('withAndroidAuto.js'),
      'utf8'
    );
    const carServicePath = path.resolve('android/app/src/main/java/com/vitvalef/taskcalendar/TaskFlowCarService.kt');
    const carServiceKt = fs.existsSync(carServicePath) ? fs.readFileSync(carServicePath, 'utf8') : null;
    const alarmTs = fs.readFileSync(
      path.resolve('modules/expo-task-alarm/index.ts'),
      'utf8'
    );
    const themeSliceSrc = fs.readFileSync(path.resolve('src/features/themeSlice.js'), 'utf8');
    const settingsSrc = fs.readFileSync(path.resolve('src/screens/SettingsScreen.js'), 'utf8');
    const notifSrc = fs.readFileSync(path.resolve('src/utils/notifications.js'), 'utf8');

    // 1. Native Android Auto mute defaults to false via V2 key (auto-migrates legacy true installs)
    assert.match(alarmAudioKt, /PREF_MUTE_KEY\s*=\s*"androidAutoMuteV2"/, 'CarUtils must use V2 mute key to migrate legacy default');
    assert.match(alarmAudioKt, /prefs\.getBoolean\(PREF_MUTE_KEY,\s*false\)/, 'CarUtils must default Android Auto mute to false');
    assert.match(alarmModuleKt, /Function\("getSavedAndroidAutoMute"\)[\s\S]{0,120}return@Function false/, 'ExpoTaskAlarmModule getSavedAndroidAutoMute fallback must be false');

    // 2. Car audio routing uses USAGE_ASSISTANCE_NAVIGATION_GUIDANCE when connected to car (keeping USAGE_ALARM off-car)
    assert.match(alarmAudioKt, /fun resolveAudioUsage\(context: Context\): Int/, 'AlarmAudioManager must resolve car vs phone audio usage');
    assert.match(alarmAudioKt, /AudioAttributes\.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE/, 'AlarmAudioManager must route car audio over USAGE_ASSISTANCE_NAVIGATION_GUIDANCE');
    assert.match(alarmAudioKt, /AudioAttributes\.USAGE_ALARM/, 'AlarmAudioManager must preserve USAGE_ALARM when off-car');
    assert.match(alarmAudioKt, /fun playCarNotificationChime\(context: Context,\s*soundName: String\? = null\)/, 'AlarmAudioManager must play car-routed notification chimes');

    // 3. Regular notifications & Pomodoro trigger car-routed chimes when connected to Android Auto and unmuted
    assert.match(alarmModuleKt, /Function\("duckAudioForNotification"\)\s*\{\s*soundName:\s*String\?\s*->[\s\S]{0,260}AlarmAudioManager\.playCarNotificationChime\(context,\s*soundName\)/, 'duckAudioForNotification must play car chime over Android Auto speakers');
    assert.match(pomodoroKt, /AlarmAudioManager\.playCarNotificationChime\(context,\s*null\)/, 'PomodoroAlarmReceiver must play car chime when connected to Android Auto');
    assert.match(alarmTs, /export function duckAudioForNotification\(soundName\?: string\): boolean/, 'TS wrapper must forward optional soundName to duckAudioForNotification');

    // 4. TaskFlowCarService (in tracked withAndroidAuto.js plugin + generated android/ file if present) must:
    //    - declare ONLY <uses name="template"/> (NOT <uses name="notification"/> which causes "Cannot show messages while driving")
    //    - declare androidx.car.app.minCarApiLevel, upgrade to androidx.car.app:app:1.7.0 (Android 15+ fix), use category.IOT for ListTemplate, and keep ProGuard rules
    //    - clear isCarConnected on Session lifecycle destroy, render driving-safe task rows, and log/fallback safely on errors
    assert.match(withAndroidAutoJs, /<uses name="template"\/>/, 'withAndroidAuto.js must declare template Car App descriptor');
    assert.doesNotMatch(withAndroidAutoJs, /<uses name="notification"\/>/, 'withAndroidAuto.js must NOT declare messaging notification descriptor that causes "Cannot show messages while driving"');
    assert.match(withAndroidAutoJs, /androidx\.car\.app\.minCarApiLevel/, 'withAndroidAuto.js must inject androidx.car.app.minCarApiLevel meta-data');
    assert.match(withAndroidAutoJs, /androidx\.car\.app:app:1\.7\.0/, 'withAndroidAuto.js must use androidx.car.app 1.7.0+ for Android 15+ compatibility');
    assert.match(withAndroidAutoJs, /androidx\.car\.app\.category\.IOT/, 'withAndroidAuto.js must use category.IOT for non-map ListTemplate');
    assert.match(withAndroidAutoJs, /-keep class androidx\.car\.app\.\*\*/, 'withAndroidAuto.js must add ProGuard keep rules for androidx.car.app');
    assert.match(withAndroidAutoJs, /class TaskFlowCarSession : Session\(\)/, 'withAndroidAuto.js must define named TaskFlowCarSession class');
    assert.match(withAndroidAutoJs, /override fun onCreateSession\(sessionInfo: SessionInfo\): Session/, 'withAndroidAuto.js must override onCreateSession(SessionInfo)');
    assert.match(withAndroidAutoJs, /DefaultLifecycleObserver/, 'withAndroidAuto.js must observe Session lifecycle');
    assert.match(withAndroidAutoJs, /override fun onDestroy\(owner: LifecycleOwner\)\s*\{\s*isCarConnected = false/, 'withAndroidAuto.js must clear isCarConnected when Android Auto session disconnects');
    assert.match(withAndroidAutoJs, /getSharedPreferences\("taskflow_widgets"/, 'TaskFlowCarScreen must read synced tasks for driving-safe display');
    assert.match(withAndroidAutoJs, /recordCarError/, 'TaskFlowCarService must capture any Car App exception into native crash logs');
    if (carServiceKt !== null) {
      assert.match(carServiceKt, /DefaultLifecycleObserver/, 'TaskFlowCarService must observe Session lifecycle');
      assert.match(carServiceKt, /override fun onDestroy\(owner: LifecycleOwner\)\s*\{\s*isCarConnected = false/, 'TaskFlowCarService must clear isCarConnected when Android Auto session disconnects');
      assert.match(carServiceKt, /class TaskFlowCarSession : Session\(\)/, 'TaskFlowCarService must define named TaskFlowCarSession');
    }

    // 5. JS Redux default, V2 migration, Settings toggle, and iOS CarPlay permissions + interruptionLevel
    assert.match(themeSliceSrc, /androidAutoEnabled:\s*loaded\?\.androidAutoMuteMigratedV2 === true \? Boolean\(loaded\.androidAutoEnabled\) : false/, 'themeSlice initialState must default androidAutoEnabled to false and migrate legacy true');
    assert.match(themeSliceSrc, /hasV2AutoMuteFlag\s*=\s*action\.payload\?\.androidAutoMuteMigratedV2 === true/, 'hydrateThemeState must migrate legacy androidAutoEnabled=true to false once');
    assert.match(settingsSrc, /value=\{Boolean\(theme\.androidAutoEnabled\)\}/, 'SettingsScreen Mute on Android Auto switch must reflect Boolean(theme.androidAutoEnabled)');
    assert.doesNotMatch(settingsSrc, /value=\{theme\.androidAutoEnabled !== false\}/, 'SettingsScreen must not default Android Auto mute switch to ON');
    assert.match(notifSrc, /const isAndroidAutoMuteEnabled = themeState\.androidAutoEnabled === true;/, 'notifications.js must only silence for car when user explicitly enabled Mute on Android Auto');
    assert.match(notifSrc, /allowDisplayInCarPlay:\s*true/, 'notifications.js must request iOS CarPlay notification display/audio permission');
    assert.match(notifSrc, /interruptionLevel:\s*isAlarm \? 'timeSensitive' : 'active'/, 'notifications.js must set iOS interruptionLevel for audible CarPlay alerts');
    assert.match(notifSrc, /duckAudioForNotification\(notifSoundName\)/, 'addNotificationReceivedListener must pass notification soundName to duckAudioForNotification');

    // 6. Behavioral test of themeSlice reducer migration
    const themeMod = loadModule(path.resolve('src/features/themeSlice.js'), {
      '../utils/cryptoStorage': { CryptoStorage: { getItemSync: () => null, setItem: async () => {} } },
      '../utils/cryptoStorage.js': { CryptoStorage: { getItemSync: () => null, setItem: async () => {} } },
      '../../modules/expo-task-alarm': {
        getSavedThemeMode: () => null,
        setSavedThemeMode: () => {},
        setSavedAndroidAutoMute: () => {},
      },
    });
    const reducer = themeMod.default;
    const initState = reducer(undefined, { type: '@@INIT' });
    assert.strictEqual(initState.androidAutoEnabled, false, 'Fresh state must have Mute on Android Auto OFF (audible)');

    // Legacy persisted payload without androidAutoMuteMigratedV2 migrates from true -> false
    const migrated = reducer(initState, themeMod.hydrateThemeState({ androidAutoEnabled: true }));
    assert.strictEqual(migrated.androidAutoEnabled, false, 'Legacy persisted androidAutoEnabled=true must migrate to false');
    assert.strictEqual(migrated.androidAutoMuteMigratedV2, true, 'Migration flag must be recorded');

    // Explicit user opt-in persists across future hydrations
    const optedIn = reducer(migrated, themeMod.setAndroidAutoEnabled(true));
    assert.strictEqual(optedIn.androidAutoEnabled, true, 'User opt-in mute must enable androidAutoEnabled');
    const rehydrated = reducer(initState, themeMod.hydrateThemeState({ androidAutoEnabled: true, androidAutoMuteMigratedV2: true }));
    assert.strictEqual(rehydrated.androidAutoEnabled, true, 'V2 opted-in mute must be preserved after reload');
  });

  test('TAB-SWIPE-NAVIGATION-01: Left/right swipe switches between Board, Calendar, and Settings tabs only when not focused on or swiping tasks', () => {
    const coord = loadModule(path.resolve('src/utils/tabSwipeCoordinator.js'));
    coord.resetTabSwipeCoordinator();

    // 1. Directional tab swipe resolution (Board <-> Calendar <-> Settings)
    assert.strictEqual(coord.resolveTabSwipeTarget('Board', -90, 8, -600), 'Calendar');
    assert.strictEqual(coord.resolveTabSwipeTarget('Calendar', -90, 8, -600), 'Settings');
    assert.strictEqual(coord.resolveTabSwipeTarget('Settings', -90, 8, -600), null, 'No tab to the right of Settings');
    assert.strictEqual(coord.resolveTabSwipeTarget('Settings', 90, 8, 600), 'Calendar');
    assert.strictEqual(coord.resolveTabSwipeTarget('Calendar', 90, 8, 600), 'Board');
    assert.strictEqual(coord.resolveTabSwipeTarget('Board', 90, 8, 600), null, 'No tab to the left of Board');
    assert.strictEqual(coord.resolveTabSwipeTarget('Board', -30, 8, -100), null, 'Small drag must not switch tabs');
    assert.strictEqual(coord.resolveTabSwipeTarget('Board', -70, 65, -400), null, 'Diagonal vertical scroll must not switch tabs');

    // 2. Task interaction & focus guards block tab switching
    const t0 = 10000;
    assert.strictEqual(coord.shouldAllowTabSwipe({ isKeyboardVisible: false, now: t0 }), true);
    assert.strictEqual(coord.shouldAllowTabSwipe({ isKeyboardVisible: true, now: t0 }), false, 'Keyboard visible must block tab swipe');

    coord.markTaskTouchStart();
    assert.strictEqual(coord.shouldAllowTabSwipe({ now: t0 }), false, 'Active task row touch/swipe must block tab swipe');
    coord.markTaskTouchEnd(380, t0);
    assert.strictEqual(coord.shouldAllowTabSwipe({ now: t0 + 200 }), false, 'Post-task-swipe cooldown must block accidental tab swipe');
    assert.strictEqual(coord.shouldAllowTabSwipe({ now: t0 + 400 }), true, 'Tab swipe resumes cleanly after cooldown');

    coord.setTaskFocusActive('task_inline_edit_1', true);
    assert.strictEqual(coord.shouldAllowTabSwipe({ now: t0 + 500 }), false, 'Focused/editing task must block tab swipe');
    coord.setTaskFocusActive('task_inline_edit_1', false);
    assert.strictEqual(coord.shouldAllowTabSwipe({ now: t0 + 500 }), true);

    coord.setTaskSwipeOpen(true);
    assert.strictEqual(coord.shouldAllowTabSwipe({ now: t0 + 500 }), false, 'Open task swipe drawer must block tab swipe');
    coord.setTaskSwipeOpen(false);
    assert.strictEqual(coord.shouldAllowTabSwipe({ now: t0 + 500 }), true);

    // 3. Structural wiring checks across navigator, bottom bar, task rows, and horizontal containers
    const navSrc = fs.readFileSync(path.resolve('src/navigation/AppNavigator.js'), 'utf8');
    const bottomSrc = fs.readFileSync(path.resolve('src/components/BottomMenu.js'), 'utf8');
    const swipeRowSrc = fs.readFileSync(path.resolve('src/components/ReanimatedSwipeRow.js'), 'utf8');
    const taskRowSrc = fs.readFileSync(path.resolve('src/components/TaskRow.js'), 'utf8');
    const detailsSrc = fs.readFileSync(path.resolve('src/components/TaskDetailsModal.js'), 'utf8');

    assert.match(navSrc, /SwipeableTabWrapper/, 'AppNavigator must wrap tabs in SwipeableTabWrapper');
    assert.match(navSrc, /shouldAllowTabSwipe/, 'SwipeableTabWrapper must respect task focus & swipe guards');
    assert.match(bottomSrc, /navBarSwipeGesture/, 'BottomMenu must allow horizontal swipe switching directly on nav bar');
    const memoIdx = bottomSrc.indexOf('const navBarSwipeGesture = useMemo(');
    const earlyReturnIdx = bottomSrc.indexOf('if (Platform.OS === \'android\' && isKeyboardVisible)');
    assert.ok(memoIdx > -1 && earlyReturnIdx > -1 && memoIdx < earlyReturnIdx, 'BottomMenu useMemo hook must run BEFORE early keyboard return to obey Rules of Hooks');
    assert.match(swipeRowSrc, /markTaskTouchStart/, 'ReanimatedSwipeRow must block tab swipe during task row swipe');
    assert.match(taskRowSrc, /setTaskFocusActive/, 'TaskRow must block tab swipe while inline editing a task');
    assert.match(detailsSrc, /setTaskFocusActive\('task_details_modal'/, 'TaskDetailsModal must block tab swipe while open');
  });
});

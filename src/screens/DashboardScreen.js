import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, PanResponder } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { setProgressMode } from '../features/themeSlice';
import { useTheme } from '../styles/ThemeContext';
import dayjs from 'dayjs';
import isSameOrBefore from 'dayjs/plugin/isSameOrBefore';
import getFilters, { isTaskToday, isTaskMissed, isTaskUpcoming, isTaskOnBoard } from '../utils/filters';
import Svg, { Circle, Path } from 'react-native-svg';
import TaskDetailsModal from '../components/TaskDetailsModal';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { processAutoManageTasks, purgeOrphanedTasksThunk } from '../features/taskSlice';
import { setActiveBoardId, setDashboardFilterType } from '../features/userSlice';
import { selectNormalizedDailyStats } from '../features/statsSelectors';

const IconLeft = ({ color }) => (
  <Svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M15 18l-6-6 6-6" />
  </Svg>
);

const IconRight = ({ color }) => (
  <Svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M9 18l6-6-6-6" />
  </Svg>
);

dayjs.extend(isSameOrBefore);

export default function DashboardScreen({ navigation }) {
  const { colors, isDark } = useTheme();
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const tasks = useSelector(state => state.taskReducer.tasks || []);
  const boards = useSelector(state => state.userReducer.boards || []);
  const filterType = useSelector(state => state.userReducer.dashboardFilterType || 'all');
  const [selectedTask, setSelectedTask] = useState(null);
  const [isDetailsVisible, setDetailsVisible] = useState(false);

  const setFilterType = useCallback((newFilter) => {
    dispatch(setDashboardFilterType(newFilter));
  }, [dispatch]);

  useFocusEffect(
    useCallback(() => {
      dispatch(processAutoManageTasks());
    }, [dispatch])
  );

  const mainBoardId = useMemo(() => boards[0]?.id || 'main', [boards]);

  const validBoardIds = useMemo(() => {
    const set = new Set();
    set.add('main');
    set.add('tasks');
    boards.forEach(b => {
      if (b.id) set.add(b.id);
      if (b._id) set.add(b._id);
      if (b.name) set.add(b.name);
    });
    if (mainBoardId) set.add(mainBoardId);
    return set;
  }, [boards, mainBoardId]);

  useEffect(() => {
    if (filterType !== 'all' && !validBoardIds.has(filterType)) {
      setFilterType('all');
    }
    if (boards && boards.length > 0) {
      dispatch(purgeOrphanedTasksThunk(boards));
    }
  }, [filterType, validBoardIds, setFilterType, boards, dispatch]);

  const filteredTasks = useMemo(() => {
    return tasks.map(t => {
      const updated = { ...t };
      if (!updated.id && updated._id) updated.id = updated._id;
      if (!updated.boardId && updated.board_id) updated.boardId = updated.board_id;
      return updated;
    }).filter(task => isTaskOnBoard(task, filterType, mainBoardId, boards));
  }, [tasks, filterType, mainBoardId, boards]);

  const showRecurringTasksOnBoard = useSelector(state => state.themeReducer.showRecurringTasksOnBoard || false);

  const isRepeatingTask = useCallback((task) => {
    if (!task) return false;
    return !!(
      task.recurringSeriesId ||
      task.isRecurring === true || task.isRecurring === 'true' || task.isRecurring === 1 ||
      (task.repeatConfig && task.repeatConfig.preset && task.repeatConfig.preset !== 'None' && task.repeatConfig.preset !== 'none') ||
      (task.repeatFrequency && task.repeatFrequency !== 'None' && task.repeatFrequency !== 'none') ||
      (task.repeat && task.repeat !== 'none' && task.repeat !== 'None')
    );
  }, []);

  const hiddenRecurringTaskIds = useMemo(() => {
    const hiddenIds = new Set();
    const todayStr = dayjs().format('YYYY-MM-DD');

    const addToHidden = (id) => {
      if (id === undefined || id === null) return;
      hiddenIds.add(id);
      hiddenIds.add(String(id));
      const num = Number(id);
      if (!isNaN(num)) hiddenIds.add(num);
    };

    // When toggle is ON ('Show recurring tasks'): Show ALL recurring tasks!
    if (showRecurringTasksOnBoard) {
      return hiddenIds; // empty Set -> show all tasks
    }

    // When toggle is OFF ('Do not show recurring tasks'): Show JUST NEXT ONE!
    // Deduplicate each recurring series so only the single next (earliest upcoming) occurrence appears
    const earliestSeriesMap = new Map();
    for (const task of filteredTasks) {
      if (!task || task.completed) continue;
      const isRepeating = isRepeatingTask(task);
      const titleKey = String(task.taskname || task.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
      const rawBId = String(task.boardId || task.board_id || 'main');
      const seriesKey = task.recurringSeriesId
        ? ('series_' + task.recurringSeriesId)
        : (isRepeating && titleKey ? (`title_${rawBId}_${titleKey}`) : null);
      if (!seriesKey) continue;

      const dateStr = getTaskDateStr(task);
      if (dateStr && dateStr < todayStr) continue;

      const existing = earliestSeriesMap.get(seriesKey);
      const taskId = task.id || task._id;

      if (!existing) {
        earliestSeriesMap.set(seriesKey, { task, taskId, dateStr: dateStr || '9999-12-31' });
      } else {
        const taskVal = dateStr || '9999-12-31';
        const existingVal = existing.dateStr;

        if (taskVal < existingVal) {
          addToHidden(existing.taskId);
          earliestSeriesMap.set(seriesKey, { task, taskId, dateStr: taskVal });
        } else {
          addToHidden(taskId);
        }
      }
    }

    return hiddenIds;
  }, [filteredTasks, showRecurringTasksOnBoard, isRepeatingTask]);

  const { todayTasks, tomorrowTasks, thisWeekTasks, nextWeekTasks, laterTasks, missedTasks } = useMemo(() => {
    const now = dayjs();
    const nowDateStr = now.format('YYYY-MM-DD');
    const FILTERS = getFilters(now);

    const isHidden = (t) => {
      const taskId = t?.id || t?._id;
      if (!t || taskId === undefined || taskId === null) return false;
      return hiddenRecurringTaskIds.has(taskId) ||
             hiddenRecurringTaskIds.has(String(taskId)) ||
             (!isNaN(Number(taskId)) && hiddenRecurringTaskIds.has(Number(taskId)));
    };

    return {
      todayTasks: filteredTasks.filter(task => !isHidden(task) && isTaskToday(task, now, nowDateStr)),
      tomorrowTasks: filteredTasks.filter(task => {
        if (isHidden(task)) return false;
        const d = task.dateString || (task.completionDate && typeof task.completionDate === 'string' ? task.completionDate.split('T')[0] : '');
        return d === FILTERS.tomorrow && !task.completed;
      }),
      thisWeekTasks: filteredTasks.filter(task => {
        if (isHidden(task)) return false;
        const d = task.dateString || (task.completionDate && typeof task.completionDate === 'string' ? task.completionDate.split('T')[0] : '');
        return d > FILTERS.today && d !== FILTERS.tomorrow && d <= FILTERS['on-this-week'] && !task.completed;
      }),
      nextWeekTasks: filteredTasks.filter(task => {
        if (isHidden(task)) return false;
        const d = task.dateString || (task.completionDate && typeof task.completionDate === 'string' ? task.completionDate.split('T')[0] : '');
        return d > FILTERS['on-this-week'] && d <= FILTERS['on-next-week'] && !task.completed;
      }),
      laterTasks: filteredTasks.filter(task => {
        if (isHidden(task)) return false;
        return isTaskUpcoming(task, now);
      }),
      missedTasks: filteredTasks.filter(task => isTaskMissed(task, now, nowDateStr))
    };
  }, [filteredTasks, hiddenRecurringTaskIds]);

  const progressMode = useSelector(state => state.themeReducer.progressMode) || 'daily';
  const isPremium = useSelector(state => state.entitlementReducer?.isPremium);
  const isPremiumRef = useRef(isPremium);
  isPremiumRef.current = isPremium;
  
  const modes = ['daily', 'active', 'weekly', 'lifetime'];
  const handleNextMode = () => {
    const nextIdx = (modes.indexOf(progressMode) + 1) % modes.length;
    dispatch(setProgressMode(modes[nextIdx]));
  };
  const handlePrevMode = () => {
    const prevIdx = (modes.indexOf(progressMode) - 1 + modes.length) % modes.length;
    dispatch(setProgressMode(modes[prevIdx]));
  };

  const getModeTitle = () => {
    switch (progressMode) {
      case 'daily': return t('Daily Goal');
      case 'active': return t('Active Workload');
      case 'weekly': return t('Weekly Sprint');
      case 'lifetime': return t('Lifetime');
      default: return t('Progress');
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderEnd: (e, gestureState) => {
        if (gestureState.dx > 50) {
          handlePrevMode();
        } else if (gestureState.dx < -50) {
          handleNextMode();
        } else if (Math.abs(gestureState.dx) < 10 && Math.abs(gestureState.dy) < 10) {
          // Tap detected
          navigation.navigate('Statistics');
        }
      },
    })
  ).current;

  const normalizedDailyStats = useSelector(selectNormalizedDailyStats);

  const totalLifetimeCompleted = useMemo(() => {
    return Object.values(normalizedDailyStats).reduce((sum, day) => sum + (day.tasksCompleted || 0), 0);
  }, [normalizedDailyStats]);

  const { uncompletedTasks, totalTasks, completedTasks, calcTotal, calcCompleted } = useMemo(() => {
    const uncomp = filteredTasks.filter(task => !task.completed);
    const tot = uncomp.length;
    const comp = filteredTasks.filter(task => task.completed).length;
    
    let cTotal = 0;
    let cCompleted = 0;
    
    const nowDateStr = dayjs().format('YYYY-MM-DD');

    if (progressMode === 'daily') {
      const dueTodayAll = filteredTasks.filter(task => {
        const d = task.dateString || (task.completionDate && typeof task.completionDate === 'string' ? task.completionDate.split('T')[0] : '');
        return d === nowDateStr;
      });
      cCompleted = dueTodayAll.filter(t => t.completed).length;
      cTotal = dueTodayAll.length;
    } else if (progressMode === 'active') {
      const completedToday = filteredTasks.filter(task => {
        if (!task.completed) return false;
        const d = task.dateString || (task.completionDate && typeof task.completionDate === 'string' ? task.completionDate.split('T')[0] : '');
        return d === nowDateStr;
      });
      cCompleted = completedToday.length;
      cTotal = tot + cCompleted;
    } else if (progressMode === 'weekly') {
      const startOfWeekStr = dayjs().startOf('week').format('YYYY-MM-DD');
      const endOfWeekStr = dayjs().endOf('week').format('YYYY-MM-DD');
      const dueThisWeekAll = filteredTasks.filter(task => {
        const d = task.dateString || (task.completionDate && typeof task.completionDate === 'string' ? task.completionDate.split('T')[0] : '');
        return d >= startOfWeekStr && d <= endOfWeekStr;
      });
      cCompleted = dueThisWeekAll.filter(t => t.completed).length;
      cTotal = dueThisWeekAll.length;
    } else {
      cCompleted = filterType === 'all' ? Math.max(comp, totalLifetimeCompleted) : comp;
      cTotal = tot + cCompleted;
    }

    return { uncompletedTasks: uncomp, totalTasks: tot, completedTasks: comp, calcTotal: cTotal, calcCompleted: cCompleted };
  }, [filteredTasks, progressMode, totalLifetimeCompleted]);

  const completionPercentage = calcTotal > 0 ? Math.round((calcCompleted / calcTotal) * 100) : 0;
  const currentFill = Math.max(0, Math.min(100, 100 - completionPercentage)); 
  
  const circumference = 251.2;
  const strokeDashoffset = circumference - (circumference * completionPercentage) / 100;

  const getGreetingText = () => {
    if (calcTotal > 0 && completionPercentage === 100) return t('Perfect!');
    if (calcTotal > 0 && completionPercentage >= 50) return t('Great progress!');
    return t('Keep going!');
  };

  const CategoryCard = ({ title, sub, num, color, sectionId }) => (
    <TouchableOpacity 
      testID={`dashboard_category_${sectionId || 'all'}`}
      accessible={true} accessibilityRole="button" accessibilityLabel={`${title} category, ${sub}, ${num} tasks`}
      activeOpacity={0.8}
      onPress={() => {
        if (filterType !== 'all') {
          dispatch(setActiveBoardId(filterType));
        }

        if (sectionId) {
          navigation.navigate('Board', { sectionId });
        } else {
          navigation.navigate('Board');
        }
      }}
      style={[
        styles.catCard, 
        { backgroundColor: colors.bgCard, borderTopColor: color }
      ]}
    >
      <View style={styles.catInfo}>
        <Text style={[styles.catTitle, { color: colors.textPrimary }]}>{title}</Text>
        {sub ? <Text style={[styles.catSub, { color: colors.textSecondary }]}>{sub}</Text> : null}
      </View>
      <Text style={[styles.catNum, { color: colors.textPrimary }]}>{num}</Text>
    </TouchableOpacity>
  );



  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.bgMain }]} contentContainerStyle={styles.scrollContent}>
      
      {/* Top Card */}
      <View 
        style={styles.progressCard}
        accessibilityRole="progressbar"
        accessibilityLabel={`${completionPercentage}% completed. ${getGreetingText()} ${calcCompleted} / ${calcTotal} tasks completed.`}
      >
        {/* Navigation Header Title */}
        <View style={{ alignItems: 'center', marginBottom: 15 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: 'bold', fontSize: 16 }}>
            {getModeTitle()}
          </Text>
        </View>

        {/* Filter Chips */}
        <View style={{ marginBottom: 20 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 10, flexGrow: 1, justifyContent: boards.length < 3 ? 'center' : 'flex-start' }}>
            <TouchableOpacity accessibilityRole="button" onPress={() => setFilterType('all')} style={[styles.filterChip, filterType === 'all' && { backgroundColor: colors.primary }]}>
              <Text style={{ color: filterType === 'all' ? '#fff' : colors.textSecondary, fontWeight: 'bold', fontSize: 13 }}>{t('All')}</Text>
            </TouchableOpacity>
            {boards.map(board => (
              <TouchableOpacity accessibilityRole="button" key={board.id} onPress={() => setFilterType(board.id)} style={[styles.filterChip, filterType === board.id && { backgroundColor: colors.primary }]}>
                <Text style={{ color: filterType === board.id ? '#fff' : colors.textSecondary, fontWeight: 'bold', fontSize: 13 }}>
                  {board.name === 'Main' ? t('Tasks') : board.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity accessibilityRole="button" onPress={handlePrevMode} hitSlop={{top:20, bottom:20, left:20, right:20}} style={{ marginRight: 10 }}>
            <IconLeft color={colors.textSecondary} />
          </TouchableOpacity>

          <View {...panResponder.panHandlers} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            <View style={[styles.progressCircleContainer, { backgroundColor: colors.bgCard }]} importantForAccessibility="no-hide-descendants">
          <Svg width="100" height="100" viewBox="0 0 100 100">
            <Circle 
              cx="50" cy="50" r="40" 
              stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)'} 
              strokeWidth="10" 
              fill="none" 
            />
            <Circle 
              cx="50" cy="50" r="40" 
              stroke={colors.primary} 
              strokeWidth="10" 
              fill="none" 
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              transform="rotate(-90 50 50)"
            />
          </Svg>
          <View style={styles.progressTextInner}>
            <Text style={[styles.percent, { color: colors.textPrimary }]}>{calcCompleted}/{calcTotal}</Text>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{completionPercentage}%</Text>
          </View>
        </View>
          <View style={[styles.progressInfo, { paddingLeft: 10, flex: 1 }]} importantForAccessibility="no-hide-descendants">
            <Text style={[styles.progressGreeting, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>{getGreetingText()}</Text>
            <Text style={[styles.progressDetails, { color: colors.textSecondary }]}>
              {calcCompleted} / {calcTotal} {t('Completed')}
            </Text>
          <View style={styles.tagsContainer}>
            {missedTasks.length > 0 && (
              <View style={[styles.tag, { backgroundColor: 'rgba(255, 51, 51, 0.2)' }]}>
                <Text style={{ color: '#ff3333', fontSize: 12, fontWeight: 'bold' }}>{t('Missed').toLowerCase()}: {missedTasks.length}</Text>
              </View>
            )}
            {todayTasks.length > 0 && (
              <View style={[styles.tag, { backgroundColor: 'rgba(255, 170, 0, 0.2)' }]}>
                <Text style={{ color: '#ffaa00', fontSize: 12, fontWeight: 'bold' }}>{t('Today').toLowerCase()}: {todayTasks.length}</Text>
              </View>
            )}
          </View>
            </View>
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={handleNextMode} hitSlop={{top:20, bottom:20, left:20, right:20}} style={{ marginLeft: 10 }}>
            <IconRight color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Categories */}
      <View style={styles.categoriesGrid}>
        <CategoryCard title={t("Tasks")} sub={undefined} num={totalTasks} color="#4caf50" sectionId={null} />
        <CategoryCard title={t("Completed")} sub={undefined} num={completedTasks} color="#4caf50" sectionId="completed" />
        <CategoryCard title={t("Today")} sub={undefined} num={todayTasks.length} color="#ff9800" sectionId="today" />
        <CategoryCard title={t("Tomorrow")} sub={undefined} num={tomorrowTasks.length} color="#2196f3" sectionId="tomorrow" />
        <CategoryCard title={t("This week")} sub={undefined} num={thisWeekTasks.length} color="#9c27b0" sectionId="on-this-week" />
        <CategoryCard title={t("Next week")} sub={undefined} num={nextWeekTasks.length} color="#009688" sectionId="on-next-week" />
        <CategoryCard title={t("Upcoming")} sub={undefined} num={laterTasks.length} color="#d84315" sectionId="later" />
        <CategoryCard title={t("Missed")} sub={undefined} num={missedTasks.length} color="#f44336" sectionId="missed" />
      </View>
      




      <TaskDetailsModal 
        task={selectedTask}
        isVisible={isDetailsVisible}
        onClose={() => setDetailsVisible(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
  },
  progressCard: {
    paddingVertical: 10,
    marginBottom: 30,
  },
  progressCircleContainer: {
    width: 100,
    height: 100,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 20,
    borderRadius: 50,
  },
  progressTextInner: {
    position: 'absolute',
    alignItems: 'center',
  },
  percent: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
  },
  filterChip: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(128,128,128,0.1)',
    marginHorizontal: 5
  },
  progressInfo: {
    flex: 1,
  },
  progressGreeting: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 5,
  },
  progressDetails: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 10,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  categoriesTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    letterSpacing: 1,
    marginBottom: 15,
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  catCard: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderRadius: 15,
    borderTopWidth: 5,
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 5,
  },
  catInfo: {
    flex: 1,
    marginLeft: 10,
  },
  catTitle: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  catSub: {
    fontSize: 12,
  },
  catNum: {
    fontSize: 28,
    fontWeight: 'bold',
  }
});

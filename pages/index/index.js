// pages/index/index.js
const RECORDS_KEY = 'climb-badge-records-v3'
const GOALS_KEY = 'climb-badge-goals-v2'
const USER_KEY = 'climb-badge-user-v1'
const BADGE_UNLOCKS_KEY = 'climb-badge-unlocks-v1'
const SUBSCRIBE_PROMPTED_KEY = 'climb-badge-subscribe-prompted-v1'
// 订阅消息模板 ID：在微信公众平台「订阅消息」申请「训练打卡提醒」模板后填入，
// 留空则不弹出订阅授权（未配置云函数推送时，仅做本地今日未打卡提示）。
const SUBSCRIBE_TEMPLATE_ID = ''
const SHARE_TITLE = '健身房爬坡记录'
const SHARE_PATH = '/pages/index/index'
const SHARE_IMAGE = '/assets/gym-treadmill.jpg'
const MOUNTAIN_REFERENCE_M = 1545 // 泰山高度，用于爬升换算展示

const ICONS = {
  treadmill: '/assets/icon-treadmill.png',
  scale: '/assets/icon-scale.png',
  medal: '/assets/icon-medal.png',
  person: '/assets/icon-person.png',
}

// 徽章圆盘内使用的白色图标（放在彩色渐变圆盘上）
const WHITE_ICONS = {
  treadmill: '/assets/icon-treadmill-white.png',
  scale: '/assets/icon-scale-white.png',
  medal: '/assets/icon-medal-white.png',
}

const EMPTY_GOALS = {
  monthlyTarget: null,
  targetWeight: null,
  startWeight: null,
}

const EMPTY_BADGE_CELEBRATION = {
  visible: false,
  key: '',
  name: '',
  category: '',
  theme: 'green',
  icon: WHITE_ICONS.medal,
  desc: '',
}

const PAGE_META = {
  home: {
    title: '今日爬坡',
    subtitle: '记录跑步机爬坡和体重',
  },
  stats: {
    title: '训练统计',
    subtitle: '距离、体重和目标进度',
  },
  badges: {
    title: '训练徽章',
    subtitle: '记录每一次训练成就',
  },
  mine: {
    title: '我的训练',
    subtitle: '体重、目标和个人资料',
  },
}

const WEEK_LABELS = ['一', '二', '三', '四', '五', '六', '日']

function pad(value) {
  return value < 10 ? `0${value}` : `${value}`
}

function formatDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function formatMonth(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

function parseDate(dateText) {
  const parts = String(dateText || '').split('-')
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
}

function round1(value) {
  return Math.round(Number(value || 0) * 10) / 10
}

function round0(value) {
  return Math.round(Number(value || 0))
}

function parseMetric(value) {
  const number = parseFloat(value)
  return isNaN(number) ? NaN : number
}

function toNumber(value) {
  const number = parseFloat(value)
  return isNaN(number) ? null : number
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function sortRecords(records) {
  return records.slice().sort((a, b) => {
    if (a.date === b.date) {
      return Number(b.createdAt || 0) - Number(a.createdAt || 0)
    }
    return a.date < b.date ? 1 : -1
  })
}

function sumDistance(records) {
  return round1(records.reduce((total, item) => total + Number(item.distance || 0), 0))
}

function getStatusBarHeight() {
  try {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    return (info.statusBarHeight || 20) + 10
  } catch (error) {
    return 30
  }
}

function readStorage(key, fallback) {
  try {
    const value = wx.getStorageSync(key)
    return value || fallback
  } catch (error) {
    return fallback
  }
}

function writeStorage(key, value) {
  try {
    wx.setStorageSync(key, value)
    return true
  } catch (error) {
    wx.showToast({
      title: '本地存储失败',
      icon: 'none',
    })
    return false
  }
}

function saveAvatarFile(tempFilePath, done) {
  if (!tempFilePath || !wx.getFileSystemManager) {
    done(tempFilePath || '')
    return
  }

  wx.getFileSystemManager().saveFile({
    tempFilePath,
    success: (res) => {
      done(res.savedFilePath || tempFilePath)
    },
    fail: () => {
      done(tempFilePath)
    },
  })
}

function normalizeRecords(records) {
  if (!Array.isArray(records)) {
    return []
  }

  return sortRecords(records
    .filter((item) => item && item.date && String(item.id || '').indexOf('seed-') !== 0)
    .map((item, index) => ({
      id: item.id || `record-${item.date}-${index}`,
      date: item.date,
      distance: round1(item.distance),
      incline: round1(item.incline),
      duration: round1(item.duration),
      weight: round1(item.weight),
      createdAt: item.createdAt || parseDate(item.date).getTime(),
    }))
    .filter((item) => item.distance > 0 || item.weight > 0))
}

function normalizeGoals(goals) {
  if (!goals || typeof goals !== 'object') {
    return Object.assign({}, EMPTY_GOALS)
  }

  return {
    monthlyTarget: toNumber(goals.monthlyTarget),
    targetWeight: toNumber(goals.targetWeight),
    startWeight: toNumber(goals.startWeight),
  }
}

function getLatestWeight(records) {
  for (let index = 0; index < records.length; index += 1) {
    if (records[index].weight > 0) {
      return round1(records[index].weight)
    }
  }
  return null
}

function labelForDate(dateText) {
  const today = formatDate(new Date())
  const yesterdayDate = new Date()
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const yesterday = formatDate(yesterdayDate)

  if (dateText === today) {
    return '今天'
  }
  if (dateText === yesterday) {
    return '昨天'
  }

  const date = parseDate(dateText)
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

function getWeightTrend(records) {
  const valid = records.filter((item) => item.weight > 0)

  if (valid.length < 2) {
    return valid.length ? '继续记录' : '暂无变化'
  }

  const delta = round1(valid[0].weight - valid[1].weight)
  if (delta < 0) {
    return `${delta} kg`
  }
  if (delta > 0) {
    return `+${delta} kg`
  }
  return '持平'
}

function describeRecord(record) {
  const details = []

  if (Number(record.distance) > 0) {
    details.push(`爬坡 ${round1(record.distance)} km`)
  }
  if (Number(record.incline) > 0) {
    details.push(`坡度 ${round1(record.incline)}%`)
  }
  if (Number(record.duration) > 0) {
    details.push(`${round1(record.duration)} 分钟`)
  }
  if (Number(record.weight) > 0) {
    details.push(`体重 ${round1(record.weight)} kg`)
  }

  return details.join('，')
}

function buildRecent(records) {
  return records.slice(0, 5).map((record, index) => ({
    id: record.id,
    title: labelForDate(record.date),
    desc: describeRecord(record),
    tag: index === 0 ? '最新' : '记录',
    theme: index === 0 ? 'green' : 'blue',
    icon: index === 0 ? ICONS.treadmill : ICONS.scale,
  }))
}

function buildRecordItems(records) {
  return records.map((record) => ({
    id: record.id,
    title: labelForDate(record.date),
    desc: describeRecord(record),
    date: record.date,
  }))
}

function getWeekStart(date) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const day = copy.getDay()
  copy.setDate(copy.getDate() + (day === 0 ? -6 : 1 - day))
  return copy
}

function buildWeekBars(records, mode) {
  const labels = ['一', '二', '三', '四', '五', '六', '日']
  const today = formatDate(new Date())
  const start = getWeekStart(new Date())
  const bars = []

  for (let index = 0; index < 7; index += 1) {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const dateText = formatDate(date)
    const dayRecords = records.filter((item) => item.date === dateText)
    const value = mode === 'weight'
      ? getLatestWeight(dayRecords)
      : sumDistance(dayRecords)

    bars.push({
      date: dateText,
      day: labels[index],
      value: value || 0,
      active: dateText === today,
    })
  }

  if (mode === 'weight') {
    const values = bars.map((item) => item.value).filter((value) => value > 0)
    const min = values.length ? Math.min.apply(null, values) : 0
    const max = values.length ? Math.max.apply(null, values) : 0

    return bars.map((item) => {
      let height = item.value > 0 ? 50 : 8
      if (item.value > 0 && max > min) {
        height = 24 + Math.round(((item.value - min) / (max - min)) * 64)
      }
      return Object.assign({}, item, { height })
    })
  }

  const maxDistance = Math.max.apply(null, bars.map((item) => item.value).concat([1]))
  return bars.map((item) => Object.assign({}, item, {
    height: item.value > 0 ? Math.max(12, Math.round((item.value / maxDistance) * 88)) : 8,
  }))
}

function getClimbedHeightMeters(records) {
  return round0(records.reduce((total, item) => {
    const distance = Number(item.distance) || 0
    const incline = Number(item.incline) || 0
    return total + distance * incline * 10
  }, 0))
}

function buildMonthCalendar(records, monthOffset) {
  const now = new Date()
  const base = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1)
  const year = base.getFullYear()
  const month = base.getMonth()
  const firstWeekday = (base.getDay() + 6) % 7 // 以周一开始
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const todayText = formatDate(new Date())
  const distanceByDate = {}

  records.forEach((record) => {
    distanceByDate[record.date] = (distanceByDate[record.date] || 0) + Number(record.distance || 0)
  })

  const cells = []
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7

  for (let index = 0; index < totalCells; index += 1) {
    const day = index - firstWeekday + 1
    if (day < 1 || day > daysInMonth) {
      cells.push({
        key: `empty-${index}`,
        day: '',
        dateText: '',
        distance: 0,
        isToday: false,
        inMonth: false,
      })
      continue
    }
    const dateText = `${year}-${pad(month + 1)}-${pad(day)}`
    const distance = distanceByDate[dateText] ? round1(distanceByDate[dateText]) : 0
    cells.push({
      key: dateText,
      day,
      dateText,
      distance,
      isToday: dateText === todayText,
      inMonth: true,
    })
  }

  return { title: `${year}年${month + 1}月`, cells }
}

function buildWeightTrendPoints(records, range) {
  const weightRecords = records.filter((item) => item.weight > 0)

  if (!weightRecords.length) {
    return { points: [], hint: '暂无体重记录' }
  }

  const points = weightRecords
    .slice()
    .reverse()
    .map((item) => ({
      date: item.date,
      label: labelForDate(item.date),
      weight: round1(item.weight),
    }))

  if (range === 'week') {
    const start = new Date()
    start.setDate(start.getDate() - 6)
    const startText = formatDate(start)
    return { points: points.filter((item) => item.date >= startText), hint: '' }
  }

  if (range === 'month') {
    const start = new Date()
    start.setDate(start.getDate() - 29)
    const startText = formatDate(start)
    return { points: points.filter((item) => item.date >= startText), hint: '' }
  }

  return { points, hint: '' }
}

function getTrainingDates(records) {
  const trainingRecords = records.filter((record) => Number(record.distance) > 0)
  return Array.from(new Set(trainingRecords.map((record) => record.date))).sort()
}

function getTrainingDayCount(records) {
  return getTrainingDates(records).length
}

function getLongestStreak(records) {
  const dates = getTrainingDates(records)
  let longest = 0
  let current = 0
  let previousTime = null

  dates.forEach((dateText) => {
    const currentTime = parseDate(dateText).getTime()
    const isNextDay = previousTime !== null && currentTime - previousTime === 24 * 60 * 60 * 1000
    current = isNextDay ? current + 1 : 1
    longest = Math.max(longest, current)
    previousTime = currentTime
  })

  return longest
}

function progress(value, target) {
  if (!target || target <= 0) {
    return 0
  }
  return clamp(Math.round((value / target) * 100), 0, 100)
}

function buildBadges(summary) {
  const weightGoalReady = summary.targetWeight > 0 && summary.currentWeight > 0
  const weightGoalReached = weightGoalReady && summary.currentWeight <= summary.targetWeight
  let weightGoalDesc = '先设置目标体重'

  if (summary.targetWeight && !summary.currentWeight) {
    weightGoalDesc = '先记录当前体重'
  } else if (weightGoalReached) {
    weightGoalDesc = '已达到目标体重'
  } else if (weightGoalReady) {
    weightGoalDesc = `还差 ${round1(summary.currentWeight - summary.targetWeight)} kg`
  }

  const items = [
    { key: 'training-1', category: '训练入门', name: '初次登坡', target: 1, value: summary.trainingDays, unit: '天', theme: 'green', icon: WHITE_ICONS.treadmill },
    { key: 'training-10', category: '训练入门', name: '十日打卡', target: 10, value: summary.trainingDays, unit: '天', theme: 'teal', icon: WHITE_ICONS.medal },
    { key: 'streak-3', category: '连续坚持', name: '三日连胜', target: 3, value: summary.longestStreak, unit: '天', theme: 'coral', icon: WHITE_ICONS.treadmill },
    { key: 'streak-7', category: '连续坚持', name: '七日坚持', target: 7, value: summary.longestStreak, unit: '天', theme: 'blue', icon: WHITE_ICONS.medal },
    { key: 'streak-14', category: '连续坚持', name: '两周自律', target: 14, value: summary.longestStreak, unit: '天', theme: 'violet', icon: WHITE_ICONS.medal },
    { key: 'distance-10', category: '累计距离', name: '坡度启动', target: 10, value: summary.totalDistance, unit: 'km', theme: 'green', icon: WHITE_ICONS.treadmill },
    { key: 'distance-30', category: '累计距离', name: '稳步上升', target: 30, value: summary.totalDistance, unit: 'km', theme: 'blue', icon: WHITE_ICONS.treadmill },
    { key: 'distance-50', category: '累计距离', name: '半百征程', target: 50, value: summary.totalDistance, unit: 'km', theme: 'gold', icon: WHITE_ICONS.medal },
    { key: 'distance-100', category: '累计距离', name: '百公里攀登', target: 100, value: summary.totalDistance, unit: 'km', theme: 'coral', icon: WHITE_ICONS.medal },
    { key: 'weight-1', category: '减重成果', name: '轻盈一步', target: 1, value: summary.weightLost, unit: 'kg', theme: 'teal', icon: WHITE_ICONS.scale },
    { key: 'weight-3', category: '减重成果', name: '减重突破', target: 3, value: summary.weightLost, unit: 'kg', theme: 'blue', icon: WHITE_ICONS.scale },
    { key: 'weight-5', category: '减重成果', name: '轻装前行', target: 5, value: summary.weightLost, unit: 'kg', theme: 'violet', icon: WHITE_ICONS.scale },
    { key: 'weight-10', category: '减重成果', name: '身体重塑', target: 10, value: summary.weightLost, unit: 'kg', theme: 'gold', icon: WHITE_ICONS.scale },
    { key: 'goal-monthly', category: '目标达成', name: '月目标达成', target: summary.monthlyTarget || 0, value: summary.monthDistance, unit: 'km', theme: 'gold', icon: WHITE_ICONS.medal },
    { key: 'goal-weight', category: '目标达成', name: '理想体重', target: weightGoalReady ? 1 : 0, value: weightGoalReached ? 1 : 0, unit: '', theme: 'green', icon: WHITE_ICONS.medal, desc: weightGoalDesc },
  ]

  return items.map((item) => {
    const percent = progress(item.value, item.target)
    const unlocked = item.target > 0 && item.value >= item.target
    const remaining = round1(Math.max(0, item.target - item.value))
    const unitText = item.unit ? ` ${item.unit}` : ''
    return Object.assign({}, item, {
      unlocked,
      progress: percent,
      progressLabel: unlocked ? '已点亮' : (item.target > 0 ? `${percent}%` : '未开始'),
      desc: item.desc || (item.target > 0
        ? (unlocked ? `${round1(item.target)}${unitText} 已达成` : `还差 ${remaining}${unitText}`)
        : '先设置目标'),
    })
  })
}

const BADGE_CATEGORY_ORDER = ['训练入门', '连续坚持', '累计距离', '减重成果', '目标达成']

function groupBadges(badges) {
  const grouped = {}

  badges.forEach((badge) => {
    if (!grouped[badge.category]) {
      grouped[badge.category] = []
    }
    grouped[badge.category].push(badge)
  })

  return BADGE_CATEGORY_ORDER
    .filter((category) => grouped[category])
    .map((category) => ({
      category,
      items: grouped[category],
      unlockedCount: grouped[category].filter((badge) => badge.unlocked).length,
      total: grouped[category].length,
    }))
}

Page({
  data: {
    statusBarHeight: 30,
    activeTab: 'home',
    chartMode: 'distance',
    chartRange: 'month',
    pageTitle: PAGE_META.home.title,
    pageSubtitle: PAGE_META.home.subtitle,
    tabs: [
      { key: 'home', label: '首页', icon: ICONS.treadmill },
      { key: 'stats', label: '统计', icon: ICONS.scale },
      { key: 'badges', label: '徽章', icon: ICONS.medal },
      { key: 'mine', label: '我的', icon: ICONS.person },
    ],
    hasUserInfo: false,
    userInfo: {
      avatarUrl: '',
      nickName: '',
    },
    profileAvatarUrl: '',
    profileNickName: '',
    isProfileEditing: false,
    profileMeta: '累计 0 km · 已减 0 kg',
    records: [],
    goals: Object.assign({}, EMPTY_GOALS),
    distanceInput: '',
    inclineInput: '',
    durationInput: '',
    weightInput: '',
    recordDate: '',
    todayText: '',
    yesterdayText: '',
    recordDateText: '今天',
    recordStatusText: '今天还没有记录',
    monthlyTargetInput: '',
    targetWeightInput: '',
    hasRecords: false,
    monthDistanceText: '0.0',
    currentWeightText: '--',
    weightGapText: '--',
    weightCardHint: '尚未设置目标体重',
    monthDistance: 0,
    totalDistance: 0,
    currentWeight: null,
    monthlyTarget: null,
    targetWeight: null,
    weightLost: 0,
    longestStreak: 0,
    trainingDays: 0,
    monthClimbed: 0,
    climbedText: '--',
    mountainText: '记录坡度后统计',
    distanceProgress: 0,
    weightProgress: 0,
    distanceTargetText: '未设置月度目标',
    weightTargetText: '未设置体重目标',
    weightTrendText: '暂无变化',
    chartTitle: '本月累计距离',
    chartValue: '0.0',
    chartUnit: 'km',
    chartHint: '保存记录后开始统计',
    weekBars: buildWeekBars([], 'distance'),
    weekDistanceText: '0.0',
    weekLabels: WEEK_LABELS,
    calendar: { title: '', cells: [] },
    weightTrend: { points: [], hint: '暂无体重记录' },
    recentRecords: [],
    recordItems: [],
    badges: [],
    badgeGroups: [],
    badgeUnlockedCount: 0,
    badgeTotal: 0,
    badgeCompletion: 0,
    badgeCelebration: Object.assign({}, EMPTY_BADGE_CELEBRATION),
    isEditingRecord: false,
    editingRecordId: '',
    editDate: '',
    editDistance: '',
    editIncline: '',
    editDuration: '',
    editWeight: '',
    focusedField: '',
    monthBump: false,
    trainingBump: false,
    chartBump: false,
  },

  onLoad() {
    const records = normalizeRecords(readStorage(RECORDS_KEY, []))

    const goals = normalizeGoals(readStorage(GOALS_KEY, null))
    const userInfo = readStorage(USER_KEY, null)
    const savedUser = userInfo || { avatarUrl: '', nickName: '' }
    const hasUserInfo = !!(savedUser && savedUser.avatarUrl && savedUser.nickName)
    const today = formatDate(new Date())
    const yesterdayDate = new Date()
    yesterdayDate.setDate(yesterdayDate.getDate() - 1)

    this.setData({
      statusBarHeight: getStatusBarHeight(),
      records,
      goals,
      hasUserInfo,
      userInfo: savedUser,
      profileAvatarUrl: savedUser.avatarUrl || '',
      profileNickName: savedUser.nickName || '',
      isProfileEditing: !hasUserInfo,
      distanceInput: '',
      inclineInput: '',
      durationInput: '',
      weightInput: '',
      recordDate: today,
      todayText: today,
      yesterdayText: formatDate(yesterdayDate),
      recordDateText: '今天',
      monthlyTargetInput: goals.monthlyTarget ? String(goals.monthlyTarget) : '',
      targetWeightInput: goals.targetWeight ? String(goals.targetWeight) : '',
    }, () => {
      this.refreshSummary({ initializeBadges: true })
    })
  },

  onShareAppMessage() {
    return {
      title: SHARE_TITLE,
      path: SHARE_PATH,
      imageUrl: SHARE_IMAGE,
    }
  },

  onShareTimeline() {
    return {
      title: SHARE_TITLE,
      query: '',
      imageUrl: SHARE_IMAGE,
    }
  },

  refreshSummary(options) {
    const config = options || {}
    const prevMonthDistanceText = this.data.monthDistanceText
    const prevTrainingDays = this.data.trainingDays
    const prevChartValue = this.data.chartValue
    const records = sortRecords(this.data.records)
    const goals = normalizeGoals(this.data.goals)
    const currentMonth = formatMonth(new Date())
    const monthRecords = records.filter((item) => String(item.date).slice(0, 7) === currentMonth)
    const monthDistance = sumDistance(monthRecords)
    const totalDistance = sumDistance(records)
    const currentWeight = getLatestWeight(records)
    const monthlyTarget = goals.monthlyTarget
    const targetWeight = goals.targetWeight
    const startWeight = goals.startWeight
    const distanceGap = monthlyTarget ? round1(Math.max(0, monthlyTarget - monthDistance)) : 0
    const distanceProgress = progress(monthDistance, monthlyTarget)
    const weightGap = currentWeight && targetWeight ? round1(Math.max(0, currentWeight - targetWeight)) : null
    const weightLost = startWeight && currentWeight ? round1(Math.max(0, startWeight - currentWeight)) : 0
    const weightRange = startWeight && targetWeight ? Math.max(0.1, startWeight - targetWeight) : 0
    const weightProgress = weightRange ? clamp(Math.round((weightLost / weightRange) * 100), 0, 100) : 0
    const trainingDays = getTrainingDayCount(records)
    const longestStreak = getLongestStreak(records)
    const hasRecords = records.length > 0
    const todayRecord = records.filter((item) => item.date === formatDate(new Date()))[0]
    const recordStatusText = todayRecord
      ? `今日已记录：${describeRecord(todayRecord)}；再次保存会更新`
      : '今天还没有记录，练完记得打卡'
    const isDistanceMode = this.data.chartMode === 'distance'
    const meta = PAGE_META[this.data.activeTab] || PAGE_META.home
    const monthClimbed = getClimbedHeightMeters(monthRecords)
    // 本周柱状图与「本月累计」是两个不同范围，单独统计本周合计，避免标题与图表对不上
    const weekBars = buildWeekBars(records, 'distance')
    const weekDistance = round1(weekBars.reduce((total, item) => total + Number(item.value || 0), 0))
    const summary = {
      monthDistance,
      totalDistance,
      currentWeight,
      monthlyTarget,
      targetWeight,
      weightLost,
      trainingDays,
      longestStreak,
    }

    const badges = buildBadges(summary)
    const unlockedBadges = badges.filter((badge) => badge.unlocked)
    const unlockedBadgeKeys = unlockedBadges.map((badge) => badge.key)
    const storedBadgeKeys = this.knownUnlockedBadgeKeys || readStorage(BADGE_UNLOCKS_KEY, [])
    const knownBadgeKeys = Array.isArray(storedBadgeKeys) ? storedBadgeKeys : []
    const knownBadgeSet = new Set(knownBadgeKeys)
    const newlyUnlockedBadges = config.initializeBadges
      ? []
      : unlockedBadges.filter((badge) => !knownBadgeSet.has(badge.key))
    const nextKnownBadgeKeys = knownBadgeKeys.slice()
    unlockedBadgeKeys.forEach((key) => {
      if (!knownBadgeSet.has(key)) {
        nextKnownBadgeKeys.push(key)
      }
    })
    this.knownUnlockedBadgeKeys = nextKnownBadgeKeys
    if (nextKnownBadgeKeys.length !== knownBadgeKeys.length) {
      writeStorage(BADGE_UNLOCKS_KEY, nextKnownBadgeKeys)
    }

    this.setData({
      records,
      goals,
      pageTitle: meta.title,
      pageSubtitle: meta.subtitle,
      hasRecords,
      monthBump: monthDistance.toFixed(1) !== prevMonthDistanceText,
      trainingBump: trainingDays !== prevTrainingDays,
      chartBump: (isDistanceMode ? monthDistance.toFixed(1) : (currentWeight ? String(currentWeight) : '--')) !== prevChartValue,
      monthDistance,
      totalDistance,
      currentWeight,
      monthlyTarget,
      targetWeight,
      monthDistanceText: monthDistance.toFixed(1),
      currentWeightText: currentWeight ? String(currentWeight) : '--',
      weightGapText: weightGap !== null ? String(weightGap) : '--',
      weightCardHint: targetWeight
        ? (weightGap !== null ? `距目标还差 ${weightGap} kg` : `目标 ${targetWeight} kg`)
        : '尚未设置目标体重',
      recordStatusText,
      weightLost,
      longestStreak,
      trainingDays,
      monthClimbed,
      climbedText: monthClimbed > 0 ? `${monthClimbed} m` : '--',
      mountainText: monthClimbed > 0
        ? `≈ 攀登 ${(monthClimbed / MOUNTAIN_REFERENCE_M).toFixed(1)} 座泰山`
        : '记录坡度后统计',
      distanceProgress,
      weightProgress,
      distanceTargetText: monthlyTarget ? `目标 ${monthlyTarget} km，还差 ${distanceGap} km` : '未设置月度目标',
      weightTargetText: targetWeight ? (weightGap !== null ? `目标 ${targetWeight} kg，还差 ${weightGap} kg` : `目标 ${targetWeight} kg`) : '未设置体重目标',
      weightTrendText: getWeightTrend(records),
      profileMeta: `累计 ${totalDistance.toFixed(1)} km · 已减 ${weightLost.toFixed(1)} kg`,
      chartTitle: isDistanceMode ? '本月累计距离' : '体重趋势',
      chartValue: isDistanceMode ? monthDistance.toFixed(1) : (currentWeight ? String(currentWeight) : '--'),
      chartUnit: isDistanceMode ? 'km' : 'kg',
      chartHint: isDistanceMode
        ? (monthlyTarget ? `还差 ${distanceGap} km` : '先设置月度目标')
        : (targetWeight ? (weightGap !== null ? `距离目标 ${weightGap} kg` : '保存体重后统计') : '先设置体重目标'),
      weekBars,
      weekDistanceText: weekDistance.toFixed(1),
      calendar: buildMonthCalendar(records, this.data.calendarMonthOffset || 0),
      weightTrend: buildWeightTrendPoints(records, this.data.chartRange),
      recentRecords: buildRecent(records),
      recordItems: buildRecordItems(records),
      badges,
      badgeGroups: groupBadges(badges),
      badgeUnlockedCount: unlockedBadges.length,
      badgeTotal: badges.length,
      badgeCompletion: progress(unlockedBadges.length, badges.length),
    }, () => {
      if (newlyUnlockedBadges.length) {
        this.queueBadgeCelebrations(newlyUnlockedBadges)
      }
      if (this.data.chartMode === 'weight') {
        this.drawWeightChart()
      }
    })
    return newlyUnlockedBadges
  },

  queueBadgeCelebrations(badges) {
    const queue = this.badgeCelebrationQueue || []
    this.badgeCelebrationQueue = queue.concat(badges)
    if (!this.data.badgeCelebration.visible) {
      this.showNextBadgeCelebration()
    }
  },

  showNextBadgeCelebration() {
    const queue = this.badgeCelebrationQueue || []
    const badge = queue.shift()

    if (!badge) {
      this.setData({ badgeCelebration: Object.assign({}, EMPTY_BADGE_CELEBRATION) })
      return
    }

    this.setData({
      badgeCelebration: {
        visible: true,
        key: badge.key,
        name: badge.name,
        category: badge.category,
        theme: badge.theme,
        icon: badge.icon,
        desc: badge.desc,
      },
    })
  },

  closeBadgeCelebration() {
    this.setData({ badgeCelebration: Object.assign({}, EMPTY_BADGE_CELEBRATION) }, () => {
      this.showNextBadgeCelebration()
    })
  },

  onFieldFocus(event) {
    this.setData({ focusedField: event.currentTarget.dataset.field || '' })
  },

  onFieldBlur() {
    this.setData({ focusedField: '' })
  },

  onDistanceInput(event) {
    this.setData({ distanceInput: event.detail.value })
  },

  onInclineInput(event) {
    this.setData({ inclineInput: event.detail.value })
  },

  onDurationInput(event) {
    this.setData({ durationInput: event.detail.value })
  },

  onWeightInput(event) {
    this.setData({ weightInput: event.detail.value })
  },

  onRecordDateChange(event) {
    const date = event.detail.value
    const text = date === this.data.todayText ? '今天' : (date === this.data.yesterdayText ? '昨天' : date)
    this.setData({
      recordDate: date,
      recordDateText: text,
    })
  },

  setRecordDate(event) {
    const value = event.currentTarget.dataset.value
    if (value === 'yesterday') {
      this.setData({
        recordDate: this.data.yesterdayText,
        recordDateText: '昨天',
      })
      return
    }
    this.setData({
      recordDate: this.data.todayText,
      recordDateText: '今天',
    })
  },

  onMonthlyTargetInput(event) {
    this.setData({ monthlyTargetInput: event.detail.value })
  },

  onTargetWeightInput(event) {
    this.setData({ targetWeightInput: event.detail.value })
  },

  editProfile() {
    if (this.data.isProfileEditing) {
      return
    }

    const userInfo = this.data.userInfo || { avatarUrl: '', nickName: '' }
    this.setData({
      profileAvatarUrl: userInfo.avatarUrl || '',
      profileNickName: userInfo.nickName || '',
      isProfileEditing: true,
    })
  },

  onChooseAvatar(event) {
    const avatarUrl = event.detail.avatarUrl
    saveAvatarFile(avatarUrl, (savedAvatarUrl) => {
      this.setData({
        profileAvatarUrl: savedAvatarUrl,
      })
    })
  },

  onProfileNicknameInput(event) {
    this.setData({
      profileNickName: String(event.detail.value || ''),
    })
  },

  saveProfile() {
    const nickName = String(this.data.profileNickName || '').trim()
    const avatarUrl = this.data.profileAvatarUrl || ''

    if (!avatarUrl) {
      wx.showToast({
        title: '请选择头像',
        icon: 'none',
      })
      return
    }

    if (!nickName) {
      wx.showToast({
        title: '请输入昵称',
        icon: 'none',
      })
      return
    }

    const userInfo = {
      avatarUrl,
      nickName,
    }

    if (!writeStorage(USER_KEY, userInfo)) {
      return
    }

    this.setData({
      hasUserInfo: true,
      userInfo,
      profileAvatarUrl: avatarUrl,
      profileNickName: nickName,
      isProfileEditing: false,
    }, () => {
      this.refreshSummary()
      wx.showToast({
        title: '资料已保存',
        icon: 'success',
      })
    })
  },

  editCurrentWeight() {
    const currentWeight = getLatestWeight(this.data.records)

    wx.showModal({
      title: currentWeight ? '更新当前体重' : '记录当前体重',
      content: currentWeight ? String(currentWeight) : '',
      editable: true,
      placeholderText: '请输入体重（kg）',
      confirmText: '保存',
      success: (res) => {
        if (!res.confirm) {
          return
        }

        const weight = parseMetric(res.content)
        if (isNaN(weight) || weight <= 0) {
          wx.showToast({
            title: '请输入正确的体重',
            icon: 'none',
          })
          return
        }

        const today = formatDate(new Date())
        const todayRecord = this.data.records.filter((item) => item.date === today)[0]
        const nextRecord = {
          id: todayRecord ? todayRecord.id : `record-${today}`,
          date: today,
          distance: todayRecord ? round1(todayRecord.distance) : 0,
          incline: todayRecord ? round1(todayRecord.incline) : 0,
          duration: todayRecord ? round1(todayRecord.duration) : 0,
          weight: round1(weight),
          createdAt: Date.now(),
        }
        const records = this.data.records.filter((item) => item.date !== today)
        records.unshift(nextRecord)

        const goals = normalizeGoals(this.data.goals)
        if (!goals.startWeight) {
          goals.startWeight = nextRecord.weight
          writeStorage(GOALS_KEY, goals)
        }

        if (!writeStorage(RECORDS_KEY, sortRecords(records))) {
          return
        }

        this.setData({
          records: sortRecords(records),
          goals,
        }, () => {
          const newlyUnlockedBadges = this.refreshSummary()
          if (!newlyUnlockedBadges.length) {
            wx.showToast({
              title: '当前体重已更新',
              icon: 'success',
            })
          }
        })
      },
    })
  },

  promptSubscribeOnce() {
    if (!SUBSCRIBE_TEMPLATE_ID || !wx.requestSubscribeMessage) {
      return
    }
    if (readStorage(SUBSCRIBE_PROMPTED_KEY, false)) {
      return
    }
    writeStorage(SUBSCRIBE_PROMPTED_KEY, true)
    try {
      wx.requestSubscribeMessage({
        tmplIds: [SUBSCRIBE_TEMPLATE_ID],
        fail: () => {},
      })
    } catch (error) {
      // 基础库不支持时静默忽略
    }
  },

  saveRecord() {
    const distance = parseMetric(this.data.distanceInput)
    const incline = parseMetric(this.data.inclineInput)
    const duration = parseMetric(this.data.durationInput)
    const weight = parseMetric(this.data.weightInput)

    if (isNaN(distance) || distance <= 0) {
      wx.showToast({
        title: '请输入爬坡距离',
        icon: 'none',
      })
      return
    }

    if (!isNaN(incline) && incline < 0) {
      wx.showToast({
        title: '坡度需大于等于 0',
        icon: 'none',
      })
      return
    }

    if (!isNaN(duration) && duration <= 0) {
      wx.showToast({
        title: '请输入正确的时长',
        icon: 'none',
      })
      return
    }

    if (!isNaN(weight) && weight <= 0) {
      wx.showToast({
        title: '请输入正确的体重',
        icon: 'none',
      })
      return
    }

    const recordDate = this.data.recordDate || formatDate(new Date())
    const isToday = recordDate === formatDate(new Date())
    const existingRecord = this.data.records.filter((item) => item.date === recordDate)[0]
    const nextRecord = {
      id: existingRecord ? existingRecord.id : `record-${recordDate}`,
      date: recordDate,
      distance: round1(distance),
      incline: !isNaN(incline) && incline > 0 ? round1(incline) : 0,
      duration: !isNaN(duration) && duration > 0 ? round1(duration) : 0,
      weight: !isNaN(weight) ? round1(weight) : (existingRecord ? round1(existingRecord.weight) : 0),
      createdAt: Date.now(),
    }
    const records = this.data.records.filter((item) => item.date !== recordDate)
    records.unshift(nextRecord)

    const goals = normalizeGoals(this.data.goals)
    if (!goals.startWeight && nextRecord.weight > 0) {
      goals.startWeight = nextRecord.weight
      writeStorage(GOALS_KEY, goals)
    }

    if (!writeStorage(RECORDS_KEY, sortRecords(records))) {
      return
    }

    this.setData({
      records: sortRecords(records),
      goals,
      distanceInput: '',
      inclineInput: '',
      durationInput: '',
      weightInput: '',
    }, () => {
      const newlyUnlockedBadges = this.refreshSummary()
      if (!newlyUnlockedBadges.length) {
        wx.showToast({
          title: isToday ? '今日记录已保存' : `已补录 ${labelForDate(recordDate)}`,
          icon: 'success',
        })
      }
      this.promptSubscribeOnce()
    })
  },

  applyGoals(monthlyTarget, targetWeight) {
    const currentWeight = getLatestWeight(this.data.records)
    const oldGoals = normalizeGoals(this.data.goals)
    const goals = {
      monthlyTarget: isNaN(monthlyTarget) ? oldGoals.monthlyTarget : round1(monthlyTarget),
      targetWeight: isNaN(targetWeight) ? oldGoals.targetWeight : round1(targetWeight),
      startWeight: oldGoals.startWeight || currentWeight || null,
    }

    if (!writeStorage(GOALS_KEY, goals)) {
      return
    }

    this.setData({
      goals,
      monthlyTargetInput: goals.monthlyTarget ? String(goals.monthlyTarget) : '',
      targetWeightInput: goals.targetWeight ? String(goals.targetWeight) : '',
    }, () => {
      const newlyUnlockedBadges = this.refreshSummary()
      if (!newlyUnlockedBadges.length) {
        wx.showToast({
          title: '目标已保存',
          icon: 'success',
        })
      }
    })
  },

  saveGoals() {
    const monthlyTarget = parseMetric(this.data.monthlyTargetInput)
    const targetWeight = parseMetric(this.data.targetWeightInput)
    const currentWeight = getLatestWeight(this.data.records)

    if (isNaN(monthlyTarget) && isNaN(targetWeight)) {
      wx.showToast({
        title: '请至少设置一个目标',
        icon: 'none',
      })
      return
    }

    if (!isNaN(monthlyTarget) && monthlyTarget <= 0) {
      wx.showToast({
        title: '距离目标需大于 0',
        icon: 'none',
      })
      return
    }

    if (!isNaN(targetWeight) && targetWeight <= 0) {
      wx.showToast({
        title: '体重目标需大于 0',
        icon: 'none',
      })
      return
    }

    if (!isNaN(targetWeight) && currentWeight && targetWeight >= currentWeight) {
      wx.showModal({
        title: '确认目标体重',
        content: '目标体重不低于当前体重，将按增重/保持目标保存，减重徽章不会触发。确定保存吗？',
        confirmText: '确定保存',
        cancelText: '再想想',
        success: (res) => {
          if (!res.confirm) {
            return
          }
          this.applyGoals(monthlyTarget, targetWeight)
        },
      })
      return
    }

    this.applyGoals(monthlyTarget, targetWeight)
  },

  switchTabView(event) {
    const tab = event.currentTarget.dataset.tab
    if (!tab || tab === this.data.activeTab) {
      return
    }
    this.setData({ activeTab: tab }, () => {
      this.refreshSummary()
    })
  },

  switchToStats() {
    this.setData({ activeTab: 'stats' }, () => {
      this.refreshSummary()
    })
  },

  switchToMine() {
    this.setData({ activeTab: 'mine' }, () => {
      this.refreshSummary()
    })
  },

  switchChartMode(event) {
    const mode = event.currentTarget.dataset.mode
    if (!mode || mode === this.data.chartMode) {
      return
    }
    this.setData({ chartMode: mode }, () => {
      this.refreshSummary()
      if (mode === 'weight') {
        wx.nextTick(() => {
          this.drawWeightChart()
        })
      }
    })
  },

  switchChartRange(event) {
    const range = event.currentTarget.dataset.range
    if (!range || range === this.data.chartRange) {
      return
    }
    this.setData({ chartRange: range }, () => {
      this.refreshSummary()
      if (this.data.chartMode === 'weight') {
        wx.nextTick(() => {
          this.drawWeightChart()
        })
      }
    })
  },

  drawWeightChart() {
    if (this.data.chartMode !== 'weight' || !this.createSelectorQuery) {
      return
    }

    this.createSelectorQuery().select('#weightChart').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) {
        return
      }

      const { node: canvas, width, height } = res[0]
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      const dpr = info.pixelRatio || 2
      const isDark = this.isDarkTheme()
      const colors = isDark
        ? { grid: 'rgba(255, 255, 255, 0.08)', axis: '#75837c', line: '#34d399', dot: '#5cc8ff', label: '#98a7a0' }
        : { grid: 'rgba(22, 36, 29, 0.08)', axis: '#8a9891', line: '#0f9f6e', dot: '#1f8fce', label: '#5c6b63' }
      canvas.width = width * dpr
      canvas.height = height * dpr
      const ctx = canvas.getContext('2d')
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, width, height)

      const trend = this.data.weightTrend || { points: [] }
      const points = trend.points || []

      if (points.length < 2) {
        ctx.fillStyle = colors.axis
        ctx.font = '13px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(trend.hint || '暂无体重记录', width / 2, height / 2)
        return
      }

      const padL = 40
      const padR = 14
      const padT = 16
      const padB = 26
      const innerW = width - padL - padR
      const innerH = height - padT - padB
      let min = Math.min.apply(null, points.map((item) => item.weight))
      let max = Math.max.apply(null, points.map((item) => item.weight))

      if (max - min < 1) {
        max += 0.5
        min -= 0.5
      }
      const span = max - min
      const xFor = (index) => padL + (index / (points.length - 1)) * innerW
      const yFor = (value) => padT + (1 - (value - min) / span) * innerH

      ctx.strokeStyle = colors.grid
      ctx.lineWidth = 1
      ctx.fillStyle = colors.axis
      ctx.font = '10px sans-serif'
      ctx.textAlign = 'right'

      for (let index = 0; index <= 3; index += 1) {
        const value = min + (span * index) / 3
        const y = yFor(value)
        ctx.beginPath()
        ctx.moveTo(padL, y)
        ctx.lineTo(width - padR, y)
        ctx.stroke()
        ctx.fillText(value.toFixed(1), padL - 6, y + 3)
      }

      ctx.strokeStyle = colors.line
      ctx.lineWidth = 2
      ctx.beginPath()
      points.forEach((item, index) => {
        const x = xFor(index)
        const y = yFor(item.weight)
        if (index === 0) {
          ctx.moveTo(x, y)
        } else {
          ctx.lineTo(x, y)
        }
      })
      ctx.stroke()

      ctx.fillStyle = colors.dot
      points.forEach((item, index) => {
        ctx.beginPath()
        ctx.arc(xFor(index), yFor(item.weight), 3, 0, Math.PI * 2)
        ctx.fill()
      })

      ctx.fillStyle = colors.label
      ctx.font = '10px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(points[0].label, padL, height - 8)
      ctx.fillText(points[points.length - 1].label, width - padR, height - 8)
    })
  },

  isDarkTheme() {
    try {
      const base = wx.getAppBaseInfo ? wx.getAppBaseInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : {})
      return base.theme === 'dark'
    } catch (error) {
      return false
    }
  },

  switchCalendarMonth(event) {
    const delta = Number(event.currentTarget.dataset.delta || 0)
    this.setData({ calendarMonthOffset: (this.data.calendarMonthOffset || 0) + delta }, () => {
      this.refreshSummary()
    })
  },

  openEditRecord(event) {
    const id = event.currentTarget.dataset.id
    const record = this.data.records.filter((item) => item.id === id)[0]

    if (!record) {
      return
    }

    this.setData({
      isEditingRecord: true,
      editingRecordId: id,
      editDate: record.date,
      editDistance: record.distance > 0 ? String(record.distance) : '',
      editIncline: record.incline > 0 ? String(record.incline) : '',
      editDuration: record.duration > 0 ? String(record.duration) : '',
      editWeight: record.weight > 0 ? String(record.weight) : '',
    })
  },

  closeEditRecord() {
    this.setData({
      isEditingRecord: false,
      editingRecordId: '',
    })
  },

  noop() {},

  onEditDateChange(event) {
    this.setData({ editDate: event.detail.value })
  },

  onEditDistanceInput(event) {
    this.setData({ editDistance: event.detail.value })
  },

  onEditInclineInput(event) {
    this.setData({ editIncline: event.detail.value })
  },

  onEditDurationInput(event) {
    this.setData({ editDuration: event.detail.value })
  },

  onEditWeightInput(event) {
    this.setData({ editWeight: event.detail.value })
  },

  saveEditRecord() {
    const id = this.data.editingRecordId
    const current = this.data.records.filter((item) => item.id === id)[0]

    if (!current) {
      this.closeEditRecord()
      return
    }

    const date = this.data.editDate || current.date
    const distance = parseMetric(this.data.editDistance)
    const incline = parseMetric(this.data.editIncline)
    const duration = parseMetric(this.data.editDuration)
    const weight = parseMetric(this.data.editWeight)
    const hasDistance = !isNaN(distance) && distance > 0
    const hasWeight = !isNaN(weight) && weight > 0

    if (!hasDistance && !hasWeight) {
      wx.showToast({
        title: '距离或体重至少填一项',
        icon: 'none',
      })
      return
    }

    if (!isNaN(incline) && incline < 0) {
      wx.showToast({
        title: '坡度需大于等于 0',
        icon: 'none',
      })
      return
    }

    if (!isNaN(duration) && duration <= 0) {
      wx.showToast({
        title: '请输入正确的时长',
        icon: 'none',
      })
      return
    }

    const nextRecord = {
      id: current.id,
      date,
      distance: hasDistance ? round1(distance) : (current.distance > 0 ? round1(current.distance) : 0),
      incline: !isNaN(incline) && incline > 0 ? round1(incline) : 0,
      duration: !isNaN(duration) && duration > 0 ? round1(duration) : 0,
      weight: hasWeight ? round1(weight) : (current.weight > 0 ? round1(current.weight) : 0),
      createdAt: current.createdAt,
    }
    const records = this.data.records.filter((item) => item.id !== id && item.date !== date)
    records.push(nextRecord)

    const goals = normalizeGoals(this.data.goals)
    if (!goals.startWeight && nextRecord.weight > 0) {
      goals.startWeight = nextRecord.weight
      writeStorage(GOALS_KEY, goals)
    }

    if (!writeStorage(RECORDS_KEY, sortRecords(records))) {
      return
    }

    this.setData({
      records: sortRecords(records),
      goals,
      isEditingRecord: false,
      editingRecordId: '',
    }, () => {
      const newlyUnlockedBadges = this.refreshSummary()
      if (!newlyUnlockedBadges.length) {
        wx.showToast({
          title: '记录已更新',
          icon: 'success',
        })
      }
    })
  },

  deleteEditingRecord() {
    const id = this.data.editingRecordId
    const record = this.data.records.filter((item) => item.id === id)[0]

    if (!record) {
      this.closeEditRecord()
      return
    }

    wx.showModal({
      title: '删除记录',
      content: `确定删除 ${labelForDate(record.date)} 的训练记录吗？`,
      confirmText: '删除',
      confirmColor: '#e85d5d',
      success: (res) => {
        if (!res.confirm) {
          return
        }

        const records = this.data.records.filter((item) => item.id !== id)
        if (!writeStorage(RECORDS_KEY, sortRecords(records))) {
          return
        }

        this.setData({
          records: sortRecords(records),
          isEditingRecord: false,
          editingRecordId: '',
        }, () => {
          this.refreshSummary()
          wx.showToast({
            title: '已删除',
            icon: 'success',
          })
        })
      },
    })
  },

  showBadgeRules() {
    wx.showModal({
      title: '徽章规则',
      content: '完成训练可累计打卡天数；连续训练可点亮坚持徽章；累计距离、减重成果、月度距离目标和目标体重也会解锁对应徽章。',
      showCancel: false,
      confirmText: '知道了',
    })
  },

  shareAchievement() {
    this.drawShareCard()
  },

  roundRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2)
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + width, y, x + width, y + height, r)
    ctx.arcTo(x + width, y + height, x, y + height, r)
    ctx.arcTo(x, y + height, x, y, r)
    ctx.arcTo(x, y, x + width, y, r)
    ctx.closePath()
  },

  drawShareCard() {
    if (!this.createSelectorQuery) {
      wx.showToast({ title: '当前环境不支持分享图', icon: 'none' })
      return
    }

    this.createSelectorQuery().select('#shareCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) {
        wx.showToast({ title: '当前环境不支持分享图', icon: 'none' })
        return
      }

      const { node: canvas } = res[0]
      const W = 600
      const H = 900
      const dpr = 2
      canvas.width = W * dpr
      canvas.height = H * dpr
      const ctx = canvas.getContext('2d')
      ctx.scale(dpr, dpr)

      // 背景
      const gradient = ctx.createLinearGradient(0, 0, 0, H)
      gradient.addColorStop(0, '#0e1713')
      gradient.addColorStop(1, '#16221c')
      ctx.fillStyle = gradient
      this.roundRect(ctx, 0, 0, W, H, 0)
      ctx.fill()

      // 顶部品牌条
      ctx.fillStyle = '#34d399'
      this.roundRect(ctx, 0, 0, W, 10, 0)
      ctx.fill()

      // 标题
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 34px sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText('我的训练成就', 48, 106)
      ctx.fillStyle = '#34d399'
      ctx.font = 'bold 22px sans-serif'
      ctx.fillText('健身房爬坡记录', 48, 146)

      const avatarUrl = this.data.userInfo.avatarUrl || ''
      const nickName = this.data.userInfo.nickName || '爬坡训练者'
      const totalDistance = this.data.totalDistance.toFixed(1)
      const trainingDays = this.data.trainingDays
      const badgeCount = `${this.data.badgeUnlockedCount}/${this.data.badgeTotal}`
      const weightLost = this.data.weightLost.toFixed(1)

      const drawStats = () => {
        const stats = [
          { label: '累计距离', value: `${totalDistance} km` },
          { label: '累计训练', value: `${trainingDays} 天` },
          { label: '点亮徽章', value: `${badgeCount} 枚` },
          { label: '累计减重', value: `${weightLost} kg` },
        ]
        const startY = 400
        const cellW = 242
        const cellH = 116
        const gapX = 20
        const gapY = 20

        stats.forEach((item, index) => {
          const col = index % 2
          const row = Math.floor(index / 2)
          const x = 48 + col * (cellW + gapX)
          const y = startY + row * (cellH + gapY)
          ctx.fillStyle = 'rgba(255, 255, 255, 0.06)'
          this.roundRect(ctx, x, y, cellW, cellH, 18)
          ctx.fill()
          ctx.fillStyle = '#98a7a0'
          ctx.font = '20px sans-serif'
          ctx.textAlign = 'left'
          ctx.fillText(item.label, x + 20, y + 38)
          ctx.fillStyle = '#ffffff'
          ctx.font = 'bold 32px sans-serif'
          ctx.fillText(item.value, x + 20, y + 86)
        })

        // 鼓励语
        ctx.fillStyle = 'rgba(52, 211, 153, 0.12)'
        this.roundRect(ctx, 48, startY + 2 * (cellH + gapY) + 16, W - 96, 84, 18)
        ctx.fill()
        ctx.fillStyle = '#34d399'
        ctx.font = 'bold 24px sans-serif'
        ctx.fillText('每一步都算数，坚持就是胜利！', 68, startY + 2 * (cellH + gapY) + 68)

        // 底部
        ctx.fillStyle = '#75837c'
        ctx.font = '20px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('—— 微信小程序 · 健身房爬坡记录 ——', W / 2, 850)

        this.exportShareImage(canvas)
      }

      const drawAvatarBlock = () => {
        // 头像
        ctx.save()
        this.roundRect(ctx, 48, 196, 116, 116, 24)
        ctx.clip()
        ctx.fillStyle = '#34d399'
        ctx.fillRect(48, 196, 116, 116)
        ctx.restore()

        // 昵称
        ctx.fillStyle = '#f2f7f3'
        ctx.font = 'bold 30px sans-serif'
        ctx.textAlign = 'left'
        ctx.fillText(nickName, 192, 246)
        ctx.fillStyle = '#98a7a0'
        ctx.font = '20px sans-serif'
        ctx.fillText('坚持记录，每一步都算数', 192, 282)

        drawStats()
      }

      const drawAvatarImage = (image) => {
        ctx.save()
        this.roundRect(ctx, 48, 196, 116, 116, 24)
        ctx.clip()
        ctx.drawImage(image, 48, 196, 116, 116)
        ctx.restore()

        ctx.fillStyle = '#f2f7f3'
        ctx.font = 'bold 30px sans-serif'
        ctx.textAlign = 'left'
        ctx.fillText(nickName, 192, 246)
        ctx.fillStyle = '#98a7a0'
        ctx.font = '20px sans-serif'
        ctx.fillText('坚持记录，每一步都算数', 192, 282)

        drawStats()
      }

      if (avatarUrl && wx.getImageInfo) {
        wx.getImageInfo({
          src: avatarUrl,
          success: (info) => {
            const image = canvas.createImage()
            image.onload = () => drawAvatarImage(image)
            image.onerror = () => drawAvatarBlock()
            image.src = info.path
          },
          fail: () => drawAvatarBlock(),
        })
      } else {
        drawAvatarBlock()
      }
    })
  },

  exportShareImage(canvas) {
    wx.canvasToTempFilePath({
      canvas,
      success: (res) => {
        const path = res.tempFilePath
        if (wx.showShareImageMenu) {
          wx.showShareImageMenu({
            path,
            fail: () => {
              this.saveImageFallback(path)
            },
          })
        } else {
          this.saveImageFallback(path)
        }
      },
      fail: () => {
        wx.showToast({
          title: '生成分享图失败',
          icon: 'none',
        })
      },
    })
  },

  saveImageFallback(path) {
    wx.saveImageToPhotosAlbum({
      filePath: path,
      success: () => {
        wx.showToast({
          title: '已保存到相册，快去分享吧',
          icon: 'none',
        })
      },
      fail: () => {
        wx.showToast({
          title: '保存失败，请检查相册权限',
          icon: 'none',
        })
      },
    })
  },
})

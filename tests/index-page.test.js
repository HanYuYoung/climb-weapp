const assert = require('assert')
const fs = require('fs')
const appConfig = require('../app.json')
const pageMarkup = fs.readFileSync(require.resolve('../pages/index/index.wxml'), 'utf8')
const pageStyles = fs.readFileSync(require.resolve('../pages/index/index.wxss'), 'utf8')

const RECORDS_KEY = 'climb-badge-records-v3'
const GOALS_KEY = 'climb-badge-goals-v2'
const appPath = require.resolve('../app.js')

function launchAppWithoutLoginService() {
  const storage = {}
  let appDefinition = null

  global.App = (definition) => {
    appDefinition = definition
  }

  global.wx = {
    getStorageSync(key) {
      return storage[key]
    },
    setStorageSync(key, value) {
      storage[key] = value
    },
  }

  delete require.cache[appPath]
  require(appPath)
  appDefinition.onLaunch()

  return storage
}

function formatDateText(date) {
  const pad = (value) => (value < 10 ? `0${value}` : `${value}`)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function todayText() {
  return formatDateText(new Date())
}

const BADGE_UNLOCKS_KEY = 'climb-badge-unlocks-v1'
const pagePath = require.resolve('../pages/index/index.js')

function createPage(options) {
  const config = options || {}
  const storage = Object.assign({}, config.storage)
  const toasts = []
  let pageDefinition = null

  global.Page = (definition) => {
    pageDefinition = definition
  }

  global.wx = {
    getWindowInfo() {
      return { statusBarHeight: 20, pixelRatio: 2 }
    },
    getStorageSync(key) {
      return storage[key]
    },
    setStorageSync(key, value) {
      storage[key] = value
    },
    showShareMenu() {
      if (config.shareMenuUnavailable) {
        throw new Error('native share menu unavailable')
      }
    },
    showToast(options) {
      toasts.push(options)
    },
    showModal(modalOptions) {
      if (modalOptions.editable) {
        modalOptions.success({
          confirm: true,
          content: config.modalContent || '68.2',
        })
        return
      }

      if (modalOptions.confirmText === '确定保存') {
        modalOptions.success({ confirm: true })
        return
      }

      if (config.confirmDelete && modalOptions.confirmText === '删除') {
        modalOptions.success({ confirm: true })
        return
      }

      modalOptions.success({ confirm: false })
    },
  }

  delete require.cache[pagePath]
  require(pagePath)

  const page = pageDefinition
  page.data = JSON.parse(JSON.stringify(pageDefinition.data))
  page.setData = function setData(nextData, done) {
    Object.assign(this.data, nextData)
    if (done) {
      done()
    }
  }
  page.onLoad()

  return { page, storage, toasts }
}

const tests = []

function test(name, run) {
  tests.push({ name, run })
}

test('saves a daily record without requiring a profile and clears the form', () => {
  const { page, storage } = createPage()
  page.setData({
    distanceInput: '3.2',
    weightInput: '70.5',
  })

  page.saveRecord()

  assert.strictEqual(storage[RECORDS_KEY].length, 1)
  assert.strictEqual(storage[RECORDS_KEY][0].date, todayText())
  assert.strictEqual(storage[RECORDS_KEY][0].distance, 3.2)
  assert.strictEqual(storage[RECORDS_KEY][0].weight, 70.5)
  assert.strictEqual(page.data.distanceInput, '')
  assert.strictEqual(page.data.weightInput, '')
})

test('backfills a record on a past date with incline and duration', () => {
  const { page, storage } = createPage()
  page.setData({
    recordDate: '2026-08-10',
    distanceInput: '2.5',
    inclineInput: '5',
    durationInput: '30',
  })

  page.saveRecord()

  assert.strictEqual(storage[RECORDS_KEY].length, 1)
  assert.strictEqual(storage[RECORDS_KEY][0].date, '2026-08-10')
  assert.strictEqual(storage[RECORDS_KEY][0].distance, 2.5)
  assert.strictEqual(storage[RECORDS_KEY][0].incline, 5)
  assert.strictEqual(storage[RECORDS_KEY][0].duration, 30)
})

test('saves training goals without requiring a profile', () => {
  const { page, storage } = createPage()
  page.setData({
    monthlyTargetInput: '45',
    targetWeightInput: '65',
  })

  page.saveGoals()

  assert.strictEqual(storage[GOALS_KEY].monthlyTarget, 45)
  assert.strictEqual(storage[GOALS_KEY].targetWeight, 65)
})

test('allows a weight-gain goal after confirmation', () => {
  const { page, storage } = createPage({
    storage: {
      [RECORDS_KEY]: [{
        id: 'r1',
        date: todayText(),
        distance: 0,
        weight: 60,
        createdAt: 1,
      }],
    },
  })
  page.setData({
    targetWeightInput: '65',
  })

  page.saveGoals()

  assert.strictEqual(storage[GOALS_KEY].targetWeight, 65)
})

test('updates the current weight independently from a daily workout', () => {
  const { page, storage } = createPage({ modalContent: '68.2' })

  page.editCurrentWeight()

  assert.strictEqual(storage[RECORDS_KEY].length, 1)
  assert.strictEqual(storage[RECORDS_KEY][0].distance, 0)
  assert.strictEqual(storage[RECORDS_KEY][0].weight, 68.2)
  assert.strictEqual(page.data.currentWeight, 68.2)
  assert.strictEqual(page.data.recentRecords[0].desc, '体重 68.2 kg')
})

test('edits and deletes a record from the edit sheet', () => {
  const { page, storage } = createPage({
    confirmDelete: true,
    storage: {
      [RECORDS_KEY]: [{
        id: 'r1',
        date: '2026-08-14',
        distance: 2.4,
        weight: 70,
        createdAt: 1,
      }],
    },
  })

  page.openEditRecord({ currentTarget: { dataset: { id: 'r1' } } })
  assert.strictEqual(page.data.isEditingRecord, true)
  assert.strictEqual(page.data.editDate, '2026-08-14')

  page.setData({
    editDistance: '3.1',
    editIncline: '5',
    editDuration: '30',
  })
  page.saveEditRecord()

  assert.strictEqual(storage[RECORDS_KEY][0].distance, 3.1)
  assert.strictEqual(storage[RECORDS_KEY][0].incline, 5)
  assert.strictEqual(storage[RECORDS_KEY][0].duration, 30)
  assert.strictEqual(page.data.isEditingRecord, false)

  page.openEditRecord({ currentTarget: { dataset: { id: 'r1' } } })
  page.deleteEditingRecord()

  assert.strictEqual(storage[RECORDS_KEY].length, 0)
})

test('computes monthly climbed height from incline records', () => {
  const { page } = createPage({
    storage: {
      [RECORDS_KEY]: [{
        id: 'r1',
        date: todayText(),
        distance: 3,
        incline: 5,
        weight: 0,
        createdAt: 1,
      }],
    },
  })

  // 3 km × 5% = 150 m 爬升
  assert.strictEqual(page.data.monthClimbed, 150)
  assert.strictEqual(page.data.mountainText.indexOf('座泰山') !== -1, true)
})

test('does not count a weight-only update as badge training progress', () => {
  const { page } = createPage({
    storage: {
      [RECORDS_KEY]: [{
        id: 'weight-only',
        date: '2026-08-14',
        distance: 0,
        weight: 68.2,
        createdAt: 1,
      }],
    },
  })
  const firstTrainingBadge = page.data.badges.find((badge) => badge.key === 'training-1')

  assert.strictEqual(firstTrainingBadge.progress, 0)
  assert.strictEqual(firstTrainingBadge.unlocked, false)
})

test('opens the profile editor automatically when no profile is saved', () => {
  const { page } = createPage()

  assert.strictEqual(page.data.isProfileEditing, true)
})

test('saves workout distance when the optional weight is empty', () => {
  const { page, storage } = createPage()
  page.setData({
    distanceInput: '2.4',
    weightInput: '',
  })

  page.saveRecord()

  assert.strictEqual(storage[RECORDS_KEY].length, 1)
  assert.strictEqual(storage[RECORDS_KEY][0].distance, 2.4)
  assert.strictEqual(storage[RECORDS_KEY][0].weight, 0)
})

test('opens profile editing from settings and closes it after saving', () => {
  const { page } = createPage({
    storage: {
      'climb-badge-user-v1': {
        avatarUrl: 'saved-avatar',
        nickName: 'saved-name',
      },
    },
  })

  page.editProfile()
  assert.strictEqual(page.data.isProfileEditing, true)
  page.saveProfile()
  assert.strictEqual(page.data.isProfileEditing, false)
})

test('renders a weight field in the quick record form', () => {
  assert.ok(pageMarkup.includes('data-field="weight"'))
  assert.ok(pageMarkup.includes('bindinput="onWeightInput"'))
  assert.ok(pageMarkup.includes('value="{{weightInput}}"'))
})

test('renders the profile settings icon inside a fixed square frame', () => {
  const squareRule = pageStyles.match(/\.settings-square\s*\{([^}]*)\}/)

  assert.ok(pageMarkup.includes('class="settings-square"'))
  assert.ok(squareRule)
  assert.match(squareRule[1], /width:\s*72rpx/)
  assert.match(squareRule[1], /height:\s*72rpx/)
})

test('exposes badges as the fourth bottom navigation view', () => {
  const { page } = createPage()

  assert.deepStrictEqual(
    page.data.tabs.map((tab) => tab.key),
    ['home', 'stats', 'badges', 'mine']
  )

  page.switchTabView({
    currentTarget: {
      dataset: { tab: 'badges' },
    },
  })

  assert.strictEqual(page.data.activeTab, 'badges')
  assert.strictEqual(page.data.pageTitle, '训练徽章')
})

test('renders a month calendar grid aligned to weeks', () => {
  const { page } = createPage()
  const cells = page.data.calendar.cells

  assert.ok(cells.length >= 28)
  assert.strictEqual(cells.length % 7, 0)
  assert.ok(cells.filter((cell) => cell.inMonth).length >= 28)
  assert.ok(/年\d+月/.test(page.data.calendar.title))
})

test('builds weight trend points for the selected range', () => {
  const { page } = createPage({
    storage: {
      [RECORDS_KEY]: [{
        id: 'r1',
        date: todayText(),
        distance: 2,
        weight: 70,
        createdAt: 2,
      }, {
        id: 'r2',
        date: '2026-08-01',
        distance: 0,
        weight: 72,
        createdAt: 1,
      }],
    },
  })

  assert.ok(page.data.weightTrend.points.length >= 1)
  page.setData({ chartRange: 'all' })
  page.refreshSummary()
  assert.ok(page.data.weightTrend.points.length >= 2)
})

test('labels the weekly bars separately from the monthly distance total', () => {
  const { page } = createPage({
    storage: {
      [RECORDS_KEY]: [{
        id: 'r1',
        date: todayText(),
        distance: 3,
        weight: 0,
        createdAt: 1,
      }],
    },
  })

  // 大数字是本月累计，柱状图是本周，两者范围不同必须在界面上说清楚
  assert.strictEqual(page.data.chartTitle, '本月累计距离')
  assert.strictEqual(page.data.weekDistanceText, '3.0')
  assert.ok(pageMarkup.includes('本周每日距离'))
  assert.ok(pageMarkup.includes('本周合计'))
})

test('exposes cumulative training days for the hero', () => {
  const { page } = createPage({
    storage: {
      [RECORDS_KEY]: [{
        id: 'r1',
        date: '2026-08-10',
        distance: 2,
        weight: 0,
        createdAt: 1,
      }, {
        id: 'r2',
        date: '2026-08-12',
        distance: 3,
        weight: 0,
        createdAt: 2,
      }],
    },
  })

  assert.strictEqual(page.data.trainingDays, 2)
})

test('queues and remembers every newly unlocked badge celebration', () => {
  const { page, storage, toasts } = createPage()
  page.setData({
    distanceInput: '12',
    weightInput: '',
  })

  page.saveRecord()
  assert.strictEqual(toasts.length, 0)

  assert.strictEqual(page.data.badgeCelebration.visible, true)
  assert.strictEqual(page.data.badgeCelebration.key, 'training-1')

  page.closeBadgeCelebration()
  assert.strictEqual(page.data.badgeCelebration.visible, true)
  assert.strictEqual(page.data.badgeCelebration.key, 'distance-10')

  page.closeBadgeCelebration()
  assert.strictEqual(page.data.badgeCelebration.visible, false)
  assert.deepStrictEqual(storage[BADGE_UNLOCKS_KEY], ['training-1', 'distance-10'])
  page.refreshSummary()
  assert.strictEqual(page.data.badgeCelebration.visible, false)
})

test('offers a broad badge collection with unique keys and categories', () => {
  const { page } = createPage()
  const keys = page.data.badges.map((badge) => badge.key)
  const categories = new Set(page.data.badges.map((badge) => badge.category))

  assert.ok(page.data.badges.length >= 14)
  assert.strictEqual(new Set(keys).size, keys.length)
  assert.ok(categories.size >= 5)
})

test('unlocks the three-day streak badge for consecutive training days', () => {
  const records = []

  for (let offset = 0; offset < 3; offset += 1) {
    const date = new Date()
    date.setDate(date.getDate() - offset)
    records.push({
      id: `streak-${offset}`,
      date: formatDateText(date),
      distance: 1,
      weight: 70,
      createdAt: date.getTime(),
    })
  }

  const { page } = createPage({
    storage: {
      [RECORDS_KEY]: records,
    },
  })
  const streakBadge = page.data.badges.find((badge) => badge.key === 'streak-3')

  assert.ok(streakBadge)
  assert.strictEqual(streakBadge.unlocked, true)
})

test('launches with local storage only and writes no template logs', () => {
  const storage = launchAppWithoutLoginService()

  assert.strictEqual(storage.logs, undefined)
})

test('launches without waiting for the native share menu service', () => {
  const { page } = createPage({ shareMenuUnavailable: true })

  assert.strictEqual(page.data.activeTab, 'home')
})

test('uses the stable default WebView renderer', () => {
  assert.strictEqual(appConfig.renderer, undefined)
  assert.strictEqual(appConfig.rendererOptions, undefined)
})

let failed = 0
tests.forEach((item) => {
  try {
    item.run()
    console.log(`PASS ${item.name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${item.name}`)
    console.error(error.message)
  }
})

if (failed > 0) {
  process.exitCode = 1
}

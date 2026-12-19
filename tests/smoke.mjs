import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { __test as hostTest } from '../index.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = path => readFileSync(join(root, path), 'utf8')

// ── Manifest and resources ───────────────────────────────────────────
const manifest = JSON.parse(read('package.json'))
assert.equal(manifest.name, 'dsh-heartfelt')
assert.equal(manifest.type, 'module')
assert.equal(manifest.exports['./client'], './client.js')
assert.equal(manifest.exports['./icon'], './icon.svg')
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(manifest.dsh.client.platform, 'web')
assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar-right'))
for (const path of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'locale/en.json', 'locale/zh.json']) {
  assert.ok(existsSync(join(root, path)), `missing ${path}`)
}
const zhMeta = JSON.parse(read('locale/zh.json'))
assert.equal(zhMeta.meta.title, '心里话')
assert.ok(zhMeta.meta.description.includes('首次同意后'))
assert.ok(zhMeta.meta.description.includes('不设每日上限'))
const icon = read('icon.svg')
assert.ok(icon.startsWith('<svg ') && icon.includes('</svg>'))
assert.ok(!/<script|<style|<foreignObject|<image|<text\b|on\w+=/i.test(icon))

// ── Load the browser factory with a tiny React stand-in ─────────────
let registration
const stored = new Map()
const windowStub = {
  __ModuleLoader__: { load(value) { registration = value } },
  localStorage: {
    getItem: key => stored.has(key) ? stored.get(key) : null,
    setItem: (key, value) => { stored.set(key, String(value)) },
  },
  addEventListener() {},
  removeEventListener() {},
}
const context = vm.createContext({
  window: windowStub,
  Intl,
  Date,
  Set,
  Map,
  JSON,
  Math,
  Array,
  Object,
  String,
  Number,
  RegExp,
  console,
})
vm.runInContext(read('client.js'), context, { filename: 'client.js' })
assert.equal(registration.id, 'dsh-heartfelt')
const ReactStub = { createElement() {}, useMemo() {}, useSyncExternalStore() {}, useEffect() {} }
const plugin = registration.factory(name => {
  assert.equal(name, 'react')
  return ReactStub
})
assert.equal(typeof plugin.apply, 'function')
assert.deepEqual([...plugin.inject].sort(), ['locale', 'sidebarRightTabs', 'slots'])
const api = plugin.__test

// ── Reasoning cleaning and digest extraction ─────────────────────────
assert.equal(api.withoutSignature('<signature>abc</signature>\n\n先检查文档。'), '先检查文档。')
assert.equal(api.withoutSignature('<signature>still streaming'), '')
assert.equal(api.withoutSignature('普通文本'), '普通文本')

assert.equal(
  api.normalizeThought('## **Plan**\n\n- Read `client.js`\n- Check [the docs](https://example.test)\n\n```js\nsecret()\n```'),
  'Plan\n\nRead client.js\nCheck the docs',
)
assert.equal(api.summarizeThought('先检查右侧栏。\n\n再看看测试。'), '先检查右侧栏。')
assert.equal(api.summarizeThought('**要点：**\n\n第一段完整的思考在这里，先把问题拆开。'), '第一段完整的思考在这里，先把问题拆开。')
assert.equal(api.summarizeThought('```\nonly code\n```'), '')
const longZh = '这是一段很长的思考。' + '继续展开细节。'.repeat(60)
const clipped = api.summarizeThought(longZh)
assert.ok(clipped.length <= 157)
assert.ok(clipped.endsWith('。…'))
assert.equal(api.clipAtSentence('这是一句完整的话。', 156), '这是一句完整的话。')
assert.equal(api.clipAtSentence('一'.repeat(60) + '。' + '二'.repeat(80), 90), '一'.repeat(60) + '。…')
assert.equal(api.summarizeThought('short'), 'short')

// ── Reasoning blocks → ordered entries, live state, no log mutation ──
const nodes = new Map([
  ['a', { kind: 'assistant-step', key: 'a', data: {
    status: 'settled', turn: 1, time: 1000,
    blocks: [{ kind: 'reasoning', text: '第一段思考，先确认需求。' }, { kind: 'text', text: '回答' }],
  } }],
  ['b', { kind: 'assistant-step', key: 'b', data: {
    status: 'running', turn: 2, time: 2000,
    blocks: [{ kind: 'reasoning', text: '正在想第二段的开头，' }],
  } }],
  ['u', { kind: 'input-message', key: 'u', data: { content: [{ kind: 'text', text: '今天风有点大，出门要不要拿外套' }] } }],
  ['noise', { kind: 'user-message', key: 'noise', data: { blocks: [{ kind: 'reasoning', text: '不应被读取' }] } }],
])
const snapshot = {
  order: ['a', 'u', 'b', 'noise'],
  nodes: {
    get: key => nodes.get(key),
    values: () => nodes.values(),
  },
}
const result = api.collectThoughts(snapshot)
assert.equal(result.awaitingReasoning, false)
assert.equal(result.live, true)
assert.deepEqual(Array.from(result.entries, entry => entry.summary), ['第一段思考，先确认需求。', '正在想第二段的开头，'])
assert.deepEqual(Array.from(result.entries, entry => entry.live), [false, true])
assert.equal(result.entries[0].id, 'a:0')
assert.equal(result.entries[1].turn, 2)
assert.equal(result.latestUserText, '今天风有点大，出门要不要拿外套')
assert.equal(api.collectThoughts(undefined).entries.length, 0)

// A running step that already reasoned and is now writing its answer is not "brewing".
const answered = new Map([
  ['c', { kind: 'assistant-step', key: 'c', data: {
    status: 'running', turn: 3, time: 3000,
    blocks: [{ kind: 'reasoning', text: '已经想完的一段。' }, { kind: 'text', text: '正在输出回答' }],
  } }],
])
const answering = api.collectThoughts({ order: ['c'], nodes: { get: k => answered.get(k), values: () => answered.values() } })
assert.equal(answering.live, false)
assert.equal(answering.awaitingReasoning, false)
assert.equal(answering.entries.length, 1)
assert.equal(answering.latestReplyText, '正在输出回答')
assert.equal(answering.latestReplySettled, false)
const settledReply = new Map([['done', { kind: 'assistant-step', key: 'done', data: {
  status: 'settled', turn: 3, time: 3000, blocks: [{ kind: 'reasoning', text: '想好了。' }, { kind: 'text', text: '完整回答' }],
} }]])
const settled = api.collectThoughts({ order: ['done'], nodes: { get: k => settledReply.get(k), values: () => settledReply.values() } })
assert.equal(settled.latestReplyText, '完整回答')
assert.equal(settled.latestReplySettled, true)

// A running step with no reasoning yet is "brewing", even when old excerpts exist.
const waitingNodes = new Map([
  ['d', { kind: 'assistant-step', key: 'd', data: {
    status: 'running', turn: 4, time: 4000, blocks: [{ kind: 'tool-call', callId: 'x', name: 'read', argsRaw: '{}' }],
  } }],
  ['old', { kind: 'assistant-step', key: 'old', data: {
    status: 'settled', turn: 1, time: 1000, blocks: [{ kind: 'reasoning', text: '上一轮留下的思考。' }],
  } }],
])
const waiting = api.collectThoughts({ order: ['old', 'd'], nodes: { get: k => waitingNodes.get(k), values: () => waitingNodes.values() } })
assert.equal(waiting.entries.length, 1)
assert.equal(waiting.live, false)
assert.equal(waiting.awaitingReasoning, true)

// Status priority: live → brewing (old cards stay) → neutral gathered → quiet.
assert.equal(api.statusFor({ enabled: false, live: true, total: 5, awaitingReasoning: true }), null)
assert.equal(api.statusFor({ enabled: true, live: true, total: 0, awaitingReasoning: true }).statusKey, 'statusLive')
assert.equal(api.statusFor({ enabled: true, live: false, total: 5, awaitingReasoning: true }).statusKey, 'statusBrewing')
assert.equal(api.statusFor({ enabled: true, live: false, total: 5, awaitingReasoning: false }).statusKey, 'statusDone')
assert.equal(api.statusFor({ enabled: true, live: false, total: 0, awaitingReasoning: false }).statusKey, 'statusQuiet')

// ── Independent switch persists locally and notifies subscribers ─────
assert.equal(api.preferences.getSnapshot(), true)
let notifications = 0
const unsubscribe = api.preferences.subscribe(() => { notifications += 1 })
api.preferences.set(false)
assert.equal(api.preferences.getSnapshot(), false)
assert.equal(notifications, 1)
assert.deepEqual(JSON.parse(stored.get(api.STORAGE_KEY)), { enabled: false })
api.preferences.set(false)
assert.equal(notifications, 1)
unsubscribe()
api.preferences.set(true)
assert.equal(notifications, 1)

// ── Comfort-first cost guards and error copy ─────────────────────────
assert.equal(api.AUTO_RECENT_LIMIT, 1)
assert.equal(api.MAX_SUMMARY_WORKERS, 1)
assert.equal(typeof api.DEV_BUILD, 'boolean')
assert.equal(api.SUMMARY_CACHE_KEY, 'dsh-heartfelt:zh-summaries:v6')
assert.deepEqual(Array.from(api.SOFT_RETRY_DELAYS), [4000, 12000, 30000])
assert.equal(api.SOFT_RETRY_CODES.has('TRANSPORT'), true)
assert.equal(api.SOFT_RETRY_CODES.has('AbortError'), true)
assert.equal(api.SOFT_RETRY_CODES.has('ABORTED'), true)
assert.equal(read('client.js').includes('再试一次'), false)
assert.equal(read('client.js').includes('把这句还没能') || read('client.js').includes('没能提炼成中文心里话'), false)

// ── Host: short human-sounding Chinese summaries ──────────────────────
assert.equal(hostTest.SUMMARY_ROUTE, '/api/heartfelt/summarize')
assert.equal(hostTest.MAX_OUTPUT_TOKENS, 320)
assert.equal(hostTest.MAX_TRANSIENT_ATTEMPTS, 5)
assert.equal(hostTest.TRANSIENT_CODES.has('TRANSPORT'), true)
assert.equal(hostTest.TRANSIENT_CODES.has('AbortError'), true)
assert.equal(hostTest.TRANSIENT_CODES.has('ABORTED'), true)
assert.equal(hostTest.SUMMARY_ROUTES[0].provider, 'volcengine')
assert.deepEqual(hostTest.SUMMARY_ROUTES[0].models, ['deepseek-v4-1-flash-261214'])
assert.equal(hostTest.SUMMARY_ROUTES[1].provider, 'deepseek-account')
assert.ok(hostTest.SUMMARY_SYSTEM.includes('口语'))
assert.ok(hostTest.SUMMARY_SYSTEM.includes('不要翻译腔'))
assert.equal(hostTest.tidySummary('  **嗯，先别急。**  '), '嗯，先别急。')
assert.equal(hostTest.tidySummary('English only output, no Chinese characters here'), '')
assert.equal(hostTest.tidySummary('好的' + '呀'.repeat(200)).length <= 160, true)
assert.equal(hostTest.tidySummary('你说的最新输入，到底是指哪张卡？'), '')
assert.equal(hostTest.tidySummary('先别绕了，我直接问：到底指哪张卡?'), '')
assert.equal(hostTest.tidySummary('我有点拿不准，先等等再说。'), '我有点拿不准，先等等再说。')
const failedUsage = { inputTokens: 3, cacheReadTokens: 2, cacheWriteTokens: 0, outputTokens: 1, successes: 0 }
hostTest.addTokenUsage(failedUsage, { inputTokens: 10, cacheReadTokens: 5, cacheWriteTokens: 2, outputTokens: 4 })
hostTest.addTokenUsage(failedUsage, { inputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 7 })
assert.deepEqual(failedUsage, { inputTokens: 14, cacheReadTokens: 7, cacheWriteTokens: 2, outputTokens: 12, successes: 0 })
assert.equal(hostTest.errorStatus('ACCOUNT_SIGN_IN_REQUIRED'), 503)
assert.equal(hostTest.errorStatus('HEARTFELT_TEXT_TOO_LONG'), 413)
assert.equal(hostTest.errorStatus('DAILY_BUDGET_REACHED'), 429)

// ── Consent is opt-in; no daily cap blocks the user ───────────────────
assert.equal(api.consent.getSnapshot(), null)
assert.equal(api.DEFAULT_DAILY_LIMIT, 0)
assert.deepEqual(Array.from(api.ALLOWED_DAILY_LIMITS), [0])
assert.equal(api.budget.getSnapshot().attempts, 0)
assert.equal(api.budget.getSnapshot().limit, 0)
let consentEvents = 0
const offConsent = api.consent.subscribe(() => { consentEvents += 1 })
api.consent.decide(false)
assert.equal(api.consent.getSnapshot(), 'declined')
api.consent.decide(true)
assert.equal(api.consent.getSnapshot(), 'accepted')
assert.equal(JSON.parse(stored.get(api.CONSENT_KEY)).accepted, true)
assert.equal(consentEvents, 2)
offConsent()
api.budget.syncFromHost({ day: api.budget.getSnapshot().day, attempts: 10, successes: 3, inputTokens: 100, outputTokens: 50 })
assert.equal(api.budget.exhausted(), false)
assert.equal(api.DEV_BUILD, manifest.dshHeartfeltBuild === 'developer')
const clientSource = read('client.js')
assert.equal(clientSource.includes("className: 'hf-limit-select'"), false)
assert.equal(clientSource.includes('onClick: () => requestSummary'), false)

// ── Local redaction before any excerpt could leave the client ──────────
const redacted = api.redactSensitive('mail me at a.b@example.com or 13812345678; key sk-ABCDEFGH12345678 password=hunter2 https://user:pass@example.com/path C:\\Users\\seventeen\\notes')
for (const secret of ['a.b@example.com', '13812345678', 'sk-ABCDEFGH12345678', 'hunter2', 'user:pass', 'seventeen']) {
  assert.equal(redacted.includes(secret), false, `sensitive value leaked: ${secret}`)
}
const longPem = '-----BEGIN PRIVATE KEY-----\n' + 'A'.repeat(420) + '\n-----END PRIVATE KEY-----'
assert.equal(api.summarizeThought(longPem).includes('AAAAAAAA'), false)
assert.equal(api.summarizeThought('-----BEGIN PRIVATE KEY-----\n' + 'B'.repeat(300)).includes('BBBB'), false)
const keyA = api.summaryKey('session-a', 'same excerpt')
const keyB = api.summaryKey('session-b', 'same excerpt')
assert.notEqual(keyA, keyB)
assert.notEqual(api.cacheDigest(keyA), api.cacheDigest(keyB))
assert.equal(api.estimateCostCny({ inputTokens: 1_000_000, outputTokens: 0 }), 2)
assert.equal(api.estimateCostCny({ inputTokens: 0, outputTokens: 1_000_000 }), 8)
assert.equal(api.estimateCostCny({ cacheReadTokens: 1_000_000 }), 0.04)
assert.equal(api.estimateCostCny({ cacheWriteTokens: 1_000_000 }), 2)
const oldBudget = { day: '2026-12-19', attempts: 99, successes: 88, inputTokens: 9000, cacheReadTokens: 800, cacheWriteTokens: 3, outputTokens: 700, limit: 0 }
const newBudget = api.mergeHostBudget(oldBudget, { day: '2026-12-20', attempts: 2, successes: 1, inputTokens: 30, cacheReadTokens: 10, cacheWriteTokens: 0, outputTokens: 8, limit: 0 })
assert.equal(newBudget.day, '2026-12-20')
assert.equal(newBudget.attempts, 2)
assert.equal(newBudget.successes, 1)
assert.equal(newBudget.inputTokens, 30)
assert.equal(newBudget.cacheReadTokens, 10)
assert.equal(newBudget.outputTokens, 8)
const sameBudget = api.mergeHostBudget(newBudget, { day: '2026-12-20', attempts: 5, successes: 3, inputTokens: 100, cacheReadTokens: 40, outputTokens: 20 })
assert.equal(sameBudget.attempts, 5)
assert.equal(sameBudget.inputTokens, 100)
assert.equal(sameBudget.outputTokens, 20)
const healedBudget = api.mergeHostBudget({ ...sameBudget, attempts: 99, inputTokens: 9999 }, { day: '2026-12-20', attempts: 3, successes: 2, inputTokens: 50, cacheReadTokens: 20, outputTokens: 10 })
assert.equal(healedBudget.attempts, 3)
assert.equal(healedBudget.inputTokens, 50)
assert.equal(healedBudget.outputTokens, 10)
assert.equal(api.normalizedSummaryText('嗯，先缓一缓！'), '嗯先缓一缓')
assert.equal(api.summarySimilarity('嗯，先缓一缓。', '嗯 先缓一缓'), 1)
assert.ok(api.summarySimilarity('版本号这块先缓一缓，回头把状态文档和说明一起理清楚', '版本引用这块先放一放，回头把状态文档和说明一起理清楚') >= 0.6)
assert.ok(api.summarySimilarity('今天中午吃面条', '外面风有点大记得加件衣服') < 0.2)
assert.equal(api.estimateCostCny({ inputTokens: 2119, outputTokens: 224 }), 0.00603)
assert.equal(api.formatCostCny(0), '¥0.0000')
assert.equal(api.formatCostCny(0.00603), '¥0.0060')
assert.equal(api.formatCostCny(0.1234), '¥0.123')
assert.equal(api.formatCostCny(12.345), '¥12.35')

console.log('dsh-heartfelt smoke tests: ok')

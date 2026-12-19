/**
 * 心里话 · DSH Client plugin
 *
 * 读取当前会话里已经载入的思考片段，在右侧栏把它们节选成一句句“心里话”。
 * 纯本地派生：不调用模型、不发送内容、不写会话日志。
 */
window.__ModuleLoader__.load({
  id: 'dsh-heartfelt',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useState, useSyncExternalStore } = React

    const NS = 'heartfelt'
    const TAB_ID = 'dsh-heartfelt'
    const TAB_KIND = 'heartfelt'
    const STORAGE_KEY = 'dsh-heartfelt:preferences:v1'
    const MAX_SUMMARY_CHARS = 156
    const MAX_HISTORY = 32
    const SUMMARY_ROUTE = 'api/heartfelt/summarize'
    const MAX_SUMMARY_WORKERS = 1
    const AUTO_RECENT_LIMIT = 1
    const AUTO_REVEAL_COOLDOWN_MS = 30000
    const AUTO_THINKING_IDLE_MS = 1200
    const CLIENT_EPOCH = Date.now()
    const SUMMARY_SIMILARITY_LIMIT = 0.6
    const PAUSE_ROUTE = 'api/heartfelt/pause'
    const DISPLAY_ROUTE = 'api/heartfelt/displayed'
    const SUMMARY_CACHE_KEY = 'dsh-heartfelt:zh-summaries:v6'
    const LEGACY_SUMMARY_CACHE_KEYS = ['dsh-heartfelt:zh-summaries:v1', 'dsh-heartfelt:zh-summaries:v3', 'dsh-heartfelt:zh-summaries:v4', 'dsh-heartfelt:zh-summaries:v5']
    const MAX_PERSISTED_SUMMARIES = 300
    const SOFT_RETRY_DELAYS = [4000, 12000, 30000]
    const SOFT_RETRY_CODES = new Set(['TRANSPORT', 'TIMEOUT', 'RATE_LIMIT', 'SERVER', 'STREAM_CLOSED', 'HEARTFELT_SUMMARY_BUSY', 'AbortError', 'ABORTED'])
    const CONSENT_KEY = 'dsh-heartfelt:consent:v1'
    const BUDGET_KEY = 'dsh-heartfelt:budget:v1'
    const DEFAULT_DAILY_LIMIT = 0
    const ALLOWED_DAILY_LIMITS = [0]
    // Developer build only: usage counters are a debugging instrument, not
    // consumer UI. Flip to false when assembling a public build.
    const DEV_BUILD = false
    // DeepSeek official CNY price per million tokens for deepseek-flash at peak
    // with cache-miss input. Using it for both input and output is a conservative
    // upper estimate; off-peak and cache hits are cheaper.
    const FLASH_PEAK_INPUT_CNY_PER_MILLION = 2
    const FLASH_PEAK_CACHE_READ_CNY_PER_MILLION = 0.04
    const FLASH_PEAK_OUTPUT_CNY_PER_MILLION = 8

    // ───────────────────────────── texts ─────────────────────────────
    const zh = {
      title: '心里话',
      chip: '心里话',
      guideDescription: '把刚才的思考，说给你听',
      regionLabel: '心里话侧边栏',
      tagline: '把刚才的思考，说给你听',
      switchOn: '已开启',
      switchOff: '已关闭',
      switchCaption: '独立开关',
      switchAria: '显示心里话（独立开关，不影响原对话的思考显示）',
      statusLive: '正在想…',
      metaLive: '实时同步中',
      statusDone: '已经想过',
      metaCount: '共 {count} 段心里话',
      statusBrewing: '还在酝酿…',
      metaBrewing: '等待这一轮的第一段思考',
      statusQuiet: '脑海里很安静',
      metaQuiet: '暂无思考片段',
      cardLive: '此刻的心里话',
      cardLatest: '最近想过',
      historyTitle: '之前的悄悄话',
      moreOlder: '还有 {count} 段更早的思考未列出',
      round: '第 {turn} 轮',
      emptyOffTitle: '先让它安静一会儿',
      emptyOffBody: '已收起。打开上方的独立开关，就能继续听见。',
      emptyOffHint: '原对话里的思考显示不受影响',
      emptyNoTitle: '还没有心里话',
      emptyNoBody: '等下一轮开始思考，摘要会出现在这里。如果模型没有返回思考内容，这里会保持安静。',
      emptyWaitTitle: '它还在酝酿…',
      emptyWaitBody: '这一轮的想法还没浮出来。第一段思考到达后，会自动出现在这里。',
      disclosure: '中文心里话 · 由 DeepSeek 结合本轮对话与思考节选提炼 · 可能不准确',
      footer: 'DeepSeek 提炼 · 只整理最新 1 条思考 · 只展示成功的摘要，缓存复用不重复花钱',
      listLabel: '中文心里话',
      translating: '正在把这句话提炼成中文心里话',
      livePlaceholder: '它正在想。这句话落定后，会用中文悄悄告诉你',
      translateNow: '生成中文心里话',
      latestUntranslated: '这条还没整理成中文，点一下就行。',
      olderUntranslated: '更早的思考不自动整理，省着用。',
      consentTitle: '先和你商量一件事',
      consentLead: '想给你中文心里话，需要你点个头。',
      consentPoint1: '读取当前会话中最新一条用户消息、本轮助手完整回复，以及最多约 156 字符的思考节选；不读其他会话或你的文件。',
      consentPoint2: '这些文本会发给 DeepSeek（你已登录的账号或官方 API Key）整理成中文，可能产生少量费用；不接谷歌、必应。',
      consentPoint3: '成功摘要缓存在本机浏览器；自动只整理最新 1 条思考，不设每日次数上限，可随时清除缓存或撤回同意。',
      consentPoint4: '摘要由模型生成，可能不准确或带口语化加工，不代表完整原意。',
      consentAccept: '同意并开启',
      consentDecline: '先不用',
      consentDeclinedTitle: '好，先不发送',
      consentDeclinedBody: '没有你的同意，插件不会把思考发给 DeepSeek。想用时再点下面的按钮。',
      consentAgain: '我再想想，同意并开启',
      dailyUsage: '今日已用 {attempts}/{limit} 次 · 成功 {used} 条',
      dailyUsageUnlimited: '今日请求 {attempts} 次 · 成功 {used} 条',
      dailyLimitReached: '今日额度用完啦，明天再听。',
      dailyLimitLabel: '每日上限',
      limitOption: '{count} 条/天',
      limitUnlimited: '不限量（自己留意费用）',
      clearCache: '清除本机摘要',
      revokeConsent: '撤回同意',
      costLabel: '今日约',
      costTitle: '按 DeepSeek 官方 deepseek-flash 高峰价估算：未命中输入 ¥2、缓存命中输入 ¥0.04、输出 ¥8 / 百万 tokens；缓存写入按未命中输入上限保守计。每次上游尝试只要返回了 usage，不论成功、失败还是中止都会计入今日估算；未返回 usage 的失败可能仍漏计，实际以 DeepSeek 账单为准。',
      privacyUsageSummary: '用量与隐私 · 今日 {attempts} 次',
      privacyUsage: '用量与隐私',
    }

    const en = {
      title: 'Heartfelt',
      chip: 'Heartfelt',
      guideDescription: 'A quiet window into what it is thinking.',
      regionLabel: 'Heartfelt sidebar',
      tagline: 'A quiet window into what it is thinking.',
      switchOn: 'On',
      switchOff: 'Off',
      switchCaption: 'Own switch',
      switchAria: 'Show Heartfelt (independent switch; leaves the chat reasoning display unchanged)',
      statusLive: 'Thinking…',
      metaLive: 'Updating live',
      statusDone: 'Thoughts gathered',
      metaCount: '{count} thoughts in view',
      statusBrewing: 'Still brewing…',
      metaBrewing: 'Waiting for this turn’s first thought',
      statusQuiet: 'Quiet in here',
      metaQuiet: 'No reasoning yet',
      cardLive: 'Right now',
      cardLatest: 'Most recent',
      historyTitle: 'Earlier thoughts',
      moreOlder: '{count} earlier thoughts are not listed',
      round: 'Turn {turn}',
      emptyOffTitle: 'Let it rest a moment',
      emptyOffBody: 'Tucked away. Flip the independent switch above to keep listening.',
      emptyOffHint: 'The chat’s own reasoning display is unchanged',
      emptyNoTitle: 'Nothing to whisper yet',
      emptyNoBody: 'Once another turn starts thinking, its digest will surface here. If the model returns no reasoning, this pane stays quiet.',
      emptyWaitTitle: 'It is still brewing…',
      emptyWaitBody: 'This turn has not surfaced a thought yet. The first reasoning excerpt will appear here automatically.',
      disclosure: 'Chinese Heartfelt line · distilled by DeepSeek from this turn’s chat and a reasoning excerpt · may be inaccurate',
      footer: 'Distilled by DeepSeek · only the newest thought is automatic · only successful lines show · cached to avoid repeat cost',
      listLabel: 'Chinese Heartfelt excerpts',
      translating: 'Distilling this into a Chinese Heartfelt line',
      livePlaceholder: 'It is still thinking. This will appear in Chinese once it settles',
      translateNow: 'Write in Chinese',
      latestUntranslated: 'Not distilled yet. One click is enough.',
      olderUntranslated: 'Earlier thoughts are not distilled automatically.',
      consentTitle: 'A quick check before we start',
      consentLead: 'To write your Chinese Heartfelt lines, I need your OK first.',
      consentPoint1: 'Reads the newest user message, this turn’s full assistant reply, and up to about 156 characters of reasoning from this session. No other sessions or files.',
      consentPoint2: 'Those texts go to DeepSeek (your signed-in account or official API key) to be distilled into Chinese and may cost a small amount. No Google or Bing.',
      consentPoint3: 'Successful lines are cached in this browser. Only the newest thought is automatic, there is no daily cap, and you can clear the cache or withdraw consent anytime.',
      consentPoint4: 'Lines are model-generated and may be inaccurate or colloquial; they are not the complete original meaning.',
      consentAccept: 'Agree and turn on',
      consentDecline: 'Not now',
      consentDeclinedTitle: 'Okay, nothing will be sent',
      consentDeclinedBody: 'Without your consent the plugin will not send any reasoning to DeepSeek. You can change your mind below.',
      consentAgain: 'I have changed my mind — agree and turn on',
      dailyUsage: 'Today: {attempts}/{limit} requests · {used} ready',
      dailyUsageUnlimited: 'Today: {attempts} requests · {used} ready',
      dailyLimitReached: 'Today’s limit is used up. Come back tomorrow.',
      dailyLimitLabel: 'Daily cap',
      limitOption: '{count}/day',
      limitUnlimited: 'Unlimited (watch your own costs)',
      clearCache: 'Clear local lines',
      revokeConsent: 'Withdraw consent',
      costLabel: 'Today ≈',
      costTitle: 'Estimate at DeepSeek’s official deepseek-flash peak rates: ¥2/M uncached input, ¥0.04/M cache reads, ¥8/M output. Cache writes are conservatively priced as uncached input. Usage returned by any upstream attempt counts, whether it succeeds, fails or is aborted; failures that return no usage may still be missing. The DeepSeek bill is authoritative.',
      privacyUsageSummary: 'Usage & privacy · {attempts} today',
      privacyUsage: 'Usage & privacy',
    }

    const dicts = { zh, en }

    // ───────────────────────── local preference ─────────────────────
    function loadEnabled() {
      if (typeof window === 'undefined') return true
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw === null) return true
        const parsed = JSON.parse(raw)
        return typeof parsed?.enabled === 'boolean' ? parsed.enabled : true
      } catch {
        return true
      }
    }

    let enabledSnapshot = loadEnabled()
    let desiredHostPaused = true
    let latestClientDebug = null
    let pauseSyncChain = Promise.resolve()
    function syncHostPause(paused) {
      desiredHostPaused = paused
      pauseSyncChain = pauseSyncChain.catch(() => {}).then(() => fetch(PAUSE_ROUTE, {
        method: 'POST', credentials: 'same-origin', keepalive: true,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ paused, debug: latestClientDebug, clientEpoch: CLIENT_EPOCH }),
      })).then(async (response) => {
        try {
          const payload = await response.json()
          if (payload?.budget !== undefined) budget.syncFromHost(payload.budget)
        } catch { /* budget mirror will refresh on the next summary response */ }
      }).catch(() => {})
      return pauseSyncChain
    }
    const preferenceListeners = new Set()
    const preferences = {
      getSnapshot: () => enabledSnapshot,
      subscribe(listener) {
        preferenceListeners.add(listener)
        return () => { preferenceListeners.delete(listener) }
      },
      set(next) {
        if (enabledSnapshot === next) return
        enabledSnapshot = next
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: next }))
          }
        } catch {
          // The switch still works for this mount when storage is unavailable.
        }
        if (!next) {
          haltSummaryWork()
          syncHostPause(true)
        } else if (consent.getSnapshot() === 'accepted') {
          syncHostPause(false)
        }
        for (const listener of [...preferenceListeners]) listener()
      },
      refresh() {
        const next = loadEnabled()
        if (enabledSnapshot === next) return
        enabledSnapshot = next
        if (!next) {
          haltSummaryWork()
          syncHostPause(true)
        } else if (consent.getSnapshot() === 'accepted') {
          syncHostPause(false)
        }
        for (const listener of [...preferenceListeners]) listener()
      },
    }

    // ─────────────────── consent & daily budget ──────────────────────
    function loadConsent() {
      if (typeof window === 'undefined') return null
      try {
        const parsed = JSON.parse(window.localStorage.getItem(CONSENT_KEY) ?? 'null')
        if (parsed?.version !== 1 || typeof parsed.accepted !== 'boolean') return null
        return parsed.accepted ? 'accepted' : 'declined'
      } catch {
        return null
      }
    }

    let consentSnapshot = loadConsent()
    const consentListeners = new Set()
    const consent = {
      getSnapshot: () => consentSnapshot,
      subscribe(listener) {
        consentListeners.add(listener)
        return () => { consentListeners.delete(listener) }
      },
      decide(accepted) {
        consentSnapshot = accepted ? 'accepted' : 'declined'
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: 1, accepted, at: new Date().toISOString() }))
          }
        } catch {
          // Consent still applies for this mount; storage may be disabled.
        }
        if (!accepted) {
          haltSummaryWork()
          syncHostPause(true)
        } else if (preferences.getSnapshot()) {
          syncHostPause(false)
        }
        for (const listener of [...consentListeners]) listener()
      },
      refresh() {
        const next = loadConsent()
        if (consentSnapshot === next) return
        consentSnapshot = next
        if (next !== 'accepted') {
          haltSummaryWork()
          syncHostPause(true)
        } else if (preferences.getSnapshot()) {
          syncHostPause(false)
        }
        for (const listener of [...consentListeners]) listener()
      },
    }
    syncHostPause(!(preferences.getSnapshot() && consent.getSnapshot() === 'accepted'))
    function dayKey(date = new Date()) {
      const mm = String(date.getMonth() + 1).padStart(2, '0')
      const dd = String(date.getDate()).padStart(2, '0')
      return `${date.getFullYear()}-${mm}-${dd}`
    }

    function safeCount(value) {
      const number = Number(value)
      return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0
    }

    function estimateCostCny(usage) {
      const input = safeCount(usage?.inputTokens)
      const cacheRead = safeCount(usage?.cacheReadTokens)
      const cacheWrite = safeCount(usage?.cacheWriteTokens)
      const output = safeCount(usage?.outputTokens)
      return (input * FLASH_PEAK_INPUT_CNY_PER_MILLION
        + cacheRead * FLASH_PEAK_CACHE_READ_CNY_PER_MILLION
        + cacheWrite * FLASH_PEAK_INPUT_CNY_PER_MILLION
        + output * FLASH_PEAK_OUTPUT_CNY_PER_MILLION) / 1_000_000
    }

    function formatCostCny(cost) {
      const n = Number.isFinite(cost) && cost > 0 ? cost : 0
      const digits = n < 0.01 ? 4 : n < 1 ? 3 : 2
      return `¥${n.toFixed(digits)}`
    }

    function readBudget() {
      let saved
      if (typeof window !== 'undefined') {
        try {
          saved = JSON.parse(window.localStorage.getItem(BUDGET_KEY) ?? 'null')
        } catch {
          saved = undefined
        }
      }
      const today = dayKey()
      const limit = ALLOWED_DAILY_LIMITS.includes(saved?.limit) ? saved.limit : DEFAULT_DAILY_LIMIT
      if (saved?.day !== today) return { day: today, attempts: 0, successes: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, limit }
      return {
        day: today,
        attempts: safeCount(saved.attempts),
        successes: safeCount(saved.successes),
        inputTokens: safeCount(saved.inputTokens),
        cacheReadTokens: safeCount(saved.cacheReadTokens),
        cacheWriteTokens: safeCount(saved.cacheWriteTokens),
        outputTokens: safeCount(saved.outputTokens),
        limit,
      }
    }

    let budgetSnapshot = readBudget()
    const budgetListeners = new Set()
    function notifyBudget() {
      for (const listener of [...budgetListeners]) listener()
    }
    function persistBudget() {
      if (typeof window === 'undefined') return
      try {
        window.localStorage.setItem(BUDGET_KEY, JSON.stringify(budgetSnapshot))
      } catch {
        // The in-memory cap still applies for this mount even if storage is full.
      }
    }
    const budget = {
      getSnapshot: () => budgetSnapshot,
      subscribe(listener) {
        budgetListeners.add(listener)
        return () => { budgetListeners.delete(listener) }
      },
      refresh() {
        const today = dayKey()
        if (budgetSnapshot.day === today) return
        budgetSnapshot = { ...budgetSnapshot, day: today, attempts: 0, successes: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 }
        persistBudget()
        notifyBudget()
      },
      setLimit(next) {
        if (!ALLOWED_DAILY_LIMITS.includes(next) || budgetSnapshot.limit === next) return
        budgetSnapshot = { ...budgetSnapshot, limit: next }
        persistBudget()
        notifyBudget()
      },
      syncFromHost(info) {
        if (info === null || typeof info !== 'object') return
        budgetSnapshot = {
          ...budgetSnapshot,
          ...(typeof info.day === 'string' && info.day !== '' ? { day: info.day } : {}),
          attempts: Math.max(budgetSnapshot.attempts, safeCount(info.attempts)),
          successes: Math.max(budgetSnapshot.successes, safeCount(info.successes)),
          inputTokens: Math.max(budgetSnapshot.inputTokens, safeCount(info.inputTokens)),
          cacheReadTokens: Math.max(budgetSnapshot.cacheReadTokens, safeCount(info.cacheReadTokens)),
          cacheWriteTokens: Math.max(budgetSnapshot.cacheWriteTokens, safeCount(info.cacheWriteTokens)),
          outputTokens: Math.max(budgetSnapshot.outputTokens, safeCount(info.outputTokens)),
          ...(ALLOWED_DAILY_LIMITS.includes(info.limit) ? { limit: info.limit } : {}),
        }
        persistBudget()
        notifyBudget()
      },
      exhausted() {
        budget.refresh()
        if (budgetSnapshot.limit === 0) return false
        return budgetSnapshot.attempts >= budgetSnapshot.limit
      },
    }

    // ──────────────────── Chinese summary store ──────────────────────
    // A small queue keeps paid DeepSeek calls deduplicated and bounded. Finished
    // lines are cached in localStorage, so reloading the page is free.
    const summaryStates = new Map()
    const summaryListeners = new Set()
    const summaryQueue = []
    const activeAutoKeyCounts = new Map()
    const lastAutoRevealAtBySession = new Map()
    const lastAutoTurnBySession = new Map()
    const activeSummaryControllers = new Map()
    const pendingRetryTimers = new Set()
    let activeSummaryJobs = 0
    let summaryRevision = 0
    const revealQueue = []
    let revealBusy = false
    let revealTimer

    function notifySummaries() {
      summaryRevision += 1
      for (const listener of [...summaryListeners]) listener()
    }

    function subscribeSummaries(listener) {
      summaryListeners.add(listener)
      return () => { summaryListeners.delete(listener) }
    }

    const persistedSummaries = new Map()
    const derivedSummaryStates = new Map()

    function cacheDigest(text) {
      let a = 0x811c9dc5
      let b = 0x9e3779b9
      for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index)
        a = Math.imul(a ^ code, 16777619)
        b = Math.imul(b ^ code, 2246822519)
      }
      return `hf2_${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`
    }

    function summaryKey(sessionId, text) {
      return `${sessionId}\u0000${text}`
    }

    function getSummaryState(key) {
      const own = summaryStates.get(key)
      if (own !== undefined) return own
      const digest = cacheDigest(key)
      const summary = persistedSummaries.get(digest)
      if (summary === undefined) return undefined
      let derived = derivedSummaryStates.get(digest)
      if (derived === undefined) {
        derived = { status: 'done', text: summary, cached: true }
        derivedSummaryStates.set(digest, derived)
      }
      return derived
    }

    function readPersistedSummaries() {
      if (typeof window === 'undefined') return
      try {
        // Unscoped development caches from before v3 are intentionally dropped:
        // a summary must never be reused across sessions or accounts.
        for (const legacy of LEGACY_SUMMARY_CACHE_KEYS) window.localStorage.removeItem(legacy)
        const parsed = JSON.parse(window.localStorage.getItem(SUMMARY_CACHE_KEY) ?? 'null')
        if (parsed?.version !== 6 || !Array.isArray(parsed.entries)) return
        const rows = parsed.entries
        for (const row of rows.slice(-MAX_PERSISTED_SUMMARIES)) {
          if (Array.isArray(row) && typeof row[0] === 'string' && row[0] !== ''
            && typeof row[1] === 'string' && row[1] !== '') {
            persistedSummaries.set(row[0], row[1])
          }
        }
      } catch {
        // A corrupt or unavailable cache only means a free cache hit is lost.
      }
    }

    function persistSummaries() {
      if (typeof window === 'undefined') return
      try {
        const byDigest = new Map(persistedSummaries)
        for (const [key, state] of summaryStates) {
          if (state.status === 'done' && state.held !== true) byDigest.set(cacheDigest(key), state.text)
        }
        const entries = [...byDigest].slice(-MAX_PERSISTED_SUMMARIES)
        persistedSummaries.clear()
        derivedSummaryStates.clear()
        for (const [digest, summary] of entries) persistedSummaries.set(digest, summary)
        window.localStorage.setItem(SUMMARY_CACHE_KEY, JSON.stringify({ version: 6, entries }))
      } catch {
        // Storage can be full or disabled; the in-memory result still works.
      }
    }

    function setSummaryState(key, state) {
      summaryStates.set(key, state)
      if (state.status === 'done' && state.held !== true) persistSummaries()
      notifySummaries()
    }

    function clearSummaryCache() {
      haltSummaryWork()
      summaryStates.clear()
      persistedSummaries.clear()
      derivedSummaryStates.clear()
      try {
        if (typeof window !== 'undefined') window.localStorage.removeItem(SUMMARY_CACHE_KEY)
      } catch {
        // Storage being unavailable does not block clearing the in-memory lines.
      }
      notifySummaries()
    }

    function typingDelay(ch) {
      return '。！？…'.includes(ch) ? 150 : '，；：,.!?;:'.includes(ch) ? 75 : 30
    }

    function typingDurationMs(text) {
      const chars = Array.from(String(text ?? ''))
      let total = 100
      for (let index = 0; index < chars.length - 1; index += 1) total += typingDelay(chars[index])
      return total
    }

    function normalizedSummaryText(value) {
      return String(value ?? '').replace(/[\s\p{P}\p{S}]/gu, '')
    }

    function summaryBigrams(value) {
      const text = normalizedSummaryText(value)
      const grams = new Set()
      for (let index = 0; index < text.length - 1; index += 1) grams.add(text.slice(index, index + 2))
      return grams
    }

    function summarySimilarity(left, right) {
      const a = summaryBigrams(left)
      const b = summaryBigrams(right)
      if (a.size === 0 || b.size === 0) return normalizedSummaryText(left) === normalizedSummaryText(right) ? 1 : 0
      let common = 0
      for (const gram of a) if (b.has(gram)) common += 1
      return (2 * common) / (a.size + b.size)
    }

    function revealNext() {
      if (!preferences.getSnapshot() || consent.getSnapshot() !== 'accepted') {
        revealQueue.length = 0
        revealBusy = false
        return
      }
      let text = revealQueue.shift()
      while (text !== undefined) {
        const queuedState = summaryStates.get(text)
        if (queuedState?.status !== 'done') { text = revealQueue.shift(); continue }
        if ((activeAutoKeyCounts.get(text) ?? 0) === 0) {
          // This summary belongs to a thought that is no longer the newest.
          // Never let late work pop into "之前的悄悄话" as if it were new.
          setSummaryState(text, { status: 'hidden', code: 'SUPERSEDED_SUMMARY' })
          text = revealQueue.shift()
          continue
        }
        break
      }
      if (text === undefined) {
        revealBusy = false
        return
      }
      const state = summaryStates.get(text)
      const sessionPrefix = text.slice(0, text.indexOf('\u0000') + 1)
      const shape = normalizedSummaryText(state.text)
      let duplicate = false
      for (const [otherKey, other] of summaryStates) {
        if (otherKey === text || !otherKey.startsWith(sessionPrefix)) continue
        if (other.status !== 'done' || other.held === true) continue
        if (normalizedSummaryText(other.text) === shape || summarySimilarity(other.text, state.text) >= SUMMARY_SIMILARITY_LIMIT) duplicate = true
      }
      // Shown lines from before a reload live in persistedSummaries, not in
      // summaryStates. Compare against them too or duplicates return on refresh.
      if (!duplicate) {
        for (const oldText of persistedSummaries.values()) {
          if (normalizedSummaryText(oldText) === shape || summarySimilarity(oldText, state.text) >= SUMMARY_SIMILARITY_LIMIT) {
            duplicate = true
            break
          }
        }
      }
      if (duplicate) {
        setSummaryState(text, { status: 'hidden', code: 'DUPLICATE_SUMMARY' })
        revealNext()
        return
      }
      setSummaryState(text, { ...state, held: false })
      const separator = text.indexOf('\u0000')
      const displaySessionId = separator > 0 ? text.slice(0, separator) : ''
      if (displaySessionId !== '') {
        lastAutoRevealAtBySession.set(displaySessionId, Date.now())
        void fetch(DISPLAY_ROUTE, {
          method: 'POST', credentials: 'same-origin', keepalive: true,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: displaySessionId }),
        }).catch(() => {})
      }
      // Let this one finish typing, then leave a human-length breath before the next.
      const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      revealTimer = window.setTimeout(() => {
        revealTimer = undefined
        revealNext()
      }, (reducedMotion ? 0 : typingDurationMs(state.text)) + 1400)
    }

    function queueReveal(text) {
      if (!revealQueue.includes(text)) revealQueue.push(text)
      if (revealBusy) return
      revealBusy = true
      revealNext()
    }

    function haltSummaryWork() {
      summaryQueue.length = 0
      revealQueue.length = 0
      revealBusy = false
      if (revealTimer !== undefined) {
        window.clearTimeout(revealTimer)
        revealTimer = undefined
      }
      for (const timer of pendingRetryTimers) window.clearTimeout(timer)
      pendingRetryTimers.clear()
      for (const controller of [...activeSummaryControllers.values()]) {
        try { controller.abort() } catch { /* already gone */ }
      }
      activeSummaryControllers.clear()
      let changed = false
      for (const [text, state] of [...summaryStates]) {
        if (state.status === 'pending') {
          summaryStates.delete(text)
          changed = true
        } else if (state.status === 'done' && state.held === true) {
          summaryStates.delete(text)
          changed = true
        }
      }
      if (changed) notifySummaries()
    }

    readPersistedSummaries()

    function requestSummary(key, text, sessionId, previous = '', userText = '', replyText = '') {
      if (typeof text !== 'string' || text.trim() === '' || typeof sessionId !== 'string' || sessionId === '') return
      if (!preferences.getSnapshot() || consent.getSnapshot() !== 'accepted') return
      const existing = getSummaryState(key)
      if (existing !== undefined) {
        if (existing.status !== 'hidden' || (existing.code !== 'DAILY_BUDGET_REACHED' && existing.code !== 'HEARTFELT_PAUSED' && existing.code !== 'SUPERSEDED_SUMMARY') || budget.exhausted()) return
      }
      if (budget.exhausted()) {
        setSummaryState(key, { status: 'hidden', code: 'DAILY_BUDGET_REACHED' })
        return
      }
      setSummaryState(key, { status: 'pending' })
      summaryQueue.push({ key, text, sessionId, previous, userText, replyText, attempt: 0, priority: Date.now() })
      pumpSummaries()
    }

    async function runSummaryJob(job) {
      const { key, text, sessionId, previous = '', userText = '', replyText = '' } = job
      const controller = new AbortController()
      activeSummaryControllers.set(key, controller)
      try {
        await pauseSyncChain
        if (controller.signal.aborted || desiredHostPaused || !preferences.getSnapshot() || consent.getSnapshot() !== 'accepted') return
        const response = await fetch(SUMMARY_ROUTE, {
          method: 'POST',
          signal: controller.signal,
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text, sessionId, previous, userMessage: userText, assistantReply: replyText }),
        })
        let payload
        try {
          payload = await response.json()
        } catch {
          payload = undefined
        }
        budget.syncFromHost(payload?.budget)
        if (!response.ok || payload?.ok !== true || typeof payload?.summary !== 'string' || payload.summary.trim() === '') {
          const code = typeof payload?.error?.code === 'string' ? payload.error.code : `HTTP_${response.status}`
          const error = new Error(typeof payload?.error?.message === 'string' ? payload.error.message : `Summary HTTP ${response.status}`)
          error.code = code
          throw error
        }
        if (consent.getSnapshot() !== 'accepted') return
        setSummaryState(key, { status: 'done', text: payload.summary.trim(), model: payload.model ?? 'deepseek-flash', cached: payload.cached === true, held: true })
        queueReveal(key)
      } catch (error) {
        if (controller.signal.aborted || !preferences.getSnapshot() || consent.getSnapshot() !== 'accepted') return
        const code = typeof error?.code === 'string' && error.code !== '' ? error.code : 'HEARTFELT_SUMMARY_FAILED'
        const attempt = job.attempt ?? 0
        if (SOFT_RETRY_CODES.has(code) && attempt < SOFT_RETRY_DELAYS.length) {
          // Stay in the calm "organizing" placeholder. Leave the user out of the
          // transport problem and give the account/main turn room to recover.
          const timer = window.setTimeout(() => {
            pendingRetryTimers.delete(timer)
            if (preferences.getSnapshot() && consent.getSnapshot() === 'accepted' && summaryStates.get(key)?.status === 'pending') {
              summaryQueue.push({ key, text, sessionId, previous, userText, replyText, attempt: attempt + 1, priority: job.priority ?? Date.now() })
              pumpSummaries()
            }
          }, SOFT_RETRY_DELAYS[attempt])
          pendingRetryTimers.add(timer)
          return
        }
        // Graceful skip: no red state, no retry button, just leave this one out.
        setSummaryState(key, { status: 'hidden', code })
      } finally {
        if (activeSummaryControllers.get(key) === controller) activeSummaryControllers.delete(key)
      }
    }

    function pumpSummaries() {
      while (activeSummaryJobs < MAX_SUMMARY_WORKERS && summaryQueue.length > 0) {
        if (!preferences.getSnapshot() || consent.getSnapshot() !== 'accepted') {
          summaryQueue.length = 0
          break
        }
        // Newer thoughts preempt older queued work (retries keep their first priority).
        let next = 0
        for (let index = 1; index < summaryQueue.length; index += 1) {
          if ((summaryQueue[index].priority ?? 0) > (summaryQueue[next].priority ?? 0)) next = index
        }
        const job = summaryQueue.splice(next, 1)[0]
        if (summaryStates.get(job.key)?.status !== 'pending') continue
        if ((activeAutoKeyCounts.get(job.key) ?? 0) === 0) {
          setSummaryState(job.key, { status: 'hidden', code: 'STALE_QUEUE_ITEM' })
          continue
        }
        budget.refresh()
        if (budget.exhausted()) {
          setSummaryState(job.key, { status: 'hidden', code: 'DAILY_BUDGET_REACHED' })
          continue
        }
        activeSummaryJobs += 1
        void runSummaryJob(job).finally(() => {
          activeSummaryJobs -= 1
          pumpSummaries()
        })
      }
    }

    // ─────────────────────── reasoning → digest ──────────────────────
    /** Same signature-envelope handling as the official reasoning renderer. */
    function withoutSignature(text) {
      if (text[0] !== '<') return text
      const opening = '<signature>'
      const closing = '</signature>'
      if (opening.startsWith(text)) return ''
      if (!text.startsWith(opening)) return text
      const end = text.indexOf(closing, opening.length)
      if (end === -1) return ''
      let start = end + closing.length
      while (start < text.length) {
        if (text[start] === '\n') start += 1
        else if (text[start] === '\r' && text[start + 1] === '\n') start += 2
        else break
      }
      return text.slice(start)
    }

    /** Strip presentation syntax so a thought can be shown as a clean excerpt. */
    function normalizeThought(raw) {
      let text = String(raw ?? '').replace(/\r\n?/g, '\n')
      text = withoutSignature(text).replace(/\r\n?/g, '\n')
      // Code bodies are not a readable aside; their prose explanation around them is kept.
      text = text.replace(/```[\s\S]*?```/g, '\n\n')
      text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      text = text.replace(/<\/?[a-zA-Z][^>\n]{0,60}>/g, ' ')
      text = text.replace(/^[ \t]{0,3}(?:#{1,6}[ \t]+|>[ \t]?)/gm, '')
      text = text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1')
      text = text.replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
      text = text.replace(/`([^`\n]+)`/g, '$1')
      text = text.replace(/^[ \t]*(?:[-+•][ \t]+|\d+[.)][ \t]+)/gm, '')
      text = text.replace(/[ \t\u00a0]+/g, ' ')
      text = text.replace(/ *\n */g, '\n')
      return text.replace(/\n{3,}/g, '\n\n').trim()
    }

    function paragraphsOf(text) {
      return text
        .split(/\n{2,}/)
        .map(paragraph => paragraph.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
    }

    /** Cut at a sentence boundary when one is nearby; any truncation ends with an ellipsis. */
    function clipAtSentence(text, max = MAX_SUMMARY_CHARS) {
      const chars = Array.from(text)
      if (chars.length <= max) return text
      const slice = chars.slice(0, max).join('')
      let lastBoundary = -1
      for (let index = Math.floor(max * 0.45); index < slice.length; index += 1) {
        const ch = slice[index]
        if ('。！？!?；;'.includes(ch)) lastBoundary = index
        else if (ch === '.' && (index + 1 === slice.length || /\s/.test(slice[index + 1]))) lastBoundary = index
      }
      if (lastBoundary >= Math.floor(max * 0.45)) return `${slice.slice(0, lastBoundary + 1).trim()}…`
      return `${slice.replace(/\s+$/u, '')}…`
    }

    /** Extractive digest: the first paragraph, skipping a bare heading-like label. */
    function redactSensitive(raw) {
      let text = String(raw ?? '')
      text = text.replace(/([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, '[邮箱已隐藏]')
      text = text.replace(/\b(?:sk|pk|api|token|secret|key)[-_][A-Za-z0-9_-]{8,}\b/gi, '[密钥已隐藏]')
      text = text.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[密钥已隐藏]')
      text = text.replace(/(Basic\s+)[A-Za-z0-9+/=]{8,}/gi, '$1[凭据已隐藏]')
      text = text.replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|pwd)\s*[:=]\s*)[^\s,;]{4,}/gi, '$1[密钥已隐藏]')
      text = text.replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1[凭据已隐藏]@')
      // Cover complete and truncated/unclosed PEM blocks before any clipping.
      text = text.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g, '[私钥已隐藏]')
      text = text.replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, '[手机号已隐藏]')
      text = text.replace(/(?<![0-9A-Za-z])\d{17}[\dXx](?![0-9A-Za-z])/g, '[证件号已隐藏]')
      text = text.replace(/(?<!\d)(?:\d[ -]?){15,19}(?!\d)/g, '[号码已隐藏]')
      text = text.replace(/[A-Za-z]:\\Users\\[^\\\s]+/gi, 'C:\\Users\\[用户]')
      text = text.replace(/\/home\/[^/\s]+/g, '/home/[user]')
      return text
    }

    /** Extractive digest: the first paragraph, skipping a bare heading-like label. */
    function summarizeThought(raw) {
      // Redact the full raw excerpt first: secrets must never be cut into an
      // unparseable prefix that slips past the filters during clipping.
      const normalized = normalizeThought(redactSensitive(raw))
      if (normalized === '') return ''
      const paragraphs = paragraphsOf(normalized)
      if (paragraphs.length === 0) return ''
      const first = paragraphs[0]
      const headingLike = Array.from(first).length < 24 && !/[。.!?！？…]\s*["'”’)\]]*$/u.test(first)
      const following = headingLike ? paragraphs.slice(1).find(paragraph => Array.from(paragraph).length >= 12) : undefined
      const chosen = following ?? first
      return redactSensitive(clipAtSentence(redactSensitive(chosen), MAX_SUMMARY_CHARS))
    }

    /**
     * Read only reasoning already materialized in the active Chat view.
     * No session log writes and no extra model request happen here.
     */
    function collectThoughts(snapshot) {
      const result = { entries: [], live: false, awaitingReasoning: false, latestUserText: '', latestReplyText: '', latestReplyTurn: null, latestReplySettled: false, lastAssistantStatus: '', lastAssistantBlockKinds: '', lastAssistantDataKeys: '' }
      if (!snapshot || !snapshot.nodes) return result
      const nodes = snapshot.nodes
      const seen = new Set()
      const ordered = []
      const addByKey = (key) => {
        if (typeof key !== 'string' || seen.has(key)) return
        seen.add(key)
        const node = typeof nodes.get === 'function' ? nodes.get(key) : undefined
        if (node !== undefined) ordered.push([key, node])
      }
      if (Array.isArray(snapshot.order)) {
        for (const key of snapshot.order) addByKey(key)
      }
      if (typeof nodes.values === 'function') {
        for (const node of nodes.values()) addByKey(node?.key)
      }
      for (const [key, node] of ordered) {
        if (node?.kind === 'input-message') {
          const content = node.data?.content ?? node.data?.blocks ?? node.data?.text
          const pieces = typeof content === 'string'
            ? [content]
            : Array.isArray(content) ? content.map(block => typeof block === 'string' ? block : (typeof block?.text === 'string' ? block.text : '')).filter(Boolean) : []
          const userText = pieces.join(' ').replace(/\s+/g, ' ').trim()
          if (userText !== '') result.latestUserText = userText
          continue
        }
        if (node?.kind !== 'assistant-step' || node.data === undefined) continue
        const data = node.data
        const blocks = Array.isArray(data.blocks) ? data.blocks : []
        const replyText = blocks
          .filter(block => block?.kind === 'text' && typeof block.text === 'string' && block.text.trim() !== '')
          .map(block => block.text.trim())
          .join('\n')
        const hasToolCall = blocks.some(block => block?.kind === 'tool-call')
        if (replyText !== '' && !hasToolCall) {
          result.latestReplyText = replyText
          result.latestReplyTurn = typeof data.turn === 'number' ? data.turn : null
          result.latestReplySettled = data.status !== 'running'
        }
        result.lastAssistantStatus = typeof data.status === 'string' ? data.status : ''
        result.lastAssistantBlockKinds = blocks.map(block => `${block?.kind ?? '?'}:${typeof block?.text}`).join('|')
        result.lastAssistantDataKeys = Object.keys(data).join(',')
        const entriesBefore = result.entries.length
        for (let index = 0; index < blocks.length; index += 1) {
          const block = blocks[index]
          if (block?.kind !== 'reasoning' || typeof block.text !== 'string' || block.text.trim() === '') continue
          const summary = summarizeThought(block.text)
          if (summary === '') continue
          const live = data.status === 'running' && index === blocks.length - 1
          result.entries.push({
            id: `${key}:${index}`,
            turn: typeof data.turn === 'number' ? data.turn : null,
            time: typeof data.time === 'number' ? data.time : 0,
            summary,
            live,
          })
          if (live) result.live = true
        }
        // The latest assistant step is still running but has returned no usable reasoning yet.
        result.awaitingReasoning = data.status === 'running' && result.entries.length === entriesBefore
      }
      result.live = result.entries.some(entry => entry.live)
      return result
    }

    const timeFormat = typeof Intl !== 'undefined'
      ? new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
      : undefined

    function formatTime(time) {
      if (!Number.isFinite(time) || time <= 0) return ''
      try {
        return timeFormat ? timeFormat.format(new Date(time)) : new Date(time).toLocaleTimeString()
      } catch {
        return ''
      }
    }

    // ───────────────────────────── glyphs ────────────────────────────
    function HeartfeltGlyph({ size = 22, className }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', className,
        'aria-hidden': true, focusable: false,
      },
      h('path', {
        d: 'M7.2 4h9.6A3.2 3.2 0 0 1 20 7.2v6.6a3.2 3.2 0 0 1-3.2 3.2h-4.6l-3.55 3.1c-.66.58-1.65.11-1.65-.76V17A3.2 3.2 0 0 1 4 13.8V7.2A3.2 3.2 0 0 1 7.2 4Z',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M12 15.25c-.38-.32-3.15-2.35-3.15-4.72 0-1.25.95-2.15 2.1-2.15.42 0 .8.16 1.05.43.25-.27.63-.43 1.05-.43 1.15 0 2.1.9 2.1 2.15 0 2.37-2.77 4.4-3.15 4.72Z',
        fill: 'currentColor',
      }))
    }

    function ThinkingDots({ className = 'hf-thinking-dots' }) {
      return h('span', { className, 'aria-hidden': true },
        h('span', null), h('span', null), h('span', null))
    }

    // ─────────────────────────── components ─────────────────────────
    function Switch({ enabled, onToggle, t }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        className: 'hf-switch',
        'aria-checked': enabled,
        'aria-label': t('switchAria'),
        title: t('switchAria'),
        onClick: onToggle,
      },
      h('span', { className: 'hf-switch-label' }, enabled ? t('switchOn') : t('switchOff')),
      h('span', { className: 'hf-switch-track', 'aria-hidden': true },
        h('span', { className: 'hf-switch-thumb' })))
    }

    /**
     * Pick feedback for the current state. A new turn may be awaiting its first
     * reasoning while earlier excerpts remain visible below this strip.
     */
    function statusFor({ enabled, live, total, awaitingReasoning }) {
      if (!enabled) return null
      if (live) return { statusKey: 'statusLive', metaKey: 'metaLive', live: true }
      if (awaitingReasoning) return { statusKey: 'statusBrewing', metaKey: 'metaBrewing', live: false }
      if (total > 0) return { statusKey: 'statusDone', metaKey: 'metaCount', live: false }
      return { statusKey: 'statusQuiet', metaKey: 'metaQuiet', live: false }
    }

    function StatusStrip({ state, total, t }) {
      if (state === null) return null
      return h('div', { className: 'hf-status-row' },
        h('span', {
          className: 'hf-status-chip', 'data-live': state.live ? 'true' : 'false',
          role: 'status', 'aria-live': 'polite',
        },
        h('span', { className: 'hf-status-dot', 'aria-hidden': true }),
        h('span', null, t(state.statusKey))),
        h('span', { className: 'hf-status-meta' }, t(state.metaKey, { count: total })))
    }

    function AutoRequester({ entry, enabled, sessionId, previous = '', userText = '', replyText = '' }) {
      useEffect(() => {
        const key = summaryKey(sessionId, entry.summary)
        activeAutoKeyCounts.set(key, (activeAutoKeyCounts.get(key) ?? 0) + 1)
        return () => {
          const remaining = (activeAutoKeyCounts.get(key) ?? 1) - 1
          if (remaining > 0) activeAutoKeyCounts.set(key, remaining)
          else activeAutoKeyCounts.delete(key)
        }
      }, [entry.summary, sessionId])
      useEffect(() => {
        if (!enabled) return
        let cancelled = false
        // Race the reply: if the thought pauses (long thinking / tool gap),
        // try an early heartful; once visible reply text arrives first, fire
        // immediately and catch up instead of waiting for the reply to finish.
        const delay = entry.live ? AUTO_THINKING_IDLE_MS : replyText !== '' ? 0 : AUTO_THINKING_IDLE_MS
        const timer = window.setTimeout(() => {
          if (cancelled) return
          if (typeof entry.turn === 'number') {
            const seenTurn = lastAutoTurnBySession.get(sessionId)
            if (seenTurn !== entry.turn) {
              lastAutoTurnBySession.set(sessionId, entry.turn)
              lastAutoRevealAtBySession.delete(sessionId)
            }
          }
          const lastRevealAt = lastAutoRevealAtBySession.get(sessionId) ?? 0
          if (Date.now() - lastRevealAt < AUTO_REVEAL_COOLDOWN_MS) return
          requestSummary(summaryKey(sessionId, entry.summary), entry.summary, sessionId, previous, userText, replyText)
        }, delay)
        return () => { cancelled = true; window.clearTimeout(timer) }
      }, [enabled, entry.live, entry.summary, entry.turn, sessionId, previous, userText, replyText])
      return null
    }

    const alreadyTyped = new Set()

    function TypedText({ text, animate, animationKey = text }) {
      const [typing, setTyping] = useState(() => animate && !alreadyTyped.has(animationKey))
      const [count, setCount] = useState(0)
      const chars = useMemo(() => Array.from(text), [text])
      useEffect(() => {
        if (!typing) return
        alreadyTyped.add(animationKey)
        if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
          setTyping(false)
          setCount(chars.length)
          return
        }
        let index = 0
        let timer
        const tick = () => {
          index += 1
          setCount(index)
          if (index >= chars.length) {
            setTyping(false)
            return
          }
          timer = window.setTimeout(tick, typingDelay(chars[index - 1]))
        }
        timer = window.setTimeout(tick, 100)
        return () => window.clearTimeout(timer)
      }, [animationKey, chars, text, typing])
      // If this card stops being the newest thought, never keep typing in the
      // history list: finish instantly and put the caret away.
      useEffect(() => {
        if (!animate && typing) {
          setTyping(false)
          setCount(chars.length)
        }
      }, [animate, chars.length, typing])
      if (!typing && count === 0) return h('span', { className: 'hf-translated', lang: 'zh-CN' }, text)
      return h('span', { className: 'hf-translated hf-typing', lang: 'zh-CN' },
        h('span', { className: 'hf-typing-ghost', 'aria-hidden': true }, text),
        h('span', { className: 'hf-typing-live', 'aria-hidden': true },
          chars.slice(0, count).join(''),
          typing ? h('span', { className: 'hf-caret' }) : null),
        h('span', { className: 'hf-sr-only' }, text))
    }

    function ThoughtCard({ entry, t, isLatest = false, sessionId }) {
      const time = formatTime(entry.time)
      const round = entry.turn === null ? '' : t('round', { turn: entry.turn })
      const translated = useSyncExternalStore(
        subscribeSummaries,
        () => getSummaryState(summaryKey(sessionId, entry.summary)),
        () => getSummaryState(summaryKey(sessionId, entry.summary)),
      )
      // Generated-only UI: while summarizing, failed, or skipped, show nothing.
      if (translated?.status !== 'done') return null
      return h('article', {
        className: isLatest ? 'hf-card hf-latest' : 'hf-card hf-old',
        ...(isLatest ? { 'aria-label': t('cardLatest') } : {}),
      },
      h('div', { className: 'hf-card-head' },
        isLatest ? h('span', { className: 'hf-card-kicker' },
          h('span', { className: 'hf-kicker-dot', 'aria-hidden': true }),
          t('cardLatest')) : null,
        h('span', { className: 'hf-card-meta' }, [time, round].filter(Boolean).join(' · '))),
      h('p', { className: 'hf-quote', tabIndex: -1 },
        h(TypedText, { text: translated.text, animate: isLatest && translated.cached !== true, animationKey: summaryKey(sessionId, entry.summary) })))
    }

    function EmptyState({ kind, t }) {
      const title = kind === 'off' ? t('emptyOffTitle') : kind === 'wait' ? t('emptyWaitTitle') : t('emptyNoTitle')
      const body = kind === 'off' ? t('emptyOffBody') : kind === 'wait' ? t('emptyWaitBody') : t('emptyNoBody')
      return h('div', { className: 'hf-empty', 'data-kind': kind },
        h('div', { className: 'hf-empty-art', 'aria-hidden': true },
          h(HeartfeltGlyph, { size: 36 })),
        h('h2', { className: 'hf-empty-title' }, title),
        h('p', { className: 'hf-empty-body' }, body),
        kind === 'off'
          ? h('span', { className: 'hf-empty-hint' },
              h('span', { className: 'hf-hint-dot', 'aria-hidden': true }), t('emptyOffHint'))
          : null)
    }

    function ConsentScreen({ state, onAccept, onDecline, t }) {
      if (state === 'declined') {
        return h('div', { className: 'hf-consent', 'data-state': 'declined' },
          h('div', { className: 'hf-consent-art', 'aria-hidden': true }, h(HeartfeltGlyph, { size: 32 })),
          h('h2', { className: 'hf-consent-title' }, t('consentDeclinedTitle')),
          h('p', { className: 'hf-consent-lead' }, t('consentDeclinedBody')),
          h('button', { type: 'button', className: 'hf-consent-primary', onClick: onAccept }, t('consentAgain')))
      }
      return h('div', { className: 'hf-consent', 'data-state': 'undecided' },
        h('div', { className: 'hf-consent-art', 'aria-hidden': true }, h(HeartfeltGlyph, { size: 32 })),
        h('h2', { className: 'hf-consent-title' }, t('consentTitle')),
        h('p', { className: 'hf-consent-lead' }, t('consentLead')),
        h('ul', { className: 'hf-consent-points' },
          h('li', null, t('consentPoint1')),
          h('li', null, t('consentPoint2')),
          h('li', null, t('consentPoint3')),
          h('li', null, t('consentPoint4'))),
        h('div', { className: 'hf-consent-actions' },
          h('button', { type: 'button', className: 'hf-consent-primary', onClick: onAccept }, t('consentAccept')),
          h('button', { type: 'button', className: 'hf-consent-secondary', onClick: onDecline }, t('consentDecline'))))
    }

    function BudgetTools({ budgetState, t }) {
      return h('details', { className: 'hf-details', 'data-dev': DEV_BUILD ? 'true' : 'false' },
        h('summary', { className: 'hf-details-summary' },
          DEV_BUILD ? t('privacyUsageSummary', { attempts: budgetState.attempts }) : t('privacyUsage')),
        h('div', { className: 'hf-details-body' },
          h('div', { className: 'hf-tools' },
            DEV_BUILD ? h('span', { className: 'hf-budget-text' },
              t('dailyUsageUnlimited', { attempts: budgetState.attempts, used: budgetState.successes })) : null,
            h('div', { className: 'hf-tool-actions' },
              h('button', { type: 'button', className: 'hf-text-button', onClick: clearSummaryCache }, t('clearCache')),
              h('button', {
                type: 'button', className: 'hf-text-button',
                onClick: () => { consent.decide(false); preferences.set(false) },
              }, t('revokeConsent')))),
          h('div', { className: 'hf-footer-inner' },
            h('span', { className: 'hf-footer-mark', 'aria-hidden': true }),
            h('span', null, t('footer')))))
    }

    function ThoughtStream({ entries, t, sessionId }) {
      // Keep the previous newest card in the main slot until a newer summary is
      // actually generated/revealed. It moves to history only then.
      const newest = entries[entries.length - 1]
      const older = entries.slice(0, -1).reverse()
      const shownOlder = older.slice(0, MAX_HISTORY)
      const hiddenOlder = older.length - shownOlder.length
      return h(React.Fragment, null,
        h(ThoughtCard, { key: newest.id, entry: newest, isLatest: true, t, sessionId }),
        older.length > 0
          ? h('section', { className: 'hf-history', 'aria-label': t('historyTitle') },
              h('div', { className: 'hf-history-head' },
                h('h2', { className: 'hf-history-title' }, t('historyTitle')),
                h('span', { className: 'hf-history-line', 'aria-hidden': true })),
              h('ol', { className: 'hf-history-list' },
                shownOlder.map((entry, index) => h('li', { key: entry.id, className: 'hf-history-item' },
                  h(ThoughtCard, { entry, t, sessionId })))),
              hiddenOlder > 0
                ? h('p', { className: 'hf-more-note' }, t('moreOlder', { count: hiddenOlder }))
                : null)
          : null)
    }

    function HeartfeltPanel({ useChat, t, sessionId }) {
      const snapshot = useChat(value => value)
      const generatedVersion = useSyncExternalStore(subscribeSummaries, () => summaryRevision, () => summaryRevision)
      const enabled = useSyncExternalStore(preferences.subscribe, preferences.getSnapshot, preferences.getSnapshot)
      const consentState = useSyncExternalStore(consent.subscribe, consent.getSnapshot, consent.getSnapshot)
      const budgetState = useSyncExternalStore(budget.subscribe, budget.getSnapshot, budget.getSnapshot)
      useEffect(() => { budget.refresh() }, [])
      const thoughts = useMemo(() => collectThoughts(snapshot), [snapshot])
      const currentUserText = redactSensitive(thoughts.latestUserText).replace(/\s+/g, ' ').slice(0, 300)
      const latestEntryTurn = thoughts.entries.at(-1)?.turn ?? null
      const replyBelongsToThisTurn = latestEntryTurn !== null && thoughts.latestReplyTurn === latestEntryTurn
      const currentReplyText = replyBelongsToThisTurn
        ? redactSensitive(thoughts.latestReplyText).replace(/\s+/g, ' ').trim().slice(0, 800)
        : ''
      const total = thoughts.entries.length
      const generatedEntries = useMemo(() => {
        const seen = new Set()
        const picked = []
        for (let index = thoughts.entries.length - 1; index >= 0; index -= 1) {
          const entry = thoughts.entries[index]
          const key = summaryKey(sessionId, entry.summary)
          const state = getSummaryState(key)
          if (state?.status !== 'done' || state.held === true || seen.has(key)) continue
          seen.add(key)
          picked.push(entry)
        }
        return picked.reverse()
      }, [thoughts, generatedVersion])
      // Newest first: the card people are looking at should not wait behind older backlog.
      const recentAuto = thoughts.entries.slice(-AUTO_RECENT_LIMIT).reverse()
      latestClientDebug = {
        entries: thoughts.entries.length,
        latestLive: thoughts.entries.at(-1)?.live ?? null,
        replyLen: thoughts.latestReplyText.length,
        replyTurn: thoughts.latestReplyTurn,
        latestEntryTurn,
        replyForThisTurn: replyBelongsToThisTurn,
        replySettled: thoughts.latestReplySettled,
        replyStatus: thoughts.lastAssistantStatus,
        blockKinds: thoughts.lastAssistantBlockKinds,
        dataKeys: thoughts.lastAssistantDataKeys,
        autoCount: recentAuto.length,
      }
      const pendingWork = thoughts.entries.some(entry => getSummaryState(summaryKey(sessionId, entry.summary))?.status === 'pending')
      const accepted = consentState === 'accepted'
      const emptyKind = thoughts.awaitingReasoning || pendingWork ? 'wait' : 'no'
      const acceptConsent = () => { consent.decide(true); preferences.set(true) }
      return h('section', {
        className: 'hf-root', 'data-heartfelt': 'true',
        'data-enabled': enabled ? 'true' : 'false',
        'data-live': enabled && thoughts.live ? 'true' : 'false',
        'data-consent': consentState ?? 'undecided',
        'aria-label': t('regionLabel'),
      },
      h('header', { className: 'hf-hero' },
        h('div', { className: 'hf-hero-inner' },
          h('div', { className: 'hf-hero-row' },
            h('div', { className: 'hf-identity' },
              h('div', { className: 'hf-mark', 'aria-hidden': true }, h(HeartfeltGlyph, { size: 24 })),
              h('div', { className: 'hf-headings' },
                h('h1', { className: 'hf-title' }, t('title')),
                h('p', { className: 'hf-tagline' }, t('tagline')))),
            h('div', { className: 'hf-switch-box' },
              accepted ? h('span', {
                className: 'hf-cost', title: t('costTitle'), 'aria-label': `${t('costLabel')} ${formatCostCny(estimateCostCny(budgetState))}`,
              },
              h('span', { className: 'hf-cost-label' }, t('costLabel')),
              h('span', { className: 'hf-cost-value' }, formatCostCny(estimateCostCny(budgetState)))) : null,
              h(Switch, { enabled, onToggle: () => preferences.set(!enabled), t }))),
          h('p', { className: 'hf-disclosure' },
            h('span', { className: 'hf-disclosure-mark', 'aria-hidden': true }),
            h('span', null, t('disclosure'))))),
      h('div', { className: 'hf-content' },
        h('div', { className: 'hf-shell' },
          !enabled
            ? h(EmptyState, { kind: 'off', t })
            : !accepted
              ? h(ConsentScreen, { state: consentState, onAccept: acceptConsent, onDecline: () => consent.decide(false), t })
              : h(React.Fragment, null,
                  recentAuto.map((entry) => {
                    const absolute = thoughts.entries.indexOf(entry)
                    const precedents = []
                    for (let cursor = absolute - 1; cursor >= 0 && precedents.length < 2; cursor -= 1) {
                      const prior = getSummaryState(summaryKey(sessionId, thoughts.entries[cursor].summary))
                      if (prior?.status === 'done' && prior.held !== true) precedents.unshift(prior.text)
                    }
                    const previous = precedents.join(' / ')
                    return h(AutoRequester, { key: entry.id, entry, enabled: true, sessionId, previous, userText: currentUserText, replyText: currentReplyText })
                  }),
                  generatedEntries.length > 0
            ? h('div', { className: 'hf-thoughts', role: 'group', 'aria-label': t('listLabel') },
                h(ThoughtStream, { entries: generatedEntries, t, sessionId }))
            : h(EmptyState, { kind: emptyKind, t })))),
      accepted ? h('footer', { className: 'hf-footer' }, h(BudgetTools, { budgetState, t })) : null)
    }

    function HeartfeltTitle({ t }) {
      return h('span', { className: 'hf-chip' },
        h(HeartfeltGlyph, { size: 15 }),
        h('span', { className: 'hf-chip-label' }, t('chip')))
    }

    function GuideIcon({ size = 22, className }) {
      return h(HeartfeltGlyph, { size, className })
    }

    // ───────────────────────────── styles ────────────────────────────
    const CSS = `
.hf-root {
  --hf-accent: var(--dsw-alias-brand-primary);
  --hf-accent-soft: color-mix(in srgb, var(--hf-accent) 11%, transparent);
  --hf-accent-line: color-mix(in srgb, var(--hf-accent) 30%, var(--dsw-alias-border-l1));
  --hf-eye: var(--dsw-alias-label-secondary);
  --hf-muted: color-mix(in srgb, var(--dsw-alias-label-primary) 64%, var(--dsw-alias-label-secondary));
  --hf-text-soft: color-mix(in srgb, var(--dsw-alias-label-primary) 78%, var(--dsw-alias-label-secondary));
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  background:
    radial-gradient(120% 62% at 100% 0%, color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent) 0%, transparent 68%),
    var(--dsw-alias-bg-base);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
}
.hf-root *, .hf-root *::before, .hf-root *::after { box-sizing: border-box; }
.hf-hero { flex: none; padding: 22px 22px 17px; }
.hf-hero-inner, .hf-shell, .hf-footer-inner { width: 100%; max-width: 760px; margin: 0 auto; }
.hf-hero-row { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 14px 18px; }
.hf-identity { display: flex; flex: 1 1 200px; align-items: center; gap: 12px; min-width: 190px; }
.hf-mark {
  flex: none;
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  color: var(--hf-accent);
  background: linear-gradient(145deg, color-mix(in srgb, var(--hf-accent) 23%, var(--dsw-alias-bg-layer-1)), color-mix(in srgb, var(--hf-accent) 8%, var(--dsw-alias-bg-layer-1)));
  border: 1px solid var(--hf-accent-line);
  border-radius: 15px;
  box-shadow: 0 12px 26px -22px color-mix(in srgb, var(--hf-accent) 72%, transparent);
}
.hf-headings { min-width: 0; }
.hf-title { margin: 0; font-size: 21px; font-weight: 650; line-height: 1.25; letter-spacing: 0.02em; }
.hf-tagline { margin: 4px 0 0; color: var(--hf-muted); font-size: 12.5px; line-height: 1.5; }
.hf-disclosure { display: flex; align-items: center; gap: 7px; margin: 10px 0 0; color: var(--hf-muted); font-size: 11.5px; line-height: 1.65; }
.hf-disclosure-mark { flex: none; width: 5px; height: 5px; background: var(--hf-accent); border-radius: 1px; transform: rotate(45deg); }
.hf-switch-box { display: flex; flex: none; flex-direction: column; align-items: flex-end; gap: 3px; padding-top: 1px; }
.hf-cost {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 2px;
  color: var(--hf-muted);
  background: transparent;
  border: 0;
  font-size: 10.5px;
  line-height: 1.45;
  white-space: nowrap;
}
.hf-cost-value { color: var(--hf-accent); font-weight: 650; font-variant-numeric: tabular-nums; }
.hf-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 5px 5px 12px;
  color: var(--hf-muted);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
  user-select: none;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}
.hf-switch:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2); }
.hf-switch:focus-visible { outline: 2px solid var(--hf-accent); outline-offset: 2px; }
.hf-switch[aria-checked='true'] {
  color: var(--hf-accent);
  background: color-mix(in srgb, var(--hf-accent) 7%, var(--dsw-alias-bg-layer-1));
  border-color: var(--hf-accent-line);
}
.hf-switch-label { font-weight: 550; white-space: nowrap; }
.hf-switch-track {
  position: relative;
  flex: none;
  width: 34px;
  height: 20px;
  overflow: hidden;
  background: var(--dsw-alias-border-l2);
  border-radius: 999px;
  transition: background-color 160ms ease;
}
.hf-switch[aria-checked='true'] .hf-switch-track { background: var(--hf-accent); }
.hf-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  background: var(--dsw-alias-bg-base);
  border-radius: 50%;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 24%, transparent);
  transition: transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.hf-switch[aria-checked='true'] .hf-switch-thumb { transform: translateX(14px); }
.hf-content { flex: 1 1 auto; min-height: 0; padding: 18px 22px 28px; overflow: auto; overscroll-behavior: contain; }
.hf-status-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; margin-bottom: 13px; }
.hf-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0;
  color: var(--hf-muted);
  background: transparent;
  border: 0;
  border-radius: 0;
  font-size: 11.5px;
  line-height: 18px;
}
.hf-status-chip[data-live='true'] {
  color: var(--dsw-alias-label-primary);
  background: transparent;
  border-color: transparent;
}
.hf-status-dot { flex: none; width: 7px; height: 7px; background: var(--dsw-alias-state-idle-primary); border-radius: 50%; }
.hf-status-chip[data-live='true'] .hf-status-dot { background: var(--dsw-alias-state-success-primary); animation: hf-breathe 1.8s ease-in-out infinite; }
.hf-status-meta { padding-right: 3px; color: var(--hf-muted); font-size: 11.5px; line-height: 1.5; }
.hf-thoughts { display: flex; flex-direction: column; min-width: 0; }
.hf-card { position: relative; min-width: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; }
.hf-latest {
  overflow: hidden;
  padding: 17px 18px 18px 20px;
  background: linear-gradient(145deg, color-mix(in srgb, var(--hf-accent) 13%, var(--dsw-alias-bg-layer-1)), var(--dsw-alias-bg-layer-1));
  border-color: var(--hf-accent-line);
  box-shadow: 0 16px 34px -25px color-mix(in srgb, var(--hf-accent) 64%, transparent);
  animation: hf-rise 240ms ease-out both;
}
.hf-latest[data-live='true']::before {
  position: absolute;
  top: 15px;
  bottom: 15px;
  left: 0;
  width: 3px;
  content: '';
  background: linear-gradient(180deg, var(--hf-accent), var(--dsw-alias-state-success-primary));
  border-radius: 0 999px 999px 0;
}
.hf-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 9px; }
.hf-card-kicker { display: inline-flex; align-items: center; gap: 7px; color: var(--hf-accent); font-size: 11.5px; font-weight: 600; line-height: 18px; letter-spacing: 0.06em; }
.hf-kicker-dot { flex: none; width: 5px; height: 5px; background: currentColor; border-radius: 50%; opacity: 0.8; }
.hf-card-meta { flex: none; color: var(--hf-muted); font-size: 11px; line-height: 18px; white-space: nowrap; }
.hf-quote { margin: 0; color: var(--dsw-alias-label-primary); font-size: 15px; font-weight: 450; line-height: 1.82; letter-spacing: 0.01em; overflow-wrap: anywhere; word-break: break-word; }
.hf-thinking-dots { display: inline-flex; align-items: center; gap: 3px; margin-left: 6px; vertical-align: middle; }
.hf-thinking-dots > span { display: block; width: 3px; height: 3px; background: currentColor; border-radius: 50%; opacity: 0.3; animation: hf-ellipsis 1.3s ease-in-out infinite; }
.hf-thinking-dots > span:nth-child(2) { animation-delay: 160ms; }
.hf-thinking-dots > span:nth-child(3) { animation-delay: 320ms; }
.hf-history { margin-top: 22px; min-width: 0; }
.hf-history-head { display: flex; align-items: center; gap: 10px; margin: 0 2px 10px; }
.hf-history-title { flex: none; margin: 0; color: var(--hf-muted); font-size: 12px; font-weight: 600; line-height: 1.5; letter-spacing: 0.04em; }
.hf-history-line { flex: 1 1 auto; height: 1px; background: var(--dsw-alias-border-l1); }
.hf-history-list { display: flex; flex-direction: column; gap: 9px; margin: 0; padding: 0; list-style: none; }
.hf-history-item { min-width: 0; }
.hf-old {
  padding: 12px 14px 13px;
  background: var(--dsw-alias-bg-layer-1);
  border-color: var(--dsw-alias-border-l1);
  border-radius: 14px;
}
.hf-old .hf-card-head { justify-content: flex-start; margin-bottom: 6px; }
.hf-old .hf-quote { color: var(--hf-text-soft); font-size: 13.5px; font-weight: 400; line-height: 1.76; }
.hf-quote .hf-placeholder { color: var(--hf-muted); }
.hf-retry {
  display: inline-flex;
  align-items: center;
  margin-left: 8px;
  padding: 1px 9px;
  color: var(--hf-accent);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--hf-accent-line);
  border-radius: 999px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 22px;
  vertical-align: baseline;
  cursor: pointer;
}
.hf-retry:hover { border-color: var(--hf-accent); }
.hf-retry:focus-visible { outline: 2px solid var(--hf-accent); outline-offset: 2px; }
.hf-translated { color: inherit; }
.hf-typing { position: relative; display: inline-block; width: 100%; }
.hf-typing-ghost { display: block; visibility: hidden; white-space: pre-wrap; }
.hf-typing-live { position: absolute; inset: 0; display: block; white-space: pre-wrap; }
.hf-caret {
  display: inline-block;
  width: 2px;
  height: 1.05em;
  margin-left: 2px;
  vertical-align: -0.14em;
  background: var(--hf-accent);
  border-radius: 1px;
  animation: hf-caret-blink 0.7s steps(1, end) infinite;
}
.hf-sr-only {
  position: absolute !important;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
@keyframes hf-caret-blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
.hf-more-note { margin: 10px 2px 0; color: var(--hf-muted); font-size: 11.5px; line-height: 1.6; }
.hf-empty { display: flex; flex-direction: column; align-items: center; padding: 42px 22px 24px; text-align: center; animation: hf-rise 220ms ease-out both; }
.hf-empty-art {
  display: grid;
  width: 76px;
  height: 76px;
  place-items: center;
  color: var(--hf-accent);
  background: radial-gradient(circle at 32% 22%, color-mix(in srgb, var(--hf-accent) 22%, var(--dsw-alias-bg-layer-1)), var(--dsw-alias-bg-layer-1));
  border: 1px solid var(--hf-accent-line);
  border-radius: 26px;
  box-shadow: 0 22px 46px -34px color-mix(in srgb, var(--hf-accent) 80%, transparent);
}
.hf-empty[data-kind='off'] .hf-empty-art {
  color: var(--hf-eye);
  background: var(--dsw-alias-bg-layer-1);
  border-color: var(--dsw-alias-border-l1);
  box-shadow: none;
  opacity: 0.78;
}
.hf-empty-title { margin: 19px 0 0; color: var(--dsw-alias-label-primary); font-size: 16px; font-weight: 600; line-height: 1.45; }
.hf-empty-title .hf-thinking-dots { margin-left: 2px; color: var(--hf-accent); vertical-align: baseline; }
.hf-empty-title .hf-thinking-dots > span { width: 4px; height: 4px; }
.hf-empty-body { max-width: 350px; margin: 8px 0 0; color: var(--hf-text-soft); font-size: 13px; line-height: 1.8; }
.hf-empty-hint { display: inline-flex; align-items: center; gap: 6px; margin-top: 15px; padding: 5px 10px; color: var(--hf-muted); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; font-size: 11.5px; line-height: 18px; }
.hf-hint-dot { flex: none; width: 5px; height: 5px; background: var(--dsw-alias-state-success-primary); border-radius: 50%; }
.hf-consent {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 430px;
  margin: 0 auto;
  padding: 28px 4px 20px;
  animation: hf-rise 220ms ease-out both;
}
.hf-consent-art {
  display: grid;
  width: 58px;
  height: 58px;
  place-items: center;
  color: var(--hf-accent);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--hf-accent-line);
  border-radius: 20px;
}
.hf-consent-title { margin: 16px 0 0; color: var(--dsw-alias-label-primary); font-size: 18px; font-weight: 650; line-height: 1.4; }
.hf-consent-lead { margin: 7px 0 0; color: var(--hf-text-soft); font-size: 13.5px; line-height: 1.7; }
.hf-consent-points { display: flex; flex-direction: column; gap: 8px; margin: 15px 0 0; padding-left: 20px; color: var(--hf-text-soft); font-size: 12.5px; line-height: 1.75; }
.hf-consent-points li::marker { color: var(--hf-accent); }
.hf-consent-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.hf-consent-primary, .hf-consent-secondary {
  min-height: 34px;
  padding: 7px 15px;
  border-radius: 999px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.5;
  cursor: pointer;
}
.hf-consent-primary { color: var(--dsw-alias-bg-base); background: var(--hf-accent); border: 1px solid var(--hf-accent); }
.hf-consent-secondary { color: var(--hf-text-soft); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); }
.hf-consent-secondary:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2); }
.hf-consent-primary:focus-visible, .hf-consent-secondary:focus-visible { outline: 2px solid var(--hf-accent); outline-offset: 2px; }
.hf-details { width: 100%; }
.hf-details-summary { width: fit-content; color: var(--hf-muted); font-size: 11px; line-height: 1.8; cursor: pointer; user-select: none; }
.hf-details-summary::marker { color: var(--hf-accent); }
.hf-details-summary:hover { color: var(--hf-accent); }
.hf-details-summary:focus-visible { outline: 2px solid var(--hf-accent); outline-offset: 2px; border-radius: 3px; }
.hf-details-body { display: flex; flex-direction: column; gap: 9px; padding-top: 7px; }
.hf-details[data-dev='false'] .hf-budget-row { justify-content: flex-end; }
.hf-tools { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.hf-budget-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 5px 10px; }
.hf-budget-text { color: var(--hf-muted); font-size: 11px; line-height: 1.5; }
.hf-limit-label { display: inline-flex; align-items: center; gap: 5px; color: var(--hf-muted); font-size: 11px; line-height: 1.5; }
.hf-limit-select {
  padding: 1px 5px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  font: inherit;
  font-size: 11px;
  line-height: 1.5;
  cursor: pointer;
}
.hf-limit-select:focus-visible, .hf-text-button:focus-visible { outline: 2px solid var(--hf-accent); outline-offset: 2px; }
.hf-tool-actions { display: flex; flex-wrap: wrap; gap: 3px 13px; }
.hf-text-button {
  padding: 0;
  color: var(--hf-muted);
  background: transparent;
  border: 0;
  font: inherit;
  font-size: 11px;
  line-height: 1.6;
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--hf-accent) 55%, transparent);
  text-underline-offset: 2px;
  cursor: pointer;
}
.hf-text-button:hover { color: var(--hf-accent); }
.hf-footer { flex: none; padding: 5px 22px 7px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 92%, transparent); border-top: 1px solid var(--dsw-alias-border-l1); }
.hf-footer-inner { display: flex; align-items: flex-start; gap: 7px; color: var(--hf-muted); font-size: 11px; line-height: 1.55; }
.hf-footer-mark { flex: none; width: 5px; height: 5px; margin-top: 5px; background: var(--hf-accent); border-radius: 50%; opacity: 0.84; }
.hf-chip { display: inline-flex; align-items: center; gap: 6px; min-width: 0; color: inherit; }
.hf-chip svg { flex: none; }
.hf-chip-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@keyframes hf-breathe { 0%, 100% { opacity: 0.55; transform: scale(0.84); } 50% { opacity: 1; transform: scale(1.08); } }
@keyframes hf-ellipsis { 0%, 80%, 100% { opacity: 0.24; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-2px); } }
@keyframes hf-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
@media (max-width: 480px) {
  .hf-hero { padding: 18px 16px 14px; }
  .hf-content { padding: 16px 16px 24px; }
  .hf-footer { padding: 5px 16px 7px; }
  .hf-title { font-size: 19px; }
  .hf-latest { padding: 15px 15px 16px 18px; }
  .hf-quote { font-size: 14.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .hf-latest, .hf-empty, .hf-status-chip[data-live='true'] .hf-status-dot, .hf-thinking-dots > span { animation: none; }
  .hf-switch, .hf-switch-track, .hf-switch-thumb { transition: none; }
  .hf-thinking-dots > span { opacity: 0.65; }
}
`

    // ───────────────────────────── plugin ────────────────────────────
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, dicts), 'dsh-heartfelt: dictionaries')
      const t = ctx.locale.bind(NS)

      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.pluginCss = 'dsh-heartfelt/panel.css'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => { style.remove() }
      }, 'dsh-heartfelt: styles')

      // Host hot-reload resets its fail-closed pause flag. Re-announce the real
      // switch/consent state periodically (local HTTP only; no model call).
      // Owned by ctx so HMR disposes the interval instead of leaking old modules.
      ctx.effect(() => {
        const timer = window.setInterval(() => {
          syncHostPause(!(preferences.getSnapshot() && consent.getSnapshot() === 'accepted'))
        }, 3000)
        return () => { window.clearInterval(timer) }
      }, 'dsh-heartfelt: host pause heartbeat')

      ctx.effect(() => {
        const onStorage = (event) => {
          if (event.key === null || event.key === STORAGE_KEY) preferences.refresh()
          if (event.key === null || event.key === CONSENT_KEY) consent.refresh()
        }
        window.addEventListener('storage', onStorage)
        return () => { window.removeEventListener('storage', onStorage) }
      }, 'dsh-heartfelt: preference sync')

      // Stage one: a page tab type and its guide doorway in the right sidebar.
      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        priority: 'extension',
        title: () => t('title'),
        guide: [{
          id: TAB_KIND,
          order: 35,
          title: () => t('title'),
          description: () => t('guideDescription'),
          icon: GuideIcon,
        }],
      }), 'dsh-heartfelt: sidebar tab type')

      // Stage two: the tab body and its live chip both dispatch under TAB_ID.
      ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: TAB_ID,
        order: 100,
        locale: NS,
      }, HeartfeltPanel))

      ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab.title',
        key: TAB_ID,
        order: 100,
        locale: NS,
      }, HeartfeltTitle))
    }

    return {
      name: 'heartfelt',
      inject: ['slots', 'locale', 'sidebarRightTabs'],
      apply,
      __test: {
        withoutSignature,
        normalizeThought,
        redactSensitive,
        estimateCostCny,
        formatCostCny,
        clipAtSentence,
        summarizeThought,
        collectThoughts,
        statusFor,
        formatTime,
        normalizedSummaryText,
        summarySimilarity,
        preferences,
        STORAGE_KEY,
        summaryStates,
        summaryKey,
        cacheDigest,
        SUMMARY_CACHE_KEY,
        AUTO_RECENT_LIMIT,
        MAX_SUMMARY_WORKERS,
        SOFT_RETRY_DELAYS,
        SOFT_RETRY_CODES,
        consent,
        budget,
        clearSummaryCache,
        CONSENT_KEY,
        BUDGET_KEY,
        DEFAULT_DAILY_LIMIT,
        ALLOWED_DAILY_LIMITS,
        DEV_BUILD,
      },
    }
  },
})

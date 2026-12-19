package expo.modules.taskalarm

import android.content.Context
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

data class WidgetParsedVoiceTask(
    val title: String,
    val dateKey: String,
    val time24: String,
    val timeLabel: String,
    val priority: String,
    val boardId: String,
    val boardName: String,
    val boardType: String
)

data class WidgetVoiceParseResult(
    val tasks: List<WidgetParsedVoiceTask>,
    val targetBoardId: String,
    val targetBoardName: String,
    val targetBoardType: String,
    val usedAi: Boolean
)

/**
 * On-device voice parser for Android Home Screen Widgets.
 * 1) Tries On-Device Gemini Nano (Android AICore) first when AVAILABLE for messy multi-intent speech across all 10 languages.
 * 2) Falls back instantaneously (<1ms) to rich multilingual natural-language patterns
 *    (e.g. "at the noon", "at 3:45 pm", "15:45", "запись к доктору на 12:30 на завтра", "grocery list: milk 15, water 2 packs by 4 dollars").
 */
object WidgetVoiceCommandParser {

    fun formatTime12h(hour24: Int, minute: Int): String {
        val period = if (hour24 >= 12) "PM" else "AM"
        val h12 = if (hour24 % 12 == 0) 12 else hour24 % 12
        return String.format(Locale.US, "%d:%02d %s", h12, minute, period)
    }

    fun parse(
        context: Context,
        rawText: String,
        snapshot: WidgetSnapshot,
        defaultBoardId: String,
        defaultBoardName: String,
        defaultBoardType: String,
        defaultDateKey: String
    ): WidgetVoiceParseResult {
        val trimmed = rawText.trim()
        if (trimmed.isEmpty()) {
            return WidgetVoiceParseResult(
                tasks = emptyList(),
                targetBoardId = defaultBoardId,
                targetBoardName = defaultBoardName,
                targetBoardType = defaultBoardType,
                usedAi = false
            )
        }

        // 1. Try On-Device Gemini Nano when AICore reports AVAILABLE
        tryAiParse(trimmed, snapshot, defaultBoardId, defaultBoardName, defaultBoardType, defaultDateKey)?.let {
            return it
        }

        // 2. Instant multilingual rule-based fallback
        return parseWithRules(trimmed, snapshot, defaultBoardId, defaultBoardName, defaultBoardType, defaultDateKey)
    }

    private fun tryAiParse(
        transcript: String,
        snapshot: WidgetSnapshot,
        defaultBoardId: String,
        defaultBoardName: String,
        defaultBoardType: String,
        defaultDateKey: String
    ): WidgetVoiceParseResult? {
        return try {
            val todayKey = TaskWidgetDataStore.getTodayDateKey()
            val boardsDesc = snapshot.boards.take(10).joinToString(", ") { "${it.id}(${it.name},${it.type})" }
            val cal = Calendar.getInstance()
            val weekday = SimpleDateFormat("EEEE", Locale.US).format(cal.time)
            val prompt = buildString {
                appendLine("Extract tasks from this voice command in ANY language. Reply ONLY with valid JSON, no markdown.")
                appendLine("Today: $todayKey ($weekday). Active board: $defaultBoardId.")
                appendLine("Boards: ${boardsDesc.ifBlank { "main(Main,standard)" }}.")
                appendLine("""Schema: {"targetBoardId":"id","tasks":[{"title":"string","boardId":"id","dateKey":"YYYY-MM-DD"|null,"time":"HH:mm"|null,"priority":"none"|"low"|"medium"|"high"}]}""")
                appendLine("Keep original spoken language in title, stripped of date/time/priority words and leading verbs (add/buy/get). Split grocery/list items into separate tasks, attaching any following price/quantity to its preceding item (never emit price-only titles like \"$7\", approximate words like \"Round\"/\"Around\", or fillers like \"what else?\"; collapse self-corrections like \"Add milk, organic milk $15\" into \"Organic milk $15\").")
                append("Command: ${JSONObject.quote(transcript)}")
            }

            val res = OnDeviceAiParser.generateText(prompt, 3500L)
            if (res["ok"] != true) return null
            val rawOut = (res["text"] as? String)?.trim() ?: return null
            val cleanJson = rawOut
                .replace(Regex("""^```(?:json)?\s*""", RegexOption.IGNORE_CASE), "")
                .replace(Regex("""\s*```$"""), "")
            val first = cleanJson.indexOf('{')
            val last = cleanJson.lastIndexOf('}')
            if (first < 0 || last <= first) return null

            val obj = JSONObject(cleanJson.substring(first, last + 1))
            val arr = obj.optJSONArray("tasks") ?: return null
            if (arr.length() == 0) return null

            val rootBoardId = obj.optString("targetBoardId", defaultBoardId).ifBlank { defaultBoardId }
            val parsedList = ArrayList<WidgetParsedVoiceTask>(arr.length())
            val validPrios = setOf("none", "low", "medium", "high")
            val fillerPrefixRe = Regex("""^(?:(?:what\s+else|anything\s+else|let(?:'s|\s+me)\s+see|oh\s+and|um+|uh+|add(?:\s+to\s+(?:the\s+|this\s+|my\s+)?(?:list|cart))?|buy|get|grab|sorry|actually|i\s+mean|make\s+that|добавь(?:те)?|добавить|купи(?:ть)?|что\s+ещ[её]|точнее)(?:[\s,.:;!?-]+|$))+""", RegexOption.IGNORE_CASE)
            val fillerSuffixRe = Regex("""(?:[\s,.:;!?-]+(?:separately|separate|each|отдельно))+$""", RegexOption.IGNORE_CASE)
            val noiseOnlyRe = Regex("""^(?:(?:add\s+to|at|to|in|create|make|new)\s+)?(?:(?:this|the|my)\s+)?(?:grocery|shopping|quick)\s*(?:list)?$|^(?:what\s+else|separately|add|buy|get|что\s+ещ[её]|отдельно)$""", RegexOption.IGNORE_CASE)
            val priceOnlyRe = Regex("""^(?:(?:around|round|about|approx(?:imately)?|roughly|by|for|at|costs?|около|примерно|по|за)\s*)?(?:[$€£¥₽₹₩]\s*\d+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?\s*(?:[$€£¥₽₹₩]|dollars?|bucks?|euros?|rubles?|доллар(?:а|ов)?|рубл(?:ей|я|ь)?|руб\.?))$""", RegexOption.IGNORE_CASE)

            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val title = item.optString("title", "")
                    .replace(fillerPrefixRe, "")
                    .replace(fillerSuffixRe, "")
                    .trim()
                if (title.isEmpty() || noiseOnlyRe.matches(title)) continue
                if (priceOnlyRe.matches(title)) {
                    if (parsedList.isNotEmpty()) {
                        val lastIdx = parsedList.lastIndex
                        val prev = parsedList[lastIdx]
                        val cleanPrice = title.replace(Regex("""^(?:around|round|about|approx(?:imately)?|roughly|by|for|at|costs?|около|примерно|по|за)\s*""", RegexOption.IGNORE_CASE), "").trim()
                        parsedList[lastIdx] = prev.copy(title = "${prev.title} $cleanPrice")
                    }
                    continue
                }
                val bId = item.optString("boardId", rootBoardId).ifBlank { rootBoardId }
                val bInfo = snapshot.boards.firstOrNull { it.id == bId }
                val bName = bInfo?.name ?: if (bId == defaultBoardId) defaultBoardName else "Main"
                val bType = bInfo?.type ?: if (bId == defaultBoardId) defaultBoardType else "standard"
                val isQl = TaskWidgetDataStore.isQuickListType(bType)

                val rawDate = item.optString("dateKey", "").trim()
                val dateKey = when {
                    isQl -> ""
                    rawDate.matches(Regex("""^\d{4}-\d{2}-\d{2}$""")) -> rawDate
                    else -> defaultDateKey
                }
                val rawTime = item.optString("time", "").trim()
                var time24 = ""
                var timeLabel = ""
                if (!isQl && rawTime.matches(Regex("""^\d{2}:\d{2}$"""))) {
                    val parts = rawTime.split(":")
                    val h = parts[0].toIntOrNull() ?: -1
                    val m = parts[1].toIntOrNull() ?: -1
                    if (h in 0..23 && m in 0..59) {
                        time24 = rawTime
                        timeLabel = formatTime12h(h, m)
                    }
                }
                val rawPrio = item.optString("priority", "none").lowercase(Locale.US)
                val prio = if (!isQl && validPrios.contains(rawPrio)) rawPrio else "none"

                parsedList.add(
                    WidgetParsedVoiceTask(
                        title = title,
                        dateKey = dateKey,
                        time24 = time24,
                        timeLabel = timeLabel,
                        priority = prio,
                        boardId = bId,
                        boardName = bName,
                        boardType = bType
                    )
                )
            }
            if (parsedList.isEmpty()) return null
            val firstTask = parsedList[0]
            WidgetVoiceParseResult(
                tasks = parsedList,
                targetBoardId = firstTask.boardId,
                targetBoardName = firstTask.boardName,
                targetBoardType = firstTask.boardType,
                usedAi = true
            )
        } catch (_: Throwable) {
            null
        }
    }

    fun parseWithRules(
        rawText: String,
        snapshot: WidgetSnapshot,
        defaultBoardId: String,
        defaultBoardName: String,
        defaultBoardType: String,
        defaultDateKey: String
    ): WidgetVoiceParseResult {
        val dateFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val todayCal = Calendar.getInstance()
        val trimmed = rawText.trim()

        var targetBoardId = defaultBoardId
        var targetBoardName = defaultBoardName
        var targetBoardType = defaultBoardType
        var isBatchList = false
        var working = trimmed

        // 1. Detect explicit batch list trigger across all 10 languages (including Whisper phonetic variants like "at this grocery list")
        val listTriggers = listOf(
            Regex("""^(?:(?:create|make|add(?:\s+to)?|at|to|in|put\s+in|open|new)\s+)?(?:(?:this|the|my|our)\s+)?(?:grocery|shopping)\s*(?:list)?\s*[:.,;!?-]?\s*(.+)$""", RegexOption.IGNORE_CASE) to listOf("grocery", "shopping"),
            Regex("""^(?:(?:создать|сделать|добавить|добавь|в|на|открыть|новый)\s+)?(?:(?:в|на)\s+)?(?:(?:этот|мой|наш)\s+)?(?:список\s+покупок|покупки|продукты)\s*[:.,;!?-]?\s*(.+)$""", RegexOption.IGNORE_CASE) to listOf("grocery", "shopping"),
            Regex("""^(?:(?:crear\s+)?lista\s+de\s+compras|einkaufsliste|liste\s+de\s+courses|lista\s+della\s+spesa|购物清单|買い物リスト|장보기\s*목록|किराना\s*सूची)\s*[:：.,;!?-]?\s*(.+)$""", RegexOption.IGNORE_CASE) to listOf("grocery", "shopping"),
            Regex("""^(?:create\s+|make\s+|add\s+to\s+)?(?:quick\s*list|notes?\s*list)\s*[:.,;!?-]?\s*(.+)$""", RegexOption.IGNORE_CASE) to listOf("simple_list", "quick_list"),
            Regex("""^(?:создать\s+|добавить\s+в\s+)?(?:быстрый\s+список|заметки)\s*[:.,;!?-]?\s*(.+)$""", RegexOption.IGNORE_CASE) to listOf("simple_list", "quick_list")
        )
        for ((re, types) in listTriggers) {
            val m = re.find(working)
            if (m != null && m.groupValues[1].isNotBlank()) {
                isBatchList = true
                working = m.groupValues[1].trim()
                val matched = snapshot.boards.firstOrNull { types.contains(it.type.lowercase(Locale.US)) }
                if (matched != null) {
                    targetBoardId = matched.id
                    targetBoardName = matched.name
                    targetBoardType = matched.type
                }
                break
            }
        }

        // 1b. Detect natural shopping-verb intent across languages ("Buy milk, bread, eggs, two packs of coffee, and soap...")
        val hasSingleTaskPrefix = Regex("""^(?:(?:create|add|new|make)\s+(?:a\s+|an\s+|the\s+)?task|remind\s+me|(?:создать|добавить|новая)\s+задач[ау]|напомни(?:ть)?)""", RegexOption.IGNORE_CASE).containsMatchIn(working)
        if (!isBatchList && !hasSingleTaskPrefix) {
            val shopRe = Regex("""^(?:(?:(?:i|we)\s+need\s+to|need\s+to|please|go|let's|надо|нужно|пожалуйста)\s+)?(?:buy|shop\s+for|grab|pick\s+up|purchase|купи(?:ть)?|взять|возьми(?:те)?|comprar|kaufen|einkaufen|acheter|comprare|买|购买|買う|사기|खरीदना)\s+(.+)$""", RegexOption.IGNORE_CASE)
            val shopM = shopRe.find(working)
            if (shopM != null && shopM.groupValues[1].isNotBlank()) {
                val shopBody = shopM.groupValues[1].trim()
                val looksMulti = Regex("""[,;、，?!]|\b(?:and|next|also)\b|(?<![А-Яа-яЁё])(?:и|далее|ещ[её])(?![А-Яа-яЁё])""", RegexOption.IGNORE_CASE).containsMatchIn(shopBody)
                if (looksMulti) {
                    isBatchList = true
                    working = shopBody
                    val grocBoard = snapshot.boards.firstOrNull { it.type.equals("grocery", true) || it.type.equals("shopping", true) }
                    if (grocBoard != null) {
                        targetBoardId = grocBoard.id
                        targetBoardName = grocBoard.name
                        targetBoardType = grocBoard.type
                    }
                }
            }
        }

        // Also treat comma/"and"/"и"-separated phrases on an active Grocery or Quick List board as batch items
        if (!isBatchList && !hasSingleTaskPrefix && TaskWidgetDataStore.isInteractiveListType(targetBoardType)) {
            if (Regex("""[,;、，?!]|\b(?:and|next)\b|(?<![А-Яа-яЁё])(?:и|далее)(?![А-Яа-яЁё])""", RegexOption.IGNORE_CASE).containsMatchIn(working)) {
                isBatchList = true
            }
        }

        if (isBatchList) {
            val isQl = TaskWidgetDataStore.isQuickListType(targetBoardType)
            val fillerPrefixRe = Regex("""^(?:(?:what\s+else|anything\s+else|let(?:'s|\s+me)\s+see|oh\s+and|oh|um+|uh+|hmm+|well|okay|ok|so|maybe|also\s+need|we\s+need|i\s+need|need\s+to\s+buy|don't\s+forget(?:\s+to\s+(?:buy|get|add))?|add(?:\s+to\s+(?:the\s+|this\s+|my\s+)?(?:list|cart))?|put|buy|get|grab|pick\s+up|sorry|actually|i\s+mean|make\s+that|wait|no(?=\s*[,.:;!?-])|что\s+ещ[её]|дай\s+подумать|ещ[её]\s+нужно|надо\s+купить|добавь(?:те)?|добавить|купи(?:ть)?|возьми(?:те)?|точнее|вернее|ну|так|эм+)(?:[\s,.:;!?-]+|$))+""", RegexOption.IGNORE_CASE)
            val fillerSuffixRe = Regex("""(?:[\s,.:;!?-]+(?:separately|separate|in\s+total|total|each|please|thanks|that's\s+all|отдельно|всего|итого|пожалуйста|вс[её]))+$""", RegexOption.IGNORE_CASE)
            val noiseOnlyRe = Regex("""^(?:(?:add\s+to|at|to|in|create|make|new)\s+)?(?:(?:this|the|my)\s+)?(?:grocery|shopping|quick)\s*(?:list)?$|^(?:what\s+else|anything\s+else|separately|add|buy|get|что\s+ещ[её]|отдельно|список\s+покупок)$""", RegexOption.IGNORE_CASE)
            val priceOnlyRe = Regex("""^(?:(?:by|for|at|each|price:?|costs?|around|round|about|approx(?:imately)?|roughly|nearly|almost|like|maybe|по|за|цена:?|стоит|около|примерно|приблизительно|где-то)\s*)?(?:[$€£¥₽₹₩]\s*\d+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?\s*(?:[$€£¥₽₹₩]|dollars?|dollards?|bucks?|usd|euros?|eur|rubles?|rub|pounds?|gbp|доллар(?:а|ов)?|бакс(?:а|ов)?|рубл(?:ей|я|ь)?|руб\.?|евро))$""", RegexOption.IGNORE_CASE)
            val approxBarePriceOnlyRe = Regex("""^(?:around|round|about|approx(?:imately)?|roughly|около|примерно|приблизительно|где-то)\s+(\d+(?:[.,]\d{1,2})?)$""", RegexOption.IGNORE_CASE)

            val chunks = working
                .split(Regex("""\s*(?:[,;、，；\n?!]+|\.(?!\d)|\b(?:and|next|also|plus|y|und|et)\b|(?<![А-Яа-яЁё])(?:и|далее|ещ[её]|плюс)(?![А-Яа-яЁё])|(?:和|そして|그리고|और))\s*""", RegexOption.IGNORE_CASE))
                .map { it.replace(fillerPrefixRe, "").replace(fillerSuffixRe, "").trim().trim(',', '.', ';', ':', '-', '?', '!') }
                .filter { it.isNotEmpty() && !noiseOnlyRe.matches(it) }

            val mergedItems = ArrayList<WidgetParsedVoiceTask>()
            for (chunk in chunks) {
                val numNormChunk = chunk
                    .replace(Regex("""\b(?:two|couple)\b""", RegexOption.IGNORE_CASE), "2")
                    .replace(Regex("""\bthree\b""", RegexOption.IGNORE_CASE), "3")
                    .replace(Regex("""\bfour\b""", RegexOption.IGNORE_CASE), "4")
                    .replace(Regex("""\bfive\b""", RegexOption.IGNORE_CASE), "5")
                    .replace(Regex("""\bsix\b""", RegexOption.IGNORE_CASE), "6")
                    .replace(Regex("""\bseven\b""", RegexOption.IGNORE_CASE), "7")
                    .replace(Regex("""\beight\b""", RegexOption.IGNORE_CASE), "8")
                    .replace(Regex("""\bnine\b""", RegexOption.IGNORE_CASE), "9")
                    .replace(Regex("""\bten\b""", RegexOption.IGNORE_CASE), "10")
                    .replace(Regex("""\btwelve\b""", RegexOption.IGNORE_CASE), "12")
                    .replace(Regex("""\bfifteen\b""", RegexOption.IGNORE_CASE), "15")
                    .replace(Regex("""\btwenty\b""", RegexOption.IGNORE_CASE), "20")
                    .replace(Regex("""\bthirty\b""", RegexOption.IGNORE_CASE), "30")
                val normalizedPrice = numNormChunk
                    .replace(Regex("""(?:(?:should|will|would|might|could)\s+be\s+|is\s+|are\s+)?(?:by|for|at|around|round|about|approx(?:imately)?|roughly|costs?)\s*([$€£¥₽₹₩])\s*(\d+(?:[.,]\d{1,2})?)""", RegexOption.IGNORE_CASE), "$1$2")
                    .replace(Regex("""(?:(?:should|will|would|might|could)\s+be\s+|is\s+|are\s+)?(?:by|for|at|around|round|about|approx(?:imately)?|roughly|costs?)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:dollars?|dollards?|bucks?|usd)""", RegexOption.IGNORE_CASE), "$$1")
                    .replace(Regex("""(?:будет\s+)?(?:по|за|около|примерно|стоит)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:доллар(?:а|ов)?|бакс(?:а|ов)?)""", RegexOption.IGNORE_CASE), "$$1")
                    .replace(Regex("""(?:будет\s+)?(?:по|за|около|примерно|стоит)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:рубл(?:ей|я|ь)?|руб\.?)""", RegexOption.IGNORE_CASE), "$1₽")
                    .replace(approxBarePriceOnlyRe, "$$1")
                    .replace(Regex("""\b(\d+)\s+(?:packs?|bottles?|cans?|boxes?|bags?)\s+of\s+""", RegexOption.IGNORE_CASE), "$1x ")
                    .replace(Regex("""\s{2,}"""), " ")
                    .trim()

                // Merge standalone price chunks ("$7", "$15", "Round $30", "Around 30", "$100") onto the previous item!
                if (priceOnlyRe.matches(numNormChunk) || priceOnlyRe.matches(normalizedPrice) || approxBarePriceOnlyRe.matches(numNormChunk)) {
                    if (mergedItems.isNotEmpty()) {
                        val lastIdx = mergedItems.lastIndex
                        val prev = mergedItems[lastIdx]
                        val cleanPrice = normalizedPrice.replace(Regex("""^(?:by|for|at|each|price:?|costs?|around|round|about|approx(?:imately)?|roughly|nearly|almost|like|maybe|по|за|цена:?|стоит|около|примерно|приблизительно|где-то)\s*""", RegexOption.IGNORE_CASE), "").trim()
                        mergedItems[lastIdx] = prev.copy(title = "${prev.title} $cleanPrice")
                    }
                    continue
                }

                val titled = normalizedPrice.replaceFirstChar { ch ->
                    if (ch.isLowerCase()) ch.titlecase(Locale.getDefault()) else ch.toString()
                }
                val newItem = WidgetParsedVoiceTask(
                    title = titled,
                    dateKey = if (isQl) "" else defaultDateKey,
                    time24 = "",
                    timeLabel = "",
                    priority = "none",
                    boardId = targetBoardId,
                    boardName = targetBoardName,
                    boardType = targetBoardType
                )

                // Back-patch same item price mentioned in follow-up sentence ("...and soap. Soap should be around twelve dollars.")
                val currBaseName = titled.lowercase(Locale.US).replace(Regex("""[$€£¥₽]\s*\d+(?:[.,]\d{1,2})?"""), "").trim()
                val nextPriceVal = TaskWidgetDataStore.extractWidgetTaskPrice(titled, targetBoardType)
                val sameIdx = if (currBaseName.isNotEmpty() && nextPriceVal > 0.0) {
                    mergedItems.indexOfFirst { it.title.lowercase(Locale.US).trim() == currBaseName && TaskWidgetDataStore.extractWidgetTaskPrice(it.title, targetBoardType) <= 0.0 }
                } else -1
                if (sameIdx >= 0) {
                    mergedItems[sameIdx] = newItem
                    continue
                }

                // Collapse verbal self-corrections: e.g. "Add milk, organic milk $15" -> "Organic milk $15"
                if (mergedItems.isNotEmpty()) {
                    val lastIdx = mergedItems.lastIndex
                    val prev = mergedItems[lastIdx]
                    val prevPrice = TaskWidgetDataStore.extractWidgetTaskPrice(prev.title, targetBoardType)
                    val prevWords = prev.title.lowercase(Locale.US).split(Regex("""\s+""")).filter { it.isNotBlank() }
                    val nextWords = currBaseName.split(Regex("""\s+""")).filter { it.isNotBlank() }
                    if (prevPrice <= 0.0 && nextPriceVal > 0.0 && prevWords.isNotEmpty() && nextWords.size > prevWords.size && prevWords.all { nextWords.contains(it) }) {
                        mergedItems[lastIdx] = newItem
                        continue
                    }
                }
                mergedItems.add(newItem)
            }
            return WidgetVoiceParseResult(mergedItems, targetBoardId, targetBoardName, targetBoardType, usedAi = false)
        }

        // 2. Single Task Mode — strip leading "Add a task", "task:", "задача:", etc.
        working = working
            .replace(Regex("""^(?:(?:create|add|new|make)\s+(?:a\s+|an\s+|the\s+)?)?task\s*[:,-]?\s*""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""^remind\s+me\s+(?:to\s+)?""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""^(?:(?:создать|добавить|добавь|новая)\s+)?задач[ау]\s*[:,-]?\s*""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""^напомни(?:ть)?\s*(?:мне\s+)?""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""^(?:(?:crear|añadir)\s+(?:una\s+)?)?tarea\s*[:,-]?\s*""", RegexOption.IGNORE_CASE), "")
            .replace(Regex("""^(?:aufgabe|tâche|attività|任务|タスク|할\s*일|कार्य)\s*[:：,-]?\s*""", RegexOption.IGNORE_CASE), "")
            .trim()

        // 2b. Natural board routing ("to my Payments board", "on Work board", "в доску Платежи")
        val boardPatterns = listOf(
            Regex("""(?:^|[\s,])(?:(?:to|on|in|into|for|under)\s+)?(?:(?:my|the|this|our)\s+)?([A-Za-zА-Яа-яЁё0-9 _&-]{2,28}?)\s+(?:board|list)(?=$|[\s,.:;!?])""", RegexOption.IGNORE_CASE),
            Regex("""(?:^|[\s,])(?:(?:on|in|to|into)\s+)?(?:(?:my|the|this)\s+)?(?:board|list)\s*:?\s*([A-Za-zА-Яа-яЁё0-9 _&-]{2,28}?)(?=$|[\s,.:;!?])""", RegexOption.IGNORE_CASE),
            Regex("""(?:^|[\s,])(?:(?:в|на)\s+)?(?:(?:мою|мой|эту)\s+)?(?:доск[ауе]|список)\s*:?\s*([A-Za-zА-Яа-яЁё0-9 _&-]{2,28}?)(?=$|[\s,.:;!?])""", RegexOption.IGNORE_CASE)
        )
        var boardMatched = false
        for (bre in boardPatterns) {
            val bm = bre.find(working)
            if (bm != null) {
                val q = bm.groupValues[1].trim().lowercase(Locale.US)
                val hit = snapshot.boards.firstOrNull {
                    it.name.equals(q, true) || it.name.lowercase(Locale.US).startsWith(q) ||
                        (q.startsWith("payment") && it.type.equals("expenses", true))
                }
                if (hit != null) {
                    targetBoardId = hit.id
                    targetBoardName = hit.name
                    targetBoardType = hit.type
                    working = working.removeRange(bm.range)
                    boardMatched = true
                    break
                }
            }
        }
        if (!boardMatched) {
            for (b in snapshot.boards.sortedByDescending { it.name.length }) {
                if (b.name.length < 2) continue
                val directRe = Regex("""(?:^|[\s,])(?:(?:to|on|in|into|for|в|на)\s+)(?:(?:my|the|this|мою|мой)\s+)?${Regex.escape(b.name)}(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE)
                val dm = directRe.find(working)
                if (dm != null) {
                    targetBoardId = b.id
                    targetBoardName = b.name
                    targetBoardType = b.type
                    working = working.removeRange(dm.range)
                    break
                }
            }
        }

        // Priority
        var priority = "none"
        val prioPatterns = listOf(
            Regex("""(?:^|[\s,])(?:priority\s*:?\s*(?:high|urgent)|(?:high|urgent)\s+priority|super\s+urgent|urgent|приоритет\s*:?\s*(?:высокий|срочный)|высокий\s+приоритет|срочно|prioridad\s+alta|urgente|hohe\s+priorität|priorité\s+haute|priorità\s+alta|高优先级|紧急|優先度高|긴급|उच्च\s*प्राथमिकता)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to "high",
            Regex("""(?:^|[\s,])(?:priority\s*:?\s*medium|medium\s+priority|приоритет\s*:?\s*средний|средний\s+приоритет)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to "medium",
            Regex("""(?:^|[\s,])(?:priority\s*:?\s*low|low\s+priority|приоритет\s*:?\s*низкий|низкий\s+приоритет)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to "low"
        )
        for ((re, pVal) in prioPatterns) {
            val m = re.find(working)
            if (m != null) {
                priority = pVal
                working = working.removeRange(m.range)
                break
            }
        }

        // Time extraction ("at the noon", "at 3:45 pm", "15:45", "на 12:30", "в 14:30", "в 9 утра", "half past 3")
        var time24 = ""
        var timeLabel = ""
        var dateAdjustDays = 0

        fun applyTime(h: Int, m: Int) {
            if (h in 0..23 && m in 0..59) {
                time24 = String.format(Locale.US, "%02d:%02d", h, m)
                timeLabel = formatTime12h(h, m)
            }
        }

        // Relative time: "in 30 minutes", "через 30 минут"
        val relTime = Regex("""(?:^|[\s,])(?:in|через)\s+(\d+)\s+(minutes?|mins?|hours?|hrs?|минут[уы]?|мин\.?|час(?:а|ов)?)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE).find(working)
        if (relTime != null) {
            val qty = relTime.groupValues[1].toIntOrNull() ?: 0
            val unit = relTime.groupValues[2].lowercase(Locale.US)
            val isHr = unit.startsWith("h") || unit.startsWith("час")
            val tCal = Calendar.getInstance()
            tCal.add(if (isHr) Calendar.HOUR_OF_DAY else Calendar.MINUTE, qty)
            applyTime(tCal.get(Calendar.HOUR_OF_DAY), tCal.get(Calendar.MINUTE))
            if (dateFmt.format(tCal.time) != dateFmt.format(todayCal.time)) {
                dateAdjustDays = 1
            }
            working = working.removeRange(relTime.range)
        }

        // Explicit time with preposition ("at 3:45 pm", "at 3 45 pm", "на 12:30", "к 15:45", "в 9 утра", "by 15:45") or standalone "3:45 pm" / "15:45"
        if (time24.isEmpty()) {
            val explicitRes = listOf(
                Regex("""(?:^|[\s,])(?:time\s*:?\s*|at\s+(?:the\s+)?|around\s+|by\s+|for\s+|until\s+|before\s+|время\s*:?\s*|в\s+|во\s+|на\s+|к\s+|ко\s+|около\s+|до\s+|a\s+las\s+|um\s+|à\s+|alle\s+)(\d{1,2})[:h](\d{2})\s*(a\.?m\.?|p\.?m\.?|утра|вечера|дня|ночи|часов|часа|час|uhr)?(?=$|[\s,.;!?)])""", RegexOption.IGNORE_CASE),
                Regex("""(?:^|[\s,])(?:time\s*:?\s*|at\s+(?:the\s+)?|around\s+|by\s+|время\s*:?\s*|в\s+|во\s+|на\s+|к\s+|ко\s+|около\s+)(\d{1,2})\s+([0-5]\d)\s*(a\.?m\.?|p\.?m\.?|утра|вечера|дня|ночи)?(?=$|[\s,.;!?)])""", RegexOption.IGNORE_CASE),
                Regex("""(?:^|[\s,])(?:time\s*:?\s*|at\s+(?:the\s+)?|around\s+|by\s+|for\s+|until\s+|before\s+|время\s*:?\s*|в\s+|во\s+|на\s+|к\s+|ко\s+|около\s+|до\s+|a\s+las\s+|um\s+|à\s+|alle\s+)(\d{1,2})()\s*(a\.?m\.?|p\.?m\.?|утра|вечера|дня|ночи|часов|часа|час|uhr)?(?=$|[\s,.;!?)])""", RegexOption.IGNORE_CASE),
                Regex("""(?:^|[\s,])(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=$|[\s,.;!?)])""", RegexOption.IGNORE_CASE),
                Regex("""(?:^|[\s,])(\d{1,2}):(\d{2})(?=$|[\s,.;!?)])""")
            )
            for (re in explicitRes) {
                val m = re.find(working) ?: continue
                var h = m.groupValues[1].toIntOrNull() ?: continue
                val minStr = if (m.groupValues.size > 2) m.groupValues[2] else ""
                val min = minStr.toIntOrNull() ?: 0
                val mer = (if (m.groupValues.size > 3) m.groupValues[3] else "").lowercase(Locale.US).replace(".", "")
                if (h !in 0..23 || min !in 0..59) continue
                val trailing = working.substring((m.range.last + 1).coerceAtMost(working.length)).trim().lowercase(Locale.US)
                if (minStr.isEmpty() && mer.isEmpty() &&
                    Regex("""^(?:dollars?|bucks?|euros?|rubles?|packs?|pcs?|days?|weeks?|months?|years?|доллар|рубл|евро|пач|дн|недел|месяц|год)""").containsMatchIn(trailing)
                ) {
                    continue
                }
                if (mer == "pm" || mer == "вечера" || mer == "дня") {
                    if (h < 12) h += 12
                } else if (mer == "am" || mer == "ночи") {
                    if (h == 12) h = 0
                }
                applyTime(h, min)
                working = working.removeRange(m.range)
                break
            }
        }

        // Named times ("at the noon", "at noon", "в полдень", "на полдень", "morning", "evening", "вечером", "утром")
        if (time24.isEmpty()) {
            val namedTimes = listOf(
                Regex("""(?:^|[\s,])(?:(?:at|around|by|for)\s+)?(?:the\s+)?(?:noon|midday)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(12, 0),
                Regex("""(?:^|[\s,])(?:(?:at|around|by)\s+)?(?:the\s+)?midnight(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(0, 0),
                Regex("""(?:^|[\s,])(?:(?:в|во|на|к|ко|около)\s+)?полд(?:ень|ня|ню)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(12, 0),
                Regex("""(?:^|[\s,])(?:(?:в|во|на|к|ко|около)\s+)?полноч[ьи](?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(0, 0),
                Regex("""(?:^|[\s,])(?:in\s+the\s+|this\s+)?morning(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(9, 0),
                Regex("""(?:^|[\s,])(?:in\s+the\s+|this\s+)?afternoon(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(14, 0),
                Regex("""(?:^|[\s,])(?:in\s+the\s+|this\s+)?evening(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(18, 0),
                Regex("""(?:^|[\s,])tonight(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(20, 0),
                Regex("""(?:^|[\s,])(?:на\s+)?утром?(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(9, 0),
                Regex("""(?:^|[\s,])(?:на\s+)?дн[её]м(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(13, 0),
                Regex("""(?:^|[\s,])(?:на\s+)?вечером?(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(18, 0),
                Regex("""(?:^|[\s,])(?:al\s+mediodía|mittags|à\s+midi|a\s+mezzogiorno)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to Pair(12, 0),
                Regex("""(?:中午|正午|정오|दोपहर)""") to Pair(12, 0)
            )
            for ((re, hm) in namedTimes) {
                val m = re.find(working)
                if (m != null) {
                    applyTime(hm.first, hm.second)
                    working = working.removeRange(m.range)
                    break
                }
            }
        }

        // Date extraction ("на завтра", "tomorrow", "12/25/26", "25.12.26", "in 3 days", "через 3 дня")
        var dateKey = defaultDateKey
        var dateMatched = false

        val slashDate = Regex("""(?:^|[\s,])(?:date\s*:?\s*|on\s+)?(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE).find(working)
        if (slashDate != null) {
            val mo = slashDate.groupValues[1].toIntOrNull() ?: 0
            val dy = slashDate.groupValues[2].toIntOrNull() ?: 0
            val rawYr = slashDate.groupValues[3].toIntOrNull()
            val yr = when {
                rawYr == null -> todayCal.get(Calendar.YEAR)
                rawYr < 100 -> 2000 + rawYr
                else -> rawYr
            }
            if (mo in 1..12 && dy in 1..31) {
                dateKey = String.format(Locale.US, "%04d-%02d-%02d", yr, mo, dy)
                working = working.removeRange(slashDate.range)
                dateMatched = true
            }
        }

        if (!dateMatched) {
            val dotDate = Regex("""(?:^|[\s,])(?:date\s*:?\s*|дата\s*:?\s*|на\s+)?(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE).find(working)
            if (dotDate != null) {
                val dy = dotDate.groupValues[1].toIntOrNull() ?: 0
                val mo = dotDate.groupValues[2].toIntOrNull() ?: 0
                val rawYr = dotDate.groupValues[3].toIntOrNull()
                val yr = when {
                    rawYr == null -> todayCal.get(Calendar.YEAR)
                    rawYr < 100 -> 2000 + rawYr
                    else -> rawYr
                }
                if (mo in 1..12 && dy in 1..31) {
                    dateKey = String.format(Locale.US, "%04d-%02d-%02d", yr, mo, dy)
                    working = working.removeRange(dotDate.range)
                    dateMatched = true
                }
            }
        }

        if (!dateMatched) {
            val relDays = listOf(
                Regex("""(?:^|[\s,])(?:(?:date\s*:?\s*|for\s+|by\s+|on\s+))?day\s+after\s+tomorrow(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to 2,
                Regex("""(?:^|[\s,])(?:(?:date\s*:?\s*|for\s+|by\s+|on\s+))?tomorrow(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to 1,
                Regex("""(?:^|[\s,])(?:(?:date\s*:?\s*|for\s+|by\s+|on\s+))?today(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to 0,
                Regex("""(?:^|[\s,])(?:(?:дата\s*:?\s*|на\s+|к\s+|до\s+))?послезавтра(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to 2,
                Regex("""(?:^|[\s,])(?:(?:дата\s*:?\s*|на\s+|к\s+|до\s+))?завтра(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to 1,
                Regex("""(?:^|[\s,])(?:(?:дата\s*:?\s*|на\s+|к\s+|до\s+))?сегодня(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to 0,
                Regex("""(?:^|[\s,])(?:mañana|morgen|demain|domani)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to 1,
                Regex("""(?:^|[\s,])(?:hoy|heute|aujourd'hui|oggi)(?=$|[\s,.;!?])""", RegexOption.IGNORE_CASE) to 0,
                Regex("""(?:明天|明日|내일|कल)""") to 1,
                Regex("""(?:今天|今日|오늘|आज)""") to 0
            )
            for ((re, delta) in relDays) {
                val m = re.find(working)
                if (m != null) {
                    val dCal = Calendar.getInstance()
                    dCal.add(Calendar.DAY_OF_YEAR, delta)
                    dateKey = dateFmt.format(dCal.time)
                    working = working.removeRange(m.range)
                    dateMatched = true
                    break
                }
            }
        }

        if (!dateMatched && dateAdjustDays > 0) {
            val dCal = Calendar.getInstance()
            dCal.add(Calendar.DAY_OF_YEAR, dateAdjustDays)
            dateKey = dateFmt.format(dCal.time)
        }

        val cleanTitle = working
            .replace(Regex("""\s{2,}"""), " ")
            .replace(Regex("""^[\s,;:.–—-]+"""), "")
            .replace(Regex("""[\s,;:.–—-]+$"""), "")
            .trim()
            .ifBlank { trimmed }
            .replaceFirstChar { ch ->
                if (ch.isLowerCase()) ch.titlecase(Locale.getDefault()) else ch.toString()
            }

        val isQl = TaskWidgetDataStore.isQuickListType(targetBoardType)
        return WidgetVoiceParseResult(
            tasks = listOf(
                WidgetParsedVoiceTask(
                    title = cleanTitle,
                    dateKey = if (isQl) "" else dateKey,
                    time24 = if (isQl) "" else time24,
                    timeLabel = if (isQl) "" else timeLabel,
                    priority = if (isQl) "none" else priority,
                    boardId = targetBoardId,
                    boardName = targetBoardName,
                    boardType = targetBoardType
                )
            ),
            targetBoardId = targetBoardId,
            targetBoardName = targetBoardName,
            targetBoardType = targetBoardType,
            usedAi = false
        )
    }
}

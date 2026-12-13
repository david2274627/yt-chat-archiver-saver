# 審查十一 43～43.1：T6-c 實測結案、圖片空字串統計（規格 v62）

日期：2026-12-13
範圍：commit `911bfab`～本報告所在的 commit

## 摘要
- **T6-c 結案**：
  - `docs/poc-popout-panel.md` 第 3 節實機欄改為 ✅，第 4 節記錄實測結果（跑馬燈沒有被蓋住 → 43 第 1 點不處理）。
  - 降落時自動開的彈出視窗還沒遇到，維持待測。
- **studio 的 `web_accessible_resources`**：SPEC F-19 第 6 點與 PoC 紀錄都記為「已決定」（使用者 2026-12-13 21:16）。
- **`imageHosts()` 分 v60 前／後**：
  - 訊息不存收錄版本，改用 `firstSeenAt`（第一次收到的時間）切分。
  - 預設切點是 `C.V60_DEPLOYED_AT`＝v60 的提交時間 2026-12-12 11:57。實際按 🔄 的時間較晚，可以用 `{ since }` 指定。
  - 新增 `beforeAfter` 表與 `emptySticker.before`／`after`。
- **`emptyGift`**（為第 2 點先做的準備）：把空的禮物圖片分成兩種。
  - 有圖片元件但沒取到 src。
  - 根本沒有圖片元件，也就是純文字的禮物訊息，這是正常的。
- **降落不列頭像**：降落卡的解析器本來就不收作者，所以 `raid.authorAvatar` 33／33 空是正常的，已從統計中拿掉。
- **`fillAvatars()`**：涵蓋禮物與會員（見第 3 節）。
- **T8**：記憶體對照加上「彈出視窗＋面板」的情境（43 第 3 點）。
- **42.4**（重播時合併暫時 id）**這一輪沒做**，排到下一輪。

## 1. `imageHosts()` 分 v60 前／後（43.1 第 1 點）
SW Console：
```js
const r = await YTCAS_BG.imageHosts();
console.table(r.beforeAfter);
r.emptySticker; r.emptyGift;
```

| 欄位 | 內容 |
|---|---|
| `since` | 切點（ISO 時間） |
| `beforeAfter` | 「類型.欄位」→ `before`／`after` 的「空／總數」與 `beforePct`／`afterPct`（空的比例 %）。表符不列（需要時看 `byType`） |
| `emptySticker` | 原有欄位，加上 `before`／`after` |
| `emptyGift` | `count`、`withName`（有圖片元件：`#gift-image img` 的 alt 有值，存成 `giftName`）、`before`／`after`、`beforeWithName`／`afterWithName` |

- **切點**：預設 2026-12-12 11:57（v60 提交時間）。
  - 如果你記得 v60 之後第一次按 🔄 的時間，可以這樣指定：`await YTCAS_BG.imageHosts({ since: Date.parse('2026-12-12T20:00+08:00') })`。
  - 提交到按 🔄 之間收到的訊息會被算進「後」，但用的還是舊程式。
- **為什麼用時間而不是 `CAPTURE_REV`**：訊息紀錄沒有存收錄版本，`rev` 只出現在 P1 統計裡。
- **延遲補到圖片的訊息會算成「有圖」**：補到後是寫回同一筆，`firstSeenAt` 不變。
- **只有筆數與網域**：不含網址、內容、名稱。

### 判讀
| 結果 | 意思 |
|---|---|
| `supersticker.stickerSrc` 的 `afterPct` 明顯低於 `beforePct` | v60 的獨立額度有效 |
| `gift.giftImage` 的 `afterPct` 也下降 | 同上，禮物圖片的原因也是額度 |
| `gift.giftImage` 的 `afterPct` 仍高 | 看 `emptyGift`：`afterWithName` 高 → 圖片元件在但沒等到 src（進第 2 點）；`afterWithName` 低 → 多半是純文字禮物訊息，不是破圖 |
| `after` 欄是 `0/0` | v60 之後還沒收到該類型，等收到再看 |

### P1 `stickerLate`／`stickerMissing` 的判讀（43 第 4 點）
P1 `stats`／`stats-final` 的這幾個欄位是**這個分頁從開始收錄到現在的累計**。

| 欄位 | 意思 |
|---|---|
| `stickerLate`／`giftLate` | 擷取當下沒有圖片網址，之後補到並已補送 |
| `stickerMissing`／`giftMissing` | 等了 30 秒還是沒有網址；**或**同時監看已經 20 個、這則沒被監看 |
| `avatarLate`／`avatarMissing` | 頭像的同一組數字（額度 60，與貼圖分開） |

- `stickerMissing` 是 0 或很少 → 修正有效。
- `stickerMissing` 還是多 → 對照 P7 `img-reject` 的 `reason: 'empty'`／`when: 'late'`，看是「一直沒有 src」還是「有了但不在白名單」。
- `giftMissing` 很多、`giftLate` 很少 → 禮物圖片是第 2 點的結構問題，不是額度問題。

## 2. 禮物圖片仍多半是空的時（43.1 第 2 點）
**這一輪沒有改擷取程式**：要先看 v60 之後的數字。
- 目前的 222／230 全部是 v60 之前收的，還沒有 v60 之後的資料。
- `emptyGift` 已經可以先分出「純文字禮物訊息」，避免把正常的空值當成破圖。

如果 v60 之後 `afterWithName` 仍高（圖片元件在、src 沒等到），請錄一次診斷，這次勾 P1、P7。
- 下一輪依 `giftStructures` 與 P7 `img-reject` 判斷。
- `giftStructures` 中 `yt-image#gift-image` 有些有 `www.youtube.com` 的圖、有些沒有。可能的原因：
  - `yt-image` 只在可見時設定 src。
  - 30 秒內節點已被 YouTube 移除（大量訊息時很快被擠出）。
  - 圖片設在 `yt-image` 本身、`<img>` 是後來才插入（目前只監看擷取當下的 `<img>`）。
- 三者都**未經實機確認**，不猜選擇器。

## 3. `fillAvatars()` 的範圍、降落的頭像（43.1 第 3 點）
- **`fillAvatars()` 涵蓋禮物與會員**（`src/db.js`）：除了 `system` 與 `raid`，所有類型的空頭像都會處理。
  - 規則是同一場次、同一位作者（`@handle` 或頻道 id）有任何一則有頭像，就補過去。
  - 只用名稱（沒有 handle）的作者補不到：名稱可能重複，刻意不用。
  - 用法：`await YTCAS_BG.fillAvatars()` 預覽筆數，`await YTCAS_BG.fillAvatars({ dryRun: false })` 執行。
- **擷取時**：禮物的頭像（`#author-photo img`）也有延遲補送（頭像額度 60）。
- **降落本來就沒有頭像**：`parseRaid()` 只存橫幅文字、連結數和方向，作者、handle、頭像都固定是空的。
  - 降落橫幅是置頂列裡的橫幅，不是某位作者的訊息。
  - `raid.authorAvatar` 33／33 空是預期的，已從 `imageHosts()` 拿掉。

## 4. 測試結果（模擬頁）
| 測試 | 結果 |
|---|---|
| `test-db.html` | 90／90（新增一項：前／後切分、比例、`emptyGift`、降落不列頭像、不含網址與內容、預設切點） |
| `node tools/check-scope.js` | 14 個檔案，沒有跨最外層函式引用 |

## 5. 測試步驟

### 【不限】
1. 按 🔄 重新載入擴充功能（不要移除）。
2. SW Console 執行：
   ```js
   const r = await YTCAS_BG.imageHosts(); console.table(r.beforeAfter); r.emptySticker; r.emptyGift;
   ```
   貼 `gift.giftImage`、`supersticker.stickerSrc`、`gift.authorAvatar`、`membership.authorAvatar` 四列，以及 `emptySticker`、`emptyGift`。
3. （可選）`await YTCAS_BG.fillAvatars()`：貼 `missing`、`fillable`。要補就再執行 `{ dryRun: false }`。

### 【大量訊息】（有禮物、超級貼圖時）
4. 診斷記錄勾 P1、P7，看一段有禮物或超級貼圖的直播，結束後匯出。
   - 貼 P1 `stats-final` 的 `stickerLate`／`stickerMissing`／`giftLate`／`giftMissing`／`avatarMissing`。
   - 貼 P7 `img-reject` 的筆數。
5. 之後再執行一次第 2 步，看 `after` 欄。

### 【任何直播】（有機會時，沿用 T6-c 報告）
6. 降落出去：自動開的彈出視窗有沒有面板；P4 `raid-popout`。
7. 主播斷線時不要重新整理，等它自己恢復（P4、P10；開 P9 看記憶體）。

## 6. 回報格式
```
電腦：
1 imageHosts beforeAfter（四列）：
  emptySticker：
  emptyGift：
3 fillAvatars missing／fillable：
4 P1 stickerLate／stickerMissing／giftLate／giftMissing／avatarMissing：
  P7 img-reject 筆數：
5 after 欄：
6 降落：
7 斷線：
```

## 7. 事件
- 無。測試伺服器依 PID 25440 啟動，結束時依同一個 PID 停止；只操作自己開的分頁 tab-1。

## 下一步
- 42.4 重播時合併暫時 id（自己送出的訊息）。
- 依第 2 步的數字決定第 2 點要不要改擷取程式。
- 之後是 T7 其餘項目。

⏸

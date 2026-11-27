# Spark snowman review evidence

Implementation `e80bedc94cb8509fbdf3f25ae4e13f5293cf1bcc` is based on `release/candidate-20261127` at `4826324d51c31da13a381adad56203ac9314c712`. The Founder direction on 27 November specifies a compact mascot inside Spark and the existing responsive HOWDI navigation. The approved Drive ZIP verified against SHA-256 `d106ec895a328c547725df6ec34b683fb7e0d8d7d161cd39b0ca36338e66f849`. [Issue #36 Founder direction](https://github.com/bhaskarriazz/HOWDI-SuperApp/issues/36#issuecomment-7215701193)

## Customer build screenshots

| Viewport | Light | Dark |
| --- | --- | --- |
| 390 × 844 | [Light](spark-390-light.png) | [Dark](spark-390-dark.png) |
| 768 × 1024 | [Light](spark-768-light.png) | [Dark](spark-768-dark.png) |
| 1280 × 800 | [Light](spark-1280-light.png) | [Dark](spark-1280-dark.png) |
| 1440 × 900 | [Light](spark-1440-light.png) | [Dark](spark-1440-dark.png) |

These are captures of the mounted Customer production build with intercepted API responses and a synthetic account. The browser checked the six labels and Spark's selection, the logo’s Home link, the bottom dock at 390 and 768, the curved rail at 1280 and 1440, composer and mascot clearance, horizontal overflow, and reduced motion.

The [listening](fixture-listening-390.png), [clarification](fixture-clarification-390.png), [thinking](fixture-thinking-768.png) and [response](fixture-response-768.png) captures are separate React fixtures with controlled browser events or intercepted gateway responses. The movement, microphone permissions and speech output still require independent real device acceptance.

## Behavior and dependencies

- Spark Discover uses the existing composer and prepared action review. “I want a plaza” opens a textual clarification with shopping plaza, pizza and another place. Live places and weather require approved sources. Owner callbacks cover Connect, Shop, Move, Work, Learn and the Kisan role. The built app verified Connect and Shop entry with intercepted responses. The other destinations were exercised at the ZenHost callback boundary.
- The microphone starts only after a user action. The listening arcs wait for the browser's audio-start event. Stop ends capture, the final transcript becomes an editable draft, and the user makes the send decision. Requests and browser speech stop on navigation or session change. Browser speech support, permissions and language voices vary by device. Read aloud uses an explicitly requested local voice when one is available.
- Ask Spark uses its existing status, conversation, streaming and cancellation contracts. Backend chat, browser speech providers, microphone permissions on physical devices and actual owner module data remain independent acceptance items. SP03 conversation, live weather/mandi/places, and the existing SP07–SP10 provider gates retain their current limits.
- The diff changes Spark presentation and focused tests. Home, Welcome, Connect, Shop, Move, Work, Learn, shared navigation, backend and financial flags remain at the release candidate versions.

## Receipts

- [Focused tests](focused.log) show 32 passed.
- [Mounted and fixture browser checks](browser.log) show 13 passed, zero page errors, zero console errors and zero owner-operation writes. The [JSON](browser-results.json) records viewport measurements and fixture status.
- [Existing Spark chat browser regression](chat-browser-regression.log) passed at four widths.
- [Customer build](build.log) passed with 461 modules and the Vite chunk size warning.
- The [full Customer suite](full-suite-baseline.txt) exited 1 with the same 14 failures as the pinned base. The implementation passed five additional tests. Three tests were skipped on both revisions.
- [Changed source files](source-files.txt) and [SHA-256 manifest](SHA256SUMS) tie these receipts to the implementation.

Reproduce from the repository root with dependencies installed.

```sh
npm run build -w apps/customer
node --test apps/customer/tests/{spark-mascot,spark-aurora-boundary,spark-screens-lifecycle,spark-assistants-provider,zen-spark-chat,batch4-spark-hpay-contracts,spark-news-logic}.test.mjs
PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs SPARK_EVIDENCE_DIR=/tmp/howdi-spark-mascot node apps/customer/tests/spark-mascot.browser.mjs
```

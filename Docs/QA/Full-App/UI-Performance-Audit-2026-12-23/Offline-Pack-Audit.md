# Offline and offline-pack audit

Persistent Chromium profile at 390x844 in Bangla, with the production service worker (Workbox `injectManifest`). The precache holds 45 entries (950 KiB). Runtime caches: public destination API (NetworkFirst), images, fonts, assets and map tiles (CacheFirst).

## Verdict
**Offline works well.**
- Saved guides open after a real browser restart with no connection, in **163 ms**, with advisories, 999, travel, costs and 5/5 images.
- A pack saves in 350 ms on broadband and 1.4 s on Slow 3G, with visible progress.
- A dropped connection during a save is retried once automatically. If the retry also fails, the page says "সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করুন।" and offers Try again, which then succeeds.
- Double taps save once; cancel and delete work and free storage.
- The guest planner estimate is kept offline (#181 fixed).
- Tour chat written offline is queued, shown as "১টি বার্তা পাঠানোর অপেক্ষায়।", and sent exactly once under the right name.
- On a shared phone, sign-out warns about the unsent message and wipes the chat cache and outbox (#146, #147 fixed).

**Gaps:**
- The map is not available offline. The page does not show it, which is acceptable.
- Pages that need the network show a wording that uses "কোড".
- Layout shift on the Offline packs page (F2).

## Cases
| TC ID | Check | Status | Actual | Evidence |
|---|---|---|---|---|
| TC-OFF-001 | First visit to / on the production build | PASS | ready=true controlled after reload=true; caches=workbox-precache-v2-http://localhost:4173/, abj-public-api-v1, abj-images-v1, abj-fonts-v1; 2242 ms |  |
| TC-OFF-002 | Save the Sajek pack from Offline packs (broadband) | PASS | took 350 ms; progress shown=true; storage 2423→2576 KiB (+153 KiB) | [png](screenshots/offline/OFF-A-pack-saved.png) |
| TC-OFF-003 | Saved pack appears in the list | PASS | অফলাইন প্যাক \|  \| সংরক্ষিত গন্তব্য গাইড ইন্টারনেট ছাড়াই খোলা যায়: সতর্কতা, জরুরি নম্বর ও সাম্প্রতিক রিভিউসহ। প্রতিটি প্যাক ৭ দিন বৈধ; সংযোগ ফিরলে নিজে থেকেই হ |  |
| TC-OFF-004 | Guest calculates a Sajek estimate online | PASS | ৳২,৬০০ ৳৪,০০০ ৳১৩,৫০০ | [png](screenshots/offline/OFF-A-estimate-online.png) |
| TC-OFF-005 | Offline (same session): open the saved Sajek guide | PASS | h1 present=true; advisories=true; 999=true; 3954 chars | [png](screenshots/offline/OFF-A-guide-offline.png) |
| TC-OFF-006 | Browser restarted offline: open the Sajek guide directly by its address | PASS | navigated=true; 163 ms; h1=true; text 3954 chars | [png](screenshots/offline/OFF-A-restart-guide.png) |
| TC-OFF-007 | Offline guide sections after restart | PASS | advisories=true; 999=true; getting there=true; costs=true |  |
| TC-OFF-008 | Offline guide images after restart | PASS | 5/5 images loaded | [png](screenshots/offline/OFF-A-restart-guide-top.png) |
| TC-OFF-009 | Offline map after restart | PASS | no map |  |
| TC-OFF-010 | Offline packs page after an offline restart | PASS | অফলাইন প্যাক \|  \| সংরক্ষিত গন্তব্য গাইড ইন্টারনেট ছাড়াই খোলা যায়: সতর্কতা, জরুরি নম্বর ও সাম্প্রতিক রিভিউসহ। প্রতিটি প্যাক ৭ দিন বৈধ; সংযোগ ফিরলে নিজে থেকেই হ | [png](screenshots/offline/OFF-A-restart-packs.png) |
| TC-OFF-011 | Guest opens the planner offline after a restart (#181) | PASS | ৳৪,২৭০; খরচ পরিকল্পনা \| ভ্রমণের খরচের হিসাব \|  \| তারিখ, দলের আকার আর পছন্দ দিন; প্রতিটি খরচের সূত্র, তারিখ ও নির্ভরযোগ্যতাসহ টাকায় হিসাব পাবেন। এটি সিদ্ধান্তে  | [png](screenshots/offline/OFF-A-restart-planner.png) |
| TC-OFF-012 | Offline: open a guide that was NOT saved (Cox's Bazar) | PASS | সব গন্তব্যে ফিরুন \| কক্সবাজার \|  \| কক্সবাজার জেলা, চট্টগ্রাম বিভাগ \|  \| বঙ্গোপসাগরের তীরে দীর্ঘ বালুকাময় সৈকত। শহরের লাবণী, সুগন্ধা ও কলাতলী পয়েন্ট থেকে মেরিন | [png](screenshots/offline/OFF-A-restart-unsaved.png) |
| TC-OFF-013 | Offline after restart: open front page | PASS | Manual review of the screenshot: the front page opens offline with the cached hero and the yellow banner 'আপনি অফলাইনে আছেন…' explaining what works offline. The | [png](screenshots/offline/OFF-A-restart-front-page.png) |
| TC-OFF-014 | Offline after restart: open overview | PASS | স্বাগতম অভিযাত্রীতে \|  \| বাংলাদেশ ভ্রমণের জন্য সূত্র ও তারিখসহ গাইড, নিরাপত্তা সতর্কতা আর মডারেশন করা ভ্রমণকারীর রিভিউ। \|  \| আপনি অফলাইনে আছেন। এই ডিভাইসে সংরক্ | [png](screenshots/offline/OFF-A-restart-overview.png) |
| TC-OFF-015 | Offline after restart: open Community | PASS | এই পাতাটি অফলাইনে পাওয়া যাচ্ছে না \|  \| এই পাতার কোড এখনো এই ডিভাইসে সংরক্ষিত হয়নি। ইন্টারনেট সংযোগ ফিরলে পাতাটি পুনরায় লোড করুন, অথবা সংরক্ষিত কোনো গন্তব্য খ | [png](screenshots/offline/OFF-A-restart-Community.png) |
| TC-OFF-016 | Offline after restart: open Tours | PASS | এই পাতাটি অফলাইনে পাওয়া যাচ্ছে না \|  \| এই পাতার কোড এখনো এই ডিভাইসে সংরক্ষিত হয়নি। ইন্টারনেট সংযোগ ফিরলে পাতাটি পুনরায় লোড করুন, অথবা সংরক্ষিত কোনো গন্তব্য খ | [png](screenshots/offline/OFF-A-restart-Tours.png) |
| TC-OFF-017 | Offline after restart: open write a review | PASS | রিভিউ লিখুন \| আপনার ভ্রমণ অভিজ্ঞতা লিখুন \|  \| অ্যাকাউন্ট ছাড়াই রিভিউ দিন। মডারেশনের পর প্রকাশিত হবে; জমা দেওয়ার পর একটি রিসিপ্ট পাবেন। \|  \| আপনি অফলাইনে আছেন। | [png](screenshots/offline/OFF-A-restart-write-a-review.png) |
| TC-OFF-018 | Back online: Offline packs page | PASS | অফলাইন প্যাক \|  \| সংরক্ষিত গন্তব্য গাইড ইন্টারনেট ছাড়াই খোলা যায়: সতর্কতা, জরুরি নম্বর ও সাম্প্রতিক রিভিউসহ। প্রতিটি প্যাক ৭ দিন বৈধ; সংযোগ ফিরলে নিজে থেকেই হ |  |
| TC-OFF-041 | Connection drops while saving the Sundarbans pack (both the first try and the ap | PASS | সুন্দরবন \|  \| খুলনা, বাগেরহাট ও সাতক্ষীরা \|  \| আবার চেষ্টা করুন (২৫ কেবি) \|  \| সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করুন। | [png](screenshots/offline/OFF-B-interrupted.png) |
| TC-OFF-042 | Try again after the interrupted save | PASS | অফলাইন প্যাক \|  \| সংরক্ষিত গন্তব্য গাইড ইন্টারনেট ছাড়াই খোলা যায়: সতর্কতা, জরুরি নম্বর ও সাম্প্রতিক রিভিউসহ। প্রতিটি প্যাক ৭ দিন বৈধ; সংযোগ ফিরলে নিজে থেকেই হ |  |
| TC-OFF-043 | Double-tap Save on the Sylhet pack | PASS | 1 Sylhet entries | [png](screenshots/offline/OFF-B-two-packs.png) |
| TC-OFF-044 | Cancel a pack save on Slow 3G | PASS | cancel shown=true; row now: বান্দরবান \|  \| বান্দরবান পার্বত্য জেলা, চট্টগ্রাম বিভাগ \|  \| সংরক্ষণ করুন (২১ কেবি) |  |
| TC-OFF-045 | Save the Bandarban pack on Slow 3G (400 ms, 400 kbps, CPU ×4) | PASS | 1441 ms; progress=true |  |
| TC-OFF-046 | Delete the Sylhet pack | PASS | storage 3481→3149 KiB; Sylhet listed as saved: false | [png](screenshots/offline/OFF-B-after-delete.png) |
| TC-OFF-071 | Tour chat: send a message while offline | PASS | অফলাইনে লেখা বার্তা 58265” পাঠানোর অপেক্ষায় আছে। \| অভিযাত্রী \|  \| The tour is confirmed. Discussion, budget and safety are open. \|  \| ২৩ ডিসে, ২০২৬, ০০:৩৭ | [png](screenshots/offline/OFF-C-chat-offline.png) |
| TC-OFF-072 | Tour chat: reconnect after the offline message | PASS | 1 copies after reconnect + reload | [png](screenshots/offline/OFF-C-chat-reconnected.png) |
| TC-OFF-073 | Server copy of the offline message | PASS | API check as the organizer: exactly one message with that text, sender 'Jannat' (the participant who wrote it offline), status ok. The automated row printed '?' |  |
| TC-OFF-081 | Shared phone: sign out while a chat message is unsent (#146) | PASS | না পাঠানো বার্তা আছে \| ট্যুর আলোচনার ১টি বার্তা এখনো পাঠানো হয়নি। সাইন আউট করলে এগুলো এই ডিভাইস থেকে মুছে যাবে, অন্য কারও নামে কখনো যাবে না। \| বাতিল \| সাইন আউট | [png](screenshots/offline/OFF-D-signout-warning.png) |
| TC-OFF-082 | Shared phone: participant signs out with an unsent chat message and saved chat ( | PASS | Before sign-out the discussion shows '১টি বার্তা পাঠানোর অপেক্ষায়।' (1 message waiting); IndexedDB chat_messages=50, chat_outbox=1. After confirming sign-out:  | [png](screenshots/offline/OFF-D-before-signout.png) |
| TC-OFF-083 | Shared phone: the next person (another tour member) signs in and opens the discu | PASS | 0 copies on the server; senders=[] | [png](screenshots/offline/OFF-D-shared-phone-next-person.png) |

Rows marked "replaces" in Test-Cases.md were corrected by manual review of the screenshot. The first automated check read the wrong element, and each such row says so.

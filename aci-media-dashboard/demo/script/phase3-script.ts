import type { ScriptLine } from "./types";

// The Phase 3 client video's narration: one line per caption, in the order the demo (demo/phase3.demo.ts) shows them.
// Each line has a Bangla and an English text; DEMO_LANG picks which one is the caption and the voice (the delivered
// video is English, spoken by en-US-AndrewNeural). The English is written to be spoken to the client, and says the same
// numbers as the Bangla. Names on screen (pages, buttons, brands, businesses, files) and figures stay as the page shows
// them. Every figure here is checked by the demo against his files (say(page, id, ...figures)) as a whole token of the
// chosen text, so a changed file stops the run instead of narrating an old number.

const card = (chapter: number, id: string, bn: string, en: string): ScriptLine => ({ id, chapter, kind: "card", bn, en });
const say = (chapter: number, id: string, bn: string, en: string): ScriptLine => ({ id, chapter, kind: "line", bn, en });

export const SCRIPT: readonly ScriptLine[] = [
  // 1. Intro
  card(1, "intro-card", "ACI Media Dashboard · Phase 3: কী কী তৈরি হলো, চলুন দেখি", "ACI Media Dashboard · Phase 3: let's see what we have built"),
  say(1, "intro-what", "এই ভিডিওতে Phase 3-এর সব পেজ একে একে দেখাব।", "In this video, we'll walk you through every Phase 3 page, one by one."),
  say(1, "intro-how", "একদম খালি অবস্থা থেকে শুরু, তারপর আপনার নিজের Excel ফাইল আপলোড করব।", "We start with a completely empty dashboard, then upload your own Excel files."),
  say(1, "intro-check", "প্রতিটি পেজের সংখ্যা আপনার ফাইলের সাথে মিলিয়ে দেখব।", "On each page, we check the numbers against your files."),

  // 2. Starting point
  card(2, "start-card", "শুরুর অবস্থা: একদম খালি ড্যাশবোর্ড", "Where we start: a completely empty dashboard"),
  say(2, "home-empty", "Home এখনো খালি। এটি CB Media Spent Report ফাইল চাইছে।", "Home is still empty. It's asking for your CB Media Spent Report file."),
  say(2, "home-no-upload", "Sign in না করে দেখলে 'Upload it' link থাকে না।", "Without signing in, there's no 'Upload it' link."),
  say(2, "empty-2-1", "2.1 ATL Media Performance-ও খালি, কোন ফাইল লাগবে তা লেখা আছে।", "2.1 ATL Media Performance is empty too, and it tells you which file it needs."),
  say(2, "empty-3-1", "3.1 Monthly Activity Calendar বলছে, All Activity Calendar ফাইল লাগবে।", "3.1 Monthly Activity Calendar says it needs the All Activity Calendar file."),
  say(2, "empty-5-4", "5.4 OOH Media Bill Details চাইছে Billboard Billing Status ফাইল।", "5.4 OOH Media Bill Details is waiting for the Billboard Billing Status file."),
  say(2, "ooh-2-3-building", "2.3 OOH Media Performance এখনো তৈরি হচ্ছে। এটি Billboard master sheet পড়বে।", "2.3 OOH Media Performance is still being built. It will read your Billboard master sheet."),
  say(2, "signin-page", "এবার admin হিসেবে Sign in করি। গোপন তথ্য পর্দায় দেখা যায় না।", "Now we Sign in as the admin. The private sign-in details never appear on screen."),
  say(2, "signed-in", "Sign in হয়ে গেছে। Home এখনো খালি, তবে এখন 'Upload it' link আছে।", "We're signed in. Home is still empty, but now there's an 'Upload it' link."),
  say(2, "upload-it-opens", "'Upload it' চাপলে 6.1 Upload Data-র FY spend card খুলে যায়।", "Clicking 'Upload it' opens 6.1 Upload Data, right at the FY spend card."),
  say(2, "ds-empty", "7.2 Data Sources-এ সব ফাইলের পাশে 'Nothing uploaded yet'। USD rate BDT 123।", "On 7.2 Data Sources, every file says 'Nothing uploaded yet'. The USD rate is BDT 123."),
  say(2, "my-access-admin", "7.3 My Access দেখাচ্ছে: Admin।", "7.3 My Access shows: Admin."),

  // 3. His files, one by one
  card(3, "files-card", "আপনার ফাইলগুলো, একে একে", "Your files, one by one"),
  say(3, "fy-upload", "প্রথমে CB Media Spent Report, মানে FY spend ফাইল।", "First, your CB Media Spent Report, the FY spend file."),
  say(3, "fy-check-new", "Publish-এর আগে চেক হয়: নতুন business আর নতুন brand পাওয়া গেছে।", "Before we Publish, a check runs. It finds new businesses and new brands."),
  say(3, "fy-add-all", "'Add all as new' চাপি, আপনার business-গুলো তালিকায় উঠবে।", "We click 'Add all as new', and your businesses join the list."),
  say(3, "fy-tick-all", "'Review and add'-এ 'Tick all' দিয়ে সব brand-ও তালিকায় তুলি।", "In 'Review and add', 'Tick all' adds every brand to the list as well."),
  say(3, "fy-ready", "ফাইল Ready। এবার Publish।", "The file is Ready. Now we Publish."),
  say(3, "fy-published", "Publish হয়ে গেছে। FY spend card-এ আপনার ফাইল এখন In use।", "It's published. The FY spend card now shows your file as In use."),
  say(3, "fy-3-2-total", "3.2 FY Media Spend-এ Grand total 129.96, আপনার ফাইলের cell-এর সাথে হুবহু এক।", "On 3.2 FY Media Spend, the Grand total is 129.96, exactly the cell in your file."),
  say(3, "fy-home", "Home-এ Spend to date 129.96 BDT Mn, আর Oct'26-এ 39.33।", "On Home, Spend to date is 129.96 BDT Mn, and Oct'26 is 39.33."),
  say(3, "fy-home-chart", "চার্টে শুধু Jul থেকে Oct, যে মাসগুলোর হিসাব আপনার ফাইলে আছে।", "The chart shows only Jul to Oct, the months your file reports."),
  say(3, "cal-upload", "এবার All Activity Calendar ফাইল। চেক শেষে Ready, তাই Publish।", "Next, the All Activity Calendar file. The check says Ready, so we Publish."),
  say(3, "cal-3-1", "3.1 Monthly Activity Calendar-এ Gantt এসেছে। Oct'26 spend 39.33 BDT Mn।", "3.1 Monthly Activity Calendar now shows the Gantt. Oct'26 spend is 39.33 BDT Mn."),
  say(3, "ch-upload", "এবার Channel Cost ফাইল। Ready হলে Publish।", "Next, the Channel Cost file. Once it's Ready, we Publish."),
  say(3, "ch-4-1", "4.1 Electronic Media: FY spend 83.16 BDT Mn, 35টি channel-এর সবগুলো দেখা যাচ্ছে।", "4.1 Electronic Media: FY spend is 83.16 BDT Mn, with all 35 channels listed."),
  say(3, "atl-upload", "এবার চারটি ATL ফাইল: Savlon Soap, Septex, Freedom আর Salt।", "Next, four ATL files: Savlon Soap, Septex, Freedom and Salt."),
  say(3, "atl-category", "প্রতিটি ফাইল নতুন TV category। business আর নিজেদের brand বেছে 'Add category'।", "Each file is a new TV category. We choose its business and our own brands, then click 'Add category'."),
  say(3, "atl-ready", "চারটি ফাইলই Ready। Publish করি।", "All four files are Ready. Let's Publish."),
  say(3, "atl-overview-order", "2.1 ATL overview-এর ক্রম: Freedom Sanitary Napkin, ACI Pure Salt, ACI Savlon Soap, ACI Septex Antiseptic Bar।", "The 2.1 ATL overview lists Freedom Sanitary Napkin, ACI Pure Salt, ACI Savlon Soap, ACI Septex Antiseptic Bar."),
  say(3, "atl-overview-rule", "আগে business, তারপর ফাইলের নম্বর ধরে সাজানো।", "They're sorted by business first, then by the file's number."),
  say(3, "atl-home", "Home-এ এখন ATL snapshot-ও আছে।", "Home now shows the ATL snapshot too."),
  say(3, "dig-upload", "এবার তিনটি Digital ফাইল: Toiletries, Hygiene আর Salt।", "Next, three Digital files: Toiletries, Hygiene and Salt."),
  say(3, "dig-another-card", "প্রথম Digital ফাইলের আগে business-এর নিজের card থাকে না। তাই 'Digital · another business' card।", "A business has no Digital card of its own until its first file, so we use the 'Digital · another business' card."),
  say(3, "dig-toiletries", "Toiletries-এর ফাইল: চেক ঠিক business দেখাচ্ছে, Toiletries। Publish।", "The Toiletries file: the check names the right business, Toiletries. Publish."),
  say(3, "dig-hygiene", "Hygiene-এর ফাইল: চেক দেখাচ্ছে Hygiene। Publish।", "The Hygiene file: the check shows Hygiene. Publish."),
  say(3, "dig-salt", "Salt-এর ফাইল: চেক দেখাচ্ছে Salt। Publish।", "The Salt file: the check shows Salt. Publish."),
  say(3, "dig-own-cards", "এখন Toiletries, Hygiene আর Salt, প্রত্যেকের নিজের Digital card।", "Now Toiletries, Hygiene and Salt each have their own Digital card."),
  say(3, "dig-2-2", "2.2 Digital Media Performance: Spend $171,493, 424টি ad, তিন ফাইলের যোগফল।", "2.2 Digital Media Performance: Spend is $171,493 across 424 ads, the total of all three files."),
  say(3, "dig-home", "Home-এ এখন Digital snapshot, BDT Mn-এ।", "Home now shows the Digital snapshot, in BDT Mn."),
  say(3, "bill-upload", "এবার Dashboard Media Final, মানে billing ফাইল। Ready হলে Publish।", "Next, Dashboard Media Final, your billing file. Once it's Ready, we Publish."),
  say(3, "bill-5-1", "5.1 Billing Overview-এ All years বাছলে PO value 1,814.46 BDT Mn।", "On 5.1 Billing Overview, with All years chosen, the PO value is 1,814.46 BDT Mn."),
  say(3, "bb-upload", "শেষে Billboard Billing Status ফাইল। Ready, তাই Publish।", "Last, the Billboard Billing Status file. It's Ready, so we Publish."),
  say(3, "bb-5-4", "5.4 OOH Media Bill Details, All years: মোট 169টি bill।", "5.4 OOH Media Bill Details, All years: 169 bills in total."),

  // 4. Campaign Performance
  card(4, "campaign-card", "Campaign Performance, একটু কাছ থেকে", "A closer look at Campaign Performance"),
  say(4, "atl-detail-open", "2.1-এ ACI Savlon Soap-এ ক্লিক করলে তার TV competitive monitoring খোলে।", "On 2.1, clicking ACI Savlon Soap opens its TV competitive monitoring."),
  say(4, "atl-detail-month", "আগের একটি মাস, Sep'26: GRP card-এ 360, আপনার ফাইলের যোগফল।", "Take an earlier month, Sep'26: the GRP card shows 360, the total from your file."),
  say(4, "dig-meta", "2.2-এ Platform Meta বাছলে card আর table শুধু Meta দেখায়।", "On 2.2, choosing Platform Meta narrows the cards and the table to Meta."),
  say(4, "dig-show-all", "'Show all' চাপলে আপনার 308টি Meta সারির সবগুলো আসে।", "'Show all' brings up all 308 of your Meta rows."),
  say(4, "inf-2-4", "2.4 Influencer: 17টি post, spend 0.50 BDT Mn, USD ধরা হয়েছে BDT 123-এ।", "2.4 Influencer: 17 posts and a spend of 0.50 BDT Mn, with USD counted at BDT 123."),

  // 5. Media Spend and Channel Wise
  card(5, "spend-card", "Media Spend আর Channel Wise Spend", "Media Spend and Channel Wise Spend"),
  say(5, "cal-print-off", "3.1-এ Print বন্ধ করলে toggle off দেখায়, আর page link পছন্দটা রাখে।", "On 3.1, turning Print off shows its toggle off, and the page link remembers the choice."),
  say(5, "cal-print-on", "Print আবার চালু।", "Print is back on."),
  say(5, "cal-sheet", "Sheet view, Oct'26: Grand Total 39.327, আপনার sheet-এর সাথে এক।", "In Sheet view, Oct'26: the Grand Total is 39.327, the same as your sheet."),
  say(5, "fy-3-2-groups", "3.2-এ brand-গুলো business অনুযায়ী ভাগ করা। Toiletries total 74.57।", "On 3.2, the brands are grouped by business. The Toiletries total is 74.57."),
  say(5, "ch-with-spend", "4.1-এ 'With spend' চাপলে শুধু খরচ থাকা 28টি channel।", "On 4.1, 'With spend' shows only the 28 channels that have spend."),
  say(5, "ch-all", "'All' চাপলে আবার সব channel।", "'All' brings back every channel."),
  say(5, "ch-4-2", "4.2 Digital Media: FY spend 29.82 BDT Mn, আপনার সারিগুলোর যোগফল।", "4.2 Digital Media: FY spend is 29.82 BDT Mn, the total of your rows."),
  say(5, "ch-4-3", "4.3 Press & Radio: FY spend 2.34 BDT Mn, আপনার সারিগুলোর যোগফল।", "4.3 Press & Radio: FY spend is 2.34 BDT Mn, the total of your rows."),

  // 6. Billing and Statement
  card(6, "billing-card", "Billing আর Statement", "Billing and Statement"),
  say(6, "vs-5-2", "5.2 Vendor Statement: একটি vendor-এ ক্লিক করলে তার statement খোলে।", "5.2 Vendor Statement: clicking a vendor opens its statement."),
  say(6, "bs-columns", "5.3 Media Billing Data Sheet: Columns খুলে Remarks লুকাই।", "5.3 Media Billing Data Sheet: we open Columns and hide Remarks."),
  say(6, "bs-reload", "Reload-এর পরও Remarks লুকানো। পেজ পছন্দটা মনে রাখে।", "After a reload, Remarks is still hidden. The page remembers your choice."),
  say(6, "bs-remarks-back", "Remarks আবার দেখাই।", "Now we show Remarks again."),
  say(6, "bs-search", "ওই vendor-এর নাম দিয়ে Search: শুধু যে সারিতে নামটি আছে।", "We Search for that vendor's name: only the rows that mention it stay."),
  say(6, "ob-open", "5.4-এ 'Not yet paid' চাপলে দেখা যায়, 9টি bill এখনো খোলা।", "On 5.4, 'Not yet paid' shows that 9 bills are still open."),

  // 7. Working with it
  card(7, "work-card", "রোজকার কাজ: filter, edit আর USD rate", "Day-to-day work: filters, edits and the USD rate"),
  say(7, "biz-hygiene-home", "Business filter-এ Hygiene বাছলে Home-এ Spend to date 34.15।", "Choose Hygiene in the Business filter, and Home shows Spend to date 34.15."),
  say(7, "biz-3-2", "3.2-ও Hygiene মনে রাখে।", "3.2 remembers Hygiene too."),
  say(7, "biz-2-2", "2.2-ও মনে রাখে: Hygiene-এর Digital spend $66,057।", "So does 2.2: Hygiene's Digital spend is $66,057."),
  say(7, "biz-all", "আবার All businesses।", "Back to All businesses."),
  say(7, "manual-intro", "6.2 Manual Entry: FY-এর একটি cell বদলাব, পরে 6.3-এ ফিরিয়ে আনব।", "6.2 Manual Entry: we'll change one FY cell, then undo it in 6.3."),
  say(7, "manual-cell", "Savlon Soap, TV Jul'26: আপনার ফাইলের cell-এ 0.2484। এতে 1 যোগ করি।", "Savlon Soap, TV Jul'26: this cell in your file is 0.2484. We add 1."),
  say(7, "manual-saved", "'Save & publish': বদলটা সাথে সাথে চালু।", "'Save & publish': the change goes live right away."),
  say(7, "manual-3-2", "3.2-এর Grand total 1.00 বেড়ে হলো 130.96।", "The 3.2 Grand total goes up by 1.00, to 130.96."),
  say(7, "manual-home", "Home-এর Spend to date-ও 1.00 বেড়ে 130.96।", "Home's Spend to date also goes up by 1.00, to 130.96."),
  say(7, "history-restore", "6.3 Upload History: আপলোড করা FY ফাইলটি Restore করি।", "6.3 Upload History: we Restore the FY file you uploaded."),
  say(7, "history-in-use", "আপনার আপলোড করা ফাইল আবার In use।", "Your uploaded file is In use again."),
  say(7, "history-back", "3.2 আর Home আবার 129.96-এ ফিরে এসেছে।", "3.2 and Home are back to 129.96."),
  say(7, "rate-intro", "7.2 USD rate: Digital spend এই rate ধরে হিসাব হয়।", "7.2 USD rate: Digital spend is worked out with this rate."),
  say(7, "rate-set", "Rate বদলে 110 করি।", "We change the rate to 110."),
  say(7, "rate-2-4", "BDT 110-এ 2.4-এর spend এখন 0.44 BDT Mn।", "At BDT 110, the 2.4 spend is now 0.44 BDT Mn."),
  say(7, "rate-home", "Home, Toiletries: Oct'26-এর Digital spend 110-এ 3.01 BDT Mn।", "Home, Toiletries: Oct'26 Digital spend at 110 is 3.01 BDT Mn."),
  say(7, "rate-back", "Rate আবার 123-এ ফেরত।", "The rate goes back to 123."),
  say(7, "ds-all-files", "7.2 এখন প্রতিটি চালু ফাইল তারিখসহ দেখায়।", "7.2 now lists every file in use, with its date."),

  // 8. Anywhere
  card(8, "anywhere-card", "যেকোনো জায়গায়: dark mode, phone আর viewer", "Anywhere: dark mode, phone and viewer"),
  say(8, "dark-home", "Dark mode বোতাম চাপলে Home অন্ধকার রঙে।", "The Dark mode button turns Home dark."),
  say(8, "dark-5-4", "5.4-ও dark mode-এ।", "Here is 5.4 in dark mode."),
  say(8, "dark-3-1", "3.1-ও dark mode-এ।", "And 3.1 in dark mode."),
  say(8, "light-back", "আবার light mode।", "Back to light mode."),
  say(8, "phone-home", "ফোনে Home: পাশে scroll করতে হয় না।", "Home on a phone: no sideways scrolling."),
  say(8, "phone-menu", "Menu চাপলে sidebar একটি drawer হয়ে খোলে।", "Menu opens the sidebar as a drawer."),
  say(8, "phone-5-2", "ফোনে 5.2-ও পাশে scroll হয় না।", "5.2 on a phone doesn't scroll sideways either."),
  say(8, "desktop-back", "আবার 1440 px।", "Back to 1440 px."),
  say(8, "viewer-intro", "Sign out করি: এবার একজন viewer কী দেখেন।", "We Sign out. Now let's see what a viewer sees."),
  say(8, "viewer-home", "Viewer: Home ডেটাসহ খোলে, কোনো upload বোতাম নেই।", "As a viewer, Home opens with the data, and there's no upload button."),
  say(8, "viewer-atl", "Viewer: ATL Media Performance-ও ডেটাসহ, upload বোতাম নেই।", "ATL Media Performance also shows the data, with no upload button."),
  say(8, "viewer-ooh", "Viewer: OOH Media Bill Details-ও একই রকম।", "OOH Media Bill Details works the same way for a viewer."),
  say(8, "viewer-6-1", "Viewer: 6.1 Upload Data-য় আপলোড নেই, শুধু Sign in করার কথা।", "6.1 Upload Data has no upload for a viewer, only a note to Sign in."),
  say(8, "viewer-7-2", "Viewer: 7.2 rate দেখায়, তবে বদলানোর form নেই।", "7.2 shows a viewer the rate, but no form to change it."),
  say(8, "viewer-7-3", "7.3 My Access দেখাচ্ছে: Viewer।", "7.3 My Access shows: Viewer."),

  // 9. Things to check in your files (calm: please have a look)
  card(9, "checks-card", "আপনার ফাইলে যা একবার দেখে নেবেন", "A few things to check in your files"),
  say(9, "checks-intro", "আপনার ফাইলে কয়েকটি জায়গা চোখে পড়েছে। একে একে দেখাচ্ছি।", "A few places in your files caught our eye. Let's go through them one by one."),
  say(9, "px-03-sheet", "Billboard Master Sheet আসবে এই 2.3 পেজে, Phase 4-এ।", "Your Billboard Master Sheet will come to this 2.3 page in Phase 4."),
  say(9, "px-03-sl29", "সেই sheet-এ SL 29, King Bridge Moar, Shurma-র কোনো amount নেই। অনুগ্রহ করে একবার দেখে নেবেন।", "In that sheet, SL 29, King Bridge Moar, Shurma, has no amount. Please have a look."),
  say(9, "px-04-sl27-28", "SL 27 আর 28 চলছে দুই বছর, 2025 থেকে 2026। অনুগ্রহ করে একবার দেখে নেবেন।", "SL 27 and 28 run for two years, from 2025 to 2026. Please have a look."),
  say(9, "px-05-savlon", "Savlon Soap ফাইলে Jul'26 আর Aug'26-এ Savlon Soap-এর কোনো সংখ্যা নেই। তাই 2.1 বলছে Not on air।", "In the Savlon Soap file, Savlon Soap has no figures for Jul'26 and Aug'26, so 2.1 shows Not on air."),
  say(9, "px-05-look", "এই দুই মাস কি সত্যিই on air ছিল না? অনুগ্রহ করে একবার দেখে নেবেন।", "Was it really off air in those two months? Please have a look."),
  say(9, "px-06-lux", "একই ফাইলে Aug'26-এ Lux Soap-এর GRP 7,087, অন্য মাসের চেয়ে অনেক বেশি। অনুগ্রহ করে একবার দেখে নেবেন।", "In the same file, Lux Soap has 7,087 GRP in Aug'26, far above its other months. Please have a look."),
  say(9, "px-07-press", "FY ফাইলের summary table-এ Press 4.13, কিন্তু Press-এর সারিগুলো যোগ করলে 3.43।", "In the FY file's summary table, Press is 4.13, but the Press rows add up to 3.43."),
  say(9, "px-07-rows", "ড্যাশবোর্ড সারিগুলো ধরে চলে, তাই 3.2-এর Print card-এ 3.43। অনুগ্রহ করে একবার দেখে নেবেন।", "The dashboard follows the rows, so the 3.2 Print card shows 3.43. Please have a look."),
  say(9, "px-08-channels", "Calendar-এর Oct'26 sheet-এ 26টি TV channel-এর নাম, কিন্তু নিচে লেখা Total TV Channel: 25।", "The calendar's Oct'26 sheet names 26 TV channels, but the line below says Total TV Channel: 25."),
  say(9, "px-08-page", "3.1 নামের তালিকাটাই দেখায়: TV channels on air (26)। অনুগ্রহ করে একবার দেখে নেবেন।", "3.1 shows that list of names: TV channels on air (26). Please have a look."),
  say(9, "px-09-billed", "5.1, All years: PO value 1,814.46 আর Billed 1,667.53, তাহলে বাকি থাকে 146.93।", "On 5.1, All years: the PO value is 1,814.46 and Billed is 1,667.53, which leaves 146.93."),
  say(9, "px-09-unbilled", "কিন্তু আপনার Unbilled Amount cell-গুলোর যোগ 147.35, প্রায় 0.42 BDT Mn বেশি।", "But your Unbilled Amount cells add up to 147.35, about 0.42 BDT Mn more."),
  say(9, "px-09-follow", "ড্যাশবোর্ড আপনার Unbilled cell-গুলোই নেয়। অনুগ্রহ করে একবার দেখে নেবেন।", "The dashboard uses your Unbilled cells just as they are. Please have a look."),

  // 10. Closing
  card(10, "close-card", "এরপর কী: Phase 4, OOH map", "What comes next: Phase 4, the OOH map"),
  say(10, "close-next", "Phase 4-এ OOH map আসবে: Billboard Master Sheet-এর সাইটগুলো ম্যাপে দেখা যাবে।", "Phase 4 brings the OOH map: the sites in your Billboard Master Sheet, shown on a map."),
  say(10, "close-thanks", "Phase 3-এর সব পেজ দেখা আর মিলিয়ে নেওয়া শেষ। ধন্যবাদ।", "That's every Phase 3 page, shown and checked. Thank you."),
];

const BY_ID = new Map(SCRIPT.map((l) => [l.id, l]));

/** The line with this id; throws on an id the script does not have. */
export function line(id: string): ScriptLine {
  const l = BY_ID.get(id);
  if (!l) throw new Error(`Unknown script line: ${id}`);
  return l;
}

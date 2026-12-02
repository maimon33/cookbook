// UI strings. Hebrew is the source language; add a language by adding a dictionary + dir.
const DICT = {
  he: {
    dir: 'rtl',
    siteName: 'ספר המתכונים',
    tagline: 'מתכונים שאוהבים, בעברית',
    heroTitle: 'מה מבשלים היום?',
    searchPh: 'חפשו מתכון, מרכיב או מטבח…',
    smart: 'חיפוש חכם',
    smartHint: 'כתבו כמו לחבר: "ארוחת ערב צמחונית מהירה בלי גבינה"',
    understood: 'הבנתי:',
    clear: 'ניקוי',
    results: (n) => (n === 1 ? 'מתכון אחד' : `${n} מתכונים`),
    noResults: 'לא מצאנו מתכון כזה. נסו מילה אחרת או הסירו סינון.',
    filters: 'סינון',
    sort: 'מיון',
    sortRelevance: 'הכי מתאים', sortScore: 'הכי אהובים', sortTime: 'הכי מהירים', sortNew: 'חדשים',
    quickEasy: 'קל', quick30: 'עד 30 דק׳', collections: 'אוספים', allRecipes: 'כל המתכונים',
    min: 'דק׳', hr: 'שע׳', servings: 'מנות', effort: 'מאמץ',
    fewerServings: 'פחות מנות', moreServings: 'יותר מנות', stepN: (n) => `שלב ${n}`, navPrimary: 'ראשי',
    tags: 'תגיות', tagsHe: 'תגיות בעברית (מופרדות בפסיק)', tagsEn: 'תגיות באנגלית (מופרדות בפסיק)', manageTags: 'ניהול תגיות', siteTexts: 'טקסטים באתר', textsSearch: 'חיפוש טקסט, למשל כפי שהוא מופיע באתר', siteTextsHelp: 'כל טקסט באתר, בעברית ובאנגלית. שדה ריק = הטקסט המקורי (מופיע באפור). {1}, {2} מוחלפים במספר או בשם.', noTags: 'אין עדיין תגיות',
    tagsHelp: 'שינוי שם לתגית שכבר קיימת ממזג ביניהן. מחיקה מסירה את התגית מכל המתכונים.', rename: 'שינוי שם',
    tagsUpdated: (n) => `עודכנו ${n} מתכונים`, confirmDelTag: (tag, n) => `להסיר את התגית "${tag}" מ-${n} מתכונים?`,
    newCollection: 'אוסף חדש', editCollection: 'עריכת אוסף', colTitleHe: 'שם בעברית', colTitleEn: 'שם באנגלית', colDescHe: 'תיאור בעברית', colDescEn: 'תיאור באנגלית',
    colRecipes: 'מתכונים באוסף', colEmpty: 'האוסף ריק. אפשר להוסיף מתכונים מהחיפוש למטה.', addRecipes: 'הוספת מתכונים', findRecipe: 'חיפוש מתכון לפי שם',
    moveUp: 'הזזה למעלה', moveDown: 'הזזה למטה', remove: 'הסרה', addToCollection: 'הוספה לאוסף',
    enrichTitle: 'השלמה עם AI', enrichHelp: 'משלים זמנים, מנות, קטגוריות, תגיות ותרגום לאנגלית, ומפרק שלבים. הטקסט בעברית נשמר.',
    enrichScope: 'אילו מתכונים', enrichOnlyMissing: 'רק מתכונים בלי אנגלית', enrichGo: 'השלמה', enrichNoAi: 'צריך להגדיר מפתח AI (ANTHROPIC_API_KEY) כדי להשתמש בזה.',
    progress: (i, n) => `${i} מתוך ${n}`, doneCount: (ok, fail) => `הושלמו ${ok}${fail ? `, נכשלו ${fail}` : ''}`, nothingToDo: 'אין מתכונים מתאימים',
    siteImport: 'ייבוא אתר שלם', siteImportHelp: 'מחפש מתכונים בדפים של אותו אתר (עד 50 דפים). אתרים שבנויים כולם ב-JavaScript לא נתמכים.',
    siteUrl: 'כתובת האתר', findRecipes: 'חיפוש מתכונים', foundN: (n) => `נמצאו ${n} דפים`, noPagesFound: 'לא נמצאו דפי מתכונים באתר',
    structured: 'נתונים מובנים', needsAi: 'דרוש AI', batchTags: 'תגיות לכל המתכונים (מופרדות בפסיק)', noCollection: 'בלי אוסף', orNewCollection: 'או שם לאוסף חדש',
    importSelected: 'ייבוא המסומנים',
    ingredients: 'מצרכים', steps: 'אופן ההכנה', cook: 'מצב בישול', keepAwake: 'מסך דולק', awakeOn: 'המסך יישאר דולק', awakeOff: 'המסך יכבה כרגיל', awakeNA: 'הדפדפן לא תומך בהשארת המסך דולק',
    share: 'קישור', copied: 'הקישור הועתק', source: 'מקור', stepOf: (a, b) => `שלב ${a} מתוך ${b}`,
    prev: 'הקודם', next: 'הבא', done: 'סיימתי', startTimer: 'טיימר', timerDone: 'הטיימר הסתיים!', youNeed: 'צריך לשלב הזה',
    bonAppetit: 'בתיאבון!', backToRecipe: 'חזרה למתכון',
    onlyIn: (l) => `המתכון זמין כרגע רק ב${l}.`, langName: { he: 'עברית', en: 'אנגלית' },
    edit: 'עריכה', del: 'מחיקה', confirmDel: 'למחוק את המתכון? אין דרך חזרה.', deleted: 'המתכון נמחק', saved: 'נשמר',
    aiTools: 'כלי AI', aiTranslate: (l) => `תרגום ל${l}`, aiSteps: 'פירוק לשלבים', aiCover: 'איור שער', aiWorking: 'ה-AI עובד על זה…',
    aiReview: 'ה-AI הציע שינויים. בדקו ושמרו.', aiFailed: 'ה-AI לא הצליח הפעם', tier: 'מודל', tierFree: 'חינמי', tierPremium: 'פרימיום', perRecipe: 'מחיר משוער למתכון', perImage: 'לתמונה', estimate: (cost, n) => `הערכה: ${cost} ל-${n} מתכונים`,
    mediaAi: 'תמונות AI (Gemini)', mediaStock: 'חיפוש תמונות (Unsplash)',
    bulkMedia: 'תמונות לכל המתכונים', bulkMediaHelp: 'יוצר תמונה ראשית לכמה מתכונים בבת אחת. בסוף בוחרים מה לשמור.', bmOnlyMissing: 'רק איפה שחסרה תמונה', bmSlots: 'מה למלא',
    bmSource: 'מקור', bmPick: 'בחרו מודל או פלטפורמה…', bmPickFirst: 'בחרו מקור ולפחות סוג תמונה אחד', bmRun: 'יצירה', bmStop: 'עצירה', bmFound: (n) => `${n} תמונות מוכנות לבדיקה`, bmSave: 'שמירת המסומנות',
    details: 'פרטים', unchangedN: (n) => `${n} שורות ללא שינוי`, noChanges: 'אין שינויים',
    getMedia: 'תמונות למתכון', mediaAuto: 'יצירה עם AI', mediaSearch: 'חיפוש תמונה', mediaNext: 'אחרת', mediaFile: 'מקובץ', mediaUrl: 'מקישור', mediaLoad: 'טעינה', mediaGo: 'צור', mediaPickModel: 'בחרו קודם מודל או פלטפורמה', mediaSearchGo: 'חפש', mediaNone: 'אין עוד תוצאות',
    slotImage: 'תמונה ראשית', slotBg: 'רקע', photosBy: 'צילומים', onUnsplash: 'ב-Unsplash',
    saveCover: 'שמירת האיור', discard: 'ביטול', score: 'ציון', scoreSet: 'הציון עודכן',
    import: 'ייבוא', importTitle: 'ייבוא מתכון', importUrl: 'קישור למתכון', importUrlPh: 'https://…', importText: 'או הדביקו טקסט של מתכון',
    importGo: 'ייבוא עם AI', importNoUrlDemo: 'בדמו אין גישה לאינטרנט. הדביקו את טקסט המתכון במקום.',
    newRecipe: 'מתכון חדש', editRecipe: 'עריכת מתכון', titleHe: 'שם (עברית)', titleEn: 'שם (אנגלית)', summaryHe: 'תקציר (עברית)', summaryEn: 'תקציר (אנגלית)',
    ingHe: 'מצרכים, שורה לכל מצרך (עברית)', ingEn: 'מצרכים (אנגלית)', stepsHe: 'שלבים, שורה לכל שלב (עברית)', stepsEn: 'שלבים (אנגלית)',
    ingHelp: 'שורה שמתחילה ב-# היא כותרת של קבוצה. הכמות והיחידה מזוהות לבד: "2 כוסות קמח".',
    cuisine: 'מטבח', course: 'ארוחה', main: 'מרכיבים עיקריים', diet: 'תזונה', prep: 'הכנה (דק׳)', cookTime: 'בישול (דק׳)', total: 'סה״כ (דק׳)',
    sourceUrl: 'קישור למקור', advanced: 'JSON מתקדם', save: 'שמירה', cancel: 'ביטול', invalid: 'יש לתקן:', mismatch: 'מספר השורות בעברית ובאנגלית שונה. נשמור לפי השורות בעברית.',
    admin: 'ניהול', account: 'חשבון', home: 'בית', signIn: 'התחברות עם Google', signOut: 'התנתקות', signedInAs: 'מחובר/ת בתור',
    roleAdmin: 'מנהל/ת', roleViewer: 'צופה', roleGuest: 'אורח/ת', viewerNote: 'צופים יכולים לחפש ולקרוא. עריכה ו-AI שמורים למנהלים.',
    language: 'שפה', installApp: 'התקנת האפליקציה', installIos: 'באייפון: לחצו על "שיתוף" ואז "הוספה למסך הבית".', installed: 'האפליקציה מותקנת',
    keepAwakeDefault: 'להשאיר את המסך דולק בכל מתכון', offlineReady: 'מוכן לשימוש גם בלי אינטרנט',
    aiStatus: 'מנוע ה-AI', aiFree: 'מודל חינמי (לכולם, גיבוי)', aiPremium: 'מודל פרימיום (מנהלים)', aiRules: 'חוקים מקומיים (תמיד זמין)', configured: 'מוגדר', notConfigured: 'לא מוגדר',
    publicAi: 'צופים', viewersRulesOnly: 'חיפוש חכם מקומי בלבד, בלי מודלים', adminSignIn: 'כניסת מנהלים', adminSignInHelp: 'נשלח קוד חד-פעמי למייל שלך. רק כתובות ברשימת המנהלים יכולות להיכנס.', sessionExpired: 'פג תוקף הכניסה. צריך להיכנס שוב כדי לשמור.', signInAgain: 'כניסה מחדש', notAdmin: 'הכתובת הזו לא ברשימת המנהלים.', draftRestored: 'הטיוטה שלך שוחזרה', suggestCollections: 'הצעת אוספים עם AI', accept: 'הוספה', reindex: 'בניית אינדקס מחדש', reindexed: 'האינדקס נבנה מחדש',
    exportData: 'העתקת הנתונים (JSON)', resetDemo: 'איפוס נתוני הדמו', demoBanner: 'דמו חי: הנתונים נשמרים רק בדפדפן שלך.', demoRole: 'צפייה בתור',
    loading: 'טוען…', offline: 'אין חיבור. מוצגים מתכונים שמורים.', error: 'משהו השתבש',
    engineRules: 'חוקים', engineFree: 'AI חינמי', enginePremium: 'AI פרימיום',
    adminsOnly: 'העמוד הזה למנהלים בלבד.', aiPolish: (l) => `ליטוש ה${l}`, any: 'הכל', app: 'אפליקציה', applyJson: 'החלת JSON', askAi: 'לשאול את ה-AI',
    back: 'חזרה', close: 'סגירה', more: 'עוד', confirmDelCol: 'למחוק את האוסף? המתכונים עצמם יישארו.', copiedData: 'הנתונים הועתקו', data: 'נתונים', defaultTier: 'מודל ברירת מחדל',
    googleBlocked: 'לא הצלחנו לטעון את ההתחברות של Google.', guestNote: 'אפשר לחפש ולקרוא בלי להתחבר. מנהלים נכנסים עם קוד חד-פעמי למייל.', importEmpty: 'הדביקו קישור או טקסט.',
    importIntro: 'קישור לאתר מתכונים או טקסט חופשי, וה-AI יסדר את המתכון בעברית ובאנגלית, עם שלבים, טיימרים וסיווג.', importTextPh: 'הדביקו כאן מתכון: מצרכים, הוראות, הכל…',
    installHint: 'בדפדפן הנייד אפשר להוסיף את האתר למסך הבית ולהשתמש בו כמו באפליקציה.', keepAwakeHelp: 'במצב בישול המסך תמיד נשאר דולק. כאן אפשר להפעיל את זה גם בקריאת מתכון רגילה.',
    maxTime: 'זמן כולל', noCollections: 'עדיין אין אוספים.', notFound: 'המתכון לא נמצא', or: 'או', refresh: 'רענון', removeImage: 'הסרת התמונה',
    resetDemoConfirm: 'למחוק את כל השינויים שעשית בדמו?', settings: 'הגדרות', showResults: (n) => `הצגת ${n} מתכונים`, updateReady: 'יש גרסה חדשה.', welcome: 'ברוכים הבאים!',
    tabEdit: 'עריכה', tabAi: 'AI', tabStats: 'סטטיסטיקה ומידע', adminSections: 'אזורי ניהול',
    contentStats: 'תוכן', statRecipes: 'מתכונים', statNoImage: 'בלי תמונה', statNoEnglish: 'בלי אנגלית', statUnrated: 'בלי דירוג',
    system: 'מערכת', sysVersion: 'גרסה', sysStorage: 'אחסון', sysUptime: 'פעיל מאז', sysMemory: 'זיכרון', sysRequests: 'בקשות מאז ההפעלה', sysErrors: 'שגיאות מאז ההפעלה',
    usage7: 'שימוש ב-7 הימים האחרונים', usageViews: 'צפיות במתכונים (בקירוב)', usageAi: 'קריאות AI', usageMedia: 'תמונות', usageEdits: 'שינויים', usageErrors: 'שגיאות', usageCost: 'עלות משוערת',
    eventLog: 'יומן אירועים', logsHelp: 'האירועים נשמרים באחסון, קובץ לכל יום. צפייה נספרת רק כשהבקשה מגיעה לשרת (לא מהמטמון).', logsAll: 'הכל', logsEmpty: 'אין אירועים',
    colTime: 'שעה', colWho: 'מי', colAction: 'פעולה', colResource: 'משאב', colModel: 'רמה / מודל', colTokens: 'טוקנים (קלט → פלט)', colCost: 'עלות', colDuration: 'משך',
    installTitle: 'להתקין את ספר המתכונים?', installPitch: 'פתיחה מהירה ממסך הבית, וזה עובד גם בלי אינטרנט.', installNow: 'התקנה', notNow: 'לא עכשיו',
  },
  en: {
    dir: 'ltr',
    siteName: 'Cookbook',
    tagline: 'Recipes worth keeping, Hebrew first',
    heroTitle: 'What are we cooking today?',
    searchPh: 'Search a recipe, ingredient or cuisine…',
    smart: 'Smart search',
    smartHint: 'Write it like you’d say it: "quick vegetarian dinner without cheese"',
    understood: 'Understood:',
    clear: 'Clear',
    results: (n) => (n === 1 ? '1 recipe' : `${n} recipes`),
    noResults: 'No recipe like that yet. Try another word or remove a filter.',
    filters: 'Filters',
    sort: 'Sort',
    sortRelevance: 'Best match', sortScore: 'Most loved', sortTime: 'Quickest', sortNew: 'Newest',
    quickEasy: 'Easy', quick30: 'Under 30 min', collections: 'Collections', allRecipes: 'All recipes',
    min: 'min', hr: 'hr', servings: 'servings', effort: 'Effort',
    fewerServings: 'Fewer servings', moreServings: 'More servings', stepN: (n) => `Step ${n}`, navPrimary: 'Primary',
    tags: 'Tags', tagsHe: 'Hebrew tags (comma-separated)', tagsEn: 'English tags (comma-separated)', manageTags: 'Manage tags', siteTexts: 'Site texts', textsSearch: 'Search a text, e.g. as it appears on the site', siteTextsHelp: 'Every text on the site, in Hebrew and English. Empty = the built-in text (shown in grey). {1}, {2} are replaced by a number or name.', noTags: 'No tags yet',
    tagsHelp: 'Renaming to a tag that already exists merges them. Deleting removes the tag from every recipe.', rename: 'Rename',
    tagsUpdated: (n) => `Updated ${n} recipes`, confirmDelTag: (tag, n) => `Remove the tag "${tag}" from ${n} recipes?`,
    newCollection: 'New collection', editCollection: 'Edit collection', colTitleHe: 'Hebrew name', colTitleEn: 'English name', colDescHe: 'Hebrew description', colDescEn: 'English description',
    colRecipes: 'Recipes in this collection', colEmpty: 'This collection is empty. Add recipes from the search below.', addRecipes: 'Add recipes', findRecipe: 'Find a recipe by name',
    moveUp: 'Move up', moveDown: 'Move down', remove: 'Remove', addToCollection: 'Add to collection',
    enrichTitle: 'Enrich with AI', enrichHelp: 'Fills in times, servings, categories, tags and English, and splits steps. Hebrew text is kept.',
    enrichScope: 'Which recipes', enrichOnlyMissing: 'Only recipes without English', enrichGo: 'Enrich', enrichNoAi: 'Set an AI key (ANTHROPIC_API_KEY) to use this.',
    progress: (i, n) => `${i} of ${n}`, doneCount: (ok, fail) => `${ok} done${fail ? `, ${fail} failed` : ''}`, nothingToDo: 'No matching recipes',
    siteImport: 'Import a whole site', siteImportHelp: 'Looks for recipes on pages of the same site (up to 50 pages). Sites built entirely in JavaScript are not supported.',
    siteUrl: 'Site address', findRecipes: 'Find recipes', foundN: (n) => `Found ${n} pages`, noPagesFound: 'No recipe pages found on this site',
    structured: 'Structured data', needsAi: 'Needs AI', batchTags: 'Tags for every recipe (comma-separated)', noCollection: 'No collection', orNewCollection: 'Or a new collection name',
    importSelected: 'Import selected',
    ingredients: 'Ingredients', steps: 'Method', cook: 'Cook mode', keepAwake: 'Screen on', awakeOn: 'Screen will stay on', awakeOff: 'Screen sleeps normally', awakeNA: 'This browser can’t keep the screen on',
    share: 'Link', copied: 'Link copied', source: 'Source', stepOf: (a, b) => `Step ${a} of ${b}`,
    prev: 'Back', next: 'Next', done: 'Done', startTimer: 'Timer', timerDone: 'Timer’s up!', youNeed: 'For this step',
    bonAppetit: 'Bon appétit!', backToRecipe: 'Back to recipe',
    onlyIn: (l) => `This recipe is only available in ${l} for now.`, langName: { he: 'Hebrew', en: 'English' },
    edit: 'Edit', del: 'Delete', confirmDel: 'Delete this recipe? This can’t be undone.', deleted: 'Recipe deleted', saved: 'Saved',
    aiTools: 'AI tools', aiTranslate: (l) => `Translate to ${l}`, aiSteps: 'Break into steps', aiCover: 'Cover illustration', aiWorking: 'AI is on it…',
    aiReview: 'AI suggested changes. Review and save.', aiFailed: 'AI couldn’t do it this time', tier: 'Model', tierFree: 'Free', tierPremium: 'Premium', perRecipe: 'Estimated price per recipe', perImage: 'per image', estimate: (cost, n) => `Estimate: ${cost} for ${n} recipes`,
    mediaAi: 'AI images (Gemini)', mediaStock: 'Photo search (Unsplash)',
    bulkMedia: 'Images for all recipes', bulkMediaHelp: 'Creates a main image for many recipes at once. You pick what to keep at the end.', bmOnlyMissing: 'Only where an image is missing', bmSlots: 'What to fill',
    bmSource: 'Source', bmPick: 'Pick a model or platform…', bmPickFirst: 'Pick a source and at least one image type', bmRun: 'Create', bmStop: 'Stop', bmFound: (n) => `${n} images ready to review`, bmSave: 'Save selected',
    details: 'Details', unchangedN: (n) => `${n} unchanged lines`, noChanges: 'No changes',
    getMedia: 'Get media', mediaAuto: 'Create with AI', mediaSearch: 'Search photos', mediaNext: 'Next', mediaFile: 'From file', mediaUrl: 'From URL', mediaLoad: 'Load', mediaGo: 'Create', mediaPickModel: 'Pick a model or platform first', mediaSearchGo: 'Search', mediaNone: 'No more results',
    slotImage: 'Main image', slotBg: 'Background', photosBy: 'Photos', onUnsplash: 'on Unsplash',
    saveCover: 'Save illustration', discard: 'Discard', score: 'Score', scoreSet: 'Score updated',
    import: 'Import', importTitle: 'Import a recipe', importUrl: 'Recipe link', importUrlPh: 'https://…', importText: 'or paste recipe text',
    importGo: 'Import with AI', importNoUrlDemo: 'The demo has no internet access. Paste the recipe text instead.',
    newRecipe: 'New recipe', editRecipe: 'Edit recipe', titleHe: 'Title (Hebrew)', titleEn: 'Title (English)', summaryHe: 'Summary (Hebrew)', summaryEn: 'Summary (English)',
    ingHe: 'Ingredients, one per line (Hebrew)', ingEn: 'Ingredients (English)', stepsHe: 'Steps, one per line (Hebrew)', stepsEn: 'Steps (English)',
    ingHelp: 'A line starting with # is a section title. Quantity and unit are detected: "2 cups flour".',
    cuisine: 'Cuisine', course: 'Course', main: 'Main ingredients', diet: 'Diet', prep: 'Prep (min)', cookTime: 'Cook (min)', total: 'Total (min)',
    sourceUrl: 'Source link', advanced: 'Advanced JSON', save: 'Save', cancel: 'Cancel', invalid: 'Please fix:', mismatch: 'Hebrew and English line counts differ. Hebrew lines win.',
    admin: 'Admin', account: 'Account', home: 'Home', signIn: 'Sign in with Google', signOut: 'Sign out', signedInAs: 'Signed in as',
    roleAdmin: 'Admin', roleViewer: 'Viewer', roleGuest: 'Guest', viewerNote: 'Viewers can search and read. Editing and AI are for admins.',
    language: 'Language', installApp: 'Install the app', installIos: 'On iPhone: tap Share, then "Add to Home Screen".', installed: 'App installed',
    keepAwakeDefault: 'Keep the screen on for every recipe', offlineReady: 'Works offline too',
    aiStatus: 'AI engine', aiFree: 'Free model (everyone, fallback)', aiPremium: 'Premium model (admins)', aiRules: 'Local rules (always on)', configured: 'configured', notConfigured: 'not configured',
    publicAi: 'Viewers', viewersRulesOnly: 'Local smart search only, no models', adminSignIn: 'Admin sign-in', adminSignInHelp: 'We’ll email you a one-time code. Only addresses on the admin list can get in.', sessionExpired: 'Your sign-in expired. Sign in again to save.', signInAgain: 'Sign in again', notAdmin: 'This address is not on the admin list.', draftRestored: 'Your draft was restored', suggestCollections: 'Suggest collections with AI', accept: 'Add', reindex: 'Rebuild index', reindexed: 'Index rebuilt',
    exportData: 'Copy data (JSON)', resetDemo: 'Reset demo data', demoBanner: 'Live demo: data is stored only in your browser.', demoRole: 'View as',
    loading: 'Loading…', offline: 'You’re offline. Showing saved recipes.', error: 'Something went wrong',
    engineRules: 'rules', engineFree: 'free AI', enginePremium: 'premium AI',
    adminsOnly: 'This page is for admins only.', aiPolish: (l) => `Polish the ${l}`, any: 'Any', app: 'App', applyJson: 'Apply JSON', askAi: 'Ask the AI',
    back: 'Back', close: 'Close', more: 'More', confirmDelCol: 'Delete this collection? Its recipes stay.', copiedData: 'Data copied', data: 'Data', defaultTier: 'Default model',
    googleBlocked: 'Couldn’t load Google sign-in.', guestNote: 'Search and read without signing in. Admins sign in with a one-time code sent to their email.', importEmpty: 'Paste a link or some text.',
    importIntro: 'A recipe link or free text: the AI turns it into a clean Hebrew + English recipe with steps, timers and tags.', importTextPh: 'Paste a recipe here: ingredients, method, everything…',
    installHint: 'Add this site to your home screen to use it like an app.', keepAwakeHelp: 'Cook mode always keeps the screen on. Turn this on to keep it on while reading recipes too.',
    maxTime: 'Total time', noCollections: 'No collections yet.', notFound: 'Recipe not found', or: 'or', refresh: 'Refresh', removeImage: 'Remove image',
    resetDemoConfirm: 'Discard every change you made in the demo?', settings: 'Settings', showResults: (n) => `Show ${n} recipes`, updateReady: 'A new version is ready.', welcome: 'Welcome!',
    tabEdit: 'Edit', tabAi: 'AI', tabStats: 'Stats & info', adminSections: 'Admin sections',
    contentStats: 'Content', statRecipes: 'Recipes', statNoImage: 'No image', statNoEnglish: 'No English', statUnrated: 'Unrated',
    system: 'System', sysVersion: 'Version', sysStorage: 'Storage', sysUptime: 'Up since', sysMemory: 'Memory', sysRequests: 'Requests since start', sysErrors: 'Errors since start',
    usage7: 'Usage, last 7 days', usageViews: 'Recipe views (approx.)', usageAi: 'AI calls', usageMedia: 'Images', usageEdits: 'Changes', usageErrors: 'Errors', usageCost: 'Estimated cost',
    eventLog: 'Event log', logsHelp: 'Events are kept in storage, one file per day. A view counts only when the request reaches the server (not a cached copy).', logsAll: 'All', logsEmpty: 'No events',
    colTime: 'Time', colWho: 'Who', colAction: 'Action', colResource: 'Resource', colModel: 'Tier / model', colTokens: 'Tokens (in → out)', colCost: 'Cost', colDuration: 'Duration',
    installTitle: 'Install the cookbook?', installPitch: 'Opens fast from your home screen, and works offline.', installNow: 'Install', notNow: 'Not now',
  },
};

let lang = 'he';
let texts = {};
export const setTexts = (o) => { texts = o || {}; };
export const textKeys = () => Object.keys(DICT.he).filter((k) => k !== 'dir' && ['string', 'function'].includes(typeof DICT.he[k]));
export const defaultText = (l, key) => { const v = DICT[l][key]; return typeof v === 'function' ? v('{1}', '{2}', '{3}') : v; };
export const LANG_LIST = Object.keys(DICT);
export function getLang() { return lang; }
export function setLang(l) {
  lang = DICT[l] ? l : 'he';
  document.documentElement.lang = lang;
  document.documentElement.dir = DICT[lang].dir;
  try { localStorage.setItem('cb.lang', lang); } catch { /* private mode */ }
}
export function initLang() {
  let l = null;
  try { l = localStorage.getItem('cb.lang'); } catch { /* ignore */ }
  setLang(l || 'he'); // Hebrew-native: default he regardless of browser locale
}
export function t(key, ...args) {
  const o = texts[lang]?.[key];
  if (o) return o.replace(/\{(\d)\}/g, (_, i) => args[i - 1] ?? '');
  const v = DICT[lang][key] ?? DICT.he[key] ?? key;
  return typeof v === 'function' ? v(...args) : v;
}
export const otherLang = () => (lang === 'he' ? 'en' : 'he');

export function fmtMinutes(m) {
  if (m == null) return '';
  if (m < 60) return `${m} ${t('min')}`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}:${String(r).padStart(2, '0')} ${t('hr')}` : `${h} ${t('hr')}`;
}
export function fmtClock(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

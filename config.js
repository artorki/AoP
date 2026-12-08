// پیکربندی اتصال به بک‌اند Google Apps Script و تنظیمات موتور ساخت استوری
export const APP_CONFIG = {
  // آدرس Web App منتشرشده در Google Apps Script را اینجا قرار دهید:
  // مثال: "https://script.google.com/macros/s/AKfycb.../exec"
  WEB_APP_URL: "",

  // مسیر فایل محلی جایگزین در صورت نبود یا خطای اتصال به API
  FALLBACK_DATA_URL: "./data/poems.json",

  // کلید ذخیره توکن مدیر در localStorage مرورگر
  ADMIN_TOKEN_STORAGE_KEY: "persian_poems_admin_token",

  // تنظیمات دقیق قالب استوری (کالیبره‌شده مطابق تصاویر مرجع 1080x1920)
  STORY: {
    width: 1080,
    height: 1920,
    backgroundColor: "#000000",
    textColor: "#808080",
    fontFamily: "Gramophone Grunge",
    basePoemFontSize: 48, // سایز پایه متن شعر (کالیبره‌شده دقیق با عرض متن در تصاویر مرجع)
    minPoemFontSize: 34,  // حداقل سایز هنگام بلند بودن یک مصرع پیش از شکستن خط
    poetSizeRatio: 0.5,   // نسبت دقیق سایز نام شاعر به متن شعر (4 به 8 = 0.5)
    maxTextWidth: 880,    // عرض امن متن داخل کادر 1080px (حاشیه 100px از هر طرف)
    lineHeightRatio: 1.22, // فاصله بین مصرع‌های شعر (مطابق فاصله عمودی مرجع)
    wrapLineHeightRatio: 1.15, // فاصله خطوط شکسته داخل یک مصرع بلند
    poetGapRatio: 0.85,   // فاصله اضافه بین آخرین مصرع و نام شاعر (نسبت به سایز شعر)
  },
};

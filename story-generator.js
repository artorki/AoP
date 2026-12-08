import { APP_CONFIG } from "./config.js";

let fontLoadPromise = null;

/**
 * Ensures the Gramophone Grunge font is fully loaded before Canvas rendering.
 */
export async function ensureStoryFontLoaded() {
  if (!fontLoadPromise) {
    const family = APP_CONFIG.STORY.fontFamily;
    const size = APP_CONFIG.STORY.basePoemFontSize;
    fontLoadPromise = Promise.all([
      document.fonts.load(`${size}px "${family}"`, "شعر فارسی"),
      document.fonts.load(`${Math.round(size * APP_CONFIG.STORY.poetSizeRatio)}px "${family}"`, "#شاعر"),
      document.fonts.ready,
    ]);
  }
  await fontLoadPromise;
}

/**
 * Wraps a single verse line into word-bounded sub-lines so it never exceeds `maxWidth`.
 */
function wrapTextLine(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) {
    return [text];
  }

  const words = text.split(/\s+/).filter(Boolean);
  const wrapped = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        wrapped.push(current);
      }
      // If a single token is still wider than maxWidth, keep it on its own line
      current = word;
    }
  }
  if (current) {
    wrapped.push(current);
  }
  return wrapped;
}

/**
 * Formats poet name like reference stories (`#نام_شاعر`), omitting `نامشخص`.
 */
function formatPoetHashtag(poet) {
  const cleaned = String(poet || "").trim();
  if (!cleaned || cleaned === "نامشخص") {
    return "";
  }
  if (cleaned.startsWith("#")) {
    return cleaned.replace(/\s+/g, "_");
  }
  return `#${cleaned.replace(/\s+/g, "_")}`;
}

/**
 * Generates a 1080x1920 PNG story matching the reference images' typography & proportions.
 * Returns `{ blob, dataUrl, filename }`.
 */
export async function generateStoryImage(poem) {
  await ensureStoryFontLoaded();

  const cfg = APP_CONFIG.STORY;
  const canvas = document.createElement("canvas");
  canvas.width = cfg.width;
  canvas.height = cfg.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("مرورگر از رسم Canvas پشتیبانی نمی‌کند.");
  }

  // 1. Solid black background
  ctx.fillStyle = cfg.backgroundColor;
  ctx.fillRect(0, 0, cfg.width, cfg.height);

  // 2. Calibrate font size down gently if a hemistich slightly exceeds safe width
  const rawLines = (poem.lines || []).map((l) => String(l || "").trim()).filter(Boolean);
  let poemFontSize = cfg.basePoemFontSize;

  while (poemFontSize > cfg.minPoemFontSize) {
    ctx.font = `${poemFontSize}px "${cfg.fontFamily}"`;
    const allFit = rawLines.every((line) => ctx.measureText(line).width <= cfg.maxTextWidth);
    if (allFit) break;
    poemFontSize -= 1;
  }

  // Exact 2:1 ratio (size 8 for poem vs size 4 for poet)
  const poetFontSize = poemFontSize * cfg.poetSizeRatio;

  // 3. Wrap any extraordinarily long line at word boundaries
  ctx.font = `${poemFontSize}px "${cfg.fontFamily}"`;
  const layoutEntries = [];
  const intraLineStep = poemFontSize * cfg.wrapLineHeightRatio;
  const verseLineStep = poemFontSize * cfg.lineHeightRatio;

  rawLines.forEach((verseLine, verseIdx) => {
    const subLines = wrapTextLine(ctx, verseLine, cfg.maxTextWidth);
    subLines.forEach((sub, subIdx) => {
      layoutEntries.push({
        text: sub,
        fontSize: poemFontSize,
        stepBefore:
          layoutEntries.length === 0
            ? 0
            : subIdx === 0
              ? verseLineStep
              : intraLineStep,
      });
    });
  });

  // 4. Add poet line below poem with clearly larger vertical gap
  const poetLabel = formatPoetHashtag(poem.poet);
  if (poetLabel && layoutEntries.length > 0) {
    const poetGapStep = poemFontSize * cfg.lineHeightRatio + poemFontSize * cfg.poetGapRatio;
    layoutEntries.push({
      text: poetLabel,
      fontSize: poetFontSize,
      stepBefore: poetGapStep,
    });
  } else if (poetLabel) {
    layoutEntries.push({
      text: poetLabel,
      fontSize: poetFontSize,
      stepBefore: 0,
    });
  }

  // 5. Compute vertical positions so entire block is centered on 1080x1920
  let relativeY = 0;
  for (const item of layoutEntries) {
    relativeY += item.stepBefore;
    item.relativeY = relativeY;
  }

  const firstHalf = layoutEntries[0] ? layoutEntries[0].fontSize * 0.5 : 0;
  const lastHalf = layoutEntries.length ? layoutEntries[layoutEntries.length - 1].fontSize * 0.5 : 0;
  const totalVisualHeight = relativeY + firstHalf + lastHalf;
  const startCenterY = (cfg.height - totalVisualHeight) / 2 + firstHalf;

  // 6. Draw centered RTL text in #808080
  ctx.fillStyle = cfg.textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "rtl";

  const centerX = cfg.width / 2;
  for (const item of layoutEntries) {
    ctx.font = `${item.fontSize}px "${cfg.fontFamily}"`;
    ctx.fillText(item.text, centerX, startCenterY + item.relativeY);
  }

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error("تولید فایل PNG ناموفق بود."));
    }, "image/png");
  });

  const safePoet = (poem.poet || "poem").replace(/[^\u0600-\u06ffa-zA-Z0-9_-]+/g, "_");
  const filename = `story_${poem.id || "new"}_${safePoet}.png`;
  const dataUrl = URL.createObjectURL(blob);

  return { blob, dataUrl, filename };
}

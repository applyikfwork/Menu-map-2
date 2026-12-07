import QRCode from 'qrcode';
import {
  Restaurant,
  MenuCategory,
  MenuItem,
  RestaurantAnnouncement,
  OpeningHours,
} from '../types/database';
import { getSmartDishImage } from './dishImageRegistry';

export interface GeneratedMenuPage {
  id: string;
  url: string;
  label: string;
  type: 'cover' | 'menu_sheet';
}

export interface GeneratedMenuSuite {
  coverUrl: string;
  sheetUrls: string[];
  allPages: GeneratedMenuPage[];
}

export interface GenerateMenuImagesInput {
  restaurant: Restaurant;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  activeAnnouncement?: RestaurantAnnouncement | null;
}

const SHEET_W = 1080;
const SHEET_H = 1440;
const CHALK_BG = '#18191C';
const CHALK_ACCENT = '#EA6A2A';
const CHALK_CREAM = '#F7F4EE';
const CHALK_MUTED = '#B5B0A8';

// In-memory cache so re-opening modal or switching tabs is instantaneous
const menuSuiteCache = new Map<string, GeneratedMenuSuite>();

// ----------------------------------------------------------------------------
// Deterministic PRNG & Typography Helpers
// ----------------------------------------------------------------------------
function seededRandom(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number = 2
): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Ellipsis if truncated
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last + '...').width > maxWidth && last.length > 3) {
      last = last.slice(0, -1);
    }
    if (clean.length > lines.join(' ').length + 2) {
      lines[maxLines - 1] = last.trimEnd() + '…';
    }
  }
  return lines;
}

function formatHoursText(hours?: OpeningHours): string {
  if (!hours || typeof hours !== 'object') return '10:30 AM – 10:30 PM';
  const entry = hours.monday || hours.tuesday || Object.values(hours)[0];
  if (!entry || !entry.open || !entry.close) return '10:30 AM – 10:30 PM';
  return `${entry.open} – ${entry.close}`;
}

function resolveCategoryTitle(
  categoryId: string | undefined,
  dishName: string,
  categoryMap: Map<string, string>
): string {
  if (categoryId && categoryMap.has(categoryId)) {
    const mapped = categoryMap.get(categoryId)!;
    if (mapped && !/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(mapped)) {
      return mapped;
    }
  }
  const lower = dishName.toLowerCase();
  if (/momo|dimsum|bao|spring roll|tikka|chaap|kebab|nacho|fries/i.test(lower)) return 'Appetizers & Starters';
  if (/pizza|pasta|burger|sandwich|wrap|roll/i.test(lower)) return 'Cafes & Classics';
  if (/coffee|chai|tea|shake|mojito|cooler|smoothie|lassi|drink/i.test(lower)) return 'Beverages & Shakes';
  if (/waffle|brownie|cake|pastry|dessert|sundae|gulab|ice cream/i.test(lower)) return 'Desserts & Bakes';
  if (/dal|paneer|chicken|mutton|biryani|thali|curry|naan|roti/i.test(lower)) return 'Main Course';
  return 'House Specialties';
}

// ----------------------------------------------------------------------------
// CORS-Safe Image Loader (Never Taints Canvas)
// ----------------------------------------------------------------------------
function loadCorsSafeImage(src?: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (res: HTMLImageElement | null) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(res);
      }
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

async function loadFoodPhotoWithFallback(
  primarySrc: string | undefined,
  dishName: string,
  category?: string
): Promise<HTMLImageElement | null> {
  const smartFallback = getSmartDishImage(dishName, category, primarySrc);
  const candidates = Array.from(
    new Set([primarySrc, smartFallback, getSmartDishImage(dishName, category)].filter(Boolean))
  ) as string[];

  for (const url of candidates) {
    const img = await loadCorsSafeImage(url);
    if (img) return img;
  }
  return null;
}

// ----------------------------------------------------------------------------
// Shared Chalkboard Surface & Vector Doodle Painters
// ----------------------------------------------------------------------------
function paintChalkboardBackdrop(ctx: CanvasRenderingContext2D, seedKey: string) {
  const rand = seededRandom(seedKey);

  // Base dark slate
  ctx.fillStyle = CHALK_BG;
  ctx.fillRect(0, 0, SHEET_W, SHEET_H);

  // Soft radial lighting
  const rad = ctx.createRadialGradient(SHEET_W * 0.5, SHEET_H * 0.4, 80, SHEET_W * 0.5, SHEET_H * 0.5, 920);
  rad.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
  rad.addColorStop(0.6, 'rgba(255, 255, 255, 0.01)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, SHEET_W, SHEET_H);

  // Subtle chalk smudge grain
  for (let i = 0; i < 1100; i++) {
    const x = rand() * SHEET_W;
    const y = rand() * SHEET_H;
    const size = 0.8 + rand() * 1.8;
    const alpha = 0.015 + rand() * 0.038;
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
    ctx.fillRect(x, y, size, size);
  }
}

function drawOrangeChalkRule(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, thickness = 4) {
  ctx.save();
  ctx.strokeStyle = CHALK_ACCENT;
  ctx.lineCap = 'round';
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();

  // Subtle chalk highlight stroke
  ctx.strokeStyle = 'rgba(255, 200, 155, 0.28)';
  ctx.lineWidth = Math.max(1, thickness * 0.35);
  ctx.beginPath();
  ctx.moveTo(x1 + 6, y - 1);
  ctx.lineTo(x2 - 6, y - 1);
  ctx.stroke();
  ctx.restore();
}

function drawChalkCrossedUtensils(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = CHALK_CREAM;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';

  // Knife / Spoon diagonal 1
  ctx.save();
  ctx.rotate(Math.PI / 4);
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.55);
  ctx.lineTo(0, size * 0.55);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -size * 0.36, size * 0.12, size * 0.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = CHALK_CREAM;
  ctx.fill();
  ctx.restore();

  // Fork diagonal 2
  ctx.save();
  ctx.rotate(-Math.PI / 4);
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.4);
  ctx.lineTo(0, size * 0.55);
  ctx.stroke();
  [-size * 0.1, 0, size * 0.1].forEach((tx) => {
    ctx.beginPath();
    ctx.moveTo(tx, -size * 0.56);
    ctx.lineTo(tx, -size * 0.34);
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.moveTo(-size * 0.1, -size * 0.34);
  ctx.lineTo(size * 0.1, -size * 0.34);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawChalkLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  angleRad: number,
  color = 'rgba(247,244,238,0.65)'
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Leaf silhouette
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.quadraticCurveTo(-24, 2, 0, -28);
  ctx.quadraticCurveTo(24, 2, 0, 26);
  ctx.stroke();

  // Central vein + ribs
  ctx.beginPath();
  ctx.moveTo(0, 32);
  ctx.lineTo(0, -22);
  ctx.moveTo(0, 8);
  ctx.lineTo(-10, -2);
  ctx.moveTo(0, 2);
  ctx.lineTo(10, -8);
  ctx.moveTo(0, -6);
  ctx.lineTo(-7, -14);
  ctx.stroke();
  ctx.restore();
}

function drawBottomCulinaryDoodles(ctx: CanvasRenderingContext2D) {
  ctx.save();
  const baseY = SHEET_H - 12;
  ctx.strokeStyle = 'rgba(247, 244, 238, 0.5)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Left leafy branch
  drawChalkLeaf(ctx, 88, baseY - 36, 1.45, -0.35);
  drawChalkLeaf(ctx, 148, baseY - 22, 1.0, 0.4);

  // Citrus half slice
  ctx.save();
  ctx.translate(310, baseY);
  ctx.beginPath();
  ctx.arc(0, 0, 48, Math.PI, 0);
  ctx.closePath();
  ctx.stroke();
  for (let a = 0.25; a < Math.PI - 0.2; a += 0.55) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(Math.PI + a) * 10, Math.sin(Math.PI + a) * 10);
    ctx.lineTo(Math.cos(Math.PI + a) * 40, Math.sin(Math.PI + a) * 40);
    ctx.stroke();
  }
  ctx.restore();

  // Chili pepper curve
  ctx.save();
  ctx.translate(520, baseY - 32);
  ctx.beginPath();
  ctx.moveTo(-45, 16);
  ctx.quadraticCurveTo(0, -24, 52, 8);
  ctx.quadraticCurveTo(10, 24, -45, 16);
  ctx.stroke();
  ctx.restore();

  // Herb sprig
  drawChalkLeaf(ctx, 730, baseY - 30, 1.3, 0.2);
  drawChalkLeaf(ctx, 785, baseY - 20, 0.95, 0.75);

  // Mushroom silhouette on right
  ctx.save();
  ctx.translate(970, baseY - 6);
  ctx.beginPath();
  ctx.arc(0, -34, 42, Math.PI, 0);
  ctx.quadraticCurveTo(42, -22, 14, -22);
  ctx.lineTo(14, 6);
  ctx.lineTo(-14, 6);
  ctx.lineTo(-14, -22);
  ctx.quadraticCurveTo(-42, -22, -42, -34);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawHandDrawnOrangeOval(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.save();
  ctx.strokeStyle = CHALK_ACCENT;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h / 2, w / 2 + 8, h / 2 + 5, -0.025, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawMenuMapsBrandStamp(
  ctx: CanvasRenderingContext2D,
  mmLogoImg: HTMLImageElement | null,
  anchorX: number,
  centerY: number,
  options?: { align?: 'left' | 'right'; subtitle?: string }
) {
  const align = options?.align ?? 'left';
  const subtitle = options?.subtitle ?? '0% MARKUP · MENUMAPS.IN';
  const pillW = 248;
  const pillH = 54;
  const pillX = align === 'right' ? anchorX - pillW : anchorX;
  const pillY = centerY - pillH / 2;

  ctx.save();
  roundRect(ctx, pillX, pillY, pillW, pillH, 16);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(234, 106, 42, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Logo icon tile inside pill
  const iconSize = 36;
  const iconX = pillX + 10;
  const iconY = centerY - iconSize / 2;
  ctx.save();
  roundRect(ctx, iconX, iconY, iconSize, iconSize, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.clip();
  if (mmLogoImg) {
    ctx.drawImage(mmLogoImg, iconX + 2, iconY + 2, iconSize - 4, iconSize - 4);
  } else {
    ctx.fillStyle = CHALK_ACCENT;
    ctx.beginPath();
    ctx.arc(iconX + iconSize / 2, iconY + iconSize / 2, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Wordmark: "Menu" (cream) + "Maps" (orange) + crisp caption
  const textX = iconX + iconSize + 11;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = "800 17px 'Plus Jakarta Sans', sans-serif";
  const menuW = ctx.measureText('Menu').width;
  ctx.fillStyle = CHALK_CREAM;
  ctx.fillText('Menu', textX, centerY - 8);
  ctx.fillStyle = CHALK_ACCENT;
  ctx.fillText('Maps', textX + menuW + 1, centerY - 8);

  ctx.font = "600 10.5px 'Plus Jakarta Sans', sans-serif";
  ctx.fillStyle = CHALK_MUTED;
  ctx.fillText(subtitle, textX, centerY + 11);
  ctx.restore();
}

// ----------------------------------------------------------------------------
// 1. RENDER COVER SHEET (Matches Reference Image 1)
// ----------------------------------------------------------------------------
async function renderCoverSheet(
  restaurant: Restaurant,
  menuItems: MenuItem[],
  mmLogoImg: HTMLImageElement | null,
  activeAnnouncement?: RestaurantAnnouncement | null
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_W;
  canvas.height = SHEET_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  paintChalkboardBackdrop(ctx, `cover_${restaurant.id}`);

  // 1. Top Brand Crest Bar (Logo + Name flanked by Orange Rules)
  const logoImg = await loadCorsSafeImage(restaurant.logo_url);
  const topY = 92;

  ctx.save();
  ctx.font = "700 22px 'Plus Jakarta Sans', sans-serif";
  const brandLabel = restaurant.name.toUpperCase();
  const textWidth = Math.min(ctx.measureText(brandLabel).width, 480);
  const emblemW = 48;
  const totalBrandW = textWidth + emblemW + 16;
  const sideGap = (SHEET_W - 140 - totalBrandW) / 2;

  if (sideGap > 24) {
    drawOrangeChalkRule(ctx, 70, 70 + sideGap, topY, 4);
    drawOrangeChalkRule(ctx, SHEET_W - 70 - sideGap, SHEET_W - 70, topY, 4);
  }

  const startBrandX = (SHEET_W - totalBrandW) / 2;
  if (logoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(startBrandX + 20, topY, 22, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logoImg, startBrandX - 2, topY - 22, 44, 44);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(startBrandX + 20, topY, 22, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    drawChalkCrossedUtensils(ctx, startBrandX + 20, topY, 34);
  }

  ctx.fillStyle = CHALK_CREAM;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = "700 22px 'Plus Jakarta Sans', sans-serif";
  const displayBrand = wrapTextLines(ctx, brandLabel, 480, 1)[0] || brandLabel;
  ctx.fillText(displayBrand, startBrandX + emblemW + 10, topY);
  ctx.restore();

  // 2. Hero Chalk Headline ("FOOD MENU" + Script Subtitle)
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = "400 154px 'Bebas Neue', 'Outfit', sans-serif";
  ctx.fillStyle = CHALK_CREAM;
  ctx.fillText('FOOD MENU', SHEET_W / 2, 232);

  // Subtle chalk distress speckles across the headline
  const headlineRand = seededRandom(`chalk_hl_${restaurant.id}`);
  ctx.fillStyle = CHALK_BG;
  for (let i = 0; i < 320; i++) {
    const sx = 200 + headlineRand() * 680;
    const sy = 165 + headlineRand() * 130;
    ctx.fillRect(sx, sy, 1.5 + headlineRand() * 2.5, 1.5 + headlineRand() * 2.5);
  }

  // Script Accent ("Special Dishes" or Cafe Cuisine)
  ctx.save();
  ctx.translate(SHEET_W / 2, 312);
  ctx.rotate(-0.04);
  ctx.font = "700 72px 'Caveat', cursive";
  ctx.fillStyle = CHALK_ACCENT;
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  const subLabel =
    restaurant.cuisine_types?.[0] && restaurant.cuisine_types[0].length <= 16
      ? `${restaurant.cuisine_types[0]} & Specials`
      : 'Special Dishes';
  ctx.fillText(subLabel, 0, 0);
  ctx.restore();
  ctx.restore();

  // 3. Centerpiece Circular Plate Photo + Chalk Doodles + Orange Stamp
  const plateCx = SHEET_W / 2;
  const plateCy = 665;
  const plateRadius = 258;

  // Chalk doodles around plate
  drawChalkLeaf(ctx, 210, 775, 1.45, -0.45);
  drawChalkLeaf(ctx, 845, 445, 1.35, 0.55);

  // Curved dashed arrow on top-left pointing to plate
  ctx.save();
  ctx.strokeStyle = 'rgba(247,244,238,0.75)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(235, 440);
  ctx.quadraticCurveTo(210, 495, 250, 525);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(236, 526);
  ctx.lineTo(254, 528);
  ctx.lineTo(246, 510);
  ctx.stroke();
  ctx.restore();

  // Orange accent sparks on left
  ctx.save();
  ctx.strokeStyle = CHALK_ACCENT;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(192, 635);
  ctx.lineTo(205, 675);
  ctx.moveTo(208, 650);
  ctx.lineTo(216, 682);
  ctx.stroke();
  ctx.restore();

  // Plate Dark Rim & Soft Shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  ctx.beginPath();
  ctx.arc(plateCx, plateCy, plateRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#222428';
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(plateCx, plateCy, plateRadius - 6, 0, Math.PI * 2);
  ctx.stroke();

  // Pick spotlight dish photo or restaurant cover photo
  const spotlightDish =
    menuItems.find((i) => i.is_must_try || i.is_featured) || menuItems[0];
  const platePhotoUrl = spotlightDish
    ? getSmartDishImage(spotlightDish.name, undefined, spotlightDish.image_url)
    : restaurant.cover_image_url;
  const plateImg = await loadFoodPhotoWithFallback(
    platePhotoUrl,
    spotlightDish?.name || restaurant.name
  );

  ctx.save();
  ctx.beginPath();
  ctx.arc(plateCx, plateCy, plateRadius - 22, 0, Math.PI * 2);
  ctx.clip();
  if (plateImg) {
    // Center crop cover
    const size = (plateRadius - 22) * 2;
    const scale = Math.max(size / plateImg.width, size / plateImg.height);
    const dw = plateImg.width * scale;
    const dh = plateImg.height * scale;
    ctx.drawImage(plateImg, plateCx - dw / 2, plateCy - dh / 2, dw, dh);
  } else {
    ctx.fillStyle = '#2B2D31';
    ctx.fillRect(plateCx - plateRadius, plateCy - plateRadius, plateRadius * 2, plateRadius * 2);
  }
  ctx.restore();

  // Circular Orange Stamp Badge (Bottom-Right of Plate)
  const badgeCx = 768;
  const badgeCy = 835;
  const badgeR = 76;
  ctx.save();
  ctx.translate(badgeCx, badgeCy);
  ctx.rotate(-0.1);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(0, 0, badgeR, 0, Math.PI * 2);
  ctx.fillStyle = '#D9541E';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.stroke();

  ctx.shadowColor = 'transparent';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';

  const hasPromo =
    activeAnnouncement &&
    /(%|off|discount|deal|offer)/i.test(
      `${activeAnnouncement.badge} ${activeAnnouncement.title}`
    );

  if (hasPromo) {
    ctx.font = "800 28px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText('SPECIAL', 0, -12);
    ctx.font = "700 20px 'Caveat', cursive";
    ctx.fillText('Counter Offer', 0, 18);
  } else {
    ctx.font = "400 44px 'Bebas Neue', sans-serif";
    ctx.fillText('0% MARKUP', 0, -10);
    ctx.font = "600 18px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText(`₹${restaurant.average_cost_for_two || 400} FOR TWO`, 0, 24);
  }
  ctx.restore();

  // 4. Bottom Cafe Details Block
  const hoursText = formatHoursText(restaurant.opening_hours);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // "OPEN DAILY FROM ..."
  const openPrefix = 'OPEN DAILY FROM ';
  ctx.font = "400 34px 'Bebas Neue', sans-serif";
  const w1 = ctx.measureText(openPrefix).width;
  const w2 = ctx.measureText(hoursText.toUpperCase()).width;
  const openStartX = (SHEET_W - (w1 + w2)) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = CHALK_CREAM;
  ctx.fillText(openPrefix, openStartX, 1028);
  ctx.fillStyle = CHALK_ACCENT;
  ctx.fillText(hoursText.toUpperCase(), openStartX + w1, 1028);

  // Full Address Line
  ctx.textAlign = 'center';
  ctx.font = "500 23px 'Plus Jakarta Sans', sans-serif";
  ctx.fillStyle = '#E5E0D8';
  const fullAddr = [
    restaurant.address_line1,
    restaurant.landmark || restaurant.city_area,
    restaurant.city,
  ]
    .filter(Boolean)
    .join(', ');
  const addrLines = wrapTextLines(ctx, fullAddr, 780, 2);
  addrLines.forEach((line, idx) => {
    ctx.fillText(line, SHEET_W / 2, 1084 + idx * 32);
  });

  // Rating + Cuisines line
  const ratingY = 1084 + addrLines.length * 32 + 22;
  const ratingVal = (restaurant.rating_avg || restaurant.rating || 4.6).toFixed(1);
  const cuisinesText = (restaurant.cuisine_types || ['Cafe', 'Snacks']).slice(0, 3).join(' · ');
  ctx.font = "600 21px 'Plus Jakarta Sans', sans-serif";
  ctx.fillStyle = CHALK_ACCENT;
  ctx.fillText(`★ ${ratingVal} Rated`, SHEET_W / 2 - 140, ratingY);
  ctx.fillStyle = CHALK_MUTED;
  ctx.textAlign = 'left';
  ctx.fillText(` · ${cuisinesText}`, SHEET_W / 2 - 80, ratingY);
  ctx.restore();

  // 5. Bottom Orange Rule + Contact + Menu Maps Brand Stamp + Mini QR Code
  drawOrangeChalkRule(ctx, 84, SHEET_W - 84, 1246, 3.5);

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = "600 20px 'Plus Jakarta Sans', sans-serif";
  ctx.fillStyle = CHALK_CREAM;
  const phoneDisplay = restaurant.phone || restaurant.whatsapp_number || 'Direct Counter';
  ctx.fillText(`Call: ${phoneDisplay}`, 96, 1304, 480);

  ctx.fillStyle = CHALK_ACCENT;
  ctx.fillText(`menumaps.in/${restaurant.slug}`, 96, 1342, 480);
  ctx.restore();

  // Official Menu Maps Brand Stamp beside QR
  drawMenuMapsBrandStamp(ctx, mmLogoImg, SHEET_W - 210, 1323, {
    align: 'right',
    subtitle: 'VERIFIED · 0% MARKUP',
  });

  // Mini QR Code on Bottom Right
  try {
    const qrDataUrl = await QRCode.toDataURL(`https://menumaps.in/${restaurant.slug}`, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 140,
      color: { dark: '#18191C', light: '#FFFFFF' },
    });
    const qrImg = await loadCorsSafeImage(qrDataUrl);
    if (qrImg) {
      ctx.save();
      roundRect(ctx, SHEET_W - 186, 1272, 102, 102, 12);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.drawImage(qrImg, SHEET_W - 180, 1278, 90, 90);
      ctx.restore();
    }
  } catch {
    // skip QR on error
  }

  return canvas.toDataURL('image/png', 0.95);
}

// ----------------------------------------------------------------------------
// 2. ADAPTIVE MENU PAGINATION & BOX PACKING
// ----------------------------------------------------------------------------
interface CategoryBlock {
  title: string;
  items: MenuItem[];
}

function buildCategoryPages(
  categories: MenuCategory[],
  menuItems: MenuItem[]
): CategoryBlock[][] {
  if (menuItems.length === 0) return [[]];

  const catMap = new Map<string, string>();
  categories.forEach((c) => catMap.set(c.id, c.name));

  // Group items into clean culinary categories
  const grouped = new Map<string, MenuItem[]>();
  menuItems.forEach((item) => {
    const title = resolveCategoryTitle(item.category_id, item.name, catMap);
    if (!grouped.has(title)) grouped.set(title, []);
    grouped.get(title)!.push(item);
  });

  // Sort categories by size desc / priority and split mega-categories > 9 items cleanly
  const blocks: CategoryBlock[] = [];
  grouped.forEach((items, title) => {
    if (items.length <= 9) {
      blocks.push({ title, items });
    } else {
      for (let i = 0; i < items.length; i += 8) {
        const chunk = items.slice(i, i + 8);
        blocks.push({
          title: i === 0 ? title : `${title} (Cont.)`,
          items: chunk,
        });
      }
    }
  });

  // Paginate blocks into sheets of max ~16 items total so nothing gets cramped
  const pages: CategoryBlock[][] = [];
  let currentPage: CategoryBlock[] = [];
  let countInPage = 0;

  for (const blk of blocks) {
    if (currentPage.length > 0 && countInPage + blk.items.length > 16) {
      pages.push(currentPage);
      currentPage = [];
      countInPage = 0;
    }
    currentPage.push(blk);
    countInPage += blk.items.length;
  }
  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  return pages.slice(0, 4); // Cap at 4 crisp menu item sheets max
}

// ----------------------------------------------------------------------------
// 3. RENDER MENU ITEM SHEET (Matches Reference Image 2 + Adaptive Small Mode)
// ----------------------------------------------------------------------------
async function renderMenuSheet(
  restaurant: Restaurant,
  blocks: CategoryBlock[],
  allItems: MenuItem[],
  pageIndex: number,
  totalSheets: number,
  mmLogoImg: HTMLImageElement | null
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_W;
  canvas.height = SHEET_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  paintChalkboardBackdrop(ctx, `menu_${restaurant.id}_${pageIndex}`);

  // 1. Header ("MENU" + Orange Script Subtitle + Cafe Tag)
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = "400 132px 'Bebas Neue', sans-serif";
  ctx.fillStyle = CHALK_CREAM;
  ctx.fillText('MENU', 72, 118);

  // Subtle chalk grain over "MENU"
  const rand = seededRandom(`menu_hl_${restaurant.id}_${pageIndex}`);
  ctx.fillStyle = CHALK_BG;
  for (let i = 0; i < 160; i++) {
    ctx.fillRect(72 + rand() * 240, 62 + rand() * 110, 2, 2);
  }

  // Script overlay ("Counter Rates" / "Page X")
  ctx.save();
  ctx.translate(185, 172);
  ctx.rotate(-0.05);
  ctx.font = "700 58px 'Caveat', cursive";
  ctx.fillStyle = CHALK_ACCENT;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 8;
  ctx.fillText(totalSheets > 1 ? `Page ${pageIndex + 1}` : 'Counter Menu', 0, 0);
  ctx.restore();

  // Right Cafe Watermark + Menu Maps Brand Stamp
  ctx.textAlign = 'right';
  ctx.font = "700 20px 'Plus Jakarta Sans', sans-serif";
  ctx.fillStyle = CHALK_CREAM;
  ctx.fillText(restaurant.name.toUpperCase(), SHEET_W - 72, 78, 520);
  ctx.font = "500 15px 'Plus Jakarta Sans', sans-serif";
  ctx.fillStyle = CHALK_MUTED;
  ctx.fillText(
    `${restaurant.city_area || restaurant.city} · Counter Menu`,
    SHEET_W - 72,
    106,
    520
  );
  ctx.restore();

  drawMenuMapsBrandStamp(ctx, mmLogoImg, SHEET_W - 72, 158, {
    align: 'right',
    subtitle: '0% MARKUP · MENUMAPS.IN',
  });

  const totalItemsOnPage = blocks.reduce((acc, b) => acc + b.items.length, 0);

  // Helper to draw a chalk-bordered category box with dish rows
  const drawCategoryBox = (
    blk: CategoryBlock,
    x: number,
    y: number,
    w: number,
    isSpotlightScale: boolean
  ): number => {
    const headerH = 58;
    const rowStep = isSpotlightScale ? 118 : 94;
    const padBottom = 20;
    const boxH = headerH + blk.items.length * rowStep + padBottom;

    // Rounded chalk outline
    ctx.save();
    roundRect(ctx, x, y, w, boxH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(247, 244, 238, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Category Title with flanking orange lines
    ctx.font = `400 ${isSpotlightScale ? 32 : 28}px 'Bebas Neue', sans-serif`;
    const catTitle = blk.title.toUpperCase();
    const titleW = ctx.measureText(catTitle).width;
    const centerX = x + w / 2;
    ctx.fillStyle = CHALK_CREAM;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(catTitle, centerX, y + 32);

    const ruleSpan = Math.max(24, (w - titleW - 64) / 2);
    if (ruleSpan > 20) {
      drawOrangeChalkRule(ctx, x + 22, x + 22 + ruleSpan, y + 32, 2.5);
      drawOrangeChalkRule(ctx, x + w - 22 - ruleSpan, x + w - 22, y + 32, 2.5);
    }

    // Items inside box
    let circledCount = 0;
    blk.items.forEach((item, idx) => {
      const iy = y + headerH + idx * rowStep + 14;
      const isVeg =
        item.dietary_tags?.includes('Veg') ||
        item.dietary_tags?.includes('Pure Veg') ||
        item.dietary_tags?.includes('Vegan');

      // Tiny veg/non-veg indicator dot
      ctx.fillStyle = isVeg ? '#22C55E' : '#EF4444';
      ctx.beginPath();
      ctx.arc(x + 28, iy + 8, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Price on right
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${isSpotlightScale ? 21 : 18}px 'Plus Jakarta Sans', sans-serif`;
      ctx.fillStyle = '#FDBA74';
      ctx.fillText(`₹${item.price}`, x + w - 24, iy);

      // Dish Name
      const priceReserve = 95;
      const maxTitleW = w - 48 - priceReserve - (item.is_featured ? 82 : 0);
      ctx.textAlign = 'left';
      ctx.font = `700 ${isSpotlightScale ? 20 : 17}px 'Plus Jakarta Sans', sans-serif`;
      ctx.fillStyle = CHALK_CREAM;
      const titleLine =
        wrapTextLines(ctx, item.name.toUpperCase(), Math.max(120, maxTitleW), 1)[0] ||
        item.name.toUpperCase();
      ctx.fillText(titleLine, x + 42, iy);

      const titleMeasured = ctx.measureText(titleLine).width;

      // Signature badge OR hand-drawn orange oval loop
      if (item.is_must_try && circledCount < 1) {
        drawHandDrawnOrangeOval(ctx, x + 38, iy - 3, titleMeasured + 10, isSpotlightScale ? 26 : 22);
        circledCount++;
      } else if (item.is_featured || item.is_must_try) {
        const pillX = x + 42 + titleMeasured + 10;
        if (pillX + 76 < x + w - priceReserve) {
          roundRect(ctx, pillX, iy + 1, 74, 18, 4);
          ctx.fillStyle = CHALK_ACCENT;
          ctx.fill();
          ctx.font = "800 10px 'Plus Jakarta Sans', sans-serif";
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.fillText('SIGNATURE', pillX + 37, iy + 5);
        }
      }

      // Description (1-2 lines)
      ctx.textAlign = 'left';
      ctx.font = `400 ${isSpotlightScale ? 14 : 12.5}px 'Plus Jakarta Sans', sans-serif`;
      ctx.fillStyle = CHALK_MUTED;
      const descText =
        item.description ||
        `Prepared fresh at ${restaurant.name} counter.`;
      const descLines = wrapTextLines(ctx, descText, w - 68, 2);
      descLines.forEach((dl, di) => {
        ctx.fillText(dl, x + 42, iy + (isSpotlightScale ? 30 : 25) + di * 17);
      });
    });

    ctx.restore();
    return boxH;
  };

  // Helper to draw a Square Photo Spotlight Card with circular orange "ONLY ₹" price badge
  const drawDishPhotoCallout = async (
    dish: MenuItem | null,
    fallbackTitle: string,
    fallbackPrice: number,
    x: number,
    y: number,
    size: number
  ) => {
    const imgUrl = dish
      ? getSmartDishImage(dish.name, undefined, dish.image_url)
      : restaurant.cover_image_url;
    const img = await loadFoodPhotoWithFallback(imgUrl, dish?.name || fallbackTitle);

    ctx.save();
    roundRect(ctx, x, y, size, size, 16);
    ctx.fillStyle = '#24262B';
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (img) {
      const scale = Math.max(size / img.width, size / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, size, size, 16);
    ctx.stroke();

    // Circular Orange Price Callout ("ONLY ₹169")
    const pCx = x + size - 32;
    const pCy = y + 32;
    ctx.beginPath();
    ctx.arc(pCx, pCy, 28, 0, Math.PI * 2);
    ctx.fillStyle = CHALK_ACCENT;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "700 10px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText('ONLY', pCx, pCy - 9);
    ctx.font = "800 15px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText(`₹${dish?.price || fallbackPrice}`, pCx, pCy + 8);

    // Caption underneath
    ctx.font = "700 15px 'Caveat', cursive";
    ctx.fillStyle = '#FDBA74';
    ctx.textAlign = 'center';
    const cap = wrapTextLines(ctx, dish?.name || fallbackTitle, size + 10, 1)[0] || fallbackTitle;
    ctx.fillText(cap, x + size / 2, y + size + 18);
    ctx.restore();
  };

  // CASE A: Empty Menu (0 Digital Items) -> Branded Specials & QR Info Board
  if (totalItemsOnPage === 0) {
    const leftBlock: CategoryBlock = {
      title: 'Famous At This Counter',
      items: (restaurant.known_for_dishes && restaurant.known_for_dishes.length > 0
        ? restaurant.known_for_dishes
        : ['Chef Special Platter', 'Signature Beverages', 'Fresh Cafe Bites']
      )
        .slice(0, 4)
        .map((name, i) => ({
          id: `stub-${i}`,
          restaurant_id: restaurant.id,
          category_id: '',
          name,
          slug: '',
          description: `Authentic counter specialty served fresh at ${restaurant.name}.`,
          price: Math.round((restaurant.average_cost_for_two || 400) / 2),
          dietary_tags: restaurant.dietary_options?.includes('Pure Veg') ? ['Pure Veg'] : ['Veg'],
          spice_level: 1,
          is_available: true,
          is_featured: i === 0,
          is_must_try: i === 0,
          cuisine_types: restaurant.cuisine_types || [],
          meal_types: restaurant.meal_types || [],
          sort_order: i,
          view_count: 0,
          order_count: 0,
          created_at: '',
          updated_at: '',
        })),
    };

    drawCategoryBox(leftBlock, 64, 230, 500, true);
    await drawDishPhotoCallout(null, restaurant.name, Math.round((restaurant.average_cost_for_two || 400) / 2), 604, 240, 390);
  }
  // CASE B: Small Menu (1-6 items) -> Wide Left Category + Right Dual Photo Spotlights
  else if (totalItemsOnPage <= 6 && totalSheets === 1) {
    let leftY = 230;
    for (const blk of blocks) {
      const h = drawCategoryBox(blk, 64, leftY, 520, true);
      leftY += h + 24;
    }

    const featuredCandidates = allItems.filter((i) => i.is_must_try || i.is_featured);
    const spot1 = featuredCandidates[0] || allItems[0];
    const spot2 = featuredCandidates[1] || allItems[1] || spot1;

    await drawDishPhotoCallout(spot1, spot1.name, spot1.price, 624, 230, 372);
    if (spot2) {
      await drawDishPhotoCallout(spot2, spot2.name, spot2.price, 624, 655, 372);
    }
  }
  // CASE C: Medium & Multi-Sheet Menus (7+ items) -> Balanced 2-Column Magazine Layout
  else {
    const colW = 456;
    const leftX = 64;
    const rightX = 560;
    let leftY = 225;
    let rightY = 225;

    // Distribute blocks cleanly into shorter column
    for (const blk of blocks) {
      const estH = 58 + blk.items.length * 94 + 20;
      if (leftY <= rightY) {
        const actualH = drawCategoryBox(blk, leftX, leftY, colW, false);
        leftY += actualH + 22;
      } else {
        const actualH = drawCategoryBox(blk, rightX, rightY, colW, false);
        rightY += actualH + 22;
      }
      void estH;
    }

    // Place 2 crisp square dish photo spotlights into whichever column has open breathing room
    const pageItems = blocks.flatMap((b) => b.items);
    const spotPool = pageItems.filter((i) => i.is_must_try || i.is_featured);
    const spot1 = spotPool[0] || pageItems[0];
    const spot2 = spotPool[1] || pageItems[Math.min(2, pageItems.length - 1)];

    const targetX = leftY <= rightY ? leftX : rightX;
    const targetY = Math.min(leftY, rightY) + 6;

    if (targetY + 215 < SHEET_H - 105 && spot1) {
      const tileSize = 200;
      await drawDishPhotoCallout(spot1, spot1.name, spot1.price, targetX + 10, targetY, tileSize);
      if (spot2 && spot2.id !== spot1.id) {
        await drawDishPhotoCallout(spot2, spot2.name, spot2.price, targetX + 236, targetY, tileSize);
      }
    }
  }

  // Bottom White Chalk Culinary Line-Art
  drawBottomCulinaryDoodles(ctx);

  return canvas.toDataURL('image/png', 0.94);
}

// ----------------------------------------------------------------------------
// PUBLIC ORCHESTRATOR: Generate Cover + Menu Sheets & Cache
// ----------------------------------------------------------------------------
export async function generateRestaurantMenuImages({
  restaurant,
  categories,
  menuItems,
  activeAnnouncement,
}: GenerateMenuImagesInput): Promise<GeneratedMenuSuite> {
  const cacheKey = `${restaurant.id}_${menuItems.length}_${categories.length}_${restaurant.updated_at || ''}_${activeAnnouncement?.id || ''}`;
  if (menuSuiteCache.has(cacheKey)) {
    return menuSuiteCache.get(cacheKey)!;
  }

  // Wait for custom fonts ('Bebas Neue' & 'Caveat') if supported
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((res) => setTimeout(res, 1800)),
      ]);
    } catch {
      // fallback cleanly
    }
  }

  const mmLogoImg =
    (await loadCorsSafeImage('/menumaps-qr-logo.png')) ||
    (await loadCorsSafeImage('/logo.jpg'));

  const coverUrl = await renderCoverSheet(
    restaurant,
    menuItems,
    mmLogoImg,
    activeAnnouncement
  );
  const paginatedBlocks = buildCategoryPages(categories, menuItems);

  const sheetUrls: string[] = [];
  for (let i = 0; i < paginatedBlocks.length; i++) {
    const sheetUrl = await renderMenuSheet(
      restaurant,
      paginatedBlocks[i],
      menuItems,
      i,
      paginatedBlocks.length,
      mmLogoImg
    );
    if (sheetUrl) sheetUrls.push(sheetUrl);
  }

  const allPages: GeneratedMenuPage[] = [
    ...(coverUrl
      ? [
          {
            id: `chalk-cover-${restaurant.id}`,
            url: coverUrl,
            label: 'Cover Card',
            type: 'cover' as const,
          },
        ]
      : []),
    ...sheetUrls.map((url, idx) => ({
      id: `chalk-sheet-${restaurant.id}-${idx}`,
      url,
      label: sheetUrls.length > 1 ? `Menu Sheet ${idx + 1}` : 'Full Menu',
      type: 'menu_sheet' as const,
    })),
  ];

  const suite: GeneratedMenuSuite = { coverUrl, sheetUrls, allPages };
  menuSuiteCache.set(cacheKey, suite);
  return suite;
}

import { GoogleGenAI, Type } from '@google/genai';
import {
  CHARADES_THEMES,
  CharadesCard,
  CharadesThemeId,
  countWords,
} from '../data/charadesDecks';

interface GeneratedCardItem {
  text: string;
  theme?: string;
}

interface GeneratedPayload {
  cards?: GeneratedCardItem[];
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'AI card generation requires GEMINI_API_KEY. You can still play all 1,100+ built-in offline cards!'
    );
  }
  return new GoogleGenAI({ apiKey });
}

function cleanCardText(raw: string): string {
  return raw
    .replace(/^\s*[\d]+[.)\-:]\s*/, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function normalizeKey(text: string): string {
  return text.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ');
}

function resolveBuiltInThemeId(
  hint: string | undefined,
  allowedIds: CharadesThemeId[]
): { id: CharadesThemeId; label: string } {
  const fallbackId = allowedIds[0] || 'hollywood';
  const fallbackTheme = CHARADES_THEMES.find((t) => t.id === fallbackId) || CHARADES_THEMES[0];
  if (!hint) return { id: fallbackTheme.id, label: fallbackTheme.shortLabel };

  const low = hint.trim().toLowerCase();
  const match = CHARADES_THEMES.find(
    (t) =>
      allowedIds.includes(t.id) &&
      (t.id === low || t.label.toLowerCase() === low || t.shortLabel.toLowerCase() === low)
  );
  if (match) return { id: match.id, label: match.shortLabel };
  return { id: fallbackTheme.id, label: fallbackTheme.shortLabel };
}

export async function generateCustomThemeCards(
  topic: string,
  count = 30,
  excludeTexts: string[] = []
): Promise<CharadesCard[]> {
  const cleanTopic = topic.trim().slice(0, 48);
  if (!cleanTopic) {
    throw new Error('Enter a custom theme first.');
  }

  const ai = getGenAIClient();
  const clampedCount = Math.max(10, Math.min(50, count));
  const excludeSample = excludeTexts.slice(0, 80).join(', ');

  const prompt = [
    `Generate exactly ${clampedCount} fun, recognizable, easy-to-act-out Charades prompts for the theme: "${cleanTopic}".`,
    'Rules:',
    '- Every item must be short (1 to 6 words), well-known, and visually actable without speaking.',
    '- No numbering, no explanations, no parentheses, no spoilers, and no duplicates.',
    excludeSample ? `- Do NOT repeat any of these already-used items: ${excludeSample}.` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: prompt,
    config: {
      temperature: 1.0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          cards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
              },
              required: ['text'],
            },
          },
        },
        required: ['cards'],
      },
    },
  });

  const rawJson = response.text;
  if (!rawJson) {
    throw new Error('Could not generate cards right now. Please try again.');
  }

  const parsed = JSON.parse(rawJson) as GeneratedPayload;
  const items = Array.isArray(parsed.cards) ? parsed.cards : [];

  const seen = new Set(excludeTexts.map(normalizeKey));
  const stamp = Date.now().toString(36);
  const label = cleanTopic.slice(0, 22);
  const result: CharadesCard[] = [];

  for (let i = 0; i < items.length; i++) {
    const cleaned = cleanCardText(String(items[i]?.text || ''));
    const key = normalizeKey(cleaned);
    if (!cleaned || !key || seen.has(key)) continue;
    seen.add(key);
    result.push({
      id: `ai_custom_${stamp}_${i}`,
      text: cleaned,
      themeId: 'ai_custom',
      themeLabel: label,
      wordCount: countWords(cleaned),
      isAiGenerated: true,
    });
  }

  if (result.length === 0) {
    throw new Error('No new unique cards were returned. Try a different topic.');
  }

  return result;
}

export async function generateFreshThemeCards(
  themeIds: CharadesThemeId[],
  count = 30,
  excludeTexts: string[] = []
): Promise<CharadesCard[]> {
  if (themeIds.length === 0) {
    throw new Error('Select at least one theme first.');
  }

  const ai = getGenAIClient();
  const clampedCount = Math.max(10, Math.min(50, count));
  const themeNames = CHARADES_THEMES.filter((t) => themeIds.includes(t.id)).map(
    (t) => `${t.id} (${t.label})`
  );
  // Provide a randomized slice of existing prompts so Gemini avoids obvious repeats
  const sampleExcludes = [...excludeTexts]
    .sort(() => Math.random() - 0.5)
    .slice(0, 120)
    .join(', ');

  const prompt = [
    `Generate ${clampedCount} brand-new, recognizable, fun-to-act-out Charades prompts distributed across these themes: ${themeNames.join(', ')}.`,
    'Rules:',
    '- For each card, set "theme" to the exact matching theme id from the list above.',
    '- Keep every "text" short (1 to 6 words), iconic, and great for miming without speaking.',
    '- No numbering, no quotes, no parenthetical hints, and no duplicates.',
    sampleExcludes ? `- Avoid repeating these existing prompts: ${sampleExcludes}.` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: prompt,
    config: {
      temperature: 1.0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          cards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                theme: { type: Type.STRING },
              },
              required: ['text', 'theme'],
            },
          },
        },
        required: ['cards'],
      },
    },
  });

  const rawJson = response.text;
  if (!rawJson) {
    throw new Error('Could not generate fresh cards right now. Please try again.');
  }

  const parsed = JSON.parse(rawJson) as GeneratedPayload;
  const items = Array.isArray(parsed.cards) ? parsed.cards : [];

  const seen = new Set(excludeTexts.map(normalizeKey));
  const stamp = Date.now().toString(36);
  const result: CharadesCard[] = [];

  for (let i = 0; i < items.length; i++) {
    const cleaned = cleanCardText(String(items[i]?.text || ''));
    const key = normalizeKey(cleaned);
    if (!cleaned || !key || seen.has(key)) continue;
    seen.add(key);
    const resolved = resolveBuiltInThemeId(items[i]?.theme, themeIds);
    result.push({
      id: `ai_fresh_${stamp}_${i}`,
      text: cleaned,
      themeId: resolved.id,
      themeLabel: resolved.label,
      wordCount: countWords(cleaned),
      isAiGenerated: true,
    });
  }

  if (result.length === 0) {
    throw new Error('All generated cards were already in the deck—try again!');
  }

  return result;
}

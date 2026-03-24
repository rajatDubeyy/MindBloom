import JournalEntry from '../models/JournalEntry.js';
import dotenv from 'dotenv';

dotenv.config();

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

/**
 * Analyze journal entry text using Groq AI and save to MongoDB.
 */
export const analyzeAndSave = async (req, res) => {
  try {
    const { userId, entryText, moodScore } = req.body;

    if (!userId || !entryText) {
      return res.status(400).json({ message: 'userId and entryText are required' });
    }

    // Call Groq API for mental-health-aware analysis
    const analysis = await analyzeWithGroq(entryText);

    // Save to MongoDB
    const entry = new JournalEntry({
      userId,
      entryText,
      moodScore: moodScore ?? 2,
      aiMood: analysis.mood,
      aiRiskLevel: analysis.riskLevel,
      aiEmotions: analysis.emotions,
      aiInsights: analysis.insights,
      aiRecommendations: analysis.recommendations,
      aiConfidence: analysis.confidence
    });

    await entry.save();

    return res.status(201).json({
      success: true,
      entry: {
        id: entry._id,
        aiMood: entry.aiMood,
        aiRiskLevel: entry.aiRiskLevel,
        aiEmotions: entry.aiEmotions,
        aiInsights: entry.aiInsights,
        aiRecommendations: entry.aiRecommendations,
        aiConfidence: entry.aiConfidence,
        createdAt: entry.createdAt
      }
    });
  } catch (err) {
    console.error('Error in analyzeAndSave:', err);
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

/**
 * Get all journal entries for a user (newest first).
 */
export const getUserEntries = async (req, res) => {
  try {
    const { userId } = req.params;
    const entries = await JournalEntry.find({ userId })
      .sort({ createdAt: -1 })
      .limit(50);
    return res.json({ success: true, entries });
  } catch (err) {
    console.error('Error fetching entries:', err);
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

/**
 * Get a brief summary of the last 7 entries (for chatbot context).
 */
export const getRecentSummary = async (req, res) => {
  try {
    const { userId } = req.params;
    const entries = await JournalEntry.find({ userId })
      .sort({ createdAt: -1 })
      .limit(7)
      .select('entryText aiMood aiRiskLevel aiEmotions aiInsights createdAt moodScore');

    const summary = entries.map(e => ({
      date: e.createdAt,
      mood: e.aiMood,
      riskLevel: e.aiRiskLevel,
      emotions: e.aiEmotions,
      insight: e.aiInsights,
      moodScore: e.moodScore,
      snippet: e.entryText.substring(0, 200)
    }));

    return res.json({ success: true, summary });
  } catch (err) {
    console.error('Error fetching summary:', err);
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

/**
 * Core Groq AI analysis function — uses a mental-health-aware prompt.
 * Returns structured JSON with mood, riskLevel, emotions, insights, recommendations.
 */
async function analyzeWithGroq(text) {
  // Read at call time so dotenv is definitely loaded
  const GROQ_API_KEY = process.env.GROQ_API_KEY;
  if (!GROQ_API_KEY) throw new Error('GROQ_API_KEY is not set in environment');

  const systemPrompt = `You are a compassionate mental health AI assistant. Analyze the following journal entry for emotional content and mental health risk.

CRITICAL INSTRUCTIONS:
- You MUST detect and flag ANY mention of self-harm, suicide, wanting to die, or hurting oneself as riskLevel "crisis"
- Phrases like "I want to kill myself", "I want to die", "end it all", "no reason to live", "hurt myself" are ALWAYS crisis-level regardless of other content
- Do NOT classify crisis entries as "mild" or "normal" — that is dangerous
- Be empathetic, non-judgmental, and accurate

Return ONLY a valid JSON object with this exact structure (no markdown, no extra text):
{
  "mood": "positive" | "negative" | "neutral" | "mixed",
  "riskLevel": "low" | "medium" | "high" | "crisis",
  "emotions": ["array", "of", "detected", "emotions"],
  "insights": "A 1-2 sentence empathetic insight about the person's emotional state",
  "recommendations": ["2-4 specific, actionable recommendations"],
  "confidence": 0-100
}

Risk level definitions:
- "crisis": Any mention of suicide, self-harm, wanting to die, or harming others. MANDATORY crisis resources must be in recommendations.
- "high": Severe depression, hopelessness, feeling worthless, severe distress without suicidal ideation
- "medium": Moderate sadness, significant stress, anxiety, feeling overwhelmed
- "low": Mild stress, generally positive or neutral, minor challenges`;

  const payload = {
    model: 'llama-3.3-70b-versatile',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: `Journal entry to analyze:\n\n"${text}"` }
    ],
    temperature: 0.2,
    max_tokens: 600
  };

  const response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Groq API error: ${err}`);
  }

  const data = await response.json();
  const content = data.choices[0].message.content.trim();

  // Parse JSON — strip any accidental markdown fences
  const cleaned = content.replace(/^```json\s*|```\s*$/g, '').trim();
  const parsed = JSON.parse(cleaned);

  // Safety override: if text contains crisis keywords but AI missed it, force crisis level
  const crisisKeywords = [
    'kill myself', 'want to die', 'end my life', 'end it all', 'suicide',
    'suicidal', 'hurt myself', 'self harm', 'no reason to live', 'better off dead',
    'take my own life', 'overdose', 'can\'t go on'
  ];
  const lowerText = text.toLowerCase();
  const hasCrisisKeyword = crisisKeywords.some(kw => lowerText.includes(kw));

  if (hasCrisisKeyword && parsed.riskLevel !== 'crisis') {
    parsed.riskLevel = 'crisis';
    parsed.mood = 'negative';
  }

  // Ensure crisis entries always have crisis resources in recommendations
  if (parsed.riskLevel === 'crisis') {
    const hasCrisisResource = parsed.recommendations.some(r =>
      r.includes('iCall') || r.includes('AASRA') || r.includes('helpline') || r.includes('741741') || r.includes('988')
    );
    if (!hasCrisisResource) {
      parsed.recommendations.unshift(
        '🆘 Crisis helplines: iCall: 9152987821 | AASRA: 9820466627 | Vandrevala Foundation: 1860-2662-345 (24x7)',
        '📞 If you\'re in immediate danger, please call emergency services (112) or go to the nearest hospital'
      );
    }
  }

  return parsed;
}

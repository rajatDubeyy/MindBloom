import express from 'express';
import {
  analyzeAndSave,
  getUserEntries,
  getRecentSummary
} from '../controllers/journalController.js';

const router = express.Router();

// POST /api/journal/analyze-and-save
// Body: { userId, entryText, moodScore }
router.post('/analyze-and-save', analyzeAndSave);

// GET /api/journal/:userId — all entries for a user
router.get('/:userId', getUserEntries);

// GET /api/journal/:userId/recent — last 7 entries summary (for chatbot)
router.get('/:userId/recent', getRecentSummary);

export default router;

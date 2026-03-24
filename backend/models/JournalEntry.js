import mongoose from 'mongoose';

const journalEntrySchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  entryText: {
    type: String,
    required: true
  },
  moodScore: {
    type: Number,
    min: 0,
    max: 4,
    default: 2  // 0=Very Low, 1=Low, 2=Neutral, 3=Good, 4=Great
  },
  // AI Analysis Results
  aiMood: {
    type: String,
    enum: ['positive', 'negative', 'neutral', 'mixed'],
    default: 'neutral'
  },
  aiRiskLevel: {
    type: String,
    enum: ['low', 'medium', 'high', 'crisis'],
    default: 'low'
  },
  aiEmotions: {
    type: [String],
    default: []
  },
  aiInsights: {
    type: String,
    default: ''
  },
  aiRecommendations: {
    type: [String],
    default: []
  },
  aiConfidence: {
    type: Number,
    default: 0
  },
  // Metadata
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const JournalEntry = mongoose.model('JournalEntry', journalEntrySchema);
export default JournalEntry;

import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './Navbar';
import { useHabitBlockchain } from '../context/HabitBlockchainContext';
import { toast } from 'react-toastify';

const BACKEND_URL = 'http://localhost:5000';

const Journal = () => {
  const [activeTab, setActiveTab] = useState('tasks');
  const [journalEntry, setJournalEntry] = useState('');
  const [mood, setMood] = useState(2);
  const [showAddTask, setShowAddTask] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [journalHistory, setJournalHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [rewardClaimed, setRewardClaimed] = useState(false);

  const { account, connectWallet, completeTask, userData, isLoading: blockchainLoading, loadUserData } = useHabitBlockchain();

  // Auth
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState(null);

  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (stored) {
      try {
        const u = JSON.parse(stored);
        setUser(u);
        setIsLoggedIn(true);
      } catch (_) {}
    }
  }, []);

  useEffect(() => {
    if (account) loadUserData();
  }, [account, loadUserData]);

  // Load journal history from DB when user is available
  const loadHistory = useCallback(async (userId) => {
    if (!userId) return;
    setHistoryLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/journal/${userId}`);
      const data = await res.json();
      if (data.success) setJournalHistory(data.entries);
    } catch (e) {
      console.error('Failed to load journal history:', e);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?._id) loadHistory(user._id);
  }, [user, loadHistory]);

  // Tasks
  const [newTask, setNewTask] = useState({ title: '', description: '', tokensReward: 3, deadline: '', priority: 'medium', category: 'wellness' });
  const [dailyTasks, setDailyTasks] = useState([
    { id: Date.now() + 1, title: 'Morning Meditation (10 minutes)', description: 'Complete guided breathing meditation', completed: true, tokensEarned: 5, tokensReward: 5, verificationMethod: 'Self-verified', completedAt: '09:30 AM', deadline: '12:00', priority: 'high', category: 'wellness', isDefault: true },
    { id: Date.now() + 2, title: 'Gratitude Practice', description: 'Write 3 things you\'re grateful for', completed: false, tokensReward: 3, verificationMethod: 'Journal entry required', deadline: '23:00', priority: 'medium', category: 'wellness', isDefault: true },
    { id: Date.now() + 3, title: 'Mindful Walk (15 minutes)', description: 'Take a walk focusing on your surroundings', completed: false, tokensReward: 4, verificationMethod: 'Self-verified', deadline: '18:00', priority: 'low', category: 'wellness', isDefault: true }
  ]);
  const [completedGoals, setCompletedGoals] = useState([]);
  const [completedTaskIds, setCompletedTaskIds] = useState([]);
  const [todayStats, setTodayStats] = useState({ tasksCompleted: 1, totalTasks: 3, tokensEarned: 5, moodAverage: 3.5, streakDays: 7 });

  const moodEmojis = ['😢', '😕', '😐', '🙂', '😊'];
  const moodLabels = ['Very Low', 'Low', 'Neutral', 'Good', 'Great'];
  const priorityColors = { high: 'bg-red-100 text-red-800 border-red-200', medium: 'bg-yellow-100 text-yellow-800 border-yellow-200', low: 'bg-green-100 text-green-800 border-green-200' };
  const categoryIcons = { wellness: '🧘', work: '💼', personal: '👤', health: '❤️', learning: '📚', social: '👥' };
  const riskColors = { low: 'bg-green-50 border-green-200', medium: 'bg-yellow-50 border-yellow-300', high: 'bg-orange-50 border-orange-400', crisis: 'bg-red-50 border-red-500' };
  const riskLabels = { low: '✅ Low Risk', medium: '⚠️ Moderate Concern', high: '🔶 High Concern', crisis: '🆘 Crisis Detected' };
  const moodColors = { positive: 'text-green-600', negative: 'text-red-600', neutral: 'text-gray-600', mixed: 'text-yellow-600' };
  const moodIcons = { positive: '😊', negative: '😔', neutral: '😐', mixed: '😶' };

  const isTaskOverdue = (deadline) => {
    if (!deadline) return false;
    const now = new Date();
    const [h, m] = deadline.split(':');
    const dt = new Date(); dt.setHours(parseInt(h), parseInt(m), 0, 0);
    return now > dt;
  };

  const getTimeUntilDeadline = (deadline) => {
    if (!deadline) return '';
    const now = new Date();
    const [h, m] = deadline.split(':');
    const dt = new Date(); dt.setHours(parseInt(h), parseInt(m), 0, 0);
    if (now > dt) return 'Overdue';
    const diff = dt - now;
    const hoursLeft = Math.floor(diff / 3600000);
    const minsLeft = Math.floor((diff % 3600000) / 60000);
    return hoursLeft === 0 ? `${minsLeft}m left` : `${hoursLeft}h ${minsLeft}m left`;
  };

  const getProgressPercentage = () => todayStats.totalTasks > 0 ? (todayStats.tasksCompleted / todayStats.totalTasks) * 100 : 0;

  const handleAddTask = () => {
    if (newTask.title.trim() && newTask.description.trim()) {
      setDailyTasks(prev => [...prev, { id: Date.now(), ...newTask, completed: false, verificationMethod: 'Self-verified', isDefault: false }]);
      setTodayStats(prev => ({ ...prev, totalTasks: prev.totalTasks + 1 }));
      setNewTask({ title: '', description: '', tokensReward: 3, deadline: '', priority: 'medium', category: 'wellness' });
      setShowAddTask(false);
    }
  };

  const handleTaskComplete = (taskId) => {
    if (completedTaskIds.includes(taskId)) return;
    setDailyTasks(prev => prev.map(task => {
      if (task.id === taskId && !task.completed) {
        const done = { ...task, completed: true, tokensEarned: task.tokensReward, completedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
        setTodayStats(ps => ({ ...ps, tasksCompleted: ps.tasksCompleted + 1, tokensEarned: ps.tokensEarned + (task.tokensReward || 0) }));
        setCompletedGoals(prev => {
          if (prev.some(g => g.title === task.title)) return prev;
          return [{ id: `${taskId}-${Date.now()}`, title: task.title, completedDate: new Date().toISOString().split('T')[0], tokensEarned: task.tokensReward, aiInsight: 'Task completed successfully!' }, ...prev];
        });
        setCompletedTaskIds(prev => [...prev, taskId]);
        return done;
      }
      return task;
    }));
  };

  const handleDeleteTask = (taskId) => {
    const task = dailyTasks.find(t => t.id === taskId);
    if (task && !task.isDefault) {
      setDailyTasks(prev => prev.filter(t => t.id !== taskId));
      setTodayStats(prev => ({ ...prev, totalTasks: prev.totalTasks - 1, tasksCompleted: task.completed ? prev.tasksCompleted - 1 : prev.tasksCompleted, tokensEarned: task.completed ? prev.tokensEarned - (task.tokensEarned || 0) : prev.tokensEarned }));
    }
  };

  // ===================== AI JOURNAL SUBMIT =====================
  const handleJournalSubmit = async () => {
    if (!journalEntry.trim()) return;
    if (!user?._id) {
      toast.error('Please log in to save your journal entry.');
      return;
    }

    setIsAnalyzing(true);
    setAiAnalysis(null);

    try {
      const res = await fetch(`${BACKEND_URL}/api/journal/analyze-and-save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user._id, entryText: journalEntry, moodScore: mood })
      });

      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Analysis failed');

      setAiAnalysis(data.entry);
      setJournalHistory(prev => [{ ...data.entry, entryText: journalEntry }, ...prev]);
      setJournalEntry('');
      setMood(2);
      setRewardClaimed(false);

      if (data.entry.aiRiskLevel === 'crisis') {
        toast.error('⚠️ Crisis signals detected. Please reach out for help immediately.', { autoClose: 8000 });
      } else {
        toast.success('Journal entry saved and analyzed!');
      }
    } catch (err) {
      console.error('Journal submit error:', err);
      toast.error('Failed to analyze entry. Please try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleClaimJournalReward = async () => {
    if (!account) { toast.error('Please connect your wallet first!'); return; }
    try {
      await completeTask(5);
      await loadUserData();
      setRewardClaimed(true);
      toast.success('Successfully claimed 5 tokens for your journal entry!');
    } catch (error) {
      console.error('Error claiming reward:', error);
      toast.error('Failed to claim tokens. Please try again.');
    }
  };

  const sortedTasks = [...dailyTasks].sort((a, b) => {
    const po = { high: 3, medium: 2, low: 1 };
    if (a.completed !== b.completed) return a.completed - b.completed;
    return po[b.priority] - po[a.priority];
  });

  return (
    <>
      <Navbar isLoggedIn={isLoggedIn} user={user} />
      <div className="max-w-6xl mx-auto p-6 bg-gradient-to-br from-blue-50 to-indigo-100 min-h-screen">

        {/* Header Stats */}
        <div className="bg-white rounded-2xl shadow-lg p-6 mb-8">
          <h1 className="text-3xl font-bold text-gray-800 mb-4">Daily Wellness Journal</h1>

          {/* Wallet */}
          <div className="mb-4 bg-gray-50 rounded-lg p-3 border border-gray-200 flex items-center justify-between w-full">
            {account ? (
              <>
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-green-400 rounded-full"></div>
                  <span className="text-gray-700 text-sm">Connected: {account.substring(0, 6)}...{account.substring(account.length - 4)}</span>
                </div>
                {userData && <div className="text-gray-700 text-sm"><span className="font-bold">{userData.earnedTokensFormatted}</span> tokens</div>}
              </>
            ) : (
              <div className="flex items-center justify-between w-full">
                <span className="text-gray-700 text-sm">Wallet not connected</span>
                <button onClick={connectWallet} className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-md transition-colors">Connect Wallet</button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="text-center p-4 bg-gradient-to-r from-green-100 to-emerald-100 rounded-xl">
              <div className="text-2xl font-bold text-green-600">{todayStats.tasksCompleted}</div>
              <div className="text-sm text-green-700">Tasks Done</div>
            </div>
            <div className="text-center p-4 bg-gradient-to-r from-blue-100 to-cyan-100 rounded-xl">
              <div className="text-2xl font-bold text-blue-600">{todayStats.tokensEarned}</div>
              <div className="text-sm text-blue-700">Tokens Earned</div>
            </div>
            <div className="text-center p-4 bg-gradient-to-r from-purple-100 to-pink-100 rounded-xl">
              <div className="text-2xl font-bold text-purple-600">{todayStats.streakDays}</div>
              <div className="text-sm text-purple-700">Day Streak</div>
            </div>
            <div className="text-center p-4 bg-gradient-to-r from-yellow-100 to-orange-100 rounded-xl">
              <div className="text-2xl">{moodEmojis[Math.min(Math.floor(todayStats.moodAverage), 4)]}</div>
              <div className="text-sm text-orange-700">Avg Mood</div>
            </div>
            <div className="text-center p-4 bg-gradient-to-r from-indigo-100 to-purple-100 rounded-xl">
              <div className="text-2xl font-bold text-indigo-600">{Math.round(getProgressPercentage())}%</div>
              <div className="text-sm text-indigo-700">Progress</div>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="bg-white rounded-2xl shadow-lg mb-8">
          <div className="flex border-b border-gray-200">
            {[
              { id: 'tasks', label: 'Daily Tasks', icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' },
              { id: 'goals', label: 'Completed Goals', icon: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z' },
              { id: 'journal', label: 'Write Entry', icon: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z' },
              { id: 'history', label: 'Journal History', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' }
            ].map(tab => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                className={`flex-1 py-4 px-4 text-center font-medium transition-all duration-300 ${activeTab === tab.id ? 'text-indigo-600 border-b-2 border-indigo-600 bg-indigo-50' : 'text-gray-600 hover:text-indigo-600 hover:bg-gray-50'}`}>
                <div className="flex items-center justify-center space-x-2">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={tab.icon} />
                  </svg>
                  <span className="hidden sm:inline">{tab.label}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="p-6">

            {/* ============ DAILY TASKS TAB ============ */}
            {activeTab === 'tasks' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-bold text-gray-800">Today's Wellness Tasks</h2>
                  <div className="flex items-center space-x-4">
                    <div className="flex items-center space-x-2">
                      <div className="w-32 bg-gray-200 rounded-full h-2">
                        <div className="bg-gradient-to-r from-green-400 to-blue-500 h-2 rounded-full transition-all duration-500" style={{ width: `${getProgressPercentage()}%` }}></div>
                      </div>
                      <span className="text-sm text-gray-600">{Math.round(getProgressPercentage())}%</span>
                    </div>
                    <button onClick={() => setShowAddTask(true)} className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-lg font-medium hover:from-indigo-700 hover:to-purple-700 transition-all duration-300 transform hover:scale-105 flex items-center space-x-2">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                      <span>Add Task</span>
                    </button>
                  </div>
                </div>

                {/* Add Task Modal */}
                {showAddTask && (
                  <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                    <div className="bg-white rounded-2xl p-6 w-full max-w-2xl mx-4">
                      <h3 className="text-xl font-bold text-gray-800 mb-4">Add New Task</h3>
                      <div className="space-y-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Task Title</label>
                          <input type="text" value={newTask.title} onChange={e => setNewTask(p => ({ ...p, title: e.target.value }))} placeholder="e.g., Read 30 minutes, Exercise..." className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">Description</label>
                          <textarea value={newTask.description} onChange={e => setNewTask(p => ({ ...p, description: e.target.value }))} placeholder="Describe what needs to be done..." className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 h-20 resize-none" />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Deadline</label>
                            <input type="time" value={newTask.deadline} onChange={e => setNewTask(p => ({ ...p, deadline: e.target.value }))} className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Priority</label>
                            <select value={newTask.priority} onChange={e => setNewTask(p => ({ ...p, priority: e.target.value }))} className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Category</label>
                            <select value={newTask.category} onChange={e => setNewTask(p => ({ ...p, category: e.target.value }))} className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                              <option value="wellness">🧘 Wellness</option>
                              <option value="work">💼 Work</option>
                              <option value="personal">👤 Personal</option>
                              <option value="health">❤️ Health</option>
                              <option value="learning">📚 Learning</option>
                              <option value="social">👥 Social</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Token Reward</label>
                            <input type="number" min="1" max="20" value={newTask.tokensReward} onChange={e => setNewTask(p => ({ ...p, tokensReward: parseInt(e.target.value) || 3 }))} className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-end space-x-3 mt-6">
                        <button onClick={() => setShowAddTask(false)} className="px-4 py-2 text-gray-600 hover:text-gray-800 transition-colors">Cancel</button>
                        <button onClick={handleAddTask} disabled={!newTask.title.trim() || !newTask.description.trim()} className="px-6 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-lg font-medium hover:from-indigo-700 hover:to-purple-700 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed">Add Task</button>
                      </div>
                    </div>
                  </div>
                )}

                {sortedTasks.map(task => (
                  <div key={task.id} className={`p-4 rounded-xl border-2 transition-all duration-300 ${task.completed ? 'bg-green-50 border-green-200 shadow-sm' : isTaskOverdue(task.deadline) ? 'bg-red-50 border-red-200 shadow-md' : 'bg-white border-gray-200 hover:border-indigo-300 hover:shadow-md'}`}>
                    <div className="flex items-start justify-between">
                      <div className="flex items-start space-x-3">
                        <button onClick={() => !task.completed && handleTaskComplete(task.id)} disabled={task.completed}
                          className={`mt-1 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all duration-300 ${task.completed ? 'bg-green-500 border-green-500 text-white' : 'border-gray-300 hover:border-indigo-500 hover:bg-indigo-50'}`}>
                          {task.completed && <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>}
                        </button>
                        <div className="flex-1">
                          <div className="flex items-center space-x-2 mb-1">
                            <span className="text-lg">{categoryIcons[task.category]}</span>
                            <h3 className={`font-semibold ${task.completed ? 'text-green-700 line-through' : 'text-gray-800'}`}>{task.title}</h3>
                          </div>
                          <p className="text-sm text-gray-600 mb-2">{task.description}</p>
                          <div className="flex items-center space-x-2 flex-wrap gap-2">
                            <span className={`text-xs px-2 py-1 rounded-full border ${priorityColors[task.priority]}`}>{task.priority.toUpperCase()} PRIORITY</span>
                            {task.deadline && (
                              <span className={`text-xs px-2 py-1 rounded-full ${task.completed ? 'bg-green-100 text-green-800' : isTaskOverdue(task.deadline) ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800'}`}>
                                {task.completed ? `Completed at ${task.completedAt}` : isTaskOverdue(task.deadline) ? 'OVERDUE' : `Due: ${task.deadline} (${getTimeUntilDeadline(task.deadline)})`}
                              </span>
                            )}
                            {!task.isDefault && <button onClick={() => handleDeleteTask(task.id)} className="text-xs text-red-600 hover:text-red-800 transition-colors">Delete</button>}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-lg font-bold ${task.completed ? 'text-green-600' : 'text-indigo-600'}`}>+{task.completed ? task.tokensEarned : task.tokensReward} tokens</div>
                        {task.completed && <div className="text-xs text-green-600 font-medium">✓ Earned</div>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ============ COMPLETED GOALS TAB ============ */}
            {activeTab === 'goals' && (
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-gray-800 mb-6">Recent Achievements</h2>
                {completedGoals.map(goal => (
                  <div key={goal.id} className="p-6 bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl border border-green-200 shadow-sm">
                    <div className="flex items-start justify-between">
                      <div className="flex items-start space-x-4">
                        <div className="w-12 h-12 bg-gradient-to-r from-green-400 to-emerald-500 rounded-full flex items-center justify-center">
                          <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
                        </div>
                        <div>
                          <h3 className="text-lg font-bold text-gray-800">{goal.title}</h3>
                          <p className="text-sm text-gray-600 mt-1">Completed on {goal.completedDate}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl font-bold text-green-600">+{goal.tokensEarned}</div>
                        <div className="text-sm text-green-700">tokens earned</div>
                      </div>
                    </div>
                  </div>
                ))}
                {completedGoals.length === 0 && <p className="text-center text-gray-500 py-8">No goals completed yet. Complete tasks to see them here!</p>}
              </div>
            )}

            {/* ============ WRITE ENTRY TAB ============ */}
            {activeTab === 'journal' && (
              <div className="max-w-4xl mx-auto">
                <h2 className="text-xl font-bold text-gray-800 mb-6">Daily Reflection & Mood</h2>

                {/* Mood Selector */}
                <div className="bg-gradient-to-r from-purple-50 to-pink-50 p-6 rounded-xl mb-6 border border-purple-200">
                  <h3 className="text-lg font-semibold text-gray-800 mb-4">How are you feeling right now?</h3>
                  <div className="flex items-center justify-between">
                    {moodEmojis.map((emoji, index) => (
                      <button key={index} onClick={() => setMood(index)}
                        className={`p-4 rounded-xl transition-all duration-300 ${mood === index ? 'bg-white shadow-lg scale-110 border-2 border-purple-400' : 'hover:bg-white hover:shadow-md'}`}>
                        <div className="text-3xl mb-2">{emoji}</div>
                        <div className="text-xs text-gray-600">{moodLabels[index]}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Writing Area */}
                <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm mb-6">
                  <h3 className="text-lg font-semibold text-gray-800 mb-1">Write your thoughts</h3>
                  <p className="text-sm text-gray-500 mb-4">Your entry will be analyzed by Groq AI for accurate mood detection and crisis screening.</p>
                  <textarea
                    value={journalEntry}
                    onChange={e => setJournalEntry(e.target.value)}
                    placeholder="How was your day? What emotions did you experience? What are you grateful for? Any challenges you faced?"
                    className="w-full h-48 p-4 border border-gray-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  />
                  <div className="flex items-center justify-between mt-4">
                    <div className="text-sm text-gray-400">{journalEntry.length} characters</div>
                    <button onClick={handleJournalSubmit} disabled={!journalEntry.trim() || isAnalyzing || !user?._id}
                      className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-lg font-medium hover:from-indigo-700 hover:to-purple-700 transition-all duration-300 transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none flex items-center space-x-2">
                      {isAnalyzing ? (
                        <><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div><span>Analyzing with AI...</span></>
                      ) : (
                        <span>Save & Analyze with AI</span>
                      )}
                    </button>
                  </div>
                  {!user?._id && <p className="text-sm text-red-500 mt-2">⚠️ Please log in to save journal entries.</p>}
                </div>

                {/* AI Analysis Result */}
                {aiAnalysis && (
                  <div className={`mt-2 rounded-xl border-2 p-6 ${riskColors[aiAnalysis.aiRiskLevel] || 'bg-purple-50 border-purple-200'}`}>

                    {/* Crisis Banner */}
                    {aiAnalysis.aiRiskLevel === 'crisis' && (
                      <div className="bg-red-600 text-white rounded-lg p-4 mb-4">
                        <div className="flex items-center space-x-2 mb-2">
                          <span className="text-2xl">🆘</span>
                          <h3 className="font-bold text-lg">Crisis Signals Detected — You Are Not Alone</h3>
                        </div>
                        <p className="mb-3 text-red-100">Your entry suggests you may be in crisis. Please reach out for support right now:</p>
                        <div className="space-y-1 text-sm font-medium">
                          <p>📞 <strong>iCall:</strong> 9152987821</p>
                          <p>📞 <strong>AASRA (24x7):</strong> 9820466627</p>
                          <p>📞 <strong>Vandrevala Foundation (24x7):</strong> 1860-2662-345</p>
                          <p>🚨 <strong>Emergency:</strong> 112</p>
                        </div>
                      </div>
                    )}

                    {/* High Risk Banner */}
                    {aiAnalysis.aiRiskLevel === 'high' && (
                      <div className="bg-orange-100 border border-orange-400 rounded-lg p-3 mb-4">
                        <p className="text-orange-800 font-semibold">🔶 High Concern — Consider reaching out to a trusted person or mental health professional.</p>
                      </div>
                    )}

                    <h3 className="text-lg font-semibold text-gray-800 mb-4">🤖 AI Mood Analysis</h3>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                      <div className="bg-white rounded-lg p-3 border border-gray-100 text-center">
                        <div className={`text-3xl mb-1`}>{moodIcons[aiAnalysis.aiMood] || '😐'}</div>
                        <div className="text-sm text-gray-500">AI Detected Mood</div>
                        <div className={`font-bold capitalize ${moodColors[aiAnalysis.aiMood] || 'text-gray-700'}`}>{aiAnalysis.aiMood}</div>
                      </div>
                      <div className="bg-white rounded-lg p-3 border border-gray-100 text-center">
                        <div className="text-2xl mb-1">{riskLabels[aiAnalysis.aiRiskLevel]?.split(' ')[0]}</div>
                        <div className="text-sm text-gray-500">Risk Level</div>
                        <div className="font-bold capitalize text-gray-700">{aiAnalysis.aiRiskLevel}</div>
                      </div>
                      <div className="bg-white rounded-lg p-3 border border-gray-100 text-center">
                        <div className="text-2xl mb-1">{moodEmojis[mood]}</div>
                        <div className="text-sm text-gray-500">Self-Rated Mood</div>
                        <div className="font-bold text-gray-700">{moodLabels[mood]}</div>
                      </div>
                    </div>

                    {/* Emotions */}
                    {aiAnalysis.aiEmotions?.length > 0 && (
                      <div className="mb-4">
                        <h4 className="font-medium text-gray-700 mb-2">Detected Emotions</h4>
                        <div className="flex flex-wrap gap-2">
                          {aiAnalysis.aiEmotions.map((em, i) => (
                            <span key={i} className="px-3 py-1 bg-indigo-100 text-indigo-700 rounded-full text-sm font-medium capitalize">{em}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Insight */}
                    {aiAnalysis.aiInsights && (
                      <div className="mb-4 bg-white rounded-lg p-4 border border-gray-100">
                        <h4 className="font-medium text-gray-700 mb-1">💡 AI Insight</h4>
                        <p className="text-gray-600 text-sm">{aiAnalysis.aiInsights}</p>
                      </div>
                    )}

                    {/* Recommendations */}
                    {aiAnalysis.aiRecommendations?.length > 0 && (
                      <div className="mb-4">
                        <h4 className="font-medium text-gray-700 mb-2">📋 Recommendations</h4>
                        <ul className="space-y-2">
                          {aiAnalysis.aiRecommendations.map((rec, i) => (
                            <li key={i} className="flex items-start space-x-2 text-sm">
                              <span className="text-indigo-500 mt-0.5">•</span>
                              <span className="text-gray-700">{rec}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Claim Token Reward */}
                    {!rewardClaimed && aiAnalysis.aiRiskLevel !== 'crisis' && (
                      <div className="mt-4 text-center">
                        <button onClick={handleClaimJournalReward} disabled={blockchainLoading || !account}
                          className="px-6 py-2 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-lg font-medium hover:from-green-600 hover:to-emerald-700 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2 mx-auto">
                          {blockchainLoading ? (
                            <><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div><span>Processing...</span></>
                          ) : (
                            <span>🪙 Claim 5 Tokens for This Entry</span>
                          )}
                        </button>
                      </div>
                    )}
                    {rewardClaimed && (
                      <div className="mt-4 text-center bg-green-100 p-3 rounded-lg border border-green-300">
                        <p className="text-green-700 font-semibold">✅ Tokens claimed successfully!</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ============ JOURNAL HISTORY TAB ============ */}
            {activeTab === 'history' && (
              <div className="max-w-4xl mx-auto">
                <h2 className="text-xl font-bold text-gray-800 mb-6">Journal History</h2>
                {!user?._id && <p className="text-center text-gray-500 py-8">Please log in to view your journal history.</p>}
                {historyLoading && (
                  <div className="flex items-center justify-center py-12">
                    <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600"></div>
                    <span className="ml-3 text-gray-600">Loading entries...</span>
                  </div>
                )}
                {!historyLoading && journalHistory.length === 0 && user?._id && (
                  <p className="text-center text-gray-500 py-8">No journal entries yet. Write your first entry!</p>
                )}
                <div className="space-y-4">
                  {journalHistory.map((entry, idx) => (
                    <div key={entry.id || entry._id || idx} className={`rounded-xl border-2 p-5 ${riskColors[entry.aiRiskLevel] || 'bg-white border-gray-200'}`}>
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center space-x-2">
                          <span className="text-2xl">{moodIcons[entry.aiMood] || '😐'}</span>
                          <div>
                            <span className={`font-bold capitalize ${moodColors[entry.aiMood] || 'text-gray-700'}`}>{entry.aiMood} mood</span>
                            <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{riskLabels[entry.aiRiskLevel]}</span>
                          </div>
                        </div>
                        <span className="text-xs text-gray-400">{entry.createdAt ? new Date(entry.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Just now'}</span>
                      </div>
                      {entry.entryText && (
                        <p className="text-gray-700 text-sm mb-3 leading-relaxed line-clamp-3">{entry.entryText}</p>
                      )}
                      {entry.aiEmotions?.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {entry.aiEmotions.map((em, i) => <span key={i} className="px-2 py-0.5 bg-indigo-100 text-indigo-600 rounded-full text-xs capitalize">{em}</span>)}
                        </div>
                      )}
                      {entry.aiInsights && (
                        <p className="text-xs text-gray-500 mt-2 italic">💡 {entry.aiInsights}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </>
  );
};

export default Journal;
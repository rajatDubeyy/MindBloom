import React, { useState, useEffect, useRef } from 'react';
import Navbar from './Navbar';
import { useHabitBlockchain } from '../context/HabitBlockchainContext';
import { toast } from 'react-toastify';

const FocusForestTimer = () => {
  // Timer state
  const [customMinutes, setCustomMinutes] = useState(25);
  const [seconds, setSeconds] = useState(1500);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionComplete, setSessionComplete] = useState(false);
  const [rewardClaimed, setRewardClaimed] = useState(false);

  // Camera / presence state
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const animationRef = useRef(null);
  const modelRef = useRef(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [modelLoading, setModelLoading] = useState(true);

  // Presence tracking
  const [userPresent, setUserPresent] = useState(true);
  const [distractedSeconds, setDistractedSeconds] = useState(0);
  const [distractedWarning, setDistractedWarning] = useState(false);
  const userPresentRef = useRef(true);
  const isRunningRef = useRef(false);
  const distractedSecondsRef = useRef(0);
  const distractedIntervalRef = useRef(null);

  const {
    account,
    connectWallet,
    completeTask,
    userData,
    isLoading,
    loadUserData,
  } = useHabitBlockchain();

  // Keep isRunning in a ref for use in animation loop
  useEffect(() => {
    isRunningRef.current = isRunning;
  }, [isRunning]);

  // Load TF face detection scripts
  useEffect(() => {
    const loadCamera = async () => {
      try {
        if (!window.faceLandmarksDetection) {
          const scripts = [
            'https://unpkg.com/@tensorflow/tfjs-core@2.4.0/dist/tf-core.js',
            'https://unpkg.com/@tensorflow/tfjs-converter@2.4.0/dist/tf-converter.js',
            'https://unpkg.com/@tensorflow/tfjs-backend-webgl@2.4.0/dist/tf-backend-webgl.js',
            'https://unpkg.com/@tensorflow-models/face-landmarks-detection@0.0.1/dist/face-landmarks-detection.js',
          ];
          for (const src of scripts) {
            await new Promise((resolve, reject) => {
              if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
              const s = document.createElement('script');
              s.src = src;
              s.onload = resolve;
              s.onerror = reject;
              document.head.appendChild(s);
            });
          }
        }

        // Start camera
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        const video = videoRef.current;
        video.srcObject = stream;

        await new Promise(resolve => {
          video.onloadedmetadata = () => {
            video.width = video.videoWidth;
            video.height = video.videoHeight;
            if (canvasRef.current) {
              canvasRef.current.width = video.videoWidth;
              canvasRef.current.height = video.videoHeight;
            }
            resolve();
          };
        });

        const model = await window.faceLandmarksDetection.load(
          window.faceLandmarksDetection.SupportedPackages.mediapipeFacemesh,
          { maxFaces: 1 }
        );
        modelRef.current = model;
        setModelLoading(false);
        setCameraReady(true);
        startDetectionLoop(model);
      } catch (err) {
        console.error('Camera init error:', err);
        setCameraError('Camera access denied or unavailable.');
        setModelLoading(false);
      }
    };

    loadCamera();

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      if (distractedIntervalRef.current) clearInterval(distractedIntervalRef.current);
      if (videoRef.current?.srcObject) {
        videoRef.current.srcObject.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  const startDetectionLoop = (model) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const ctx = canvas.getContext('2d');

    const loop = async () => {
      try {
        const predictions = await model.estimateFaces({ input: video });
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const present = predictions.length > 0;

        if (present !== userPresentRef.current) {
          userPresentRef.current = present;
          setUserPresent(present);

          if (!present && isRunningRef.current) {
            // user left — start distracted counter
            setDistractedWarning(true);
            if (!distractedIntervalRef.current) {
              distractedIntervalRef.current = setInterval(() => {
                distractedSecondsRef.current += 1;
                setDistractedSeconds(distractedSecondsRef.current);
              }, 1000);
            }
          } else if (present) {
            // user returned
            setDistractedWarning(false);
            if (distractedIntervalRef.current) {
              clearInterval(distractedIntervalRef.current);
              distractedIntervalRef.current = null;
            }
          }
        }

        // Draw a presence indicator dot
        if (present) {
          // Draw bounding box loosely from first face
          const face = predictions[0];
          const pts = face.scaledMesh || [];
          if (pts.length > 0) {
            ctx.strokeStyle = '#818cf8';
            ctx.lineWidth = 2;
            // Draw a few eye landmarks for visual feedback
            const landmarks = [...(face.annotations?.leftEyeUpper0 || []), ...(face.annotations?.rightEyeUpper0 || [])];
            landmarks.forEach(([x, y]) => {
              ctx.beginPath();
              ctx.arc(x, y, 2.5, 0, Math.PI * 2);
              ctx.fillStyle = '#818cf8';
              ctx.fill();
            });
          }
        }
      } catch (err) {
        // silently continue
      }
      animationRef.current = requestAnimationFrame(loop);
    };

    animationRef.current = requestAnimationFrame(loop);
  };

  // Countdown timer
  useEffect(() => {
    let interval;
    if (isRunning && seconds > 0) {
      interval = setInterval(() => setSeconds(prev => prev - 1), 1000);
    } else if (isRunning && seconds === 0) {
      clearInterval(interval);
      setIsRunning(false);
      setSessionComplete(true);
      // stop distracted counter
      if (distractedIntervalRef.current) {
        clearInterval(distractedIntervalRef.current);
        distractedIntervalRef.current = null;
      }
    }
    return () => clearInterval(interval);
  }, [isRunning, seconds]);

  useEffect(() => {
    if (account) loadUserData();
  }, [account, loadUserData]);

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m < 10 ? '0' + m : m}:${sec < 10 ? '0' + sec : sec}`;
  };

  const focusedMinutes = sessionComplete
    ? Math.max(0, customMinutes - Math.floor(distractedSecondsRef.current / 60))
    : customMinutes;

  // 1 min = 0.5 tokens
  const calculateReward = () => Math.floor(focusedMinutes * 0.5 * 10) / 10;

  const handleStart = () => {
    if (!account) { toast.warning('Please connect your wallet to track rewards'); return; }
    setSessionComplete(false);
    setRewardClaimed(false);
    distractedSecondsRef.current = 0;
    setDistractedSeconds(0);
    setDistractedWarning(false);
    setSeconds(customMinutes * 60);
    setIsRunning(true);
  };

  const handleReset = () => {
    setIsRunning(false);
    setSessionComplete(false);
    setRewardClaimed(false);
    setDistractedWarning(false);
    if (distractedIntervalRef.current) {
      clearInterval(distractedIntervalRef.current);
      distractedIntervalRef.current = null;
    }
    distractedSecondsRef.current = 0;
    setDistractedSeconds(0);
    setSeconds(customMinutes * 60);
  };

  const handleClaimReward = async () => {
    if (!account) { toast.error('Wallet not connected.'); return; }
    if (!userData.isActive) { toast.warning('⚠️ Stake tokens first to activate your account.'); return; }

    const reward = calculateReward();
    if (reward <= 0) { toast.warning('No reward to claim — all time was distracted!'); return; }

    try {
      await completeTask(reward);
      toast.success(`🎉 You earned ${reward} tokens!`);
      setRewardClaimed(true);
    } catch (error) {
      console.error('Claim failed:', error);
      toast.error('Failed to claim reward. Please try again.');
    }
  };

  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const progress = ((customMinutes * 60 - seconds) / (customMinutes * 60)) * 100;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  const focusPct = customMinutes > 0
    ? Math.max(0, Math.round(((customMinutes * 60 - distractedSeconds) / (customMinutes * 60)) * 100))
    : 100;

  return (
    <>
      <Navbar />
      <div className="min-h-screen bg-gradient-to-br from-indigo-900 via-purple-900 to-pink-900 text-white px-4 py-10">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-4xl font-bold text-center mb-2">🌿 Focus Forest</h1>
          <p className="text-center text-purple-300 mb-8">Stay present. Earn tokens. Grow your forest.</p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* Camera Panel */}
            <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
              <div className="px-5 pt-5 pb-3">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-semibold text-purple-200 text-sm uppercase tracking-wide">Presence Camera</h2>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1
                    ${userPresent ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${userPresent ? 'bg-green-400' : 'bg-red-400'}`} />
                    {userPresent ? 'Present' : 'Away'}
                  </span>
                </div>
              </div>

              <div className="relative aspect-video bg-black/40 flex items-center justify-center mx-5 mb-5 rounded-xl overflow-hidden">
                {modelLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-black/60">
                    <svg className="animate-spin h-7 w-7 text-purple-400 mb-2" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                    </svg>
                    <p className="text-purple-300 text-xs">Starting camera…</p>
                  </div>
                )}
                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center z-10 p-4 text-center">
                    <span className="text-3xl mb-2">📵</span>
                    <p className="text-red-300 text-sm">{cameraError}</p>
                    <p className="text-purple-400 text-xs mt-1">Distraction tracking disabled.</p>
                  </div>
                )}
                <canvas
                  ref={canvasRef}
                  className="w-full h-full object-cover transform scale-x-[-1]"
                />
                <video
                  ref={videoRef}
                  autoPlay muted playsInline
                  className="absolute top-0 left-0 w-full h-full object-cover opacity-0 pointer-events-none transform scale-x-[-1]"
                />

                {/* Distraction warning overlay */}
                {distractedWarning && isRunning && (
                  <div className="absolute inset-0 border-2 border-red-500 rounded-xl pointer-events-none">
                    <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-red-500/90 text-white text-xs px-3 py-1 rounded-full font-semibold animate-pulse whitespace-nowrap">
                      ⚠️ Distraction Detected!
                    </div>
                  </div>
                )}
              </div>

              {/* Distraction Stats */}
              {isRunning || sessionComplete ? (
                <div className="px-5 pb-5 grid grid-cols-2 gap-3">
                  <div className="bg-white/5 rounded-xl p-3 text-center">
                    <p className="text-xs text-purple-400 mb-1">Focus %</p>
                    <p className={`text-lg font-bold ${focusPct >= 80 ? 'text-green-300' : focusPct >= 50 ? 'text-yellow-300' : 'text-red-300'}`}>
                      {focusPct}%
                    </p>
                  </div>
                  <div className="bg-white/5 rounded-xl p-3 text-center">
                    <p className="text-xs text-purple-400 mb-1">Away Time</p>
                    <p className="text-lg font-bold text-red-300">{formatTime(distractedSeconds)}</p>
                  </div>
                </div>
              ) : (
                <div className="px-5 pb-5">
                  <div className="bg-purple-800/30 rounded-xl p-3 text-sm text-purple-300 flex items-start gap-2">
                    <span>💡</span>
                    <span>Stay in frame while the timer runs. Leaving will be marked as a distraction and reduce your reward.</span>
                  </div>
                </div>
              )}
            </div>

            {/* Timer Panel */}
            <div className="flex flex-col gap-4">
              <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                {/* Wallet status */}
                <div className="flex items-center justify-between mb-5">
                  {account ? (
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-green-400 rounded-full" />
                      <span className="text-sm text-green-300 font-medium">{account.slice(0, 6)}…{account.slice(-4)}</span>
                      <span className="ml-2 text-xs text-purple-300">🪙 {userData?.earnedTokensFormatted ?? '0'}</span>
                    </div>
                  ) : (
                    <button
                      onClick={connectWallet}
                      className="px-3 py-1.5 text-sm bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 rounded-lg font-medium transition-all"
                    >
                      Connect Wallet
                    </button>
                  )}
                </div>

                {/* Timer input */}
                <div className="mb-5">
                  <label className="text-sm text-purple-300 block mb-2">⏱ Duration (minutes)</label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number" min="1" max="120"
                      value={customMinutes}
                      onChange={e => setCustomMinutes(Number(e.target.value))}
                      disabled={isRunning}
                      className="w-20 p-2 text-black text-center font-bold rounded-lg text-sm"
                    />
                    <div className="flex gap-2">
                      {[15, 25, 45, 60].map(m => (
                        <button
                          key={m}
                          onClick={() => { if (!isRunning) { setCustomMinutes(m); setSeconds(m * 60); } }}
                          disabled={isRunning}
                          className={`px-2 py-1 rounded-lg text-xs font-medium transition-all disabled:opacity-40 ${
                            customMinutes === m ? 'bg-purple-500 text-white' : 'bg-white/10 hover:bg-white/20 text-purple-200'
                          }`}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-purple-400 mt-2">
                    Reward: <span className="text-yellow-300 font-semibold">{calculateReward()} tokens</span>
                    <span className="ml-1 text-purple-500">(1 min = 0.5 token, deducted for time away)</span>
                  </p>
                </div>

                {/* Circular progress */}
                <div className="relative w-36 h-36 mx-auto my-6">
                  <svg className="absolute top-0 left-0 transform -rotate-90" width="144" height="144">
                    <circle cx="72" cy="72" r={radius - 2} stroke="rgba(255,255,255,0.1)" strokeWidth="8" fill="none" />
                    <circle
                      cx="72" cy="72" r={radius - 2}
                      stroke={distractedWarning ? '#ef4444' : '#818cf8'}
                      strokeWidth="8" fill="none"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.3s' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-2xl font-mono font-bold">{formatTime(seconds)}</span>
                  </div>
                </div>

                {/* Session complete */}
                {sessionComplete && (
                  <div className="mb-4 bg-white/5 border border-purple-500/30 rounded-xl p-4 text-center">
                    <p className="text-lg font-bold text-green-400 mb-1">🎉 Session Complete!</p>
                    <p className="text-sm text-purple-300 mb-3">
                      Focus: {focusPct}% • Away: {formatTime(distractedSeconds)} • Reward: <span className="text-yellow-300 font-bold">{calculateReward()} tokens</span>
                    </p>
                    {account && !rewardClaimed && (
                      <button
                        onClick={handleClaimReward}
                        disabled={isLoading || calculateReward() <= 0}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 font-semibold transition-all disabled:opacity-50"
                      >
                        {isLoading ? (
                          <span className="flex items-center justify-center gap-2">
                            <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                            </svg>
                            Processing…
                          </span>
                        ) : `🪙 Claim ${calculateReward()} Tokens via MetaMask`}
                      </button>
                    )}
                    {rewardClaimed && <p className="text-green-400 text-sm font-medium">✅ Tokens claimed!</p>}
                  </div>
                )}

                {/* Buttons */}
                {!userData.isActive && (
                  <p className="text-red-400 text-xs text-center mb-2">⚠️ Stake tokens to activate your account first.</p>
                )}
                <div className="flex gap-3">
                  <button
                    onClick={handleStart}
                    disabled={isRunning || !userData.isActive}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    ▶ Start
                  </button>
                  <button
                    onClick={handleReset}
                    className="flex-1 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 font-semibold transition-all"
                  >
                    ↩ Reset
                  </button>
                </div>
              </div>

              {/* Info card */}
              <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-purple-400 mb-2">Reward Rules</h3>
                <ul className="space-y-1.5 text-sm text-purple-200">
                  <li className="flex gap-2"><span className="text-green-400">✓</span> 1 minute in frame = <strong className="text-white">0.5 tokens</strong></li>
                  <li className="flex gap-2"><span className="text-red-400">✗</span> Time away from camera is <strong className="text-white">not counted</strong></li>
                  <li className="flex gap-2"><span className="text-yellow-400">⚡</span> Camera tracks only <strong className="text-white">one person</strong></li>
                  <li className="flex gap-2"><span className="text-indigo-400">🌿</span> Stay focused to grow your forest!</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default FocusForestTimer;
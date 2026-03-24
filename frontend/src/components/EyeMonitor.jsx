import React, { useEffect, useRef, useState } from 'react';
import { useHabitBlockchain } from '../context/HabitBlockchainContext';
import Navbar from './Navbar';

const MeditationTracker = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [model, setModel] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Session setup state
  const [sessionStarted, setSessionStarted] = useState(false);
  const [targetMinutes, setTargetMinutes] = useState(5);

  // Eye tracking state
  const [eyesClosed, setEyesClosed] = useState(false);
  const [meditationSeconds, setMeditationSeconds] = useState(0); // counts up while eyes closed
  const [sessionComplete, setSessionComplete] = useState(false);

  // Reward state
  const [showRewardPopup, setShowRewardPopup] = useState(false);
  const [rewardTokens, setRewardTokens] = useState(0);
  const [isClaiming, setIsClaiming] = useState(false);
  const [claimSuccess, setClaimSuccess] = useState(false);

  // Refs for logic
  const eyesClosedRef = useRef(false);
  const meditationTimerRef = useRef(null);
  const animationRef = useRef(null);
  const sessionStartedRef = useRef(false);
  const meditationSecondsRef = useRef(0);
  const targetSecondsRef = useRef(0);
  const sessionCompleteRef = useRef(false);

  const {
    isConnected,
    account,
    userData,
    isLoading: blockchainLoading,
    connectWallet,
    completeTask,
    displayTokens,
    error: blockchainError
  } = useHabitBlockchain();

  // Sync targetMinutes into ref for animation loop
  useEffect(() => {
    targetSecondsRef.current = targetMinutes * 60;
  }, [targetMinutes]);

  // Load TF scripts and model
  useEffect(() => {
    const loadScripts = async () => {
      try {
        if (window.faceLandmarksDetection) {
          await initializeCamera();
          return;
        }
        const scripts = [
          'https://unpkg.com/@tensorflow/tfjs-core@2.4.0/dist/tf-core.js',
          'https://unpkg.com/@tensorflow/tfjs-converter@2.4.0/dist/tf-converter.js',
          'https://unpkg.com/@tensorflow/tfjs-backend-webgl@2.4.0/dist/tf-backend-webgl.js',
          'https://unpkg.com/@tensorflow-models/face-landmarks-detection@0.0.1/dist/face-landmarks-detection.js'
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
        await initializeCamera();
      } catch (err) {
        console.error('Failed to load scripts:', err);
        setLoadError('Failed to load face detection library. Please refresh.');
        setIsLoading(false);
      }
    };

    loadScripts();

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      if (meditationTimerRef.current) clearInterval(meditationTimerRef.current);
      // Stop camera
      if (videoRef.current?.srcObject) {
        videoRef.current.srcObject.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  const initializeCamera = async () => {
    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      video.srcObject = stream;
      await new Promise((resolve) => {
        video.onloadedmetadata = () => {
          video.width = video.videoWidth;
          video.height = video.videoHeight;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          resolve();
        };
      });

      const loadedModel = await window.faceLandmarksDetection.load(
        window.faceLandmarksDetection.SupportedPackages.mediapipeFacemesh,
        { maxFaces: 1 } // Single person tracking
      );
      setModel(loadedModel);
      setIsLoading(false);
      renderLoop(loadedModel);
    } catch (err) {
      console.error('Camera/model init error:', err);
      setLoadError('Could not access camera. Please allow camera permissions.');
      setIsLoading(false);
    }
  };

  const renderLoop = async (currentModel) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!currentModel || !video || !canvas) return;

    const ctx = canvas.getContext('2d');

    const loop = async () => {
      try {
        const predictions = await currentModel.estimateFaces({ input: video });

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        // Only process the FIRST face (single-person tracking)
        if (predictions.length > 0) {
          const prediction = predictions[0];
          processEyeState(prediction, ctx);
        } else {
          // No face detected — treat as eyes open (interrupt)
          if (eyesClosedRef.current && sessionStartedRef.current) {
            handleEyesOpen();
          }
        }
      } catch (err) {
        // silently continue
      }

      animationRef.current = requestAnimationFrame(loop);
    };

    animationRef.current = requestAnimationFrame(loop);
  };

  const processEyeState = (prediction, ctx) => {
    const rightEyeUpper0 = prediction.annotations.rightEyeUpper0;
    const rightEyeLower0 = prediction.annotations.rightEyeLower0;
    const leftEyeUpper0 = prediction.annotations.leftEyeUpper0;
    const leftEyeLower0 = prediction.annotations.leftEyeLower0;

    const rightDist = Math.abs(rightEyeUpper0[3][1] - rightEyeLower0[4][1]);
    const leftDist = Math.abs(leftEyeUpper0[3][1] - leftEyeLower0[4][1]);

    const closed = rightDist < 7 || leftDist < 7;
    const open = rightDist > 9 && leftDist > 9;

    // Draw eye landmarks
    const color = closed ? '#818cf8' : '#f472b6';
    ctx.fillStyle = color;
    [...rightEyeUpper0, ...rightEyeLower0, ...leftEyeUpper0, ...leftEyeLower0].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });

    if (!sessionStartedRef.current) return;
    if (sessionCompleteRef.current) return;

    if (closed && !eyesClosedRef.current) {
      handleEyesClosed();
    } else if (open && eyesClosedRef.current) {
      handleEyesOpen();
    }
  };

  const handleEyesClosed = () => {
    eyesClosedRef.current = true;
    setEyesClosed(true);

    // Start meditation countdown timer
    if (meditationTimerRef.current) clearInterval(meditationTimerRef.current);
    meditationTimerRef.current = setInterval(() => {
      meditationSecondsRef.current += 1;
      setMeditationSeconds(meditationSecondsRef.current);

      // Check if target reached
      if (meditationSecondsRef.current >= targetSecondsRef.current) {
        completeSession();
      }
    }, 1000);
  };

  const handleEyesOpen = () => {
    eyesClosedRef.current = false;
    setEyesClosed(false);

    // Reset timer
    if (meditationTimerRef.current) {
      clearInterval(meditationTimerRef.current);
      meditationTimerRef.current = null;
    }
    meditationSecondsRef.current = 0;
    setMeditationSeconds(0);
  };

  const completeSession = () => {
    sessionCompleteRef.current = true;
    setSessionComplete(true);
    if (meditationTimerRef.current) clearInterval(meditationTimerRef.current);

    const tokens = targetMinutes; // 1 min = 1 token
    setRewardTokens(tokens);
    setShowRewardPopup(true);
  };

  const startSession = () => {
    if (targetMinutes < 1) return;
    targetSecondsRef.current = targetMinutes * 60;
    meditationSecondsRef.current = 0;
    sessionCompleteRef.current = false;
    setMeditationSeconds(0);
    setSessionComplete(false);
    setClaimSuccess(false);
    setShowRewardPopup(false);
    sessionStartedRef.current = true;
    setSessionStarted(true);
  };

  const resetSession = () => {
    sessionStartedRef.current = false;
    eyesClosedRef.current = false;
    sessionCompleteRef.current = false;
    if (meditationTimerRef.current) clearInterval(meditationTimerRef.current);
    meditationSecondsRef.current = 0;
    setSessionStarted(false);
    setMeditationSeconds(0);
    setEyesClosed(false);
    setSessionComplete(false);
    setShowRewardPopup(false);
    setClaimSuccess(false);
  };

  const claimReward = async () => {
    if (!isConnected || isClaiming) return;
    setIsClaiming(true);
    try {
      await completeTask(rewardTokens);
      setClaimSuccess(true);
      setTimeout(() => {
        setShowRewardPopup(false);
        resetSession();
      }, 3000);
    } catch (err) {
      console.error('Claim failed:', err);
      alert('Transaction failed. Please check MetaMask and try again.');
    } finally {
      setIsClaiming(false);
    }
  };

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const progress = targetMinutes > 0
    ? Math.min((meditationSeconds / (targetMinutes * 60)) * 100, 100)
    : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-900 via-purple-900 to-pink-900 text-white">
      <Navbar />

      {/* Token Reward Popup */}
      {showRewardPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-gradient-to-br from-indigo-800/90 to-purple-900/90 border border-purple-500/50 rounded-2xl p-8 max-w-sm w-full mx-4 shadow-2xl text-center">
            {claimSuccess ? (
              <>
                <div className="text-6xl mb-4 animate-bounce">✅</div>
                <h2 className="text-2xl font-bold text-green-400 mb-2">Tokens Claimed!</h2>
                <p className="text-purple-200">+{rewardTokens} MBT added to your wallet.</p>
              </>
            ) : (
              <>
                <div className="text-6xl mb-4">🧘</div>
                <h2 className="text-3xl font-bold mb-2 bg-gradient-to-r from-indigo-300 to-purple-300 bg-clip-text text-transparent">
                  Session Complete!
                </h2>
                <p className="text-purple-200 mb-1">You meditated for <span className="font-bold text-white">{targetMinutes} minute{targetMinutes !== 1 ? 's' : ''}</span></p>
                <p className="text-purple-200 mb-6">with your eyes closed 🎉</p>

                <div className="bg-purple-800/50 border border-purple-500/40 rounded-xl p-5 mb-6">
                  <div className="flex items-center justify-center gap-3 mb-1">
                    <span className="text-4xl">🪙</span>
                    <span className="text-5xl font-extrabold text-yellow-300">{rewardTokens}</span>
                  </div>
                  <p className="text-sm text-purple-300">MindBloom Tokens Earned</p>
                  <p className="text-xs text-purple-400 mt-1">1 min = 1 token</p>
                </div>

                {!isConnected ? (
                  <div>
                    <p className="text-yellow-300 text-sm mb-3">Connect your wallet to claim tokens.</p>
                    <button
                      onClick={connectWallet}
                      className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 font-semibold transition-all"
                    >
                      Connect Wallet
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <button
                      onClick={claimReward}
                      disabled={isClaiming}
                      className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 font-semibold transition-all disabled:opacity-50"
                    >
                      {isClaiming ? (
                        <span className="flex items-center justify-center gap-2">
                          <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                          </svg>
                          Claiming via MetaMask...
                        </span>
                      ) : '🎯 Claim Tokens'}
                    </button>
                    <button
                      onClick={() => { setShowRewardPopup(false); resetSession(); }}
                      className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/20 text-purple-200 text-sm transition-all"
                    >
                      Skip for now
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-4 py-10">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-2">🧘 Eye Meditation Tracker</h1>
          <p className="text-purple-300">Close your eyes to meditate. Keep them closed to earn tokens.</p>
        </div>

        {/* Wallet / Connection Bar */}
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4 mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className={`w-2.5 h-2.5 rounded-full ${isConnected ? 'bg-green-400' : 'bg-red-400'}`} />
            <span className="text-sm text-purple-200">
              {isConnected ? `${account?.slice(0, 6)}...${account?.slice(-4)}` : 'Wallet not connected'}
            </span>
          </div>
          {isConnected && userData && (
            <div className="flex items-center gap-2 bg-purple-800/50 px-3 py-1.5 rounded-lg">
              <span className="text-yellow-300">🪙</span>
              <span className="text-sm font-semibold">{userData.earnedTokensFormatted ?? '0'} MBT</span>
            </div>
          )}
          {!isConnected && (
            <button
              onClick={connectWallet}
              disabled={blockchainLoading}
              className="px-4 py-2 text-sm bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 rounded-lg font-medium transition-all disabled:opacity-50"
            >
              {blockchainLoading ? 'Connecting...' : 'Connect Wallet'}
            </button>
          )}
          {blockchainError && (
            <p className="w-full text-xs text-red-400 mt-1">{blockchainError}</p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Camera Feed */}
          <div className="relative">
            <div className="bg-black/40 border border-white/10 rounded-2xl overflow-hidden aspect-video flex items-center justify-center">
              {isLoading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-black/60">
                  <svg className="animate-spin h-8 w-8 text-purple-400 mb-3" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                  <p className="text-purple-300 text-sm">Loading face detection…</p>
                </div>
              )}
              {loadError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center z-10 p-4 text-center">
                  <span className="text-4xl mb-3">⚠️</span>
                  <p className="text-red-300 text-sm">{loadError}</p>
                </div>
              )}
              <canvas
                ref={canvasRef}
                className="w-full h-full object-cover transform scale-x-[-1]"
              />
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="absolute top-0 left-0 w-full h-full object-cover opacity-0 pointer-events-none transform scale-x-[-1]"
              />

              {/* Status overlay badges */}
              {sessionStarted && !sessionComplete && (
                <div className={`absolute top-3 left-3 px-3 py-1 rounded-full text-sm font-semibold flex items-center gap-1.5 shadow-lg
                  ${eyesClosed
                    ? 'bg-indigo-500/90 text-white animate-pulse'
                    : 'bg-red-500/90 text-white'}`}>
                  <span className={`w-2 h-2 rounded-full ${eyesClosed ? 'bg-green-300' : 'bg-red-300'}`} />
                  {eyesClosed ? '😌 Eyes Closed' : '👀 Eyes Open'}
                </div>
              )}
              {sessionComplete && (
                <div className="absolute top-3 left-3 px-3 py-1 rounded-full text-sm font-semibold bg-green-500/90 text-white shadow-lg">
                  ✅ Session Done!
                </div>
              )}
            </div>
          </div>

          {/* Controls & Stats */}
          <div className="flex flex-col gap-4">
            {/* Session Setup */}
            {!sessionStarted && (
              <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                <h2 className="text-lg font-semibold mb-4 text-purple-200">Set Meditation Goal</h2>
                <div className="mb-4">
                  <label className="block text-sm text-purple-300 mb-2">
                    Duration: <span className="font-bold text-white">{targetMinutes} min</span>
                    <span className="ml-2 text-purple-400 text-xs">= {targetMinutes} token{targetMinutes !== 1 ? 's' : ''}</span>
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={60}
                    value={targetMinutes}
                    onChange={e => setTargetMinutes(Number(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-xs text-purple-400 mt-1">
                    <span>1 min</span>
                    <span>60 min</span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 mb-4">
                  {[5, 10, 15, 20].map(m => (
                    <button
                      key={m}
                      onClick={() => setTargetMinutes(m)}
                      className={`py-2 rounded-lg text-sm font-medium transition-all ${
                        targetMinutes === m
                          ? 'bg-purple-500 text-white'
                          : 'bg-white/10 hover:bg-white/20 text-purple-200'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>

                <div className="bg-purple-800/30 rounded-xl p-3 mb-4 text-sm text-purple-300 flex items-start gap-2">
                  <span>💡</span>
                  <span>Eyes must stay closed for the full duration. Opening your eyes will reset the timer.</span>
                </div>

                <button
                  onClick={startSession}
                  disabled={isLoading || !!loadError}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 font-semibold text-lg transition-all transform hover:scale-[1.02] disabled:opacity-40 disabled:cursor-not-allowed shadow-lg"
                >
                  {isLoading ? 'Loading Camera…' : '▶ Start Meditation'}
                </button>
              </div>
            )}

            {/* Live Progress */}
            {sessionStarted && (
              <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                <h2 className="text-lg font-semibold mb-4 text-purple-200">Live Progress</h2>

                {/* Ring / Progress Bar */}
                <div className="relative mb-4">
                  <div className="flex justify-between text-sm text-purple-300 mb-1">
                    <span>{eyesClosed ? '😌 Eyes closed — timer running' : '👀 Open eyes detected — timer paused'}</span>
                    <span>{formatTime(meditationSeconds)} / {formatTime(targetMinutes * 60)}</span>
                  </div>
                  <div className="w-full bg-white/10 rounded-full h-3 overflow-hidden">
                    <div
                      className={`h-3 rounded-full transition-all duration-500 ${
                        eyesClosed
                          ? 'bg-gradient-to-r from-indigo-400 to-purple-500'
                          : 'bg-white/20'
                      }`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="text-right text-xs text-purple-400 mt-1">{Math.round(progress)}%</div>
                </div>

                {/* Stats row */}
                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div className="bg-white/5 rounded-xl p-3 text-center">
                    <p className="text-xs text-purple-400 mb-1">Goal</p>
                    <p className="text-lg font-bold">{targetMinutes}m</p>
                  </div>
                  <div className="bg-white/5 rounded-xl p-3 text-center">
                    <p className="text-xs text-purple-400 mb-1">Progress</p>
                    <p className="text-lg font-bold text-indigo-300">{formatTime(meditationSeconds)}</p>
                  </div>
                  <div className="bg-white/5 rounded-xl p-3 text-center">
                    <p className="text-xs text-purple-400 mb-1">Reward</p>
                    <p className="text-lg font-bold text-yellow-300">🪙 {targetMinutes}</p>
                  </div>
                </div>

                <button
                  onClick={resetSession}
                  className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/20 text-purple-200 text-sm transition-all"
                >
                  ↩ Cancel & Reset
                </button>
              </div>
            )}

            {/* Instructions */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-purple-300 uppercase tracking-wide mb-3">How It Works</h3>
              <ul className="space-y-2 text-sm text-purple-200">
                <li className="flex items-start gap-2"><span className="text-indigo-400 mt-0.5">1.</span> Set your meditation duration above.</li>
                <li className="flex items-start gap-2"><span className="text-indigo-400 mt-0.5">2.</span> Press <strong className="text-white">Start Meditation</strong>.</li>
                <li className="flex items-start gap-2"><span className="text-indigo-400 mt-0.5">3.</span> Close your eyes — timer begins automatically.</li>
                <li className="flex items-start gap-2"><span className="text-red-400 mt-0.5">⚠</span> Opening eyes resets the timer completely.</li>
                <li className="flex items-start gap-2"><span className="text-yellow-400 mt-0.5">🪙</span> Earn <strong className="text-white">1 token per minute</strong> on successful completion.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MeditationTracker;
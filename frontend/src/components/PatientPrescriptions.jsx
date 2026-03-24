import React, { useState, useEffect } from 'react';
import { Download, FileText, User, Calendar, AlertCircle, Loader2, Inbox } from 'lucide-react';
import Navbar from './Navbar';

const BACKEND = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
const PINATA_GATEWAY = import.meta.env.VITE_PINATA_GATEWAY || 'https://gateway.pinata.cloud';

const PatientPrescriptions = () => {
  const [prescriptions, setPrescriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [patientEmail, setPatientEmail] = useState('');
  const [searchEmail, setSearchEmail] = useState('');

  // On mount, pre-fill email from logged-in user
  useEffect(() => {
    const saved = localStorage.getItem('user');
    if (saved) {
      try {
        const user = JSON.parse(saved);
        if (user?.email) {
          setSearchEmail(user.email);
          fetchPrescriptions(user.email);
          return;
        }
      } catch (_) {}
    }
    setLoading(false);
  }, []);

  const fetchPrescriptions = async (email) => {
    if (!email || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${BACKEND}/api/prescriptions/patient/${encodeURIComponent(email.trim().toLowerCase())}`);
      if (!res.ok) throw new Error(`Server error: ${res.status}`);
      const data = await res.json();
      setPrescriptions(data.prescriptions || []);
      setPatientEmail(email.trim().toLowerCase());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    fetchPrescriptions(searchEmail);
  };

  const formatDate = (iso) =>
    new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <>
    <Navbar />
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-purple-50 to-blue-50 p-6">
      <div className="max-w-3xl mx-auto">

        {/* Header */}
        <div className="bg-white/80 backdrop-blur-sm rounded-3xl shadow-xl p-8 mb-8 border border-white/20 text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-r from-indigo-500 to-purple-500 rounded-2xl mb-4 shadow-lg">
            <FileText className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent mb-2">
            My Prescriptions
          </h1>
          <p className="text-gray-500 text-sm">Prescriptions sent to you by your therapist via IPFS</p>
        </div>

        {/* Email search */}
        <form onSubmit={handleSearch} className="bg-white/70 backdrop-blur-sm rounded-2xl shadow-md p-5 mb-8 border border-white/30 flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            value={searchEmail}
            onChange={(e) => setSearchEmail(e.target.value)}
            placeholder="your-email@example.com"
            className="flex-1 px-4 py-3 rounded-xl border border-gray-200 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition-all bg-white/70 text-sm"
            required
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 text-white font-semibold rounded-xl transition-all duration-200 shadow-md hover:shadow-lg disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {loading ? 'Loading…' : 'Fetch Prescriptions'}
          </button>
        </form>

        {/* Error */}
        {error && (
          <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-2xl p-4 mb-6">
            <AlertCircle className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
            <p className="text-red-700 text-sm">{error}</p>
          </div>
        )}

        {/* Loading skeleton */}
        {loading && !error && (
          <div className="space-y-4">
            {[1, 2].map((i) => (
              <div key={i} className="bg-white/60 rounded-2xl p-6 animate-pulse">
                <div className="h-4 bg-gray-200 rounded w-1/3 mb-3" />
                <div className="h-3 bg-gray-100 rounded w-2/3 mb-2" />
                <div className="h-3 bg-gray-100 rounded w-1/2" />
              </div>
            ))}
          </div>
        )}

        {/* Empty state */}
        {!loading && !error && patientEmail && prescriptions.length === 0 && (
          <div className="text-center py-20 text-gray-500">
            <Inbox className="w-14 h-14 mx-auto mb-4 text-gray-300" />
            <p className="text-lg font-medium">No prescriptions found</p>
            <p className="text-sm mt-1">No prescriptions have been sent to <span className="font-semibold">{patientEmail}</span> yet.</p>
          </div>
        )}

        {/* Prescription cards */}
        {!loading && prescriptions.length > 0 && (
          <div className="space-y-5">
            {prescriptions.map((rx) => (
              <div
                key={rx._id}
                className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-md border border-white/30 p-6 hover:shadow-lg transition-all duration-200"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    {/* Icon */}
                    <div className="flex-shrink-0 p-3 bg-gradient-to-r from-indigo-100 to-purple-100 rounded-xl">
                      <FileText className="w-6 h-6 text-indigo-600" />
                    </div>

                    {/* Details */}
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-800 truncate">{rx.fileName}</p>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-sm text-gray-500">
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-indigo-400" />
                          {rx.therapistUsername}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-purple-400" />
                          {formatDate(rx.createdAt)}
                        </span>
                      </div>

                      {rx.notes && (
                        <p className="text-xs text-gray-500 mt-2 border-t border-gray-100 pt-2 line-clamp-2">
                          {rx.notes}
                        </p>
                      )}

                      {/* CID chip */}
                      <div className="mt-3">
                        <span className="inline-flex items-center gap-1 text-xs font-mono bg-indigo-50 text-indigo-700 px-2 py-1 rounded-lg border border-indigo-100">
                          IPFS: {rx.ipfsCID.slice(0, 20)}…
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Download button */}
                  <a
                    href={rx.gatewayUrl || `${PINATA_GATEWAY}/ipfs/${rx.ipfsCID}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-shrink-0 inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 text-white text-sm font-semibold rounded-xl shadow-md hover:shadow-lg transition-all duration-200 transform hover:scale-105"
                  >
                    <Download className="w-4 h-4" />
                    Download
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
    </>
  );
};

export default PatientPrescriptions;

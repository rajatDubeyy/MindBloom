import Prescription from '../models/Prescription.js';

// POST /api/prescriptions/send
// Called by therapist after uploading prescription PDF to IPFS
export const sendPrescription = async (req, res) => {
  try {
    const { therapistUsername, patientEmail, ipfsCID, gatewayUrl, fileName, notes } = req.body;

    if (!therapistUsername || !patientEmail || !ipfsCID || !gatewayUrl || !fileName) {
      return res.status(400).json({ message: 'Missing required fields.' });
    }

    const prescription = new Prescription({
      therapistUsername,
      patientEmail: patientEmail.toLowerCase().trim(),
      ipfsCID,
      gatewayUrl,
      fileName,
      notes: notes || '',
    });

    await prescription.save();
    return res.status(201).json({ message: 'Prescription sent successfully.', prescription });
  } catch (err) {
    console.error('sendPrescription error:', err.message);
    return res.status(500).json({ message: 'Server error.', error: err.message });
  }
};

// GET /api/prescriptions/patient/:email
// Called by the patient to retrieve their prescriptions
export const getPatientPrescriptions = async (req, res) => {
  try {
    const { email } = req.params;
    if (!email) return res.status(400).json({ message: 'Email is required.' });

    const prescriptions = await Prescription.find({
      patientEmail: email.toLowerCase().trim(),
    }).sort({ createdAt: -1 });

    return res.json({ prescriptions });
  } catch (err) {
    console.error('getPatientPrescriptions error:', err.message);
    return res.status(500).json({ message: 'Server error.', error: err.message });
  }
};

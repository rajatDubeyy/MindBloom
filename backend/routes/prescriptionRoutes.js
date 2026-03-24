import express from 'express';
import { sendPrescription, getPatientPrescriptions } from '../controllers/prescriptionController.js';

const router = express.Router();

// Therapist sends prescription CID to patient
router.post('/send', sendPrescription);

// Patient retrieves all their prescriptions by email
router.get('/patient/:email', getPatientPrescriptions);

export default router;

import mongoose from 'mongoose';

const prescriptionSchema = new mongoose.Schema(
  {
    therapistUsername: {
      type: String,
      required: true,
    },
    patientEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    ipfsCID: {
      type: String,
      required: true,
    },
    gatewayUrl: {
      type: String,
      required: true,
    },
    fileName: {
      type: String,
      required: true,
    },
    notes: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

const Prescription = mongoose.model('Prescription', prescriptionSchema);
export default Prescription;

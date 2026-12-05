import mongoose from 'mongoose';

const DangerZoneSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Please provide a danger zone name'],
      trim: true,
    },
    hazardType: {
      type: String,
      default: 'General Hazard',
      trim: true,
    },
    lat: {
      type: Number,
      required: [true, 'Latitude is required'],
    },
    lng: {
      type: Number,
      required: [true, 'Longitude is required'],
    },
    radiusMeters: {
      type: Number,
      default: 300,
      min: 50,
      max: 10000,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

DangerZoneSchema.virtual('id').get(function () {
  return this._id.toHexString();
});

DangerZoneSchema.virtual('coords').get(function () {
  return [this.lat, this.lng];
});

DangerZoneSchema.set('toJSON', { virtuals: true });
DangerZoneSchema.set('toObject', { virtuals: true });

const DangerZone = mongoose.model('DangerZone', DangerZoneSchema);
export default DangerZone;

import mongoose from 'mongoose';

const GeofenceEventSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    placeId: {
      type: String,
      default: '',
    },
    placeName: {
      type: String,
      required: [true, 'Place or zone name is required'],
      trim: true,
    },
    category: {
      type: String,
      default: 'Danger Zone',
    },
    hazardType: {
      type: String,
      default: '',
    },
    eventType: {
      type: String,
      enum: [
        'DANGER_ENTRY',
        'DANGER_EXIT',
        'SAFETY_CONFIRMED',
        'ESCALATION_TRIGGERED',
        'COUNTDOWN_INTERRUPTED',
        'ENTRY',
        'EXIT',
        'SOS_ACTIVATED',
        'SOS_CANCELLED',
        'SOS_ENDED',
      ],
      required: true,
    },
    timestamp: {
      type: String,
      default: '',
    },
    occurredAt: {
      type: Date,
      default: Date.now,
    },
    radiusMeters: {
      type: Number,
      default: 300,
    },
    coords: {
      type: [Number],
      default: undefined,
    },
    note: {
      type: String,
      default: '',
    },
    deliveryStatus: {
      type: String,
      default: '',
    },
    isSimulated: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

GeofenceEventSchema.virtual('id').get(function () {
  return this._id.toHexString();
});

GeofenceEventSchema.set('toJSON', { virtuals: true });
GeofenceEventSchema.set('toObject', { virtuals: true });

const GeofenceEvent = mongoose.model('GeofenceEvent', GeofenceEventSchema);
export default GeofenceEvent;

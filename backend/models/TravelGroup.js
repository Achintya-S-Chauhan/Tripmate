import mongoose from 'mongoose';

const GroupMemberSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['owner', 'admin', 'member'],
      default: 'member',
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    // Privacy-first opt-in controls: strictly OFF by default
    shareLocationWithGroup: {
      type: Boolean,
      default: false,
    },
    shareSafetyEventsWithGroup: {
      type: Boolean,
      default: false,
    },
    // Stores only latest opted-in snapshot (never retains unnecessary history)
    lastLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      accuracy: { type: Number, default: null },
      updatedAt: { type: Date, default: null },
      isActive: { type: Boolean, default: false },
    },
  },
  { _id: true }
);

const GroupInvitationSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      select: false,
    },
    invitedEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    invitedUserName: {
      type: String,
      default: '',
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    invitedByName: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'declined', 'revoked'],
      default: 'pending',
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true }
);

const TravelGroupSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Group name is required'],
      trim: true,
      minlength: [2, 'Group name must be at least 2 characters'],
      maxlength: [80, 'Group name cannot exceed 80 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    linkedJourney: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Journey',
      default: null,
    },
    linkedJourneyTitle: {
      type: String,
      default: '',
    },
    members: {
      type: [GroupMemberSchema],
      default: [],
    },
    invitations: {
      type: [GroupInvitationSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

TravelGroupSchema.index({ 'members.user': 1 });
TravelGroupSchema.index({ 'invitations.invitedEmail': 1, 'invitations.status': 1 });

TravelGroupSchema.virtual('id').get(function () {
  return this._id.toHexString();
});

TravelGroupSchema.set('toJSON', { virtuals: true });
TravelGroupSchema.set('toObject', { virtuals: true });

const TravelGroup = mongoose.model('TravelGroup', TravelGroupSchema);
export default TravelGroup;

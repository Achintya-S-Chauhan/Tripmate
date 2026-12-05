import mongoose from 'mongoose';

const GroupNotificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TravelGroup',
      default: null,
    },
    groupName: {
      type: String,
      default: '',
    },
    type: {
      type: String,
      enum: [
        'group_invite',
        'member_joined',
        'trip_update',
        'safety_warning',
        'safety_escalation',
        'safety_checkin',
        'sos_alert',
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    deliveryChannel: {
      type: String,
      default: 'In-App Notification (No external SMS/push gateway configured)',
    },
    read: {
      type: Boolean,
      default: false,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

GroupNotificationSchema.index({ recipient: 1, createdAt: -1 });

GroupNotificationSchema.virtual('id').get(function () {
  return this._id.toHexString();
});

GroupNotificationSchema.set('toJSON', { virtuals: true });
GroupNotificationSchema.set('toObject', { virtuals: true });

const GroupNotification = mongoose.model('GroupNotification', GroupNotificationSchema);
export default GroupNotification;

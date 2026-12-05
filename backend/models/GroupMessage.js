import mongoose from 'mongoose';

const GroupMessageSchema = new mongoose.Schema(
  {
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TravelGroup',
      required: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
    },
    senderAvatarUrl: {
      type: String,
      default: '',
    },
    type: {
      type: String,
      enum: ['text', 'activity', 'safety'],
      default: 'text',
    },
    text: {
      type: String,
      required: [true, 'Message text is required'],
      trim: true,
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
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

GroupMessageSchema.index({ group: 1, createdAt: -1 });

GroupMessageSchema.virtual('id').get(function () {
  return this._id.toHexString();
});

GroupMessageSchema.set('toJSON', { virtuals: true });
GroupMessageSchema.set('toObject', { virtuals: true });

const GroupMessage = mongoose.model('GroupMessage', GroupMessageSchema);
export default GroupMessage;

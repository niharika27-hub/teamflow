import mongoose from 'mongoose';

const workspaceSchema = new mongoose.Schema(
  {
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true, index: true },
    name: { type: String, required: [true, 'Workspace name is required'], trim: true, minlength: 2, maxlength: 80 },
    description: { type: String, default: '', maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
  },
  { timestamps: true }
);

workspaceSchema.index({ organisationId: 1, status: 1 });

export const Workspace = mongoose.model('Workspace', workspaceSchema);

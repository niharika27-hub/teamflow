import mongoose from 'mongoose';

export const TASK_STATUSES = ['todo', 'in_progress', 'in_review', 'completed'];
export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'];

// Embedded sub-document (attachments live inside the task).
const attachmentSchema = new mongoose.Schema(
  {
    filename: String,
    originalName: String,
    mimeType: String,
    size: Number,
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const taskSchema = new mongoose.Schema(
  {
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true },
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    title: { type: String, required: [true, 'Task title is required'], trim: true, minlength: 1, maxlength: 160 },
    description: { type: String, default: '', maxlength: 4000 },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: TASK_STATUSES, default: 'todo' },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'medium' },
    dueDate: { type: Date, default: null },
    attachments: [attachmentSchema],
  },
  { timestamps: true }
);

taskSchema.index({ organisationId: 1, workspaceId: 1, status: 1 });
taskSchema.index({ organisationId: 1, assignedTo: 1 });

// Virtual: overdue flag derived from dueDate + status.
taskSchema.virtual('isOverdue').get(function isOverdue() {
  return !!this.dueDate && this.status !== 'completed' && this.dueDate < new Date();
});

// Static: count of tasks that still count toward the "active task" quota.
taskSchema.statics.countActive = function countActive(organisationId) {
  return this.countDocuments({ organisationId, status: { $ne: 'completed' } });
};

taskSchema.set('toJSON', { virtuals: true, transform: (_d, r) => { delete r.id; delete r.__v; return r; } });

export const Task = mongoose.model('Task', taskSchema);

const mongoose = require('mongoose');
const { Schema } = mongoose;
const User = mongoose.model('User', new Schema({ name: { type: String, required: true },
   email: { type: String, required: true, unique: true, lowercase: true, trim: true }, 
   passwordHash: { type: String, required: true }, 
   role: { type: String, enum: ['student','lecturer','admin'], default: 'student' } }, { timestamps: true }));
const CourseClass = new Schema({ name: { type: String, trim: true }, lecturer: { type: Schema.Types.ObjectId, ref: 'User', required: true }, students: [{ type: Schema.Types.ObjectId, ref: 'User' }] });
const TextResource = new Schema({ title: { type: String, required: true, trim: true, maxlength: 120 }, content: { type: String, required: true, trim: true, maxlength: 10000 } }, { _id: true });
const FileResource = new Schema({ name: { type: String, required: true, trim: true, maxlength: 160 }, mimeType: { type: String, required: true, trim: true, maxlength: 120 }, size: { type: Number, required: true, min: 1 }, data: { type: String, required: true } }, { _id: true });
const Course = mongoose.model('Course', new Schema({ title: { type: String, required: true }, code: { type: String, required: true, unique: true }, diploma: { type: String, trim: true, maxlength: 120 }, description: String, lecturer: { type: Schema.Types.ObjectId, ref: 'User', required: true }, lecturers: [{ type: Schema.Types.ObjectId, ref: 'User' }], classes: [CourseClass], students: [{ type: Schema.Types.ObjectId, ref: 'User' }], materials: [{ title: String, url: String }], textResources: [TextResource], fileResources: [FileResource] }, { timestamps: true }));
const TimetableEntry = mongoose.model('TimetableEntry', new Schema({
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  lecturer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
  period: { type: String, required: true, trim: true, maxlength: 40 },
  startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  room: { type: String, required: true, trim: true, maxlength: 80 },
}, { timestamps: true }));
const Assignment = mongoose.model('Assignment', new Schema({ course: { type: Schema.Types.ObjectId, ref: 'Course', required: true }, title: { type: String, required: true, trim: true, maxlength: 160 }, instructions: { type: String, trim: true, maxlength: 10000 }, dueAt: Date }, { timestamps: true }));
const Submission = mongoose.model('Submission', new Schema({ assignment: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true }, student: { type: Schema.Types.ObjectId, ref: 'User', required: true }, text: { type: String, maxlength: 10000 }, fileUrl: String, file: FileResource, grade: Number, feedback: String, submittedAt: { type: Date, default: Date.now } }, { timestamps: true }));
Submission.schema.index({ assignment: 1, student: 1 }, { unique: true });
const Announcement = mongoose.model('Announcement', new Schema({ course: { type: Schema.Types.ObjectId, ref: 'Course', required: true }, author: { type: Schema.Types.ObjectId, ref: 'User', required: true }, title: { type: String, required: true, trim: true, maxlength: 160 }, body: { type: String, trim: true, maxlength: 10000 } }, { timestamps: true }));
const Message = mongoose.model('Message', new Schema({ course: { type: Schema.Types.ObjectId, ref: 'Course', required: true }, sender: { type: Schema.Types.ObjectId, ref: 'User', required: true }, text: { type: String, required: true, trim: true, maxlength: 2000 }, isTopic: { type: Boolean, default: false } }, { timestamps: true }));
const CampusAlert = mongoose.model('CampusAlert', new Schema({
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  sourceUrl: { type: String, trim: true, maxlength: 500 },
  sourceProvider: { type: String, enum: ['public_infobanjir', 'metmalaysia', 'other_official', 'none'], default: 'none' },
  sourceName: { type: String, trim: true, maxlength: 120 },
  alertType: { type: String, enum: ['general', 'external', 'class_switch'], default: 'general', index: true },
  classIds: [{ type: String }],
  status: { type: String, enum: ['active', 'resolved'], default: 'active', index: true },
}, { timestamps: true }));
const ActivityLog = mongoose.model('ActivityLog', new Schema({
  course: { type: Schema.Types.ObjectId, ref: 'Course', index: true },
  courseCode: { type: String, required: true },
  courseTitle: { type: String, required: true },
  actor: { type: Schema.Types.ObjectId, ref: 'User' },
  actorName: { type: String, required: true },
  actorRole: { type: String, enum: ['student', 'lecturer', 'admin'], required: true },
  action: { type: String, enum: ['campus_alert.published', 'campus_alert.status_changed', 'assignment.published', 'announcement.published'], required: true },
  summary: { type: String, required: true, maxlength: 500 },
  alertId: { type: String },
  assignmentId: { type: String },
  announcementId: { type: String },
}, { timestamps: true }));
module.exports = { User, Course, TimetableEntry, Assignment, Submission, Announcement, Message, CampusAlert, ActivityLog };

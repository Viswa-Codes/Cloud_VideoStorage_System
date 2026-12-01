import mongoose from 'mongoose';

// One account = one customer (e.g. Aman's company)
const accountSchema = new mongoose.Schema({
  cloudName: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  tokenVersion: { type: Number, default: 0 },
}, { timestamps: true });

// One account can have MANY api keys, each with its own role
const apiKeySchema = new mongoose.Schema({
  apiKey: { type: String, required: true, unique: true },
  secretEncrypted: { type: String, required: true },
  cloudName: { type: String, required: true },
  role: { type: String, enum: ['admin', 'upload', 'read'], required: true },
  status: { type: String, enum: ['active', 'revoked'], default: 'active' },
  lastUsedAt: Date,
}, { timestamps: true });

// NEW: one record per video. During upload it is also the MANIFEST (list of chunks).
const videoSchema = new mongoose.Schema({
  cloudName: { type: String, required: true },
  publicId: { type: String, required: true },
  status: { type: String, enum: ['UPLOADING', 'UPLOADED'], default: 'UPLOADING' },

  totalSize: { type: Number, required: true },     // bytes, declared at START
  chunkSize: { type: Number, required: true },     // e.g. 10 MB
  totalChunks: { type: Number, required: true },   // e.g. 5

  uploadTokenHash: String,                         // hash of the secret upload token
  chunks: [{                                       // chunks received so far
    n: Number,                                     //   chunk number (0, 1, 2, ...)
    size: Number,
    sha256: String,                                //   fingerprint, kept for later checks
    _id: false,
  }],
  lastActivityAt: Date,                            // for cleaning up abandoned uploads
}, { timestamps: true });

// THE CLAIM: only one video per (cloudName, publicId). A second START fails.
videoSchema.index({ cloudName: 1, publicId: 1 }, { unique: true });

export const Account = mongoose.model('Account', accountSchema);
export const ApiKey = mongoose.model('ApiKey', apiKeySchema);
export const Video = mongoose.model('Video', videoSchema);

export async function connectDb() {
  await mongoose.connect(process.env.MONGO_URL);
  await Video.init();   // make sure the unique index exists BEFORE the first upload
  console.log('Connected to MongoDB');
}
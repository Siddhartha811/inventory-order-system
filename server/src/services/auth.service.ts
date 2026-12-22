import bcrypt from "bcryptjs";
import mongoose, { Types } from "mongoose";
import { Role } from "../constants";
import { env } from "../config/env";
import { User } from "../models/User";
import { RefreshToken } from "../models/RefreshToken";
import { AppError } from "../utils/AppError";
import { signAccessToken, generateRefreshToken, hashToken } from "../utils/tokens";
import { Actor, recordAudit } from "./audit.service";

const BCRYPT_ROUNDS = 12;
const DUMMY_HASH = bcrypt.hashSync("dummy-password", BCRYPT_ROUNDS);
const DAY_MS = 24 * 60 * 60 * 1000;
const REFRESH_GRACE_MS = 10_000;

const publicUser = (u: { _id: Types.ObjectId; name: string; email: string; role: string }) => ({
  id: u._id.toString(),
  name: u.name,
  email: u.email,
  role: u.role,
});

async function issueTokens(userId: Types.ObjectId, role: Role) {
  const accessToken = signAccessToken(userId.toString(), role);
  const { raw, hash } = generateRefreshToken();
  await RefreshToken.create({
    userId,
    tokenHash: hash,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY_MS),
  });
  return { accessToken, refreshToken: raw };
}

export async function registerUser(
  input: { name: string; email: string; password: string; role: Role },
  actor: Actor
) {
  // Hash once, outside the transaction: a retried transaction must not rehash
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  return mongoose.connection.transaction(async (session) => {
    if (await User.exists({ email: input.email }).session(session)) {
      throw new AppError(409, "EMAIL_TAKEN", "A user with this email already exists");
    }

    const [user] = await User.create(
      [{ name: input.name, email: input.email, passwordHash, role: input.role }],
      { session }
    );

    await recordAudit({
      session,
      actor,
      action: "USER_CREATED",
      entityType: "User",
      entityId: user._id,
      before: null,
      after: { name: user.name, email: user.email, role: user.role, isActive: user.isActive },
    });

    return publicUser(user);
  });
}

export async function loginUser(email: string, password: string) {
  const user = await User.findOne({ email }).select("+passwordHash");
  // Always run a bcrypt compare so response time doesn't reveal whether the email exists
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || !user.isActive) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }
  const tokens = await issueTokens(user._id, user.role as Role);
  return { user: publicUser(user), ...tokens };
}

export async function rotateRefreshToken(raw: string) {
  const record = await RefreshToken.findOne({ tokenHash: hashToken(raw) });
  if (!record) throw new AppError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");

  if (record.revokedAt) {
    // Revoked by logout, password change or deactivation: just no longer valid
    if (!record.rotatedAt) {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Refresh token is no longer valid");
    }
    // Rotated moments ago: two tabs refreshing together. Not theft, so issue nothing
    // and let the client retry with the cookie the winning request just set.
    if (Date.now() - record.rotatedAt.getTime() <= REFRESH_GRACE_MS) {
      throw new AppError(409, "REFRESH_RACE", "Refresh already in progress; retry with the latest cookie");
    }
    // A rotated token replayed later is a strong theft signal: end every session
    await RefreshToken.updateMany(
      { userId: record.userId, revokedAt: { $exists: false } },
      { revokedAt: new Date() }
    );
    throw new AppError(401, "REFRESH_TOKEN_REUSED", "Refresh token reuse detected; please log in again");
  }

  if (record.expiresAt < new Date()) {
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Refresh token expired");
  }

  // Atomic claim: if two requests race with the same token, only one wins
  const now = new Date();
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: record._id, revokedAt: { $exists: false } },
    { revokedAt: now, rotatedAt: now }
  );
  if (!claimed) {
    throw new AppError(409, "REFRESH_RACE", "Refresh already in progress; retry with the latest cookie");
  }

  const user = await User.findById(record.userId);
  if (!user || !user.isActive) throw new AppError(401, "INVALID_REFRESH_TOKEN", "User is not active");

  return issueTokens(user._id, user.role as Role);
}

export async function revokeRefreshToken(raw: string) {
  await RefreshToken.updateOne(
    { tokenHash: hashToken(raw), revokedAt: { $exists: false } },
    { revokedAt: new Date() }
  );
}

export async function getProfile(userId: string) {
  const user = await User.findById(userId);
  if (!user || !user.isActive) throw new AppError(401, "UNAUTHENTICATED", "User not found or inactive");
  return publicUser(user);
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  actor: Actor
) {
  if (currentPassword === newPassword) {
    throw new AppError(400, "PASSWORD_UNCHANGED", "The new password must be different from the current one");
  }

  const user = await User.findById(userId).select("+passwordHash");
  if (!user || !user.isActive) throw new AppError(401, "UNAUTHENTICATED", "User not found or inactive");

  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new AppError(400, "INVALID_CURRENT_PASSWORD", "Current password is incorrect");
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

  await mongoose.connection.transaction(async (session) => {
    await User.updateOne({ _id: user._id }, { passwordHash }, { session });
    // Sign out every session; the caller gets a fresh one below
    await RefreshToken.updateMany(
      { userId: user._id, revokedAt: { $exists: false } },
      { revokedAt: new Date() },
      { session }
    );
    await recordAudit({
      session,
      actor,
      action: "USER_PASSWORD_CHANGED",
      entityType: "User",
      entityId: user._id,
      before: { passwordChangedAt: null },
      after: { passwordChangedAt: new Date().toISOString() }, // never the hash
    });
  });

  return issueTokens(user._id, user.role as Role);
}
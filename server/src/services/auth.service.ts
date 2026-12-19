import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { Role } from "../constants";
import { env } from "../config/env";
import { User } from "../models/User";
import { RefreshToken } from "../models/RefreshToken";
import { AppError } from "../utils/AppError";
import { signAccessToken, generateRefreshToken, hashToken } from "../utils/tokens";

const BCRYPT_ROUNDS = 12;
const DUMMY_HASH = bcrypt.hashSync("dummy-password", BCRYPT_ROUNDS);
const DAY_MS = 24 * 60 * 60 * 1000;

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

export async function registerUser(input: { name: string; email: string; password: string; role: Role }) {
  if (await User.exists({ email: input.email })) {
    throw new AppError(409, "EMAIL_TAKEN", "A user with this email already exists");
  }
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await User.create({
    name: input.name,
    email: input.email,
    passwordHash,
    role: input.role,
  });
  return publicUser(user);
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
    // A rotated token being replayed means it may have been stolen: kill every session
    await RefreshToken.updateMany(
      { userId: record.userId, revokedAt: { $exists: false } },
      { revokedAt: new Date() }
    );
    throw new AppError(401, "REFRESH_TOKEN_REUSED", "Refresh token reuse detected; please log in again");
  }
  if (record.expiresAt < new Date()) {
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Refresh token expired");
  }

  // Atomic revoke: if two requests race with the same token, only one wins
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: record._id, revokedAt: { $exists: false } },
    { revokedAt: new Date() }
  );
  if (!claimed) throw new AppError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");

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
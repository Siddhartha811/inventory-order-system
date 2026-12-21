import mongoose, { HydratedDocument } from "mongoose";
import { User, IUser } from "../models/User";
import { RefreshToken } from "../models/RefreshToken";
import { AppError } from "../utils/AppError";
import { escapeRegex } from "../utils/escapeRegex";
import { Actor, recordAudit } from "./audit.service";
import { ListUsersQuery, UpdateUserInput } from "../schemas/user.schemas";

type UserDoc = HydratedDocument<IUser>;

const snapshot = (u: UserDoc) => ({ role: u.role, isActive: u.isActive });

const toDto = (u: UserDoc) => ({
  id: u._id.toString(),
  name: u.name,
  email: u.email,
  role: u.role,
  isActive: u.isActive,
  createdAt: u.get("createdAt") as Date,
});

export async function listUsers(q: ListUsersQuery) {
  const filter: Record<string, unknown> = {};
  if (q.role) filter.role = q.role;
  if (q.isActive !== undefined) filter.isActive = q.isActive;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const [items, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit),
    User.countDocuments(filter),
  ]);

  return { items: items.map(toDto), meta: { page: q.page, limit: q.limit, total } };
}

export async function updateUser(id: string, input: UpdateUserInput, actor: Actor) {
  if (id.toLowerCase() === actor.id) {
    throw new AppError(409, "CANNOT_MODIFY_SELF", "You cannot change your own role or status");
  }

  return mongoose.connection.transaction(async (session) => {
    const user = await User.findById(id).session(session);
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found");

    const before = snapshot(user);
    user.set(input);
    await user.save({ session });

    // Deactivation ends every session immediately
    if (input.isActive === false && before.isActive) {
      await RefreshToken.updateMany(
        { userId: user._id, revokedAt: { $exists: false } },
        { revokedAt: new Date() },
        { session }
      );
    }

    await recordAudit({
      session,
      actor,
      action: "USER_UPDATED",
      entityType: "User",
      entityId: user._id,
      before,
      after: snapshot(user),
    });

    return toDto(user);
  });
}
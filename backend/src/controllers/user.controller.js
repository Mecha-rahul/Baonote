import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { User } from "../models/user.model.js";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { sendOtpEmail } from "../utils/email.js";

const isProd = process.env.NODE_ENV === "production";

const cookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: isProd ? "none" : "lax",
};

// Refresh cookie is only sent to /api/auth/* (smaller exposure than "/")
const refreshCookieOptions = {
  ...cookieOptions,
  path: "/api/auth",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

// Express 5 leaves req.body undefined when no JSON body was parsed, so never
// destructure it directly. Non-string values are treated as missing.
const asText = (value) => (typeof value === "string" ? value.trim() : "");

const generateOtp = () =>
  String(crypto.randomInt(0, 1000000)).padStart(6, "0");

const safeUser = (user) => ({
  _id: user._id,
  username: user.username,
  email: user.email,
  emailVerified: !!user.emailVerified,
  preferences: user.preferences,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const issueSession = async (res, user, message) => {
  const accessToken = user.generateAccessToken();
  const refreshToken = user.generateRefreshToken();

  // store only the hash, so a DB leak does not leak usable refresh tokens
  await User.updateOne(
    { _id: user._id },
    { refreshToken: hashToken(refreshToken) }
  );

  return res
    .status(200)
    .cookie("accessToken", accessToken, cookieOptions)
    .cookie("refreshToken", refreshToken, refreshCookieOptions)
    .json(
      new ApiResponse(200, { user: safeUser(user), accessToken }, message)
    );
};

const registerUser = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  // accept `name` as an alias so an older frontend build still works
  const username = asText(body.username ?? body.name);
  const email = asText(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  if (!username || !email || !password.trim()) {
    throw new ApiError(400, "Fill all the required details.");
  }

  if (!EMAIL_RE.test(email)) {
    throw new ApiError(400, "Enter a valid email.");
  }

  if (password.length < 8) {
    throw new ApiError(400, "Password must be at least 8 characters.");
  }

  const existing = await User.findOne({ email }).select("+emailVerified");

  // If an account exists and is already verified (or is a legacy account
  // created before email verification existed), block the registration.
  // If it exists but was never verified, refresh it so the owner can try again.
  if (existing && existing.emailVerified !== false) {
    throw new ApiError(409, "User already exists. Go to Login");
  }

  const otp = generateOtp();
  const otpFields = {
    otpHash: hashToken(otp),
    otpExpires: new Date(Date.now() + OTP_TTL_MS),
    otpPurpose: "verify",
  };

  let user = existing;
  try {
    if (existing) {
      existing.username = username;
      existing.password = password; // pre-save hook hashes it
      existing.emailVerified = false;
      Object.assign(existing, otpFields);
      await existing.save();
      user = existing;
    } else {
      user = await User.create({
        username,
        email,
        password,
        emailVerified: false,
        ...otpFields,
      });
    }
  } catch (err) {
    // two requests registering the same email at once: the unique index wins
    if (err?.code === 11000) {
      throw new ApiError(409, "User already exists. Go to Login");
    }
    throw err;
  }

  try {
    await sendOtpEmail({ to: email, username, otp, purpose: "verify" });
  } catch (err) {
    // Don't leave a half-usable account behind if mail fails.
    if (!existing) {
      await User.deleteOne({ _id: user._id, emailVerified: false });
    }
    throw new ApiError(
      500,
      err?.message ||
        "Could not send the verification email. Please try again."
    );
  }

  return res
    .status(201)
    .json(
      new ApiResponse(
        201,
        { email, requiresVerification: true },
        "Verification code sent to your email."
      )
    );
});

const verifyEmail = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const email = asText(body.email).toLowerCase();
  const otp = asText(body.otp);

  if (!email || !otp) {
    throw new ApiError(400, "Email and code are required.");
  }

  const user = await User.findOne({ email }).select(
    "+otpHash +otpExpires +otpPurpose +emailVerified"
  );

  if (!user) {
    throw new ApiError(400, "Invalid or expired code.");
  }

  if (user.emailVerified) {
    // Already verified; just let them log in normally.
    return res
      .status(200)
      .json(
        new ApiResponse(200, { email, alreadyVerified: true }, "Email already verified. Please log in.")
      );
  }

  if (
    !user.otpHash ||
    user.otpPurpose !== "verify" ||
    !user.otpExpires ||
    user.otpExpires.getTime() < Date.now() ||
    user.otpHash !== hashToken(otp)
  ) {
    throw new ApiError(400, "Invalid or expired code.");
  }

  user.emailVerified = true;
  user.otpHash = undefined;
  user.otpExpires = undefined;
  user.otpPurpose = undefined;
  await user.save();

  return issueSession(res, user, "Email verified. You're logged in.");
});

const resendVerificationOtp = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const email = asText(body.email).toLowerCase();

  if (!email) {
    throw new ApiError(400, "Email is required.");
  }

  const user = await User.findOne({ email }).select("+emailVerified");
  // Always respond the same way to avoid leaking which emails exist.
  if (!user || user.emailVerified !== false) {
    return res
      .status(200)
      .json(new ApiResponse(200, {}, "If that account needs verification, a new code was sent."));
  }

  const otp = generateOtp();
  await User.updateOne(
    { _id: user._id },
    {
      otpHash: hashToken(otp),
      otpExpires: new Date(Date.now() + OTP_TTL_MS),
      otpPurpose: "verify",
    }
  );

  try {
    await sendOtpEmail({ to: email, username: user.username, otp, purpose: "verify" });
  } catch (err) {
    throw new ApiError(
      500,
      err?.message || "Could not send the verification email. Please try again."
    );
  }

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "A new verification code was sent."));
});

const loginUser = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const email = asText(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    throw new ApiError(400, "Email and password are required.");
  }

  const user = await User.findOne({ email }).select("+password +emailVerified");
  if (!user) {
    throw new ApiError(401, "Invalid email or password.");
  }

  const isValid = await user.isPasswordCorrect(password);
  if (!isValid) {
    throw new ApiError(401, "Invalid email or password.");
  }

  if (user.emailVerified === false) {
    throw new ApiError(403, "Please verify your email before logging in.", [
      "EMAIL_NOT_VERIFIED",
    ]);
  }

  return issueSession(res, user, "Logged in successfully");
});

const forgotPassword = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const email = asText(body.email).toLowerCase();

  if (!email) {
    throw new ApiError(400, "Email is required.");
  }

  const genericMsg =
    "If an account exists for this email, a reset code was sent.";

  const user = await User.findOne({ email }).select("+emailVerified");
  // Don't reveal whether the email exists.
  if (!user) {
    return res.status(200).json(new ApiResponse(200, {}, genericMsg));
  }

  const otp = generateOtp();
  await User.updateOne(
    { _id: user._id },
    {
      otpHash: hashToken(otp),
      otpExpires: new Date(Date.now() + OTP_TTL_MS),
      otpPurpose: "reset",
    }
  );

  try {
    await sendOtpEmail({ to: email, username: user.username, otp, purpose: "reset" });
  } catch (err) {
    throw new ApiError(
      500,
      err?.message || "Could not send the reset email. Please try again."
    );
  }

  return res.status(200).json(new ApiResponse(200, {}, genericMsg));
});

const resetPassword = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const email = asText(body.email).toLowerCase();
  const otp = asText(body.otp);
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (!email || !otp || !newPassword) {
    throw new ApiError(400, "Email, code and new password are required.");
  }

  if (newPassword.length < 8) {
    throw new ApiError(400, "Password must be at least 8 characters.");
  }

  const user = await User.findOne({ email }).select(
    "+otpHash +otpExpires +otpPurpose +password"
  );

  if (
    !user ||
    !user.otpHash ||
    user.otpPurpose !== "reset" ||
    !user.otpExpires ||
    user.otpExpires.getTime() < Date.now() ||
    user.otpHash !== hashToken(otp)
  ) {
    throw new ApiError(400, "Invalid or expired code.");
  }

  user.password = newPassword; // pre-save hook hashes it
  user.emailVerified = true; // proving inbox ownership verifies the email too
  user.otpHash = undefined;
  user.otpExpires = undefined;
  user.otpPurpose = undefined;
  // Invalidate existing sessions so an old refresh token can't be reused.
  user.refreshToken = undefined;
  await user.save();

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "Password reset successfully. Please log in."));
});

const logoutUser = asyncHandler(async (req, res) => {
  // invalidate the refresh token server-side so it cannot be reused
  await User.updateOne({ _id: req.user._id }, { $unset: { refreshToken: 1 } });

  return res
    .status(200)
    .clearCookie("accessToken", cookieOptions)
    .clearCookie("refreshToken", { ...cookieOptions, path: "/api/auth" })
    .json(new ApiResponse(200, {}, "Logged out successfully"));
});

const refreshAccessToken = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.refreshToken;
  if (!incomingToken) throw new ApiError(401, "No refresh token");

  let decoded;
  try {
    decoded = jwt.verify(incomingToken, process.env.JWT_REFRESH_SECRET);
  } catch {
    throw new ApiError(401, "Invalid or expired refresh token");
  }

  const user = await User.findById(decoded._id).select("+refreshToken");
  if (!user || !user.refreshToken || user.refreshToken !== hashToken(incomingToken)) {
    throw new ApiError(401, "Refresh token is no longer valid");
  }

  const accessToken = user.generateAccessToken();

  // IMPORTANT: verifyJWT reads the cookie BEFORE the Authorization header,
  // so the cookie must be replaced too, or the old expired one wins.
  return res
    .status(200)
    .cookie("accessToken", accessToken, cookieOptions)
    .json(new ApiResponse(200, { accessToken }, "Access token refreshed"));
});

const getCurrentUser = asyncHandler(async (req, res) => {
  return res
    .status(200)
    .json(new ApiResponse(200, req.user, "Current user fetched"));
});

export {
  registerUser,
  loginUser,
  logoutUser,
  getCurrentUser,
  refreshAccessToken,
  verifyEmail,
  resendVerificationOtp,
  forgotPassword,
  resetPassword,
};

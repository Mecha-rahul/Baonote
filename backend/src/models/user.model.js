import mongoose, { Schema } from "mongoose";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const userSchema = new Schema(
  {
    username: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, "password is required."],
      select: false, 
    },
    // SHA-256 hash of the current refresh token (never store the raw token)
    refreshToken: {
      type: String,
      select: false,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    // SHA-256 hash of the active email OTP (verify or reset)
    otpHash: {
      type: String,
      select: false,
    },
    otpExpires: {
      type: Date,
      select: false,
    },
    // "verify" (email verification) or "reset" (password reset)
    otpPurpose: {
      type: String,
      enum: ["verify", "reset"],
      select: false,
    },
    preferences: {
      theme: { type: String,
      enum: ["light", "dark", "system"],
      default: "dark" },
    },

  },
  { timestamps: true }
);

//to hash the pass before we use it
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

//tounhash / decrypt the pass
userSchema.methods.isPasswordCorrect  = async function (password){
  return await bcrypt.compare(password,this.password)
}

userSchema.methods.generateAccessToken = function () {
  return jwt.sign({ _id: this._id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "15m", // short-lived on purpose
  });
};

userSchema.methods.generateRefreshToken = function () {
  return jwt.sign({ _id: this._id }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
  });
};


export const User = mongoose.model("User", userSchema);
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import userRouter from "./routes/user.routes.js";
import boardRouter from "./routes/board.routes.js"
import itemRouter from "./routes/item.routes.js";
import edgeRouter from "./routes/edge.routes.js"

const app = express();

// CORS_ORIGIN can hold several comma-separated origins. A trailing slash is
// stripped because browsers never send one in the Origin header, so
// "https://app.vercel.app/" would otherwise never match. Credentials (cookies)
// require an exact origin, so a wildcard is not an option here.
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // no Origin header = curl, Postman, server-to-server: allow
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));  
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(cookieParser());

app.get("/", (req, res) => {
  res.status(200).json({ success: true, message: "Backend API is running" });
});

// Lightweight health/wake endpoint (useful for uptime pings / cron jobs on Render)
app.get("/api/health", (req, res) => {
  res.status(200).json({ success: true, message: "ok" });
});

app.use("/api/auth", userRouter);
app.use("/api/boards" , boardRouter ) ;
app.use("/api", itemRouter); 
app.use("/api" , edgeRouter);


app.use((err, _req, res, _next) => {
  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
});

export default app;
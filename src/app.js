import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import authRoutes from "./routes/authRoutes.js";
import taskRoutes from "./routes/taskRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import extraRoutes from "./routes/extraRoutes.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";

const app = express();
app.set("trust proxy", 1);

export const allowedClientOrigins = [...new Set([
  "http://localhost:5173",
  "https://pulsework-ai-two.vercel.app",
  ...(process.env.CLIENT_URL || "").split(",").map(origin => origin.trim()).filter(Boolean)
])];

app.use(helmet());
app.use(cors({ origin: allowedClientOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 200, standardHeaders: true, legacyHeaders: false }));

app.get("/", (req, res) => res.send("PulseWorks AI API is running"));
app.use("/api/auth", authRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/users", userRoutes);
app.use("/api", extraRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;

// server.js
import express from "express";
import cors from "cors";
import fetch from "node-fetch";
import dotenv from "dotenv";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { body, validationResult } from "express-validator";
import winston from "winston";

// Load environment variables
dotenv.config();

// Configure logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(winston.format.colorize(), winston.format.simple()),
    }),
  ],
});

// Validate required environment variables
const requiredEnvVars = ["SMTP2GO_API_KEY", "RECEIVER_EMAIL_ADDRESS", "SENDER_EMAIL_ADDRESS"];
const missingEnvVars = requiredEnvVars.filter((envVar) => !process.env[envVar]);
if (missingEnvVars.length > 0) {
  logger.error(`Missing required environment variables: ${missingEnvVars.join(", ")}`);
  process.exit(1);
}

const app = express();

// Security middleware
app.use(helmet());

// Rate limiting - 10 requests per 15 minutes per IP
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // limit each IP to 10 requests per windowMs
  message: {
    error: "Too many requests from this IP, please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// CORS configuration
const allowedOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(",").map((origin) => origin.trim())
  : ["http://localhost:5173", "https://connerpohlinstruction.com"];

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);
      if (allowedOrigins.indexOf(origin) !== -1) {
        return callback(null, true);
      } else {
        return callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);

// Body parsing middleware
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Request logging middleware
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get("User-Agent"),
  });
  next();
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Basic root endpoint
app.get("/", (req, res) => {
  res.json({
    message: "Contact Form API",
    version: "1.0.0",
    status: "running",
    endpoints: {
      health: "/health",
      contact: "/api/contact",
    },
  });
});

// Contact endpoint with validation
app.post(
  "/api/contact",
  limiter, // Apply rate limiting to this endpoint
  [
    body("name")
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage("Name must be between 1 and 100 characters")
      .escape(),
    body("email").isEmail().withMessage("Must provide a valid email address").normalizeEmail(),
    body("phone").optional().isMobilePhone().withMessage("Must provide a valid phone number"),
    body("message")
      .trim()
      .isLength({ min: 1, max: 2000 })
      .withMessage("Message must be between 1 and 2000 characters")
      .escape(),
  ],
  async (req, res) => {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      logger.warn("Validation failed", {
        errors: errors.array(),
        ip: req.ip,
      });
      return res.status(400).json({
        success: false,
        error: "Invalid input data",
        details: errors.array(),
      });
    }

    const { name, email, phone, message } = req.body;

    logger.info("Processing contact form submission", {
      name,
      email: email.substring(0, 3) + "***", // Log partial email for privacy
      hasPhone: !!phone,
      messageLength: message.length,
      ip: req.ip,
    });

    try {
      const emailPayload = {
        api_key: process.env.SMTP2GO_API_KEY,
        to: [process.env.RECEIVER_EMAIL_ADDRESS],
        sender: process.env.SENDER_EMAIL_ADDRESS,
        subject: `New Contact Form Message from ${name}`,
        text_body: `
Name: ${name}
Email: ${email}
${phone ? `Phone: ${phone}` : ""}
Message:
${message}

---
Sent via Contact Form API
Time: ${new Date().toISOString()}
IP: ${req.ip}
`,
        html_body: `
<h2>New Contact Form Message</h2>
<p><strong>Name:</strong> ${name}</p>
<p><strong>Email:</strong> ${email}</p>
${phone ? `<p><strong>Phone:</strong> ${phone}</p>` : ""}
<h3>Message:</h3>
<p>${message.replace(/\n/g, "<br>")}</p>
<hr>
<small>
  Sent via Contact Form API<br>
  Time: ${new Date().toISOString()}<br>
  IP: ${req.ip}
</small>
`,
      };

      const response = await fetch("https://api.smtp2go.com/v3/email/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Contact-API/1.0.0",
        },
        body: JSON.stringify(emailPayload),
      });

      const data = await response.json();

      if (response.ok && data.data && data.data.succeeded) {
        logger.info("Email sent successfully", {
          messageId: data.data.message_id,
          email: email.substring(0, 3) + "***",
        });
        return res.status(200).json({
          success: true,
          message: "Your message has been sent successfully!",
        });
      } else {
        logger.error("SMTP2GO API error", {
          status: response.status,
          statusText: response.statusText,
          data,
          email: email.substring(0, 3) + "***",
        });
        return res.status(500).json({
          success: false,
          error: "Failed to send email. Please try again later.",
        });
      }
    } catch (err) {
      logger.error("Server error processing contact form", {
        error: err.message,
        stack: err.stack,
        email: email.substring(0, 3) + "***",
      });
      return res.status(500).json({
        success: false,
        error: "Internal server error. Please try again later.",
      });
    }
  }
);

// Global error handler
app.use((err, req, res, next) => {
  logger.error("Unhandled error", {
    error: err.message,
    stack: err.stack,
    url: req.url,
    method: req.method,
    ip: req.ip,
  });

  if (err.message === "Not allowed by CORS") {
    return res.status(403).json({
      success: false,
      error: "CORS policy violation",
    });
  }

  res.status(500).json({
    success: false,
    error: "Internal server error",
  });
});

// 404 handler
app.use("*", (req, res) => {
  logger.warn("404 - Route not found", {
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
  });
  res.status(404).json({
    success: false,
    error: "Route not found",
    availableEndpoints: {
      health: "GET /health",
      info: "GET /",
      contact: "POST /api/contact",
    },
  });
});

// Graceful shutdown
process.on("SIGTERM", () => {
  logger.info("SIGTERM received, shutting down gracefully");
  process.exit(0);
});

process.on("SIGINT", () => {
  logger.info("SIGINT received, shutting down gracefully");
  process.exit(0);
});

// Listen on port from environment or 3000
const port = process.env.PORT || 3000;
app.listen(port, () => {
  logger.info(`Contact API server started on port ${port}`, {
    port,
    nodeVersion: process.version,
    environment: process.env.NODE_ENV || "development",
  });
});

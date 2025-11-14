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
      .withMessage("Name is required and must be between 1 and 100 characters")
      .escape(),
    body("email").isEmail().withMessage("Must provide a valid email address").normalizeEmail(),
    // Dynamic validation for additional string fields
    body("*")
      .optional()
      .if((value) => typeof value === "string")
      .trim()
      .isLength({ max: 2000 })
      .withMessage("Field must be a string with maximum 2000 characters")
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

    // Extract required fields
    const { name, email } = req.body;

    // Extract all other fields dynamically
    const additionalFields = {};
    Object.keys(req.body).forEach((key) => {
      if (key !== "name" && key !== "email") {
        // Ensure all additional fields are strings
        if (typeof req.body[key] === "string") {
          additionalFields[key] = req.body[key];
        }
      }
    });

    logger.info("Processing contact form submission", {
      name,
      email: email.substring(0, 3) + "***", // Log partial email for privacy
      additionalFieldsCount: Object.keys(additionalFields).length,
      additionalFields: Object.keys(additionalFields),
      ip: req.ip,
    });

    try {
      // Validate environment variables before making API call
      if (!process.env.SMTP2GO_API_KEY || !process.env.RECEIVER_EMAIL_ADDRESS || !process.env.SENDER_EMAIL_ADDRESS) {
        throw new Error("Missing required SMTP2GO configuration");
      }

      // Build dynamic email content
      const textFields = [`Name: ${name}`, `Email: ${email}`];
      const htmlFields = [`<p><strong>Name:</strong> ${name}</p>`, `<p><strong>Email:</strong> ${email}</p>`];

      // Add additional fields dynamically
      Object.entries(additionalFields).forEach(([key, value]) => {
        if (value && value.trim()) {
          // Format field name for display (convert camelCase to Title Case)
          const displayName = key.replace(/([A-Z])/g, " $1").replace(/^./, (str) => str.toUpperCase());
          textFields.push(`${displayName}: ${value}`);
          htmlFields.push(`<p><strong>${displayName}:</strong> ${value}</p>`);
        }
      });

      const emailPayload = {
        api_key: process.env.SMTP2GO_API_KEY,
        to: [process.env.RECEIVER_EMAIL_ADDRESS],
        sender: process.env.SENDER_EMAIL_ADDRESS,
        subject: `New Contact Form Submission from ${name}`,
        text_body: `${textFields.join("\n")}

---
Sent via Contact API
Time: ${new Date().toISOString()}
IP: ${req.ip}`,
        html_body: `<h2>New Contact Form Submission</h2>
${htmlFields.join("\n")}
<hr>
<small>
  Sent via Contact API<br>
  Time: ${new Date().toISOString()}<br>
  IP: ${req.ip}
</small>`,
      };

      // Log payload structure for debugging (without sensitive data)
      logger.info("Preparing email payload", {
        hasApiKey: !!emailPayload.api_key,
        sender: emailPayload.sender,
        receiver: emailPayload.to[0],
        subjectLength: emailPayload.subject.length,
        textBodyLength: emailPayload.text_body.length,
        htmlBodyLength: emailPayload.html_body.length,
      });

      const response = await fetch("https://api.smtp2go.com/v3/email/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Event-Inquiry-API/1.0.0",
        },
        body: JSON.stringify(emailPayload),
      });

      const data = await response.json();

      // Enhanced logging for debugging
      logger.info("SMTP2GO API response", {
        status: response.status,
        statusText: response.statusText,
        hasData: !!data,
        requestId: data?.request_id,
        succeeded: data?.data?.succeeded || 0,
        failed: data?.data?.failed || 0,
        email: email.substring(0, 3) + "***",
      });

      if (response.ok && data.data && data.data.succeeded > 0) {
        logger.info("Email sent successfully", {
          messageId: data.data.email_id,
          requestId: data.request_id,
          email: email.substring(0, 3) + "***",
        });
        return res.status(200).json({
          success: true,
          message: "Your contact form submission has been sent successfully!",
        });
      } else {
        // Enhanced error logging with more details
        const errorDetails = {
          status: response.status,
          statusText: response.statusText,
          requestId: data?.request_id,
          succeeded: data?.data?.succeeded || 0,
          failed: data?.data?.failed || 0,
          failures: data?.data?.failures || [],
          email: email.substring(0, 3) + "***",
        };

        logger.error("SMTP2GO API error", errorDetails);

        // Check for specific error patterns
        const failures = data?.data?.failures || [];
        const hasAuthError = failures.some(
          (failure) =>
            failure.includes("authentication") || failure.includes("API key") || failure.includes("unauthorized")
        );

        const hasConfigError = failures.some(
          (failure) => failure.includes("sender") || failure.includes("domain") || failure.includes("verification")
        );

        let errorMessage = "Failed to send email. Please try again later.";
        if (hasAuthError) {
          errorMessage = "Email service authentication error. Please contact support.";
        } else if (hasConfigError) {
          errorMessage = "Email service configuration error. Please contact support.";
        }

        return res.status(500).json({
          success: false,
          error: errorMessage,
          ...(process.env.NODE_ENV === "development" && { debug: errorDetails }),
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

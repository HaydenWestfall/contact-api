# Contact API

An SMTP forwarding service for handling contact form submissions securely and reliably.

## Features

- 🔒 **Security First**: Rate limiting, input validation, CORS protection, and security headers
- 📝 **Input Validation**: Comprehensive validation using express-validator
- 📊 **Structured Logging**: Winston-based logging with different log levels
- 🛡️ **Error Handling**: Graceful error handling and informative error messages
- 🚀 **Health Monitoring**: Health check endpoint for monitoring
- ⚡ **Performance**: Efficient request processing with proper middleware

## Quick Start

### Prerequisites

- Node.js 18+
- SMTP2GO account and API key

### Installation

```bash
npm install
```

### Environment Setup

Create a `.env` file in the root directory:

```env
# SMTP2GO Configuration
SMTP2GO_API_KEY=your_smtp2go_api_key
RECEIVER_EMAIL_ADDRESS=recipient@example.com
SENDER_EMAIL_ADDRESS=sender@yourdomain.com

# Server Configuration (optional)
PORT=3000
NODE_ENV=production
LOG_LEVEL=info
```

### Running the Server

```bash
# Production
npm start

# Development with auto-reload
npm run dev
```

## API Documentation

### Endpoints

#### `GET /`

Returns basic API information and available endpoints.

#### `GET /health`

Health check endpoint returning server status and uptime.

#### `POST /api/contact`

Submit a contact form message.

**Request Body:**

```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "phone": "+1234567890", // optional
  "message": "Hello, this is a test message."
}
```

**Response (Success):**

```json
{
  "success": true,
  "message": "Your message has been sent successfully!"
}
```

**Response (Error):**

```json
{
  "success": false,
  "error": "Invalid input data",
  "details": [
    {
      "msg": "Must provide a valid email address",
      "param": "email",
      "location": "body"
    }
  ]
}
```

### Rate Limiting

- **Limit**: 10 requests per 15 minutes per IP address
- **Scope**: Applied to the `/api/contact` endpoint
- **Response**: HTTP 429 with error message when exceeded

### CORS Policy

Allowed origins:

- `http://localhost:5173` (development)
- `https://connerpohlinstruction.com` (production)

## Security Features

- **Helmet.js**: Security headers protection
- **Rate Limiting**: Prevents spam and abuse
- **Input Validation**: Sanitizes and validates all inputs
- **CORS Protection**: Restricts cross-origin requests
- **Environment Variable Validation**: Ensures required config is present
- **Structured Logging**: Logs security events and errors

## Deployment

### Environment Variables Required

```env
SMTP2GO_API_KEY=your_api_key
RECEIVER_EMAIL_ADDRESS=where_to_send_emails
SENDER_EMAIL_ADDRESS=verified_sender_address
PORT=3000
NODE_ENV=production
```

### Process Management

The server handles graceful shutdowns on `SIGTERM` and `SIGINT` signals.

## Monitoring

- Health check available at `/health`
- Structured JSON logging with Winston
- Request logging with IP addresses and user agents
- Error tracking with stack traces

## Development

```bash
# Start development server with auto-reload
npm run dev

# Check for linting issues (when configured)
npm run lint
```

## License

MIT

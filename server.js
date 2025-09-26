// server.js
import express from "express";
import fetch from "node-fetch"; // If Node 18+, can use global fetch
import bodyParser from "body-parser";

const app = express();
app.use(bodyParser.json());

// Basic root endpoint
app.get("/", (req, res) => {
  res.send("Contact Form API running");
});

// Contact endpoint
app.post("/api/contact", async (req, res) => {
  const { name, email, message } = req.body;

  if (!name || !email || !message) {
    return res.status(400).json({ error: "Missing fields" });
  }

  try {
    const response = await fetch("https://api.smtp2go.com/v3/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: process.env.SMTP2GO_API_KEY, // keep secret
        to: ["youremail@yourdomain.com"], // replace with your receiving email
        sender: "yourverified@domain.com", // verified sender in SMTP2GO
        subject: `New message from ${name}`,
        text_body: `
Name: ${name}
Email: ${email}

Message:
${message}
`,
      }),
    });

    const data = await response.json();
    if (response.ok && data.data.succeeded) {
      return res.status(200).json({ success: true });
    } else {
      console.error("SMTP2GO error:", data);
      return res.status(500).json({ success: false, error: "Email failed" });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, error: "Server error" });
  }
});

// Listen on port from environment or 3000
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Server running on port ${port}`));

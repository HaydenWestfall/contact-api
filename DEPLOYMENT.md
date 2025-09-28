# Deployment Guide

This guide covers various deployment options for the Contact API service.

## Environment Variables

Before deploying, ensure you have these environment variables configured:

### Required

- `SMTP2GO_API_KEY` - Your SMTP2GO API key
- `RECEIVER_EMAIL_ADDRESS` - Email address that receives the contact form submissions
- `SENDER_EMAIL_ADDRESS` - Verified sender email address in SMTP2GO

### Optional

- `PORT` - Server port (default: 3000)
- `NODE_ENV` - Environment (development/production)
- `LOG_LEVEL` - Logging level (error/warn/info/debug)

## Deployment Options

### 1. Traditional VPS/Server

1. Clone the repository
2. Install Node.js 18+
3. Copy `.env.example` to `.env` and configure
4. Install dependencies: `npm install`
5. Start with process manager: `pm2 start server.js --name contact-api`

### 2. Docker Deployment

```bash
# Build the image
docker build -t contact-api .

# Run with environment file
docker run -d --name contact-api -p 3000:3000 --env-file .env contact-api

# Or use Docker Compose
docker-compose up -d
```

### 3. Cloud Platforms

#### Heroku

1. Install Heroku CLI
2. Create app: `heroku create your-app-name`
3. Set environment variables: `heroku config:set SMTP2GO_API_KEY=your_key`
4. Deploy: `git push heroku main`

#### Railway

1. Connect GitHub repository
2. Set environment variables in dashboard
3. Deploy automatically on push

#### DigitalOcean App Platform

1. Create new app from GitHub
2. Configure environment variables
3. Set build and run commands

#### AWS Elastic Beanstalk

1. Create new application
2. Upload code or deploy from git
3. Configure environment variables in console

### 4. Reverse Proxy Setup (Nginx)

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

## SSL/HTTPS Setup

### Using Certbot (Let's Encrypt)

```bash
sudo certbot --nginx -d your-domain.com
```

### Using Cloudflare

1. Add your domain to Cloudflare
2. Enable SSL/TLS encryption
3. Set SSL/TLS encryption mode to "Full"

## Monitoring and Maintenance

### Health Checks

- Endpoint: `GET /health`
- Use for load balancer health checks
- Monitor uptime and response time

### Logging

- Structured JSON logs via Winston
- Log levels: error, warn, info, debug
- Consider log aggregation (ELK stack, Datadog, etc.)

### Process Management

```bash
# Using PM2
npm install -g pm2
pm2 start server.js --name contact-api
pm2 startup
pm2 save

# Monitor
pm2 list
pm2 logs contact-api
pm2 monit
```

### Backup and Recovery

- Environment variables backup
- Monitor SMTP2GO usage and quotas
- Set up alerts for failed email deliveries

## Security Considerations

### Production Checklist

- [ ] Environment variables secured
- [ ] HTTPS enabled
- [ ] Rate limiting configured
- [ ] CORS origins restricted
- [ ] Server behind reverse proxy
- [ ] Security headers enabled (Helmet)
- [ ] Regular dependency updates
- [ ] Log monitoring in place

### Updates

```bash
# Check for outdated packages
npm outdated

# Update dependencies
npm update

# Audit security vulnerabilities
npm audit
npm audit fix
```

## Troubleshooting

### Common Issues

1. **SMTP2GO API Errors**

   - Verify API key is correct
   - Check sender email is verified
   - Monitor API usage limits

2. **CORS Errors**

   - Add frontend domain to allowed origins
   - Check protocol (HTTP vs HTTPS)

3. **Rate Limiting**

   - Adjust limits in production
   - Consider different limits for different endpoints

4. **High Memory Usage**
   - Monitor for memory leaks
   - Implement request size limits
   - Use PM2 for automatic restarts

### Log Analysis

```bash
# Filter error logs
pm2 logs contact-api --err

# Follow logs in real-time
pm2 logs contact-api --lines 100 -f

# JSON log parsing
pm2 logs contact-api --json | jq '.message'
```

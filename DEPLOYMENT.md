# Deployment Guide

This document provides instructions for deploying GameTasker to various platforms.

## Vercel (Recommended)

The easiest way to deploy this Next.js application is using Vercel:

1. Push your code to GitHub
2. Visit [vercel.com](https://vercel.com)
3. Import your repository
4. Vercel will automatically detect Next.js and configure the build
5. Click "Deploy"

Your app will be live in minutes with automatic HTTPS and global CDN.

## Netlify

1. Push your code to GitHub
2. Visit [netlify.com](https://netlify.com)
3. Click "Add new site" → "Import an existing project"
4. Connect your GitHub repository
5. Build settings:
   - Build command: `npm run build`
   - Publish directory: `.next`
6. Click "Deploy"

## Docker

Create a `Dockerfile`:

```dockerfile
FROM node:18-alpine AS base

# Install dependencies
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package*.json ./
RUN npm ci

# Build the app
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Production image
FROM base AS runner
WORKDIR /app
ENV NODE_ENV production
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
USER nextjs
EXPOSE 3000
ENV PORT 3000
CMD ["npm", "start"]
```

Build and run:
```bash
docker build -t gametasker .
docker run -p 3000:3000 gametasker
```

## Self-Hosted (VPS)

On your server:

```bash
# Install Node.js 18+
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Clone and setup
git clone <your-repo-url>
cd GameTasker
npm install
npm run build

# Use PM2 to keep the app running
npm install -g pm2
pm2 start npm --name "gametasker" -- start
pm2 save
pm2 startup
```

## Environment Variables

Currently, the app doesn't require any environment variables as it uses localStorage. For future backend integration, create a `.env.local` file:

```env
# Example for future API integration
NEXT_PUBLIC_API_URL=https://api.example.com
```

## Performance Tips

1. Enable compression in your hosting provider
2. Use a CDN for static assets
3. Consider adding Redis for session storage (future enhancement)
4. Enable Next.js Image Optimization with a proper image domain

## Monitoring

Consider adding monitoring tools:
- **Vercel Analytics** (if using Vercel)
- **Google Analytics** 
- **Sentry** for error tracking
- **LogRocket** for session replay

## Domain Setup

After deployment:
1. Get a custom domain from a registrar (Namecheap, GoDaddy, etc.)
2. Point your domain to your hosting provider's nameservers
3. Enable HTTPS (automatic on Vercel/Netlify)
4. Add your domain in your hosting provider's dashboard

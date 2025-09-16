
This is a [Next.js](https://nextjs.org) project that powers **Switch Connect** – a conversational AI platform for financial data.

## What it does
- **Built conversational AI system** enabling natural language interaction with financial data using Python, FastAPI, and PostgreSQL  
- **Developed intelligent query understanding** that disambiguates user intents and executes dynamic CRUD operations  
- **Implemented compound task orchestration** handling multi-step requests like “Delete these 5 payees and merge the rest”  
- **Created real-time data export functionality** delivering CSV/JSON exports with live Supabase transactions and audit logging  

[Watch the 2-min demo](https://www.loom.com/share/15e160f9556f4275907fa07ec4d0cbcf?sid=8920cd20-ad3d-46de-97ca-fffe02879f73) | [Platform](https://www.switch.com/switch-connect/)

## Tech stack
Node.js · Next.js · TypeScript · PostgreSQL · Supabase · GPT-4 · Docker · Slack API · GitHub Actions

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

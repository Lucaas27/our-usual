# Cloudflare runs the server, database and photos

## Decision

The server, database, photo storage and sign-in run on Cloudflare. Our own code decides who can see each list, and tests must prove that nobody else can.

## Why

The owner already knows it from an earlier project. Its free plan has much more room for photos, and its first paid plan costs less.

## Rejected

- **Supabase.** It has sign-in and privacy rules built in, but free projects pause after a week without use, photo storage is small, and the next plan costs five times as much.

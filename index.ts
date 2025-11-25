#!/usr/bin/env node
import { readFile, writeFile, mkdir } from "fs/promises";
import { resolve, join, dirname } from "path";
import os from "os";
import { generateKey, encrypt } from "./crypto.js";
import open from "open";

const APP_URL = process.env.ENVHUSH_APP_URL || "https://envhush.com";
const TOKEN_PATH = join(os.homedir(), ".envhush", "token");

async function saveToken(token: string): Promise<void> {
    const tokenDir = dirname(TOKEN_PATH);
    await mkdir(tokenDir, { recursive: true });
    await writeFile(TOKEN_PATH, token, "utf-8");
}

async function loadToken(): Promise<string> {
    return await readFile(TOKEN_PATH, "utf-8");
}

async function loginCLI() {
    console.log("\n🔐 Starting CLI authentication...\n");

    try {
        // Step 1: Create a CLI authentication session via our API
        const initResponse = await fetch(`${APP_URL}/api/cli-auth/init`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ expires_in_millis: 300000 }), // 5 minutes
        });

        if (!initResponse.ok) {
            const error = await initResponse.json();
            throw new Error(error.error || "Failed to initialize CLI authentication");
        }

        const { polling_code, login_code } = await initResponse.json();

        // Step 2: Open browser with login code
        const loginUrl = `${APP_URL}/cli-auth?code=${login_code}`;
        console.log("✓ Opening login page in your browser...");
        console.log(`\nIf the browser doesn't open automatically, visit:\n${loginUrl}\n`);
        
        await open(loginUrl);

        // Step 3: Poll for authentication completion
        console.log("⏳ Waiting for authentication to complete...\n");
        
        const maxAttempts = 60; // 5 minutes with 5 second intervals
        let attempts = 0;

        while (attempts < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds

            const pollResponse = await fetch(`${APP_URL}/api/cli-auth/poll`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ polling_code }),
            });

            if (pollResponse.ok) {
                const result = await pollResponse.json();

                console.log(`[Poll ${attempts + 1}/${maxAttempts}] Status: ${result.status}, Has token: ${!!result.refresh_token}`);

                // Check if authentication is complete (Stack Auth returns "success" or "completed")
                if ((result.status === "success" || result.status === "completed") && result.refresh_token) {
                    console.log("✅ Authentication successful!\n");
                    console.log("Your refresh token:");
                    console.log(result.refresh_token);
                    console.log("\n💡 Token saved locally for future commands.\n");
                    await saveToken(result.refresh_token);
                    return result.refresh_token;
                }

                // Check if code was already used or expired
                if (result.status === "used") {
                    console.log("\n⚠️  Login code was already used. Authentication may have succeeded in a previous attempt.");
                    console.log("If you didn't receive a token, please try 'npx envhush --login' again.\n");
                    process.exit(0);
                }

                if (result.status === "expired" || result.status === "rejected") {
                    throw new Error("Authentication " + result.status);
                }

                // If status is "success" but no token yet, continue polling
                if (result.status === "pending" || result.status === "success") {
                    // Continue polling
                }
            } else {
                console.log(`[Poll ${attempts + 1}/${maxAttempts}] Error: ${pollResponse.status} ${pollResponse.statusText}`);
            }

            attempts++;
        }

        throw new Error("Authentication timed out. Please try again.");

    } catch (error) {
        console.error("\n❌ Authentication failed:", error instanceof Error ? error.message : "Unknown error");
        process.exit(1);
    }
}

function showHelp() {
    console.log(`
╔═══════════════════════════════════════════════════════════════════╗
║                           EnvHush CLI                             ║
║              Securely share environment variables                 ║
╚═══════════════════════════════════════════════════════════════════╝

USAGE:
  npx envhush [OPTIONS]

DESCRIPTION:
  Share your .env files securely with encrypted, expiring links.
  Reads .env.local or .env from the current directory.

OPTIONS:
  --help              Show this help message
  --login             Authenticate to unlock Pro features
  
  --hours <number>    Set expiration time in hours (default: 48)
                      Free users: max 48 hours
                      Pro users: unlimited
  
  --burn              🔥 One-time view - destroys after first access
                      (Pro feature only)
  
  --password <string> 🔐 Require password to unlock
                      (Pro feature only)
  
  --token <string>    Manually provide refresh token
                      (usually not needed, use --login instead)

EXAMPLES:
  # Basic share (48 hour expiry)
  npx envhush

  # Custom expiry time
  npx envhush --hours 24

  # One-time view (Pro only)
  npx envhush --burn

  # Password protected (Pro only)
  npx envhush --password mySecretPass

  # Combine multiple options (Pro only)
  npx envhush --burn --password secret123 --hours 72

  # Authenticate for Pro features
  npx envhush --login

AUTHENTICATION:
  Free users get basic features (≤48h expiry, no burn, no password)
  Pro users unlock all features. Run 'npx envhush --login' to upgrade.

MORE INFO:
  https://envhush.com
`);
}

async function main() {
    // Handle --help flag
    if (process.argv.includes("--help") || process.argv.includes("-h")) {
        showHelp();
        return;
    }

    // Handle --login flag
    if (process.argv.includes("--login")) {
        await loginCLI();
        return;
    }

    // Load stored token (env override > --token flag > saved file)
    const tokenFlagIndex = process.argv.indexOf("--token");
    const tokenFromFlag = tokenFlagIndex >= 0 ? process.argv[tokenFlagIndex + 1] : undefined;
    const token =
        process.env.ENVHUSH_REFRESH_TOKEN ||
        tokenFromFlag ||
        (await loadToken().catch(() => undefined));

    if (!token) {
        console.log("ℹ️  Not authenticated. Free features only (≤48h, no --burn, no --password). Use --login to upgrade to Pro.");
    }

    // Try .env.local first, then .env
    let envContent;
    let filePath = resolve(process.cwd(), ".env.local");

    try {
        envContent = await readFile(filePath, "utf-8");
        console.log("✓ Found .env.local");
    } catch {
        // Try .env as fallback
        filePath = resolve(process.cwd(), ".env");
        try {
            envContent = await readFile(filePath, "utf-8");
            console.log("✓ Found .env");
        } catch {
            console.error("\n❌ Error: No .env or .env.local file found in current directory.");
            console.error("\nPlease create a .env file with your environment variables, or run this command from a directory that contains one.\n");
            process.exit(1);
        }
    }

    const key = generateKey();
    const encrypted = encrypt(envContent, key);

    const ttl = process.argv.includes("--hours")
        ? Number(process.argv[process.argv.indexOf("--hours") + 1]) || 48
        : 48;

    const burnAfterRead = process.argv.includes("--burn");
    const passwordFlagIndex = process.argv.indexOf("--password");
    const password = passwordFlagIndex >= 0 ? process.argv[passwordFlagIndex + 1] : undefined;

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    
    // Send refresh token to our API if we have one
    if (token) {
        headers["X-Refresh-Token"] = token;
    }

    const res = await fetch(`${APP_URL}/api/create?key=${key}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ env: encrypted, ttlHours: ttl, burnAfterRead, password }),
    });

    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = data.error || `${res.status} ${res.statusText}`;
        console.error(`\n❌ Failed to create link: ${msg}\n`);
        process.exit(1);
    }

    const { url } = await res.json();
    console.log("\nShare this link (expires in", ttl, "h):\n");
    console.log(url);
    console.log("\nDecryption key (keep private!):\n");
    console.log(key);
    console.log("\nAnyone with both link + key can read the .env");
}

main();

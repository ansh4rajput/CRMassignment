import webPush from "web-push";

const keys = webPush.generateVAPIDKeys();

console.log("Add these values to .env locally and to the Vercel project environment variables:");
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log("VAPID_SUBJECT=mailto:notifications@score.3am-assignments.com");

// Prints a fresh VAPID key pair for web push. Put both lines into .env (or the Coolify env editor);
// keep the private key secret. Rotating the keys invalidates every existing browser subscription.
import webpush from 'web-push';

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);

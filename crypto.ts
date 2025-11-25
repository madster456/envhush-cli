import nacl from "tweetnacl";
import naclUtil from "tweetnacl-util";

// Generate random 24-byte key → URL-safe base64
export function generateKey(): string {
    const key = nacl.randomBytes(nacl.secretbox.keyLength);
    return naclUtil.encodeBase64(key);
}

// Encrypt .env string → returns { ciphertext_b64, nonce_b64 }
export function encrypt(plaintext: string, keyBase64: string) {
    const key = naclUtil.decodeBase64(keyBase64);
    const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
    const messageUint8 = naclUtil.decodeUTF8(plaintext);
    const box = nacl.secretbox(messageUint8, nonce, key);

    const fullMessage = new Uint8Array(nonce.length + box.length);
    fullMessage.set(nonce);
    fullMessage.set(box, nonce.length);

    return naclUtil.encodeBase64(fullMessage);
}

// Decrypt with key
export function decrypt(ciphertextB64: string, keyBase64: string): string {
    const key = naclUtil.decodeBase64(keyBase64);
    const message = naclUtil.decodeBase64(ciphertextB64);
    const nonce = message.slice(0, nacl.secretbox.nonceLength);
    const ciphertext = message.slice(nacl.secretbox.nonceLength);

    const plaintext = nacl.secretbox.open(ciphertext, nonce, key);
    if (!plaintext) throw new Error("Invalid key or corrupted data");
    return naclUtil.encodeUTF8(plaintext);
}
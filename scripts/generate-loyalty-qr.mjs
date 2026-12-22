// Generates the printable counter QR code: public/loyalty-qr.png
// Usage: npm run qr   (optional arg: target URL, else NEXT_PUBLIC_SITE_URL,
// else https://gboksautos.vercel.app/loyalty)
// Re-run this whenever the production domain changes, then redeploy.
import QRCode from "qrcode";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const siteUrl = (
  process.argv[2] ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  "https://gboksautos.vercel.app"
).replace(/\/+$/, "");
const target = siteUrl.endsWith("/loyalty") ? siteUrl : `${siteUrl}/loyalty`;
const out = join(root, "public", "loyalty-qr.png");

const png = await QRCode.toBuffer(target, {
  type: "png",
  width: 1024,
  margin: 2,
  errorCorrectionLevel: "M",
  color: { dark: "#111111", light: "#FFFFFF" },
});

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png);
console.log(`Wrote ${out}`);
console.log(`QR points to: ${target}`);
